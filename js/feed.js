/**
 * Mendflow — лента, посты, рекомендации, поллинг новых постов
 * Классический script (не type=module): var и function общие для js/app.js,
 * auth.js, feed.js, chat.js, projects.js, profile.js, boot.js.
 * Порядок тегов в index.html менять нельзя.
 */

'use strict';

/* ═══ ЛЕНТА ═════════════════════════════════════════════════ */
function mfFeedPostsListEl() {
  return document.getElementById('workspacePostsList');
}
var postsList = mfFeedPostsListEl();

function renderPost(post) {
  const div = document.createElement('div');
  div.className = 'social-post panel' + (post.is_repost ? ' is-repost' : '');
  div.dataset.postId    = post.id;
  div.dataset.postType   = post.post_type || 'post';
  div.dataset.postText   = ((post.content || post.text || '') + ' ' + (post.first_name || '') + ' ' + (post.last_name || '')).slice(0, 500).toLowerCase();
  div.dataset.postAuthor = ((post.first_name || '') + ' ' + (post.last_name || '')).trim().toLowerCase();
  const firstName = post.first_name || '?';
  const lastName  = post.last_name  || '?';
  const init = (firstName[0] + lastName[0]).toUpperCase();
  const avatarUrl = (typeof resolveMediaUrl === 'function' ? resolveMediaUrl : (u => u))(post.avatar || (currentUser && String(post.user_id) === String(currentUser.id) ? currentUser.avatar : ''));
  const isRepost = !!post.is_repost;
  const isReposter = isRepost && currentUser && String(post.repost_user_id) === String(currentUser.id);
  const isOwn = !isRepost && currentUser && String(post.user_id)===String(currentUser.id);
  const canRemoveRepost = isRepost && isReposter;
  const showDel = isOwn || canRemoveRepost;
  const timeLabel = isRepost && post.reposted_at
    ? formatDate(post.reposted_at)
    : (post.created_at ? formatDate(post.created_at) : (post.time_ago || ''));
  const timeTitle = isRepost && post.reposted_at
    ? new Date(post.reposted_at).toLocaleString('ru-RU')
    : (post.created_at ? new Date(post.created_at).toLocaleString('ru-RU') : '');

  // Pick a deterministic gradient for the avatar based on user_id
  const gradients = [
    'linear-gradient(135deg,#7c3aed,#a78bfa)',
    'linear-gradient(135deg,#6366f1,#818cf8)',
    'linear-gradient(135deg,#0ea5e9,#38bdf8)',
    'linear-gradient(135deg,#10b981,#34d399)',
    'linear-gradient(135deg,#f59e0b,#fbbf24)',
    'linear-gradient(135deg,#ef4444,#f87171)',
    'linear-gradient(135deg,#ec4899,#f472b6)',
  ];
  const grad = gradients[(parseInt(post.user_id)||0) % gradients.length];

  const liked    = !!post.user_liked;
  const likeFill = liked ? '#7c3aed' : 'none';
  const likeClr  = liked ? '#7c3aed' : 'var(--text-muted,#6b7280)';
  const reposted = !!post.user_reposted;
  const repostClr = reposted ? '#7c3aed' : 'var(--text-muted,#6b7280)';
  const canRepost = currentUser && String(post.user_id) !== String(currentUser.id);
  const authorName = `${firstName} ${lastName}`.trim();
  const showMenu = canRepost;

  const repostBanner = isRepost ? `
    <div class="repost-banner" style="display:flex;align-items:center;gap:8px;margin-bottom:12px;font-size:13px;color:var(--text-muted,#6b7280);">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
      <span><strong style="color:var(--text,#374151)">${esc(post.repost_author_name || 'Пользователь')}</strong> поделился</span>
    </div>` : '';

  const recBadge = post.is_recommended ? `<span class="post-rec-badge" style="display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:700;padding:2px 8px;border-radius:10px;background:rgba(124,58,237,.08);color:#7c3aed;margin-left:6px;vertical-align:middle;"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>Рекомендация</span>` : '';

  const hasArticleLink = !!(post.article_id || post.article?.id);
  const articleCardHtml = hasArticleLink ? mfArticleFeedCardHtml(post) : '';
  const rawText = post.content || post.text || '';
  const introText = hasArticleLink ? 'Опубликовал новую статью' : rawText;

  div.innerHTML = `
    ${repostBanner}
    <div class="social-post-header" style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
      <div class="social-post-author" style="display:flex;align-items:center;gap:12px;">
        <div class="social-post-avatar${avatarUrl ? ' has-photo' : ''}" data-avatar-user-id="${esc(post.user_id)}" data-initials="${esc(init)}" style="
          width:64px;height:64px;border-radius:18px;
          background:${grad};
          position:relative;overflow:hidden;
          display:flex;align-items:center;justify-content:center;
          font-size:18px;font-weight:800;color:#fff;
          flex-shrink:0;letter-spacing:.5px;
          box-shadow:0 2px 8px rgba(124,58,237,.25);
        ">${avatarUrl
          ? `<img src="${esc(avatarUrl)}" alt="${esc(firstName)} ${esc(lastName)}" onerror="this.style.display='none';this.parentElement.textContent='${esc(init)}';this.parentElement.classList.remove('has-photo')">`
          : esc(init)}</div>
        <div style="display:flex;flex-direction:column;gap:2px;">
          <strong class="post-author-name" data-post-user-id="${post.user_id}" style="font-size:14px;font-weight:700;color:var(--text,#111827);line-height:1.2;cursor:pointer;transition:color .15s" onmouseover="this.style.color='#7c3aed'" onmouseout="this.style.color='var(--text,#111827)'">
            ${esc(firstName)} ${esc(lastName)}${recBadge}
          </strong>
          <span class="social-post-time" style="font-size:12px;color:var(--text-muted,#9ca3af);font-weight:400;" title="${esc(timeTitle)}">
            ${esc(timeLabel)}
          </span>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:2px;flex-shrink:0;">
      ${showDel ? `
        <button class="del-btn" data-id="${post.id}" type="button"
          title="${canRemoveRepost ? 'Убрать репост' : 'Удалить пост'}" aria-label="${canRemoveRepost ? 'Убрать репост' : 'Удалить пост'}"
          style="
            width:28px;height:28px;border-radius:8px;border:none;
            background:transparent;cursor:pointer;
            display:flex;align-items:center;justify-content:center;
            color:var(--text-muted,#9ca3af);font-size:13px;
            transition:background .15s,color .15s;
          "
          onmouseover="this.style.background='#fee2e2';this.style.color='#ef4444'"
          onmouseout="this.style.background='transparent';this.style.color='var(--text-muted,#9ca3af)'"
        >✕</button>` : ''}
      ${showMenu ? `<button class="mf-ctx-trigger" type="button" title="Ещё" aria-label="Меню поста">⋮</button>` : ''}
      </div>
    </div>

    <div class="social-post-content" style="margin-bottom:14px;">
      <p style="
        font-size:15px;line-height:1.65;
        color:var(--text,#1f2937);
        margin:0 0 ${(articleCardHtml || post.image_url) ? '14px' : '0'};
        white-space:pre-wrap;word-break:break-word;
      " dir="auto">${mfText(introText)}</p>
      ${articleCardHtml}
      ${!hasArticleLink ? mfMediaHtml(post.image_url) : ''}
      ${!isRepost && post.id ? `<div class="mf-poll-slot" data-poll-slot="${post.id}"></div>` : ''}
    </div>

    <div class="social-post-actions" style="
      display:flex;align-items:center;gap:8px;
      padding-top:12px;
      border-top:1px solid var(--border,#f3f4f6);
    ">
      <button class="like-btn${liked?' liked':''}" data-id="${post.id}" type="button" style="
        display:flex;align-items:center;gap:6px;
        padding:7px 14px;border-radius:20px;border:1.5px solid var(--border,#e5e7eb);
        background:${liked ? 'rgba(124,58,237,.07)' : 'transparent'};
        cursor:pointer;font-size:13px;font-weight:600;
        color:${likeClr};transition:all .15s;
      ">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="${likeFill}" stroke="${likeClr}" stroke-width="2">
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
        </svg>
        <span class="like-count">${post.likes_count||0}</span>
      </button>

      <button class="cmt-btn" data-id="${post.id}" type="button" style="
        display:flex;align-items:center;gap:6px;
        padding:7px 14px;border-radius:20px;border:1.5px solid var(--border,#e5e7eb);
        background:transparent;cursor:pointer;font-size:13px;font-weight:600;
        color:var(--text-muted,#6b7280);transition:all .15s;
      ">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
        </svg>
        <span class="cmt-count">${post.comments_count||0}</span>
      </button>

      ${canRepost ? `
      <button class="repost-btn${reposted?' reposted':''}" data-id="${post.id}" type="button" style="
        display:flex;align-items:center;gap:6px;
        padding:7px 14px;border-radius:20px;border:1.5px solid var(--border,#e5e7eb);
        background:${reposted ? 'rgba(124,58,237,.07)' : 'transparent'};
        cursor:pointer;font-size:13px;font-weight:600;
        color:${repostClr};transition:all .15s;
      ">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="${repostClr}" stroke-width="2">
          <path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>
        </svg>
        <span class="repost-count">${post.reposts_count||0}</span>
      </button>` : ''}
      <button class="share-to-chat-btn" type="button" title="Отправить в чат" style="
        display:flex;align-items:center;gap:6px;
        padding:7px 14px;border-radius:20px;border:1.5px solid var(--border,#e5e7eb);
        background:transparent;cursor:pointer;font-size:13px;font-weight:600;
        color:var(--text-muted,#6b7280);transition:all .15s;margin-left:auto;
      ">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
        В чат
      </button>
    </div>`;
  div.querySelector('.like-btn')?.addEventListener('click', ()=>toggleLike(post.id, div, post.author_type || 'student'));
  div.querySelector('.cmt-btn')?.addEventListener('click',  ()=>openComments(post.id, {
    author_name: `${post.first_name||''} ${post.last_name||''}`.trim(),
    avatar: post.avatar || null,
    content: post.content || post.text || '',
    media_url: post.image_url || post.media_url || null,
    created_at: post.created_at || null,
  }));
  if (canRemoveRepost) {
    div.querySelector('.del-btn')?.addEventListener('click', () => removeRepost(post.id, div));
  } else {
  div.querySelector('.del-btn')?.addEventListener('click',  ()=>deletePost(post.id, div));
  }
  div.querySelector('.repost-btn')?.addEventListener('click', () => toggleRepost(post.id, div));
  div.querySelector('.share-to-chat-btn')?.addEventListener('click', () => openShareToChat({
    id: post.id,
    content: post.content || post.text || '',
    media_url: post.image_url || post.media_url || null,
    author_name: authorName || 'Автор',
    avatar: post.avatar || null,
  }));
  mfBindModerationTrigger(div.querySelector('.mf-ctx-trigger'), showMenu ? [
    { label: 'Пожаловаться', action: () => mfOpenReportModal({ target_type: 'post', target_id: +post.id, label: 'пост' }) },
    { label: 'Заблокировать пользователя', danger: true, action: () => mfBlockUser(+post.user_id, authorName) },
  ] : []);
  mfBindFeedArticleCard(div);
  // Clickable author name → open profile
  div.querySelector('.post-author-name')?.addEventListener('click', () => {
    const uid = post.user_id;
    if (!uid || (currentUser && String(uid) === String(currentUser.id))) return;
    const networkItem = networkItems.find(x => x.db_id && String(x.db_id) === String(uid));
    if (networkItem) { openUserProfile(networkItem); return; }
    // Build a minimal item from post data
    openUserProfile({
      id: `person-${uid}`, db_id: uid, type: 'people',
      title: `${firstName} ${lastName}`.trim() || 'Участник',
      subtitle: '',
      meta: '', description: '',
      tags: [], action: 'Открыть профиль',
      avatar: post.avatar || null,
    });
  });
  return div;
}

async function updateProfileActivity(posts = loadedFeedPosts) {
  const userId = currentUser?.id ? String(currentUser.id) : '';
  if (!userId) return;

  // First update instantly from cached feed posts
  const ownPostsCached = (posts || []).filter((post) => String(post.user_id || '') === userId);
  if (ownPostsCached.length) {
    const cachedLikes = ownPostsCached.reduce((sum, post) => sum + Number(post.likes_count || 0), 0);
    if ($('clientProfilePostsCount')) $('clientProfilePostsCount').textContent = String(ownPostsCached.length);
    if ($('profilePostLikesCount')) $('profilePostLikesCount').textContent = String(cachedLikes);
  }

  // Then fetch accurate data from server
  try {
    const d = await api(`/posts.php?user_id=${userId}&limit=100`);
    const ownPosts = d.posts || [];
    const postsCount = ownPosts.length;
    const likesCount = ownPosts.reduce((sum, post) => sum + Number(post.likes_count || 0), 0);
    if ($('clientProfilePostsCount')) $('clientProfilePostsCount').textContent = String(postsCount);
    if ($('profilePostLikesCount')) $('profilePostLikesCount').textContent = String(likesCount);
  } catch(e) {
    // Keep cached values on error
  }
}

/* ── Feed filter state ──────────────────────────────────── */
var feedFilter = {
  type:   'all',   // 'all' | 'post' | 'project'
  mode:   'mixed', // 'mixed' | 'friends' | 'subscriptions' | 'recommendations'
  section:'feed',  // 'feed' | 'discussions' | 'articles'
  search: '',
};

document.addEventListener('mf:onboarding-finished', (e) => {
  const d = e.detail || {};
  feedFilter.mode = (d.projectCount || d.friendCount) ? 'mixed' : 'recommendations';
  if (typeof updateFeedModeUI === 'function') updateFeedModeUI();
  loadFeed(1, false, { force: true });
  loadFriends();
  if (typeof loadFriendRecommendations === 'function') loadFriendRecommendations(true);
  if (typeof loadNetworkData === 'function') loadNetworkData(true);
});

var FEED_SECTION_LABELS = {
  feed: 'О чем вы думаете?',
  discussions: 'О чем хотите обсудить?',
  articles: 'Напишите статью...',
};

var FEED_SECTION_EMPTY = {
  feed: null,
  discussions: 'Пока нет обсуждений. Начните первым!',
  articles: 'Пока нет статей. Поделитесь знаниями!',
};

function getFeedPostsList(section = feedFilter.section) {
  if (section === 'articles') return $('articlesList');
  return mfFeedPostsListEl() || postsList;
}

function updateFeedSectionUI() {
  document.querySelectorAll('[data-feed-section]').forEach(el => {
    if (el.matches('button.feed-mode-tab')) {
      const active = el.dataset.feedSection === feedFilter.section;
      el.classList.toggle('is-active', active);
      el.setAttribute('aria-selected', active ? 'true' : 'false');
    } else if (el.classList.contains('feed-section-panel')) {
      el.classList.toggle('is-hidden', el.dataset.feedSection !== feedFilter.section);
    }
  });
  const composerCard = document.querySelector('.workspace-composer-card');
  if (composerCard) {
    composerCard.classList.toggle('is-hidden', feedFilter.section === 'discussions' || feedFilter.section === 'articles');
  }
  const composerBtn = $('goToOwnProfileButton');
  if (composerBtn && feedFilter.section !== 'discussions') {
    composerBtn.textContent = FEED_SECTION_LABELS[feedFilter.section] || FEED_SECTION_LABELS.feed;
  }
}

function switchFeedSection(section) {
  if (!['feed', 'discussions', 'articles'].includes(section)) return;
  if (window.MF_S3_DEMO_ONLY && (section === 'discussions' || section === 'articles')) {
    try { window.mfToast?.('Раздел откроется позже', 'info'); } catch (_) {}
    section = 'feed';
  }
  if (feedFilter.section === section && section !== 'discussions' && section !== 'articles') return;
  feedFilter.section = section;
  updateFeedSectionUI();
  if (section === 'discussions') {
    if (typeof loadDiscussions === 'function') loadDiscussions(window.discState?.tab || 'new');
    return;
  }
  if (section === 'articles') {
    if (typeof loadArticles === 'function') loadArticles(window.artState?.tab || 'popular');
    return;
  }
  if (window.MF_CACHE) window.MF_CACHE.invalidate(feedCacheKey(1));
  loadFeed(1, false, { force: true });
  if (MF_VIEW_ROUTES.workspaceView) mfWriteHash('workspaceView', { replace: true });
}
window.switchFeedSection = switchFeedSection;

var FEED_MODE_LABELS = {
  mixed: 'Общая',
  friends: 'Друзья',
  subscriptions: 'Подписки',
  recommendations: 'Рекомендации',
};

var FEED_EMPTY_MSG = {
  mixed: 'Пока нет публикаций. Будь первым — опубликуй что-нибудь!',
  friends: 'Нет постов от друзей. Найди людей в разделе «Сеть» и добавь в друзья!',
  subscriptions: 'Нет постов в подписках. Подпишись на страницы вузов!',
  recommendations: 'Пока нет рекомендаций. Будь первым — опубликуй что-нибудь интересное!',
};

function feedCacheKey(page = 1) {
  return `feed_p${page}_${feedFilter.mode}_${feedFilter.section}`;
}

function updateFeedModeUI() {
  document.querySelectorAll('[data-home-mode]').forEach(btn => {
    const active = btn.dataset.homeMode === feedFilter.mode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
}

/* Apply client-side filter to already-loaded posts */
function applyFeedFilter() {
  const { type, search } = feedFilter;
  const q = search.trim().toLowerCase();
  const listEl = getFeedPostsList();
  if (!listEl) return;
  Array.from(listEl.children).forEach(el => {
    const postType  = el.dataset.postType  || 'post';
    const postText  = el.dataset.postText   || '';
    const postAuthor= el.dataset.postAuthor || '';
    const matchType = type === 'all' || postType === type;
    const matchQ    = !q || postText.includes(q) || postAuthor.includes(q);
    el.style.display = (matchType && matchQ) ? '' : 'none';
  });
  // Show empty state if all hidden
  const visible = Array.from(listEl.children).filter(el => el.style.display !== 'none');
  let emptyEl = listEl.querySelector('.feed-filter-empty');
  if (!visible.length) {
    if (!emptyEl) {
      emptyEl = document.createElement('p');
      emptyEl.className = 'feed-filter-empty';
      emptyEl.style.cssText = 'text-align:center;padding:2rem;color:#6b7280;font-size:14px';
      emptyEl.textContent = 'Ничего не найдено. Попробуй другой фильтр.';
      listEl.appendChild(emptyEl);
    }
  } else {
    emptyEl?.remove();
  }
}

/* ── Слияние ленты вуза в главную ленту (промежуточное решение) ──
   Полноценная связка постов "пользователь ↔ вуз" требует backend-изменений
   (см. спецификацию). Пока главная лента (только страница 1, не append)
   дополнительно подгружает посты университета/клубов, к которому привязан
   текущий студент (university_id), и подмешивает их по дате публикации.
   Лайки таких постов идут через window.likePost (как в карточке вуза),
   поэтому они не попадают в loadedFeedPosts/toggleLike. */
async function fetchUniFeedPostsForMerge() {
  const uniId = getUniversityId();
  if (!uniId) return [];
  try {
    const d = await api(`/universities.php?action=posts&id=${uniId}&source=all`);
    return (Array.isArray(d.posts) ? d.posts : []).map(p => ({...p, _mfSource: 'university'}));
  } catch(e) { return []; }
}

function renderUniFeedPost(p) {
  const div = document.createElement('div');
  div.className = 'social-post panel';
  div.dataset.postId  = p.id;
  div.dataset.postType = 'university_post';
  div.dataset.postText = String(p.text || '').slice(0, 500).toLowerCase();
  div.dataset.postAuthor = String(p.author_name || '').toLowerCase();
  
  const timeLabel = p.created_at ? formatDate(p.created_at) : (p.time_ago || '');
  const badgeLabel = p.author_type === 'club' ? '🎯 Клуб' : '🏛 Вуз';
  const liked = !!(p.user_liked || p.liked_by_me);
  const likeFill = liked ? '#7c3aed' : 'none';
  const likeClr = liked ? '#7c3aed' : 'var(--text-muted,#6b7280)';

  div.innerHTML = `
    <div class="social-post-header" style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
      <div class="social-post-author" style="display:flex;align-items:center;gap:12px;">
        <div class="social-post-avatar${p.author_logo ? ' has-photo' : ''}" style="
          width:64px;height:64px;border-radius:18px;
          background:linear-gradient(135deg,#7c3aed,#a78bfa);
          display:flex;align-items:center;justify-content:center;
          font-size:18px;font-weight:800;color:#fff;flex-shrink:0;
          position:relative;overflow:hidden;box-shadow:0 2px 8px rgba(124,58,237,.25);
        ">${p.author_logo ? `<img src="${esc(p.author_logo)}" alt="">` : esc((p.author_name||'U')[0].toUpperCase())}</div>
        <div style="display:flex;flex-direction:column;gap:2px;">
          <strong class="post-author-name post-author-link" data-author-id="${p.author_id}" data-author-type="${p.author_type}" style="font-size:14px;font-weight:700;color:var(--text,#111827);line-height:1.2;cursor:pointer;transition:color .15s" onmouseover="this.style.color='#7c3aed'" onmouseout="this.style.color='var(--text,#111827)'">
            ${esc(p.author_name || 'Университет')}
            <span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:10px;background:rgba(124,58,237,.08);color:#7c3aed;margin-left:6px;vertical-align:middle;">${badgeLabel}</span>
          </strong>
          <span class="social-post-time" style="font-size:12px;color:var(--text-muted,#9ca3af);font-weight:400;">${esc(timeLabel)}</span>
        </div>
      </div>
    </div>
    <div class="social-post-content" style="margin-bottom:14px;">
      <p style="font-size:15px;line-height:1.65;color:var(--text,#1f2937);margin:0;white-space:pre-wrap;word-break:break-word;">${mfText(p.text||'')}</p>
      ${mfMediaHtml(p.image_url, {mt:true})}
    </div>
    <div class="social-post-actions" style="display:flex;align-items:center;gap:8px;padding-top:12px;border-top:1px solid var(--border,#f3f4f6);">
      <button class="like-btn${liked?' liked':''}" type="button" style="display:flex;align-items:center;gap:6px;padding:7px 14px;border-radius:20px;border:1.5px solid var(--border,#e5e7eb);background:${liked ? 'rgba(124,58,237,.07)' : 'transparent'};cursor:pointer;font-size:13px;font-weight:600;color:${likeClr};transition:all .15s;">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="${likeFill}" stroke="${likeClr}" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
        <span class="like-count">${p.likes_count||0}</span>
      </button>
      <button class="cmt-btn" type="button" style="display:flex;align-items:center;gap:6px;padding:7px 14px;border-radius:20px;border:1.5px solid var(--border,#e5e7eb);background:transparent;cursor:pointer;font-size:13px;font-weight:600;color:var(--text-muted,#6b7280);transition:all .15s;">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
        <span class="cmt-count">${p.comments_count||0}</span>
      </button>
    </div>
  `;
  div.querySelector('.like-btn').addEventListener('click', () => toggleLike(p.id, div, p.author_type));
  div.querySelector('.cmt-btn').addEventListener('click', () => openComments(p.id, {
    author_name: p.author_name || '',
    avatar: p.avatar || null,
    content: p.text || p.content || '',
    media_url: p.image_url || p.media_url || null,
    created_at: p.created_at || null,
  }));
  return div;
}

function renderCompanyFeedPost(p) {
  p = typeof coNormalizeCompanyPost === 'function' ? coNormalizeCompanyPost(p) : p;
  const div = document.createElement('div');
  div.className = 'social-post panel';
  div.dataset.postId = p.id;
  div.dataset.postType = 'company_post';
  div.dataset.postText = String(p.text || p.content || '').slice(0, 500).toLowerCase();
  div.dataset.postAuthor = String(p.author_name || '').toLowerCase();

  const timeLabel = p.created_at ? formatDate(p.created_at) : (p.time_ago || '');
  const liked = !!(p.user_liked || p.liked_by_me);
  const reposted = !!(p.user_reposted);
  const likeFill = liked ? '#7c3aed' : 'none';
  const likeClr = liked ? '#7c3aed' : 'var(--text-muted,#6b7280)';
  const repostClr = reposted ? '#7c3aed' : 'var(--text-muted,#6b7280)';
  const canRepost = !isCompanyOwner || String(p.company_id || p.entity_id) !== String(currentCompanyID);

  div.innerHTML = `
    <div class="social-post-header" style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
      <div class="social-post-author" style="display:flex;align-items:center;gap:12px;">
        <div class="social-post-avatar${p.author_logo ? ' has-photo' : ''}" style="
          width:64px;height:64px;border-radius:18px;
          background:linear-gradient(135deg,#6366f1,#22d3ee);
          display:flex;align-items:center;justify-content:center;
          font-size:18px;font-weight:800;color:#fff;flex-shrink:0;
          position:relative;overflow:hidden;box-shadow:0 2px 8px rgba(99,102,241,.25);
        ">${p.author_logo ? `<img src="${esc(p.author_logo)}" alt="">` : esc((p.author_name || 'C')[0].toUpperCase())}</div>
        <div style="display:flex;flex-direction:column;gap:2px;">
          <strong class="post-author-name post-author-link" data-company-id="${p.entity_id || ''}" style="font-size:14px;font-weight:700;color:var(--text,#111827);line-height:1.2;cursor:pointer;transition:color .15s" onmouseover="this.style.color='#7c3aed'" onmouseout="this.style.color='var(--text,#111827)'">
            ${esc(p.author_name || 'Компания')}
            <span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:10px;background:rgba(99,102,241,.08);color:#4f46e5;margin-left:6px;vertical-align:middle;">Компания</span>
          </strong>
          <span class="social-post-time" style="font-size:12px;color:var(--text-muted,#9ca3af);font-weight:400;">${esc(timeLabel)}</span>
        </div>
      </div>
    </div>
    <div class="social-post-content" style="margin-bottom:14px;">
      <p style="font-size:15px;line-height:1.65;color:var(--text,#1f2937);margin:0;white-space:pre-wrap;word-break:break-word;">${mfText(p.text || p.content || '')}</p>
      ${mfMediaHtml(p.image_url || p.attachment_url, { mt: true })}
    </div>
    <div class="social-post-actions" style="display:flex;align-items:center;gap:8px;padding-top:12px;border-top:1px solid var(--border,#f3f4f6);">
      <button class="like-btn${liked ? ' liked' : ''}" type="button" style="display:flex;align-items:center;gap:6px;padding:7px 14px;border-radius:20px;border:1.5px solid var(--border,#e5e7eb);background:${liked ? 'rgba(124,58,237,.07)' : 'transparent'};cursor:pointer;font-size:13px;font-weight:600;color:${likeClr};transition:all .15s;">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="${likeFill}" stroke="${likeClr}" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
        <span class="like-count">${p.likes_count || 0}</span>
      </button>
      <button class="cmt-btn" type="button" style="display:flex;align-items:center;gap:6px;padding:7px 14px;border-radius:20px;border:1.5px solid var(--border,#e5e7eb);background:transparent;cursor:pointer;font-size:13px;font-weight:600;color:var(--text-muted,#6b7280);transition:all .15s;">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
        <span class="cmt-count">${p.comments_count || 0}</span>
      </button>
      ${canRepost ? `
      <button class="repost-btn${reposted ? ' reposted' : ''}" type="button" style="display:flex;align-items:center;gap:6px;padding:7px 14px;border-radius:20px;border:1.5px solid var(--border,#e5e7eb);background:${reposted ? 'rgba(124,58,237,.07)' : 'transparent'};cursor:pointer;font-size:13px;font-weight:600;color:${repostClr};transition:all .15s;">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="${repostClr}" stroke-width="2"><path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
        <span class="repost-count">${p.reposts_count || 0}</span>
      </button>` : ''}
      <button class="share-to-chat-btn" type="button" title="Отправить в чат" style="display:flex;align-items:center;gap:6px;padding:7px 14px;border-radius:20px;border:1.5px solid var(--border,#e5e7eb);background:transparent;cursor:pointer;font-size:13px;font-weight:600;color:var(--text-muted,#6b7280);transition:all .15s;margin-left:auto;">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
        В чат
      </button>
    </div>`;
  div.querySelector('.like-btn')?.addEventListener('click', () => toggleLike(p.id, div, 'company'));
  div.querySelector('.cmt-btn')?.addEventListener('click', () => openComments(p.id, {
    author_name: p.author_name || 'Компания',
    avatar: p.author_logo || p.avatar || null,
    content: p.text || p.content || '',
    media_url: p.image_url || p.attachment_url || null,
    created_at: p.created_at || null,
    post_type: 'company',
  }, 'company'));
  div.querySelector('.repost-btn')?.addEventListener('click', () => toggleRepost(p.id, div));
  div.querySelector('.share-to-chat-btn')?.addEventListener('click', () => openShareToChat({
    id: p.id,
    content: p.text || p.content || '',
    media_url: p.image_url || p.attachment_url || null,
    author_name: p.author_name || 'Компания',
    avatar: p.author_logo || p.avatar || null,
  }));
  div.querySelector('.post-author-link')?.addEventListener('click', () => {
    const cid = p.entity_id || p.company_id;
    if (cid && typeof openCompanyPage === 'function') openCompanyPage(cid, { tab: 'posts' });
  });
  return div;
}

async function mfFetchFeedPage(endpoint, timeoutMs) {
  return api(endpoint, { timeoutMs: timeoutMs ?? window.MF_API_BUDGET_MS ?? 3000 });
}

function renderFeedPostItem(p) {
  const isCompany = p.author_type === 'company'
    || p._mfSource === 'company'
    || (p.author_logo != null && p.entity_id && !p.first_name && !p.last_name);
  const isUni = p.author_type === 'university' || p.author_type === 'club' || p._mfSource === 'university';
  if (isCompany) return renderCompanyFeedPost(p);
  if (isUni) return renderUniFeedPost(p);
  return renderPost(p);
}

async function loadFeed(page=1, append=false, opts={}) {
  if (isLoading && !opts.force) return;
  if (isLoading && opts.force) isLoading = false;
  if (feedFilter.section === 'discussions' || feedFilter.section === 'articles') return;

  const listEl = getFeedPostsList();
  if (!listEl) return;

  isLoading=true;
  const cacheKey = feedCacheKey(page);

  if (!append && page === 1 && window.MF_CACHE) {
    const cached = window.MF_CACHE.peek(cacheKey);
    if (cached && cached.length) {
      listEl.innerHTML = '';
      cached.forEach(p => listEl.appendChild(renderFeedPostItem(p)));
      if (window.MF_STAGGER) window.MF_STAGGER(listEl, 35);
      if (window.MF_FEED_RANKING) window.MF_FEED_RANKING.observe(listEl);
    } else if (!listEl.querySelector('.social-post, .generated-post, [data-post-id]')) {
      listEl.innerHTML = Array(3).fill(0).map(() => window.MF_SKELETON?.skeletonPost() || '').join('');
    }
  }

  try {
    const q    = encodeURIComponent(feedFilter.search.trim());
    const mode = `&mode=${encodeURIComponent(feedFilter.mode)}`;
    const section = `&section=${encodeURIComponent(feedFilter.section)}`;
    const sq   = q ? `&q=${q}` : '';
    const d    = await mfFetchFeedPage(`/posts.php?page=${page}${sq}${mode}${section}`);
    if(!append){ listEl.innerHTML=''; currentPage=1; hasMorePosts=true; loadedFeedPosts = []; }
    const userPosts = d.posts || [];
    if(!userPosts.length){
      hasMorePosts=false;
      if(!append) {
        const emptyMsg = FEED_SECTION_EMPTY[feedFilter.section]
          || FEED_EMPTY_MSG[feedFilter.mode]
          || 'Нет постов.';
        listEl.innerHTML = `<p style="text-align:center;padding:2rem;color:#6b7280;font-size:14px">${esc(emptyMsg)}</p>`;
      }
      updateProfileActivity();
      return;
    }
    loadedFeedPosts = append ? [...loadedFeedPosts, ...userPosts] : [...userPosts];
    if (page === 1 && window.MF_CACHE) window.MF_CACHE.set(cacheKey, [...userPosts]);
    const frag = document.createDocumentFragment();
    userPosts.forEach(p => frag.appendChild(renderFeedPostItem(p)));
    if (!append) listEl.innerHTML = '';
    listEl.appendChild(frag);
    applyFeedFilter();
    if (window.MF_STAGGER) window.MF_STAGGER(listEl, 35);
    if (window.MF_FEED_RANKING) window.MF_FEED_RANKING.observe(listEl);
    currentPage=page;
    updateProfileActivity();
    if (page === 1 && !append) window.mfPerfMark?.('feed-content');
  } catch(err){
    if (!append) {
      const timedOut = err && (err.code === 'MF_TIMEOUT' || err.name === 'AbortError' || /дольше обычного|слишком много времени|abort/i.test(String(err.message || '')));
      const msg = timedOut
        ? 'Лента подгружается дольше обычного.'
        : (err.message || 'Не удалось загрузить ленту');
      listEl.innerHTML = `<div style="text-align:center;padding:2rem;font-size:14px;color:var(--text-muted,#6b7280)">
        <p style="margin:0 0 12px;color:#dc2626">${esc(msg)}</p>
        <button type="button" class="primary-button" data-mf-feed-retry style="min-width:140px">Повторить</button>
      </div>`;
      listEl.querySelector('[data-mf-feed-retry]')?.addEventListener('click', () => loadFeed(1, false, { force: true }));
    }
  } finally { isLoading=false; }
}
window.loadFeed = loadFeed;

function resolveLikePostType(postEl, authorType) {
  if (authorType === 'company') return 'company';
  if (authorType === 'university' || authorType === 'club') return 'university';
  const ds = postEl?.dataset?.postType || '';
  if (ds === 'company_post') return 'company';
  if (ds === 'university_post') return 'university';
  return 'user';
}

async function toggleLike(postId, postEl, authorType) {
  const postType = resolveLikePostType(postEl, authorType);
  try {
    const d = await api('/like.php', {
      method: 'POST',
      body: JSON.stringify({ postId, post_type: postType }),
    });
    const btn = postEl.querySelector('.like-btn');
    const cnt = postEl.querySelector('.like-count');
    if (btn) {
      btn.classList.toggle('liked', d.liked);
      const path = btn.querySelector('path');
      const liked = !!d.liked;
      const clr = liked ? '#7c3aed' : 'var(--text-muted,#6b7280)';
      if (path) {
        path.setAttribute('fill', liked ? '#7c3aed' : 'none');
        path.setAttribute('stroke', liked ? '#7c3aed' : clr);
      }
      btn.style.color = clr;
      btn.style.background = liked ? 'rgba(124,58,237,.07)' : 'transparent';
    }
    if (cnt) cnt.textContent = d.likes_count;
    const targetPost = loadedFeedPosts.find((post) => String(post.id) === String(postId));
    if (targetPost) {
      targetPost.likes_count = Number(d.likes_count || 0);
      targetPost.user_liked = !!d.liked;
      updateProfileActivity();
    }
  } catch (e) {
    alert(e.message || 'Не удалось поставить лайк');
  }
}

function resolveRepostPostType(postEl) {
  const ds = postEl?.dataset?.postType || '';
  if (ds === 'company_post') return 'company';
  return 'user';
}

async function toggleRepost(postId, postEl) {
  const postType = resolveRepostPostType(postEl);
  try {
    const d = await api('/reposts.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'toggle', post_id: postId, post_type: postType }),
    });
    const btn = postEl.querySelector('.repost-btn');
    const cnt = postEl.querySelector('.repost-count');
    const reposted = !!d.reposted;
    const clr = reposted ? '#7c3aed' : 'var(--text-muted,#6b7280)';
    if (btn) {
      btn.classList.toggle('reposted', reposted);
      btn.style.color = clr;
      btn.style.background = reposted ? 'rgba(124,58,237,.07)' : 'transparent';
      btn.querySelectorAll('svg path').forEach(p => p.setAttribute('stroke', clr));
    }
    if (cnt) cnt.textContent = d.reposts_count ?? 0;
    const targetPost = loadedFeedPosts.find((post) => String(post.id) === String(postId));
    if (targetPost) {
      targetPost.reposts_count = Number(d.reposts_count || 0);
      targetPost.user_reposted = reposted;
    }
    if (reposted && typeof mfToast === 'function') mfToast('Репост добавлен в профиль', 'success');
    else if (!reposted && typeof mfToast === 'function') mfToast('Репост убран', 'info');
  } catch (e) {
    alert(e.message || 'Не удалось сделать репост');
  }
}

async function removeRepost(postId, postEl) {
  try {
    await api('/reposts.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'remove', post_id: postId }),
    });
    postEl.remove();
    loadedFeedPosts = loadedFeedPosts.filter(p => !(p.is_repost && String(p.id) === String(postId)));
    if (typeof mfToast === 'function') mfToast('Репост убран', 'info');
    loadProfileReposts();
  } catch (e) {
    alert(e.message || 'Не удалось убрать репост');
  }
}

async function deletePost(postId, postEl) {
  if(!confirm('Удалить пост?')) return;
  try {
    await api(`/posts.php?id=${postId}`,{method:'DELETE'});
    postEl.remove();
    loadedFeedPosts = loadedFeedPosts.filter((post) => String(post.id) !== String(postId));
    updateProfileActivity();
  }
  catch(err){ alert('Ошибка: '+err.message); }
}

/* ═══ МОДАЛ ПОСТА + IMAGE EDITOR ════════════════════════════ */
function openPostModal()  { $('postModal')?.classList.remove('is-hidden'); $('modalPostInput')?.focus(); }
function closePostModal() {
  $('postModal')?.classList.add('is-hidden');
  $('modalPostForm')?.reset();
  if($('modalPostAttachmentPreview')) $('modalPostAttachmentPreview').innerHTML='';
  ied.blob=null;
}

var ied={blob:null,img:null,scale:1,ox:0,oy:0,ratio:16/9,drag:false,lx:0,ly:0};

function iedDraw(){
  const canvas=$('imgEditorCanvas'), wrap=$('imgEditorWrap'), img=ied.img;
  if(!img||!canvas||!wrap) return;
  const ratio=ied.ratio==='orig'?img.naturalWidth/img.naturalHeight:ied.ratio;
  const W=wrap.offsetWidth||460, H=W/ratio;
  canvas.width=W*devicePixelRatio; canvas.height=H*devicePixelRatio;
  canvas.style.width=W+'px'; canvas.style.height=H+'px';
  const ctx=canvas.getContext('2d');
  ctx.scale(devicePixelRatio,devicePixelRatio);
  ctx.clearRect(0,0,W,H);
  const iw=img.naturalWidth*ied.scale, ih=img.naturalHeight*ied.scale;
  ctx.drawImage(img,(W-iw)/2+ied.ox,(H-ih)/2+ied.oy,iw,ih);
}

function iedOpen(file){
  $('imgEditorOverlay').classList.remove('is-hidden');
  const img=new Image();
  img.onload=()=>{ ied.img=img;ied.scale=1;ied.ox=0;ied.oy=0;$('iedScale').value=100;$('iedScaleVal').textContent='100%';iedDraw(); };
  img.src=URL.createObjectURL(file);
}

function iedExport(){
  return new Promise(res=>$('imgEditorCanvas').toBlob(res,'image/jpeg',.92));
}

function attachImageEditor(){
  $('iedScale')?.addEventListener('input',e=>{ied.scale=e.target.value/100;$('iedScaleVal').textContent=e.target.value+'%';iedDraw();});
  document.querySelectorAll('.ied-ratio').forEach(b=>{
    b.addEventListener('click',()=>{
      document.querySelectorAll('.ied-ratio').forEach(x=>x.classList.remove('active'));
      b.classList.add('active');
      const r=b.dataset.r;
      ied.ratio=r==='orig'?'orig':(()=>{const[a,bv]=r.split('/');return+a/+bv;})();
      iedDraw();
    });
  });
  const c=$('imgEditorCanvas');
  const sd=(x,y)=>{ied.drag=true;ied.lx=x;ied.ly=y;};
  const mv=(x,y)=>{if(!ied.drag)return;ied.ox+=x-ied.lx;ied.oy+=y-ied.ly;ied.lx=x;ied.ly=y;iedDraw();};
  const ed=()=>ied.drag=false;
  c?.addEventListener('mousedown',e=>sd(e.clientX,e.clientY));
  window.addEventListener('mousemove',e=>mv(e.clientX,e.clientY));
  window.addEventListener('mouseup',ed);
  c?.addEventListener('touchstart',e=>{const t=e.touches[0];sd(t.clientX,t.clientY);},{passive:true});
  window.addEventListener('touchmove',e=>{const t=e.touches[0];mv(t.clientX,t.clientY);},{passive:true});
  window.addEventListener('touchend',ed);
  $('iedCancel')?.addEventListener('click',()=>{
    $('imgEditorOverlay').classList.add('is-hidden');
    $('modalPostAttachmentInput').value='';
    if($('modalPostAttachmentPreview')) $('modalPostAttachmentPreview').innerHTML='';
    ied.blob=null;
  });
  $('iedApply')?.addEventListener('click',async()=>{
    ied.blob=await iedExport();
    $('imgEditorOverlay').classList.add('is-hidden');
    const prev=$('modalPostAttachmentPreview');
    if(prev){
      const url=URL.createObjectURL(ied.blob);
      prev.innerHTML=`<div style="position:relative;display:inline-block;margin-top:.75rem"><img src="${url}" style="max-width:100%;max-height:260px;border-radius:12px;display:block;object-fit:contain"><button id="iedRemove" type="button" style="position:absolute;top:6px;right:6px;background:rgba(0,0,0,.6);color:#fff;border:none;border-radius:50%;width:24px;height:24px;cursor:pointer;font-size:13px">✕</button></div>`;
      $('iedRemove')?.addEventListener('click',()=>{prev.innerHTML='';ied.blob=null;$('modalPostAttachmentInput').value='';});
    }
  });
}

function attachPostModal() {
  $('feedPublishButton')?.addEventListener('click', openPostModal);
  $('goToOwnProfileButton')?.addEventListener('click', openPostModal);
  $('closePostButton')?.addEventListener('click', closePostModal);
  $('closePostBackdrop')?.addEventListener('click', closePostModal);
  attachImageEditor();

  $('modalPostAttachmentInput')?.addEventListener('change', e=>{
    const file=e.target.files[0];
    if(!file) return;
    const isVid = file.type.startsWith('video/');
    const maxBytes = isVid ? 50*1024*1024 : 25*1024*1024;
    if(file.size > maxBytes){
      alert(isVid ? 'Видео слишком большое (макс 50 МБ). Сожми его и попробуй снова.' : 'Фото слишком большое (макс 25 МБ).');
      e.target.value='';
      return;
    }
    // Загружаем оригинал без кадрирования/сжатия
    ied.blob=null;
    const prev=$('modalPostAttachmentPreview');
    if(prev){
      const url=URL.createObjectURL(file);
      const media = isVid
        ? `<video src="${url}" style="max-width:100%;max-height:240px;border-radius:8px;display:block;" controls></video>`
        : `<img src="${url}" style="max-width:100%;max-height:240px;border-radius:8px;display:block;object-fit:contain;">`;
      prev.innerHTML = `<div style="position:relative;margin-top:.75rem;display:inline-block;">${media}<button type="button" id="iedRemove" title="Убрать" style="position:absolute;top:6px;right:6px;width:26px;height:26px;border:none;border-radius:50%;background:rgba(0,0,0,.55);color:#fff;cursor:pointer;font-size:14px;line-height:1;">✕</button></div>`;
      $('iedRemove')?.addEventListener('click',()=>{ prev.innerHTML=''; ied.blob=null; $('modalPostAttachmentInput').value=''; });
    }
  });

  $('modalPostForm')?.addEventListener('submit', async e=>{
    e.preventDefault();
    const content=$('modalPostInput')?.value.trim();
    if(!content) return;
    // S6-D7: опрос проверяется до публикации, чтобы не остался пост без вариантов.
    const pollOptions = window.mfPollDraft ? window.mfPollDraft() : null;
    if (typeof pollOptions === 'string') { mfToast?.(pollOptions, 'error'); return; }
    const btn=e.target.querySelector('[type=submit]');
    if(btn){ btn.disabled=true; btn.textContent='Публикуем...'; }
    try {
      let imageUrl=null;
      if(ied.blob){
        const fd=new FormData(); fd.append('image',ied.blob,'photo.jpg');
        const res=await fetch(`${getMfApiBase()}/upload.php`,{method:'POST',headers:{'Authorization':`Bearer ${currentToken}`},body:fd});
        const ud=await parseJsonResponse(res,'upload.php'); if(ud.url) imageUrl=ud.url;
      } else {
        const fi=$('modalPostAttachmentInput');
        if(fi?.files[0]){
          const fd=new FormData(); fd.append('image',fi.files[0]);
          const res=await fetch(`${getMfApiBase()}/upload.php`,{method:'POST',headers:{'Authorization':`Bearer ${currentToken}`},body:fd});
          const ud=await parseJsonResponse(res,'upload.php'); if(ud.url) imageUrl=ud.url;
        }
      }
      const postType = feedFilter.section === 'articles' ? 'article' : 'post';
      const d=await api('/posts.php',{method:'POST',body:JSON.stringify({content,image:imageUrl,post_type:postType})});
      const newPost=d.post||{};
      if (pollOptions && newPost.id) {
        try { await window.mfPollCreate(newPost.id, pollOptions); }
        catch (pollErr) { mfToast?.('Пост опубликован, но опрос не сохранился: ' + pollErr.message, 'error'); }
        window.mfPollReset?.();
      }
      if(!newPost.created_at) newPost.created_at=new Date().toISOString();
      if(!newPost.user_id&&currentUser) newPost.user_id=currentUser.id;
      if(!newPost.post_type) newPost.post_type = postType;
      loadedFeedPosts.unshift(newPost);
      getFeedPostsList().insertBefore(renderPost(newPost), getFeedPostsList().firstChild);
      updateProfileActivity();
      closePostModal();
      const pc=$('clientProfilePostsCount');
      if(pc) pc.textContent=parseInt(pc.textContent||0)+1;
    } catch(err){ alert('Ошибка публикации: '+err.message); }
    finally{ if(btn){btn.disabled=false;btn.textContent='Опубликовать';} }
  });
}

/* ═══ ПРЕДЛОЖЕНИЯ ДРУЖБЫ (лента) ═══════════════════════════ */
function renderFriendSuggestions() {
  const container = $('friendSuggestionsList');
  if (!container) return;

  if (friendRecLoading) {
    container.innerHTML = '<div class="feed-rail-loading">Подбираем людей…</div>';
    return;
  }

  const suggestions = friendRecommendations.slice(0, 4);

  if (!suggestions.length) {
    container.innerHTML = feedRailEmptyHtml({
      iconId: 'people',
      title: 'Пока нет рекомендаций',
      hint: 'Заполните профиль — подберём людей из вашего круга',
    });
    window.MF_EMOJI?.attachIcons?.(container);
    return;
  }

  const avatarMods = ['', ' friend-rail-avatar--b', ' friend-rail-avatar--c', ' friend-rail-avatar--d'];
  container.innerHTML = suggestions.map((s, i) => {
    const name = esc(`${s.first_name || ''} ${s.last_name || ''}`.trim() || 'Участник');
    const sub = esc(s.organization || s.city || '');
    const initial = esc((s.first_name || s.title || '?').charAt(0).toUpperCase());
    const av = s.avatar
      ? `<div class="friend-rail-avatar has-photo${avatarMods[i % avatarMods.length]}" data-suggest-open="${s.id}"><img src="${esc(s.avatar)}" alt=""></div>`
      : `<div class="friend-rail-avatar${avatarMods[i % avatarMods.length]}" data-suggest-open="${s.id}">${initial}</div>`;
    return `
    <div class="friend-rail-row">
      <div class="friend-rail-accent" aria-hidden="true"></div>
      ${av}
      <div class="friend-rail-body">
        <div class="friend-rail-name" data-suggest-open="${s.id}">${name}</div>
        ${sub ? `<div class="friend-rail-reason">${sub}</div>` : ''}
      </div>
      <button class="friend-rail-add" type="button" title="Добавить в друзья" aria-label="Добавить в друзья" data-suggest-add="${s.id}">+</button>
    </div>`;
  }).join('');

  window.MF_EMOJI?.attachIcons?.(container);

  container.querySelectorAll('[data-suggest-open]').forEach(el => {
    el.addEventListener('click', () => {
      const rec = friendRecommendations.find(r => String(r.id) === String(el.dataset.suggestOpen));
      if (rec) { openUserProfile(recToNetworkItem(rec)); return; }
      const item = networkItems.find(x => String(x.db_id) === String(el.dataset.suggestOpen));
      if (item) openUserProfile(item);
    });
  });
  container.querySelectorAll('[data-suggest-add]').forEach(btn => {
    btn.addEventListener('click', async () => {
      btn.disabled = true; btn.textContent = '…';
      try {
        await api('/friends.php', {method:'POST', body:JSON.stringify({action:'send', to_id:+btn.dataset.suggestAdd, source:'recommendation'})});
        btn.textContent = '✓';
        btn.classList.add('is-sent');
      } catch(e) {
        btn.textContent = '+';
        btn.disabled = false;
        mfToast?.(e.message || 'Не удалось отправить заявку', 'error');
      }
    });
  });
}

function netUpdateCatalogStats(items) {
  const list = items || networkItems || [];
  const peopleEl = $('netStatPeople');
  const uniEl = $('netStatUnis');
  const coEl = $('netStatCompanies');
  if (peopleEl) peopleEl.textContent = String(list.filter(i => i.type === 'people').length);
  if (uniEl) uniEl.textContent = String(list.filter(i => i.type === 'universities').length);
  if (coEl) coEl.textContent = String(list.filter(i => i.type === 'companies').length);
}

function netLoadingHtml(inline) {
  const cls = inline ? 'net-loading net-loading--inline' : 'net-loading net-loading--hero';
  return `<div class="${cls}"><div class="net-loading-pulse" aria-hidden="true"></div><p>Загрузка…</p></div>`;
}

function netEmptyStateHtml({ title, hint, iconId }) {
  return `
    <div class="net-empty-state">
      <div class="net-empty-state-icon" aria-hidden="true">
        <div class="net-empty-state-icon-ring"></div>
        <span class="net-empty-state-icon-glyph" data-mf-ico="${esc(iconId || 'people')}" data-mf-ico-size="44"></span>
      </div>
      <h3>${esc(title)}</h3>
      <p>${esc(hint)}</p>
    </div>`;
}

function netAttachIcons(el) {
  if (!el) return;
  window.MF_EMOJI?.attachIcons?.(el);
}

function renderNetworkCard(item) {
  const initial = esc(item.title.charAt(0) || '•');
  const isPerson = item.type === 'people';
  const isUni = item.type === 'universities';
  const typeKey = isPerson ? 'person' : (isUni ? 'uni' : 'company');
  const typeLabel = isPerson ? 'Участник' : (isUni ? 'Вуз' : 'Компания');
  const buttonClass = item.type === 'companies' ? 'net-btn net-btn--primary' : 'net-btn net-btn--ghost';
  const dbId = item.db_id != null ? String(item.db_id) : null;
  const isFriend = isPerson && dbId && cachedFriends.some(f => String(f.id) === dbId);
  const isMe = isPerson && dbId && currentUser && String(currentUser.id) === dbId;
  const hasOutgoing = isPerson && dbId && cachedOutgoing.some(r => String(r.to_id || r.receiver_id) === dbId);
  let friendBtn = '';
  if (isPerson && dbId && !isMe) {
    if (isFriend) {
      friendBtn = `<button class="net-btn net-btn--success add-friend-btn" type="button" data-dbid="${esc(dbId)}" data-fs="accepted" disabled>✓ В друзьях</button>`;
    } else if (hasOutgoing) {
      friendBtn = `<button class="net-btn net-btn--pending add-friend-btn" type="button" data-dbid="${esc(dbId)}" data-fs="pending" disabled>⏳ Заявка</button>`;
    } else {
      friendBtn = `<button class="net-btn net-btn--primary add-friend-btn" type="button" data-dbid="${esc(dbId)}" data-fs="none">+ Добавить</button>`;
    }
  }
  const avatarHtml = (isPerson && item.avatar)
    ? `<div class="network-person-avatar has-photo"><img src="${esc(mediaUrl(item.avatar))}" alt=""></div>`
    : isUni
      ? `<div class="network-entity-icon network-entity-icon--uni" aria-hidden="true"><span data-mf-ico="grad" data-mf-ico-size="28"></span></div>`
      : isPerson
        ? `<div class="network-person-avatar">${initial}</div>`
        : `<div class="network-entity-icon network-entity-icon--co" aria-hidden="true"><span data-mf-ico="building" data-mf-ico-size="28"></span></div>`;
  const subtitle = item.subtitle || item.organization || item.city || '';
  const metaLine = item.meta || item.city || '';
  const badgeHtml = (item.badges && item.badges.length)
    ? `<div class="network-tile-badges">${item.badges.slice(0, 3).map(b => `
        <span class="network-tile-badge" title="${esc(b.hint || b.title || '')}">
          ${mfBadgeIconHtml(b, 18)}
          <span>${esc(b.title || '')}</span>
        </span>`).join('')}</div>`
    : '';
  const tagsHtml = (item.tags && item.tags.length)
    ? `<div class="network-tags">${item.tags.slice(0, 4).map(tag => `<span>#${esc(tag)}</span>`).join('')}</div>`
    : '';
  const descHtml = item.description
    ? `<p class="network-mentor-text">${esc(item.description)}</p>`
    : (subtitle && !badgeHtml ? `<p class="network-mentor-text network-mentor-text--muted">${esc(subtitle)}</p>` : '');
  const locHtml = metaLine && metaLine !== subtitle
    ? `<div class="network-location"><span data-mf-ico="pin" data-mf-ico-size="14"></span> ${esc(metaLine)}</div>`
    : (subtitle && !descHtml.includes(subtitle) ? `<div class="network-location"><span data-mf-ico="pin" data-mf-ico-size="14"></span> ${esc(subtitle)}</div>` : '');
  const isSparse = !item.description && !(item.tags && item.tags.length) && !badgeHtml;
  const decoHtml = isSparse
    ? `<div class="network-tile-deco" aria-hidden="true">
        <span class="network-tile-deco-line"></span>
        <span class="network-tile-deco-tag">${isPerson ? 'Mendflow member' : (isUni ? 'Academic partner' : 'Industry partner')}</span>
      </div>`
    : '';
  return `
    <article class="network-tile network-tile--${typeKey}">
      <div class="network-tile-glow" aria-hidden="true"></div>
      <div class="network-tile-accent" aria-hidden="true"></div>
      <div class="network-tile-shimmer" aria-hidden="true"></div>
      <span class="network-tile-type">${typeLabel}</span>
      <div class="network-tile-head">
        <div class="network-tile-av-wrap">${avatarHtml}</div>
        <div class="network-tile-title">
          <strong ${isPerson ? `class="network-person-name" data-network-id="${esc(item.id)}" title="Открыть профиль"` : ''}>${esc(item.title)}${item.is_verified ? ' <span class="net-verified">✓</span>' : ''}</strong>
          ${badgeHtml}
          ${!badgeHtml && subtitle && descHtml ? `<p class="network-tile-sub">${esc(subtitle)}</p>` : ''}
        </div>
      </div>
      ${locHtml}
      ${descHtml}
      ${tagsHtml}
      ${decoHtml}
      <div class="network-card-actions network-card-actions-wide">
        ${friendBtn}
        <button class="${buttonClass}" type="button" data-network-item-id="${esc(item.id)}">${esc(item.action)}</button>
      </div>
    </article>
  `;
}

function renderConnectResults() {
  const container = $('connectResults');
  if (!container) return;
  if (networkLoading && !networkLoaded) {
    container.innerHTML = netLoadingHtml(false);
    const countEl = $('netResultsCount');
    if (countEl) countEl.textContent = '…';
    return;
  }
  if (networkError) {
    container.innerHTML = netEmptyStateHtml({
      iconId: 'alarm',
      title: 'Не удалось загрузить',
      hint: networkError,
    });
    netAttachIcons(container);
    return;
  }
  netUpdateCatalogStats(networkItems);
  const countEl = $('netResultsCount');
  const query = String($('connectSearchInput')?.value || '').trim().toLowerCase();
  const activeFilter = document.querySelector('.network-chip.is-active')?.dataset.networkFilter || 'all';
  const items = networkItems.filter((item) => {
    const matchesFilter = activeFilter === 'all' || item.type === activeFilter;
    const haystack = `${item.title} ${item.subtitle} ${item.meta} ${(item.tags || []).join(' ')}`.toLowerCase();
    return matchesFilter && (!query || haystack.includes(query));
  });
  if (countEl) {
    const n = items.length;
    const word = n === 1 ? 'результат' : (n >= 2 && n <= 4 ? 'результата' : 'результатов');
    countEl.textContent = networkLoading ? '…' : `${n} ${word}`;
  }
  container.innerHTML = items.length
    ? items.map(renderNetworkCard).join('')
    : netEmptyStateHtml({
        iconId: 'search',
        title: 'Ничего не найдено',
        hint: query ? 'Попробуйте другой запрос или смените фильтр' : 'В каталоге пока нет записей по этому фильтру',
      });

  netAttachIcons(container);

  container.querySelectorAll('[data-network-item-id]').forEach((button) => {
    button.addEventListener('click', () => {
      const item = networkItems.find((entry) => entry.id === button.dataset.networkItemId);
      if (!item) return;
      if (item.type === 'people') {
        openUserProfile(item);
        return;
      }
      if (item.type === 'universities') {
        openUniversityPage(item.db_id);
        return;
      }
      if (item.type === 'companies') {
        openCompanyPage(item.db_id);
        return;
      }
      if ($('communityModalTitle')) $('communityModalTitle').textContent = item.title;
      if ($('communityModalDescription')) $('communityModalDescription').textContent = item.description;
      if ($('communityModalTags')) $('communityModalTags').innerHTML = (item.tags || []).map((tag) => `<span>#${esc(tag)}</span>`).join('');
      $('communityModal')?.classList.remove('is-hidden');
    });
  });

  container.querySelectorAll('.network-person-name').forEach((el) => {
    el.addEventListener('click', () => {
      const item = networkItems.find((entry) => entry.id === el.dataset.networkId);
      if (item) openUserProfile(item);
    });
  });
}

function attachConnectView() {
  const search = $('connectSearchInput');
  search?.addEventListener('input', renderConnectResults);
  netAttachIcons($('connectView'));

  document.querySelectorAll('[data-network-filter]').forEach((button) => {
    button.addEventListener('click', () => {
      document.querySelectorAll('[data-network-filter]').forEach((chip) => chip.classList.remove('is-active'));
      button.classList.add('is-active');
      renderConnectResults();
    });
  });

  renderConnectResults();
}

/* ══════ НОВЫЕ ПОСТЫ ══════════════════════════════════════════ */
var _pendingNewPosts = [];

window._showNewPosts = function() {
  if (!_pendingNewPosts.length) return;
  _pendingNewPosts.reverse().forEach(p => {
    if (!postsList.querySelector(`[data-post-id="${p.id}"]`)) {
      postsList.insertBefore(renderPost(p), postsList.firstChild);
      loadedFeedPosts.unshift(p);
    }
  });
  _pendingNewPosts = [];
  const banner = $('newPostsBanner');
  if (banner) banner.style.display = 'none';
  window.scrollTo({top: 0, behavior: 'smooth'});
};

async function pollFeed() {
  if (!currentUser || isLoading) return;
  try {
    const d = await api('/posts.php?page=1&limit=5');
    if (!d.posts?.length) return;
    const newPosts = d.posts.filter(p =>
      !postsList.querySelector(`[data-post-id="${p.id}"]`) &&
      !_pendingNewPosts.find(x => x.id === p.id)
    );
    if (newPosts.length) {
      _pendingNewPosts = [...newPosts, ..._pendingNewPosts];
      const banner = $('newPostsBanner');
      if (banner) {
        banner.style.display = 'block';
        banner.querySelector('button').textContent = `↑ ${_pendingNewPosts.length} новых публикаций`;
      }
    }
  } catch(e) {}
}

function notifTypeText(type) {
  switch (type) {
    case 'like': return 'лайкнул(а) ваш пост';
    case 'comment': return 'прокомментировал(а) ваш пост';
    case 'repost': return 'сделал(а) репост вашего поста';
    case 'friend_request': return 'отправил(а) заявку в друзья';
    case 'friend_accepted': return 'принял(а) вашу заявку в друзья';
    case 'feature_status': return 'обновил(а) статус идеи';
    case 'support_reply': return 'ответил(а) на ваше обращение';
    case 'new_device': return 'вход в аккаунт с нового устройства';
    case 'job_application': return 'новый отклик на вакансию';
    case 'job_status': return 'обновил(а) статус отклика';
    case 'task_assigned': return 'назначил(а) вас ответственным за задачу';
    case 'task_due_soon': return 'дедлайн задачи наступает завтра';
    case 'task_overdue': return 'задача просрочена';
    case 'task_commented': return 'прокомментировал(а) задачу, где вы участник';
    case 'task_status_changed': return 'изменил(а) статус задачи на «Готово»';
    case 'task_mentioned': return 'упомянул(а) вас в комментарии к задаче';
    case 'post_mentioned': return 'упомянул(а) вас в комментарии к публикации';
    default: return 'новое действие';
  }
}

function updateNotifBadge(count) {
  notifCount = Math.max(0, Number(count) || 0);
  const label = notifCount > 99 ? '99+' : String(notifCount);
  const badge = $('notifBadge');
  if (badge) {
    if (notifCount > 0) {
      badge.textContent = label;
      badge.classList.add('visible');
    } else {
      badge.classList.remove('visible');
    }
  }
  const mobileBadge = $('mobileInboxCount');
  if (mobileBadge) {
    mobileBadge.textContent = notifCount > 0 ? label : '';
    mobileBadge.classList.toggle('is-on', notifCount > 0);
  }
}

async function markNotificationRead(n) {
  if (!n?.key || n.is_read) return;
  try {
    await api('/notifications.php', {
      method: 'POST',
      body: JSON.stringify({ read_key: n.key }),
    });
    n.is_read = true;
    updateNotifBadge(Math.max(0, notifCount - 1));
  } catch (e) {}
}

async function openNotificationTarget(n) {
  if (!n) return;
  await markNotificationRead(n);
  $('inboxModal')?.classList.add('is-hidden');

  if (String(n.type).startsWith('club_')) {
    if (typeof openClubPage === 'function') openClubPage(n.club_id);
    return;
  }

  if (n.type === 'friend_request' || n.type === 'friend_accepted') {
    showView('clientProfileView');
    document.querySelector('[data-profile-tab="friends"]')?.click();
    return;
  }

  if (n.type === 'feature_status' && n.ref_id) {
    const pt = String(n.post_type || '');
    if (pt.startsWith('project_')) {
      const pid = parseInt(pt.replace('project_', ''), 10);
      if (pid && typeof prjOpenProject === 'function') {
        await prjOpenProject(pid);
        prjSwitchInnerTab('ideas');
        return;
      }
    }
    showView('ideasView');
    frLoadPlatformIdeas();
    return;
  }

  if (n.type === 'job_application') {
    showView('internshipsView');
    careerSwitchTab('company');
    careerLoadCompanyVacancies();
    careerLoadCompanyApps();
    return;
  }

  if (n.type === 'job_status') {
    showView('internshipsView');
    careerSwitchTab('my_apps');
    careerLoadMyApps();
    return;
  }

  if (n.type === 'new_device') {
    window.mfOpenSecuritySettings?.();
    return;
  }

  if (n.type === 'support_reply') {
    window.helpOpenTicket?.(n.ref_id);
    showView('helpView');
    return;
  }

  const TASK_NOTIF_TYPES = ['task_assigned', 'task_due_soon', 'task_overdue', 'task_commented', 'task_status_changed', 'task_mentioned'];
  if (TASK_NOTIF_TYPES.includes(n.type) && n.ref_id) {
    const pid = parseInt(String(n.post_type || '').replace('project_', ''), 10);
    if (pid && typeof prjOpenProject === 'function') {
      showView('projectsView');
      await prjOpenProject(pid);
      prjSwitchInnerTab('tasks');
      await prjLoadTasks();
      const task = typeof tasksFindById === 'function' ? tasksFindById(n.ref_id) : null;
      if (task && typeof tasksOpenDetail === 'function') await tasksOpenDetail(task);
    }
    return;
  }

  if (n.type === 'post_mentioned' && n.ref_id) {
    const pid = parseInt(String(n.post_type || '').replace('project_', ''), 10);
    if (pid && typeof prjOpenProject === 'function') {
      showView('projectsView');
      await prjOpenProject(pid);
      prjSwitchInnerTab('feed');
      await prjLoadFeed(true);
      const postEl = document.querySelector(`[data-prj-post-id="${n.ref_id}"]`);
      if (postEl) {
        postEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        postEl.querySelector('[data-comments-toggle]')?.click();
      }
    }
    return;
  }

  if (['like', 'comment', 'repost'].includes(n.type) && n.ref_id) {
    if (n.post_type === 'company') {
      if (n.company_id && typeof openCompanyPage === 'function') {
        openCompanyPage(n.company_id, { tab: 'posts' });
      } else if (typeof openComments === 'function') {
        openComments(n.ref_id, {
          author_name: `${n.first_name || ''} ${n.last_name || ''}`.trim() || 'Пользователь',
          avatar: n.avatar || null,
          content: n.post_preview || '',
          created_at: n.created_at || null,
          post_type: 'company',
        }, 'company');
      }
      return;
    }
    if (typeof openPostDetail === 'function') {
      openPostDetail(n.ref_id, {
        id: n.ref_id,
        content: n.post_preview || '',
        text: n.post_preview || '',
        first_name: n.first_name,
        last_name: n.last_name,
        avatar: n.avatar || null,
        created_at: n.created_at || null,
      }, { returnView: 'workspaceView' });
    }
    return;
  }

  if (n.from_user_id) {
    showView('publicProfileView');
    openUserProfile({
      db_id: n.from_user_id,
      title: `${n.first_name || ''} ${n.last_name || ''}`.trim() || 'Пользователь',
      avatar: n.avatar || null,
      is_verified: !!n.is_verified,
      subtitle: '',
      tags: [],
    });
  }
}

function notifIconId(type) {
  const map = {
    like: 'useful',
    comment: 'reply',
    repost: 'feed',
    friend_request: 'people',
    friend_accepted: 'check',
    feature_status: 'sparkles',
    support_reply: 'check',
    new_device: 'check',
    job_application: 'building',
    job_status: 'target',
    task_assigned: 'check',
    task_due_soon: 'alarm',
    task_overdue: 'alarm',
    task_commented: 'chat',
    task_status_changed: 'resolved',
    task_mentioned: 'people',
    post_mentioned: 'people',
  };
  return map[type] || 'memo';
}

function notifEmptyHtml(title, hint) {
  return `<div class="notif-empty-state">
    <div class="notif-empty-icon" aria-hidden="true"><span data-mf-ico="memo" data-mf-ico-size="32"></span></div>
    <p class="notif-empty-title">${esc(title)}</p>
    ${hint ? `<p class="notif-empty-hint">${esc(hint)}</p>` : ''}
  </div>`;
}

function renderNotifRow(n, { compact = false } = {}) {
  const row = document.createElement('div');
  row.className = 'notif-preview-row' + (n.is_read ? ' is-read' : '');
  row.dataset.notifKey = n.key || '';
  row.addEventListener('click', (ev) => {
    ev.stopPropagation();
    openNotificationTarget(n).then(() => {
      row.classList.add('is-read');
      pollNotifications();
    });
  });

  const typeText = notifTypeText(n.type);
  const preview = n.post_preview && !compact
    ? `<div class="notif-preview-quote">«${esc(String(n.post_preview).slice(0, 60))}${String(n.post_preview).length > 60 ? '…' : ''}»</div>`
    : '';

  if (String(n.type).startsWith('club_')) {
    const clubInit = (n.club_name || 'C')[0].toUpperCase();
    row.innerHTML = `
      <div class="notif-preview-accent" aria-hidden="true"></div>
      <div class="notif-preview-avatar notif-preview-avatar--club${n.club_logo ? ' has-photo' : ''}">
        ${n.club_logo ? `<img src="${esc(n.club_logo)}" alt="">` : esc(clubInit)}
      </div>
      <div class="notif-preview-body">
        <div class="notif-preview-text">${esc(n.message || '')}</div>
        <div class="notif-preview-time">${formatDate(n.created_at)}</div>
      </div>`;
    return row;
  }

  const taskTypes = ['task_due_soon', 'task_overdue', 'task_assigned', 'task_commented', 'task_status_changed', 'task_mentioned', 'feature_status', 'job_application', 'job_status'];
  if (taskTypes.includes(n.type)) {
    row.innerHTML = `
      <div class="notif-preview-accent" aria-hidden="true"></div>
      <div class="notif-preview-icon notif-preview-icon--${esc(n.type.replace(/_/g, '-'))}">
        <span data-mf-ico="${notifIconId(n.type)}" data-mf-ico-size="20"></span>
      </div>
      <div class="notif-preview-body">
        <div class="notif-preview-text">${esc(typeText)}</div>
        ${preview}
        <div class="notif-preview-time">${formatDate(n.created_at)}</div>
      </div>`;
    return row;
  }

  const init = ((n.first_name || '')[0] || (n.last_name || '')[0] || '?').toUpperCase();
  row.innerHTML = `
    <div class="notif-preview-accent" aria-hidden="true"></div>
    <div class="notif-preview-avatar${n.avatar ? ' has-photo' : ''}">
      ${n.avatar ? `<img src="${esc(n.avatar)}" alt="">` : esc(init)}
    </div>
    <div class="notif-preview-body">
      <div class="notif-preview-text">
        <strong>${esc(n.first_name || '')} ${esc(n.last_name || '')}</strong> ${typeText}
      </div>
      ${preview}
      <div class="notif-preview-time">${formatDate(n.created_at)}</div>
    </div>`;
  return row;
}

/* ═══════════════════════════════════════════════════════════
   SPRINT 2 — Feed / Social Layer (full replacement)
═══════════════════════════════════════════════════════════ */

var EMOJI_REACTIONS = (window.MF_EMOJI?.REACTION_IDS || ['joy','love','fire','rocket','idea','party','clap','wow']).map(id => ':' + id + ':');

/* ── Feed state additions ──────────────────────────────── */
// prjState already has: feedPage, feedHasMore, feedLoading, feedPosts
// Sprint 2 adds: feedFilter, feedObserver

/* ── Load Feed (with filter + infinite scroll) ─────────── */
async function prjLoadFeed(reset=false) {
  if (!prjState.currentProject) return;
  if (prjState.feedLoading) return;
  if (reset) {
    prjState.feedPage = 1;
    prjState.feedHasMore = true;
    prjState.feedPosts = [];
    const list = $('prjFeedList');
    if (list) list.innerHTML = '';
    $('prjFeedEnd')?.classList.add('is-hidden');
    $('prjFeedEmpty')?.classList.add('is-hidden');
    prjDetachFeedObserver();
  }
  if (!prjState.feedHasMore) return;

  prjState.feedLoading = true;
  $('prjFeedLoading')?.classList.remove('is-hidden');

  const p = prjState.currentProject;

  // Show/hide composer based on role
  const composer = $('prjFeedComposer');
  if (composer) {
    const canPost = p.my_role && p.my_role !== 'viewer';
    composer.style.display = canPost ? 'flex' : 'none';
    if (canPost && currentUser) {
      const av = $('prjComposerAv');
      if (av) av.textContent = prjInitials(currentUser.first_name, currentUser.last_name);
    }
  }

  try {
    const typeFilter = prjState.feedFilter || '';
    const params = new URLSearchParams({
      project_id: p.id,
      page: prjState.feedPage,
      limit: 10,
      ...(typeFilter && { type: typeFilter })
    });
    const d = await api('/project_posts.php?' + params);
    const posts = d.posts || [];

    if (posts.length < 10) {
      prjState.feedHasMore = false;
      if (prjState.feedPage > 1 || posts.length > 0) {
        $('prjFeedEnd')?.classList.remove('is-hidden');
      }
    }

    const list = $('prjFeedList');
    if (!posts.length && prjState.feedPage === 1) {
      $('prjFeedEmpty')?.classList.remove('is-hidden');
    } else {
      $('prjFeedEmpty')?.classList.add('is-hidden');
      posts.forEach(post => {
        const card = prjRenderFeedPost(post);
        list.appendChild(card);
      });
      prjState.feedPosts.push(...posts);
      prjState.feedPage++;
      prjAttachFeedObserver();
    }
  } catch(e) {
    const list = $('prjFeedList');
    if (list) list.innerHTML += `<div class="prj-empty" style="padding:24px">Ошибка загрузки: ${esc(e.message)}</div>`;
  } finally {
    prjState.feedLoading = false;
    $('prjFeedLoading')?.classList.add('is-hidden');
  }

  // Load activity sidebar
  prjLoadActivitySidebar();
}

/* ── Infinite scroll observer ───────────────────────────── */
function prjAttachFeedObserver() {
  prjDetachFeedObserver();
  if (!prjState.feedHasMore) return;
  const list = $('prjFeedList');
  if (!list) return;
  // Add sentinel
  let sentinel = list.querySelector('.prj-scroll-sentinel');
  if (!sentinel) {
    sentinel = document.createElement('div');
    sentinel.className = 'prj-scroll-sentinel';
    list.appendChild(sentinel);
  }
  prjState.feedObserver = new IntersectionObserver(entries => {
    if (entries[0].isIntersecting && !prjState.feedLoading && prjState.feedHasMore) {
      prjLoadFeed(false);
    }
  }, { rootMargin: '200px' });
  prjState.feedObserver.observe(sentinel);
}

function prjDetachFeedObserver() {
  if (prjState.feedObserver) {
    prjState.feedObserver.disconnect();
    prjState.feedObserver = null;
  }
}

function attachTypingToCommentInput(postId, inputEl) {
  if (!postId || !inputEl) return;
  const typingBarId = `typingBar-comment-${postId}`;
  let bar = document.getElementById(typingBarId);
  if (!bar) {
    bar = document.createElement('div');
    bar.id = typingBarId;
    bar.className = 'rt-typing-indicator';
    bar.style.display = 'none';
    const row = inputEl.closest('.prj-comment-input-row');
    row?.parentElement?.insertBefore(bar, row);
  }
  if (window.RT && typeof TypingUI === 'function') {
    window.RT.typing.watch('project_post_comment', postId, users => {
      new TypingUI(typingBarId).render(users);
    });
  }
  inputEl.addEventListener('input', () => {
    window.RT?.typing.onInput('project_post_comment', postId);
  });
  inputEl.addEventListener('blur', () => {
    window.RT?.typing._sendTyping('project_post_comment', postId, false);
  });
}

/* ── Render feed post (Sprint 2 — full version) ─────────── */
function prjFormatPostContent(post) {
  const c = post.content || '';
  let html = mfText(c);
  if (post.type === 'milestone' && /достигнута/i.test(c) && !c.includes('✅')) {
    html = mfIco('check', 16) + '&nbsp;' + html;
  }
  return html;
}

function prjRenderFeedPost(post, isNew=false) {
  const div = document.createElement('article');
  div.className = 'prj-post-card' + (isNew ? ' prj-post-new' : '');
  div.dataset.prjPostId = post.id;

  const init     = prjInitials(post.first_name, post.last_name);
  const emoji    = mfIco(POST_TYPE_ICO[post.type] || 'chat', 15);
  const typeLabel= POST_TYPE_LABELS[post.type] || post.type;
  const isOwn    = currentUser && String(post.author_id) === String(currentUser?.id);

  // Build reactions HTML from post.reactions if present
  const reactionsMap = post.reactions || {};
  const reactionsHtml = prjBuildReactionsHtml(post.id, reactionsMap, post.user_reaction);

  div.innerHTML = `
    <div class="prj-post-header">
      <div class="prj-post-av" ${prjAvatarAttrs(post.author_id, post.avatar, post.first_name, post.last_name)}>${esc(init)}</div>
      <div class="prj-post-author-info">
        <div class="prj-post-author-name">${esc(post.first_name)} ${esc(post.last_name)}
          ${post.author_role ? `<span style="font-size:11px;color:var(--text-muted,#9ca3af);font-weight:400;margin-left:4px">${esc(PERM_LABELS[post.author_role]||post.author_role)}</span>` : ''}
        </div>
        <div class="prj-post-meta">
          <span class="prj-post-type-pill prj-pill-${esc(post.type)}"><span class="prj-pill-ico">${emoji}</span>${esc(typeLabel)}</span>
          <span>${esc(post.time_ago)}</span>
        </div>
      </div>
      ${isOwn ? `<button class="ghost-button" style="font-size:12px;padding:4px 8px;color:var(--text-muted,#9ca3af)" data-delete-post="${post.id}">✕</button>` : (currentUser ? `<button class="mf-ctx-trigger" type="button" title="Ещё" style="font-size:16px;padding:4px 8px">⋮</button>` : '')}
    </div>
    ${post.title ? `<h3 class="prj-post-title">${esc(post.title)}</h3>` : ''}
    <p class="prj-post-content">${prjFormatPostContent(post)}</p>
    ${post.image_url ? `<img class="prj-post-image" src="${esc(post.image_url)}" alt="" loading="lazy">` : ''}
    <div class="prj-reactions-bar" data-reactions-bar="${post.id}">
      ${reactionsHtml}
      <div style="position:relative">
        <button class="prj-reaction-add-btn" data-emoji-trigger="${post.id}" title="Добавить реакцию">+</button>
      </div>
    </div>
    <div class="prj-post-actions">
      <button class="prj-post-action-btn ${post.user_liked ? 'liked' : ''}" data-like-btn data-post-id="${post.id}">
        <svg data-like-icon width="15" height="15" viewBox="0 0 24 24" fill="${post.user_liked ? '#7c3aed' : 'none'}" stroke="${post.user_liked ? '#7c3aed' : 'currentColor'}" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
        <span data-like-count>${post.likes_count||0}</span>
      </button>
      <button class="prj-post-action-btn" data-comments-toggle data-post-id="${post.id}">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
        <span data-comment-count>${post.comments_count||0}</span>
      </button>
      <button class="prj-post-action-btn" data-share-btn title="Отправить в чат">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
        В чат
      </button>
    </div>
    <div class="prj-post-comments-area is-hidden" data-comments-area>
      <div class="prj-comments-list" data-comments-list></div>
      <div class="prj-comment-input-row">
        <div class="prj-comment-av" ${prjAvatarAttrs(currentUser?.id, currentUser?.avatar || currentUser?.avatarUrl || currentUser?.logo, currentUser?.first_name, currentUser?.last_name)}>${currentUser ? esc(prjInitials(currentUser.first_name, currentUser.last_name)) : '?'}</div>
        <button type="button" class="mf-emoji-trigger-btn prj-comment-emoji-btn" title="Смайлики Mendflow" aria-label="Смайлики Mendflow">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>
        </button>
        <input class="prj-comment-input" type="text" placeholder="Напишите комментарий..." data-comment-input>
        <button class="prj-comment-send" data-comment-send>›</button>
      </div>
    </div>`;

  prjSetupAvatar(div.querySelector('.prj-post-av'), {
    userId: post.author_id,
    avatar: post.avatar,
    firstName: post.first_name,
    lastName: post.last_name,
  });
  prjSetupAvatar(div.querySelector('.prj-comment-av'), {
    userId: currentUser?.id,
    avatar: currentUser?.avatar || currentUser?.avatarUrl || currentUser?.logo,
    firstName: currentUser?.first_name,
    lastName: currentUser?.last_name,
  });

  const postAuthorName = `${post.first_name || ''} ${post.last_name || ''}`.trim();
  mfBindModerationTrigger(div.querySelector('.mf-ctx-trigger'), !isOwn && currentUser ? [
    { label: 'Пожаловаться', action: () => mfOpenReportModal({ target_type: 'project_post', target_id: +post.id, label: 'пост в проекте' }) },
    { label: 'Заблокировать', danger: true, action: () => mfBlockUser(+post.author_id, postAuthorName) },
  ] : []);

  /* — Like — */
  div.querySelector('[data-like-btn]').addEventListener('click', async function() {
    if (!currentUser) return;
    const wasLiked = this.classList.contains('liked');
    const setLiked = (liked, count) => {
      this.classList.toggle('liked', liked);
      const icon = this.querySelector('[data-like-icon]');
      if (icon) {
        icon.setAttribute('fill', liked ? '#7c3aed' : 'none');
        icon.setAttribute('stroke', liked ? '#7c3aed' : 'currentColor');
      }
      const cntEl = this.querySelector('[data-like-count]');
      if (cntEl && count != null) cntEl.textContent = count;
    };
    const curCount = parseInt(this.querySelector('[data-like-count]')?.textContent) || 0;
    // Optimistic
    setLiked(!wasLiked, curCount + (!wasLiked ? 1 : -1));
    try {
      const r = await api('/project_posts.php', {method:'POST', body:JSON.stringify({action:'like', post_id:post.id})});
      setLiked(r.liked, r.count);
    } catch(e) {
      // Revert
      setLiked(wasLiked, curCount);
    }
  });

  /* — Comments toggle — */
  div.querySelector('[data-comments-toggle]').addEventListener('click', async function() {
    const area = div.querySelector('[data-comments-area]');
    const isHidden = area.classList.toggle('is-hidden');
    if (!isHidden && !area.dataset.loaded) {
      area.dataset.loaded = '1';
      await prjLoadComments(post.id, div.querySelector('[data-comments-list]'));
    }
  });

  /* — Send comment — */
  const sendComment = () => prjSendComment(post.id, div);
  div.querySelector('[data-comment-send]').addEventListener('click', sendComment);
  const commentInput = div.querySelector('[data-comment-input]');
  const commentEmojiBtn = div.querySelector('.prj-comment-emoji-btn');
  if (commentEmojiBtn && commentInput && window.MF_EMOJI) {
    MF_EMOJI.attachTrigger(commentEmojiBtn, commentInput);
  }
  attachTypingToCommentInput(post.id, commentInput);
  prjInitMentionAutocomplete(commentInput);
  commentInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendComment(); }
  });

  /* — Emoji reactions — */
  div.querySelector(`[data-emoji-trigger="${post.id}"]`).addEventListener('click', function(e) {
    e.stopPropagation();
    prjToggleEmojiPicker(post.id, this, div);
  });

  /* — Delete — */
  div.querySelector(`[data-delete-post="${post.id}"]`)?.addEventListener('click', async function() {
    if (!confirm('Удалить публикацию?')) return;
    try {
      await api(`/project_posts.php?id=${post.id}`, {method:'DELETE'});
      div.style.opacity = '0';
      div.style.transition = 'opacity .2s';
      setTimeout(() => div.remove(), 200);
    } catch(e) { alert(e.message); }
  });

  /* — Share — */
  div.querySelector('[data-share-btn]').addEventListener('click', () => {
    openShareToChat({
      id: post.id,
      content: post.content,
      media_url: post.image_url || post.media_url || null,
      author_name: post.author_name || '',
      avatar: post.author_avatar || post.avatar || null,
      _prj: prjState.currentProject?.title || 'Проект',
    });
  });

  return div;
}
window.prjRenderFeedPost = prjRenderFeedPost;

