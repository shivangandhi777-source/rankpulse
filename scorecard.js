/*
 * scorecard.js - what the session knows about each concept.
 *
 * The weakness panel reads this and nothing else, and it needs no API key:
 * every answer is checked against the ideas the chapter's own question bank
 * says a good answer contains, so the bars behave the same whether the
 * question came from the model or from the built-in examiner.
 *
 * One bar per concept:
 *   solid   - the first answer on it carried most of the ideas
 *   partial - the ideas only turned up after the examiner pushed back
 *   thin    - ideas still missing when the session moved on
 *   unasked - the session never got that far
 *
 * The bar length is the share of the concept's ideas the student actually
 * said. The colour is that plus how much help it took: a bar is never green
 * if it took a follow-up to get there.
 */
(function (root) {
  'use strict';

  var NS = (root.RankPulse = root.RankPulse || {});

  var GREEN = 0.7;        // share of the ideas a first answer needs for green
  var AMBER = 0.34;       // share that still counts as having some grip
  var GREEN_WORDS = 6;    // a four-word keyword soup is not a green answer

  function wordCount(answer) {
    return String(answer || '').trim().split(/\s+/).filter(Boolean).length;
  }

  function Scorecard(chapterId) {
    this.chapter = NS.findChapter(chapterId);
    this.entries = (this.chapter.concepts || []).map(function (concept) {
      return {
        id: concept.id,
        concept: concept.concept,
        ideas: concept.ideas || [],
        attempts: 0,
        first: null,        // coverage of the first answer on this concept
        firstWords: 0,
        best: null,         // coverage of the best answer on this concept
        bestWords: 0,
        status: 'unasked',
        evidence: [],       // the student's own words behind the best mark
        met: null,          // which ideas the best answer actually carried
        note: ''            // why a mark was not used, when one was not
      };
    });
  }

  function statusOf(entry) {
    if (entry.first === null) return 'unasked';
    if (entry.first >= GREEN && entry.firstWords >= GREEN_WORDS) return 'solid';
    if (entry.best >= AMBER) return 'partial';
    return 'thin';
  }

  // A concept id, or the concept name a model returned, or null.
  Scorecard.prototype.find = function (key) {
    if (!key) return null;
    var wanted = String(key).trim().toLowerCase();
    var i;

    for (i = 0; i < this.entries.length; i++) {
      if (this.entries[i].id.toLowerCase() === wanted) return this.entries[i];
    }
    for (i = 0; i < this.entries.length; i++) {
      if (this.entries[i].concept.toLowerCase() === wanted) return this.entries[i];
    }

    // A model names the topic in its own words: take the closest concept if
    // most of the label's words appear in the concept name.
    var label = NS.tokenise(wanted);
    if (!label.length) return null;
    var best = null;
    var bestScore = 0;
    this.entries.forEach(function (entry) {
      var name = NS.tokenise(entry.concept);
      var hits = label.filter(function (word) { return name.indexOf(word) !== -1; }).length;
      var score = hits / label.length;
      if (score > bestScore) { bestScore = score; best = entry; }
    });
    return bestScore >= 0.6 ? best : null;
  };

  /* met is which of the concept's ideas this answer actually carried. It is
     kept beside the best mark, for the study sheet, which has to be able to
     say what was missing without guessing. Recording only: the mark, the bar
     and the status are computed exactly as they were. */
  function bookkeep(entry, coverage, spoken, met) {
    entry.attempts += 1;
    if (entry.first === null) {
      entry.first = coverage;
      entry.firstWords = spoken;
    }
    if (entry.best === null || coverage >= entry.best) {
      if (met) entry.met = met.slice();
    }
    if (entry.best === null || coverage > entry.best) {
      entry.best = coverage;
      entry.bestWords = spoken;
    }
    entry.status = statusOf(entry);
  }

  /* Whole-word matching on the flattened text: a quote survives a capital letter,
     a comma or a line break, and nothing else. */
  function flatten(text) {
    return String(text || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function quoteInAnswer(quote, answer) {
    var q = flatten(quote);
    if (q.length < 3) return false;
    return flatten(answer).indexOf(q) !== -1;
  }

  /* The keyword score: what the answer says, matched against the ideas the
     chapter says a full answer carries. No key, no model, never wrong about
     what the student actually said. */
  Scorecard.prototype.record = function (conceptKey, answer) {
    var entry = this.find(conceptKey);
    if (!entry) return null;

    var said = NS.ideasPresent(answer, entry.ideas);
    var coverage = entry.ideas.length ? said.length / entry.ideas.length : 0;
    bookkeep(entry, coverage, wordCount(answer), said);
    return entry;
  };

  /* The model's mark, after every quote has been checked against the answer.
     A credit without a quote the student really said is dropped here, not
     trusted: the model cannot award an idea the answer does not contain. */
  /* meta.rejected is how many credits the service threw away itself. It tells
     apart two things that look the same on screen: the examiner tried to quote
     the student and could not ("unquoted"), or it found nothing at all to
     quote ("unread"). */
  Scorecard.prototype.applyMark = function (conceptKey, answer, credited, meta) {
    var entry = this.find(conceptKey);
    if (!entry) return null;

    var kept = (credited || []).filter(function (credit) {
      return credit && entry.ideas.indexOf(credit.idea) !== -1 && quoteInAnswer(credit.quote, answer);
    });

    /* No usable quote, no mark. The entry is left alone and the note says why;
       the caller decides what scores instead. */
    if (!kept.length) {
      entry.note = (meta && meta.rejected) ? 'unquoted' : 'unread';
      return entry;
    }

    var coverage = entry.ideas.length ? kept.length / entry.ideas.length : 0;

    if (entry.best === null || coverage >= entry.best) {
      entry.evidence = kept.map(function (credit) {
        return { idea: credit.idea, quote: String(credit.quote).trim() };
      });
    }
    entry.note = '';
    bookkeep(entry, coverage, wordCount(answer), kept.map(function (credit) { return credit.idea; }));
    return entry;
  };

  /* The mark, or the keyword score when the model credited nothing at all. A
     total zero means the model did not read the answer; it does not mean the
     student said nothing right. Any partial mark stands as it is: taking the
     better of the two would bring back the over-crediting the guard exists to
     stop. */
  Scorecard.prototype.applyMarkOrFloor = function (conceptKey, answer, credited, meta) {
    var entry = this.applyMark(conceptKey, answer, credited, meta);
    if (!entry) return null;
    if (entry.note) return this.record(conceptKey, answer);
    return entry;
  };

  Scorecard.prototype.quoteInAnswer = quoteInAnswer;

  Scorecard.prototype.summary = function () {
    var counts = { solid: 0, partial: 0, thin: 0, unasked: 0 };
    var weak = [];

    this.entries.forEach(function (entry) {
      counts[entry.status] += 1;
      if (entry.status === 'thin' || entry.status === 'partial') weak.push(entry.concept);
    });

    var attempted = counts.solid + counts.partial + counts.thin;
    var grip = attempted
      ? Math.round(((counts.solid + counts.partial * 0.5) / attempted) * 100)
      : 0;

    return {
      counts: counts,
      weak: weak,
      attempted: attempted,
      total: this.entries.length,
      grip: grip
    };
  };

  NS.Scorecard = Scorecard;
  NS.SCORECARD = { GREEN: GREEN, AMBER: AMBER, GREEN_WORDS: GREEN_WORDS };
})(typeof window !== 'undefined' ? window : globalThis);
