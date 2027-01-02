/*
 * sheet.js - the study sheet: one session, as plain text.
 *
 * The summary is for reading on screen. This is the same session in a form a
 * student can paste into notes, print, or read on the bus the night before the
 * exam, so it is built from the scorecard and the patch and from nothing else:
 * a concept is named only if the examiner reached it, an idea is called missing
 * only when the scorecard knows which ideas the answer carried, and the days
 * are the patch the student chose, not a plan invented here.
 *
 * No model, no key, no network. Pure: give it the session, get the words.
 */
(function (root) {
  'use strict';

  var NS = (root.RankPulse = root.RankPulse || {});

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
  var SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  /* The order the work is done in, weakest first. Anything else (solid,
     unasked) is not work. */
  var ORDER = { thin: 0, partial: 1 };

  function list(words) {
    var clean = (words || []).filter(Boolean);
    if (clean.length < 2) return clean.join('');
    return clean.slice(0, -1).join(', ') + ' and ' + clean[clean.length - 1];
  }

  function plural(count, word) {
    var n = Number(count) || 0;
    return n + ' ' + word + (n === 1 ? '' : 's');
  }

  function longDate(date) {
    return date.getDate() + ' ' + MONTHS[date.getMonth()] + ' ' + date.getFullYear();
  }

  function shortDate(date) {
    return WEEKDAYS[date.getDay()] + ' ' + date.getDate() + ' ' + SHORT_MONTHS[date.getMonth()];
  }

  function plusDays(date, days) {
    var d = new Date(date.getTime());
    d.setDate(d.getDate() + Number(days || 0));
    return d;
  }

  function statusWord(status) {
    if (status === 'thin') return 'thin';
    if (status === 'partial') return 'getting there';
    return 'solid';
  }

  /* What this answer did not carry. Only sayable when the scorecard kept the
     ideas it found; without that, the sheet gives the full answer instead of
     guessing which part was missing. */
  function missingIdeas(entry) {
    if (!entry || !entry.ideas || !entry.ideas.length) return null;
    if (!entry.met || !entry.met.length) {
      return entry.met ? entry.ideas.slice() : null;
    }
    return entry.ideas.filter(function (idea) { return entry.met.indexOf(idea) === -1; });
  }

  function build(input) {
    var data = input || {};
    var chapter = data.chapter || {};
    var summary = data.summary || {};
    var all = (data.entries || []).filter(Boolean);
    var entries = all.filter(function (entry) { return entry.status && entry.status !== 'unasked'; });
    var date = data.date instanceof Date ? data.date : new Date();
    var lines = [];

    lines.push('RankPulse study sheet');
    lines.push((chapter.title || 'This chapter') + ' · ' + longDate(date));
    lines.push('');

    if (!summary.attempted) {
      lines.push('Nothing was answered in this session, so there is nothing to revise from it yet.');
      return lines.join('\n');
    }

    var counts = summary.counts || {};
    var tally = [];
    if (counts.solid) tally.push(counts.solid + ' solid');
    if (counts.partial) tally.push(counts.partial + ' getting there');
    if (counts.thin) tally.push(counts.thin + ' thin');
    lines.push(plural(data.questions, 'question') + ', ' + plural(data.pushbacks, 'follow-up') +
      '. Concept grip ' + summary.grip + '% of ' + plural(summary.attempted, 'concept') +
      ' reached' + (tally.length ? ': ' + list(tally) : '') + '.');

    /* ---------- the work, weakest first ---------- */

    var work = entries.filter(function (entry) { return ORDER[entry.status] !== undefined; })
      .sort(function (a, b) { return ORDER[a.status] - ORDER[b.status]; });

    if (work.length) {
      lines.push('');
      lines.push('REVISE FIRST · weakest at the top');
      work.forEach(function (entry, i) {
        lines.push('');
        lines.push((i + 1) + '. ' + entry.concept + ' · ' + statusWord(entry.status));
        var missing = missingIdeas(entry);
        if (missing && missing.length) {
          lines.push('   Still missing: ' + list(missing) + '.');
        } else if (missing) {
          /* Everything turned up, and the concept is still only "getting
             there": the ideas came after the pushback, not in the first
             answer. Say which, or the line reads like a contradiction. */
          lines.push(entry.status === 'partial'
            ? '   Every idea a full answer needs turned up after the follow-up, not in your first answer.'
            : '   Every idea a full answer needs turned up in your answer.');
        }
        if (entry.ideas && entry.ideas.length) {
          lines.push('   A full answer needs: ' + list(entry.ideas) + '.');
        }
        var quotes = (entry.evidence || [])
          .map(function (item) { return item && item.quote; })
          .filter(Boolean)
          .slice(0, 2);
        if (quotes.length) {
          lines.push('   What counted: ' + quotes.map(function (q) { return '"' + q + '"'; }).join('; '));
        }
      });
    } else {
      lines.push('');
      lines.push('Nothing came out thin. Every concept the examiner reached held up.');
    }

    var solid = entries.filter(function (entry) { return entry.status === 'solid'; })
      .map(function (entry) { return entry.concept; });
    if (solid.length) {
      lines.push('');
      lines.push('SOLID · nothing to do');
      lines.push('   ' + list(solid));
    }

    var untested = all.filter(function (entry) { return entry.status === 'unasked'; })
      .map(function (entry) { return entry.concept; });
    if (untested.length) {
      lines.push('');
      lines.push('NOT TESTED THIS SESSION');
      lines.push('   ' + list(untested));
    }

    /* ---------- the plan ---------- */

    var patch = data.patch;
    lines.push('');
    if (patch && patch.plan && patch.plan.length) {
      lines.push('THE NEXT ' + patch.days + (patch.days === 1 ? ' DAY' : ' DAYS'));
      patch.plan.forEach(function (day) {
        lines.push('Day ' + day.day + ' · ' + shortDate(plusDays(date, day.day - 1)) + ' · ' + day.task);
      });
    } else if (patch && patch.solid) {
      lines.push('NO PATCH · every concept you reached came out solid, so there is nothing to schedule.');
    } else {
      lines.push('NO PATCH · this session did not leave a concept to work on.');
    }

    if (data.url) {
      lines.push('');
      lines.push('Practise again: ' + data.url);
    }

    return lines.join('\n');
  }

  NS.Sheet = { build: build };
})(typeof window !== 'undefined' ? window : globalThis);
