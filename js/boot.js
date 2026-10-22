/**
 * Mendflow — запуск init() после загрузки всех кусков
 * Классический script (не type=module): var и function общие для js/app.js,
 * auth.js, feed.js, chat.js, projects.js, profile.js, boot.js.
 * Порядок тегов в index.html менять нельзя.
 */

'use strict';

/* ═══ ИНИЦИАЛИЗАЦИЯ ═════════════════════════════════════════ */
function init() {
  applyTheme(localStorage.getItem('mendflow_theme')||'light');
  attachNavigation();
  attachAuthForms();
  attachPostModal();
  attachCommentsModal();
  attachProfileSettings();
  attachProfileViewAccount();
  mfInitProfileSelects();
  mfInitAutocomplete();
  attachGlobalSearch();
  attachModerationUi();
  attachConnectView();
  attachEventsView();
  attachMiscModals();
  attachScrollAndPolling();
  attachUniversityLogic();
  attachClubLogic(); // Attach new club logic
  attachRealChat();
  attachProjectsView();
  attachCareerEvents();
  attachCompanyView();
  $('postDetailBackBtn')?.addEventListener('click', () => {
    const target = postDetailReturnView && postDetailReturnView !== 'postDetailView'
      ? postDetailReturnView
      : 'workspaceView';
    showView(target);
  });
  window.MF_EMOJI?.attachAll();
  window.MF_EMOJI?.attachIcons?.();

  const profile = loadProfile(currentUser?.id);
  applyProfileToUI(profile);

  if(loadAuth()) {
    if (!isOrgAccount(currentUser)) delete currentUser.logo;
    resetLocalProfileMedia(currentUser);
    purgeStaleProfileAvatar();
    syncUserProfile(currentUser);
    attachAvatarUpload();
    const bootApp = async () => {
      applyProfileToUI(loadProfile(currentUser?.id));
      window.mfPerfMark?.('showApp-call');
      showApp();
      window.mfPerfMark?.('showApp-done');
      sendHeartbeat();

      if (currentToken) {
        try {
          await api('/friends.php?type=count');
        } catch (e) {
          if (e.status === 401) {
            currentToken = null;
            currentUser = null;
            localStorage.removeItem(TOKEN_KEY);
            localStorage.removeItem(USER_KEY);
            clearTokenCookie();
            showAuth('login');
            return;
          }
        }
      }

      Promise.all([
        refreshAccountBranding(),
        mfLoadBlockedIds(),
        mfCheckPlatformAdmin(),
        hydrateCurrentUserProfile(),
      ]).then(() => {
        applyProfileToUI(loadProfile(currentUser?.id));
        updateBadge();
        applyCoverToProfile(currentUser?.cover_image || loadProfile()?.cover_image);
      }).catch(() => {});

      setTimeout(prjLoadMy, 200);
      setTimeout(loadFriends, 350);
      setTimeout(() => {
        loadFriendRecommendations();
        loadProjectRecommendations();
      }, 450);
      setTimeout(() => mfHandleDeepLinks(), 120);
      if (currentUser?.id) {
        loadProfileBadges(currentUser.id, {
          compactId: 'clientProfileBadges',
          panelId: 'clientProfileBadgesPanel',
        });
      }
    };
    if (typeof window.mfEnsureApi === 'function') {
      window.mfEnsureApi().then(bootApp).catch(bootApp);
    } else {
      bootApp();
    }
  } else {
    const pendingSlug = typeof mfGetPendingProjectSlug === 'function' ? mfGetPendingProjectSlug() : null;
    if (pendingSlug) {
      mfRememberPendingProjectSlug(pendingSlug);
      showAuth('login');
      const bootInvite = () => {
        if (typeof window.mfEnsureApi === 'function') {
          window.mfEnsureApi().then(() => mfShowPublicProjectInvite()).catch(() => mfShowPublicProjectInvite());
        } else {
          mfShowPublicProjectInvite();
        }
      };
      setTimeout(bootInvite, 300);
    } else {
      showAuth('register');
    }
  }

  document.querySelectorAll('[data-profile-tab="friends"]').forEach(b=>b.addEventListener('click',()=>{ if(currentUser) loadFriends(); }));
  document.querySelectorAll('[data-profile-tab="posts"]').forEach(b=>b.addEventListener('click',()=>{ if(currentUser) loadProfilePosts(); }));
  document.querySelectorAll('[data-profile-tab="reposts"]').forEach(b=>b.addEventListener('click',()=>{ if(currentUser) loadProfileReposts(); }));
  document.querySelectorAll('[data-profile-tab="projects"]').forEach(b=>b.addEventListener('click',()=>{ if(currentUser) loadProfileProjects(); }));
  document.querySelectorAll('[data-profile-tab="subscriptions"]').forEach(b=>b.addEventListener('click',()=>{ if(currentUser) loadProfileSubscriptions(); }));
}
function renderPostInModal(postData, postEl) {
  if (!postEl || !postData) return;
  const name = postData.author_name
    || `${postData.first_name || ''} ${postData.last_name || ''}`.trim()
    || 'Автор';
  const init = (name[0] || '?').toUpperCase();
  const av = postData.avatar
    ? `<img src="${esc(postData.avatar)}" style="width:42px;height:42px;border-radius:50%;object-fit:cover;flex-shrink:0" alt="">`
    : `<div style="width:42px;height:42px;border-radius:50%;background:linear-gradient(135deg,#7c3aed,#a78bfa);display:flex;align-items:center;justify-content:center;color:#fff;font-size:16px;font-weight:700;flex-shrink:0">${esc(init)}</div>`;
  const mediaUrl = postData.image_url || postData.media_url || null;
  const isVideo = mediaUrl && /\.(mp4|webm|mov|ogg)(\?|$)/i.test(mediaUrl);
  const thumb = mediaUrl
    ? `<div style="margin-top:14px;border-radius:12px;overflow:hidden;background:#000">` +
        (isVideo
          ? `<video src="${esc(mediaUrl)}" style="width:100%;max-height:520px;object-fit:contain;display:block" controls playsinline></video>`
          : `<img src="${esc(mediaUrl)}" style="width:100%;height:auto;object-fit:contain;display:block;max-height:520px" alt="" loading="lazy">`)
      + `</div>`
    : '';
  const timeStr = postData.created_at ? formatDate(postData.created_at) : '';
  const text = postData.content || postData.text || '';
  const articleCard = (postData.article_id || postData.article?.id) ? mfArticleFeedCardHtml(postData) : '';
  const introText = articleCard ? 'Опубликовал новую статью' : text;
  postEl.classList.remove('is-hidden');
  postEl.innerHTML = `
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">
      ${av}
      <div>
        <div style="font-size:15px;font-weight:700;color:var(--text)">${esc(name)}</div>
        ${timeStr ? `<div style="font-size:12px;color:var(--text-muted);margin-top:2px">${esc(timeStr)}</div>` : ''}
      </div>
    </div>
    ${introText ? `<div style="font-size:15px;line-height:1.7;color:var(--text);white-space:pre-wrap;word-break:break-word;margin-bottom:${articleCard ? '12px' : '0'}">${mfText(introText)}</div>` : ''}
    ${articleCard}
    ${!articleCard ? thumb : ''}`;
  mfBindFeedArticleCard(postEl);
}

