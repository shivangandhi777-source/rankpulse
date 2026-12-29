/*
 * voice.js - the mouth and the ears.
 *
 * Two browser APIs, no service and no key:
 * - speechSynthesis reads the question out loud.
 * - SpeechRecognition (Chrome, Edge, Safari) turns a spoken answer into text.
 *
 * Both are optional. Where a browser has neither, the app is the typed viva it
 * was before: nothing here is allowed to be the reason a student cannot answer.
 *
 * A test can stand its own version in by setting window.RANKPULSE_VOICE before
 * this file loads, the same way gemini.js takes a proxy override.
 */
(function (root) {
  'use strict';

  var NS = (root.RankPulse = root.RankPulse || {});

  var Recognition = root.SpeechRecognition || root.webkitSpeechRecognition || null;
  var synth = root.speechSynthesis || null;

  function realSpeak(text) {
    return new Promise(function (resolve) {
      if (!synth || !text) return resolve(false);
      try {
        synth.cancel();
        var utterance = new root.SpeechSynthesisUtterance(String(text));
        utterance.lang = 'en-IN';
        utterance.rate = 0.98;
        utterance.pitch = 1;
        var voice = pickVoice();
        if (voice) utterance.voice = voice;
        var done = false;
        var finish = function () {
          if (done) return;
          done = true;
          resolve(true);
        };
        utterance.onend = finish;
        utterance.onerror = finish;
        /* Some browsers never fire onend for a cancelled utterance. */
        setTimeout(finish, Math.min(20000, 1500 + String(text).length * 90));
        synth.speak(utterance);
      } catch (e) {
        resolve(false);
      }
    });
  }

  /* Android reports en_us with an underscore; the spec says en-US. Compare the
     same way everywhere so one form is not silently skipped. */
  function normalise(lang) {
    return String(lang || '').toLowerCase().replace(/_/g, '-');
  }

  /* The order is deliberate. Chrome itself ships only US and UK English, so a
     device with no Indian voice would otherwise land on Google US English,
     which is the voice of the assistant everyone already hears. UK English
     sounds plainly different, so it comes next. */
  var PREFERENCE = ['en-in', 'en-gb', 'en-us'];

  /* A voice the student picked on the start screen, by voiceURI or name. */
  var chosen = null;

  function matchesChosen(v) {
    if (!chosen) return false;
    return v.voiceURI === chosen || v.name === chosen;
  }

  function orderVoices(voices) {
    var english = (voices || []).filter(function (v) { return /^en/i.test(normalise(v.lang)); });
    var ranked = [];
    english.forEach(function (v) {
      if (matchesChosen(v)) ranked.push(v);
    });
    PREFERENCE.forEach(function (want) {
      english.forEach(function (v) {
        if (normalise(v.lang) === want && ranked.indexOf(v) === -1) ranked.push(v);
      });
    });
    english.forEach(function (v) {
      if (ranked.indexOf(v) === -1) ranked.push(v);
    });
    return ranked;
  }

  function allVoices() {
    try {
      return (synth && synth.getVoices && synth.getVoices()) || [];
    } catch (e) {
      return [];
    }
  }

  function pickVoice() {
    var ranked = orderVoices(allVoices());
    return ranked[0] || null;
  }

  var current = null;   // the live recognition object, so stop() can reach it

  function realListen(handlers) {
    if (!Recognition) {
      handlers.error && handlers.error('unsupported');
      return null;
    }
    var rec;
    try {
      rec = new Recognition();
    } catch (e) {
      handlers.error && handlers.error('unsupported');
      return null;
    }
    rec.lang = 'en-IN';
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    var finished = false;
    var stopOnce = function () {
      if (finished) return;
      finished = true;
      current = null;
      handlers.end && handlers.end();
    };

    rec.onresult = function (event) {
      var interim = '';
      var finalText = '';
      for (var i = event.resultIndex; i < event.results.length; i += 1) {
        var result = event.results[i];
        var text = result[0] && result[0].transcript ? result[0].transcript : '';
        if (result.isFinal) finalText += text;
        else interim += text;
      }
      if (finalText) handlers.final && handlers.final(finalText.trim());
      else if (interim) handlers.interim && handlers.interim(interim.trim());
    };
    rec.onerror = function (event) {
      var code = (event && event.error) || 'unknown';
      handlers.error && handlers.error(code);
    };
    rec.onend = stopOnce;

    current = rec;
    try {
      rec.start();
    } catch (e) {
      handlers.error && handlers.error('start-failed');
      stopOnce();
      return null;
    }
    return rec;
  }

  function realStop() {
    if (current) {
      try { current.stop(); } catch (e) { /* already stopped */ }
      current = null;
    }
    if (synth) {
      try { synth.cancel(); } catch (e) { /* nothing speaking */ }
    }
  }

  /* The stand-in, if a test brought one. */
  var injected = (root.RANKPULSE_VOICE && typeof root.RANKPULSE_VOICE === 'object') ? root.RANKPULSE_VOICE : null;

  NS.voice = {
    canSpeak: function () {
      if (injected) return Boolean(injected.canSpeak);
      return Boolean(synth && root.SpeechSynthesisUtterance);
    },
    canListen: function () {
      if (injected) return Boolean(injected.canListen);
      return Boolean(Recognition);
    },
    speak: function (text) {
      if (injected) return Promise.resolve(injected.speak ? injected.speak(text) : false);
      return realSpeak(text);
    },
    listen: function (handlers) {
      var h = handlers || {};
      if (injected) return injected.listen ? injected.listen(h) : null;
      return realListen(h);
    },
    stop: function () {
      if (injected) { if (injected.stop) injected.stop(); return; }
      realStop();
    },
    /* The English voices in the order the app would use them, best first. The
       start screen's picker and the tests both read this. */
    englishVoices: function () {
      if (injected) return [];
      return orderVoices(allVoices());
    },
    /* Set the voice the student chose; null goes back to the app's own order. */
    choose: function (voiceURI) {
      chosen = voiceURI || null;
    },
    chosenVoice: function () {
      return chosen;
    },
    /* On Android the page does not choose the voice: the phone's own
       text-to-speech setting does, and Chrome may ignore a requested voice
       anyway. The app says so instead of offering a control that does nothing. */
    phoneChoosesVoice: function () {
      if (injected) return false;
      var ua = (root.navigator && root.navigator.userAgent) || '';
      return /Android/i.test(ua);
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
