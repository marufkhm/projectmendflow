/**
 * Mendflow — чаты и переписка
 * Классический script (не type=module): var и function общие для js/app.js,
 * auth.js, feed.js, chat.js, projects.js, profile.js, boot.js.
 * Порядок тегов в index.html менять нельзя.
 */

'use strict';

/* ════════════════════════════════════════════════════════════
   CHAT  — полноценная переписка
════════════════════════════════════════════════════════════ */
var chatUid    = null;
var chatName   = null;
var chatPoll        = null;
var feedPollTimer   = null;
var notifPollTimer  = null;
var heartbeatTimer  = null;
var onlinePollTimer = null;
var latestFeedPostId = 0;
var notifSince      = null;
var notifCount      = 0;
var chatLastId = 0;
var chatTypingEventsBound = false;

/* Показать / скрыть активный тред */
function setChatThreadVisible(show) {
  $('chatNoSelect')?.classList.toggle('is-hidden', show);
  const t = $('chatActiveThread');
  if (t) { t.classList.toggle('is-hidden', !show); t.style.display = show ? 'flex' : 'none'; }
  $('chatsView')?.classList.toggle('has-active-chat', !!show);
}

function attachChatTyping(chatId) {
  const input = $('liveChatInput');
  const typingBar = $('chatTypingRT');
  if (!input || !typingBar || !window.RT || typeof TypingUI !== 'function') return;
  window.RT.typing.watch('chat', chatId, users => {
    new TypingUI('chatTypingRT').render(users);
  });
  if (chatTypingEventsBound) return;
  chatTypingEventsBound = true;
  input.addEventListener('input', () => {
    if (chatUid && mfIsFriend(chatUid)) window.RT?.typing.onInput('chat', chatUid);
  });
  input.addEventListener('blur', () => {
    if (chatUid) window.RT?.typing._sendTyping('chat', chatUid, false);
  });
}

async function ensureFriendsLoaded() {
  if (friendsListLoaded) return;
  try {
    const d = await api('/friends.php?type=friends');
    cachedFriends = d.friends || [];
    friendsListLoaded = true;
  } catch (e) {}
}

function mfIsFriend(uid) {
  if (!uid) return false;
  return cachedFriends.some(f => String(f.id) === String(uid));
}

function setChatComposerLocked(locked, hint) {
  const form = $('liveChatForm');
  const input = $('liveChatInput');
  const emojiBtn = form?.querySelector('.msg-emoji-btn');
  const sendBtn = form?.querySelector('button[type="submit"]');
  let notice = $('chatFriendsOnlyNotice');
  if (locked) {
    input?.setAttribute('contenteditable', 'false');
    input?.classList.add('is-locked');
    if (emojiBtn) emojiBtn.disabled = true;
    if (sendBtn) sendBtn.disabled = true;
    const micBtn = $('voiceMicBtn');
    if (micBtn) micBtn.disabled = true;
    if (hint) {
      if (!notice) {
        notice = document.createElement('p');
        notice.id = 'chatFriendsOnlyNotice';
        notice.className = 'chat-friends-only-notice';
        form?.parentNode?.insertBefore(notice, form);
      }
      notice.textContent = hint;
    }
  } else {
    input?.setAttribute('contenteditable', 'true');
    input?.classList.remove('is-locked');
    if (emojiBtn) emojiBtn.disabled = false;
    if (sendBtn) sendBtn.disabled = false;
    const micBtn = $('voiceMicBtn');
    if (micBtn) micBtn.disabled = !(navigator.mediaDevices && window.MediaRecorder);
    notice?.remove();
  }
}

