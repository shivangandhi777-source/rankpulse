/*
 * gemini.js - the model-backed examiner.
 *
 * One function: geminiTurn({ apiKey, chapterTitle, history }) -> Promise<{question, kind}>
 * It sends the conversation so far and asks for the next question as JSON.
 * The key is typed into the app by whoever runs it, kept in memory only,
 * and never written to a file or a commit.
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

  function systemPrompt(chapterTitle) {
    return [
      'You are RankPulse, an oral examiner for a school student.',
      'Chapter: ' + chapterTitle + '.',
      'Rules:',
      '1. Ask exactly one question at a time, under 40 words.',
      '2. After the student answers, do not give the answer and do not praise. Probe the weakest part of what they actually said: why did you assume that, explain the mechanism, what happens if that fails.',
      '3. If two answers in a row are strong, ask something harder. If the student misses, step down to an easier question on the same idea.',
      '4. Never repeat a question already asked in this conversation.',
      '5. Stay inside the chapter.',
      '6. You are speaking, not writing. No lists, no markdown, no headings.',
      'Reply with JSON only, in this shape: {"question": "...", "kind": "question" | "pushback"}',
      'kind is "pushback" when you are probing the previous answer, "question" when you are starting a new idea.'
    ].join('\n');
  }

  function transcript(history) {
    if (!history || history.length === 0) return 'This is the start of the session. Ask your first question.';
    return history
      .map(function (turn, i) {
        return 'Q' + (i + 1) + ': ' + turn.question + '\nA' + (i + 1) + ': ' + (turn.answer || '(no answer)');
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
    return {
      question: parsed.question.trim(),
      kind: parsed.kind === 'pushback' ? 'pushback' : 'question'
    };
  }

  NS.geminiTurn = function (options) {
    var apiKey = options.apiKey;
    var history = options.history || [];
    var model = MODELS.indexOf(options.model) !== -1 ? options.model : DEFAULT_MODEL;
    if (!apiKey) return Promise.reject(new Error('no key'));

    var body = {
      systemInstruction: { parts: [{ text: systemPrompt(options.chapterTitle || 'Science') }] },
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
      });
  };

  NS.DEFAULT_MODEL = DEFAULT_MODEL;
  NS.CAREFUL_MODEL = CAREFUL_MODEL;
})(typeof window !== 'undefined' ? window : globalThis);
