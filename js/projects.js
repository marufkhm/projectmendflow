/**
 * Mendflow — проекты, канбан, база знаний
 * Классический script (не type=module): var и function общие для js/app.js,
 * auth.js, feed.js, chat.js, projects.js, profile.js, boot.js.
 * Порядок тегов в index.html менять нельзя.
 */

'use strict';

/* ═══════════════════════════════════════════════════════════
   PROJECTS SYSTEM — Sprint 1 + 2
   State vars, API calls, render functions
═══════════════════════════════════════════════════════════ */

/* ── State ─────────────────────────────────────────────── */
var prjState = {
  tab:            'my',      // 'my' | 'explore'
  innerTab:       'overview',
  overviewTab:    'summary',
  currentProject: null,      // full project object
  myProjects:     [],
  exploreProjects:[],
  tasks:          {},        // { backlog:[], todo:[], ... }
  members:        [],
  feedPosts:      [],
  feedPage:       1,
  feedHasMore:    true,
  feedLoading:    false,
  exploreFilters: { category:'', sort:'newest', q:'' },
  activePostType: 'general',
  editProjectId:  null,
  dragTask:       null,
};

/* ── Spec/role labels ───────────────────────────────────── */
var SPEC_LABELS = {
  product_manager:'Product Manager', frontend:'Frontend Dev', backend:'Backend Dev',
  designer:'UI/UX Designer', ml_engineer:'ML Engineer', fullstack:'Fullstack Dev',
  analyst:'Analyst', qa:'QA', marketing:'Marketing', other:'Участник'
};
var PERM_LABELS = { owner:'Владелец', admin:'Админ', member:'Участник', viewer:'Зритель' };
var CATEGORY_LABELS = { product:'Продукт', research:'Исследование', ai_ml:'AI / ML', design:'Дизайн', web:'Web', mobile:'Mobile', other:'Другое' };
var STAGE_LABELS = { idea:'Идея', prototype:'Прототип', mvp:'MVP', beta:'Бета', launched:'Запущен', completed:'Завершён' };
var POST_TYPE_LABELS = { general:'Обновление', milestone:'Milestone', release:'Релиз', hiring:'Набор', update:'Обновление' };
var POST_TYPE_ICO   = { general:'chat', milestone:'trophy', release:'rocket', hiring:'people', update:'megaphone' };

/* ── Helpers ────────────────────────────────────────────── */
function prjAvBg(userId) {
  const grads=['linear-gradient(135deg,#7c3aed,#a78bfa)','linear-gradient(135deg,#6366f1,#818cf8)',
    'linear-gradient(135deg,#0ea5e9,#38bdf8)','linear-gradient(135deg,#10b981,#34d399)',
    'linear-gradient(135deg,#f59e0b,#fbbf24)','linear-gradient(135deg,#ef4444,#f87171)'];
  return grads[(parseInt(userId)||0) % grads.length];
}
function prjInitials(fn, ln) { return ((fn||'')[0]+(ln||'')[0]).toUpperCase()||'??'; }
function prjSetupAvatar(el, opts = {}) {
  if (!el) return;
  const init = prjInitials(opts.firstName, opts.lastName);
  if (opts.userId) el.style.background = prjAvBg(opts.userId);
  setAvatarElement(el, opts.avatar || '', init);
}
function prjAvatarAttrs(userId, avatar, firstName, lastName) {
  return `data-prj-av data-prj-av-user="${esc(String(userId || ''))}" data-prj-av-url="${esc(avatar || '')}" data-prj-av-fn="${esc(firstName || '')}" data-prj-av-ln="${esc(lastName || '')}"`;
}
function prjHydrateAvatars(root) {
  (root || document).querySelectorAll('[data-prj-av]').forEach(el => {
    prjSetupAvatar(el, {
      userId: el.dataset.prjAvUser,
      avatar: el.dataset.prjAvUrl || '',
      firstName: el.dataset.prjAvFn || '',
      lastName: el.dataset.prjAvLn || '',
    });
  });
}
var PRJ_MODAL_IDS = [
  'prjCreateBackdrop', 'prjPlanBackdrop', 'prjAllocBackdrop', 'prjTaskBackdrop',
  'prjTaskDetailBackdrop', 'prjJoinBackdrop', 'prjMilestoneBackdrop', 'prjMeetingBackdrop', 'prjRoleBackdrop',
  'prjExportReportBackdrop',
];

function prjMountModalsToBody() {
  const host = $('projectsView');
  if (host) {
    host.querySelectorAll('.prj-modal-backdrop').forEach(el => {
      if (el.parentElement !== document.body) document.body.appendChild(el);
    });
  }
  PRJ_MODAL_IDS.forEach(id => {
    const el = $(id);
    if (el && el.parentElement !== document.body) document.body.appendChild(el);
  });
}

function prjShowModal(id) {
  prjMountModalsToBody();
  const el = $(id);
  if (!el) return;
  el.classList.remove('is-hidden');
  el.setAttribute('aria-hidden', 'false');
}

function prjHideModal(id) {
  const el = $(id);
  if (!el) return;
  el.classList.add('is-hidden');
  el.setAttribute('aria-hidden', 'true');
}

function prjModalSetLoading(backdropId, loading) {
  const modal = $(backdropId)?.querySelector('.prj-modal');
  if (!modal) return;
  let overlay = modal.querySelector('.prj-modal-loading-overlay');
  if (loading) {
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.className = 'prj-modal-loading-overlay';
      overlay.innerHTML = '<div class="prj-modal-loading">Загрузка...</div>';
      modal.appendChild(overlay);
    }
    overlay.classList.remove('is-hidden');
  } else {
    overlay?.classList.add('is-hidden');
  }
}

var PRJ_MEMBER_ONLY_TABS = ['tasks', 'rplan', 'docs', 'ideas'];
function prjIsProjectMember(p) { return !!(p?.my_role); }
function prjUpdateInnerTabAccess(p) {
  const isMember = prjIsProjectMember(p);
  document.querySelectorAll('.prj-inner-tab[data-member-only]').forEach(btn => {
    btn.classList.toggle('is-hidden', !isMember);
  });
  if (!isMember && PRJ_MEMBER_ONLY_TABS.includes(prjState.innerTab)) {
    prjSwitchInnerTab('overview');
  }
}

function prjSwitchInnerTab(tab) {
  if (PRJ_MEMBER_ONLY_TABS.includes(tab) && !prjIsProjectMember(prjState.currentProject)) {
    tab = 'overview';
  }
  prjState.innerTab = tab;
  document.querySelectorAll('.prj-inner-tab').forEach(b => b.classList.toggle('is-active', b.dataset.innerTab === tab));
  const TAB_MAP = {overview:'prjTabOverview', roadmap:'prjTabRoadmap', timeline:'prjTabTimeline', calendar:'prjTabCalendar', feed:'prjTabFeed', ideas:'prjTabIdeas', tasks:'prjTabTasks', rplan:'prjTabRplan', docs:'prjTabDocs', team:'prjTabTeam'};
  document.querySelectorAll('.prj-inner-panel').forEach(p => {
    p.classList.toggle('is-hidden', p.id !== TAB_MAP[tab]);
  });
  if (tab === 'feed'  && prjState.currentProject) {
    prjLoadFeed(true);
    const feedBtn = document.querySelector('.prj-inner-tab[data-inner-tab="feed"]');
    if (feedBtn && !feedBtn.querySelector('.rt-live-badge')) {
      const badge = document.createElement('span');
      badge.className = 'rt-live-badge';
      badge.innerHTML = '<span class="rt-live-dot"></span> LIVE';
      badge.style.marginLeft = '6px';
      feedBtn.appendChild(badge);
    }
  }
  if (tab === 'tasks' && prjState.currentProject) prjLoadTasks();
  if (tab === 'rplan' && prjState.currentProject) prjLoadRplan();
  if (tab === 'roadmap' && prjState.currentProject) {
    prjLoadRoadmap();
    window.MF_EMOJI?.initAll?.($('prjTabRoadmap'));
  }
  if (tab === 'timeline' && prjState.currentProject) {
    if (prjState._loadedRoadmapFor === prjState.currentProject.id && roadmapState.milestones.length) {
      if (prjState._loadedTasksFor !== prjState.currentProject.id) {
        prjLoadTasks().then(() => prjRenderGantt());
      } else {
        prjRenderGantt();
      }
    } else {
      prjLoadRoadmap();
    }
  }
  if (tab === 'calendar' && prjState.currentProject) {
    prjLoadCalendar();
    window.MF_EMOJI?.initAll?.($('prjTabCalendar'));
  }
  if (tab === 'ideas' && prjState.currentProject) frLoadProjectIdeas();
  if (tab === 'team'  && prjState.currentProject) { prjLoadTeam(); prjLoadRolesAdmin(); }
  if (tab === 'docs'  && prjState.currentProject) prjLoadDocs();
  if (tab === 'overview' && prjState.currentProject) prjSwitchOverviewTab(prjState.overviewTab || 'summary');
}

/* ── Render: project card (explore) ────────────────────── */
function prjRenderCard(p) {
  const div = document.createElement('article');
  div.className = 'prj-card';
  div.dataset.prjId = p.id;
  const tagsHtml = (p.tags||[]).slice(0,3).map(t=>`<span class="prj-card-tag">#${esc(t)}</span>`).join('');
  div.innerHTML = `
    <div class="prj-card-cover" style="background:${prjAvBg(p.id)}">
      ${p.cover_url?`<img src="${esc(p.cover_url)}" alt="">`:''}
    </div>
    <div class="prj-card-body">
      <div class="prj-card-top">
        <span class="prj-badge prj-badge-${esc(p.category)}">${esc(CATEGORY_LABELS[p.category]||p.category)}</span>
        <span class="prj-stage-badge">${esc(STAGE_LABELS[p.stage]||p.stage)}</span>
      </div>
      <h3 class="prj-card-title">${esc(p.title)}</h3>
      <p class="prj-card-desc">${esc(p.description||'')}</p>
      <div class="prj-card-tags">${tagsHtml}</div>
      ${(p.open_roles||[]).length ? `<div class="prj-card-roles">${(p.open_roles||[]).slice(0,3).map(r=>`<span class="prj-card-role-chip">${esc(r.title)}</span>`).join('')}${p.open_roles.length>3?`<span class="prj-card-role-chip">+${p.open_roles.length-3}</span>`:''}</div>` : ''}
      <div class="prj-card-footer">
        <div class="prj-card-meta">
          <span>${mfIco('people',14)} ${esc(String(p.member_count||0))}</span>
          <span>${mfIco('memo',14)} ${esc(String(p.post_count||0))}</span>
        </div>
        <span style="font-size:12px;color:var(--text-muted,#9ca3af)">${esc(p.time_ago||'')}</span>
      </div>
    </div>`;
  div.addEventListener('click', () => prjOpenProject(p.id));
  return div;
}

/* ── Render: my project card ────────────────────────────── */
function prjRenderMyCard(p) {
  const div = document.createElement('article');
  div.className = 'prj-my-card';
  div.dataset.prjId = p.id;
  const coverHtml = p.cover_url
    ? `<div class="prj-my-card-cover"><img src="${esc(p.cover_url)}" alt=""></div>`
    : '';
  div.innerHTML = `
    ${coverHtml}
    <div class="prj-my-card-top">
      <div>
        <span class="prj-badge prj-badge-${esc(p.category)}">${esc(CATEGORY_LABELS[p.category]||p.category)}</span>
      </div>
      <span class="prj-my-role">${esc(PERM_LABELS[p.permission_role]||p.permission_role)}</span>
    </div>
    <h3 class="prj-card-title">${esc(p.title)}</h3>
    <p class="prj-card-desc">${esc(p.description||'')}</p>
    <div class="prj-progress-wrap">
      <div class="prj-progress-meta">
        <span>Прогресс</span><strong>${p.progress||0}%</strong>
      </div>
      <div class="prj-progress-bar"><div class="prj-progress-fill" style="width:${p.progress||0}%"></div></div>
    </div>
    <div class="prj-card-footer">
      <div class="prj-card-meta">
        <span>${mfIco('people',14)} ${esc(String(p.member_count||0))}</span>
        <span class="prj-card-tasks">${mfIco('check', 14)} ${p.done_tasks||0}/${p.total_tasks||0} задач</span>
      </div>
      <span style="font-size:12px;color:var(--text-muted,#9ca3af)">${esc(p.time_ago||'')}</span>
    </div>`;
  div.addEventListener('click', () => prjOpenProject(p.id));
  return div;
}

function prjAppendNewProjectCard(grid) {
  if (!grid) return;
  const newCard = document.createElement('article');
  newCard.className = 'prj-new-card';
  newCard.innerHTML = '<span class="prj-new-icon">+</span><span>Создать проект</span>';
  newCard.addEventListener('click', () => prjOpenCreateProjectModal());
  grid.appendChild(newCard);
}

async function prjLoadTeaser() {
  const box = $('prjTeaserAvatars');
  if (!box) return;
  try {
    const d = await api('/projects.php?action=explore&sort=newest');
    const owners = new Map();
    (d.projects || []).forEach(p => {
      const name = `${p.first_name || ''} ${p.last_name || ''}`.trim();
      if (name && !owners.has(p.owner_id)) owners.set(p.owner_id, name);
    });
    const tones = ['lav', 'pink', 'green'];
    box.innerHTML = [...owners.values()].slice(0, 3).map((name, i) => {
      const initials = name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
      return `<span class="pv-tone--${tones[i]}">${esc(initials)}</span>`;
    }).join('');
    box.classList.toggle('is-hidden', !owners.size);
  } catch (e) {
    box.classList.add('is-hidden');
  }
}

/* ── Load my projects ───────────────────────────────────── */
async function prjLoadMy() {
  const grid = $('prjMyGrid');
  if (!grid) return;
  grid.classList.remove('is-hidden');

  if (!resolveAuthToken()) {
    grid.innerHTML = '<div class="prj-empty">Войдите в аккаунт, чтобы видеть и создавать проекты</div>';
    return;
  }

  if (window.MF_CACHE) {
    const cached = window.MF_CACHE.peek('projects_my');
    if (cached && cached.length) {
      grid.innerHTML = '';
      cached.forEach((p) => grid.appendChild(prjRenderMyCard(p)));
      prjAppendNewProjectCard(grid);
    } else if (window.MF_SKELETON) {
      window.MF_SKELETON.showSkeletons('prjMyGrid', 'card', 4);
    } else {
      grid.innerHTML = '<div class="prj-loading">Загрузка...</div>';
    }
  } else {
    grid.innerHTML = '<div class="prj-loading">Загрузка...</div>';
  }
  try {
    const d = await api('/projects.php?action=my');
    prjState.myProjects = d.projects || [];
    if (window.MF_CACHE) window.MF_CACHE.set('projects_my', prjState.myProjects, 60000);
    grid.innerHTML = '';
    $('prjMyGrid')?.classList.toggle('is-hidden', !prjState.myProjects.length);
    $('prjTplMeta')?.classList.toggle('is-hidden', prjState.myProjects.length > 0);
    prjLoadTeaser();
    if (!prjState.myProjects.length) return;
    prjState.myProjects.forEach(p => grid.appendChild(prjRenderMyCard(p)));
    prjAppendNewProjectCard(grid);
  } catch (e) {
    grid.innerHTML = '';
    const msg = document.createElement('div');
    msg.className = 'prj-empty';
    msg.textContent = e.status === 401
      ? 'Сессия истекла — перезайдите в аккаунт'
      : ('Ошибка загрузки: ' + (e.message || 'неизвестно'));
    grid.appendChild(msg);
    if (e.status !== 401) prjAppendNewProjectCard(grid);
  }
}

/* ── Load explore projects ──────────────────────────────── */
async function prjLoadExplore() {
  loadProjectRecommendations(true);
  const grid = $('prjExploreGrid');
  if (!grid) return;
  grid.innerHTML = '<div class="prj-loading">Загрузка...</div>';
  const { category, sort, q } = prjState.exploreFilters;
  try {
    const params = new URLSearchParams({ action:'explore', sort, ...(category&&{category}), ...(q&&{q}) });
    const d = await api('/projects.php?' + params);
    prjState.exploreProjects = d.projects || [];
    grid.innerHTML = '';
    if (!prjState.exploreProjects.length) {
      grid.innerHTML = '<div class="prj-empty">Проектов не найдено</div>';
      return;
    }
    prjState.exploreProjects.forEach(p => grid.appendChild(prjRenderCard(p)));
  } catch(e) {
    grid.innerHTML = `<div class="prj-empty">Ошибка: ${esc(e.message)}</div>`;
  }
}

