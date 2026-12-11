/**
 * Mendflow — ядро: API, роутер showView, хелперы, вуз, события, сеть
 * Классический script (не type=module): var и function общие для js/app.js,
 * auth.js, feed.js, chat.js, projects.js, profile.js, boot.js.
 * Порядок тегов в index.html менять нельзя.
 */

'use strict';


/* ═══ КОНФИГУРАЦИЯ ═══════════════════════════════════════════ */
function getMfApiBase() {
  return (window.API_BASE || (window.location.origin + (window.__MF_APP_BASE__ || '') + '/api')).replace(/\/$/, '');
}
var STORAGE_KEY = 'mendflow_profile';
var TOKEN_KEY   = 'mendflow_token';
var USER_KEY    = 'mendflow_user';

var currentUser  = null;
var currentToken = null;
var currentPage  = 1;
var isLoading    = false;
var hasMorePosts = true;

// Брендовая интерфейсная иконка по id (трофей, календарь, метка и т.д.)
function mfIco(id, size) { return window.MF_EMOJI && MF_EMOJI.icon ? MF_EMOJI.icon(id, size || 16) : ''; }

// Рендер медиа поста: <video> для видео, <img> для изображений
function mfMediaHtml(url, opts) {
  if (!url) return '';
  const u = String(url);
  const clean = u.split('?')[0].toLowerCase();
  const isVideo = /\.(mp4|webm|mov|m4v|ogv|ogg)$/.test(clean);
  const mt = (opts && opts.mt) ? 'margin-top:12px;' : '';
  if (isVideo) {
    return `<video src="${esc(u)}" controls playsinline preload="metadata" style="display:block;width:auto;max-width:100%;height:auto;max-height:min(72vh,640px);margin:${mt ? '12px auto 0' : '0 auto'};border-radius:12px;background:#000;"></video>`;
  }
  return `<img class="social-post-image" src="${esc(u)}" alt="" loading="lazy"${mt ? ' style="margin-top:12px;"' : ''}>`;
}

function mfArticleFeedCardHtml(post) {
  const art = post.article || {};
  const id = post.article_id || art.id;
  if (!id) return '';
  const resolve = typeof resolveMediaUrl === 'function' ? resolveMediaUrl : (u) => u;
  const title = art.title || 'Статья';
  const preview = art.preview || '';
  const cover = art.cover_image ? resolve(art.cover_image) : '';
  const readMin = Math.max(1, Number(art.reading_time_min) || 1);
  return `<button type="button" class="feed-article-card" data-art-id="${esc(String(id))}">
    <div class="feed-article-card-glow" aria-hidden="true"></div>
    <div class="feed-article-card-inner">
      <div class="feed-article-card-cover${cover ? ' has-image' : ''}"${cover ? ` style="background-image:url('${esc(cover)}')"` : ''}>
        <span class="feed-article-card-badge">${mfIco('article', 18)} Статья</span>
      </div>
      <div class="feed-article-card-body">
        <div class="feed-article-card-title">${esc(title)}</div>
        ${preview ? `<div class="feed-article-card-preview">${esc(preview)}</div>` : ''}
        <div class="feed-article-card-foot">
          <span class="feed-article-card-meta">${mfIco('read', 14)} ${readMin} мин</span>
          <span class="feed-article-card-cta">Читать <span aria-hidden="true">→</span></span>
        </div>
      </div>
    </div>
  </button>`;
}

function mfBindFeedArticleCard(root) {
  root?.querySelectorAll('.feed-article-card[data-art-id]').forEach((btn) => {
    if (btn.dataset.artBound) return;
    btn.dataset.artBound = '1';
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const aid = parseInt(btn.dataset.artId, 10);
      if (aid && typeof window.openArticle === 'function') window.openArticle(aid);
    });
  });
  window.MF_EMOJI?.attachIcons?.(root);
}
var activePostId = null;
var activeCommentsPostType = 'user';
var loadedFeedPosts = [];
var networkItems = [];
var networkLoading = false;
var networkLoaded = false;
var networkError = '';
var cachedFriends = [];
var friendsListLoaded = false;
var cachedIncoming = [];
var cachedOutgoing = [];
var friendRecommendations = [];
var friendRecLoading = false;
var friendRecLoaded = false;
var publicProfileReturnView = 'workspaceView';
var eventState = {
  events: [],
  recommended: [],
  selectedId: null,
  activeFormat: '',
  coverUrl: '',
  preferenceInterests: [],
};

/* ═══ ДАННЫЕ ОРГАНИЗАЦИЙ ════════════════════════════════════ */
var UNI_DATA = {
  'AITU':  {short:'AI', bg:'#e0e7ff', color:'#3730a3'},
  'NU':    {short:'NU', bg:'#dbeafe', color:'#1d4ed8'},
  'DKU':   {short:'DK', bg:'#d1fae5', color:'#065f46'},
  'SDU':   {short:'SD', bg:'#ffedd5', color:'#7c2d12'},
  'KBTU':  {short:'KB', bg:'#ede9fe', color:'#4c1d95'},
  'KIMEP': {short:'KI', bg:'#dbeafe', color:'#1e3a5f'},
  'ENU':   {short:'EN', bg:'#fce7f3', color:'#9d174d'},
  'KazNU': {short:'KZ', bg:'#ecfdf5', color:'#064e3b'},
};
var JOB_DATA = {
  'Kaspi.kz':    {short:'K',  bg:'#ffedd5', color:'#c2410c'},
  'Kolesa Group':{short:'KO', bg:'#dcfce7', color:'#15803d'},
  'EPAM Systems':{short:'EP', bg:'#dbeafe', color:'#1d4ed8'},
  'Google':      {short:'G',  bg:'#dcfce7', color:'#166534'},
  'Beeline KZ':  {short:'BL', bg:'#fef9c3', color:'#a16207'},
  'Kcell':       {short:'KC', bg:'#f3e8ff', color:'#7e22ce'},
  'Jusan Bank':  {short:'JU', bg:'#e0f2fe', color:'#0c4a6e'},
  'Сбер':        {short:'SB', bg:'#dcfce7', color:'#15803d'},
  'Яндекс':      {short:'YA', bg:'#fef3c7', color:'#92400e'},
  'Не работаю':  {short:'—',  bg:'#f3f4f6', color:'#6b7280'},
};
/* ═══ ХЕЛПЕРЫ ═══════════════════════════════════════════════ */
var $ = id => document.getElementById(id);
var esc = s => String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
var mediaUrl = u => (typeof resolveMediaUrl === 'function' ? resolveMediaUrl(u) : (u || ''));
var mfText = s => window.MF_EMOJI ? MF_EMOJI.render(s) : esc(s);
function prjMentionMembers() {
  if (typeof taskState !== 'undefined' && taskState.membersCache?.length) return taskState.membersCache;
  if (typeof prjState !== 'undefined' && prjState.members?.length) return prjState.members;
  return [];
}
function mfCommentText(text) {
  if (!text) return '';
  const members = prjMentionMembers();
  let html = mfText(text);
  const sorted = [...members].sort((a, b) => {
    const la = [a.first_name, a.last_name].filter(Boolean).join(' ').length;
    const lb = [b.first_name, b.last_name].filter(Boolean).join(' ').length;
    return lb - la;
  });
  for (const m of sorted) {
    const label = '@' + [m.first_name, m.last_name].filter(Boolean).join(' ').trim();
    if (!label || label === '@') continue;
    const safe = esc(label);
    html = html.split(safe).join(`<span class="mf-mention prj-mention">${safe}</span>`);
  }
  return html;
}
var mfPreview = (s, n) => {
  const str = String(s || '');
  if (str.startsWith('%%POST%%')) return '📎 Пост';
  return window.MF_EMOJI ? MF_EMOJI.preview(str, n) : str.slice(0, n || 999);
};

function profileStorageKey(userId) {
  const id = userId || currentUser?.id;
  return id ? `${STORAGE_KEY}_${id}` : STORAGE_KEY;
}

function loadProfile(userId) {
  const id = userId || currentUser?.id;
  try {
    if (id) {
      const scoped = localStorage.getItem(profileStorageKey(id));
      if (scoped) return JSON.parse(scoped);
      const legacy = localStorage.getItem(STORAGE_KEY);
      if (legacy) {
        const p = JSON.parse(legacy);
        const idMatch = p.userId && String(p.userId) === String(id);
        const emailMatch = !p.userId && p.email && currentUser?.email
          && String(p.email).toLowerCase() === String(currentUser.email).toLowerCase();
        if (idMatch || emailMatch) {
          const migrated = { ...p, userId: id };
          saveProfile(migrated, id);
          return migrated;
        }
      }
      return { userId: id };
    }
    const r = localStorage.getItem(STORAGE_KEY);
    return r ? JSON.parse(r) : {};
  } catch (e) {
    return id ? { userId: id } : {};
  }
}

function isOrgAccount(user = currentUser) {
  const role = user?.role;
  return role === 'university' || role === 'company';
}

function isUniversityAccount(user = currentUser) {
  return user?.role === 'university';
}

function isCompanyAccount(user = currentUser) {
  return user?.role === 'company';
}

function resetLocalProfileMedia(user) {
  const id = user?.id || user?.user_id;
  if (!id) return;
  const p = loadProfile(id);
  const org = isOrgAccount(user);
  const serverAvatar = user.avatar || (org ? user.logo : null) || null;
  saveProfile({
    ...p,
    userId: id,
    email: user.email || p.email,
    avatar: serverAvatar,
    avatarUrl: serverAvatar,
    logo: org ? (user.logo || user.avatar || null) : null,
    cover_image: user.cover_image !== undefined ? (user.cover_image || null) : null,
  }, id);
}

function saveProfile(d, userId) {
  const id = userId || currentUser?.id || d?.userId;
  const payload = id ? { ...d, userId: id } : d;
  try {
    localStorage.setItem(id ? profileStorageKey(id) : STORAGE_KEY, JSON.stringify(payload));
  } catch (e) {}
}

function applyCoverToProfile(coverRaw) {
  const coverEl = $('clientProfileCoverBg');
  if (!coverEl) return;
  const url = coverRaw
    ? (typeof resolveMediaUrl === 'function' ? resolveMediaUrl(coverRaw) : coverRaw)
    : '';
  if (url) {
    coverEl.style.backgroundImage = `url(${url})`;
    coverEl.style.backgroundSize = 'cover';
    coverEl.style.backgroundPosition = 'center';
  } else {
    coverEl.style.backgroundImage = '';
    coverEl.style.backgroundSize = '';
    coverEl.style.backgroundPosition = '';
  }
}

async function hydrateCurrentUserProfile() {
  if (!currentUser?.id || !currentToken) return null;
  try {
    const pd = await api(`/profile.php?user_id=${currentUser.id}`);
    const u = pd.user;
    if (!u) return null;

    let avatarResolved = u.avatar
      ? (typeof resolveMediaUrl === 'function' ? resolveMediaUrl(u.avatar) : u.avatar)
      : '';
    if (avatarResolved && !isOrgAccount(currentUser) && /\/icons\/icon(-192)?\.(png|svg|webp)(\?|$)/i.test(avatarResolved)) {
      avatarResolved = '';
    }
    if (avatarResolved) {
      currentUser.avatar = avatarResolved;
      if (isOrgAccount(currentUser)) currentUser.logo = avatarResolved;
      else delete currentUser.logo;
    } else {
      delete currentUser.avatar;
      delete currentUser.logo;
      const cleared = loadProfile(currentUser.id);
      saveProfile({
        ...cleared,
        userId: currentUser.id,
        avatar: null,
        avatarUrl: null,
        logo: null,
      }, currentUser.id);
    }
    currentUser.cover_image = u.cover_image || null;
    if (typeof u.notify_inbox_email === 'boolean') {
      currentUser.notify_inbox_email = u.notify_inbox_email;
    }
    localStorage.setItem(USER_KEY, JSON.stringify(currentUser));

    const profile = syncUserProfile({ ...currentUser, ...u });
    applyProfileToUI(profile);
    updateBadge();
    applyCoverToProfile(u.cover_image);
    return profile;
  } catch (_) {
    return null;
  }
}

function syncUserProfile(user) {
  if (!user) return loadProfile();
  const userId = user.id || user.user_id;
  const existing = loadProfile(userId);
  const sameUser = !existing.userId || String(existing.userId) === String(userId);
  const base = sameUser ? existing : { userId };
  const sv = (serverVal, localVal) => (serverVal != null && serverVal !== '') ? serverVal : (sameUser ? localVal : '');
  const org = user.role === 'university' || user.role === 'company';
  const serverAvatar = user.avatar || user.avatarUrl || (org ? user.logo : null) || null;
  const serverAvatarKnown = user.avatar !== undefined || user.avatarUrl !== undefined || (org && user.logo !== undefined);
  const profile = {
    userId,
    firstName:     user.first_name    || user.firstName    || base.firstName,
    lastName:      user.last_name     || user.lastName     || base.lastName,
    email:         user.email         || base.email,
    role:          user.role          || base.role,
    university_id: user.university_id || base.university_id,
    universityName:user.university_name || user.universityName || base.universityName,
    cover_image:   user.cover_image !== undefined ? (user.cover_image || null) : (sameUser ? base.cover_image : null),
    organization:  sv(user.organization, base.organization),
    specialty:     sv(user.specialty,    base.specialty),
    education:     sv(user.education,    base.education),
    country:       sv(user.country,      base.country),
    city:          sv(user.city,         base.city),
    bio:           sv(user.bio,          base.bio),
    interest1:     sv(user.interest1,    base.interest1),
    interest2:     sv(user.interest2,    base.interest2),
    interest3:     sv(user.interest3,    base.interest3),
    avatar:        serverAvatarKnown ? (serverAvatar || null) : (sameUser ? base.avatar : null),
    avatarUrl:     serverAvatarKnown ? (serverAvatar || null) : (sameUser ? base.avatarUrl : null),
    logo:          org ? sv(user.logo || user.avatar, sameUser ? base.logo : null) : null,
    company_id:    user.company_id || base.company_id,
    company_name:  user.company_name || user.companyName || base.company_name,
  };
  saveProfile(profile, userId);
  return profile;
}

function getUniversityId(user = currentUser) {
  return user?.university_id || loadProfile()?.university_id || null;
}

function purgeStaleProfileAvatar() {
  if (!currentUser?.id) return;
  const p = loadProfile(currentUser.id);
  const sessionAvatar = currentUser.avatar || null;
  if ((p.avatar || p.avatarUrl) && !sessionAvatar) {
    saveProfile({
      ...p,
      userId: currentUser.id,
      avatar: null,
      avatarUrl: null,
      logo: isOrgAccount() ? p.logo : null,
    }, currentUser.id);
  }
}

function getAvatarUrl(profile = null) {
  const candidate = profile || currentUser || {};
  const org = isOrgAccount(candidate);
  const raw = candidate.avatar || candidate.avatarUrl || candidate.photo
    || (org ? (candidate.logo || '') : '')
    || '';
  const resolved = typeof resolveMediaUrl === 'function' ? resolveMediaUrl(raw) : raw;
  if (!org && resolved && /\/icons\/icon(-192)?\.(png|svg|webp)(\?|$)/i.test(resolved)) {
    return '';
  }
  return resolved;
}

function syncAccountAvatarFromEntity(logoUrl) {
  if (!logoUrl || !currentUser) return;
  const resolved = typeof resolveMediaUrl === 'function' ? resolveMediaUrl(logoUrl) : logoUrl;
  currentUser.avatar = resolved;
  currentUser.logo = resolved;
  localStorage.setItem(USER_KEY, JSON.stringify(currentUser));
  const p = loadProfile();
  saveProfile({ ...p, avatar: resolved, avatarUrl: resolved, logo: resolved });
  applyAvatarEverywhere(resolved);
}

async function refreshAccountBranding() {
  if (!currentUser || !currentToken) return;
  try {
    if (isCompanyAccount()) {
      const d = await api('/companies.php?action=my');
      const co = d.company;
      if (!co) return;
      currentUser.company_id = co.id;
      currentUser.company_name = co.company_name;
      currentUser.first_name = co.company_name;
      if (co.logo) syncAccountAvatarFromEntity(co.logo);
      else updateBadge();
      localStorage.setItem(USER_KEY, JSON.stringify(currentUser));
      syncUserProfile(currentUser);
      return;
    }
    if (isUniversityAccount()) {
      const d = await api('/universities.php?action=my');
      const uni = d.university;
      if (!uni) return;
      currentUser.university_id = uni.id;
      currentUser.university_name = uni.university_name;
      currentUser.first_name = uni.university_name;
      if (uni.logo) syncAccountAvatarFromEntity(uni.logo);
      else updateBadge();
      localStorage.setItem(USER_KEY, JSON.stringify(currentUser));
      syncUserProfile(currentUser);
    }
  } catch (e) {}
}
function setAvatarElement(el, avatarUrl, fallbackText) {
  if (!el) return;
  const resolved = avatarUrl && typeof resolveMediaUrl === 'function'
    ? resolveMediaUrl(avatarUrl)
    : avatarUrl;
  if (resolved) {
    el.classList.add('has-photo');
    el.style.backgroundImage = '';
    let img = el.querySelector('img');
    if (!img) {
      img = document.createElement('img');
      el.textContent = '';
      el.appendChild(img);
    }
    if (img.dataset.src !== resolved) {
      img.dataset.src = resolved;
      img.src = resolved;
    }
    img.alt = fallbackText || 'Аватар';
    img.onerror = () => {
      el.classList.remove('has-photo');
      img.remove();
      el.textContent = fallbackText || '?';
    };
    return;
  }
  el.classList.remove('has-photo');
  el.style.backgroundImage = '';
  el.querySelector('img')?.remove();
  el.textContent = fallbackText || '';
}
async function parseJsonResponse(response, source='Сервер') {
  const raw = await response.text();
  if (response.status === 413) {
    throw new Error('Файл слишком большой для сервера (413). Админ: на сервере выполните sudo bash deploy/fix-413-upload.sh. Сожмите фото или выберите файл меньше 25 МБ.');
  }
  let data;
  try { data = raw ? JSON.parse(raw) : {}; }
  catch(e) {
    const preview = raw.replace(/<[^>]+>/g,'').trim().slice(0,300);
    if (/413|Request Entity Too Large/i.test(preview)) {
      throw new Error('Файл слишком большой для сервера (nginx 413). Сожмите изображение или обратитесь к администратору.');
    }
    throw new Error(`${source} вернул не JSON: ${preview}`);
  }
  if(!response.ok) throw new Error(data.error || `${source}: HTTP ${response.status}`);
  return data;
}

function getSpecialtyLabel(v) {
  if (!v) return '';
  // Free-text values are returned as-is; legacy codes are mapped
  const MAP = {
    'computer-science':'Computer Science','design':'UX/UI Design',
    'business':'Business Administration','data':'Data Science',
  };
  return MAP[v] || v;
}
function getInterestLabel(v) {
  if (!v) return '';
  const MAP = {
    'design':'UX/UI Design','frontend':'Frontend Dev','backend':'Backend Dev',
    'mobile':'Mobile Dev','devops':'DevOps / Cloud','cybersecurity':'Cybersecurity',
    'ai':'AI / ML','data':'Data Science','blockchain':'Blockchain / Web3',
    'gamedev':'Game Dev','graphic':'Graphic Design','motion':'Motion Design',
    'product-design':'Product Design','product':'Product Management',
    'marketing':'Marketing','startup':'Стартапы','finance':'Финансы',
    'sales':'Продажи','hr':'HR / Рекрутинг','research':'Research',
    'science':'Науки','math':'Математика','medicine':'Медицина',
    'law':'Право','education':'Образование','photography':'Фотография',
    'video':'Видео','music':'Музыка','writing':'Контент / Текст',
    'art':'Искусство','sports':'Спорт','travel':'Путешествия',
    'environment':'Экология','social':'Социальные проекты',
  };
  return MAP[v] || v;
}
window.getInterestLabel = getInterestLabel;

