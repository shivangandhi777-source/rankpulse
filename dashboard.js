/*
 * dashboard.js - the home screen: what the saved answers add up to.
 *
 * The dashboard is the page's home now, and picking a chapter is one action
 * from it. Every number here is read back from progress.js, which only stores
 * what happened: an answer, a session, a mark. With nothing saved the page says
 * so in one line rather than showing a demo full of invented figures.
 *
 * No model, no key, no network: this is the same arithmetic the summary screen
 * does, read back from this browser.
 */
(function (root) {
  'use strict';

  var NS = (root.RankPulse = root.RankPulse || {});
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  var el = {};
  var choose = null;    // app.js's patch-length chooser, so both chips agree
  var armed = false;    // has the Clear button been tapped once

  function $(id) { return document.getElementById(id); }

  function dayLabel(key) {
    var parts = String(key || '').split('-');
    if (parts.length !== 3) return '';
    var month = MONTHS[Number(parts[1]) - 1];
    if (!month) return '';
    return Number(parts[2]) + ' ' + month;
  }

  function toneOf(percent) {
    if (percent >= 67) return 'solid';
    if (percent >= 34) return 'partial';
    return 'thin';
  }

  function plural(count, word) {
    return count + ' ' + word + (count === 1 ? '' : 's');
  }

  /* The concept is the subject of the sentence, so it is marked inside it
     rather than printed twice. Same treatment the summary's patch uses. */
  function taskLine(task, concept) {
    var line = document.createElement('p');
    line.className = 'plan-task';
    var parts = String(task || '').split(concept);
    parts.forEach(function (part, i) {
      line.appendChild(document.createTextNode(part));
      if (i < parts.length - 1) {
        var name = document.createElement('span');
        name.className = 'plan-concept';
        name.textContent = concept;
        line.appendChild(name);
      }
    });
    return line;
  }

  /* ---------- today's plan ---------- */

  function planFor(sum) {
    var days = sum.patchDays;
    if (!sum.sessions) return { state: 'none', days: days, items: [] };
    var weak = NS.Progress.weakest();
    if (!weak.length) return { state: sum.reached ? 'solid' : 'none', days: days, items: [] };

    /* The patch is built by the session that found the weak concepts, so day 1
       is that session's day and it advances with the calendar from there. */
    var startedOn = (sum.last && sum.last.day) || sum.today;
    var dayNo = NS.Progress.daysBetween(startedOn, sum.today) + 1;
    var plan = NS.Patch.today({ entries: weak }, days, dayNo);
    if (plan.state === 'none') return { state: sum.reached ? 'solid' : 'none', days: days, items: [] };
    return plan;
  }

  function renderPlan(sum, has) {
    el.plan.hidden = !has;
    if (!has) return;

    var plan = planFor(sum);
    el.planItems.innerHTML = '';
    el.planMeta.textContent = '';
    el.planNote.hidden = true;

    if (plan.state === 'running') {
      el.planMeta.textContent = 'Day ' + plan.day + ' of ' + plan.days;
      plan.items.forEach(function (item, i) {
        var li = document.createElement('li');
        li.className = 'plan-item';
        li.dataset.state = item.state;

        var no = document.createElement('span');
        no.className = 'plan-no';
        no.textContent = String(i + 1);

        li.appendChild(no);
        li.appendChild(taskLine(item.task, item.concept));
        el.planItems.appendChild(li);
      });
      if (plan.items.length >= 3) {
        el.planNote.textContent = 'Three short things today, on the concepts you lost, weakest first.';
      } else if (plan.items.length === 2) {
        el.planNote.textContent = 'Both concepts you have lost so far, weakest first.';
      } else {
        el.planNote.textContent = 'The one concept you have lost so far.';
      }
      el.planNote.hidden = false;
    } else if (plan.state === 'finished') {
      var ended = dayLabel(sum.today);
      el.planNote.textContent = 'Your ' + plan.days + '-day patch has run its course' +
        (ended ? ' by ' + ended : '') + '. Start a viva to build a new one.';
      el.planNote.hidden = false;
    } else if (plan.state === 'solid') {
      el.planNote.textContent = 'Nothing to patch: every concept you reached came out solid. Start a viva to keep it that way.';
      el.planNote.hidden = false;
    } else {
      el.planNote.textContent = 'Answer a question or two and the concepts you lose become today\'s plan.';
      el.planNote.hidden = false;
    }
  }

  /* ---------- mastery ---------- */

  function renderMastery(sum, has) {
    el.masteryBlock.hidden = !has || !sum.chapters.length;
    el.masteryRows.innerHTML = '';
    if (!has || !sum.chapters.length) return;

    var total = 0;
    sum.subjects.forEach(function (subject) { total += subject.total; });

    el.masteryMeta.textContent = sum.subjects.map(function (subject) {
      return subject.name + ' ' + (subject.mastery === null ? '—' : subject.mastery + '%');
    }).join(' · ') + ' · ' + sum.reached + ' of ' + total + ' concepts tried';

    sum.chapters.forEach(function (chapter) {
      var row = document.createElement('div');
      row.className = 'concept';
      row.dataset.state = toneOf(chapter.mastery);

      var name = document.createElement('span');
      name.className = 'concept-name';
      name.textContent = chapter.short;

      var track = document.createElement('span');
      track.className = 'concept-track';
      var fill = document.createElement('span');
      fill.className = 'concept-fill';
      fill.style.width = Math.max(4, chapter.mastery) + '%';
      track.appendChild(fill);

      var state = document.createElement('span');
      state.className = 'concept-state';
      state.textContent = chapter.mastery + '%';

      row.setAttribute('aria-label', chapter.short + ': ' + chapter.mastery +
        ' per cent mastery, ' + chapter.reached + ' of ' + chapter.total + ' concepts tried');

      row.appendChild(name);
      row.appendChild(track);
      row.appendChild(state);
      el.masteryRows.appendChild(row);
    });
  }

  /* ---------- progress over time ---------- */

  function renderChart(sum, has) {
    el.progressBlock.hidden = !has || !sum.history.length;
    if (!has || !sum.history.length) return;

    el.chart.innerHTML = '';
    var bars = document.createElement('div');
    bars.className = 'chart-bars';
    bars.setAttribute('aria-hidden', 'true');

    sum.history.forEach(function (session) {
      var bar = document.createElement('span');
      bar.className = 'chart-bar';
      bar.dataset.tone = session.grip >= 67 ? 'good' : session.grip >= 34 ? 'mid' : 'low';
      bar.style.height = Math.max(3, Math.min(100, session.grip)) + '%';
      bar.title = dayLabel(session.day) + ' · ' + session.grip + '%';
      bars.appendChild(bar);
    });

    var axis = document.createElement('div');
    axis.className = 'chart-axis';
    var first = document.createElement('span');
    first.textContent = dayLabel(sum.history[0].day);
    var last = document.createElement('span');
    last.textContent = dayLabel(sum.history[sum.history.length - 1].day);
    axis.appendChild(first);
    axis.appendChild(last);

    el.chart.appendChild(bars);
    el.chart.appendChild(axis);
    el.chart.setAttribute('role', 'img');
    el.chart.setAttribute('aria-label', 'Session scores, oldest first: ' + sum.history.map(function (session) {
      return dayLabel(session.day) + ', ' + session.grip + ' per cent';
    }).join('; '));

    el.progressMeta.textContent = 'Last session ' + dayLabel(sum.last.day) + ' · ' + sum.last.grip + '%';
    el.progressNote.textContent = sum.history.length === 1
      ? 'One session so far. Each bar is a session you ended; its height is the grip you scored.'
      : 'One bar per session, oldest first. Its height is the concept grip you scored that session.';
  }

  /* ---------- the saved note ---------- */

  function renderSaved(sum) {
    var any = sum.sessions > 0 || sum.answers > 0;
    el.saved.hidden = !any;
    if (!any) return;
    el.savedLine.textContent = sum.saved
      ? plural(sum.answers, 'answer') + ' in ' + plural(sum.sessions, 'session') +
        ', kept in this browser only. No account, nothing sent anywhere.'
      : 'This browser is not keeping anything (private mode), so this page forgets it when the tab closes.';
  }

  /* ---------- the whole thing ---------- */

  function render() {
    if (!el.root || !NS.Progress) return;

    var sum = NS.Progress.summary();
    var has = sum.sessions > 0 || sum.answers > 0;

    el.root.classList.toggle('is-empty', !has);
    el.empty.hidden = has;
    el.stats.hidden = !has;

    if (has) {
      el.streak.textContent = String(sum.streak);
      el.sessions.textContent = String(sum.sessions);
      el.mastery.textContent = sum.mastery === null ? '—' : sum.mastery + '%';
    }

    renderPlan(sum, has);
    renderMastery(sum, has);
    renderChart(sum, has);
    renderSaved(sum);

    armed = false;
    if (el.clear) el.clear.textContent = 'Clear saved progress';
    if (el.clearNote) el.clearNote.hidden = true;
  }

  function setPatchDays(days) {
    var length = NS.Progress.setPatchDays(days);
    if (el.planLengths) {
      Array.prototype.forEach.call(el.planLengths.querySelectorAll('.chip'), function (chip) {
        var on = Number(chip.dataset.days) === length;
        chip.classList.toggle('is-on', on);
        chip.setAttribute('aria-pressed', String(on));
      });
    }
    return length;
  }

  function init(options) {
    el = {
      root: $('dash'),
      empty: $('dash-empty'),
      stats: $('dash-stats'),
      streak: $('stat-streak'),
      sessions: $('stat-sessions'),
      mastery: $('stat-mastery'),
      plan: $('dash-plan'),
      planMeta: $('plan-meta'),
      planItems: $('plan-items'),
      planNote: $('plan-note'),
      planLengths: $('dash-lengths'),
      masteryBlock: $('dash-mastery'),
      masteryMeta: $('mastery-meta'),
      masteryRows: $('mastery-rows'),
      progressBlock: $('dash-progress'),
      progressMeta: $('progress-meta'),
      chart: $('progress-chart'),
      progressNote: $('progress-note'),
      saved: $('dash-saved'),
      savedLine: $('saved-line'),
      clear: $('clear-progress'),
      clearNote: $('clear-note')
    };

    if (options && options.choose) choose = options.choose;

    if (el.planLengths) {
      el.planLengths.addEventListener('click', function (event) {
        var chip = event.target.closest ? event.target.closest('.chip') : null;
        if (!chip || !chip.dataset.days) return;
        setPatchDays(chip.dataset.days);
        if (choose) choose(chip.dataset.days);
        /* A longer or shorter patch changes today's day number, so the plan is
           rebuilt here rather than waiting for the next session. */
        render();
      });
    }

    if (el.clear) {
      el.clear.addEventListener('click', function () {
        if (!armed) {
          armed = true;
          el.clear.textContent = 'Tap again to erase everything';
          if (el.clearNote) {
            el.clearNote.textContent = 'This erases the streak, the mastery and the plan on this device.';
            el.clearNote.hidden = false;
          }
          return;
        }
        NS.Progress.clear();
        render();
        if (el.clearNote) {
          el.clearNote.textContent = 'Cleared.';
          el.clearNote.hidden = false;
        }
      });
    }

    setPatchDays(NS.Progress.patchDays());
  }

  NS.Dashboard = { init: init, render: render, setPatchDays: setPatchDays };
})(typeof window !== 'undefined' ? window : globalThis);