/* ── Open project detail ────────────────────────────────── */
var PRJ_FOCUS_KEY = 'mf_prj_focus_mode';

function prjIsDetailOpen() {
  const detail = $('prjDetail');
  return !!detail && !detail.classList.contains('is-hidden');
}

function prjSetFocusMode(on) {
  const shell = $('appShell');
  if (!shell) return;
  const enabled = !!on && prjIsDetailOpen() && document.querySelector('.app-view.app-view-active')?.id === 'projectsView';
  shell.classList.toggle('prj-focus-mode', enabled);
  const nav = $('topbarPrjNav');
  if (nav) nav.classList.toggle('is-hidden', !enabled);
  const btn = $('prjExpandBtn');
  if (btn) {
    btn.classList.toggle('is-active', enabled);
    btn.title = enabled ? 'Свернуть' : 'Развернуть';
    btn.setAttribute('aria-label', btn.title);
    btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  }
  try {
    if (enabled) localStorage.setItem(PRJ_FOCUS_KEY, '1');
    else localStorage.removeItem(PRJ_FOCUS_KEY);
  } catch (_) {}
}

function prjToggleFocusMode() {
  if (!prjIsDetailOpen()) return;
  prjSetFocusMode(!$('appShell')?.classList.contains('prj-focus-mode'));
}

function prjRestoreFocusModeIfSaved() {
  if (!prjIsDetailOpen()) return;
  try {
    if (localStorage.getItem(PRJ_FOCUS_KEY) === '1') prjSetFocusMode(true);
  } catch (_) {}
}

function prjCloseDetail() {
  prjDetachFeedObserver();
  if (window._disconnectProjectRT) {
    window._disconnectProjectRT();
    window._disconnectProjectRT = null;
  }
  $('prjDetail')?.classList.add('is-hidden');
  prjState.currentProject = null;
  prjSetFocusMode(false);
  if (prjState.tab === 'my') $('prjMyPanel')?.classList.remove('is-hidden');
  else $('prjExplorePanel')?.classList.remove('is-hidden');
  if (location.pathname.match(/^\/p\//i)) {
    history.replaceState({ viewId: 'projectsView' }, '', `${location.origin}/#/projects`);
  }
}
window.prjCloseDetail = prjCloseDetail;

async function prjOpenProject(id, opts = {}) {
  // Show skeleton
  const detail = $('prjDetail');
  const myPanel   = $('prjMyPanel');
  const expPanel  = $('prjExplorePanel');
  myPanel?.classList.add('is-hidden');
  expPanel?.classList.add('is-hidden');
  detail?.classList.remove('is-hidden');
  $('prjDetailMeta').innerHTML = '<span style="color:var(--text-muted,#9ca3af)">Загрузка...</span>';
  $('prjDetailActions').innerHTML = '';

  try {
    const d = await api(`/projects.php?action=detail&id=${id}`);
    prjState.currentProject = d.project;
    rolesState.roles = d.project.roles || [];
    roadmapState.milestones = [];
    roadmapState.unlinked = [];
    roadmapState.openMilestoneId = null;
    roadmapState.pendingMilestoneId = null;
    prjState.tasks = { backlog:[], todo:[], in_progress:[], review:[], done:[] };
    prjState._loadedTasksFor = null;
    prjState._loadedRoadmapFor = null;
    prjState._loadedMembersFor = null;
    taskState.membersCache = [];
    calState.month = new Date();
    calState.byDate = {};
    calState.selectedDate = null;
    calState.editMeetingId = null;
    prjRenderDetailHeader(d.project);
    prjRenderDetailCover(d.project);
    prjSwitchInnerTab('overview');
    prjRenderOverview(d.project);
    if (!opts.skipUrl && d.project.slug) mfWriteProjectPublicUrl(d.project.slug, { replace: true });
    prjEnsureWorkspaceData().catch(() => {});
    if (d.project.my_role && d.project.my_role !== 'viewer') {
      api(`/project_tasks.php?action=check_due_dates&project_id=${id}`).catch(() => {});
    }
    if (typeof PresenceUI === 'function' && !window._presenceUI) {
      window._presenceUI = new PresenceUI('prjPresenceBar', currentUser?.id);
    }
    if (window._disconnectProjectRT) window._disconnectProjectRT();
    if (typeof connectProjectRealtime === 'function') {
      window._disconnectProjectRT = connectProjectRealtime(id, {});
    }
    prjRestoreFocusModeIfSaved();
  } catch(e) {
    $('prjDetailMeta').innerHTML = `<span style="color:#dc2626">Ошибка: ${esc(e.message)}</span>`;
  }
}
window.prjOpenProject = prjOpenProject;

function prjRenderDetailHeader(p) {
  $('prjDetailMeta').innerHTML = `
    <h1 class="prj-detail-title">${esc(p.title)}</h1>
    <p class="prj-detail-sub">
      <span class="prj-badge prj-badge-${esc(p.category)}" style="margin-right:8px">${esc(CATEGORY_LABELS[p.category]||p.category)}</span>
      <span class="prj-stage-badge">${esc(STAGE_LABELS[p.stage]||p.stage)}</span>
    </p>`;

  const actions = $('prjDetailActions');
  actions.innerHTML = '';

  // Follow button
  if (currentUser) {
    const followBtn = document.createElement('button');
    followBtn.type = 'button';
    followBtn.className = p.is_following ? 'ghost-button' : 'primary-button';
    followBtn.textContent = p.is_following ? '✓ Подписан' : '+ Подписаться';
    followBtn.addEventListener('click', async () => {
      try {
        const r = await api('/projects.php', {method:'POST', body:JSON.stringify({action:'follow', id:p.id})});
        p.is_following = r.following;
        prjRenderDetailHeader(p);
      } catch(e) { alert(e.message); }
    });
    actions.appendChild(followBtn);

    // Join button (if not member)
    if (!p.my_role) {
      const joinBtn = document.createElement('button');
      joinBtn.type = 'button';
      const pendingRoleApp = (rolesState.roles || p.roles || []).some(r => r.my_application === 'pending');
      if (p.join_request_status === 'pending' || pendingRoleApp) {
        joinBtn.className = 'ghost-button';
        joinBtn.textContent = '⏳ Заявка отправлена';
        joinBtn.disabled = true;
      } else {
        joinBtn.className = 'primary-button';
        joinBtn.innerHTML = mfIco('people',15) + ' Вступить';
        joinBtn.addEventListener('click', () => prjOpenJoinModal());
      }
      actions.appendChild(joinBtn);
    }

    // Edit button for owner/admin
    if (p.my_role === 'owner' || p.my_role === 'admin') {
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'ghost-button';
      editBtn.innerHTML = mfIco('edit',15) + ' Редактировать';
      editBtn.addEventListener('click', () => prjOpenEditModal(p));
      actions.appendChild(editBtn);
    }

    if (p.slug) {
      const shareBtn = document.createElement('button');
      shareBtn.type = 'button';
      shareBtn.className = 'prj-share-link-btn';
      shareBtn.innerHTML = '<span class="prj-share-link-btn__icon" aria-hidden="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></span><span class="prj-share-link-btn__label">Ссылка</span>';
      shareBtn.title = 'Скопировать публичную ссылку';
      shareBtn.addEventListener('click', async () => {
        const url = `${location.origin}/p/${encodeURIComponent(p.slug)}`;
        const label = shareBtn.querySelector('.prj-share-link-btn__label');
        const setCopied = () => {
          shareBtn.classList.add('is-copied');
          if (label) label.textContent = 'Скопировано';
          setTimeout(() => {
            shareBtn.classList.remove('is-copied');
            if (label) label.textContent = 'Ссылка';
          }, 2200);
        };
        try {
          await navigator.clipboard.writeText(url);
          setCopied();
          mfToast?.('Ссылка скопирована', 'success');
        } catch (_) {
          prompt('Публичная ссылка проекта:', url);
        }
      });
      actions.appendChild(shareBtn);
    }

    // Delete — только владелец
    if (p.my_role === 'owner') {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'ghost-button prj-danger-btn';
      delBtn.innerHTML = mfIco('trash', 15) + ' Удалить';
      delBtn.addEventListener('click', () => prjDeleteProject(p));
      actions.appendChild(delBtn);
    }

    // Export README for team members
    if (p.my_role) {
      const readmeBtn = document.createElement('button');
      readmeBtn.type = 'button';
      readmeBtn.className = 'ghost-button';
      readmeBtn.innerHTML = mfIco('memo', 14) + ' README';
      readmeBtn.title = 'Скачать README проекта (Markdown)';
      readmeBtn.addEventListener('click', () => prjExportReadme(p.id));
      actions.appendChild(readmeBtn);
    }
  }
  prjUpdateInnerTabAccess(p);
  prjUpdateExportAccess(p);
}

function prjRenderOverview(p) {
  // About card
  const linksHtml = [
    p.website_url ? `<a class="prj-link-btn" href="${esc(p.website_url)}" target="_blank">🌐 Сайт</a>` : '',
    p.github_url  ? `<a class="prj-link-btn" href="${esc(p.github_url)}"  target="_blank">💻 GitHub</a>` : '',
  ].filter(Boolean).join('');

  $('prjAboutCard').innerHTML = `
    <h2 class="prj-about-title">${esc(p.title)}</h2>
    <p class="prj-about-desc">${esc(p.description||'Описание не добавлено')}</p>
    ${p.tags?.length ? `<div class="prj-card-tags">${p.tags.map(t=>`<span class="prj-card-tag">#${esc(t)}</span>`).join('')}</div>` : ''}
    ${linksHtml ? `<div class="prj-about-links" style="margin-top:16px">${linksHtml}</div>` : ''}`;

  // Stats
  $('prjStatsRow').innerHTML = `
    <div class="prj-stat-item"><span class="prj-stat-num">${p.member_count||0}</span><span class="prj-stat-lbl">Участников</span></div>
    <div class="prj-stat-item"><span class="prj-stat-num">${p.follower_count||0}</span><span class="prj-stat-lbl">Подписчиков</span></div>
    <div class="prj-stat-item"><span class="prj-stat-num">${p.open_tasks||0}</span><span class="prj-stat-lbl">Открытых задач</span></div>`;

  // Open roles / vacancies
  const rolesCard = $('prjOpenRoles');
  const openRoles = (p.roles || p.open_roles || []).filter(r => r.status === 'open');
  if (openRoles.length) {
    rolesCard.innerHTML = `<p class="prj-card-section-title">${mfIco('people',15)} Открытые роли</p>` +
      openRoles.map(r => prjRenderRoleVacancy(r, !p.my_role)).join('');
    rolesCard.querySelectorAll('[data-apply-role]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        prjOpenJoinModal(parseInt(btn.dataset.applyRole, 10));
      });
    });
  } else if (p.looking_for) {
    const roles = p.looking_for.split(',').map(r=>r.trim()).filter(Boolean);
    rolesCard.innerHTML = `<p class="prj-card-section-title">🔍 Ищем в команду</p>` +
      roles.map(r=>`<div class="prj-role-item"><span class="prj-role-dot"></span><span class="prj-role-name">${esc(r)}</span></div>`).join('');
  } else {
    rolesCard.innerHTML = '<p class="prj-card-section-title">🔍 Открытые роли</p><p style="font-size:13px;color:var(--text-muted,#9ca3af)">Набор не ведётся</p>';
  }

  prjLoadTeamPreview(p.id);
  prjLoadTimeSummary(p.id);
}

function prjSwitchOverviewTab(tab) {
  prjState.overviewTab = tab || 'summary';
  document.querySelectorAll('.prj-overview-subtab').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.overviewTab === prjState.overviewTab);
  });
  $('prjOverviewSummary')?.classList.toggle('is-hidden', prjState.overviewTab !== 'summary');
  $('prjOverviewActivity')?.classList.toggle('is-hidden', prjState.overviewTab !== 'activity');
  if (prjState.overviewTab === 'activity' && prjState.currentProject) {
    prjLoadActivityFeed();
  }
  if (prjState.overviewTab === 'summary' && prjState.currentProject) {
    prjLoadTimeSummary(prjState.currentProject.id);
  }
}

