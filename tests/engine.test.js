/*
 * The engine and the scorecard, without a browser.
 *
 *   node tests/engine.test.js
 *
 * It loads the same three files the page loads and plays whole sessions
 * through them, so the scoring rules are checked without a click.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
['questions.js', 'examiner.js', 'scorecard.js', 'gemini.js', 'patch.js', 'diagrams.js'].forEach((file) => {
  vm.runInThisContext(fs.readFileSync(path.join(root, file), 'utf8'), { filename: file });
});

const NS = globalThis.RankPulse;
const BANK = globalThis.RANKPULSE_BANK;

let passed = 0;
const failures = [];

function check(name, condition, detail) {
  if (condition) {
    passed += 1;
    return;
  }
  failures.push(name + (detail ? ' :: ' + detail : ''));
}

function eq(name, actual, expected) {
  check(name, JSON.stringify(actual) === JSON.stringify(expected), 'got ' + JSON.stringify(actual) + ', wanted ' + JSON.stringify(expected));
}

const chapter = BANK.chapters[0];
const conceptById = {};
chapter.concepts.forEach((c) => { conceptById[c.id] = c; });

function goodAnswer(concept) {
  return 'Well, ' + concept.ideas.join(', ') + ' all come into it, and that is how I would explain the process.';
}

/* ---------- the question bank ---------- */

check('bank has at least one chapter', BANK.chapters.length >= 1);
check('every concept is complete', chapter.concepts.every((c) =>
  c.id && c.concept && c.question && Array.isArray(c.ideas) && c.ideas.length >= 3 && Array.isArray(c.followups)));
check('concept ids are unique', new Set(chapter.concepts.map((c) => c.id)).size === chapter.concepts.length);

/* ---------- matching ---------- */

eq('plurals count', NS.ideasPresent('food vacuoles do the work', ['vacuole']), ['vacuole']);
eq('tenses count', NS.ideasPresent('it engulfed the food', ['engulf']), ['engulf']);
eq('whole words only (stomach is not stomata)', NS.ideasPresent('the stomach is acidic', ['stomata']), []);
eq('whole words only (acidic is not acid)', NS.ideasPresent('the stomach is acidic', ['acid']), []);
eq('two ideas found', NS.ideasPresent('pseudopodia engulf the food', ['pseudopodia', 'engulf', 'vacuole']), ['pseudopodia', 'engulf']);

/* ---------- the local examiner ---------- */

function play(answers) {
  const engine = new NS.LocalExaminer(chapter.id);
  const scorecard = new NS.Scorecard(chapter.id);
  const history = [];
  const seen = [];
  for (let i = 0; i < 60; i += 1) {
    const turn = engine.nextTurn(history);
    if (turn.done) break;
    check('turn ' + i + ' names a concept', Boolean(turn.concept && turn.conceptId), JSON.stringify(turn).slice(0, 120));
    seen.push(turn.question);
    const answer = answers(turn, i);
    scorecard.record(turn.conceptId, answer);
    history.push({ question: turn.question, answer: answer });
  }
  return { history: history, seen: seen, scorecard: scorecard, summary: scorecard.summary() };
}

const bad = play(() => 'I do not know.');
check('a session with no answers still ends', bad.history.length > 0);
check('no question is asked twice', new Set(bad.seen).size === bad.seen.length, bad.seen.join(' | '));
check('a session that knows nothing is all thin',
  bad.summary.counts.thin === bad.summary.attempted && bad.summary.counts.solid === 0,
  JSON.stringify(bad.summary.counts));

const good = play((turn) => goodAnswer(conceptById[turn.conceptId]));
check('a session with full answers reaches every concept',
  good.summary.attempted === chapter.concepts.length, JSON.stringify(good.summary.counts));
check('full first answers are solid', good.summary.counts.solid === chapter.concepts.length, JSON.stringify(good.summary.counts));
check('a solid session has no weak concepts', good.summary.weak.length === 0);
check('a solid session grips 100%', good.summary.grip === 100, String(good.summary.grip));

