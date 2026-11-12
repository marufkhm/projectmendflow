/**
 * Mendflow — профиль, настройки, аватар, друзья, автокомплит
 * Классический script (не type=module): var и function общие для js/app.js,
 * auth.js, feed.js, chat.js, projects.js, profile.js, boot.js.
 * Порядок тегов в index.html менять нельзя.
 */

'use strict';

/* ═══ РЕАЛЬНЫЙ АВАТАР ═══════════════════════════════════════ */
function applyAvatarEverywhere(url){
  const resolved = typeof resolveMediaUrl === 'function' ? resolveMediaUrl(url) : url;
  if(!resolved) return;
  ['topbarAvatar','composerAvatar','profileAvatar','profileSettingsAvatar','clientProfileAvatar','profileCvAvatar'].forEach(id=>{
    const el=$(id); if(!el) return;
    setAvatarElement(el, resolved, el.textContent || 'Аватар');
  });
  if (currentUser?.id) {
    loadedFeedPosts.forEach((post) => {
      if (String(post.user_id) === String(currentUser.id)) post.avatar = resolved;
    });
    document.querySelectorAll('.social-post-avatar[data-avatar-user-id]').forEach((el) => {
      if (String(el.dataset.avatarUserId) === String(currentUser.id)) {
        setAvatarElement(el, resolved, el.dataset.initials || 'Аватар');
      }
    });
  }
}

function attachAvatarUpload(){
  const input=$('avatarFileInput') || $('profilePhotoInput');
  if(!input) return;
  // Connect all clickable avatar elements and upload labels
  const triggers=['profileAvatar','clientProfileAvatar'];
  triggers.forEach(id=>$(id)?.addEventListener('click',()=>input.click()));
  document.querySelectorAll('.profile-upload-label').forEach(el=>el.addEventListener('click',()=>input.click()));

  input.addEventListener('change',async e=>{
    const file=e.target.files[0]; if(!file) return;
    const fd=new FormData(); fd.append('avatar',file);
    const token = resolveAuthToken();
    const headers = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
      headers['X-Auth-Token'] = token;
    }
    try {
      let uploadUrl = `${getMfApiBase()}/avatar.php`;
      const res=await fetch(uploadUrl,{method:'POST',headers,body:fd,credentials:'same-origin'});
      const d=await parseJsonResponse(res,'avatar.php');
      const avatar = d.avatar || d.url;
      if(avatar){
        const resolved = typeof resolveMediaUrl === 'function' ? resolveMediaUrl(avatar) : avatar;
        applyAvatarEverywhere(resolved);
        const p=loadProfile();
        const patch = { ...p, avatar: resolved, avatarUrl: resolved };
        if (isOrgAccount()) patch.logo = resolved;
        saveProfile(patch);
        if(currentUser){
          currentUser.avatar=resolved;
          if (isOrgAccount()) currentUser.logo=resolved;
          else delete currentUser.logo;
          localStorage.setItem(USER_KEY, JSON.stringify(currentUser));
        }
      } else { alert(d.error||'Ошибка загрузки фото'); }
    } catch(err){ alert('Ошибка: '+err.message); }
    input.value='';
  });
}

/* ═══ ДРУЗЬЯ ════════════════════════════════════════════════ */
async function loadFriends(){
  try {
    const [inc,frs,out]=await Promise.all([api('/friends.php?type=incoming'),api('/friends.php?type=friends'),api('/friends.php?type=outgoing')]);
    cachedFriends = frs.friends || [];
    friendsListLoaded = true;
    cachedIncoming = inc.requests || [];
    cachedOutgoing = out.requests || [];
    const cnt=cachedIncoming.length;
    [$('frBadge'),$('frBadge2')].forEach(el=>{if(!el)return;el.textContent=cnt;el.classList.toggle('is-hidden',cnt===0);});
    // Update friends count in own profile stats
    if ($('clientProfileFriendsCount')) $('clientProfileFriendsCount').textContent = String(cachedFriends.length);
    // Re-render network cards to update friend/add-friend buttons
    if (networkLoaded) renderConnectResults();
    const rl=$('friendReqList');
    if(rl){
      rl.innerHTML=!cachedIncoming.length
        ?'<p style="font-size:13px;color:var(--text-muted,#9ca3af);margin-bottom:8px">Нет входящих заявок</p>'
        :cachedIncoming.map(r=>`<div class="frc"><div class="frc-av">${(r.first_name[0]+r.last_name[0]).toUpperCase()}</div><div class="frc-info"><div class="frc-name req-name-link" data-req-id="${r.id}" data-req-uid="${r.from_id||r.id}" style="cursor:pointer" title="Открыть профиль">${esc(r.first_name)} ${esc(r.last_name)}</div><div class="frc-time">${formatDate(r.created_at)}</div></div><div class="frc-btns"><button class="frc-ok" data-rid="${r.id}">Принять</button><button class="frc-no" data-rid="${r.id}">Отклонить</button></div></div>`).join('');
      rl.querySelectorAll('.frc-ok').forEach(b=>b.addEventListener('click',async()=>{await api('/friends.php',{method:'POST',body:JSON.stringify({action:'accept',request_id:+b.dataset.rid})});loadFriends();}));
      rl.querySelectorAll('.frc-no').forEach(b=>b.addEventListener('click',async()=>{await api('/friends.php',{method:'POST',body:JSON.stringify({action:'reject',request_id:+b.dataset.rid})});loadFriends();}));
      rl.querySelectorAll('.req-name-link').forEach(el=>el.addEventListener('click',()=>{
        const r=cachedIncoming.find(x=>String(x.id)===String(el.dataset.reqId));
        if(!r)return;
        openUserProfile({id:`person-${el.dataset.reqUid}`,db_id:el.dataset.reqUid,type:'people',title:`${r.first_name} ${r.last_name}`.trim(),subtitle:'Отправил заявку в друзья',meta:'',description:'',tags:['People'],action:'Открыть',avatar:r.avatar||null,is_verified:r.is_verified||false});
      }));
    }
    const fl=$('friendsList');
    if(fl){
      fl.innerHTML=!cachedFriends.length
        ?'<p style="font-size:13px;color:var(--text-muted,#9ca3af)">Нет друзей. Найди людей в разделе "Сеть" и добавь их.</p>'
        :cachedFriends.map(f=>`<div class="fc"><div class="fc-av">${f.avatar?`<img src="${esc(mediaUrl(f.avatar))}" alt="">`:(f.first_name[0]+f.last_name[0]).toUpperCase()}</div><div class="fc-info"><div class="fc-name friend-name-link" data-friend-id="${f.id}" style="cursor:pointer" title="Открыть профиль">${esc(f.first_name)} ${esc(f.last_name)}</div></div><button class="fc-msg" data-uid="${f.id}" data-uname="${esc(f.first_name)} ${esc(f.last_name)}">Написать</button><button class="fc-del" data-uid="${f.id}">✕</button></div>`).join('');
      fl.querySelectorAll('.fc-msg').forEach(b=>b.addEventListener('click',()=>openChatWith(+b.dataset.uid,b.dataset.uname)));
      fl.querySelectorAll('.fc-del').forEach(b=>b.addEventListener('click',async()=>{if(!confirm('Удалить из друзей?'))return;await api('/friends.php',{method:'POST',body:JSON.stringify({action:'unfriend',user_id:+b.dataset.uid})});loadFriends();}));
      fl.querySelectorAll('.friend-name-link').forEach(el=>el.addEventListener('click',()=>{
        const fid=el.dataset.friendId;
        const f=cachedFriends.find(x=>String(x.id)===String(fid));
        if(!f)return;
        openUserProfile({id:`person-${fid}`,db_id:fid,type:'people',title:`${f.first_name} ${f.last_name}`.trim(),subtitle:f.organization||f.city||'',organization:f.organization,city:f.city,meta:'',description:'',tags:[],action:'Открыть',avatar:f.avatar||null,is_verified:f.is_verified||false});
      }));
    }
    // Populate friend suggestions in feed sidebar
    renderFriendSuggestions();
    friendRecLoaded = false;
    loadFriendRecommendations(true);
  }catch(e){console.warn('Friends error:',e);}
}

// Add friend button on network cards
document.addEventListener('click',async e=>{
  const b=e.target.closest('.add-friend-btn'); if(!b||!currentUser) return;
  const dbId=b.dataset.dbid; if(!dbId) return;
  if(b.dataset.fs==='pending'||b.dataset.fs==='accepted') return;
  b.disabled=true; b.textContent='Отправляем...';
  try {
    await api('/friends.php',{method:'POST',body:JSON.stringify({action:'send',to_id:+dbId})});
    b.dataset.fs='pending'; b.textContent='⏳ Заявка отправлена'; b.style.opacity='0.65'; b.style.cursor='default';
    
    // Show notification
    const targetUser = networkItems.find(item => String(item.db_id || item.id) === dbId);
    if (targetUser) {
      const msg = document.createElement('div');
      msg.style.cssText = 'position:fixed;top:20px;right:20px;background:#dcfce7;color:#15803d;padding:14px 20px;border-radius:10px;border:1px solid #bbf7d0;z-index:9999;font-weight:600;font-size:14px;box-shadow:0 4px 12px rgba(0,0,0,.1);animation:slideIn .3s ease-out';
      msg.textContent = `Заявка отправлена ${targetUser.title}`;
      document.body.appendChild(msg);
      setTimeout(() => msg.remove(), 4000);
    }
    
    loadFriends();
  } catch(err){ alert('Ошибка: '+err.message); b.disabled=false; b.textContent='Добавить в друзья'; }
});

/* ═══ ПРОФИЛЬ ═══════════════════════════════════════════════ */
function mfBadgeSubtitle(badges) {
  const earned = badges?.earned || badges || [];
  if (!earned.length) return '';
  return earned.slice(0, 2).map(b => `${b.emoji || ''} ${b.title || ''}`.trim()).join(' · ');
}

function mfBadgeIconHtml(badge, size) {
  const key = badge?.key || badge?.badge_key || '';
  const sticker = window.MF_EMOJI?.badgeIcon?.(key, size);
  if (sticker) return `<span class="mf-badge-ico mf-badge-ico--${esc(key)}">${sticker}</span>`;
  return `<span class="mf-badge-ico mf-badge-ico--${esc(key)} mf-badge-ico--unicode"><span class="mf-badge-emoji">${esc(badge?.emoji || '')}</span></span>`;
}

function renderMfBadgePills(earned, container) {
  if (!container) return;
  const list = Array.isArray(earned) ? earned : (earned?.earned || []);
  if (!list.length) {
    container.innerHTML = '';
    container.classList.add('is-hidden');
    return;
  }
  container.classList.remove('is-hidden');
  container.innerHTML = list.map(b => `
    <span class="mf-badge is-earned" title="${esc(b.hint || b.title || '')}">
      ${mfBadgeIconHtml(b, 22)}
      <span class="mf-badge-title">${esc(b.title || '')}</span>
    </span>`).join('');
}

function renderMfBadgePanel(badgeData, container, { earnedOnly = false, cardEl = null } = {}) {
  if (!container) return;
  const all = badgeData?.all || [];
  const earned = badgeData?.earned || all.filter(b => b.earned);
  const rows = earnedOnly ? earned : all;

  if (cardEl) {
    cardEl.classList.toggle('is-hidden', earnedOnly && !earned.length);
  }

  if (!rows.length) {
    container.innerHTML = earnedOnly
      ? ''
      : '<p class="mf-badge-empty">Бейджи пока недоступны.</p>';
    return;
  }

  container.innerHTML = rows.map(b => `
    <div class="mf-badge-row ${b.earned ? 'is-earned' : 'is-locked'}">
      ${mfBadgeIconHtml(b, 36)}
      <div class="mf-badge-row-body">
        <div class="mf-badge-row-title">${esc(b.title || '')}${(!earnedOnly && !b.earned) ? ' · не получен' : ''}</div>
        <div class="mf-badge-row-hint">${esc(b.hint || '')}</div>
      </div>
    </div>`).join('');
}

async function loadProfileBadges(userId, { compactId, panelId, cardId, earnedOnly = false, onLoaded } = {}) {
  if (!userId) return null;
  const compactEl = compactId ? $(compactId) : null;
  const panelEl   = panelId ? $(panelId) : null;
  const cardEl    = cardId ? $(cardId) : null;
  if (compactEl) {
    compactEl.innerHTML = '';
    compactEl.classList.add('is-hidden');
  }
  if (panelEl) panelEl.innerHTML = '<p class="mf-badge-empty">Загрузка...</p>';
  if (cardEl && earnedOnly) cardEl.classList.remove('is-hidden');
  try {
    const d = await api(`/user_badges.php?user_id=${encodeURIComponent(userId)}`);
    const badges = d.badges || {};
    renderMfBadgePills(badges, compactEl);
    renderMfBadgePanel(badges, panelEl, { earnedOnly, cardEl });
    if (typeof onLoaded === 'function') onLoaded(badges);
    return badges;
  } catch (_) {
    if (panelEl && !earnedOnly) panelEl.innerHTML = '<p class="mf-badge-empty">Не удалось загрузить бейджи.</p>';
    if (cardEl && earnedOnly) cardEl.classList.add('is-hidden');
    return null;
  }
}

function mfProfileCvPercent(p) {
  let cv = 25;
  if (p?.organization) cv += 15;
  if (p?.specialty) cv += 15;
  if (p?.interest1) cv += 15;
  if (p?.country) cv += 10;
  return Math.min(100, cv);
}

function applyProfileToUI(p) {
  if(!p) return;
  const name=[(p.firstName||p.first_name),(p.lastName||p.last_name)].filter(Boolean).join(' ');
  if($('clientProfileName')&&name)  $('clientProfileName').textContent=name;

  // Headline: "Specialty · Org"
  const specLabel = p.specialty ? getSpecialtyLabel(p.specialty) : '';
  const orgLabel  = p.organization || '';
  if($('clientProfileHeadline')) {
    $('clientProfileHeadline').textContent = [specLabel, orgLabel].filter(Boolean).join(' · ');
  }
  if($('clientProfileSpecialtyCard')) $('clientProfileSpecialtyCard').textContent = specLabel || 'Специальность';
  if($('clientProfileBio')) $('clientProfileBio').textContent=p.bio||'Добавь информацию о себе.';

  // Interests — render upf-tag chips
  const interestArr=[p.interest1,p.interest2,p.interest3].filter(Boolean);
  const tagsEl=$('clientProfileInterestsTags');
  if(tagsEl){
    tagsEl.innerHTML = interestArr.length
      ? interestArr.map(i=>`<span class="upf-tag">${getInterestLabel(i)}</span>`).join('')
      : '<span style="font-size:13px;color:var(--ink-soft,#9b92b0)">Не указаны</span>';
  }
  // legacy fallback
  if($('clientProfileInterestsCard')) $('clientProfileInterestsCard').textContent=interestArr.map(getInterestLabel).join(', ')||'—';

  // Country chip
  if($('clientProfileCountryCard')) {
    const countryLabel = p.country ? (p.country.split('|')[1]||p.country) : '';
    $('clientProfileCountryCard').textContent = [p.city, countryLabel].filter(Boolean).join(', ');
    $('clientChipCountry')?.classList.toggle('is-hidden', !countryLabel);
  }

  // Org chip
  if($('clientProfileOrganizationCard')) $('clientProfileOrganizationCard').textContent=p.organization||'Не указано';

  // Job chip — show/hide
  if($('clientProfileJobCard')) $('clientProfileJobCard').textContent=p.job||'';
  $('clientChipJob')?.classList.toggle('is-hidden', !p.job);
  $('clientInfoRowJob')?.classList.toggle('is-hidden', !p.job);
  if($('clientInfoJobVal')&&p.job) $('clientInfoJobVal').textContent=p.job;

  // Verified badge
  if(p.is_verified) $('clientVerifiedBadge')?.classList.remove('is-hidden');

  // CV progress
  const cv=mfProfileCvPercent(p);
  if($('profileCvCompletion'))    $('profileCvCompletion').textContent=cv+'%';
  if($('profileCvCompletionBar')) $('profileCvCompletionBar').style.width=cv+'%';
  if($('profileCvSummary')) {
    const missing=[];
    if(!p.specialty) missing.push('специальность');
    if(!p.bio) missing.push('описание');
    if(!p.interest1) missing.push('интересы');
    if(!p.country) missing.push('страну');
    $('profileCvSummary').textContent = missing.length
      ? `Добавь ${missing.join(', ')}, чтобы увеличить заполненность CV.`
      : 'Профиль заполнен. Скоро появится автогенерация CV.';
  }

  if (isUniversityAccount()) {
    $('editProfileButton')?.classList.add('is-hidden');
  } else {
    $('editProfileButton')?.classList.remove('is-hidden');
  }
}

/* ── Profile feed helpers ──────────────────────────────── */
function profileFeedLoadingHtml() {
  return '<div class="upf-feed-loading"><span class="upf-feed-loading-spinner"></span>Загружаем...</div>';
}

function profileEmptyIcon(kind) {
  if (kind === 'reposts') {
    return '<svg class="upf-feed-empty-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 21h5v-5"/></svg>';
  }
  return '<svg class="upf-feed-empty-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>';
}

function profileFeedEmptyHtml(text, kind = 'posts') {
  const safeKind = ['posts', 'reposts', 'error'].includes(kind) ? kind : 'posts';
  return `<div class="upf-feed-empty"><div class="upf-feed-empty-icon upf-feed-empty-icon--${safeKind}" aria-hidden="true">${profileEmptyIcon(safeKind)}</div><p>${esc(text)}</p></div>`;
}

function enrichPostForProfile(post) {
  const p = { ...post };
  if (!p.content && p.text) p.content = p.text;
  if (!p.first_name && currentUser && String(p.user_id) === String(currentUser.id)) {
    p.first_name = currentUser.first_name;
    p.last_name  = currentUser.last_name;
    p.avatar     = currentUser.avatar || currentUser.avatarUrl;
  }
  return p;
}

function renderPostsToProfileList(posts, listEl, emptyText = 'Публикаций пока нет. Поделись чем-нибудь!') {
  if (!listEl) return;
  listEl.className = 'upf-feed-list';
  if (!posts.length) {
    listEl.innerHTML = profileFeedEmptyHtml(emptyText, 'posts');
    return;
  }
  listEl.innerHTML = '';
  posts.forEach(p => listEl.appendChild(renderPost(enrichPostForProfile(p))));
  if (window.MF_STAGGER) window.MF_STAGGER(listEl, 40);
}

function renderRepostsToProfileList(reposts, listEl) {
  if (!listEl) return;
  listEl.className = 'upf-feed-list';
  if (!reposts.length) {
    listEl.innerHTML = profileFeedEmptyHtml('Репостов пока нет. Поделись чужим постом — он появится здесь.', 'reposts');
    return;
  }
  listEl.innerHTML = '';
  const myName = currentUser
    ? `${currentUser.first_name || ''} ${currentUser.last_name || ''}`.trim()
    : 'Вы';
  reposts.forEach(r => {
    const post = enrichPostForProfile({
      ...r,
      is_repost: true,
      repost_author_name: r.repost_author_name || myName,
      repost_user_id: r.repost_user_id || currentUser?.id,
      reposted_at: r.reposted_at || r.created_at,
    });
    listEl.appendChild(renderPost(post));
  });
  if (window.MF_STAGGER) window.MF_STAGGER(listEl, 40);
}

/* ── Load own posts into profilePostsList ──────────────── */
async function loadProfilePosts() {
  const list = $('profilePostsList');
  if (!list || !currentUser) return;
  list.className = 'upf-feed-list';
  list.innerHTML = profileFeedLoadingHtml();
  try {
    const d = await api(`/posts.php?user_id=${currentUser.id}&limit=30`);
    const posts = (d.posts || []).filter(p => !p.is_repost);
    renderPostsToProfileList(posts, list);
    if ($('clientProfilePostsCount')) $('clientProfilePostsCount').textContent = String(posts.length);
  } catch(e) {
    list.innerHTML = `<div class="upf-feed-empty"><p style="color:#dc2626">Ошибка: ${esc(e.message)}</p></div>`;
  }
}

/* ── Load reposts into profileRepostsList ──────────────── */
async function loadProfileReposts() {
  const list = $('profileRepostsList');
  if (!list || !currentUser) return;
  list.className = 'upf-feed-list';
  list.innerHTML = profileFeedLoadingHtml();
  try {
    const d = await api(`/reposts.php?user_id=${currentUser.id}&limit=30`);
    renderRepostsToProfileList(d.reposts || [], list);
  } catch(e) {
    list.innerHTML = `<div class="upf-feed-empty"><p style="color:#dc2626">Ошибка: ${esc(e.message)}</p></div>`;
  }
}

/* ── Profile projects & subscriptions (own + public) ───── */
function renderProfileProjectCard(p) {
  const el = document.createElement('article');
  el.className = 'panel social-mini-card profile-project-card';
  el.style.cursor = 'pointer';
  const role = p.role || p.permission_role || 'member';
  const roleLabel = role === 'owner' ? 'Владелец' : (role === 'admin' ? 'Админ' : 'Участник');
  const desc = (p.description || '').slice(0, 120);
      el.innerHTML = `
    <div style="display:flex;align-items:flex-start;gap:10px">
      ${p.cover_url
        ? `<img src="${esc(p.cover_url)}" alt="" style="width:44px;height:44px;border-radius:10px;object-fit:cover;flex-shrink:0">`
        : `<div style="width:44px;height:44px;border-radius:10px;background:linear-gradient(135deg,#7c3aed,#a78bfa);flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:18px">🚀</div>`}
      <div style="min-width:0;flex:1">
        <strong>${esc(p.title || 'Без названия')}</strong>
        <p>${esc(desc)}${(p.description || '').length > 120 ? '…' : ''}</p>
        <span style="font-size:11px;color:var(--text-muted,#9ca3af)">${esc(roleLabel)} · 👥 ${p.member_count || 0} · ${formatDate(p.updated_at || p.created_at)}</span>
      </div>
        </div>`;
  el.addEventListener('click', () => {
    if (typeof window.prjOpenProject === 'function') window.prjOpenProject(p.id);
  });
  return el;
}

function renderProfileSubscriptionCard(item) {
  const el = document.createElement('article');
  el.className = 'panel social-mini-card profile-subscription-card';
  el.style.cursor = 'pointer';
  if (item.type === 'university') {
    el.innerHTML = `
      <div style="display:flex;align-items:flex-start;gap:10px">
        ${item.logo
          ? `<img src="${esc(item.logo)}" alt="" style="width:44px;height:44px;border-radius:10px;object-fit:cover;flex-shrink:0">`
          : `<div style="width:44px;height:44px;border-radius:10px;background:linear-gradient(135deg,#6366f1,#818cf8);flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:18px">🏛</div>`}
        <div style="min-width:0;flex:1">
          <strong>${esc(item.name || 'Вуз')}</strong>
          <p>${item.city ? esc(item.city) : 'Подписка на страницу вуза'}</p>
          <span style="font-size:11px;color:var(--text-muted,#9ca3af)">🏛 Вуз · 👥 ${item.followers_count || 0} · ${formatDate(item.created_at)}</span>
        </div>
      </div>`;
    el.addEventListener('click', () => { if (item.id) openUniversityPage(+item.id); });
  } else {
    const desc = (item.description || '').slice(0, 100);
    el.innerHTML = `
      <div style="display:flex;align-items:flex-start;gap:10px">
        ${item.logo
          ? `<img src="${esc(item.logo)}" alt="" style="width:44px;height:44px;border-radius:10px;object-fit:cover;flex-shrink:0">`
          : `<div style="width:44px;height:44px;border-radius:10px;background:linear-gradient(135deg,#7c3aed,#a78bfa);flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:18px">🚀</div>`}
        <div style="min-width:0;flex:1">
          <strong>${esc(item.name || 'Проект')}</strong>
          <p>${esc(desc)}${(item.description || '').length > 100 ? '…' : ''}</p>
          <span style="font-size:11px;color:var(--text-muted,#9ca3af)">🚀 Проект · 👥 ${item.followers_count || 0} · ${formatDate(item.created_at)}</span>
        </div>
      </div>`;
    el.addEventListener('click', () => {
      if (typeof window.prjOpenProject === 'function') window.prjOpenProject(item.id);
    });
  }
  return el;
}