async function openComments(postId, preloaded, postType) {
  activePostId = postId;
  activeCommentsPostType = postType || preloaded?.post_type || 'user';
  const modal = $('commentsModal'), list = $('commentsModalList'), postEl = $('commentsModalPost');
  modal?.classList.remove('is-hidden');

  if (postEl) {
    if (preloaded) {
      renderPostInModal(preloaded, postEl);
    } else {
      postEl.classList.remove('is-hidden');
      postEl.innerHTML = '<p style="text-align:center;padding:8px;color:#6b7280;font-size:13px">Загрузка поста…</p>';
      api(`/posts.php?single=1&id=${postId}`)
        .then(d => { if (d.post) renderPostInModal(d.post, postEl); else postEl.classList.add('is-hidden'); })
        .catch(() => postEl.classList.add('is-hidden'));
    }
  }

  list.innerHTML = '<p style="text-align:center;padding:1rem;color:#6b7280">Загрузка…</p>';
  try {
    const pt = activeCommentsPostType === 'company' ? '&post_type=company' : '';
    const d = await api(`/comments.php?postId=${postId}${pt}`);
    list.innerHTML = '';
    if (!d.comments || d.comments.length === 0) {
      list.innerHTML = '<p style="text-align:center;padding:1rem;color:#6b7280;font-size:14px">Нет комментариев. Будь первым!</p>';
    } else {
      d.comments.forEach(c => list.appendChild(renderComment(c)));
    }
  } catch(err) {
    list.innerHTML = `<p style="color:#dc2626;text-align:center;padding:1rem">${esc(err.message)}</p>`;
  }
}
function formatDate(raw) {
  if (!raw) return '';
  const d = new Date(raw);
  if (isNaN(d)) return raw;
  const now = new Date();
  const diff = (now - d) / 1000; // seconds
  if (diff < 60)   return 'только что';
  if (diff < 3600) return `${Math.floor(diff/60)} мин назад`;
  if (diff < 86400) return `${Math.floor(diff/3600)} ч назад`;
  if (diff < 172800) return 'вчера';
  return d.toLocaleDateString('ru-RU', {day:'numeric', month:'long', year: d.getFullYear()!==now.getFullYear()?'numeric':undefined});
}

