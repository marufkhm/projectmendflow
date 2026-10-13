/**
 * Prod Mendflow (legacy DOM + js/*) inside the new desktop shell.
 * Feed: shell bundle. Other routes: full #appShell .app-content (no torn views).
 */
'use strict';

window.MF_SHELL_MODE = true;
window.MF_S3_DEMO_ONLY = false;
document.documentElement.classList.add('mf-shell-mode');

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
  admin: 'adminReportsView',
};

var MF_SHELL_VIEW_TO_ROUTE = Object.fromEntries(
  Object.entries(MF_SHELL_ROUTE_TO_VIEW).map(function (pair) {
    return [pair[1], pair[0]];
  })
);

function mfShellCurrentRoute() {
  return (location.hash || '#feed').replace(/^#\/?/, '').split('/')[0] || 'feed';
}

function mfShellSetNavActive(route) {
  document.querySelectorAll('.nav__item').forEach(function (el) {
    el.classList.toggle('is-active', el.dataset.go === route);
  });
}

function mfShellGetViewEl() {
  return document.getElementById('view');
}

function mfShellEnsureMount() {
  var view = mfShellGetViewEl();
  if (!view) return null;
  var mount = document.getElementById('mf-legacy-mount');
  if (!mount) {
    view.innerHTML = '<div class="mf-legacy-mount" id="mf-legacy-mount"></div>';
    mount = document.getElementById('mf-legacy-mount');
  }
  return mount;
}

function mfShellShowLoading() {
  var view = mfShellGetViewEl();
  if (!view) return;
  view.innerHTML =
    '<div class="mf-shell-loading" role="status">Загрузка раздела…</div>';
}

function mfShellParkAppShell() {
  var root = document.getElementById('mf-legacy-root');
  var shell = document.getElementById('appShell');
  if (root && shell && shell.parentElement !== root) {
    root.appendChild(shell);
  }
}

function mfShellAttachAppShell() {
  var view = mfShellGetViewEl();
  var shell = document.getElementById('appShell');
  if (!view || !shell) return false;
  view.innerHTML = '<div class="mf-legacy-mount" id="mf-legacy-mount"></div>';
  var mount = document.getElementById('mf-legacy-mount');
  shell.classList.remove('is-hidden');
  mount.appendChild(shell);
  return true;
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

function mfShellActivateRoute(route) {
  if (!window.__MF_LEGACY_READY__) {
    window.__MF_SHELL_PENDING_ROUTE__ = route;
    mfShellShowLoading();
    return;
  }
  window.__MF_SHELL_PENDING_ROUTE__ = null;

  if (route === 'feed') {
    mfShellParkAppShell();
    return;
  }

  if (route === 'search') {
    mfShellParkAppShell();
    var view = mfShellGetViewEl();
    if (view) view.innerHTML = mfShellSearchPanelHtml();
    if (typeof attachGlobalSearch === 'function') attachGlobalSearch();
    mfShellSetNavActive('search');
    return;
  }

  var viewId = MF_SHELL_ROUTE_TO_VIEW[route];
  if (!viewId || typeof window.showView !== 'function') return;

  if (!mfShellAttachAppShell()) {
    mfShellShowLoading();
    return;
  }

  window.showView(viewId, { skipHash: true, skipRefresh: false });
  mfShellSetNavActive(route);
  window.MF_EMOJI?.attachIcons?.(document.getElementById(viewId));
  window.MF_EMOJI?.attachAll?.();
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
    if (window.MF_SHELL_MODE && id !== 'workspaceView') {
      mfShellAttachAppShell();
      var route = MF_SHELL_VIEW_TO_ROUTE[id];
      if (route) mfShellSetNavActive(route);
    }
    orig(id, opts);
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
      var parsed = typeof mfParseHash === 'function' ? mfParseHash() : { viewId: 'workspaceView', route: 'feed' };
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

async function mfShellLoadLegacyFragment() {
  var root = document.getElementById('mf-legacy-root');
  if (!root || root.dataset.loaded === '1') return;
  var res = await fetch('/legacy-fragment.html', { credentials: 'same-origin' });
  if (!res.ok) throw new Error('legacy-fragment.html ' + res.status);
  root.innerHTML = await res.text();
  root.dataset.loaded = '1';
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
  '/js/app.js?v=20261013-shell2',
  '/js/auth.js?v=20261006-split',
  '/js/feed.js?v=20261013-phone',
  '/js/chat.js?v=20261006-split',
  '/js/projects.js?v=20261006-split',
  '/js/profile.js?v=20261006-split',
  '/js/boot.js?v=20261013-shell2',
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
  window.__MF_LEGACY_READY__ = true;
  mfShellSyncAuthUi();
  var route = window.__MF_SHELL_PENDING_ROUTE__ || mfShellCurrentRoute();
  if (route && route !== 'feed') {
    mfShellActivateRoute(route);
  }
}

window.addEventListener('hashchange', function () {
  if (!window.MF_SHELL_MODE) return;
  var route = mfShellCurrentRoute();
  if (route === 'feed') {
    mfShellParkAppShell();
    return;
  }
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