/* ── Reactions HTML builder ─────────────────────────────── */
function prjReactionDisplay(emoji) {
  return window.MF_EMOJI ? MF_EMOJI.reactionHtml(emoji) : esc(emoji);
}

function prjBuildReactionsHtml(postId, reactionsMap, userReaction) {
  return Object.entries(reactionsMap)
    .filter(([, count]) => count > 0)
    .map(([emoji, count]) => `
      <button class="prj-reaction-btn ${userReaction===emoji?'active':''}" data-react-btn data-emoji="${esc(emoji)}" data-post-id="${postId}">
        ${prjReactionDisplay(emoji)} <span class="prj-reaction-count">${count}</span>
      </button>`
    ).join('');
}

/* ── Emoji picker ───────────────────────────────────────── */
function prjToggleEmojiPicker(postId, triggerEl, postCard) {
  if (!window.MF_EMOJI) return;
  MF_EMOJI.openPicker(triggerEl, null, {
    onSelect(_id, token) {
      prjToggleReaction(postId, token, postCard);
    },
  });
}

async function prjToggleReaction(postId, emoji, postCard) {
  if (!currentUser) return;
  const bar = postCard.querySelector(`[data-reactions-bar="${postId}"]`);
  try {
    const r = await api('/project_posts.php', {
      method: 'POST',
      body: JSON.stringify({action:'react', post_id:postId, emoji})
    });
    // Re-render reactions bar keeping + button
    if (bar) {
      // Remove old reaction buttons
      bar.querySelectorAll('[data-react-btn]').forEach(b => b.remove());
      const newHtml = prjBuildReactionsHtml(postId, r.reactions||{}, r.user_reaction);
      bar.insertAdjacentHTML('afterbegin', newHtml);
      // Animate
      bar.querySelectorAll('[data-react-btn]').forEach(b => {
        if (b.dataset.emoji === emoji) { b.classList.add('pop'); setTimeout(()=>b.classList.remove('pop'),200); }
      });
    }
  } catch(e) { /* silently fail — reactions are cosmetic */ }
}

