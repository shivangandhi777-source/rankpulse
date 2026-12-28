/*
 * The demo recording: the deployed app, a real session, captured as a screencast.
 *
 *   node tests/demo.mjs
 *
 * Frames land in /tmp/demo/frames as JPEG with their timestamps in
 * /tmp/demo/frames.json; tests/make-demo.mjs turns them into the video at 30fps.
 */
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const LIVE = process.env.RANKPULSE_LIVE || 'https://shivangandhi777-source.github.io/rankpulse/';
const PORT = 9226;
const DIR = '/tmp/demo/frames';
const W = 1280;
const H = 800;

rmSync('/tmp/demo', { recursive: true, force: true });
mkdirSync(DIR, { recursive: true });

const chrome = spawn('google-chrome', [
  '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu',
  '--hide-scrollbars', '--force-device-scale-factor=1',
  `--remote-debugging-port=${PORT}`, '--user-data-dir=/tmp/rp-demo-profile',
  'about:blank'
], { stdio: 'ignore' });

async function waitChrome() {
  for (let i = 0; i < 150; i += 1) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) return; } catch (e) { /* not up */ }
    await sleep(100);
  }
  throw new Error('chrome did not start');
}

let ws; let id = 1; const waiting = new Map();
function send(method, params = {}) {
  const i = id++;
  ws.send(JSON.stringify({ id: i, method, params }));
  return new Promise((resolve, reject) => {
    waiting.set(i, { resolve, reject });
    setTimeout(() => { if (waiting.has(i)) { waiting.delete(i); reject(new Error('timeout ' + method)); } }, 40000);
  });
}
function fire(method, params = {}) {
  ws.send(JSON.stringify({ id: id++, method, params }));
}
async function ev(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('page error ' + JSON.stringify(r.exceptionDetails).slice(0, 200));
  return r.result.value;
}

/* The screencast pushes a frame whenever the page repaints, so the recording
   keeps the page's own timing instead of a timer's. */
const frames = [];
function onFrame(params) {
  const file = `f${String(frames.length).padStart(5, '0')}.jpg`;
  writeFileSync(`${DIR}/${file}`, Buffer.from(params.data, 'base64'));
  frames.push({ file, ts: params.metadata.timestamp });
  fire('Page.screencastFrameAck', { sessionId: params.sessionId });
}

async function until(expression, label, ms = 40000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (await ev(expression)) return true;
    await sleep(120);
  }
  throw new Error('timed out waiting for ' + label);
}

async function type(text) {
  await ev('(() => { const a = document.getElementById("answer"); a.focus(); a.value = ""; })()');
  for (let i = 0; i < text.length; i += 4) {
    await ev(`(() => { const a = document.getElementById('answer'); a.value = ${JSON.stringify(text.slice(0, i + 4))}; })()`);
    await sleep(38);
  }
  await ev(`(() => { document.getElementById('answer').value = ${JSON.stringify(text)}; })()`);
}

try {
  await waitChrome();
  const t = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' }).then((r) => r.json());
  ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result); return; }
    if (m.method === 'Page.screencastFrame') onFrame(m.params);
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });

  await send('Page.navigate', { url: LIVE + '?demo=' + Date.now() });
  await until('document.readyState === "complete" && !!window.RankPulse && !!document.getElementById("chapter")', 'load', 40000);
  await sleep(300);

  await send('Page.startScreencast', { format: 'jpeg', quality: 82, maxWidth: W, maxHeight: H, everyNthFrame: 1 });

  await sleep(2200);                                   /* the start screen */

  await ev('document.getElementById("start-btn").click()');
  await until('document.getElementById("question").textContent.length > 10', 'first question', 40000);
  await sleep(1800);

  /* A first answer that is only half there: the panel has something to hold
     against the student, and the follow-up is where it gets better. */
  await type('It pushes out pseudopodia to engulf the food.');
  await sleep(350);
  await ev('document.getElementById("send-btn").click()');
  await until(`(() => { const e = document.querySelector('#panel .concept .concept-evidence'); return e && !e.hidden; })()`, 'the mark', 45000).catch(() => {});
  await sleep(2200);

  await until('document.getElementById("question").textContent.length > 10', 'second question', 40000).catch(() => {});
  await sleep(1400);
  const asked = await ev('document.getElementById("question").textContent.toLowerCase()');
  let second;
  if (/waste|vacuole|egest|undigested/.test(asked)) {
    second = 'The membrane closes around the particle as the pseudopodia meet, and that is what makes the food vacuole. Enzymes inside digest it, so the digestion is intracellular, the useful part diffuses into the cytoplasm, and the waste is egested at the cell surface.';
  } else if (/starch|amylase|sugar/.test(asked)) {
    second = 'It is digested inside a food vacuole: the particle is enclosed by the membrane, enzymes digest it there, so it is intracellular digestion, and the useful products diffuse into the cytoplasm.';
  } else {
    second = 'It is digested inside a food vacuole: the particle is enclosed, enzymes digest it there, so it is intracellular digestion, the useful products diffuse into the cytoplasm, and what is left is egested.';
  }
  await type(second);
  await sleep(350);
  await ev('document.getElementById("send-btn").click()');
  await sleep(4500);

  /* One concept answered thin, so the panel and the patch have something real
     to say at the end. */
  const third = await until(`(() => {
    const q = document.getElementById('question').textContent;
    return q.length > 10 && document.getElementById('counter').textContent.indexOf('Question 3') === 0;
  })()`, 'third question', 45000).catch(() => false);
  if (third) {
    await sleep(1400);
    await type('I am not sure. It just gets digested somehow.');
    await sleep(300);
    await ev('document.getElementById("send-btn").click()');
    await sleep(5000);
  }

  await ev('document.getElementById("end-btn").click()');
  await until('!document.getElementById("summary-screen").hidden', 'summary', 20000);
  await sleep(2200);

  await ev(`(() => { const c = document.querySelector('.chip[data-days="7"]'); if (c) c.click(); })()`);
  await sleep(2200);

  await send('Page.stopScreencast');
  writeFileSync('/tmp/demo/frames.json', JSON.stringify(frames));
  console.log('frames', frames.length, 'span', ((frames[frames.length - 1].ts - frames[0].ts)).toFixed(1) + 's');

  const state = await ev(`(() => ({
    ring: (document.getElementById('ring-summary') || {}).textContent || '',
    evidence: Array.from(document.querySelectorAll('#summary-panel .concept-evidence')).map((e) => e.textContent).filter(Boolean),
    patch: (document.getElementById('patch-line') || {}).textContent || ''
  }))()`);
  console.log('state', JSON.stringify(state));
} catch (e) {
  console.error('driver error:', e.message);
  process.exitCode = 1;
} finally {
  try { if (ws) ws.close(); } catch (e) { /* closed */ }
  chrome.kill('SIGKILL');
}