/* Открыть переписку с конкретным пользователем */
async function openChatWith(uid, name, opts = {}) {
  if (chatPoll) { clearInterval(chatPoll); chatPoll = null; }
  if (chatUid && window.RT) window.RT.typing.unwatch('chat', chatUid);
  window.MfVoiceNotes?.stopIfRecording();
  await ensureFriendsLoaded();

  const isFriend = mfIsFriend(uid);
  if (!isFriend && opts.requireFriend) {
    alert('Сообщения доступны только друзьям. Добавьте пользователя в разделе «Сеть».');
    return;
  }

  chatUid   = uid;
  chatName  = name;
  chatLastId = 0;

  // Переключиться на раздел чатов
  showView('chatsView');

  // Шапка треда
  if ($('chatHeaderName')) {
    $('chatHeaderName').dataset.chatUid = uid;
    // Загружаем is_verified для чата
    api(`/online.php?ids=${uid}`).then(()=>{}).catch(()=>{});
    api(`/profile.php?user_id=${uid}`).then(pd => {
      const el = $('chatHeaderName');
      if (!el) return;
      const badge = pd.user?.is_verified ? '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" style="display:inline-block;vertical-align:middle;margin-left:3px" title="Верифицированный аккаунт"><circle cx="8" cy="8" r="8" fill="#7c3aed"/><path d=\"M4.5 8.5L6.5 10.5L11.5 5.5\" stroke="white" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>' : '';
      el.innerHTML = esc(name || '—') + badge;
    }).catch(()=>{ if($('chatHeaderName')) $('chatHeaderName').textContent = name || '—'; });
  }
  if ($('chatHeaderMeta')) {
    $('chatHeaderMeta').innerHTML = `<span class="online-dot online-indicator" data-uid="${uid}" title="Обновление..."></span>`;
  }
  const av = $('chatHeaderAvatar');
  if (av) { av.textContent = (name || '?').charAt(0).toUpperCase(); av.dataset.chatUid = uid; }
  // Запросить онлайн-статус сразу
  api(`/online.php?ids=${uid}`).then(d => {
    if (!d.online) return;
    const info = d.online[uid];
    if (!info) return;
    document.querySelectorAll(`.online-indicator[data-uid="${uid}"]`).forEach(dot => {
      dot.classList.toggle('offline', !info.is_online);
      dot.title = info.is_online ? 'Онлайн' : `Был(а) ${formatDate(info.last_seen)}`;
    });
    const meta = $('chatHeaderMeta');
    if (meta) {
      const statusText = info.is_online ? 'онлайн' : `был(а) ${formatDate(info.last_seen)}`;
      meta.innerHTML = `<span class="online-dot online-indicator${info.is_online ? '' : ' offline'}" data-uid="${uid}"></span> ${statusText}`;
    }
  }).catch(()=>{});

  // Кнопка профиля в шапке
  $('chatOpenProfileBtn')?.addEventListener('click', () => {
    const item = networkItems.find(x => String(x.db_id) === String(uid));
    if (item) openUserProfile(item);
  }, { once: true });

  // Подсветить нужный контакт в сайдбаре
  document.querySelectorAll('.mci').forEach(el =>
    el.classList.toggle('active', +el.dataset.uid === uid));

  setChatThreadVisible(true);
  setChatComposerLocked(!isFriend, isFriend ? '' : 'Писать можно только друзьям. Добавьте пользователя в разделе «Сеть».');
  attachChatTyping(uid);
  loadChatMsgs(uid);

  // Polling каждые 3 секунды
  chatPoll = setInterval(() => pollNewMessages(uid), 2000);
}