/* ── Load comments ──────────────────────────────────────── */
async function prjLoadComments(postId, listEl) {
  listEl.innerHTML = '<div style="padding:8px 0;font-size:13px;color:var(--text-muted,#9ca3af)">Загрузка...</div>';
  try {
    const d = await api('/project_posts.php', {method:'POST', body:JSON.stringify({action:'get_comments', post_id:postId})});
    listEl.innerHTML = '';
    const comments = d.comments || [];
    if (!comments.length) {
      listEl.innerHTML = '<div style="padding:8px 0;font-size:13px;color:var(--text-muted,#9ca3af)">Пока нет комментариев</div>';
      return;
    }
    comments.forEach(c => listEl.appendChild(prjRenderComment(c)));
  } catch(e) { listEl.innerHTML = ''; }
}

/* ── Render comment ─────────────────────────────────────── */
function prjRenderComment(c, animate=false) {
  const div = document.createElement('div');
  div.className = 'prj-comment-item';
  if (animate) div.style.cssText = 'animation:prjPostIn .2s ease forwards';
  const init = prjInitials(c.first_name, c.last_name);
  const authorName = `${c.first_name || ''} ${c.last_name || ''}`.trim();
  const isOwn = currentUser && String(c.author_id) === String(currentUser.id);
  div.innerHTML = `
    <div class="prj-comment-av" ${prjAvatarAttrs(c.author_id, c.avatar, c.first_name, c.last_name)}>${esc(init)}</div>
    <div class="prj-comment-body" style="position:relative">
      ${!isOwn && currentUser ? `<button class="mf-ctx-trigger" type="button" title="Ещё" style="position:absolute;top:4px;right:4px;width:22px;height:22px;font-size:13px">⋮</button>` : ''}
      <div class="prj-comment-name">
        ${esc(c.first_name)} ${esc(c.last_name)}
        <span style="font-weight:400;color:var(--text-muted,#9ca3af);font-size:11px;margin-left:4px">${esc(c.time_ago||'только что')}</span>
      </div>
      <p class="prj-comment-text">${mfCommentText(c.content)}</p>
    </div>`;
  prjSetupAvatar(div.querySelector('.prj-comment-av'), {
    userId: c.author_id,
    avatar: c.avatar,
    firstName: c.first_name,
    lastName: c.last_name,
  });
  mfBindModerationTrigger(div.querySelector('.mf-ctx-trigger'), !isOwn && currentUser && c.id ? [
    { label: 'Пожаловаться', action: () => mfOpenReportModal({ target_type: 'project_post_comment', target_id: +c.id, label: 'комментарий в проекте' }) },
    { label: 'Заблокировать', danger: true, action: () => mfBlockUser(+c.author_id, authorName) },
  ] : []);
  return div;
}

function prjInitMentionAutocomplete(inputEl) {
  if (!inputEl || inputEl.dataset.mentionBound) return;
  inputEl.dataset.mentionBound = '1';
  let drop = null;
  let activeIdx = 0;
  let matches = [];

  const closeDrop = () => { drop?.remove(); drop = null; activeIdx = 0; matches = []; };

  const getMentionQuery = () => {
    const val = inputEl.value;
    const pos = inputEl.selectionStart ?? val.length;
    const before = val.slice(0, pos);
    const at = before.lastIndexOf('@');
    if (at === -1) return null;
    if (at > 0 && /\S/.test(before[at - 1])) return null;
    const query = before.slice(at + 1);
    if (/\s/.test(query)) return null;
    return { at, query, pos };
  };

  const pickMember = (m) => {
    const ctx = getMentionQuery();
    if (!ctx || !m) return;
    const name = '@' + [m.first_name, m.last_name].filter(Boolean).join(' ') + ' ';
    const val = inputEl.value;
    inputEl.value = val.slice(0, ctx.at) + name + val.slice(ctx.pos);
    const newPos = ctx.at + name.length;
    inputEl.setSelectionRange(newPos, newPos);
    closeDrop();
    inputEl.focus();
  };

  const renderDrop = () => {
    const ctx = getMentionQuery();
    if (!ctx) { closeDrop(); return; }
    const q = ctx.query.toLowerCase();
    matches = prjMentionMembers().filter(m => {
      const name = [m.first_name, m.last_name].filter(Boolean).join(' ').toLowerCase();
      return !q || name.includes(q) || String(m.first_name || '').toLowerCase().startsWith(q);
    }).slice(0, 6);
    if (!matches.length) { closeDrop(); return; }
    if (!drop) {
      drop = document.createElement('div');
      drop.className = 'prj-mention-drop';
      (inputEl.closest('.prj-comment-input-row') || inputEl.parentElement).appendChild(drop);
    }
    drop.innerHTML = matches.map((m, i) => {
      const name = [m.first_name, m.last_name].filter(Boolean).join(' ');
      return `<button type="button" class="prj-mention-opt${i === activeIdx ? ' is-active' : ''}" data-uid="${m.user_id}">${esc(name)}</button>`;
    }).join('');
    drop.querySelectorAll('.prj-mention-opt').forEach((btn, i) => {
      btn.addEventListener('mousedown', e => { e.preventDefault(); pickMember(matches[i]); });
    });
  };

  inputEl.addEventListener('input', () => { activeIdx = 0; renderDrop(); });
  inputEl.addEventListener('keydown', e => {
    if (!drop) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); activeIdx = (activeIdx + 1) % matches.length; renderDrop(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); activeIdx = (activeIdx - 1 + matches.length) % matches.length; renderDrop(); }
    else if (e.key === 'Enter' && matches.length) { e.preventDefault(); e.stopImmediatePropagation(); pickMember(matches[activeIdx]); }
    else if (e.key === 'Escape') closeDrop();
  });
  inputEl.addEventListener('blur', () => setTimeout(closeDrop, 150));
}

/* ── Send comment ───────────────────────────────────────── */
async function prjSendComment(postId, postEl) {
  if (!currentUser) { prjShowToast('Войдите чтобы комментировать'); return; }
  const input   = postEl.querySelector('[data-comment-input]');
  const listEl  = postEl.querySelector('[data-comments-list]');
  const countEl = postEl.querySelector('[data-comment-count]');
  const text    = input?.value.trim();
  if (!text || !input) return;
  input.value = '';
  input.disabled = true;

  // Optimistic render
  const optimistic = prjRenderComment({
    author_id:  currentUser.id,
    first_name: currentUser.first_name,
    last_name:  currentUser.last_name,
    content:    text,
    time_ago:   'только что'
  }, true);
  // Remove "no comments" placeholder
  const placeholder = listEl.querySelector('div');
  if (placeholder && placeholder.style.color) placeholder.remove();
  listEl.appendChild(optimistic);
  if (countEl) countEl.textContent = parseInt(countEl.textContent||0) + 1;

  try {
    const d = await api('/project_posts.php', {method:'POST', body:JSON.stringify({action:'comment', post_id:postId, content:text})});
    // Replace optimistic with real
    optimistic.remove();
    listEl.appendChild(prjRenderComment({...d.comment, time_ago:'только что'}));
  } catch(e) {
    optimistic.remove();
    prjShowToast('Ошибка отправки');
    input.value = text;
  } finally {
    input.disabled = false;
    input.focus();
  }
}

/* ── Activity sidebar ───────────────────────────────────── */
async function prjLoadActivitySidebar() {
  const p = prjState.currentProject;
  if (!p) return;
  const list = $('prjActivityList');
  if (!list) return;

  try {
    // Reuse project_posts for activity — last 8 events
    const d = await api(`/project_posts.php?project_id=${p.id}&page=1&limit=8`);
    const posts = d.posts || [];
    if (!posts.length) { list.innerHTML = '<div style="font-size:12px;color:var(--text-muted,#9ca3af);padding:8px 0">Нет активности</div>'; return; }
    list.innerHTML = '';
    posts.forEach(post => {
      const item = document.createElement('div');
      item.className = 'prj-activity-item';
      const dotClass = {milestone:'prj-activity-dot-task', release:'prj-activity-dot-join', hiring:'prj-activity-dot-member'}[post.type] || 'prj-activity-dot-post';
      const verb = {general:'опубликовал обновление', milestone:'достиг milestone', release:'выпустил релиз', hiring:'ищет в команду'}[post.type] || 'написал';
      item.innerHTML = `
        <div class="prj-activity-dot ${dotClass}"></div>
        <div>
          <div class="prj-activity-text"><strong>${esc(post.first_name)}</strong> ${verb}</div>
          ${post.title ? `<div class="prj-activity-text" style="color:var(--text-muted,#6b7280)">${esc(post.title.slice(0,40))}</div>` : ''}
          <div class="prj-activity-time">${esc(post.time_ago)}</div>
        </div>`;
      list.appendChild(item);
    });
  } catch(e) { list.innerHTML = ''; }
}

/* ── Publish post (Sprint 2) ────────────────────────────── */
async function prjPublishPost() {
  const input   = $('prjPostInput');
  const titleIn = $('prjPostTitleInput');
  const content = input?.value.trim();
  if (!content) { input?.focus(); return; }
  const p = prjState.currentProject;
  const btn = $('prjPostBtn');
  btn.disabled = true; btn.textContent = '...';

  // Optimistic — prepend immediately
  const optimisticPost = {
    id:            Date.now(),
    type:          prjState.activePostType,
    title:         titleIn?.value.trim() || null,
    content,
    image_url:     null,
    author_id:     currentUser?.id,
    first_name:    currentUser?.first_name || '',
    last_name:     currentUser?.last_name  || '',
    time_ago:      'только что',
    likes_count:   0,
    comments_count:0,
    user_liked:    false,
    reactions:     {},
  };
  const optimisticEl = prjRenderFeedPost(optimisticPost, true);
  optimisticEl.style.opacity = '0.7';
  const list = $('prjFeedList');
  list.insertBefore(optimisticEl, list.firstChild);
  $('prjFeedEmpty')?.classList.add('is-hidden');

  if (input)  input.value  = '';
  if (titleIn) titleIn.value = '';

  try {
    const d = await api('/project_posts.php', {method:'POST', body:JSON.stringify({
      action:     'create',
      project_id: p.id,
      type:       prjState.activePostType,
      title:      optimisticPost.title,
      content,
    })});
    // Replace optimistic with real
    optimisticEl.remove();
    if (d.post) {
      const realEl = prjRenderFeedPost({...d.post, time_ago:'только что'}, true);
      list.insertBefore(realEl, list.firstChild);
      // Push to local state
      prjState.feedPosts.unshift(d.post);
      // Update activity sidebar
      prjLoadActivitySidebar();
    }
  } catch(e) {
    optimisticEl.remove();
    prjShowToast(`Ошибка: ${e.message}`);
    if (input) input.value = content;
  } finally {
    btn.disabled = false; btn.textContent = 'Опубликовать';
  }
}

/* ── Toast helper ───────────────────────────────────────── */
function prjShowToast(msg) {
  let toast = document.querySelector('.prj-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'prj-toast';
    toast.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:#1e1e2e;color:#fff;padding:10px 20px;border-radius:12px;font-size:13px;font-weight:600;z-index:9999;transition:opacity .2s;pointer-events:none';
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.style.opacity = '1';
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.style.opacity = '0', 2500);
}

/* ── Attach feed filter buttons ─────────────────────────── */
function prjAttachFeedFilters() {
  document.querySelectorAll('.prj-feed-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.prj-feed-filter-btn').forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      prjState.feedFilter = btn.dataset.feedType || '';
      prjLoadFeed(true);
    });
  });
}



/* ── Tasks / Kanban ─────────────────────────────────────── */
var DEFAULT_KANBAN_COLS = [
  {key:'backlog',     label:'Backlog',     color:'#9ca3af', is_builtin:1},
  {key:'todo',        label:'To Do',       color:'#3b82f6', is_builtin:1},
  {key:'in_progress', label:'In Progress', color:'#f59e0b', is_builtin:1},
  {key:'review',      label:'Review',      color:'#8b5cf6', is_builtin:1},
  {key:'done',        label:'Done',        color:'#10b981', is_builtin:1},
];
var BUILTIN_KANBAN_KEYS = DEFAULT_KANBAN_COLS.map(c => c.key);
var STA_LABELS = Object.fromEntries(DEFAULT_KANBAN_COLS.map(c => [c.key, c.label]));
var PRI_LABELS = {low:'Низкий', medium:'Средний', high:'Высокий', urgent:'Срочно'};
var taskState = {openTaskId:null, filterPriority:'', filterAssignee:'', membersCache:[], timeLogs:[], timerInterval:null, kanbanColumns:[]};
var TASK_TIMER_KEY = 'mf_task_timer';

function prjGetKanbanCols() {
  return (taskState.kanbanColumns && taskState.kanbanColumns.length)
    ? taskState.kanbanColumns : DEFAULT_KANBAN_COLS;
}
function prjSyncStaLabels() {
  STA_LABELS = {};
  prjGetKanbanCols().forEach(c => { STA_LABELS[c.key] = c.label; });
}
function tasksApplyKanbanColumns(cols) {
  taskState.kanbanColumns = (cols && cols.length) ? cols : DEFAULT_KANBAN_COLS.slice();
  prjSyncStaLabels();
  tasksPopulateStatusSelects();
}
function tasksPopulateStatusSelects() {
  const cols = prjGetKanbanCols();
  ['prjTaskStatus', 'prjTdStatus'].forEach(id => {
    const sel = $(id);
    if (!sel) return;
    const cur = sel.value || '';
    sel.innerHTML = cols.map(c => `<option value="${esc(c.key)}">${esc(c.label)}</option>`).join('');
    if (cur && cols.some(c => c.key === cur)) sel.value = cur;
    else if (cols.length) sel.value = cols[0].key;
  });
}
function tasksMergeColumnsPayload(columns) {
  const merged = {};
  prjGetKanbanCols().forEach(c => { merged[c.key] = []; });
  Object.entries(columns || {}).forEach(([key, tasks]) => {
    if (Array.isArray(merged[key])) merged[key] = tasks;
    else if (Array.isArray(tasks) && tasks.length) {
      const fb = Object.keys(merged)[0] || 'backlog';
      merged[fb] = (merged[fb] || []).concat(tasks);
    }
  });
  return merged;
}

async function prjAddKanbanColumn(label) {
  const p = prjState.currentProject;
  if (!p) return;
  const trimmed = (label || '').trim();
  if (!trimmed) {
    prjShowKanbanAddForm(true);
    return;
  }
  const submitBtn = document.querySelector('[data-kanban-add-submit]');
  if (submitBtn) submitBtn.disabled = true;
  try {
    const d = await api('/projects.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'kanban_column_add', project_id: p.id, label: trimmed }),
    });
    if (!d.column) throw new Error('Сервер не вернул столбец');
    taskState.kanbanColumns = [...prjGetKanbanCols(), d.column];
    prjSyncStaLabels();
    tasksPopulateStatusSelects();
    if (!prjState.tasks[d.column.key]) prjState.tasks[d.column.key] = [];
    prjShowKanbanAddForm(false);
    prjRenderKanban();
    prjShowToast('Столбец «' + d.column.label + '» добавлен');
  } catch (e) {
    prjShowToast(e.message || 'Не удалось добавить столбец');
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
}

function prjMountKanbanAddColumn(kanban, isMember) {
  if (!isMember || !kanban) return;
  const wrap = document.createElement('div');
  wrap.className = 'prj-kol-add-wrap';
  wrap.innerHTML = `
    <button type="button" class="prj-kol-add-col" data-kanban-add-btn title="Добавить столбец" aria-label="Добавить столбец">+</button>
    <div class="prj-kol-add-form is-hidden" data-kanban-add-form>
      <input type="text" class="prj-kol-add-input" data-kanban-add-input placeholder="Название столбца" maxlength="120" autocomplete="off">
      <button type="button" class="primary-button prj-kol-add-submit" data-kanban-add-submit>Добавить</button>
      <button type="button" class="ghost-button prj-kol-add-cancel" data-kanban-add-cancel>Отмена</button>
    </div>`;
  const btn = wrap.querySelector('[data-kanban-add-btn]');
  const form = wrap.querySelector('[data-kanban-add-form]');
  const input = wrap.querySelector('[data-kanban-add-input]');
  const showForm = (on) => {
    form?.classList.toggle('is-hidden', !on);
    btn?.classList.toggle('is-hidden', on);
    if (on) input?.focus();
    else if (input) input.value = '';
  };
  btn?.addEventListener('click', () => showForm(true));
  wrap.querySelector('[data-kanban-add-cancel]')?.addEventListener('click', () => showForm(false));
  wrap.querySelector('[data-kanban-add-submit]')?.addEventListener('click', () => {
    prjAddKanbanColumn(input?.value || '');
  });
  input?.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); prjAddKanbanColumn(input.value); }
    if (e.key === 'Escape') showForm(false);
  });
  kanban.appendChild(wrap);
}

function prjShowKanbanAddForm(show) {
  const wrap = document.querySelector('.prj-kol-add-wrap');
  if (!wrap) return;
  const form = wrap.querySelector('[data-kanban-add-form]');
  const btn = wrap.querySelector('[data-kanban-add-btn]');
  const input = wrap.querySelector('[data-kanban-add-input]');
  form?.classList.toggle('is-hidden', !show);
  btn?.classList.toggle('is-hidden', show);
  if (show) input?.focus();
  else if (input) input.value = '';
}

async function prjDeleteKanbanColumn(colKey, label) {
  const cols = prjGetKanbanCols();
  if (cols.length <= 1) {
    prjShowToast('Нельзя удалить последний столбец');
    return;
  }
  const fallback = cols.find(c => c.key !== colKey);
  const fbLabel = fallback ? fallback.label : 'первый столбец';
  if (!confirm(`Удалить столбец «${label}»?\nЗадачи будут перенесены в «${fbLabel}».`)) return;
  const p = prjState.currentProject;
  if (!p) return;
  try {
    await api('/projects.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'kanban_column_delete', project_id: p.id, col_key: colKey }),
    });
    taskState.kanbanColumns = prjGetKanbanCols().filter(c => c.key !== colKey);
    prjSyncStaLabels();
    tasksPopulateStatusSelects();
    await prjLoadTasks();
    prjShowToast('Столбец удалён');
  } catch (e) {
    prjShowToast(e.message || 'Не удалось удалить столбец');
  }
}

async function prjReorderKanbanColumns(fromKey, toKey) {
  if (!fromKey || !toKey || fromKey === toKey) return;
  const p = prjState.currentProject;
  if (!p) return;
  const cols = prjGetKanbanCols().slice();
  const fromIdx = cols.findIndex(c => c.key === fromKey);
  const toIdx = cols.findIndex(c => c.key === toKey);
  if (fromIdx < 0 || toIdx < 0) return;
  const [moved] = cols.splice(fromIdx, 1);
  cols.splice(toIdx, 0, moved);
  taskState.kanbanColumns = cols;
  prjRenderKanban();
  try {
    const d = await api('/projects.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'kanban_column_reorder', project_id: p.id, order: cols.map(c => c.key) }),
    });
    if (d.kanban_columns) tasksApplyKanbanColumns(d.kanban_columns);
  } catch (e) {
    prjShowToast(e.message || 'Не удалось сохранить порядок');
    await prjLoadTasks();
  }
}

async function tasksEnsureLoaded(force) {
  if (!prjState.currentProject) return;
  const pid = prjState.currentProject.id;
  const hasTasks = Object.values(prjState.tasks || {}).some(arr => arr.length);
  if (!force && prjState._loadedTasksFor === pid && hasTasks) return;
  const d = await api(`/project_tasks.php?project_id=${pid}`);
  tasksApplyKanbanColumns(d.kanban_columns);
  prjState.tasks = tasksMergeColumnsPayload(d.columns);
  prjState._loadedTasksFor = pid;
}

async function prjEnsureWorkspaceData(force) {
  if (!prjState.currentProject) return;
  const pid = prjState.currentProject.id;
  await Promise.all([
    tasksEnsureLoaded(force),
    tasksLoadMembers(pid, force),
    roadmapEnsureLoaded(force),
  ]);
}

async function prjLoadTasks() {
  if (!prjState.currentProject) return;
  const p = prjState.currentProject;
  const kanban = $('prjKanban');
  kanban.innerHTML = '<div class="prj-loading">Загрузка задач...</div>';
  const isMember = p.my_role && p.my_role !== 'viewer';
  $('prjAddTaskBtn')?.classList.toggle('is-hidden', !isMember);
  await Promise.all([
    tasksLoadMembers(p.id).catch(() => []),
    roadmapEnsureLoaded(),
  ]);
  try {
    const d = await api(`/project_tasks.php?project_id=${p.id}`);
    tasksApplyKanbanColumns(d.kanban_columns);
    prjState.tasks = tasksMergeColumnsPayload(d.columns);
    prjState._loadedTasksFor = p.id;
    if (isMember) {
      api(`/project_tasks.php?action=check_due_dates&project_id=${p.id}`).catch(() => {});
    }
    tasksUpdateProgress();
    prjRenderKanban();
  } catch(e) {
    kanban.innerHTML = `<div class="prj-empty">Ошибка: ${esc(e.message)}</div>`;
  }
}

async function tasksLoadMembers(projectId, force) {
  if (!projectId) return [];
  if (!force && prjState._loadedMembersFor === projectId && taskState.membersCache.length) {
    tasksPopulateAssigneeSelects();
    return taskState.membersCache;
  }
  const d = await api(`/projects.php?action=members&id=${projectId}`);
  taskState.membersCache = d.members || [];
  prjState._loadedMembersFor = projectId;
  tasksPopulateAssigneeSelects();
  return taskState.membersCache;
}

function tasksPopulateAssigneeSelects() {
  ['prjFilterAssignee', 'prjTaskAssignee', 'prjTdAssignee'].forEach(id => {
    const sel = $(id);
    if (!sel) return;
    const label = id === 'prjFilterAssignee' ? 'Все участники' : 'Не назначен';
    const current = sel.value || '';
    sel.innerHTML = `<option value="">${label}</option>`;
    taskState.membersCache.forEach(m => {
      const o = document.createElement('option');
      o.value = m.user_id;
      o.textContent = `${m.first_name} ${m.last_name}`.trim();
      sel.appendChild(o);
    });
    sel.value = current;
  });
}