function tasksFormatMinutes(mins) {
  const m = Math.max(0, Number(mins) || 0);
  if (m < 60) return `${m}м`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}ч ${r}м` : `${h}ч`;
}

function tasksGetStoredTimer() {
  try {
    const raw = localStorage.getItem(TASK_TIMER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) { return null; }
}

function tasksSetStoredTimer(data) {
  if (!data) localStorage.removeItem(TASK_TIMER_KEY);
  else localStorage.setItem(TASK_TIMER_KEY, JSON.stringify(data));
}

function tasksFormatTimerElapsed(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(s / 3600)).padStart(2, '0');
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const sec = String(s % 60).padStart(2, '0');
  return `${h}:${m}:${sec}`;
}

function tasksStopTimerTick() {
  if (taskState.timerInterval) {
    clearInterval(taskState.timerInterval);
    taskState.timerInterval = null;
  }
}

function tasksUpdateTimerUI() {
  const display = $('prjTdTimerDisplay');
  const btn = $('prjTdTimerToggle');
  const block = $('prjTdTimelogBlock');
  if (!display || !btn) return;
  const active = tasksGetStoredTimer();
  const isThisTask = active && taskState.openTaskId && String(active.taskId) === String(taskState.openTaskId);
  if (isThisTask) {
    const elapsed = Date.now() - Number(active.startedAt || Date.now());
    display.textContent = tasksFormatTimerElapsed(elapsed);
    display.classList.add('is-running');
    btn.textContent = 'Стоп';
    btn.classList.add('prj-timelog-stop');
  } else {
    display.textContent = '00:00:00';
    display.classList.remove('is-running');
    btn.textContent = 'Старт';
    btn.classList.remove('prj-timelog-stop');
  }
  if (block) {
    const isMember = !!(prjState.currentProject?.my_role && prjState.currentProject.my_role !== 'viewer');
    block.classList.toggle('is-hidden', !isMember);
  }
}

function tasksStartTimerTick() {
  tasksStopTimerTick();
  taskState.timerInterval = setInterval(tasksUpdateTimerUI, 1000);
}

async function tasksToggleTimer() {
  if (!taskState.openTaskId) return;
  const active = tasksGetStoredTimer();
  if (active && String(active.taskId) === String(taskState.openTaskId)) {
    const minutes = Math.max(1, Math.round((Date.now() - Number(active.startedAt)) / 60000));
    tasksSetStoredTimer(null);
    tasksUpdateTimerUI();
    try {
      await api('/project_tasks.php', {
        method: 'POST',
        body: JSON.stringify({ action: 'time_log', task_id: taskState.openTaskId, minutes }),
      });
      await tasksLoadTimelog(taskState.openTaskId);
      prjShowToast(`✓ ${tasksFormatMinutes(minutes)} сохранено`);
      if (prjState.currentProject) prjLoadTimeSummary(prjState.currentProject.id);
    } catch (e) {
      prjShowToast(e.message || 'Ошибка сохранения времени');
    }
    return;
  }
  if (active && String(active.taskId) !== String(taskState.openTaskId)) {
    if (!confirm('Таймер уже запущен для другой задачи. Переключить?')) return;
  }
  tasksSetStoredTimer({ taskId: taskState.openTaskId, startedAt: Date.now() });
  tasksUpdateTimerUI();
  tasksStartTimerTick();
}

async function tasksAddManualTime() {
  const taskId = taskState.openTaskId;
  if (!taskId) return;
  const hours = parseFloat($('prjTdTimeHours')?.value || '0');
  if (!hours || hours <= 0) {
    prjShowToast('Укажите количество часов');
    return;
  }
  const minutes = Math.max(1, Math.round(hours * 60));
  const note = $('prjTdTimeNote')?.value.trim() || '';
  const btn = $('prjTdTimeAddBtn');
  if (btn) { btn.disabled = true; }
  try {
    await api('/project_tasks.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'time_log', task_id: taskId, minutes, note }),
    });
    if ($('prjTdTimeHours')) $('prjTdTimeHours').value = '';
    if ($('prjTdTimeNote')) $('prjTdTimeNote').value = '';
    await tasksLoadTimelog(taskId);
    prjShowToast(`✓ ${tasksFormatMinutes(minutes)} добавлено`);
    if (prjState.currentProject) prjLoadTimeSummary(prjState.currentProject.id);
  } catch (e) {
    prjShowToast(e.message || 'Ошибка');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function tasksLoadTimelog(taskId) {
  const list = $('prjTdTimelogList');
  if (!list || !taskId) return;
  try {
    const d = await api(`/project_tasks.php?action=time_logs&task_id=${taskId}`);
    taskState.timeLogs = d.logs || [];
    if (!taskState.timeLogs.length) {
      list.innerHTML = '<li class="prj-timelog-empty">Записей пока нет</li>';
      return;
    }
    list.innerHTML = taskState.timeLogs.map(log => `
      <li class="prj-timelog-item">
        <div><strong>${tasksFormatMinutes(log.minutes)}</strong>${log.note ? ` · ${esc(log.note)}` : ''}</div>
        <span>${esc(log.first_name || '')} · ${esc(log.time_ago || '')}</span>
      </li>`).join('');
  } catch (_) {
    list.innerHTML = '';
  }
}

async function prjLoadTimeSummary(projectId) {
  const box = $('prjTimeChartBody');
  if (!box || !projectId) return;
  try {
    const d = await api(`/project_tasks.php?action=time_summary&project_id=${projectId}`);
    prjRenderTimeCharts(d);
  } catch (_) {
    box.innerHTML = '<p class="prj-timelog-empty">Не удалось загрузить статистику</p>';
  }
}

function prjFormatTimeHero(mins) {
  const m = Math.max(0, Number(mins) || 0);
  if (m < 60) return { val: String(m), unit: 'мин' };
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!r) return { val: String(h), unit: 'ч' };
  return { val: `${h}:${String(r).padStart(2, '0')}`, unit: 'ч' };
}

function prjRenderTimeCharts(data) {
  const box = $('prjTimeChartBody');
  if (!box) return;
  const members = data?.by_member || [];
  const weeks = data?.by_week || [];
  const total = Number(data?.total_minutes || 0);
  if (!total) {
    box.innerHTML = `
      <div class="prj-time-empty-state">
        <div class="prj-time-empty-ico">⏱</div>
        <p class="prj-timelog-empty" style="margin:0">Пока нет записей времени</p>
        <p class="prj-timelog-empty" style="margin-top:6px;font-size:12px">Запустите таймер в задаче или добавьте часы вручную</p>
      </div>`;
    return;
  }
  const hero = prjFormatTimeHero(total);
  const maxMember = Math.max(...members.map(m => m.total_minutes), 1);
  const maxWeek = Math.max(...weeks.map(w => w.total_minutes), 1);
  const memberRows = members.map((m, i) => {
    const fn = m.first_name || '';
    const ln = m.last_name || '';
    const name = [fn, ln].filter(Boolean).join(' ') || 'Участник';
    const pct = Math.round((m.total_minutes / maxMember) * 100);
    const barPct = Math.max(4, pct);
    const init = prjInitials(fn, ln);
    return `<div class="prj-time-row" style="animation-delay:${i * 60}ms">
      <div class="prj-time-row-head">
        <div class="prj-time-av" ${prjAvatarAttrs(m.user_id, m.avatar, fn, ln)}>${esc(init)}</div>
        <span class="prj-time-name" title="${esc(name)}">${esc(name)}</span>
        <span class="prj-time-pct">${pct}%</span>
        <span class="prj-time-val">${tasksFormatMinutes(m.total_minutes)}</span>
      </div>
      <div class="prj-time-track">
        <div class="prj-time-fill prj-time-fill--member" style="width:${barPct}%;animation-delay:${120 + i * 80}ms"></div>
      </div>
    </div>`;
  }).join('');
  const weekRows = weeks.map((w, i) => {
    const dt = w.week_start ? new Date(String(w.week_start).slice(0, 10) + 'T12:00:00') : null;
    const label = dt ? dt.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) : '—';
    const pct = Math.round((w.total_minutes / maxWeek) * 100);
    const barPct = Math.max(4, pct);
    return `<div class="prj-time-row" style="animation-delay:${i * 60}ms">
      <div class="prj-time-row-head">
        <div class="prj-time-av prj-time-av--week">📅</div>
        <span class="prj-time-name">${esc(label)}</span>
        <span class="prj-time-pct">${pct}%</span>
        <span class="prj-time-val">${tasksFormatMinutes(w.total_minutes)}</span>
      </div>
      <div class="prj-time-track">
        <div class="prj-time-fill prj-time-fill--week" style="width:${barPct}%;animation-delay:${120 + i * 80}ms"></div>
      </div>
    </div>`;
  }).join('');
  const memberCount = members.length;
  const weekCount = weeks.length;
  box.innerHTML = `
    <div class="prj-time-dashboard">
      <div class="prj-time-hero">
        <div class="prj-time-hero-glow"></div>
        <div class="prj-time-hero-inner">
          <span class="prj-time-hero-kicker">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
            Затраченное время
          </span>
          <span class="prj-time-hero-value">${esc(hero.val)}<span class="prj-time-hero-unit">${esc(hero.unit)}</span></span>
          <span class="prj-time-hero-meta">${memberCount} ${memberCount === 1 ? 'участник' : memberCount < 5 ? 'участника' : 'участников'}${weekCount ? ` · ${weekCount} ${weekCount === 1 ? 'неделя' : weekCount < 5 ? 'недели' : 'недель'}` : ''}</span>
        </div>
      </div>
      <div class="prj-time-panels">
        <div class="prj-time-panel">
          <div class="prj-time-panel-head">
            <h4 class="prj-time-panel-title"><span class="prj-time-panel-dot"></span> По участникам</h4>
            <span class="prj-time-panel-count">${memberCount}</span>
          </div>
          <div class="prj-time-rows">${memberRows || '<p class="prj-timelog-empty">—</p>'}</div>
        </div>
        <div class="prj-time-panel">
          <div class="prj-time-panel-head">
            <h4 class="prj-time-panel-title"><span class="prj-time-panel-dot"></span> По неделям</h4>
            <span class="prj-time-panel-count">${weekCount}</span>
          </div>
          <div class="prj-time-rows">${weekRows || '<p class="prj-timelog-empty">Нет данных за последние недели</p>'}</div>
        </div>
      </div>
    </div>`;
  prjHydrateAvatars(box);
}

function prjParseActivityMeta(item) {
  if (item?.meta_json && typeof item.meta_json === 'object') return item.meta_json;
  try {
    const p = JSON.parse(item?.meta || '');
    return typeof p === 'object' ? p : { text: String(item?.meta || '') };
  } catch (_) {
    return { text: String(item?.meta || '') };
  }
}

function prjActivityIcon(type) {
  const map = {
    task_created: '✨', task_updated: '✏️', task_status_changed: '🔄', task_assigned: '👤',
    task_due_changed: '📅', task_commented: '💬', task_deleted: '🗑', time_logged: '⏱',
    milestone_updated: '🗺', milestone_due_changed: '📅', milestone_status_changed: '🔄',
    milestone_completed: '🏁', member_joined: '🤝', member_removed: '👋', role_changed: '🛡',
    joined: '🤝', left: '👋', post: '📝', task_done: '✅', milestone: '🏁', release: '🚀', role_changed: '🛡',
  };
  return map[type] || '📌';
}

function prjActivityDescription(item) {
  const meta = prjParseActivityMeta(item);
  const name = `${item.first_name || ''} ${item.last_name || ''}`.trim() || 'Участник';
  const title = meta.title ? `«${meta.title}»` : '';
  const st = (s) => esc(STA_LABELS[s] || s || '');
  switch (item.type) {
    case 'task_created': return `<strong>${esc(name)}</strong> создал(а) задачу ${esc(title)}`;
    case 'task_updated': return `<strong>${esc(name)}</strong> обновил(а) задачу ${esc(title)}`;
    case 'task_status_changed': return `<strong>${esc(name)}</strong> изменил(а) статус ${esc(title)} на ${st(meta.status)}`;
    case 'task_assigned': return `<strong>${esc(name)}</strong> назначил(а) исполнителя для ${esc(title)}`;
    case 'task_due_changed': return `<strong>${esc(name)}</strong> изменил(а) дедлайн ${esc(title)}${meta.due_date ? ` → ${esc(meta.due_date)}` : ''}`;
    case 'task_commented': return `<strong>${esc(name)}</strong> прокомментировал(а) ${esc(title)}`;
    case 'task_deleted': return `<strong>${esc(name)}</strong> удалил(а) задачу ${esc(title)}`;
    case 'time_logged': return `<strong>${esc(name)}</strong> залогировал(а) ${tasksFormatMinutes(meta.minutes)} на ${esc(title)}`;
    case 'milestone_completed': return `<strong>${esc(name)}</strong> завершил(а) веху ${esc(title)}`;
    case 'milestone_due_changed': return `<strong>${esc(name)}</strong> изменил(а) дату вехи ${esc(title)}`;
    case 'milestone_status_changed': return `<strong>${esc(name)}</strong> изменил(а) статус вехи ${esc(title)}`;
    case 'milestone_updated': return `<strong>${esc(name)}</strong> обновил(а) веху ${esc(title)}`;
    case 'member_joined':
    case 'joined': return `<strong>${esc(name)}</strong> присоединился(лась) к команде`;
    case 'member_removed': return `<strong>${esc(name)}</strong> удалил(а) участника из команды`;
    case 'role_changed': return `<strong>${esc(name)}</strong> изменил(а) роль участника`;
    default:
      if (meta.text) return `<strong>${esc(name)}</strong> ${esc(meta.text)}`;
      return `<strong>${esc(name)}</strong> — ${esc(item.type || 'действие')}`;
  }
}

async function prjLoadActivityFeed() {
  const p = prjState.currentProject;
  const feed = $('prjActivityFeed');
  if (!p || !feed) return;
  feed.innerHTML = '<div class="prj-loading" style="padding:16px">Загрузка...</div>';
  try {
    const d = await api(`/projects.php?action=activity&id=${p.id}&limit=40`);
    const items = d.activity || [];
    if (!items.length) {
      feed.innerHTML = '<p class="prj-timelog-empty" style="padding:16px">Пока нет событий</p>';
      return;
    }
    feed.innerHTML = items.map(item => {
      const init = prjInitials(item.first_name, item.last_name);
      return `
      <div class="prj-activity-log-item" data-entity-type="${esc(prjParseActivityMeta(item).entity_type || '')}" data-entity-id="${esc(String(prjParseActivityMeta(item).entity_id || ''))}">
        <div class="prj-activity-log-av" ${prjAvatarAttrs(item.user_id, item.avatar, item.first_name, item.last_name)}>${esc(init)}</div>
        <div class="prj-activity-log-body">
          <div class="prj-activity-log-text">${prjActivityDescription(item)}</div>
          <div class="prj-activity-log-time">${esc(item.time_ago || formatDate(item.created_at))}</div>
        </div>
      </div>`;
    }).join('');
    prjHydrateAvatars(feed);
    feed.querySelectorAll('.prj-activity-log-item').forEach(row => {
      row.addEventListener('click', () => {
        const type = row.dataset.entityType;
        const id = parseInt(row.dataset.entityId, 10);
        if (type === 'task' && id) {
          prjSwitchInnerTab('tasks');
          const task = tasksFindById(id);
          if (task) tasksOpenDetail(task);
        }
      });
    });
  } catch (e) {
    feed.innerHTML = `<p class="prj-timelog-empty" style="padding:16px;color:#dc2626">${esc(e.message)}</p>`;
  }
}

async function prjLoadRplan() {
  const p = prjState.currentProject;
  if (!p) return;
  if (!rplanState.scheduleStart) rplanState.scheduleStart = prjMondayISO(new Date());
  await Promise.all([prjLoadSchedule(), prjReloadResourcePlans()]);
  window.MF_EMOJI?.initAll?.($('prjTabRplan'));
}

function prjMondayISO(d) {
  const dt = new Date(d);
  const day = dt.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diff);
  dt.setHours(0, 0, 0, 0);
  return dt.toISOString().slice(0, 10);
}

function prjAddDaysISO(iso, days) {
  const dt = new Date(iso + 'T12:00:00');
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

function prjFormatWeekShort(iso) {
  const dt = new Date(iso + 'T12:00:00');
  return dt.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

function prjFormatScheduleRange(weeks) {
  if (!weeks?.length) return '';
  const end = prjAddDaysISO(weeks[weeks.length - 1], 6);
  const a = new Date(weeks[0] + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  const b = new Date(end + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
  return `${a} — ${b}`;
}

function prjUtilLevel(hours, capacity) {
  const cap = Number(capacity) || 40;
  const h = Number(hours) || 0;
  if (h <= 0) return 'empty';
  const pct = cap > 0 ? (h / cap) * 100 : 100;
  if (pct > 100) return 'high';
  if (pct >= 80) return 'mid';
  return 'low';
}

function prjUtilLabel(pct) {
  if (pct > 100) return 'Перегруз';
  if (pct >= 80) return 'Загружен';
  if (pct > 0) return 'Норма';
  return 'Свободен';
}

async function prjLoadSchedule() {
  const p = prjState.currentProject;
  const box = $('prjResourceSchedule');
  if (!p || !box) return;
  try {
    const start = rplanState.scheduleStart || prjMondayISO(new Date());
    const weeks = rplanState.weekCount || 6;
    const d = await api(`/project_resource_schedule.php?project_id=${p.id}&start=${start}&weeks=${weeks}`);
    rplanState.schedule = d;
    rplanState.scheduleStart = d.start || start;
    prjRenderSchedule();
  } catch (e) {
    box.innerHTML = `<p class="prj-rplan-empty" style="padding:16px;color:#dc2626">Не удалось загрузить расписание: ${esc(e.message)}</p>`;
  }
}

function prjRenderSchedule() {
  const box = $('prjResourceSchedule');
  const sch = rplanState.schedule;
  const p = prjState.currentProject;
  if (!box || !sch || !p) return;

  const { members = [], weeks = [], allocations = [], can_edit: canEdit } = sch;
  const allocMap = {};
  allocations.forEach(a => {
    allocMap[`${a.user_id}:${a.week_start}`] = a;
  });

  let totalHrs = 0;
  let totalCap = 0;
  members.forEach(m => {
    weeks.forEach(w => {
      const a = allocMap[`${m.user_id}:${w}`];
      totalHrs += a ? Number(a.hours) || 0 : 0;
      totalCap += Number(m.weekly_capacity) || 40;
    });
  });
  const teamUtil = totalCap > 0 ? Math.round((totalHrs / totalCap) * 100) : 0;

  let html = `
    <div class="prj-schedule-toolbar">
      <div class="prj-schedule-nav">
        <button type="button" class="ghost-button" id="prjSchPrev" title="Назад">←</button>
        <span class="prj-schedule-range">${esc(prjFormatScheduleRange(weeks))}</span>
        <button type="button" class="ghost-button" id="prjSchNext" title="Вперёд">→</button>
        <button type="button" class="ghost-button" id="prjSchToday">Сегодня</button>
      </div>
      <div style="font-size:13px;color:var(--text-muted,#6b7280)">
        Загрузка команды: <strong style="color:${teamUtil > 100 ? '#dc2626' : teamUtil >= 80 ? '#b45309' : '#047857'}">${teamUtil}%</strong>
      </div>
    </div>
    <div class="prj-schedule-legend">
      <span><i style="background:rgba(16,185,129,.35)"></i> &lt; 80%</span>
      <span><i style="background:rgba(245,158,11,.45)"></i> 80–100%</span>
      <span><i style="background:rgba(239,68,68,.35)"></i> &gt; 100%</span>
      ${canEdit ? '<span>Клик по ячейке — задать часы</span>' : ''}
    </div>`;

  if (!members.length) {
    html += `<p class="prj-rplan-empty">Добавьте участников во вкладке «Команда», чтобы планировать загрузку</p>`;
    box.innerHTML = html;
    return;
  }

  html += `<div class="prj-schedule-scroll"><table class="prj-schedule-grid"><thead><tr>
    <th class="prj-sch-sticky">Команда</th>
    <th class="prj-sch-cap">ч/нед</th>`;
  weeks.forEach(w => {
    html += `<th>${esc(prjFormatWeekShort(w))}</th>`;
  });
  html += `</tr></thead><tbody>`;

  members.forEach(m => {
    let rowHrs = 0;
    const cap = Number(m.weekly_capacity) || 40;
    const init = prjInitials(m.first_name, m.last_name);
    const spec = SPEC_LABELS[m.specialization_role] || m.specialization_role || '';
    html += `<tr>
      <td class="prj-sch-sticky">
        <div class="prj-sch-person">
          <div class="prj-sch-av" ${prjAvatarAttrs(m.user_id, m.avatar, m.first_name, m.last_name)}>${esc(init)}</div>
          <div style="min-width:0">
            <div class="prj-sch-name">${esc(m.first_name)} ${esc(m.last_name)}</div>
            <div class="prj-sch-role">${esc(spec)}</div>`;

    weeks.forEach(w => {
      rowHrs += allocMap[`${m.user_id}:${w}`] ? Number(allocMap[`${m.user_id}:${w}`].hours) || 0 : 0;
    });
    const rowUtil = weeks.length && cap > 0 ? Math.round((rowHrs / (cap * weeks.length)) * 100) : 0;
    const utilCls = rowUtil > 100 ? 'over' : rowUtil >= 80 ? 'warn' : 'ok';
    html += `<div class="prj-sch-util ${utilCls}">${rowUtil}% · ${prjUtilLabel(rowUtil)}</div></div></div></td>
      <td class="prj-sch-cap">`;
    if (canEdit) {
      html += `<input type="number" class="prj-sch-cap-input" min="0" max="168" step="1" value="${cap}" data-cap-user="${m.user_id}" title="Ёмкость ч/нед">`;
    } else {
      html += `<span style="font-weight:700">${cap}</span>`;
    }
    html += `</td>`;

    weeks.forEach(w => {
      const a = allocMap[`${m.user_id}:${w}`];
      const hrs = a ? Number(a.hours) || 0 : 0;
      const lvl = prjUtilLevel(hrs, cap);
      const editable = canEdit ? ' is-editable' : '';
      if (hrs > 0 || (a && a.label)) {
        html += `<td class="prj-sch-cell${editable}" data-sch-user="${m.user_id}" data-sch-week="${w}">
          <div class="prj-sch-block util-${lvl === 'empty' ? 'low' : lvl}">
            <span class="prj-sch-hrs">${hrs}ч</span>
            ${a?.label ? `<span class="prj-sch-lbl">${esc(a.label)}</span>` : ''}
          </div></td>`;
      } else {
        html += `<td class="prj-sch-cell${editable}" data-sch-user="${m.user_id}" data-sch-week="${w}">
          <div class="prj-sch-block empty">${canEdit ? '+' : ''}</div></td>`;
      }
    });
    html += `</tr>`;
  });

  html += `</tbody></table></div>`;
  box.innerHTML = html;
  prjHydrateAvatars(box);

  $('prjSchPrev')?.addEventListener('click', () => {
    rplanState.scheduleStart = prjAddDaysISO(rplanState.scheduleStart, -7);
    prjLoadSchedule();
  });
  $('prjSchNext')?.addEventListener('click', () => {
    rplanState.scheduleStart = prjAddDaysISO(rplanState.scheduleStart, 7);
    prjLoadSchedule();
  });
  $('prjSchToday')?.addEventListener('click', () => {
    rplanState.scheduleStart = prjMondayISO(new Date());
    prjLoadSchedule();
  });

  box.querySelectorAll('[data-sch-user]').forEach(cell => {
    if (!canEdit) return;
    cell.addEventListener('click', () => {
      const uid = parseInt(cell.dataset.schUser, 10);
      const week = cell.dataset.schWeek;
      const a = allocMap[`${uid}:${week}`];
      prjOpenAllocModal(uid, week, a, members.find(x => x.user_id === uid));
    });
  });

  box.querySelectorAll('[data-cap-user]').forEach(inp => {
    inp.addEventListener('change', async () => {
      const uid = parseInt(inp.dataset.capUser, 10);
      const cap = parseFloat(inp.value) || 0;
      try {
        await api('/project_resource_schedule.php', {
          method: 'POST',
          body: JSON.stringify({ action: 'set_capacity', project_id: p.id, user_id: uid, weekly_capacity: cap }),
        });
        await prjLoadSchedule();
      } catch (err) { alert(err.message); }
    });
  });
}

function prjOpenAllocModal(userId, weekStart, alloc, member) {
  rplanState.allocEdit = { userId, weekStart, allocId: alloc?.id || null };
  const name = member ? `${member.first_name} ${member.last_name}` : 'Участник';
  if ($('prjAllocModalTitle')) $('prjAllocModalTitle').textContent = 'План на неделю';
  if ($('prjAllocSub')) {
    $('prjAllocSub').textContent = `${name} · неделя с ${prjFormatWeekShort(weekStart)}`;
  }
  if ($('prjAllocHours')) $('prjAllocHours').value = alloc?.hours ?? '';
  if ($('prjAllocLabel')) $('prjAllocLabel').value = alloc?.label || '';
  prjShowModal('prjAllocBackdrop');
  setTimeout(() => $('prjAllocHours')?.focus(), 100);
}

async function prjSaveAlloc() {
  const p = prjState.currentProject;
  const ed = rplanState.allocEdit;
  if (!p || !ed) return;
  const hours = parseFloat($('prjAllocHours')?.value || '0') || 0;
  const label = hours > 0 ? ($('prjAllocLabel')?.value.trim() || p.title?.slice(0, 40) || 'Проект') : '';
  const btn = $('prjAllocSubmitBtn');
  btn.disabled = true;
  try {
    await api('/project_resource_schedule.php', {
      method: 'POST',
      body: JSON.stringify({
        action: 'upsert_allocation',
        project_id: p.id,
        user_id: ed.userId,
        week_start: ed.weekStart,
        hours,
        label,
      }),
    });
    prjHideModal('prjAllocBackdrop');
    await prjLoadSchedule();
  } catch (e) { alert(e.message); }
  finally { btn.disabled = false; }
}

var RPLAN_TOOLS = [
  { id: 'all', label: 'Все', icon: 'target' },
  { id: 'people', label: 'Команда', icon: 'people' },
  { id: 'budget', label: 'Бюджет', icon: 'coin' },
  { id: 'tools', label: 'Инструменты', icon: 'memo' },
  { id: 'training', label: 'Обучение', icon: 'grad' },
  { id: 'infrastructure', label: 'Инфра', icon: 'building' },
];
var RPLAN_CAT_LABEL = {
  people: 'Команда', budget: 'Бюджет', tools: 'Инструменты',
  training: 'Обучение', infrastructure: 'Инфра',
};
var RPLAN_UNIT_LABEL = { hrs: 'ч', kzt: '₸', usd: '$', pcs: 'шт', gb: 'GB', pct: '%' };
var RPLAN_STATUS_LABEL = { planned: 'План', partial: 'Частично', ready: 'Готово' };
var RPLAN_DEFAULTS = {
  people: { unit: 'hrs', title: 'Часы команды' },
  budget: { unit: 'kzt', title: 'Бюджет проекта' },
  tools: { unit: 'pcs', title: 'Инструмент' },
  training: { unit: 'hrs', title: 'Обучение команды' },
  infrastructure: { unit: 'pcs', title: 'Инфраструктура' },
};
var rplanState = { editingId: null, filter: 'all', scheduleStart: null, weekCount: 6, schedule: null, allocEdit: null };
var prjCreateTemplate = '';
var prjCreateCoverUrl = '';

function prjResetCoverFields() {
  prjCreateCoverUrl = '';
  if ($('prjCoverUrlInput')) $('prjCoverUrlInput').value = '';
  if ($('prjCoverInput')) $('prjCoverInput').value = '';
  if ($('prjCoverPreview')) $('prjCoverPreview').innerHTML = '';
  const hint = $('prjCoverFileName');
  if (hint) {
    hint.textContent = 'JPG, PNG или WebP · до 25 МБ';
    hint.classList.remove('is-success', 'is-error');
  }
  const pickBtn = $('prjCoverPickBtn');
  if (pickBtn) {
    pickBtn.disabled = false;
    pickBtn.classList.remove('is-loading');
    pickBtn.textContent = '📷 Выбрать фото';
  }
}

function prjRenderCoverPreview(url) {
  const preview = $('prjCoverPreview');
  if (!preview) return;
  if (!url) { preview.innerHTML = ''; return; }
  preview.innerHTML =
    `<img src="${esc(url)}" alt="Обложка проекта">` +
    `<button type="button" class="prj-cover-preview-remove" id="prjCoverRemoveBtn">Удалить фото</button>`;
  $('prjCoverRemoveBtn')?.addEventListener('click', () => prjResetCoverFields());
}

function prjSetCoverUrl(url) {
  prjCreateCoverUrl = url || '';
  if ($('prjCoverUrlInput')) $('prjCoverUrlInput').value = prjCreateCoverUrl;
  prjRenderCoverPreview(prjCreateCoverUrl);
}

function prjRenderDetailCover(p) {
  const el = $('prjDetailCover');
  if (!el) return;
  if (p?.cover_url) {
    el.style.backgroundImage = `url(${esc(p.cover_url)})`;
    el.classList.remove('is-hidden');
  } else {
    el.style.backgroundImage = '';
    el.classList.add('is-hidden');
  }
}

async function prjDeleteProject(p) {
  if (!p || p.my_role !== 'owner') return;
  const name = p.title || 'проект';
  if (!confirm(`Удалить «${name}»? Это действие нельзя отменить.`)) return;
  try {
    await api(`/projects.php?id=${encodeURIComponent(p.id)}`, { method: 'DELETE' });
    prjShowToast('✓ Проект удалён');
    prjState.currentProject = null;
    $('prjDetail')?.classList.add('is-hidden');
    prjSetFocusMode(false);
    $('prjMyPanel')?.classList.remove('is-hidden');
    prjState.tab = 'my';
    await prjLoadMy();
  } catch (e) {
    alert(e.message || 'Не удалось удалить проект');
  }
}

var PRJ_TEMPLATES = {
  startup: {
    category:'product', stage:'idea', tags:['startup','mvp'],
    looking_for:'Product Manager, Fullstack Developer, UI/UX Designer',
    description:'Стартап: опишите проблему, решение и целевую аудиторию.',
    my_specialization:'product_manager',
    hint:'Задачи MVP, роли команды и wiki Product Vision',
  },
  coursework: {
    category:'research', stage:'idea', tags:['курсовая','учёба'],
    looking_for:'Analyst, Backend Developer',
    description:'Курсовой проект: тема, цель, задачи и план работы.',
    my_specialization:'analyst',
    hint:'Литобзор, методология, структура работы в wiki',
  },
  hackathon: {
    category:'product', stage:'prototype', tags:['hackathon','demo'],
    looking_for:'Fullstack Developer, UI/UX Designer, Pitch speaker',
    description:'Хакатон: идея, прототип за 24–48 часов и демо.',
    my_specialization:'fullstack',
    hint:'Быстрые задачи, роли и demo script',
  },
  research: {
    category:'research', stage:'mvp', tags:['research','эксперимент'],
    looking_for:'Analyst, ML Engineer',
    description:'Исследовательский проект: гипотеза, данные, анализ, выводы.',
    my_specialization:'analyst',
    hint:'Гипотеза, сбор данных, wiki с датасетами',
  },
};

var PRJ_TEMPLATE_ICO = {
  startup:   ['emoji', 'rocket'],
  coursework:['icon',  'book'],
  hackathon: ['emoji', 'fire'],
  research:  ['icon',  'target'],
};

function prjRenderTemplateChipIcons() {
  if (!window.MF_EMOJI) return;
  document.querySelectorAll('.prj-template-chip[data-template]').forEach(chip => {
    const id = chip.dataset.template;
    if (!id) return;
    const cfg = PRJ_TEMPLATE_ICO[id];
    const icoEl = chip.querySelector('.prj-template-chip-ico');
    if (!cfg || !icoEl) return;
    const [kind, iconId] = cfg;
    icoEl.innerHTML = kind === 'emoji'
      ? MF_EMOJI.html(iconId, 24)
      : MF_EMOJI.icon(iconId, 24);
  });
}

function prjSelectTemplate(id) {
  prjCreateTemplate = id || '';
  document.querySelectorAll('.prj-template-chip').forEach(chip => {
    chip.classList.toggle('is-active', chip.dataset.template === prjCreateTemplate);
  });
  if (id && PRJ_TEMPLATES[id]) {
    prjApplyTemplate(id);
  } else if ($('prjTemplateHint')) {
    $('prjTemplateHint').textContent = 'Выберите шаблон — подставим категорию, задачи, роли и wiki-страницы';
  }
}

function prjApplyTemplate(id) {
  const t = PRJ_TEMPLATES[id];
  if (!t) return;
  if ($('prjCreateCategory')) $('prjCreateCategory').value = t.category;
  if ($('prjCreateStage'))    $('prjCreateStage').value    = t.stage;
  if ($('prjCreateTags'))     $('prjCreateTags').value     = (t.tags||[]).join(', ');
  if ($('prjCreateLooking'))  $('prjCreateLooking').value  = t.looking_for || '';
  if ($('prjCreateMySpec'))   $('prjCreateMySpec').value   = t.my_specialization || 'other';
  const desc = $('prjCreateDesc');
  if (desc && !desc.value.trim()) desc.value = t.description || '';
  if ($('prjTemplateHint')) $('prjTemplateHint').textContent = t.hint || '';
}

function prjResetCreateForm() {
  prjSelectTemplate('');
  prjRenderTemplateChipIcons();
  prjResetCoverFields();
  prjState.editProjectId = null;
  if ($('prjCreateModal')?.querySelector('h2')) $('prjCreateModal').querySelector('h2').textContent = 'Новый проект';
  $('prjCreateTemplates')?.classList.remove('is-hidden');
  $('prjCreateMySpecLabel')?.classList.remove('is-hidden');
  $('prjCreateMySpec')?.classList.remove('is-hidden');
  const btn = $('prjCreateSubmitBtn');
  if (btn) btn.textContent = 'Создать проект';
  ['prjCreateTitle','prjCreateDesc','prjCreateTags','prjCreateLooking'].forEach(id => { if ($(id)) $(id).value = ''; });
  if ($('prjCreateCategory')) $('prjCreateCategory').value = 'product';
  if ($('prjCreateStage'))    $('prjCreateStage').value    = 'idea';
  if ($('prjCreateMySpec'))   $('prjCreateMySpec').value   = 'product_manager';
}

function prjFormatPlanAmount(n, unit) {
  const v = Number(n) || 0;
  const u = RPLAN_UNIT_LABEL[unit] || unit;
  if (unit === 'kzt') return v.toLocaleString('ru-RU') + ' ' + u;
  if (unit === 'usd') return u + v.toLocaleString('en-US');
  return v + (u ? ' ' + u : '');
}

function prjPlanProgress(pl) {
  const planned = Number(pl.planned_amount) || 0;
  const allocated = Number(pl.allocated_amount) || 0;
  if (planned <= 0) return allocated > 0 ? 100 : 0;
  return Math.min(100, Math.round((allocated / planned) * 100));
}

function prjRenderResourcePlanning(p) {
  const card = $('prjResourcePlanning');
  if (!card) return;
  const canEdit = p.my_role === 'owner' || p.my_role === 'admin';
  const plans = p.resource_plans || [];
  const filter = rplanState.filter || 'all';
  const visible = filter === 'all' ? plans : plans.filter(pl => pl.category === filter);

  const peopleHrs = plans.filter(x => x.category === 'people').reduce((s, x) => s + (Number(x.planned_amount) || 0), 0);
  const budgetKzt = plans.filter(x => x.category === 'budget').reduce((s, x) => s + (Number(x.planned_amount) || 0), 0);
  const toolsCnt  = plans.filter(x => x.category === 'tools').length;
  const readyCnt  = plans.filter(x => x.status === 'ready').length;

  let html = `<p class="prj-card-section-title">${mfIco('target', 15)} Сводка</p>`;
  html += '<div class="prj-rplan-tools">' + RPLAN_TOOLS.map(t => {
    const active = filter === t.id ? ' is-active' : '';
    return `<button type="button" class="prj-rplan-tool${active}" data-rplan-filter="${t.id}">${mfIco(t.icon, 14)} ${esc(t.label)}</button>`;
  }).join('') + '</div>';

  html += `<div class="prj-rplan-summary">
    <div class="prj-rplan-stat"><span class="prj-rplan-stat-num">${peopleHrs || 0}ч</span><span class="prj-rplan-stat-lbl">Команда</span></div>
    <div class="prj-rplan-stat"><span class="prj-rplan-stat-num">${budgetKzt ? budgetKzt.toLocaleString('ru-RU') : 0}₸</span><span class="prj-rplan-stat-lbl">Бюджет</span></div>
    <div class="prj-rplan-stat"><span class="prj-rplan-stat-num">${toolsCnt}</span><span class="prj-rplan-stat-lbl">Инструменты</span></div>
    <div class="prj-rplan-stat"><span class="prj-rplan-stat-num">${readyCnt}/${plans.length || 0}</span><span class="prj-rplan-stat-lbl">Готово</span></div>
  </div>`;

  if (visible.length) {
    html += '<div class="prj-rplan-list">' + visible.map(pl => {
      const pct = prjPlanProgress(pl);
      const st = pl.status || 'planned';
      const admin = canEdit ? `<span class="prj-rplan-actions">
        <button type="button" class="prj-rplan-edit" data-plan-edit="${pl.id}" title="Изменить">${mfIco('edit', 14)}</button>
        <button type="button" class="prj-rplan-del" data-plan-del="${pl.id}" title="Удалить">${mfIco('trash', 14)}</button>
      </span>` : '';
      const due = pl.due_date ? ` · до ${esc(String(pl.due_date).slice(0, 10))}` : '';
      return `<div class="prj-rplan-item">
        <div class="prj-rplan-item-head">
          <div style="min-width:0;flex:1">
            <div class="prj-rplan-item-title">${esc(pl.title)}</div>
            <div class="prj-rplan-item-meta">${esc(RPLAN_CAT_LABEL[pl.category] || pl.category)} · ${esc(prjFormatPlanAmount(pl.allocated_amount, pl.unit))} / ${esc(prjFormatPlanAmount(pl.planned_amount, pl.unit))}${due}</div>
          </div>
          <span class="prj-rplan-status ${esc(st)}">${esc(RPLAN_STATUS_LABEL[st] || st)}</span>
          ${admin}
        </div>
        <div class="prj-rplan-bar"><div class="prj-rplan-bar-fill" style="width:${pct}%"></div></div>
      </div>`;
    }).join('') + '</div>';
  } else {
    html += `<p class="prj-rplan-empty">${canEdit ? 'Спланируйте команду, бюджет, инструменты и обучение' : 'План ресурсов не добавлен'}</p>`;
  }

  if (canEdit) {
    html += `<button type="button" class="ghost-button prj-rplan-add" id="prjPlanAddBtn">+ Добавить в план</button>`;
  }
  card.innerHTML = html;

  card.querySelectorAll('[data-rplan-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      rplanState.filter = btn.dataset.rplanFilter || 'all';
      prjRenderResourcePlanning(p);
    });
  });
  card.querySelector('#prjPlanAddBtn')?.addEventListener('click', () => {
    const cat = filter !== 'all' ? filter : 'tools';
    prjOpenPlanModal(null, cat);
  });
  card.querySelectorAll('[data-plan-edit]').forEach(btn => {
    btn.addEventListener('click', () => {
      const pl = plans.find(x => String(x.id) === btn.dataset.planEdit);
      if (pl) prjOpenPlanModal(pl);
    });
  });
  card.querySelectorAll('[data-plan-del]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Удалить из плана?')) return;
      try {
        await api('/project_resource_plans.php', { method:'POST', body: JSON.stringify({ action:'delete', id: parseInt(btn.dataset.planDel, 10) }) });
        await prjReloadResourcePlans();
      } catch (err) { alert(err.message); }
    });
  });
  window.MF_EMOJI?.attachIcons?.(card);
}

async function prjReloadResourcePlans() {
  const p = prjState.currentProject;
  if (!p) return;
  try {
    const d = await api(`/project_resource_plans.php?project_id=${p.id}`);
    p.resource_plans = d.plans || [];
    prjRenderResourcePlanning(p);
  } catch (e) { /* ignore */ }
}

function prjOpenPlanModal(plan, presetCategory) {
  rplanState.editingId = plan?.id || null;
  const cat = plan?.category || presetCategory || 'tools';
  const defs = RPLAN_DEFAULTS[cat] || RPLAN_DEFAULTS.tools;
  if ($('prjPlanModalTitle')) $('prjPlanModalTitle').textContent = plan ? 'Редактировать план' : 'Новый ресурс в плане';
  if ($('prjPlanCategory')) $('prjPlanCategory').value = cat;
  if ($('prjPlanTitle')) $('prjPlanTitle').value = plan?.title || (presetCategory && !plan ? defs.title : '');
  if ($('prjPlanPlanned')) $('prjPlanPlanned').value = plan?.planned_amount ?? '';
  if ($('prjPlanAllocated')) $('prjPlanAllocated').value = plan?.allocated_amount ?? '';
  if ($('prjPlanUnit')) $('prjPlanUnit').value = plan?.unit || defs.unit;
  if ($('prjPlanDue')) $('prjPlanDue').value = plan?.due_date ? String(plan.due_date).slice(0, 10) : '';
  if ($('prjPlanNotes')) $('prjPlanNotes').value = plan?.notes || '';
  prjShowModal('prjPlanBackdrop');
}

async function prjSavePlan() {
  const p = prjState.currentProject;
  if (!p) return;
  const title = $('prjPlanTitle')?.value.trim();
  if (!title) { alert('Введите название'); return; }
  const btn = $('prjPlanSubmitBtn');
  btn.disabled = true;
  try {
    const body = {
      action: 'create',
      project_id: p.id,
      category: $('prjPlanCategory')?.value || 'tools',
      title,
      planned_amount: parseFloat($('prjPlanPlanned')?.value || '0') || 0,
      allocated_amount: parseFloat($('prjPlanAllocated')?.value || '0') || 0,
      unit: $('prjPlanUnit')?.value || 'pcs',
      notes: $('prjPlanNotes')?.value.trim() || '',
      due_date: $('prjPlanDue')?.value || '',
    };
    if (rplanState.editingId) {
      body.action = 'update';
      body.id = rplanState.editingId;
      delete body.project_id;
    }
    await api('/project_resource_plans.php', { method:'POST', body: JSON.stringify(body) });
    prjHideModal('prjPlanBackdrop');
    await prjReloadResourcePlans();
  } catch (e) { alert(e.message); }
  finally { btn.disabled = false; }
}

async function prjExportReadme(projectId) {
  try {
    const d = await api(`/projects.php?action=export_readme&id=${projectId}`);
    const blob = new Blob([d.markdown || ''], { type: 'text/markdown;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = d.filename || 'readme.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(a.href);
    prjShowToast('✓ README скачан');
  } catch (e) { alert(e.message); }
}

function prjExportSlug(title) {
  const slug = String(title || 'project').toLowerCase().replace(/[^a-z0-9\u0400-\u04ff]+/gi, '-').replace(/^-+|-+$/g, '');
  return slug || 'project';
}

function prjCsvEscape(val) {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

async function prjFetchTasksForExport() {
  const p = prjState.currentProject;
  if (!p) throw new Error('Проект не выбран');
  if (prjState._loadedTasksFor === p.id && prjState.tasks && Object.keys(prjState.tasks).length) {
    return tasksGetAllFlat();
  }
  const d = await api(`/project_tasks.php?project_id=${p.id}`);
  tasksApplyKanbanColumns(d.kanban_columns);
  prjState.tasks = tasksMergeColumnsPayload(d.columns);
  prjState._loadedTasksFor = p.id;
  return tasksGetAllFlat();
}

function prjTaskAssigneeLabel(t) {
  const name = [t.assignee_first, t.assignee_last].filter(Boolean).join(' ').trim();
  return name || '—';
}

function prjTaskStatusLabel(status) {
  return STA_LABELS[status] || status || '—';
}

async function prjExportTasksCsv() {
  const p = prjState.currentProject;
  if (!p?.my_role) {
    prjShowToast('Экспорт доступен участникам проекта');
    return;
  }
  try {
    prjShowToast('Подготовка CSV…', 'info');
    const tasks = await prjFetchTasksForExport();
    const header = ['title', 'status', 'priority', 'assignee', 'due_date'];
    const rows = tasks.map(t => [
      prjCsvEscape(t.title),
      prjCsvEscape(prjTaskStatusLabel(t.status)),
      prjCsvEscape(PRI_LABELS[t.priority] || t.priority || ''),
      prjCsvEscape(prjTaskAssigneeLabel(t)),
      prjCsvEscape(t.due_date || ''),
    ].join(','));
    const csv = '\uFEFF' + header.join(',') + '\n' + rows.join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${prjExportSlug(p.title)}-tasks-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(a.href);
    prjShowToast(`CSV: ${tasks.length} задач`);
  } catch (e) {
    prjShowToast(e.message || 'Не удалось экспортировать CSV');
  }
}

function prjBuildExportReportHtml(p, tasks) {
  const all = tasks.slice();
  const done = all.filter(t => t.status === 'done');
  const open = all.filter(t => t.status !== 'done');
  const pct = all.length ? Math.round((done.length / all.length) * 100) : 0;
  const now = new Date().toLocaleString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const desc = p.description ? `<p class="prj-export-print-desc">${esc(p.description)}</p>` : '';
  const openRows = open.length
    ? open.map(t => `<tr>
        <td>${esc(t.title || '—')}</td>
        <td>${esc(prjTaskStatusLabel(t.status))}</td>
        <td>${esc(PRI_LABELS[t.priority] || t.priority || '—')}</td>
        <td>${esc(prjTaskAssigneeLabel(t))}</td>
        <td>${esc(t.due_date || '—')}</td>
      </tr>`).join('')
    : '<tr><td colspan="5">Нет открытых задач</td></tr>';
  const statusSummary = prjGetKanbanCols().map(col => {
    const cnt = all.filter(t => t.status === col.key).length;
    return cnt ? `<li>${esc(col.label)}: <strong>${cnt}</strong></li>` : '';
  }).filter(Boolean).join('') || '<li>—</li>';
  return `
    <h1>${esc(p.title || 'Проект')}</h1>
    <p class="prj-export-print-meta">${esc(CATEGORY_LABELS[p.category] || p.category || '')} · ${esc(STAGE_LABELS[p.stage] || p.stage || '')} · ${esc(now)}</p>
    ${desc}
    <div class="prj-export-print-stats">
      <div class="prj-export-print-stat"><strong>${pct}%</strong><span>Прогресс</span></div>
      <div class="prj-export-print-stat"><strong>${done.length}/${all.length}</strong><span>Задач выполнено</span></div>
      <div class="prj-export-print-stat"><strong>${open.length}</strong><span>Открытых задач</span></div>
      <div class="prj-export-print-stat"><strong>${p.member_count || '—'}</strong><span>Участников</span></div>
    </div>
    <h2>Открытые задачи</h2>
    <table>
      <thead><tr><th>Название</th><th>Статус</th><th>Приоритет</th><th>Исполнитель</th><th>Дедлайн</th></tr></thead>
      <tbody>${openRows}</tbody>
    </table>
    <h2>По статусам</h2>
    <ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.7">${statusSummary}</ul>
    <p class="prj-export-print-foot">Mendflow · ${esc(p.title || '')} · экспорт ${esc(now)}</p>`;
}

function prjHideExportReportModal() {
  prjHideModal('prjExportReportBackdrop');
  document.body.classList.remove('prj-export-printing');
}

function prjPrintExportReport() {
  const backdrop = $('prjExportReportBackdrop');
  if (!backdrop || backdrop.classList.contains('is-hidden')) return;
  document.body.classList.add('prj-export-printing');
  const cleanup = () => {
    document.body.classList.remove('prj-export-printing');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
}

function prjShowExportReportModal(p, tasks) {
  const body = $('prjExportReportBody');
  if (!body) return;
  body.innerHTML = prjBuildExportReportHtml(p, tasks);
  const titleEl = $('prjExportReportBackdrop')?.querySelector('.prj-modal-header h2');
  if (titleEl) titleEl.textContent = `Отчёт: ${p.title || 'Проект'}`;
  prjShowModal('prjExportReportBackdrop');
}

async function prjExportProjectReport() {
  const p = prjState.currentProject;
  if (!p?.my_role) {
    prjShowToast('Экспорт доступен участникам проекта');
    return;
  }
  try {
    prjShowToast('Подготовка отчёта…');
    const tasks = await prjFetchTasksForExport();
    prjShowExportReportModal(p, tasks);
  } catch (e) {
    prjShowToast(e.message || 'Не удалось подготовить отчёт');
  }
}

function prjUpdateExportAccess(p) {
  const show = !!(p?.my_role);
  document.querySelectorAll('.prj-export-bar').forEach(el => el.classList.toggle('is-hidden', !show));
}

async function prjLoadTeamPreview(projectId) {
  const card = $('prjTeamPreview');
  card.innerHTML = '<p class="prj-card-section-title">'+mfIco('people',15)+' Команда</p><div style="color:var(--text-muted,#9ca3af);font-size:13px">Загрузка...</div>';
  try {
    const d = await api(`/projects.php?action=members&id=${projectId}`);
    const members = (d.members||[]).slice(0,5);
    card.innerHTML = `<p class="prj-card-section-title">${mfIco('people',15)} Команда</p><div class="prj-team-mini">` +
      members.map(m=>{
        const init = prjInitials(m.first_name, m.last_name);
        return `<div class="prj-team-mini-item">
          <div class="prj-team-mini-av" ${prjAvatarAttrs(m.user_id, m.avatar, m.first_name, m.last_name)}>${esc(init)}</div>
          <div class="prj-team-mini-info">
            <div class="prj-team-mini-name">${esc(m.first_name)} ${esc(m.last_name)}</div>
            <div class="prj-team-mini-role">${esc(SPEC_LABELS[m.specialization_role]||m.specialization_role)} · ${esc(PERM_LABELS[m.permission_role]||m.permission_role)}</div>
          </div>
        </div>`;
      }).join('') + '</div>';
    prjHydrateAvatars(card);
  } catch(e) {}
}

/* ═══════════════════════════════════════════════════════════
   SPRINT 3 — Docs / Knowledge Base
═══════════════════════════════════════════════════════════ */

/* ── Docs state ────────────────────────────────────────────*/
var docsState = {
  docs:          [],
  currentDocId:  null,
  isDirty:       false,
  saveTimer:     null,
  isSaving:      false,
  canEdit:       false,
  slashMenuOpen: false,
  slashIdx:      0,
  searchMode:    false,
  searchTimer:   null,
  obsMode:       'live',
  wikiAcOpen:    false,
  wikiAcIdx:     0,
  switcherIdx:   0,
  graphOpen:     false,
  graphPos:      {},
  graphView:     { scale: 1, panX: 0, panY: 0 },
  graphSim:      null,
};

/* ── Slash commands ─────────────────────────────────────── */
var SLASH_COMMANDS = [
  { label: 'Заголовок 1',    icon: 'H1', cmd: 'h1'        },
  { label: 'Заголовок 2',    icon: 'H2', cmd: 'h2'        },
  { label: 'Заголовок 3',    icon: 'H3', cmd: 'h3'        },
  { label: 'Список',         icon: '≡',  cmd: 'ul'        },
  { label: 'Нумерованный',   icon: '1.', cmd: 'ol'        },
  { label: 'Цитата',         icon: '"',  cmd: 'quote'     },
  { label: 'Блок кода',      icon: '⌨',  cmd: 'codeblock' },
  { label: 'Разделитель',    icon: '—',  cmd: 'hr'        },
  { label: 'Wiki-ссылка',    icon: '[[', cmd: 'wikilink'  },
  { label: 'Жирный',         icon: 'B',  cmd: 'bold'      },
  { label: 'Курсив',         icon: 'I',  cmd: 'italic'    },
];

/* ── Load docs tab ──────────────────────────────────────── */
async function prjLoadDocs() {
  if (!prjState.currentProject) return;
  const p = prjState.currentProject;
  docsState.canEdit = p.my_role && p.my_role !== 'viewer';

  // Show/hide new + sub buttons
  $('prjDocsNewBtn')?.classList.toggle('is-hidden', !docsState.canEdit);
  $('prjDocsWikiBtn')?.classList.toggle('is-hidden', !docsState.canEdit);

  // Reset editor
  docsShowEmpty();
  docsState.currentDocId = null;
  docsState.isDirty      = false;

  docsState.obsMode = 'live';
  docsSetObsMode('live');

  // Load tree
  await docsLoadTree();
  window.MF_EMOJI?.initAll?.($('prjTabDocs'));
}

async function docsLoadTree() {
  const tree = $('prjDocsTree');
  tree.innerHTML = '<div class="prj-loading">Загрузка vault...</div>';
  try {
    const d = await api(`/project_docs.php?project_id=${prjState.currentProject.id}&vault=1`);
    docsState.docs = d.docs || [];
    docsRenderTree(docsState.docs);
  } catch(e) {
    tree.innerHTML = `<div class="obs-tree-empty">Ошибка: ${esc(e.message)}</div>`;
  }
}

function docsNormTitle(t) { return String(t || '').toLowerCase().trim(); }

function docsFindByTitle(title) {
  const n = docsNormTitle(title);
  return docsState.docs.find(d => docsNormTitle(d.title) === n);
}

function docsParseWikiLinks(text) {
  const links = [];
  const re = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;
  let m;
  while ((m = re.exec(text || ''))) {
    links.push({ target: m[1].trim(), alias: (m[2] || m[1]).trim() });
  }
  return links;
}

function docsParseTags(text) {
  const tags = new Set();
  const re = /(?:^|\s)#([a-zA-Z0-9_\u0400-\u04FF-]+)/g;
  let m;
  while ((m = re.exec(text || ''))) tags.add(m[1]);
  return [...tags];
}

function docsGetBacklinks(docId) {
  const doc = docsState.docs.find(d => String(d.id) === String(docId));
  if (!doc) return [];
  const title = docsNormTitle(doc.title);
  return docsState.docs.filter(other => {
    if (String(other.id) === String(docId)) return false;
    return docsParseWikiLinks(other.content || '').some(l => docsNormTitle(l.target) === title);
  });
}

function docsBuildBreadcrumb(docId) {
  const parts = [];
  let cur = docsState.docs.find(d => String(d.id) === String(docId));
  while (cur) {
    parts.unshift(cur.title || 'Без названия');
    cur = cur.parent_id ? docsState.docs.find(d => String(d.id) === String(cur.parent_id)) : null;
  }
  return parts.join(' / ');
}

function docsUpdateMetaBar() {
  const md = $('prjDocsTextarea')?.value || '';
  const words = md.trim() ? md.trim().split(/\s+/).length : 0;
  const links = docsParseWikiLinks(md).length;
  const wc = $('prjDocsWordCount');
  const lc = $('prjDocsLinkCount');
  if (wc) wc.textContent = words + ' слов';
  if (lc) lc.textContent = links + ' ссылок';
}

function docsUpdateLinksPanel() {
  const panel = $('prjDocsLinksPanel');
  const docId = docsState.currentDocId;
  if (!docId) { panel?.classList.add('is-hidden'); return; }
  panel?.classList.remove('is-hidden');

  const md = $('prjDocsTextarea')?.value || '';
  const outgoing = docsParseWikiLinks(md);
  const outEl = $('prjDocsOutgoing');
  if (outEl) {
    if (!outgoing.length) outEl.innerHTML = '<span class="obs-links-empty">Нет исходящих</span>';
    else outEl.innerHTML = outgoing.map(l => {
      const found = docsFindByTitle(l.target);
      if (found) return `<button type="button" class="obs-link-item" data-doc-id="${found.id}">${esc(l.alias)}</button>`;
      return `<button type="button" class="obs-link-item is-unresolved" data-wiki-title="${esc(l.target)}">${esc(l.alias)}</button>`;
    }).join('');
    outEl.querySelectorAll('[data-doc-id]').forEach(btn => btn.addEventListener('click', () => docsOpenDoc(btn.dataset.docId)));
    outEl.querySelectorAll('[data-wiki-title]').forEach(btn => btn.addEventListener('click', () => docsOpenOrCreateWiki(btn.dataset.wikiTitle)));
  }

  const backlinks = docsGetBacklinks(docId);
  const blEl = $('prjDocsBacklinks');
  if (blEl) {
    if (!backlinks.length) blEl.innerHTML = '<span class="obs-links-empty">Нет обратных</span>';
    else blEl.innerHTML = backlinks.map(d =>
      `<button type="button" class="obs-link-item" data-doc-id="${d.id}">${esc(d.title || 'Без названия')}</button>`
    ).join('');
    blEl.querySelectorAll('[data-doc-id]').forEach(btn => btn.addEventListener('click', () => docsOpenDoc(btn.dataset.docId)));
  }

  const tags = docsParseTags(md);
  const tagEl = $('prjDocsTags');
  if (tagEl) {
    if (!tags.length) tagEl.innerHTML = '<span class="obs-links-empty">—</span>';
    else tagEl.innerHTML = tags.map(t => `<span class="obs-tag" data-tag="${esc(t)}">#${esc(t)}</span>`).join('');
    tagEl.querySelectorAll('[data-tag]').forEach(el => el.addEventListener('click', () => {
      const si = $('prjDocsSearchInput');
      if (si) { si.value = '#' + el.dataset.tag; docsSearch('#' + el.dataset.tag); }
    }));
  }
}