/* Начальная загрузка истории */
async function loadChatMsgs(uid) {
  const c = $('liveChatMessages');
  if (!c) return;
  c.innerHTML = '<p style="text-align:center;padding:30px;color:var(--text-muted,#9ca3af);font-size:13px">Загрузка...</p>';
  chatLastId = 0;
  try {
    const d = await api(`/messages.php?with=${uid}&limit=60`);
    c.innerHTML = '';
    const msgs = d.messages || [];
    if (!msgs.length) {
      c.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;gap:12px;color:var(--text-muted,#9ca3af);padding:40px">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
        <p style="font-size:14px;font-weight:600;margin:0">Напишите первое сообщение</p>
        <p style="font-size:12px;margin:0;text-align:center">Начни разговор с ${esc(chatName)}</p>
      </div>`;
      return;
    }
    msgs.forEach(m => {
      appendChatDayDividerIfNeeded(c, m.created_at);
      c.appendChild(renderBubble(m));
      if (m.id > chatLastId) chatLastId = m.id;
    });
    c.scrollTop = c.scrollHeight;
  } catch(e) {
    c.innerHTML = `<p style="text-align:center;padding:20px;color:#ef4444;font-size:13px">Ошибка загрузки: ${esc(e.message)}</p>`;
  }
}

/* Polling — только новые сообщения (after=lastId) */
async function pollNewMessages(uid) {
  if (!chatUid || chatUid !== uid) return;
  try {
    const d = await api(`/messages.php?with=${uid}&limit=30`);
    const c = $('liveChatMessages');
    if (!c) return;
    const msgs = d.messages || [];
    const existing = new Set([...c.querySelectorAll('[data-mid]')].map(el => el.dataset.mid));
    let added = false;
    msgs.forEach(m => {
      if (!existing.has(String(m.id))) {
        const empty = c.querySelector('[data-empty]');
        if (empty) empty.remove();
        appendChatDayDividerIfNeeded(c, m.created_at);
        c.appendChild(renderBubble(m));
        if (m.id > chatLastId) chatLastId = m.id;
        added = true;
      }
    });
    if (added) {
      c.scrollTop = c.scrollHeight;
      // Refresh conversation list to update preview & unread badge
      loadConversations();
    }
  } catch(e) {}
}

/* Рендер одного пузыря */
/* Парсит %%POST%%{…}%% из content сообщения */
function parseSharedPost(content) {
  const m = content.match(/^%%POST%%(.+)%%POST_END%%$/s);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch(e) { return null; }
}

function renderBubble(m) {
  const isMe = currentUser && String(m.from_id) === String(currentUser.id);
  const w = document.createElement('div');
  w.className = 'mb-wrap';
  w.dataset.mid = m.id;

  const sharedPost = parseSharedPost(m.content);
  let bodyHtml;
  if (sharedPost) {
    const av = sharedPost.avatar
      ? `<img src="${esc(sharedPost.avatar)}" style="width:30px;height:30px;border-radius:50%;object-fit:cover" alt="">`
      : `<div style="width:30px;height:30px;border-radius:50%;background:linear-gradient(135deg,#7c3aed,#a78bfa);display:flex;align-items:center;justify-content:center;color:#fff;font-size:13px;font-weight:700">${esc((sharedPost.author_name||'?')[0].toUpperCase())}</div>`;
    const label = sharedPost._prj ? `[${esc(sharedPost._prj)}] ` : '';
    const _sMedia = sharedPost.image_url || sharedPost.media_url || null;
    const thumb = _sMedia
      ? `<div style="margin-top:8px;border-radius:8px;overflow:hidden;max-height:180px">` +
        (_sMedia.match(/\.(mp4|webm|mov|ogg)(\?|$)/i)
          ? `<video src="${esc(_sMedia)}" style="width:100%;max-height:180px;object-fit:contain" controls muted></video>`
          : `<img src="${esc(_sMedia)}" style="width:100%;max-height:180px;object-fit:contain" alt="" loading="lazy">`)
        + `</div>`
      : '';
    const hasId = sharedPost.id && !sharedPost._prj;
    bodyHtml = `<div class="mb-shared-post${hasId ? ' mb-shared-post-link' : ''}" ${hasId ? `data-open-post="${sharedPost.id}"` : ''}>
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">${av}<span style="font-weight:600;font-size:13px">${label}${esc(sharedPost.author_name||'')}</span>${hasId ? `<svg style="margin-left:auto;opacity:.5;flex-shrink:0" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>` : ''}</div>
      <div style="font-size:13px;line-height:1.4;white-space:pre-wrap;word-break:break-word">${mfText((sharedPost.content||'').slice(0,300))}${(sharedPost.content||'').length>300?'…':''}</div>
      ${thumb}
      ${hasId ? `<div style="margin-top:8px;font-size:11px;opacity:.6;font-weight:600;letter-spacing:.3px">Нажмите, чтобы открыть пост</div>` : ''}
    </div>`;
  } else if (m.voice && window.MfVoiceNotes) {
    bodyHtml = MfVoiceNotes.bodyHtml(m); // S7-D2: голосовое сообщение
  } else {
    bodyHtml = mfText(m.content);
  }

  w.innerHTML = `<div class="mb ${isMe ? 'mb-out' : 'mb-in'}" style="position:relative">${!isMe && currentUser ? `<button class="mf-ctx-trigger mb-ctx-btn" type="button" title="Ещё" style="position:absolute;top:2px;right:2px;width:22px;height:22px;font-size:13px;opacity:.45">⋮</button>` : ''}${bodyHtml}<div class="mb-time">${esc(formatTime(m.created_at))}</div></div>`;

  if (!isMe && currentUser) {
    mfBindModerationTrigger(w.querySelector('.mb-ctx-btn'), [
      { label: 'Пожаловаться', action: () => mfOpenReportModal({ target_type: 'message', target_id: +m.id, label: 'сообщение' }) },
      { label: 'Заблокировать', danger: true, action: () => mfBlockUser(+m.from_id, `${m.first_name || ''} ${m.last_name || ''}`.trim()) },
    ]);
  }

  if (m.voice && window.MfVoiceNotes) MfVoiceNotes.bind(w, m);

  if (sharedPost?.id && !sharedPost._prj) {
    w.querySelector('[data-open-post]')?.addEventListener('click', () => {
      openPostDetail(sharedPost.id, sharedPost);
    });
  }

  return w;
}

/* Форматирование времени */
function formatTime(dt) {
  if (!dt) return '';
  // Handle "2026-05-28T14:29:09Z", "2026-05-28 14:29:09", "2026-05-28T14:29:09"
  let str = String(dt).replace(' ', 'T');
  if (!str.includes('+') && !str.endsWith('Z') && str.includes('T')) str += 'Z';
  const d = new Date(str);
  if (isNaN(d.getTime())) return '';
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  const yesterday = new Date(now); yesterday.setDate(now.getDate()-1);
  const isYesterday = d.toDateString() === yesterday.toDateString();
  const timeStr = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  if (isToday) return timeStr;
  if (isYesterday) return 'вчера ' + timeStr;
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) + ' ' + timeStr;
}
function formatDay(dt) {
  if (!dt) return '';
  let str = String(dt).replace(' ', 'T');
  if (!str.includes('+') && !str.endsWith('Z') && str.includes('T')) str += 'Z';
  const d = new Date(str);
  if (isNaN(d)) return '';
  const now = new Date();
  const todayKey = now.getFullYear() + '-' + now.getMonth() + '-' + now.getDate();
  const yest = new Date(now); yest.setDate(now.getDate() - 1);
  const yesterdayKey = yest.getFullYear() + '-' + yest.getMonth() + '-' + yest.getDate();
  const dKey = d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate();
  if (dKey === todayKey) return 'Сегодня';
  if (dKey === yesterdayKey) return 'Вчера';
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined });
}
function localDateKey(dt) {
  if (!dt) return '';
  let str = String(dt).replace(' ', 'T');
  if (!str.includes('+') && !str.endsWith('Z') && str.includes('T')) str += 'Z';
  const d = new Date(str);
  if (isNaN(d)) return '';
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
}

function getLastChatDayKey(container) {
  const dividers = container?.querySelectorAll('.msg-day-divider');
  if (!dividers?.length) return '';
  return dividers[dividers.length - 1].dataset.day || '';
}

function appendChatDayDividerIfNeeded(container, createdAt) {
  if (!container) return;
  const day = localDateKey(createdAt);
  if (!day || day === getLastChatDayKey(container)) return;
  const div = document.createElement('div');
  div.className = 'msg-day-divider';
  div.dataset.day = day;
  div.innerHTML = `<span>${formatDay(createdAt)}</span>`;
  container.appendChild(div);
}

/* Список диалогов (сайдбар) */
async function loadConversations() {
  const list = $('chatContactsList');
  if (!list) return;
  try {
    const d = await api('/messages.php?conversations=1');
    const convs = d.conversations || [];
    if (!convs.length) {
      list.innerHTML = `<p style="padding:20px 16px;font-size:13px;color:var(--text-muted,#9ca3af)">
        Нет диалогов.<br>Найди друзей в разделе «Сеть» и напиши им.
      </p>`;
      return;
    }
    const grads = [
      'linear-gradient(135deg,#7c3aed,#a78bfa)',
      'linear-gradient(135deg,#6366f1,#818cf8)',
      'linear-gradient(135deg,#0ea5e9,#38bdf8)',
      'linear-gradient(135deg,#10b981,#34d399)',
      'linear-gradient(135deg,#f59e0b,#fbbf24)',
    ];
    list.innerHTML = convs.map(c => {
      const init = ((c.first_name || '?')[0] + (c.last_name || '?')[0]).toUpperCase();
      const av   = c.avatar
        ? `<img src="${esc(c.avatar)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:inherit" alt="">`
        : esc(init);
      const preview = mfPreview(c.last_message || '', 40);
      const unreadBadge = +c.unread_count > 0 ? `<div class="mci-unread">${c.unread_count}</div>` : '';
      const timeStr = c.last_message_at || c.created_at ? formatTime(c.last_message_at || c.created_at) : '';
      const active = chatUid === +c.id ? ' active' : '';
      return `<div class="mci${active}" data-uid="${c.id}">
        <div class="mci-av" style="background:${grads[c.id % grads.length]};position:relative;overflow:hidden">${av}</div>
        <div class="mci-info">
          <div class="mci-name">${esc(c.first_name)} ${esc(c.last_name)}</div>
          <div class="mci-prev">${esc(preview) || 'Начните диалог'}</div>
        </div>
        <div class="mci-meta">
          ${timeStr ? `<div class="mci-time">${esc(timeStr)}</div>` : ''}
          ${unreadBadge}
        </div>
      </div>`;
    }).join('');

    // Поиск по имени
    const searchVal = ($('chatSearchInput')?.value || '').toLowerCase();
    if (searchVal) {
      list.querySelectorAll('.mci').forEach(el => {
        const name = el.querySelector('.mci-name')?.textContent.toLowerCase() || '';
        el.style.display = name.includes(searchVal) ? '' : 'none';
      });
    }

    list.querySelectorAll('.mci').forEach(el => {
      el.addEventListener('click', () => {
        openChatWith(+el.dataset.uid, el.querySelector('.mci-name')?.textContent || '');
      });
    });
  } catch(e) {
    console.warn('Conv error:', e);
  }
}

/* ─── Отправить пост в чат ───────────────────────────────── */
window.openShareToChat = function openShareToChat(post) {
  const backdrop = document.getElementById('sharePostBackdrop');
  if (!backdrop) return;
  backdrop.classList.remove('is-hidden');

  const searchEl = document.getElementById('sharePostSearch');
  const listEl   = document.getElementById('sharePostList');
  if (searchEl) searchEl.value = '';

  async function renderShareList(filter) {
    if (!listEl) return;
    listEl.innerHTML = '<p style="font-size:13px;color:var(--text-muted,#9ca3af);padding:8px 0">Загрузка...</p>';
    try {
      await ensureFriendsLoaded();
      const allContacts = cachedFriends.map(f => ({
        id: f.id,
        first_name: f.first_name || '',
        last_name: f.last_name || '',
        avatar: f.avatar || null,
      }));

      const filtered = filter
        ? allContacts.filter(c => `${c.first_name} ${c.last_name}`.toLowerCase().includes(filter.toLowerCase()))
        : allContacts;

      if (!filtered.length) {
        listEl.innerHTML = '<p style="font-size:13px;color:var(--text-muted,#9ca3af);padding:8px 0">Нет друзей для отправки. Добавьте друзей в разделе «Сеть».</p>';
        return;
      }

      const grads = [
        'linear-gradient(135deg,#7c3aed,#a78bfa)',
        'linear-gradient(135deg,#6366f1,#818cf8)',
        'linear-gradient(135deg,#0ea5e9,#38bdf8)',
        'linear-gradient(135deg,#10b981,#34d399)',
        'linear-gradient(135deg,#f59e0b,#fbbf24)',
      ];

      listEl.innerHTML = '';
      filtered.forEach(c => {
        const init = ((c.first_name||'?')[0] + (c.last_name||'')[0]).toUpperCase();
        const av = c.avatar
          ? `<img src="${esc(c.avatar)}" style="width:38px;height:38px;border-radius:50%;object-fit:cover" alt="">`
          : `<div style="width:38px;height:38px;border-radius:50%;background:${grads[+c.id % grads.length]};display:flex;align-items:center;justify-content:center;color:#fff;font-size:15px;font-weight:700">${esc(init)}</div>`;
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:10px;cursor:pointer;transition:background .12s';
        row.innerHTML = `${av}<span style="font-size:14px;font-weight:600">${esc(c.first_name)} ${esc(c.last_name)}</span><button class="primary-button" style="margin-left:auto;padding:5px 14px;font-size:12px" type="button">Отправить</button>`;
        row.querySelector('button').addEventListener('click', async () => {
          const btn = row.querySelector('button');
          btn.disabled = true;
          btn.textContent = '...';
          try {
            const payload = JSON.stringify({
              id: post.id,
              content: post.content || '',
              media_url: post.image_url || post.media_url || null,
              author_name: post.author_name || post.first_name || '',
              avatar: post.avatar || null,
              _prj: post._prj || null,
            });
            const msgContent = `%%POST%%${payload}%%POST_END%%`;
            await api('/messages.php', { method: 'POST', body: JSON.stringify({ to_id: +c.id, content: msgContent }) });
            btn.textContent = '✓ Отправлено';
            btn.style.background = '#10b981';
            setTimeout(() => {
              btn.disabled = false;
              btn.textContent = 'Отправить';
              btn.style.background = '';
            }, 2000);
          } catch(err) {
            btn.disabled = false;
            btn.textContent = 'Отправить';
            alert('Ошибка: ' + err.message);
          }
        });
        row.addEventListener('mouseenter', () => { row.style.background = 'var(--bg-hover,#f3f4f6)'; });
        row.addEventListener('mouseleave', () => { row.style.background = ''; });
        listEl.appendChild(row);
      });
    } catch(e) {
      if (listEl) listEl.innerHTML = `<p style="font-size:13px;color:#ef4444">Ошибка: ${esc(e.message)}</p>`;
    }
  }

  renderShareList('');

  if (searchEl) {
    searchEl.oninput = () => renderShareList(searchEl.value.trim());
  }

  document.getElementById('sharePostCloseBtn')?.addEventListener('click', () => {
    backdrop.classList.add('is-hidden');
  }, { once: true });
  backdrop.addEventListener('click', e => {
    if (e.target === backdrop) backdrop.classList.add('is-hidden');
  }, { once: true });
};

/* ─── Страница поста ─────────────────────────────────────── */
var postDetailReturnView = 'chatsView';

window.openPostDetail = function openPostDetail(postId, preloaded, opts = {}) {
  if (window.MF_FEED_RANKING && postId) window.MF_FEED_RANKING.recordClick(+postId);
  const activeId = document.querySelector('.app-view.app-view-active')?.id;
  if (opts.returnView) {
    postDetailReturnView = opts.returnView;
  } else if (activeId && activeId !== 'postDetailView') {
    postDetailReturnView = activeId;
  } else if (!postDetailReturnView || postDetailReturnView === 'postDetailView') {
    postDetailReturnView = 'workspaceView';
  }
  showView('postDetailView');

  const contentEl  = $('postDetailContent');
  const commentsEl = $('postDetailComments');
  if (!contentEl || !commentsEl) return;

  if (preloaded) {
    renderPostInModal(preloaded, contentEl);
    contentEl.classList.remove('is-hidden');
  } else {
    contentEl.innerHTML = '<p style="text-align:center;padding:20px;color:var(--text-muted)">Загрузка…</p>';
  }

  api(`/posts.php?single=1&id=${postId}`)
    .then(d => {
      if (d.post) renderPostInModal(d.post, contentEl);
      else if (!preloaded) contentEl.innerHTML = '<p style="color:#ef4444;text-align:center;padding:20px">Пост не найден</p>';
    })
    .catch(() => {
      if (preloaded) renderPostInModal(preloaded, contentEl);
      else contentEl.innerHTML = '<p style="color:#ef4444;text-align:center;padding:20px">Не удалось загрузить пост</p>';
    });

  // Комментарии
  commentsEl.innerHTML = '<p style="text-align:center;padding:16px;color:var(--text-muted);font-size:13px">Загрузка…</p>';
  api(`/comments.php?postId=${postId}`).then(d => {
    commentsEl.innerHTML = '';
    const list = d.comments || [];
    if (!list.length) {
      commentsEl.innerHTML = '<p style="text-align:center;padding:16px;color:var(--text-muted);font-size:13px">Нет комментариев. Будь первым!</p>';
    } else {
      list.forEach(c => commentsEl.appendChild(renderComment(c)));
    }
  }).catch(() => {
    commentsEl.innerHTML = '<p style="color:#ef4444;text-align:center;font-size:13px">Ошибка загрузки</p>';
  });

  // Форма комментария
  const form = $('postDetailCommentForm');
  const newForm = form.cloneNode(true);
  form.parentNode.replaceChild(newForm, form);
  newForm.addEventListener('submit', async e => {
    e.preventDefault();
    const input = $('postDetailCommentInput');
    const text = input?.value.trim();
    if (!text) return;
    try {
      const d = await api('/comments.php', { method: 'POST', body: JSON.stringify({ postId, content: text }) });
      const c = d.comment || {};
      if (!c.created_at) c.created_at = new Date().toISOString();
      if (!c.user_id && currentUser) c.user_id = currentUser.id;
      const empty = commentsEl.querySelector('p');
      if (empty) empty.remove();
      commentsEl.appendChild(renderComment(c));
      commentsEl.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      if (input) input.value = '';
      // Обновим счётчик в ленте если пост там есть
      const cnt = document.querySelector(`[data-post-id="${postId}"] .cmt-count`);
      if (cnt) cnt.textContent = +cnt.textContent + 1;
    } catch(err) {
      alert('Ошибка: ' + err.message);
    }
  });
};

/* Отправка сообщения */
function attachRealChat() {
  // Поиск в сайдбаре
  $('chatSearchInput')?.addEventListener('input', () => {
    const q = ($('chatSearchInput').value || '').toLowerCase();
    document.querySelectorAll('#chatContactsList .mci').forEach(el => {
      const name = el.querySelector('.mci-name')?.textContent.toLowerCase() || '';
      el.style.display = name.includes(q) ? '' : 'none';
    });
  });

  // Кнопка «Новый чат» — красивый модал
  const grads = ['linear-gradient(135deg,#7c3aed,#a78bfa)','linear-gradient(135deg,#6366f1,#818cf8)','linear-gradient(135deg,#0ea5e9,#38bdf8)','linear-gradient(135deg,#10b981,#34d399)','linear-gradient(135deg,#f59e0b,#fbbf24)','linear-gradient(135deg,#ef4444,#f87171)'];

  function renderNewChatList(friends, query) {
    const list = $('newChatList');
    if (!list) return;
    const filtered = query ? friends.filter(f => `${f.first_name} ${f.last_name}`.toLowerCase().includes(query.toLowerCase())) : friends;
    if (!filtered.length) {
      list.innerHTML = `<div style="text-align:center;padding:24px 0;font-size:13px;color:var(--text-muted,#9ca3af)">${query ? 'Никого не найдено' : 'Нет друзей'}</div>`;
      return;
    }
    list.innerHTML = '';
    filtered.forEach((f, i) => {
      const name = `${f.first_name} ${f.last_name}`;
      const initials = (f.first_name?.[0]||'') + (f.last_name?.[0]||'');
      const grad = grads[i % grads.length];
      const item = document.createElement('div');
      item.style.cssText = 'display:flex;align-items:center;gap:12px;padding:10px 10px;border-radius:14px;cursor:pointer;transition:background .15s';
      item.innerHTML = `
        <div style="width:44px;height:44px;border-radius:13px;flex-shrink:0;background:${f.avatar ? 'transparent' : grad};display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:700;color:#fff;overflow:hidden;position:relative">
          ${f.avatar ? `<img src="${esc(f.avatar)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">` : esc(initials)}
        </div>
        <div style="flex:1;min-width:0">
          <div style="font-size:14px;font-weight:700;color:var(--text,#111);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(name)}</div>
          ${f.specialty ? `<div style="font-size:12px;color:var(--text-muted,#9ca3af);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(f.specialty)}</div>` : ''}
        </div>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="color:var(--text-muted,#c4b5fd);flex-shrink:0"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`;
      item.addEventListener('mouseover', () => item.style.background = 'rgba(124,58,237,.07)');
      item.addEventListener('mouseout',  () => item.style.background = '');
      item.addEventListener('click', () => {
        closeNewChatModal();
        openChatWith(+f.id, name);
      });
      list.appendChild(item);
    });
  }

  function openNewChatModal() {
    const backdrop = $('newChatBackdrop');
    if (!backdrop) return;
    backdrop.style.display = 'flex';
    renderNewChatList(cachedFriends, '');
    const search = $('newChatSearch');
    if (search) { search.value = ''; setTimeout(() => search.focus(), 80); }
  }

  function closeNewChatModal() {
    const backdrop = $('newChatBackdrop');
    if (backdrop) backdrop.style.display = 'none';
  }

  $('newChatCloseBtn')?.addEventListener('click', closeNewChatModal);
  $('newChatBackdrop')?.addEventListener('click', e => { if (e.target.id === 'newChatBackdrop') closeNewChatModal(); });
  $('newChatSearch')?.addEventListener('input', e => renderNewChatList(cachedFriends, e.target.value));

  $('chatNewBtn')?.addEventListener('click', async () => {
    await ensureFriendsLoaded();
    if (!cachedFriends.length) { alert('У вас пока нет друзей. Добавьте друзей в разделе «Сеть».'); return; }
    openNewChatModal();
  });

  // Форма отправки
  $('liveChatForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const input   = $('liveChatInput');
    const content = window.MF_EMOJI?.getFieldValue
      ? MF_EMOJI.getFieldValue(input)
      : (input?.value || '').trim();
    if (!content || !chatUid) return;
    await ensureFriendsLoaded();
    if (!mfIsFriend(chatUid)) {
      alert('Сообщения доступны только друзьям.');
      setChatComposerLocked(true, 'Писать можно только друзьям. Добавьте пользователя в разделе «Сеть».');
      return;
    }

    // Оптимистичный рендер
    if (window.MF_EMOJI?.clearField) MF_EMOJI.clearField(input);
    else if (input) input.value = '';
    const fakeMsg = { id: 'tmp_' + Date.now(), from_id: currentUser?.id, to_id: chatUid, content, created_at: new Date().toISOString() };
    const c = $('liveChatMessages');
    if (c) {
      const emptyDiv = c.querySelector('[style*="flex-direction:column"]');
      if (emptyDiv) c.innerHTML = '';
      appendChatDayDividerIfNeeded(c, fakeMsg.created_at);
      const bubble = renderBubble(fakeMsg);
      bubble.style.opacity = '.6';
      c.appendChild(bubble);
      c.scrollTop = c.scrollHeight;
    }

    try {
      const d = await api('/messages.php', { method: 'POST', body: JSON.stringify({ to_id: chatUid, content }) });
      if (d.message) {
        // Заменяем временный пузырь на реальный
        const tmp = c?.querySelector(`[data-mid="${fakeMsg.id}"]`);
        if (tmp) tmp.replaceWith(renderBubble(d.message));
        if (d.message.id > chatLastId) chatLastId = d.message.id;
        c && (c.scrollTop = c.scrollHeight);
        loadConversations();
      }
    } catch(err) {
      alert('Ошибка отправки: ' + err.message);
      if (window.MF_EMOJI?.setFieldValue) MF_EMOJI.setFieldValue(input, content);
      else if (input) input.value = content;
      // Убрать временный пузырь
      c?.querySelector(`[data-mid="${fakeMsg.id}"]`)?.remove();
    }
  });

  // Вставка только текста (без HTML) из буфера
  // Enter отправляет, Shift+Enter переносит строку. На телефоне Enter остаётся переносом: там есть кнопка отправки.
  $('liveChatInput')?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    if (window.matchMedia('(pointer: coarse)').matches) return;
    e.preventDefault();
    $('liveChatForm')?.requestSubmit();
  });

  $('liveChatInput')?.addEventListener('paste', (e) => {
    e.preventDefault();
    const text = e.clipboardData?.getData('text/plain') || '';
    if (document.queryCommandSupported?.('insertText')) {
      document.execCommand('insertText', false, text);
    } else {
      const sel = window.getSelection();
      if (sel?.rangeCount) {
        const range = sel.getRangeAt(0);
        range.deleteContents();
        range.insertNode(document.createTextNode(text));
      }
    }
  });

  setChatThreadVisible(false);
}