function tasksUpdateProgress() {
  const all = Object.values(prjState.tasks || {}).flat();
  const done = (prjState.tasks?.done || []).length;
  const total = all.length;
  const pct = total > 0 ? Math.round(done / total * 100) : 0;
  const wrap = $('prjTasksProgress');
  if (!wrap) return;
  wrap.style.display = total > 0 ? 'flex' : 'none';
  if ($('prjTasksProgressFill')) $('prjTasksProgressFill').style.width = pct + '%';
  if ($('prjTasksProgressLabel')) $('prjTasksProgressLabel').textContent = `${done}/${total} (${pct}%)`;
}

function tasksFiltered(colKey) {
  return (prjState.tasks[colKey] || []).filter(t => {
    if (taskState.filterPriority && t.priority !== taskState.filterPriority) return false;
    if (taskState.filterAssignee && String(t.assignee_id || '') !== String(taskState.filterAssignee)) return false;
    return true;
  });
}

function prjRenderKanban() {
  const kanban = $('prjKanban');
  kanban.innerHTML = '';
  const isMember = prjState.currentProject?.my_role && prjState.currentProject.my_role !== 'viewer';
  const cols = prjGetKanbanCols();
  $('prjKanbanHint')?.classList.toggle('is-hidden', !isMember);
  cols.forEach(col => {
    const tasks = tasksFiltered(col.key);
    const total = (prjState.tasks[col.key] || []).length;
    const colEl = document.createElement('div');
    colEl.className = 'prj-kol';
    colEl.dataset.colKey = col.key;
    const titleClass = BUILTIN_KANBAN_KEYS.includes(col.key)
      ? `prj-kol-title prj-kol-title-${col.key}`
      : 'prj-kol-title';
    const titleStyle = col.color ? ` style="color:${esc(col.color)}"` : '';
    const canDeleteCol = isMember && cols.length > 1;
    const delBtn = canDeleteCol
      ? `<button type="button" class="prj-kol-del" title="Удалить столбец" data-del-col="${esc(col.key)}" data-del-label="${esc(col.label)}">×</button>`
      : '';
    const dragHandle = isMember
      ? `<span class="prj-kol-drag" draggable="true" title="Перетащите для смены порядка" data-drag-col="${esc(col.key)}">⋮⋮</span>`
      : '';
    colEl.innerHTML = `
      <div class="prj-kol-head">
        ${dragHandle}
        <span class="${titleClass}"${titleStyle}>${esc(col.label)}</span>
        <div class="prj-kol-head-actions">
          <span class="prj-kol-count">${total}</span>
          ${delBtn}
        </div>
      </div>`;
    colEl.querySelector('[data-del-col]')?.addEventListener('click', e => {
      e.stopPropagation();
      prjDeleteKanbanColumn(e.currentTarget.dataset.delCol, e.currentTarget.dataset.delLabel);
    });
    const dragEl = colEl.querySelector('[data-drag-col]');
    if (dragEl) {
      dragEl.addEventListener('dragstart', e => {
        e.dataTransfer.setData('drag_type', 'column');
        e.dataTransfer.setData('col_key', col.key);
        e.dataTransfer.effectAllowed = 'move';
        colEl.classList.add('prj-kol-col-dragging');
      });
      dragEl.addEventListener('dragend', () => {
        colEl.classList.remove('prj-kol-col-dragging');
        document.querySelectorAll('.prj-kol-col-over').forEach(el => el.classList.remove('prj-kol-col-over'));
      });
    }
    if (tasks.length === 0) {
      const dz = document.createElement('div');
      dz.className = 'prj-kol-dropzone';
      dz.textContent = 'Перетащи сюда';
      colEl.appendChild(dz);
    } else {
      tasks.forEach(t => colEl.appendChild(prjRenderTaskCard(t, isMember)));
    }
    if (isMember) {
      const btn = document.createElement('button');
      btn.className = 'prj-kol-add';
      btn.textContent = '+ Задача';
      btn.addEventListener('click', () => {
        prjOpenCreateTaskModal({ status: col.key });
      });
      colEl.appendChild(btn);
    }
    colEl.addEventListener('dragover', e => {
      e.preventDefault();
      colEl.classList.add('prj-kol-over');
      if (isMember) colEl.classList.add('prj-kol-col-over');
      colEl.querySelector('.prj-kol-dropzone')?.classList.add('hot');
    });
    colEl.addEventListener('dragleave', e => {
      if (!colEl.contains(e.relatedTarget)) {
        colEl.classList.remove('prj-kol-over', 'prj-kol-col-over');
        colEl.querySelector('.prj-kol-dropzone')?.classList.remove('hot');
      }
    });
    colEl.addEventListener('drop', async e => {
      e.preventDefault();
      colEl.classList.remove('prj-kol-over', 'prj-kol-col-over');
      colEl.querySelector('.prj-kol-dropzone')?.classList.remove('hot');
      const dragType = e.dataTransfer.getData('drag_type');
      if (dragType === 'column') {
        const fromKey = e.dataTransfer.getData('col_key');
        if (fromKey && fromKey !== col.key) await prjReorderKanbanColumns(fromKey, col.key);
        return;
      }
      if (dragType && dragType !== 'task') return;
      const taskId = parseInt(e.dataTransfer.getData('task_id'), 10);
      const fromCol = e.dataTransfer.getData('from_col');
      if (!taskId || fromCol === col.key) return;
      await tasksMoveCard(taskId, fromCol, col.key);
    });
    kanban.appendChild(colEl);
  });
  prjMountKanbanAddColumn(kanban, isMember);
  prjRenderDepsLegend();
  prjBindKanbanDepRedraw();
  requestAnimationFrame(() => requestAnimationFrame(() => prjDrawKanbanDeps()));
}

function prjRenderDepsLegend() {
  const wrap = $('prjKanbanWrap');
  if (!wrap) return;
  let legend = $('prjDepsLegend');
  if (!legend) {
    legend = document.createElement('div');
    legend.id = 'prjDepsLegend';
    legend.className = 'prj-deps-legend';
    wrap.insertAdjacentElement('afterend', legend);
  }
  const hasDeps = tasksGetAllFlat().some(t => tasksParseDependsOn(t).length);
  if (!hasDeps) {
    legend.style.display = 'none';
    return;
  }
  legend.style.display = 'flex';
  legend.innerHTML = [
    ['is-satisfied', 'Зависимость выполнена'],
    ['is-active', 'В работе'],
    ['is-blocked', 'Блокирует задачу'],
    ['is-pending', 'Ожидает'],
  ].map(([cls, label]) =>
    `<span class="prj-deps-legend-item"><span class="prj-deps-legend-dot ${cls}"></span>${label}</span>`
  ).join('');
}

async function tasksMoveCard(taskId, fromCol, toCol) {
  let task;
  prjState.tasks[fromCol] = (prjState.tasks[fromCol] || []).filter(t => {
    if (String(t.id) === String(taskId)) { task = t; return false; }
    return true;
  });
  if (task) {
    task.status = toCol;
    prjState.tasks[toCol] = [...(prjState.tasks[toCol] || []), task];
  }
  tasksUpdateProgress();
  prjRenderKanban();
  try {
    await api('/project_tasks.php', {method:'POST', body:JSON.stringify({
      action:'move', task_id:taskId, status:toCol, position:(prjState.tasks[toCol] || []).length
    })});
  } catch(e) {
    prjShowToast('Ошибка перемещения');
    prjLoadTasks();
  }
}

function prjRenderTaskCard(t, draggable=false, isNew=false) {
  const div = document.createElement('article');
  div.className = 'prj-task-card' + (isNew ? ' prj-task-new' : '');
  div.dataset.taskId = t.id;
  if (draggable) {
    div.draggable = true;
    div.addEventListener('dragstart', e => {
      e.dataTransfer.setData('drag_type', 'task');
      e.dataTransfer.setData('task_id', String(t.id));
      e.dataTransfer.setData('from_col', t.status);
      e.dataTransfer.effectAllowed = 'move';
      requestAnimationFrame(() => div.classList.add('prj-task-dragging'));
    });
    div.addEventListener('dragend', () => div.classList.remove('prj-task-dragging'));
    tasksAttachTouch(div, t);
  }
  const today = new Date().toISOString().slice(0,10);
  const overdue = t.due_date && t.due_date < today && t.status !== 'done';
  const dueHtml = t.due_date
    ? `<span class="prj-task-due${overdue ? ' prj-task-due-over' : ''}" style="font-size:11px">${mfIco('calendar',13)} ${t.due_date}</span>`
    : '';
  const avHtml = (t.assignee_id && t.assignee_first)
    ? `<div class="prj-task-av" ${prjAvatarAttrs(t.assignee_id, t.assignee_avatar, t.assignee_first, t.assignee_last)} title="${esc(t.assignee_first)} ${esc(t.assignee_last || '')}">${esc(prjInitials(t.assignee_first, t.assignee_last))}</div>`
    : '';
  const descHtml = t.description ? `<p class="prj-task-desc-prev">${esc(t.description)}</p>` : '';
  const clItems = tasksParseChecklist(t);
  const clProg = tasksChecklistProgress(clItems);
  const checklistHtml = clProg
    ? `<span class="prj-task-checklist-progress" title="Чек-лист">${clProg.done}/${clProg.total}</span>`
    : '';
  const blocked = tasksIsBlocked(t);
  const blockHtml = blocked
    ? `<span class="prj-task-blocked" title="Заблокировано: ${esc(tasksBlockerTitles(t))}">⛓</span>`
    : '';
  const attCount = Number(t.attachment_count || 0);
  const attHtml = attCount ? `<span class="prj-task-checklist-progress" title="Файлы">📎${attCount}</span>` : '';
  div.innerHTML = `
    <p class="prj-task-title">${esc(t.title)}${blockHtml ? ' ' + blockHtml : ''}</p>
    ${descHtml}
    <div class="prj-task-footer">
      <div class="prj-task-footer-l">
        <span class="prj-task-priority prj-priority-${esc(t.priority)}">${esc(PRI_LABELS[t.priority] || t.priority)}</span>
        ${checklistHtml}${attHtml}
      </div>
      <div class="prj-task-footer-r">${dueHtml}${avHtml}</div>
    </div>`;
  div.addEventListener('click', () => tasksOpenDetail(t));
  prjSetupAvatar(div.querySelector('.prj-task-av'), {
    userId: t.assignee_id,
    avatar: t.assignee_avatar,
    firstName: t.assignee_first,
    lastName: t.assignee_last,
  });
  return div;
}

function tasksAttachTouch(div, task) {
  let sx, sy, clone, moved = false;
  div.addEventListener('touchstart', e => {
    const tc = e.touches[0];
    sx = tc.clientX; sy = tc.clientY; moved = false;
  }, {passive:true});
  div.addEventListener('touchmove', e => {
    const tc = e.touches[0];
    if (!moved && (Math.abs(tc.clientX - sx) > 8 || Math.abs(tc.clientY - sy) > 8)) {
      moved = true;
      e.preventDefault();
      clone = div.cloneNode(true);
      clone.style.cssText = `position:fixed;z-index:9999;width:${div.offsetWidth}px;opacity:.85;pointer-events:none;transform:rotate(2deg);box-shadow:0 8px 24px rgba(124,58,237,.25)`;
      document.body.appendChild(clone);
      div.classList.add('prj-task-dragging');
    }
    if (!moved || !clone) return;
    e.preventDefault();
    clone.style.left = (tc.clientX - div.offsetWidth / 2) + 'px';
    clone.style.top = (tc.clientY - 30) + 'px';
    document.querySelectorAll('.prj-kol').forEach(c => {
      const r = c.getBoundingClientRect();
      c.classList.toggle('prj-kol-over', tc.clientX >= r.left && tc.clientX <= r.right && tc.clientY >= r.top && tc.clientY <= r.bottom);
    });
  }, {passive:false});
  div.addEventListener('touchend', async e => {
    clone?.remove(); clone = null;
    div.classList.remove('prj-task-dragging');
    document.querySelectorAll('.prj-kol').forEach(c => c.classList.remove('prj-kol-over'));
    if (!moved) return;
    const tc = e.changedTouches[0];
    const target = [...document.querySelectorAll('.prj-kol')].find(c => {
      const r = c.getBoundingClientRect();
      return tc.clientX >= r.left && tc.clientX <= r.right && tc.clientY >= r.top && tc.clientY <= r.bottom;
    });
    if (target?.dataset.colKey && target.dataset.colKey !== task.status) await tasksMoveCard(task.id, task.status, target.dataset.colKey);
  });
}

function tasksNormalizeDueDate(value) {
  if (!value) return '';
  return String(value).slice(0, 10);
}

function tasksParseChecklist(task) {
  const raw = task?.checklist;
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try { return JSON.parse(raw); } catch (_) { return []; }
}

function tasksChecklistProgress(items) {
  if (!items?.length) return null;
  const done = items.filter(i => i.done).length;
  return { done, total: items.length };
}

function tasksUpdateTaskChecklist(taskId, checklist) {
  for (const col of Object.keys(prjState.tasks || {})) {
    const idx = (prjState.tasks[col] || []).findIndex(t => String(t.id) === String(taskId));
    if (idx !== -1) {
      prjState.tasks[col][idx].checklist = checklist;
      return;
    }
  }
}

function tasksRenderChecklistProgressEl(el, items) {
  if (!el) return;
  const prog = tasksChecklistProgress(items);
  el.textContent = prog ? `${prog.done}/${prog.total}` : '';
  el.style.display = prog ? '' : 'none';
}

function tasksRenderChecklist(taskId, items, isMember) {
  const list = $('prjTdChecklistList');
  const addWrap = $('prjTdChecklistAdd');
  if (!list) return;
  tasksRenderChecklistProgressEl($('prjTdChecklistProgress'), items);
  list.innerHTML = '';
  if (!items.length) {
    list.innerHTML = '<li class="prj-checklist-empty">Пока нет пунктов — добавьте первый</li>';
  } else {
    items.forEach(item => {
      const li = document.createElement('li');
      li.className = 'prj-checklist-item' + (item.done ? ' is-done' : '');
      li.dataset.itemId = item.id;
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.className = 'prj-checklist-cb';
      cb.checked = !!item.done;
      cb.disabled = !isMember;
      cb.addEventListener('change', () => tasksToggleChecklistItem(taskId, item.id, cb.checked));
      const text = document.createElement('span');
      text.className = 'prj-checklist-text';
      text.textContent = item.text || '';
      li.appendChild(cb);
      li.appendChild(text);
      if (isMember) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'prj-checklist-del';
        del.setAttribute('aria-label', 'Удалить пункт');
        del.textContent = '×';
        del.addEventListener('click', () => tasksDeleteChecklistItem(taskId, item.id));
        li.appendChild(del);
      }
      list.appendChild(li);
    });
  }
  if (addWrap) addWrap.classList.toggle('is-hidden', !isMember);
}

async function tasksAddChecklistItem() {
  const taskId = taskState.openTaskId;
  const input = $('prjTdChecklistInput');
  const text = input?.value.trim();
  if (!taskId || !text) return;
  const btn = $('prjTdChecklistAddBtn');
  if (btn) btn.disabled = true;
  try {
    const d = await api('/project_tasks.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'checklist_add', task_id: taskId, text }),
    });
    const items = d.checklist || [];
    tasksUpdateTaskChecklist(taskId, items);
    tasksRenderChecklist(taskId, items, true);
    prjRenderKanban();
    if (input) input.value = '';
  } catch (e) {
    prjShowToast(e.message || 'Не удалось добавить пункт');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function tasksToggleChecklistItem(taskId, itemId, done) {
  try {
    const d = await api('/project_tasks.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'checklist_toggle', task_id: taskId, item_id: itemId, done }),
    });
    const items = d.checklist || [];
    tasksUpdateTaskChecklist(taskId, items);
    tasksRenderChecklist(taskId, items, !!(prjState.currentProject?.my_role && prjState.currentProject.my_role !== 'viewer'));
    prjRenderKanban();
  } catch (e) {
    prjShowToast(e.message || 'Ошибка');
    const full = tasksFindById(taskId);
    tasksRenderChecklist(taskId, tasksParseChecklist(full), true);
  }
}

async function tasksDeleteChecklistItem(taskId, itemId) {
  try {
    const d = await api('/project_tasks.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'checklist_delete', task_id: taskId, item_id: itemId }),
    });
    const items = d.checklist || [];
    tasksUpdateTaskChecklist(taskId, items);
    tasksRenderChecklist(taskId, items, true);
    prjRenderKanban();
  } catch (e) {
    prjShowToast(e.message || 'Не удалось удалить');
  }
}

function tasksGetAllFlat() {
  const out = [];
  Object.values(prjState.tasks || {}).forEach(col => (col || []).forEach(t => out.push(t)));
  return out;
}

function tasksParseDependsOn(task) {
  const raw = task?.depends_on;
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map(id => Number(id)).filter(n => n > 0);
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(id => Number(id)).filter(n => n > 0) : [];
  } catch (_) { return []; }
}

function tasksUpdateTaskField(taskId, patch) {
  for (const col of Object.keys(prjState.tasks || {})) {
    const idx = (prjState.tasks[col] || []).findIndex(t => String(t.id) === String(taskId));
    if (idx !== -1) Object.assign(prjState.tasks[col][idx], patch);
  }
}

function tasksComputeBlocks(taskId) {
  return tasksGetAllFlat().filter(t => tasksParseDependsOn(t).includes(Number(taskId)));
}

function tasksIsBlocked(task) {
  if (!task || task.status === 'done') return false;
  const deps = tasksParseDependsOn(task);
  if (!deps.length) return false;
  const map = new Map(tasksGetAllFlat().map(t => [Number(t.id), t]));
  return deps.some(id => {
    const dep = map.get(Number(id));
    return dep && dep.status !== 'done';
  });
}

function tasksBlockerTitles(task) {
  const deps = tasksParseDependsOn(task);
  const map = new Map(tasksGetAllFlat().map(t => [Number(t.id), t]));
  return deps
    .map(id => map.get(Number(id)))
    .filter(d => d && d.status !== 'done')
    .map(d => d.title || 'Задача')
    .join(', ');
}

var PRJ_DEP_STROKES = {
  satisfied: '#10b981',
  active: '#f59e0b',
  blocked: '#ef4444',
  pending: '#a78bfa',
};

function prjDepLineMeta(depTask, targetTask) {
  if (!depTask) return { color: PRJ_DEP_STROKES.pending, cls: 'is-pending' };
  if (depTask.status === 'done') return { color: PRJ_DEP_STROKES.satisfied, cls: 'is-satisfied' };
  if (targetTask && tasksIsBlocked(targetTask)) return { color: PRJ_DEP_STROKES.blocked, cls: 'is-blocked' };
  if (depTask.status === 'in_progress' || depTask.status === 'review') {
    return { color: PRJ_DEP_STROKES.active, cls: 'is-active' };
  }
  return { color: PRJ_DEP_STROKES.pending, cls: 'is-pending' };
}

function prjDepCurvePath(x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const bend = Math.max(48, Math.min(120, Math.abs(dx) * 0.42));
  const c1x = x1 + (dx >= 0 ? bend : -bend);
  const c1y = y1;
  const c2x = x2 - (dx >= 0 ? bend : -bend);
  const c2y = y2;
  if (Math.abs(dx) < 24) {
    const midY = y1 + dy * 0.5;
    return `M ${x1} ${y1} C ${x1 + 20} ${y1}, ${x2 - 20} ${midY}, ${x2} ${y2}`;
  }
  return `M ${x1} ${y1} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${x2} ${y2}`;
}

function prjEnsureDepMarkers(svg) {
  let defs = svg.querySelector('defs');
  if (!defs) {
    defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    svg.prepend(defs);
  }
  if (defs.dataset.prjDepsReady) return;
  defs.dataset.prjDepsReady = '1';

  const filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
  filter.setAttribute('id', 'prj-dep-shadow');
  filter.setAttribute('x', '-20%');
  filter.setAttribute('y', '-20%');
  filter.setAttribute('width', '140%');
  filter.setAttribute('height', '140%');
  filter.innerHTML = '<feDropShadow dx="0" dy="1" stdDeviation="1.2" flood-color="#7c3aed" flood-opacity="0.18"/>';
  defs.appendChild(filter);

  Object.entries(PRJ_DEP_STROKES).forEach(([key, color]) => {
    const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
    marker.setAttribute('id', `prj-dep-arrow-${key}`);
    marker.setAttribute('markerWidth', '10');
    marker.setAttribute('markerHeight', '10');
    marker.setAttribute('refX', '9');
    marker.setAttribute('refY', '5');
    marker.setAttribute('orient', 'auto');
    marker.setAttribute('markerUnits', 'userSpaceOnUse');
    const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    arrow.setAttribute('d', 'M0,1.5 L0,8.5 L9,5 z');
    arrow.setAttribute('fill', color);
    marker.appendChild(arrow);
    defs.appendChild(marker);
  });
}

function prjAppendDepPath(svg, x1, y1, x2, y2, depTask, targetTask, extraClass) {
  const meta = prjDepLineMeta(depTask, targetTask);
  const d = prjDepCurvePath(x1, y1, x2, y2);
  const glow = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  glow.setAttribute('d', d);
  glow.setAttribute('class', `prj-dep-path prj-gantt-dep-path ${meta.cls} ${extraClass || ''}`.trim());
  glow.setAttribute('stroke', meta.color);
  glow.setAttribute('stroke-width', '5');
  glow.setAttribute('opacity', '0.14');
  glow.setAttribute('fill', 'none');
  glow.setAttribute('stroke-linecap', 'round');
  svg.appendChild(glow);

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  path.setAttribute('class', `prj-dep-path prj-gantt-dep-path ${meta.cls} ${extraClass || ''}`.trim());
  path.setAttribute('stroke', meta.color);
  path.setAttribute('stroke-width', '2.5');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  const markerKey = { 'is-satisfied': 'satisfied', 'is-active': 'active', 'is-blocked': 'blocked', 'is-pending': 'pending' }[meta.cls] || 'pending';
  path.setAttribute('marker-end', `url(#prj-dep-arrow-${markerKey})`);
  path.setAttribute('filter', 'url(#prj-dep-shadow)');
  const depTitle = depTask?.title || 'Задача';
  const tgtTitle = targetTask?.title || 'Задача';
  path.setAttribute('title', `${depTitle} → ${tgtTitle}`);
  svg.appendChild(path);
}

function prjDrawKanbanDeps() {
  const kanban = $('prjKanban');
  const wrap = $('prjKanbanWrap');
  if (!kanban || !wrap) return;

  wrap.querySelector('.prj-kanban-deps-svg')?.remove();
  const taskMap = new Map(tasksGetAllFlat().map(t => [Number(t.id), t]));
  const edges = [];
  tasksGetAllFlat().forEach(t => {
    tasksParseDependsOn(t).forEach(depId => {
      const dep = taskMap.get(Number(depId));
      if (dep) edges.push({ dep, target: t });
    });
  });
  if (!edges.length) return;

  const wrapRect = wrap.getBoundingClientRect();
  const w = Math.max(wrap.clientWidth, 1);
  const h = Math.max(wrap.clientHeight, 1);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'prj-kanban-deps-svg');
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  wrap.appendChild(svg);
  prjEnsureDepMarkers(svg);

  const cardAnchor = (taskId, side) => {
    const card = kanban.querySelector(`.prj-task-card[data-task-id="${taskId}"]`);
    if (!card) return null;
    const r = card.getBoundingClientRect();
    if (r.bottom < wrapRect.top || r.top > wrapRect.bottom) return null;
    const x = side === 'right' ? r.right - wrapRect.left - 1 : r.left - wrapRect.left + 1;
    const y = r.top - wrapRect.top + r.height / 2;
    return { x, y };
  };

  edges.sort((a, b) => {
    const pa = cardAnchor(a.dep.id, 'right');
    const pb = cardAnchor(b.dep.id, 'right');
    return (pa?.y || 0) - (pb?.y || 0);
  });

  edges.forEach(({ dep, target }) => {
    const from = cardAnchor(dep.id, 'right');
    const to = cardAnchor(target.id, 'left');
    if (!from || !to) return;
    prjAppendDepPath(svg, from.x, from.y, to.x, to.y, dep, target, 'prj-dep-kanban');
  });
}

function prjBindKanbanDepRedraw() {
  if (window._prjKanbanDepBound) return;
  window._prjKanbanDepBound = true;
  const kanban = $('prjKanban');
  if (!kanban) return;
  const redraw = () => {
    clearTimeout(window._prjKanbanDepT);
    window._prjKanbanDepT = setTimeout(() => {
      if (prjState.innerTab === 'tasks') prjDrawKanbanDeps();
    }, 60);
  };
  kanban.addEventListener('scroll', redraw, { passive: true });
  window.addEventListener('resize', redraw, { passive: true });
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(redraw).observe(kanban);
  }
}

function tasksFormatBytes(n) {
  const b = Number(n) || 0;
  if (b < 1024) return b + ' B';
  if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
  return (b / (1024 * 1024)).toFixed(1) + ' MB';
}

function tasksAttachIcon(name, mime) {
  const ext = (name || '').split('.').pop()?.toLowerCase() || '';
  if (mime?.startsWith('image/') || ['jpg','jpeg','png','gif','webp'].includes(ext)) return '🖼';
  if (ext === 'pdf' || mime === 'application/pdf') return '📄';
  if (['doc','docx'].includes(ext)) return '📝';
  if (['xls','xlsx'].includes(ext)) return '📊';
  if (['ppt','pptx'].includes(ext)) return '📽';
  if (ext === 'zip') return '🗜';
  return '📎';
}

function tasksPopulateDependsSelect(taskId, selectedIds, isMember) {
  const sel = $('prjTdDependsOn');
  if (!sel) return;
  const others = tasksGetAllFlat().filter(t => String(t.id) !== String(taskId));
  sel.innerHTML = others.length
    ? others.map(t => `<option value="${t.id}">${esc(t.title || 'Задача')} (${esc(STA_LABELS[t.status] || t.status)})</option>`).join('')
    : '<option disabled>Нет других задач</option>';
  const set = new Set((selectedIds || []).map(String));
  [...sel.options].forEach(opt => { opt.selected = set.has(String(opt.value)); });
  sel.disabled = !isMember;
  tasksRenderBlocksList(taskId);
}

function tasksRenderBlocksList(taskId) {
  const list = $('prjTdBlocksList');
  if (!list) return;
  const blocks = tasksComputeBlocks(taskId);
  list.innerHTML = blocks.length
    ? blocks.map(t => `<span class="prj-deps-block-chip">${esc(t.title || 'Задача')}</span>`).join('')
    : '<span class="prj-deps-empty">Ничего не блокирует</span>';
}

function tasksGetSelectedDepends() {
  const sel = $('prjTdDependsOn');
  if (!sel) return [];
  return [...sel.selectedOptions].map(o => Number(o.value)).filter(n => n > 0);
}

async function tasksLoadAttachments(taskId) {
  const list = $('prjTdAttachList');
  if (!list) return;
  list.innerHTML = '<li class="prj-deps-empty">Загрузка...</li>';
  try {
    const d = await api(`/project_tasks.php?action=attachments&task_id=${taskId}`);
    tasksRenderAttachments(taskId, d.attachments || []);
  } catch (_) {
    list.innerHTML = '<li class="prj-deps-empty">Не удалось загрузить файлы</li>';
  }
}

function tasksRenderAttachments(taskId, items) {
  const list = $('prjTdAttachList');
  const isMember = !!(prjState.currentProject?.my_role && prjState.currentProject.my_role !== 'viewer');
  if (!list) return;
  tasksUpdateTaskField(taskId, { attachment_count: items.length });
  if (!items.length) {
    list.innerHTML = '<li class="prj-deps-empty">Файлов пока нет</li>';
    return;
  }
  list.innerHTML = '';
  items.forEach(a => {
    const li = document.createElement('li');
    li.className = 'prj-attach-item';
    const url = a.url || a.path || '';
    li.innerHTML = `
      <span class="prj-attach-ico">${tasksAttachIcon(a.original_name, a.mime_type)}</span>
      <div class="prj-attach-info">
        <span class="prj-attach-name">${esc(a.original_name || 'file')}</span>
        <span class="prj-attach-meta">${esc(tasksFormatBytes(a.size_bytes))} · ${esc(a.time_ago || '')}</span>
      </div>
      <div class="prj-attach-actions">
        ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener" download title="Скачать">↓</a>` : ''}
        ${isMember ? `<button type="button" title="Удалить">✕</button>` : ''}
      </div>`;
    li.querySelector('button')?.addEventListener('click', () => tasksDeleteAttachment(taskId, a.id));
    list.appendChild(li);
  });
}

async function tasksUploadAttachment(taskId, file) {
  if (!file || !taskId) return;
  const max = 25 * 1024 * 1024;
  if (file.size > max) {
    prjShowToast('Файл больше 25 МБ');
    return;
  }
  const fd = new FormData();
  fd.append('action', 'attach_file');
  fd.append('task_id', String(taskId));
  fd.append('file', file);
  const drop = $('prjTdAttachDrop');
  drop?.classList.add('is-dragover');
  try {
    const res = await fetch(`${getMfApiBase()}/project_tasks.php`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${currentToken}` },
      body: fd,
    });
    const d = await parseJsonResponse(res, 'project_tasks.php');
    if (d.attachment) {
      const cur = [];
      $('prjTdAttachList')?.querySelectorAll('.prj-attach-item').forEach(() => {});
      await tasksLoadAttachments(taskId);
      prjRenderKanban();
      prjShowToast('✓ Файл прикреплён');
    }
  } catch (e) {
    prjShowToast(e.message || 'Ошибка загрузки');
  } finally {
    drop?.classList.remove('is-dragover');
    const inp = $('prjTdAttachInput');
    if (inp) inp.value = '';
  }
}

async function tasksDeleteAttachment(taskId, attachmentId) {
  if (!confirm('Удалить файл?')) return;
  try {
    await api('/project_tasks.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'delete_file', attachment_id: attachmentId }),
    });
    await tasksLoadAttachments(taskId);
    prjRenderKanban();
  } catch (e) {
    prjShowToast(e.message || 'Не удалось удалить');
  }
}

function tasksBindAttachDropzone() {
  const drop = $('prjTdAttachDrop');
  const inp = $('prjTdAttachInput');
  $('prjTdAttachPick')?.addEventListener('click', () => inp?.click());
  inp?.addEventListener('change', () => {
    const f = inp.files?.[0];
    if (f && taskState.openTaskId) tasksUploadAttachment(taskState.openTaskId, f);
  });
  if (!drop) return;
  ['dragenter','dragover'].forEach(ev => {
    drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('is-dragover'); });
  });
  ['dragleave','drop'].forEach(ev => {
    drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('is-dragover'); });
  });
  drop.addEventListener('drop', e => {
    const f = e.dataTransfer?.files?.[0];
    if (f && taskState.openTaskId) tasksUploadAttachment(taskState.openTaskId, f);
  });
}

async function tasksOpenDetail(task) {
  taskState.openTaskId = task.id;
  const isMember = !!(prjState.currentProject?.my_role && prjState.currentProject.my_role !== 'viewer');
  const isAdmin = ['owner','admin'].includes(prjState.currentProject?.my_role || '');

  prjShowModal('prjTaskDetailBackdrop');
  prjModalSetLoading('prjTaskDetailBackdrop', true);
  try {
    await prjEnsureWorkspaceData(true);
    const full = tasksFindById(task.id) || task;

  if ($('prjTdTitle')) { $('prjTdTitle').value = full.title || ''; $('prjTdTitle').readOnly = !isMember; }
  if ($('prjTdDesc')) { $('prjTdDesc').value = full.description || ''; $('prjTdDesc').readOnly = !isMember; }
  if ($('prjTdStatus')) { $('prjTdStatus').value = full.status || 'backlog'; $('prjTdStatus').disabled = !isMember; }
  if ($('prjTdPriority')) { $('prjTdPriority').value = full.priority || 'medium'; $('prjTdPriority').disabled = !isMember; }
  if ($('prjTdAssignee')) { $('prjTdAssignee').value = full.assignee_id || ''; $('prjTdAssignee').disabled = !isMember; }
  if ($('prjTdDue')) { $('prjTdDue').value = tasksNormalizeDueDate(full.due_date || full.date); $('prjTdDue').disabled = !isMember; }
  if ($('prjTdMilestone')) { $('prjTdMilestone').value = full.milestone_id || ''; $('prjTdMilestone').disabled = !isMember; }

  const badges = $('prjTdBadges');
  if (badges) {
    badges.innerHTML = `
      <span class="prj-td-status-badge" id="prjTdStBadge">${esc(STA_LABELS[full.status] || full.status)}</span>
      <span class="prj-task-priority prj-priority-${esc(full.priority)}" id="prjTdPrBadge">${esc(PRI_LABELS[full.priority] || full.priority)}</span>`;
  }

  const actions = $('prjTdActions');
  if (actions) {
    actions.innerHTML = '';
    if (isMember) {
      const saveBtn = document.createElement('button');
      saveBtn.className = 'primary-button';
      saveBtn.textContent = 'Сохранить';
      saveBtn.addEventListener('click', tasksSaveDetail);
      actions.appendChild(saveBtn);
    }
    const canDelete = isAdmin || (full.created_by && currentUser && String(full.created_by) === String(currentUser.id));
    if (canDelete) {
      const delBtn = document.createElement('button');
      delBtn.className = 'ghost-button prj-td-del-btn';
      delBtn.textContent = 'Удалить';
      delBtn.addEventListener('click', tasksDeleteDetail);
      actions.appendChild(delBtn);
    }
    if (currentUser && full.created_by && String(full.created_by) !== String(currentUser.id)) {
      const reportBtn = document.createElement('button');
      reportBtn.className = 'ghost-button';
      reportBtn.textContent = 'Пожаловаться';
      reportBtn.addEventListener('click', () => mfOpenReportModal({ target_type: 'project_task', target_id: +full.id, label: 'задачу в проекте' }));
      actions.appendChild(reportBtn);
    }
  }

  const cav = $('prjTdCommentAv');
  if (cav && currentUser) {
    cav.className = 'prj-comment-av';
    prjSetupAvatar(cav, {
      userId: currentUser.id,
      avatar: currentUser.avatar || currentUser.avatarUrl || currentUser.logo,
      firstName: currentUser.first_name,
      lastName: currentUser.last_name,
    });
  }
  tasksLoadComments(full.id);
  tasksRenderChecklist(full.id, tasksParseChecklist(full), isMember);
  tasksPopulateDependsSelect(full.id, tasksParseDependsOn(full), isMember);
  tasksLoadAttachments(full.id);
  tasksLoadTimelog(full.id);
  tasksUpdateTimerUI();
  if (tasksGetStoredTimer()) tasksStartTimerTick();
  const attachDrop = $('prjTdAttachDrop');
  if (attachDrop) attachDrop.classList.toggle('is-hidden', !isMember);
  } catch (e) {
    prjHideModal('prjTaskDetailBackdrop');
    prjShowToast(e.message || 'Не удалось загрузить задачу');
    return;
  } finally {
    prjModalSetLoading('prjTaskDetailBackdrop', false);
  }
}

function tasksRefreshDetailBadges() {
  const status = $('prjTdStatus')?.value || 'backlog';
  const priority = $('prjTdPriority')?.value || 'medium';
  const st = $('prjTdStBadge');
  const pr = $('prjTdPrBadge');
  if (st) st.textContent = STA_LABELS[status] || status;
  if (pr) {
    pr.textContent = PRI_LABELS[priority] || priority;
    pr.className = `prj-task-priority prj-priority-${priority}`;
  }
}