function getUserFullName(u) {
  if (!u) return '';
  if (u.role === 'university') {
    return u.university_name || u.universityName || u.first_name || u.firstName || '';
  }
  if (u.role === 'company') {
    return u.company_name || u.companyName || u.first_name || u.firstName || '';
  }
  return [(u.first_name||u.firstName), (u.last_name||u.lastName)].filter(Boolean).join(' ');
}
function getUserInitials(u) {
  const n = getUserFullName(u);
  return n ? n.split(' ').map(p=>p[0]||'').join('').toUpperCase().slice(0,2) : 'YOU';
}

function showMsg(id, text, type='info') {
  const el=$(id); if(!el) return;
  el.textContent=text; el.className=`auth-message auth-message-${type}`;
}
function showMiniNotice(text) {
  if (!text) return;
  window.alert(text);
}

/* ═══ ТЕМА ══════════════════════════════════════════════════ */
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  document.documentElement.classList.toggle('mf-theme-dark', t === 'dark');
  document.documentElement.classList.toggle('mf-theme-light', t !== 'dark');
  try {
    document.dispatchEvent(new CustomEvent('mf:theme-changed', { detail: { theme: t } }));
  } catch (_) {}
  const ic = document.querySelector('.theme-toggle-icon');
  const btn = $('themeToggleButton');
  if (btn) {
    btn.classList.remove('is-switching');
    void btn.offsetWidth;
    btn.classList.add('is-switching');
    setTimeout(() => btn.classList.remove('is-switching'), 600);
  }
  const themeLabel = $('themeToggleLabel');
  if (themeLabel) themeLabel.textContent = t === 'dark' ? 'Светлая' : 'Тёмная';
  if (ic) {
    const icoId = t === 'dark' ? 'sun' : 'moon';
    if (window.MF_EMOJI?.icon) {
      ic.innerHTML = MF_EMOJI.icon(icoId, 38);
    } else {
      // Fallback до загрузки библиотеки — применим после DOMContentLoaded
      ic.textContent = t === 'dark' ? '☀️' : '🌙';
      document.addEventListener('DOMContentLoaded', () => {
        const el = document.querySelector('.theme-toggle-icon');
        if (el && window.MF_EMOJI?.icon) el.innerHTML = MF_EMOJI.icon(icoId, 38);
      }, { once: true });
    }
  }
}
function toggleTheme() {
  const t = document.documentElement.dataset.theme==='dark'?'light':'dark';
  applyTheme(t); localStorage.setItem('mendflow_theme', t);
}
window.toggleTheme = toggleTheme;
window.applyTheme = applyTheme;

/* ═══ МАРШРУТЫ / URL (сохранение раздела при F5) ═══════════════ */
// TEMP: Sprint 3 — список скрытых разделов; выключить флаг MF_S3_DEMO_ONLY для S4+
var MF_S3_BLOCKED_VIEWS = new Set([
  'internshipsView', 'projectsView', 'coursesView', 'courseDetailView', 'courseEditorView',
  'growthView', 'prepView', 'helpView', 'eventsView', 'eventDetailView', 'ideasView', 'connectView', 'chatsView',
  'adminReportsView', 'universityView', 'companyView', 'clubView',
  'discussionDetailView', 'articleDetailView', 'articleEditorView',
]);
var MF_S3_BLOCKED_FEED_SECTIONS = new Set(['discussions', 'articles']);
function mfS3DemoOnly() { return !!window.MF_S3_DEMO_ONLY; }
function mfS3ViewBlocked(viewId, opts) {
  opts = opts || {};
  if (!mfS3DemoOnly() || !viewId) return false;
  if (opts.allowS3PublicProject && viewId === 'projectsView') return false;
  return MF_S3_BLOCKED_VIEWS.has(viewId);
}
function mfS3ApplyDemoNav() {
  if (!mfS3DemoOnly()) return;
  document.documentElement.classList.add('mf-s3-demo-only');
  document.querySelectorAll('[data-view-target]').forEach(function (el) {
    if (MF_S3_BLOCKED_VIEWS.has(el.dataset.viewTarget)) el.classList.add('mf-s3-hide');
  });
  document.querySelectorAll('[data-feed-section="discussions"], [data-feed-section="articles"]').forEach(function (el) {
    if (el.matches('button.feed-mode-tab')) el.classList.add('mf-s3-hide');
  });
  ['eventsRailCard', 'projectRecRailCard', 'friendsRailMore', 'mobileNavMoreBtn'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.classList.add('mf-s3-hide');
  });
}
window.mfS3ApplyDemoNav = mfS3ApplyDemoNav;

var MF_ROUTE_VIEWS = {
  feed: 'workspaceView',
  career: 'internshipsView',
  projects: 'projectsView',
  courses: 'coursesView',
  growth: 'growthView',
  prep: 'prepView',
  help: 'helpView',
  events: 'eventsView',
  ideas: 'ideasView',
  network: 'connectView',
  chats: 'chatsView',
  profile: 'clientProfileView',
  admin: 'adminReportsView',
  p: 'projectsView',
};
var MF_VIEW_ROUTES = Object.fromEntries(
  Object.entries(MF_ROUTE_VIEWS).map(([route, viewId]) => [viewId, route])
);
MF_VIEW_ROUTES.projectsView = 'projects';

function mfParsePathSlug() {
  const m = location.pathname.match(/^\/p\/([^/?#]+)\/?$/i);
  return m ? decodeURIComponent(m[1]) : null;
}

function mfGetPendingProjectSlug() {
  const fromPath = mfParsePathSlug();
  if (fromPath) return fromPath;
  if (window.__MF_PENDING_PROJECT_SLUG__) return String(window.__MF_PENDING_PROJECT_SLUG__);
  try {
    const stored = sessionStorage.getItem('mf_pending_project_slug');
    return stored || null;
  } catch (_) {
    return null;
  }
}

function mfRememberPendingProjectSlug(slug) {
  if (!slug) return;
  window.__MF_PENDING_PROJECT_SLUG__ = slug;
  try { sessionStorage.setItem('mf_pending_project_slug', slug); } catch (_) {}
}

function mfClearPendingProjectSlug() {
  delete window.__MF_PENDING_PROJECT_SLUG__;
  try { sessionStorage.removeItem('mf_pending_project_slug'); } catch (_) {}
}

async function mfShowPublicProjectInvite() {
  const slug = mfGetPendingProjectSlug();
  if (!slug || currentToken) return;
  mfRememberPendingProjectSlug(slug);
  let box = $('publicProjectInvite');
  if (!box) {
    box = document.createElement('div');
    box.id = 'publicProjectInvite';
    box.className = 'public-project-invite';
    $('loginCard')?.insertAdjacentElement('beforebegin', box);
  }
  box.innerHTML = '<p style="margin:0;color:var(--text-muted,#64748b)">Загрузка проекта…</p>';
  box.hidden = false;
  box.classList.remove('is-hidden');
  try {
    const d = await api(`/projects.php?action=detail&slug=${encodeURIComponent(slug)}`);
    const p = d?.project;
    if (!p) throw new Error('not found');
    const owner = `${p.first_name || ''} ${p.last_name || ''}`.trim();
    const desc = (p.description || '').trim();
    box.innerHTML = `
      <div class="public-project-invite__inner">
        <p class="public-project-invite__eyebrow">Публичный проект</p>
        <h3 class="public-project-invite__title">${esc(p.title || 'Проект')}</h3>
        ${owner ? `<p class="public-project-invite__owner">${esc(owner)}</p>` : ''}
        ${desc ? `<p class="public-project-invite__desc">${esc(desc.slice(0, 220))}${desc.length > 220 ? '…' : ''}</p>` : ''}
        <p class="public-project-invite__hint">Войдите или зарегистрируйтесь, чтобы открыть проект</p>
      </div>`;
  } catch (_) {
    box.innerHTML = '<p class="public-project-invite__hint">Войдите, чтобы открыть проект по ссылке</p>';
  }
}

function mfParseHash() {
  const parts = (location.hash || '').replace(/^#\/?/, '').split('/').filter(Boolean);
  const route = parts[0] || localStorage.getItem('mf_last_view') || 'feed';
  if (route === 'p' && parts[1]) {
    return { route: 'p', viewId: 'projectsView', sub: decodeURIComponent(parts[1]), projectSlug: decodeURIComponent(parts[1]) };
  }
  const viewId = MF_ROUTE_VIEWS[route] || 'workspaceView';
  const sub = parts[1] || null;
  return { route, viewId, sub };
}

function mfWriteProjectPublicUrl(slug, opts = {}) {
  if (!slug) return;
  const url = `${location.origin}/p/${encodeURIComponent(slug)}`;
  const state = { viewId: 'projectsView', projectSlug: slug };
  if (opts.replace) history.replaceState(state, '', url);
  else history.pushState(state, '', url);
}

async function mfOpenProjectBySlug(slug) {
  if (!slug) return;
  mfRememberPendingProjectSlug(slug);
  if (!currentToken) {
    showAuth('login');
    mfShowPublicProjectInvite();
    return;
  }
  showView('projectsView', { skipHash: true, allowS3PublicProject: true });
  try {
    const d = await api(`/projects.php?action=detail&slug=${encodeURIComponent(slug)}`);
    if (d?.project?.id) {
      await prjOpenProject(d.project.id, { skipUrl: true });
      if (d.project.slug) mfWriteProjectPublicUrl(d.project.slug, { replace: true });
      mfClearPendingProjectSlug();
    }
  } catch (e) {
    mfToast?.(e.message || 'Проект не найден', 'error');
    if (mfS3DemoOnly()) showView('workspaceView', { replaceHash: true });
    else showView('projectsView');
  }
}
window.mfOpenProjectBySlug = mfOpenProjectBySlug;

function mfHandleDeepLinks() {
  const slug = mfGetPendingProjectSlug();
  if (slug) {
    mfOpenProjectBySlug(slug);
    return true;
  }
  const parsed = mfParseHash();
  if (parsed.route === 'p' && parsed.projectSlug) {
    mfOpenProjectBySlug(parsed.projectSlug);
    return true;
  }
  return false;
}

function mfWriteHash(viewId, opts = {}) {
  const route = MF_VIEW_ROUTES[viewId] || 'feed';
  let hash = window.MF_SHELL_MODE ? `#${route}` : `#/${route}`;
  if (viewId === 'workspaceView' && feedFilter.section && feedFilter.section !== 'feed') {
    if (window.MF_SHELL_MODE) hash = '#feed';
    else hash += `/${feedFilter.section}`;
  }
  const url = `${location.pathname}${location.search}${hash}`;
  const state = { viewId, section: feedFilter.section };
  if (opts.replace) history.replaceState(state, '', url);
  else history.pushState(state, '', url);
  localStorage.setItem('mf_last_view', route);
  localStorage.setItem('mf_last_section', feedFilter.section || 'feed');
}

function mfRestoreAppView(opts = {}) {
  if (!opts.skipDeepLink && mfHandleDeepLinks()) return 'projectsView';
  let { viewId, sub } = mfParseHash();
  if (mfS3DemoOnly()) {
    if (sub && MF_S3_BLOCKED_FEED_SECTIONS.has(sub)) sub = null;
    if (mfS3ViewBlocked(viewId, opts)) viewId = 'workspaceView';
    if (typeof feedFilter !== 'undefined') feedFilter.section = 'feed';
  } else if (viewId === 'workspaceView' && sub && ['discussions', 'articles'].includes(sub)) {
    feedFilter.section = sub;
  }
  showView(viewId, { skipHash: true, replaceHash: !!opts.replaceHash, ...opts });
  return viewId;
}

function refreshViewData(viewId) {
  switch (viewId) {
    case 'workspaceView':
      updateFeedSectionUI();
      setTimeout(function () {
        loadFriendRecommendations(true);
        loadProjectRecommendations(true);
      }, 400);
      if (feedFilter.section === 'discussions') {
        if (typeof loadDiscussions === 'function') loadDiscussions(window.discState?.tab || 'new');
      } else if (feedFilter.section === 'articles') {
        if (typeof loadArticles === 'function') loadArticles(window.artState?.tab || 'popular');
      } else if (typeof loadFeed === 'function') {
        loadFeed(1, false, { force: false });
      }
      break;
    case 'connectView':
      window.MF_EMOJI?.attachIcons?.($('connectView'));
      loadNetworkData(true);
      window.mfDeferIdle?.(() => loadFriendRecommendations(true), 800);
      break;
    case 'projectsView':
      window.mfDeferIdle?.(() => loadProjectRecommendations(true), 600);
      if (prjState.tab === 'my') prjLoadMy();
      else prjLoadExplore();
      break;
    case 'eventsView':
      window.MF_EMOJI?.attachIcons?.($('eventsView'));
      loadEvents();
      window.MF_EVENTS_MAP?.onExploreViewShow();
      break;
    case 'coursesView':
      window.MF_EMOJI?.attachIcons?.($('coursesView'));
      if (typeof crsLoadList === 'function') crsLoadList();
      break;
    case 'growthView':
      window.mfWarmGrowthCaches?.();
      window.growthLoad?.();
      break;
    case 'prepView':
      window.prepLoad?.();
      break;
    case 'helpView':
      window.helpLoad?.();
      break;
    case 'ideasView':
      window.MF_EMOJI?.attachIcons?.($('ideasView'));
      frLoadPlatformIdeas();
      break;
    case 'internshipsView':
      window.MF_EMOJI?.attachIcons?.($('internshipsView'));
      careerUpdateRoleUI();
      careerSwitchTab(careerState.tab || 'feed');
      break;
    case 'chatsView':
      window.MF_EMOJI?.attachIcons?.($('chatsView'));
      if (typeof loadConversations === 'function') loadConversations();
      break;
    case 'clientProfileView':
      if (currentUser) {
        applyCoverToProfile(currentUser.cover_image || loadProfile()?.cover_image);
        updateBadge();
        updateProfileActivity();
        loadProfilePosts();
        window.mfDeferIdle?.(() => {
          loadFriends();
          loadProfileBadges(currentUser.id, {
            compactId: 'clientProfileBadges',
            panelId: 'clientProfileBadgesPanel',
          });
        }, 400);
      }
      break;
    case 'adminReportsView':
      adminLoadPanel();
      break;
    default:
      break;
  }
}

/* ═══ ГЛОБАЛЬНЫЙ ПОИСК ═══════════════════════════════════════ */
var _gsTimer = null;
var _gsLastQ = '';

function attachGlobalSearch() {
  const input = $('globalSearchInput');
  const drop = $('globalSearchDropdown');
  if (!input || !drop) return;
  if (input.dataset.mfSearchBound === '1') return;
  input.dataset.mfSearchBound = '1';

  const hide = () => {
    drop.classList.add('is-hidden');
    input.setAttribute('aria-expanded', 'false');
  };

  const openPost = (id) => {
    hide();
    showView('workspaceView');
    feedFilter.search = '';
    if ($('workspaceSearchInput')) $('workspaceSearchInput').value = '';
    openPostDetail?.(+id);
  };

  const openPerson = (id) => {
    hide();
    const rec = friendRecommendations.find(r => String(r.id) === String(id));
    if (rec) { openUserProfile(recToNetworkItem(rec)); return; }
    const item = networkItems.find(x => String(x.db_id) === String(id));
    if (item) openUserProfile(item);
    else api(`/profile.php?user_id=${id}`).then(d => {
      if (d?.user) openUserProfile({ type: 'people', db_id: d.user.id, title: [d.user.first_name, d.user.last_name].filter(Boolean).join(' '), avatar: d.user.avatar, subtitle: d.user.organization || '' });
    }).catch(() => mfToast?.('Профиль не найден', 'error'));
  };

  const renderResults = (data) => {
    const sections = [];
    const mk = (title, items, render) => {
      if (!items?.length) return;
      sections.push(`<div class="gs-section"><div class="gs-section-title">${title}</div>${items.map(render).join('')}</div>`);
    };
    mk('Люди', data.people, p => `
      <button type="button" class="gs-item" data-gs-type="people" data-gs-id="${p.id}">
        <div class="gs-item-avatar">${p.avatar ? `<img src="${esc(mediaUrl(p.avatar))}" alt="">` : esc((p.name || '?').charAt(0).toUpperCase())}</div>
        <div class="gs-item-body"><div class="gs-item-title">${esc(p.name)}</div><div class="gs-item-sub">${esc(p.subtitle || 'Участник')}</div></div>
      </button>`);
    mk('Проекты', data.projects, p => `
      <button type="button" class="gs-item" data-gs-type="project" data-gs-id="${p.id}" data-gs-slug="${esc(p.slug || '')}">
        <div class="gs-item-icon">P</div>
        <div class="gs-item-body"><div class="gs-item-title">${esc(p.title)}</div><div class="gs-item-sub">${esc(p.owner || 'Проект')}</div></div>
      </button>`);
    mk('Посты', data.posts, p => `
      <button type="button" class="gs-item" data-gs-type="post" data-gs-id="${p.id}">
        <div class="gs-item-icon">✎</div>
        <div class="gs-item-body"><div class="gs-item-title">${esc(p.preview || 'Пост')}</div><div class="gs-item-sub">${esc(p.author || '')}</div></div>
      </button>`);
    mk('Университеты', data.universities, u => `
      <button type="button" class="gs-item" data-gs-type="uni" data-gs-id="${u.id}">
        <div class="gs-item-icon">🎓</div>
        <div class="gs-item-body"><div class="gs-item-title">${esc(u.name)}</div><div class="gs-item-sub">${esc(u.city || 'Вуз')}</div></div>
      </button>`);

    if (!sections.length) {
      drop.innerHTML = `<div class="gs-empty">Ничего не найдено по «${esc(data.q || '')}»</div>`;
    } else {
      drop.innerHTML = sections.join('');
    }
    drop.classList.remove('is-hidden');
    input.setAttribute('aria-expanded', 'true');

    drop.querySelectorAll('.gs-item').forEach(btn => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.gsType;
        const id = btn.dataset.gsId;
        if (type === 'people') openPerson(id);
        else if (type === 'project') {
          hide();
          const slug = btn.dataset.gsSlug;
          if (slug) mfOpenProjectBySlug(slug);
          else prjOpenProject(+id);
        }
        else if (type === 'post') openPost(id);
        else if (type === 'uni') {
          hide();
          if (typeof openUniversityPage === 'function') openUniversityPage(+id);
        }
      });
    });
  };

  const runSearch = async (q) => {
    if (q.length < 2) { hide(); drop.innerHTML = ''; return; }
    if (q === _gsLastQ && drop.innerHTML && !drop.classList.contains('is-hidden')) return;
    _gsLastQ = q;
    drop.innerHTML = '<div class="gs-loading">Ищем…</div>';
    drop.classList.remove('is-hidden');
    try {
      const d = await api(`/search.php?q=${encodeURIComponent(q)}&limit=6`);
      if (input.value.trim() !== q) return;
      renderResults(d);
    } catch (e) {
      drop.innerHTML = `<div class="gs-empty">${esc(e.message || 'Ошибка поиска')}</div>`;
    }
  };

  input.addEventListener('input', () => {
    clearTimeout(_gsTimer);
    const q = input.value.trim();
    _gsTimer = setTimeout(() => runSearch(q), 320);
  });
  input.addEventListener('focus', () => {
    const q = input.value.trim();
    if (q.length >= 2) runSearch(q);
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') { hide(); input.blur(); }
    if (e.key === 'Enter') {
      const q = input.value.trim();
      if (q.length >= 2) {
        hide();
        showView('connectView');
        const ci = $('connectSearchInput');
        if (ci) { ci.value = q; loadNetworkData(true); renderConnectResults(); }
      }
    }
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('#globalSearchWrap')) hide();
  });

  document.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      // S6-D4: быстрые действия; если модуль не загрузился, работает прежний поиск.
      if (window.mfCommandPalette) { window.mfCommandPalette.open(); return; }
      input.focus();
      input.select();
    }
  });

  $('friendsRailMore')?.addEventListener('click', () => showView('connectView'));
  $('projectRecRailMore')?.addEventListener('click', () => {
    showView('projectsView');
    document.querySelector('[data-prj-tab="explore"]')?.click();
  });
}