async function fetchUserProfileProjects(userId, listEl) {
  if (!listEl || !userId) return;
  listEl.innerHTML = '<p style="font-size:13px;color:var(--text-muted,#9ca3af);padding:12px 0">Загружаем проекты...</p>';
  try {
    const d = await api(`/projects.php?user_id=${userId}`);
    const projects = d.projects || [];
    if (!projects.length) {
      listEl.innerHTML = '<p style="font-size:13px;color:var(--text-muted,#9ca3af);padding:12px 0">Проектов пока нет.</p>';
      return;
    }
    listEl.innerHTML = '';
    if (listEl.classList.contains('profile-mini-grid')) {
      projects.forEach(p => listEl.appendChild(renderProfileProjectCard(p)));
    } else {
      listEl.innerHTML = projects.map(p => {
        const role = p.role || p.permission_role || 'member';
        const roleLabel = role === 'owner' ? 'Владелец' : (role === 'admin' ? 'Админ' : 'Участник');
        return `
          <div class="up-post-item profile-public-project" data-project-id="${p.id}" style="border:1px solid var(--border,#ece7f4);border-radius:14px;padding:16px;margin-bottom:10px;background:var(--surface,#fff);cursor:pointer">
            <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
              ${p.cover_url ? `<img src="${esc(p.cover_url)}" alt="" style="width:48px;height:48px;border-radius:10px;object-fit:cover;flex-shrink:0">` : `<div style="width:48px;height:48px;border-radius:10px;background:linear-gradient(135deg,#7c3aed,#a78bfa);flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:18px">🚀</div>`}
              <div style="min-width:0">
                <div style="font-size:15px;font-weight:700;color:var(--text,#111);margin-bottom:2px">${esc(p.title || 'Без названия')}</div>
                <span style="font-size:11px;font-weight:700;color:#7c3aed;background:rgba(124,58,237,.1);padding:2px 8px;border-radius:6px">${esc(roleLabel)}</span>
              </div>
            </div>
            ${p.description ? `<p style="font-size:13px;color:var(--text-muted,#6b7280);margin:0 0 8px;line-height:1.5">${esc(p.description.slice(0, 180))}${p.description.length > 180 ? '...' : ''}</p>` : ''}
            <div style="font-size:11px;color:var(--text-muted,#9ca3af)">👥 ${p.member_count || 0} · ${formatDate(p.updated_at || p.created_at)}</div>
          </div>`;
      }).join('');
      listEl.querySelectorAll('.profile-public-project').forEach(card => {
        card.addEventListener('click', () => {
          const id = +card.dataset.projectId;
          if (id && typeof window.prjOpenProject === 'function') window.prjOpenProject(id);
        });
      });
    }
  } catch (e) {
    listEl.innerHTML = `<p style="font-size:13px;color:#dc2626;padding:12px 0">Ошибка: ${esc(e.message)}</p>`;
  }
}

async function fetchUserProfileSubscriptions(userId, listEl) {
  if (!listEl || !userId) return;
  listEl.innerHTML = '<p style="font-size:13px;color:var(--text-muted,#9ca3af);padding:12px 0">Загружаем подписки...</p>';
  try {
    const d = await api(`/profile.php?user_id=${userId}&part=subscriptions`);
    const subs = d.subscriptions || {};
    const items = [...(subs.universities || []), ...(subs.projects || [])];
    if (!items.length) {
      listEl.innerHTML = '<p style="font-size:13px;color:var(--text-muted,#9ca3af);padding:12px 0">Подписок пока нет.</p>';
      return;
    }
    items.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    listEl.innerHTML = '';
    if (listEl.classList.contains('profile-mini-grid')) {
      items.forEach(item => listEl.appendChild(renderProfileSubscriptionCard(item)));
    } else {
      items.forEach(item => listEl.appendChild(renderProfileSubscriptionCard(item)));
    }
  } catch (e) {
    listEl.innerHTML = `<p style="font-size:13px;color:#dc2626;padding:12px 0">Ошибка: ${esc(e.message)}</p>`;
  }
}

async function loadProfileProjects() {
  if (!currentUser) return;
  await fetchUserProfileProjects(currentUser.id, $('profileProjectsList'));
}

async function loadProfileSubscriptions() {
  if (!currentUser) return;
  await fetchUserProfileSubscriptions(currentUser.id, $('profileSubscriptionsList'));
}

/* ═══ UNIVERSITY PAGE LOGIC (Sprints 3–4) ═══════════════════ */
var currentUniID = null;
var isUniOwner = false;
var uniData = null;
var uniCourseDir = '';
var uniClubCat = '';
var uniPostSrc = 'all';
var uniClubsCache = [];

var currentClubID = null;
var isClubOwner = false;
var clubData = null;

var DIR_LABELS = { business:'Бизнес',it:'IT',engineering:'Инженерия',humanities:'Гуманитарные',science:'Наука',design:'Дизайн',law:'Право',medicine:'Медицина',other:'Другое' };
var CAT_LABELS = { tech:'Tech',business:'Бизнес',sport:'Спорт',creative:'Творчество',social:'Социальные',science:'Наука',other:'Другое' };
var CAT_GRADS  = { tech:'linear-gradient(135deg,#3b82f6,#6366f1)',business:'linear-gradient(135deg,#f59e0b,#ef4444)',sport:'linear-gradient(135deg,#10b981,#06b6d4)',creative:'linear-gradient(135deg,#ec4899,#a855f7)',social:'linear-gradient(135deg,#f97316,#eab308)',science:'linear-gradient(135deg,#6366f1,#8b5cf6)',other:'linear-gradient(135deg,#7c3aed,#a78bfa)' };

function getToken() { return resolveAuthToken() || ''; }

function timeAgo(dt) {
  if (!dt) return '';
  const d = new Date(String(dt).replace(' ','T') + (String(dt).includes('+') ? '' : 'Z'));
  if (isNaN(d)) return '';
  const diff = (Date.now() - d) / 1000;
  if (diff < 60) return 'только что';
  if (diff < 3600) return Math.floor(diff / 60) + ' мин назад';
  if (diff < 86400) return Math.floor(diff / 3600) + ' ч назад';
  return d.toLocaleDateString('ru-RU', { day:'numeric', month:'short' });
}

function uniEmpty(iconId, title, sub = '') {
  const ico = window.MF_EMOJI ? MF_EMOJI.icon(iconId, 48) || `<span style="font-size:40px">${iconId}</span>` : `<span style="font-size:40px">${iconId}</span>`;
  return `<div class="empty-state"><div class="empty-state-icon">${ico}</div><div class="empty-state-title">${esc(title)}</div>${sub ? `<div class="empty-state-sub">${esc(sub)}</div>` : ''}</div>`;
}

window.openModal = function(id) { const el = $(id); if (el) el.classList.add('is-open'); };
window.closeModal = function(id) { const el = $(id); if (el) el.classList.remove('is-open'); };
document.addEventListener('click', e => {
  const backdrop = e.target.closest('.uni-modal-backdrop');
  if (backdrop && e.target === backdrop) backdrop.classList.remove('is-open');
});

function renderHeader() {
  const u = uniData;
  if (!u) return;

  if ($('uniName')) $('uniName').textContent = u.university_name;
  if ($('uniCover')) {
    $('uniCover').style.backgroundImage = u.cover
      ? `linear-gradient(180deg,rgba(0,0,0,.08),rgba(0,0,0,.25)),url('${esc(u.cover)}')`
      : '';
  }
  if ($('uniLogo')) {
    $('uniLogo').innerHTML = u.logo ? `<img src="${esc(u.logo)}" alt="">` : esc((u.university_name || 'U')[0].toUpperCase());
  }
  if (isUniOwner && u.logo) syncAccountAvatarFromEntity(u.logo);

  const metaParts = [];
  if (u.city || u.country_name) metaParts.push(`📍 ${[u.city, u.country_name].filter(Boolean).join(', ')}`);
  if (u.founded_year) metaParts.push(`🏛 с ${u.founded_year}`);
  if ($('uniMeta')) {
    $('uniMeta').innerHTML = metaParts.map(p => `<span>${esc(p)}</span>`).join('<span class="uni-meta-dot"></span>');
  }

  if ($('uniStats')) {
    const stats = [
      { n: u.followers || 0, l: 'Подписчиков' },
      { n: u.students_count || '—', l: 'Студентов' },
    ];
    // На платформе: реальное число студентов с university_id = этому вузу.
    // Поле опционально — появится после доработки backend (см. спецификацию,
    // /universities.php?action=detail -> students_count_platform).
    if (u.students_count_platform != null) stats.push({ n: u.students_count_platform, l: 'На платформе' });
    stats.push(
      { n: u.courses_count || 0, l: 'Курсов' },
      { n: u.clubs_count || 0, l: 'Клубов' },
    );
    $('uniStats').innerHTML = stats.map(s => `<div class="uni-stat"><div class="uni-stat-n">${esc(String(s.n))}</div><div class="uni-stat-l">${esc(s.l)}</div></div>`).join('');
  }

  const acts = $('uniHeaderActions');
  if (acts) {
    acts.innerHTML = isUniOwner
      ? `<button class="btn-ghost btn-sm" id="uniEditBtn" type="button">✏️ Редактировать</button>`
      : `<button class="btn-${u.is_following ? 'ghost' : 'primary'} btn-sm" id="uniFollowBtn" type="button">${u.is_following ? '✓ Подписан' : '+ Подписаться'}</button>`;
    if (isUniOwner) acts.innerHTML += `<button class="upf-danger-btn logout-profile-button btn-sm" id="uniLogoutButton" type="button" style="margin-left: 8px;">Выйти</button>`;
    $('uniEditBtn')?.addEventListener('click', openUniversitySettingsModal);
    $('uniFollowBtn')?.addEventListener('click', toggleFollow);
    $('uniLogoutButton')?.addEventListener('click', doLogout);
  }

  if ($('uniCoverActions')) {
    if (isUniOwner) {
      $('uniCoverActions').innerHTML =
        `<button class="upf-cover-edit-btn" id="uniCoverEditBtn" type="button">
           <svg class="cover-edit-ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></svg>
           Обложка
         </button>`;
      $('uniCoverEditBtn')?.addEventListener('click', () => uploadUniImage('cover'));
    } else if (u.website) {
      $('uniCoverActions').innerHTML =
        `<a href="${esc(u.website)}" target="_blank" rel="noopener" class="btn-ghost btn-sm" style="text-decoration:none;color:#fff;background:rgba(0,0,0,.25);border-color:transparent">🌐 Сайт</a>`;
    } else {
      $('uniCoverActions').innerHTML = '';
    }
  }

  // Logo: add edit overlay for owner
  if ($('uniLogo') && isUniOwner) {
    $('uniLogo').style.cursor = 'pointer';
    $('uniLogo').title = 'Нажмите чтобы изменить логотип';
    $('uniLogo').onclick = () => uploadUniImage('logo');
  } else if ($('uniLogo')) {
    $('uniLogo').style.cursor = '';
    $('uniLogo').title = '';
    $('uniLogo').onclick = null;
  }
}

function uploadUniImage(type) {
  const inputId = `_uniImgInput_${type}`;
  let inp = document.getElementById(inputId);
  if (!inp) {
    inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.id = inputId;
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.addEventListener('change', async () => {
      const file = inp.files?.[0];
      if (!file) return;
      const fd = new FormData();
      fd.append('image', file);
      try {
        const up = await fetch(getMfApiBase() + '/upload.php', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + currentToken },
          body: fd,
        });
        const upData = await up.json();
        if (!upData.url) throw new Error(upData.error || 'Ошибка загрузки');

        // Build full update payload preserving existing values
        const payload = {
          action: 'update_profile',
          university_id: currentUniID,
          university_name: uniData.university_name || '',
          city: uniData.city || '',
          country_name: uniData.country_name || '',
          website: uniData.website || '',
          instagram: uniData.instagram || '',
          founded_year: uniData.founded_year || '',
          students_count: uniData.students_count || '',
          description: uniData.description || '',
        };
        payload[type] = upData.url;

        const res = await api('/universities.php', { method: 'POST', body: JSON.stringify(payload) });
        if (res.university) uniData = res.university;

        if (type === 'cover') {
          if ($('uniCover')) {
            $('uniCover').style.backgroundImage =
              `linear-gradient(180deg,transparent 50%,rgba(0,0,0,.55)),url('${upData.url}')`;
            $('uniCover').style.backgroundSize = 'cover';
            $('uniCover').style.backgroundPosition = 'center';
          }
        } else {
          // logo — update avatar and logo element
          if ($('uniLogo')) {
            $('uniLogo').innerHTML = `<img src="${esc(upData.url)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;">`;
          }
          // Also update the university's avatar in the users table via avatar.php for topbar display
          try {
            const afd = new FormData(); afd.append('avatar', file);
            await fetch(getMfApiBase() + '/avatar.php', { method:'POST', headers:{ Authorization:'Bearer '+currentToken }, body:afd });
            applyAvatarEverywhere(upData.url);
          } catch(_) {}
        }
        if (typeof mfToast === 'function') mfToast(type === 'cover' ? 'Обложка обновлена' : 'Логотип обновлён', 'success');
      } catch(e) {
        alert('Ошибка: ' + e.message);
      }
      inp.value = '';
    });
  }
  inp.click();
}

async function toggleFollow() {
  const btn = $('uniFollowBtn');
  if (!btn || !currentUniID) return;
  try {
    const d = await api('/universities.php', { method:'POST', body: JSON.stringify({ action:'follow', type:'university', id: currentUniID }) });
    uniData.is_following = d.following;
    uniData.followers = d.followers;
    btn.className = `btn-${d.following ? 'ghost' : 'primary'} btn-sm`;
    btn.textContent = d.following ? '✓ Подписан' : '+ Подписаться';
    if ($('uniStats')) {
      const stat = $('uniStats').querySelector('.uni-stat');
      if (stat) stat.querySelector('.uni-stat-n').textContent = String(d.followers);
    }
  } catch(e) { alert(e.message); }
}

function loadTab(tab) {
  if (!uniData && tab === 'overview') {
    if ($('ovDesc')) $('ovDesc').textContent = 'Загрузка...';
    return;
  }
  if (tab === 'overview') renderOverview();
  if (tab === 'courses') loadCourses();
  if (tab === 'clubs') loadClubs();
  if (tab === 'exchange') loadExchange();
  if (tab === 'posts') loadPosts();
  if (tab === 'events') loadUniEvents();
}

function renderOverview() {
  if ($('ovCards')) {
    const cards = [
      { ico:'people', n: uniData?.students_count || '—', l: 'Студентов' },
    ];
    if (uniData?.students_count_platform != null) cards.push({ ico:'megaphone', n: uniData.students_count_platform, l: 'На платформе' });
    cards.push(
      { ico:'book',   n: uniData?.courses_count  || 0, l: 'Курсов' },
      { ico:'target', n: uniData?.clubs_count    || 0, l: 'Клубов' },
      { ico:'plane',  n: uniData?.exchange_count || 0, l: 'Обменов' },
    );
    $('ovCards').innerHTML = cards.map(c => `<div class="ov-card"><div class="ov-card-icon">${mfIco(c.ico, 32)}</div><div class="ov-card-n">${esc(String(c.n))}</div><div class="ov-card-l">${esc(c.l)}</div></div>`).join('');
  }
  if ($('ovDesc')) $('ovDesc').textContent = uniData?.description || 'Описание не добавлено.';
  const links = [];
  if (uniData?.website) links.push(`<a href="${esc(uniData.website)}" target="_blank" rel="noopener" class="ov-link">${mfIco('globe',15)} Сайт</a>`);
  if (uniData?.instagram) {
    const ig = uniData.instagram.replace('@', '');
    links.push(`<a href="https://instagram.com/${esc(ig)}" target="_blank" rel="noopener" class="ov-link">${mfIco('target',15)} Instagram</a>`);
  }
  if ($('ovLinks')) $('ovLinks').innerHTML = links.join('');
}

async function loadCourses() {
  const grid = $('courseGrid');
  if (!grid) return;
  grid.innerHTML = '<div style="padding:24px;color:var(--text-muted)">Загрузка...</div>';
  if (isUniOwner) $('addCourseBtn')?.classList.remove('is-hidden');
  try {
    const d = await api(`/universities.php?action=courses&id=${currentUniID}&direction=${uniCourseDir}`);
    renderCourses(d.courses || []);
  } catch(e) {
    grid.innerHTML = uniEmpty('⚠️', 'Ошибка загрузки', e.message);
  }
}

function renderCourses(courses) {
  const grid = $('courseGrid');
  if (!grid) return;
  if (!courses.length) {
    grid.innerHTML = uniEmpty('book', 'Курсов пока нет', isUniOwner ? 'Добавьте первый курс' : '');
    return;
  }
  grid.innerHTML = courses.map(c => `
    <div class="course-card">
      <div class="course-dir dir-${esc(c.direction)}">${esc(DIR_LABELS[c.direction] || c.direction)}</div>
      <div class="course-title">${esc(c.title)}</div>
      <p class="course-desc">${esc(c.description || '')}</p>
      <div class="course-meta">
        ${c.duration ? `<span class="course-pill">${mfIco('clock',13)} ${esc(c.duration)}</span>` : ''}
        ${c.language ? `<span class="course-pill">${mfIco('globe',13)} ${esc(c.language)}</span>` : ''}
        ${c.credits ? `<span class="course-pill">${mfIco('grad',13)} ${esc(String(c.credits))} кр.</span>` : ''}
        ${c.tuition_kzt ? `<span class="course-pill">${mfIco('coin',13)} ${Number(c.tuition_kzt).toLocaleString('ru-RU')} ₸</span>` : ''}
      </div>
      ${isUniOwner ? `<button class="btn-ghost btn-sm" style="margin-top:10px" type="button" onclick="deleteCourse(${c.id})">Удалить</button>` : ''}
    </div>
  `).join('');
}

window.deleteCourse = async function(id) {
  if (!confirm('Удалить курс?')) return;
  await api('/universities.php', { method:'POST', body: JSON.stringify({ action:'delete_course', course_id: id }) });
  loadCourses();
};

async function loadClubs() {
  const grid = $('clubGrid');
  if (!grid) return;
  grid.innerHTML = '<div style="padding:24px;color:var(--text-muted)">Загрузка...</div>';
  if (isUniOwner) $('addClubBtn')?.classList.remove('is-hidden');
  try {
    const d = await api(`/universities.php?action=clubs&id=${currentUniID}`);
    uniClubsCache = d.clubs || [];
    renderClubs(uniClubsCache);
  } catch(e) {
    grid.innerHTML = uniEmpty('⚠️', 'Ошибка загрузки', e.message);
  }
}

function renderClubs(clubs) {
  const grid = $('clubGrid');
  if (!grid) return;
  const filtered = uniClubCat ? clubs.filter(cl => cl.category === uniClubCat) : clubs;
  if (!filtered.length) {
    grid.innerHTML = uniEmpty('target', 'Клубов пока нет', isUniOwner ? 'Добавьте первый клуб' : '');
    return;
  } // Added data-club-id and style
  grid.innerHTML = filtered.map(cl => {
    const initials = (cl.name || 'C')[0].toUpperCase();
    return `
      <div class="club-card" data-club-id="${cl.id}" style="cursor:pointer;">
        <div class="club-head">
          <div class="club-logo" style="background:${cl.logo ? 'transparent' : (CAT_GRADS[cl.category] || CAT_GRADS.other)}">
            ${cl.logo ? `<img src="${esc(cl.logo)}" alt="">` : esc(initials)}
          </div>
          <div>
            <div class="club-name">${esc(cl.name)}</div>
            <div class="club-cat">${esc(CAT_LABELS[cl.category] || cl.category)}</div>
          </div>
        </div>
        ${cl.description ? `<p class="club-desc">${esc(cl.description)}</p>` : ''}
        <div class="club-foot">
          <span class="club-members">${mfIco('people',14)} ${cl.member_count || 0} уч.</span>
          <button class="btn-${cl.is_member ? 'ghost' : 'primary'} btn-sm club-join-btn" type="button" data-id="${cl.id}">${cl.is_member ? '✓ В клубе' : 'Вступить'}</button>
        </div>
        ${isUniOwner ? `<button class="btn-ghost btn-sm" type="button" onclick="deleteClub(${cl.id})">Удалить</button>` : ''}
      </div>`;
  }).join('');
  grid.querySelectorAll('.club-join-btn').forEach(b => {
    b.addEventListener('click', () => toggleClub(+b.dataset.id, b));
  });
  // Add event listener for clicking the club card
  grid.querySelectorAll('.club-card').forEach(card => {
    card.addEventListener('click', (e) => {
      // Prevent opening club page if join/delete button is clicked
      if (e.target.closest('.club-join-btn') || e.target.closest('.btn-ghost')) {
        return;
      }
      openClubPage(Number(card.dataset.clubId));
    });
  });
}

async function toggleClub(clubId, btn) {
  try {
    const res = await api('/universities.php', { method:'POST', body: JSON.stringify({ action:'club_join', club_id: clubId }) });
    btn.textContent = res.member ? '✓ В клубе' : 'Вступить';
    btn.className = `btn-${res.member ? 'ghost' : 'primary'} btn-sm club-join-btn`;
    const cl = uniClubsCache.find(c => c.id === clubId);
    if (cl) cl.is_member = !!res.member;
  } catch(err) { alert(err.message); }
}

window.deleteClub = async function(id) {
  if (!confirm('Удалить клуб?')) return;
  await api('/universities.php', { method:'POST', body: JSON.stringify({ action:'delete_club', club_id: id }) });
  loadClubs();
};

async function loadClubPosts() {
  const feed = $('clubPostFeed');
  if (!feed) return;
  feed.innerHTML = '<div style="padding:24px;color:var(--text-muted)">Загрузка...</div>';
  if (isClubOwner) $('clubPostComposer')?.classList.remove('is-hidden');
  try {
    // Если currentUniID ещё не установлен — берём из clubData
    const uniId = currentUniID || (clubData && clubData.university_id);
    const d = await api(`/universities.php?action=posts&id=${uniId}&source=clubs&club_id=${currentClubID}`);
    renderClubFeed(feed, d.posts || []);
  } catch(e) {
    feed.innerHTML = uniEmpty('feed', 'Постов пока нет', isClubOwner ? 'Опубликуйте первый пост' : '');
  }
}