/* ---------- the scorecard rules ---------- */

const card = new NS.Scorecard(chapter.id);
const first = chapter.concepts[0];

eq('a concept starts unasked', card.find(first.id).status, 'unasked');

card.record(first.id, 'It engulfs the food with pseudopodia into a food vacuole where intracellular digestion happens.');
eq('a full first answer is solid', card.find(first.id).status, 'solid');
eq('a solid bar is full', card.find(first.id).best, 1);

const second = chapter.concepts[1];
card.record(second.id, 'It just happens.');
eq('a thin first answer is thin', card.find(second.id).status, 'thin');
card.record(second.id, 'Gas comes through the stomata and then moves by diffusion between the cells.');
eq('a rescued answer is partial, not solid', card.find(second.id).status, 'partial');
check('a rescued bar is not full', card.find(second.id).best < 1, String(card.find(second.id).best));

const third = chapter.concepts[2];
card.record(third.id, 'amylase maltose acid pancreatic villi');
eq('a four-word keyword soup is not solid', card.find(third.id).status, 'partial');
check('the soup still fills the bar', card.find(third.id).best === 1, String(card.find(third.id).best));

eq('an untouched concept stays unasked', card.find(chapter.concepts[5].id).status, 'unasked');

const summary = card.summary();
eq('counts add up to the concept list', summary.counts.solid + summary.counts.partial + summary.counts.thin + summary.counts.unasked, summary.total);
eq('grip is solid plus half of partial over what was attempted', summary.grip, Math.round(((1 + 0.5 * 2) / 3) * 100));
eq('weak list holds the partial and thin concepts in order', summary.weak, [second.concept, third.concept]);

/* ---------- naming a concept from a model ---------- */

eq('resolves a concept id', card.find('leaf-gas-exchange').id, 'leaf-gas-exchange');
eq('resolves the exact name', card.find('Gas exchange in a leaf').id, 'leaf-gas-exchange');
eq('resolves a model label in other words', card.find('gas exchange in leaves').id, 'leaf-gas-exchange');
eq('ignores a label that is not a concept', card.find('photosynthesis pigments'), null);
eq('ignores an empty label', card.find(''), null);

/* ---------- a model turn scores through its label ---------- */

const modelCard = new NS.Scorecard(chapter.id);
modelCard.record('Gas exchange in a leaf', 'It comes in through the stomata and diffuses through the intercellular spaces.');
eq('a model turn scores on the concept it names', modelCard.find('leaf-gas-exchange').status, 'solid');

/* ---------- a model's topic label becomes the chapter's own ---------- */

const TOPICS = ['Nutrition in Amoeba', 'Gas exchange in a leaf', 'Digestion of starch'];
eq('a model label in other words is snapped to the topic', NS.snapConcept('gas exchange in leaves', TOPICS), 'Gas exchange in a leaf');
eq('an exact topic is left alone', NS.snapConcept('Digestion of starch', TOPICS), 'Digestion of starch');
eq('a label about nothing in the chapter is left alone', NS.snapConcept('photosynthesis pigments', TOPICS), 'photosynthesis pigments');
eq('an empty label stays empty', NS.snapConcept('', TOPICS), '');
eq('no topics, no snapping', NS.snapConcept('anything at all', []), 'anything at all');
check('a snapped label always scores on its topic',
  new NS.Scorecard(chapter.id).record(NS.snapConcept('gas exchange in leaves', TOPICS), 'It comes in through the stomata and diffuses through the intercellular spaces.') !== null);

/* ---------- a model's mark, with the quote guard ---------- */

const markConcept = chapter.concepts[0];
const markAnswer = 'It pushes out pseudopodia to engulf the food, and the food sits in a food vacuole where it is digested.';
const markCard2 = new NS.Scorecard(chapter.id);
const ideaA = markConcept.ideas[0];
const ideaB = markConcept.ideas[1];

