/*
 * examiner.js - the examiner itself.
 *
 * Two engines share one shape: give it the conversation so far, get the next
 * question back. nextTurn(history) -> { question, kind, concept, conceptId } or { done: true }
 *
 * - LocalExaminer works with no key at all: it walks the question bank and
 *   pushes back when an answer leaves an idea out.
 * - The Gemini engine (gemini.js) does the same job with a model, and falls
 *   back to LocalExaminer whenever the call fails.
 *
 * Every turn names the concept it is about, so scorecard.js can score the
 * answer that comes back against the right ideas.
 */
(function (root) {
  'use strict';

  var NS = (root.RankPulse = root.RankPulse || {});

  // Light stemming, so "vacuoles" counts as "vacuole" and "engulfing" as
  // "engulf". Both the follow-ups and the weakness panel read answers through
  // this, and nobody should lose a mark for a plural or a tense.
  function stem(word) {
    if (word.length > 4 && /ies$/.test(word)) return word.slice(0, -3) + 'y';
    if (word.length > 4 && /ing$/.test(word)) return word.slice(0, -3);
    if (word.length > 4 && /ed$/.test(word)) return word.slice(0, -2);
    // Plurals: strip one s, never the es, so "vacuoles" lands on "vacuole".
    if (word.length > 3 && /s$/.test(word) && !/ss$/.test(word)) return word.slice(0, -1);
    return word;
  }

  function tokenise(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
      .map(stem);
  }

  // Whole-word matching: "acid" should not fire inside "acidic", and
  // "stomata" should not fire inside "stomach".
  function ideasPresent(answer, ideas) {
    var haystack = ' ' + tokenise(answer).join(' ') + ' ';
    return (ideas || []).filter(function (idea) {
      var needle = tokenise(idea);
      if (!needle.length) return false;
      return haystack.indexOf(' ' + needle.join(' ') + ' ') !== -1;
    });
  }

  function findChapter(chapterId) {
    var chapters = (root.RANKPULSE_BANK && root.RANKPULSE_BANK.chapters) || [];
    for (var i = 0; i < chapters.length; i++) {
      if (chapters[i].id === chapterId) return chapters[i];
    }
    return chapters[0];
  }

  function LocalExaminer(chapterId) {
    this.chapter = findChapter(chapterId);
    this.conceptIndex = 0;
    this.asked = {};
    this.followupUsed = {};
    this.harderUsed = {};
  }

  LocalExaminer.prototype.currentConcept = function () {
    return this.chapter.concepts[this.conceptIndex] || null;
  };

  LocalExaminer.prototype.ask = function (text, kind, concept) {
    this.asked[text] = true;
    return {
      question: text,
      kind: kind,
      concept: concept.concept,
      conceptId: concept.id
    };
  };

  // What was missing from the last answer, in the current concept's terms.
  LocalExaminer.prototype.gaps = function (answer) {
    var concept = this.currentConcept();
    if (!concept) return [];
    var ideas = concept.ideas || [];
    var present = ideasPresent(answer, ideas);
    return ideas.filter(function (idea) {
      return present.indexOf(idea) === -1;
    });
  };

  // Move on to the next concept, or end when there is none left.
  LocalExaminer.prototype.nextConcept = function () {
    if (this.conceptIndex + 1 < this.chapter.concepts.length) {
      this.conceptIndex += 1;
      var next = this.currentConcept();
      return this.ask(next.question, 'question', next);
    }
    return { done: true };
  };

  LocalExaminer.prototype.nextTurn = function (history) {
    var concept = this.currentConcept();

    // Opening question.
    if (!history || history.length === 0) {
      if (!concept) return { done: true };
      return this.ask(concept.question, 'question', concept);
    }

    var last = history[history.length - 1];

    /* A skipped question is not a thin answer. Nobody said anything, so there is
       nothing to push back on and nothing to go deeper into: the examiner moves
       to the next concept, plainly. */
    if (last.skipped) return this.nextConcept();

    var gaps = this.gaps(last.answer);
    var strong = gaps.length <= Math.max(1, Math.floor((concept.ideas || []).length / 2));

    // A thin answer earns a push-back before we move on.
    if (!strong) {
      var followups = concept.followups || [];
      for (var i = 0; i < followups.length; i++) {
        var f = followups[i];
        var key = concept.id + ':' + i;
        if (this.followupUsed[key]) continue;
        var triggered = (f.missing || []).some(function (idea) {
          return gaps.indexOf(idea) !== -1;
        });
        if (triggered || i === 0) {
          this.followupUsed[key] = true;
          return this.ask(f.ask, 'pushback', concept);
        }
      }
    }

    // Strong answer on the last concept: go one level deeper.
    if (strong && concept.harder && !this.harderUsed[concept.id]) {
      this.harderUsed[concept.id] = true;
      return this.ask(concept.harder, 'pushback', concept);
    }

    // Otherwise move to the next concept.
    return this.nextConcept();
  };

  NS.LocalExaminer = LocalExaminer;
  NS.findChapter = findChapter;
  NS.ideasPresent = ideasPresent;
  NS.tokenise = tokenise;
})(typeof window !== 'undefined' ? window : globalThis);