function renderClubFeed(feed, posts) {
  if (!posts.length) {
    feed.innerHTML = uniEmpty('feed', 'Постов пока нет', isClubOwner ? 'Опубликуйте первый пост' : '');
    return;
  }
  feed.innerHTML = '';
  posts.forEach(p => {
    const div = document.createElement('div');
    div.className = 'social-post panel';
    div.dataset.postId = p.id;
    div.dataset.postType = 'university_post';
    const authorName = p.author_name || 'Клуб';
    const avatarUrl  = p.avatar || null;
    const init       = (authorName[0] || 'C').toUpperCase();
    const timeLabel  = p.created_at ? formatDate(p.created_at) : '';
    const isOwn      = isClubOwner;
    const liked = !!(p.user_liked || p.liked_by_me);
    const likeFill = liked ? '#7c3aed' : 'none';
    const likeClr  = liked ? '#7c3aed' : 'var(--text-muted,#6b7280)';

    div.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
        <div style="display:flex;align-items:center;gap:12px;">
          <div style="width:42px;height:42px;border-radius:50%;background:linear-gradient(135deg,#7c3aed,#a78bfa);display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:700;color:#fff;flex-shrink:0;overflow:hidden;">
            ${avatarUrl ? `<img src="${esc(avatarUrl)}" style="width:100%;height:100%;object-fit:cover;">` : init}
          </div>
          <div>
            <div style="font-size:14px;font-weight:700;color:var(--text);">${esc(authorName)}</div>
            <div style="font-size:12px;color:var(--text-muted);">${esc(timeLabel)}</div>
          </div>
        </div>
        ${isOwn ? `<button data-club-post-id="${p.id}" style="background:none;border:none;cursor:pointer;color:var(--text-muted);font-size:18px;padding:4px 8px;" title="Удалить">🗑</button>` : ''}
      </div>
      <p style="font-size:15px;line-height:1.7;color:var(--text);margin:0 0 14px;white-space:pre-wrap;">${mfText(p.text || '')}</p>
      ${p.image_url ? `<div style="margin-bottom:14px;">${mfMediaHtml(p.image_url)}</div>` : ''}
      <div class="social-post-actions" style="display:flex;align-items:center;gap:8px;padding-top:12px;border-top:1px solid var(--border,#f3f4f6);">
        <button class="like-btn${liked ? ' liked' : ''}" type="button" style="display:flex;align-items:center;gap:6px;padding:7px 14px;border-radius:20px;border:1.5px solid var(--border,#e5e7eb);background:${liked ? 'rgba(124,58,237,.07)' : 'transparent'};cursor:pointer;font-size:13px;font-weight:600;color:${likeClr};transition:all .15s;">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="${likeFill}" stroke="${likeClr}" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
          <span class="like-count">${p.likes_count || 0}</span>
        </button>
      </div>
    `;

    div.querySelector('.like-btn')?.addEventListener('click', () => toggleLike(p.id, div, 'club'));

    if (isOwn) {
      div.querySelector('[data-club-post-id]')?.addEventListener('click', async () => {
        if (!confirm('Удалить пост?')) return;
        try {
          await api('/universities.php', { method:'POST', body: JSON.stringify({ action:'delete_post', post_id: p.id }) });
          loadClubPosts();
        } catch(e) { alert(e.message); }
      });
    }

    feed.appendChild(div);
  });
}

async function loadClubMembers() {
  const grid = $('clubMembersGrid');
  if (!grid) return;
  grid.innerHTML = '<div style="padding:24px;color:var(--text-muted)">Загрузка...</div>';
  try {
    const d = await api(`/universities.php?action=club_members&club_id=${currentClubID}`);
    const members = d.members || [];
    if (d.debug) console.log('[club_members debug]', d.debug);
    renderClubMembers(members);
  } catch(e) {
    console.error('[club_members] error:', e);
    grid.innerHTML = uniEmpty('⚠️', 'Ошибка загрузки участников', e.message || '');
  }
}

function renderClubMembers(members) {
  const admins  = members.filter(m => m.role === 'admin' || m.role === 'moderator' || m.role === 'owner');
  const regular = members.filter(m => m.role !== 'admin' && m.role !== 'moderator' && m.role !== 'owner');

  function memberCard(m) {
    const init = (((m.first_name||'')[0]||'') + ((m.last_name||'')[0]||'')).toUpperCase() || '?';
    const roleLabel = { admin:'Администратор', moderator:'Модератор', owner:'Создатель', member:'Участник' }[m.role] || 'Участник';
    const isElevated = m.role === 'admin' || m.role === 'moderator' || m.role === 'owner';
    const roleBg  = isElevated ? 'rgba(124,58,237,.08)' : 'rgba(107,114,128,.08)';
    const roleClr = isElevated ? '#7c3aed' : '#6b7280';
    const canManage = isClubOwner && m.role !== 'owner';
    return `
      <div class="club-member-card" data-uid="${m.id}" style="display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:14px;background:var(--surface);border:1.5px solid var(--border,#f3f4f6);transition:border-color .15s;" onmouseover="this.style.borderColor='#c4b5fd'" onmouseout="this.style.borderColor='var(--border,#f3f4f6)'">
        <div style="width:44px;height:44px;border-radius:50%;background:${m.avatar?'transparent':'linear-gradient(135deg,#6366f1,#818cf8)'};display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:700;color:#fff;flex-shrink:0;overflow:hidden;box-shadow:0 2px 6px rgba(99,102,241,.2);">
          ${m.avatar ? `<img src="${esc(m.avatar)}" style="width:100%;height:100%;object-fit:cover;">` : init}
        </div>
        <div style="flex:1;min-width:0;">
          <div style="font-size:14px;font-weight:700;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc((m.first_name||'')+' '+(m.last_name||''))}</div>
          <div style="display:flex;align-items:center;gap:6px;margin-top:3px;">
            <span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:8px;background:${roleBg};color:${roleClr};">${roleLabel}</span>
            ${m.specialty ? `<span style="font-size:12px;color:var(--text-muted);">${esc(m.specialty)}</span>` : ''}
          </div>
        </div>
        ${canManage ? `
          <div style="display:flex;gap:6px;flex-shrink:0;">
            ${m.role === 'member' ? `<button class="btn-ghost btn-sm mbr-action" type="button" data-action="promote" data-uid="${m.id}" style="font-size:11px;padding:4px 10px;" title="Назначить администратором">👑 Адм.</button>` : ''}
            ${m.role === 'admin' || m.role === 'moderator' ? `<button class="btn-ghost btn-sm mbr-action" type="button" data-action="demote" data-uid="${m.id}" style="font-size:11px;padding:4px 10px;">↓ Снять</button>` : ''}
            <button class="btn-ghost btn-sm mbr-action" type="button" data-action="remove" data-uid="${m.id}" style="font-size:11px;padding:4px 10px;color:#ef4444;border-color:#fecaca;" title="Удалить из клуба">✕</button>
          </div>` : ''}
      </div>`;
  }

  const adminsList   = $('clubAdminsList');
  const membersGrid  = $('clubMembersGrid');
  const adminSection = $('clubAdminSection');

  if (adminsList) {
    if (admins.length) {
      adminsList.innerHTML = admins.map(memberCard).join('');
      if (adminSection) adminSection.style.display = '';
    } else {
      adminsList.innerHTML = '';
      if (adminSection) adminSection.style.display = 'none';
    }
  }

  if (membersGrid) {
    if (regular.length) {
      membersGrid.innerHTML = regular.map(memberCard).join('');
    } else if (!members.length) {
      membersGrid.innerHTML = uniEmpty('people', 'Участников пока нет', isClubOwner ? 'Пригласите первых участников' : '');
    } else {
      // Все участники — администраторы/модераторы, секция "УЧАСТНИКИ" пуста
      membersGrid.innerHTML = '<div style="padding:12px 14px;color:var(--text-muted);font-size:13px;">—</div>';
    }
  }

  // Делегирование на контейнер вместо querySelectorAll по всему документу
  const panel = $('clubPanel-members');
  if (panel && !panel._rolesBound) {
    panel._rolesBound = true;
    panel.addEventListener('click', async e => {
      const btn = e.target.closest('.mbr-action');
      if (!btn) return;
      const action = btn.dataset.action;
      const uid    = btn.dataset.uid;
      const labels = { promote:'Назначить администратором?', demote:'Снять роль?', remove:'Удалить участника из клуба?' };
      if (!confirm(labels[action])) return;
      btn.disabled = true;
      try {
        await api('/universities.php', { method:'POST', body: JSON.stringify({ action:'club_member_role', club_id:currentClubID, user_id:uid, op:action }) });
        await loadClubMembers();
      } catch(e) {
        alert('Ошибка: ' + e.message);
        btn.disabled = false;
      }
    });
  }
}

// ── Club tab loader ───────────────────────────────────────────
function loadClubTab(tab) {
  if (tab === 'posts')   { loadClubPosts();   return; }
  if (tab === 'members') { loadClubMembers(); return; }
  // 'overview' — already rendered on open, nothing to reload
}
window.loadClubTab = loadClubTab;

// ── Club settings modal ───────────────────────────────────────
function openClubSettingsModal() {
  if (!clubData) return;
  const m = $('modalClubSettings');
  if (!m) return;
  $('clubSetName').value        = clubData.name        || '';
  $('clubSetCategory').value    = clubData.category    || 'other';
  $('clubSetInstagram').value   = clubData.instagram   || '';
  $('clubSetTelegram').value    = clubData.telegram    || '';
  $('clubSetDesc').value        = clubData.description || '';
  openModal('modalClubSettings');
}
window.openClubSettingsModal = openClubSettingsModal;

async function saveClubSettings() {
  if (!currentClubID) return;
  const uniId = currentUniID || (clubData && clubData.university_id);
  if (!uniId) return alert('Не удалось определить университет. Обновите страницу.');
  const name = $('clubSetName')?.value.trim();
  if (!name) return alert('Введите название клуба');
  try {
    await api('/universities.php', { method: 'POST', body: JSON.stringify({
      action:        'update_club',
      club_id:       currentClubID,
      university_id: uniId,
      name,
      category:    $('clubSetCategory')?.value        || 'other',
      instagram:   $('clubSetInstagram')?.value.trim() || '',
      telegram:    $('clubSetTelegram')?.value.trim()  || '',
      description: $('clubSetDesc')?.value.trim()      || '',
    })});
    if (clubData) {
      clubData.name        = name;
      clubData.category    = $('clubSetCategory')?.value        || 'other';
      clubData.instagram   = $('clubSetInstagram')?.value.trim() || '';
      clubData.telegram    = $('clubSetTelegram')?.value.trim()  || '';
      clubData.description = $('clubSetDesc')?.value.trim()      || '';
    }
    closeModal('modalClubSettings');
    if ($('clubViewName')) $('clubViewName').textContent = name;
    if (typeof mfToast === 'function') mfToast('Клуб обновлён', 'success');
    if (typeof loadClubs === 'function') loadClubs();
  } catch(e) { alert('Ошибка: ' + e.message); }
}
window.saveClubSettings = saveClubSettings;


async function loadExchange() {
  const grid = $('exchangeGrid');
  if (!grid) return;
  grid.innerHTML = '<div style="padding:24px;color:var(--text-muted)">Загрузка...</div>';
  if (isUniOwner) $('addExchangeBtn')?.classList.remove('is-hidden');
  try {
    const d = await api(`/universities.php?action=exchange&id=${currentUniID}`);
    renderExchange(d.exchange || []);
  } catch(e) {
    grid.innerHTML = uniEmpty('⚠️', 'Ошибка загрузки', e.message);
  }
}

function renderExchange(items) {
  const grid = $('exchangeGrid');
  if (!grid) return;
  if (!items.length) {
    grid.innerHTML = uniEmpty('plane', 'Программ обмена пока нет', isUniOwner ? 'Добавьте первую программу' : '');
    return;
  }
  grid.innerHTML = items.map(ex => `
    <div class="ex-card">
      ${ex.partner_flag ? `<div class="ex-flag">${esc(ex.partner_flag)}</div>` : ''}
      <div class="ex-partner">${esc(ex.partner_name)}</div>
      <div class="ex-country">${esc(ex.partner_country || '')}</div>
      <div class="ex-pills">
        ${ex.duration ? `<span class="ex-pill">${mfIco('clock',13)} ${esc(ex.duration)}</span>` : ''}
        ${ex.spots ? `<span class="ex-pill">${mfIco('grad',13)} ${esc(String(ex.spots))} мест</span>` : ''}
        ${ex.scholarship == 1 ? `<span class="ex-pill grant">${mfIco('grant',13)} Грант</span>` : ''}
      </div>
      ${ex.directions ? `<div style="font-size:12px;color:var(--text-muted);margin-bottom:10px;display:flex;align-items:center;gap:4px">${mfIco('pin',13)} ${esc(ex.directions)}</div>` : ''}
      ${ex.deadline ? `<div class="ex-deadline">${mfIco('alarm',13)} Дедлайн: ${new Date(ex.deadline).toLocaleDateString('ru-RU')}</div>` : ''}
      ${ex.description ? `<p class="ex-desc">${esc(ex.description)}</p>` : ''}
      <div style="display:flex;gap:8px;margin-top:12px">
        ${ex.url ? `<a href="${esc(ex.url)}" target="_blank" rel="noopener" class="btn-primary btn-sm" style="text-decoration:none">Сайт</a>` : ''}
        ${isUniOwner ? `<button class="btn-ghost btn-sm" type="button" onclick="deleteExchange(${ex.id})">Удалить</button>` : ''}
      </div>
    </div>
  `).join('');
}

window.deleteExchange = async function(id) {
  if (!confirm('Удалить программу?')) return;
  await api('/universities.php', { method:'POST', body: JSON.stringify({ action:'delete_exchange', exchange_id: id }) });
  loadExchange();
};

async function loadPosts() {
  const feed = $('uniPostFeed');
  if (!feed) return;
  feed.innerHTML = '<div style="padding:24px;color:var(--text-muted)">Загрузка...</div>';
  if (isUniOwner) $('uniPostComposer')?.classList.remove('is-hidden');
  try {
    const d = await api(`/universities.php?action=posts&id=${currentUniID}&source=${uniPostSrc}`);
    renderPosts(d.posts || []);
  } catch(e) {
    feed.innerHTML = uniEmpty('⚠️', 'Ошибка загрузки', e.message);
  }
}

function renderPosts(posts) {
  const feed = $('uniPostFeed');
  if (!feed) return;
  if (!posts.length) {
    feed.innerHTML = uniEmpty('feed', 'Постов пока нет', isUniOwner ? 'Опубликуйте первый пост' : '');
    return;
  }
  feed.innerHTML = '';
  posts.forEach(p => {
    const div = document.createElement('div');
    div.className = 'social-post panel';
    div.dataset.postId = p.id;
    div.dataset.postType = p.author_type === 'student' ? 'user_post' : 'university_post';
    const authorName = p.author_name || 'Автор';
    const avatarUrl = p.author_logo || p.avatar || null;
    const init = (authorName[0] || 'U').toUpperCase();
    const timeLabel = p.created_at ? formatDate(p.created_at) : (p.time_ago || '');
    const isOwn = isUniOwner && (p.author_type === 'university' || p.author_type === 'club');
    const liked = !!p.user_liked;
    const likeFill = liked ? '#7c3aed' : 'none';
    const likeClr  = liked ? '#7c3aed' : 'var(--text-muted,#6b7280)';
    const badgeLabel = p.author_type === 'club' ? '🎯 Клуб' : (p.author_type === 'university' ? '🏛 Вуз' : '');
    const badgeHtml = badgeLabel ? `<span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:10px;background:rgba(124,58,237,.08);color:#7c3aed;margin-left:6px;vertical-align:middle;">${badgeLabel}</span>` : '';

    div.innerHTML = `
      <div class="social-post-header" style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
        <div class="social-post-author" style="display:flex;align-items:center;gap:12px;">
          <div class="social-post-avatar${avatarUrl ? ' has-photo' : ''}" style="
            width:64px;height:64px;border-radius:18px;
            background:linear-gradient(135deg,#7c3aed,#a78bfa);
            position:relative;overflow:hidden;
            display:flex;align-items:center;justify-content:center;
            font-size:18px;font-weight:800;color:#fff;
            flex-shrink:0;box-shadow:0 2px 8px rgba(124,58,237,.25);
          ">${avatarUrl ? `<img src="${esc(avatarUrl)}" alt="">` : esc(init)}</div>
          <div style="display:flex;flex-direction:column;gap:2px;">
            <strong class="post-author-name post-author-link" data-author-id="${p.author_id}" data-author-type="${p.author_type}" style="font-size:14px;font-weight:700;color:var(--text,#111827);line-height:1.2;cursor:pointer;transition:color .15s" onmouseover="this.style.color='#7c3aed'" onmouseout="this.style.color='var(--text,#111827)'">
              ${esc(authorName)}${badgeHtml}
            </strong>
            <span class="social-post-time" style="font-size:12px;color:var(--text-muted,#9ca3af);font-weight:400;">
              ${esc(timeLabel)}
            </span>
          </div>
        </div>
        ${isOwn ? `<button class="uni-del-btn" style="width:28px;height:28px;border-radius:8px;border:none;background:transparent;cursor:pointer;color:var(--text-muted,#9ca3af);font-size:13px;" onmouseover="this.style.background='#fee2e2';this.style.color='#ef4444'" onmouseout="this.style.background='transparent';this.style.color='var(--text-muted,#9ca3af)'">✕</button>` : ''}
      </div>
      <div class="social-post-content" style="margin-bottom:14px;">
        <p style="font-size:15px;line-height:1.65;color:var(--text,#1f2937);white-space:pre-wrap;word-break:break-word;">${mfText(p.text || '')}</p>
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
      </div>`;
    div.querySelector('.like-btn')?.addEventListener('click', () => toggleLike(p.id, div, p.author_type));
    const uniPostsAuthorLink = div.querySelector('.post-author-link');
    if (uniPostsAuthorLink) uniPostsAuthorLink.addEventListener('click', () => handleAuthorNameClick(p.author_id, p.author_type));
    div.querySelector('.cmt-btn').addEventListener('click', () => openComments(p.id));
    if (isOwn) {
      div.querySelector('.uni-del-btn').addEventListener('click', async () => {
        if (!confirm('Удалить пост?')) return;
        try {
          if (p.author_type === 'university' || p.author_type === 'club') {
            await api('/universities.php', { method:'POST', body: JSON.stringify({ action:'delete_post', post_id: p.id }) });
          } else {
            await api(`/posts.php?id=${p.id}`, { method: 'DELETE' });
          }
          div.remove();
        } catch(err) { alert('Ошибка: ' + err.message); }
      });
    }
    feed.appendChild(div);
  });
}

window.likePost = async function(postId, btn, authorType) {
  const postType = (authorType === 'university' || authorType === 'club') ? 'university' : 'user';
  try {
    const d = await api('/like.php', { method:'POST', body: JSON.stringify({ postId, post_type: postType }) });
    btn.classList.toggle('liked', d.liked);
    btn.textContent = `❤️ ${d.likes_count ?? 0}`;
  } catch(e) {
    alert(e.message || 'Не удалось поставить лайк');
  }
};

async function loadUniEvents() {
  const list = $('uniEventsList');
  if (!list) return;
  list.innerHTML = '<div style="padding:24px;color:var(--text-muted)">Загрузка...</div>';
  try {
    let d;
    if (isUniOwner && isUniversityAccount()) {
      d = await api('/universities.php?action=my_events');
    } else {
      const uniId = currentUniID || getUniversityId();
      if (!uniId) {
        list.innerHTML = uniEmpty('calendar', 'Профиль университета не загружен');
        return;
      }
      d = await api(`/universities.php?action=events&id=${uniId}`);
    }
    renderUniEvents(d.events || []);
  } catch(e) {
    list.innerHTML = uniEmpty('⚠️', 'Ошибка загрузки', e.message);
  }
}
window.loadUniEvents = loadUniEvents;

function renderUniEvents(events) {
  const list = $('uniEventsList');
  if (!list) return;
  if (!events.length) {
    list.innerHTML = uniEmpty('calendar', 'Мероприятий пока нет');
    return;
  }
  list.innerHTML = events.map(ev => {
    const dt = ev.start_datetime ? new Date(String(ev.start_datetime).replace(' ', 'T')) : null;
    const day = dt && !isNaN(dt) ? dt.getDate() : '—';
    const mon = dt && !isNaN(dt) ? dt.toLocaleDateString('ru-RU', { month:'short' }) : '';
    const orgIco = ev.organizer_type === 'university' ? mfIco('building',13) : mfIco('target',13);
    const orgLabel = ev.organizer_type === 'university' ? 'Вуз' : 'Клуб';
    return `
      <div class="ev-mini-card" data-open-event="${esc(ev.id)}" style="cursor:pointer">
        <div class="ev-date-box"><div class="ev-date-d">${day}</div><div class="ev-date-m">${mon}</div></div>
        <div class="ev-mini-body">
          <div class="ev-mini-title">${esc(ev.title)}</div>
          <div class="ev-mini-meta">
            <span style="display:inline-flex;align-items:center;gap:3px">${mfIco('pin',13)} ${esc(ev.city || ev.location || '')}</span>
            <span class="ev-org-badge" style="display:inline-flex;align-items:center;gap:3px">${orgIco} ${orgLabel}</span>
          </div>
        </div>
      </div>`;
  }).join('');
  attachEventCardHandlers(list);
}

function resetUniFilterChips(containerId, attr, allValue) {
  const row = $(containerId);
  if (!row) return;
  row.querySelectorAll('.chip').forEach(chip => {
    const val = chip.dataset[attr] ?? '';
    chip.classList.toggle('is-active', String(val) === String(allValue));
  });
}

async function refreshUniData() {
  if (!currentUniID) return;
  try {
    const d = await api(`/universities.php?action=detail&id=${currentUniID}`);
    uniData = d.university;
    isUniOwner = !!uniData.is_owner;
    renderHeader();
    if (typeof renderOverview === 'function') renderOverview();
  } catch (e) {
    console.error('refreshUniData:', e);
  }
}