async function docsOpenOrCreateWiki(title) {
  const found = docsFindByTitle(title);
  if (found) { await docsOpenDoc(found.id); return; }
  if (!docsState.canEdit) { prjShowToast('Заметка не найдена'); return; }
  try {
    const d = await api('/project_docs.php', {
      method: 'POST',
      body: JSON.stringify({ action:'create', project_id: prjState.currentProject.id, title, kind: 'wiki' })
    });
    docsState.docs.push({ ...d.doc, content: '' });
    docsRenderTree(docsState.docs);
    await docsOpenDoc(d.doc.id);
  } catch(e) { prjShowToast(e.message); }
}

function docsBindPreviewLinks(container) {
  if (!container) return;
  container.querySelectorAll('.obs-wiki-link[data-doc-id]').forEach(a => {
    a.addEventListener('click', e => { e.preventDefault(); docsOpenDoc(a.dataset.docId); });
  });
  container.querySelectorAll('.obs-wiki-link[data-wiki-title]').forEach(a => {
    a.addEventListener('click', e => { e.preventDefault(); docsOpenOrCreateWiki(a.dataset.wikiTitle); });
  });
  container.querySelectorAll('.obs-tag[data-tag]').forEach(el => {
    el.addEventListener('click', () => {
      const si = $('prjDocsSearchInput');
      if (si) { si.value = '#' + el.dataset.tag; docsSearch('#' + el.dataset.tag); }
    });
  });
}