/* ═══ НАВИГАЦИЯ — переключение разделов ═════════════════════ */
function showView(id, opts = {}) {
  opts = opts || {};
  if (window.MF_SHELL_MODE && id === 'workspaceView' && !opts.skipHash) {
    try { location.hash = '#feed'; } catch (_) {}
  }
  if (mfS3ViewBlocked(id, opts)) {
    try { window.mfToast?.('Раздел откроется позже', 'info'); } catch (_) {}
    if (id !== 'workspaceView') {
      return showView('workspaceView', { skipHash: !!opts.skipHash, replaceHash: true, skipRefresh: !!opts.skipRefresh });
    }
    id = 'workspaceView';
  }
  const prevView = document.querySelector('.app-view.app-view-active')?.id;
  if (prevView === id && !opts.skipRefresh && !opts.forceRefresh) {
    opts.skipRefresh = true;
  }
  if (prevView === 'adminReportsView' && id !== 'adminReportsView') {
    mfLockModeratorPanel();
  }
  if (id === 'adminReportsView' && !opts.skipModPassword) {
    mfEnsureModeratorPanelAccess().then(ok => {
      if (ok) showView(id, { ...opts, skipModPassword: true });
    });
    return;
  }
  if (id !== 'projectsView') {
    PRJ_MODAL_IDS.forEach(mid => prjHideModal(mid));
    prjSetFocusMode(false);
  }
  document.querySelectorAll('.app-view').forEach(v => {
    v.classList.add('is-hidden');
    v.classList.remove('app-view-active');
  });
  const el=$(id);
  if(el){ el.classList.remove('is-hidden'); el.classList.add('app-view-active'); }
  document.querySelectorAll('[data-view-target]').forEach(b => {
    b.classList.toggle('is-active', b.dataset.viewTarget===id);
  });
  if (id !== 'chatsView') $('chatsView')?.classList.remove('has-active-chat');
  window.scrollTo(0, 0);
  if (!opts.skipRefresh) {
    const viewId = id;
    requestAnimationFrame(() => refreshViewData(viewId));
  }
  if (!opts.skipHash && MF_VIEW_ROUTES[id]) mfWriteHash(id, { replace: !!opts.replaceHash });
  if (window.MF_PWA?.syncBottomNav) window.MF_PWA.syncBottomNav(id);
}
window.showView = showView;

function attachNavigation() {
  mfS3ApplyDemoNav();
  if (!document.documentElement.dataset.mfNavDelegate) {
    document.documentElement.dataset.mfNavDelegate = '1';
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-view-target]');
      if (!btn || btn.disabled || btn.closest('.is-hidden')) return;
      const viewId = btn.dataset.viewTarget;
      if (!viewId) return;
      if (btn.tagName === 'A') e.preventDefault();
      e.stopPropagation();
      showView(viewId);
    });
  }
  if (!window.MF_SHELL_MODE) {
    window.addEventListener('hashchange', () => {
      if (!currentToken || $('appShell')?.classList.contains('is-hidden')) return;
      const parsed = mfParseHash();
      if (parsed.route === 'p' && parsed.projectSlug) {
        mfOpenProjectBySlug(parsed.projectSlug);
        return;
      }
      const { viewId, sub } = parsed;
      const active = document.querySelector('.app-view.app-view-active')?.id;
      if (active === viewId) {
        if (viewId !== 'workspaceView' || !sub || sub === feedFilter.section) return;
      }
      mfRestoreAppView({ skipHash: true });
    });
  }
  window.addEventListener('popstate', (e) => {
    if (window.MF_MOBILE?.handlePopState?.(e)) return;
    if (e.state?.mfOverlay && !e.state.viewId) return;
    if (!currentToken) return;
    if (!window.MF_SHELL_MODE && $('appShell')?.classList.contains('is-hidden')) return;
    if (e.state?.viewId) showView(e.state.viewId, { skipHash: true });
    else mfRestoreAppView({ skipRefresh: false });
  });
  // Пилюля профиля в топбаре
  $('userPill')?.addEventListener('click', () => {
    if (isUniversityAccount()) {
      const uniId = getUniversityId();
      if (uniId && typeof openUniversityPage === 'function') {
        openUniversityPage(uniId);
      } else {
        showView('universityView');
        if (typeof window._fallbackUniView === 'function') window._fallbackUniView();
      }
      return;
    }
    if (isCompanyAccount()) {
      const coId = currentUser?.company_id || loadProfile()?.company_id;
      if (coId && typeof openCompanyPage === 'function') {
        openCompanyPage(coId);
      } else {
        api('/companies.php?action=my').then(d => {
          if (d.company?.id) openCompanyPage(d.company.id);
        }).catch(() => prjShowToast('Профиль компании не найден'));
      }
      return;
    }
    const profile = loadProfile();
    showView('clientProfileView');
    applyProfileToUI(profile);
  });
  // Назад в профиле
  $('clientProfileBackButton')?.addEventListener('click', () => showView('workspaceView'));
  $('profileBackButton')?.addEventListener('click', () => showView('clientProfileView'));
  $('chatMobileBackBtn')?.addEventListener('click', () => setChatThreadVisible(false));

  // ── Cover photo upload ────────────────────────────────────
  $('clientCoverEditBtn')?.addEventListener('click', () => {
    let inp = document.getElementById('_coverFileInput');
    if (!inp) {
      inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = 'image/*';
      inp.id = '_coverFileInput';
      inp.style.display = 'none';
      document.body.appendChild(inp);
      inp.addEventListener('change', async () => {
        const file = inp.files?.[0];
        if (!file) return;
        const btn = $('clientCoverEditBtn');
        if (btn) { btn.textContent = 'Загрузка...'; btn.disabled = true; }
        try {
          const fd = new FormData();
          fd.append('image', file);
          const res = await fetch(getMfApiBase() + '/upload.php', {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + currentToken },
            body: fd,
          });
          const d = await res.json();
          if (d.url) {
            applyCoverToProfile(d.url);
            const p = loadProfile();
            saveProfile({ ...p, cover_image: d.url });
            // Persist to DB (ignore errors)
            try {
              await api('/profile.php', { method: 'PUT', body: JSON.stringify({ cover_image: d.url }) });
            } catch(_) {}
            if (typeof mfToast === 'function') mfToast('Обложка обновлена', 'success');
          } else {
            alert(d.error || 'Ошибка загрузки');
          }
        } catch(e) {
          alert('Ошибка: ' + e.message);
        } finally {
          if (btn) {
            btn.innerHTML = '<svg class="cover-edit-ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></svg>Обложка';
            btn.disabled = false;
          }
          inp.value = '';
        }
      });
    }
    inp.click();
  });

  // Apply saved cover on profile open
  $('userPill')?.addEventListener('click', () => {
    applyCoverToProfile(currentUser?.cover_image || loadProfile()?.cover_image);
  }, { capture: true });
  // Тема
  $('themeToggleButton')?.addEventListener('click', toggleTheme);
  // Табы профиля
  document.querySelectorAll('[data-profile-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-profile-tab]').forEach(b=>b.classList.remove('is-active'));
      btn.classList.add('is-active');
      document.querySelectorAll('[data-profile-panel]').forEach(p => {
        p.classList.toggle('is-active', p.dataset.profilePanel===btn.dataset.profileTab);
      });
    });
  });
  // Табы настроек
  document.querySelectorAll('[data-settings-panel]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-settings-panel]').forEach(b=>b.classList.remove('is-active'));
      btn.classList.add('is-active');
      document.querySelectorAll('[data-settings-panel-content]').forEach(p => {
        p.classList.toggle('profile-settings-panel-active', p.dataset.settingsPanelContent===btn.dataset.settingsPanel);
      });
    });
  });
}

/* ═══ ПОКАЗ/СКРЫТИЕ ПРИЛОЖЕНИЯ ══════════════════════════════ */
function showApp() {
  document.body.classList.remove('mf-auth-open');
  $('registerScreen')?.classList.remove('auth-screen-active');
  $('loginScreen')?.classList.remove('auth-screen-active');
  $('appShell')?.classList.remove('is-hidden');
  mfS3ApplyDemoNav();
  updateBadge();
  const deferIdle = (fn, fallbackMs) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(fn, { timeout: fallbackMs || 2500 });
    else setTimeout(fn, fallbackMs || 400);
  };
  deferIdle(() => fetchUserCount(), 1200);
  deferIdle(() => {
    loadEvents();
    loadEventPreferences();
  }, 1500);
  if (currentToken && currentUser && typeof initSprint5Realtime === 'function' && !window.RT) {
    initSprint5Realtime({
      apiBase: getMfApiBase(),
      token: currentToken,
      currentUser,
    });
  }
  if (isUniversityAccount() && !mfS3DemoOnly()) {
    document.dispatchEvent(new CustomEvent('mf:auth-ready'));
    const uniId = getUniversityId();
    if (uniId && typeof openUniversityPage === 'function') {
      openUniversityPage(uniId);
      return;
    }
    showView('universityView');
    if (typeof window._fallbackUniView === 'function') window._fallbackUniView();
    return;
  }
  window.mfDeferIdle?.(() => pollNotifications(), 500);
  document.dispatchEvent(new CustomEvent('mf:auth-ready'));
  mfRestoreAppView({ replaceHash: true });
  if (typeof loadFeed === 'function') {
    window.__MF_FEED_BOOTSTRAP__ = true;
    setTimeout(() => loadFeed(1, false, { force: true }), 0);
  }
  setTimeout(pollNotifications, 120);
}
function mfOpenAuthFromHash() {
  // S6-A1: ссылка из письма о сбросе пароля открывает форму нового пароля, а не регистрацию.
  if (new URLSearchParams(location.search).get('reset')) { showAuth('reset'); return; }
  const route = (location.hash || '').replace(/^#\/?/, '').split('/').filter(Boolean)[0]?.toLowerCase();
  if (route === 'login') showAuth('login');
  else if (route === 'register') showAuth('register');
  else showAuth('register');
}
window.mfOpenAuthFromHash = mfOpenAuthFromHash;

function showAuth(screen='register', regStep) {
  window.__MF_APP_INTERACTIVE__ = false;
  window.mfClearNavQueue?.();
  document.body.classList.add('mf-auth-open');
  $('appShell')?.classList.add('is-hidden');
  $('registerScreen')?.classList.remove('auth-screen-active');
  $('loginScreen')?.classList.remove('auth-screen-active');

  if (screen === 'login') {
    $('loginScreen')?.classList.add('auth-screen-active');
    showLoginCard('login');
  } else if (screen === 'forgot') {
    $('loginScreen')?.classList.add('auth-screen-active');
    showLoginCard('forgot');
  } else if (screen === 'reset') {
    $('loginScreen')?.classList.add('auth-screen-active');
    showLoginCard('reset');
  } else {
    $('registerScreen')?.classList.add('auth-screen-active');
    showRegStep(typeof regStep === 'number' ? regStep : 1);
  }
  document.dispatchEvent(new CustomEvent('mf:auth-open'));
}

function showLoginCard(which = 'login') {
  $('loginCard')?.classList.toggle('is-hidden', which !== 'login');
  $('loginCard')?.classList.toggle('auth-card-active', which === 'login');
  $('forgotPasswordCard')?.classList.toggle('is-hidden', which !== 'forgot');
  $('resetPasswordCard')?.classList.toggle('is-hidden', which !== 'reset');
}

function showRegStep(step) {
  $('regCardStep1')?.classList.toggle('is-hidden', step !== 1);
  $('regCardStep2')?.classList.toggle('is-hidden', step !== 2);
  $('regCardStep3')?.classList.toggle('is-hidden', step !== 3);
}

var pendingVerifyEmail = '';
var verifyTimerId = null;

function getVerifyCode() {
  return [...document.querySelectorAll('#verifyCodeRow .verify-code-input')]
    .map(i => i.value.trim()).join('');
}

function clearVerifyInputs() {
  document.querySelectorAll('#verifyCodeRow .verify-code-input').forEach(i => {
    i.value = '';
    i.classList.remove('is-filled', 'is-error');
  });
  document.querySelector('#verifyCodeRow .verify-code-input')?.focus();
}

function showVerifyCode(code, emailSent) {
  const notice = $('verifyDemoNotice');
  const codeEl = $('verifyDemoCode');
  const label  = $('verifyCodeLabel');
  const hint   = $('verifyCodeHint');
  if (!code || !notice) return;
  notice.classList.remove('is-hidden');
  if (codeEl) codeEl.textContent = code;
  if (label) {
    label.textContent = emailSent
      ? 'Код подтверждения'
      : 'Письмо не отправлено — используйте код ниже';
  }
  if (hint) {
    hint.textContent = emailSent
      ? 'Код также отправлен на email. Если не видите письмо — проверьте «Спам».'
      : 'Настройте Resend или SMTP в .env для отправки писем на почту.';
  }
  // Автозаполнение полей кода
  const inputs = [...document.querySelectorAll('#verifyCodeRow .verify-code-input')];
  code.replace(/\D/g,'').slice(0,6).split('').forEach((ch, i) => {
    if (inputs[i]) { inputs[i].value = ch; inputs[i].classList.add('is-filled'); }
  });
}

function hideVerifyCode() {
  $('verifyDemoNotice')?.classList.add('is-hidden');
  if ($('verifyDemoCode')) $('verifyDemoCode').textContent = '——';
}

function startVerifyResendTimer(seconds = 60) {
  const timerEl = $('verifyTimer');
  const resendBtn = $('verifyResendButton');
  if (verifyTimerId) clearInterval(verifyTimerId);
  let left = seconds;
  if (resendBtn) resendBtn.classList.add('is-hidden');
  if (timerEl) timerEl.textContent = `Отправить снова через ${left} сек`;
  verifyTimerId = setInterval(() => {
    left -= 1;
    if (left <= 0) {
      clearInterval(verifyTimerId);
      verifyTimerId = null;
      if (timerEl) timerEl.textContent = '';
      resendBtn?.classList.remove('is-hidden');
      return;
    }
    if (timerEl) timerEl.textContent = `Отправить снова через ${left} сек`;
  }, 1000);
}

function openVerifyStep(email, code, message, emailSent) {
  pendingVerifyEmail = email || '';
  if ($('verifyEmailDisplay')) $('verifyEmailDisplay').textContent = pendingVerifyEmail;
  hideVerifyCode();
  clearVerifyInputs();
  showAuth('register', 2);
  if (code) showVerifyCode(code, !!emailSent);
  if (message) showMsg('registerMessage', message, code && !emailSent ? 'info' : 'success');
  startVerifyResendTimer(60);
}

function attachVerifyCodeInputs() {
  const inputs = [...document.querySelectorAll('#verifyCodeRow .verify-code-input')];
  inputs.forEach((input, idx) => {
    input.addEventListener('input', () => {
      input.value = input.value.replace(/\D/g, '').slice(0, 1);
      input.classList.toggle('is-filled', !!input.value);
      input.classList.remove('is-error');
      if (input.value && idx < inputs.length - 1) inputs[idx + 1].focus();
    });
    input.addEventListener('keydown', e => {
      if (e.key === 'Backspace' && !input.value && idx > 0) inputs[idx - 1].focus();
    });
    input.addEventListener('paste', e => {
      e.preventDefault();
      const text = (e.clipboardData?.getData('text') || '').replace(/\D/g, '').slice(0, 6);
      text.split('').forEach((ch, i) => {
        if (inputs[i]) {
          inputs[i].value = ch;
          inputs[i].classList.add('is-filled');
        }
      });
      inputs[Math.min(text.length, inputs.length - 1)]?.focus();
    });
  });
}
function hydrateInboxEmailToggle() {
  const el = $('notifyInboxEmailToggle');
  if (!el) return;
  const v = currentUser?.notify_inbox_email;
  el.checked = v !== false && v !== 0;
}

function updateBadge() {
  const name = getUserFullName(currentUser);
  const init = getUserInitials(currentUser);
  if ($('topbarUserName') && name) $('topbarUserName').textContent = name;
  if ($('profileSettingsName') && name) $('profileSettingsName').textContent = name;
  if ($('profileSettingsEmail') && currentUser?.email) $('profileSettingsEmail').textContent = currentUser.email;
  hydrateInboxEmailToggle();
  const avatarUrl = getAvatarUrl();
  ['topbarAvatar', 'composerAvatar', 'profileSettingsAvatar', 'profileAvatar', 'clientProfileAvatar', 'profileCvAvatar'].forEach(id => {
    setAvatarElement($(id), avatarUrl, init);
  });
}

/* ═══ СЧЁТЧИК ПОЛЬЗОВАТЕЛЕЙ ════════════════════════════════ */
async function fetchUserCount() {
  try {
    if (typeof window.mfEnsureApi === 'function') await window.mfEnsureApi();
    const base = getMfApiBase();
    const r = await fetch(`${base}/users.php?count=1`);
    const d = await r.json();
    if(d.count && $('onlineCount')) $('onlineCount').textContent = new Intl.NumberFormat('ru-RU').format(d.count);
  } catch(e){}
}

/* ═══ API БАЗОВЫЙ ЗАПРОС ════════════════════════════════════ */
function resolveAuthToken() {
  if (currentToken) return currentToken;
  const t = localStorage.getItem(TOKEN_KEY);
  if (t) currentToken = t;
  return currentToken || null;
}

var mfSessionCookieToken = null;

/** HttpOnly-cookie для SSE выставляет сервер: из JS её не прочитать. */
function persistTokenCookie(token) {
  if (!token || mfSessionCookieToken === token) return;
  mfSessionCookieToken = token;
  fetch(`${getMfApiBase()}/session.php`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Auth-Token': token },
    body: JSON.stringify({ action: 'cookie' }),
  }).catch(() => { mfSessionCookieToken = null; });
}

/** Отзывает токен на сервере; при недоступном сервере выход всё равно завершается. */
function mfRevokeSession(token) {
  mfSessionCookieToken = null;
  if (!token) return Promise.resolve();
  const request = fetch(`${getMfApiBase()}/session.php`, {
    method: 'POST',
    credentials: 'same-origin',
    keepalive: true,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Auth-Token': token },
    body: JSON.stringify({ action: 'logout' }),
  }).catch(() => {});
  return Promise.race([request, new Promise((resolve) => setTimeout(resolve, 1500))]);
}

function clearTokenCookie() {
  try {
    document.cookie = 'mf_token=; path=/; max-age=0; SameSite=Lax';
  } catch (_) {}
}