function attachUniversityLogic() {
  $('uniViewBackButton')?.addEventListener('click', () => showView(publicProfileReturnView || 'connectView'));

  $('uniTabs')?.addEventListener('click', e => {
    const btn = e.target.closest('.uni-tab');
    if (!btn) return;
    document.querySelectorAll('#uniTabs .uni-tab').forEach(t => t.classList.remove('is-active'));
    btn.classList.add('is-active');
    document.querySelectorAll('.uni-panel').forEach(p => p.classList.remove('is-active'));
    const panel = $('panel-' + btn.dataset.tab);
    if (panel) panel.classList.add('is-active');
    loadTab(btn.dataset.tab);
  });

  $('courseFilters')?.addEventListener('click', e => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    $('courseFilters').querySelectorAll('.chip').forEach(c => c.classList.remove('is-active'));
    chip.classList.add('is-active');
    uniCourseDir = chip.dataset.dir || '';
    loadCourses();
  });

  $('clubFilters')?.addEventListener('click', e => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    $('clubFilters').querySelectorAll('.chip').forEach(c => c.classList.remove('is-active'));
    chip.classList.add('is-active');
    uniClubCat = chip.dataset.cat || '';
    renderClubs(uniClubsCache);
  });

  $('uniPostFilters')?.addEventListener('click', e => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    $('uniPostFilters').querySelectorAll('.chip').forEach(c => c.classList.remove('is-active'));
    chip.classList.add('is-active');
    uniPostSrc = chip.dataset.src || 'all';
    loadPosts();
  });

  $('addCourseBtn')?.addEventListener('click', () => openModal('modalCourse'));
  $('addClubBtn')?.addEventListener('click', () => openModal('modalClub'));
  $('addExchangeBtn')?.addEventListener('click', () => openModal('modalExchange'));

  $('saveCourseBtn')?.addEventListener('click', async () => {
    const title = $('cTitle')?.value.trim();
    if (!title) return alert('Введите название курса');
    if (!currentUniID) return alert('Профиль университета не загружен. Обновите страницу.');
    try {
      await api('/universities.php', { method:'POST', body: JSON.stringify({
        action:'add_course', university_id:currentUniID, title,
        direction:$('cDir').value, duration:$('cDuration').value,
        language:$('cLang').value, credits:$('cCredits').value || null,
        tuition_kzt:$('cTuition').value || null, description:$('cDesc').value
      })});
      closeModal('modalCourse');
      uniCourseDir = '';
      resetUniFilterChips('courseFilters', 'dir', '');
      ['cTitle','cDuration','cLang','cCredits','cTuition','cDesc'].forEach(id => { if ($(id)) $(id).value = ''; });
      await refreshUniData();
      loadTab('courses');
      if (typeof mfToast === 'function') mfToast('Курс добавлен', 'success');
    } catch(e) { alert(e.message); }
  });

  $('saveClubBtn')?.addEventListener('click', async () => {
    const name = $('clubName')?.value.trim();
    if (!name) return alert('Введите название клуба');
    if (!currentUniID) return alert('Профиль университета не загружен. Обновите страницу.');
    try {
      await api('/universities.php', { method:'POST', body: JSON.stringify({
        action:'add_club', university_id:currentUniID, name,
        category:$('clubCat').value, description:$('clubDesc').value,
        instagram:$('clubIg').value, telegram:$('clubTg').value
      })});
      closeModal('modalClub');
      uniClubCat = '';
      resetUniFilterChips('clubFilters', 'cat', '');
      ['clubName','clubDesc','clubIg','clubTg'].forEach(id => { if ($(id)) $(id).value = ''; });
      await refreshUniData();
      loadTab('clubs');
      if (typeof mfToast === 'function') mfToast('Клуб добавлен', 'success');
    } catch(e) { alert(e.message); }
  });

  $('saveExchangeBtn')?.addEventListener('click', async () => {
    const partner = $('exPartner')?.value.trim();
    if (!partner) return alert('Введите название партнёра');
    if (!currentUniID) return alert('Профиль университета не загружен. Обновите страницу.');
    try {
      await api('/universities.php', { method:'POST', body: JSON.stringify({
        action:'add_exchange', university_id:currentUniID,
        partner_name:partner, partner_country:$('exCountry').value,
        partner_flag:$('exFlag').value, directions:$('exDirs').value,
        duration:$('exDuration').value, language:$('exLang').value,
        deadline:$('exDeadline').value || null, spots:$('exSpots').value || null,
        scholarship:$('exScholarship').checked ? 1 : 0,
        url:$('exUrl').value, description:$('exDesc').value
      })});
      closeModal('modalExchange');
      ['exPartner','exCountry','exFlag','exDirs','exDuration','exLang','exDeadline','exSpots','exUrl','exDesc'].forEach(id => { if ($(id)) $(id).value = ''; });
      if ($('exScholarship')) $('exScholarship').checked = false;
      await refreshUniData();
      loadTab('exchange');
      if (typeof mfToast === 'function') mfToast('Программа обмена добавлена', 'success');
    } catch(e) { alert(e.message); }
  });

  $('saveUniSettingsBtn')?.addEventListener('click', saveUniversitySettings);

  $('uniPostSubmitBtn')?.addEventListener('click', async () => {
    const text = $('uniPostText')?.value.trim();
    if (!text) return alert('Введите текст поста');
    if (!currentUniID) return alert('Профиль университета не загружен. Обновите страницу.');
    try {
      await api('/universities.php', { method:'POST', body: JSON.stringify({
        action:'post_create', university_id:currentUniID, text,
        author_type:'university', entity_id:currentUniID
      })});
      if ($('uniPostText')) $('uniPostText').value = '';
      uniPostSrc = 'all';
      resetUniFilterChips('uniPostFilters', 'src', 'all');
      loadTab('posts');
      if (typeof mfToast === 'function') mfToast('Пост опубликован', 'success');
    } catch(e) { alert(e.message); }
  });
}

function attachClubLogic() {
  $('clubViewBackButton')?.addEventListener('click', () => showView(publicProfileReturnView || 'universityView'));

  $('clubViewTabs')?.addEventListener('click', e => {
    const btn = e.target.closest('.uni-tab');
    if (!btn || !btn.closest('#clubViewTabs')) return;
    document.querySelectorAll('#clubViewTabs .uni-tab').forEach(t => t.classList.remove('is-active'));
    btn.classList.add('is-active');
    document.querySelectorAll('#clubViewBody .uni-panel').forEach(p => p.classList.remove('is-active'));
    const panel = $('clubPanel-' + btn.dataset.tab);
    if (panel) panel.classList.add('is-active');
    loadClubTab(btn.dataset.tab);
  });

  $('saveClubSettingsBtn')?.addEventListener('click', saveClubSettings);

  $('clubPostSubmitBtn')?.addEventListener('click', async () => {
    const text = $('clubPostText')?.value.trim();
    if (!text) return alert('Введите текст поста');
    if (!currentClubID) return alert('Профиль клуба не загружен. Обновите страницу.');
    try {
      await api('/universities.php', { method:'POST', body: JSON.stringify({ action:'post_create', university_id: currentUniID || (clubData && clubData.university_id), club_id:currentClubID, text, author_type:'club', entity_id:currentClubID }) });
      if ($('clubPostText')) $('clubPostText').value = '';
      loadClubTab('posts');
      if (typeof mfToast === 'function') mfToast('Пост опубликован', 'success');
    } catch(e) { alert(e.message); }
  });
}

function openUniversitySettingsModal() {
  if (!uniData) return;
  if ($('uniSetName')) $('uniSetName').value = uniData.university_name || '';
  if ($('uniSetCity')) $('uniSetCity').value = uniData.city || '';
  if ($('uniSetCountry')) $('uniSetCountry').value = uniData.country_name || '';
  if ($('uniSetWebsite')) $('uniSetWebsite').value = uniData.website || '';
  if ($('uniSetInstagram')) $('uniSetInstagram').value = uniData.instagram || '';
  if ($('uniSetFounded')) $('uniSetFounded').value = uniData.founded_year || '';
  if ($('uniSetStudents')) $('uniSetStudents').value = uniData.students_count || '';
  if ($('uniSetDesc')) $('uniSetDesc').value = uniData.description || '';
  openModal('modalUniSettings');
}

async function saveUniversitySettings() {
  if (!currentUniID) return;
  const name = $('uniSetName')?.value.trim();
  if (!name) return alert('Введите название университета');
  try {
    const d = await api('/universities.php', { method:'POST', body: JSON.stringify({
      action: 'update_profile',
      university_id: currentUniID,
      university_name: name,
      city: $('uniSetCity')?.value.trim() || '',
      country_name: $('uniSetCountry')?.value.trim() || '',
      website: $('uniSetWebsite')?.value.trim() || '',
      instagram: $('uniSetInstagram')?.value.trim() || '',
      founded_year: $('uniSetFounded')?.value || '',
      students_count: $('uniSetStudents')?.value || '',
      description: $('uniSetDesc')?.value.trim() || '',
    })});
    uniData = d.university;
    if (currentUser && isUniOwner) {
      currentUser.university_name = uniData.university_name;
      currentUser.first_name = uniData.university_name;
      localStorage.setItem(USER_KEY, JSON.stringify(currentUser));
      syncUserProfile(currentUser);
      updateBadge();
    }
    closeModal('modalUniSettings');
    renderHeader();
    loadTab('overview');
    if (typeof mfToast === 'function') mfToast('Профиль университета обновлён', 'success');
  } catch(e) { alert(e.message); }
}

window._fallbackUniView = async function() {
  if ($('uniName')) $('uniName').textContent = 'Загрузка профиля...';
  try {
    const d = await api('/universities.php?action=my');
    if (d.university?.id) {
      if (currentUser) {
        currentUser.university_id = d.university.id;
        localStorage.setItem(USER_KEY, JSON.stringify(currentUser));
        syncUserProfile(currentUser);
      }
      openUniversityPage(d.university.id);
      return;
    }
  } catch(e) {}
  if ($('uniName')) $('uniName').textContent = 'Профиль университета не найден';
  if ($('ovDesc')) $('ovDesc').textContent = 'Свяжитесь с поддержкой или перерегистрируйте аккаунт университета.';
};

async function openUniversityPage(id) {
  currentUniID = id;
  showView('universityView');
  window.scrollTo(0, 0);

  ['addCourseBtn','addClubBtn','addExchangeBtn','uniPostComposer'].forEach(elId => $(elId)?.classList.add('is-hidden'));
  if ($('uniCoverActions')) $('uniCoverActions').innerHTML = '';
  if ($('uniCover')) $('uniCover').style.backgroundImage = '';

  document.querySelectorAll('#uniTabs .uni-tab').forEach(t => t.classList.remove('is-active'));
  document.querySelector('#uniTabs .uni-tab[data-tab="overview"]')?.classList.add('is-active');
  document.querySelectorAll('.uni-panel').forEach(p => p.classList.remove('is-active'));
  $('panel-overview')?.classList.add('is-active');

  if ($('uniName')) $('uniName').textContent = 'Загрузка...';

  try {
    const d = await api(`/universities.php?action=detail&id=${id}`);
    uniData = d.university;
    isUniOwner = !!uniData.is_owner;
    renderHeader();
    loadTab('overview');
  } catch(e) {
    console.error('Uni details error:', e);
    if ($('uniName')) $('uniName').textContent = 'Не удалось загрузить профиль';
    if ($('ovDesc')) $('ovDesc').textContent = e.message || 'Ошибка загрузки данных университета.';
  }
}

// ── handleAuthorNameClick ─────────────────────────────────────
function handleAuthorNameClick(authorId, authorType) {
  if (!authorId) return;
  if (String(authorType) === 'club') openClubPage(+authorId);
  else openUniversityPage(+authorId);
}
window.handleAuthorNameClick = handleAuthorNameClick;

// ── Страница клуба ────────────────────────────────────────────
async function openClubPage(clubId) {
  // Используем кэш как заглушку на время загрузки
  const cached = (uniClubsCache || []).find(c => +c.id === +clubId) || { id: clubId, name: 'Клуб', category: 'other' };
  currentClubID = +clubId;
  clubData      = cached;
  isClubOwner   = !!(isUniOwner && isUniversityAccount());

  showView('clubView');
  window.scrollTo(0, 0);

  document.querySelectorAll('#clubViewTabs .uni-tab').forEach(t => t.classList.remove('is-active'));
  document.querySelector('#clubViewTabs [data-tab="overview"]')?.classList.add('is-active');
  document.querySelectorAll('#clubViewBody .uni-panel').forEach(p => p.classList.remove('is-active'));
  $('clubPanel-overview')?.classList.add('is-active');

  // Загружаем полные данные клуба с бэкенда (нужно для is_owner и актуальных данных)
  try {
    const d = await api(`/universities.php?action=club_detail&id=${clubId}`);
    if (d.club) {
      clubData    = d.club;
      isClubOwner = !!d.club.is_owner;
      // Если currentUniID не установлен — берём из данных клуба
      if (!currentUniID && d.club.university_id) currentUniID = d.club.university_id;
    }
  } catch(e) {
    console.warn('club_detail fetch failed, using cache:', e.message);
  }

  const cl = clubData;

  const grad = CAT_GRADS[cl.category] || CAT_GRADS.other;
  if ($('clubViewCover')) $('clubViewCover').style.background = grad;

  const logoEl = $('clubViewLogo');
  if (logoEl) {
    if (cl.logo) {
      logoEl.innerHTML = '<img src="' + esc(cl.logo) + '" alt="" style="width:100%;height:100%;object-fit:cover;">';
      logoEl.style.background = 'transparent';
    } else {
      logoEl.textContent = (cl.name || 'C')[0].toUpperCase();
      logoEl.style.background = grad;
    }
  }

  if ($('clubViewName')) $('clubViewName').textContent = cl.name || 'Клуб';

  if ($('clubViewMeta')) {
    const catLabel = CAT_LABELS[cl.category] || cl.category || '';
    const parts = [];
    if (catLabel) parts.push('<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:20px;background:rgba(124,58,237,.08);color:#7c3aed;font-weight:700;font-size:12px;">&#127919; ' + esc(catLabel) + '</span>');
    if (cl.instagram) parts.push('<a href="https://instagram.com/' + esc(cl.instagram) + '" target="_blank" rel="noopener" style="color:#7c3aed;text-decoration:none;font-size:13px;">@' + esc(cl.instagram) + '</a>');
    if (cl.telegram)  parts.push('<a href="https://t.me/' + esc(cl.telegram) + '" target="_blank" rel="noopener" style="color:#7c3aed;text-decoration:none;font-size:13px;">Telegram</a>');
    $('clubViewMeta').innerHTML = parts.join('');
  }

  if ($('clubViewStats')) {
    const stats = [{val: cl.member_count||0, lbl:'Участников'},{val: cl.posts_count||0, lbl:'Постов'}];
    $('clubViewStats').innerHTML = stats.map(s =>
      '<div class="uni-stat"><div class="uni-stat-n">' + s.val + '</div><div class="uni-stat-l">' + s.lbl + '</div></div>'
    ).join('');
  }

  if ($('clubViewActions')) {
    if (isClubOwner) {
      $('clubViewActions').innerHTML = '<button class="btn-ghost btn-sm" type="button" onclick="openClubSettingsModal()">✏️ Редактировать</button>';
    } else {
      const isMember = !!cl.is_member;
      $('clubViewActions').innerHTML = '<button class="' + (isMember ? 'btn-ghost' : 'btn-primary') + ' btn-sm club-join-btn" type="button" data-id="' + cl.id + '">' + (isMember ? '✓ Вы участник' : '+ Вступить') + '</button>';
      $('clubViewActions').querySelector('.club-join-btn')?.addEventListener('click', function() { toggleClub(cl.id, this); });
    }
  }

  if ($('clubOverviewDesc')) $('clubOverviewDesc').textContent = cl.description || 'Описание не добавлено.';
  if ($('clubOverviewSocials')) {
    const soc = [];
    if (cl.instagram) soc.push('<a href="https://instagram.com/' + esc(cl.instagram) + '" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:6px;padding:9px 18px;border-radius:12px;background:#f5f3ff;color:#7c3aed;font-size:13px;font-weight:600;text-decoration:none;border:1.5px solid #ede9fe;">&#128248; Instagram</a>');
    if (cl.telegram)  soc.push('<a href="https://t.me/' + esc(cl.telegram) + '" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:6px;padding:9px 18px;border-radius:12px;background:#f0fdf4;color:#16a34a;font-size:13px;font-weight:600;text-decoration:none;border:1.5px solid #bbf7d0;">&#9992;&#65039; Telegram</a>');
    if (cl.website)   soc.push('<a href="' + esc(cl.website) + '" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:6px;padding:9px 18px;border-radius:12px;background:#f8fafc;color:#475569;font-size:13px;font-weight:600;text-decoration:none;border:1.5px solid #e2e8f0;">&#127760; Сайт</a>');
    $('clubOverviewSocials').innerHTML = soc.join('');
  }

  $('clubPostComposer')?.classList.toggle('is-hidden', !isClubOwner);
  const adminBtns = $('clubMembersAdminBtns');
  if (adminBtns) { if (isClubOwner) adminBtns.classList.remove('is-hidden'); else adminBtns.classList.add('is-hidden'); }

  loadClubPosts();
  loadClubMembers();
  initClubInvite();
}
window.openClubPage = openClubPage;

// ── Поиск + приглашение участников ───────────────────────────
var _clubInviteSelected = null;

function initClubInvite() {
  const btn = $('clubInviteBtn');
  if (!btn) return;
  btn.onclick = () => {
    _clubInviteSelected = null;
    $('clubInviteSearch').value = '';
    $('clubInviteResults').innerHTML = '';
    $('clubInviteModal').classList.remove('is-hidden');
    setTimeout(() => $('clubInviteSearch').focus(), 100);
  };

  const searchInput = $('clubInviteSearch');
  if (searchInput && !searchInput._clubBound) {
    searchInput._clubBound = true;
    const doSearch = mfDebounce ? mfDebounce(async (q) => {
      const res = $('clubInviteResults');
      if (!res) return;
      if (q.length < 2) { res.innerHTML = ''; return; }
      res.innerHTML = '<div style="padding:8px;color:var(--text-muted);font-size:13px;">Поиск...</div>';
      try {
        const d = await api('/friends.php?action=search&q=' + encodeURIComponent(q));
        const users = d.users || d.results || [];
        if (!users.length) { res.innerHTML = '<div style="padding:8px;color:var(--text-muted);font-size:13px;">Не найдено</div>'; return; }
        res.innerHTML = '';
        users.slice(0, 8).forEach(u => {
          const init = ((u.first_name||'')[0]+(u.last_name||'')[0]).toUpperCase();
          const row = document.createElement('div');
          row.style.cssText = 'display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:10px;cursor:pointer;transition:background .12s;';
          row.innerHTML = '<div style="width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg,#7c3aed,#a78bfa);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;color:#fff;flex-shrink:0;overflow:hidden;">' + (u.avatar ? '<img src="'+esc(u.avatar)+'" style="width:100%;height:100%;object-fit:cover;">' : init) + '</div><div style="flex:1;"><div style="font-size:14px;font-weight:600;color:var(--text);">' + esc((u.first_name||'') + ' ' + (u.last_name||'')) + '</div>' + (u.email ? '<div style="font-size:12px;color:var(--text-muted);">' + esc(u.email) + '</div>' : '') + '</div><div id="selMark_'+u.id+'" style="font-size:18px;opacity:0;">✓</div>';
          row.addEventListener('mouseenter', () => row.style.background = 'var(--surface-muted,#f5f3ff)');
          row.addEventListener('mouseleave', () => row.style.background = '');
          row.addEventListener('click', () => {
            res.querySelectorAll('[id^="selMark_"]').forEach(el => { el.style.opacity='0'; el.closest('div').style.background=''; });
            _clubInviteSelected = u;
            const mark = res.querySelector('#selMark_' + u.id);
            if (mark) { mark.style.opacity='1'; mark.closest('div[style]').style.background='rgba(124,58,237,.06)'; }
          });
          res.appendChild(row);
        });
      } catch(e) { res.innerHTML = '<div style="padding:8px;color:#dc2626;font-size:13px;">Ошибка поиска</div>'; }
    }, 350) : async () => {};
    searchInput.addEventListener('input', () => doSearch(searchInput.value.trim()));
  }

  const submitBtn = $('clubInviteSubmit');
  if (submitBtn && !submitBtn._clubBound) {
    submitBtn._clubBound = true;
    submitBtn.addEventListener('click', async () => {
      if (!_clubInviteSelected) { alert('Выберите пользователя из списка'); return; }
      const role = $('clubInviteRole')?.value || 'member';
      submitBtn.disabled = true;
      submitBtn.textContent = 'Добавляю...';
      try {
        await api('/universities.php', { method:'POST', body: JSON.stringify({
          action: 'club_add_member',
          club_id: currentClubID,
          user_id: _clubInviteSelected.id,
          role,
        })});
        $('clubInviteModal').classList.add('is-hidden');
        _clubInviteSelected = null;
        loadClubMembers();
      } catch(err) {
        alert('Ошибка: ' + err.message);
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Добавить';
      }
    });
  }
}

  window.openUniversityPage = openUniversityPage;

/* ── Company page ─────────────────────────────────────────── */
var currentCompanyID = null;
var companyData = null;
var isCompanyOwner = false;
var coState = { tab: 'overview', _jobTimer: null };
var coJobState = { subTab: 'vacancies', appsFilter: '', _appsTimer: null, vacancies: [] };

function coCleanText(val) {
  if (val == null || val === '') return '';
  const s = String(val).trim();
  if (!s || /^\?+$/.test(s)) return '';
  return s;
}

function coResolveCompanyName(p) {
  const fromPost = coCleanText(p?.author_name);
  if (fromPost) return fromPost;
  return coCleanText(companyData?.company_name) || 'Компания';
}

function coNormalizeCompanyPost(p) {
  if (!p) return p;
  const norm = { ...p };
  norm.author_name = coResolveCompanyName(p);
  norm.author_type = 'company';
  norm.entity_id = norm.entity_id || norm.company_id || currentCompanyID;
  norm.author_logo = norm.author_logo || norm.avatar || companyData?.logo || null;
  if (norm.attachment_url && !norm.image_url) norm.image_url = norm.attachment_url;
  return norm;
}

function coRenderCompanyPostsFeed(posts, feedEl) {
  if (!feedEl) return;
  feedEl.innerHTML = '';
  posts.forEach(p => feedEl.appendChild(renderCompanyFeedPost(coNormalizeCompanyPost(p))));
}

function coMetaSpan(ico, text, link) {
  const label = link
    ? `<a href="${esc(link)}" target="_blank" rel="noopener">${esc(text)}</a>`
    : esc(text);
  return `<span class="co-meta-item"><span class="co-meta-ico">${mfIco(ico, 14)}</span><span class="co-meta-text">${label}</span></span>`;
}

function coEmptyHtml(iconId, title, subtitle) {
  const iconHtml = mfIco(iconId, 40) || `<span class="co-empty-icon" aria-hidden="true">${iconId}</span>`;
  const iconWrap = iconHtml.includes('co-empty-icon') ? iconHtml : `<div class="co-empty-icon" aria-hidden="true">${iconHtml}</div>`;
  return `<div class="co-empty-state panel">
    ${iconWrap}
    <p class="co-empty-title">${esc(title)}</p>
    <p class="co-empty-sub">${esc(subtitle)}</p>
  </div>`;
}

function coFactChip(ico, text, link) {
  return coMetaSpan(ico, text, link);
}

function coJobChipLabel(val) {
  if (!val) return '';
  const map = { remote: 'Remote', hybrid: 'Hybrid', office: 'Office', fulltime: 'Full-time', 'full-time': 'Full-time', parttime: 'Part-time', 'part-time': 'Part-time' };
  const key = String(val).toLowerCase().replace(/\s+/g, '');
  return map[key] || val;
}

function coJobChipsHtml(j) {
  const chips = [];
  if (j.specialization) chips.push({ text: j.specialization, cls: 'role' });
  else if (j.vacancy_type) chips.push({ text: j.vacancy_type, cls: 'role' });
  if (j.work_format) chips.push({ text: coJobChipLabel(j.work_format), cls: 'format' });
  if (j.schedule) chips.push({ text: coJobChipLabel(j.schedule), cls: '' });
  if (j.city) chips.push({ text: j.city, cls: '' });
  if (!chips.length && j.title) chips.push({ text: j.title, cls: 'role' });
  return chips.map(c =>
    `<span class="co-job-chip${c.cls ? ' ' + c.cls : ''}">${esc(c.text)}</span>`
  ).join('');
}

async function openCompanyPage(id, opts = {}) {
  currentCompanyID = +id;
  if (opts.returnView) publicProfileReturnView = opts.returnView;
  else if (!publicProfileReturnView || publicProfileReturnView === 'companyView') {
    publicProfileReturnView = document.querySelector('.app-view-active')?.id || 'connectView';
  }
  showView('companyView');
  window.scrollTo(0, 0);

  document.querySelectorAll('#coTabs .uni-tab').forEach(t => t.classList.remove('is-active'));
  document.querySelector(`#coTabs [data-co-tab="${opts.tab || 'overview'}"]`)?.classList.add('is-active');
  document.querySelectorAll('#coPanel-overview, #coPanel-posts, #coPanel-jobs, #coPanel-projects, #coPanel-team').forEach(p => p.classList.remove('is-active'));
  $(`coPanel-${opts.tab || 'overview'}`)?.classList.add('is-active');

  if ($('coName')) $('coName').textContent = 'Загрузка...';
  $('coPostComposer')?.classList.add('is-hidden');
  if ($('coCoverActions')) $('coCoverActions').innerHTML = '';
  coJobState.subTab = 'vacancies';
  coJobState.appsFilter = '';

  try {
    const d = await api(`/companies.php?action=detail&id=${currentCompanyID}`);
    companyData = d.company;
    isCompanyOwner = !!companyData.is_owner;
    coRenderHeader();
    coSwitchTab(opts.tab || 'overview');
  } catch (e) {
    if ($('coName')) $('coName').textContent = 'Не удалось загрузить';
  }
}
window.openCompanyPage = openCompanyPage;