/* ── Render sidebar tree ───────────────────────────────── */
function docsGetFilteredDocs() {
  return docsState.docs || [];
}

function docsRenderTree(docs) {
  const tree = $('prjDocsTree');
  tree.innerHTML = '';
  const filtered = docsGetFilteredDocs();
  if (!filtered.length) {
    tree.innerHTML = '<div class="obs-tree-empty">Vault пуст — создайте заметку</div>';
    return;
  }

  const idSet = new Set(filtered.map(d => String(d.id)));
  const roots    = filtered.filter(d => !d.parent_id || !idSet.has(String(d.parent_id)));
  const children = (parentId) => filtered.filter(d => String(d.parent_id) === String(parentId));

  const renderItem = (doc, level=0) => {
    const levelClass = level === 1 ? 'is-child' : level >= 2 ? 'is-grandchild' : '';
    const isActive   = String(doc.id) === String(docsState.currentDocId);
    const item = document.createElement('div');
    item.className   = `obs-tree-item ${levelClass} ${isActive ? 'is-active' : ''}`;
    item.dataset.docId = doc.id;
    item.innerHTML   = `
      <span class="obs-tree-icon">${mfIco('memo', 13)}</span>
      <span class="obs-tree-title">${esc(doc.title || 'Без названия')}</span>`;
    item.addEventListener('click', () => docsOpenDoc(doc.id));
    tree.appendChild(item);
    children(doc.id).forEach(child => renderItem(child, level + 1));
  };

  roots.forEach(doc => renderItem(doc));
}

