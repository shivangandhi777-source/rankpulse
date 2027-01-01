/*
 * gemini.js - the model-backed examiner.
 *
 * One function: geminiTurn({ apiKey, model, chapterTitle, concepts, history })
 *   -> Promise<{ question, kind, concept }>
 * It sends the conversation so far and asks for the next question as JSON.
 *
 * Two ways in:
 * - Through the shared proxy (the same service Paper Forge uses), which holds
 *   the key. A student needs nothing. This is the default.
 * - With a key typed into the app, if anyone ever brings one.
 * - With a key typed into the app. Kept in memory only, never written to a
 *   file or a commit.
 */
(function (root) {
  'use strict';

  var NS = (root.RankPulse = root.RankPulse || {});

  // Google's stable aliases, not pinned version names: pinned names get retired
  // for new keys (gemini-2.5-flash and gemini-2.0-flash now refuse new users).
  var DEFAULT_MODEL = 'gemini-flash-lite-latest';
  var CAREFUL_MODEL = 'gemini-flash-latest';
  var MODELS = [DEFAULT_MODEL, CAREFUL_MODEL];
  var ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/';

  // The shared service, live since 28 Dec 2026: the same function Paper Forge
  // uses, which holds one key so a student never needs one. With this set the
  // key field disappears from the start screen on its own. The window override
  // exists so a test can point the app at a stand-in proxy, or set it to '' to
  // drive the built-in examiner with no network at all.
  var VIVA_PROXY = (typeof root.RANKPULSE_VIVA_PROXY === 'string'
    ? root.RANKPULSE_VIVA_PROXY
    : 'https://paper-forge-proxy.vercel.app/api/viva');

  function systemPrompt(chapterTitle, concepts) {
    var lines = [
      'You are RankPulse, an oral examiner for a school student.',
      'Chapter: ' + chapterTitle + '.',
      'Rules:',
      '1. Ask exactly one question at a time, under 40 words.',
      '2. After the student answers, do not give the answer and do not praise. Probe the weakest part of what they actually said: why did you assume that, explain the mechanism, what happens if that fails.',
      '3. If two answers in a row are strong, ask something harder. If the student misses, step down to an easier question on the same idea.',
      '4. Never repeat a question already asked in this conversation.',
      '5. Stay inside the chapter.',
      '6. You are speaking, not writing. No lists, no markdown, no headings.',
      '7. If the student skipped the last question, do not ask about it and do not ask them to try it: move on to a new question on a different topic.'
    ];
    if (concepts && concepts.length) {
      lines.push('8. Every question must be about one of these chapter topics: ' + concepts.join('; ') + '.');
      lines.push('9. In the "concept" field, name the topic the question is about, using the exact wording from rule 8.');
    }
    lines.push('Reply with JSON only, in this shape: {"question": "...", "kind": "question" | "pushback", "concept": "..."}');
    lines.push('kind is "pushback" when you are probing the previous answer, "question" when you are starting a new idea.');
    return lines.join('\n');
  }

  function transcript(history) {
    if (!history || history.length === 0) return 'This is the start of the session. Ask your first question.';
    return history
      .map(function (turn, i) {
        return 'Q' + (i + 1) + ': ' + turn.question + '\nA' + (i + 1) + ': ' +
          (turn.answer || (turn.skipped ? '(skipped)' : '(no answer)'));
      })
      .join('\n\n');
  }

  function parseReply(text) {
    if (!text) throw new Error('empty reply');
    var cleaned = String(text).trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    var start = cleaned.indexOf('{');
    var end = cleaned.lastIndexOf('}');
    if (start === -1 || end === -1) throw new Error('no JSON in reply');
    var parsed = JSON.parse(cleaned.slice(start, end + 1));
    if (!parsed.question || typeof parsed.question !== 'string') throw new Error('no question in reply');
    return normaliseTurn(parsed);
  }

  /* A model names the topic in its own words: "gas exchange in leaves" for
     "Gas exchange in a leaf". The scorecard matches loosely, but a label sharing
     no words with any topic would score against nothing and the bar would stay
     empty after a real answer, silently. So the reply is snapped to the chapter's
     own wording before the page ever sees it. */
  function snapConcept(label, concepts) {
    var wanted = String(label || '').trim();
    if (!wanted || !concepts || !concepts.length) return wanted;
    var tokenise = NS.tokenise || function (text) {
      return String(text || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
    };
    var labelWords = tokenise(wanted);
    if (!labelWords.length) return wanted;
    var best = '';
    var bestScore = 0;
    concepts.forEach(function (concept) {
      var words = tokenise(concept);
      if (!words.length) return;
      var hits = labelWords.filter(function (word) { return words.indexOf(word) !== -1; }).length;
      var score = hits / labelWords.length;
      if (score > bestScore) { bestScore = score; best = concept; }
    });
    return bestScore >= 0.5 ? best : wanted;
  }

  function normaliseTurn(parsed) {
    if (!parsed || !parsed.question || typeof parsed.question !== 'string') {
      throw new Error('no question in reply');
    }
    return {
      question: parsed.question.trim(),
      kind: parsed.kind === 'pushback' ? 'pushback' : 'question',
      concept: typeof parsed.concept === 'string' ? parsed.concept.trim().slice(0, 80) : ''
    };
  }

  /* The proxy answers {ok:true, data:{question, kind, concept}}. The status code
     decides what happened, not the body: a 429 is a rate limit even when it
     arrives as the host's own page. */
  function askProxy(payload) {
    return fetch(VIVA_PROXY, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify(payload)
    }).then(function (res) {
      return res.text().then(function (raw) {
        var j = null;
        try { j = JSON.parse(raw); } catch (e) { j = null; }
        if (!j) {
          throw new Error(res.status === 429
            ? 'The free service is busy right now.'
            : 'The free service was cut off before it answered.');
        }
        if (res.status === 429) throw new Error(j.error || 'The free service is busy right now.');
        if (!res.ok || j.ok === false) throw new Error(j.error || ('HTTP ' + res.status));
        return normaliseTurn(j.data);
      });
    });
  }

  /* The marking route, next to the viva route on the same service. */
  function markUrl() {
    return VIVA_PROXY.replace(/\/api\/viva$/, '/api/viva-mark');
  }

  /* Ask the model which of a concept's ideas the answer actually carries. It has
     to quote the student's words for every idea it credits, and those quotes are
     checked here before anything is scored. Rejects on any failure, so the caller
     can fall back to the keyword score rather than to nothing. */
  NS.geminiMark = function (options) {
    var answer = String((options && options.answer) || '').trim();
    var ideas = (options && options.ideas) || [];
    if (!VIVA_PROXY || !answer || !ideas.length) return Promise.reject(new Error('no mark'));

    return fetch(markUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({
        chapter: (options && options.chapterTitle) || 'Science',
        concept: String((options && options.concept) || '').slice(0, 90),
        ideas: ideas,
        answer: answer,
        model: MODELS.indexOf(options && options.model) !== -1 ? options.model : DEFAULT_MODEL
      })
    }).then(function (res) {
      return res.text().then(function (raw) {
        var parsed = null;
        try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
        if (!res.ok || !parsed || parsed.ok !== true) {
          throw new Error((parsed && parsed.error) || ('HTTP ' + res.status));
        }
        var credited = (parsed.data && parsed.data.credited) || [];
        var rejected = Number((parsed.data && parsed.data.rejected) || 0) || 0;
        /* Second check, here in the page: the quote has to be in the answer the
           student gave, whatever the service says. */
        var verified = credited.filter(function (credit) {
          return credit && typeof credit.quote === 'string' && quoteInAnswer(credit.quote, answer);
        });
        var dropped = credited.length - verified.length;
        /* Nothing survives: hand back an empty mark with the reason, so the
           panel can say the examiner could not quote the answer rather than
           showing a bare zero. */
        return { credited: verified, dropped: dropped, rejected: rejected + dropped };
      });
    });
  };

  function flatten(text) {
    return String(text || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function quoteInAnswer(quote, answer) {
    var q = flatten(quote);
    if (q.length < 3) return false;
    return flatten(answer).indexOf(q) !== -1;
  }

  NS.geminiTurn = function (options) {
    var apiKey = String(options.apiKey || '').trim();
    var history = options.history || [];
    var concepts = options.concepts || [];
    var model = MODELS.indexOf(options.model) !== -1 ? options.model : DEFAULT_MODEL;

    /* Whatever names the topic, it leaves here as one of the chapter's own. */
    var snap = function (turn) {
      if (turn) turn.concept = snapConcept(turn.concept, concepts);
      return turn;
    };

    if (!apiKey) {
      if (!VIVA_PROXY) return Promise.reject(new Error('no key'));
      return askProxy({
        chapter: options.chapterTitle || 'Science',
        concepts: concepts,
        transcript: history,
        model: model
      }).then(snap);
    }

    var body = {
      systemInstruction: { parts: [{ text: systemPrompt(options.chapterTitle || 'Science', concepts) }] },
      contents: [
        {
          role: 'user',
          parts: [{ text: transcript(history) + '\n\nAsk the next question now. JSON only.' }]
        }
      ],
      generationConfig: { temperature: 0.8, responseMimeType: 'application/json' }
    };

    return fetch(ENDPOINT + model + ':generateContent?key=' + encodeURIComponent(apiKey), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
      .then(function (res) {
        return res.json().then(function (data) {
          if (!res.ok) {
            var message = (data && data.error && data.error.message) || ('HTTP ' + res.status);
            throw new Error(message);
          }
          return data;
        });
      })
      .then(function (data) {
        var candidate = data.candidates && data.candidates[0];
        var text =
          candidate &&
          candidate.content &&
          candidate.content.parts &&
          candidate.content.parts.map(function (p) { return p.text || ''; }).join('');
        return parseReply(text);
      })
      .then(snap);
  };

  NS.DEFAULT_MODEL = DEFAULT_MODEL;
  NS.CAREFUL_MODEL = CAREFUL_MODEL;
  NS.snapConcept = snapConcept;
  NS.hasProxy = function () { return Boolean(VIVA_PROXY); };
  NS.vivaProxy = function () { return VIVA_PROXY; };
})(typeof window !== 'undefined' ? window : globalThis);
