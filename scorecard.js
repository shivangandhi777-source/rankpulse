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
        status: 'unasked'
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

  Scorecard.prototype.record = function (conceptKey, answer) {
    var entry = this.find(conceptKey);
    if (!entry) return null;

    var said = NS.ideasPresent(answer, entry.ideas);
    var coverage = entry.ideas.length ? said.length / entry.ideas.length : 0;
    var spoken = wordCount(answer);

    entry.attempts += 1;
    if (entry.first === null) {
      entry.first = coverage;
      entry.firstWords = spoken;
    }
    if (entry.best === null || coverage > entry.best) {
      entry.best = coverage;
      entry.bestWords = spoken;
    }
    entry.status = statusOf(entry);
    return entry;
  };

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
