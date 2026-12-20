/*
 * app.js - the screens and the wiring.
 *
 * start -> viva -> summary. The examiner engines live in examiner.js and
 * gemini.js; this file only moves the conversation between them and the page.
 */
(function () {
  'use strict';

  var NS = window.RankPulse;
  var state = {
    chapterId: null,
    apiKey: '',
    useModel: false,
    engine: null,
    history: [],
    questions: 0,
    pushbacks: 0,
    busy: false
  };

  var el = {};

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

  function renderQuestion(turn) {
    el.question.textContent = turn.question;
    el.question.dataset.kind = turn.kind || 'question';
    el.counter.textContent = 'Question ' + state.questions + (turn.kind === 'pushback' ? ' · follow-up' : '');
    el.answer.value = '';
    el.answer.focus();
  }

  function nextTurn() {
    state.busy = true;
    el.send.disabled = true;

    var finish = function (turn, note) {
      state.busy = false;
      el.send.disabled = false;
      if (note) setStatus(note, 'warn');
      if (!turn || turn.done) return endSession();
      state.questions += 1;
      if (turn.kind === 'pushback') state.pushbacks += 1;
      renderQuestion(turn);
      renderTranscript();
    };

    if (state.useModel) {
      setStatus('Asking the examiner…');
      NS.geminiTurn({
        apiKey: state.apiKey,
        model: state.model,
        chapterTitle: NS.findChapter(state.chapterId).title,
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
    state.chapterId = el.chapter.value;
    state.apiKey = el.key.value.trim();
    state.model = el.model.value;
    state.useModel = Boolean(state.apiKey);
    state.engine = new NS.LocalExaminer(state.chapterId);
    state.history = [];
    state.questions = 0;
    state.pushbacks = 0;
    el.transcript.innerHTML = '';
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
    state.history.push({ question: el.question.textContent, answer: answer });
    nextTurn();
  }

  function endSession() {
    el.summaryCount.textContent = String(state.questions);
    el.summaryPushbacks.textContent = String(state.pushbacks);
    show('summary-screen');
  }

  function restart() {
    state.history = [];
    state.questions = 0;
    state.pushbacks = 0;
    show('start-screen');
    setStatus('');
  }

  document.addEventListener('DOMContentLoaded', function () {
    el = {
      chapter: $('chapter'),
      key: $('key'),
      model: $('model'),
      start: $('start-btn'),
      question: $('question'),
      counter: $('counter'),
      answer: $('answer'),
      send: $('send-btn'),
      end: $('end-btn'),
      transcript: $('transcript'),
      status: $('status'),
      summaryCount: $('summary-count'),
      summaryPushbacks: $('summary-pushbacks'),
      again: $('again-btn')
    };

    (window.RANKPULSE_BANK.chapters || []).forEach(function (chapter) {
      var option = document.createElement('option');
      option.value = chapter.id;
      option.textContent = chapter.title;
      el.chapter.appendChild(option);
    });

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
