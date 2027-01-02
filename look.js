/*
 * look.js - slate or paper, from the footer. Slate is what loads.
 *
 * The look is a data attribute on <html>: the head sets it before the page
 * paints (from ?look= or the last choice), theme-slate.css does the painting,
 * and this file only moves the switch. Nothing here touches the viva.
 */
(function () {
  'use strict';

  var root = document.documentElement;
  var KEY = 'rankpulse.look';

  function apply(look) {
    var next = look === 'paper' ? 'paper' : 'slate';
    root.dataset.look = next;
    Array.prototype.forEach.call(document.querySelectorAll('.look-btn'), function (btn) {
      btn.setAttribute('aria-pressed', String(btn.dataset.look === next));
    });
    try { window.localStorage.setItem(KEY, next); } catch (e) { /* private mode */ }
  }

  document.addEventListener('DOMContentLoaded', function () {
    apply(root.dataset.look || 'slate');
    document.addEventListener('click', function (event) {
      var btn = event.target.closest ? event.target.closest('.look-btn') : null;
      if (btn && btn.dataset.look) apply(btn.dataset.look);
    });
  });
})();