function renderComment(c) {
  const div = document.createElement('div');
  div.className = 'comment-item';
  div.dataset.commentId = c.id;

  const firstName = c.first_name || '?';
  const lastName  = c.last_name  || '?';
  const init = (firstName[0] + lastName[0]).toUpperCase();

  const gradients = [
    'linear-gradient(135deg,#7c3aed,#a78bfa)',
    'linear-gradient(135deg,#6366f1,#818cf8)',
    'linear-gradient(135deg,#0ea5e9,#38bdf8)',
    'linear-gradient(135deg,#10b981,#34d399)',
    'linear-gradient(135deg,#f59e0b,#fbbf24)',
    'linear-gradient(135deg,#ef4444,#f87171)',
  ];
  const grad = gradients[(parseInt(c.user_id)||0) % gradients.length];

  const isOwn = currentUser && String(c.user_id) === String(currentUser.id);
  const dateStr = formatDate(c.created_at) || c.time_ago || '';
  const commentAuthorName = `${firstName} ${lastName}`.trim();

  const avatarInner = c.avatar
    ? `<img src="${esc(c.avatar)}" alt="${esc(init)}" style="width:100%;height:100%;object-fit:cover;border-radius:11px;">`
    : esc(init);

  div.innerHTML = `
    <div style="
      display:flex;align-items:flex-start;gap:10px;
      padding:14px 16px;border-radius:14px;
      background:var(--surface-2,#f9fafb);
      border:1px solid var(--border,#f0f0f0);
      margin-bottom:8px;transition:box-shadow .15s;
    "
    onmouseover="this.style.boxShadow='0 2px 10px rgba(0,0,0,.06)'"
    onmouseout="this.style.boxShadow='none'"
    >
      <div class="comment-author-link" data-uid="${c.user_id}" style="
        width:36px;height:36px;border-radius:11px;flex-shrink:0;
        background:${grad};overflow:hidden;
        display:flex;align-items:center;justify-content:center;
        font-size:12px;font-weight:700;color:#fff;
        box-shadow:0 2px 6px rgba(124,58,237,.2);
        cursor:pointer;transition:opacity .15s;
      "
      onmouseover="this.style.opacity='.8'"
      onmouseout="this.style.opacity='1'"
      >${avatarInner}</div>

      <div style="flex:1;min-width:0;">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:5px;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong class="comment-author-link" data-uid="${c.user_id}" style="
              font-size:13px;font-weight:700;color:var(--text,#111827);
              cursor:pointer;transition:color .15s;
            "
            onmouseover="this.style.color='#7c3aed'"
            onmouseout="this.style.color='var(--text,#111827)'"
            >${esc(firstName)} ${esc(lastName)}</strong>
            <span style="font-size:11.5px;color:var(--text-muted,#9ca3af);" title="${esc(c.created_at||'')}">
              ${esc(dateStr)}
            </span>
          </div>
          ${isOwn ? `
            <button class="comment-del-btn" data-comment-id="${c.id}" type="button"
              style="
                width:24px;height:24px;border-radius:7px;border:none;
                background:transparent;cursor:pointer;flex-shrink:0;
                display:flex;align-items:center;justify-content:center;
                color:var(--text-muted,#9ca3af);font-size:11px;
                transition:background .15s,color .15s;
              "
              onmouseover="this.style.background='#fee2e2';this.style.color='#ef4444'"
              onmouseout="this.style.background='transparent';this.style.color='var(--text-muted,#9ca3af)'"
            >✕</button>` : (currentUser ? `<button class="mf-ctx-trigger" type="button" title="Ещё" style="width:24px;height:24px;font-size:14px">⋮</button>` : '')}
        </div>
        <p style="
          font-size:14px;line-height:1.6;
          color:var(--text,#1f2937);
          margin:0;white-space:pre-wrap;word-break:break-word;
        ">${mfText(c.content||c.text||'')}</p>
      </div>
    </div>`;

  div.querySelector('.comment-del-btn')?.addEventListener('click', () => deleteComment(c.id, div));
  mfBindModerationTrigger(div.querySelector('.mf-ctx-trigger'), !isOwn && currentUser ? [
    { label: 'Пожаловаться', action: () => mfOpenReportModal({ target_type: 'comment', target_id: +c.id, label: 'комментарий' }) },
    { label: 'Заблокировать пользователя', danger: true, action: () => mfBlockUser(+c.user_id, commentAuthorName) },
  ] : []);

  // Клик по имени / аватару → открыть профиль
  div.querySelectorAll('.comment-author-link').forEach(el => {
    el.addEventListener('click', () => {
      const uid = el.dataset.uid;
      if (!uid) return;
      // Если это собственный профиль — открыть clientProfileView
      if (currentUser && String(uid) === String(currentUser.id)) {
        showView('clientProfileView');
        applyProfileToUI(loadProfile());
        if (currentUser) {
          updateProfileActivity();
          loadFriends();
          loadProfilePosts();
          loadProfileBadges(currentUser.id, { compactId: 'clientProfileBadges', panelId: 'clientProfileBadgesPanel' });
        }
        return;
      }
      const ni = (window.networkItems || []).find(x => String(x.db_id) === String(uid));
      if (ni) { openUserProfile(ni); return; }
      openUserProfile({
        db_id: uid,
        title: [firstName, lastName].filter(Boolean).join(' '),
        avatar: c.avatar || null,
        subtitle: '',
        tags: [],
      });
    });
  });

  return div;
}

async function deleteComment(commentId, el) {
  if (!confirm('Удалить комментарий?')) return;
  try {
    const pt = activeCommentsPostType === 'company' ? '&post_type=company' : '';
    await api(`/comments.php?id=${commentId}${pt}`, {method:'DELETE'});
    el.remove();
    // decrement counter on the post card
    if (activePostId) {
      const cnt = document.querySelector(`[data-post-id="${activePostId}"] .cmt-count`);
      if (cnt) cnt.textContent = Math.max(0, parseInt(cnt.textContent||0) - 1);
      const targetPost = loadedFeedPosts.find((post) => String(post.id) === String(activePostId));
      if (targetPost) {
        targetPost.comments_count = Math.max(0, Number(targetPost.comments_count || 0) - 1);
        updateProfileActivity();
      }
    }
  } catch(err) { alert('Ошибка: ' + err.message); }
}
function attachCommentsModal() {
  const _hideComments = () => {
    $('commentsModal')?.classList.add('is-hidden');
    const pe = $('commentsModalPost');
    if (pe) { pe.classList.add('is-hidden'); pe.innerHTML = ''; }
  };
  $('closeCommentsButton')?.addEventListener('click',  _hideComments);
  $('closeCommentsBackdrop')?.addEventListener('click', _hideComments);
  $('commentsModalForm')?.addEventListener('submit', async e=>{
    e.preventDefault();
    const content=$('commentsModalInput')?.value.trim();
    if(!content||!activePostId) return;
    try {
      const d=await api('/comments.php',{method:'POST',body:JSON.stringify({postId:activePostId,content,post_type:activeCommentsPostType})});
      const comment = d.comment || {};
      if (!comment.created_at) comment.created_at = new Date().toISOString();
      if (!comment.user_id && currentUser) comment.user_id = currentUser.id;
      const list = $('commentsModalList');
      list.appendChild(renderComment(comment));
      list.scrollTop = list.scrollHeight;
      $('commentsModalInput').value='';
      const cnt=document.querySelector(`[data-post-id="${activePostId}"] .cmt-count`);
      if(cnt) cnt.textContent=parseInt(cnt.textContent||0)+1;
      const targetPost = loadedFeedPosts.find((post) => String(post.id) === String(activePostId));
      if (targetPost) {
        targetPost.comments_count = Number(targetPost.comments_count || 0) + 1;
        updateProfileActivity();
      }
    }catch(err){alert('Ошибка: '+err.message);}
  });
}

if (window.MF_SHELL_MODE && window.__MF_LEGACY_FRAGMENT_PENDING__) {
  window.__MF_LEGACY_INIT__ = init;
} else {
  document.readyState==='loading'
    ? document.addEventListener('DOMContentLoaded', init)
    : init();
}
