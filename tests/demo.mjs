/*
 * The demo recording: the deployed app, a real session, captured frame by frame.
 *
 *   node tests/demo.mjs
 *
 * Frames land in /tmp/demo/frames; tests/make-demo.sh turns them into the video.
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
async function ev(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('page error ' + JSON.stringify(r.exceptionDetails).slice(0, 200));
  return r.result.value;
}

let n = 0;
let capturing = false;
async function capture() {
  const res = await send('Page.captureScreenshot', { format: 'png' });
  n += 1;
  writeFileSync(`${DIR}/${String(n).padStart(5, '0')}.png`, Buffer.from(res.data, 'base64'));
}

/* One frame every ~200ms: five frames a second, which is plenty for a page
   that mostly holds still. */
async function roll(ms) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (!capturing) { await sleep(100); continue; }
    try { await capture(); } catch (e) { /* a frame can be missed */ }
  }
}
async function until(expression, label, ms = 40000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (await ev(expression)) return true;
    await sleep(150);
  }
  throw new Error('timed out waiting for ' + label);
}

async function type(text) {
  const box = JSON.stringify(text);
  const chunks = [];
  for (let i = 0; i < text.length; i += 6) chunks.push(text.slice(i, i + 6));
  await ev('(() => { document.getElementById("answer").focus(); document.getElementById("answer").value = ""; })()');
  for (const chunk of chunks) {
    await ev(`(() => { const a = document.getElementById('answer'); a.value += ${JSON.stringify(chunk)}; })()`);
    await sleep(45);
  }
  await ev(`(() => { const a = document.getElementById('answer'); a.value = ${box}; })()`);
}

try {
  await waitChrome();
  const t = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' }).then((r) => r.json());
  ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result); }
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });

  await send('Page.navigate', { url: LIVE + '?demo=' + Date.now() });
  await until('document.readyState === "complete" && !!window.RankPulse && !!document.getElementById("chapter")', 'load', 40000);
  await sleep(400);

  capturing = true;
  await roll(2200);                                   /* the start screen */

  await ev('document.getElementById("start-btn").click()');
  await until('document.getElementById("question").textContent.length > 10', 'first question', 40000);
  await roll(1800);                                   /* the question, read out */

  await type('It pushes out pseudopodia to engulf the food, and the food sits in a food vacuole where intracellular digestion happens.');
  await roll(400);
  await ev('document.getElementById("send-btn").click()');
  /* the model marks it: the wait is real, and it is the point of the feature */
  await until(`(() => { const ev2 = document.querySelector('#panel .concept .concept-evidence'); return ev2 && !ev2.hidden; })()`, 'the mark', 45000).catch(() => {});
  await roll(2500);

  await until('document.getElementById("question").textContent.length > 10', 'second question', 40000).catch(() => {});
  await roll(1500);
  /* Answer the follow-up that was actually asked, the way a student would. */
  const asked = await ev('document.getElementById("question").textContent.toLowerCase()');
  let second;
  if (/waste|vacuole|egest|undigested/.test(asked)) {
    second = 'The membrane closes around the particle as the pseudopodia meet, and that is what makes the vacuole. Enzymes inside digest it, the useful part diffuses into the cytoplasm, and the waste is egested by the vacuole moving back to the cell surface.';
  } else if (/starch|amylase|sugar/.test(asked)) {
    second = 'Salivary amylase starts on the starch and makes maltose, then pancreatic amylase carries on in the small intestine and the villi absorb the sugar.';
  } else {
    second = 'It happens in the food vacuole: the particle is enclosed, enzymes digest it there, the useful products diffuse into the cytoplasm, and what is left is egested.';
  }
  await type(second);
  await roll(400);
  await ev('document.getElementById("send-btn").click()');
  await sleep(6000);
  await roll(1200);

  /* One concept answered thin, so the panel and the patch have something real
     to say at the end. */
  const third = await until(`(() => { const q = document.getElementById('question').textContent; return q.length > 10 && q !== ${JSON.stringify('__PLACEHOLDER__')} && document.getElementById('counter').textContent.indexOf('Question 3') === 0; })()`, 'third question', 45000).catch(() => false);
  if (third) {
    await roll(1400);
    await type('I am not sure. It just gets digested somehow.');
    await roll(300);
    await ev('document.getElementById("send-btn").click()');
    await sleep(5000);
    await roll(1200);
  }

  await ev('document.getElementById("end-btn").click()');
  await until('!document.getElementById("summary-screen").hidden', 'summary', 20000);
  await roll(2200);

  await ev(`(() => { const c = document.querySelector('.chip[data-days="7"]'); if (c) c.click(); })()`);
  await roll(1800);

  capturing = false;
  console.log('frames', n);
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
