/*
 * The model path, through a proxy, without a key.
 *
 *   python3 -m http.server 8099   (from the repo root)
 *   node tests/proxy.test.mjs
 *
 * Stands a fake proxy on 8098 that answers like the real one will, points the
 * app at it, and checks the three things that matter: no key is asked for, the
 * panel scores what the model names, and a busy service falls back to the
 * built-in examiner instead of dying.
 */
import { spawn } from 'node:child_process';
import http from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';

const APP = process.env.RANKPULSE_URL || 'http://127.0.0.1:8099/index.html';
const PROXY = 'http://127.0.0.1:8098/api/viva';
const PORT = 9224;

let calls = 0;
const mock = http.createServer((req, res) => {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  };
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors);
    return res.end();
  }
  if (req.url === '/api/viva-mark') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let parsed = {};
      try { parsed = JSON.parse(body); } catch (e) { parsed = {}; }
      const answer = String(parsed.answer || '');
      const words = answer.split(/\s+/).filter(Boolean);
      const quote = words.slice(0, Math.min(8, words.length)).join(' ');
      /* Every idea credited, each with words the student really said, so the
         page has to accept the mark and score it. */
      const credited = (parsed.ideas || []).map((idea) => ({ idea, quote }));
      res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, data: { credited, rejected: 0 } }));
    });
    return;
  }
  if (req.url !== '/api/viva') {
    res.writeHead(404, cors);
    return res.end('{}');
  }
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    calls += 1;
    if (calls >= 3) {
      res.writeHead(429, { ...cors, 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: 'The free service is busy right now.' }));
    }
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      ok: true,
      data: calls === 1
        ? { question: 'Mock: how does oxygen get inside a leaf with no lungs?', kind: 'question', concept: 'Gas exchange in a leaf' }
        : { question: 'Mock follow-up: what carries the gas between the cells?', kind: 'pushback', concept: 'Gas exchange in a leaf' }
    }));
  });
});
await new Promise((resolve) => mock.listen(8098, '127.0.0.1', resolve));

const chrome = spawn('google-chrome', [
  '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu',
  '--hide-scrollbars', `--remote-debugging-port=${PORT}`,
  '--user-data-dir=/tmp/rankpulse-cdp-proxy', 'about:blank'
], { stdio: 'ignore' });

const failures = [];
let passed = 0;
function check(name, ok, detail) {
  if (ok) { passed += 1; return; }
  failures.push(name + (detail ? ' :: ' + detail : ''));
}

let ws;
let nextId = 1;
const waiting = new Map();

function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    setTimeout(() => {
      if (waiting.has(id)) { waiting.delete(id); reject(new Error('timeout on ' + method)); }
    }, 15000);
  });
}

async function evaluate(expression) {
  const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (res.exceptionDetails) throw new Error('page error: ' + JSON.stringify(res.exceptionDetails).slice(0, 300));
  return res.result.value;
}

async function until(expression, label, ms = 8000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (await evaluate(expression)) return true;
    await sleep(80);
  }
  throw new Error('timed out waiting for ' + label);
}