async function api(endpoint, opts={}) {
  const attempt = opts.__mfAttempt || 0;
  const method = String(opts.method || 'GET').toUpperCase();
  const isRead = method === 'GET' || method === 'HEAD';
  const maxAttempts = isRead ? 2 : 3;
  const { __mfAttempt, timeoutMs, ...fetchOpts } = opts;
  const epPath = String(endpoint).split('?')[0];
  const isHeavyRead =
    isRead
    && (/\/growth(_admin)?\.php$/i.test(epPath)
      || /\/friends\.php$/i.test(epPath)
      || /\/network\.php$/i.test(epPath));
  const readBudget = isHeavyRead
    ? window.MF_GROWTH_API_BUDGET_MS || 10000
    : window.MF_API_BUDGET_MS || 4500;
  const budget = timeoutMs ?? (isRead ? readBudget : window.MF_API_WRITE_BUDGET_MS || 12000);

  if (typeof window.mfEnsureApi === 'function') {
    await window.mfEnsureApi();
  }
  let url = (window.API_BASE || (window.location.origin + '/api')).replace(/\/$/, '') + endpoint;
  let ctrl = null;
  let timer = null;
  const outerSignal = fetchOpts.signal;
  if (budget > 0 && typeof AbortController !== 'undefined') {
    ctrl = new AbortController();
    timer = setTimeout(() => ctrl.abort(), budget);
    if (outerSignal) {
      outerSignal.addEventListener('abort', () => ctrl.abort(), { once: true });
    }
  }
  const cfg = {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(fetchOpts.headers || {}) },
    ...fetchOpts,
    signal: ctrl ? ctrl.signal : outerSignal,
  };
  const token = resolveAuthToken();
  if (token) {
    cfg.headers['Authorization'] = `Bearer ${token}`;
    cfg.headers['X-Auth-Token'] = token;
  }
  let res;
  try {
    res = await fetch(url, cfg);
  } catch (e) {
    const aborted = e && (e.name === 'AbortError' || /abort/i.test(String(e.message || '')));
    if (attempt < maxAttempts - 1 && (aborted || !e.status)) {
      await new Promise((r) => setTimeout(r, aborted ? 180 : 350 * (attempt + 1)));
      return api(endpoint, { ...fetchOpts, timeoutMs, __mfAttempt: attempt + 1 });
    }
    if (aborted) {
      const err = new Error('Сервер отвечает дольше обычного. Нажмите «Повторить» или обновите страницу.');
      err.code = 'MF_TIMEOUT';
      throw err;
    }
    throw new Error('Нет соединения с сервером');
  } finally {
    if (timer) clearTimeout(timer);
  }
  const raw = await res.text();
  let data;
  try { data = JSON.parse(raw); }
  catch(e) {
    const preview = raw.replace(/<[^>]+>/g,'').trim().slice(0,300);
    throw new Error('Сервер вернул не JSON (' + url + '): ' + preview);
  }
  if (!res.ok) {
    if (res.status >= 502 && res.status <= 504 && attempt < maxAttempts - 1) {
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      return api(endpoint, { ...fetchOpts, __mfAttempt: attempt + 1 });
    }
    const err = new Error(data.error||`HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

window.resolveAuthToken = resolveAuthToken;
window.api = api;

async function mfWarmGrowthCaches() {
  if (!resolveAuthToken()) return;
  const t = window.MF_GROWTH_API_BUDGET_MS || 10000;
  const jobs = [
    window.api('/growth.php?action=map', { timeoutMs: t }).then((d) => {
      window.MF_CACHE?.set('growth_map', d);
    }),
    window.api('/growth.php?action=today', { timeoutMs: t }).then((d) => {
      window.MF_CACHE?.set('growth_today', d);
    }),
    window.api('/growth.php?action=plan', { timeoutMs: t }).then((d) => {
      window.MF_CACHE?.set('growth_plan', d?.plan ?? d);
    }),
  ];
  await Promise.allSettled(jobs);
}

async function mfWarmAppCaches() {
  if (!resolveAuthToken() || window.__MF_WARM_DONE__) return;
  window.__MF_WARM_DONE__ = true;
  const feedKey = typeof feedCacheKey === 'function' ? feedCacheKey(1) : 'feed_p1';
  await Promise.allSettled([
    window.api('/posts.php?page=1&section=feed&mode=mixed', { timeoutMs: 8000 }).then((d) => {
      if (d?.posts?.length) window.MF_CACHE?.set(feedKey, d.posts);
    }),
    mfWarmGrowthCaches(),
    window.api('/friends.php?type=count', { timeoutMs: 8000 }).catch(() => {}),
  ]);
}

window.mfWarmAppCaches = mfWarmAppCaches;
window.mfWarmGrowthCaches = mfWarmGrowthCaches;

/* ═══ БЛОКИРОВКИ И ЖАЛОБЫ ═══════════════════════════════════ */
var mfBlockedIds = new Set();
var mfReportDraft = null;

async function mfLoadBlockedIds() {
  if (!currentToken) { mfBlockedIds = new Set(); return; }
  try {
    const d = await api('/blocks.php?type=ids');
    mfBlockedIds = new Set((d.blocked_ids || []).map(String));
  } catch (_) {
    mfBlockedIds = new Set();
  }
}

function mfIsBlocked(uid) {
  return uid && mfBlockedIds.has(String(uid));
}

function mfCloseCtxMenu() {
  $('mfCtxMenu')?.classList.add('is-hidden');
}

function mfOpenCtxMenu(evt, items) {
  if (!items?.length) return;
  evt.preventDefault();
  evt.stopPropagation();
  const menu = $('mfCtxMenu');
  if (!menu) return;
  menu.innerHTML = items.map((it, i) =>
    `<button type="button" class="mf-ctx-item${it.danger ? ' is-danger' : ''}" data-ctx-idx="${i}">${esc(it.label)}</button>`
  ).join('');
  menu._items = items;
  menu.classList.remove('is-hidden');
  const pad = 12;
  const maxW = 220;
  const maxH = items.length * 42 + pad;
  menu.style.left = Math.min(evt.clientX, window.innerWidth - maxW - pad) + 'px';
  menu.style.top = Math.min(evt.clientY, window.innerHeight - maxH - pad) + 'px';
  menu.querySelectorAll('[data-ctx-idx]').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = +btn.dataset.ctxIdx;
      menu._items[idx]?.action?.();
      mfCloseCtxMenu();
    });
  });
}

document.addEventListener('click', e => {
  if (!e.target.closest('#mfCtxMenu') && !e.target.closest('.mf-ctx-trigger')) mfCloseCtxMenu();
});
document.addEventListener('scroll', mfCloseCtxMenu, true);

async function mfBlockUser(userId, userName) {
  if (!currentUser || String(userId) === String(currentUser.id)) return;
  const name = userName || 'этого пользователя';
  if (!confirm(`Заблокировать ${name}? Вы больше не будете видеть друг друга в ленте и чатах.`)) return;
  try {
    await api('/blocks.php', { method: 'POST', body: JSON.stringify({ action: 'block', user_id: +userId }) });
    mfBlockedIds.add(String(userId));
    mfToast?.(`${name} заблокирован(а)`, 'success');
    if (typeof loadFeed === 'function') loadFeed();
    if (typeof loadConversations === 'function') loadConversations();
    if (typeof loadFriends === 'function') loadFriends();
    loadBlockedUsersList();
    const pub = $('publicProfileView');
    if (pub && pub.classList.contains('app-view-active')) {
      showView(publicProfileReturnView || 'workspaceView');
    }
  } catch (err) {
    mfToast?.(err.message || 'Не удалось заблокировать', 'error');
  }
}

async function mfUnblockUser(userId) {
  try {
    await api('/blocks.php', { method: 'POST', body: JSON.stringify({ action: 'unblock', user_id: +userId }) });
    mfBlockedIds.delete(String(userId));
    mfToast?.('Пользователь разблокирован', 'success');
    loadBlockedUsersList();
  } catch (err) {
    mfToast?.(err.message || 'Ошибка', 'error');
  }
}

function mfOpenReportModal({ target_type, target_id, label }) {
  if (!currentUser) { alert('Войдите, чтобы пожаловаться'); return; }
  mfReportDraft = { target_type, target_id: +target_id, label };
  if ($('reportReasonSelect')) $('reportReasonSelect').value = 'spam';
  if ($('reportCommentInput')) $('reportCommentInput').value = '';
  if ($('reportModalLabel')) $('reportModalLabel').textContent = label || 'контент';
  $('reportModal')?.classList.remove('is-hidden');
}

function mfCloseReportModal() {
  mfReportDraft = null;
  $('reportModal')?.classList.add('is-hidden');
}

async function mfSubmitReport() {
  if (!mfReportDraft) return;
  const reason = $('reportReasonSelect')?.value || 'other';
  const comment = ($('reportCommentInput')?.value || '').trim();
  const btn = $('reportSubmitBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Отправляем…'; }
  try {
    await api('/reports.php', {
      method: 'POST',
      body: JSON.stringify({
        target_type: mfReportDraft.target_type,
        target_id: mfReportDraft.target_id,
        reason,
        comment,
      }),
    });
    mfCloseReportModal();
    mfToast?.('Жалоба отправлена. Спасибо!', 'success');
  } catch (err) {
    mfToast?.(err.message || 'Не удалось отправить жалобу', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Отправить жалобу'; }
  }
}

function mfModerationMenuForUser(userId, userName, contentItems) {
  if (!currentUser || String(userId) === String(currentUser.id)) return contentItems || [];
  return [
    ...(contentItems || []),
    { label: 'Пожаловаться', action: () => mfOpenReportModal({ target_type: 'user', target_id: +userId, label: userName || 'пользователя' }) },
    { label: 'Заблокировать пользователя', danger: true, action: () => mfBlockUser(+userId, userName) },
  ];
}

function mfBindModerationTrigger(el, items) {
  if (!el || !items?.length) return;
  el.addEventListener('click', e => mfOpenCtxMenu(e, items));
}

async function loadBlockedUsersList() {
  const list = $('profileBlockedList');
  if (!list || !currentToken) return;
  list.innerHTML = '<p class="upf-blocked-empty">Загрузка…</p>';
  try {
    const d = await api('/blocks.php?type=list');
    const rows = d.blocked || [];
    if (!rows.length) {
      list.innerHTML = '<p class="upf-blocked-empty">Никого нет в чёрном списке</p>';
      return;
    }
    list.innerHTML = rows.map(u => {
      const name = [u.first_name, u.last_name].filter(Boolean).join(' ') || 'Участник';
      const ini = name.charAt(0).toUpperCase();
      const av = u.avatar
        ? `<img src="${esc(u.avatar)}" alt="" style="width:100%;height:100%;object-fit:cover">`
        : esc(ini);
      return `<div class="upf-blocked-row">
        <div class="upf-blocked-row-av">${av}</div>
        <div class="upf-blocked-row-name">${esc(name)}</div>
        <button type="button" class="upf-blocked-unblock" data-unblock-uid="${u.id}">Разблокировать</button>
      </div>`;
    }).join('');
    list.querySelectorAll('[data-unblock-uid]').forEach(btn => {
      btn.addEventListener('click', () => mfUnblockUser(+btn.dataset.unblockUid));
    });
  } catch (_) {
    list.innerHTML = '<p class="upf-blocked-empty">Не удалось загрузить список</p>';
  }
}

function attachModerationUi() {
  $('closeReportButton')?.addEventListener('click', mfCloseReportModal);
  $('closeReportBackdrop')?.addEventListener('click', mfCloseReportModal);
  $('cancelReportButton')?.addEventListener('click', mfCloseReportModal);
  $('reportSubmitBtn')?.addEventListener('click', mfSubmitReport);
  attachAdminReportsUi();
  attachModPanelPasswordUi();
}

/* ═══ АДМИН — ПАНЕЛЬ МОДЕРАЦИИ ═══════════════════════════════ */
var mfPlatformAdmin = false;
var mfModeratorPanelPassword = null;
var mfModeratorPanelPasswordRequired = true;
var adminReportsFilter = 'new';
var adminActivePanel = 'overview';
var adminUsersQuery = '';
var mfModPanelPwResolver = null;

function mfLockModeratorPanel() {
  mfModeratorPanelPassword = null;
}

async function moderatorApi(endpoint, opts = {}) {
  if (!mfModeratorPanelPassword) {
    const err = new Error('Требуется пароль панели модерации');
    err.status = 403;
    throw err;
  }
  const headers = { ...(opts.headers || {}), 'X-Moderator-Password': mfModeratorPanelPassword };
  try {
    return await api(endpoint, { ...opts, headers });
  } catch (e) {
    if (e.status === 403 && e.data?.panel_password_required) {
      mfLockModeratorPanel();
    }
    throw e;
  }
}

function mfCloseModPanelPasswordModal() {
  $('modPanelPasswordModal')?.classList.add('is-hidden');
  if ($('modPanelPasswordInput')) $('modPanelPasswordInput').value = '';
  if ($('modPanelPasswordError')) {
    $('modPanelPasswordError').classList.add('is-hidden');
    $('modPanelPasswordError').textContent = '';
  }
  if (mfModPanelPwResolver) {
    mfModPanelPwResolver(false);
    mfModPanelPwResolver = null;
  }
}

async function mfSubmitModPanelPassword() {
  const input = $('modPanelPasswordInput');
  const errEl = $('modPanelPasswordError');
  const btn = $('modPanelPasswordSubmit');
  const pw = (input?.value || '').trim();
  if (!pw) {
    if (errEl) {
      errEl.textContent = 'Введите пароль';
      errEl.classList.remove('is-hidden');
    }
    return;
  }
  if (btn) { btn.disabled = true; btn.textContent = 'Проверка…'; }
  try {
    await api('/admin.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'verify_panel', password: pw }),
    });
    mfModeratorPanelPassword = pw;
    $('modPanelPasswordModal')?.classList.add('is-hidden');
    if (input) input.value = '';
    if (errEl) errEl.classList.add('is-hidden');
    if (mfModPanelPwResolver) {
      mfModPanelPwResolver(true);
      mfModPanelPwResolver = null;
    }
  } catch (err) {
    if (errEl) {
      errEl.textContent = err.message || 'Неверный пароль';
      errEl.classList.remove('is-hidden');
    }
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Войти'; }
  }
}

function mfPromptModeratorPanelPassword() {
  return new Promise(resolve => {
    mfModPanelPwResolver = resolve;
    if ($('modPanelPasswordInput')) $('modPanelPasswordInput').value = '';
    if ($('modPanelPasswordError')) {
      $('modPanelPasswordError').classList.add('is-hidden');
      $('modPanelPasswordError').textContent = '';
    }
    $('modPanelPasswordModal')?.classList.remove('is-hidden');
    setTimeout(() => $('modPanelPasswordInput')?.focus(), 50);
  });
}

async function mfEnsureModeratorPanelAccess() {
  if (!mfPlatformAdmin) {
    mfToast?.('Нет доступа к модерации', 'error');
    return false;
  }
  if (mfModeratorPanelPassword) return true;
  return mfPromptModeratorPanelPassword();
}

function attachModPanelPasswordUi() {
  $('modPanelPasswordClose')?.addEventListener('click', mfCloseModPanelPasswordModal);
  $('modPanelPasswordCancel')?.addEventListener('click', mfCloseModPanelPasswordModal);
  $('modPanelPasswordBackdrop')?.addEventListener('click', mfCloseModPanelPasswordModal);
  $('modPanelPasswordSubmit')?.addEventListener('click', mfSubmitModPanelPassword);
  $('modPanelPasswordInput')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); mfSubmitModPanelPassword(); }
  });
}

var MF_REPORT_REASON_LABELS = {
  spam: 'Спам',
  insult: 'Оскорбления',
  fraud: 'Мошенничество',
  inappropriate: 'Неприемлемый контент',
  fake: 'Фейковый аккаунт или бот',
  other: 'Другое',
};
var MF_REPORT_TARGET_LABELS = {
  post: 'Пост',
  comment: 'Комментарий',
  message: 'Сообщение',
  user: 'Профиль',
  project_task: 'Задача',
  project_task_comment: 'Комментарий к задаче',
  project_post: 'Пост в проекте',
  project_post_comment: 'Комментарий в проекте',
};
var MF_REPORT_STATUS_LABELS = {
  new: 'Новая',
  reviewed: 'Просмотрена',
  resolved: 'Решена',
};
var MF_MOD_ACTION_LABELS = {
  platform_ban: 'Бан платформы',
  platform_unban: 'Разбан',
  admin_block: 'Блок (админ)',
  delete_content: 'Удаление контента',
  support_reply: 'Ответ на обращение',
  support_status: 'Статус обращения',
  trust_legit: 'Проверен: настоящий',
  trust_fake: 'Фейк или бот: бан',
};

async function mfCheckPlatformAdmin() {
  mfPlatformAdmin = false;
  if (!currentToken) {
    mfUpdateAdminNav(false, 0);
    return;
  }
  try {
    const d = await api('/admin.php?action=access');
    mfPlatformAdmin = !!d.platform_admin;
    mfModeratorPanelPasswordRequired = d.panel_password_required !== false;
    mfUpdateAdminNav(mfPlatformAdmin, d.new_reports_count || 0);
    window.growthSyncTabs?.();
  } catch (_) {
    mfUpdateAdminNav(false, 0);
  }
}

function mfUpdateAdminNav(show, count) {
  $('adminMenuItem')?.classList.toggle('is-hidden', !show);
  $('mobileAdminMenuItem')?.classList.toggle('is-hidden', !show);
  $('shellAdminNavItem')?.classList.toggle('is-hidden', !show);
  $('profileAdminLinkCard')?.classList.toggle('is-hidden', !show);
  const badge = $('adminReportsBadge');
  if (badge) {
    const n = Number(count) || 0;
    badge.textContent = n > 99 ? '99+' : String(n);
    badge.classList.toggle('is-hidden', !show || n <= 0);
  }
}

function adminFormatDate(dt) {
  if (!dt) return '—';
  let str = String(dt).replace(' ', 'T');
  if (!str.includes('+') && !str.endsWith('Z') && str.includes('T')) str += 'Z';
  const d = new Date(str);
  if (isNaN(d.getTime())) return dt;
  return d.toLocaleString('ru-RU', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function adminDeniedHtml(msg) {
  return `<p class="adm-empty adm-denied">${esc(msg || 'Нет доступа. Раздел только для модераторов платформы.')}</p>`;
}

async function adminApiPost(action, body) {
  return moderatorApi('/admin.php', { method: 'POST', body: JSON.stringify({ action, ...body }) });
}

async function adminBanUser(userId, reason) {
  if (!confirm('Забанить пользователя на платформе? Все его сессии будут сброшены.')) return;
  try {
    await adminApiPost('ban', { user_id: +userId, reason: reason || '' });
    mfToast?.('Пользователь забанен', 'success');
    if (adminActivePanel === 'users') adminLoadUsers();
  } catch (err) {
    mfToast?.(err.message || 'Ошибка', 'error');
  }
}

async function adminUnbanUser(userId) {
  if (!confirm('Разбанить пользователя?')) return;
  try {
    await adminApiPost('unban', { user_id: +userId });
    mfToast?.('Пользователь разбанен', 'success');
    if (adminActivePanel === 'users') adminLoadUsers();
  } catch (err) {
    mfToast?.(err.message || 'Ошибка', 'error');
  }
}

async function adminBlockUser(userId) {
  if (!confirm('Заблокировать пользователя от имени модератора?')) return;
  try {
    await adminApiPost('block_user', { user_id: +userId });
    mfToast?.('Пользователь заблокирован', 'success');
  } catch (err) {
    mfToast?.(err.message || 'Ошибка', 'error');
  }
}

async function adminReportPatch(id, payload) {
  return moderatorApi('/reports.php', { method: 'PATCH', body: JSON.stringify({ id: +id, ...payload }) });
}

function adminRenderReportRow(r) {
  const reporter = esc([r.reporter_first_name, r.reporter_last_name].filter(Boolean).join(' ') || `ID ${r.reporter_id}`);
  const reason = esc(MF_REPORT_REASON_LABELS[r.reason] || r.reason);
  const target = esc(MF_REPORT_TARGET_LABELS[r.target_type] || r.target_type);
  const status = esc(MF_REPORT_STATUS_LABELS[r.status] || r.status);
  const comment = r.comment ? `<p class="adm-row-comment">${esc(r.comment)}</p>` : '';
  const email = r.reporter_email ? `<span class="adm-row-email">${esc(r.reporter_email)}</span>` : '';
  const ti = r.target_info || {};
  const preview = ti.preview ? `<p class="adm-row-preview">«${esc(ti.preview)}»</p>` : '';
  const authorLine = ti.author_name
    ? `<p class="adm-row-line"><strong>Автор:</strong> ${esc(ti.author_name)}${ti.author_id ? ` · ID ${ti.author_id}` : ''}${ti.author_id ? ` <button type="button" class="adm-link-btn" data-adm-open="user" data-target-id="${ti.author_id}">Профиль</button>` : ''}</p>`
    : '';
  const existsBadge = ti.exists === false ? '<span class="adm-badge adm-badge--gone">Контент удалён</span>' : '';
  const canDelete = r.target_type !== 'user' && ti.exists !== false;
  const authorId = ti.author_id || (r.target_type === 'user' ? r.target_id : null);
  return `<article class="adm-row" data-report-id="${r.id}">
    <div class="adm-row-top">
      <span class="adm-row-id">#${r.id}</span>
      <span class="adm-status adm-status--${esc(r.status)}">${status}</span>
      ${existsBadge}
      <time class="adm-row-time">${esc(adminFormatDate(r.created_at))}</time>
    </div>
    <div class="adm-row-body">
      <p class="adm-row-line"><strong>Кто:</strong> ${reporter} ${email}</p>
      <p class="adm-row-line"><strong>На что:</strong> ${target} · ID ${r.target_id}
        <button type="button" class="adm-link-btn" data-adm-open="${esc(r.target_type)}" data-target-id="${r.target_id}">Открыть</button>
      </p>
      <p class="adm-row-line"><strong>Причина:</strong> ${reason}</p>
      ${authorLine}
      ${preview}
      ${comment}
    </div>
    <div class="adm-row-actions">
      ${canDelete ? `<button type="button" class="ghost-button adm-action-btn adm-action-btn--danger" data-report-id="${r.id}" data-adm-action="delete_content">Удалить контент</button>` : ''}
      ${authorId ? `<button type="button" class="ghost-button adm-action-btn adm-action-btn--danger" data-report-id="${r.id}" data-adm-action="ban_author" data-author-id="${authorId}">Забанить автора</button>` : ''}
      ${authorId ? `<button type="button" class="ghost-button adm-action-btn" data-adm-action="block_author" data-author-id="${authorId}">Заблокировать</button>` : ''}
      ${r.status !== 'reviewed' ? `<button type="button" class="ghost-button adm-action-btn" data-report-id="${r.id}" data-adm-action="reviewed">Просмотрено</button>` : ''}
      ${r.status !== 'resolved' ? `<button type="button" class="primary-button adm-action-btn" data-report-id="${r.id}" data-adm-action="resolved">Решено</button>` : ''}
      ${r.status !== 'new' ? `<button type="button" class="ghost-button adm-action-btn" data-report-id="${r.id}" data-adm-action="new">В новые</button>` : ''}
    </div>
  </article>`;
}

function adminOpenReportTarget(type, id) {
  if (!id) return;
  if (type === 'user') {
    openUserProfile({ db_id: id, title: 'Пользователь', tags: [] });
  } else if (type === 'post' && typeof openPostDetail === 'function') {
    openPostDetail(id);
  } else {
    mfToast?.('Открытие этого типа контента пока только через соответствующий раздел', 'info');
  }
}

function adminBindReportActions(list) {
  list.querySelectorAll('[data-adm-action="delete_content"]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Удалить контент по этой жалобе? Действие необратимо.')) return;
      btn.disabled = true;
      try {
        await adminReportPatch(btn.dataset.reportId, { delete_content: true, status: 'resolved' });
        mfToast?.('Контент удалён', 'success');
        await mfCheckPlatformAdmin();
        adminLoadReports();
      } catch (err) {
        mfToast?.(err.message || 'Ошибка', 'error');
        btn.disabled = false;
      }
    });
  });
  list.querySelectorAll('[data-adm-action="ban_author"]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const authorId = +btn.dataset.authorId;
      const reason = prompt('Причина бана (необязательно):', 'Жалоба #' + btn.dataset.reportId) || '';
      if (reason === null) return;
      btn.disabled = true;
      try {
        await adminReportPatch(btn.dataset.reportId, { ban_author: true, ban_reason: reason, status: 'resolved' });
        mfToast?.('Автор забанен', 'success');
        await mfCheckPlatformAdmin();
        adminLoadReports();
      } catch (err) {
        mfToast?.(err.message || 'Ошибка', 'error');
        btn.disabled = false;
      }
    });
  });
  list.querySelectorAll('[data-adm-action="block_author"]').forEach(btn => {
    btn.addEventListener('click', () => adminBlockUser(+btn.dataset.authorId));
  });
  list.querySelectorAll('[data-adm-action="reviewed"], [data-adm-action="resolved"], [data-adm-action="new"]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = +btn.dataset.reportId;
      const status = btn.dataset.admAction;
      if (!id || !status) return;
      btn.disabled = true;
      try {
        await adminReportPatch(id, { status });
        mfToast?.('Статус обновлён', 'success');
        await mfCheckPlatformAdmin();
        adminLoadReports();
      } catch (err) {
        mfToast?.(err.message || 'Ошибка', 'error');
        btn.disabled = false;
      }
    });
  });
  list.querySelectorAll('[data-adm-open]').forEach(btn => {
    btn.addEventListener('click', () => adminOpenReportTarget(btn.dataset.admOpen, +btn.dataset.targetId));
  });
}

async function adminLoadReports() {
  const list = $('adminReportsList');
  if (!list) return;
  if (!mfPlatformAdmin) {
    list.innerHTML = adminDeniedHtml();
    return;
  }
  list.innerHTML = '<p class="adm-empty">Загрузка…</p>';
  try {
    const d = await moderatorApi(`/reports.php?status=${encodeURIComponent(adminReportsFilter)}&limit=100`);
    const rows = d.reports || [];
    if (!rows.length) {
      list.innerHTML = '<p class="adm-empty">Жалоб в этом статусе пока нет</p>';
      mfCheckPlatformAdmin();
      return;
    }
    list.innerHTML = rows.map(adminRenderReportRow).join('');
    adminBindReportActions(list);
    mfCheckPlatformAdmin();
  } catch (err) {
    list.innerHTML = adminDeniedHtml(err.message || 'Не удалось загрузить');
  }
}

function adminLoadStats() {
  const root = $('adminOverview');
  if (!root) return;
  if (!mfPlatformAdmin) {
    root.innerHTML = adminDeniedHtml();
    return;
  }
  window.adminOverviewLoad?.();
}

function adminRenderUserRow(u) {
  const name = esc([u.first_name, u.last_name].filter(Boolean).join(' ') || 'Участник');
  const banned = u.is_banned ? '<span class="adm-badge adm-badge--ban">Забанен</span>' : '';
  const deleted = u.is_deleted ? '<span class="adm-badge adm-badge--gone">Удалён</span>' : '';
  const role = u.role ? `<span class="adm-row-email">${esc(u.role)}</span>` : '';
  return `<article class="adm-row adm-user-row">
    <div class="adm-row-top">
      <span class="adm-row-id">#${u.id}</span>
      ${banned}${deleted}
      <time class="adm-row-time">${esc(adminFormatDate(u.created_at))}</time>
    </div>
    <div class="adm-row-body">
      <p class="adm-row-line"><strong>${name}</strong> ${role}</p>
      <p class="adm-row-line adm-row-email">${esc(u.email || '—')}</p>
      ${u.ban_reason ? `<p class="adm-row-line"><strong>Бан:</strong> ${esc(u.ban_reason)}</p>` : ''}
    </div>
    <div class="adm-row-actions">
      <button type="button" class="adm-link-btn" data-adm-user-open="${u.id}">Профиль</button>
      ${!u.is_banned ? `<button type="button" class="ghost-button adm-action-btn adm-action-btn--danger" data-adm-user-ban="${u.id}">Забанить</button>` : `<button type="button" class="ghost-button adm-action-btn" data-adm-user-unban="${u.id}">Разбанить</button>`}
      <button type="button" class="ghost-button adm-action-btn" data-adm-user-block="${u.id}">Заблокировать</button>
    </div>
  </article>`;
}

async function adminLoadUsers() {
  const list = $('adminUsersList');
  if (!list) return;
  if (!mfPlatformAdmin) {
    list.innerHTML = adminDeniedHtml();
    return;
  }
  list.innerHTML = '<p class="adm-empty">Загрузка…</p>';
  try {
    const q = adminUsersQuery ? `&q=${encodeURIComponent(adminUsersQuery)}` : '';
    const d = await moderatorApi(`/admin.php?action=users&limit=80${q}`);
    const rows = d.users || [];
    if (!rows.length) {
      list.innerHTML = '<p class="adm-empty">Пользователи не найдены</p>';
      return;
    }
    list.innerHTML = rows.map(adminRenderUserRow).join('');
    list.querySelectorAll('[data-adm-user-open]').forEach(btn => {
      btn.addEventListener('click', () => openUserProfile({ db_id: +btn.dataset.admUserOpen, title: 'Пользователь', tags: [] }));
    });
    list.querySelectorAll('[data-adm-user-ban]').forEach(btn => {
      btn.addEventListener('click', () => {
        const reason = prompt('Причина бана (необязательно):') || '';
        if (reason === null) return;
        adminBanUser(+btn.dataset.admUserBan, reason);
      });
    });
    list.querySelectorAll('[data-adm-user-unban]').forEach(btn => {
      btn.addEventListener('click', () => adminUnbanUser(+btn.dataset.admUserUnban));
    });
    list.querySelectorAll('[data-adm-user-block]').forEach(btn => {
      btn.addEventListener('click', () => adminBlockUser(+btn.dataset.admUserBlock));
    });
  } catch (err) {
    list.innerHTML = adminDeniedHtml(err.message || 'Не удалось загрузить пользователей');
  }
}

function adminRenderLogRow(l) {
  const admin = esc([l.admin_first_name, l.admin_last_name].filter(Boolean).join(' ') || `ID ${l.admin_id}`);
  const action = esc(MF_MOD_ACTION_LABELS[l.action] || l.action);
  const target = l.target_type ? `${esc(l.target_type)} #${l.target_id}` : '—';
  const details = l.details ? `<p class="adm-row-comment">${esc(l.details)}</p>` : '';
  return `<article class="adm-row adm-log-row">
    <div class="adm-row-top">
      <span class="adm-row-id">${action}</span>
      <time class="adm-row-time">${esc(adminFormatDate(l.created_at))}</time>
    </div>
    <div class="adm-row-body">
      <p class="adm-row-line"><strong>Модератор:</strong> ${admin}</p>
      <p class="adm-row-line"><strong>Объект:</strong> ${target}</p>
      ${details}
    </div>
  </article>`;
}

async function adminLoadLogs() {
  const list = $('adminLogsList');
  if (!list) return;
  if (!mfPlatformAdmin) {
    list.innerHTML = adminDeniedHtml();
    return;
  }
  list.innerHTML = '<p class="adm-empty">Загрузка…</p>';
  try {
    const d = await moderatorApi('/admin.php?action=logs&limit=100');
    const rows = d.logs || [];
    if (!rows.length) {
      list.innerHTML = '<p class="adm-empty">Записей пока нет</p>';
      return;
    }
    list.innerHTML = rows.map(adminRenderLogRow).join('');
  } catch (err) {
    list.innerHTML = adminDeniedHtml(err.message || 'Не удалось загрузить логи');
  }
}

function adminSwitchPanel(panel) {
  adminActivePanel = panel || 'overview';
  document.querySelectorAll('.adm-main-tab[data-adm-panel]').forEach(tab => {
    const active = tab.dataset.admPanel === adminActivePanel;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  $('adminPanelOverview')?.classList.toggle('is-hidden', adminActivePanel !== 'overview');
  $('adminPanelReports')?.classList.toggle('is-hidden', adminActivePanel !== 'reports');
  $('adminPanelSupport')?.classList.toggle('is-hidden', adminActivePanel !== 'support');
  $('adminPanelAi')?.classList.toggle('is-hidden', adminActivePanel !== 'ai'); // S7-R4
  $('adminPanelUsers')?.classList.toggle('is-hidden', adminActivePanel !== 'users');
  $('adminPanelLogs')?.classList.toggle('is-hidden', adminActivePanel !== 'logs');
  $('adminPanelTrust')?.classList.toggle('is-hidden', adminActivePanel !== 'trust');
  adminLoadPanel();
}

function adminLoadPanel() {
  if (!mfPlatformAdmin && currentToken) {
    mfCheckPlatformAdmin().then(() => {
      if (adminActivePanel === 'overview') adminLoadStats();
      else if (adminActivePanel === 'reports') adminLoadReports();
      else if (adminActivePanel === 'support') window.adminLoadSupport?.();
  else if (adminActivePanel === 'ai') window.adminLoadAiModeration?.(); // S7-R4
      else if (adminActivePanel === 'users') adminLoadUsers();
      else if (adminActivePanel === 'logs') adminLoadLogs();
      else if (adminActivePanel === 'trust') window.adminLoadTrust?.();
    });
    return;
  }
  if (adminActivePanel === 'overview') adminLoadStats();
  else if (adminActivePanel === 'reports') adminLoadReports();
  else if (adminActivePanel === 'support') window.adminLoadSupport?.();
  else if (adminActivePanel === 'ai') window.adminLoadAiModeration?.(); // S7-R4
  else if (adminActivePanel === 'users') adminLoadUsers();
  else if (adminActivePanel === 'logs') adminLoadLogs();
  else if (adminActivePanel === 'trust') window.adminLoadTrust?.();
}

function attachAdminReportsUi() {
  document.querySelectorAll('.adm-main-tab[data-adm-panel]').forEach(tab => {
    tab.addEventListener('click', () => adminSwitchPanel(tab.dataset.admPanel || 'overview'));
  });
  document.querySelectorAll('.adm-tab[data-adm-status]').forEach(tab => {
    tab.addEventListener('click', () => {
      adminReportsFilter = tab.dataset.admStatus || 'new';
      document.querySelectorAll('.adm-tab[data-adm-status]').forEach(t => {
        const active = t === tab;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      adminLoadReports();
    });
  });
  $('adminPanelRefreshBtn')?.addEventListener('click', () => adminLoadPanel());
  $('profileAdminLink')?.addEventListener('click', () => showView('adminReportsView'));
  $('adminReportsBackBtn')?.addEventListener('click', () => showView('workspaceView'));
  $('adminUsersSearchBtn')?.addEventListener('click', () => {
    adminUsersQuery = ($('adminUsersSearch')?.value || '').trim();
    adminLoadUsers();
  });
  $('adminUsersSearch')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      adminUsersQuery = ($('adminUsersSearch')?.value || '').trim();
      adminLoadUsers();
    }
  });
}

/* ═══ МЕРОПРИЯТИЯ ═══════════════════════════════════════════ */
var EVENT_CATEGORIES = ['IT','AI','Бизнес','Стартапы','Маркетинг','Финансы','Дизайн','Образование','Другое'];

function formatEventDate(value) {
  if (!value) return 'Дата уточняется';
  const d = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('ru-RU', { day:'numeric', month:'long' }) + ', ' +
    d.toLocaleTimeString('ru-RU', { hour:'2-digit', minute:'2-digit' });
}

function formatEventCardDate(value) {
  if (!value) return { date: 'Дата уточняется', time: '' };
  const d = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return { date: value, time: '' };
  return {
    date: d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }),
    time: d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
  };
}