/* ── Open / load a document ─────────────────────────────── */
async function docsOpenDoc(docId) {
  // Save current if dirty
  if (docsState.isDirty && docsState.currentDocId) {
    await docsSave(true);
  }

  // Mark active in tree
  document.querySelectorAll('.obs-tree-item').forEach(el => {
    el.classList.toggle('is-active', String(el.dataset.docId) === String(docId));
  });

  $('prjDocsSaveStatus').textContent = '';
  try {
    const d = await api(`/project_docs.php?project_id=${prjState.currentProject.id}&id=${docId}`);
    const doc = d.doc;
    docsState.currentDocId = docId;
    docsState.isDirty      = false;

    const idx = docsState.docs.findIndex(x => String(x.id) === String(docId));
    if (idx >= 0) docsState.docs[idx].content = doc.content || '';

    const titleEl    = $('prjDocsTitleInput');
    const textareaEl = $('prjDocsTextarea');
    if (titleEl)    titleEl.value    = doc.title    || '';
    if (textareaEl) textareaEl.value = doc.content  || '';

    $('prjDocsEmpty')?.classList.add('is-hidden');
    $('prjDocsEditor')?.classList.remove('is-hidden');
    $('prjDocsToolbar')?.classList.remove('is-hidden');
    $('prjDocsGraphWrap')?.classList.add('is-hidden');
    docsState.graphOpen = false;

    const bc = $('prjDocsBreadcrumb');
    if (bc) bc.textContent = docsBuildBreadcrumb(docId);

    const ro = !docsState.canEdit;
    if (titleEl)    titleEl.readOnly    = ro;
    if (textareaEl) textareaEl.readOnly = ro;
    $('prjDocsDeleteBtn')?.classList.toggle('is-hidden', !docsState.canEdit);
    $('prjDocsSubBtn')?.classList.toggle('is-hidden',    !docsState.canEdit);

    docsSetObsMode(docsState.obsMode || 'live');
    docsUpdateLinksPanel();
    docsUpdateMetaBar();

  } catch(e) {
    docsShowEmpty();
    prjShowToast(`Ошибка загрузки: ${e.message}`);
  }
}

/* ── Show empty state ───────────────────────────────────── */
function docsShowEmpty() {
  $('prjDocsEmpty')?.classList.remove('is-hidden');
  $('prjDocsEditor')?.classList.add('is-hidden');
  $('prjDocsToolbar')?.classList.add('is-hidden');
  $('prjDocsLinksPanel')?.classList.add('is-hidden');
  $('prjDocsGraphWrap')?.classList.add('is-hidden');
  $('prjDocsSaveStatus').textContent = '';
  docsState.graphOpen = false;
}

/* ── Save (autosave + manual) ──────────────────────────── */
function docsScheduleSave() {
  if (!docsState.canEdit || !docsState.currentDocId) return;
  window.RT?.presence.setEditing(`doc:${docsState.currentDocId}`);
  docsState.isDirty = true;
  $('prjDocsSaveStatus').textContent = 'Изменено';
  clearTimeout(docsState.saveTimer);
  docsState.saveTimer = setTimeout(() => docsSave(), 2000);
}

async function docsSave(silent=false) {
  if (!docsState.currentDocId || docsState.isSaving) return;
  const title   = $('prjDocsTitleInput')?.value   || 'Без названия';
  const content = $('prjDocsTextarea')?.value      || '';

  docsState.isSaving = true;
  if (!silent) $('prjDocsSaveStatus').textContent = '💾 Сохранение...';

  try {
    await api('/project_docs.php', {
      method: 'POST',
      body: JSON.stringify({ action:'save', id:docsState.currentDocId, title, content })
    });
    docsState.isDirty  = false;
    docsState.isSaving = false;
    if (!silent) $('prjDocsSaveStatus').textContent = '✓ Сохранено';
    setTimeout(() => { if ($('prjDocsSaveStatus')) $('prjDocsSaveStatus').textContent = ''; }, 2000);

    // Update tree title in-place
    const treeItem = document.querySelector(`.obs-tree-item[data-doc-id="${docsState.currentDocId}"] .obs-tree-title`);
    if (treeItem) treeItem.textContent = title;
    const docMeta = docsState.docs.find(d => String(d.id) === String(docsState.currentDocId));
    if (docMeta) { docMeta.title = title; docMeta.content = content; }

    const bc = $('prjDocsBreadcrumb');
    if (bc) bc.textContent = docsBuildBreadcrumb(docsState.currentDocId);
    docsUpdateLinksPanel();

  } catch(e) {
    docsState.isSaving = false;
    if (!silent) $('prjDocsSaveStatus').textContent = '✗ Ошибка';
  }
}

/* ── Create new document ────────────────────────────────── */
async function docsCreateDoc(parentId=null, kind='doc') {
  if (!docsState.canEdit) return;
  const p = prjState.currentProject;
  try {
    const d = await api('/project_docs.php', {
      method: 'POST',
      body: JSON.stringify({ action:'create', project_id:p.id, parent_id:parentId, title: kind === 'wiki' ? 'Wiki-страница' : 'Без названия', kind })
    });
    docsState.docs.push({ ...d.doc, content: d.doc.content || '' });
    docsRenderTree(docsState.docs);
    await docsOpenDoc(d.doc.id);
    setTimeout(() => { $('prjDocsTitleInput')?.select(); }, 50);
  } catch(e) { prjShowToast(e.message); }
}

/* ── Delete document ────────────────────────────────────── */
async function docsDeleteDoc() {
  if (!docsState.currentDocId) return;
  if (!confirm('Удалить страницу? Все подстраницы тоже будут удалены.')) return;
  try {
    await api(`/project_docs.php?id=${docsState.currentDocId}`, {method:'DELETE'});
    // Remove from local state (and children)
    const removeIds = docsGetSubtreeIds(docsState.currentDocId);
    docsState.docs = docsState.docs.filter(d => !removeIds.includes(String(d.id)));
    docsState.currentDocId = null;
    docsState.isDirty      = false;
    docsShowEmpty();
    docsRenderTree(docsState.docs);
  } catch(e) { prjShowToast(e.message); }
}

function docsGetSubtreeIds(rootId) {
  const ids = [String(rootId)];
  docsState.docs
    .filter(d => String(d.parent_id) === String(rootId))
    .forEach(child => ids.push(...docsGetSubtreeIds(child.id)));
  return ids;
}