try {
  for (let i = 0; i < 100; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (res.ok) break;
    } catch (e) { /* not up yet */ }
    await sleep(100);
  }
  const target = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' }).then((r) => r.json());
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && waiting.has(msg.id)) {
      const w = waiting.get(msg.id);
      waiting.delete(msg.id);
      if (msg.error) w.reject(new Error(msg.error.message));
      else w.resolve(msg.result);
    }
  };

  await send('Page.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.RANKPULSE_VIVA_PROXY = ${JSON.stringify(PROXY)};`
  });
  await send('Page.navigate', { url: APP + '?run=' + Date.now() });
  await until('document.readyState === "complete" && !!window.RankPulse', 'page load');

  check('the app picked up the proxy', await evaluate('window.RankPulse.hasProxy()'));

  const startScreen = await evaluate(`(() => ({
    keyBoxHidden: document.getElementById('advanced').hidden,
    keyValue: document.getElementById('key').value
  }))()`);
  /* The shared service is the default, but the own-key box stays on the start
     screen as the fallback for a judge whose service call fails. */
  check('with a proxy the own-key box is still offered, collapsed', startScreen.keyBoxHidden === false);
  check('no key is typed in', startScreen.keyValue === '');

  await evaluate('document.getElementById("start-btn").click()');
  await until('document.getElementById("question").textContent.length > 5', 'model question');
  const first = await evaluate(`(() => ({
    question: document.getElementById('question').textContent,
    status: document.getElementById('status').textContent,
    rows: document.querySelectorAll('#panel .concept').length
  }))()`);
  check('the question came from the proxy', /^Mock:/.test(first.question), first.question);
  check('the app says it is using the model', /Using the model/.test(first.status), first.status);
  check('the panel is still one bar per concept', first.rows === 6, String(first.rows));

  await evaluate(`(() => {
    document.getElementById('answer').value = 'Gas comes in through the stomata and then moves by diffusion through the intercellular spaces.';
    document.getElementById('send-btn').click();
  })()`);
  await until('!document.getElementById("send-btn").disabled', 'second turn');
  await sleep(120);
  const afterAnswer = await evaluate(`(() => {
    const row = document.querySelector('#panel .concept[data-concept-id="leaf-gas-exchange"]');
    const ev = row.querySelector('.concept-evidence');
    return {
      state: row.dataset.state,
      width: row.querySelector('.concept-fill').style.width,
      evidenceHidden: ev ? ev.hidden : null,
      evidence: ev ? ev.textContent : ''
    };
  })()`);
  check('a model turn scores on the concept it names', afterAnswer.state === 'solid', JSON.stringify(afterAnswer));
  check('the bar fills', afterAnswer.width === '100%', afterAnswer.width);
  check('the mark shows the words it was given for', afterAnswer.evidenceHidden === false && afterAnswer.evidence.indexOf('Gas comes in') !== -1, JSON.stringify(afterAnswer));
  check('the evidence is the words the student said', /Gas comes in through the stomata/.test(afterAnswer.evidence), afterAnswer.evidence.slice(0, 80));

  const second = await evaluate('document.getElementById("question").textContent');
  check('the follow-up came from the proxy', /^Mock follow-up/.test(second), second);

  /* the third call is refused: the app has to fall back, not die */
  await evaluate(`(() => {
    document.getElementById('answer').value = 'Through the stomata and then diffusion.';
    document.getElementById('send-btn').click();
  })()`);
  await until('!document.getElementById("send-btn").disabled', 'fallback turn');
  await sleep(200);
  const fallback = await evaluate(`(() => ({
    status: document.getElementById('status').textContent,
    tone: document.getElementById('status').dataset.tone,
    question: document.getElementById('question').textContent,
    rows: document.querySelectorAll('#panel .concept').length
  }))()`);
  check('a busy service is reported plainly', /Model unavailable/.test(fallback.status) && /busy/.test(fallback.status), fallback.status);
  check('the warning is toned as a warning', fallback.tone === 'warn', fallback.tone);
  check('the built-in examiner carries on', fallback.question.length > 10 && !/^Mock/.test(fallback.question), fallback.question);
  check('the panel survives the fallback', fallback.rows === 6, String(fallback.rows));

  check('the proxy was called three times', calls === 3, String(calls));

  if (failures.length) {
    console.error('FAIL ' + failures.length + ' of ' + (passed + failures.length));
    failures.forEach((f) => console.error('  - ' + f));
    process.exitCode = 1;
  } else {
    console.log('ok ' + passed + ' proxy checks');
  }
} catch (e) {
  console.error('driver error:', e.message);
  process.exitCode = 1;
} finally {
  try { if (ws) ws.close(); } catch (e) { /* closed */ }
  chrome.kill('SIGKILL');
  mock.close();
}