function eventFormatLabel(format) {
  return format === 'online'
    ? mfIco('globe',14) + ' Онлайн'
    : mfIco('pin',14) + ' Офлайн';
}

function eventFormatText(format) {
  return format === 'online' ? 'Онлайн' : 'Офлайн';
}

function eventFormatIconId(format) {
  return format === 'online' ? 'globe' : 'pin';
}

function eventFormatPillClass(format) {
  return format === 'online' ? 'event-format-pill is-online' : 'event-format-pill';
}

function eventOrgLabel(type) {
  if (type === 'university') return 'Университет';
  if (type === 'company') return 'Компания';
  return 'Пользователь';
}

/* ── Countdown timer ───────────────────────────────────── */
var _countdownTimer = null;
function startCountdown(startDatetimeStr) {
  clearInterval(_countdownTimer);
  const timerEl = document.getElementById('eventCountdownTimer');
  const wrapEl  = document.getElementById('eventCountdown');
  if (!timerEl || !wrapEl) return;
  const target = new Date(String(startDatetimeStr).replace(' ','T')).getTime();
  if (isNaN(target) || target < Date.now()) { wrapEl.style.display='none'; return; }
  wrapEl.style.display = 'flex';
  const update = () => {
    const diff = target - Date.now();
    if (diff <= 0) { clearInterval(_countdownTimer); wrapEl.style.display='none'; return; }
    const d = Math.floor(diff / 86400000);
    const h = Math.floor((diff % 86400000) / 3600000);
    const m = Math.floor((diff % 3600000)  / 60000);
    const s = Math.floor((diff % 60000)    / 1000);
    timerEl.textContent = d > 0
      ? d + 'д ' + String(h).padStart(2,'0') + ':' + String(m).padStart(2,'0')
      : String(h).padStart(2,'0') + ':' + String(m).padStart(2,'0') + ':' + String(s).padStart(2,'0');
  };
  update();
  _countdownTimer = setInterval(update, 1000);
}

function eventCoverStyle(event) {
  if (event.cover_image) return `background-image:linear-gradient(180deg,rgba(0,0,0,.08),rgba(0,0,0,.28)),url('${esc(event.cover_image)}')`;
  const gradients = {
    IT: 'linear-gradient(135deg,#2563eb,#7c3aed)',
    AI: 'linear-gradient(135deg,#7c3aed,#14b8a6)',
    Бизнес: 'linear-gradient(135deg,#111827,#7c3aed)',
    Стартапы: 'linear-gradient(135deg,#f97316,#7c3aed)',
    Маркетинг: 'linear-gradient(135deg,#ec4899,#7c3aed)',
    Финансы: 'linear-gradient(135deg,#16a34a,#2563eb)',
    Дизайн: 'linear-gradient(135deg,#f43f5e,#6366f1)',
    Образование: 'linear-gradient(135deg,#0ea5e9,#7c3aed)',
    Другое: 'linear-gradient(135deg,#6366f1,#8b5cf6)',
    Кино: 'linear-gradient(135deg,#312e81,#db2777)',
    Музыка: 'linear-gradient(135deg,#7c3aed,#f43f5e)',
    Спорт: 'linear-gradient(135deg,#059669,#0ea5e9)',
    Наука: 'linear-gradient(135deg,#4338ca,#06b6d4)',
  };
  return gradients[event.category] || 'linear-gradient(135deg,#7c3aed,#14b8a6)';
}

