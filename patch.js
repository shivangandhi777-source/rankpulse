/*
 * patch.js - the study patch.
 *
 * The session says which concepts are thin. This turns that into days of work:
 * the student picks 1, 3, 7, 14 or 30 days and gets one task per day, on the
 * concepts they actually lost, weakest first.
 *
 * No key, no server, no model: the plan is arithmetic over the scorecard, so it
 * cannot invent a concept the chapter does not have or promise more than it can.
 */
(function (root) {
  'use strict';

  var NS = (root.RankPulse = root.RankPulse || {});

  var LENGTHS = [1, 3, 7, 14, 30];

  /* What a day asks for. The order matters: recall first, then say it out loud,
     then write it, then teach it, because each one is harder than the last. */
  var TASKS = [
    { kind: 'recall', text: 'Close the book and say everything you know about %s out loud. Two minutes. Then check what you missed.' },
    { kind: 'viva', text: 'Start a viva on %s and answer three questions on it out loud, with no notes.' },
    { kind: 'write', text: 'Write the answer to one %s question the way you would in the exam, then mark it against the ideas a full answer needs.' },
    { kind: 'teach', text: 'Explain %s to someone at home for three minutes, until they can repeat it back to you.' },
    { kind: 'apply', text: 'Do two past-paper questions on %s and write down the exact step where you hesitated.' }
  ];

  /* Weakest first: thin before getting there, and the order the session found
     them in within each group, so the plan matches the bars the student just read. */
  function weakestFirst(card) {
    if (!card || !card.entries) return [];
    var order = { thin: 0, partial: 1 };
    return card.entries
      .filter(function (entry) { return entry.status === 'thin' || entry.status === 'partial'; })
      .sort(function (a, b) {
        var byState = order[a.status] - order[b.status];
        return byState !== 0 ? byState : 0;
      });
  }

  /* One task per day, cycling through the weak concepts and through the task
     types, so a 30-day patch revisits every weak concept five times in five
     different ways instead of repeating the same instruction. */
  function build(card, days) {
    var length = LENGTHS.indexOf(Number(days)) !== -1 ? Number(days) : 7;
    var weak = weakestFirst(card);
    if (!weak.length) {
      /* Every concept reached came out solid: there is nothing to patch, which
         is a different thing from having answered nothing. */
      return { days: length, plan: [], empty: true, solid: true };
    }

    var plan = [];
    for (var i = 0; i < length; i += 1) {
      var entry = weak[i % weak.length];
      var task = TASKS[Math.floor(i / weak.length) % TASKS.length];
      plan.push({
        day: i + 1,
        concept: entry.concept,
        conceptId: entry.id,
        state: entry.status,
        kind: task.kind,
        task: task.text.replace('%s', entry.concept)
      });
    }

    return {
      days: length,
      plan: plan,
      empty: false,
      first: weak[0].concept,
      repeats: length > weak.length ? Math.ceil(length / weak.length) : 1
    };
  }

  /* Today's plan, for the home screen: the same arithmetic as the patch, asked
     one question - what are the three things to do today, on day N of a patch
     this long? Day 1 is the day the patch was built, and the three items share
     the day's task type because they are all work for today. */
  function today(card, days, dayNo) {
    var length = LENGTHS.indexOf(Number(days)) !== -1 ? Number(days) : 7;
    var weak = weakestFirst(card);
    if (!weak.length) return { state: 'none', days: length, day: 0, items: [] };

    var wanted = Math.max(1, Number(dayNo) || 1);
    var day = Math.min(length, wanted);
    var task = TASKS[Math.floor((day - 1) / weak.length) % TASKS.length];
    var items = [];
    var count = Math.min(3, weak.length);
    for (var i = 0; i < count; i += 1) {
      var entry = weak[(day - 1 + i) % weak.length];
      items.push({
        conceptId: entry.id,
        concept: entry.concept,
        state: entry.status,
        kind: task.kind,
        task: task.text.replace('%s', entry.concept)
      });
    }

    return {
      state: wanted > length ? 'finished' : 'running',
      days: length,
      day: day,
      dayNo: wanted,
      items: wanted > length ? [] : items
    };
  }

  function summaryLine(patch) {
    if (patch && patch.solid) return 'Nothing to patch: every concept you reached came out solid.';
    if (!patch || patch.empty) return 'Answer a question or two first, then there is something to patch.';
    var concepts = {};
    patch.plan.forEach(function (day) { concepts[day.concept] = true; });
    var count = Object.keys(concepts).length;
    return patch.days + (patch.days === 1 ? ' day' : ' days') + ' on ' + count +
      (count === 1 ? ' concept' : ' concepts') + ', weakest first: ' + patch.first + '.';
  }

  NS.Patch = { build: build, today: today, summaryLine: summaryLine, LENGTHS: LENGTHS, TASKS: TASKS };
})(typeof window !== 'undefined' ? window : globalThis);
