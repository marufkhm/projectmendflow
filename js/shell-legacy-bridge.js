/**
 * Mounts legacy Mendflow section DOM (prod js/*) into the new desktop shell (#view).
 * Feed stays on the shell's live API renderer; all other sidebar routes use showView + refreshViewData.
 */
'use strict';

window.MF_SHELL_MODE = true;
window.MF_S3_DEMO_ONLY = false;

var MF_SHELL_ROUTE_TO_VIEW = {
  career: 'internshipsView',
  projects: 'projectsView',
  courses: 'coursesView',
  network: 'connectView',
  messages: 'chatsView',
  events: 'eventsView',
  ideas: 'ideasView',
  growth: 'growthView',
  profile: 'clientProfileView',
  search: '__search__',
};

var MF_SHELL_VIEW_TO_ROUTE = Object.fromEntries(
  Object.entries(MF_SHELL_ROUTE_TO_VIEW).map(function (pair) {
    return [pair[1], pair[0]];
  })
);

function mfShellCurrentRoute() {
  var raw = (location.hash || '#feed').replace(/^#\/?/, '').split('/')[0] || 'feed';
  return raw;
}

function mfShellSetNavActive(route) {
  document.querySelectorAll('.nav__item').forEach(function (el) {
    el.classList.toggle('is-active', el.dataset.go === route);
  });
}

function mfShellEnsureMount() {
  var view = document.getElementById('view');
  if (!view) return null;
  var mount = document.getElementById('mf-legacy-mount');
  if (!mount) {
    view.innerHTML = '<div class="mf-legacy-mount" id="mf-legacy-mount"></div>';
    mount = document.getElementById('mf-legacy-mount');
  }
  return mount;
}

function mfShellSearchPanelHtml() {
  return (
    '<div class="mf-shell-search-panel panel">' +
    '<header class="welcome"><h1 class="welcome__title">Поиск</h1>' +
    '<p class="welcome__date">Люди, проекты, посты, вузы</p></header>' +
    '<div class="topbar-search-wrap" id="globalSearchWrap">' +
    '<span class="topbar-search-icon" aria-hidden="true">⌕</span>' +
    '<input class="topbar-search-input" id="globalSearchInput" type="search" ' +
    'placeholder="Поиск: люди, проекты, посты, вузы…" autocomplete="off" spellcheck="false" ' +
    'aria-label="Глобальный поиск" aria-controls="globalSearchDropdown" aria-expanded="false">' +
    '<div class="global-search-dropdown is-hidden" id="globalSearchDropdown" role="listbox"></div>' +
    '</div></div>'
  );
}

function mfShellRelocateView(viewId) {
  if (!window.MF_SHELL_MODE || !viewId || viewId === 'workspaceView') return;
  var el = document.getElementById(viewId);
  var mount = mfShellEnsureMount();
  if (!el || !mount) return;
  mount.querySelectorAll('.app-view').forEach(function (v) {
    if (v.id !== viewId) {
      v.classList.add('is-hidden');
      v.classList.remove('app-view-active');
      var store = document.getElementById('mf-legacy-view-store');
      if (store) store.appendChild(v);
    }
  });
  mount.appendChild(el);
  el.classList.remove('is-hidden');
  el.classList.add('app-view-active');
  var route = MF_SHELL_VIEW_TO_ROUTE[viewId];
  if (route) mfShellSetNavActive(route);
}

function mfShellActivateRoute(route) {
  if (route === 'feed') return;
  if (route === 'search') {
    var view = document.getElementById('view');
    if (view) view.innerHTML = mfShellSearchPanelHtml();
    if (typeof attachGlobalSearch === 'function') attachGlobalSearch();
    mfShellSetNavActive('search');
    return;
  }
  var viewId = MF_SHELL_ROUTE_TO_VIEW[route];
  if (!viewId || typeof window.showView !== 'function') return;
  window.showView(viewId, { skipHash: true, skipRefresh: false });
  mfShellRelocateView(viewId);
}

window.mfShellActivateRoute = mfShellActivateRoute;

function mfShellWrapShowView() {
  if (!window.showView || window.showView.__mfShellWrapped) return;
  var orig = window.showView;
  function wrapped(id, opts) {
    opts = opts || {};
    if (window.MF_SHELL_MODE && id === 'workspaceView') {
      if (!opts.skipHash) location.hash = '#feed';
      return;
    }
    orig(id, opts);
    if (window.MF_SHELL_MODE) mfShellRelocateView(id);
  }
  wrapped.__mfShellWrapped = true;
  window.showView = wrapped;
}

function mfShellAuthLayer() {
  var main = document.querySelector('.desk .main');
  if (!main || document.getElementById('mfShellAuthLayer')) return;
  var layer = document.createElement('div');
  layer.id = 'mfShellAuthLayer';
  layer.className = 'mf-shell-auth-layer';
  main.appendChild(layer);
  return layer;
}

function mfShellMoveAuthScreens() {
  var layer = mfShellAuthLayer();
  if (!layer) return;
  ['registerScreen', 'loginScreen'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el && el.parentElement !== layer) layer.appendChild(el);
  });
}

function mfShellSyncAuthUi() {
  var authed = !!(window.currentToken && window.currentUser);
  document.body.classList.toggle('mf-shell-auth', !authed);
  var layer = document.getElementById('mfShellAuthLayer');
  if (layer) layer.hidden = authed;
}

