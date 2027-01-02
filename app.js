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
    useModel: false,      // is the model writing the questions
    markWithModel: false, // is the model marking the answers (separate on purpose)
    engine: null,
    scorecard: null,
    history: [],
    turn: null,
    questions: 0,      // questions answered, not questions asked
    asked: 0,          // questions put on screen, answered or skipped
    pushbacks: 0,      // follow-ups answered
    busy: false,
    session: 0,        // bumped whenever a session starts, ends or restarts
    speak: true,       // read the questions out loud
    listening: false,
    lastAnswered: null,   // the concept the last answer was about
    explained: null,      // the concept whose drawing is on screen
    patchDays: 7       // the patch length the student last chose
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

  /* When the model's mark is not used, the panel says why. Both lines end the
     same way, because in both cases the score beside them is the keyword one. */
  var MARK_NOTE = {
    unquoted: 'The examiner could not quote anything from this answer, so the score comes from matching your words to the ideas.',
    unread: 'The examiner found nothing it could quote in this answer, so the score comes from matching your words to the ideas.'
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
      a.textContent = turn.answer
        ? 'You: ' + turn.answer
        : (turn.skipped ? 'You: (skipped)' : 'You: (no answer)');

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
      /* A concept the examiner has not reached is not a row of nothing: it is
         simply not on the panel yet. */
      row.hidden = entry.status === 'unasked';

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

      /* The student's own words behind the mark, when the model gave them and
         the quotes survived the check. Nothing is invented when there are none. */
      var evidence = document.createElement('p');
      evidence.className = 'concept-evidence';
      evidence.hidden = true;
      row.appendChild(evidence);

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
      row.hidden = entry.status === 'unasked';
      // An attempted concept always shows something: a 0% bar would say nothing
      // at all, and the point of the panel is to be read at a glance.
      var width = entry.status === 'unasked' ? 0 : Math.max(6, Math.round((entry.best || 0) * 100));
      fill.style.width = width + '%';
      row.dataset.state = entry.status;
      label.textContent = PANEL_TEXT[entry.status];
      row.setAttribute('aria-label', entry.concept + ': ' + PANEL_SPOKEN[entry.status]);

      var evidence = row.querySelector('.concept-evidence');
      if (evidence) {
        var seen = {};
        var quotes = (entry.evidence || []).filter(function (item) {
          if (!item || !item.quote) return false;
          var key = String(item.quote).toLowerCase();
          if (seen[key]) return false;   // two ideas carried by one phrase is one quote
          seen[key] = true;
          return true;
        });
        evidence.innerHTML = '';
        if (!quotes.length) {
          /* No mark to show: say which of the two things happened, rather than
             leaving a short bar with no reason next to it. */
          var note = MARK_NOTE[entry.note];
          if (note) {
            evidence.textContent = note;
            evidence.hidden = false;
          } else {
            evidence.hidden = true;
          }
        } else {
          quotes.slice(0, 2).forEach(function (item, i) {
            if (i) evidence.appendChild(document.createTextNode(' · '));
            var q = document.createElement('q');
            q.textContent = item.quote;
            evidence.appendChild(q);
          });
          evidence.hidden = false;
        }
      }
    });

    syncPanel(container);
  }

  /* The panel is only as tall as what has been asked. Until the examiner
     reaches a concept there is no panel at all, just the line that says where
     it will be; on the summary, a session with no answers shows no panel. */
  function syncPanel(container) {
    var any = Boolean(container.querySelector('.concept:not([hidden])'));
    if (container === el.panel) {
      if (el.panelCard) el.panelCard.hidden = !any;
      if (el.panelEmpty) el.panelEmpty.hidden = any;
    } else if (container === el.summaryPanel) {
      container.hidden = !any;
      if (el.summaryPanelHead) el.summaryPanelHead.hidden = !any;
    }
  }

  /* ---------- the score ring ---------- */

  var RING_SIZES = { small: 54, large: 92 };

  function buildRing(host, size) {
    if (!host) return;
    var radius = (size / 2) - 4;
    var circumference = 2 * Math.PI * radius;
    var centre = size / 2;
    host.innerHTML =
      '<svg viewBox="0 0 ' + size + ' ' + size + '" width="' + size + '" height="' + size + '" aria-hidden="true">' +
        '<circle class="ring-track" cx="' + centre + '" cy="' + centre + '" r="' + radius + '"></circle>' +
        '<circle class="ring-fill" cx="' + centre + '" cy="' + centre + '" r="' + radius + '" ' +
          'stroke-dasharray="' + circumference.toFixed(2) + '" stroke-dashoffset="' + circumference.toFixed(2) + '"></circle>' +
      '</svg>' +
      '<span class="ring-label"></span>';
    host.dataset.circumference = String(circumference);
  }

  /* The ring shows the same number the summary prints, from the same scorecard:
     solid counts whole, getting there counts half, over the concepts reached. */
  function setRing(host, summary, spoken) {
    if (!host) return;
    var fill = host.querySelector('.ring-fill');
    var label = host.querySelector('.ring-label');
    var circumference = Number(host.dataset.circumference) || 0;
    var attempted = summary && summary.attempted ? summary.attempted : 0;
    var percent = attempted ? Math.max(0, Math.min(100, summary.grip)) : 0;

    /* A score of nothing is not a score. Until an answer has been marked the
       ring is not on screen at all: the viva opens on the question, not on a
       dash where a score will be, and an empty session ends without one. */
    host.hidden = !attempted;

    if (fill) fill.setAttribute('stroke-dashoffset', (circumference * (1 - percent / 100)).toFixed(2));
    if (label) label.textContent = attempted ? percent + '%' : '—';
    host.dataset.tone = !attempted ? 'none' : percent >= 67 ? 'good' : percent >= 34 ? 'mid' : 'low';
    host.setAttribute('aria-label', spoken + ': ' + (attempted ? percent + ' per cent' : 'nothing answered yet'));
  }

  /* ---------- the session ---------- */

  /* ---------- voice ---------- */

  var MIC_IDLE = 'Answer out loud';

  function stopMic() {
    state.listening = false;
    if (el.mic) {
      el.mic.textContent = MIC_IDLE;
      el.mic.classList.remove('listening');
      el.mic.setAttribute('aria-pressed', 'false');
    }
  }

  function micError(code) {
    if (code === 'not-allowed' || code === 'service-not-allowed') return 'The microphone is blocked. Allow it in the address bar, or type your answer.';
    if (code === 'no-speech') return 'I did not hear anything. Press it again, or type your answer.';
    if (code === 'network') return 'The speech service is unreachable. Type your answer instead.';
    if (code === 'unsupported') return 'This browser cannot listen. Type your answer instead.';
    return 'I could not hear that. Type your answer instead.';
  }

  function speakQuestion(text) {
    /* The switch is read here, not at the start of the session: a student who
       turns the voice off mid-session means the next question too. */
    var on = el.speakToggle ? el.speakToggle.checked : state.speak;
    if (!on || !text) return;
    if (!NS.voice || !NS.voice.canSpeak()) return;
    NS.voice.speak(text);
  }

  var VOICE_KEY = 'rankpulse.voice';

  /* Chrome ships only US and UK English, and the phone decides on Android, so a
     picker only makes sense where the page really has a choice: two or more
     English voices on a device that lets the page choose. */
  function buildVoicePicker() {
    if (!NS.voice || !NS.voice.englishVoices) return false;
    if (NS.voice.phoneChoosesVoice && NS.voice.phoneChoosesVoice()) return false;
    if (!el.voice || !el.voiceLabel) return false;
    var voices = NS.voice.englishVoices();
    if (voices.length < 2) return false;

    var saved = null;
    try { saved = window.localStorage.getItem(VOICE_KEY); } catch (e) { saved = null; }

    voices.forEach(function (v) {
      var option = document.createElement('option');
      option.value = v.voiceURI || v.name;
      option.textContent = v.name + ' · ' + v.lang;
      el.voice.appendChild(option);
    });

    var wanted = null;
    if (saved) {
      Array.prototype.forEach.call(el.voice.options, function (o) {
        if (o.value === saved) wanted = saved;
      });
    }
    if (wanted) {
      el.voice.value = wanted;
      NS.voice.choose(wanted);
    } else {
      el.voice.value = voices[0].voiceURI || voices[0].name;
    }

    el.voiceLabel.hidden = false;
    el.voice.hidden = false;
    if (el.voiceHear) el.voiceHear.hidden = false;

    var sample = 'This is the voice that will read your questions.';
    el.voice.addEventListener('change', function () {
      NS.voice.choose(el.voice.value);
      try { window.localStorage.setItem(VOICE_KEY, el.voice.value); } catch (e) { /* private mode */ }
      NS.voice.speak(sample);
    });
    if (el.voiceHear) {
      el.voiceHear.addEventListener('click', function () {
        NS.voice.choose(el.voice.value);
        NS.voice.speak(sample);
      });
    }
    return true;
  }

  function toggleMic() {
    if (state.listening) {
      if (NS.voice) NS.voice.stop();
      stopMic();
      return;
    }
    if (state.busy || !NS.voice || !NS.voice.canListen()) return;

    /* The question may still be being read out: stop it before listening, or the
       microphone hears the examiner and answers it. */
    NS.voice.stop();

    state.listening = true;
    el.mic.textContent = 'Listening… press to stop';
    el.mic.classList.add('listening');
    el.mic.setAttribute('aria-pressed', 'true');
    setStatus('Listening.', 'live');

    /* Anything already in the box is kept: a second press of the microphone
       adds to the answer rather than wiping what the student typed or fixed. */
    var already = el.answer.value.trim();

    NS.voice.listen({
      interim: function (text) {
        el.answer.value = already ? already + ' ' + text : text;
      },
      final: function (text) {
        stopMic();
        var heard = (text || '').trim();
        if (!heard) {
          if (already) setStatus('Nothing more heard. Your answer is still in the box.');
          else setStatus('I did not catch that. Try again, or type it.', 'warn');
          return;
        }
        /* The words land in the box and stay there. Nothing is sent until the
           student presses Send answer: a misheard word is theirs to fix first. */
        el.answer.value = already ? already + ' ' + heard : heard;
        setStatus('Check the words, then tap Send answer.');
        el.answer.focus();
      },
      error: function (code) {
        stopMic();
        setStatus(micError(code), 'warn');
      },
      end: function () {
        stopMic();
      }
    });
  }

  function renderQuestion(turn) {
    el.question.textContent = turn.question;
    el.question.dataset.kind = turn.kind || 'question';
    delete el.question.dataset.pending;
    /* Skip is a control over a question. Before there is one it is not here. */
    if (el.skip) el.skip.hidden = false;
    state.asked += 1;
    el.counter.textContent = 'Question ' + state.asked + (turn.kind === 'pushback' ? ' · follow-up' : '');
    el.answer.value = '';
    speakQuestion(turn.question);
    el.answer.focus();
  }

  function nextTurn() {
    state.busy = true;
    el.send.disabled = true;
    if (el.skip) el.skip.disabled = true;

    /* The model can take ten seconds. If the student ends the session while it is
       still thinking, the answer arrives for a session that no longer exists: it
       must not paint a question over the summary screen. */
    var session = state.session;

    var finish = function (turn, note) {
      if (session !== state.session) return;
      state.busy = false;
      el.send.disabled = false;
      if (el.skip) el.skip.disabled = false;
      if (note) setStatus(note, 'warn');
      else if (state.useModel) setStatus('Using the model.');
      if (!turn || turn.done) return endSession();
      if (state.lastAnswered && !sameConcept(turn, state.lastAnswered)) showExplanation(state.lastAnswered);
      else hideExplanation();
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
        /* A skipped question reaches the model marked as skipped, in the answer
           field itself: the shared service reads that field, so the model moves
           on instead of probing an answer nobody gave. The scorecard never sees
           this: the turn is skipped and nothing is recorded. */
        history: state.history.map(function (turn) {
          return turn.skipped ? { question: turn.question, answer: '(skipped)', skipped: true } : turn;
        })
      })
        .then(function (turn) { finish(turn); })
        .catch(function (err) {
          /* Only the questions fall back. Marking is a different route to the
             same service and keeps going, so one slow question does not cost
             the student the quotes behind their marks. */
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
    if (NS.voice) NS.voice.stop();
    stopMic();
    state.speak = el.speakToggle ? el.speakToggle.checked : true;
    state.chapterId = el.chapter.value;
    state.apiKey = el.key.value.trim();
    state.model = el.model.value;
    state.useModel = Boolean(state.apiKey) || NS.hasProxy();
    state.markWithModel = state.useModel;
    state.engine = new NS.LocalExaminer(state.chapterId);
    state.scorecard = new NS.Scorecard(state.chapterId);
    state.history = [];
    state.turn = null;
    state.questions = 0;
    state.pushbacks = 0;
    state.asked = 0;
    state.lastAnswered = null;
    hideExplanation();
    el.transcript.innerHTML = '';
    buildPanel(el.panel, state.scorecard);
    buildRing(el.ringLive, RING_SIZES.small);
    setRing(el.ringLive, state.scorecard.summary(), 'Session score so far');
    show('viva-screen');
    /* Nothing on this screen can do anything until a question is up: no Skip to
       press, no score ring, and no question left over from the last session. */
    if (el.skip) el.skip.hidden = true;
    el.counter.textContent = '';
    el.question.textContent = '';
    el.question.dataset.kind = 'question';
    el.question.dataset.pending = 'true';
    if (el.sheet) el.sheet.hidden = true;
    setStatus(state.useModel ? 'Using the model.' : 'Built-in examiner. No key needed.');
    nextTurn();
  }

  /* How this answer is scored. With the model on, the model marks it against the
     concept's ideas and must quote the student's own words for every idea it
     credits; the app checks the quotes and does the arithmetic. Anything that
     goes wrong - a busy service, a reply with no usable quote - falls back to the
     keyword score, which needs nothing and never invents anything. */
  function scoreAnswer(turn, answer, session) {
    if (!state.scorecard) return;
    var key = turn.conceptId || turn.concept;
    var entry = state.scorecard.find(key);
    if (!entry) return;

    var keyword = function () {
      if (session !== state.session) return;
      var scored = state.scorecard.record(key, answer);
      if (scored) refreshScores();
    };

    if (!state.markWithModel || !NS.geminiMark) return keyword();

    var asked = NS.geminiMark({
      chapterTitle: NS.findChapter(state.chapterId).title,
      concept: entry.concept,
      ideas: entry.ideas,
      answer: answer,
      model: state.model
    });

    asked.then(function (mark) {
      if (session !== state.session) return;
      /* A total zero from the model falls back to the keyword score inside the
         scorecard; a partial mark stands, even where keywords would say more. */
      var scored = state.scorecard.applyMarkOrFloor(key, answer, (mark && mark.credited) || [], {
        rejected: (mark && mark.rejected) || 0
      });
      if (!scored) return keyword();
      refreshScores();
    }).catch(function () {
      keyword();
    });
  }

  function refreshScores() {
    updatePanel(el.panel, state.scorecard);
    setRing(el.ringLive, state.scorecard.summary(), 'Session score so far');
  }

  function submitAnswer() {
    if (state.busy) return;
    var answer = el.answer.value.trim();
    if (!answer) {
      setStatus('Type an answer first.', 'warn');
      return;
    }
    var turn = state.turn || {};
    var session = state.session;
    state.history.push({ question: el.question.textContent, answer: answer });

    /* Counted here, when the answer is given, not when the question went up: a
       student who ends on question four answered three, and the summary has to
       agree with the grip figure, which counts the concepts they actually reached. */
    state.questions += 1;
    if (turn.kind === 'pushback') state.pushbacks += 1;
    /* The day counts as practised here, when the answer is given: a student who
       answers and then closes the tab still practised today. */
    if (NS.Progress) NS.Progress.recordAnswer();

    var entry = state.scorecard ? state.scorecard.find(turn.conceptId || turn.concept) : null;
    state.lastAnswered = entry ? { id: entry.id, concept: entry.concept, ideas: entry.ideas } : null;

    scoreAnswer(turn, answer, session);
    nextTurn();
  }

  /* Passing on a question is not an answer. The turn goes into the transcript
     as skipped, nothing is scored, and the concept stays unasked: the panel must
     not read a blank as a thin answer. */
  function skipQuestion() {
    if (state.busy) return;
    state.history.push({ question: el.question.textContent, answer: '', skipped: true });
    setStatus('');
    nextTurn();
  }

  /* ---------- the study patch ---------- */

  function renderPatch(summary) {
    if (!el.patch) return null;
    if (!state.scorecard || !summary || !summary.attempted) {
      el.patch.hidden = true;
      return null;
    }
    el.patch.hidden = false;
    var patch = NS.Patch.build(state.scorecard, state.patchDays);
    el.patchLine.textContent = NS.Patch.summaryLine(patch);
    /* No weak concepts, no length to choose. */
    if (el.patchLengths) el.patchLengths.hidden = patch.empty;
    el.patchPlan.innerHTML = '';
    patch.plan.forEach(function (day) {
      var li = document.createElement('li');
      li.className = 'patch-day';
      li.dataset.state = day.state;

      var no = document.createElement('span');
      no.className = 'patch-day-no';
      no.textContent = 'Day ' + day.day;

      var task = document.createElement('p');
      task.className = 'patch-day-task';
      /* The concept is the subject of the sentence, so it is marked inside it
         rather than printed twice. */
      var parts = day.task.split(day.concept);
      parts.forEach(function (part, i) {
        task.appendChild(document.createTextNode(part));
        if (i < parts.length - 1) {
          var name = document.createElement('span');
          name.className = 'patch-day-concept';
          name.textContent = day.concept;
          task.appendChild(name);
        }
      });

      li.appendChild(no);
      li.appendChild(task);
      el.patchPlan.appendChild(li);
    });

    return patch;
  }

  function choosePatchLength(days) {
    var length = Number(days);
    if (NS.Patch.LENGTHS.indexOf(length) === -1) return;
    state.patchDays = length;
    if (NS.Progress) NS.Progress.setPatchDays(length);
    if (el.patch) {
      Array.prototype.forEach.call(el.patch.querySelectorAll('.chip'), function (chip) {
        chip.classList.toggle('is-on', Number(chip.dataset.days) === length);
      });
    }
    /* The home screen asks the same question, so the two sets of chips and the
       saved length always agree. */
    if (NS.Dashboard) NS.Dashboard.setPatchDays(length);
    if (state.scorecard) renderPatch(state.scorecard.summary());
  }

  /* ---------- the study sheet ---------- */

  /* The session as plain text, built once when it ends, so what lands on the
     clipboard is the session that just happened rather than a live re-reading
     of a scorecard the student might change afterwards. */
  function renderSheet(summary, patch) {
    if (!el.sheet) return;
    var open = Boolean(summary && summary.attempted && NS.Sheet);
    el.sheet.hidden = !open;
    if (!open) return;

    el.sheetText.value = NS.Sheet.build({
      chapter: NS.findChapter(state.chapterId),
      date: new Date(),
      questions: state.questions,
      pushbacks: state.pushbacks,
      summary: summary,
      entries: state.scorecard ? state.scorecard.entries : [],
      patch: patch,
      url: location.origin + location.pathname
    });
    el.sheetStatus.textContent = '';
    if (el.sheetMore) el.sheetMore.open = false;
  }

  /* The sheet is the whole session, so the box is as tall as the words in it:
     no second scrollbar inside the page, and nothing left out of sight. */
  function sizeSheet() {
    if (!el.sheetText || el.sheetMore && !el.sheetMore.open) return;
    el.sheetText.style.height = 'auto';
    el.sheetText.style.height = (el.sheetText.scrollHeight + 2) + 'px';
  }

  /* The clipboard is the point, but it is not guaranteed: a browser can refuse
     it, and a page opened from a file has no permission at all. Then the sheet
     goes on screen, selected, so it can still be copied by hand. */
  function copySheet() {
    if (!el.sheetText) return;
    var text = el.sheetText.value;
    if (!text) return;

    var finished = false;

    /* The sheet goes on screen, selected, and the browser gets one more try at
       the clipboard by itself. This is the route when the clipboard refuses,
       and the route when it never answers at all. */
    var byHand = function (message) {
      if (finished) return;
      finished = true;
      if (el.sheetMore) el.sheetMore.open = true;
      el.sheetStatus.textContent = message;
      window.setTimeout(function () {
        sizeSheet();
        el.sheetText.focus();
        el.sheetText.select();
        /* Selecting all of it leaves the box scrolled to the last day; the
           sheet is meant to be read from the top. */
        el.sheetText.scrollTop = 0;
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        if (ok) el.sheetStatus.textContent = 'Copied. The sheet is below as well.';
      }, 0);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      /* A clipboard write can hang instead of failing: the document is not
         focused, or a permission prompt is waiting behind the page. A button
         that does nothing is worse than one that offers the text, so the
         promise gets a moment and then the sheet is put on screen anyway. */
      var timer = window.setTimeout(function () {
        byHand('The clipboard did not answer. The sheet is below: select it and copy.');
      }, 1200);
      navigator.clipboard.writeText(text).then(function () {
        window.clearTimeout(timer);
        if (finished) return;
        finished = true;
        el.sheetStatus.textContent = 'Copied. Paste it into your notes, or read it below.';
      }, function () {
        window.clearTimeout(timer);
        byHand('This browser will not copy for me. The sheet is below: select it and copy.');
      });
    } else {
      byHand('This browser will not copy for me. The sheet is below: select it and copy.');
    }
  }

  /* ---------- the explanation after an answer ---------- */

  function ideaList(ideas) {
    var words = (ideas || []).filter(Boolean);
    if (words.length < 2) return words.join('');
    return words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1];
  }

  function hideExplanation() {
    if (!el.explain) return;
    el.explain.hidden = true;
    state.explained = null;
  }

  /* The drawing goes with the explanation, which comes after the answer is
     scored and the examiner has moved to another concept. While a follow-up on
     the same concept is on screen, the card waits: the picture is the answer. */
  function showExplanation(entry) {
    if (!el.explain || !entry) return hideExplanation();
    var svg = NS.Diagrams && NS.Diagrams.has(entry.id) ? NS.Diagrams.build(entry.id) : null;
    if (!svg) return hideExplanation();
    if (state.explained === entry.id) return;
    el.explainConcept.textContent = entry.concept;
    el.explainIdeas.textContent = 'A full answer carries ' + ideaList(entry.ideas) + '.';
    el.explainDrawn.innerHTML = '';
    el.explainDrawn.appendChild(svg);
    el.explain.hidden = false;
    state.explained = entry.id;
  }

  function sameConcept(turn, entry) {
    if (!turn || !entry) return false;
    if (turn.conceptId && entry.id) return turn.conceptId === entry.id;
    return String(turn.concept || '').toLowerCase() === String(entry.concept || '').toLowerCase();
  }

  /* ---------- the drawings ---------- */

  /* A drawing appears where the app explains rather than where it asks: on the
     summary, after the viva, never beside a live question. A picture of the
     answer during a question would be the hint this app refuses to give.
     Weakest first, at most three, and nothing at all when no concept was
     reached or the concept has no drawing. */
  function renderDrawn(summary) {
    if (!el.drawn || !el.drawnList) return;
    el.drawnList.innerHTML = '';
    var order = { thin: 0, partial: 1, solid: 2 };
    var reached = (state.scorecard ? state.scorecard.entries : [])
      .filter(function (entry) {
        return entry.status !== 'unasked' && NS.Diagrams && NS.Diagrams.has(entry.id);
      })
      .sort(function (a, b) {
        var byState = (order[a.status] || 0) - (order[b.status] || 0);
        if (byState) return byState;
        return (a.best || 0) - (b.best || 0);
      })
      .slice(0, 3);

    if (!reached.length) {
      el.drawn.hidden = true;
      return;
    }

    reached.forEach(function (entry) {
      var figure = document.createElement('figure');
      figure.className = 'dg';
      figure.dataset.conceptId = entry.id;

      var name = document.createElement('p');
      name.className = 'dg-name';
      name.textContent = entry.concept;

      var svg = NS.Diagrams.build(entry.id);
      if (!svg) return;

      var caption = document.createElement('figcaption');
      caption.className = 'dg-cap';
      caption.textContent = NS.Diagrams.caption(entry.id);

      figure.appendChild(name);
      figure.appendChild(svg);
      figure.appendChild(caption);
      el.drawnList.appendChild(figure);
    });

    el.drawn.hidden = !el.drawnList.children.length;
  }

  /* ---------- what the dashboard keeps ---------- */

  /* One record per session that got at least one answer, with the marks the
     scorecard gave. A session ended before anything was answered writes nothing:
     there is no such thing as a session worth remembering that taught nobody
     anything. */
  function saveSession(summary) {
    if (!NS.Progress || !summary || !summary.attempted) return;
    var chapter = NS.findChapter(state.chapterId) || {};
    NS.Progress.recordSession({
      chapterId: state.chapterId,
      chapterTitle: chapter.title || '',
      subject: chapter.subject || '',
      questions: state.questions,
      pushbacks: state.pushbacks,
      grip: summary.grip,
      attempted: summary.attempted,
      counts: summary.counts,
      entries: (state.scorecard ? state.scorecard.entries : []).map(function (entry) {
        return { id: entry.id, concept: entry.concept, status: entry.status, best: entry.best };
      })
    });
  }

  function endSession() {
    /* Any answer still in flight belongs to the session that just ended. */
    state.session += 1;
    state.busy = false;
    el.send.disabled = false;
    if (el.skip) el.skip.disabled = false;
    if (NS.voice) NS.voice.stop();
    stopMic();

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

    /* A session that ended before anything was answered has no count and no
       score to show: the one line below says what happened instead. */
    if (el.summaryLine) el.summaryLine.hidden = state.questions === 0;
    if (el.summaryRingWrap) el.summaryRingWrap.hidden = !(summary && summary.attempted);

    if (summary) {
      buildRing(el.ringSummary, RING_SIZES.large);
      setRing(el.ringSummary, summary, 'Session score');
      buildPanel(el.summaryPanel, state.scorecard);
      if (!summary.attempted) {
        el.summaryWeak.textContent = state.questions
          ? 'The examiner could not match those answers to a concept in this chapter, so there is nothing to score yet.'
          : 'You ended before answering anything, so there is nothing to score yet.';
      } else if (summary.weak.length) {
        el.summaryWeak.textContent = 'Revise first: ' + summary.weak.join(', ') + '.';
      } else {
        el.summaryWeak.textContent = 'Every concept you reached came out solid.';
      }
      el.summaryWeak.hidden = false;
    }

    var patch = renderPatch(summary);
    renderSheet(summary, patch);
    renderDrawn(summary);
    saveSession(summary);
    if (NS.Dashboard) NS.Dashboard.render();

    show('summary-screen');
  }

  function restart() {
    state.session += 1;
    state.busy = false;
    if (NS.voice) NS.voice.stop();
    stopMic();
    state.history = [];
    state.turn = null;
    state.questions = 0;
    state.pushbacks = 0;
    state.asked = 0;
    state.lastAnswered = null;
    hideExplanation();
    show('start-screen');
    setStatus('');
    /* Home again: the session just ended is in the numbers now. */
    if (NS.Dashboard) NS.Dashboard.render();
  }

  document.addEventListener('DOMContentLoaded', function () {
    el = {
      chapter: $('chapter'),
      key: $('key'),
      keyBox: $('advanced'),
      model: $('model'),
      start: $('start-btn'),
      panel: $('panel'),
      panelCard: $('panel-card'),
      panelEmpty: $('panel-empty'),
      summaryPanelHead: $('summary-panel-head'),
      question: $('question'),
      counter: $('counter'),
      answer: $('answer'),
      send: $('send-btn'),
      skip: $('skip-btn'),
      mic: $('mic-btn'),
      patch: $('patch'),
      /* Scoped to the summary: the home screen has its own row of the same
         chips, and an unscoped query would hide the wrong one. */
      patchLengths: document.querySelector('#patch .patch-lengths'),
      patchLine: $('patch-line'),
      patchPlan: $('patch-plan'),
      drawn: $('drawn'),
      drawnList: $('drawn-list'),
      explain: $('explain'),
      explainConcept: $('explain-concept'),
      explainDrawn: $('explain-drawn'),
      explainIdeas: $('explain-ideas'),
      ringLive: $('ring-live'),
      ringSummary: $('ring-summary'),
      speakToggle: $('speak-toggle'),
      voiceHint: $('voice-hint'),
      voice: $('voice'),
      voiceLabel: $('voice-label'),
      voiceHear: $('voice-hear'),
      end: $('end-btn'),
      transcript: $('transcript'),
      status: $('status'),
      summaryCount: $('summary-count'),
      summaryLine: $('summary-line'),
      summaryRingWrap: $('summary-ring-wrap'),
      sheet: $('sheet'),
      sheetBtn: $('sheet-btn'),
      sheetStatus: $('sheet-status'),
      sheetMore: $('sheet-more'),
      sheetText: $('sheet-text'),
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
      option.textContent = chapter.short || chapter.title;
      el.chapter.appendChild(option);
    });

    // With the proxy live a student never sees a key at all.
    /* The shared service is the default, but the own-key box stays on the start
       screen: if the service is down, a student with a key has something to use. */

    /* No microphone API here (Firefox, or an old browser): the typed viva is
       the whole app, so the button simply is not there. */
    if (!NS.voice || !NS.voice.canListen()) {
      if (el.mic) el.mic.hidden = true;
    }
    if (!NS.voice || !NS.voice.canSpeak()) {
      if (el.speakToggle) {
        el.speakToggle.checked = false;
        el.speakToggle.disabled = true;
      }
      state.speak = false;
    } else if (buildVoicePicker()) {
      /* the picker is on screen and names the voice in use */
    } else if (el.voiceHint && NS.voice.phoneChoosesVoice && NS.voice.phoneChoosesVoice()) {
      /* Android: the page does not get to choose the voice, the phone does. Say
         so plainly instead of offering a picker that would be ignored. */
      el.voiceHint.textContent = 'On this phone the reading voice comes from your own text-to-speech settings: Settings, Accessibility, Text-to-speech.';
      el.voiceHint.hidden = false;
    }

    buildRing(el.ringLive, RING_SIZES.small);

    /* The dashboard reads what was saved and nothing else. It goes up before
       the first viva, so the page opens on the student's own numbers. */
    state.patchDays = NS.Progress ? NS.Progress.patchDays() : state.patchDays;
    if (NS.Dashboard) {
      NS.Dashboard.init({ choose: choosePatchLength });
      NS.Dashboard.render();
    }

    if (el.patch) {
      el.patch.addEventListener('click', function (event) {
        var chip = event.target.closest ? event.target.closest('.chip') : null;
        if (chip && chip.dataset.days) choosePatchLength(chip.dataset.days);
      });
    }

    if (el.mic) el.mic.addEventListener('click', toggleMic);
    el.start.addEventListener('click', startSession);
    el.send.addEventListener('click', submitAnswer);
    if (el.skip) el.skip.addEventListener('click', skipQuestion);
    el.end.addEventListener('click', endSession);
    if (el.sheetBtn) el.sheetBtn.addEventListener('click', copySheet);
    if (el.sheetMore) el.sheetMore.addEventListener('toggle', sizeSheet);
    el.again.addEventListener('click', restart);
    el.answer.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        submitAnswer();
      }
    });
  });
})();
