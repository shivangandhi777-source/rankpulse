/*
 * The whole app in a real browser.
 *
 *   python3 -m http.server 8099   (from the repo root)
 *   node tests/browser.test.mjs
 *
 * It drives the page the way a student does: clicks Start, types answers,
 * clicks End, and reads what the screen actually says after every step.
 * Screenshots land in tests/shots/.
 */
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const URL_BASE = process.env.RANKPULSE_URL || 'http://127.0.0.1:8099/index.html';
const PORT = 9223;
const SHOTS = new URL('./shots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

const chrome = spawn('google-chrome', [
  '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu',
  '--hide-scrollbars', '--force-device-scale-factor=2',
  `--remote-debugging-port=${PORT}`, '--user-data-dir=/tmp/rankpulse-cdp-profile',
  'about:blank'
], { stdio: 'ignore' });

const failures = [];
let passed = 0;
function check(name, ok, detail) {
  if (ok) { passed += 1; return; }
  failures.push(name + (detail ? ' :: ' + detail : ''));
}

async function waitForChrome() {
  for (let i = 0; i < 100; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (res.ok) return;
    } catch (e) { /* not up yet */ }
    await sleep(100);
  }
  throw new Error('chrome did not start');
}

let ws;
let nextId = 1;
const waiting = new Map();
const consoleErrors = [];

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

async function shot(name) {
  const res = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(SHOTS + name + '.png', Buffer.from(res.data, 'base64'));
}

const panel = `(() => Array.from(document.querySelectorAll('#panel .concept')).map((r) => ({
  concept: r.querySelector('.concept-name').textContent,
  state: r.dataset.state,
  width: r.querySelector('.concept-fill').style.width,
  label: r.querySelector('.concept-state').textContent,
  aria: r.getAttribute('aria-label')
})))()`;

const ANSWERS = [
  ['How does an Amoeba take in food',
    'It pushes out pseudopodia to engulf the food, which sits in a food vacuole where intracellular digestion happens.'],
  ['A plant has no lungs',
    'Gas comes in through the stomata, then moves by diffusion through the intercellular spaces inside the leaf.'],
  ['You eat a chapati',
    'Salivary amylase starts on the starch and makes maltose. Acid in the stomach stops it, pancreatic amylase carries on, and the villi absorb the sugar.'],
  ['Arteries have thick elastic walls',
    'Arteries carry blood at high pressure so they need muscle and elastic walls. Veins have valves because blood has to move against gravity.'],
  ['Why is urine made inside the kidney',
    'The nephron filters first and then does selective reabsorption, so it is not just a filter.'],
  ['Water reaches the top',
    'Transpiration pulls water up the xylem and cohesion holds the column together under tension.']
];

function answerFor(question) {
  const hit = ANSWERS.find((pair) => question.startsWith(pair[0]));
  return hit ? hit[1] : 'I am not sure about this one.';
}