const marked = markCard2.applyMark(markConcept.id, markAnswer, [
  { idea: ideaA, quote: 'pushes out pseudopodia' },
  { idea: ideaB, quote: 'engulf the food' },
  { idea: 'something the chapter never lists', quote: 'food vacuole' },
  { idea: markConcept.ideas[2] || ideaA, quote: 'words the student never said' }
]);
eq('two real quotes are kept, a made-up idea and a made-up quote are not', marked.evidence.length, 2);
eq('the evidence is the students own words', marked.evidence[0].quote, 'pushes out pseudopodia');
check('the mark scores against the ideas, not the words', marked.best > 0 && marked.best < 1, String(marked.best));

const fabricated = new NS.Scorecard(chapter.id);
const noQuotes = fabricated.applyMark(markConcept.id, markAnswer, [{ idea: ideaA, quote: 'nothing like this was said' }], { rejected: 1 });
eq('a mark with no usable quote adds no score of its own', noQuotes.best, null);
eq('and it says the examiner could not quote the answer', noQuotes.note, 'unquoted');

const floored = new NS.Scorecard(chapter.id);
floored.applyMarkOrFloor(markConcept.id, markAnswer, [{ idea: ideaA, quote: 'nothing like this was said' }], { rejected: 1 });
check('a total zero from the model still scores the turn, from the keywords',
  floored.find(markConcept.id).best > 0, String(floored.find(markConcept.id).best));
eq('and the note stays, so the panel can explain the score', floored.find(markConcept.id).note, 'unquoted');
floored.applyMarkOrFloor(markConcept.id, markAnswer, [{ idea: ideaA, quote: 'pushes out pseudopodia' }], { rejected: 0 });
eq('a later real mark clears the note', floored.find(markConcept.id).note, '');

const silent = new NS.Scorecard(chapter.id);
silent.applyMarkOrFloor(markConcept.id, markAnswer, [], { rejected: 0 });
eq('a model that credits nothing at all is recorded as having found nothing to quote', silent.find(markConcept.id).note, 'unread');
check('and that turn scores from the keywords too', silent.find(markConcept.id).best > 0, String(silent.find(markConcept.id).best));

const partialCard = new NS.Scorecard(chapter.id);
const partial = partialCard.applyMarkOrFloor(markConcept.id, markAnswer, [{ idea: ideaA, quote: 'pushes out pseudopodia' }], { rejected: 0 });
const keywordsOnly = new NS.Scorecard(chapter.id);
keywordsOnly.record(markConcept.id, markAnswer);
check('a partial mark is not topped up from the keywords, even when they would score higher',
  partial.best < keywordsOnly.find(markConcept.id).best,
  partial.best + ' vs ' + keywordsOnly.find(markConcept.id).best);
eq('a kept mark leaves no note', partial.note, '');

const cased = new NS.Scorecard(chapter.id);
const tolerated = cased.applyMark(markConcept.id, 'It PUSHES OUT PSEUDOPODIA, then engulfs the food.', [
  { idea: ideaA, quote: 'pushes out pseudopodia' },
  { idea: ideaB, quote: 'Engulfs,  the food.' }
]);
eq('a quote survives case and punctuation', tolerated.evidence.length, 2);
check('a one-word quote is not evidence', new NS.Scorecard(chapter.id).quoteInAnswer('a', 'a food vacuole') === false);

/* ---------- the study patch ---------- */

const patchCard = new NS.Scorecard(chapter.id);
patchCard.record(chapter.concepts[1].id, 'It just happens.');
patchCard.record(chapter.concepts[2].id, 'amylase maltose acid pancreatic villi');
patchCard.record(chapter.concepts[0].id, goodAnswer(chapter.concepts[0]));

const patchSummary = patchCard.summary();
const week = NS.Patch.build(patchCard, 7);
eq('a week has seven days', week.plan.length, 7);
eq('the patch opens on the weakest concept', week.plan[0].concept, chapter.concepts[1].concept);
check('every day names a concept from the chapter',
  week.plan.every((day) => chapter.concepts.some((c) => c.concept === day.concept)), JSON.stringify(week.plan.map((d) => d.concept)));