function coSwitchTab(tab) {
  coState.tab = tab;
  document.querySelectorAll('[data-co-tab]').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.coTab === tab);
  });
  ['overview', 'posts', 'jobs', 'projects', 'team'].forEach(t => {
    $(`coPanel-${t}`)?.classList.toggle('is-active', t === tab);
  });
  if (tab === 'overview') coRenderOverview();
  else if (tab === 'posts') coLoadPosts();
  else if (tab === 'jobs') coLoadJobs();
  else if (tab === 'projects') coLoadProjects();
  else if (tab === 'team') coLoadTeam();
}

function coRenderHeader() {
  const c = companyData;
  if (!c) return;

  if ($('coName')) $('coName').textContent = c.company_name || 'Компания';
  $('coVerifiedBadge')?.classList.toggle('is-hidden', !c.verified);
  if ($('coTagline')) {
    $('coTagline').textContent = c.tagline || '';
    $('coTagline').classList.toggle('is-hidden', !c.tagline);
  }

  const city = coCleanText(c.city);
  const country = coCleanText(c.country_name);
  const cityCorrupted = !!(c.city && !city);

  const metaParts = [];
  if (c.industry) metaParts.push(coMetaSpan('building', c.industry));
  if (c.team_size) metaParts.push(coMetaSpan('people', `${c.team_size}+ человек`));
  else if (c.team_count) metaParts.push(coMetaSpan('people', `${c.team_count} на Mendflow`));
  if (city || country) metaParts.push(coMetaSpan('pin', [city, country].filter(Boolean).join(', ')));
  if (c.website) {
    const href = c.website.match(/^https?:\/\//) ? c.website : `https://${c.website}`;
    metaParts.push(coMetaSpan('globe', c.website.replace(/^https?:\/\//, ''), href));
  }
  if (c.founded_year) metaParts.push(coMetaSpan('calendar', `с ${c.founded_year}`));
  if ($('coMeta')) {
    let metaHtml = metaParts.join('');
    if (cityCorrupted && isCompanyOwner) {
      metaHtml += `<button type="button" class="co-meta-item co-location-hint" id="coCityHintBtn"><span class="co-meta-ico">${mfIco('pin', 14)}</span><span class="co-meta-text">+ Укажите город</span></button>`;
    }
    $('coMeta').innerHTML = metaHtml;
    $('coCityHintBtn')?.addEventListener('click', openCompanySettingsModal);
  }

  if ($('coCover')) {
    $('coCover').style.backgroundImage = c.cover
      ? `linear-gradient(180deg,rgba(0,0,0,.08),rgba(0,0,0,.25)),url('${esc(c.cover)}')`
      : '';
  }
  const logoEl = $('coLogo');
  if (logoEl) {
    if (c.logo) {
      logoEl.innerHTML = `<img src="${esc(c.logo)}" alt="">`;
    } else {
      logoEl.textContent = (c.company_name || 'C')[0].toUpperCase();
    }
    logoEl.classList.toggle('is-editable', isCompanyOwner);
    logoEl.title = isCompanyOwner ? 'Нажмите, чтобы изменить логотип' : '';
    logoEl.onclick = isCompanyOwner ? () => uploadCoImage('logo') : null;
  }
  if (isCompanyOwner && c.logo) syncAccountAvatarFromEntity(c.logo);

  const coverActs = $('coCoverActions');
  if (coverActs) {
    if (isCompanyOwner) {
      coverActs.innerHTML =
        `<button class="upf-cover-edit-btn" id="coCoverEditBtnOverlay" type="button">
           <svg class="cover-edit-ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></svg>
           Обложка
         </button>`;
      $('coCoverEditBtnOverlay')?.addEventListener('click', () => uploadCoImage('cover'));
    } else {
      coverActs.innerHTML = '';
    }
  }

  const acts = $('coHeaderActions');
  if (acts) {
    if (isCompanyOwner) {
      acts.innerHTML = `<button class="upf-btn-ghost" type="button" id="coEditBtn"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11.5 2.5a1.5 1.5 0 012.1 2.1l-8 8-3 .9.9-3 8-8z"/></svg> Редактировать</button>`;
      $('coEditBtn')?.addEventListener('click', openCompanySettingsModal);
    } else {
      acts.innerHTML = `
        <button class="btn-${c.is_following ? 'ghost' : 'primary'} btn-sm" id="coFollowBtn" type="button">${c.is_following ? '✓ Подписан' : '+ Подписаться'}</button>
        <button class="btn-ghost btn-sm" id="coMessageBtn" type="button">Написать</button>
        <button class="btn-ghost btn-sm" id="coVacanciesBtn" type="button">Вакансии</button>`;
      $('coFollowBtn')?.addEventListener('click', coToggleFollow);
      $('coMessageBtn')?.addEventListener('click', async () => {
        await ensureFriendsLoaded();
        if (!mfIsFriend(c.user_id)) {
          alert('Сообщения доступны только друзьям. Добавьте компанию в друзья через профиль владельца.');
          return;
        }
        openChatWith(c.user_id, c.company_name, { requireFriend: true });
      });
      $('coVacanciesBtn')?.addEventListener('click', () => coSwitchTab('jobs'));
    }
  }

  const trust = [];
  if (c.friends_here_count > 0) {
    trust.push(`<span class="co-trust-pill friends">${c.friends_here_count} ${c.friends_here_count === 1 ? 'друг работает' : 'друзей работают'} здесь</span>`);
  }
  const strip = $('coTrustStrip');
  if (strip) {
    strip.innerHTML = trust.join('');
    strip.classList.toggle('is-hidden', !trust.length);
  }

  const actStrip = $('coActivityStrip');
  if (actStrip) {
    const items = (c.activity || []).map(a => `<span class="co-activity-pill">${esc(a.text)}</span>`).join('');
    actStrip.innerHTML = items;
    actStrip.classList.toggle('is-hidden', !items);
  }

  if ($('coStats')) {
    const stats = [
      { n: c.followers || 0, l: 'Подписчиков' },
      { n: c.jobs_count || 0, l: 'Вакансий' },
      { n: c.projects_count || 0, l: 'Проектов' },
      { n: c.team_count || 0, l: 'В команде' },
    ];
    $('coStats').innerHTML = stats.map(s =>
      `<div class="uni-stat"><div class="uni-stat-n">${esc(String(s.n))}</div><div class="uni-stat-l">${esc(s.l)}</div></div>`
    ).join('');
  }
}

async function coToggleFollow() {
  if (!currentToken) { prjShowToast('Войдите, чтобы подписаться'); return; }
  const btn = $('coFollowBtn');
  try {
    const d = await api('/companies.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'follow', company_id: currentCompanyID }),
    });
    companyData.is_following = d.following;
    companyData.followers = d.followers;
    if (btn) {
      btn.className = `btn-${d.following ? 'ghost' : 'primary'} btn-sm`;
      btn.textContent = d.following ? '✓ Подписан' : '+ Подписаться';
    }
    const stat = $('coStats')?.querySelector('.uni-stat');
    if (stat) stat.querySelector('.uni-stat-n').textContent = String(d.followers);
    prjShowToast(d.following ? '✓ Подписались' : 'Отписались');
  } catch (e) {
    prjShowToast(e.message);
  }
}

function coRenderOverview() {
  const c = companyData;
  if (!c) return;

  const fp = $('coFriendsPanel');
  const fa = $('coFriendsAvatars');
  if (c.friends_here_count > 0 && fa) {
    fp?.classList.remove('is-hidden');
    if ($('coFriendsTitle')) $('coFriendsTitle').textContent = `${c.friends_here_count} ${c.friends_here_count === 1 ? 'твой друг работает здесь' : 'твоих друзей работают здесь'}`;
    fa.innerHTML = (c.friends_here || []).map(f => {
      const init = (f.name || '?')[0].toUpperCase();
      return `<button type="button" class="co-friend-chip" data-uid="${f.id}" title="${esc(f.name)}">
        ${f.avatar ? `<img src="${esc(f.avatar)}" alt="">` : init}
        <span>${esc(f.name.split(' ')[0])}</span>
      </button>`;
    }).join('');
    fa.querySelectorAll('[data-uid]').forEach(btn => {
      btn.addEventListener('click', () => openUserProfile({ db_id: +btn.dataset.uid, title: btn.title, avatar: null, tags: [] }));
    });
  } else {
    fp?.classList.add('is-hidden');
  }

  const proof = (c.preview?.projects || []).filter(p => (p.progress || 0) >= 50);
  const proofPanel = $('coProofPanel');
  const proofList = $('coProofList');
  if (proof.length && proofList) {
    proofPanel?.classList.remove('is-hidden');
    proofList.innerHTML = proof.slice(0, 3).map(p =>
      `<div class="co-proof-item"><strong>${esc(p.title)}</strong><span>${p.progress}% · ${p.member_count || 0} в команде</span></div>`
    ).join('');
  } else {
    proofPanel?.classList.add('is-hidden');
  }

  coRenderPreviewJobs((c.preview?.jobs || []).slice(0, 3), $('coPreviewJobs'), true);
  coRenderPreviewPosts((c.preview?.posts || []).slice(0, 3), $('coPreviewPosts'));
  coRenderPreviewProjects((c.preview?.projects || []).slice(0, 3), $('coPreviewProjects'), true);
}

function coRenderCompanyPostArticle(p, { snippet = false } = {}) {
  p = coNormalizeCompanyPost(p);
  const attachment = mfMediaHtml(p.attachment_url || p.image_url, { mt: !!p.text });
  const author = esc(p.author_name);
  if (snippet) {
    return `<article class="co-post-snippet panel">
      ${p.text ? `<p>${mfText(p.text)}</p>` : ''}
      ${attachment}
      <span class="co-snippet-meta">${author ? `${author} · ` : ''}${esc(p.time_ago || '')}</span>
    </article>`;
  }
  return `<article class="social-post panel">
    <div class="co-post-head"><strong>${author}</strong><span>${esc(p.time_ago || '')}</span></div>
    ${p.text ? `<p class="co-post-text">${mfText(p.text)}</p>` : ''}
    ${attachment}
  </article>`;
}

function coSyncCompanyPostsUI(posts) {
  if (companyData) {
    companyData.posts_count = posts.length;
    companyData.preview = companyData.preview || {};
    companyData.preview.posts = posts.slice(0, 3);
    const statPosts = $('coStats')?.querySelectorAll('.uni-stat')[1]?.querySelector('.uni-stat-n');
    if (statPosts) statPosts.textContent = String(posts.length);
  }
  coRenderPreviewPosts(posts.slice(0, 3), $('coPreviewPosts'));
}

function coBumpFeedAfterCompanyPost() {
  try {
    if (window.MF_CACHE && typeof feedCacheKey === 'function') {
      window.MF_CACHE.invalidate(feedCacheKey(1));
    }
    const ws = $('workspaceView');
    if (ws && !ws.classList.contains('is-hidden') && typeof loadFeed === 'function') {
      loadFeed(1, false);
    }
  } catch (e) {}
}

function coRenderPreviewPosts(posts, el) {
  if (!el) return;
  posts = (posts || []).slice(0, 3);
  if (!posts.length) {
    el.innerHTML = coEmptyHtml('feed', 'Пока нет постов', 'Компания ещё не делилась новостями — загляните позже');
    return;
  }
  el.innerHTML = posts.map(p => coRenderCompanyPostArticle(p, { snippet: true })).join('');
}

function coRenderJobsHeader() {
  const head = $('coJobsHeadActions');
  if (!head) return;
  head.innerHTML = '';
  if (!isCompanyOwner) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn-primary btn-sm';
  btn.textContent = '+ Вакансия';
  btn.addEventListener('click', () => {
    if (typeof careerOpenCreateModal === 'function') careerOpenCreateModal();
  });
  head.appendChild(btn);
}

function coSwitchJobsSubTab(tab) {
  coJobState.subTab = tab;
  document.querySelectorAll('[data-co-jobs-tab]').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.coJobsTab === tab);
  });
  $('coJobsOwnerTabs')?.classList.toggle('is-hidden', !isCompanyOwner);
  $('coJobsVacanciesPanel')?.classList.toggle('is-hidden', tab !== 'vacancies');
  $('coJobsAppsPanel')?.classList.toggle('is-hidden', tab !== 'applications');
  $('coJobFilters')?.classList.toggle('is-hidden', isCompanyOwner && tab === 'applications');
  if (tab === 'vacancies') coLoadJobsVacancies();
  else coLoadJobApplications();
}

async function coRefreshTeamAfterHire() {
  if (coState.tab === 'team') coLoadTeam();
  if (!currentCompanyID) return;
  try {
    const d = await api(`/companies.php?action=team&id=${currentCompanyID}`);
    const team = d.team || [];
    if (companyData) {
      companyData.team_count = team.length;
      const stat = $('coStats')?.querySelectorAll('.uni-stat')[3];
      if (stat) stat.querySelector('.uni-stat-n').textContent = String(team.length);
    }
  } catch (e) {}
}

function coAppsEmptyHtml() {
  return coEmptyHtml('people', 'Нет активных откликов', 'Новые отклики появятся здесь — после принятия или отклонения кандидат уйдёт из списка');
}

async function careerSetApplicationStatus(a, row, status) {
  const sel = row.querySelector('.career-app-status-select');
  const prev = a.status;
  if (sel) sel.disabled = true;
  row.querySelectorAll('.career-app-accept-btn, .career-app-reject-btn').forEach(b => { b.disabled = true; });
  try {
    await api('/jobs.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'handle_application', id: a.id, status }),
    });
    a.status = status;
    if (status === 'accepted') {
      prjShowToast('✓ Кандидат принят и добавлен в команду');
      coRefreshTeamAfterHire();
    } else if (status === 'rejected') {
      prjShowToast('Отклик отклонён');
    } else {
      prjShowToast('✓ Статус обновлён');
      if (typeof coRefreshJobsIfOpen === 'function') coRefreshJobsIfOpen();
      if (careerState.tab === 'company') careerLoadCompanyApps();
      return;
    }
    row.style.transition = 'opacity .25s ease, transform .25s ease';
    row.style.opacity = '0';
    row.style.transform = 'translateX(16px)';
    setTimeout(() => {
      row.remove();
      const list = row.parentElement;
      if (list && !list.querySelector('.career-app-row')) {
        list.innerHTML = typeof coAppsEmptyHtml === 'function'
          ? coAppsEmptyHtml()
          : '<div class="career-empty panel">Нет активных откликов</div>';
      }
    }, 260);
    coLoadJobsAppsBadge();
    if (careerState.tab === 'company') careerLoadCompanyApps();
    if (currentToken && isCompanyOwner) {
      api('/jobs.php?action=my_vacancies').then(d => {
        coJobState.vacancies = d.vacancies || [];
        coPopulateJobsAppsFilter(coJobState.vacancies);
        if (coState.tab === 'jobs' && coJobState.subTab === 'vacancies') coLoadJobsVacancies();
      }).catch(() => {});
    }
  } catch (e) {
    if (sel) { sel.disabled = false; sel.value = prev; }
    row.querySelectorAll('.career-app-accept-btn, .career-app-reject-btn').forEach(b => { b.disabled = false; });
    prjShowToast(e.message);
  }
}

function coRefreshJobsIfOpen() {
  if (coState.tab !== 'jobs') return;
  coRenderJobsHeader();
  if (isCompanyOwner) {
    if (coJobState.subTab === 'applications') coLoadJobApplications();
    else coLoadJobsVacancies();
  } else {
    coLoadJobsVacancies();
  }
}

function coOpenVacancyApps(vacancyId) {
  coJobState.subTab = 'applications';
  coJobState.appsFilter = String(vacancyId || '');
  if ($('coJobsAppsFilter')) $('coJobsAppsFilter').value = coJobState.appsFilter;
  coSwitchJobsSubTab('applications');
}

function coRenderVisitorJobCard(j) {
  return careerRenderVacancyCard(j, { hideCompany: true, compact: true });
}

function coRenderOwnerJobCard(v) {
  return careerRenderVacancyCard(v, { companyMode: true });
}

function coRenderPreviewJobs(jobs, el, linkDetail) {
  if (!el) return;
  jobs = (jobs || []).slice(0, 3);
  if (!jobs.length) {
    el.innerHTML = coEmptyHtml('people', 'Нет открытых вакансий', isCompanyOwner
      ? 'Создайте первую вакансию — студенты Mendflow смогут откликнуться'
      : 'Сейчас компания не ищет сотрудников — подпишитесь, чтобы не пропустить');
    return;
  }
  el.innerHTML = '';
  jobs.forEach(j => {
    el.appendChild(linkDetail && isCompanyOwner ? coRenderOwnerJobCard(j) : coRenderVisitorJobCard(j));
  });
}

async function coLoadJobsVacancies() {
  const list = $('coJobsList');
  if (!list) return;
  list.innerHTML = '<div class="prj-loading">Загрузка...</div>';
  coRenderJobsHeader();
  $('coJobsOwnerTabs')?.classList.toggle('is-hidden', !isCompanyOwner);
  try {
    if (isCompanyOwner) {
      const d = await api('/jobs.php?action=my_vacancies');
      let vacancies = d.vacancies || [];
      coJobState.vacancies = vacancies;
      const role = $('coJobRoleFilter')?.value.trim().toLowerCase() || '';
      const fmt = $('coJobFormatFilter')?.value || '';
      if (role) {
        vacancies = vacancies.filter(v =>
          (v.title || '').toLowerCase().includes(role)
          || (v.specialization || '').toLowerCase().includes(role)
        );
      }
      if (fmt) vacancies = vacancies.filter(v => v.work_format === fmt);
      coPopulateJobsAppsFilter(vacancies);
      list.innerHTML = '';
      if (!vacancies.length) {
        list.innerHTML = coEmptyHtml('people', 'Нет вакансий', 'Создайте вакансию — отклики появятся здесь');
        return;
      }
      vacancies.forEach(v => list.appendChild(coRenderOwnerJobCard(v)));
      coLoadJobsAppsBadge();
      return;
    }
    const role = $('coJobRoleFilter')?.value.trim() || '';
    const fmt = $('coJobFormatFilter')?.value || '';
    const qs = new URLSearchParams({ action: 'jobs', id: String(currentCompanyID) });
    if (role) qs.set('role', role);
    if (fmt) qs.set('work_format', fmt);
    const d = await api(`/companies.php?${qs}`);
    list.innerHTML = '';
    const jobs = d.jobs || [];
    if (!jobs.length) {
      list.innerHTML = coEmptyHtml('people', 'Нет открытых вакансий', 'Сейчас компания не ищет сотрудников');
      return;
    }
    jobs.forEach(j => list.appendChild(coRenderVisitorJobCard(j)));
  } catch (e) {
    list.innerHTML = coEmptyHtml('target', 'Не удалось загрузить', e.message || 'Попробуйте обновить страницу');
  }
}

function coPopulateJobsAppsFilter(vacancies) {
  const sel = $('coJobsAppsFilter');
  if (!sel) return;
  const cur = coJobState.appsFilter || sel.value || '';
  sel.innerHTML = '<option value="">Все вакансии</option>' + vacancies.map(v => {
    const n = careerActiveAppsCount(v);
    return `<option value="${v.id}">${esc(v.title)}${n ? ` (${n})` : ''}</option>`;
  }).join('');
  sel.value = cur;
}

async function coLoadJobsAppsBadge() {
  const badge = $('coJobsAppsBadge');
  if (!isCompanyOwner || !badge) return;
  try {
    const d = await api('/jobs.php?action=company_applications');
    const apps = d.applications || [];
    const pending = apps.filter(a => a.status === 'pending' || a.status === 'reviewing').length;
    badge.textContent = String(pending || apps.length);
    badge.classList.toggle('is-hidden', !apps.length);
  } catch (e) {
    badge.classList.add('is-hidden');
  }
}

async function coLoadJobApplications() {
  const list = $('coJobsAppsList');
  if (!list || !isCompanyOwner) return;
  list.innerHTML = '<div class="prj-loading">Загрузка...</div>';
  coRenderJobsHeader();
  $('coJobsOwnerTabs')?.classList.toggle('is-hidden', false);
  try {
    const vacancyId = coJobState.appsFilter || $('coJobsAppsFilter')?.value || '';
    const qs = new URLSearchParams({ action: 'company_applications', scope: 'active' });
    if (vacancyId) qs.set('vacancy_id', vacancyId);
    const d = await api(`/jobs.php?${qs}`);
    const apps = d.applications || [];
    list.innerHTML = '';
    if (!apps.length) {
      list.innerHTML = coAppsEmptyHtml();
      coLoadJobsAppsBadge();
      return;
    }
    apps.forEach(a => list.appendChild(careerRenderApplicationRow(a)));
    coLoadJobsAppsBadge();
  } catch (e) {
    list.innerHTML = coEmptyHtml('target', 'Не удалось загрузить отклики', e.message || 'Попробуйте обновить страницу');
  }
}

async function coLoadJobs() {
  if (isCompanyOwner && coJobState.subTab === 'applications') {
    coSwitchJobsSubTab('applications');
    return;
  }
  coJobState.subTab = 'vacancies';
  coSwitchJobsSubTab('vacancies');
}

function coRenderPreviewProjects(projects, el, clickable) {
  if (!el) return;
  projects = (projects || []).slice(0, 3);
  if (!projects.length) {
    el.innerHTML = coEmptyHtml('rocket', 'Публичных проектов пока нет', 'Когда компания опубликует проекты, они появятся здесь');
    return;
  }
  el.innerHTML = '';
  projects.forEach(p => {
    const card = document.createElement('article');
    card.className = 'co-project-snippet panel';
    card.innerHTML = `
      <strong>${esc(p.title)}</strong>
      <p class="co-snippet-meta">${esc(p.stage || p.category || '')} · ${p.progress || 0}% · ${p.member_count || 0} чел.</p>
      <div class="co-progress-bar"><i style="width:${Math.min(100, p.progress || 0)}%"></i></div>`;
    if (clickable) {
      card.style.cursor = 'pointer';
      card.addEventListener('click', () => { if (typeof prjOpenProject === 'function') prjOpenProject(p.id); });
    }
    el.appendChild(card);
  });
}

async function coLoadPosts() {
  const feed = $('coPostFeed');
  if (!feed) return;
  feed.innerHTML = '<div class="prj-loading">Загрузка...</div>';
  $('coPostComposer')?.classList.toggle('is-hidden', !isCompanyOwner);
  try {
    const d = await api(`/companies.php?action=posts&id=${currentCompanyID}`);
    const posts = d.posts || [];
    coSyncCompanyPostsUI(posts);
    if (!posts.length) {
      feed.innerHTML = coEmptyHtml('feed', 'Лента пуста', 'Компания ещё не делилась новостями — будьте первым, кто узнает об обновлениях');
      return;
    }
    coRenderCompanyPostsFeed(posts, feed);
  } catch (e) {
    feed.innerHTML = coEmptyHtml('target', 'Не удалось загрузить', e.message || 'Попробуйте обновить страницу');
  }
}