async function tasksSaveDetail() {
  const taskId = taskState.openTaskId;
  if (!taskId) return;
  const btn = $('prjTdActions')?.querySelector('.primary-button');
  if (btn) { btn.disabled = true; btn.textContent = 'Сохранение...'; }
  const ns = $('prjTdStatus')?.value || 'backlog';
  const np = $('prjTdPriority')?.value || 'medium';
  const nt = $('prjTdTitle')?.value.trim() || 'Задача';
  const nd = $('prjTdDesc')?.value.trim() || '';
  const na = $('prjTdAssignee')?.value || null;
  const ndue = $('prjTdDue')?.value || null;
  const nms  = $('prjTdMilestone')?.value || null;
  const ndeps = tasksGetSelectedDepends();
  try {
    await api('/project_tasks.php', {method:'POST', body:JSON.stringify({
      action:'update', id:taskId, title:nt, description:nd, status:ns, priority:np, assignee_id:na || null, due_date:ndue || null, milestone_id: nms || null, depends_on: ndeps
    })});
    const oldCol = Object.keys(prjState.tasks).find(k => (prjState.tasks[k] || []).some(t => String(t.id) === String(taskId)));
    if (oldCol) {
      const idx = prjState.tasks[oldCol].findIndex(t => String(t.id) === String(taskId));
      if (idx !== -1) {
        const member = taskState.membersCache.find(m => String(m.user_id) === String(na));
        Object.assign(prjState.tasks[oldCol][idx], {
          title:nt, description:nd, status:ns, priority:np, assignee_id:na || null, due_date:ndue || null, milestone_id: nms || null, depends_on: ndeps,
          assignee_first:member?.first_name || null, assignee_last:member?.last_name || null
        });
        if (oldCol !== ns) {
          const task = prjState.tasks[oldCol].splice(idx, 1)[0];
          task.status = ns;
          prjState.tasks[ns] = [...(prjState.tasks[ns] || []), task];
        }
      }
    }
    tasksUpdateProgress();
    prjRenderKanban();
    prjHideModal('prjTaskDetailBackdrop');
    if (prjState.innerTab === 'roadmap') prjLoadRoadmap();
    if (prjState.innerTab === 'calendar') prjLoadCalendar();
    if (prjState.innerTab === 'timeline') prjRenderGantt();
    prjShowToast('✓ Задача обновлена');
  } catch(e) {
    prjShowToast(`Ошибка: ${e.message}`);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Сохранить'; }
  }
}

async function tasksDeleteDetail() {
  const taskId = taskState.openTaskId;
  if (!taskId || !confirm('Удалить задачу?')) return;
  try {
    await api(`/project_tasks.php?id=${taskId}`, {method:'DELETE'});
    const col = Object.keys(prjState.tasks).find(k => (prjState.tasks[k] || []).some(t => String(t.id) === String(taskId)));
    if (col) prjState.tasks[col] = prjState.tasks[col].filter(t => String(t.id) !== String(taskId));
    tasksUpdateProgress();
    prjRenderKanban();
    prjHideModal('prjTaskDetailBackdrop');
    prjShowToast('Задача удалена');
  } catch(e) {
    prjShowToast(e.message);
  }
}

async function tasksLoadComments(taskId) {
  const list = $('prjTdCommentsList');
  if (!list) return;
  list.innerHTML = '<div style="font-size:12px;padding:6px 0;color:var(--text-muted,#9ca3af)">Загрузка...</div>';
  try {
    const d = await api(`/project_tasks.php?action=comments&task_id=${taskId}`);
    list.innerHTML = '';
    const comments = d.comments || [];
    if (!comments.length) {
      list.innerHTML = '<div style="font-size:12px;color:var(--text-muted,#9ca3af)">Нет комментариев</div>';
      return;
    }
    comments.forEach(c => list.appendChild(tasksRenderComment(c)));
    list.scrollTop = list.scrollHeight;
  } catch(e) {
    list.innerHTML = '';
  }
}

function tasksRenderComment(c, anim=false) {
  const div = document.createElement('div');
  div.className = 'prj-comment-item';
  if (anim) div.style.animation = 'prjPostIn .2s ease forwards';
  const init = prjInitials(c.first_name, c.last_name);
  const authorName = `${c.first_name || ''} ${c.last_name || ''}`.trim();
  const authorId = c.author_id || c.user_id;
  const isOwn = currentUser && String(authorId) === String(currentUser.id);
  div.innerHTML = `
    <div class="prj-comment-av" ${prjAvatarAttrs(authorId, c.avatar, c.first_name, c.last_name)}>${esc(init)}</div>
    <div class="prj-comment-body" style="position:relative">
      ${!isOwn && currentUser ? `<button class="mf-ctx-trigger" type="button" title="Ещё" style="position:absolute;top:4px;right:4px;width:22px;height:22px;font-size:13px">⋮</button>` : ''}
      <div class="prj-comment-name">${esc(c.first_name || '')} ${esc(c.last_name || '')}
        <span style="font-weight:400;color:var(--text-muted,#9ca3af);font-size:11px;margin-left:4px">${esc(c.time_ago || 'только что')}</span>
      </div>
      <p class="prj-comment-text">${mfCommentText(c.content)}</p>
    </div>`;
  prjSetupAvatar(div.querySelector('.prj-comment-av'), {
    userId: authorId,
    avatar: c.avatar,
    firstName: c.first_name,
    lastName: c.last_name,
  });
  mfBindModerationTrigger(div.querySelector('.mf-ctx-trigger'), !isOwn && currentUser && c.id ? [
    { label: 'Пожаловаться', action: () => mfOpenReportModal({ target_type: 'project_task_comment', target_id: +c.id, label: 'комментарий к задаче' }) },
    { label: 'Заблокировать', danger: true, action: () => mfBlockUser(+authorId, authorName) },
  ] : []);
  return div;
}

async function tasksSendComment() {
  const input = $('prjTdCommentInput');
  const list = $('prjTdCommentsList');
  const taskId = taskState.openTaskId;
  const text = input?.value.trim();
  if (!text || !taskId) return;
  input.value = '';
  const opt = tasksRenderComment({
    author_id: currentUser?.id,
    avatar: currentUser?.avatar || currentUser?.avatarUrl || currentUser?.logo,
    first_name: currentUser?.first_name || '',
    last_name: currentUser?.last_name || '',
    content: text,
    time_ago: 'только что',
  }, true);
  list?.querySelector('div[style]')?.remove();
  list?.appendChild(opt);
  if (list) list.scrollTop = list.scrollHeight;
  try {
    const d = await api('/project_tasks.php', {method:'POST', body:JSON.stringify({action:'comment', task_id:taskId, content:text})});
    opt.remove();
    if (d.comment) {
      list?.appendChild(tasksRenderComment({...d.comment, time_ago:'только что'}));
      if (list) list.scrollTop = list.scrollHeight;
    }
  } catch(e) {
    opt.remove();
    prjShowToast('Ошибка отправки');
    if (input) input.value = text;
  }
}

function attachTasksEvents() {
  $('prjFilterPriority')?.addEventListener('change', function() {
    taskState.filterPriority = this.value;
    prjRenderKanban();
  });
  $('prjFilterAssignee')?.addEventListener('change', function() {
    taskState.filterAssignee = this.value;
    prjRenderKanban();
  });
  $('prjTdCloseBtn')?.addEventListener('click', () => prjHideModal('prjTaskDetailBackdrop'));
  $('prjTaskDetailBackdrop')?.addEventListener('click', e => {
    if (e.target.id === 'prjTaskDetailBackdrop') prjHideModal('prjTaskDetailBackdrop');
  });
  $('prjTdStatus')?.addEventListener('change', tasksRefreshDetailBadges);
  $('prjTdPriority')?.addEventListener('change', tasksRefreshDetailBadges);
  $('prjTdCommentSend')?.addEventListener('click', tasksSendComment);
  prjInitMentionAutocomplete($('prjTdCommentInput'));
  $('prjTdCommentInput')?.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.defaultPrevented) { e.preventDefault(); tasksSendComment(); }
  });
  $('prjTdChecklistAddBtn')?.addEventListener('click', tasksAddChecklistItem);
  $('prjTdChecklistInput')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); tasksAddChecklistItem(); }
  });
  $('prjTdDependsOn')?.addEventListener('change', () => {
    if (taskState.openTaskId) tasksRenderBlocksList(taskState.openTaskId);
  });
  $('prjTdTimerToggle')?.addEventListener('click', tasksToggleTimer);
  $('prjTdTimeAddBtn')?.addEventListener('click', tasksAddManualTime);
  tasksBindAttachDropzone();
}

/* ── Team ───────────────────────────────────────────────── */
var prjRequestsOpen = false;

async function prjToggleRequestsPanel() {
  prjRequestsOpen = !prjRequestsOpen;
  const joinBox = $('prjJoinRequests');
  const roleBox = $('prjRoleApplications');
  const btn = $('prjRequestsToggleBtn');
  if (!prjRequestsOpen) {
    joinBox?.classList.add('is-hidden');
    roleBox?.classList.add('is-hidden');
    btn?.classList.remove('is-active');
    return;
  }
  btn?.classList.add('is-active');
  joinBox?.classList.remove('is-hidden');
  await prjRenderJoinRequestsContent();
  await prjRenderRoleApplicationsContent();
}

function prjCloseRequestsPanel() {
  if (!prjRequestsOpen) return;
  prjRequestsOpen = false;
  $('prjJoinRequests')?.classList.add('is-hidden');
  $('prjRoleApplications')?.classList.add('is-hidden');
  $('prjRequestsToggleBtn')?.classList.remove('is-active');
}

async function prjRenderJoinRequestsContent() {
  const p = prjState.currentProject;
  const container = $('prjJoinRequests');
  if (!container || !p) return;
  container.innerHTML = `
    <div class="prj-requests-panel-head">
      <p class="prj-card-section-title" style="margin:0">📥 Заявки на вступление</p>
      <button type="button" class="ghost-button prj-requests-close" title="Скрыть">✕</button>
    </div>
    <p style="font-size:13px;color:var(--text-muted,#9ca3af)">Загрузка...</p>`;
  container.querySelector('.prj-requests-close')?.addEventListener('click', prjCloseRequestsPanel);
  try {
    const d = await api(`/projects.php?action=join_requests&id=${p.id}`);
    const reqs = d.requests || [];
    container.innerHTML = `
      <div class="prj-requests-panel-head">
        <p class="prj-card-section-title" style="margin:0">📥 Заявки на вступление${reqs.length ? ` (${reqs.length})` : ''}</p>
        <button type="button" class="ghost-button prj-requests-close" title="Скрыть">✕</button>
      </div>`;
    container.querySelector('.prj-requests-close')?.addEventListener('click', prjCloseRequestsPanel);
    if (!reqs.length) {
      const empty = document.createElement('p');
      empty.style.cssText = 'font-size:13px;color:var(--text-muted,#9ca3af);margin:0';
      empty.textContent = 'Новых заявок нет';
      container.appendChild(empty);
      return;
    }
    reqs.forEach(r => {
      const div = document.createElement('div');
      div.className = 'prj-join-req-item';
      const init = prjInitials(r.first_name, r.last_name);
      div.innerHTML = `
        <div class="prj-member-av-lg" style="width:36px;height:36px;font-size:13px" ${prjAvatarAttrs(r.user_id, r.avatar, r.first_name, r.last_name)}>${esc(init)}</div>
        <div class="prj-join-req-info">
          <div class="prj-join-req-name">${esc(r.first_name)} ${esc(r.last_name)}${r.role_title ? ` → ${esc(r.role_title)}` : ''}</div>
          ${r.message?`<div class="prj-join-req-msg">${esc(r.message.slice(0,80))}</div>`:''}
        </div>
        <div class="prj-join-req-btns">
          <button class="primary-button" style="padding:6px 14px;font-size:13px" data-accept="${r.user_id}">✓</button>
          <button class="ghost-button" style="padding:6px 14px;font-size:13px" data-reject="${r.user_id}">✕</button>
        </div>`;
      div.querySelector('[data-accept]').addEventListener('click', async () => {
        await prjHandleRequest(p.id, r.user_id, 'accept');
        prjLoadTeam();
      });
      div.querySelector('[data-reject]').addEventListener('click', async () => {
        await prjHandleRequest(p.id, r.user_id, 'reject');
        if (prjRequestsOpen) await prjRenderJoinRequestsContent();
      });
      container.appendChild(div);
      prjSetupAvatar(div.querySelector('.prj-member-av-lg'), {
        userId: r.user_id,
        avatar: r.avatar,
        firstName: r.first_name,
        lastName: r.last_name,
      });
    });
  } catch (e) {
    container.innerHTML = `
      <div class="prj-requests-panel-head">
        <p class="prj-card-section-title" style="margin:0">📥 Заявки на вступление</p>
        <button type="button" class="ghost-button prj-requests-close" title="Скрыть">✕</button>
      </div>
      <p style="color:#dc2626;font-size:13px;margin:0">${esc(e.message)}</p>`;
    container.querySelector('.prj-requests-close')?.addEventListener('click', prjCloseRequestsPanel);
  }
}

async function prjLoadTeam() {
  if (!prjState.currentProject) return;
  const wasRequestsOpen = prjRequestsOpen;
  const grid = $('prjMembersGrid');
  grid.innerHTML = '<div class="prj-loading">Загрузка...</div>';
  const p = prjState.currentProject;
  const isAdmin = p.my_role === 'owner' || p.my_role === 'admin';

  // Admin actions
  const adminArea = $('prjTeamAdminActions');
  adminArea.innerHTML = '';
  if (isAdmin) {
    prjRequestsOpen = false;
    $('prjJoinRequests')?.classList.add('is-hidden');
    $('prjRoleApplications')?.classList.add('is-hidden');
    const reqBtn = document.createElement('button');
    reqBtn.id = 'prjRequestsToggleBtn';
    reqBtn.type = 'button';
    reqBtn.className = 'prj-requests-toggle';
    reqBtn.innerHTML = `
      <span class="prj-requests-toggle-ico" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>
      </span>
      <span class="prj-requests-toggle-txt">Заявки</span>`;
    reqBtn.addEventListener('click', prjToggleRequestsPanel);
    adminArea.appendChild(reqBtn);
    if (wasRequestsOpen) {
      prjRequestsOpen = true;
      reqBtn.classList.add('is-active');
      $('prjJoinRequests')?.classList.remove('is-hidden');
    }
  }

  try {
    const d = await api(`/projects.php?action=members&id=${p.id}`);
    prjState.members = d.members || [];
    grid.innerHTML = '';
    prjState.members.forEach(m => {
      const card = document.createElement('article');
      card.className = 'prj-member-card';
      const init = prjInitials(m.first_name, m.last_name);
      const canManage = isAdmin && m.permission_role !== 'owner';
      const permOptions = ['admin','member','viewer']
        .map(r => `<option value="${r}"${m.permission_role===r?' selected':''}>${esc(PERM_LABELS[r])}</option>`).join('');
      const specOptions = Object.entries(SPEC_LABELS)
        .map(([k,v]) => `<option value="${k}"${m.specialization_role===k?' selected':''}>${esc(v)}</option>`).join('');
      card.innerHTML = `
        <div class="prj-member-av-lg" ${prjAvatarAttrs(m.user_id, m.avatar, m.first_name, m.last_name)}>${esc(init)}</div>
        <div class="prj-member-name">${esc(m.first_name)} ${esc(m.last_name)}</div>
        <span class="prj-spec-chip">${esc(SPEC_LABELS[m.specialization_role]||m.specialization_role)}</span>
        <span class="prj-member-perm prj-perm-${esc(m.permission_role)}">${esc(PERM_LABELS[m.permission_role]||m.permission_role)}</span>
        <span class="prj-member-joined">Присоединился ${esc(m.joined_ago||'')}</span>
        ${canManage ? `
          <div class="prj-member-manage">
            <label class="prj-role-field">
              <span>Роль</span>
              <select class="prj-role-select" data-role-perm>${permOptions}</select>
            </label>
            <label class="prj-role-field">
              <span>Специализация</span>
              <select class="prj-role-select" data-role-spec>${specOptions}</select>
            </label>
            <button class="ghost-button prj-member-kick" type="button" data-kick>Удалить</button>
          </div>
        ` : ''}`;
      if (canManage) {
        const permSel = card.querySelector('[data-role-perm]');
        const specSel = card.querySelector('[data-role-spec]');
        permSel?.addEventListener('change', () => prjChangeRole(card, m.user_id, { permission_role: permSel.value }));
        specSel?.addEventListener('change', () => prjChangeRole(card, m.user_id, { specialization_role: specSel.value }));
        card.querySelector('[data-kick]')?.addEventListener('click', () => prjKickMember(m.user_id));
      }
      grid.appendChild(card);
      prjSetupAvatar(card.querySelector('.prj-member-av-lg'), {
        userId: m.user_id,
        avatar: m.avatar,
        firstName: m.first_name,
        lastName: m.last_name,
      });
    });
  } catch(e) {
    grid.innerHTML = `<div class="prj-empty">Ошибка: ${esc(e.message)}</div>`;
  }
  if (wasRequestsOpen && isAdmin) {
    await prjRenderJoinRequestsContent();
    await prjRenderRoleApplicationsContent();
  }
}

async function prjLoadJoinRequests() {
  if (prjRequestsOpen) await prjRenderJoinRequestsContent();
}

async function prjHandleRequest(projectId, userId, decision) {
  try {
    await api('/projects.php', {method:'POST', body:JSON.stringify({action:'handle_request', project_id:projectId, user_id:userId, decision})});
  } catch(e) { alert(e.message); }
}

window.prjKickMember = async function(userId) {
  if (!confirm('Удалить участника из проекта?')) return;
  const p = prjState.currentProject;
  try {
    await api('/projects.php', {method:'POST', body:JSON.stringify({action:'remove_member', project_id:p.id, user_id:userId})});
    prjLoadTeam();
  } catch(e) { alert(e.message); }
};

// Назначение роли (право доступа) и специализации участнику
async function prjChangeRole(card, userId, changes) {
  const p = prjState.currentProject;
  try {
    await api('/projects.php', {method:'POST', body:JSON.stringify({
      action: 'change_role',
      project_id: p.id,
      user_id: userId,
      ...changes,
    })});
    // Обновляем локальное состояние
    const mem = (prjState.members || []).find(x => String(x.user_id) === String(userId));
    if (mem) Object.assign(mem, changes);
    // Обновляем бейджи в карточке без полной перезагрузки
    if (changes.specialization_role) {
      const chip = card.querySelector('.prj-spec-chip');
      if (chip) chip.textContent = SPEC_LABELS[changes.specialization_role] || changes.specialization_role;
    }
    if (changes.permission_role) {
      const badge = card.querySelector('.prj-member-perm');
      if (badge) {
        badge.textContent = PERM_LABELS[changes.permission_role] || changes.permission_role;
        badge.className = 'prj-member-perm prj-perm-' + changes.permission_role;
      }
    }
  } catch(e) {
    alert(e.message || 'Не удалось изменить роль');
    prjLoadTeam();
  }
}

/* ── Create / update project ─────────────────────────────── */
async function prjSubmitProjectForm() {
  if (prjState.editProjectId) await prjUpdateProject(prjState.editProjectId);
  else await prjCreateProject();
}

async function prjUpdateProject(projectId) {
  const btn = $('prjCreateSubmitBtn');
  btn.disabled = true;
  btn.textContent = 'Сохранение...';
  try {
    await api('/projects.php', { method: 'POST', body: JSON.stringify({
      action:      'update',
      id:          projectId,
      title:       $('prjCreateTitle')?.value.trim() || '',
      description: $('prjCreateDesc')?.value.trim() || '',
      category:    $('prjCreateCategory')?.value || 'other',
      stage:       $('prjCreateStage')?.value || 'idea',
      tags:        ($('prjCreateTags')?.value || '').split(',').map(t => t.trim()).filter(Boolean),
      looking_for: $('prjCreateLooking')?.value.trim() || '',
      cover_url:   prjCreateCoverUrl || '',
      is_public:   1,
    }) });
    prjHideModal('prjCreateBackdrop');
    prjResetCreateForm();
    prjOpenProject(projectId);
    prjShowToast('✓ Проект сохранён');
  } catch (e) {
    alert(e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = prjState.editProjectId ? 'Сохранить' : 'Создать проект';
  }
}

async function prjCreateProject() {
  const title = $('prjCreateTitle')?.value.trim();
  if (!title) { alert('Введите название'); return; }
  const tagsRaw = $('prjCreateTags')?.value.trim();
  const tags = tagsRaw ? tagsRaw.split(',').map(t=>t.trim()).filter(Boolean) : [];
  const btn = $('prjCreateSubmitBtn');
  btn.disabled = true; btn.textContent = 'Создание...';
  try {
    const payload = {
      action:         'create',
      title,
      description:    $('prjCreateDesc')?.value.trim()||'',
      category:       $('prjCreateCategory')?.value||'other',
      stage:          $('prjCreateStage')?.value||'idea',
      tags,
      looking_for:    $('prjCreateLooking')?.value.trim()||'',
      my_specialization: $('prjCreateMySpec')?.value||'other',
    };
    if (prjCreateCoverUrl) payload.cover_url = prjCreateCoverUrl;
    if (prjCreateTemplate) payload.template = prjCreateTemplate;
    const d = await api('/projects.php', {method:'POST', body:JSON.stringify(payload)});
    prjHideModal('prjCreateBackdrop');
    prjResetCreateForm();
    if (window.MF_CACHE) window.MF_CACHE.invalidate('projects_my');
    await prjLoadMy();
    if (d.project?.id) {
      const seedMsg = d.seed?.seeded
        ? ` · +${d.seed.counts?.tasks||0} задач, +${d.seed.counts?.roles||0} ролей, +${d.seed.counts?.wiki||0} wiki`
        : '';
      prjShowToast('✓ Проект создан' + seedMsg);
      prjOpenProject(d.project.id);
    }
  } catch(e) { alert(e.message); }
  finally { btn.disabled=false; btn.textContent='Создать проект'; }
}

/* ── Create task ────────────────────────────────────────── */
async function prjOpenCreateTaskModal(opts = {}) {
  if (!prjState.currentProject) return;
  const {
    status = 'backlog',
    milestoneId = null,
    dueDate = '',
    focusTitle = true,
  } = opts;
  prjShowModal('prjTaskBackdrop');
  prjModalSetLoading('prjTaskBackdrop', true);
  try {
    await prjEnsureWorkspaceData(true);
    if ($('prjTaskStatus')) $('prjTaskStatus').value = status;
    if ($('prjTaskPriority')) $('prjTaskPriority').value = 'medium';
    if ($('prjTaskAssignee')) $('prjTaskAssignee').value = '';
    if ($('prjTaskDue')) $('prjTaskDue').value = dueDate || '';
    const msId = milestoneId || roadmapState.pendingMilestoneId;
    if ($('prjTaskMilestone')) $('prjTaskMilestone').value = msId ? String(msId) : '';
    if (focusTitle) $('prjTaskTitle')?.focus();
  } catch (e) {
    prjHideModal('prjTaskBackdrop');
    prjShowToast(e.message || 'Не удалось загрузить данные задачи');
  } finally {
    prjModalSetLoading('prjTaskBackdrop', false);
  }
}

async function prjCreateTask() {
  const title = $('prjTaskTitle')?.value.trim();
  if (!title) { $('prjTaskTitle')?.focus(); return; }
  const p = prjState.currentProject;
  const btn = $('prjTaskSubmitBtn');
  btn.disabled = true; btn.textContent = 'Создание...';
  try {
    const d = await api('/project_tasks.php', {method:'POST', body:JSON.stringify({
      action:      'create',
      project_id:  p.id,
      title,
      description: $('prjTaskDesc')?.value.trim() || '',
      status:      $('prjTaskStatus')?.value || 'backlog',
      priority:    $('prjTaskPriority')?.value || 'medium',
      due_date:    $('prjTaskDue')?.value || null,
      assignee_id: $('prjTaskAssignee')?.value || null,
      milestone_id: $('prjTaskMilestone')?.value || roadmapState.pendingMilestoneId || null,
    })});
    prjHideModal('prjTaskBackdrop');
    roadmapState.pendingMilestoneId = null;
    ['prjTaskTitle','prjTaskDesc','prjTaskDue'].forEach(id => { if ($(id)) $(id).value = ''; });
    if ($('prjTaskAssignee')) $('prjTaskAssignee').value = '';
    if ($('prjTaskMilestone')) $('prjTaskMilestone').value = '';
    if (d.task) {
      const col = d.task.status || 'backlog';
      prjState.tasks[col] = [...(prjState.tasks[col] || []), d.task];
      tasksUpdateProgress();
      prjRenderKanban();
      setTimeout(() => document.querySelector(`[data-task-id="${d.task.id}"]`)?.scrollIntoView({behavior:'smooth', block:'nearest'}), 80);
    }
    if (prjState.innerTab === 'roadmap') prjLoadRoadmap();
    if (prjState.innerTab === 'calendar') prjLoadCalendar();
  } catch(e) { prjShowToast(e.message); }
  finally { btn.disabled = false; btn.textContent = 'Создать'; }
}

/* ── Submit join request ────────────────────────────────── */
function prjOpenJoinModal(preselectedRoleId) {
  rolesState.pendingRoleId = preselectedRoleId || null;
  prjFillJoinRoleSelect(preselectedRoleId);
  if ($('prjJoinMessage')) $('prjJoinMessage').value = '';
  prjShowModal('prjJoinBackdrop');
}

function prjFillJoinRoleSelect(selectedId) {
  const sel = $('prjJoinRole');
  if (!sel) return;
  const open = (rolesState.roles || prjState.currentProject?.open_roles || []).filter(r => r.status === 'open');
  sel.innerHTML = '<option value="">Общая заявка в команду</option>' +
    open.map(r => `<option value="${r.id}" ${String(r.id)===String(selectedId)?'selected':''}>${esc(r.title)}${r.slots>1?` (${r.filled_count||0}/${r.slots})`:''}</option>`).join('');
}

async function prjSubmitJoinRequest() {
  const p = prjState.currentProject;
  const msg = $('prjJoinMessage')?.value.trim();
  const roleId = parseInt($('prjJoinRole')?.value || '', 10) || 0;
  const btn = $('prjJoinSubmitBtn');
  btn.disabled=true; btn.textContent='Отправка...';
  try {
    if (roleId) {
      await api('/project_roles.php', {method:'POST', body:JSON.stringify({action:'apply', role_id:roleId, message:msg})});
    } else {
    await api('/projects.php', {method:'POST', body:JSON.stringify({action:'join_request', id:p.id, message:msg})});
      p.join_request_status='pending';
    }
    prjHideModal('prjJoinBackdrop');
    if($('prjJoinMessage')) $('prjJoinMessage').value='';
    await prjLoadProjectRoles();
    prjRenderDetailHeader(p);
    prjRenderOverview(p);
    alert(roleId ? 'Заявка на роль отправлена!' : 'Заявка отправлена!');
  } catch(e){alert(e.message);}
  finally{btn.disabled=false;btn.textContent='Отправить заявку';}
}

/* ── Edit modal ─────────────────────────────────────────── */
async function prjOpenEditModal(projectRef) {
  const projectId = projectRef?.id || prjState.currentProject?.id;
  if (!projectId) return;
  prjResetCreateForm();
  prjShowModal('prjCreateBackdrop');
  prjModalSetLoading('prjCreateBackdrop', true);
  try {
    const d = await api(`/projects.php?action=detail&id=${projectId}`);
    const p = d.project;
    if (!p) throw new Error('Проект не найден');
    prjState.editProjectId = p.id;
    if ($('prjCreateModal')?.querySelector('h2')) $('prjCreateModal').querySelector('h2').textContent = 'Редактировать проект';
    $('prjCreateTemplates')?.classList.add('is-hidden');
    $('prjCreateMySpecLabel')?.classList.add('is-hidden');
    $('prjCreateMySpec')?.classList.add('is-hidden');
    if ($('prjCreateTitle')) $('prjCreateTitle').value = p.title || '';
    if ($('prjCreateDesc')) $('prjCreateDesc').value = p.description || '';
    if ($('prjCreateCategory')) $('prjCreateCategory').value = p.category || 'other';
    if ($('prjCreateStage')) $('prjCreateStage').value = p.stage || 'idea';
    if ($('prjCreateTags')) $('prjCreateTags').value = (p.tags || []).join(', ');
    if ($('prjCreateLooking')) $('prjCreateLooking').value = p.looking_for || '';
    prjSetCoverUrl(p.cover_url || '');
    const btn = $('prjCreateSubmitBtn');
    if (btn) btn.textContent = 'Сохранить';
  } catch (e) {
    prjHideModal('prjCreateBackdrop');
    prjShowToast(e.message || 'Не удалось загрузить проект');
  } finally {
    prjModalSetLoading('prjCreateBackdrop', false);
  }
}

function prjOpenCreateProjectModal() {
  if (!resolveAuthToken()) {
    const msg = 'Войдите в аккаунт, чтобы создать проект';
    if (typeof mfToast === 'function') mfToast(msg, 'info');
    else alert(msg);
    return;
  }
  prjResetCreateForm();
  $('prjCreateMySpecLabel')?.classList.remove('is-hidden');
  $('prjCreateMySpec')?.classList.remove('is-hidden');
  prjShowModal('prjCreateBackdrop');
  setTimeout(() => $('prjCreateTitle')?.focus(), 50);
}

/* ── Post to feed ───────────────────────────────────────── */
async function prjPublishPost() {
  const input = $('prjPostInput');
  const content = input?.value.trim();
  if (!content) return;
  const p = prjState.currentProject;
  const btn = $('prjPostBtn');
  btn.disabled=true; btn.textContent='Публикация...';
  try {
    const d = await api('/project_posts.php', {method:'POST', body:JSON.stringify({
      action:     'create',
      project_id: p.id,
      type:       prjState.activePostType,
      content,
    })});
    input.value='';
    if(d.post) $('prjFeedList').insertBefore(prjRenderFeedPost(d.post), $('prjFeedList').firstChild);
  } catch(e){alert(e.message);}
  finally{btn.disabled=false;btn.textContent='Опубликовать';}
}

/* ── Roadmap / Milestones ───────────────────────────────── */
var ROADMAP_ICONS = { idea:'idea', mvp:'rocket', beta:'sparkles', launch:'trophy' };
var ROADMAP_KEYS  = { idea:'Идея', mvp:'MVP', beta:'Beta', launch:'Запуск' };
var MS_STATUS_LBL = { pending:'Ожидает', in_progress:'В работе', done:'Завершена' };
var roadmapState = { openMilestoneId: null, milestones: [], unlinked: [], pendingMilestoneId: null };
var ganttState = { scale: 'month' };
var rolesState = { roles: [], pendingRoleId: null };

function prjRoleStatusLabel(s) {
  return { open: 'Открыта', filled: 'Заполнена', closed: 'Закрыта' }[s] || s;
}

function prjPopulateSpecSelect(sel, value) {
  if (!sel) return;
  sel.innerHTML = '<option value="">Не указана</option>' +
    Object.entries(SPEC_LABELS).map(([k,v]) => `<option value="${k}" ${k===value?'selected':''}>${esc(v)}</option>`).join('');
}

function prjRenderRoleVacancy(r, showApply) {
  const spec = r.specialization ? SPEC_LABELS[r.specialization] || r.specialization : '';
  const pending = r.my_application === 'pending';
  const btn = showApply && r.status === 'open' && !pending
    ? `<button type="button" class="primary-button" style="padding:6px 12px;font-size:12px" data-apply-role="${r.id}">Откликнуться</button>`
    : pending ? `<span style="font-size:12px;color:#7c3aed;font-weight:600">⏳ Заявка отправлена</span>` : '';
  return `<div class="prj-role-vacancy">
    <div class="prj-role-vacancy-head">
      <div>
        <div class="prj-role-vacancy-title">${esc(r.title)}</div>
        ${spec ? `<div class="prj-role-vacancy-meta">${esc(spec)}</div>` : ''}
      </div>
      <span class="prj-role-status-${esc(r.status)}">${esc(prjRoleStatusLabel(r.status))}</span>
    </div>
    ${r.description ? `<div class="prj-role-vacancy-desc">${esc(r.description)}</div>` : ''}
    <div class="prj-role-vacancy-meta">${r.slots > 1 ? `${r.filled_count||0}/${r.slots} мест` : '1 место'}</div>
    ${btn}
  </div>`;
}

async function prjLoadProjectRoles() {
  const p = prjState.currentProject;
  if (!p?.id) return;
  try {
    const d = await api(`/project_roles.php?project_id=${p.id}`);
    rolesState.roles = d.roles || [];
    p.roles = rolesState.roles;
    p.open_roles = rolesState.roles.filter(r => r.status === 'open');
    p.open_roles_count = p.open_roles.length;
  } catch (_) {}
}

async function prjLoadRolesAdmin() {
  const p = prjState.currentProject;
  const box = $('prjRolesAdmin');
  if (!box || !p) return;
  const canManage = p.my_role === 'owner' || p.my_role === 'admin';
  box.classList.toggle('is-hidden', !canManage);
  if (!canManage) return;

  await prjLoadProjectRoles();
  box.innerHTML = `
    <div class="prj-roles-admin-head">
      <div class="prj-roles-admin-title">
        <span class="prj-roles-admin-ico" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
        </span>
        <span class="prj-roles-admin-title-txt">Открытые роли</span>
      </div>
      <button type="button" class="prj-roles-admin-add" id="prjAddRoleBtn">
        <span class="prj-roles-admin-add-plus" aria-hidden="true">+</span>
        <span>Роль</span>
      </button>
    </div>
    <div id="prjRolesList"></div>`;
  $('prjAddRoleBtn')?.addEventListener('click', () => prjOpenRoleModal(null));
  prjRenderRolesAdminList();
  prjLoadRoleApplications();
}

function prjRenderRolesAdminList() {
  const list = $('prjRolesList');
  if (!list) return;
  const roles = rolesState.roles || [];
  if (!roles.length) {
    list.innerHTML = '<p style="font-size:13px;color:var(--text-muted,#9ca3af)">Добавьте роли — Frontend, Designer, PM...</p>';
    return;
  }
  list.innerHTML = roles.map(r => {
    const spec = r.specialization ? SPEC_LABELS[r.specialization] || r.specialization : '—';
    return `<div class="prj-role-vacancy">
      <div class="prj-role-vacancy-head">
        <div>
          <div class="prj-role-vacancy-title">${esc(r.title)}</div>
          <div class="prj-role-vacancy-meta">${esc(spec)} · ${esc(prjRoleStatusLabel(r.status))} · ${r.filled_count||0}/${r.slots}</div>
        </div>
        <div style="display:flex;gap:6px">
          <button type="button" class="ghost-button" style="padding:4px 10px;font-size:12px" data-edit-role="${r.id}">✎</button>
          <button type="button" class="ghost-button" style="padding:4px 10px;font-size:12px;color:#dc2626" data-del-role="${r.id}">✕</button>
        </div>
      </div>
      ${r.description ? `<div class="prj-role-vacancy-desc">${esc(r.description)}</div>` : ''}
    </div>`;
  }).join('');
  list.querySelectorAll('[data-edit-role]').forEach(btn => {
    btn.addEventListener('click', () => {
      const role = roles.find(x => String(x.id) === btn.dataset.editRole);
      if (role) prjOpenRoleModal(role);
    });
  });
  list.querySelectorAll('[data-del-role]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Удалить роль?')) return;
      try {
        await api('/project_roles.php', { method:'POST', body: JSON.stringify({ action:'delete', id: parseInt(btn.dataset.delRole,10) }) });
        await prjLoadProjectRoles();
        prjRenderRolesAdminList();
        prjRenderOverview(prjState.currentProject);
      } catch(e) { alert(e.message); }
    });
  });
}

