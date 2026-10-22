/**
 * Mendflow boot perf: early nav capture, marks, flush after showApp.
 * Load in <head> right after api-base.js.
 */
(function () {
  'use strict';

  var navQueue = [];
  window.__MF_APP_INTERACTIVE__ = false;
  /** Max wait for read API / section primary load (ms). */
  window.MF_API_BUDGET_MS = 4500;
  /** Развитие, сеть, рекомендации — медленнее на prod DB. */
  window.MF_GROWTH_API_BUDGET_MS = 10000;
  /** POST/PUT/DELETE (not uploads). */
  window.MF_API_WRITE_BUDGET_MS = 12000;

  window.mfDeferIdle = function mfDeferIdle(fn, fallbackMs) {
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(fn, { timeout: fallbackMs || 2500 });
    } else {
      setTimeout(fn, fallbackMs || 250);
    }
  };

  window.mfPerfMark = function mfPerfMark(name) {
    try {
      performance.mark('mf:' + name);
      window.__MF_PERF = window.__MF_PERF || { marks: {} };
      window.__MF_PERF.marks[name] = performance.now();
    } catch (_) {}
  };

  window.mfPerfMark('head-perf');

  function shellVisible() {
    var shell = document.getElementById('appShell');
    return shell && !shell.classList.contains('is-hidden');
  }

  function canNavigateNow() {
    return window.__MF_APP_INTERACTIVE__ && shellVisible() && typeof window.showView === 'function';
  }

  window.mfQueueNav = function mfQueueNav(viewId, opts) {
    if (!viewId) return;
    if (canNavigateNow()) {
      window.showView(viewId, opts || {});
      return;
    }
    navQueue.push({ viewId: viewId, opts: opts || {} });
  };

  window.mfFlushNavQueue = function mfFlushNavQueue() {
    if (!canNavigateNow()) return;
    var pending = navQueue.splice(0);
    pending.forEach(function (item) {
      try {
        window.showView(item.viewId, item.opts);
      } catch (_) {}
    });
  };

  window.mfClearNavQueue = function mfClearNavQueue() {
    navQueue.length = 0;
  };

  document.addEventListener(
    'click',
    function (e) {
      if (canNavigateNow()) return;
      var btn = e.target.closest('[data-view-target]');
      if (!btn || btn.disabled || btn.closest('.is-hidden')) return;
      var viewId = btn.dataset.viewTarget;
      if (!viewId) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      mfQueueNav(viewId);
    },
    true
  );

  document.addEventListener(
    'mf:auth-ready',
    function () {
      window.__MF_APP_INTERACTIVE__ = true;
      window.mfPerfMark('auth-ready');
      window.mfFlushNavQueue();
      mfDeferIdle(function () {
        if (typeof window.mfWarmAppCaches === 'function') window.mfWarmAppCaches();
      }, 1500);
    },
    { once: true }
  );
})();