function evUpdateCatalogStats() {
  const all = eventState.events || [];
  const countEl = $('evListCount');
  if (countEl) {
    const n = all.length;
    const word = n === 1 ? 'событие' : (n >= 2 && n <= 4 ? 'события' : 'событий');
    countEl.textContent = `${n} ${word}`;
  }
}

function evEmptyStateHtml({ iconId, title, hint }) {
  return `
    <div class="ev-empty-state">
      <div class="ev-empty-state-icon" aria-hidden="true">
        <div class="ev-empty-state-icon-ring"></div>
        <span class="ev-empty-state-icon-glyph" data-mf-ico="${esc(iconId || 'calendar')}" data-mf-ico-size="44"></span>
      </div>
      <h3>${esc(title)}</h3>
      <p>${esc(hint)}</p>
    </div>`;
}

function evAttachIcons(el) {
  if (!el) return;
  window.MF_EMOJI?.attachIcons?.(el);
}

function renderEventCard(event) {
  const { date, time } = formatEventCardDate(event.start_datetime || event.start_iso);
  const city  = event.event_format === 'online' ? 'Онлайн-формат' : (event.city || 'Город уточняется');
  const going = Number(event.participants_count || 0);
  const inter = Number(event.interested_count  || 0);
  const maxP  = event.max_participants ? ' / ' + esc(event.max_participants) : '';
  const cat   = event.category ? esc(event.category) : '';
  const extraTags = (event.tags || []).filter(t => t && t !== event.category).slice(0, 3);
  const tags  = extraTags.map(t => '<span class="event-tag-chip">' + esc(t) + '</span>').join('');
  const full  = event.is_full ? '<span class="event-full-badge">Мест нет</span>' : '';
  const rating = event.avg_rating ? '<span class="event-rating-pill">★ ' + esc(event.avg_rating) + '</span>' : '';
  const coverHasImage = !!(event.cover_image);
  let statusBadge = '';
  if (event.my_status === 'going')      statusBadge = '<span class="event-card-my-status going">✓ Участвую</span>';
  if (event.my_status === 'interested') statusBadge = '<span class="event-card-my-status interested">🔖 Интересно</span>';

  return (
    '<article class="event-card-full ev-event-card" data-event-card="' + esc(event.id) + '" data-open-event="' + esc(event.id) + '" style="cursor:pointer">' +
      '<div class="ev-event-glow" aria-hidden="true"></div>' +
      '<div class="ev-event-accent" aria-hidden="true"></div>' +
      '<div class="ev-event-shimmer" aria-hidden="true"></div>' +
      '<div class="event-card-cover' + (coverHasImage ? ' has-image' : '') + '" style="' + eventCoverStyle(event) + '">' +
        '<div class="event-cover-top">' +
          '<span class="' + eventFormatPillClass(event.event_format) + '">' + eventFormatLabel(event.event_format) + '</span>' +
          statusBadge +
        '</div>' +
        '<div class="event-cover-bottom">' +
          (cat ? '<span class="event-cover-category">' + cat + '</span>' : '<span></span>') +
        '</div>' +
      '</div>' +
      '<div class="event-card-body">' +
        '<h3 class="event-card-title">' + esc(event.title) + '</h3>' +
        '<div class="event-card-meta">' +
          '<div class="event-meta-item">' +
            '<span class="event-meta-icon">' + mfIco('calendar',16) + '</span>' +
            '<div class="event-meta-text"><strong>' + esc(date) + '</strong>' +
              (time ? '<span>' + esc(time) + '</span>' : '') +
        '</div>' +
          '</div>' +
          '<div class="event-meta-item">' +
            '<span class="event-meta-icon">' + mfIco('pin',16) + '</span>' +
            '<div class="event-meta-text"><strong>' + esc(city) + '</strong>' +
              (event.event_format === 'online' && event.meeting_url ? '<span>Ссылка после регистрации</span>' : '') +
            '</div>' +
          '</div>' +
        '</div>' +
        (tags ? '<div class="event-card-tags">' + tags + '</div>' : '') +
        '<div class="event-card-stats">' +
          '<span class="event-participants-pill">' + mfIco('people',14) + ' ' + going + maxP + '</span>' +
          (inter > 0 ? '<span class="event-interested-pill">🔖 ' + inter + ' интересуются</span>' : '') +
          full + rating +
        '</div>' +
      '</div>' +
      '<div class="event-card-footer">' +
        '<span class="event-org-badge event-org-badge-' + esc(event.creator_type) + '">' + eventOrgLabel(event.creator_type) + '</span>' +
        '<button class="event-card-cta" type="button" data-open-event="' + esc(event.id) + '">Подробнее <span aria-hidden="true">→</span></button>' +
      '</div>' +
    '</article>'
  );
}

function feedRailEmptyHtml({ iconId, title, hint }) {
  return `<div class="feed-rail-empty">
    <div class="feed-rail-empty-icon" aria-hidden="true"><span data-mf-ico="${esc(iconId || 'memo')}" data-mf-ico-size="28"></span></div>
    <p class="feed-rail-empty-title">${esc(title)}</p>
    ${hint ? `<p class="feed-rail-empty-hint">${esc(hint)}</p>` : ''}
  </div>`;
}

function renderEventRail(events) {
  const rail = $('eventRailList');
  if (!rail) return;
  if (!events.length) {
    rail.innerHTML = feedRailEmptyHtml({
      iconId: 'calendar',
      title: 'Пока нет ближайших мероприятий',
      hint: 'Создайте событие или откройте каталог',
    });
    evAttachIcons(rail);
    return;
  }
  rail.innerHTML = events.slice(0, 3).map(event => {
    const going = Number(event.participants_count || 0);
    const fmtIcon = eventFormatIconId(event.event_format);
    const fmtText = eventFormatText(event.event_format);
    return `
    <button class="event-rail-item" type="button" data-open-event="${esc(event.id)}">
      <div class="event-rail-accent" aria-hidden="true"></div>
      <div class="event-rail-icon"><span data-mf-ico="calendar" data-mf-ico-size="18"></span></div>
      <div class="event-rail-body">
        <strong class="event-rail-name">${esc(event.title)}</strong>
        <span class="event-rail-meta">
          <span class="event-rail-meta-pill">${esc(formatEventDate(event.start_datetime || event.start_iso))}</span>
        </span>
        <span class="event-rail-meta event-rail-meta--sub">
          <span class="event-rail-format"><span data-mf-ico="${fmtIcon}" data-mf-ico-size="12"></span> ${esc(fmtText)}</span>
          · ${going} уч.
        </span>
      </div>
    </button>`;
  }).join('');
  rail.querySelectorAll('[data-open-event]').forEach(btn => {
    btn.addEventListener('click', () => openEventDetail(btn.dataset.openEvent));
  });
  evAttachIcons(rail);
}

function attachEventCardHandlers(root=document) {
  root.querySelectorAll('[data-open-event]').forEach(btn => {
    btn.addEventListener('click', () => openEventDetail(btn.dataset.openEvent));
  });
}

function renderEvents() {
  evUpdateCatalogStats();
  const rec = $('recommendedEventsList');
  const list = $('eventsList');
  if (rec) {
    const hasRec = eventState.recommended.length > 0;
    $('evRecHead')?.classList.toggle('is-hidden', !hasRec);
    rec.classList.toggle('events-grid', hasRec);
    rec.innerHTML = hasRec
      ? eventState.recommended.slice(0, 6).map(renderEventCard).join('')
      : `<div class="ev-rec-banner">
          <span class="pv-round pv-tone--white"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 4l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/></svg></span>
          <div><h2>Рекомендаций пока нет</h2><p>Укажите город и интересы — алгоритм начнёт подбирать события.</p></div>
        </div>`;
    attachEventCardHandlers(rec);
    evAttachIcons(rec);
  }
  if (list) {
    list.innerHTML = eventState.events.length
      ? eventState.events.map(renderEventCard).join('')
      : evEmptyStateHtml({
          iconId: 'calendar',
          title: 'Ничего не найдено',
          hint: 'Попробуйте другой город, категорию или создайте своё мероприятие',
        });
    attachEventCardHandlers(list);
    evAttachIcons(list);
  }
  renderEventRail(eventState.recommended.length ? eventState.recommended : eventState.events);
  evRenderWeek();
  const cityFilter = '';
  const mapEvents = [];
  const seenIds = new Set();
  eventState.events.forEach((ev) => {
    if (!ev?.id || seenIds.has(ev.id)) return;
    if (cityFilter && !String(ev.city || '').toLowerCase().includes(cityFilter.toLowerCase())) return;
    seenIds.add(ev.id);
    mapEvents.push(ev);
  });
  if (!cityFilter) {
    eventState.recommended.forEach((ev) => {
      if (ev?.id && !seenIds.has(ev.id)) { seenIds.add(ev.id); mapEvents.push(ev); }
    });
  }
  window.MF_EVENTS_MAP?.setExploreEvents(mapEvents, eventState.activeFormat, cityFilter);
}

var evWeekOffset = 0;

function evPluralEvents(n) {
  const d = n % 10;
  const dd = n % 100;
  if (d === 1 && dd !== 11) return `${n} событие`;
  if (d >= 2 && d <= 4 && (dd < 12 || dd > 14)) return `${n} события`;
  return `${n} событий`;
}

function evRenderWeek() {
  const daysEl = $('evWeekDays');
  if (!daysEl) return;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7) + evWeekOffset * 7);
  const dayKey = d => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

  const perDay = {};
  const seen = new Set();
  [...(eventState.events || []), ...(eventState.recommended || [])].forEach(ev => {
    if (!ev?.id || seen.has(ev.id)) return;
    seen.add(ev.id);
    const start = new Date(String(ev.start_iso || ev.start_datetime || '').replace(' ', 'T'));
    if (Number.isNaN(start.getTime())) return;
    const key = dayKey(start);
    perDay[key] = (perDay[key] || 0) + 1;
  });

  const names = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  let weekTotal = 0;
  daysEl.innerHTML = names.map((name, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const n = perDay[dayKey(d)] || 0;
    weekTotal += n;
    const cls = [d.getTime() === today.getTime() ? 'is-today' : '', n ? 'has-events' : ''].filter(Boolean).join(' ');
    return `<div class="ev-week-day ${cls}"${n ? ` title="${evPluralEvents(n)}"` : ''}><span>${name}</span><strong>${d.getDate()}</strong></div>`;
  }).join('');

  const thursday = new Date(monday);
  thursday.setDate(monday.getDate() + 3);
  const month = thursday.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }).replace(' г.', '');
  if ($('evWeekTitle')) $('evWeekTitle').textContent = month.charAt(0).toUpperCase() + month.slice(1);
  const when = evWeekOffset === 0 ? 'На этой неделе' : 'На выбранной неделе';
  if ($('evWeekNote')) $('evWeekNote').textContent = weekTotal ? `${when}: ${evPluralEvents(weekTotal)}` : `${when} событий нет`;
}

async function loadEvents() {
  const q = encodeURIComponent($('eventsSearchInput')?.value.trim() || '');
  const format = encodeURIComponent(eventState.activeFormat || '');
  const cacheKey = `events_${q}_${format}`;

  // Show cached instantly
  if (window.MF_CACHE) {
    const cached = window.MF_CACHE.peek(cacheKey);
    if (cached) {
      eventState.events = cached.all || [];
      eventState.recommended = cached.rec || [];
      renderEvents();
      if (window.MF_STAGGER) {
        window.MF_STAGGER(document.getElementById('eventsList'), 40);
        window.MF_STAGGER(document.getElementById('recommendedEventsList'), 40);
      }
    } else {
      // Skeleton
      if (window.MF_SKELETON) {
        window.MF_SKELETON.showSkeletons('eventsList', 'card', 6);
        window.MF_SKELETON.showSkeletons('recommendedEventsList', 'card', 4);
      }
    }
  }

  try {
    const [all, recommended] = await Promise.all([
      api(`/events.php?q=${q}&format=${format}&limit=30`),
      api('/events.php?recommended=1&limit=12'),
    ]);
    eventState.events = all.events || [];
    eventState.recommended = recommended.events || [];
    // Cache
    if (window.MF_CACHE) window.MF_CACHE.set(cacheKey, { all: eventState.events, rec: eventState.recommended });
    renderEvents();
    if (window.MF_STAGGER) {
      window.MF_STAGGER(document.getElementById('eventsList'), 40);
      window.MF_STAGGER(document.getElementById('recommendedEventsList'), 40);
    }
  } catch (e) {
    const errHtml = evEmptyStateHtml({ iconId: 'alarm', title: 'Ошибка загрузки', hint: e.message || 'Не удалось загрузить мероприятия' });
    if ($('eventsList')) $('eventsList').innerHTML = errHtml;
    if ($('recommendedEventsList')) $('recommendedEventsList').innerHTML = errHtml;
    evAttachIcons($('eventsView'));
    if ($('eventRailList')) {
      $('eventRailList').innerHTML = feedRailEmptyHtml({ iconId: 'alarm', title: 'Ошибка загрузки', hint: e.message || 'Не удалось загрузить мероприятия' });
      evAttachIcons($('eventRailList'));
    }
  }
}

function renderEventPreferences() {
  const row = $('eventsInterestRow');
  if (!row) return;
  row.innerHTML = eventState.preferenceInterests.map(interest => `
    <span class="event-interest-chip">${esc(interest)} <button type="button" data-remove-interest="${esc(interest)}">×</button></span>
  `).join('');
  row.querySelectorAll('[data-remove-interest]').forEach(btn => {
    btn.addEventListener('click', () => {
      eventState.preferenceInterests = eventState.preferenceInterests.filter(item => item !== btn.dataset.removeInterest);
      renderEventPreferences();
    });
  });
}

async function loadEventPreferences() {
  if (!currentToken) return;
  try {
    const data = await api('/events.php?action=preferences');
    if ($('eventsUserCityInput')) $('eventsUserCityInput').value = data.city || '';
    eventState.preferenceInterests = data.interests || [];
    renderEventPreferences();
  } catch(e) {}
}

async function saveEventPreferences() {
  const city = $('eventsUserCityInput')?.value.trim() || '';
  await api('/events.php?action=preferences', {
    method:'POST',
    body: JSON.stringify({ action:'preferences', city, interests:eventState.preferenceInterests }),
  });
  loadEvents();
}

/* ── current event data cache ─────────────────────────── */
var _currentEventData = null;
var _eventPartsTab = 'going';

async function openEventDetail(eventId) {
  if (!eventId) return;
  eventState.selectedId = eventId;
  _eventPartsTab = 'going';
  try {
    const data = await api('/events.php?action=detail&id=' + encodeURIComponent(eventId));
    const event = data.event;
    if (!event) return;
    _currentEventData = data;

    // Cover
    const coverEl = document.getElementById('eventDetailCover');
    if (coverEl) coverEl.style.cssText = eventCoverStyle(event) + ';min-height:280px;border-radius:16px;background-size:cover;background-position:center;position:relative;';

    // Format + category pills
    const fmtEl = document.getElementById('eventDetailFormat');
    if (fmtEl) fmtEl.innerHTML = eventFormatLabel(event.event_format);
    const catEl = document.getElementById('eventDetailCategoryPill');
    if (catEl) { catEl.textContent = event.category || ''; catEl.style.display = event.category ? '' : 'none'; }

    // Title + description
    const titleEl = document.getElementById('eventDetailTitle');
    if (titleEl) titleEl.textContent = event.title;
    const descEl = document.getElementById('eventDetailDescription');
    if (descEl) descEl.textContent = event.description || '';

    // Tags
    const tagsEl = document.getElementById('eventDetailTags');
    if (tagsEl) {
      tagsEl.innerHTML = (event.tags || []).map(t => '<span class="event-tag-chip">' + esc(t) + '</span>').join('');
    }

    // Countdown
    startCountdown(event.start_datetime || event.start_iso);

    // Meta card
    const metaEl = document.getElementById('eventDetailMeta');
    if (metaEl) {
      const locationTxt = event.event_format === 'online'
        ? (event.meeting_link ? 'Онлайн' : 'Онлайн')
        : [event.city, event.location].filter(Boolean).join(', ') || 'Уточняется';
      const endStr = event.end_iso ? (' — ' + formatEventDate(event.end_iso)) : '';
      const capStr = event.max_participants
        ? event.participants_count + ' / ' + event.max_participants + ' мест'
        : event.participants_count + ' участников';
      metaEl.innerHTML =
        '<div class="event-meta-row"><strong>Организатор</strong><span>' + esc(event.creator_name || 'Mendflow') + ' · ' + eventOrgLabel(event.creator_type) + '</span></div>' +
        '<div class="event-meta-row"><strong>Начало</strong><span>' + esc(formatEventDate(event.start_datetime || event.start_iso)) + endStr + '</span></div>' +
        '<div class="event-meta-row"><strong>Место</strong><span>' + esc(locationTxt) + '</span></div>' +
        '<div class="event-meta-row"><strong>Категория</strong><span>' + esc(event.category || 'Другое') + '</span></div>' +
        '<div class="event-meta-row"><strong>Участники</strong><span>' + esc(capStr) + '</span></div>' +
        (event.avg_rating ? '<div class="event-meta-row"><strong>Рейтинг</strong><span>★ ' + event.avg_rating + ' (' + event.review_count + ' отзывов)</span></div>' : '');
    }

    // Online meeting link
    const linkEl = document.getElementById('eventMeetingLink');
    if (linkEl) {
      if (event.event_format === 'online' && event.meeting_link) {
        linkEl.href = esc(event.meeting_link);
        linkEl.style.display = 'flex';
      } else {
        linkEl.style.display = 'none';
      }
    }

    // Full badge
    const fullEl = document.getElementById('eventFullBadge');
    if (fullEl) fullEl.style.display = event.is_full ? 'block' : 'none';

    // Action buttons — fixed going/interested logic
    _renderEventActionButtons(event.my_status, event.is_full);

    // Counts
    const goingCountEl = document.getElementById('goingCount');
    const intCountEl   = document.getElementById('interestedCount');
    if (goingCountEl) goingCountEl.textContent = event.participants_count;
    if (intCountEl)   intCountEl.textContent   = event.interested_count;

    // Attendees preview strip (going only)
    _renderAttendeesPreview(data.participants || []);

    // Participants list (default: going tab)
    _renderParticipantsList(data.participants || [], _eventPartsTab);

    // Reviews
    _renderReviews(event, data.reviews || []);

    showView('eventDetailView');
    window.MfEventCheckin?.onDetail(event); // S7-D1: QR-отметка
  } catch(e) {
    alert('Ошибка: ' + e.message);
  }
}
window.openEventDetail = openEventDetail;

function _renderEventActionButtons(myStatus, isFull) {
  const goingBtn    = document.getElementById('eventGoingButton');
  const intBtn      = document.getElementById('eventInterestedButton');
  if (!goingBtn || !intBtn) return;

  // Reset
  goingBtn.classList.remove('is-active');
  intBtn.classList.remove('is-active');
  goingBtn.disabled = false;

  if (myStatus === 'going') {
    goingBtn.classList.add('is-active');
    goingBtn.innerHTML = '<span class="event-btn-icon">✓</span> Отменить участие';
  } else if (myStatus === 'interested') {
    intBtn.classList.add('is-active');
    intBtn.innerHTML = '<span class="event-btn-icon">🔖</span> Убрать из интересных';
    goingBtn.innerHTML = '<span class="event-btn-icon">✓</span> Участвую';
  } else {
    goingBtn.innerHTML = '<span class="event-btn-icon">✓</span> Участвую';
    intBtn.innerHTML   = '<span class="event-btn-icon">🔖</span> Интересно';
  }

  // If full and not already going — disable going button
  if (isFull && myStatus !== 'going') {
    goingBtn.disabled = true;
    goingBtn.title    = 'Мест больше нет';
  }
}