async function coLoadProjects() {
  const grid = $('coProjectsGrid');
  if (!grid) return;
  grid.innerHTML = '<div class="prj-loading">Загрузка...</div>';
  try {
    const d = await api(`/companies.php?action=projects&id=${currentCompanyID}`);
    const projects = d.projects || [];
    grid.innerHTML = '';
    if (!projects.length) {
      grid.innerHTML = coEmptyHtml('rocket', 'Пока нет публичных проектов', 'Компания может опубликовать проекты позже');
      return;
    }
    coRenderPreviewProjects(projects, grid, true);
  } catch (e) {
    grid.innerHTML = coEmptyHtml('target', 'Не удалось загрузить', e.message || 'Попробуйте обновить страницу');
  }
}

async function coLoadTeam() {
  const grid = $('coTeamGrid');
  if (!grid) return;
  grid.innerHTML = '<div class="prj-loading">Загрузка...</div>';
  try {
    const d = await api(`/companies.php?action=team&id=${currentCompanyID}`);
    const team = d.team || [];
    if (!team.length) {
      grid.innerHTML = coEmptyHtml('people', 'Команда пока пуста', 'Сотрудники ещё не привязали профиль Mendflow к этой компании');
      return;
    }
    grid.innerHTML = team.map(m => {
      const init = (m.name || '?')[0].toUpperCase();
      return `
        <article class="co-team-card panel" data-uid="${m.id}">
          <div class="co-team-av">${m.avatar ? `<img src="${esc(m.avatar)}" alt="">` : init}</div>
          <div><strong>${esc(m.name)}</strong>
          <p class="co-snippet-meta">${esc([m.specialty, m.city].filter(Boolean).join(' · '))}</p></div>
        </article>`;
    }).join('');
    grid.querySelectorAll('[data-uid]').forEach(card => {
      card.addEventListener('click', () => {
        const m = team.find(x => String(x.id) === card.dataset.uid);
        if (m) openUserProfile({ db_id: m.id, title: m.name, avatar: m.avatar, tags: [] });
      });
    });
  } catch (e) {
    grid.innerHTML = coEmptyHtml('target', 'Не удалось загрузить', e.message || 'Попробуйте обновить страницу');
  }
}

function openCompanySettingsModal() {
  if (!companyData) return;
  if ($('coSetName')) $('coSetName').value = companyData.company_name || '';
  if ($('coSetTagline')) $('coSetTagline').value = companyData.tagline || '';
  if ($('coSetIndustry')) $('coSetIndustry').value = companyData.industry || '';
  if ($('coSetTeamSize')) $('coSetTeamSize').value = companyData.team_size || '';
  if ($('coSetCity')) $('coSetCity').value = coCleanText(companyData.city);
  if ($('coSetCountry')) $('coSetCountry').value = coCleanText(companyData.country_name);
  if ($('coSetWebsite')) $('coSetWebsite').value = companyData.website || '';
  if ($('coSetFounded')) $('coSetFounded').value = companyData.founded_year || '';
  if ($('coSetDesc')) $('coSetDesc').value = companyData.description || '';
  openModal('modalCoSettings');
}

async function saveCompanySettings() {
  if (!companyData || !isCompanyOwner) return;
  const name = $('coSetName')?.value.trim();
  if (!name) return alert('Введите название компании');
  try {
    const d = await api('/companies.php', {
      method: 'POST',
      body: JSON.stringify({
        action: 'update',
        company_name: name,
        tagline: $('coSetTagline')?.value.trim() || '',
        industry: $('coSetIndustry')?.value.trim() || '',
        team_size: $('coSetTeamSize')?.value || '',
        city: $('coSetCity')?.value.trim() || '',
        country_name: $('coSetCountry')?.value.trim() || '',
        website: $('coSetWebsite')?.value.trim() || '',
        founded_year: $('coSetFounded')?.value || '',
        description: $('coSetDesc')?.value.trim() || '',
      }),
    });
    companyData = d.company;
    closeModal('modalCoSettings');
    coRenderHeader();
    coRenderOverview();
    if (typeof mfToast === 'function') mfToast('Профиль компании обновлён', 'success');
    else prjShowToast('✓ Профиль обновлён');
  } catch (e) {
    alert(e.message);
  }
}

function uploadCoImage(type) {
  if (!isCompanyOwner || !currentToken) return;
  const inputId = `_coImgInput_${type}`;
  let inp = document.getElementById(inputId);
  if (!inp) {
    inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.id = inputId;
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.addEventListener('change', async () => {
      const file = inp.files?.[0];
      if (!file) return;
      const btn = $('coCoverEditBtnOverlay');
      const prevHtml = btn?.innerHTML;
      if (btn) { btn.textContent = 'Загрузка...'; btn.disabled = true; }
      try {
        const fd = new FormData();
        fd.append('image', file);
        const up = await fetch(getMfApiBase() + '/upload.php', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + currentToken },
          body: fd,
        });
        const upData = await parseJsonResponse(up, 'upload.php');
        if (!upData.url) throw new Error(upData.error || 'Ошибка загрузки');

        const payload = { action: 'update' };
        payload[type] = upData.url;
        const d = await api('/companies.php', { method: 'POST', body: JSON.stringify(payload) });
        companyData = d.company;
        coRenderHeader();
        if (type === 'logo' && d.company?.logo) syncAccountAvatarFromEntity(d.company.logo);
        if (typeof mfToast === 'function') mfToast(type === 'cover' ? 'Обложка обновлена' : 'Логотип обновлён', 'success');
        else prjShowToast('✓ Сохранено');
      } catch (e) {
        alert(e.message);
      } finally {
        if (btn && prevHtml) {
          btn.innerHTML = prevHtml;
          btn.disabled = false;
        } else if (btn) {
          btn.disabled = false;
        }
        inp.value = '';
      }
    });
  }
  inp.click();
}

function coClearPostAttachment() {
  const inp = $('coPostAttachmentInput');
  const prev = $('coPostAttachmentPreview');
  if (inp) inp.value = '';
  if (prev) prev.innerHTML = '';
}

function coShowPostAttachmentPreview(file) {
  const prev = $('coPostAttachmentPreview');
  if (!prev || !file) return;
  const url = URL.createObjectURL(file);
  const isVid = file.type.startsWith('video/');
  const media = isVid
    ? `<video src="${url}" controls playsinline style="max-width:100%;max-height:240px;border-radius:12px;display:block;"></video>`
    : `<img src="${url}" alt="" style="max-width:100%;max-height:240px;border-radius:12px;display:block;object-fit:contain;">`;
  prev.innerHTML = `<div class="co-post-preview-wrap">${media}<button type="button" class="co-post-preview-remove" title="Убрать">✕</button></div>`;
  prev.querySelector('.co-post-preview-remove')?.addEventListener('click', coClearPostAttachment);
}