/* ── Toolbar formatting ─────────────────────────────────── */
function docsApplyFormat(fmt) {
  const ta = $('prjDocsTextarea');
  if (!ta || !docsState.canEdit) return;

  const start   = ta.selectionStart;
  const end     = ta.selectionEnd;
  const sel     = ta.value.slice(start, end);
  const before  = ta.value.slice(0, start);
  const after   = ta.value.slice(end);
  const lineStart = before.lastIndexOf('\n') + 1;
  const lineText  = ta.value.slice(lineStart, end || ta.value.length);

  let insert = '';
  let cursorOffset = 0;

  const MAP = {
    bold:      { wrap: '**', both: true },
    italic:    { wrap: '_',  both: true },
    h1:        { prefix: '# ',    line: true },
    h2:        { prefix: '## ',   line: true },
    h3:        { prefix: '### ',  line: true },
    ul:        { prefix: '- ',    line: true },
    ol:        { prefix: '1. ',   line: true },
    quote:     { prefix: '> ',    line: true },
    hr:        { block: '\n---\n' },
    link:      { template: '[текст](url)', cursor: 1 },
    wikilink:  { template: '[[Название заметки]]', cursor: 2 },
    code:      { wrap: '`', both: true },
    codeblock: { block: '\n```\n' + (sel||'код') + '\n```\n', cursor: 5 },
  };

  const rule = MAP[fmt];
  if (!rule) return;

  if (rule.both) {
    insert = rule.wrap + (sel || 'текст') + rule.wrap;
    cursorOffset = sel ? insert.length : rule.wrap.length;
  } else if (rule.line) {
    // Replace the current line prefix
    const newLine = rule.prefix + (sel || lineText.replace(/^[#>\-\d\.\s]+/, '') || 'текст');
    ta.value = ta.value.slice(0, lineStart) + newLine + ta.value.slice(lineStart + lineText.length);
    ta.selectionStart = ta.selectionEnd = lineStart + newLine.length;
    docsScheduleSave();
    ta.focus();
    return;
  } else if (rule.block) {
    insert = rule.block;
    cursorOffset = rule.cursor || insert.length;
  } else if (rule.template) {
    insert = rule.template;
    cursorOffset = rule.cursor || 0;
  }

  ta.value = before + insert + after;
  ta.selectionStart = ta.selectionEnd = start + (cursorOffset || insert.length);
  docsScheduleSave();
  ta.focus();
}

/* ── Slash command menu ─────────────────────────────────── */
function docsShowSlashMenu(ta, cursorPos) {
  docsHideSlashMenu();
  docsState.slashMenuOpen = true;
  docsState.slashIdx      = 0;

  const menu = document.createElement('div');
  menu.id        = 'prjSlashMenu';
  menu.className = 'prj-slash-hint';

  SLASH_COMMANDS.forEach((cmd, i) => {
    const item = document.createElement('div');
    item.className    = `prj-slash-item ${i === 0 ? 'focused' : ''}`;
    item.dataset.cmdIdx = i;
    item.innerHTML    = `<span class="prj-slash-item-icon">${cmd.icon}</span>${esc(cmd.label)}`;
    item.addEventListener('mousedown', e => {
      e.preventDefault();
      docsApplySlashCmd(cmd.cmd, ta);
    });
    menu.appendChild(item);
  });

  // Position near cursor — use textarea bounding box as fallback
  const rect = ta.getBoundingClientRect();
  menu.style.position = 'fixed';
  menu.style.left     = rect.left + 'px';
  menu.style.top      = (rect.bottom - 180) + 'px';
  document.body.appendChild(menu);
}

function docsHideSlashMenu() {
  document.getElementById('prjSlashMenu')?.remove();
  docsState.slashMenuOpen = false;
}

function docsNavigateSlash(dir) {
  const items = document.querySelectorAll('#prjSlashMenu .prj-slash-item');
  if (!items.length) return;
  items[docsState.slashIdx]?.classList.remove('focused');
  docsState.slashIdx = (docsState.slashIdx + dir + items.length) % items.length;
  items[docsState.slashIdx]?.classList.add('focused');
}

function docsApplySlashCmd(cmd, ta) {
  docsHideSlashMenu();
  // Remove the "/" that triggered the menu
  const pos = ta.selectionStart;
  const before = ta.value.slice(0, pos);
  const slashPos = before.lastIndexOf('/');
  if (slashPos !== -1) {
    ta.value = ta.value.slice(0, slashPos) + ta.value.slice(pos);
    ta.selectionStart = ta.selectionEnd = slashPos;
  }
  docsApplyFormat(cmd);
}

/* ── Markdown → HTML renderer ──────────────────────────── */
function docsMdToHtml(md) {
  if (!md) return '<p style="color:#666">Нет содержимого</p>';
  let src = md;
  // Wiki links [[target|alias]]
  src = src.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, alias) => {
    const display = esc(alias || target);
    const found = docsFindByTitle(target.trim());
    if (found) return `<a href="#" class="obs-wiki-link is-resolved" data-doc-id="${found.id}">${display}</a>`;
    return `<a href="#" class="obs-wiki-link is-unresolved" data-wiki-title="${esc(target.trim())}">${display}</a>`;
  });
  // Tags
  src = src.replace(/(?:^|\s)(#[a-zA-Z0-9_\u0400-\u04FF-]+)/g, (m, tag) => {
    const name = tag.slice(1);
    return m.startsWith(' ') ? ` <span class="obs-tag" data-tag="${esc(name)}">${esc(tag)}</span>` : `<span class="obs-tag" data-tag="${esc(name)}">${esc(tag)}</span>`;
  });
  let html = src
    .replace(/```([\s\S]*?)```/gm, (_, c) =>
      `<pre><code>${c.replace(/</g,'&lt;').replace(/>/g,'&gt;')}</code></pre>`)
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm,  '<h2>$1</h2>')
    .replace(/^# (.+)$/gm,   '<h1>$1</h1>')
    .replace(/^> (.+)$/gm, '<blockquote>$1</blockquote>')
    .replace(/^---$/gm, '<hr>')
    .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*(.+?)\*\*/g,     '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g,         '<em>$1</em>')
    .replace(/_(.+?)_/g,           '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" class="obs-ext-link" target="_blank" rel="noopener">$1</a>')
    .replace(/^- (.+)$/gm, '<li>$1</li>')
    .replace(/(<li>.*<\/li>\n?)+/g, s => `<ul>${s}</ul>`)
    .replace(/^\d+\. (.+)$/gm, '<li>$1</li>')
    .split('\n')
    .map(line => {
      const trimmed = line.trim();
      if (!trimmed) return '';
      if (/^<(h[1-6]|ul|ol|li|pre|blockquote|hr|div|span|a)/.test(trimmed)) return trimmed;
      return `<p>${trimmed}</p>`;
    })
    .join('\n');
  return html;
}

function docsRenderPreview() {
  const md  = $('prjDocsTextarea')?.value || '';
  const pre = $('prjDocsPreview');
  if (!pre) return;
  pre.innerHTML = docsMdToHtml(md);
  docsBindPreviewLinks(pre);
}

function docsSetObsMode(mode) {
  docsState.obsMode = mode;
  const panes = $('prjDocsPanes');
  if (panes) panes.dataset.mode = mode;
  document.querySelectorAll('.obs-mode-btn').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.obsMode === mode);
  });
  if (mode === 'live' || mode === 'reading') docsRenderPreview();
}

/* ── Docs search ────────────────────────────────────────── */
async function docsSearch(q) {
  const tree = $('prjDocsTree');
  tree.innerHTML = '<div class="prj-loading" style="padding:12px 0;font-size:13px">Поиск...</div>';
  try {
    const d = await api(`/project_docs.php?project_id=${prjState.currentProject.id}&q=${encodeURIComponent(q)}`);
    const results = d.results || [];
    tree.innerHTML = '';
    if (!results.length) {
      tree.innerHTML = '<div class="obs-tree-empty">Ничего не найдено</div>';
      return;
    }
    results.forEach(r => {
      const item = document.createElement('div');
      item.className = 'prj-docs-search-result';
      const titleHl = esc(r.title).replace(new RegExp(esc(q),'gi'), m=>`<mark>${m}</mark>`);
      item.innerHTML = `<div style="font-weight:700;font-size:13px">${titleHl}</div>
        <div style="font-size:11px;color:var(--text-muted,#9ca3af)">${esc(r.time_ago)}</div>`;
      item.addEventListener('click', () => docsOpenDoc(r.id));
      tree.appendChild(item);
    });
  } catch(e) { tree.innerHTML = '<div class="obs-tree-empty">Ошибка поиска</div>'; }
}

function docsStopGraphSim() {
  const sim = docsState.graphSim;
  if (sim?.animId) cancelAnimationFrame(sim.animId);
  if (sim?.canvas && sim._wheelHandler) {
    sim.canvas.removeEventListener('wheel', sim._wheelHandler);
  }
  if (sim?.wrap && sim._wrapWheelHandler) {
    sim.wrap.removeEventListener('wheel', sim._wrapWheelHandler);
  }
  docsState.graphSim = null;
}

function docsBuildGraphEdges(docs, nodeMap) {
  const edges = [];
  const seen = new Set();
  const addEdge = (from, to, type) => {
    if (!from || !to || from === to) return;
    if (!nodeMap[from] || !nodeMap[to]) return;
    const key = from + '->' + to + ':' + type;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ from, to, type });
  };
  docs.forEach(d => {
    const fromId = String(d.id);
    if (d.parent_id) addEdge(String(d.parent_id), fromId, 'tree');
    const text = d.content || '';
    docsParseWikiLinks(text).forEach(l => {
      const target = docsFindByTitle(l.target);
      if (target) addEdge(fromId, String(target.id), 'wiki');
    });
    // markdown links to other vault notes by title in url fragment
    const mdRe = /\[([^\]]+)\]\(([^)]+)\)/g;
    let mm;
    while ((mm = mdRe.exec(text))) {
      const target = docsFindByTitle(mm[1].trim());
      if (target) addEdge(fromId, String(target.id), 'wiki');
    }
  });
  return edges;
}

function docsGraphScreenToWorld(sim, sx, sy) {
  return { x: (sx - sim.panX) / sim.scale, y: (sy - sim.panY) / sim.scale };
}

function docsGraphUpdateZoomLabel(sim) {
  const lbl = $('prjDocsGraphZoomLbl');
  if (lbl) lbl.textContent = Math.round(sim.scale * 100) + '%';
}

function docsGraphZoomAt(sim, factor, sx, sy) {
  const newScale = Math.min(3, Math.max(0.15, sim.scale * factor));
  const wx = (sx - sim.panX) / sim.scale;
  const wy = (sy - sim.panY) / sim.scale;
  sim.scale = newScale;
  sim.panX = sx - wx * newScale;
  sim.panY = sy - wy * newScale;
  docsState.graphView = { scale: sim.scale, panX: sim.panX, panY: sim.panY };
  docsGraphUpdateZoomLabel(sim);
  docsGraphDrawFrame(sim);
}

function docsGraphResetView(sim) {
  sim.scale = 1;
  sim.panX = 0;
  sim.panY = 0;
  docsState.graphView = { scale: 1, panX: 0, panY: 0 };
  docsGraphUpdateZoomLabel(sim);
  docsGraphDrawFrame(sim);
}

function docsGraphHitTest(sim, sx, sy, screenRadius) {
  const w = docsGraphScreenToWorld(sim, sx, sy);
  const r = screenRadius / sim.scale;
  let best = null, bestD = r;
  sim.nodes.forEach(n => {
    const d = Math.hypot(n.x - w.x, n.y - w.y);
    if (d < bestD) { bestD = d; best = n; }
  });
  return best;
}