check('a day never repeats the day before it', week.plan.every((day, i) => i === 0 || day.concept !== week.plan[i - 1].concept));
check('the task text carries the concept name', week.plan.every((day) => day.task.indexOf(day.concept) !== -1));
eq('only the weak concepts get days', Object.keys(week.plan.reduce((a, d) => { a[d.concept] = 1; return a; }, {})).sort(),
  [chapter.concepts[1].concept, chapter.concepts[2].concept].sort());

const month = NS.Patch.build(patchCard, 30);
eq('a month has thirty days', month.plan.length, 30);
check('a month uses every task type',
  new Set(month.plan.map((d) => d.kind)).size === NS.Patch.TASKS.length, String(new Set(month.plan.map((d) => d.kind)).size));
eq('a one-day patch is one day on the weakest concept', NS.Patch.build(patchCard, 1).plan.length, 1);
eq('an odd length falls back to a week', NS.Patch.build(patchCard, 5).plan.length, 7);
check('a session with nothing weak has no patch', NS.Patch.build({ entries: [] }, 7).empty);
check('a session that came out all solid says so', /came out solid/.test(NS.Patch.summaryLine(NS.Patch.build({ entries: [] }, 7))));
check('the summary line says how many days and concepts', /7 days on 2 concepts/.test(NS.Patch.summaryLine(week)), NS.Patch.summaryLine(week));

/* ---------- a skipped question ---------- */

const skipper = new NS.LocalExaminer(chapter.id);
const opening = skipper.nextTurn([]);
const afterSkip = skipper.nextTurn([{ question: opening.question, answer: '', skipped: true }]);
check('a skip moves to the next concept, not a follow-up on nothing',
  afterSkip.kind === 'question' && afterSkip.conceptId === chapter.concepts[1].id, JSON.stringify(afterSkip));
check('and the skipped question is not asked again', afterSkip.question !== opening.question);

const ender = new NS.LocalExaminer(chapter.id);
const skipped = [];
let turn = ender.nextTurn([]);
while (turn && !turn.done) {
  skipped.push(turn);
  turn = ender.nextTurn([{ question: turn.question, answer: '', skipped: true }]);
}
check('skipping every question ends the session', Boolean(turn && turn.done), JSON.stringify(turn));
check('skipping never repeats a question', new Set(skipped.map((t) => t.question)).size === skipped.length, String(skipped.length));
check('a session of skips touches every concept once', skipped.length === chapter.concepts.length, String(skipped.length));

/* ---------- the drawings ---------- */

const drawn = NS.Diagrams;
eq('every concept in the chapter has a drawing', chapter.concepts.map((c) => drawn.has(c.id)), chapter.concepts.map(() => true));
eq('and nothing else has one', drawn.has('photosynthesis-light-reactions'), false);

chapter.concepts.forEach((c) => {
  const markup = drawn.markup(c.id);
  const labels = (markup.match(/<text/g) || []).length;
  check('the drawing for ' + c.id + ' is an svg with a title', /^<svg/.test(markup) && markup.indexOf('<title') !== -1, markup.slice(0, 40));
  check('the drawing for ' + c.id + ' carries at least four labels', labels >= 4, String(labels));
  check('the drawing for ' + c.id + ' fetches nothing', !/http|<image|xlink:href|<script/.test(markup), markup.slice(0, 80));
  check('the drawing for ' + c.id + ' has a caption', drawn.caption(c.id).length > 40, drawn.caption(c.id));
});
check('a concept with no drawing builds nothing', drawn.build('not-a-concept', { createElement: () => ({ innerHTML: '' }) }) === null);

/* ---------- the shared service is wired in by default ---------- */

eq('the app points at the shared service', NS.vivaProxy(), 'https://paper-forge-proxy.vercel.app/api/viva');
eq('so it says it has one', NS.hasProxy(), true);

/* ---------- report ---------- */

if (failures.length) {
  console.error('FAIL ' + failures.length + ' of ' + (passed + failures.length));
  failures.forEach((f) => console.error('  - ' + f));
  process.exit(1);
}
console.log('ok ' + passed + ' checks');