async function prjRenderRoleApplicationsContent() {
  const p = prjState.currentProject;
  const box = $('prjRoleApplications');
  if (!box || !p) return;
  const canManage = p.my_role === 'owner' || p.my_role === 'admin';
  if (!canManage || !prjRequestsOpen) {
    box.classList.add('is-hidden');
    return;
  }
  try {
    const d = await api(`/project_roles.php?project_id=${p.id}&applications=1`);
    const apps = d.applications || [];
    if (!apps.length) {
      box.innerHTML = '';
      box.classList.add('is-hidden');
      return;
    }
    box.classList.remove('is-hidden');
    box.innerHTML = `
      <div class="prj-requests-panel-head">
        <p class="prj-card-section-title" style="margin:0">📥 Заявки на роли (${apps.length})</p>
        <button type="button" class="ghost-button prj-requests-close" title="Скрыть">✕</button>
      </div>`;
    box.querySelector('.prj-requests-close')?.addEventListener('click', prjCloseRequestsPanel);
    apps.forEach(a => {
      const div = document.createElement('div');
      div.className = 'prj-join-req-item';
      const init = prjInitials(a.first_name, a.last_name);
      div.innerHTML = `
        <div class="prj-member-av-lg" style="width:36px;height:36px;font-size:13px" ${prjAvatarAttrs(a.user_id, a.avatar, a.first_name, a.last_name)}>${esc(init)}</div>
        <div class="prj-join-req-info">
          <div class="prj-join-req-name">${esc(a.first_name)} ${esc(a.last_name)} → ${esc(a.role_title)}</div>
          ${a.message ? `<div class="prj-join-req-msg">${esc(a.message.slice(0,100))}</div>` : ''}
        </div>
        <div class="prj-join-req-btns">
          <button class="primary-button" style="padding:6px 14px;font-size:13px" data-acc-role="${a.id}">✓</button>
          <button class="ghost-button" style="padding:6px 14px;font-size:13px" data-rej-role="${a.id}">✕</button>
        </div>`;
      div.querySelector('[data-acc-role]').addEventListener('click', async () => {
        await api('/project_roles.php', { method:'POST', body: JSON.stringify({ action:'handle_application', application_id: a.id, decision:'accept' }) });
        if (prjRequestsOpen) {
          await prjRenderRoleApplicationsContent();
          await prjRenderJoinRequestsContent();
        }
        prjLoadTeam(); prjLoadRolesAdmin();
      });
      div.querySelector('[data-rej-role]').addEventListener('click', async () => {
        await api('/project_roles.php', { method:'POST', body: JSON.stringify({ action:'handle_application', application_id: a.id, decision:'reject' }) });
        if (prjRequestsOpen) await prjRenderRoleApplicationsContent();
      });
      box.appendChild(div);
      prjSetupAvatar(div.querySelector('.prj-member-av-lg'), {
        userId: a.user_id,
        avatar: a.avatar,
        firstName: a.first_name,
        lastName: a.last_name,
      });
    });
  } catch (e) {
    box.classList.remove('is-hidden');
    box.innerHTML = `<p style="color:#dc2626;font-size:13px;margin:0">${esc(e.message)}</p>`;
  }
}

async function prjLoadRoleApplications() {
  if (prjRequestsOpen) await prjRenderRoleApplicationsContent();
}

async function prjOpenRoleModal(role) {
  prjShowModal('prjRoleBackdrop');
  prjModalSetLoading('prjRoleBackdrop', true);
  try {
    await prjLoadProjectRoles();
    $('prjRoleModalTitle').textContent = role ? 'Редактировать роль' : 'Новая роль';
    $('prjRoleEditId').value = role?.id || '';
    $('prjRoleTitle').value = role?.title || '';
    $('prjRoleDesc').value = role?.description || '';
    $('prjRoleSlots').value = role?.slots || 1;
    $('prjRoleStatus').value = role?.status || 'open';
    prjPopulateSpecSelect($('prjRoleSpec'), role?.specialization || '');
  } catch (e) {
    prjHideModal('prjRoleBackdrop');
    prjShowToast(e.message || 'Не удалось загрузить роли');
  } finally {
    prjModalSetLoading('prjRoleBackdrop', false);
  }
}

async function prjSaveRole() {
  const p = prjState.currentProject;
  const id = parseInt($('prjRoleEditId')?.value || '', 10) || 0;
  const payload = {
    title: $('prjRoleTitle')?.value.trim(),
    description: $('prjRoleDesc')?.value.trim(),
    specialization: $('prjRoleSpec')?.value || null,
    slots: parseInt($('prjRoleSlots')?.value || '1', 10) || 1,
    status: $('prjRoleStatus')?.value || 'open',
  };
  if (!payload.title) { alert('Укажите название роли'); return; }
  const btn = $('prjRoleSaveBtn');
  btn.disabled = true;
  try {
    if (id) {
      await api('/project_roles.php', { method:'POST', body: JSON.stringify({ action:'update', id, ...payload }) });
    } else {
      await api('/project_roles.php', { method:'POST', body: JSON.stringify({ action:'create', project_id: p.id, ...payload }) });
    }
    prjHideModal('prjRoleBackdrop');
    await prjLoadProjectRoles();
    prjRenderRolesAdminList();
    prjRenderOverview(p);
  } catch(e) { alert(e.message); }
  finally { btn.disabled = false; }
}

function roadmapIco(id, size = 24) {
  const img = mfIco(id, size);
  return img ? `<span class="mf-ico-inline prj-rm-ico">${img}</span>` : '';
}

var GANTT_MONTHS = ['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек'];

function prjGanttParseDate(s) {
  if (!s) return null;
  const d = new Date(String(s).slice(0, 10) + 'T12:00:00');
  return Number.isNaN(d.getTime()) ? null : d;
}

function prjGanttStartOfWeek(d) {
  const x = new Date(d);
  const day = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - day);
  x.setHours(12, 0, 0, 0);
  return x;
}

function prjGanttStartOfMonth(d) {
  return new Date(d.getFullYear(), d.getMonth(), 1, 12, 0, 0, 0);
}

function prjGanttFmtDate(d) {
  if (!d) return '—';
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Старт полоски: start_date → created_at (дата) → fallback */
function prjGanttMilestoneStartMs(m, fallbackMs) {
  const fromStart = prjGanttParseDate(m.start_date);
  if (fromStart) return fromStart.getTime();
  const fromCreated = prjGanttParseDate(m.created_at);
  if (fromCreated) return fromCreated.getTime();
  return fallbackMs;
}

function prjGanttMilestoneEndMs(m) {
  return prjGanttParseDate(m.target_date)?.getTime() ?? null;
}

function prjGanttBuildCols(minMs, maxMs, scale) {
  const rangeMs = maxMs - minMs;
  if (rangeMs <= 0) return [{ label: '—', widthPct: 100 }];
  const cols = [];
  if (scale === 'week') {
    let cur = prjGanttStartOfWeek(new Date(minMs));
    while (cur.getTime() < maxMs) {
      const segStart = Math.max(cur.getTime(), minMs);
      const next = new Date(cur);
      next.setDate(next.getDate() + 7);
      const segEnd = Math.min(next.getTime(), maxMs);
      const labelEnd = new Date(segEnd - 86400000);
      cols.push({
        label: `${new Date(segStart).getDate()}–${labelEnd.getDate()} ${GANTT_MONTHS[labelEnd.getMonth()]}`,
        widthPct: ((segEnd - segStart) / rangeMs) * 100,
      });
      cur = next;
    }
  } else {
    let cur = prjGanttStartOfMonth(new Date(minMs));
    while (cur.getTime() < maxMs) {
      const segStart = Math.max(cur.getTime(), minMs);
      const next = new Date(cur.getFullYear(), cur.getMonth() + 1, 1, 12, 0, 0, 0);
      const segEnd = Math.min(next.getTime(), maxMs);
      cols.push({
        label: `${GANTT_MONTHS[cur.getMonth()]} ${cur.getFullYear()}`,
        widthPct: ((segEnd - segStart) / rangeMs) * 100,
      });
      cur = next;
    }
  }
  return cols.length ? cols : [{ label: '—', widthPct: 100 }];
}

function prjGanttBarColor(status) {
  if (status === 'done') return '#10b981';
  if (status === 'in_progress') return '#7c3aed';
  return 'var(--border,#d1d5db)';
}

function prjDrawGanttDeps(minMs, maxMs, ganttTasks) {
  const wrap = $('prjGanttRows')?.closest('.prj-gantt-wrap');
  if (!wrap || !ganttTasks.length) return;
  wrap.querySelector('.prj-gantt-deps-svg')?.remove();

  const taskMap = new Map(tasksGetAllFlat().map(t => [Number(t.id), t]));
  const edges = [];
  ganttTasks.forEach(t => {
    tasksParseDependsOn(t).forEach(depId => {
      const dep = taskMap.get(Number(depId));
      if (dep) edges.push({ dep, target: t });
    });
  });
  if (!edges.length) return;

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'prj-gantt-deps-svg');
  const wrapRect = wrap.getBoundingClientRect();
  svg.setAttribute('width', String(wrap.scrollWidth));
  svg.setAttribute('height', String(wrap.scrollHeight));
  wrap.appendChild(svg);
  prjEnsureDepMarkers(svg);

  const barAnchor = (taskId, side) => {
    const bar = wrap.querySelector(`.prj-gantt-bar[data-task-id="${taskId}"]`);
    if (!bar) return null;
    const r = bar.getBoundingClientRect();
    return {
      x: side === 'right'
        ? r.right - wrapRect.left + wrap.scrollLeft - 1
        : r.left - wrapRect.left + wrap.scrollLeft + 1,
      y: r.top - wrapRect.top + wrap.scrollTop + r.height / 2,
    };
  };

  edges.forEach(({ dep, target }) => {
    const from = barAnchor(dep.id, 'right');
    const to = barAnchor(target.id, 'left');
    if (!from || !to) return;
    prjAppendDepPath(svg, from.x, from.y, to.x, to.y, dep, target, 'prj-dep-gantt');
  });
}

function prjRenderGantt() {
  const headerEl = $('prjGanttHeader');
  const rowsEl = $('prjGanttRows');
  if (!headerEl || !rowsEl) return;

  const milestones = (roadmapState.milestones || []).filter(m => m.target_date);
  const ganttTasks = tasksGetAllFlat().filter(t => t.due_date);

  if (!milestones.length && !ganttTasks.length) {
    headerEl.innerHTML = '';
    rowsEl.innerHTML = '<div class="prj-empty">Добавьте вехи с датой или задачи с дедлайном</div>';
    $('prjGanttRows')?.closest('.prj-gantt-wrap')?.querySelector('.prj-gantt-deps-svg')?.remove();
    return;
  }

  const projectStartMs = prjGanttParseDate(prjState.currentProject?.created_at)?.getTime() ?? Date.now();

  let minMs = Infinity;
  let maxMs = -Infinity;
  milestones.forEach(m => {
    const endMs = prjGanttMilestoneEndMs(m);
    const startMs = prjGanttMilestoneStartMs(m, projectStartMs);
    if (endMs != null) {
      maxMs = Math.max(maxMs, endMs);
      minMs = Math.min(minMs, endMs, startMs);
    }
  });
  ganttTasks.forEach(t => {
    const dueMs = prjGanttParseDate(t.due_date)?.getTime();
    if (dueMs != null) {
      minMs = Math.min(minMs, dueMs - 2 * 86400000);
      maxMs = Math.max(maxMs, dueMs);
    }
  });

  const padMs = 3 * 24 * 60 * 60 * 1000;
  minMs -= padMs;
  maxMs += padMs;
  if (!Number.isFinite(minMs) || !Number.isFinite(maxMs) || maxMs <= minMs) {
    headerEl.innerHTML = '';
    rowsEl.innerHTML = '<div class="prj-empty">Не удалось построить шкалу дат</div>';
    return;
  }

  const rangeMs = maxMs - minMs;
  const scale = ganttState.scale || 'month';
  const cols = prjGanttBuildCols(minMs, maxMs, scale);

  headerEl.innerHTML = cols.map(c =>
    `<div class="prj-gantt-col" style="flex:0 0 ${c.widthPct.toFixed(4)}%;max-width:${c.widthPct.toFixed(4)}%">${esc(c.label)}</div>`
  ).join('');

  const today = prjGanttParseDate(new Date().toISOString().slice(0, 10));
  const todayMs = today ? today.getTime() : null;
  const todayPct = todayMs != null && todayMs >= minMs && todayMs <= maxMs
    ? ((todayMs - minMs) / rangeMs) * 100
    : null;

  let rowsHtml = milestones.map(m => {
    const endMs = prjGanttMilestoneEndMs(m);
    if (endMs == null) return '';

    let barStartMs = prjGanttMilestoneStartMs(m, projectStartMs);
    let barEndMs = endMs;
    if (barStartMs > barEndMs) [barStartMs, barEndMs] = [barEndMs, barStartMs];

    const left = ((barStartMs - minMs) / rangeMs) * 100;
    const width = Math.max(((barEndMs - barStartMs) / rangeMs) * 100, 1.2);

    const status = m.status || 'pending';
    const color = prjGanttBarColor(status);
    const target = prjGanttParseDate(m.target_date);
    const isOverdue = today && target && target < today && status !== 'done';
    const pendingCls = status === 'pending' ? ' is-pending' : '';
    const startLabel = prjGanttFmtDate(new Date(barStartMs));
    const endLabel = prjGanttFmtDate(new Date(barEndMs));
    const tooltip = `${startLabel} — ${endLabel} · ${m.task_done || 0}/${m.task_total || 0} задач`;

    return `
      <div class="prj-gantt-row">
        <div class="prj-gantt-row-label" title="${esc(m.title || '')}">
          <span class="prj-gantt-row-title">${esc(m.title || 'Веха')}</span>
          <span class="prj-gantt-row-dates">${esc(startLabel)} — ${esc(endLabel)}</span>
        </div>
        <div class="prj-gantt-track">
          <div class="prj-gantt-bar${isOverdue ? ' is-overdue' : ''}${pendingCls}"
               style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%;background:${color}"
               data-ms-id="${m.id}"
               title="${esc(tooltip)}">${esc(m.title || '')}</div>
        </div>
      </div>`;
  }).join('');

  if (ganttTasks.length) {
    rowsHtml += `<div class="prj-gantt-section-label">Задачи</div>`;
    rowsHtml += ganttTasks.map(t => {
      const dueMs = prjGanttParseDate(t.due_date)?.getTime();
      if (dueMs == null) return '';
      const barStartMs = dueMs - 2 * 86400000;
      const barEndMs = dueMs;
      const left = ((barStartMs - minMs) / rangeMs) * 100;
      const width = Math.max(((barEndMs - barStartMs) / rangeMs) * 100, 1.2);
      const blocked = tasksIsBlocked(t);
      const color = t.status === 'done' ? '#10b981' : (blocked ? '#f59e0b' : '#6366f1');
      return `
        <div class="prj-gantt-row">
          <div class="prj-gantt-row-label" title="${esc(t.title || '')}">
            <span class="prj-gantt-row-title">${esc(t.title || 'Задача')}${blocked ? ' ⛓' : ''}</span>
            <span class="prj-gantt-row-dates">${esc(t.due_date)}</span>
          </div>
          <div class="prj-gantt-track">
            <div class="prj-gantt-bar prj-gantt-task-bar"
                 style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%;background:${color}"
                 data-task-id="${t.id}"
                 title="${esc(t.title || '')}">${esc(t.title || '')}</div>
          </div>
        </div>`;
    }).join('');
  }

  rowsEl.innerHTML = rowsHtml;
  rowsEl.querySelectorAll('.prj-gantt-today-line').forEach(el => el.remove());
  if (todayPct != null) {
    const line = document.createElement('div');
    line.className = 'prj-gantt-today-line';
    line.style.left = `calc(160px + (100% - 160px) * ${todayPct} / 100)`;
    rowsEl.prepend(line);
  }

  rowsEl.querySelectorAll('.prj-gantt-bar[data-ms-id]').forEach(bar => {
    bar.addEventListener('click', () => roadmapOpenMilestone(+bar.dataset.msId));
  });
  rowsEl.querySelectorAll('.prj-gantt-bar[data-task-id]').forEach(bar => {
    bar.addEventListener('click', () => {
      const task = tasksFindById(+bar.dataset.taskId);
      if (task) tasksOpenDetail(task);
    });
  });

  requestAnimationFrame(() => prjDrawGanttDeps(minMs, maxMs, ganttTasks));
}

async function roadmapEnsureLoaded(force) {
  if (!prjState.currentProject) return;
  const pid = prjState.currentProject.id;
  if (!force && prjState._loadedRoadmapFor === pid && roadmapState.milestones.length) return;
  try {
    const d = await api(`/project_milestones.php?project_id=${pid}`);
    roadmapState.milestones = d.milestones || [];
    roadmapState.unlinked   = d.unlinked_tasks || [];
    prjState._loadedRoadmapFor = pid;
    roadmapPopulateSelects();
  } catch (e) { /* ignore */ }
}

function roadmapPopulateSelects() {
  const opts = (roadmapState.milestones || []).map(m =>
    `<option value="${m.id}">${esc(m.title || ROADMAP_KEYS[m.stage_key] || '')}</option>`
  ).join('');
  ['prjTaskMilestone', 'prjTdMilestone'].forEach(id => {
    const sel = $(id);
    if (!sel) return;
    const cur = sel.value || '';
    sel.innerHTML = `<option value="">Без вехи</option>${opts}`;
    sel.value = cur;
  });
}

async function prjLoadRoadmap() {
  if (!prjState.currentProject) return;
  const el = $('prjRoadmapTimeline');
  if (el) el.innerHTML = '<div class="prj-loading">Загрузка...</div>';
  try {
    const d = await api(`/project_milestones.php?project_id=${prjState.currentProject.id}`);
    roadmapState.milestones = d.milestones || [];
    roadmapState.unlinked   = d.unlinked_tasks || [];
    prjState._loadedRoadmapFor = prjState.currentProject.id;
    if (d.project_stage && prjState.currentProject) prjState.currentProject.stage = d.project_stage;
    roadmapPopulateSelects();
    prjRenderRoadmap();
    if (prjState.innerTab === 'timeline') {
      if (prjState._loadedTasksFor !== prjState.currentProject.id) {
        try {
          const td = await api(`/project_tasks.php?project_id=${prjState.currentProject.id}`);
          prjState.tasks = td.columns || { backlog:[], todo:[], in_progress:[], review:[], done:[] };
          prjState._loadedTasksFor = prjState.currentProject.id;
        } catch (_) {}
      }
      prjRenderGantt();
    }
  } catch (e) {
    if (el) el.innerHTML = `<div class="prj-empty">Ошибка: ${esc(e.message)}</div>`;
  }
}

function prjRenderRoadmap() {
  const el = $('prjRoadmapTimeline');
  if (!el) return;
  const isMember = !!(prjState.currentProject?.my_role && prjState.currentProject.my_role !== 'viewer');
  const milestones = roadmapState.milestones || [];

  if (!milestones.length) {
    el.innerHTML = '<div class="prj-empty">Вехи не найдены</div>';
    return;
  }

  el.innerHTML = milestones.map((m, i) => {
    const stClass = m.status === 'done' ? 'is-done' : m.status === 'in_progress' ? 'is-active' : 'is-pending';
    const icon = roadmapIco(ROADMAP_ICONS[m.stage_key] || 'star');
    const dateStr = m.target_date
      ? `<span class="prj-rm-date">${roadmapIco('calendar', 13)} ${esc(m.target_date)}</span>`
      : '';
    const doneDate = m.completed_at
      ? `<span class="prj-rm-date prj-rm-date-done">${roadmapIco('thumb', 13)} ${esc(String(m.completed_at).slice(0, 10))}</span>`
      : '';
    const tasksHtml = (m.tasks || []).map(t => `
      <div class="prj-rm-task${t.status === 'done' ? ' is-done' : ''}" data-task-id="${t.id}">
        <span class="prj-rm-task-dot"></span>
        <span class="prj-rm-task-title">${esc(t.title)}</span>
        <span class="prj-rm-task-st">${esc(STA_LABELS[t.status] || t.status)}</span>
      </div>`).join('');

    const unlinkedOpts = (roadmapState.unlinked || []).length && isMember
      ? `<select class="prj-rm-link-sel" data-link-ms="${m.id}">
          <option value="">+ Привязать задачу</option>
          ${roadmapState.unlinked.map(t => `<option value="${t.id}">${esc(t.title)}</option>`).join('')}
        </select>`
      : '';

    const actions = isMember ? `
      <div class="prj-rm-actions">
        <button type="button" class="ghost-button" data-edit-ms="${m.id}">Изменить</button>
        ${m.status !== 'done' ? `<button type="button" class="ghost-button" data-complete-ms="${m.id}">Завершить</button>` : ''}
        <button type="button" class="ghost-button" data-new-task-ms="${m.id}">+ Задача</button>
        ${unlinkedOpts}
      </div>` : '';

    return `
      <div class="prj-rm-step ${stClass}" data-ms-id="${m.id}">
        <div class="prj-rm-node" data-edit-ms="${m.id}" title="${esc(MS_STATUS_LBL[m.status] || '')}">${icon}</div>
        <div class="prj-rm-step-body">
          <div class="prj-rm-step-key">Этап ${i + 1} · ${esc(ROADMAP_KEYS[m.stage_key] || m.stage_key)}</div>
          <h4 class="prj-rm-step-title">${esc(m.title)}</h4>
          <div class="prj-rm-step-date">${dateStr || doneDate || '&nbsp;'}</div>
          <div class="prj-rm-progress"><div class="prj-rm-progress-fill" style="width:${m.task_pct || 0}%"></div></div>
          <div class="prj-rm-progress-lbl">${m.task_done || 0}/${m.task_total || 0} задач</div>
          <div class="prj-rm-card">
            ${m.description ? `<p class="prj-rm-card-desc">${esc(m.description)}</p>` : ''}
            <div class="prj-rm-tasks">${tasksHtml || '<span style="font-size:12px;color:var(--text-muted,#9ca3af)">Нет задач</span>'}</div>
            ${actions}
          </div>
        </div>
      </div>`;
  }).join('');

  el.querySelectorAll('[data-edit-ms]').forEach(btn => {
    btn.addEventListener('click', () => roadmapOpenMilestone(+btn.dataset.editMs));
  });
  el.querySelectorAll('[data-complete-ms]').forEach(btn => {
    btn.addEventListener('click', () => roadmapCompleteMilestone(+btn.dataset.completeMs));
  });
  el.querySelectorAll('[data-new-task-ms]').forEach(btn => {
    btn.addEventListener('click', () => {
      roadmapState.pendingMilestoneId = +btn.dataset.newTaskMs;
      prjOpenCreateTaskModal({ milestoneId: roadmapState.pendingMilestoneId });
    });
  });
  el.querySelectorAll('.prj-rm-task').forEach(row => {
    row.addEventListener('click', () => {
      const taskId = +row.dataset.taskId;
      const task = findRoadmapTask(taskId);
      if (task) tasksOpenDetail(task);
    });
  });
  el.querySelectorAll('[data-link-ms]').forEach(sel => {
    sel.addEventListener('change', async () => {
      const taskId = +sel.value;
      const msId = +sel.dataset.linkMs;
      if (!taskId) return;
      sel.disabled = true;
      try {
        await api('/project_milestones.php', { method:'POST', body: JSON.stringify({ action:'link_task', milestone_id: msId, task_id: taskId }) });
        await prjLoadRoadmap();
    if (prjState.innerTab === 'calendar') prjLoadCalendar();
      } catch (e) { prjShowToast(e.message); }
      finally { sel.disabled = false; }
    });
  });

  const unlinkedWrap = $('prjRoadmapUnlinkedWrap');
  const unlinkedEl   = $('prjRoadmapUnlinked');
  const unlinked     = roadmapState.unlinked || [];
  if (unlinkedWrap && unlinkedEl) {
    unlinkedWrap.classList.toggle('is-hidden', !unlinked.length);
    unlinkedEl.innerHTML = unlinked.map(t =>
      `<button type="button" class="prj-rm-unlinked-chip" data-unlinked-task="${t.id}">${esc(t.title)}</button>`
    ).join('');
    unlinkedEl.querySelectorAll('[data-unlinked-task]').forEach(btn => {
      btn.addEventListener('click', () => {
        const task = unlinked.find(x => String(x.id) === btn.dataset.unlinkedTask);
        if (task) tasksOpenDetail(task);
      });
    });
  }
}

function findRoadmapTask(taskId) {
  for (const m of roadmapState.milestones || []) {
    const t = (m.tasks || []).find(x => String(x.id) === String(taskId));
    if (t) return t;
  }
  return (roadmapState.unlinked || []).find(x => String(x.id) === String(taskId)) || null;
}

function roadmapOpenMilestone(id) {
  const m = (roadmapState.milestones || []).find(x => +x.id === +id);
  if (!m) return;
  const isMember = !!(prjState.currentProject?.my_role && prjState.currentProject.my_role !== 'viewer');
  if (!isMember) return;
  roadmapState.openMilestoneId = id;
  if ($('prjMsModalTitle')) $('prjMsModalTitle').textContent = m.title || 'Веха';
  if ($('prjMsTitle')) $('prjMsTitle').value = m.title || '';
  if ($('prjMsDesc')) $('prjMsDesc').value = m.description || '';
  if ($('prjMsTarget')) $('prjMsTarget').value = m.target_date || '';
  if ($('prjMsStart')) $('prjMsStart').value = m.start_date || '';
  if ($('prjMsStatus')) $('prjMsStatus').value = m.status || 'pending';
  $('prjMsCompleteBtn')?.classList.toggle('is-hidden', m.status === 'done');
  prjShowModal('prjMilestoneBackdrop');
  window.MF_EMOJI?.initAll?.($('prjMilestoneBackdrop'));
}

async function roadmapSaveMilestone() {
  const id = roadmapState.openMilestoneId;
  if (!id) return;
  const btn = $('prjMsSaveBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Сохранение...'; }
  try {
    await api('/project_milestones.php', { method:'POST', body: JSON.stringify({
      action: 'update', id,
      title: $('prjMsTitle')?.value.trim(),
      description: $('prjMsDesc')?.value.trim(),
      target_date: $('prjMsTarget')?.value || null,
      start_date: $('prjMsStart')?.value || null,
      status: $('prjMsStatus')?.value,
    })});
    prjHideModal('prjMilestoneBackdrop');
    await prjLoadRoadmap();
    if (prjState.innerTab === 'calendar') prjLoadCalendar();
    prjShowToast('✓ Веха сохранена');
  } catch (e) { prjShowToast(e.message); }
  finally { if (btn) { btn.disabled = false; btn.textContent = 'Сохранить'; } }
}

async function roadmapCompleteMilestone(id, fromModal) {
  const msId = id || roadmapState.openMilestoneId;
  if (!msId) return;
  const postToFeed = confirm('Опубликовать milestone в ленте проекта?');
  try {
    await api('/project_milestones.php', { method:'POST', body: JSON.stringify({
      action: 'complete', id: msId, post_to_feed: postToFeed,
    })});
    if (fromModal) prjHideModal('prjMilestoneBackdrop');
    await prjLoadRoadmap();
    if (prjState.innerTab === 'calendar') prjLoadCalendar();
    if (prjState.currentProject) {
      const m = (roadmapState.milestones || []).find(x => +x.id === +msId);
      prjState.currentProject.stage = m?.stage_key === 'launch' ? 'launched' : (m?.stage_key || prjState.currentProject.stage);
      prjRenderDetailHeader(prjState.currentProject);
    }
    prjShowToast('✓ Веха завершена');
  } catch (e) { prjShowToast(e.message); }
}

/* ── Project calendar ───────────────────────────────────── */
var CAL_TYPE_LABELS = { deadline: 'Дедлайн', meeting: 'Встреча', stage: 'Этап' };
var CAL_MONTH_NAMES = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
var calState = { month: null, byDate: {}, selectedDate: null, editMeetingId: null };

function calLocalToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function calMonthKey(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function calFormatDayTitle(dateStr) {
  if (!dateStr) return 'Выберите день';
  const d = new Date(dateStr + 'T12:00:00');
  return d.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
}

function calFormatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function tasksFindById(taskId) {
  for (const col of Object.keys(prjState.tasks || {})) {
    const t = (prjState.tasks[col] || []).find(x => String(x.id) === String(taskId));
    if (t) return t;
  }
  return null;
}

async function prjLoadCalendar() {
  if (!prjState.currentProject) return;
  const p = prjState.currentProject;
  const isMember = !!(p.my_role && p.my_role !== 'viewer');
  $('prjCalAddMeeting')?.classList.toggle('is-hidden', !isMember);

  if (!calState.month) calState.month = new Date();
  const monthKey = calMonthKey(calState.month);
  if ($('prjCalMonthLabel')) {
    $('prjCalMonthLabel').textContent = `${CAL_MONTH_NAMES[calState.month.getMonth()]} ${calState.month.getFullYear()}`;
  }

  const grid = $('prjCalGrid');
  const dayList = $('prjCalDayList');
  if (grid) grid.innerHTML = '<div class="prj-loading">Загрузка...</div>';
  if (dayList) dayList.innerHTML = '<div class="prj-loading" style="padding:8px 0">Загрузка...</div>';

  try {
    const [, calData] = await Promise.all([
      prjEnsureWorkspaceData(),
      api(`/project_calendar.php?project_id=${p.id}&month=${monthKey}`),
    ]);
    calState.byDate = calData.by_date || {};
    const inCurrentMonth = (dateStr) => dateStr && dateStr.startsWith(monthKey);
    if (!inCurrentMonth(calState.selectedDate)) {
      const today = calLocalToday();
      calState.selectedDate = inCurrentMonth(today) ? today : `${monthKey}-01`;
    }
    calRenderGrid();
    calRenderDayPanel(calState.selectedDate);
  } catch (e) {
    if (grid) grid.innerHTML = `<div class="prj-empty">Ошибка: ${esc(e.message)}</div>`;
    if (dayList) dayList.innerHTML = `<p class="prj-cal-day-empty">Ошибка: ${esc(e.message)}</p>`;
  }
}

function calRenderGrid() {
  const grid = $('prjCalGrid');
  if (!grid || !calState.month) return;
  grid.innerHTML = '';

  const year = calState.month.getFullYear();
  const month = calState.month.getMonth();
  const first = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0).getDate();
  let startPad = first.getDay() - 1;
  if (startPad < 0) startPad = 6;

  const todayStr = calLocalToday();

  for (let i = 0; i < startPad; i++) {
    const pad = document.createElement('div');
    pad.className = 'prj-cal-cell prj-cal-cell-pad';
    grid.appendChild(pad);
  }

  for (let day = 1; day <= lastDay; day++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const items = calState.byDate[dateStr] || [];
    const types = new Set(items.map(it => it.type));
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'prj-cal-cell';
    if (dateStr === todayStr) cell.classList.add('is-today');
    if (dateStr === calState.selectedDate) cell.classList.add('is-selected');
    cell.dataset.date = dateStr;
    cell.innerHTML = `
      <span class="prj-cal-day-num">${day}</span>
      <span class="prj-cal-dots">
        ${types.has('deadline') ? '<i class="prj-cal-dot prj-cal-dot-deadline"></i>' : ''}
        ${types.has('meeting') ? '<i class="prj-cal-dot prj-cal-dot-meeting"></i>' : ''}
        ${types.has('stage') ? '<i class="prj-cal-dot prj-cal-dot-stage"></i>' : ''}
      </span>`;
    cell.addEventListener('click', () => {
      calState.selectedDate = dateStr;
      grid.querySelectorAll('.prj-cal-cell.is-selected').forEach(el => el.classList.remove('is-selected'));
      cell.classList.add('is-selected');
      calRenderDayPanel(dateStr);
    });
    grid.appendChild(cell);
  }
}

function calRenderDayPanel(dateStr) {
  const list = $('prjCalDayList');
  const title = $('prjCalDayTitle');
  if (!list || !title) return;
  title.textContent = calFormatDayTitle(dateStr);
  const items = calState.byDate[dateStr] || [];
  if (!items.length) {
    list.innerHTML = '<p class="prj-cal-day-empty">На этот день ничего не запланировано</p>';
    return;
  }
  list.innerHTML = '';
  items.forEach(item => {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = `prj-cal-item prj-cal-item-${item.type}`;
    const phaseLabel = item.phase === 'start' ? ' · начало' : (item.phase === 'end' ? ' · конец' : '');
    const timeStr = item.starts_at ? calFormatTime(item.starts_at) : '';
    const meta = [timeStr, item.assignee, item.status && item.type === 'deadline' ? (STA_LABELS[item.status] || item.status) : '']
      .filter(Boolean).join(' · ');
    const partCount = item.participants?.length;
    row.innerHTML = `
      <span class="prj-cal-item-type">${esc(CAL_TYPE_LABELS[item.type] || item.type)}${esc(phaseLabel)}</span>
      <span class="prj-cal-item-title">${esc(item.title || 'Без названия')}</span>
      ${meta ? `<span class="prj-cal-item-meta">${esc(meta)}</span>` : ''}
      ${partCount ? `<span class="prj-cal-item-meta">${mfIco('people',12)} ${partCount}</span>` : ''}`;
    row.addEventListener('click', () => calOpenItem(item));
    list.appendChild(row);
  });
}

async function calOpenItem(item) {
  if (item.type === 'deadline' && item.task_id) {
    await prjEnsureWorkspaceData(true);
    let task = tasksFindById(item.task_id);
    if (!task) {
      task = {
        id: item.task_id,
        title: item.title,
        status: item.status || 'backlog',
        priority: item.priority || 'medium',
        due_date: item.date,
        milestone_id: item.milestone_id || null,
      };
    }
    await tasksOpenDetail(task);
    return;
  }
  if (item.type === 'stage' && item.milestone_id) {
    await roadmapEnsureLoaded(true);
    roadmapOpenMilestone(item.milestone_id);
    return;
  }
  if (item.type === 'meeting' && item.meeting_id) {
    await calOpenMeetingModal(item);
  }
}

async function calLoadMembersForMeeting() {
  if (!prjState.currentProject) return [];
  await tasksLoadMembers(prjState.currentProject.id);
  return taskState.membersCache;
}

function calRenderMeetingParticipants(selectedIds) {
  const wrap = $('prjMeetParticipants');
  if (!wrap) return;
  const ids = new Set((selectedIds || []).map(String));
  wrap.innerHTML = '';
  (taskState.membersCache || []).forEach(m => {
    const lbl = document.createElement('label');
    lbl.className = 'prj-meet-participant';
    lbl.innerHTML = `
      <input type="checkbox" value="${m.user_id}" ${ids.has(String(m.user_id)) ? 'checked' : ''}>
      <span>${esc(`${m.first_name} ${m.last_name}`)}</span>`;
    wrap.appendChild(lbl);
  });
  if (!wrap.children.length) {
    wrap.innerHTML = '<p class="prj-cal-day-empty">Нет участников команды</p>';
  }
}

async function calOpenMeetingModal(item, presetDate) {
  const isMember = !!(prjState.currentProject?.my_role && prjState.currentProject.my_role !== 'viewer');
  if (!isMember && !item) return;
  await calLoadMembersForMeeting();
  calState.editMeetingId = item?.meeting_id || null;
  if ($('prjMeetModalTitle')) $('prjMeetModalTitle').textContent = item ? 'Встреча' : 'Новая встреча';
  if ($('prjMeetTitle')) $('prjMeetTitle').value = item?.title || '';
  if ($('prjMeetDesc')) $('prjMeetDesc').value = item?.description || '';
  if ($('prjMeetLink')) $('prjMeetLink').value = item?.meeting_link || '';
  const dateVal = item?.date || presetDate || calState.selectedDate || new Date().toISOString().slice(0, 10);
  if ($('prjMeetDate')) $('prjMeetDate').value = dateVal;
  if ($('prjMeetStart')) {
    $('prjMeetStart').value = item?.starts_at ? calFormatTime(item.starts_at) : '12:00';
  }
  if ($('prjMeetEnd')) {
    $('prjMeetEnd').value = item?.ends_at ? calFormatTime(item.ends_at) : '';
  }
  const partIds = (item?.participants || []).map(p => p.id);
  calRenderMeetingParticipants(partIds);
  $('prjMeetDeleteBtn')?.classList.toggle('is-hidden', !item);
  $('prjMeetSaveBtn')?.classList.toggle('is-hidden', !isMember);
  prjShowModal('prjMeetingBackdrop');
}