function docsGraphDrawFrame(sim) {
  const { ctx, nodes, edges, W, H, dpr } = sim;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.translate(sim.panX, sim.panY);
  ctx.scale(sim.scale, sim.scale);

  edges.forEach(e => {
    const a = sim.nodeMap[e.from], b = sim.nodeMap[e.to];
    if (!a || !b) return;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    if (e.type === 'wiki') {
      ctx.strokeStyle = 'rgba(124,58,237,.55)';
      ctx.lineWidth = 2 / sim.scale;
    } else {
      ctx.strokeStyle = 'rgba(148,163,184,.35)';
      ctx.lineWidth = 1 / sim.scale;
      ctx.setLineDash([4 / sim.scale, 4 / sim.scale]);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  });

  nodes.forEach(n => {
    const active = String(n.id) === String(docsState.currentDocId);
    const r = active ? 11 : 8;
    ctx.beginPath();
    ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
    ctx.fillStyle = active ? '#7c3aed' : (sim.dragId === n.id ? '#6366f1' : '#555');
    ctx.fill();
    if (active) {
      ctx.strokeStyle = '#a78bfa';
      ctx.lineWidth = 2 / sim.scale;
      ctx.stroke();
    }
    ctx.fillStyle = '#ccc';
    ctx.font = `${11 / sim.scale}px system-ui,sans-serif`;
    const label = n.title.length > 20 ? n.title.slice(0, 18) + '…' : n.title;
    ctx.fillText(label, n.x + r + 4 / sim.scale, n.y + 4 / sim.scale);
  });

  ctx.restore();
}

function docsGraphTick(sim) {
  if (sim.dragId || sim.panDrag) {
    docsGraphDrawFrame(sim);
    sim.animId = requestAnimationFrame(() => docsGraphTick(sim));
    return;
  }
  const cx = sim.W / 2, cy = sim.H / 2;
  const repulse = 4200;
  const attract = 0.004;
  const treeAttract = 0.008;
  const damp = 0.88;

  sim.nodes.forEach(n => {
    if (sim.dragId === n.id) return;
    n.vx = (n.vx || 0) * damp;
    n.vy = (n.vy || 0) * damp;
    n.vx += (cx - n.x) * 0.0008;
    n.vy += (cy - n.y) * 0.0008;
  });

  for (let i = 0; i < sim.nodes.length; i++) {
    for (let j = i + 1; j < sim.nodes.length; j++) {
      const a = sim.nodes[i], b = sim.nodes[j];
      let dx = b.x - a.x, dy = b.y - a.y;
      let dist = Math.hypot(dx, dy) || 0.01;
      const force = repulse / (dist * dist);
      dx = (dx / dist) * force;
      dy = (dy / dist) * force;
      if (sim.dragId !== a.id) { a.vx -= dx; a.vy -= dy; }
      if (sim.dragId !== b.id) { b.vx += dx; b.vy += dy; }
    }
  }

  sim.edges.forEach(e => {
    const a = sim.nodeMap[e.from], b = sim.nodeMap[e.to];
    if (!a || !b) return;
    const k = e.type === 'tree' ? treeAttract : attract;
    const dx = b.x - a.x, dy = b.y - a.y;
    if (sim.dragId !== a.id) { a.vx += dx * k; a.vy += dy * k; }
    if (sim.dragId !== b.id) { b.vx -= dx * k; b.vy -= dy * k; }
  });

  sim.nodes.forEach(n => {
    if (sim.dragId === n.id) return;
    n.x += n.vx || 0;
    n.y += n.vy || 0;
    docsState.graphPos[n.id] = { x: n.x, y: n.y };
  });

  docsGraphDrawFrame(sim);
  sim.animId = requestAnimationFrame(() => docsGraphTick(sim));
}

function docsBindGraphEvents(sim) {
  const canvas = sim.canvas;
  const wrap = sim.wrap;
  let moved = false;
  let downX = 0, downY = 0;
  let lastPanX = 0, lastPanY = 0;

  const pos = (ev) => {
    const r = canvas.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  };

  const onWheel = (ev) => {
    if (!docsState.graphOpen) return;
    ev.preventDefault();
    ev.stopPropagation();
    const { x, y } = pos(ev);
    const dy = ev.deltaY || (ev.deltaMode === 1 ? ev.deltaY * 16 : 0);
    const factor = Math.exp(-dy * 0.0015);
    docsGraphZoomAt(sim, factor, x, y);
  };
  sim._wheelHandler = onWheel;
  canvas.addEventListener('wheel', onWheel, { passive: false });
  if (wrap) {
    sim._wrapWheelHandler = onWheel;
    wrap.addEventListener('wheel', onWheel, { passive: false });
  }

  canvas.onmousedown = (ev) => {
    if (ev.button === 1) {
      sim.panDrag = true;
      lastPanX = ev.clientX; lastPanY = ev.clientY;
      canvas.classList.add('is-panning');
      ev.preventDefault();
      return;
    }
    const { x, y } = pos(ev);
    downX = x; downY = y; moved = false;
    const hit = docsGraphHitTest(sim, x, y, 18);
    if (hit) {
      sim.dragId = hit.id;
      const w = docsGraphScreenToWorld(sim, x, y);
      sim.dragOffset = { x: w.x - hit.x, y: w.y - hit.y };
      canvas.classList.add('is-dragging');
    } else {
      sim.panDrag = true;
      lastPanX = ev.clientX; lastPanY = ev.clientY;
      canvas.classList.add('is-panning');
    }
    ev.preventDefault();
  };

  canvas.onmousemove = (ev) => {
    if (sim.panDrag) {
      sim.panX += ev.clientX - lastPanX;
      sim.panY += ev.clientY - lastPanY;
      lastPanX = ev.clientX; lastPanY = ev.clientY;
      docsState.graphView = { scale: sim.scale, panX: sim.panX, panY: sim.panY };
      moved = true;
      return;
    }
    if (!sim.dragId) return;
    const { x, y } = pos(ev);
    if (Math.hypot(x - downX, y - downY) > 3) moved = true;
    const n = sim.nodeMap[sim.dragId];
    if (!n) return;
    const w = docsGraphScreenToWorld(sim, x, y);
    n.x = w.x - (sim.dragOffset?.x || 0);
    n.y = w.y - (sim.dragOffset?.y || 0);
    n.vx = 0; n.vy = 0;
    docsState.graphPos[n.id] = { x: n.x, y: n.y };
  };

  const endDrag = (ev) => {
    if (sim.panDrag) {
      sim.panDrag = false;
      canvas.classList.remove('is-panning');
      return;
    }
    if (sim.dragId && !moved && ev) {
      const { x, y } = pos(ev);
      const hit = docsGraphHitTest(sim, x, y, 18);
      if (hit) { docsCloseGraph(); docsOpenDoc(hit.id); }
    }
    sim.dragId = null;
    sim.dragOffset = null;
    canvas.classList.remove('is-dragging');
  };

  canvas.onmouseup = endDrag;
  canvas.onmouseleave = () => {
    sim.dragId = null;
    sim.panDrag = false;
    canvas.classList.remove('is-dragging', 'is-panning');
  };

  canvas.oncontextmenu = (ev) => ev.preventDefault();

  let pinchDist = 0, pinchScale = 1;
  canvas.ontouchstart = (ev) => {
    if (ev.touches.length === 2) {
      pinchDist = Math.hypot(ev.touches[0].clientX - ev.touches[1].clientX, ev.touches[0].clientY - ev.touches[1].clientY);
      pinchScale = sim.scale;
      sim.panDrag = false;
      sim.dragId = null;
      ev.preventDefault();
      return;
    }
    if (!ev.touches[0]) return;
    canvas.onmousedown({ clientX: ev.touches[0].clientX, clientY: ev.touches[0].clientY, button: 0, preventDefault: () => ev.preventDefault() });
  };
  canvas.ontouchmove = (ev) => {
    if (ev.touches.length === 2) {
      const dist = Math.hypot(ev.touches[0].clientX - ev.touches[1].clientX, ev.touches[0].clientY - ev.touches[1].clientY);
      const cx = (ev.touches[0].clientX + ev.touches[1].clientX) / 2;
      const cy = (ev.touches[0].clientY + ev.touches[1].clientY) / 2;
      const r = canvas.getBoundingClientRect();
      const sx = cx - r.left, sy = cy - r.top;
      const factor = dist / (pinchDist || dist);
      sim.scale = Math.min(3, Math.max(0.15, pinchScale * factor));
      const wx = (sx - sim.panX) / pinchScale;
      const wy = (sy - sim.panY) / pinchScale;
      sim.panX = sx - wx * sim.scale;
      sim.panY = sy - wy * sim.scale;
      docsState.graphView = { scale: sim.scale, panX: sim.panX, panY: sim.panY };
      docsGraphUpdateZoomLabel(sim);
      ev.preventDefault();
      return;
    }
    if (!ev.touches[0]) return;
    canvas.onmousemove({ clientX: ev.touches[0].clientX, clientY: ev.touches[0].clientY });
    ev.preventDefault();
  };
  canvas.ontouchend = (ev) => {
    if (ev.touches.length >= 2) return;
    const t = ev.changedTouches[0];
    if (t) endDrag({ clientX: t.clientX, clientY: t.clientY });
  };
}

async function docsRenderGraph() {
  const canvas = $('prjDocsGraphCanvas');
  const wrap = $('prjDocsGraphWrap');
  if (!canvas || !wrap) return;

  docsStopGraphSim();
  await docsLoadTree();

  wrap.classList.remove('is-hidden');
  wrap.closest('.obs-main')?.classList.add('is-graph-open');
  $('prjDocsEditor')?.classList.add('is-hidden');
  $('prjDocsEmpty')?.classList.add('is-hidden');
  docsState.graphOpen = true;

  const dpr = window.devicePixelRatio || 1;
  const rect = wrap.getBoundingClientRect();
  const W = rect.width, H = Math.max(rect.height - 40, 200);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const docs = docsState.docs || [];
  const nodes = docs.map((d, i) => {
    const id = String(d.id);
    const saved = docsState.graphPos[id];
    if (saved) return { id, title: d.title || 'Без названия', x: saved.x, y: saved.y, vx: 0, vy: 0 };
    const angle = (i / Math.max(docs.length, 1)) * Math.PI * 2;
    const r = Math.min(W, H) * 0.28;
    return { id, title: d.title || 'Без названия', x: W/2 + Math.cos(angle)*r, y: H/2 + Math.sin(angle)*r, vx: 0, vy: 0 };
  });
  const nodeMap = Object.fromEntries(nodes.map(n => [n.id, n]));
  const edges = docsBuildGraphEdges(docs, nodeMap);

  const gv = docsState.graphView || { scale: 1, panX: 0, panY: 0 };
  const sim = {
    canvas, wrap, ctx, dpr, W, H, nodes, edges, nodeMap,
    scale: gv.scale, panX: gv.panX, panY: gv.panY,
    dragId: null, dragOffset: null, panDrag: false, animId: null,
  };
  docsState.graphSim = sim;
  docsGraphUpdateZoomLabel(sim);
  docsBindGraphEvents(sim);
  docsGraphDrawFrame(sim);
  sim.animId = requestAnimationFrame(() => docsGraphTick(sim));
}

function docsCloseGraph() {
  docsStopGraphSim();
  $('prjDocsGraphWrap')?.classList.add('is-hidden');
  $('prjDocsGraphWrap')?.closest('.obs-main')?.classList.remove('is-graph-open');
  docsState.graphOpen = false;
  if (docsState.currentDocId) $('prjDocsEditor')?.classList.remove('is-hidden');
  else $('prjDocsEmpty')?.classList.remove('is-hidden');
}

function docsOpenSwitcher() {
  const bd = $('prjDocsSwitcher');
  const input = $('prjDocsSwitcherInput');
  if (!bd || !input) return;
  bd.classList.remove('is-hidden');
  input.value = '';
  docsState.switcherIdx = 0;
  docsRenderSwitcherList('');
  setTimeout(() => input.focus(), 30);
}

function docsCloseSwitcher() { $('prjDocsSwitcher')?.classList.add('is-hidden'); }

function docsRenderSwitcherList(q) {
  const list = $('prjDocsSwitcherList');
  if (!list) return;
  const norm = q.toLowerCase();
  const items = (docsState.docs || []).filter(d => !norm || (d.title || '').toLowerCase().includes(norm)).slice(0, 12);
  list.innerHTML = items.map((d, i) => {
    const title = esc(d.title || 'Без названия');
    const hl = norm ? title.replace(new RegExp('(' + esc(q).replace(/[.*+?^${}()|[\]\\]/g,'\\$&') + ')','gi'), '<mark>$1</mark>') : title;
    return `<div class="obs-switcher-item ${i === docsState.switcherIdx ? 'is-focused' : ''}" data-doc-id="${d.id}">${hl}</div>`;
  }).join('') || '<div class="obs-switcher-item" style="color:#666">Нет заметок</div>';
  list.querySelectorAll('[data-doc-id]').forEach(el => {
    el.addEventListener('click', () => { docsCloseSwitcher(); docsOpenDoc(el.dataset.docId); });
  });
}

function docsShowWikiAc(ta, query) {
  const ac = $('prjDocsWikiAc');
  if (!ac) return;
  const matches = (docsState.docs || []).filter(d => (d.title || '').toLowerCase().includes(query.toLowerCase())).slice(0, 8);
  if (!matches.length) { docsHideWikiAc(); return; }
  docsState.wikiAcOpen = true;
  docsState.wikiAcIdx = 0;
  ac.classList.remove('is-hidden');
  ac.innerHTML = matches.map((d, i) => `<div class="obs-wiki-ac-item ${i === 0 ? 'is-focused' : ''}" data-title="${esc(d.title)}">${esc(d.title)}</div>`).join('');
  const rect = ta.getBoundingClientRect();
  ac.style.left = rect.left + 'px';
  ac.style.top = (rect.bottom + 4) + 'px';
  ac.querySelectorAll('.obs-wiki-ac-item').forEach(el => {
    el.addEventListener('mousedown', e => { e.preventDefault(); docsInsertWikiLink(ta, el.dataset.title); });
  });
}

function docsHideWikiAc() { $('prjDocsWikiAc')?.classList.add('is-hidden'); docsState.wikiAcOpen = false; }

function docsInsertWikiLink(ta, title) {
  docsHideWikiAc();
  const val = ta.value, pos = ta.selectionStart;
  const start = val.slice(0, pos).lastIndexOf('[[');
  if (start < 0) return;
  ta.value = val.slice(0, start) + '[[' + title + ']]' + val.slice(pos);
  ta.selectionStart = ta.selectionEnd = start + title.length + 4;
  docsScheduleSave();
  if (docsState.obsMode === 'live') docsRenderPreview();
  docsUpdateLinksPanel();
  docsUpdateMetaBar();
  ta.focus();
}

function docsDetectWikiAc(ta) {
  const m = ta.value.slice(0, ta.selectionStart).match(/\[\[([^\]]*)$/);
  if (m) docsShowWikiAc(ta, m[1]); else docsHideWikiAc();
}

/* ── Attach all docs events ─────────────────────────────── */
function attachDocsEvents() {
  $('prjDocsNewBtn')?.addEventListener('click', () => docsCreateDoc(null, 'doc'));
  $('prjDocsWikiBtn')?.addEventListener('click', () => docsCreateDoc(null, 'wiki'));
  $('prjDocsGraphBtn')?.addEventListener('click', docsRenderGraph);
  $('prjDocsGraphClose')?.addEventListener('click', docsCloseGraph);
  $('prjDocsGraphZoomIn')?.addEventListener('click', () => {
    const sim = docsState.graphSim;
    if (sim) docsGraphZoomAt(sim, 1.2, sim.W / 2, sim.H / 2);
  });
  $('prjDocsGraphZoomOut')?.addEventListener('click', () => {
    const sim = docsState.graphSim;
    if (sim) docsGraphZoomAt(sim, 1 / 1.2, sim.W / 2, sim.H / 2);
  });
  $('prjDocsGraphZoomReset')?.addEventListener('click', () => {
    const sim = docsState.graphSim;
    if (sim) docsGraphResetView(sim);
  });
  document.querySelectorAll('.obs-mode-btn').forEach(btn => {
    btn.addEventListener('click', () => docsSetObsMode(btn.dataset.obsMode));
  });
  $('prjDocsSubBtn')?.addEventListener('click', () => {
    const parent = docsState.docs.find(d => String(d.id) === String(docsState.currentDocId));
    docsCreateDoc(docsState.currentDocId, parent?.kind || 'doc');
  });
  $('prjDocsDeleteBtn')?.addEventListener('click', docsDeleteDoc);
  $('prjDocsTitleInput')?.addEventListener('input', docsScheduleSave);

  const ta = $('prjDocsTextarea');
  if (ta) {
    ta.addEventListener('input', () => {
      docsScheduleSave();
      docsDetectWikiAc(ta);
      if (docsState.obsMode === 'live') docsRenderPreview();
      docsUpdateLinksPanel();
      docsUpdateMetaBar();
      const val = ta.value, pos = ta.selectionStart;
      const lineContent = val.slice(0, pos).slice(val.slice(0, pos).lastIndexOf('\n') + 1);
      if (lineContent === '/') docsShowSlashMenu(ta, pos);
      else if (docsState.slashMenuOpen && !lineContent.includes('/')) docsHideSlashMenu();
    });
    ta.addEventListener('keydown', e => {
      if (docsState.wikiAcOpen) {
        const items = document.querySelectorAll('#prjDocsWikiAc .obs-wiki-ac-item');
        if (e.key === 'ArrowDown') { e.preventDefault(); docsState.wikiAcIdx = (docsState.wikiAcIdx + 1) % items.length; items.forEach((it,i) => it.classList.toggle('is-focused', i === docsState.wikiAcIdx)); return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); docsState.wikiAcIdx = (docsState.wikiAcIdx - 1 + items.length) % items.length; items.forEach((it,i) => it.classList.toggle('is-focused', i === docsState.wikiAcIdx)); return; }
        if (e.key === 'Enter' && items[docsState.wikiAcIdx]) { e.preventDefault(); docsInsertWikiLink(ta, items[docsState.wikiAcIdx].dataset.title); return; }
        if (e.key === 'Escape') { docsHideWikiAc(); return; }
      }
      if (docsState.slashMenuOpen) {
        if (e.key === 'ArrowDown') { e.preventDefault(); docsNavigateSlash(1); return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); docsNavigateSlash(-1); return; }
        if (e.key === 'Enter') { e.preventDefault(); const cmd = SLASH_COMMANDS[docsState.slashIdx]; if (cmd) docsApplySlashCmd(cmd.cmd, ta); return; }
        if (e.key === 'Escape') { docsHideSlashMenu(); return; }
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'p') { e.preventDefault(); docsOpenSwitcher(); return; }
      if (e.ctrlKey || e.metaKey) {
        const fmtMap = { b:'bold', i:'italic', s:'save' };
        if (fmtMap[e.key]) { e.preventDefault(); if (e.key === 's') docsSave(); else docsApplyFormat(fmtMap[e.key]); }
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        const start = ta.selectionStart;
        ta.value = ta.value.slice(0, start) + '  ' + ta.value.slice(ta.selectionEnd);
        ta.selectionStart = ta.selectionEnd = start + 2;
        docsScheduleSave();
      }
    });
  }

  const switcherInput = $('prjDocsSwitcherInput');
  if (switcherInput) {
    switcherInput.addEventListener('input', () => { docsState.switcherIdx = 0; docsRenderSwitcherList(switcherInput.value.trim()); });
    switcherInput.addEventListener('keydown', e => {
      const items = document.querySelectorAll('#prjDocsSwitcherList .obs-switcher-item[data-doc-id]');
      if (e.key === 'ArrowDown') { e.preventDefault(); docsState.switcherIdx = Math.min(docsState.switcherIdx + 1, items.length - 1); items.forEach((it,i) => it.classList.toggle('is-focused', i === docsState.switcherIdx)); }
      if (e.key === 'ArrowUp') { e.preventDefault(); docsState.switcherIdx = Math.max(docsState.switcherIdx - 1, 0); items.forEach((it,i) => it.classList.toggle('is-focused', i === docsState.switcherIdx)); }
      if (e.key === 'Enter' && items[docsState.switcherIdx]) { e.preventDefault(); docsCloseSwitcher(); docsOpenDoc(items[docsState.switcherIdx].dataset.docId); }
      if (e.key === 'Escape') docsCloseSwitcher();
    });
  }
  $('prjDocsSwitcher')?.addEventListener('click', e => { if (e.target.id === 'prjDocsSwitcher') docsCloseSwitcher(); });

  const searchInput = $('prjDocsSearchInput');
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      clearTimeout(docsState.searchTimer);
      const q = searchInput.value.trim();
      if (!q) { docsState.searchMode = false; docsRenderTree(docsState.docs); return; }
      docsState.searchMode = true;
      docsState.searchTimer = setTimeout(() => docsSearch(q), 350);
    });
  }

  document.addEventListener('keydown', e => {
    if ($('prjTabDocs')?.classList.contains('is-hidden')) return;
    if ((e.ctrlKey || e.metaKey) && e.key === 'p') { e.preventDefault(); docsOpenSwitcher(); return; }
    if (docsState.graphOpen && docsState.graphSim) {
      const sim = docsState.graphSim;
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        docsGraphZoomAt(sim, 1.2, sim.W / 2, sim.H / 2);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        docsGraphZoomAt(sim, 1 / 1.2, sim.W / 2, sim.H / 2);
      } else if (e.key === '0') {
        e.preventDefault();
        docsGraphResetView(sim);
      }
    }
  });

  window.addEventListener('beforeunload', e => {
    if (docsState.isDirty) { e.preventDefault(); e.returnValue = ''; }
  });
}