function _renderAttendeesPreview(participants) {
  const el = document.getElementById('eventAttendeesPreview');
  if (!el) return;
  const going = participants.filter(p => p.status === 'going').slice(0, 5);
  if (!going.length) { el.innerHTML = ''; return; }
  const grads = ['linear-gradient(135deg,#7c3aed,#a78bfa)','linear-gradient(135deg,#6366f1,#818cf8)','linear-gradient(135deg,#0ea5e9,#38bdf8)','linear-gradient(135deg,#10b981,#34d399)','linear-gradient(135deg,#f59e0b,#fbbf24)'];
  const chips = going.map((p, i) => {
    const init = ((p.first_name||'')[0]+(p.last_name||'')[0]).toUpperCase() || '?';
    const grad = grads[i % grads.length];
    // S6-D5: data-hover-user включает карточку профиля при наведении.
    const hoverAttr = ' data-hover-user="' + esc(String(p.user_id || p.id || '')) + '"';
    return p.avatar
      ? '<div class="event-attendees-av"' + hoverAttr + ' style="background:' + grad + ';overflow:hidden"><img src="' + esc(p.avatar) + '" style="width:100%;height:100%;object-fit:cover"></div>'
      : '<div class="event-attendees-av"' + hoverAttr + ' style="background:' + grad + '">' + esc(init) + '</div>';
  }).join('');
  el.innerHTML = chips + '<span class="event-attendees-text">участвуют</span>';
}

function _renderParticipantsList(participants, tab) {
  const el = document.getElementById('eventParticipantsList');
  if (!el) return;
  const filtered = participants.filter(p => p.status === tab);
  if (!filtered.length) {
    el.innerHTML = '<div style="padding:20px 0;text-align:center;color:var(--text-muted,#9ca3af);font-size:13px">' +
      (tab === 'going' ? 'Пока никто не отметил участие.' : 'Никто не отметил интерес.') + '</div>';
    return;
  }
  const grads = ['linear-gradient(135deg,#7c3aed,#a78bfa)','linear-gradient(135deg,#6366f1,#818cf8)'];
  el.innerHTML = filtered.map(p => {
    const init = ((p.first_name||'?')[0]+(p.last_name||'')[0]).toUpperCase();
    const grad = grads[parseInt(p.id||0) % grads.length];
    const av = p.avatar
      ? '<div class="avatar" style="background:transparent;overflow:hidden"><img src="' + esc(p.avatar) + '" alt=""></div>'
      : '<div class="avatar" style="background:' + grad + '">' + esc(init) + '</div>';
    return '<div class="event-participant-item">' + av +
      '<div><strong>' + esc(p.first_name) + ' ' + esc(p.last_name) + '</strong></div></div>';
  }).join('');
}

function _renderReviews(event, reviews) {
  const section = document.getElementById('eventReviewsSection');
  const list    = document.getElementById('eventReviewsList');
  const form    = document.getElementById('eventReviewForm');
  if (!section) return;

  // Show reviews section only for past events
  const isPast = event.start_iso && new Date(String(event.start_iso).replace(' ','T')).getTime() < Date.now();
  section.style.display = isPast || reviews.length ? 'flex' : 'none';

  // Show review form only for past events + logged in
  if (form) form.style.display = (isPast && currentToken) ? 'flex' : 'none';

  if (!list) return;
  if (!reviews.length) {
    list.innerHTML = '<div style="font-size:13px;color:var(--text-muted,#9ca3af);padding:8px 0">Отзывов ещё нет.</div>';
    return;
  }
  list.innerHTML = reviews.map(r => {
    const init = ((r.first_name||'?')[0]+(r.last_name||'')[0]).toUpperCase();
    const stars = '★'.repeat(r.rating) + '☆'.repeat(5-r.rating);
    const av = r.avatar
      ? '<div class="avatar" style="background:transparent;overflow:hidden;width:32px;height:32px;flex-shrink:0"><img src="' + esc(r.avatar) + '" alt=""></div>'
      : '<div class="avatar" style="background:linear-gradient(135deg,#7c3aed,#a78bfa);width:32px;height:32px;flex-shrink:0;font-size:12px">' + esc(init) + '</div>';
    return '<div class="event-review-item">' + av +
      '<div class="event-review-body">' +
        '<strong style="font-size:13px">' + esc(r.first_name) + ' ' + esc(r.last_name) + '</strong>' +
        (r.attended ? '<span class="ec-attended" title="Отметился по QR-коду на мероприятии">был на месте</span>' : '') +
        '<div class="event-review-stars">' + stars + '</div>' +
        (r.comment ? '<div class="event-review-comment">' + esc(r.comment) + '</div>' : '') +
        '<div class="event-review-meta">' + formatDate(r.created_at) + '</div>' +
      '</div></div>';
  }).join('');
}

  async function setEventParticipation(status) {
  if (!eventState.selectedId) return;
  // Optimistic UI: update buttons immediately
  const goingBtn = document.getElementById('eventGoingButton');
  const intBtn   = document.getElementById('eventInterestedButton');
  const curGoing = goingBtn?.classList.contains('is-active');
  const curInt   = intBtn?.classList.contains('is-active');
  // Determine effective new status (toggle off = cancel)
  let effectiveStatus = status;
  if (status === 'going' && curGoing)       effectiveStatus = 'cancel';
  if (status === 'interested' && curInt)    effectiveStatus = 'cancel';

  _renderEventActionButtons(effectiveStatus === 'cancel' ? null : effectiveStatus, false);

  try {
    const d = await api('/events.php?action=participate', {
      method: 'POST',
      body:   JSON.stringify({ action:'participate', event_id: eventState.selectedId, status }),
    });
    // Update counts from server response
    const goingCountEl = document.getElementById('goingCount');
    const intCountEl   = document.getElementById('interestedCount');
    if (goingCountEl && d.participants_count !== undefined) goingCountEl.textContent = d.participants_count;
    if (intCountEl   && d.interested_count   !== undefined) intCountEl.textContent   = d.interested_count;
    // Sync button state with server response
    _renderEventActionButtons(d.status, !!(d.participants_count >= (_currentEventData?.event?.max_participants || Infinity)));
    loadEvents();
  } catch(e) {
    // Rollback optimistic UI
    _renderEventActionButtons(curGoing ? 'going' : curInt ? 'interested' : null, false);
    alert('Ошибка: ' + e.message);
  }
}