async function calSaveMeeting() {
  if (!prjState.currentProject) return;
  const title = $('prjMeetTitle')?.value.trim();
  const date = $('prjMeetDate')?.value;
  const start = $('prjMeetStart')?.value || '12:00';
  if (!title || !date) {
    prjShowToast('Укажите название и дату');
    return;
  }
  const startsAt = `${date} ${start}`;
  const endTime = $('prjMeetEnd')?.value;
  const endsAt = endTime ? `${date} ${endTime}` : null;
  const participantIds = [...($('prjMeetParticipants')?.querySelectorAll('input:checked') || [])].map(el => +el.value);
  const btn = $('prjMeetSaveBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Сохранение...'; }
  try {
    if (calState.editMeetingId) {
      await api('/project_calendar.php', { method:'POST', body: JSON.stringify({
        action: 'update_meeting',
        id: calState.editMeetingId,
        title,
        description: $('prjMeetDesc')?.value.trim() || '',
        starts_at: startsAt,
        ends_at: endsAt,
        meeting_link: $('prjMeetLink')?.value.trim() || null,
        participant_ids: participantIds,
      })});
    } else {
      await api('/project_calendar.php', { method:'POST', body: JSON.stringify({
        action: 'create_meeting',
        project_id: prjState.currentProject.id,
        title,
        description: $('prjMeetDesc')?.value.trim() || '',
        starts_at: startsAt,
        ends_at: endsAt,
        meeting_link: $('prjMeetLink')?.value.trim() || null,
        participant_ids: participantIds,
      })});
    }
    prjHideModal('prjMeetingBackdrop');
    calState.selectedDate = date;
    await prjLoadCalendar();
    calRenderDayPanel(date);
    prjShowToast('✓ Встреча сохранена');
  } catch (e) {
    prjShowToast(e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Сохранить'; }
  }
}

async function calDeleteMeeting() {
  if (!calState.editMeetingId || !confirm('Удалить встречу?')) return;
  try {
    await api('/project_calendar.php', { method:'POST', body: JSON.stringify({
      action: 'delete_meeting',
      id: calState.editMeetingId,
    })});
    prjHideModal('prjMeetingBackdrop');
    await prjLoadCalendar();
    if (calState.selectedDate) calRenderDayPanel(calState.selectedDate);
    prjShowToast('Встреча удалена');
  } catch (e) {
    prjShowToast(e.message);
  }
}

/* ── Feature ideas / voting ─────────────────────────────── */
var FR_STATUS_LABELS = {
  proposed: 'Предложено',
  reviewing: 'На рассмотрении',
  in_progress: 'В работе',
  done: 'Готово',
  declined: 'Отклонено',
};
var FR_STATUS_CLASS = {
  proposed: 'fr-st-proposed',
  reviewing: 'fr-st-reviewing',
  in_progress: 'fr-st-progress',
  done: 'fr-st-done',
  declined: 'fr-st-declined',
};
var frState = { scope: 'platform', ideas: [], createProjectId: null };

var FR_BOARD_ICON_ATTRS = 'viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
var FR_BOARD_COLUMNS = [
  {
    status: 'proposed',
    hint: 'Голосуйте за то, что нужно вам, или предложите своё.',
    emptyHint: 'Будьте первым — опишите, что сделает mendflow лучше.',
    icon: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 1 3.6 10.8c-.8.6-1.3 1.4-1.4 2.2H9.8c-.1-.8-.6-1.6-1.4-2.2A6 6 0 0 1 12 3z"/>',
  },
  {
    status: 'reviewing',
    hint: 'Команда обсуждает эти идеи.',
    icon: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
  },
  {
    status: 'in_progress',
    hint: 'Уже делаем.',
    icon: '<path d="M14.7 6.3a4 4 0 0 0-5.2 5.2L3 18l3 3 6.5-6.5a4 4 0 0 0 5.2-5.2l-2.6 2.6-2.5-.5-.5-2.5z"/>',
  },
  {
    status: 'done',
    hint: 'Выпущено благодаря сообществу.',
    icon: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  },
];
var FR_BOARD_DESC_LIMIT = 160;

function frRenderBoardCard(idea) {
  const card = document.createElement('article');
  card.className = 'fr-board-card';
  card.dataset.ideaId = idea.id;
  const desc = idea.description || '';
  const isLong = desc.length > FR_BOARD_DESC_LIMIT;
  const modBtn = idea.can_moderate
    ? `<button type="button" class="fr-board-card-link" data-fr-status>Статус</button>`
    : '';
  const delBtn = (idea.is_author || idea.can_moderate)
    ? `<button type="button" class="fr-board-card-link" data-fr-del>Удалить</button>`
    : '';
  card.innerHTML = `
    <h3 class="fr-board-card-title">${esc(idea.title)}</h3>
    ${desc ? `<p class="fr-board-card-desc${isLong ? ' is-clamped' : ''}">${esc(desc)}</p>` : ''}
    ${isLong ? `<button type="button" class="fr-board-card-link" data-fr-more aria-expanded="false">Показать полностью</button>` : ''}
    ${idea.status === 'declined' && idea.decline_reason ? `<p class="fr-decline-reason">${esc(idea.decline_reason)}</p>` : ''}
    <p class="fr-board-card-meta">${esc(idea.author || 'Автор')} · ${esc(idea.time_ago || '')}</p>
    <div class="fr-board-card-foot">
      <button type="button" class="fr-board-vote ${idea.i_voted ? 'is-voted' : ''}" data-fr-vote aria-pressed="${idea.i_voted ? 'true' : 'false'}" aria-label="Голосовать за идею, голосов: ${idea.votes || 0}">
        <span aria-hidden="true">▲</span> ${idea.votes || 0}
      </button>
      ${modBtn || delBtn ? `<span class="fr-board-card-actions">${modBtn}${delBtn}</span>` : ''}
    </div>`;
  card.querySelector('[data-fr-vote]').addEventListener('click', () => frToggleVote(idea.id));
  card.querySelector('[data-fr-status]')?.addEventListener('click', () => frOpenStatusModal(idea));
  card.querySelector('[data-fr-del]')?.addEventListener('click', () => frDeleteIdea(idea.id));
  card.querySelector('[data-fr-more]')?.addEventListener('click', e => {
    const clamped = card.querySelector('.fr-board-card-desc').classList.toggle('is-clamped');
    e.currentTarget.textContent = clamped ? 'Показать полностью' : 'Свернуть';
    e.currentTarget.setAttribute('aria-expanded', clamped ? 'false' : 'true');
  });
  return card;
}

function frOpenPlatformCreate() {
  frState.scope = 'platform';
  frState.createProjectId = null;
  frOpenCreateModal();
}

function frRenderBoard(listEl, ideas) {
  const declinedWasOpen = !!listEl.querySelector('.fr-board-declined')?.open;
  // После голосования порядок пересчитывается здесь; sort стабилен, при равенстве остаётся порядок API.
  const byStatus = status => ideas
    .filter(i => i.status === status)
    .sort((a, b) => (b.votes || 0) - (a.votes || 0));

  const board = document.createElement('div');
  board.className = 'fr-board';
  FR_BOARD_COLUMNS.forEach(col => {
    const items = byStatus(col.status);
    const column = document.createElement('section');
    column.className = `fr-board-col fr-board-col--${col.status}`;
    column.innerHTML = `
      <header class="fr-board-col-head">
        <span class="fr-board-pill">
          <span class="fr-board-pill-icon" aria-hidden="true"><svg ${FR_BOARD_ICON_ATTRS}>${col.icon}</svg></span>
          <h2>${esc(FR_STATUS_LABELS[col.status])}</h2>
        </span>
        <span class="fr-board-count" aria-label="Идей: ${items.length}">${items.length}</span>
      </header>
      <p class="fr-board-col-hint">${esc((!items.length && col.emptyHint) || col.hint)}</p>
      <div class="fr-board-col-body${items.length ? '' : ' is-empty'}"></div>`;
    const body = column.querySelector('.fr-board-col-body');
    items.forEach(idea => body.appendChild(frRenderBoardCard(idea)));
    if (col.status === 'proposed') {
      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'fr-board-add';
      add.innerHTML = '<span aria-hidden="true">+</span> Новая идея';
      add.addEventListener('click', frOpenPlatformCreate);
      column.appendChild(add);
    }
    board.appendChild(column);
  });

  listEl.innerHTML = '';
  listEl.appendChild(board);

  const declined = byStatus('declined');
  if (declined.length) {
    const details = document.createElement('details');
    details.className = 'fr-board-declined';
    details.open = declinedWasOpen;
    details.innerHTML = `<summary>${esc(FR_STATUS_LABELS.declined)} · ${declined.length}</summary><div class="fr-board-declined-list"></div>`;
    const declinedList = details.querySelector('.fr-board-declined-list');
    declined.forEach(idea => declinedList.appendChild(frRenderBoardCard(idea)));
    listEl.appendChild(details);
  }
}

function frEmptyStateHtml({ iconId, variant, title, hint, btnId, btnLabel }) {
  const mod = variant || iconId || 'sparkles';
  return `
    <div class="fr-empty-state">
      <div class="fr-empty-state-icon fr-empty-state-icon--${esc(mod)}" aria-hidden="true">
        <div class="fr-empty-state-icon-ring"></div>
        <div class="fr-empty-state-icon-orb fr-empty-state-icon-orb--a"></div>
        <div class="fr-empty-state-icon-orb fr-empty-state-icon-orb--b"></div>
        <span class="fr-empty-state-icon-glyph" data-mf-ico="${esc(iconId || 'sparkles')}" data-mf-ico-size="44"></span>
      </div>
      <h3>${title}</h3>
      <p>${hint}</p>
      ${btnId ? `<button type="button" class="primary-button fr-catalog-create" id="${btnId}">${btnLabel || ''}</button>` : ''}
    </div>`;
}

function frLoadingHtml() {
  return `<div class="fr-loading fr-loading--hero"><div class="fr-loading-pulse" aria-hidden="true"></div><p>Загрузка…</p></div>`;
}

function frAttachIcons(el) {
  if (!el) return;
  window.MF_EMOJI?.attachIcons?.(el);
}

function frRenderIdeaCard(idea) {
  const card = document.createElement('article');
  card.className = `fr-idea-card fr-idea-card--${esc(idea.status || 'proposed')}`;
  card.dataset.ideaId = idea.id;
  const modBtns = idea.can_moderate
    ? `<button type="button" class="ghost-button fr-mod-btn" data-fr-status="${idea.id}">Статус</button>`
    : '';
  const delBtn = (idea.is_author || idea.can_moderate)
    ? `<button type="button" class="ghost-button fr-del-btn" data-fr-del="${idea.id}">Удалить</button>`
    : '';
  card.innerHTML = `
    <div class="fr-idea-glow" aria-hidden="true"></div>
    <div class="fr-idea-accent" aria-hidden="true"></div>
    <div class="fr-idea-shimmer" aria-hidden="true"></div>
    <div class="fr-idea-top">
      <button type="button" class="fr-vote-btn ${idea.i_voted ? 'is-voted' : ''}" data-fr-vote="${idea.id}" aria-label="Голосовать">
        <span class="fr-vote-glow" aria-hidden="true"></span>
        <span class="fr-vote-arrow">▲</span>
        <span class="fr-vote-count">${idea.votes || 0}</span>
      </button>
      <div class="fr-idea-main">
        <div class="fr-idea-head">
          <h3 class="fr-idea-title">${esc(idea.title)}</h3>
          <span class="fr-status-pill ${FR_STATUS_CLASS[idea.status] || ''}">${esc(FR_STATUS_LABELS[idea.status] || idea.status)}</span>
        </div>
        ${idea.description ? `<p class="fr-idea-desc">${esc(idea.description)}</p>` : ''}
        ${idea.status === 'declined' && idea.decline_reason ? `<p class="fr-decline-reason">${esc(idea.decline_reason)}</p>` : ''}
        <div class="fr-idea-meta">
          <span class="fr-idea-author">${esc(idea.author || 'Автор')}</span>
          <span class="fr-idea-meta-dot">·</span>
          <span>${esc(idea.time_ago || '')}</span>
        </div>
      </div>
    </div>
    ${modBtns || delBtn ? `<div class="fr-idea-actions">${modBtns}${delBtn}</div>` : ''}`;
  card.querySelector('[data-fr-vote]')?.addEventListener('click', () => frToggleVote(idea.id));
  card.querySelector('[data-fr-status]')?.addEventListener('click', () => frOpenStatusModal(idea));
  card.querySelector('[data-fr-del]')?.addEventListener('click', () => frDeleteIdea(idea.id));
  return card;
}

function frRenderList(listEl, ideas, opts = {}) {
  if (!listEl) return;
  if (opts.scope === 'platform') {
    frRenderBoard(listEl, ideas);
    return;
  }
  listEl.innerHTML = '';
  if (!ideas.length) {
    listEl.innerHTML = frEmptyStateHtml({
      iconId: 'sparkles',
      variant: 'sparkles',
      title: 'Пока нет идей',
      hint: 'Будьте первым — опишите улучшение, которое сделает Mendflow лучше',
      btnId: opts.showCreate ? 'frEmptyCreateBtn' : '',
      btnLabel: '+ Предложить идею',
    });
    if (opts.showCreate) {
      $('frEmptyCreateBtn')?.addEventListener('click', () => {
        frState.scope = opts.scope || 'platform';
        frState.createProjectId = opts.projectId || null;
        frOpenCreateModal();
      });
    }
    frAttachIcons(listEl);
    return;
  }
  ideas.forEach(idea => listEl.appendChild(frRenderIdeaCard(idea)));
}

async function frLoadPlatformIdeas() {
  const list = $('frPlatformList');
  frState.scope = 'platform';
  frState.createProjectId = null;
  const frCacheKey = 'ideas_platform';
  if (window.MF_CACHE) {
    const cached = window.MF_CACHE.peek(frCacheKey);
    if (cached && cached.length) {
      frState.ideas = cached;
      frRenderList(list, frState.ideas, { showCreate: true, scope: 'platform' });
    } else if (list) {
      list.innerHTML = frLoadingHtml();
    }
  } else if (list) {
    list.innerHTML = frLoadingHtml();
  }
  try {
    const d = await api('/feature_requests.php?platform=1');
    frState.ideas = d.ideas || [];
    if (window.MF_CACHE) window.MF_CACHE.set(frCacheKey, [...frState.ideas]);
    frRenderList(list, frState.ideas, { showCreate: true, scope: 'platform' });
  } catch (e) {
    if (frState.ideas?.length) return;
    if (list) {
      list.innerHTML = frEmptyStateHtml({
        iconId: 'alarm',
        variant: 'error',
        title: 'Не удалось загрузить',
        hint: esc(e.message || 'Попробуйте обновить страницу'),
      });
      frAttachIcons(list);
    }
  }
}

async function frLoadProjectIdeas() {
  if (!prjState.currentProject) return;
  const list = $('frProjectList');
  if (list) list.innerHTML = frLoadingHtml();
  frState.scope = 'project';
  frState.createProjectId = prjState.currentProject.id;
  try {
    const d = await api(`/feature_requests.php?project_id=${prjState.currentProject.id}`);
    frState.ideas = d.ideas || [];
    frRenderList(list, frState.ideas, {
      showCreate: true,
      scope: 'project',
      projectId: prjState.currentProject.id,
    });
  } catch (e) {
    if (list) {
      list.innerHTML = frEmptyStateHtml({
        iconId: 'alarm',
        variant: 'error',
        title: 'Ошибка загрузки',
        hint: esc(e.message || ''),
      });
      frAttachIcons(list);
    }
  }
}

function frOpenCreateModal() {
  if (frState.scope === 'project' && !prjIsProjectMember(prjState.currentProject)) {
    prjShowToast('Только участники проекта');
    return;
  }
  if (!currentToken && frState.scope === 'platform') {
    prjShowToast('Войдите, чтобы предложить идею');
    return;
  }
  if ($('frCreateModalTitle')) {
    $('frCreateModalTitle').textContent = frState.scope === 'project'
      ? 'Идея для проекта'
      : 'Идея для Mendflow';
  }
  if ($('frCreateTitle')) $('frCreateTitle').value = '';
  if ($('frCreateDesc')) $('frCreateDesc').value = '';
  prjShowModal('frCreateBackdrop');
  $('frCreateTitle')?.focus();
}

async function frSubmitCreate() {
  const title = $('frCreateTitle')?.value.trim();
  if (!title) { $('frCreateTitle')?.focus(); return; }
  const btn = $('frCreateSubmitBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Публикация...'; }
  try {
    const body = {
      action: 'create',
      title,
      description: $('frCreateDesc')?.value.trim() || '',
    };
    if (frState.createProjectId) body.project_id = frState.createProjectId;
    await api('/feature_requests.php', { method: 'POST', body: JSON.stringify(body) });
    prjHideModal('frCreateBackdrop');
    if (frState.scope === 'project') frLoadProjectIdeas();
    else frLoadPlatformIdeas();
    prjShowToast('✓ Идея опубликована');
  } catch (e) {
    prjShowToast(e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Опубликовать'; }
  }
}

async function frToggleVote(ideaId) {
  if (!currentToken) { prjShowToast('Войдите, чтобы голосовать'); return; }
  try {
    const d = await api('/feature_requests.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'vote', id: ideaId }),
    });
    const idea = d.idea;
    if (idea) {
      frState.ideas = frState.ideas.map(i => String(i.id) === String(ideaId) ? idea : i);
      const list = frState.scope === 'project' ? $('frProjectList') : $('frPlatformList');
      const opts = frState.scope === 'project'
        ? { showCreate: true, scope: 'project', projectId: frState.createProjectId }
        : { showCreate: true, scope: 'platform' };
      frRenderList(list, frState.ideas, opts);
    }
  } catch (e) {
    prjShowToast(e.message);
  }
}

function frOpenStatusModal(idea) {
  if ($('frStatusIdeaId')) $('frStatusIdeaId').value = idea.id;
  if ($('frStatusSelect')) $('frStatusSelect').value = idea.status || 'proposed';
  if ($('frDeclineReason')) $('frDeclineReason').value = idea.decline_reason || '';
  frToggleDeclineField();
  prjShowModal('frStatusBackdrop');
}

function frToggleDeclineField() {
  const st = $('frStatusSelect')?.value;
  $('frDeclineWrap')?.classList.toggle('is-hidden', st !== 'declined');
}

async function frSaveStatus() {
  const id = parseInt($('frStatusIdeaId')?.value || '', 10);
  const status = $('frStatusSelect')?.value;
  if (!id || !status) return;
  const declineReason = $('frDeclineReason')?.value.trim() || '';
  if (status === 'declined' && !declineReason) {
    prjShowToast('Укажите причину отклонения');
    return;
  }
  const btn = $('frStatusSaveBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Сохранение...'; }
  try {
    await api('/feature_requests.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'update_status', id, status, decline_reason: declineReason }),
    });
    prjHideModal('frStatusBackdrop');
    if (frState.scope === 'project') frLoadProjectIdeas();
    else frLoadPlatformIdeas();
    prjShowToast('✓ Статус обновлён');
  } catch (e) {
    prjShowToast(e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Сохранить'; }
  }
}

async function frDeleteIdea(ideaId) {
  if (!confirm('Удалить идею?')) return;
  try {
    await api('/feature_requests.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'delete', id: ideaId }),
    });
    if (frState.scope === 'project') frLoadProjectIdeas();
    else frLoadPlatformIdeas();
    prjShowToast('Идея удалена');
  } catch (e) {
    prjShowToast(e.message);
  }
}

function attachFeatureIdeasEvents() {
  $('frPlatformCreateBtn')?.addEventListener('click', frOpenPlatformCreate);
  $('frProjectCreateBtn')?.addEventListener('click', () => {
    frState.scope = 'project';
    frState.createProjectId = prjState.currentProject?.id || null;
    frOpenCreateModal();
  });
  $('frCreateCloseBtn')?.addEventListener('click', () => prjHideModal('frCreateBackdrop'));
  $('frCreateCancelBtn')?.addEventListener('click', () => prjHideModal('frCreateBackdrop'));
  $('frCreateSubmitBtn')?.addEventListener('click', frSubmitCreate);
  $('frCreateBackdrop')?.addEventListener('click', e => {
    if (e.target.id === 'frCreateBackdrop') prjHideModal('frCreateBackdrop');
  });
  $('frStatusCloseBtn')?.addEventListener('click', () => prjHideModal('frStatusBackdrop'));
  $('frStatusCancelBtn')?.addEventListener('click', () => prjHideModal('frStatusBackdrop'));
  $('frStatusSaveBtn')?.addEventListener('click', frSaveStatus);
  $('frStatusSelect')?.addEventListener('change', frToggleDeclineField);
  $('frStatusBackdrop')?.addEventListener('click', e => {
    if (e.target.id === 'frStatusBackdrop') prjHideModal('frStatusBackdrop');
  });
}

/* ── Career / jobs ──────────────────────────────────────── */
var JOB_SPEC_LABELS = {
  frontend: 'Frontend', backend: 'Backend', fullstack: 'Fullstack',
  designer: 'Design', product_manager: 'Product', ml_engineer: 'ML',
  analyst: 'Analyst', qa: 'QA', marketing: 'Marketing', other: 'Другое',
};
var JOB_STATUS_LABELS = {
  draft: 'Черновик', open: 'Открыта', closed: 'Закрыта',
  pending: 'Отправлен', reviewing: 'На рассмотрении',
  offer: 'Оффер', accepted: 'Принят', rejected: 'Отклонён',
};
var JOB_APP_STATUS_CLASS = {
  pending: 'career-st-pending', reviewing: 'career-st-reviewing',
  offer: 'career-st-offer', accepted: 'career-st-accepted', rejected: 'career-st-rejected',
};
var careerState = { tab: 'feed', vacancies: [], currentVacancy: null, _filterTimer: null };

function careerFormatLabel(v) {
  return { office: 'Office', remote: 'Remote', hybrid: 'Hybrid' }[v] || v || '';
}

var CAREER_EMPTY_ICONS = {
  building: '<path d="M4 20V9.5L12 4l8 5.5V20z"/><path d="M9 20v-6h6v6M3 20h18"/>',
  compose: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6"/><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5c1.9.8 3 2.8 3 5.5"/>',
  rocket: '<path d="M12 3c3.5 2 5 5.5 5 9l-2 4H9l-2-4c0-3.5 1.5-7 5-9z"/><circle cx="12" cy="10" r="1.8"/><path d="M9.5 19.5L12 22l2.5-2.5"/>',
  alarm: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5M12 16v.5"/>',
};

function careerEmptyStateHtml({ iconId, variant, title, hint, btnId, btnLabel, btnClass }) {
  const icon = CAREER_EMPTY_ICONS[iconId] || CAREER_EMPTY_ICONS.building;
  return `
    <div class="career-empty-state career-empty-state--${esc(variant || iconId || 'building')}">
      <div class="career-empty-state-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${icon}</svg>
      </div>
      <h3>${title}</h3>
      <p>${hint}</p>
      ${btnId ? `<button type="button" class="${btnClass || 'primary-button career-catalog-create'}" id="${btnId}">${btnLabel || ''}</button>` : ''}
    </div>`;
}

function careerLoadingHtml() {
  return `<div class="career-loading career-loading--hero"><div class="career-loading-pulse" aria-hidden="true"></div><p>Загрузка…</p></div>`;
}

function careerAttachIcons(el) {
  if (!el) return;
  window.MF_EMOJI?.attachIcons?.(el);
}

function careerUpdateRoleUI() {
  const isCo = isCompanyAccount();
  const isUni = isUniversityAccount();
  const isStudent = !isCo && !isUni;
  $('careerCreateVacancyBtn')?.classList.toggle('is-hidden', !isCo);
  $('careerCompanyAppsBtn')?.classList.toggle('is-hidden', !isCo);
  $('careerMyAppsBtn')?.classList.toggle('is-hidden', !isStudent);
  document.querySelector('[data-career-tab="my_apps"]')?.classList.toggle('is-hidden', !isStudent);
  document.querySelector('[data-career-tab="company"]')?.classList.toggle('is-hidden', !isCo);
  document.querySelector('[data-career-tab="uni_stats"]')?.classList.toggle('is-hidden', !isUni);
  if (isCo && careerState.tab === 'my_apps') careerState.tab = 'company';
  if (isUni && !['feed', 'uni_stats'].includes(careerState.tab)) careerState.tab = 'uni_stats';
  if (isStudent && careerState.tab === 'company') careerState.tab = 'feed';
}

function careerFiltersActive() {
  return ['internshipQuery', 'internshipScheduleFilter', 'internshipEducationFilter', 'internshipSpecialtyFilter']
    .some(id => ($(id)?.value || '').trim());
}

function careerResetFilters() {
  ['internshipQuery', 'internshipScheduleFilter', 'internshipEducationFilter', 'internshipSpecialtyFilter']
    .forEach(id => { if ($(id)) $(id).value = ''; });
  careerLoadFeed();
}

function careerSyncAside(tab) {
  const isStudent = !isCompanyAccount() && !isUniversityAccount();
  const show = isStudent && tab === 'feed';
  $('careerAside')?.classList.toggle('is-hidden', !show);
  // Студенту вкладки нужны только вне ленты: туда он попадает кнопкой «Мои отклики».
  $('careerTabs')?.classList.toggle('is-hidden', isStudent && tab === 'feed');
  if (!show) return;
  const pct = mfProfileCvPercent(loadProfile(currentUser?.id));
  if ($('careerCvPct')) $('careerCvPct').textContent = `${pct}%`;
  if ($('careerCvBar')) $('careerCvBar').style.width = `${pct}%`;
  if ($('careerCvTitle')) $('careerCvTitle').textContent = `Профиль CV заполнен на ${pct}%`;
  if (window.MF_S3_DEMO_ONLY) return;
  api('/growth.php?action=map').then(d => {
    const n = +d?.stats?.available || 0;
    $('careerGrowCard')?.classList.toggle('is-hidden', !n);
    if ($('careerGrowText') && n) $('careerGrowText').textContent = `Доступно тем пути ${d.role?.name || ''}: ${n} →`;
  }).catch(() => $('careerGrowCard')?.classList.add('is-hidden'));
}

function careerLoadAppsCount() {
  if (isCompanyAccount() || isUniversityAccount() || !currentToken) return;
  api('/jobs.php?action=my_applications').then(d => {
    if ($('careerMyAppsCount')) $('careerMyAppsCount').textContent = String((d.applications || []).length);
  }).catch(() => {});
}

function careerSwitchTab(tab) {
  careerState.tab = tab;
  careerSyncAside(tab);
  careerLoadAppsCount();
  document.querySelectorAll('[data-career-tab]').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.careerTab === tab);
  });
  $('careerPanelFeed')?.classList.toggle('is-hidden', tab !== 'feed');
  $('careerPanelFeedList')?.classList.toggle('is-hidden', tab !== 'feed');
  $('careerPanelMyApps')?.classList.toggle('is-hidden', tab !== 'my_apps');
  $('careerPanelCompany')?.classList.toggle('is-hidden', tab !== 'company');
  $('careerPanelUni')?.classList.toggle('is-hidden', tab !== 'uni_stats');
  if (tab === 'feed') careerLoadFeed();
  else if (tab === 'my_apps') careerLoadMyApps();
  else if (tab === 'company') { careerLoadCompanyVacancies(); careerLoadCompanyApps(); }
  else if (tab === 'uni_stats') { careerLoadUniStats(); careerLoadPartners(); }
}

function careerFilterParams() {
  const p = new URLSearchParams();
  p.set('action', 'list');
  const q = $('internshipQuery')?.value.trim();
  if (q) p.set('q', q);
  const sch = $('internshipScheduleFilter')?.value;
  if (sch) p.set('schedule', sch);
  const edu = $('internshipEducationFilter')?.value;
  if (edu) p.set('education', edu);
  const spec = $('internshipSpecialtyFilter')?.value;
  if (spec) p.set('specialization', spec);
  return p.toString();
}

function careerActiveAppsCount(v) {
  return v?.active_applications_count ?? v?.applications_count ?? 0;
}

function careerVacancyTypeLabel(type) {
  const map = { internship: 'Стажировка', job: 'Вакансия', parttime: 'Part-time' };
  return map[type] || type || '';
}

function careerJobChipHtml(text, cls = '') {
  if (!text) return '';
  return `<span class="mf-job-chip${cls ? ` ${cls}` : ''}">${esc(text)}</span>`;
}

function careerJobChipsRow(v) {
  const spec = v.specialization ? (JOB_SPEC_LABELS[v.specialization] || v.specialization) : '';
  return [
    careerJobChipHtml(careerVacancyTypeLabel(v.vacancy_type), 'mf-job-chip-type'),
    careerJobChipHtml(careerFormatLabel(v.work_format), 'mf-job-chip-format'),
    careerJobChipHtml(v.schedule, 'mf-job-chip-schedule'),
    careerJobChipHtml(spec, 'mf-job-chip-role'),
    careerJobChipHtml(v.city, 'mf-job-chip-loc'),
  ].filter(Boolean).join('');
}

function careerJobLogoHtml(v, size = 'md') {
  const name = v.company_name || 'C';
  const init = name[0].toUpperCase();
  const logo = v.company_logo;
  if (logo) {
    return `<div class="mf-job-logo mf-job-logo-${size} has-photo"><img src="${esc(logo)}" alt="${esc(name)}"></div>`;
  }
  return `<div class="mf-job-logo mf-job-logo-${size}" aria-hidden="true">${esc(init)}</div>`;
}

function careerJobBtn(label, cls, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `mf-job-btn ${cls}`;
  btn.textContent = label;
  btn.addEventListener('click', onClick);
  return btn;
}

function careerRenderVacancyCard(v, { companyMode = false, hideCompany = false, compact = false } = {}) {
  const card = document.createElement('article');
  card.className = `mf-job-card career-vacancy-card panel${compact ? ' is-compact' : ''}`;
  const badge = v.i_applied ? '<span class="mf-job-badge applied">Откликнулись</span>'
    : (v.relevance > 0 ? '<span class="mf-job-badge match">Подходит вам</span>' : '');
  const statusPill = companyMode
    ? `<span class="mf-job-status mf-job-st-${esc(v.status)}">${esc(JOB_STATUS_LABELS[v.status] || v.status)}</span>`
    : '';
  const showCompany = !companyMode && !hideCompany;
  card.innerHTML = `
    <div class="mf-job-card-glow" aria-hidden="true"></div>
    <div class="mf-job-card-accent" aria-hidden="true"></div>
    <div class="mf-job-card-shimmer" aria-hidden="true"></div>
    <div class="mf-job-card-inner">
      <div class="mf-job-card-top">
        ${showCompany ? careerJobLogoHtml(v) : ''}
        <div class="mf-job-card-head">
          <div class="mf-job-card-title-row">
            <h3 class="mf-job-card-title">${esc(v.title)}</h3>
            <div class="mf-job-card-badges">${badge}${statusPill}</div>
          </div>
          ${showCompany ? `<p class="mf-job-card-company">${esc(v.company_name || '')}${v.company_verified ? '<span class="mf-job-verified">Verified</span>' : ''}</p>` : ''}
          <div class="mf-job-card-chips">${careerJobChipsRow(v)}</div>
        </div>
      </div>
      ${v.description && !compact ? `<p class="mf-job-card-desc">${esc(v.description.slice(0, 200))}${v.description.length > 200 ? '…' : ''}</p>` : ''}
      <div class="mf-job-card-foot">
        <div class="mf-job-card-stats">
          <span class="mf-job-stat">${esc(v.time_ago || '')}</span>
          ${companyMode ? `<span class="mf-job-stat mf-job-stat-accent">${careerActiveAppsCount(v)} откл. · ${v.offers_count || 0} офферов</span>` : ''}
        </div>
      </div>
      <div class="mf-job-card-actions career-vacancy-actions"></div>
    </div>`;
  const actions = card.querySelector('.mf-job-card-actions');
  if (companyMode) {
    const activeApps = careerActiveAppsCount(v);
    const appsBtn = careerJobBtn(`Отклики${activeApps ? ` (${activeApps})` : ''}`, 'mf-job-btn-ghost', () => {
      if (typeof coOpenVacancyApps === 'function') coOpenVacancyApps(v.id);
    });
    actions.appendChild(appsBtn);
  }
  actions.appendChild(careerJobBtn('Подробнее', 'mf-job-btn-ghost', () => careerOpenDetail(v.id)));
  if (companyMode) {
    if (v.status !== 'closed') {
      actions.appendChild(careerJobBtn('Закрыть', 'mf-job-btn-danger', () => careerCloseVacancy(v.id)));
    }
    actions.appendChild(careerJobBtn('Редактировать', 'mf-job-btn-primary', () => careerOpenCreateModal(v)));
  } else if (!v.i_applied && !isCompanyAccount() && !isUniversityAccount()) {
    actions.appendChild(careerJobBtn('Откликнуться', 'mf-job-btn-primary', () => careerOpenApplyModal(v.id)));
  }
  return card;
}

function careerRenderList(el, items, opts) {
  if (!el) return;
  el.innerHTML = '';
  if (!items.length) {
    if (!opts?.companyMode) {
      const filtered = careerFiltersActive();
      el.innerHTML = `
        <div class="career-empty-card">
          <svg class="career-empty-art" viewBox="0 0 150 140" aria-hidden="true">
            <circle cx="70" cy="74" r="62" fill="#d2c6fb"/><circle cx="128" cy="24" r="14" fill="#fbc48d"/>
            <path d="M6 22l2.5 6.5L15 31l-6.5 2.5L6 40l-2.5-6.5L-3 31l6.5-2.5z" fill="#16131d" transform="translate(4 -2)"/>
            <rect x="52" y="30" width="36" height="24" rx="8" fill="none" stroke="#16131d" stroke-width="7"/>
            <rect x="26" y="46" width="88" height="62" rx="11" fill="#16131d"/><rect x="26" y="70" width="88" height="7" fill="#f6abe8"/>
          </svg>
          <div class="career-empty-copy">
            <h3>${filtered ? 'Ничего не нашлось' : 'Вакансий пока нет'}</h3>
            <p>${filtered
              ? 'Под эти фильтры вакансий нет. Сбросьте их или попробуйте другой запрос.'
              : 'Новые роли появятся здесь. Заполните профиль CV, чтобы откликнуться сразу, как только подходящая вакансия появится.'}</p>
            <div class="career-empty-actions">
              <button type="button" class="pv-btn pv-btn--dark" data-view-target="clientProfileView">Заполнить профиль</button>
              ${filtered ? '<button type="button" class="pv-btn pv-btn--muted" id="careerResetFiltersBtn">Сбросить фильтры</button>' : ''}
            </div>
          </div>
        </div>`;
      $('careerResetFiltersBtn')?.addEventListener('click', careerResetFilters);
      return;
    }
    el.innerHTML = careerEmptyStateHtml({
      iconId: 'compose',
      variant: 'company',
      title: 'Нет ваших вакансий',
      hint: 'Создайте первую вакансию — кандидаты из Mendflow увидят её в каталоге',
      btnId: 'careerEmptyCreateBtn',
      btnLabel: '+ Вакансия',
    });
    if (opts?.companyMode) {
      $('careerEmptyCreateBtn')?.addEventListener('click', () => careerOpenCreateModal());
    }
    careerAttachIcons(el);
    return;
  }
  items.forEach(v => el.appendChild(careerRenderVacancyCard(v, opts)));
  careerAttachIcons(el);
}

async function careerLoadFeed() {
  const list = $('internshipGrid');
  if (list) list.innerHTML = careerLoadingHtml();
  try {
    const d = await api(`/jobs.php?${careerFilterParams()}`);
    careerState.vacancies = d.vacancies || [];
    careerRenderList(list, careerState.vacancies);
  } catch (e) {
    if (list) {
      list.innerHTML = careerEmptyStateHtml({
        iconId: 'alarm',
        variant: 'error',
        title: 'Не удалось загрузить',
        hint: esc(e.message || 'Попробуйте обновить страницу'),
      });
      careerAttachIcons(list);
    }
  }
}