async function coSubmitPost() {
  const text = $('coPostText')?.value.trim() || '';
  const file = $('coPostAttachmentInput')?.files?.[0];
  if (!text && !file) {
    prjShowToast('Добавьте текст, фото или видео');
    return;
  }
  const btn = $('coPostSubmitBtn');
  const prevLabel = btn?.textContent || 'Опубликовать';
  if (btn) { btn.disabled = true; btn.textContent = 'Публикуем...'; }
  try {
    let attachmentUrl = null;
    let attachmentKind = null;
    if (file) {
      const isVid = file.type.startsWith('video/');
      const maxBytes = isVid ? 50 * 1024 * 1024 : 25 * 1024 * 1024;
      if (file.size > maxBytes) {
        prjShowToast(isVid ? 'Видео слишком большое (макс 50 МБ)' : 'Фото слишком большое (макс 25 МБ)');
        return;
      }
      const fd = new FormData();
      fd.append('image', file);
      const up = await fetch(`${getMfApiBase()}/upload.php`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${currentToken}` },
        body: fd,
      });
      const ud = await parseJsonResponse(up, 'upload.php');
      if (!ud.url) throw new Error(ud.error || 'Не удалось загрузить файл');
      attachmentUrl = ud.url;
      attachmentKind = ud.kind || (isVid ? 'video' : 'image');
    }
    await api('/companies.php', {
      method: 'POST',
      body: JSON.stringify({
        action: 'create_post',
        text,
        attachment_url: attachmentUrl,
        attachment_kind: attachmentKind,
      }),
    });
    $('coPostText').value = '';
    coClearPostAttachment();
    prjShowToast('✓ Опубликовано');
    const postsData = await api(`/companies.php?action=posts&id=${currentCompanyID}`);
    const posts = postsData.posts || [];
    coSyncCompanyPostsUI(posts);
    if (coState.tab === 'posts') {
      if (!posts.length) {
        $('coPostFeed').innerHTML = coEmptyHtml('feed', 'Лента пуста', 'Компания ещё не делилась новостями — будьте первым, кто узнает об обновлениях');
      } else {
        coRenderCompanyPostsFeed(posts, $('coPostFeed'));
      }
    }
    coBumpFeedAfterCompanyPost();
  } catch (e) {
    prjShowToast(e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = prevLabel; }
  }
}

function attachCompanyView() {
  $('coViewBackButton')?.addEventListener('click', () => showView(publicProfileReturnView || 'connectView'));
  document.querySelectorAll('[data-co-tab]').forEach(btn => {
    btn.addEventListener('click', () => coSwitchTab(btn.dataset.coTab));
  });
  $('coGoPosts')?.addEventListener('click', () => coSwitchTab('posts'));
  $('coGoJobs')?.addEventListener('click', () => coSwitchTab('jobs'));
  $('coGoProjects')?.addEventListener('click', () => coSwitchTab('projects'));
  $('coPostSubmitBtn')?.addEventListener('click', coSubmitPost);
  $('coPostAttachmentInput')?.addEventListener('change', e => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isVid = file.type.startsWith('video/');
    const maxBytes = isVid ? 50 * 1024 * 1024 : 25 * 1024 * 1024;
    if (file.size > maxBytes) {
      prjShowToast(isVid ? 'Видео слишком большое (макс 50 МБ)' : 'Фото слишком большое (макс 25 МБ)');
      e.target.value = '';
      return;
    }
    coShowPostAttachmentPreview(file);
  });
  $('coPostText')?.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      coSubmitPost();
    }
  });
  window.MF_EMOJI?.attachAll?.();
  $('coJobRoleFilter')?.addEventListener('input', () => {
    clearTimeout(coState._jobTimer);
    coState._jobTimer = setTimeout(() => {
      if (isCompanyOwner && coJobState.subTab === 'applications') return;
      coLoadJobsVacancies();
    }, 350);
  });
  $('coJobFormatFilter')?.addEventListener('change', () => {
    if (isCompanyOwner && coJobState.subTab === 'applications') return;
    coLoadJobsVacancies();
  });
  document.querySelectorAll('[data-co-jobs-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.dataset.coJobsTab === 'applications') coJobState.appsFilter = '';
      coSwitchJobsSubTab(btn.dataset.coJobsTab);
    });
  });
  $('coJobsAppsFilter')?.addEventListener('change', e => {
    coJobState.appsFilter = e.target.value || '';
    clearTimeout(coJobState._appsTimer);
    coJobState._appsTimer = setTimeout(coLoadJobApplications, 200);
  });
  $('saveCoSettingsBtn')?.addEventListener('click', saveCompanySettings);
  $('coSettingsLogoutBtn')?.addEventListener('click', doLogout);
}

function syncSelectIcon(selId, iconId, dataMap, type) {
  const sel = $(selId), ic = $(iconId); if (!sel || !ic) return;
  function upd(){
    const d=dataMap[sel.value];
    if(d){ic.textContent=d.short;ic.style.cssText=`background:${d.bg};color:${d.color};font-size:11px;font-weight:700`;}
    else{ic.innerHTML=type==='uni'?'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 10v6M2 10l10-5 10 5"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>':'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2"/></svg>';ic.style.cssText='';}
  }
  sel.addEventListener('change',upd); upd();
}


/* ═══════════════════════════════════════════════════════════
   AUTOCOMPLETE — Университеты (ROR API) + Компании (Clearbit)
═══════════════════════════════════════════════════════════ */

// Popular universities shown on focus (before user types)
var MF_UNI_POPULAR = [
  { name: 'Astana IT University', short: 'AI', country: 'Kazakhstan', bg: '#e0e7ff', color: '#3730a3' },
  { name: 'Nazarbayev University', short: 'NU', country: 'Kazakhstan', bg: '#dbeafe', color: '#1d4ed8' },
  { name: 'KIMEP University', short: 'KI', country: 'Kazakhstan', bg: '#dbeafe', color: '#1e3a5f' },
  { name: 'KBTU', short: 'KB', country: 'Kazakhstan', bg: '#ede9fe', color: '#4c1d95' },
  { name: 'SDU University', short: 'SD', country: 'Kazakhstan', bg: '#ffedd5', color: '#7c2d12' },
  { name: 'Massachusetts Institute of Technology', short: 'MI', country: 'United States', bg: '#fee2e2', color: '#991b1b' },
  { name: 'Stanford University', short: 'ST', country: 'United States', bg: '#dcfce7', color: '#14532d' },
  { name: 'University of Cambridge', short: 'CA', country: 'United Kingdom', bg: '#e0f2fe', color: '#0c4a6e' },
  { name: 'ETH Zurich', short: 'ET', country: 'Switzerland', bg: '#f3e8ff', color: '#7e22ce' },
  { name: 'Technische Universität Berlin', short: 'TU', country: 'Germany', bg: '#fef3c7', color: '#92400e' },
];

var MF_JOB_POPULAR = [
  { name: 'Kaspi.kz', domain: 'kaspi.kz', bg: '#ffedd5', color: '#c2410c' },
  { name: 'Kolesa Group', domain: 'kolesa.kz', bg: '#dcfce7', color: '#15803d' },
  { name: 'Google', domain: 'google.com', bg: '#dcfce7', color: '#166534' },
  { name: 'Apple', domain: 'apple.com', bg: '#f3f4f6', color: '#111827' },
  { name: 'Microsoft', domain: 'microsoft.com', bg: '#dbeafe', color: '#1d4ed8' },
  { name: 'Meta', domain: 'meta.com', bg: '#ede9fe', color: '#4c1d95' },
  { name: 'Yandex', domain: 'yandex.ru', bg: '#fef3c7', color: '#92400e' },
  { name: 'EPAM Systems', domain: 'epam.com', bg: '#dbeafe', color: '#1d4ed8' },
  { name: 'Beeline', domain: 'beeline.kz', bg: '#fef9c3', color: '#a16207' },
  { name: 'Jusan Bank', domain: 'jusan.kz', bg: '#e0f2fe', color: '#0c4a6e' },
];

function mfInterestOptionsHtml() {
  return `<option value="">Выбери интерес</option>
    <optgroup label="Технологии">
      <option value="frontend">Frontend Development</option>
      <option value="backend">Backend Development</option>
      <option value="mobile">Mobile Development</option>
      <option value="devops">DevOps / Cloud</option>
      <option value="cybersecurity">Cybersecurity</option>
      <option value="ai">AI / Machine Learning</option>
      <option value="data">Data Science</option>
      <option value="blockchain">Blockchain / Web3</option>
      <option value="gamedev">Game Development</option>
      <option value="embedded">Embedded / IoT</option>
      <option value="qa">QA / Testing</option>
    </optgroup>
    <optgroup label="Дизайн">
      <option value="design">UX/UI Design</option>
      <option value="graphic">Graphic Design</option>
      <option value="motion">Motion Design</option>
      <option value="product-design">Product Design</option>
      <option value="3d">3D / CGI</option>
    </optgroup>
    <optgroup label="Бизнес">
      <option value="product">Product Management</option>
      <option value="marketing">Marketing</option>
      <option value="startup">Стартапы / Бизнес</option>
      <option value="finance">Финансы / Инвестиции</option>
      <option value="sales">Продажи</option>
      <option value="hr">HR / Рекрутинг</option>
      <option value="consulting">Консалтинг</option>
      <option value="operations">Операции / Supply Chain</option>
    </optgroup>
    <optgroup label="Наука и образование">
      <option value="research">Research / Исследования</option>
      <option value="science">Естественные науки</option>
      <option value="math">Математика / Статистика</option>
      <option value="medicine">Медицина / Здоровье</option>
      <option value="law">Право</option>
      <option value="education">Образование</option>
      <option value="psychology">Психология</option>
      <option value="sociology">Социология</option>
    </optgroup>
    <optgroup label="Творчество">
      <option value="photography">Фотография</option>
      <option value="video">Видеопроизводство</option>
      <option value="music">Музыка</option>
      <option value="writing">Писательство / Контент</option>
      <option value="art">Изобразительное искусство</option>
      <option value="fashion">Мода / Стиль</option>
    </optgroup>
    <optgroup label="Спорт и lifestyle">
      <option value="sports">Спорт</option>
      <option value="travel">Путешествия</option>
      <option value="environment">Экология / ESG</option>
      <option value="social">Социальные проекты</option>
      <option value="volunteering">Волонтёрство</option>
    </optgroup>`;
}

var MF_COUNTRY_GROUPS = [
  { label: 'Центральная Азия и СНГ', items: [
    ['🇰🇿','Казахстан'],['🇺🇿','Узбекистан'],['🇰🇬','Кыргызстан'],['🇹🇯','Таджикистан'],
    ['🇹🇲','Туркменистан'],['🇦🇿','Азербайджан'],['🇦🇲','Армения'],['🇬🇪','Грузия'],
    ['🇷🇺','Россия'],['🇺🇦','Украина'],['🇧🇾','Беларусь'],['🇲🇩','Молдова'],
    ['🇱🇻','Латвия'],['🇱🇹','Литва'],['🇪🇪','Эстония'],
  ]},
  { label: 'Европа', items: [
    ['🇩🇪','Германия'],['🇫🇷','Франция'],['🇬🇧','Великобритания'],['🇮🇪','Ирландия'],
    ['🇳🇱','Нидерланды'],['🇧🇪','Бельгия'],['🇱🇺','Люксембург'],['🇨🇭','Швейцария'],
    ['🇦🇹','Австрия'],['🇮🇹','Италия'],['🇪🇸','Испания'],['🇵🇹','Португалия'],['🇬🇷','Греция'],['🇨🇾','Кипр'],['🇲🇹','Мальта'],
    ['🇵🇱','Польша'],['🇨🇿','Чехия'],['🇸🇰','Словакия'],['🇭🇺','Венгрия'],
    ['🇷🇴','Румыния'],['🇧🇬','Болгария'],['🇭🇷','Хорватия'],['🇸🇮','Словения'],
    ['🇷🇸','Сербия'],['🇧🇦','Босния и Герцеговина'],['🇲🇰','Северная Македония'],['🇦🇱','Албания'],
    ['🇲🇪','Черногория'],['🇽🇰','Косово'],['🇳🇴','Норвегия'],['🇸🇪','Швеция'],
    ['🇩🇰','Дания'],['🇫🇮','Финляндия'],['🇮🇸','Исландия'],['🇹🇷','Турция'],
    ['🇲🇨','Монако'],['🇦🇩','Андорра'],['🇱🇮','Лихтенштейн'],
  ]},
  { label: 'Ближний Восток', items: [
    ['🇦🇪','ОАЭ'],['🇸🇦','Саудовская Аравия'],['🇶🇦','Катар'],['🇧🇭','Бахрейн'],
    ['🇰🇼','Кувейт'],['🇴🇲','Оман'],['🇮🇱','Израиль'],['🇯🇴','Иордания'],
    ['🇱🇧','Ливан'],['🇮🇶','Ирак'],['🇮🇷','Иран'],['🇾🇪','Йемен'],
    ['🇸🇾','Сирия'],['🇵🇸','Палестина'],
  ]},
  { label: 'Азия', items: [
    ['🇨🇳','Китай'],['🇯🇵','Япония'],['🇰🇷','Южная Корея'],['🇰🇵','Северная Корея'],
    ['🇹🇼','Тайвань'],['🇭🇰','Гонконг'],['🇲🇴','Макао'],['🇲🇳','Монголия'],
    ['🇮🇳','Индия'],['🇵🇰','Пакистан'],['🇧🇩','Бангладеш'],
    ['🇱🇰','Шри-Ланка'],['🇳🇵','Непал'],['🇧🇹','Бутан'],['🇲🇲','Мьянма'],['🇹🇭','Таиланд'],
    ['🇻🇳','Вьетнам'],['🇰🇭','Камбоджа'],['🇱🇦','Лаос'],['🇮🇩','Индонезия'],
    ['🇲🇾','Малайзия'],['🇸🇬','Сингапур'],['🇵🇭','Филиппины'],['🇧🇳','Бруней'],
  ]},
  { label: 'Америка', items: [
    ['🇺🇸','США'],['🇨🇦','Канада'],['🇲🇽','Мексика'],['🇧🇷','Бразилия'],
    ['🇦🇷','Аргентина'],['🇨🇱','Чили'],['🇨🇴','Колумбия'],['🇵🇪','Перу'],
    ['🇻🇪','Венесуэла'],['🇪🇨','Эквадор'],['🇺🇾','Уругвай'],['🇵🇾','Парагвай'],
    ['🇧🇴','Боливия'],['🇨🇷','Коста-Рика'],['🇵🇦','Панама'],['🇨🇺','Куба'],
    ['🇩🇴','Доминиканская Республика'],['🇯🇲','Ямайка'],['🇬🇹','Гватемала'],
  ]},
  { label: 'Африка', items: [
    ['🇿🇦','ЮАР'],['🇪🇬','Египет'],['🇳🇬','Нигерия'],['🇰🇪','Кения'],
    ['🇪🇹','Эфиопия'],['🇬🇭','Гана'],['🇹🇿','Танзания'],['🇲🇦','Марокко'],
    ['🇩🇿','Алжир'],['🇹🇳','Тунис'],['🇺🇬','Уганда'],['🇷🇼','Руанда'],
    ['🇸🇳','Сенегал'],['🇨🇲','Камерун'],['🇿🇼','Зимбабве'],['🇿🇲','Замбия'],
    ['🇲🇿','Мозамбик'],['🇦🇴','Ангола'],['🇧🇼','Ботсвана'],['🇳🇦','Намибия'],
  ]},
  { label: 'Океания', items: [
    ['🇦🇺','Австралия'],['🇳🇿','Новая Зеландия'],['🇫🇯','Фиджи'],['🇵🇬','Папуа — Новая Гвинея'],
  ]},
];

function mfCountryOptionsHtml() {
  const seen = new Set();
  let html = '<option value="">Выбери страну</option>';
  for (const group of MF_COUNTRY_GROUPS) {
    html += `<optgroup label="${group.label}">`;
    for (const [flag, name] of group.items) {
      const key = `${flag}|${name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      html += `<option value="${flag}|${name}">${flag} ${name}</option>`;
    }
    html += '</optgroup>';
  }
  return html;
}

var MF_EXTRA_SPECIALTIES = [
  'Robotics','Mechatronics','Nanotechnology','Quantum Computing','Cloud Computing',
  'Network Engineering','Systems Engineering','Bioinformatics','Computational Biology',
  'Neuroscience','Genetics','Public Policy','Urban Planning','Real Estate',
  'Hospitality Management','Event Management','Actuarial Science','Risk Management',
  'International Relations','Anthropology','Archaeology','Religious Studies',
  'Russian Language & Literature','English Language & Literature','Translation Studies',
  'Digital Marketing','Brand Management','E-commerce','Retail Management',
  'Supply Chain Management','Human Resources','Organizational Psychology',
  'Nuclear Engineering','Petroleum Engineering','Mining Engineering','Marine Engineering',
  'Naval Architecture','Forestry','Food Science','Nutrition','Dietetics',
  'Speech Therapy','Occupational Therapy','Physiotherapy','Radiology',
  'Veterinary Medicine','Animal Science','Animation','Interior Design',
  'Landscape Architecture','Fashion Design','Film Production','Sound Engineering',
];

function mfInitProfileSelects() {
  const countryHtml = mfCountryOptionsHtml();
  document.querySelectorAll('.mf-country-select').forEach(sel => {
    if (sel.dataset.mfCountriesDone) return;
    const cur = sel.value;
    sel.innerHTML = countryHtml;
    if (cur) sel.value = cur;
    sel.dataset.mfCountriesDone = '1';
  });
  document.querySelectorAll('[data-mf-interest-fill]').forEach(sel => {
    if (sel.dataset.mfInterestDone) return;
    const cur = sel.value;
    sel.innerHTML = mfInterestOptionsHtml();
    if (cur) sel.value = cur;
    sel.dataset.mfInterestDone = '1';
  });
  const dl = $('specialtyList');
  if (dl && !dl.dataset.mfExpanded) {
    const existing = new Set([...dl.querySelectorAll('option')].map(o => o.value.toLowerCase()));
    MF_EXTRA_SPECIALTIES.forEach(name => {
      if (!existing.has(name.toLowerCase())) {
        const opt = document.createElement('option');
        opt.value = name;
        dl.appendChild(opt);
      }
    });
    dl.dataset.mfExpanded = '1';
  }
}

function mfInitAutocomplete() {
  setupUniAC({
    inputId: 'profileSettingsOrganization',
    hiddenId: 'profileSettingsUniversityId',
    dropId: 'uniAcDropdown',
    iconId: 'uniSelectIcon',
  });
  setupUniAC({
    inputId: 'profileOrganization',
    hiddenId: 'profileUniversityId',
    dropId: 'profileUniAcDropdown',
    iconId: 'profileUniSelectIcon',
  });
  setupJobAC({
    inputId: 'profileSettingsJob',
    dropId: 'jobAcDropdown',
    iconId: 'jobSelectIcon',
  });
  setupJobAC({
    inputId: 'profileJobPlace',
    dropId: 'profileJobAcDropdown',
    iconId: 'profileJobSelectIcon',
  });
}

// ── Debounce helper ──────────────────────────────────────────
function mfDebounce(fn, ms) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

// ── Generic dropdown renderer ────────────────────────────────
function mfRenderDropdown(dropEl, items, onSelect) {
  if (!items.length) { dropEl.classList.add('is-hidden'); return; }
  dropEl.innerHTML = items.map((item, i) =>
    `<div class="mf-ac-item" data-idx="${i}" tabindex="-1">
      <div class="mf-ac-logo" style="background:${item.bg||'#f3f4f6'};color:${item.color||'#6b7280'}">
        ${item.logo ? `<img src="${item.logo}" alt="" onerror="this.parentNode.textContent='${(item.short||item.name.slice(0,2)).toUpperCase()}'">` : `<span>${(item.short||item.name.slice(0,2)).toUpperCase()}</span>`}
      </div>
      <span class="mf-ac-name">${item.name}</span>
      ${item.meta ? `<span class="mf-ac-meta">${item.meta}</span>` : ''}
    </div>`
  ).join('') +
  `<div class="mf-ac-manual" data-manual="1">✏️ Ввести вручную</div>`;

  dropEl.querySelectorAll('.mf-ac-item').forEach((el, i) => {
    el.addEventListener('mousedown', e => { e.preventDefault(); onSelect(items[i]); });
  });
  dropEl.querySelector('[data-manual]')?.addEventListener('mousedown', e => {
    e.preventDefault();
    dropEl.classList.add('is-hidden');
    // Keep whatever user typed
  });
  dropEl.classList.remove('is-hidden');
}

// ── University autocomplete (Mendflow platform universities) ─
// Ищет по своим университетам (/universities.php?action=list&q=...).
// При выборе сохраняет university_id (#profileSettingsUniversityId) —
// это связывает профиль студента с реальной карточкой вуза на платформе.
// Если эндпоинт недоступен или вуза нет в базе — можно ввести название
// вручную (без university_id, как раньше).
var _uniListCache = null; // кэш популярных вузов с платформы (без q)

function setupUniAC(cfg) {
  const input = $(cfg.inputId);
  const hiddenId = cfg.hiddenId ? $(cfg.hiddenId) : null;
  const drop = $(cfg.dropId);
  const icon = cfg.iconId ? $(cfg.iconId) : null;
  if (!input || !drop) return;

  let lastQuery = '';

  const selectItem = (item) => {
    input.value = item.name;
    if (hiddenId) hiddenId.value = item.id != null ? String(item.id) : '';
    drop.classList.add('is-hidden');
    updateUniIcon(item.name, item.short, item.bg, item.color, icon);
  };

  const clearManual = () => {
    // Пользователь ввёл/оставил своё название — вуза нет в базе платформы,
    // university_id не привязывается (организация хранится как текст).
    if (hiddenId) hiddenId.value = '';
  };

  const mapPlatformItem = (org) => ({
    id: org.id ?? org.db_id,
    name: org.university_name || org.name || org.title,
    short: (org.university_name || org.name || org.title || 'U').split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase(),
    meta: [org.city, org.country_name].filter(Boolean).join(', '),
    bg: '#e0e7ff', color: '#3730a3',
    logo: org.logo || null,
  });

  // Show popular/registered universities on focus
  input.addEventListener('focus', async () => {
    if (input.value.trim()) return;
    if (_uniListCache === null) {
      try {
        const d = await api('/universities.php?action=list&limit=25');
        _uniListCache = Array.isArray(d.universities) ? d.universities.map(mapPlatformItem) : [];
      } catch(e) { _uniListCache = []; }
    }
    const items = _uniListCache.length
      ? _uniListCache
      : MF_UNI_POPULAR.map(u => ({...u, meta: u.country, id: null}));
    mfRenderDropdown(drop, items, item => {
      if (item.id == null) { input.value = item.name; clearManual(); drop.classList.add('is-hidden'); updateUniIcon(item.name, item.short, item.bg, item.color, icon); }
      else selectItem(item);
    });
  });

  input.addEventListener('blur', () => {
    setTimeout(() => drop.classList.add('is-hidden'), 180);
  });

  const search = mfDebounce(async (q) => {
    if (q === lastQuery) return;
    lastQuery = q;
    if (q.length < 2) {
      drop.classList.add('is-hidden');
      return;
    }
    drop.innerHTML = '<div class="mf-ac-spinner">Ищем университеты...</div>';
    drop.classList.remove('is-hidden');
    try {
      const d = await api(`/universities.php?action=list&q=${encodeURIComponent(q)}&limit=15`);
      if (q !== lastQuery) return; // stale
      const items = (Array.isArray(d.universities) ? d.universities : []).map(mapPlatformItem);
      if (!items.length) {
        drop.innerHTML = '<div class="mf-ac-spinner" style="--before:none">Не найден на платформе</div><div class="mf-ac-manual" data-manual="1">✏️ Ввести вручную как есть</div>';
        drop.querySelector('[data-manual]')?.addEventListener('mousedown', e => { e.preventDefault(); drop.classList.add('is-hidden'); clearManual(); });
        return;
      }
      mfRenderDropdown(drop, items, selectItem);
      // "Ввести вручную" уже добавлен внутри mfRenderDropdown — навешиваем clearManual
      drop.querySelector('[data-manual]')?.addEventListener('mousedown', () => clearManual());
    } catch(e) {
      drop.classList.add('is-hidden');
    }
  }, 350);

  input.addEventListener('input', () => {
    const q = input.value.trim();
    // Любое ручное изменение текста сбрасывает привязку к id,
    // пока пользователь не выберет вуз из списка снова.
    clearManual();
    if (!q) {
      drop.classList.add('is-hidden');
      resetUniIcon(icon);
      return;
    }
    search(q);
  });
}

function updateUniIcon(name, short, bg, color, icon) {
  if (!icon) return;
  icon.textContent = short || name.slice(0,2).toUpperCase();
  icon.style.cssText = `background:${bg};color:${color};font-size:11px;font-weight:700`;
}
function resetUniIcon(icon) {
  if (!icon) return;
  icon.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 10v6M2 10l10-5 10 5"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>';
  icon.style.cssText = '';
}

// ── Company autocomplete (Clearbit) ─────────────────────────
function setupJobAC(cfg) {
  const input = $(cfg.inputId);
  const drop = $(cfg.dropId);
  const icon = cfg.iconId ? $(cfg.iconId) : null;
  if (!input || !drop) return;

  let lastQuery = '';

  input.addEventListener('focus', () => {
    if (!input.value.trim()) {
      mfRenderDropdown(drop, MF_JOB_POPULAR.map(c => ({
        ...c,
        logo: `https://logo.clearbit.com/${c.domain}`,
        meta: c.domain,
      })), item => {
        input.value = item.name;
        drop.classList.add('is-hidden');
        updateJobIcon(item.name, item.logo, item.bg, item.color, icon);
      });
    }
  });

  input.addEventListener('blur', () => {
    setTimeout(() => drop.classList.add('is-hidden'), 180);
  });

  const search = mfDebounce(async (q) => {
    if (q === lastQuery) return;
    lastQuery = q;
    if (q.length < 2) { drop.classList.add('is-hidden'); return; }
    drop.innerHTML = '<div class="mf-ac-spinner">Ищем компании...</div>';
    drop.classList.remove('is-hidden');
    try {
      const r = await fetch(`https://autocomplete.clearbit.com/v1/companies/suggest?query=${encodeURIComponent(q)}`);
      const d = await r.json();
      if (q !== lastQuery) return;
      const items = (Array.isArray(d) ? d : []).slice(0, 8).map(c => ({
        name: c.name,
        logo: c.logo,
        meta: c.domain,
        bg: '#f3f4f6', color: '#374151',
        short: c.name.slice(0,2).toUpperCase(),
      }));
      if (!items.length) {
        drop.innerHTML = '<div class="mf-ac-manual" data-manual="1" style="border-top:none">✏️ Оставить как есть</div>';
        drop.querySelector('[data-manual]')?.addEventListener('mousedown', e => { e.preventDefault(); drop.classList.add('is-hidden'); });
        return;
      }
      mfRenderDropdown(drop, items, item => {
        input.value = item.name;
        drop.classList.add('is-hidden');
        updateJobIcon(item.name, item.logo, item.bg, item.color, icon);
      });
    } catch(e) {
      drop.classList.add('is-hidden');
    }
  }, 350);

  input.addEventListener('input', () => {
    const q = input.value.trim();
    if (!q) {
      drop.classList.add('is-hidden');
      resetJobIcon(icon);
      return;
    }
    search(q);
  });
}

function updateJobIcon(name, logo, bg, color, icon) {
  if (!icon) return;
  if (logo) {
    icon.innerHTML = `<img src="${logo}" alt="" style="width:100%;height:100%;object-fit:contain;border-radius:4px" onerror="this.parentNode.textContent='${name.slice(0,2).toUpperCase()}'">`;
    icon.style.cssText = 'background:#fff;padding:2px';
  } else {
    icon.textContent = name.slice(0,2).toUpperCase();
    icon.style.cssText = `background:${bg};color:${color};font-size:11px;font-weight:700`;
  }
}
function resetJobIcon(icon) {
  if (!icon) return;
  icon.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2"/></svg>';
  icon.style.cssText = '';
}

function getAccountDisplayName(user) {
  if (!user) return '';
  return [user.first_name || user.firstName, user.last_name || user.lastName].filter(Boolean).join(' ').trim();
}

function validatePasswordChangeFields(current, next, confirm) {
  if (!current || !next || !confirm) return 'Заполните все поля пароля';
  if (next.length < 8) return 'Новый пароль: минимум 8 символов';
  if (next !== confirm) return 'Новый пароль и подтверждение не совпадают';
  if (current === next) return 'Новый пароль должен отличаться от текущего';
  return null;
}

async function submitPasswordChange({ current, next, confirm }) {
  const err = validatePasswordChangeFields(current, next, confirm);
  if (err) throw new Error(err);
  return api('/profile.php', {
    method: 'PUT',
    body: JSON.stringify({
      action: 'change_password',
      current_password: current,
      new_password: next,
      confirm_password: confirm,
    }),
  });
}

function populateProfileDetailsForm(p) {
  const profile = p || loadProfile();
  const u = currentUser || {};
  const merged = {
    ...profile,
    organization: profile.organization ?? u.organization ?? u.university_name ?? '',
    university_id: profile.university_id ?? u.university_id ?? null,
    specialty: profile.specialty ?? u.specialty ?? '',
    education: profile.education ?? u.education ?? '',
    job: profile.job ?? '',
    country: profile.country ?? u.country ?? '',
    city: profile.city ?? u.city ?? '',
    bio: profile.bio ?? u.bio ?? '',
    interest1: profile.interest1 ?? u.interest1 ?? '',
    interest2: profile.interest2 ?? u.interest2 ?? '',
    interest3: profile.interest3 ?? u.interest3 ?? '',
  };
  if ($('profileOrganization')) $('profileOrganization').value = merged.organization || '';
  if ($('profileUniversityId')) {
    $('profileUniversityId').value = merged.university_id != null ? String(merged.university_id) : '';
  }
  if ($('profileSpecialty')) $('profileSpecialty').value = merged.specialty || '';
  if ($('profileEducation') && merged.education) $('profileEducation').value = merged.education;
  if ($('profileJobPlace')) $('profileJobPlace').value = merged.job || '';
  if ($('profileCountry') && merged.country) $('profileCountry').value = merged.country;
  if ($('profileCity')) $('profileCity').value = merged.city || '';
  if ($('profileBio')) $('profileBio').value = merged.bio || '';
  ['interest1', 'interest2', 'interest3'].forEach(id => {
    const el = $(id);
    if (el && merged[id]) el.value = merged[id];
  });
  const orgName = merged.organization || '';
  if (orgName && UNI_DATA[orgName] && $('profileUniSelectIcon')) {
    const d = UNI_DATA[orgName];
    updateUniIcon(orgName, d.short, d.bg, d.color, $('profileUniSelectIcon'));
  }
  const jobName = merged.job || '';
  if (jobName && JOB_DATA[jobName] && $('profileJobSelectIcon')) {
    const d = JOB_DATA[jobName];
    updateJobIcon(jobName, null, d.bg, d.color, $('profileJobSelectIcon'));
  }
  return merged;
}

function hydrateProfileViewAccount() {
  const email = currentUser?.email || loadProfile()?.email || '';
  const name = getAccountDisplayName(currentUser) || getUserFullName(currentUser) || 'Пользователь';
  if ($('profileName')) $('profileName').textContent = name;
  if ($('profileEmail')) $('profileEmail').textContent = email || '—';
  if ($('profileSecurityEmailReadonly')) $('profileSecurityEmailReadonly').value = email;
  hydrateInboxEmailToggle();
  if ($('deleteAccountConfirmLabel')) $('deleteAccountConfirmLabel').textContent = name || '—';
  populateProfileDetailsForm();
  loadBlockedUsersList();
}

function attachProfileViewAccount() {
  hydrateProfileViewAccount();

  $('profileDetailsForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const existing = loadProfile();
    const universityIdRaw = $('profileUniversityId')?.value || '';
    const universityId = universityIdRaw ? Number(universityIdRaw) : null;
    const updated = {
      ...existing,
      organization: $('profileOrganization')?.value?.trim() || '',
      university_id: universityId,
      specialty: $('profileSpecialty')?.value?.trim() || '',
      education: $('profileEducation')?.value || '',
      job: $('profileJobPlace')?.value?.trim() || '',
      country: $('profileCountry')?.value || '',
      city: $('profileCity')?.value?.trim() || '',
      interest1: $('interest1')?.value || '',
      interest2: $('interest2')?.value || '',
      interest3: $('interest3')?.value || '',
      bio: $('profileBio')?.value || '',
    };
    saveProfile(updated);
    applyProfileToUI(updated);
    eventState.preferenceInterests = [updated.interest1, updated.interest2, updated.interest3].filter(Boolean).map(getInterestLabel);
    if ($('eventsUserCityInput')) $('eventsUserCityInput').value = updated.city || '';
    saveEventPreferences().catch(() => {});
    try {
      const res = await api('/profile.php', { method: 'PUT', body: JSON.stringify({
        university_id: updated.university_id ?? null,
        organization: updated.organization || '',
        specialty: updated.specialty || '',
        education: updated.education || '',
        country: updated.country || '',
        city: updated.city || '',
        bio: updated.bio || '',
        interest1: updated.interest1 || '',
        interest2: updated.interest2 || '',
        interest3: updated.interest3 || '',
      })});
      if (res?.user) {
        const u = res.user;
        const merged = { ...updated,
          specialty: u.specialty ?? updated.specialty,
          education: u.education ?? updated.education,
          country: u.country ?? updated.country,
          city: u.city ?? updated.city,
          bio: u.bio ?? updated.bio,
          interest1: u.interest1 ?? updated.interest1,
          interest2: u.interest2 ?? updated.interest2,
          interest3: u.interest3 ?? updated.interest3,
        };
        saveProfile(merged);
        if (currentUser) {
          currentUser.university_id = u.university_id;
          currentUser.organization = u.organization ?? updated.organization;
          currentUser.specialty = u.specialty;
          currentUser.education = u.education;
          currentUser.country = u.country;
          currentUser.city = u.city;
          currentUser.bio = u.bio;
          currentUser.interest1 = u.interest1;
          currentUser.interest2 = u.interest2;
          currentUser.interest3 = u.interest3;
          localStorage.setItem(USER_KEY, JSON.stringify(currentUser));
        }
      }
      mfToast?.('Профиль обновлён', 'success');
    } catch (err) {
      mfToast?.(err.message || 'Не удалось сохранить профиль', 'error');
    }
  });

  $('profileSecurityCardForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('profileSecuritySubmitBtn');
    const current = $('profileSecurityCurrentPassword')?.value || '';
    const next = $('profileSecurityNewPassword')?.value || '';
    const confirm = $('profileSecurityConfirmPassword')?.value || '';
    if (btn) { btn.disabled = true; btn.textContent = 'Сохраняем…'; }
    try {
      await submitPasswordChange({ current, next, confirm });
      $('profileSecurityCardForm')?.reset();
      hydrateProfileViewAccount();
      mfToast?.('Пароль обновлён', 'success');
    } catch (err) {
      mfToast?.(err.message || 'Не удалось сменить пароль', 'error');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Сохранить пароль'; }
    }
  });

  $('profileSecurityForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const current = $('profileSecurityCurrentPasswordModal')?.value || '';
    const next = $('profileSecurityPassword')?.value || '';
    const confirm = $('profileSecurityPasswordConfirm')?.value || '';
    try {
      await submitPasswordChange({ current, next, confirm });
      $('profileSecurityForm')?.reset();
      if ($('profileSecurityEmail')) $('profileSecurityEmail').value = currentUser?.email || '';
      mfToast?.('Пароль обновлён', 'success');
    } catch (err) {
      mfToast?.(err.message || 'Не удалось сменить пароль', 'error');
    }
  });

  const closeDeleteModal = () => {
    $('deleteAccountModal')?.classList.add('is-hidden');
    $('deleteAccountPassword') && ($('deleteAccountPassword').value = '');
    $('deleteAccountConfirmName') && ($('deleteAccountConfirmName').value = '');
  };

  $('openDeleteAccountButton')?.addEventListener('click', () => {
    hydrateProfileViewAccount();
    $('deleteAccountModal')?.classList.remove('is-hidden');
  });
  $('closeDeleteAccountButton')?.addEventListener('click', closeDeleteModal);
  $('closeDeleteAccountBackdrop')?.addEventListener('click', closeDeleteModal);
  $('cancelDeleteAccountButton')?.addEventListener('click', closeDeleteModal);

  $('confirmDeleteAccountButton')?.addEventListener('click', async () => {
    const btn = $('confirmDeleteAccountButton');
    const password = $('deleteAccountPassword')?.value || '';
    const confirmName = $('deleteAccountConfirmName')?.value?.trim() || '';
    if (btn) { btn.disabled = true; btn.textContent = 'Удаляем…'; }
    try {
      await api('/profile.php', {
        method: 'PUT',
        body: JSON.stringify({ action: 'delete_account', password, confirm_name: confirmName }),
      });
      closeDeleteModal();
      doLogout();
    } catch (err) {
      mfToast?.(err.message || 'Не удалось удалить аккаунт', 'error');
      if (btn) { btn.disabled = false; btn.textContent = 'Удалить навсегда'; }
    }
  });
}

/* S6-M1: «Учитывать мою активность в рекомендациях» */
async function hydrateRecActivityToggle() {
  const el = $('recActivityToggle');
  if (!el || !currentUser?.id) return;
  if (typeof currentUser.rec_activity_opt_out === 'undefined') {
    try {
      const pd = await api(`/profile.php?user_id=${currentUser.id}`);
      currentUser.rec_activity_opt_out = !!pd.user?.rec_activity_opt_out;
    } catch (e) {
      return;
    }
  }
  el.checked = !currentUser.rec_activity_opt_out;
}

function bindRecActivityToggle() {
  const el = $('recActivityToggle');
  if (!el || el.dataset.bound) return;
  el.dataset.bound = '1';
  hydrateRecActivityToggle();
  el.addEventListener('change', async e => {
    const useActivity = !!e.target.checked;
    try {
      await api('/profile.php', {
        method: 'PUT',
        body: JSON.stringify({ action: 'rec_privacy', rec_activity_opt_out: !useActivity }),
      });
      currentUser.rec_activity_opt_out = !useActivity;
      localStorage.setItem(USER_KEY, JSON.stringify(currentUser));
      mfToast?.(useActivity ? 'Активность учитывается в рекомендациях' : 'Активность больше не учитывается в рекомендациях', 'success');
    } catch (err) {
      e.target.checked = !useActivity;
      mfToast?.(err.message || 'Не удалось сохранить настройку', 'error');
    }
  });
}

/* S6-M3: общие друзья на чужом профиле */
function renderMutualFriends(pd) {
  const anchor = $('upModalSubtitle');
  if (!anchor) return;
  let box = $('upMutualFriends');
  if (!box) {
    box = document.createElement('div');
    box.id = 'upMutualFriends';
    box.className = 'up-mutual';
    anchor.insertAdjacentElement('afterend', box);
  }
  const count = +(pd?.stats?.mutual || 0);
  const list = Array.isArray(pd?.mutual_friends) ? pd.mutual_friends : [];
  if (!count) { box.innerHTML = ''; box.hidden = true; return; }
  box.hidden = false;
  const word = (n) => (n % 10 === 1 && n % 100 !== 11) ? 'общий друг'
    : ([2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100)) ? 'общих друга' : 'общих друзей';
  const faces = list.slice(0, 3).map(f => {
    const ini = esc(((f.first_name || '?')[0] || '?').toUpperCase());
    return f.avatar
      ? `<span class="up-mutual-face"><img src="${esc(f.avatar)}" alt=""></span>`
      : `<span class="up-mutual-face">${ini}</span>`;
  }).join('');
  const names = list.map(f => `<button type="button" class="up-mutual-name" data-mutual-id="${esc(String(f.id))}">${esc([f.first_name, f.last_name].filter(Boolean).join(' '))}</button>`).join('');
  box.innerHTML = `<button type="button" class="up-mutual-toggle"><span class="up-mutual-faces">${faces}</span>${count} ${word(count)}</button><div class="up-mutual-list" hidden>${names}</div>`;
  box.querySelector('.up-mutual-toggle').addEventListener('click', () => {
    const l = box.querySelector('.up-mutual-list');
    l.hidden = !l.hidden;
  });
  box.querySelectorAll('[data-mutual-id]').forEach(b => b.addEventListener('click', () => {
    openUserProfile({ type: 'people', db_id: b.dataset.mutualId, title: b.textContent });
  }));
}