async function uploadEventCover(file) {
  if (!currentToken) throw new Error('Войдите в аккаунт, чтобы загрузить обложку');
  const fd = new FormData();
  fd.append('image', file);
  const res = await fetch(`${getMfApiBase()}/upload.php`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${currentToken}` },
    body: fd,
  });
  return parseJsonResponse(res, 'upload.php');
}

function resetEventCreateForm() {
  const form = document.getElementById('eventCreateForm');
  form?.reset();
  eventState.coverUrl = '';
  const preview = document.getElementById('eventCoverPreview');
  if (preview) preview.innerHTML = '';
  const coverInput = document.getElementById('eventCoverInput');
  if (coverInput) coverInput.value = '';
  const coverHidden = document.getElementById('eventCoverUrlInput');
  if (coverHidden) coverHidden.value = '';
  const hint = document.getElementById('eventCoverFileName');
  if (hint) {
    hint.textContent = 'JPG, PNG или WebP · до 25 МБ';
    hint.classList.remove('is-success', 'is-error');
  }
  const pickBtn = document.getElementById('eventCoverPickBtn');
  if (pickBtn) {
    pickBtn.disabled = false;
    pickBtn.classList.remove('is-loading');
    pickBtn.textContent = '📷 Выбрать изображение';
  }
  window.MF_EVENTS_MAP?.resetCreate();
}

function renderEventCoverPreview(url) {
  const preview = document.getElementById('eventCoverPreview');
  if (!preview || !url) { if (preview) preview.innerHTML = ''; return; }
  preview.innerHTML =
    '<img src="' + esc(url) + '" alt="Превью обложки">' +
    '<button type="button" class="event-cover-preview-remove" id="eventCoverRemoveBtn">Удалить обложку</button>';
  document.getElementById('eventCoverRemoveBtn')?.addEventListener('click', () => {
    eventState.coverUrl = '';
    const coverHidden = document.getElementById('eventCoverUrlInput');
    if (coverHidden) coverHidden.value = '';
    const coverInput = document.getElementById('eventCoverInput');
    if (coverInput) coverInput.value = '';
    preview.innerHTML = '';
    const hint = document.getElementById('eventCoverFileName');
    if (hint) {
      hint.textContent = 'JPG, PNG или WebP · до 25 МБ';
      hint.classList.remove('is-success', 'is-error');
    }
  });
}

function attachEventsView() {
  // Search + filters
  document.getElementById('eventsSearchInput')?.addEventListener('input', () => loadEvents());
  $('evWeekPrev')?.addEventListener('click', () => { evWeekOffset -= 1; evRenderWeek(); });
  $('evWeekNext')?.addEventListener('click', () => { evWeekOffset += 1; evRenderWeek(); });
  // Format tabs
  $('eventsView')?.querySelectorAll('[data-event-format]').forEach(btn => {
    btn.addEventListener('click', () => {
      $('eventsView')?.querySelectorAll('[data-event-format]').forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      eventState.activeFormat = btn.dataset.eventFormat || '';
      loadEvents();
    });
  });
  // Create / back
  document.getElementById('openEventCreateButton')?.addEventListener('click', () => {
    resetEventCreateForm();
    document.getElementById('eventCreateModal')?.classList.remove('is-hidden');
    window.MF_EVENTS_MAP?.onCreateModalOpen();
  });
  document.getElementById('closeEventCreateButton')?.addEventListener('click', () => {
    document.getElementById('eventCreateModal')?.classList.add('is-hidden');
  });
  document.getElementById('closeEventCreateBackdrop')?.addEventListener('click', () => {
    document.getElementById('eventCreateModal')?.classList.add('is-hidden');
  });
  document.getElementById('eventBackButton')?.addEventListener('click', () => {
    clearInterval(_countdownTimer);
    showView('eventsView');
  });

  // ── FIXED participation buttons ───────────────────────────
  document.getElementById('eventGoingButton')?.addEventListener('click', () => setEventParticipation('going'));
  document.getElementById('eventInterestedButton')?.addEventListener('click', () => setEventParticipation('interested'));

  // ── Share button ─────────────────────────────────────────
  document.getElementById('eventShareButton')?.addEventListener('click', () => {
    const title = document.getElementById('eventDetailTitle')?.textContent || 'Мероприятие';
    if (navigator.share) {
      navigator.share({ title, url: window.location.href }).catch(() => {});
    } else {
      navigator.clipboard?.writeText(window.location.href);
      const btn = document.getElementById('eventShareButton');
      if (btn) { btn.textContent = '✓ Скопировано'; setTimeout(() => { btn.innerHTML = '<span class="event-btn-icon">↗</span> Поделиться'; }, 2000); }
    }
  });

  // ── Participant tabs ──────────────────────────────────────
  document.querySelectorAll('.event-parts-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.event-parts-tab').forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      _eventPartsTab = btn.dataset.partsTab;
      if (_currentEventData) _renderParticipantsList(_currentEventData.participants || [], _eventPartsTab);
    });
  });

  // ── Review stars ─────────────────────────────────────────
  let _selectedStars = 0;
  document.getElementById('eventStarsRow')?.querySelectorAll('[data-star]').forEach(btn => {
    btn.addEventListener('click', () => {
      _selectedStars = parseInt(btn.dataset.star);
      document.getElementById('eventStarsRow')?.querySelectorAll('[data-star]').forEach((b, i) => {
        b.classList.toggle('active', i < _selectedStars);
      });
    });
  });
  document.getElementById('eventReviewSubmit')?.addEventListener('click', async () => {
    if (!_selectedStars) { alert('Выберите оценку'); return; }
    const comment = document.getElementById('eventReviewText')?.value.trim() || '';
    try {
      await api('/events.php', { method:'POST', body: JSON.stringify({ action:'review', event_id: eventState.selectedId, rating: _selectedStars, comment }) });
      await openEventDetail(eventState.selectedId);
    } catch(e) { alert('Ошибка: ' + e.message); }
  });

  // ── Preferences ──────────────────────────────────────────
  document.getElementById('eventsInterestSelect')?.addEventListener('change', e => {
    const value = e.target.value;
    if (value && !eventState.preferenceInterests.includes(value)) {
      eventState.preferenceInterests.push(value);
      renderEventPreferences();
    }
    e.target.value = '';
  });
  document.getElementById('eventsPreferencesForm')?.addEventListener('submit', e => {
    e.preventDefault();
    saveEventPreferences().catch(err => alert('Ошибка: ' + err.message));
  });

  // ── Create event form ─────────────────────────────────────
  document.getElementById('eventCoverPickBtn')?.addEventListener('click', () => {
    document.getElementById('eventCoverInput')?.click();
  });

  document.getElementById('eventCoverInput')?.addEventListener('change', async e => {
    const file = e.target.files?.[0];
    const hint = document.getElementById('eventCoverFileName');
    const pickBtn = document.getElementById('eventCoverPickBtn');
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      if (hint) {
        hint.textContent = 'Выберите файл изображения (JPG, PNG, WebP)';
        hint.classList.add('is-error');
        hint.classList.remove('is-success');
      }
      e.target.value = '';
      return;
    }

    if (file.size > 25 * 1024 * 1024) {
      if (hint) {
        hint.textContent = 'Файл слишком большой (макс. 25 МБ)';
        hint.classList.add('is-error');
        hint.classList.remove('is-success');
      }
      e.target.value = '';
      return;
    }

    if (pickBtn) {
      pickBtn.disabled = true;
      pickBtn.classList.add('is-loading');
      pickBtn.textContent = 'Загрузка…';
    }
    if (hint) {
      hint.textContent = 'Загружаем «' + file.name + '»…';
      hint.classList.remove('is-error', 'is-success');
    }

    try {
      const data = await uploadEventCover(file);
      eventState.coverUrl = data.url || '';
      if (document.getElementById('eventCoverUrlInput')) {
        document.getElementById('eventCoverUrlInput').value = eventState.coverUrl;
      }
      renderEventCoverPreview(eventState.coverUrl);
      if (hint) {
        hint.textContent = '✓ ' + file.name;
        hint.classList.add('is-success');
        hint.classList.remove('is-error');
      }
    } catch (err) {
      if (hint) {
        hint.textContent = err.message || 'Не удалось загрузить';
        hint.classList.add('is-error');
        hint.classList.remove('is-success');
      }
      e.target.value = '';
      alert('Ошибка загрузки обложки: ' + err.message);
    } finally {
      if (pickBtn) {
        pickBtn.disabled = false;
        pickBtn.classList.remove('is-loading');
        pickBtn.textContent = '📷 Выбрать изображение';
      }
    }
  });

  document.getElementById('eventCreateForm')?.addEventListener('submit', e => e.preventDefault());

  async function submitEventCreate() {
    const form = document.getElementById('eventCreateForm');
    if (!form) return;
    const v = window.MF_EVENTS_MAP?.validateCreate?.();
    if (v && !v.ok) {
      alert(v.message || 'Подтвердите адрес на карте');
      return;
    }
    const fd      = new FormData(form);
    const payload = Object.fromEntries(fd.entries());
    payload.cover_image = eventState.coverUrl || payload.cover_image || '';
    payload.visibility = payload.visibility || 'public';
    payload.tags = [payload.category].filter(Boolean);

    try {
      await api('/events.php', { method:'POST', body: JSON.stringify(payload) });
    } catch(err) {
      alert('Ошибка создания мероприятия: ' + err.message);
      return;
    }

    form.reset();
    resetEventCreateForm();
    document.getElementById('eventCreateModal')?.classList.add('is-hidden');

    try { await loadEvents(); } catch (_) {}
    try { await loadUniEvents(); } catch (_) {}
    if (typeof mfToast === 'function') mfToast('Мероприятие создано', 'success');
  }

  document.getElementById('eventCreateSubmitBtn')?.addEventListener('click', submitEventCreate);

  loadEventPreferences();
  loadEvents();
}

  /* ═══ СЕТЬ ══════════════════════════════════════════════════ */
async function loadUsersFallback() {
  const data = await api('/users.php');
  const users = Array.isArray(data.users) ? data.users : [];
  const ids = users.map(u => u.id).filter(Boolean);
  let badgeByUser = {};
  if (ids.length) {
    try {
      const bd = await api(`/user_badges.php?user_ids=${ids.slice(0, 100).join(',')}`);
      badgeByUser = bd.users || {};
    } catch (_) {}
  }
  return users.map((item) => {
    const badges = badgeByUser[String(item.id)] || badgeByUser[item.id] || { earned: [] };
    const subtitle = mfBadgeSubtitle(badges) || item.organization || item.city || '';
    return {
      id: `person-${item.id}`,
      db_id: item.id,
      type: 'people',
      title: `${item.first_name || ''} ${item.last_name || ''}`.trim() || 'Участник',
      subtitle,
      meta: item.city || item.organization || '',
      description: '',
      avatar: item.avatar || null,
      badges: badges.earned || [],
      tags: (badges.earned || []).map(b => b.title),
      action: 'Открыть профиль',
    };
  });
}

async function loadNetworkData(force = false) {
  if (networkLoading) return;

  // Show cached instantly
  if (!force && window.MF_CACHE) {
    const cached = window.MF_CACHE.peek('network');
    if (cached) {
      if (networkLoaded) { renderConnectResults(); return; }
    } else {
      if (window.MF_SKELETON) window.MF_SKELETON.showSkeletons('connectGrid', 'card', 6);
    }
  }

  if (networkLoaded && !force) { renderConnectResults(); return; }
  networkLoading = true;
  networkError = '';
  renderConnectResults();

  try {
    // Load friends first so isFriend is accurate when rendering cards
    if (!cachedFriends.length) {
      try {
        const [frs] = await Promise.all([api('/friends.php?type=friends')]);
        cachedFriends = frs.friends || [];
      } catch(e) {}
    }
    // S6-M4: фильтры людей задаёт js/network-filters.js.
    const filterQuery = window.MF_NETWORK_FILTERS ? new URLSearchParams(window.MF_NETWORK_FILTERS).toString() : '';
    const data = await api('/network.php' + (filterQuery ? '?' + filterQuery : ''));
    window.MF_NETWORK_LAST = data;
    document.dispatchEvent(new CustomEvent('mf:network-data', { detail: data }));
    networkItems = [
      ...(Array.isArray(data.people) ? data.people.map((item) => ({ ...item, db_id: item.id, id: `person-${item.id}` })) : []),
      ...(Array.isArray(data.organizations) ? data.organizations.map((item) => ({
        ...item,
        db_id: item.db_id || item.id,
        id: `org-${item.type}-${item.id}`,
      })) : []),
    ];
    window.networkItems = networkItems;
    networkLoaded = true;
  } catch (error) {
    try {
      networkItems = await loadUsersFallback();
      window.networkItems = networkItems;
      networkLoaded = true;
      networkError = '';
    } catch {
      networkError = error.message || 'Не удалось загрузить раздел "Сеть".';
    }
  } finally {
    networkLoading = false;
    renderConnectResults();
    renderFriendSuggestions();
    loadFriendRecommendations();
  }
}

function recToNetworkItem(r) {
  const name = `${r.first_name || ''} ${r.last_name || ''}`.trim() || 'Участник';
  const badgeLine = mfBadgeSubtitle(r.badges);
  return {
    id: `person-${r.id}`,
    db_id: r.id,
    type: 'people',
    title: name,
    subtitle: badgeLine || r.organization || r.city || '',
    avatar: r.avatar,
    is_verified: r.is_verified,
    organization: r.organization,
    city: r.city,
    badges: r.badges?.earned || r.badges || [],
    tags: (r.badges?.earned || r.badges || []).map(b => b.title),
    action: 'Открыть профиль',
  };
}

var projectRecLoading = false;
var projectRecLoaded = false;
var projectRecommendations = [];

function renderProjectRecRail() {
  const container = $('projectRecRailList');
  const card = $('projectRecRailCard');
  if (!container) return;
  if (projectRecLoading) {
    container.innerHTML = '<div class="feed-rail-loading">Подбираем проекты…</div>';
    return;
  }
  const items = projectRecommendations.slice(0, 4);
  if (!items.length) {
    if (card) card.classList.add('is-hidden');
    return;
  }
  if (card) card.classList.remove('is-hidden');
  container.innerHTML = items.map(p => {
    const cover = p.cover_url
      ? `<div class="project-rec-cover"><img src="${esc(mediaUrl(p.cover_url))}" alt=""></div>`
      : `<div class="project-rec-cover"></div>`;
    return `<div class="project-rec-row" data-prj-rec-id="${p.id}" data-prj-rec-slug="${esc(p.slug || '')}">
      ${cover}
      <div class="project-rec-body">
        <div class="project-rec-title">${esc(p.title)}</div>
        <div class="project-rec-sub">${esc(CATEGORY_LABELS[p.category] || p.category || 'Проект')}</div>
      </div>
    </div>`;
  }).join('');
  container.querySelectorAll('.project-rec-row').forEach(row => {
    row.addEventListener('click', () => {
      const slug = row.dataset.prjRecSlug;
      if (slug) mfOpenProjectBySlug(slug);
      else if (row.dataset.prjRecId) prjOpenProject(+row.dataset.prjRecId);
    });
  });
}

function renderProjectRecommendedGrid() {
  const grid = $('prjRecommendedGrid');
  const block = $('prjRecommendedBlock');
  if (!grid) return;
  if (projectRecLoading) {
    grid.innerHTML = '<div class="prj-loading">Загрузка...</div>';
    return;
  }
  const items = projectRecommendations.slice(0, 6);
  if (!items.length) {
    block?.classList.add('is-hidden');
    return;
  }
  block?.classList.remove('is-hidden');
  grid.innerHTML = '';
  items.forEach(p => grid.appendChild(prjRenderCard(p)));
}

async function loadProjectRecommendations(force = false) {
  if (!currentUser?.id) return;
  if (projectRecLoading) return;
  if (projectRecLoaded && !force) {
    renderProjectRecRail();
    renderProjectRecommendedGrid();
    return;
  }
  projectRecLoading = true;
  renderProjectRecRail();
  renderProjectRecommendedGrid();
  try {
    const d = await api('/projects.php?action=recommended&limit=8');
    projectRecommendations = d.projects || [];
    projectRecLoaded = true;
  } catch (e) {
    projectRecommendations = [];
  } finally {
    projectRecLoading = false;
    renderProjectRecRail();
    renderProjectRecommendedGrid();
  }
}

async function loadFriendRecommendations(force = false) {
  if (!currentUser?.id) return;
  if (friendRecLoading) return;
  if (friendRecLoaded && !force) {
    renderFriendSuggestions();
    renderConnectRecommendations();
    return;
  }
  friendRecLoading = true;
  renderConnectRecommendations();
  try {
    const data = await api('/friends.php?type=recommendations&limit=12');
    friendRecommendations = data.recommendations || [];
    friendRecLoaded = true;
  } catch (e) {
    friendRecommendations = [];
  } finally {
    friendRecLoading = false;
    renderFriendSuggestions();
    renderConnectRecommendations();
  }
}

function bindFriendRecActions(scope) {
  if (!scope) return;
  scope.querySelectorAll('[data-rec-open]').forEach(el => {
    el.addEventListener('click', () => {
      const rec = friendRecommendations.find(r => String(r.id) === String(el.dataset.recOpen));
      if (rec) openUserProfile(recToNetworkItem(rec));
    });
  });
  scope.querySelectorAll('[data-rec-add]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      btn.textContent = '...';
      try {
        await api('/friends.php', { method: 'POST', body: JSON.stringify({ action: 'send', to_id: +btn.dataset.recAdd, source: 'recommendation' }) });
        btn.textContent = '✓ Отправлено';
        btn.style.background = '#dcfce7';
        btn.style.color = '#15803d';
      } catch (e) {
        btn.textContent = 'Ошибка';
        btn.disabled = false;
      }
    });
  });
  // S6-M2: «Не интересно» скрывает человека на 90 дней.
  scope.querySelectorAll('[data-rec-dismiss]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = String(btn.dataset.recDismiss);
      btn.disabled = true;
      try {
        await api('/friends.php', { method: 'POST', body: JSON.stringify({ action: 'dismiss_rec', user_id: +id }) });
        friendRecommendations = friendRecommendations.filter(r => String(r.id) !== id);
        renderConnectRecommendations();
        renderFriendSuggestions();
      } catch (e) {
        btn.disabled = false;
        mfToast?.('Не удалось скрыть рекомендацию', 'error');
      }
    });
  });
}

function renderConnectRecommendations() {
  const list = $('connectRecommendationsList');
  if (!list) return;

  if (friendRecLoading) {
    list.innerHTML = netLoadingHtml(true);
    return;
  }

  if (!friendRecommendations.length) {
    list.innerHTML = netEmptyStateHtml({
      iconId: 'people',
      title: 'Пока мало данных',
      hint: 'Добавьте друзей, участвуйте в проектах и взаимодействуйте с постами — алгоритм подберёт людей.',
    });
    netAttachIcons(list);
    return;
  }

  const grads = ['linear-gradient(135deg,#7c3aed,#a78bfa)','linear-gradient(135deg,#6366f1,#818cf8)','linear-gradient(135deg,#0ea5e9,#38bdf8)','linear-gradient(135deg,#10b981,#34d399)'];
  list.innerHTML = friendRecommendations.map((r, i) => {
    const name = esc(`${r.first_name || ''} ${r.last_name || ''}`.trim() || 'Участник');
    const initial = esc((r.first_name || '?').charAt(0).toUpperCase());
    const av = r.avatar
      ? `<div class="fr-rec-av has-photo" data-rec-open="${r.id}"><img src="${esc(r.avatar)}" alt=""></div>`
      : `<div class="fr-rec-av" data-rec-open="${r.id}" style="background:${grads[i % grads.length]}">${initial}</div>`;
    const isFriend = cachedFriends.some(f => String(f.id) === String(r.id));
    const hasOutgoing = cachedOutgoing.some(x => String(x.to_id || x.receiver_id) === String(r.id));
    const addBtn = isFriend
      ? '<button class="fr-rec-add" disabled>✓ В друзьях</button>'
      : hasOutgoing
        ? '<button class="fr-rec-add" disabled>⏳ Заявка</button>'
        : `<button class="fr-rec-add" data-rec-add="${r.id}">+ Добавить</button>`;
    return `
      <article class="fr-rec-card">
        <div class="fr-rec-card-head">
          ${av}
          <div style="flex:1;min-width:0">
            <div class="fr-rec-name" data-rec-open="${r.id}">${name}${r.is_verified ? ' ✓' : ''}</div>
            <div class="fr-rec-sub">${esc(mfBadgeSubtitle(r.badges) || r.organization || r.city || '')}</div>
          </div>
        </div>
        <div class="fr-rec-actions">
          ${addBtn}
          <button type="button" class="fr-rec-open" data-rec-open="${r.id}">Профиль</button>
        </div>
        <button type="button" class="fr-rec-dismiss" data-rec-dismiss="${r.id}">Не интересно</button>
      </article>`;
  }).join('');
  bindFriendRecActions(list);
  netAttachIcons(list);
}

function mfResolveProfileUserId(item) {
  if (!item) return null;
  let raw = item.db_id ?? item.user_id ?? item.from_user_id ?? null;
  if (raw == null && item.id != null) {
    const s = String(item.id);
    if (s.startsWith('person-')) raw = s.slice(7);
    else if (/^\d+$/.test(s)) raw = s;
  }
  if (raw == null || raw === '') return null;
  return String(raw);
}

function mfIsOwnProfileUserId(userId) {
  return !!(currentUser?.id && userId && String(currentUser.id) === String(userId));
}

function mfOpenOwnProfile() {
  showView('clientProfileView');
  applyProfileToUI(loadProfile());
  refreshViewData('clientProfileView');
}

function mfPublicProfileModerationButtons(db_id, userName) {
  let adminBtns = '';
  if (mfPlatformAdmin) {
    adminBtns = `
    <button class="upf-btn-ghost upf-btn-danger-ghost" id="upAdminBanBtn" type="button">Забанить (админ)</button>
    <button class="upf-btn-ghost" id="upAdminBlockBtn" type="button">Заблокировать (админ)</button>`;
  }
  return `
    <button class="upf-btn-ghost" id="upReportBtn" type="button">Пожаловаться</button>
    <button class="upf-btn-ghost upf-btn-danger-ghost" id="upBlockBtn" type="button">Заблокировать</button>${adminBtns}`;
}

function mfWirePublicProfileModeration(db_id, userName) {
  $('upReportBtn')?.addEventListener('click', () => mfOpenReportModal({ target_type: 'user', target_id: +db_id, label: userName || 'пользователя' }));
  $('upBlockBtn')?.addEventListener('click', () => mfBlockUser(+db_id, userName));
  $('upAdminBanBtn')?.addEventListener('click', () => {
    const reason = prompt('Причина бана (необязательно):') || '';
    if (reason === null) return;
    adminBanUser(+db_id, reason);
  });
  $('upAdminBlockBtn')?.addEventListener('click', () => adminBlockUser(+db_id));
}

/* ═══ ПРОЧИЕ МОДАЛЫ ═════════════════════════════════════════ */
function attachMiscModals() {
  $('openInboxButton')?.addEventListener('click', (ev) => {
    if (ev.target.closest('.notif-preview-row')) return;
    if (ev.target.closest('[data-view-target]')) return;
    $('inboxModal')?.classList.remove('is-hidden');
  });
  $('mobileInboxBtn')?.addEventListener('click', () => $('inboxModal')?.classList.remove('is-hidden'));
  $('closeInboxButton')?.addEventListener('click',   ()=>$('inboxModal')?.classList.add('is-hidden'));
  $('closeInboxBackdrop')?.addEventListener('click', ()=>$('inboxModal')?.classList.add('is-hidden'));
  document.querySelectorAll('.community-trigger').forEach(b=>b.addEventListener('click',()=>$('communityModal')?.classList.remove('is-hidden')));
  $('closeCommunityButton')?.addEventListener('click',   ()=>$('communityModal')?.classList.add('is-hidden'));
  $('closeCommunityBackdrop')?.addEventListener('click', ()=>$('communityModal')?.classList.add('is-hidden'));
  $('publicProfileBackButton')?.addEventListener('click', () => showView(publicProfileReturnView || 'workspaceView'));
}

/* ═══ ПОЛЛИНГ + БЕСКОНЕЧНЫЙ СКРОЛЛ ═════════════════════════ */
/* ══════ УВЕДОМЛЕНИЯ ══════════════════════════════════════════ */
function mfInboxPreviewLoadingHtml() {
  return '<div class="feed-rail-loading">Загрузка уведомлений…</div>';
}

async function pollNotifications() {
  const preview = $('inboxPreviewList');
  if (!currentUser || !resolveAuthToken()) {
    if (preview && !preview.querySelector('.notif-preview-row, .notif-empty-state, .feed-rail-loading')) {
      preview.innerHTML = mfInboxPreviewLoadingHtml();
    }
    return;
  }
  if (preview && !preview.children.length) {
    preview.innerHTML = mfInboxPreviewLoadingHtml();
  }
  try {
    const d = await api(`/notifications.php?_=${Date.now()}`);
    const notifications = Array.isArray(d.notifications) ? d.notifications : [];
    updateNotifBadge(typeof d.unread_count === 'number' ? d.unread_count : notifications.filter(n => !n.is_read).length);

    const preview = $('inboxPreviewList');
    if (preview) {
      if (!notifications.length) {
        preview.innerHTML = notifEmptyHtml('Пока нет уведомлений', 'Лайки, комментарии и дедлайны появятся здесь');
        window.MF_EMOJI?.attachIcons?.(preview);
      } else {
        preview.innerHTML = '';
        notifications.slice(0, 4).forEach(n => preview.appendChild(renderNotifRow(n, { compact: true })));
        window.MF_EMOJI?.attachIcons?.(preview);
      }
    }

    const list = $('notificationList');
    if (list) {
      if (!notifications.length) {
        list.innerHTML = notifEmptyHtml('Пока нет уведомлений', 'Здесь будут лайки, комментарии, заявки в друзья и напоминания о задачах');
        window.MF_EMOJI?.attachIcons?.(list);
      } else {
      list.innerHTML = '';
        notifications.forEach(n => list.appendChild(renderNotifRow(n)));
        window.MF_EMOJI?.attachIcons?.(list);
      }
    }
  } catch (e) {
    if (e.status === 401) return;
    const preview = $('inboxPreviewList');
    if (preview) {
      preview.innerHTML = '<p class="feed-rail-loading" style="color:#dc2626;">Не удалось загрузить уведомления</p>';
    }
  }
}

/* ══════ ОНЛАЙН HEARTBEAT ══════════════════════════════════════ */
async function sendHeartbeat() {
  if (!currentUser || !currentToken) return;
  try {
    await api('/online.php', { method: 'POST', body: JSON.stringify({}) });
  } catch(e) {}
}

async function pollOnlineStatus() {
  // Собрать все видимые user_id в чате
  const chatEl = $('liveChatMessages');
  if (!chatEl) return;
  const ids = [...new Set(
    [...document.querySelectorAll('[data-chat-uid]')].map(el => el.dataset.chatUid)
      .filter(Boolean)
  )];
  if (!ids.length) return;
  try {
    const d = await api(`/online.php?ids=${ids.join(',')}`);
    if (!d.online) return;
    // Обновить индикаторы
    Object.entries(d.online).forEach(([uid, info]) => {
      document.querySelectorAll(`.online-indicator[data-uid="${uid}"]`).forEach(dot => {
        dot.classList.toggle('offline', !info.is_online);
        dot.title = info.is_online ? 'Онлайн' : `Был(а) ${formatDate(info.last_seen)}`;
      });
    });
  } catch(e) {}
}

function attachScrollAndPolling() {

  /* ── Feed section tabs (Лента / Обсуждения / Статьи) ─── */
  document.querySelectorAll('[data-feed-section].feed-mode-tab').forEach(btn => {
    btn.addEventListener('click', () => switchFeedSection(btn.dataset.feedSection));
  });
  updateFeedSectionUI();

  /* ── Feed filter: toggle popover ──────────────────────── */
  const filterBtn     = document.getElementById('toggleFeedFiltersButton');
  const filterPopover = document.getElementById('feedFilterPopover');
  if (filterBtn && filterPopover) {
    filterBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = !filterPopover.classList.contains('is-hidden');
      filterPopover.classList.toggle('is-hidden', open);
      filterBtn.classList.toggle('is-active', !open);
    });
    // Close on outside click
    document.addEventListener('click', (e) => {
      if (!filterPopover.contains(e.target) && e.target !== filterBtn) {
        filterPopover.classList.add('is-hidden');
        filterBtn.classList.remove('is-active');
      }
    });
  }

  /* ── Метка/состояние кнопки «Фильтр» ──────────────────── */
  function updateFilterButtonState() {
    if (!filterBtn) return;
    const active = feedFilter.type !== 'all' || feedFilter.mode !== 'mixed';
    let label = 'Фильтр';
    if (feedFilter.mode !== 'mixed') {
      label = FEED_MODE_LABELS[feedFilter.mode] || 'Фильтр';
    } else if (feedFilter.type !== 'all') {
      const typeBtn = document.querySelector(`[data-main-type="${feedFilter.type}"]`);
      if (typeBtn) label = typeBtn.textContent.trim();
    }
    filterBtn.textContent = label;
    filterBtn.classList.toggle('is-active', active);
  }
  window.updateFilterButtonState = updateFilterButtonState;

  /* ── Feed filter: type buttons (Все/Посты/Проекты) ────── */
  document.querySelectorAll('[data-main-type]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-main-type]').forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      feedFilter.type = btn.dataset.mainType;
      applyFeedFilter();
      updateFilterButtonState();
    });
  });

  /* ── Feed mode (Общая / Друзья / Подписки / Рекомендации) ── */
  document.querySelectorAll('[data-home-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (feedFilter.mode === btn.dataset.homeMode) return;
      feedFilter.mode = btn.dataset.homeMode;
      updateFeedModeUI();
      updateFilterButtonState();
      if (window.MF_CACHE) window.MF_CACHE.invalidate(feedCacheKey(1));
      loadFeed(1, false);
    });
  });
  updateFeedModeUI();

  /* ── Search bar ─────────────────────────────────────────── */
  const searchInput = document.getElementById('workspaceSearchInput');
  if (searchInput) {
    let searchTimer;
    searchInput.addEventListener('input', () => {
      feedFilter.search = searchInput.value;
      clearTimeout(searchTimer);
      // Instant client-side filter
      applyFeedFilter();
      // Debounced server search
      searchTimer = setTimeout(() => {
        if (feedFilter.search.trim().length > 1) {
          if (window.MF_CACHE) window.MF_CACHE.invalidate(feedCacheKey(1));
          loadFeed(1, false);
        } else if (feedFilter.search.trim().length === 0) {
          if (window.MF_CACHE) window.MF_CACHE.invalidate(feedCacheKey(1));
          loadFeed(1, false);
        }
      }, 600);
    });
    // Clear on Escape
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        searchInput.value = '';
        feedFilter.search = '';
        applyFeedFilter();
        return;
      }
      if (e.key === 'Enter') {
        const q = searchInput.value.trim();
        if (q.startsWith('#') && q.length > 1) {
          showView('coursesView');
          const crsSearch = $('crsSearchInput');
          if (crsSearch) crsSearch.value = q;
          if (typeof crsLoadList === 'function') crsLoadList();
        }
      }
    });
  }

  window.addEventListener('scroll',()=>{
    if(window.innerHeight+window.scrollY>=document.body.offsetHeight-800 && hasMorePosts && !isLoading)
      loadFeed(currentPage+1,true);
  });

  // Посты — каждые 10 сек, если SSE недоступен
  feedPollTimer = setInterval(() => {
    const sseConnected = window.RT?._globalSrc?.readyState === EventSource.OPEN;
    if (!sseConnected) pollFeed();
  }, 10000);

  // Уведомления — каждые 15 сек, если SSE недоступен
  notifPollTimer = setInterval(() => {
    const sseConnected = window.RT?._globalSrc?.readyState === EventSource.OPEN;
    if (!sseConnected) pollNotifications();
  }, 15000);
  setTimeout(pollNotifications, 800);

  // Heartbeat — каждые 30 сек
  sendHeartbeat();
  heartbeatTimer = setInterval(sendHeartbeat, 30000);

  // Онлайн-статус в чате — каждые 20 сек
  onlinePollTimer = setInterval(pollOnlineStatus, 20000);
}