try {
  await waitForChrome();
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
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(String(msg.params.exceptionDetails.text || '') + ' ' + String((msg.params.exceptionDetails.exception || {}).description || ''));
    }
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      consoleErrors.push(msg.params.entry.text);
    }
  };

  await send('Page.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

  /* The app now defaults to the shared service. This suite is about the built-in
     examiner and the page itself, so it turns the service off: no network, and
     the same behaviour whatever the service is doing. */
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.RANKPULSE_VIVA_PROXY = "";' });

  /* A stand-in for the browser's speech APIs: no audio, no microphone, but the
     same calls the app makes, so the wiring is what gets tested. */
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.RANKPULSE_VOICE = {
      canSpeak: true, canListen: true, said: [], listened: 0, stopped: 0, handlers: null,
      speak: function (text) { window.RANKPULSE_VOICE.said.push(text); return Promise.resolve(true); },
      listen: function (h) { window.RANKPULSE_VOICE.handlers = h; window.RANKPULSE_VOICE.listened += 1; return {}; },
      stop: function () { window.RANKPULSE_VOICE.stopped += 1; }
    };
  ` });

  await send('Page.navigate', { url: URL_BASE + '?run=' + Date.now() });
  await until('document.readyState === "complete" && !!window.RankPulse && !!document.getElementById("chapter")', 'page load');

  /* start screen */
  const start = await evaluate(`(() => {
    /* A closed <details> keeps its content in the layout tree (content-visibility),
       so rects alone would call the model "on screen". checkVisibility sees it. */
    const shown = (id) => {
      const e = document.getElementById(id);
      if (!e) return false;
      const laidOut = e.getClientRects().length > 0;
      const visible = typeof e.checkVisibility === 'function' ? e.checkVisibility() : true;
      return laidOut && visible;
    };
    return {
      visible: !document.getElementById('start-screen').hidden,
      chapters: document.getElementById('chapter').options.length,
      advancedClosed: document.getElementById('advanced') ? !document.getElementById('advanced').open : false,
      keyValue: document.getElementById('key').value,
      modelInside: !!document.querySelector('#advanced #model') && !!document.querySelector('#advanced #key'),
      modelShown: shown('model'),
      keyShown: shown('key'),
      chapterShown: shown('chapter'),
      startShown: shown('start-btn')
    };
  })()`);
  check('start screen is showing', start.visible);
  check('the chapter list is filled', start.chapters >= 1, String(start.chapters));
  check('the model and the key sit inside Advanced', start.modelInside);
  check('Advanced starts closed', start.advancedClosed);
  check('the model selector is not on the start screen until Advanced is opened', !start.modelShown);
  check('and neither is the key field', !start.keyShown);
  check('what a student sees is the chapter and Start', start.chapterShown && start.startShown);
  check('no key is typed in', start.keyValue === '');
  const notYet = await evaluate(`(() => {
    const vis = (el) => !!el && el.getClientRects().length > 0 && (typeof el.checkVisibility === 'function' ? el.checkVisibility() : true);
    return {
      summary: vis(document.getElementById('summary-screen')),
      viva: vis(document.getElementById('viva-screen')),
      patch: vis(document.getElementById('patch')),
      sheet: vis(document.getElementById('sheet')),
      drawn: vis(document.getElementById('drawn')),
      explain: vis(document.getElementById('explain'))
    };
  })()`);
  check('nothing from a session is on screen before one starts',
    !notYet.summary && !notYet.viva && !notYet.patch && !notYet.sheet && !notYet.drawn && !notYet.explain,
    JSON.stringify(notYet));
  await shot('01-start-390');

  /* opening Advanced brings both back, unchanged */
  await evaluate('document.getElementById("advanced").open = true');
  await sleep(180);
  const advancedOpen = await evaluate(`(() => {
    const shown = (id) => {
      const e = document.getElementById(id);
      return e.getClientRects().length > 0 && (typeof e.checkVisibility === 'function' ? e.checkVisibility() : true);
    };
    return { model: shown('model'), key: shown('key'), modelValue: document.getElementById('model').value };
  })()`);
  check('Advanced opens onto the model and the key', advancedOpen.model && advancedOpen.key, JSON.stringify(advancedOpen));
  check('the default model is unchanged', advancedOpen.modelValue === 'gemini-flash-lite-latest', advancedOpen.modelValue);
  await shot('01b-advanced-open-390');
  await evaluate('document.getElementById("advanced").open = false');

  /* the viva */
  await evaluate('document.getElementById("start-btn").click()');
  await until('document.getElementById("question").textContent.length > 10', 'first question');
  const opening = await evaluate(`(() => ({
    viva: !document.getElementById('viva-screen').hidden,
    counter: document.getElementById('counter').textContent,
    rows: document.querySelectorAll('#panel .concept').length,
    states: Array.from(document.querySelectorAll('#panel .concept')).map((r) => r.dataset.state),
    status: document.getElementById('status').textContent,
    drawnRows: document.querySelectorAll('#drawn-list .dg').length,
    ringShown: !document.getElementById('ring-live').hidden,
    skipShown: !document.getElementById('skip-btn').hidden,
    pending: document.getElementById('question').dataset.pending || ''
  }))()`);
  check('the viva screen opens', opening.viva);
  check('no drawing appears beside a live question', opening.drawnRows === 0, String(opening.drawnRows));
  check('one bar per concept', opening.rows === 6, String(opening.rows));
  check('every bar starts unasked', opening.states.every((s) => s === 'unasked'), opening.states.join(','));
  check('the built-in examiner says so', /Built-in examiner/.test(opening.status), opening.status);
  check('no score ring before the first answer', opening.ringShown === false, JSON.stringify(opening));
  check('Skip is on screen once there is a question to skip', opening.skipShown === true, JSON.stringify(opening));
  check('the pending line is gone once the question is up', opening.pending === '', JSON.stringify(opening));
  await shot('02-viva-start-390');

  const seen = [];
  for (let i = 0; i < 8; i += 1) {
    const question = await evaluate('document.getElementById("question").textContent');
    if (!question || !question.trim()) break;
    seen.push(question);
    const answer = answerFor(question);
    await evaluate(`(() => {
      const box = document.getElementById('answer');
      box.value = ${JSON.stringify(answer)};
      document.getElementById('send-btn').click();
    })()`);
    await sleep(160);
    await until('!document.getElementById("send-btn").disabled', 'turn ' + i);
    const now = await evaluate(panel);
    const nextQuestion = await evaluate('document.getElementById("question").textContent');
    if (i === 0) {
      check('the first strong answer turns its bar solid', now[0].state === 'solid', JSON.stringify(now[0]));
      check('a solid bar is filled', now[0].width === '100%', now[0].width);
      check('the bar has a spoken label', /: solid$/.test(now[0].aria || ''), now[0].aria);
      await shot('03-after-first-answer-390');
    }
    if (!nextQuestion || nextQuestion === question) break;
  }
  check('no question was asked twice', new Set(seen).size === seen.length, String(seen.length));
  check('the session moved through several questions', seen.length >= 3, String(seen.length));

  const mid = await evaluate(panel);
  check('bars are no longer all unasked', mid.some((r) => r.state !== 'unasked'), JSON.stringify(mid.map((r) => r.state)));
  check('every scored bar has a width', mid.filter((r) => r.state !== 'unasked').every((r) => parseInt(r.width, 10) > 0),
    JSON.stringify(mid.map((r) => r.width)));
  check('every bar has a spoken state', mid.every((r) => r.aria && r.aria.length > 10));
  await shot('04-viva-mid-390');

  /* end and summary */
  await evaluate('document.getElementById("end-btn").click()');
  await until('!document.getElementById("summary-screen").hidden', 'summary');
  const summary = await evaluate(`(() => ({
    count: document.getElementById('summary-count').textContent,
    pushbacks: document.getElementById('summary-pushbacks').textContent,
    grip: document.getElementById('summary-grip').textContent,
    gripHidden: document.getElementById('summary-grip').hidden,
    weak: document.getElementById('summary-weak').textContent,
    weakHidden: document.getElementById('summary-weak').hidden,
    rows: Array.from(document.querySelectorAll('#summary-panel .concept')).map((r) => r.dataset.state),
    widths: Array.from(document.querySelectorAll('#summary-panel .concept-fill')).map((f) => f.style.width)
  }))()`);
  check('the summary counts the questions', Number(summary.count) >= 3, summary.count);
  check('the summary shows a grip figure', /^Concept grip \d+% of the \d+ reached · \d+ solid, \d+ getting there, \d+ thin(, \d+ not reached)?\.$/.test(summary.grip), summary.grip);
  check('the summary repeats one bar per concept', summary.rows.length === 6, String(summary.rows.length));
  check('the summary names what to revise', !summary.weakHidden && summary.weak.length > 10, summary.weak);
  check('the summary bars carry widths', summary.widths.some((w) => parseInt(w, 10) > 0), summary.widths.join(','));
  const rings = await evaluate(`(() => ({
    live: (document.querySelector('#ring-live .ring-label') || {}).textContent,
    liveOffset: document.querySelector('#ring-live .ring-fill').getAttribute('stroke-dashoffset'),
    liveCirc: Number(document.getElementById('ring-live').dataset.circumference),
    summary: (document.querySelector('#ring-summary .ring-label') || {}).textContent,
    grip: document.getElementById('summary-grip').textContent
  }))()`);
  const gripNumber = (rings.grip.match(/(\d+)% of/) || [])[1];
  check('the ring has filled as the answers landed', rings.liveOffset !== null && Number(rings.liveOffset) < rings.liveCirc, JSON.stringify(rings).slice(0, 160));
  check('the ring carries the same number as the summary line', rings.summary === gripNumber + '%', rings.summary + ' vs ' + gripNumber);
  check('the small ring agrees with it', rings.live === rings.summary, rings.live + ' vs ' + rings.summary);

  /* a session where everything held up still gets a sheet, and it says so */
  const solidSheet = await evaluate('document.getElementById("sheet-text").value');
  check('a session that came out solid still gets a study sheet',
    /Nothing came out thin/.test(solidSheet) && /NO PATCH/.test(solidSheet), solidSheet.slice(-260));

  /* the drawings: on the summary, weakest first, drawn in svg and animated in css */
  const drawnNow = await evaluate(`(() => {
    const sec = document.getElementById('drawn');
    const figs = Array.from(document.querySelectorAll('#drawn-list .dg'));
    const parts = figs[0] ? Array.from(figs[0].querySelectorAll('.dg-svg *')) : [];
    return {
      hidden: sec.hidden,
      count: figs.length,
      names: figs.map((f) => f.querySelector('.dg-name').textContent),
      svgs: figs.every((f) => !!f.querySelector('svg')),
      titles: figs.map((f) => ((f.querySelector('svg title') || {}).textContent || '').length),
      labels: figs.map((f) => f.querySelectorAll('svg text').length),
      caps: figs.map((f) => ((f.querySelector('.dg-cap') || {}).textContent || '').length),
      animation: parts.filter((el) => getComputedStyle(el).animationName !== 'none').length,
      external: figs.some((f) => !!f.querySelector('image, iframe, script') || /http/.test(f.innerHTML))
    };
  })()`);
  check('the summary draws what the student reached', drawnNow.hidden === false && drawnNow.count > 0, JSON.stringify(drawnNow).slice(0, 140));
  check('at most three drawings at a time', drawnNow.count <= 3, String(drawnNow.count));
  check('each drawing is an svg with a real title', drawnNow.svgs && drawnNow.titles.every((n) => n > 20), JSON.stringify(drawnNow.titles));
  check('each drawing is labelled', drawnNow.labels.every((n) => n >= 4), JSON.stringify(drawnNow.labels));
  check('each drawing carries a caption', drawnNow.caps.every((n) => n > 40), JSON.stringify(drawnNow.caps));
  check('the drawings move, in css', drawnNow.animation >= 3, String(drawnNow.animation));
  check('no drawing fetches anything', drawnNow.external === false);
  check('the drawings name real concepts', drawnNow.names.every((n) => !!n && n.length > 3), JSON.stringify(drawnNow.names));

  await shot('05-summary-390');

  /* a thin run, to prove red shows up and the state is not colour-only */
  await evaluate('document.getElementById("again-btn").click()');
  await until('!document.getElementById("start-screen").hidden', 'back to start');
  await evaluate('document.getElementById("start-btn").click()');
  await until('document.getElementById("question").textContent.length > 10', 'second session question');
  for (let i = 0; i < 3; i += 1) {
    const q = await evaluate('document.getElementById("question").textContent');
    if (!q) break;
    await evaluate(`(() => {
      document.getElementById('answer').value = 'It just happens somehow.';
      document.getElementById('send-btn').click();
    })()`);
    await sleep(160);
    await until('!document.getElementById("send-btn").disabled', 'thin turn ' + i);
  }
  const thin = await evaluate(panel);
  check('a thin answer turns its bar red', thin.some((r) => r.state === 'thin'), JSON.stringify(thin.map((r) => r.state)));
  check('a thin bar still says so in words', thin.filter((r) => r.state === 'thin').every((r) => r.label === 'Thin'));
  await shot('06-thin-390');

  /* desktop */
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(250);
  await shot('07-viva-desktop');

  /* a session ended before any answer must not claim a score */
  await evaluate('document.getElementById("end-btn").click()');
  await until('!document.getElementById("summary-screen").hidden', 'thin summary');

  /* ---------- the study sheet ---------- */

  const sheet = await evaluate(`(() => ({
    shown: !document.getElementById('sheet').hidden,
    text: document.getElementById('sheet-text').value,
    folded: document.getElementById('sheet-more').open,
    button: document.getElementById('sheet-btn').textContent
  }))()`);
  const sheetLines = sheet.text.split('\n').filter((line) => line.trim());
  check('the summary offers a study sheet', sheet.shown && /^RankPulse study sheet$/.test(sheetLines[0]), JSON.stringify(sheet).slice(0, 200));
  check('it names the chapter and the day', /Life Processes/.test(sheetLines[1]) && /\d+ \w+ \d{4}/.test(sheetLines[1]), sheetLines[1]);
  check('it counts the questions it came from',
    /^\d+ questions?, \d+ follow-ups?\. Concept grip \d+% of \d+ concepts? reached/.test(sheetLines[2]), sheetLines[2]);
  check('it says what each answer missed', /Still missing: /.test(sheet.text) && /A full answer needs: /.test(sheet.text), sheet.text.slice(0, 600));
  check('and it lays the patch out day by day',
    /THE NEXT \d+ DAY/.test(sheet.text) && /Day 1 · \w{3} \d+ \w{3} · /.test(sheet.text), sheet.text.slice(-500));
  check('the sheet is folded away until it is asked for', sheet.folded === false);

  const copied = await evaluate(`(async () => {
    window.__copied = null;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: function (t) { window.__copied = t; return Promise.resolve(); } }
    });
    document.getElementById('sheet-btn').click();
    await new Promise((r) => setTimeout(r, 90));
    return {
      copied: window.__copied,
      status: document.getElementById('sheet-status').textContent,
      folded: document.getElementById('sheet-more').open
    };
  })()`);
  check('one click copies the whole sheet', copied.copied === sheet.text, JSON.stringify(copied).slice(0, 220));
  check('and it says so without unfolding anything', /Copied/.test(copied.status) && copied.folded === false, JSON.stringify(copied).slice(0, 220));

  const blocked = await evaluate(`(async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: function () { return Promise.reject(new Error('blocked')); } }
    });
    document.execCommand = function () { return false; };
    document.getElementById('sheet-btn').click();
    await new Promise((r) => setTimeout(r, 140));
    const box = document.getElementById('sheet-text');
    return {
      status: document.getElementById('sheet-status').textContent,
      folded: document.getElementById('sheet-more').open,
      visible: box.getClientRects().length > 0,
      selected: box.selectionStart === 0 && box.selectionEnd === box.value.length,
      tall: box.offsetHeight,
      words: box.scrollHeight,
      at: box.scrollTop
    };
  })()`);
  check('a browser that refuses the clipboard gets the text on screen', blocked.folded && blocked.visible, JSON.stringify(blocked));
  check('with the whole sheet selected for a manual copy', blocked.selected, JSON.stringify(blocked));
  check('and a line saying what to do', /select it and copy/.test(blocked.status), blocked.status);

  /* a clipboard that neither resolves nor rejects must not leave the button
     silent: the text is offered anyway, after a moment */
  const hung = await evaluate(`(async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: function () { return new Promise(function () {}); } }
    });
    document.execCommand = function () { return false; };
    document.getElementById('sheet-btn').click();
    await new Promise((r) => setTimeout(r, 1500));
    return {
      status: document.getElementById('sheet-status').textContent,
      folded: document.getElementById('sheet-more').open
    };
  })()`);
  check('a clipboard that never answers still hands the sheet over', hung.folded && /did not answer/.test(hung.status), JSON.stringify(hung));
  check('the box is as tall as the sheet, and opens at the top', blocked.tall >= blocked.words - 4 && blocked.at === 0, JSON.stringify(blocked));
  await shot('06b-study-sheet-390');

  await evaluate('document.getElementById("again-btn").click()');
  await until('!document.getElementById("start-screen").hidden', 'back to start again');
  await evaluate('document.getElementById("start-btn").click()');
  await until('document.getElementById("question").textContent.length > 10', 'third session question');
  await evaluate('document.getElementById("end-btn").click()');
  await until('!document.getElementById("summary-screen").hidden', 'empty summary');
  const empty = await evaluate(`(() => ({
    count: document.getElementById('summary-count').textContent,
    countWord: document.getElementById('summary-count-word').textContent,
    gripHidden: document.getElementById('summary-grip').hidden,
    lineHidden: document.getElementById('summary-line').hidden,
    ringHidden: document.getElementById('summary-ring-wrap').hidden,
    sheetHidden: document.getElementById('sheet').hidden,
    drawnHidden: document.getElementById('drawn').hidden,
    weak: document.getElementById('summary-weak').textContent,
    states: Array.from(document.querySelectorAll('#summary-panel .concept')).map((r) => r.dataset.state)
  }))()`);
  check('an empty session shows no grip figure', empty.gripHidden, JSON.stringify(empty));
  check('and no count of nothing', empty.lineHidden, JSON.stringify(empty));
  check('and no score ring', empty.ringHidden, JSON.stringify(empty));
  check('and no study sheet to copy', empty.sheetHidden, JSON.stringify(empty));
  check('a session ended before answering counts no questions', empty.count === '0' && empty.countWord === 'questions', JSON.stringify(empty));
  check('an empty session says there is nothing to score', /nothing to score yet/.test(empty.weak), empty.weak);
  check('an empty session leaves every bar unasked', empty.states.every((s) => s === 'unasked'), empty.states.join(','));
  check('an empty session draws nothing rather than a placeholder', empty.drawnHidden === true, JSON.stringify(empty).slice(0, 140));
  await shot('08-empty-summary-390');

  /* ending mid-question counts the answers, not the questions on screen */
  await evaluate('document.getElementById("again-btn").click()');
  await until('!document.getElementById("start-screen").hidden', 'back to start for the counter check');
  const afterRestart = await evaluate(`(() => {
    const vis = (el) => !!el && el.getClientRects().length > 0 && (typeof el.checkVisibility === 'function' ? el.checkVisibility() : true);
    return {
      start: vis(document.getElementById('start-screen')),
      summary: vis(document.getElementById('summary-screen')),
      viva: vis(document.getElementById('viva-screen')),
      drawn: vis(document.getElementById('drawn')),
      explain: vis(document.getElementById('explain')),
      chapter: document.getElementById('chapter').value,
      chapterText: document.getElementById('chapter').selectedOptions[0].textContent
    };
  })()`);
  check('a finished session leaves nothing visible on the start screen',
    afterRestart.start && !afterRestart.summary && !afterRestart.viva && !afterRestart.drawn && !afterRestart.explain, JSON.stringify(afterRestart));
  check('the chapter stays defaulted to Life Processes, Class 10',
    afterRestart.chapter === 'life-processes' && /Life Processes/.test(afterRestart.chapterText), JSON.stringify({ v: afterRestart.chapter, t: afterRestart.chapterText }));

  await evaluate('document.getElementById("start-btn").click()');
  await until('document.getElementById("question").textContent.length > 10', 'counter check question');
  const firstQuestion = await evaluate('document.getElementById("question").textContent');
  await evaluate(`(() => { const a = document.getElementById('answer'); a.value = ${JSON.stringify('It pushes out pseudopodia to engulf the food into a food vacuole where enzymes digest it inside the cell.')}; document.getElementById('send-btn').click(); })()`);
  await until('document.getElementById("question").textContent !== ' + JSON.stringify(firstQuestion), 'second question on screen');
  await evaluate('document.getElementById("end-btn").click()');
  await until('!document.getElementById("summary-screen").hidden', 'summary after one answer');
  const oneAnswer = await evaluate(`(() => ({
    count: document.getElementById('summary-count').textContent,
    counter: document.getElementById('counter').textContent
  }))()`);
  check('one answer, ended on the next question, counts one', oneAnswer.count === '1', JSON.stringify(oneAnswer));
  check('the question on screen was number two', /Question 2/.test(oneAnswer.counter), oneAnswer.counter);

  /* ---------- skip ---------- */

  await evaluate('document.getElementById("again-btn").click()');
  await until('!document.getElementById("start-screen").hidden', 'back to start for skip');
  await evaluate('document.getElementById("start-btn").click()');
  await until('document.getElementById("question").textContent.length > 10', 'the question to skip');
  const beforeSkip = await evaluate(`(() => ({
    counter: document.getElementById('counter').textContent,
    q: document.getElementById('question').textContent,
    sameRow: document.getElementById('skip-btn').closest('.row') === document.getElementById('send-btn').closest('.row')
  }))()`);
  check('Skip sits next to Send answer', beforeSkip.sameRow);
  await evaluate('document.getElementById("answer").value = "half a thought I did not finish"');
  await evaluate('document.getElementById("skip-btn").click()');
  await sleep(160);
  const afterSkip = await evaluate(`(() => ({
    counter: document.getElementById('counter').textContent,
    q: document.getElementById('question').textContent,
    kind: document.getElementById('question').dataset.kind,
    states: Array.from(document.querySelectorAll('#panel .concept')).map((r) => r.dataset.state),
    transcript: document.getElementById('transcript').textContent
  }))()`);
  check('skipping moves straight to the next question', afterSkip.q !== beforeSkip.q && afterSkip.kind === 'question', JSON.stringify({ before: beforeSkip.counter, after: afterSkip.counter, kind: afterSkip.kind }).slice(0, 160));
  check('the counter follows the questions asked, not the answers given', afterSkip.counter === 'Question 2', afterSkip.counter);
  check('a skipped question is not scored', afterSkip.states.every((s) => s === 'unasked'), afterSkip.states.join(','));
  check('the skipped question says so in the transcript', /\(skipped\)/.test(afterSkip.transcript), afterSkip.transcript.slice(0, 140));
  const boxAfterSkip = await evaluate('document.getElementById("answer").value');
  check('skipping clears the box for the next question', boxAfterSkip === '', JSON.stringify(boxAfterSkip));
  await shot('05b-after-skip-390');
  await evaluate('document.getElementById("end-btn").click()');
  await until('!document.getElementById("summary-screen").hidden', 'summary after a skip');
  const skipSummary = await evaluate(`(() => ({
    count: document.getElementById('summary-count').textContent,
    weak: document.getElementById('summary-weak').textContent
  }))()`);
  check('a session of one skip counts no answered questions', skipSummary.count === '0', JSON.stringify(skipSummary));
  check('and it says there is nothing to score', /nothing to score yet/.test(skipSummary.weak), skipSummary.weak);

  /* ---------- the explanation after an answer ---------- */

  await evaluate('document.getElementById("again-btn").click()');
  await until('!document.getElementById("start-screen").hidden', 'back to start for the explanation');
  await evaluate('document.getElementById("start-btn").click()');
  await until('document.getElementById("question").textContent.length > 10', 'the first question again');
  check('nothing is explained before an answer', await evaluate('document.getElementById("explain").hidden'));

  await evaluate(`(() => {
    const box = document.getElementById('answer');
    box.value = 'It pushes out pseudopodia, the food is engulfed into a food vacuole, and digestion is intracellular.';
    document.getElementById('send-btn').click();
  })()`);
  await sleep(250);
  await until('!document.getElementById("send-btn").disabled', 'the follow-up question');
  const afterFirstAnswer = await evaluate(`(() => ({
    kind: document.getElementById('question').dataset.kind,
    hidden: document.getElementById('explain').hidden
  }))()`);
  check('a follow-up on the same concept does not draw the answer', afterFirstAnswer.kind === 'pushback' && afterFirstAnswer.hidden === true, JSON.stringify(afterFirstAnswer));

  await evaluate(`(() => {
    const box = document.getElementById('answer');
    box.value = 'It pushes out pseudopodia, the food is engulfed into a food vacuole, and digestion is intracellular, so the enzymes work inside the cell.';
    document.getElementById('send-btn').click();
  })()`);
  await sleep(250);
  await until('!document.getElementById("send-btn").disabled', 'the next concept');
  const explained = await evaluate(`(() => ({
    hidden: document.getElementById('explain').hidden,
    concept: document.getElementById('explain-concept').textContent,
    ideas: document.getElementById('explain-ideas').textContent,
    svg: !!document.querySelector('#explain-drawn svg'),
    labels: document.querySelectorAll('#explain-drawn svg text').length,
    animated: Array.from(document.querySelectorAll('#explain-drawn .dg-svg *')).filter((el) => getComputedStyle(el).animationName !== 'none').length,
    visible: (() => { const e = document.getElementById('explain'); return e.getClientRects().length > 0 && e.checkVisibility(); })()
  }))()`);
  check('once the examiner moves on, the drawing appears under its words', explained.hidden === false && explained.svg && explained.visible, JSON.stringify(explained).slice(0, 140));
  check('the explanation names the concept just answered', /Nutrition in Amoeba/.test(explained.concept), explained.concept);
  check('and says what a full answer carries', /A full answer carries pseudopodia, vacuole, intracellular and engulf/.test(explained.ideas), explained.ideas);
  check('the drawing under the explanation is labelled and moving', explained.labels >= 3 && explained.animated >= 3, JSON.stringify(explained).slice(0, 140));

  const boxAfterAnswer = await evaluate('document.getElementById("answer").value');
  check('the answer box is empty when the next question loads', boxAfterAnswer === '', JSON.stringify(boxAfterAnswer));
  await shot('05c-explanation-390');

  /* ---------- voice ---------- */

  await evaluate('document.getElementById("again-btn").click()');
  await until('!document.getElementById("start-screen").hidden', 'back to start for voice');
  const saidBefore = await evaluate('window.RANKPULSE_VOICE.said.length');
  await evaluate('document.getElementById("start-btn").click()');
  await until('document.getElementById("question").textContent.length > 10', 'voice question');
  const spokenFirst = await evaluate('({ said: window.RANKPULSE_VOICE.said.slice(), q: document.getElementById("question").textContent })');
  check('the question is read out loud',
    spokenFirst.said.length === saidBefore + 1 && spokenFirst.said[spokenFirst.said.length - 1] === spokenFirst.q,
    JSON.stringify({ before: saidBefore, count: spokenFirst.said.length }).slice(0, 120));

  check('the microphone button is on the viva screen', await evaluate('!document.getElementById("mic-btn").hidden'));
  await evaluate('document.getElementById("mic-btn").click()');
  await sleep(120);
  const listening = await evaluate('({ label: document.getElementById("mic-btn").textContent, on: document.getElementById("mic-btn").classList.contains("listening"), listened: window.RANKPULSE_VOICE.listened, hasHandlers: !!window.RANKPULSE_VOICE.handlers })');
  check('pressing it starts listening and says so', listening.on && /Listening/.test(listening.label) && listening.listened === 1, JSON.stringify(listening));
  check('the app handed the listener its callbacks', listening.hasHandlers, JSON.stringify(listening));

  /* what the browser does when the student stops talking */
  await evaluate(`window.RANKPULSE_VOICE.handlers.interim('It pushes out pseudopodia')`);
  check('a half-heard answer fills the box', await evaluate('document.getElementById("answer").value').then((v) => v === 'It pushes out pseudopodia'));
  await evaluate(`window.RANKPULSE_VOICE.handlers.final('It pushes out pseudopodia to engulf the food into a food vacule where enzymes digest it inside the cell.')`);
  await sleep(160);
  const heard = await evaluate(`(() => ({
    box: document.getElementById('answer').value,
    counter: document.getElementById('counter').textContent,
    editable: !document.getElementById('answer').readOnly && !document.getElementById('answer').disabled,
    mic: document.getElementById('mic-btn').textContent,
    on: document.getElementById('mic-btn').classList.contains('listening'),
    status: document.getElementById('status').textContent,
    transcript: document.getElementById('transcript').textContent
  }))()`);
  check('a spoken answer lands in the box', /food vacule/.test(heard.box), heard.box.slice(0, 120));
  check('and it is not sent on its own', heard.counter === 'Question 1' && heard.transcript.indexOf('vacule') === -1, JSON.stringify({ counter: heard.counter }).slice(0, 120));
  check('the box stays editable so a misheard word can be fixed', heard.editable);
  check('the student is asked to check the words and send', /Send answer/.test(heard.status), heard.status);
  check('the microphone goes back to rest', !heard.on && heard.mic === 'Answer out loud', heard.mic);

  /* the misheard word, fixed by hand, then sent */
  await evaluate(`(() => { const b = document.getElementById('answer'); b.value = b.value.replace('food vacule', 'food vacuole'); })()`);
  await evaluate('document.getElementById("send-btn").click()');
  await until('document.getElementById("counter").textContent === "Question 2 · follow-up"', 'the spoken answer after Send');
  const afterSpeech = await evaluate('({ counter: document.getElementById("counter").textContent, transcript: document.getElementById("transcript").textContent })');
  check('sending the spoken answer moves the viva on', /Question 2/.test(afterSpeech.counter), afterSpeech.counter);
  check('the corrected words are what reaches the transcript', afterSpeech.transcript.indexOf('food vacuole') !== -1 && afterSpeech.transcript.indexOf('vacule') === -1, afterSpeech.transcript.slice(-140));
  const boxAfterSpeech = await evaluate('document.getElementById("answer").value');
  check('a sent spoken answer leaves an empty box', boxAfterSpeech === '', JSON.stringify(boxAfterSpeech));

  /* the switch turns the reading out loud off */
  const saidBeforeToggle = await evaluate('window.RANKPULSE_VOICE.said.length');
  await evaluate('document.getElementById("speak-toggle").checked = false; document.getElementById("speak-toggle").dispatchEvent(new Event("change"))');
  await evaluate('document.getElementById("answer").value = "Something typed instead."');
  await evaluate('document.getElementById("send-btn").click()');
  await until('document.getElementById("counter").textContent === "Question 3 · follow-up"', 'third question after the toggle');
  const saidAfter = await evaluate('window.RANKPULSE_VOICE.said.length');
  check('with the switch off the next question is silent', saidAfter === saidBeforeToggle, saidAfter + ' vs ' + saidBeforeToggle);

  const headerLines = await evaluate(`(() => {
    const lines = (el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.top))).size;
    };
    return {
      counter: lines(document.getElementById('counter')),
      counterText: document.getElementById('counter').textContent,
      end: lines(document.getElementById('end-btn')),
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth
    };
  })()`);
  check('the question counter stays on one line at phone width', headerLines.counter === 1, JSON.stringify(headerLines));
  check('the end button stays on one line at phone width', headerLines.end === 1, JSON.stringify(headerLines));
  check('and the header does not push the page sideways', headerLines.overflow === false, JSON.stringify(headerLines));

  /* a browser with no speech at all */
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.RANKPULSE_VOICE = { canSpeak: false, canListen: false, speak: function () { return Promise.resolve(false); }, listen: function () { return null; }, stop: function () {} };' });
  await send('Page.navigate', { url: URL_BASE + '?run=' + Date.now() });
  await until('document.readyState === "complete" && !!window.RankPulse && !!document.getElementById("chapter")', 'page load without speech');
  const noVoice = await evaluate('({ micHidden: document.getElementById("mic-btn").hidden, toggleOff: document.getElementById("speak-toggle").checked === false && document.getElementById("speak-toggle").disabled })');
  check('a browser without a microphone gets no microphone button', noVoice.micHidden, JSON.stringify(noVoice));
  check('and the read-aloud switch is off and disabled', noVoice.toggleOff, JSON.stringify(noVoice));

  /* nothing long is cut off inside a fixed-width control */
  const clipped = await evaluate(`(() => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    return Array.from(document.querySelectorAll('select')).filter((sel) => !sel.hidden && sel.offsetParent !== null).map((sel) => {
      const style = getComputedStyle(sel);
      ctx.font = style.font;
      const text = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].text : '';
      const room = sel.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      return { text, room: Math.round(room), needs: Math.ceil(ctx.measureText(text).width), clipped: ctx.measureText(text).width > room };
    });
  })()`);
  check('no visible select clips its longest label', clipped.every((s) => !s.clipped), JSON.stringify(clipped));

  /* the model's mark comes back with nothing it can quote: the panel has to say
     so, and the turn still has to score, from the keywords. The service is
     stubbed here so the check is about the app, not the network. */
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.RANKPULSE_VIVA_PROXY = 'https://stub.invalid/api/viva';
    window.__markCalls = 0;
    window.fetch = function (url) {
      var u = String(url);
      var reply = function (body) {
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      };
      if (u.indexOf('viva-mark') !== -1) {
        window.__markCalls += 1;
        return reply({ ok: true, data: { credited: [], rejected: 2 } });
      }
      return reply({ ok: true, data: { question: 'What does an Amoeba push out to take in food?', kind: 'question', concept: 'Nutrition in Amoeba' } });
    };
  ` });
  await send('Page.navigate', { url: URL_BASE + '?run=' + Date.now() });
  await until('document.readyState === "complete" && !!window.RankPulse && !!document.getElementById("chapter")', 'page load with a stubbed service');
  const keyWithService = await evaluate('(() => { const b = document.getElementById("advanced"); return !!b && !b.hidden && !!document.querySelector("#advanced #key"); })()');
  check('with the shared service on, the own-key box is still there under Advanced', keyWithService);
  await evaluate('document.getElementById("start-btn").click()');
  await until('document.getElementById("question").textContent.length > 10', 'first question from the stub');
  await evaluate('document.getElementById("answer").value = "It pushes out pseudopodia, and the food ends up in a food vacuole where it is digested."');
  await evaluate('document.getElementById("send-btn").click()');
  await until('window.__markCalls > 0', 'the mark call');
  const unquoted = await evaluate(`(() => {
    const row = document.querySelector('[data-concept-id="amoeba-nutrition"]');
    const ev = row ? row.querySelector('.concept-evidence') : null;
    return {
      text: ev ? ev.textContent : '',
      hidden: ev ? ev.hidden : true,
      state: row ? row.dataset.state : '',
      fill: row && row.querySelector('.concept-fill') ? row.querySelector('.concept-fill').style.width : ''
    };
  })()`);
  check('the panel says the examiner could not quote the answer', /could not quote anything from this answer/.test(unquoted.text), JSON.stringify(unquoted));
  check('and the line is shown, not hidden', unquoted.hidden === false, JSON.stringify(unquoted));
  check('the turn still scored, from the keywords', unquoted.state !== 'unasked' && unquoted.fill !== '' && unquoted.fill !== '0%', JSON.stringify(unquoted));
  await shot('07-unquoted-note');

  /* the question route fails but the marking route works: the questions fall
     back to the built-in examiner, and marking keeps going. One slow question
     must not cost the student the quotes behind their marks. */
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.RANKPULSE_VIVA_PROXY = 'https://stub.invalid/api/viva';
    window.fetch = function (url) {
      var u = String(url);
      var reply = function (status, body) {
        return Promise.resolve(new Response(JSON.stringify(body), { status: status, headers: { 'Content-Type': 'application/json' } }));
      };
      if (u.indexOf('viva-mark') !== -1) {
        return reply(200, { ok: true, data: { credited: [{ idea: 'pseudopodia', quote: 'pseudopodia' }], rejected: 0 } });
      }
      return reply(502, { ok: false, error: 'the service is down' });
    };
  ` });
  await send('Page.navigate', { url: URL_BASE + '?run=' + Date.now() });
  await until('document.readyState === "complete" && !!window.RankPulse && !!document.getElementById("chapter")', 'page load with the question route down');
  await evaluate('document.getElementById("start-btn").click()');
  await until('document.getElementById("question").textContent.length > 10', 'a built-in question');
  await evaluate('document.getElementById("answer").value = "It pushes out pseudopodia to engulf the food."');
  await evaluate('document.getElementById("send-btn").click()');
  await until(`(() => { const q = document.querySelector('#panel .concept-evidence q'); return !!q; })()`, 'a quoted mark after the question route failed', 10000).catch(() => {});
  const afterQuestionFail = await evaluate(`(() => {
    const row = document.querySelector('[data-concept-id="amoeba-nutrition"]');
    const q = row ? row.querySelector('.concept-evidence q') : null;
    return { quote: q ? q.textContent : '', status: document.getElementById('status').textContent };
  })()`);
  check('a failed question route does not stop the marking route', /pseudopodia/i.test(afterQuestionFail.quote), JSON.stringify(afterQuestionFail));
  check('and the student is told the questions fell back', /built-in examiner/i.test(afterQuestionFail.status), JSON.stringify(afterQuestionFail));

  /* a skipped question reaches the model as skipped, so the model moves on
     instead of probing an answer nobody gave */
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.RANKPULSE_VIVA_PROXY = 'https://stub.invalid/api/viva';
    window.__bodies = [];
    window.fetch = function (url, opts) {
      window.__bodies.push(JSON.parse(String((opts && opts.body) || '{}')));
      return Promise.resolve(new Response(JSON.stringify({
        ok: true,
        data: { question: 'Mock ' + window.__bodies.length + ': what comes next in the leaf?', kind: 'question', concept: 'Gas exchange in a leaf' }
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    };
  ` });
  await send('Page.navigate', { url: URL_BASE + '?run=' + Date.now() });
  await until('document.readyState === "complete" && !!window.RankPulse && !!document.getElementById("chapter")', 'page load for the skipped turn');
  await evaluate('document.getElementById("start-btn").click()');
  await until('window.__bodies.length > 0 && document.getElementById("question").textContent.length > 5', 'the opening question from the stub');
  await evaluate('document.getElementById("skip-btn").click()');
  await until('window.__bodies.length > 1', 'the request after the skip');
  const skippedTurn = await evaluate('JSON.stringify((window.__bodies[1].transcript || [])[0] || {})');
  const parsedSkip = JSON.parse(skippedTurn);
  check('the model is told the question was skipped', parsedSkip.answer === '(skipped)', skippedTurn.slice(0, 160));
  check('and the skipped turn is flagged', parsedSkip.skipped === true, skippedTurn.slice(0, 160));

  /* the reading voice: Chrome ships only US and UK English, so the order the
     app picks in decides what a student hears. */
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    /* an earlier pass left its own voice stand-in on the window; this pass
       wants the real code path with a stubbed speechSynthesis instead */
    try { delete window.RANKPULSE_VOICE; } catch (e) {}
    window.RANKPULSE_VOICE = undefined;
    window.__voiceList = [];
    window.__spoken = null;
    var Utterance = function (text) { this.text = text; this.voice = null; this.lang = ''; };
    var stub = {
      getVoices: function () { return (window.__voiceList && window.__voiceList.length) ? window.__voiceList : (window.__initialVoices || []); },
      speak: function (u) {
        window.__spoken = { text: u.text, lang: u.lang, voice: u.voice && u.voice.name, voiceLang: u.voice && u.voice.lang };
        setTimeout(function () { u.onend && u.onend(); }, 5);
      },
      cancel: function () {},
      onvoiceschanged: null
    };
    /* both are getter-only on window, so assignment silently does nothing */
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance, configurable: true, writable: true });
    Object.defineProperty(window, 'speechSynthesis', { value: stub, configurable: true, writable: true });
  ` });
  await send('Page.navigate', { url: URL_BASE + '?voice=' + Date.now() });
  await until('document.readyState === "complete" && !!window.RankPulse && !!document.getElementById("start-btn")', 'page load for the voice checks');

  async function spokenWith(list, label) {
    await send('Page.navigate', { url: URL_BASE + '?voice=' + Date.now() });
    await until('document.readyState === "complete" && !!document.getElementById("start-btn")', 'page load for ' + label);
    await evaluate(`window.__voiceList = ${JSON.stringify(list)};`);
    await evaluate('document.getElementById("speak-toggle").checked = true');
    await evaluate('document.getElementById("start-btn").click()');
    await until('document.getElementById("question").textContent.length > 10', 'a question, ' + label, 30000);
    try {
      await until('window.__spoken !== null', 'the question to be spoken, ' + label, 10000);
    } catch (e) {
      console.log('DIAG', label, JSON.stringify(await evaluate(`({
        spoken: window.__spoken, voices: (window.__voiceList || []).length,
        synth: typeof window.speechSynthesis,
        getVoices: typeof ((window.speechSynthesis || {}).getVoices),
        canSpeak: window.RankPulse && window.RankPulse.voice ? window.RankPulse.voice.canSpeak() : 'no voice',
        toggle: (document.getElementById('speak-toggle') || {}).checked,
        q: document.getElementById('question').textContent.slice(0, 40)
      })`)));
      throw e;
    }
    return evaluate('window.__spoken');
  }

  const usOnly = await spokenWith([
    { name: 'Google US English', lang: 'en-US' },
    { name: 'Google UK English Female', lang: 'en-GB' },
    { name: 'Google UK English Male', lang: 'en-GB' }
  ], 'US and UK English');
  check('with no Indian voice it picks UK English over US', usOnly.voiceLang === 'en-GB', JSON.stringify(usOnly));

  const indian = await spokenWith([
    { name: 'Google US English', lang: 'en-US' },
    { name: 'English India', lang: 'en_in' }
  ], 'an Indian voice written the Android way');
  check('an Indian voice written en_in is still chosen', /^en[-_]in$/i.test(indian.voiceLang || ''), JSON.stringify(indian));

  const onlyUs = await spokenWith([{ name: 'Google US English', lang: 'en-US' }], 'US English only');
  check('with only US English it still speaks', onlyUs.voiceLang === 'en-US', JSON.stringify(onlyUs));

  /* the picker: offered only where the page really has a choice */
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.__initialVoices = [
      { name: 'Google US English', lang: 'en-US', voiceURI: 'Google US English' },
      { name: 'Google UK English Female', lang: 'en-GB', voiceURI: 'Google UK English Female' },
      { name: 'Google UK English Male', lang: 'en-GB', voiceURI: 'Google UK English Male' }
    ];
  ` });
  await evaluate('window.localStorage.removeItem("rankpulse.voice")');
  await send('Page.navigate', { url: URL_BASE + '?picker=' + Date.now() });
  await until('document.readyState === "complete" && !!document.getElementById("start-btn")', 'page load with several voices');
  const picker = await evaluate(`(() => {
    const sel = document.getElementById('voice');
    return {
      hidden: sel ? sel.hidden : null,
      labelHidden: (document.getElementById('voice-label') || {}).hidden,
      hearHidden: (document.getElementById('voice-hear') || {}).hidden,
      options: sel ? Array.from(sel.options).map(o => o.value) : [],
      selected: sel ? sel.value : null
    };
  })()`);
  check('with several English voices a picker is offered', picker.hidden === false && picker.options.length === 3, JSON.stringify(picker));
  check('it starts on the voice the app would have used', picker.selected === 'Google UK English Female', JSON.stringify(picker));

  const picked = await evaluate(`(async () => {
    const sel = document.getElementById('voice');
    sel.value = 'Google US English';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 150));
    return { spoken: window.__spoken, saved: window.localStorage.getItem('rankpulse.voice') };
  })()`);
  check('choosing a voice speaks that one', picked.spoken && picked.spoken.voice === 'Google US English', JSON.stringify(picked));
  check('and the choice is remembered', picked.saved === 'Google US English', JSON.stringify(picked));

  await send('Page.navigate', { url: URL_BASE + '?picker=' + Date.now() });
  await until('document.readyState === "complete" && !!document.getElementById("start-btn")', 'reload after choosing a voice');
  const kept = await evaluate('document.getElementById("voice").value');
  check('the choice survives a reload', kept === 'Google US English', kept);

  /* on Android the page does not choose the voice, so it says so instead of
     offering a picker that would be ignored */
  await send('Emulation.setUserAgentOverride', {
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36'
  });
  await send('Page.navigate', { url: URL_BASE + '?android=' + Date.now() });
  await until('document.readyState === "complete" && !!document.getElementById("start-btn")', 'page load on an Android user agent');
  const hint = await evaluate(`(() => {
    const h = document.getElementById('voice-hint');
    return h ? { hidden: h.hidden, text: h.textContent } : null;
  })()`);
  check('on Android the page says the phone chooses the voice', hint && hint.hidden === false && /text-to-speech/i.test(hint.text), JSON.stringify(hint));
  await send('Emulation.setUserAgentOverride', { userAgent: '' });

  /* the listening cue: a tone when the microphone actually comes up, never on
     the press, and never over the examiner */
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    try { delete window.RANKPULSE_VOICE; } catch (e) {}
    window.RANKPULSE_VOICE = undefined;
    window.__tones = [];
    window.__speaking = false;
    window.__micStarts = 0;
    var FakeCtx = function () { this.currentTime = 0; this.state = 'running'; this.destination = {}; };
    FakeCtx.prototype.createOscillator = function () {
      var osc = { type: '', frequency: { value: 0 }, connect: function () {}, start: function () {}, stop: function () {} };
      window.__tones.push(osc);
      return osc;
    };
    FakeCtx.prototype.createGain = function () {
      return { gain: { setValueAtTime: function () {}, linearRampToValueAtTime: function () {} }, connect: function () {} };
    };
    FakeCtx.prototype.resume = function () { this.state = 'running'; };
    Object.defineProperty(window, 'AudioContext', { value: FakeCtx, configurable: true, writable: true });
    var Rec = function () {
      var self = this;
      this.start = function () {
        window.__micStarts += 1;
        setTimeout(function () { self.onstart && self.onstart(); }, 60);
      };
      this.stop = function () { setTimeout(function () { self.onend && self.onend(); }, 0); };
    };
    Object.defineProperty(window, 'SpeechRecognition', { value: Rec, configurable: true, writable: true });
    Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined, configurable: true, writable: true });
    var synthStub = {
      get speaking() { return window.__speaking; },
      getVoices: function () { return []; },
      speak: function (u) { setTimeout(function () { u.onend && u.onend(); }, 5); },
      cancel: function () {}
    };
    Object.defineProperty(window, 'speechSynthesis', { value: synthStub, configurable: true, writable: true });
  ` });
  await send('Page.navigate', { url: URL_BASE + '?cue=' + Date.now() });
  await until('document.readyState === "complete" && !!document.getElementById("start-btn")', 'page load for the cue');
  await evaluate('document.getElementById("start-btn").click()');
  await until('document.getElementById("question").textContent.length > 10', 'a question before the cue check', 30000);
  await evaluate('window.__tones = []; window.__speaking = false; document.getElementById("mic-btn").click()');
  const onPress = await evaluate('window.__tones.length');
  check('no tone on the press itself', onPress === 0, String(onPress));
  await until('window.__tones.length > 0', 'the cue after the microphone comes up', 5000);
  const cue = await evaluate('({ count: window.__tones.length, notes: window.__tones.map(t => t.frequency.value), types: window.__tones.map(t => t.type) })');
  check('the cue is two notes, a fourth apart, when the mic is live', cue.count === 2 && cue.notes[0] === 660 && cue.notes[1] === 880 && cue.types.every(t => t === 'sine'), JSON.stringify(cue));

  await evaluate('document.getElementById("mic-btn").click()');
  await sleep(200);
  await evaluate('window.__tones = []; window.__speaking = true; document.getElementById("mic-btn").click()');
  await sleep(400);
  const duringSpeech = await evaluate('window.__tones.length');
  check('no cue while the examiner is speaking', duringSpeech === 0, String(duringSpeech));
  await evaluate('window.__speaking = false');

  /* ---------- the home dashboard (2 Jan 2027) ---------- */

  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.RANKPULSE_VIVA_PROXY = "";' });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Page.navigate', { url: URL_BASE + '?dash=1' });
  await until('document.readyState === "complete" && !!window.RankPulse', 'page load for the dashboard');
  await evaluate('window.localStorage.removeItem("rankpulse.progress.v1")');
  await send('Page.navigate', { url: URL_BASE + '?dash=2' });
  await until('document.readyState === "complete" && !!window.RankPulse', 'clean page load for the dashboard');

  const emptyDash = await evaluate(`(() => ({
    empty: !document.getElementById('dash-empty').hidden,
    emptyText: document.getElementById('dash-empty').textContent,
    stats: !document.getElementById('dash-stats').hidden,
    plan: !document.getElementById('dash-plan').hidden,
    mastery: !document.getElementById('dash-mastery').hidden,
    progress: !document.getElementById('dash-progress').hidden,
    saved: !document.getElementById('dash-saved').hidden
  }))()`);
  check('a first-time home shows no numbers at all',
    !emptyDash.stats && !emptyDash.plan && !emptyDash.mastery && !emptyDash.progress && !emptyDash.saved,
    JSON.stringify(emptyDash));
  check('and it says why, in one line', emptyDash.empty && /none of it is a sample/.test(emptyDash.emptyText), emptyDash.emptyText);
  await shot('09-home-empty-390');

  /* a real session: four thin answers, then the session is ended */
  await evaluate('document.getElementById("start-btn").click()');
  await until('document.getElementById("question").textContent.length > 10', 'a question from the clean home');
  for (let i = 0; i < 4; i += 1) {
    await evaluate(`(() => { document.getElementById('answer').value = 'It just happens somehow.'; document.getElementById('send-btn').click(); })()`);
    await sleep(160);
    await until('!document.getElementById("send-btn").disabled', 'thin answer ' + i);
  }
  await evaluate('document.getElementById("end-btn").click()');
  await until('!document.getElementById("summary-screen").hidden', 'summary of the thin session');
  await evaluate('document.getElementById("again-btn").click()');
  await until('!document.getElementById("start-screen").hidden', 'home after the session');
  await sleep(150);

  const home = await evaluate(`(() => ({
    streak: document.getElementById('stat-streak').textContent,
    sessions: document.getElementById('stat-sessions').textContent,
    mastery: document.getElementById('stat-mastery').textContent,
    statsShown: !document.getElementById('dash-stats').hidden,
    emptyHidden: document.getElementById('dash-empty').hidden,
    planShown: !document.getElementById('dash-plan').hidden,
    planMeta: document.getElementById('plan-meta').textContent,
    planItems: Array.from(document.querySelectorAll('#plan-items .plan-item')).map((li) => li.textContent),
    masteryShown: !document.getElementById('dash-mastery').hidden,
    masteryRows: Array.from(document.querySelectorAll('#mastery-rows .concept')).map((r) => ({
      name: r.querySelector('.concept-name').textContent,
      state: r.dataset.state,
      fill: r.querySelector('.concept-fill').style.width
    })),
    bars: document.querySelectorAll('#progress-chart .chart-bar').length,
    chartLabel: document.getElementById('progress-chart').getAttribute('aria-label'),
    saved: document.getElementById('saved-line').textContent,
    stored: JSON.parse(window.localStorage.getItem('rankpulse.progress.v1') || 'null')
  }))()`);
  check('the home counts the session that was just ended', home.statsShown && home.sessions === '1', home.sessions);
  check('and the day it was answered', home.streak === '1', home.streak);
  check('the empty line is gone', home.emptyHidden === true);
  check('mastery is a real figure, not a placeholder', /^\d+%$/.test(home.mastery), home.mastery);
  check('the plan names its day', /^Day 1 of 7$/.test(home.planMeta), home.planMeta);
  check('and holds up to three things to do', home.planShown && home.planItems.length >= 1 && home.planItems.length <= 3, String(home.planItems.length));
  check('each plan item is a task, not a label', home.planItems.every((t) => t.length > 40), JSON.stringify(home.planItems).slice(0, 140));
  check('mastery has a row per chapter', home.masteryRows.length === 1 && /Life Processes/.test(home.masteryRows[0].name), JSON.stringify(home.masteryRows));
  check('the mastery bar is filled from the marks', home.masteryRows[0].fill !== '', home.masteryRows[0].fill);
  check('the chart has one bar per session', home.bars === 1, String(home.bars));
  check('the chart says what it is showing', /per cent/.test(home.chartLabel || ''), home.chartLabel);
  check('the saved note says where the numbers live', /this browser only/.test(home.saved), home.saved);
  check('nothing was written down that was not answered',
    home.stored && home.stored.sessions.length === 1 && home.stored.sessions[0].questions === 4,
    JSON.stringify(home.stored && home.stored.sessions[0] && home.stored.sessions[0].questions));
  await shot('10-home-after-session-390');

  /* the patch length, from the home screen */
  await evaluate(`document.querySelector('#dash-lengths .chip[data-days="3"]').click()`);
  await sleep(200);
  const shortened = await evaluate(`(() => ({
    meta: document.getElementById('plan-meta').textContent,
    on: Array.from(document.querySelectorAll('#dash-lengths .chip')).filter((c) => c.classList.contains('is-on')).map((c) => c.dataset.days),
    stored: JSON.parse(window.localStorage.getItem('rankpulse.progress.v1')).patchDays
  }))()`);
  check('picking 3 days rebuilds today’s plan at 3 days', shortened.meta === 'Day 1 of 3', shortened.meta);
  check('the chip shows the pick and the pick is saved', shortened.on.join(',') === '3' && shortened.stored === 3, JSON.stringify(shortened));

  /* a session ended before any answer must not move a single number */
  await evaluate('document.getElementById("start-btn").click()');
  await until('document.getElementById("question").textContent.length > 10', 'a question for the empty session');
  await evaluate('document.getElementById("end-btn").click()');
  await until('!document.getElementById("summary-screen").hidden', 'the empty session summary');
  await evaluate('document.getElementById("again-btn").click()');
  await until('!document.getElementById("start-screen").hidden', 'home after the empty session');
  const afterEmpty = await evaluate(`(() => ({
    sessions: document.getElementById('stat-sessions').textContent,
    stored: JSON.parse(window.localStorage.getItem('rankpulse.progress.v1')).sessions.length
  }))()`);
  check('an empty session adds nothing to the dashboard', afterEmpty.sessions === '1' && afterEmpty.stored === 1, JSON.stringify(afterEmpty));

  /* the summary's patch chips and the home screen's are two rows of the same
     thing: hiding one must never hide the other */
  const lengthRows = await evaluate(`(() => {
    const row = document.getElementById('dash-lengths');
    return {
      display: getComputedStyle(row).display,
      heights: Array.from(row.querySelectorAll('.chip')).map((c) => Math.round(c.getBoundingClientRect().height))
    };
  })()`);
  check('the home keeps its patch-length chips when a patch is empty',
    lengthRows.display !== 'none' && lengthRows.heights.every((h) => h > 20), JSON.stringify(lengthRows));

  /* clearing it takes two taps on purpose */
  await evaluate('document.getElementById("dash-saved").open = true');
  await sleep(120);
  await evaluate('document.getElementById("clear-progress").click()');
  await sleep(120);
  const armed = await evaluate('({ text: document.getElementById("clear-progress").textContent, stored: window.localStorage.getItem("rankpulse.progress.v1") })');
  check('the first tap only arms the clear', /Tap again/.test(armed.text) && armed.stored !== null, JSON.stringify(armed));
  await evaluate('document.getElementById("clear-progress").click()');
  await sleep(180);
  const cleared = await evaluate(`(() => ({
    stats: !document.getElementById('dash-stats').hidden,
    empty: !document.getElementById('dash-empty').hidden,
    stored: window.localStorage.getItem('rankpulse.progress.v1')
  }))()`);
  check('the second tap erases it and the home says so', !cleared.stats && cleared.empty && cleared.stored === null, JSON.stringify(cleared));
  await shot('11-home-cleared-390');

  /* ---------- the first seconds of a viva (2 Jan 2027) ---------- */

  /* The shared service takes a few seconds to write the first question. Until
     it lands there is nothing to skip, nothing to score and no question, so
     none of them is on screen, and nothing is left over from the last session. */
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.RANKPULSE_VIVA_PROXY = 'https://stub.invalid/api/viva';
    window.fetch = function () {
      return new Promise(function (resolve) {
        setTimeout(function () {
          resolve(new Response(JSON.stringify({ ok: true, data: { question: 'What does a stoma do in a leaf, and what controls how wide it is?', kind: 'question', concept: 'Gas exchange in a leaf' } }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
        }, 600);
      });
    };
  ` });
  await send('Page.navigate', { url: URL_BASE + '?pending=' + Date.now() });
  await until('document.readyState === "complete" && !!window.RankPulse && !!document.getElementById("chapter")', 'page load with a slow service');
  await evaluate('window.localStorage.removeItem("rankpulse.progress.v1")');
  await evaluate('document.getElementById("start-btn").click()');
  const pending = await evaluate(`(() => ({
    viva: !document.getElementById('viva-screen').hidden,
    pending: document.getElementById('question').dataset.pending || '',
    question: document.getElementById('question').textContent,
    counter: document.getElementById('counter').textContent,
    skipHidden: document.getElementById('skip-btn').hidden,
    ringHidden: document.getElementById('ring-live').hidden,
    status: document.getElementById('status').textContent
  }))()`);
  check('the viva opens while the first question is being written, and says so',
    pending.viva && pending.pending === 'true' && pending.question === '', JSON.stringify(pending));
  check('no counter and no Skip before there is a question', pending.counter === '' && pending.skipHidden === true, JSON.stringify(pending));
  check('no score ring before the first answer', pending.ringHidden === true, JSON.stringify(pending));
  check('and the status says the examiner is being asked', /Asking the examiner/.test(pending.status), pending.status);
  await shot('12-viva-pending-390');

  await until('document.getElementById("question").textContent.length > 10', 'the delayed first question');
  const landed = await evaluate(`(() => ({
    pending: document.getElementById('question').dataset.pending || '',
    counter: document.getElementById('counter').textContent,
    skipHidden: document.getElementById('skip-btn').hidden,
    ringHidden: document.getElementById('ring-live').hidden
  }))()`);
  check('when the question lands, the counter and Skip arrive with it',
    landed.pending === '' && /Question 1/.test(landed.counter) && landed.skipHidden === false, JSON.stringify(landed));
  check('and the ring still waits for a mark', landed.ringHidden === true, JSON.stringify(landed));

  /* ---------- a second subject on the home screen (2 Jan 2027) ---------- */

  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.RANKPULSE_VIVA_PROXY = ""; try { delete window.fetch; } catch (e) {}' });
  await send('Page.navigate', { url: URL_BASE + '?subjects=' + Date.now() });
  await until('document.readyState === "complete" && !!window.RankPulse && !!document.getElementById("chapter")', 'page load for the second subject');
  await evaluate('window.localStorage.removeItem("rankpulse.progress.v1")');
  await send('Page.navigate', { url: URL_BASE + '?subjects=' + Date.now() });
  await until('document.readyState === "complete" && !!window.RankPulse && !!document.getElementById("chapter")', 'clean page load for the second subject');

  const chapterOptions = await evaluate('Array.from(document.getElementById("chapter").options).map((o) => ({ value: o.value, text: o.textContent }))');
  check('the picker offers five chapters', chapterOptions.length === 5, JSON.stringify(chapterOptions.map((o) => o.text)));
  check('and more than one subject', chapterOptions.some((o) => /Triangles/.test(o.text)) && chapterOptions.some((o) => /Life Processes/.test(o.text)),
    JSON.stringify(chapterOptions.map((o) => o.text)));

  /* one thin answer on Life Processes */
  await evaluate('document.getElementById("start-btn").click()');
  await until('document.getElementById("question").textContent.length > 10', 'a Life Processes question');
  await evaluate('document.getElementById("answer").value = "It just happens somehow."; document.getElementById("send-btn").click()');
  await until('!document.getElementById("send-btn").disabled', 'the Life Processes answer');
  await evaluate('document.getElementById("end-btn").click()');
  await until('!document.getElementById("summary-screen").hidden', 'the Life Processes summary');
  await evaluate('document.getElementById("again-btn").click()');
  await until('!document.getElementById("start-screen").hidden', 'home after Life Processes');

  /* one thin answer on Triangles */
  await evaluate('document.getElementById("chapter").value = "triangles"; document.getElementById("start-btn").click()');
  await until('document.getElementById("question").textContent.length > 10', 'a Triangles question');
  const triangleQuestion = await evaluate('document.getElementById("question").textContent');
  check('another subject asks its own question', /triangle|side|angle|sides|angles/i.test(triangleQuestion), triangleQuestion);
  await evaluate('document.getElementById("answer").value = "It just happens somehow."; document.getElementById("send-btn").click()');
  await until('!document.getElementById("send-btn").disabled', 'the Triangles answer');
  await evaluate('document.getElementById("end-btn").click()');
  await until('!document.getElementById("summary-screen").hidden', 'the Triangles summary');
  const mathsSheet = await evaluate(`(() => ({
    grip: document.getElementById('summary-grip').textContent,
    sheet: document.getElementById('sheet-text').value,
    row: Array.from(document.querySelectorAll('#summary-panel .concept:not([hidden]) .concept-name')).map((n) => n.textContent)
  }))()`);
  check('a session on another subject scores the same way', /Concept grip \d+% of the 1 reached/.test(mathsSheet.grip), mathsSheet.grip);
  check('its summary shows the concept that subject asked about',
    mathsSheet.row.length === 1 && /congruence|angle|triangle|CPCT/i.test(mathsSheet.row[0]), JSON.stringify(mathsSheet.row));
  check('and its study sheet names the chapter', /Triangles \(Class 9 Mathematics\)/.test(mathsSheet.sheet), mathsSheet.sheet.split('\n')[1]);
  await shot('13-maths-summary-390');

  await evaluate('document.getElementById("again-btn").click()');
  await until('!document.getElementById("start-screen").hidden', 'home after Triangles');
  await sleep(150);
  const twoSubjects = await evaluate(`(() => ({
    meta: document.getElementById('mastery-meta').textContent,
    rows: Array.from(document.querySelectorAll('#mastery-rows .concept')).map((r) => ({
      name: r.querySelector('.concept-name').textContent,
      figure: r.querySelector('.concept-state').textContent
    })),
    subjects: Array.from(document.querySelectorAll('#mastery-meta')).map((n) => n.textContent)
  }))()`);
  check('the home shows a figure for each subject, not a dash',
    /Science \d+%/.test(twoSubjects.meta) && /Mathematics \d+%/.test(twoSubjects.meta), twoSubjects.meta);
  check('with one mastery row per chapter answered',
    twoSubjects.rows.length === 2 && twoSubjects.rows.every((r) => /^\d+%$/.test(r.figure)), JSON.stringify(twoSubjects.rows));
  await shot('14-home-two-subjects-390');

  check('no console errors', consoleErrors.length === 0, consoleErrors.join(' | '));

  if (failures.length) {
    console.error('FAIL ' + failures.length + ' of ' + (passed + failures.length));
    failures.forEach((f) => console.error('  - ' + f));
    process.exitCode = 1;
  } else {
    console.log('ok ' + passed + ' browser checks');
    console.log('screenshots in tests/shots/');
  }
} catch (e) {
  console.error('driver error:', e.message);
  process.exitCode = 1;
} finally {
  try { if (ws) ws.close(); } catch (e) { /* closed */ }
  chrome.kill('SIGKILL');
}
