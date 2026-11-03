/**
 * Desktop-only: new shell sidebar; prod app (topbar, views, js/*) unchanged.
 */
'use strict';

(function () {
  if (window.MF_SHELL_NAV_ONLY) return;
  window.MF_SHELL_NAV_ONLY = true;

  var NAV = [
    { go: 'feed', view: 'workspaceView', label: 'Лента', icon: 'feed' },
    { go: 'career', view: 'internshipsView', label: 'Карьера', icon: 'briefcase' },
    { go: 'projects', view: 'projectsView', label: 'Проекты', icon: 'grid' },
    { go: 'courses', view: 'coursesView', label: 'Курсы', icon: 'book' },
    { go: 'network', view: 'connectView', label: 'Сеть', icon: 'people' },
    { go: 'messages', view: 'chatsView', label: 'Чаты', icon: 'message' },
    { go: 'events', view: 'eventsView', label: 'События', icon: 'calendar' },
    { go: 'ideas', view: 'ideasView', label: 'Идеи', icon: 'bulb' },
    { go: 'growth', view: 'growthView', label: 'Развитие', icon: 'spark' },
    { go: 'prep', view: 'prepView', label: 'Подготовка', icon: 'prep' },
    { go: 'help', view: 'helpView', label: 'Помощь', icon: 'help' },
    { go: 'profile', view: 'clientProfileView', label: 'Профиль', icon: 'user' },
    { go: 'admin', view: 'adminReportsView', label: 'Модерация', icon: 'shield', adminOnly: true },
  ];

  var ICONS = {
    feed: '<path d="M4 6h16M4 12h16M4 18h10"/>',
    briefcase: '<path d="M4 8h16v11H4zM9 8V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M4 13h16"/>',
    grid: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
    book: '<path d="M5 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H5zM19 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z"/>',
    people: '<path d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16.5 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"/><path d="M3 19c0-2.8 2.5-5 6-5s6 2.2 6 5M15 14.2c1.7.4 3 1.8 3 3.8"/>',
    message: '<path d="M4 5h16v11H8l-4 3z"/>',
    calendar: '<path d="M5 6h14v14H5zM5 10h14M9 4v4M15 4v4"/>',
    bulb: '<path d="M9 18h6M10 21h4M12 3a5 5 0 0 1 3 9c-.8.6-1.2 1.4-1.3 2.3H10.3C10.2 13.4 9.8 12.6 9 12a5 5 0 0 1 3-9z"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
    prep: '<path d="M9 11l2 2 4-4"/><rect x="4" y="3" width="16" height="18" rx="2"/>',
    spark: '<path d="M12 3l1.2 4.2L17 8.5l-3.8 1.3L12 14l-1.2-4.2L7 8.5l3.8-1.3zM18 13l.7 2.4L21 16l-2.3.8L18 19l-.7-2.2L15 16l2.3-.6z"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/>',
    user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c1.5-3.5 4-5 7-5s5.5 1.5 7 5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 14.5A8.5 8.5 0 1 1 9.5 3 7 7 0 0 0 21 14.5z"/>',
  };

  function ico(id) {
    return (
      '<svg class="nav__svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (ICONS[id] || '') +
      '</svg>'
    );
  }

  function isDesktop() {
    return window.matchMedia('(min-width: 1024px)').matches;
  }

  function themeLabel() {
    var t = document.documentElement.getAttribute('data-theme') || 'light';
    return t === 'dark' ? 'Светлая' : 'Тёмная';
  }

  function themeLabelUpper() {
    return themeLabel().toUpperCase();
  }

  function themeIcon() {
    var t = document.documentElement.getAttribute('data-theme') || 'light';
    return t === 'dark' ? 'sun' : 'moon';
  }

  function updateShellThemeButton(root) {
    var btn = root && root.querySelector('[data-shell-theme-toggle]');
    if (!btn) return;
    var dark = (document.documentElement.getAttribute('data-theme') || 'light') === 'dark';
    btn.setAttribute('aria-pressed', String(dark));
    btn.innerHTML =
      '<span class="theme-toggle__svg" aria-hidden="true">' +
      ico(themeIcon()) +
      '</span><span class="theme-toggle__label">' +
      themeLabelUpper() +
      '</span>';
  }

  function shellToggleTheme() {
    if (typeof window.toggleTheme === 'function') {
      window.toggleTheme();
    } else if (typeof applyTheme === 'function') {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      try {
        localStorage.setItem('mendflow_theme', next);
      } catch (_) {}
    }
    var root = document.getElementById('mfShellSidebarRoot');
    if (root) updateShellThemeButton(root);
  }

  function renderSidebar() {
    var items = NAV.map(function (item) {
      return (
        '<a class="nav__item' +
        (item.adminOnly && !window.mfPlatformAdmin ? ' is-hidden' : '') +
        '"' +
        (item.adminOnly ? ' id="shellAdminNavItem"' : '') +
        ' href="#/' +
        item.go +
        '" data-go="' +
        item.go +
        '" data-view="' +
        (item.view || '') +
        '">' +
        '<span class="nav__bar" aria-hidden="true"></span>' +
        ico(item.icon) +
        '<span class="nav__label">' +
        item.label +
        '</span></a>'
      );
    }).join('');

    return (
      '<div class="desk mf-shell-sidebar-root" id="mfShellSidebarRoot">' +
      '<aside class="sidebar" aria-label="Навигация Mendflow">' +
      '<div class="sidebar__top">' +
      '<a class="brand brand-future" href="#/feed" data-go="feed" data-view="workspaceView" aria-label="Mendflow">' +
      '<strong class="brand-wordmark">mendflow</strong></a>' +
      '<button type="button" class="theme-toggle" data-shell-theme-toggle aria-pressed="false">' +
      '<span class="theme-toggle__svg" aria-hidden="true">' +
      ico(themeIcon()) +
      '</span><span class="theme-toggle__label">' +
      themeLabelUpper() +
      '</span></button></div>' +
      '<nav class="nav" aria-label="Разделы">' +
      items +
      '</nav></aside></div>'
    );
  }

  function setActive(go) {
    var root = document.getElementById('mfShellSidebarRoot');
    if (!root) return;
    root.querySelectorAll('.nav__item').forEach(function (el) {
      el.classList.toggle('is-active', el.dataset.go === go);
    });
  }

  function goFromViewId(viewId) {
    var found = NAV.find(function (n) {
      return n.view === viewId;
    });
    return found ? found.go : 'feed';
  }

  function navigate(item) {
    if (!item) return;
    if (document.body.classList.contains('mf-auth-open')) return;
    var shell = document.getElementById('appShell');
    var needsQueue =
      item.view
      && (!window.__MF_APP_INTERACTIVE__ || (shell && shell.classList.contains('is-hidden')));
    if (needsQueue && typeof window.mfQueueNav === 'function') {
      window.mfQueueNav(item.view);
      setActive(item.go);
      return;
    }
    if (item.view && typeof showView === 'function') {
      showView(item.view);
    }
    setActive(item.go);
  }

  function mount() {
    if (!isDesktop()) {
      document.body.classList.remove('mf-desktop-shell-nav');
      var old = document.getElementById('mfShellSidebarRoot');
      if (old) old.remove();
      return;
    }
    document.body.classList.add('mf-desktop-shell-nav');
    if (!document.getElementById('mfShellSidebarRoot')) {
      document.body.insertAdjacentHTML('afterbegin', renderSidebar());
    }
    var root = document.getElementById('mfShellSidebarRoot');
    updateShellThemeButton(root);
    if (root.dataset.navBound !== '1') {
      root.dataset.navBound = '1';
      root.addEventListener('click', function (e) {
        if (e.target.closest('[data-shell-theme-toggle]')) {
          e.preventDefault();
          e.stopPropagation();
          shellToggleTheme();
          return;
        }
        var link = e.target.closest('[data-go]');
        if (!link) return;
        e.preventDefault();
        var go = link.dataset.go;
        var item = NAV.find(function (n) {
          return n.go === go;
        });
        if (go === 'feed' && link.dataset.view === 'workspaceView') {
          navigate(NAV[0]);
          return;
        }
        navigate(item);
      });
    }
    var active = document.querySelector('.app-view.app-view-active');
    setActive(goFromViewId(active?.id || 'workspaceView'));
  }

  function hookShowView() {
    if (!window.showView || window.showView.__shellNavHook) return;
    var orig = window.showView;
    window.showView = function (id, opts) {
      orig.apply(this, arguments);
      if (isDesktop()) setActive(goFromViewId(id));
    };
    window.showView.__shellNavHook = true;
  }

  function init() {
    hookShowView();
    mount();
    window.addEventListener('resize', mount);
    document.addEventListener('mf:auth-ready', mount);
    document.addEventListener('mf:auth-open', function () {
      var root = document.getElementById('mfShellSidebarRoot');
      if (!root) return;
      root.querySelectorAll('.nav__item').forEach(function (el) {
        el.classList.remove('is-active');
      });
    });
    document.addEventListener('mf:theme-changed', function () {
      updateShellThemeButton(document.getElementById('mfShellSidebarRoot'));
    });
    if (!window.__MF_SHELL_HASH_HOOK) {
      window.__MF_SHELL_HASH_HOOK = true;
      window.addEventListener('hashchange', function () {
        if (!isDesktop() || typeof showView !== 'function' || typeof mfParseHash !== 'function') return;
        if (typeof currentToken !== 'undefined' && !currentToken) return;
        var parsed = mfParseHash();
        var active = document.querySelector('.app-view.app-view-active');
        if (active && active.id === parsed.viewId) return;
        if (typeof mfRestoreAppView === 'function') mfRestoreAppView({ skipHash: true });
        else showView(parsed.viewId, { skipHash: true });
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