function mfShellPatchAuth() {
  if (typeof window.showAuth !== 'function' || window.showAuth.__mfShellWrapped) return;
  var origAuth = window.showAuth;
  window.showAuth = function (screen, regStep) {
    if (!window.MF_SHELL_MODE) return origAuth(screen, regStep);
    mfShellMoveAuthScreens();
    origAuth(screen, regStep);
    mfShellSyncAuthUi();
  };
  window.showAuth.__mfShellWrapped = true;

  if (typeof window.showApp === 'function' && !window.showApp.__mfShellWrapped) {
    var origApp = window.showApp;
    window.showApp = function () {
      if (!window.MF_SHELL_MODE) return origApp();
      var reg = document.getElementById('registerScreen');
      var login = document.getElementById('loginScreen');
      reg && reg.classList.remove('auth-screen-active');
      login && login.classList.remove('auth-screen-active');
      var shell = document.getElementById('appShell');
      if (shell) shell.classList.remove('is-hidden');
      if (typeof mfS3ApplyDemoNav === 'function') mfS3ApplyDemoNav();
      if (typeof updateBadge === 'function') updateBadge();
      if (typeof fetchUserCount === 'function') fetchUserCount();
      if (typeof loadEvents === 'function') loadEvents();
      if (typeof loadEventPreferences === 'function') loadEventPreferences();
      if (window.currentToken && window.currentUser && typeof initSprint5Realtime === 'function' && !window.RT) {
        initSprint5Realtime({
          apiBase: typeof getMfApiBase === 'function' ? getMfApiBase() : '/api',
          token: window.currentToken,
          currentUser: window.currentUser,
        });
      }
      if (typeof pollNotifications === 'function') pollNotifications();
      document.dispatchEvent(new CustomEvent('mf:auth-ready'));
      mfShellSyncAuthUi();
      if (typeof mfHandleDeepLinks === 'function' && mfHandleDeepLinks()) return;
      var parsed = typeof mfParseHash === 'function' ? mfParseHash() : { viewId: 'workspaceView' };
      if (parsed.viewId === 'workspaceView' || parsed.route === 'feed') {
        location.hash = '#feed';
      } else {
        var route = MF_SHELL_VIEW_TO_ROUTE[parsed.viewId] || parsed.route;
        if (route && route !== 'feed') mfShellActivateRoute(route);
      }
    };
    window.showApp.__mfShellWrapped = true;
  }
}

function mfShellPrepareLegacyStore() {
  var root = document.getElementById('mf-legacy-root');
  if (!root) return;
  var store = document.getElementById('mf-legacy-view-store');
  if (!store) {
    store = document.createElement('div');
    store.id = 'mf-legacy-view-store';
    store.hidden = true;
    root.appendChild(store);
  }
  root.querySelectorAll('.app-view').forEach(function (v) {
    if (v.id !== 'workspaceView') store.appendChild(v);
  });
}

async function mfShellLoadLegacyFragment() {
  var root = document.getElementById('mf-legacy-root');
  if (!root || root.dataset.loaded === '1') return;
  var res = await fetch('/legacy-fragment.html', { credentials: 'same-origin' });
  if (!res.ok) throw new Error('legacy-fragment.html ' + res.status);
  root.innerHTML = await res.text();
  root.dataset.loaded = '1';
  mfShellPrepareLegacyStore();
  mfShellMoveAuthScreens();
}

function mfShellLoadScript(src) {
  return new Promise(function (resolve, reject) {
    var s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = function () {
      reject(new Error('Failed to load ' + src));
    };
    document.body.appendChild(s);
  });
}

var MF_SHELL_SCRIPT_CHAIN = [
  '/js/mendflow-emojis.js?v=20260705-sparkles-ideas',
  '/js/onboarding.js?v=20260703',
  '/js/events-map.js?v=20260930-osm',
  '/js/feed-ranking.js?v=20260929-token',
  '/js/mobile-ui.js?v=20260930-m1',
  '/js/realtime.js',
  '/js/courses.js?v=20260704-courses-empty-icon',
  '/js/growth.js?v=20261008-growth-ui',
  '/js/markdown-editor.js?v=20260701-media-proxy2',
  '/js/discussions.js?v=20260701-disc-hybrid',
  '/js/articles.js?v=20260701-upload-verify',
  '/js/app.js?v=20261013-shell',
  '/js/auth.js?v=20261006-split',
  '/js/feed.js?v=20261013-phone',
  '/js/chat.js?v=20261006-split',
  '/js/projects.js?v=20261006-split',
  '/js/profile.js?v=20261006-split',
  '/js/boot.js?v=20261013-shell',
  '/js/ux-engine.js?v=20261006-split',
  '/js/legal.js?v=20261006-split',
];

async function mfShellBootLegacy() {
  window.__MF_LEGACY_FRAGMENT_PENDING__ = true;
  await mfShellLoadLegacyFragment();
  for (var i = 0; i < MF_SHELL_SCRIPT_CHAIN.length; i++) {
    await mfShellLoadScript(MF_SHELL_SCRIPT_CHAIN[i]);
  }
  mfShellWrapShowView();
  mfShellPatchAuth();
  if (typeof window.__MF_LEGACY_INIT__ === 'function') {
    window.__MF_LEGACY_INIT__();
  }
  mfShellSyncAuthUi();
  var route = mfShellCurrentRoute();
  if (route !== 'feed' && document.getElementById('view')) {
    mfShellActivateRoute(route);
  }
}

window.addEventListener('hashchange', function () {
  if (!window.MF_SHELL_MODE) return;
  var route = mfShellCurrentRoute();
  if (route === 'feed') return;
  mfShellActivateRoute(route);
});

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', function () {
    mfShellBootLegacy().catch(function (e) {
      console.error('[mf-shell]', e);
    });
  });
} else {
  mfShellBootLegacy().catch(function (e) {
    console.error('[mf-shell]', e);
  });
}
