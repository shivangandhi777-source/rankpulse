/*
 * progress.js - what the app remembers between sessions.
 *
 * The dashboard is only worth having if its numbers are real, so this is the
 * one place anything is written down, and it writes down only what happened: a
 * day with an answer in it, a session that was ended after at least one answer,
 * and the mark the scorecard gave each concept. Nothing here invents a streak,
 * a figure or a concept; with nothing saved, the dashboard says so instead of
 * dressing zeros up as progress.
 *
 * The store is localStorage on the student's own device: no account, no server,
 * nothing sent anywhere. When the browser refuses to keep anything (private
 * mode, a full disk) every read falls back to memory for this tab, and the
 * dashboard says the progress will not survive instead of pretending it saved.
 */
(function (root) {
  'use strict';

  var NS = (root.RankPulse = root.RankPulse || {});

  var KEY = 'rankpulse.progress.v1';
  var MAX_SESSIONS = 60;   // the chart reads the last twelve; the rest is history
  var MAX_DAYS = 400;      // a year of practice is plenty to keep day by day
  var WEIGHT = { solid: 1, partial: 0.5, thin: 0 };

  var store;               // undefined until asked, then the storage or null
  var saved = null;        // the state this tab is working on
  var memory = null;       // what is kept when the browser keeps nothing

  function storage() {
    if (store !== undefined) return store;
    try {
      var s = root.localStorage;
      if (!s) { store = null; return store; }
      var probe = KEY + '.probe';
      s.setItem(probe, '1');
      s.removeItem(probe);
      store = s;
    } catch (e) {
      store = null;          // private mode, or storage turned off
    }
    return store;
  }

  function blank() {
    return { v: 1, days: {}, sessions: [], concepts: {}, patchDays: 7 };
  }

  function clean(raw) {
    if (!raw || typeof raw !== 'object' || raw.v !== 1) return blank();
    var out = blank();
    if (raw.days && typeof raw.days === 'object') out.days = raw.days;
    if (Array.isArray(raw.sessions)) {
      out.sessions = raw.sessions.filter(function (s) { return s && s.at && s.day; }).slice(-MAX_SESSIONS);
    }
    if (raw.concepts && typeof raw.concepts === 'object') out.concepts = raw.concepts;
    if (NS.Patch && NS.Patch.LENGTHS.indexOf(Number(raw.patchDays)) !== -1) out.patchDays = Number(raw.patchDays);
    return out;
  }

  function get() {
    if (saved) return saved;
    var s = storage();
    if (!s) {
      saved = memory || blank();
      return saved;
    }
    try {
      saved = clean(JSON.parse(s.getItem(KEY) || 'null'));
    } catch (e) {
      saved = blank();       // a corrupt value is not worth keeping
    }
    return saved;
  }

  function save() {
    var data = get();
    var keys = Object.keys(data.days).sort();
    if (keys.length > MAX_DAYS) {
      keys.slice(0, keys.length - MAX_DAYS).forEach(function (k) { delete data.days[k]; });
    }
    var s = storage();
    if (!s) { memory = data; return false; }
    try {
      s.setItem(KEY, JSON.stringify(data));
      return true;
    } catch (e) {
      memory = data;         // keep it for this tab at least
      return false;
    }
  }

  /* ---------- days ---------- */

  function dayKey(date) {
    var d = date || new Date();
    var month = String(d.getMonth() + 1);
    var day = String(d.getDate());
    if (month.length < 2) month = '0' + month;
    if (day.length < 2) day = '0' + day;
    return d.getFullYear() + '-' + month + '-' + day;
  }

  /* Midday, so a daylight-saving change cannot turn one day into 23 hours and
     round a streak down. */
  function parseDay(key) {
    var parts = String(key || '').split('-');
    if (parts.length !== 3) return null;
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0, 0);
    return isNaN(d.getTime()) ? null : d;
  }

  function daysBetween(fromKey, toKey) {
    var a = parseDay(fromKey);
    var b = parseDay(toKey);
    if (!a || !b) return 0;
    return Math.round((b - a) / 86400000);
  }

  /* ---------- writing ---------- */

  /* An answer is the only thing that makes a day count. It is recorded when it
     is sent, not when the session ends: a student who answers and closes the
     tab still practised today. */
  function recordAnswer(at) {
    var data = get();
    var key = dayKey(at);
    var day = data.days[key] || { answers: 0 };
    day.answers = (Number(day.answers) || 0) + 1;
    data.days[key] = day;
    save();
    return key;
  }

  function recordSession(input) {
    if (!input || !Number(input.attempted)) return null;
    var data = get();
    var at = new Date();
    var key = dayKey(at);
    var entries = (input.entries || []).filter(function (entry) {
      return entry && entry.id && entry.status && entry.status !== 'unasked';
    });

    var record = {
      at: at.toISOString(),
      day: key,
      chapterId: input.chapterId || '',
      chapterTitle: input.chapterTitle || '',
      subject: input.subject || '',
      questions: Number(input.questions) || 0,
      pushbacks: Number(input.pushbacks) || 0,
      grip: Number(input.grip) || 0,
      attempted: Number(input.attempted) || 0,
      counts: input.counts || {},
      entries: entries.map(function (entry) {
        return {
          id: entry.id,
          concept: entry.concept || '',
          status: entry.status,
          best: Number(entry.best) || 0
        };
      })
    };

    data.sessions.push(record);
    if (data.sessions.length > MAX_SESSIONS) data.sessions = data.sessions.slice(-MAX_SESSIONS);

    /* The chapter's mastery is the latest mark on each concept, not the best
       one ever: a concept answered well in December and badly today is not
       mastered today. */
    record.entries.forEach(function (entry) {
      var key2 = record.chapterId + '::' + entry.id;
      var concept = data.concepts[key2] || {
        id: entry.id,
        concept: entry.concept,
        chapterId: record.chapterId,
        subject: record.subject,
        attempts: 0,
        coverage: 0,
        status: 'unasked',
        firstSeen: key,
        lastSeen: key
      };
      concept.concept = entry.concept || concept.concept;
      concept.attempts = (Number(concept.attempts) || 0) + 1;
      concept.coverage = entry.best;
      concept.status = entry.status;
      concept.lastSeen = key;
      data.concepts[key2] = concept;
    });

    save();
    return record;
  }

  function setPatchDays(days) {
    var data = get();
    var length = Number(days);
    if (NS.Patch && NS.Patch.LENGTHS.indexOf(length) !== -1) {
      data.patchDays = length;
      save();
    }
    return data.patchDays;
  }

  function patchDays() {
    return get().patchDays;
  }

  function clear() {
    saved = blank();
    memory = saved;
    var s = storage();
    if (s) {
      try { s.removeItem(KEY); } catch (e) { /* nothing to remove */ }
    }
    return saved;
  }

  /* ---------- reading ---------- */

  function reachedConcepts() {
    var data = get();
    return Object.keys(data.concepts)
      .map(function (k) { return data.concepts[k]; })
      .filter(function (c) { return c && c.status && c.status !== 'unasked'; });
  }

  /* Weakest first, and within a state the one the student covered least, so the
     home plan opens on the concept that needs the most work. */
  function weakest() {
    var order = { thin: 0, partial: 1 };
    return reachedConcepts()
      .filter(function (c) { return c.status === 'thin' || c.status === 'partial'; })
      .sort(function (a, b) {
        var byState = (order[a.status] || 0) - (order[b.status] || 0);
        if (byState) return byState;
        return (Number(a.coverage) || 0) - (Number(b.coverage) || 0);
      })
      .map(function (c) {
        return {
          id: c.id,
          concept: c.concept,
          chapterId: c.chapterId,
          status: c.status,
          coverage: Number(c.coverage) || 0
        };
      });
  }

  function streakOn(data, todayKey) {
    var cursor = parseDay(todayKey);
    if (!cursor) return 0;
    if (!data.days[dayKey(cursor)]) {
      /* A run that ended yesterday is still alive: it just has not been
         extended yet today. */
      cursor.setDate(cursor.getDate() - 1);
      if (!data.days[dayKey(cursor)]) return 0;
    }
    var count = 0;
    while (cursor && data.days[dayKey(cursor)]) {
      count += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return count;
  }

  function summary(opts) {
    var data = get();
    var today = (opts && opts.today) || dayKey();
    var concepts = reachedConcepts();

    var weighted = 0;
    concepts.forEach(function (c) { weighted += WEIGHT[c.status] || 0; });
    var mastery = concepts.length ? Math.round((weighted / concepts.length) * 100) : null;

    /* One row per chapter, with the chapter's own size from the question bank
       so "2 of 6" is the chapter, not just what this browser has seen. */
    var chapters = [];
    var seenChapter = {};
    concepts.forEach(function (c) {
      if (seenChapter[c.chapterId]) return;
      seenChapter[c.chapterId] = true;
      var bank = NS.findChapter ? NS.findChapter(c.chapterId) : null;
      var mine = concepts.filter(function (x) { return x.chapterId === c.chapterId; });
      var sum = 0;
      mine.forEach(function (x) { sum += WEIGHT[x.status] || 0; });
      chapters.push({
        id: c.chapterId,
        title: (bank && bank.title) || c.chapterId,
        short: (bank && (bank.short || bank.title)) || c.chapterId,
        subject: c.subject || (bank && bank.subject) || '',
        reached: mine.length,
        total: bank && bank.concepts ? bank.concepts.length : mine.length,
        mastery: Math.round((sum / mine.length) * 100)
      });
    });
    chapters.sort(function (a, b) { return b.mastery - a.mastery; });

    var subjects = [];
    var bySubject = {};
    chapters.forEach(function (chapter) {
      var name = chapter.subject || 'Other';
      if (!bySubject[name]) {
        bySubject[name] = { name: name, chapters: [], reached: 0, total: 0, weighted: 0 };
        subjects.push(bySubject[name]);
      }
      var subject = bySubject[name];
      subject.chapters.push(chapter);
      subject.reached += chapter.reached;
      subject.total += chapter.total;
      subject.weighted += chapter.mastery * chapter.reached;
    });
    subjects.forEach(function (subject) {
      subject.mastery = subject.reached ? Math.round(subject.weighted / subject.reached) : null;
    });

    var answers = 0;
    Object.keys(data.days).forEach(function (key) {
      answers += Number(data.days[key] && data.days[key].answers) || 0;
    });

    var last = data.sessions.length ? data.sessions[data.sessions.length - 1] : null;
    var history = data.sessions.slice(-12).map(function (session) {
      return { day: session.day, grip: session.grip, attempted: session.attempted };
    });

    return {
      today: today,
      saved: Boolean(storage()),
      streak: streakOn(data, today),
      sessions: data.sessions.length,
      answers: answers,
      mastery: mastery,
      reached: concepts.length,
      chapters: chapters,
      subjects: subjects,
      history: history,
      patchDays: data.patchDays,
      last: last ? {
        day: last.day,
        grip: last.grip,
        attempted: last.attempted,
        chapterId: last.chapterId
      } : null
    };
  }

  NS.Progress = {
    KEY: KEY,
    available: function () { return Boolean(storage()); },
    load: get,
    recordAnswer: recordAnswer,
    recordSession: recordSession,
    patchDays: patchDays,
    setPatchDays: setPatchDays,
    weakest: weakest,
    summary: summary,
    dayKey: dayKey,
    daysBetween: daysBetween,
    clear: clear
  };
})(typeof window !== 'undefined' ? window : globalThis);
