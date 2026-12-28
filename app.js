/*
 * app.js - the screens and the wiring.
 *
 * start -> viva -> summary. The examiner engines live in examiner.js and
 * gemini.js, and the weakness panel reads scorecard.js; this file only moves
 * the conversation between them and the page.
 */
(function () {
  'use strict';

  var NS = window.RankPulse;
  var state = {
    chapterId: null,
    apiKey: '',
    model: '',
    useModel: false,
    engine: null,
    scorecard: null,
    history: [],
    turn: null,
    questions: 0,      // questions answered, not questions asked
    pushbacks: 0,      // follow-ups answered
    busy: false,
    session: 0         // bumped whenever a session starts, ends or restarts
  };

  var el = {};

  var PANEL_TEXT = {
    unasked: '—',
    thin: 'Thin',
    partial: 'Getting there',
    solid: 'Solid'
  };
  var PANEL_SPOKEN = {
    unasked: 'not asked yet',
    thin: 'thin',
    partial: 'getting there',
    solid: 'solid'
  };

  function $(id) { return document.getElementById(id); }

  function show(screen) {
    ['start-screen', 'viva-screen', 'summary-screen'].forEach(function (id) {
      $(id).hidden = id !== screen;
    });
  }

  function setStatus(text, tone) {
    el.status.textContent = text || '';
    el.status.dataset.tone = tone || '';
  }

  function renderTranscript() {
    el.transcript.innerHTML = '';
    state.history.forEach(function (turn, i) {
      var block = document.createElement('div');
      block.className = 'turn';

      var q = document.createElement('p');
      q.className = 'turn-q';
      q.textContent = 'Q' + (i + 1) + '. ' + turn.question;

      var a = document.createElement('p');
      a.className = 'turn-a';
      a.textContent = turn.answer ? 'You: ' + turn.answer : 'You: (no answer)';

      block.appendChild(q);
      block.appendChild(a);
      el.transcript.appendChild(block);
    });
    el.transcript.scrollTop = el.transcript.scrollHeight;
  }

  /* ---------- the weakness panel ---------- */

  function buildPanel(container, scorecard) {
    container.innerHTML = '';
    scorecard.entries.forEach(function (entry) {
      var row = document.createElement('div');
      row.className = 'concept';
      row.dataset.conceptId = entry.id;
      row.setAttribute('role', 'listitem');

      var name = document.createElement('span');
      name.className = 'concept-name';
      name.textContent = entry.concept;

      var track = document.createElement('span');
      track.className = 'concept-track';
      var fill = document.createElement('span');
      fill.className = 'concept-fill';
      track.appendChild(fill);

      var state = document.createElement('span');
      state.className = 'concept-state';

      row.appendChild(name);
      row.appendChild(track);
      row.appendChild(state);
      container.appendChild(row);
    });
    updatePanel(container, scorecard);
  }

  function updatePanel(container, scorecard) {
    scorecard.entries.forEach(function (entry) {
      var row = container.querySelector('[data-concept-id="' + entry.id + '"]');
      if (!row) return;
      var fill = row.querySelector('.concept-fill');
      var label = row.querySelector('.concept-state');
      // An attempted concept always shows something: a 0% bar would say nothing
      // at all, and the point of the panel is to be read at a glance.
      var width = entry.status === 'unasked' ? 0 : Math.max(6, Math.round((entry.best || 0) * 100));
      fill.style.width = width + '%';
      row.dataset.state = entry.status;
      label.textContent = PANEL_TEXT[entry.status];
      row.setAttribute('aria-label', entry.concept + ': ' + PANEL_SPOKEN[entry.status]);
    });
  }

  /* ---------- the session ---------- */

  function renderQuestion(turn) {
    el.question.textContent = turn.question;
    el.question.dataset.kind = turn.kind || 'question';
    el.counter.textContent = 'Question ' + (state.questions + 1) + (turn.kind === 'pushback' ? ' · follow-up' : '');
    el.answer.value = '';
    el.answer.focus();
  }

  function nextTurn() {
    state.busy = true;
    el.send.disabled = true;

    /* The model can take ten seconds. If the student ends the session while it is
       still thinking, the answer arrives for a session that no longer exists: it
       must not paint a question over the summary screen. */
    var session = state.session;

    var finish = function (turn, note) {
      if (session !== state.session) return;
      state.busy = false;
      el.send.disabled = false;
      if (note) setStatus(note, 'warn');
      else if (state.useModel) setStatus('Using the model.');
      if (!turn || turn.done) return endSession();
      state.turn = turn;
      renderQuestion(turn);
      renderTranscript();
    };

    if (state.useModel) {
      setStatus('Asking the examiner…');
      NS.geminiTurn({
        apiKey: state.apiKey,
        model: state.model,
        chapterTitle: NS.findChapter(state.chapterId).title,
        concepts: NS.findChapter(state.chapterId).concepts.map(function (c) { return c.concept; }),
        history: state.history
      })
        .then(function (turn) { finish(turn); })
        .catch(function (err) {
          state.useModel = false;
          var turn = state.engine.nextTurn(state.history);
          finish(turn, 'Model unavailable (' + err.message + '). Continuing with the built-in examiner.');
        });
      return;
    }

    finish(state.engine.nextTurn(state.history));
  }

  function startSession() {
    state.session += 1;
    state.chapterId = el.chapter.value;
    state.apiKey = el.key.value.trim();
    state.model = el.model.value;
    state.useModel = Boolean(state.apiKey) || NS.hasProxy();
    state.engine = new NS.LocalExaminer(state.chapterId);
    state.scorecard = new NS.Scorecard(state.chapterId);
    state.history = [];
    state.turn = null;
    state.questions = 0;
    state.pushbacks = 0;
    el.transcript.innerHTML = '';
    buildPanel(el.panel, state.scorecard);
    show('viva-screen');
    setStatus(state.useModel ? 'Using the model.' : 'Built-in examiner. No key needed.');
    nextTurn();
  }

  function submitAnswer() {
    if (state.busy) return;
    var answer = el.answer.value.trim();
    if (!answer) {
      setStatus('Type an answer first.', 'warn');
      return;
    }
    var turn = state.turn || {};
    state.history.push({ question: el.question.textContent, answer: answer });

    /* Counted here, when the answer is given, not when the question went up: a
       student who ends on question four answered three, and the summary has to
       agree with the grip figure, which counts the concepts they actually reached. */
    state.questions += 1;
    if (turn.kind === 'pushback') state.pushbacks += 1;

    if (state.scorecard) {
      var entry = state.scorecard.record(turn.conceptId || turn.concept, answer);
      if (entry) updatePanel(el.panel, state.scorecard);
    }
    nextTurn();
  }

  function endSession() {
    /* Any answer still in flight belongs to the session that just ended. */
    state.session += 1;
    state.busy = false;
    el.send.disabled = false;

    var summary = state.scorecard ? state.scorecard.summary() : null;

    el.summaryCount.textContent = String(state.questions);
    el.summaryPushbacks.textContent = String(state.pushbacks);
    el.summaryCountWord.textContent = state.questions === 1 ? 'question' : 'questions';
    el.summaryPushbackWord.textContent = state.pushbacks === 1 ? 'follow-up' : 'follow-ups';

    if (summary && summary.attempted) {
      var notReached = summary.counts.unasked
        ? ', ' + summary.counts.unasked + ' not reached'
        : '';
      el.summaryGrip.textContent =
        'Concept grip ' + summary.grip + '% of the ' + summary.attempted + ' reached · ' +
        summary.counts.solid + ' solid, ' +
        summary.counts.partial + ' getting there, ' +
        summary.counts.thin + ' thin' + notReached + '.';
      el.summaryGrip.hidden = false;
    } else {
      el.summaryGrip.hidden = true;
    }

    if (summary) {
      buildPanel(el.summaryPanel, state.scorecard);
      if (!summary.attempted) {
        el.summaryWeak.textContent = 'You ended before answering anything, so there is nothing to score yet.';
      } else if (summary.weak.length) {
        el.summaryWeak.textContent = 'Revise first: ' + summary.weak.join(', ') + '.';
      } else {
        el.summaryWeak.textContent = 'Every concept you reached came out solid.';
      }
      el.summaryWeak.hidden = false;
    }

    show('summary-screen');
  }

  function restart() {
    state.session += 1;
    state.busy = false;
    state.history = [];
    state.turn = null;
    state.questions = 0;
    state.pushbacks = 0;
    show('start-screen');
    setStatus('');
  }

  document.addEventListener('DOMContentLoaded', function () {
    el = {
      chapter: $('chapter'),
      key: $('key'),
      keyBox: $('key-box'),
      model: $('model'),
      start: $('start-btn'),
      panel: $('panel'),
      question: $('question'),
      counter: $('counter'),
      answer: $('answer'),
      send: $('send-btn'),
      end: $('end-btn'),
      transcript: $('transcript'),
      status: $('status'),
      summaryCount: $('summary-count'),
      summaryCountWord: $('summary-count-word'),
      summaryPushbacks: $('summary-pushbacks'),
      summaryPushbackWord: $('summary-pushback-word'),
      summaryGrip: $('summary-grip'),
      summaryPanel: $('summary-panel'),
      summaryWeak: $('summary-weak'),
      again: $('again-btn')
    };

    (window.RANKPULSE_BANK.chapters || []).forEach(function (chapter) {
      var option = document.createElement('option');
      option.value = chapter.id;
      option.textContent = chapter.title;
      el.chapter.appendChild(option);
    });

    // With the proxy live a student never sees a key at all.
    if (NS.hasProxy() && el.keyBox) el.keyBox.hidden = true;

    el.start.addEventListener('click', startSession);
    el.send.addEventListener('click', submitAnswer);
    el.end.addEventListener('click', endSession);
    el.again.addEventListener('click', restart);
    el.answer.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        submitAnswer();
      }
    });
  });
})();