async function careerLoadMyApps() {
  const list = $('careerMyAppsList');
  if (!currentToken) {
    if (list) {
      list.innerHTML = careerEmptyStateHtml({
        iconId: 'people',
        variant: 'auth',
        title: 'Войдите в аккаунт',
        hint: 'Отклики и статус рассмотрения доступны после входа',
      });
      careerAttachIcons(list);
    }
    return;
  }
  if (list) list.innerHTML = careerLoadingHtml();
  try {
    const d = await api('/jobs.php?action=my_applications');
    list.innerHTML = '';
    const apps = d.applications || [];
    if (!apps.length) {
      list.innerHTML = careerEmptyStateHtml({
        iconId: 'rocket',
        variant: 'apply',
        title: 'Вы ещё не откликались',
        hint: 'Найдите подходящую вакансию в каталоге и отправьте отклик в один клик',
      });
      careerAttachIcons(list);
      return;
    }
    apps.forEach(a => {
      const row = document.createElement('article');
      row.className = 'career-app-row panel';
      row.innerHTML = `
        <div class="career-app-row-glow" aria-hidden="true"></div>
        <div class="career-app-row-accent" aria-hidden="true"></div>
        <div class="career-app-head">
          <div>
            <strong>${esc(a.vacancy_title)}</strong>
            <p class="career-vacancy-meta">${esc(a.company_name)} · ${esc(careerFormatLabel(a.work_format))} · ${esc(a.schedule || '')}</p>
          </div>
          <span class="career-status-pill ${JOB_APP_STATUS_CLASS[a.status] || ''}">${esc(JOB_STATUS_LABELS[a.status] || a.status)}</span>
        </div>
        <p class="career-vacancy-time">${esc(a.time_ago || '')}</p>`;
      row.addEventListener('click', () => careerOpenDetail(a.vacancy_id));
      list.appendChild(row);
    });
  } catch (e) {
    if (list) {
      list.innerHTML = careerEmptyStateHtml({
        iconId: 'alarm',
        variant: 'error',
        title: 'Ошибка загрузки',
        hint: esc(e.message || ''),
      });
      careerAttachIcons(list);
    }
  }
}

async function careerLoadCompanyVacancies() {
  const list = $('careerCompanyVacancies');
  if (!currentToken || !isCompanyAccount()) return;
  if (list) list.innerHTML = careerLoadingHtml();
  try {
    const d = await api('/jobs.php?action=my_vacancies');
    careerRenderList(list, d.vacancies || [], { companyMode: true });
  } catch (e) {
    if (list) {
      list.innerHTML = careerEmptyStateHtml({
        iconId: 'alarm',
        variant: 'error',
        title: 'Ошибка загрузки',
        hint: esc(e.message || ''),
      });
      careerAttachIcons(list);
    }
  }
}

async function careerLoadCompanyApps() {
  const wrap = $('careerCompanyAppsSection');
  const list = $('careerCompanyAppsList');
  if (!currentToken || !isCompanyAccount()) {
    wrap?.classList.add('is-hidden');
    return;
  }
  wrap?.classList.remove('is-hidden');
  if (list) list.innerHTML = careerLoadingHtml();
  try {
    const d = await api('/jobs.php?action=company_applications&scope=active');
    const apps = d.applications || [];
    list.innerHTML = '';
    if (!apps.length) {
      list.innerHTML = careerEmptyStateHtml({
        iconId: 'people',
        variant: 'apps',
        title: 'Нет активных откликов',
        hint: 'Принятые и отклонённые скрыты из списка — новые отклики появятся здесь',
      });
      careerAttachIcons(list);
      return;
    }
    apps.forEach(a => list.appendChild(careerRenderApplicationRow(a)));
    careerAttachIcons(list);
  } catch (e) {
    if (list) {
      list.innerHTML = careerEmptyStateHtml({
        iconId: 'alarm',
        variant: 'error',
        title: 'Ошибка загрузки',
        hint: esc(e.message || ''),
      });
      careerAttachIcons(list);
    }
  }
}

function careerApplicantProfileItem(a) {
  const resume = a.resume || {};
  const profile = resume.profile || {};
  const name = (a.name || '').trim() || 'Участник';
  return {
    id: `person-${a.user_id}`,
    db_id: a.user_id,
    type: 'people',
    title: name,
    subtitle: [profile.specialty || resume.specialty, resume.university, profile.city].filter(Boolean).join(' · '),
    organization: profile.organization || resume.university || '',
    city: profile.city || '',
    specialty: profile.specialty || resume.specialty || '',
    meta: '',
    description: '',
    tags: [],
    action: 'Открыть',
    avatar: a.avatar || null,
  };
}

function careerOpenApplicantProfile(a) {
  if (!a?.user_id) return;
  openUserProfile(careerApplicantProfileItem(a));
}

async function careerMessageApplicant(a) {
  if (!a?.user_id) return;
  await ensureFriendsLoaded();
  if (!mfIsFriend(a.user_id)) {
    alert('Сообщения доступны только друзьям. Сначала добавьте соискателя в друзья.');
    return;
  }
  const name = (a.name || '').trim() || 'Участник';
  openChatWith(+a.user_id, name, { requireFriend: true });
}

function careerRenderApplicationRow(a) {
  const row = document.createElement('article');
  row.className = 'career-app-row panel';
  const resume = a.resume || {};
  const skills = [resume.profile?.interest1, resume.profile?.interest2, resume.profile?.interest3].filter(Boolean).join(', ');
  const init = (a.name || '?')[0].toUpperCase();
  const avatarHtml = a.avatar
    ? `<img src="${esc(a.avatar)}" alt="" onerror="this.style.display='none';this.parentElement.textContent='${esc(init)}';">`
    : esc(init);
  row.innerHTML = `
    <div class="career-app-row-glow" aria-hidden="true"></div>
    <div class="career-app-row-accent" aria-hidden="true"></div>
    <div class="career-app-head">
      <button type="button" class="career-app-profile-btn profile-inline" data-app-user="${a.user_id || ''}">
        <div class="avatar sand has-photo">${avatarHtml}</div>
        <div class="career-app-user-meta">
          <strong>${esc(a.name || 'Участник')}</strong>
          <p class="career-vacancy-meta">${esc(a.vacancy_title)} · ${esc(a.time_ago || '')}</p>
        </div>
      </button>
      <div class="career-app-head-actions">
        <div class="career-app-actions">
          <button type="button" class="ghost-button btn-sm career-app-msg-btn">Написать</button>
          <button type="button" class="ghost-button btn-sm career-app-profile-link">Профиль</button>
          <button type="button" class="mf-job-btn mf-job-btn-primary career-app-accept-btn">Принять</button>
          <button type="button" class="mf-job-btn mf-job-btn-danger career-app-reject-btn">Отклонить</button>
        </div>
        <select class="auth-input career-app-status-select" data-app-id="${a.id}">
          <option value="pending" ${a.status === 'pending' ? 'selected' : ''}>Отправлен</option>
          <option value="reviewing" ${a.status === 'reviewing' ? 'selected' : ''}>На рассмотрении</option>
          <option value="offer" ${a.status === 'offer' ? 'selected' : ''}>Оффер</option>
        </select>
      </div>
    </div>
    ${a.message ? `<p class="career-vacancy-desc">${esc(a.message)}</p>` : ''}
    <div class="career-resume-snippet">
      ${resume.university ? `<span>${esc(resume.university)}</span>` : ''}
      ${skills ? `<span>${esc(skills)}</span>` : ''}
      ${resume.email ? `<span>${esc(resume.email)}</span>` : ''}
    </div>`;
  row.querySelector('.career-app-status-select')?.addEventListener('click', ev => ev.stopPropagation());
  row.querySelector('.career-app-status-select')?.addEventListener('change', async (ev) => {
    ev.stopPropagation();
    const sel = ev.target;
    const prev = a.status;
    if (sel.value === prev) return;
    await careerSetApplicationStatus(a, row, sel.value);
    if (a.status !== sel.value) sel.value = prev;
  });
  row.querySelector('.career-app-accept-btn')?.addEventListener('click', ev => {
    ev.stopPropagation();
    careerSetApplicationStatus(a, row, 'accepted');
  });
  row.querySelector('.career-app-reject-btn')?.addEventListener('click', ev => {
    ev.stopPropagation();
    if (confirm('Отклонить отклик?')) careerSetApplicationStatus(a, row, 'rejected');
  });
  row.querySelector('.career-app-profile-btn')?.addEventListener('click', () => careerOpenApplicantProfile(a));
  row.querySelector('.career-app-profile-link')?.addEventListener('click', ev => {
    ev.stopPropagation();
    careerOpenApplicantProfile(a);
  });
  row.querySelector('.career-app-msg-btn')?.addEventListener('click', ev => {
    ev.stopPropagation();
    careerMessageApplicant(a);
  });
  if (!a.user_id) {
    row.querySelectorAll('.career-app-profile-btn, .career-app-profile-link, .career-app-msg-btn, .career-app-accept-btn, .career-app-reject-btn').forEach(btn => {
      btn.disabled = true;
      btn.title = 'Профиль недоступен';
    });
  } else {
    const avEl = row.querySelector('.avatar');
    if (avEl && a.avatar) setAvatarElement(avEl, a.avatar, init);
  }
  return row;
}

async function careerLoadUniStats() {
  const el = $('careerUniStats');
  if (!currentToken || !isUniversityAccount()) return;
  if (el) el.innerHTML = careerLoadingHtml();
  try {
    const d = await api('/jobs.php?action=university_stats');
    el.innerHTML = `
      <div class="career-stats-grid">
        <div class="career-stat"><span class="career-stat-num">${d.students_count || 0}</span><span class="career-stat-label">Студентов</span></div>
        <div class="career-stat"><span class="career-stat-num">${d.applications_count || 0}</span><span class="career-stat-label">Откликов</span></div>
        <div class="career-stat"><span class="career-stat-num">${d.offers_count || 0}</span><span class="career-stat-label">Офферов</span></div>
        <div class="career-stat"><span class="career-stat-num">${d.partners_count || 0}</span><span class="career-stat-label">Партнёров</span></div>
      </div>
      <p class="career-section-title"><span data-mf-ico="pulse" data-mf-ico-size="16"></span> Недавние отклики</p>
      <div class="career-uni-recent" id="careerUniRecent"></div>`;
    careerAttachIcons(el);
    const recent = $('careerUniRecent');
    const items = d.recent_applications || [];
    if (!items.length) {
      recent.innerHTML = careerEmptyStateHtml({
        iconId: 'people',
        variant: 'apps',
        title: 'Пока нет откликов',
        hint: 'Когда студенты вашего вуза начнут откликаться — они появятся здесь',
      });
      careerAttachIcons(recent);
    } else {
      items.forEach(r => {
        const line = document.createElement('div');
        line.className = 'career-uni-recent-row';
        line.innerHTML = `
          <strong>${esc(r.student)}</strong>
          <span>${esc(r.vacancy_title)} · ${esc(r.company_name)}</span>
          <span class="career-status-pill ${JOB_APP_STATUS_CLASS[r.status] || ''}">${esc(JOB_STATUS_LABELS[r.status] || r.status)}</span>
          <span class="career-vacancy-time">${esc(r.time_ago || '')}</span>`;
        recent.appendChild(line);
      });
    }
  } catch (e) {
    if (el) {
      el.innerHTML = careerEmptyStateHtml({
        iconId: 'alarm',
        variant: 'error',
        title: 'Ошибка загрузки',
        hint: esc(e.message || ''),
      });
      careerAttachIcons(el);
    }
  }
}

async function careerLoadPartners() {
  const wrap = $('careerPartnersWrap');
  const list = $('careerPartnersList');
  if (!currentToken || !isUniversityAccount()) {
    wrap?.classList.add('is-hidden');
    return;
  }
  wrap?.classList.remove('is-hidden');
  try {
    const d = await api('/jobs.php?action=partners');
    const partners = d.partners || [];
    list.innerHTML = `
      <form class="career-partner-form" id="careerPartnerForm">
        <input class="auth-input" id="careerPartnerCompanyId" type="number" min="1" placeholder="ID компании">
        <button class="primary-button" type="submit">Добавить партнёра</button>
      </form>
      <div class="career-partner-list" id="careerPartnerRows"></div>`;
    const rows = $('careerPartnerRows');
    if (!partners.length) {
      rows.innerHTML = careerEmptyStateHtml({
        iconId: 'building',
        variant: 'partner',
        title: 'Нет партнёров',
        hint: 'Добавьте ID компании — она появится в списке партнёров вуза',
      });
      careerAttachIcons(rows);
    } else {
      partners.forEach(p => {
        const row = document.createElement('div');
        row.className = 'career-partner-row';
        row.innerHTML = `
          <div><strong>${esc(p.company_name)}</strong><span class="career-vacancy-meta">${esc(p.industry || '')} · ${esc(p.city || '')}</span></div>
          <button type="button" class="ghost-button career-danger-btn" data-company-id="${p.company_id}">Удалить</button>`;
        row.querySelector('button')?.addEventListener('click', () => careerRemovePartner(p.company_id));
        rows.appendChild(row);
      });
    }
  } catch (e) {
    if (list) list.innerHTML = `<div class="career-empty">Ошибка: ${esc(e.message)}</div>`;
  }
}

async function careerAddPartner(e) {
  e.preventDefault();
  const companyId = parseInt($('careerPartnerCompanyId')?.value || '', 10);
  if (!companyId) return;
  try {
    await api('/jobs.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'add_partner', company_id: companyId }),
    });
    prjShowToast('✓ Партнёр добавлен');
    careerLoadPartners();
    careerLoadUniStats();
  } catch (err) {
    prjShowToast(err.message);
  }
}

async function careerRemovePartner(companyId) {
  if (!confirm('Удалить партнёра?')) return;
  try {
    await api('/jobs.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'remove_partner', company_id: companyId }),
    });
    careerLoadPartners();
    careerLoadUniStats();
  } catch (e) {
    prjShowToast(e.message);
  }
}

async function careerOpenDetail(id) {
  try {
    const d = await api(`/jobs.php?action=detail&id=${id}`);
    const v = d.vacancy;
    careerState.currentVacancy = v;
    if ($('jobDetailTitle')) $('jobDetailTitle').textContent = v.title || 'Вакансия';
    const skills = (v.target_skills || []).filter(Boolean);
    const skillTags = skills.map(s => careerJobChipHtml(s, 'mf-job-chip-skill')).join('');
    $('jobDetailBody').innerHTML = `
      <div class="mf-job-detail-hero">
        <div class="mf-job-detail-hero-bg" aria-hidden="true"></div>
        <div class="mf-job-detail-hero-main">
          ${careerJobLogoHtml(v, 'lg')}
          <div class="mf-job-detail-hero-text">
            <p class="mf-job-detail-company">${esc(v.company_name || '')}${v.company_verified ? '<span class="mf-job-verified">Verified</span>' : ''}</p>
            ${v.company_industry ? `<p class="mf-job-detail-industry">${esc(v.company_industry)}</p>` : ''}
            <div class="mf-job-detail-tags">${careerJobChipsRow(v)}${skillTags}</div>
          </div>
        </div>
      </div>
      <div class="mf-job-detail-grid">
        ${v.description ? `<section class="mf-job-detail-block"><div class="mf-job-detail-block-head"><span class="mf-job-detail-ico" aria-hidden="true">◆</span><h4>Описание</h4></div><p>${mfText(v.description)}</p></section>` : ''}
        ${v.requirements ? `<section class="mf-job-detail-block"><div class="mf-job-detail-block-head"><span class="mf-job-detail-ico" aria-hidden="true">◆</span><h4>Требования</h4></div><p>${mfText(v.requirements)}</p></section>` : ''}
        ${skills.length ? `<section class="mf-job-detail-block"><div class="mf-job-detail-block-head"><span class="mf-job-detail-ico" aria-hidden="true">◆</span><h4>Навыки</h4></div><div class="mf-job-detail-tags">${skillTags}</div></section>` : ''}
        ${v.contact_name || v.contact_email ? `<section class="mf-job-detail-block mf-job-detail-contact"><div class="mf-job-detail-block-head"><span class="mf-job-detail-ico" aria-hidden="true">◆</span><h4>Контакт</h4></div><p>${esc([v.contact_name, v.contact_email].filter(Boolean).join(' · '))}</p></section>` : ''}
      </div>
      ${v.deadline ? `<p class="mf-job-detail-deadline"><span>Дедлайн</span> ${esc(v.deadline)}</p>` : ''}`;
    const footer = $('jobDetailFooter');
    footer.innerHTML = '';
    if (!isCompanyAccount() && !isUniversityAccount() && !v.i_applied && v.status === 'open') {
      const btn = careerJobBtn('Откликнуться', 'mf-job-btn-primary mf-job-btn-wide', () => {
        prjHideModal('jobDetailBackdrop');
        careerOpenApplyModal(v.id);
      });
      footer.appendChild(btn);
    } else if (v.i_applied) {
      footer.innerHTML = '<span class="mf-job-badge applied">Вы уже откликнулись</span>';
    }
    prjShowModal('jobDetailBackdrop');
  } catch (e) {
    prjShowToast(e.message);
  }
}

function careerOpenApplyModal(vacancyId) {
  if (!currentToken) { prjShowToast('Войдите, чтобы откликнуться'); return; }
  if (isCompanyAccount() || isUniversityAccount()) {
    prjShowToast('Отклик доступен студентам');
    return;
  }
  if ($('jobApplyVacancyId')) $('jobApplyVacancyId').value = vacancyId;
  if ($('jobApplyMessage')) $('jobApplyMessage').value = '';
  prjShowModal('jobApplyBackdrop');
}

async function careerSubmitApply() {
  const id = parseInt($('jobApplyVacancyId')?.value || '', 10);
  if (!id) return;
  const btn = $('jobApplySubmitBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Отправка...'; }
  try {
    await api('/jobs.php', {
      method: 'POST',
      body: JSON.stringify({
        action: 'apply',
        id,
        message: $('jobApplyMessage')?.value.trim() || '',
      }),
    });
    prjHideModal('jobApplyBackdrop');
    prjShowToast('✓ Отклик отправлен');
    careerLoadFeed();
    if (careerState.tab === 'my_apps') careerLoadMyApps();
  } catch (e) {
    prjShowToast(e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Откликнуться'; }
  }
}

function careerOpenCreateModal(vacancy) {
  if (!isCompanyAccount()) { prjShowToast('Только для компаний'); return; }
  const isEdit = !!vacancy?.id;
  if ($('jobCreateModalTitle')) $('jobCreateModalTitle').textContent = isEdit ? 'Редактировать вакансию' : 'Новая вакансия';
  if ($('jobCreateId')) $('jobCreateId').value = isEdit ? vacancy.id : '';
  if ($('jobCreateTitle')) $('jobCreateTitle').value = vacancy?.title || '';
  if ($('jobCreateDesc')) $('jobCreateDesc').value = vacancy?.description || '';
  if ($('jobCreateReq')) $('jobCreateReq').value = vacancy?.requirements || '';
  if ($('jobCreateType')) $('jobCreateType').value = vacancy?.vacancy_type || 'internship';
  if ($('jobCreateFormat')) $('jobCreateFormat').value = vacancy?.work_format || 'hybrid';
  if ($('jobCreateSchedule')) $('jobCreateSchedule').value = vacancy?.schedule || 'full-time';
  if ($('jobCreateEducation')) $('jobCreateEducation').value = vacancy?.education || 'any';
  if ($('jobCreateSpec')) $('jobCreateSpec').value = vacancy?.specialization || '';
  if ($('jobCreateDeadline')) $('jobCreateDeadline').value = vacancy?.deadline || '';
  if ($('jobCreateSkills')) $('jobCreateSkills').value = (vacancy?.target_skills || []).join(', ');
  if ($('jobCreateCity')) $('jobCreateCity').value = vacancy?.city || '';
  if ($('jobCreateContactName')) $('jobCreateContactName').value = vacancy?.contact_name || '';
  if ($('jobCreateContactEmail')) $('jobCreateContactEmail').value = vacancy?.contact_email || '';
  if ($('jobCreatePublish')) $('jobCreatePublish').checked = !isEdit || vacancy?.status === 'open';
  prjShowModal('jobCreateBackdrop');
  $('jobCreateTitle')?.focus();
}

async function careerSubmitCreate() {
  const title = $('jobCreateTitle')?.value.trim();
  if (!title) { $('jobCreateTitle')?.focus(); return; }
  const editId = parseInt($('jobCreateId')?.value || '', 10);
  const btn = $('jobCreateSubmitBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Сохранение...'; }
  const body = {
    action: editId ? 'update' : 'create',
    title,
    description: $('jobCreateDesc')?.value.trim() || '',
    requirements: $('jobCreateReq')?.value.trim() || '',
    vacancy_type: $('jobCreateType')?.value,
    work_format: $('jobCreateFormat')?.value,
    schedule: $('jobCreateSchedule')?.value,
    education: $('jobCreateEducation')?.value,
    specialization: $('jobCreateSpec')?.value || null,
    deadline: $('jobCreateDeadline')?.value || null,
    target_skills: $('jobCreateSkills')?.value.trim() || null,
    city: $('jobCreateCity')?.value.trim() || null,
    contact_name: $('jobCreateContactName')?.value.trim() || null,
    contact_email: $('jobCreateContactEmail')?.value.trim() || null,
    publish: !!$('jobCreatePublish')?.checked,
  };
  if (editId) body.id = editId;
  try {
    await api('/jobs.php', { method: 'POST', body: JSON.stringify(body) });
    prjHideModal('jobCreateBackdrop');
    prjShowToast(editId ? '✓ Вакансия обновлена' : '✓ Вакансия создана');
    careerLoadFeed();
    if (careerState.tab === 'company') {
      careerLoadCompanyVacancies();
      careerLoadCompanyApps();
    }
    if (typeof coRefreshJobsIfOpen === 'function') coRefreshJobsIfOpen();
  } catch (e) {
    prjShowToast(e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Сохранить'; }
  }
}

async function careerCloseVacancy(id) {
  if (!confirm('Закрыть вакансию?')) return;
  try {
    await api('/jobs.php', { method: 'POST', body: JSON.stringify({ action: 'close', id }) });
    prjShowToast('Вакансия закрыта');
    careerLoadCompanyVacancies();
    careerLoadCompanyApps();
    careerLoadFeed();
    if (typeof coRefreshJobsIfOpen === 'function') coRefreshJobsIfOpen();
  } catch (e) {
    prjShowToast(e.message);
  }
}

function attachCareerEvents() {
  document.querySelectorAll('[data-career-tab]').forEach(btn => {
    btn.addEventListener('click', () => careerSwitchTab(btn.dataset.careerTab));
  });
  $('careerCreateVacancyBtn')?.addEventListener('click', () => careerOpenCreateModal());
  $('careerCvCard')?.addEventListener('click', () => showView('clientProfileView'));
  $('careerMyAppsBtn')?.addEventListener('click', () => careerSwitchTab('my_apps'));
  $('careerCompanyAppsBtn')?.addEventListener('click', () => {
    careerSwitchTab('company');
    $('careerCompanyAppsSection')?.scrollIntoView({ behavior: 'smooth' });
  });
  ['internshipQuery', 'internshipScheduleFilter', 'internshipEducationFilter', 'internshipSpecialtyFilter'].forEach(id => {
    $(id)?.addEventListener('input', () => {
      clearTimeout(careerState._filterTimer);
      careerState._filterTimer = setTimeout(careerLoadFeed, 350);
    });
    $(id)?.addEventListener('change', careerLoadFeed);
  });
  $('jobCreateCloseBtn')?.addEventListener('click', () => prjHideModal('jobCreateBackdrop'));
  $('jobCreateCancelBtn')?.addEventListener('click', () => prjHideModal('jobCreateBackdrop'));
  $('jobCreateSubmitBtn')?.addEventListener('click', careerSubmitCreate);
  $('jobCreateBackdrop')?.addEventListener('click', e => {
    if (e.target.id === 'jobCreateBackdrop') prjHideModal('jobCreateBackdrop');
  });
  $('jobDetailCloseBtn')?.addEventListener('click', () => prjHideModal('jobDetailBackdrop'));
  $('jobDetailBackdrop')?.addEventListener('click', e => {
    if (e.target.id === 'jobDetailBackdrop') prjHideModal('jobDetailBackdrop');
  });
  $('jobApplyCloseBtn')?.addEventListener('click', () => prjHideModal('jobApplyBackdrop'));
  $('jobApplyCancelBtn')?.addEventListener('click', () => prjHideModal('jobApplyBackdrop'));
  $('jobApplySubmitBtn')?.addEventListener('click', careerSubmitApply);
  $('jobApplyBackdrop')?.addEventListener('click', e => {
    if (e.target.id === 'jobApplyBackdrop') prjHideModal('jobApplyBackdrop');
  });
  $('careerPartnersWrap')?.addEventListener('submit', e => {
    if (e.target?.id === 'careerPartnerForm') careerAddPartner(e);
  });
}

function attachCalendarEvents() {
  $('prjCalPrev')?.addEventListener('click', () => {
    if (!calState.month) calState.month = new Date();
    calState.month = new Date(calState.month.getFullYear(), calState.month.getMonth() - 1, 1);
    calState.selectedDate = null;
    prjLoadCalendar();
  });
  $('prjCalNext')?.addEventListener('click', () => {
    if (!calState.month) calState.month = new Date();
    calState.month = new Date(calState.month.getFullYear(), calState.month.getMonth() + 1, 1);
    calState.selectedDate = null;
    prjLoadCalendar();
  });
  $('prjCalAddMeeting')?.addEventListener('click', () => calOpenMeetingModal(null, calState.selectedDate));
  $('prjMeetCloseBtn')?.addEventListener('click', () => prjHideModal('prjMeetingBackdrop'));
  $('prjMeetCancelBtn')?.addEventListener('click', () => prjHideModal('prjMeetingBackdrop'));
  $('prjMeetSaveBtn')?.addEventListener('click', calSaveMeeting);
  $('prjMeetDeleteBtn')?.addEventListener('click', calDeleteMeeting);
  $('prjMeetingBackdrop')?.addEventListener('click', e => {
    if (e.target.id === 'prjMeetingBackdrop') prjHideModal('prjMeetingBackdrop');
  });
}

function attachRoadmapEvents() {
  $('prjMsCloseBtn')?.addEventListener('click', () => prjHideModal('prjMilestoneBackdrop'));
  $('prjMsCancelBtn')?.addEventListener('click', () => prjHideModal('prjMilestoneBackdrop'));
  $('prjMsSaveBtn')?.addEventListener('click', roadmapSaveMilestone);
  $('prjMsCompleteBtn')?.addEventListener('click', () => roadmapCompleteMilestone(null, true));
  $('prjMilestoneBackdrop')?.addEventListener('click', e => {
    if (e.target.id === 'prjMilestoneBackdrop') prjHideModal('prjMilestoneBackdrop');
  });
}

/* ── Attach all project events ──────────────────────────── */
/* ── attachProjectsView — Sprint 2 enhanced ─────────────── */
function attachProjectsView() {
  prjMountModalsToBody();

  // Tab switching (My / Explore)
  document.querySelectorAll('.prj-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.prj-tab-btn').forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      const tab = btn.dataset.prjTab;
      prjState.tab = tab;
      $('prjMyPanel')?.classList.toggle('is-hidden',    tab !== 'my');
      $('prjExplorePanel')?.classList.toggle('is-hidden', tab !== 'explore');
      if (prjIsDetailOpen()) prjCloseDetail();
      else prjSetFocusMode(false);
      if (tab === 'my')      prjLoadMy();
      if (tab === 'explore') prjLoadExplore();
    });
  });

  // New project
  $('prjNewBtn')?.addEventListener('click', e => {
    e.preventDefault();
    prjOpenCreateProjectModal();
  });
  document.querySelectorAll('[data-prj-start-template]').forEach(btn => {
    btn.addEventListener('click', () => {
      prjOpenCreateProjectModal();
      if (resolveAuthToken()) prjSelectTemplate(btn.dataset.prjStartTemplate);
    });
  });
  $('prjTeaserBtn')?.addEventListener('click', () => document.querySelector('[data-prj-tab="explore"]')?.click());
  $('prjModalCloseBtn')?.addEventListener('click', () => prjHideModal('prjCreateBackdrop'));
  $('prjCreateCancelBtn')?.addEventListener('click',() => prjHideModal('prjCreateBackdrop'));
  $('prjCreateBackdrop')?.addEventListener('click', e => {
    if (e.target.id === 'prjCreateBackdrop') prjHideModal('prjCreateBackdrop');
  });
  $('prjCreateSubmitBtn')?.addEventListener('click', prjSubmitProjectForm);
  $('prjCoverPickBtn')?.addEventListener('click', () => $('prjCoverInput')?.click());
  $('prjCoverInput')?.addEventListener('change', async e => {
    const file = e.target.files?.[0];
    const hint = $('prjCoverFileName');
    const pickBtn = $('prjCoverPickBtn');
    if (!file) return;
    if (!resolveAuthToken()) { alert('Войдите в аккаунт, чтобы загрузить фото'); return; }
    if (pickBtn) { pickBtn.disabled = true; pickBtn.classList.add('is-loading'); pickBtn.textContent = 'Загрузка...'; }
    if (hint) { hint.textContent = 'Загружаем...'; hint.classList.remove('is-success', 'is-error'); }
    try {
      const data = await uploadEventCover(file);
      prjSetCoverUrl(data.url || '');
      if (hint) { hint.textContent = '✓ Фото загружено'; hint.classList.add('is-success'); }
    } catch (err) {
      if (hint) { hint.textContent = err.message || 'Ошибка загрузки'; hint.classList.add('is-error'); }
    } finally {
      if (pickBtn) { pickBtn.disabled = false; pickBtn.classList.remove('is-loading'); pickBtn.textContent = '📷 Выбрать фото'; }
    }
  });
  document.querySelectorAll('.prj-template-chip').forEach(chip => {
    chip.addEventListener('click', () => prjSelectTemplate(chip.dataset.template || ''));
  });
  prjRenderTemplateChipIcons();

  // Resource modal
  $('prjPlanCloseBtn')?.addEventListener('click', () => prjHideModal('prjPlanBackdrop'));
  $('prjPlanCancelBtn')?.addEventListener('click', () => prjHideModal('prjPlanBackdrop'));
  $('prjPlanBackdrop')?.addEventListener('click', e => {
    if (e.target.id === 'prjPlanBackdrop') prjHideModal('prjPlanBackdrop');
  });
  $('prjPlanSubmitBtn')?.addEventListener('click', prjSavePlan);
  $('prjAllocCloseBtn')?.addEventListener('click', () => prjHideModal('prjAllocBackdrop'));
  $('prjAllocCancelBtn')?.addEventListener('click', () => prjHideModal('prjAllocBackdrop'));
  $('prjAllocBackdrop')?.addEventListener('click', e => {
    if (e.target.id === 'prjAllocBackdrop') prjHideModal('prjAllocBackdrop');
  });
  $('prjAllocSubmitBtn')?.addEventListener('click', prjSaveAlloc);

  // Task modal
  $('prjAddTaskBtn')?.addEventListener('click', () => prjOpenCreateTaskModal());
  $('prjTaskCloseBtn')?.addEventListener('click', () => { roadmapState.pendingMilestoneId = null; prjHideModal('prjTaskBackdrop'); });
  $('prjTaskCancelBtn')?.addEventListener('click',() => { roadmapState.pendingMilestoneId = null; prjHideModal('prjTaskBackdrop'); });
  $('prjTaskSubmitBtn')?.addEventListener('click', prjCreateTask);
  attachTasksEvents();
  attachRoadmapEvents();
  attachCalendarEvents();
  attachFeatureIdeasEvents();

  // Join modal
  $('prjJoinCloseBtn')?.addEventListener('click', () => prjHideModal('prjJoinBackdrop'));
  $('prjJoinCancelBtn')?.addEventListener('click',() => prjHideModal('prjJoinBackdrop'));
  $('prjJoinSubmitBtn')?.addEventListener('click', prjSubmitJoinRequest);

  $('prjRoleCloseBtn')?.addEventListener('click', () => prjHideModal('prjRoleBackdrop'));
  $('prjRoleCancelBtn')?.addEventListener('click', () => prjHideModal('prjRoleBackdrop'));
  $('prjRoleSaveBtn')?.addEventListener('click', prjSaveRole);

  // Back button — also detach feed observer
  $('prjBackBtn')?.addEventListener('click', prjCloseDetail);
  $('topbarPrjBackBtn')?.addEventListener('click', prjCloseDetail);
  $('prjExpandBtn')?.addEventListener('click', prjToggleFocusMode);

  $('prjExportReportClose')?.addEventListener('click', prjHideExportReportModal);
  $('prjExportReportCloseBtn')?.addEventListener('click', prjHideExportReportModal);
  $('prjExportReportPrintBtn')?.addEventListener('click', prjPrintExportReport);
  $('prjExportReportBackdrop')?.addEventListener('click', e => {
    if (e.target.id === 'prjExportReportBackdrop') prjHideExportReportModal();
  });

  // Inner tabs
  document.querySelectorAll('.prj-inner-tab').forEach(btn => {
    btn.addEventListener('click', () => prjSwitchInnerTab(btn.dataset.innerTab));
  });
  document.querySelectorAll('.prj-overview-subtab').forEach(btn => {
    btn.addEventListener('click', () => prjSwitchOverviewTab(btn.dataset.overviewTab));
  });
  document.querySelectorAll('.prj-export-act').forEach(btn => {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.export;
      if (kind === 'csv') prjExportTasksCsv();
      else if (kind === 'report') prjExportProjectReport();
    });
  });
  document.querySelectorAll('[data-gantt-scale]').forEach(btn => {
    btn.addEventListener('click', () => {
      ganttState.scale = btn.dataset.ganttScale || 'month';
      document.querySelectorAll('[data-gantt-scale]').forEach(b => {
        b.classList.toggle('is-active', b.dataset.ganttScale === ganttState.scale);
      });
      prjRenderGantt();
    });
  });

  // Explore search + filters
  $('prjSearchInput')?.addEventListener('input', () => {
    prjState.exploreFilters.q = $('prjSearchInput').value;
    clearTimeout(prjState._searchTimer);
    prjState._searchTimer = setTimeout(prjLoadExplore, 400);
  });
  document.querySelectorAll('.prj-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.prj-chip').forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      prjState.exploreFilters.category = btn.dataset.prjCat;
      prjLoadExplore();
    });
  });
  document.querySelectorAll('.prj-sort-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.prj-sort-btn').forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      prjState.exploreFilters.sort = btn.dataset.prjSort;
      prjLoadExplore();
    });
  });

  // Feed: post type selector + publish
  document.querySelectorAll('.prj-type-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.prj-type-btn').forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      prjState.activePostType = btn.dataset.postType;
    });
  });
  $('prjPostBtn')?.addEventListener('click', prjPublishPost);
  $('prjPostInput')?.addEventListener('keydown', e => {
    if (e.ctrlKey && e.key === 'Enter') prjPublishPost();
  });

  // Feed filter buttons (Sprint 2)
  prjAttachFeedFilters();

  // Escape closes any modal
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      ['prjCreateBackdrop','prjTaskBackdrop','prjTaskDetailBackdrop','prjJoinBackdrop','prjMilestoneBackdrop','prjMeetingBackdrop','frCreateBackdrop','frStatusBackdrop','prjPlanBackdrop','prjAllocBackdrop','prjExportReportBackdrop'].forEach(id => prjHideModal(id));
      document.querySelectorAll('.prj-emoji-picker').forEach(p => p.remove());
      docsHideSlashMenu();
    }
  });

  // Attach docs events
  attachDocsEvents();
}
