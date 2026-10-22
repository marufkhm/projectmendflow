/** Mendflow — тосты, кэш, скелетоны, патчи UX. */
(function() {
  'use strict';

  /* ── Toast ─────────────────────────────────────────────────── */
  window.mfToast = function(msg, type = 'info', duration = 3000) {
    const container = document.getElementById('mf-toast-container');
    if (!container) return;
    const icons = { success: '✓', error: '✕', info: '💬' };
    const el = document.createElement('div');
    el.className = 'mf-toast ' + type;
    el.innerHTML = '<span>' + (icons[type] || '') + '</span><span>' + msg + '</span>';
    container.appendChild(el);
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 250);
    }, duration);
  };

  /* ── In-memory cache ─────────────────────────────────────────
     Stores API responses with TTL. On navigation:
     1. Show cached data immediately
     2. Fetch fresh data in background
     3. Update UI silently if changed
  ──────────────────────────────────────────────────────────── */
  const MF_CACHE = {
    _store: {},
    TTL: {
      feed:    30000,   // 30s
      events:  60000,   // 60s
      network: 120000,  // 2min
      projects:60000,
    },
    set(key, data) {
      this._store[key] = { data, ts: Date.now() };
    },
    get(key, ttl) {
      const entry = this._store[key];
      if (!entry) return null;
      if (Date.now() - entry.ts > (ttl || 60000)) return null;
      return entry.data;
    },
    peek(key) {
      return this._store[key]?.data ?? null;
    },
    invalidate(key) {
      delete this._store[key];
    },
  };
  window.MF_CACHE = MF_CACHE;

  /* ── Skeleton builders ────────────────────────────────────── */
  function skeletonPost() {
    return '<div class="skeleton-post">' +
      '<div class="sk-header">' +
        '<div class="skeleton sk-av"></div>' +
        '<div><div class="skeleton sk-name"></div><div class="skeleton sk-time" style="margin-top:5px"></div></div>' +
      '</div>' +
      '<div class="skeleton sk-line"></div>' +
      '<div class="skeleton sk-line short"></div>' +
      '<div class="skeleton sk-img"></div>' +
    '</div>';
  }

  function skeletonCard() {
    return '<div class="skeleton-card">' +
      '<div class="skeleton sk-cover"></div>' +
      '<div class="skeleton sk-title"></div>' +
      '<div class="skeleton sk-sub"></div>' +
    '</div>';
  }

  function showSkeletons(containerId, type, count) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const fn = type === 'post' ? skeletonPost : skeletonCard;
    el.innerHTML = Array(count).fill(0).map(fn).join('');
  }

  window.MF_SKELETON = { showSkeletons, skeletonPost, skeletonCard };

  /* ── Stagger animation helper ─────────────────────────────── */
  function staggerChildren(parent, delay = 50) {
    if (!parent) return;
    Array.from(parent.children).forEach((child, i) => {
      child.style.animationDelay = (i * delay) + 'ms';
      child.classList.add('feed-post-animate');
    });
  }
  window.MF_STAGGER = staggerChildren;

  /* ── Patch loadFeed with cache + skeleton ─────────────────── */
  function patchLoadFeed() {
    const origFn = window._origLoadFeed;
    if (!origFn) return;

    window.loadFeedCached = async function(page = 1, append = false, forceFresh = false) {
      const cacheKey = 'feed_p' + page;
      const list = document.getElementById('workspacePostsList');

      if (!append && !forceFresh) {
        // Show cached instantly
        const cached = MF_CACHE.peek(cacheKey);
        if (cached && list) {
          list.innerHTML = '';
          cached.forEach(p => {
            if (typeof window._renderPostFn === 'function') {
              list.appendChild(window._renderPostFn(p));
            }
          });
          staggerChildren(list);
        } else if (list) {
          // Show skeleton while loading
          list.innerHTML = Array(4).fill(0).map(skeletonPost).join('');
        }
      }

      // Always fetch fresh in background
      await origFn(page, append);

      // Cache result
      if (window.loadedFeedPosts && window.loadedFeedPosts.length) {
        MF_CACHE.set(cacheKey, [...window.loadedFeedPosts]);
      }
      if (list && !append) staggerChildren(list);
    };
  }

  /* ── Patch showView with skeleton + cache awareness ──────── */
  const _origShowView = window._origShowView;

  function patchShowView() {
    if (typeof window.showViewPatched !== 'undefined') return;
    window.showViewPatched = true;

    // Observe nav clicks and show skeletons immediately
    document.querySelectorAll('[data-view-target]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.viewTarget;
        if (target === 'eventsView') {
          const cached = MF_CACHE.peek('events_all');
          if (!cached) showSkeletons('eventsList', 'card', 6);
        }
        if (target === 'projectsView') {
          const cached = MF_CACHE.peek('projects_my');
          if (!cached) showSkeletons('prjMyGrid', 'card', 4);
        }
        if (target === 'connectView') {
          const cached = MF_CACHE.peek('network');
          if (!cached) showSkeletons('connectGrid', 'card', 6);
        }
      });
    });
  }

  /* ── Patch loadEvents with cache ─────────────────────────── */
  function patchLoadEvents() {
    const origLoadEvents = window._mf_origLoadEvents;
    if (!origLoadEvents) return;

    window.loadEventsCached = async function() {
      const cached = MF_CACHE.peek('events_all');
      if (cached) {
        // Show cached instantly, revalidate in background
        if (window._mf_renderEventsFn) window._mf_renderEventsFn(cached);
        const evGrid = document.getElementById('eventsList');
        if (evGrid) staggerChildren(evGrid, 40);
      }
      await origLoadEvents();
      const evGrid = document.getElementById('eventsList');
      if (evGrid) staggerChildren(evGrid, 40);
    };
  }

  /* ── Like pop animation ───────────────────────────────────── */
  document.addEventListener('click', function(e) {
    const likeBtn = e.target.closest('.like-btn');
    if (!likeBtn) return;
    likeBtn.classList.remove('like-pop');
    void likeBtn.offsetWidth; // reflow
    likeBtn.classList.add('like-pop');
    likeBtn.addEventListener('animationend', () => likeBtn.classList.remove('like-pop'), { once: true });
  });

  /* ── Reaction pop animation ───────────────────────────────── */
  document.addEventListener('click', function(e) {
    const reactionBtn = e.target.closest('.prj-reaction-btn, .reaction-btn');
    if (!reactionBtn) return;
    reactionBtn.classList.remove('reaction-appear');
    void reactionBtn.offsetWidth;
    reactionBtn.classList.add('reaction-appear');
    reactionBtn.addEventListener('animationend', () => reactionBtn.classList.remove('reaction-appear'), { once: true });
  });

  /* ── Show skeleton on initial feed load ───────────────────── */
  function onAppReady() {
    if (window.__MF_FEED_BOOTSTRAP__) return;
    const postsListEl = document.getElementById('workspacePostsList');
    if (!postsListEl) return;
    const hasPosts = postsListEl.querySelector('.social-post, .generated-post, .company-feed-post, .feed-filter-empty, p');
    if (!hasPosts) {
      if (typeof window.loadFeed === 'function') {
        window.loadFeed(1, false, { force: true });
      } else if (!postsListEl.children.length) {
        postsListEl.innerHTML = Array(3).fill(0).map(skeletonPost).join('');
      }
    }
  }

  /* ── Intercept api() to cache common endpoints ───────────── */
  const _origApi = window._mf_api;
  function patchApi() {
    if (typeof window.api !== 'function') return;
    const origApi = window.api;
    window.api = async function(endpoint, opts) {
      const result = await origApi(endpoint, opts);
      // Cache key responses
      if (!opts || opts.method === 'GET' || !opts.method) {
        if (endpoint.includes('/posts.php?page=1')) {
          MF_CACHE.set('feed_p1', result.posts || []);
        }
        if (endpoint.includes('/events.php?') && !endpoint.includes('action=')) {
          MF_CACHE.set('events_all', result.events || []);
        }
        if (endpoint.includes('/network.php')) {
          MF_CACHE.set('network', result);
        }
        if (endpoint.includes('/projects.php') && endpoint.includes('my=1')) {
          MF_CACHE.set('projects_my', result.projects || []);
        }
      }
      return result;
    };
  }

  /* ── Toast on key actions ─────────────────────────────────── */
  function patchActions() {
    // Watch for post creation success
    const origPublish = window._mf_origPublish;

    document.addEventListener('click', function(e) {
      // Friend request sent
      if (e.target.closest('[data-add-friend]') || e.target.closest('.add-friend-btn')) {
        setTimeout(() => mfToast('Заявка отправлена', 'success', 2500), 300);
      }
      // Event participation
      if (e.target.id === 'eventGoingButton') {
        const isActive = e.target.classList.contains('is-active');
        if (!isActive) setTimeout(() => mfToast('Вы записались на мероприятие!', 'success', 2500), 400);
      }
      if (e.target.id === 'eventInterestedButton') {
        setTimeout(() => mfToast('Добавлено в интересные', 'info', 2000), 400);
      }
    });
  }

  /* ── Intersection Observer for lazy stagger ──────────────── */
  function initLazyStagger() {
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.style.opacity = '1';
          entry.target.style.transform = 'translateY(0)';
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08 });

    function shouldStagger(node) {
      if (!node?.classList) return false;
      if (node.classList.contains('social-post') || node.classList.contains('skeleton-post')) return false;
      if (node.closest?.('#workspacePostsList, .upf-feed-list, .workspace-right-rail, .right-rail, .inbox-preview-list, .notif-rail-list')) return false;
      if (node.closest?.('.app-topbar, .mf-shell-sidebar-root')) return false;
      if (node.classList.contains('feed-rail-panel') || node.classList.contains('notif-rail-panel')) return false;
      if (node.classList.contains('composer-feed-card') || node.classList.contains('feed-search-shell-feed')) return false;
      if (node.classList.contains('notif-preview-row') || node.classList.contains('notif-empty-state')) return false;
      /* Do not stagger generic .panel — breaks feed rails and legacy cards (opacity:0) */
      return node.classList.contains('event-card-full')
        || node.classList.contains('prj-card')
        || node.classList.contains('connect-card');
    }

    const domObserver = new MutationObserver((mutations) => {
      mutations.forEach(m => {
        m.addedNodes.forEach(node => {
          if (node.nodeType !== 1) return;
          const targets = shouldStagger(node) ? [node] : [];
          node.querySelectorAll?.('.event-card-full, .prj-card, .connect-card')
            .forEach(child => { if (shouldStagger(child)) targets.push(child); });
          targets.forEach(el => {
            el.style.opacity = '0';
            el.style.transform = 'translateY(16px)';
            el.style.transition = 'opacity .28s ease, transform .28s ease';
            observer.observe(el);
          });
        });
      });
    });

    const appShell = document.getElementById('appShell');
    if (appShell) {
      domObserver.observe(appShell, { childList: true, subtree: true });
    }
  }

  /* ── Boot ─────────────────────────────────────────────────── */
  function boot() {
    patchShowView();
    patchApi();
    patchActions();
    initLazyStagger();

    // Wait for app shell to be shown
    const shellObserver = new MutationObserver(() => {
      const shell = document.getElementById('appShell');
      if (shell && !shell.classList.contains('is-hidden')) {
        onAppReady();
        shellObserver.disconnect();
      }
    });
    const shell = document.getElementById('appShell');
    if (shell) shellObserver.observe(shell, { attributes: true, attributeFilter: ['class'] });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

})();