function attachProfileSettings() {
  $('editProfileButton')?.addEventListener('click', ()=>{
    showView('profileView');
    hydrateProfileViewAccount();
  });
  $('closeProfileSettingsButton')?.addEventListener('click', ()=>$('profileSettingsModal')?.classList.add('is-hidden'));
  $('closeProfileSettingsBackdrop')?.addEventListener('click',()=>$('profileSettingsModal')?.classList.add('is-hidden'));
  hydrateInboxEmailToggle();
  bindRecActivityToggle();
  $('notifyInboxEmailToggle')?.addEventListener('change', async e => {
    const enabled = !!e.target.checked;
    try {
      await api('/profile.php', {
        method: 'PUT',
        body: JSON.stringify({ action: 'notify_settings', notify_inbox_email: enabled }),
      });
      if (currentUser) {
        currentUser.notify_inbox_email = enabled;
        localStorage.setItem(USER_KEY, JSON.stringify(currentUser));
      }
      mfToast?.(enabled ? 'Письма о Inbox включены' : 'Письма о Inbox выключены', 'success');
    } catch (err) {
      e.target.checked = !enabled;
      mfToast?.(err.message || 'Не удалось сохранить настройку', 'error');
    }
  });
  // Autocomplete handles icon updates now
  $('profileSettingsForm')?.addEventListener('submit', async e=>{
    e.preventDefault();
    const existing=loadProfile();
    const universityIdRaw = $('profileSettingsUniversityId')?.value || '';
    const universityId = universityIdRaw ? Number(universityIdRaw) : null;
    const updated={...existing,
      organization: $('profileSettingsOrganization')?.value||'',
      university_id: universityId,
      job:          $('profileSettingsJob')?.value||'',
      specialty:    $('profileSettingsSpecialty')?.value||'',
      education:    $('profileSettingsEducation')?.value||'',
      country:      $('profileSettingsCountry')?.value||'',
      city:         $('profileSettingsCity')?.value.trim()||'',
      interest1:    $('profileSettingsInterest1')?.value||'',
      interest2:    $('profileSettingsInterest2')?.value||'',
      interest3:    $('profileSettingsInterest3')?.value||'',
      bio:          $('profileSettingsBio')?.value||'',
    };
    saveProfile(updated); applyProfileToUI(updated);
    eventState.preferenceInterests = [updated.interest1, updated.interest2, updated.interest3].filter(Boolean).map(getInterestLabel);
    if ($('eventsUserCityInput')) $('eventsUserCityInput').value = updated.city || '';
    saveEventPreferences().catch(()=>{});
    $('profileSettingsModal')?.classList.add('is-hidden');

    // Отправляем ВСЕ поля профиля на бэкенд одним PUT-запросом
    try {
      const res = await api('/profile.php', {method:'PUT', body: JSON.stringify({
        university_id: updated.university_id ?? null,
        organization:  updated.organization  || '',
        specialty:     updated.specialty     || '',
        education:     updated.education     || '',
        country:       updated.country       || '',
        city:          updated.city          || '',
        bio:           updated.bio           || '',
        interest1:     updated.interest1     || '',
        interest2:     updated.interest2     || '',
        interest3:     updated.interest3     || '',
        })});
      // Мержим ответ сервера обратно в localStorage
      if (res?.user) {
        const u = res.user;
        const merged = {...updated,
          specialty:  u.specialty  ?? updated.specialty,
          education:  u.education  ?? updated.education,
          country:    u.country    ?? updated.country,
          city:       u.city       ?? updated.city,
          bio:        u.bio        ?? updated.bio,
          interest1:  u.interest1  ?? updated.interest1,
          interest2:  u.interest2  ?? updated.interest2,
          interest3:  u.interest3  ?? updated.interest3,
        };
        saveProfile(merged);
        if (currentUser) {
          currentUser.university_id = u.university_id;
          currentUser.specialty     = u.specialty;
          currentUser.education     = u.education;
          currentUser.country       = u.country;
          currentUser.city          = u.city;
          currentUser.bio           = u.bio;
          currentUser.interest1     = u.interest1;
          currentUser.interest2     = u.interest2;
          currentUser.interest3     = u.interest3;
          localStorage.setItem(USER_KEY, JSON.stringify(currentUser));
        }
        }
        if (typeof mfToast === 'function') mfToast('Профиль обновлён', 'success');
      } catch(err) {
      console.warn('Не удалось синхронизировать профиль с сервером:', err.message);
    }
  });
}

/* ═══ ПРОСМОТР ПРОФИЛЯ ПОЛЬЗОВАТЕЛЯ (ПОЛНОЦЕННЫЙ) ═════════ */
async function openUserProfile(item) {
  const page = $('publicProfileView');
  if (!page) return;

  const db_id = mfResolveProfileUserId(item);
  if (mfIsOwnProfileUserId(db_id)) {
    mfOpenOwnProfile();
    return;
  }

  const activeView = document.querySelector('.app-view.app-view-active');
  if (activeView?.id && activeView.id !== 'publicProfileView') {
    publicProfileReturnView = activeView.id;
  }

  const gradients = [
    'linear-gradient(135deg,#7c3aed,#a78bfa)',
    'linear-gradient(135deg,#6366f1,#818cf8)',
    'linear-gradient(135deg,#0ea5e9,#38bdf8)',
    'linear-gradient(135deg,#10b981,#34d399)',
    'linear-gradient(135deg,#f59e0b,#fbbf24)',
    'linear-gradient(135deg,#ef4444,#f87171)',
  ];
  const grad = gradients[(parseInt(db_id || item.id || 0, 10)) % gradients.length];
  const initial = (item.title || '?').charAt(0).toUpperCase();

  // Avatar
  const avatarEl = $('upModalAvatar');
  if (avatarEl) {
    avatarEl.style.background = grad;
    if (item.avatar) {
      setAvatarElement(avatarEl, item.avatar, initial);
    } else {
      avatarEl.classList.remove('has-photo');
      avatarEl.innerHTML = `<span style="font-size:28px;font-weight:800;color:#fff">${esc(initial)}</span>`;
    }
  }
  $('upVerifiedBadge')?.classList.toggle('is-hidden', !item.is_verified);

  // Cover — default gradient, real photo loaded below
  const cover = $('upModalCoverBg');
  if (cover) {
    cover.style.background = grad;
    cover.style.backgroundImage = '';
    cover.style.backgroundSize = '';
    cover.style.backgroundPosition = '';
  }

  // Name / headline
  if ($('upModalName')) $('upModalName').textContent = item.title || 'Участник';
  const headlineFallback = [item.specialty, item.organization, item.city].filter(Boolean).join(' · ');
  if ($('upModalSubtitle')) $('upModalSubtitle').textContent = headlineFallback || item.subtitle || '';
  if ($('upInfoTags')) {
    const tagList = (item.badges || []).map(b => b.title).concat(item.tags || []).filter(Boolean);
    $('upInfoTags').innerHTML = [...new Set(tagList)].slice(0, 4).map(t => `<span class="upf-chip"><span>${esc(t)}</span></span>`).join('');
  }

  if ($('upModalBadges')) { $('upModalBadges').innerHTML = ''; $('upModalBadges').classList.add('is-hidden'); }
  if ($('upModalBadgesPanel')) $('upModalBadgesPanel').innerHTML = '<p class="mf-badge-empty">Загрузка...</p>';
  if ($('upModalBadgesCard')) $('upModalBadgesCard').classList.remove('is-hidden');

  // Reset stats
  if ($('upStatPosts'))   $('upStatPosts').textContent   = '—';
  if ($('upStatFriends')) $('upStatFriends').textContent = '—';
  if ($('upStatLikes'))   $('upStatLikes').textContent   = '—';

  // Reset sidebar
  if ($('upModalBio')) $('upModalBio').textContent = '—';
  if ($('upInfoRows')) $('upInfoRows').innerHTML = '<p style="font-size:13px;color:var(--ink-soft,#9ca3af)">Загрузка...</p>';
  if ($('upModalInterestsTags')) $('upModalInterestsTags').innerHTML = '<span style="font-size:13px;color:var(--ink-soft,#9ca3af)">Загрузка...</span>';

  // Reset panels
  const postsList = $('upPostsList');
  if (postsList) { postsList.className = 'upf-feed-list'; postsList.innerHTML = profileFeedLoadingHtml(); }
  const friendsList = $('upFriendsList');
  if (friendsList) friendsList.innerHTML = '<p style="font-size:13px;color:var(--ink-soft,#9ca3af)">Загружаем друзей...</p>';
  const projectsList = $('upProjectsList');
  if (projectsList) projectsList.innerHTML = '<p style="font-size:13px;color:var(--ink-soft,#9ca3af)">Загружаем проекты...</p>';
  const subscriptionsList = $('upSubscriptionsList');
  if (subscriptionsList) subscriptionsList.innerHTML = '<p style="font-size:13px;color:var(--ink-soft,#9ca3af)">Загружаем подписки...</p>';

  // Actions
  const actions = $('upModalActions2');
  if (actions) actions.innerHTML = '<div style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--ink-soft,#9ca3af)"><span style="width:14px;height:14px;border:2px solid #7c3aed;border-top-color:transparent;border-radius:50%;animation:spin .6s linear infinite;display:inline-block;flex-shrink:0"></span>Загрузка...</div>';

  // Default active tab → Посты
  document.querySelectorAll('.up-tab').forEach(t => t.classList.remove('is-active'));
  document.querySelectorAll('.up-panel').forEach(p => p.classList.remove('is-active'));
  document.querySelector('.up-tab[data-up-tab="posts"]')?.classList.add('is-active');
  $('upPanelPosts')?.classList.add('is-active');

  showView('publicProfileView');
  window.scrollTo({ top: 0, behavior: 'smooth' });

  const isOwnPublicProfile = mfIsOwnProfileUserId(db_id);
  const badgeViewOpts = {
    earnedOnly: !isOwnPublicProfile,
    cardEl: $('upModalBadgesCard'),
  };

  let profileBlocked = false;

  if (db_id) {
    // ── Профиль (обложка, данные, bio) ──────────────────────
    try {
      const pd = await api(`/profile.php?user_id=${db_id}&view=1`);
      const u = pd.user;
      if (!u) return;

      if (mfIsOwnProfileUserId(u.id)) {
        mfOpenOwnProfile();
        return;
      }

      // Имя + верификация
      const fullName = [u.first_name, u.last_name].filter(Boolean).join(' ');
      if ($('upModalName')) $('upModalName').textContent = fullName || item.title || 'Участник';
      $('upVerifiedBadge')?.classList.toggle('is-hidden', !u.is_verified);

      const specLabel = u.specialty ? getSpecialtyLabel(u.specialty) : '';
      const orgLabel  = u.organization || '';
      const headline  = [specLabel, orgLabel].filter(Boolean).join(' · ');
      if ($('upModalSubtitle')) $('upModalSubtitle').textContent = headline || item.subtitle || '';
      renderMutualFriends(pd);

      if (pd.badges) {
        renderMfBadgePills(pd.badges, $('upModalBadges'));
        renderMfBadgePanel(pd.badges, $('upModalBadgesPanel'), badgeViewOpts);
        const earnedTitles = (pd.badges.earned || []).map(b => b.title);
        if ($('upInfoTags') && earnedTitles.length) {
          $('upInfoTags').innerHTML = earnedTitles.map(t => `<span class="upf-chip"><span>${esc(t)}</span></span>`).join('');
        }
      } else {
        loadProfileBadges(db_id, {
          compactId: 'upModalBadges',
          panelId: 'upModalBadgesPanel',
          cardId: 'upModalBadgesCard',
          earnedOnly: badgeViewOpts.earnedOnly,
        });
      }

      // Аватар и обложка
      if (avatarEl && u.avatar) {
        const avInit = (fullName || item.title || '?').trim().charAt(0).toUpperCase() || '?';
        setAvatarElement(avatarEl, u.avatar, avInit);
      }
      if (cover && u.cover_image) {
        const coverUrl = typeof resolveMediaUrl === 'function' ? resolveMediaUrl(u.cover_image) : u.cover_image;
        cover.style.backgroundImage = `url(${coverUrl})`;
        cover.style.backgroundSize = 'cover';
        cover.style.backgroundPosition = 'center';
      }

      if ($('upModalBio')) $('upModalBio').textContent = u.bio || '—';
      if ($('upInfoRows')) {
        const rows = [
          u.organization ? `<div class="upf-info-row"><span>Организация</span><strong>${esc(u.organization)}</strong></div>` : '',
          u.city ? `<div class="upf-info-row"><span>Город</span><strong>${esc(u.city)}</strong></div>` : '',
          u.education ? `<div class="upf-info-row"><span>Образование</span><strong>${esc(u.education)}</strong></div>` : '',
        ].filter(Boolean);
        $('upInfoRows').innerHTML = rows.length ? rows.join('') : '<p style="font-size:13px;color:var(--ink-soft,#9ca3af)">Информация не указана</p>';
      }

      // Интересы
      const interests = [u.interest1, u.interest2, u.interest3].filter(Boolean);
      const tagsEl = $('upModalInterestsTags');
      if (tagsEl) {
        tagsEl.innerHTML = interests.length
          ? interests.map(i => `<span class="upf-tag">${esc(getInterestLabel(i))}</span>`).join('')
          : '<span style="font-size:13px;color:var(--ink-soft,#9ca3af)">Не указаны</span>';
      }
    } catch (err) {
      if (err.status === 403 || err.data?.blocked) {
        profileBlocked = true;
        if ($('upModalName')) $('upModalName').textContent = 'Профиль недоступен';
        if ($('upModalSubtitle')) $('upModalSubtitle').textContent = 'Вы заблокировали друг друга или доступ ограничен';
        if (postsList) postsList.innerHTML = profileFeedEmptyHtml('Профиль недоступен.', 'posts');
        if (friendsList) friendsList.innerHTML = '<p style="font-size:13px;color:var(--ink-soft,#9ca3af)">—</p>';
      }
    }

    if (!profileBlocked) {
    // ── Посты ────────────────────────────────────────────────
    try {
      const d = await api(`/posts.php?user_id=${db_id}&limit=20`);
      const posts = d.posts || [];
      const myPosts = posts.filter(p => !p.is_repost);
      if ($('upStatPosts')) $('upStatPosts').textContent = myPosts.length;
      let totalLikes = 0;
      posts.forEach(p => { totalLikes += Number(p.likes_count || 0); });
      if ($('upStatLikes')) $('upStatLikes').textContent = totalLikes;
      if (postsList) renderPostsToProfileList(myPosts, postsList, 'Публикаций пока нет.');
    } catch(e) {
      if (postsList) postsList.innerHTML = profileFeedEmptyHtml('Публикации недоступны.', 'posts');
    }

    // ── Друзья пользователя ──────────────────────────────────
    try {
      const fd = await api(`/friends.php?type=friends&user_id=${db_id}`);
      const uFriends = fd.friends || [];
      if ($('upStatFriends')) $('upStatFriends').textContent = uFriends.length;
      if (friendsList) {
        friendsList.innerHTML = uFriends.length
          ? uFriends.map(f => {
              const name = [f.first_name, f.last_name].filter(Boolean).join(' ') || 'Участник';
              const ini  = name.charAt(0).toUpperCase();
              const avatarHtml = f.avatar
                ? `<img src="${esc(f.avatar)}" alt="${esc(ini)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`
                : `<span style="font-weight:700;font-size:16px;color:#fff">${esc(ini)}</span>`;
              return `<div class="upf-friend-card" data-dbid="${esc(String(f.id))}" style="display:flex;align-items:center;gap:10px;padding:10px;border-radius:14px;cursor:pointer;background:var(--surface,#fff);border:1.5px solid var(--border,#ede9f6);transition:box-shadow .15s" onmouseenter="this.style.boxShadow='0 2px 12px rgba(124,58,237,.12)'" onmouseleave="this.style.boxShadow=''">
                <div style="width:42px;height:42px;border-radius:50%;background:linear-gradient(135deg,#7c3aed,#a78bfa);display:flex;align-items:center;justify-content:center;flex-shrink:0;overflow:hidden">${avatarHtml}</div>
                <div style="flex:1;min-width:0"><div style="font-size:14px;font-weight:600;color:var(--ink,#1a1523);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(name)}</div><div style="font-size:12px;color:var(--ink-soft,#9b92b0)" data-friend-badge-sub="${esc(String(f.id))}">${esc(f.organization || f.city || '')}</div></div>
              </div>`;
            }).join('')
          : '<p style="font-size:13px;color:var(--ink-soft,#9ca3af);padding:8px 0">Друзей пока нет</p>';
        // Клик по карточке друга открывает его профиль
        friendsList.querySelectorAll('.upf-friend-card[data-dbid]').forEach(card => {
          card.addEventListener('click', () => {
            const fid = card.dataset.dbid;
            const ni  = (window.networkItems || []).find(x => String(x.db_id) === String(fid));
            if (ni) { openUserProfile(ni); return; }
            const fr = uFriends.find(f => String(f.id) === String(fid));
            if (fr) openUserProfile({ db_id: fid, title: [fr.first_name, fr.last_name].filter(Boolean).join(' '), avatar: fr.avatar || null, subtitle: fr.organization || fr.city || '', organization: fr.organization, city: fr.city, tags: [] });
          });
        });
      }
    } catch(_) {
      if (friendsList) friendsList.innerHTML = '<p style="font-size:13px;color:var(--ink-soft,#9ca3af)">Не удалось загрузить друзей</p>';
    }

    // ── Проекты и подписки ───────────────────────────────────
    fetchUserProfileProjects(db_id, $('upProjectsList'));
    fetchUserProfileSubscriptions(db_id, $('upSubscriptionsList'));
    } // profileBlocked
  }

  // ── Кнопки действий ──────────────────────────────────────
  if (!db_id || !currentUser) {
    if (actions) actions.innerHTML = '<p style="font-size:13px;color:var(--ink-soft,#9ca3af)">Войдите для взаимодействия</p>';
    return;
  }
  if (mfIsOwnProfileUserId(db_id)) {
    if (actions) actions.innerHTML = `
      <button class="upf-btn-ghost" id="upEditOwnBtn" type="button" style="display:flex;align-items:center;gap:6px">
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11.5 2.5a1.5 1.5 0 012.1 2.1l-8 8-3 .9.9-3 8-8z"/></svg>
        Редактировать
      </button>`;
    $('upEditOwnBtn')?.addEventListener('click', () => mfOpenOwnProfile());
    return;
  }

  let friendsLoadError = null;
  try {
    const [frs, inc, out] = await Promise.all([
      api('/friends.php?type=friends'),
      api('/friends.php?type=incoming'),
      api('/friends.php?type=outgoing'),
    ]);
    cachedFriends = frs.friends || [];
    cachedIncoming = inc.requests || [];
    cachedOutgoing = out.requests || [];
  } catch (e) {
    friendsLoadError = e;
  }

  if (friendsLoadError?.status === 401 && !cachedFriends.length && !cachedOutgoing.length) {
    if (actions) {
      actions.innerHTML = '<p style="font-size:13px;color:#ef4444">Сессия истекла — обновите страницу и войдите снова</p>';
    }
    return;
  }

  const profileUserName = ($('upModalName')?.textContent || item.title || '').trim();
  const modBtns = mfPublicProfileModerationButtons(db_id, profileUserName);

  if (profileBlocked) {
    if (actions) {
      actions.innerHTML = `<p style="font-size:13px;color:var(--ink-soft,#9ca3af)">Взаимодействие недоступно</p>${modBtns}`;
      mfWirePublicProfileModeration(db_id, profileUserName);
    }
    return;
  }

  try {
    const isFriend = cachedFriends.some(f => String(f.id) === String(db_id));
    const networkCard = document.querySelector(`.add-friend-btn[data-dbid="${db_id}"]`);
    const isPending = networkCard?.dataset.fs === 'pending'
      || cachedOutgoing.some(r => String(r.to_id || r.receiver_id) === String(db_id));

    function setActions(html) { if (actions) actions.innerHTML = html; }

    if (isFriend) {
      setActions(`
        <button class="upf-btn-primary" id="upChatBtn" type="button" style="display:flex;align-items:center;gap:7px">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          Написать
        </button>
        <button class="upf-btn-ghost" id="upUnfriendBtn" type="button" style="color:#ef4444;border-color:#fca5a5">Удалить</button>
        ${modBtns}
      `);
      $('upChatBtn')?.addEventListener('click', () => openChatWith(+db_id, item.title));
      $('upUnfriendBtn')?.addEventListener('click', async () => {
        if (!confirm('Удалить из друзей?')) return;
        try {
          await api('/friends.php', { method: 'POST', body: JSON.stringify({ action: 'unfriend', user_id: +db_id }) });
          loadFriends();
          showView(publicProfileReturnView || 'workspaceView');
        } catch(err) { alert('Ошибка: ' + err.message); }
      });
    } else if (isPending) {
      setActions(`<button class="upf-btn-ghost" disabled style="opacity:.6;cursor:default">✓ Заявка отправлена</button>${modBtns}`);
    } else {
      setActions(`
        <button class="upf-btn-primary" id="upAddFriendBtn" type="button" style="display:flex;align-items:center;gap:7px">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/></svg>
          Добавить в друзья
        </button>
        ${modBtns}
      `);
      $('upAddFriendBtn')?.addEventListener('click', async () => {
        const btn = $('upAddFriendBtn');
        if (!btn) return;
        btn.disabled = true;
        btn.innerHTML = '<span style="display:inline-block;width:12px;height:12px;border:2px solid #fff;border-top-color:transparent;border-radius:50%;animation:spin .6s linear infinite"></span>&nbsp;Отправляем...';
        try {
          await api('/friends.php', { method: 'POST', body: JSON.stringify({ action: 'send', to_id: +db_id }) });
          btn.innerHTML = '✓ Заявка отправлена';
          btn.style.cssText += ';background:#f3f0ff;color:#7c3aed;border-color:#c4b5fd;cursor:default';
          btn.disabled = true;
          if (networkCard) { networkCard.dataset.fs = 'pending'; networkCard.textContent = 'Заявка отправлена ✓'; networkCard.style.opacity = '.65'; }
          loadFriends();
        } catch(err) {
          alert('Ошибка: ' + err.message);
          btn.disabled = false;
          btn.innerHTML = 'Добавить в друзья';
        }
      });
    }
    mfWirePublicProfileModeration(db_id, profileUserName);
  } catch(e) {
    if (actions) {
      actions.innerHTML = `<p style="font-size:13px;color:#ef4444">${esc(e.message || 'Ошибка загрузки')}</p>`;
    }
  }
}

// Tab switching inside user profile modal
document.addEventListener('click', e => {
  const tab = e.target.closest('.up-tab');
  if (!tab) return;
  document.querySelectorAll('.up-tab').forEach(t => t.classList.remove('is-active'));
  document.querySelectorAll('.up-panel').forEach(p => p.classList.remove('is-active'));
  tab.classList.add('is-active');
  const panelName = tab.dataset.upTab;
  document.querySelector(`.up-panel[data-up-panel="${panelName}"]`)?.classList.add('is-active');
});

