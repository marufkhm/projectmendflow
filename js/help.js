/**
 * Mendflow «Помощь»: вопросы помощнику и обращения пользователя,
 * а также вкладка «Обращения» в панели модерации. API — api/support.php.
 */
(function () {
  'use strict';
  if (window.helpLoad) return;

  var STATUS_LABELS = { new: 'Новое', reviewed: 'В работе', resolved: 'Решено' };
  var PRIORITY_LABELS = { urgent: 'Срочно', high: 'Важно' };
  var OFFER_AFTER = 3; // как MF_SUPPORT_OFFER_HUMAN_ATTEMPT в support_lib.php
  var st = { mounted: false, tab: 'ask', chat: [], busy: false, openTicket: null, failures: 0, context: [], rejected: [] };
  var adm = { filter: 'new', bound: false };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function fmt(d) { var x = d ? new Date(d) : null; return x && !isNaN(x) ? x.toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''; }
  function toast(msg, kind) { if (window.mfToast) window.mfToast(msg, kind); }

  function threadHtml(messages, mineSender) {
    return messages.map(function (m) {
      var mine = m.sender === mineSender;
      var who = m.sender === 'moderator' ? 'Модератор' : (mineSender === 'user' ? 'Вы' : 'Пользователь');
      return '<div class="hp-msg ' + (mine ? 'hp-msg--mine' : '') + '"><div class="hp-msg-who">' + who + ' · ' + esc(fmt(m.created_at)) + '</div><div class="hp-msg-body">' + esc(m.body) + '</div></div>';
    }).join('');
  }

  function badges(t) {
    var p = PRIORITY_LABELS[t.priority];
    return '<span class="adm-status adm-status--' + esc(t.status) + '">' + esc(STATUS_LABELS[t.status] || t.status) + '</span>' +
      (p ? '<span class="hp-prio hp-prio--' + esc(t.priority) + '">' + p + '</span>' : '');
  }

  /* ── Раздел пользователя ─────────────────────────────── */
  function mount() {
    var root = $('helpRoot');
    if (!root || st.mounted) return root;
    st.mounted = true;
    root.innerHTML =
      '<header class="pv-hero"><div class="pv-hero-copy"><h1 class="pv-title">Чем вам помочь?</h1>' +
        '<p class="pv-sub">Помощник отвечает по справке Mendflow. Если решить вопрос не получится, его можно передать модератору.</p></div></header>' +
      '<div class="hp-tabs" role="tablist">' +
        '<button type="button" class="hp-tab" role="tab" data-hp-tab="ask">Спросить</button>' +
        '<button type="button" class="hp-tab" role="tab" data-hp-tab="tickets">Мои обращения</button>' +
      '</div>' +
      '<div id="hpBody"></div>';
    root.addEventListener('click', onClick);
    root.addEventListener('submit', onSubmit);
    return root;
  }

  function render() {
    var root = mount();
    if (!root) return;
    root.querySelectorAll('[data-hp-tab]').forEach(function (b) {
      var on = b.dataset.hpTab === st.tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (st.tab === 'ask') renderAsk();
    else if (st.openTicket) loadTicket(st.openTicket);
    else loadTickets();
  }

  function chatItemHtml(item, i) {
    if (item.role === 'user') return '<div class="hp-msg hp-msg--mine"><div class="hp-msg-body">' + esc(item.text) + '</div></div>';
    var articles = (item.articles || []).map(function (a) {
      return '<details class="hp-article"><summary>' + esc(a.title) + '</summary><p>' + esc(a.body) + '</p></details>';
    }).join('');
    var action = '';
    if (item.ticketId) {
      action = '<button type="button" class="hp-link" data-hp-open="' + item.ticketId + '">Открыть обращение #' + item.ticketId + '</button>';
    } else if (item.status === 'no_match' && item.offerHuman) {
      action = '<button type="button" class="hp-link" data-hp-escalate="' + i + '">Передать модератору</button>';
    } else if (item.status === 'answered' && i === st.chat.length - 1 && !st.busy) {
      action = st.failures >= OFFER_AFTER - 1
        ? '<button type="button" class="hp-link" data-hp-escalate="' + i + '">Не помогло, передать модератору</button>'
        : '<button type="button" class="hp-link" data-hp-retry="' + i + '">Не помогло</button>';
    }
    return '<div class="hp-msg"><div class="hp-msg-who">Помощник</div><div class="hp-msg-body">' + esc(item.text) + '</div>' + articles + action + '</div>';
  }

  function suggestHtml() {
    if (!st.suggest || !st.suggest.articles.length) return '';
    return '<div class="hp-suggest"><p class="hp-suggest-title">Частые вопросы' + (st.suggest.label ? ' в разделе «' + esc(st.suggest.label) + '»' : '') + '</p>' +
      st.suggest.articles.map(function (a, i) {
        return '<button type="button" class="hp-suggest-item" data-hp-suggest="' + i + '">' + esc(a.title) + '</button>';
      }).join('') + '</div>';
  }

  function askChatHtml() {
    return suggestHtml() + (st.chat.length ? st.chat.map(chatItemHtml).join('') : '<p class="hp-empty">Например: «Как сменить пароль?» или «Как пожаловаться на пост?»</p>') +
      (st.busy ? '<div class="hp-msg"><div class="hp-msg-body hp-typing">Ищу ответ…</div></div>' : '');
  }

  function renderAsk() {
    // Форма не пересоздаётся при каждом ответе: поле ввода остаётся на месте и не теряет фокус.
    if (!$('hpAskForm')) {
      $('hpBody').innerHTML =
        '<div class="hp-chat-card">' +
          '<div class="hp-chat" id="hpChat"></div>' +
          '<form class="hp-form" id="hpAskForm">' +
            '<textarea class="hp-input" id="hpAskInput" rows="2" maxlength="1000" placeholder="Ваш вопрос" aria-label="Ваш вопрос"></textarea>' +
            '<button type="submit" class="primary-button hp-send">Спросить</button>' +
          '</form>' +
          '<p class="hp-note">Вопрос может обрабатывать внешний ИИ-сервис. Не указывайте пароли, коды из писем и личные данные.</p>' +
        '</div>';
    }
    var chat = $('hpChat');
    chat.innerHTML = askChatHtml();
    chat.scrollTop = chat.scrollHeight;
    var send = document.querySelector('#hpAskForm .hp-send');
    if (send) send.disabled = !!st.busy;
  }

  /* Неудачные попытки считаются, пока вопрос не решён: успешный ответ и новый вопрос начинают счёт заново */
  async function request(text, extra) {
    st.busy = true;
    renderAsk();
    var context = st.context.slice();
    var question = context.concat([text]).join('\n');
    try {
      var d = await window.api('/support.php', {
        method: 'POST',
        body: JSON.stringify(Object.assign({ action: 'ask', message: text, attempt: st.failures + 1, context: context, exclude: st.rejected }, extra || {})),
        timeoutMs: 25000,
      });
      if (d.status === 'no_match') {
        st.failures++;
        st.context.push(text);
      }
      st.chat.push({ role: 'bot', text: d.answer, articles: d.articles, status: d.status, offerHuman: !!d.offer_human, ticketId: d.ticket_id || null, question: question, text0: text });
    } catch (err) {
      st.failures++;
      st.chat.push({ role: 'bot', text: err.message || 'Не получилось ответить. Попробуйте ещё раз.', status: 'no_match', offerHuman: st.failures >= OFFER_AFTER, question: question, text0: text });
    }
    st.busy = false;
    if (st.tab === 'ask' && $('hpBody')) renderAsk();
  }

  function ask(text) {
    var last = st.chat[st.chat.length - 1];
    if (last && last.role === 'bot' && last.status === 'answered') {
      st.failures = 0;
      st.context = [];
      st.rejected = [];
    }
    st.chat.push({ role: 'user', text: text });
    request(text);
  }

  /* «Не помогло»: пробуем ответить по другой статье */
  function retry(i) {
    var item = st.chat[i];
    if (!item) return;
    st.failures++;
    (item.articles || []).forEach(function (a) { st.rejected.push(a.id); });
    st.chat.push({ role: 'user', text: 'Не помогло' });
    request(item.text0);
  }

  async function escalate(i) {
    var item = st.chat[i];
    if (!item || item.ticketId) return;
    try {
      var d = await window.api('/support.php', { method: 'POST', body: JSON.stringify({ action: 'create_ticket', message: item.question }) });
      item.ticketId = d.ticket_id;
      item.text = 'Передал вопрос модератору. Ответ появится здесь, в разделе «Мои обращения», и придёт в уведомления.';
      item.articles = [];
      st.failures = 0;
      st.context = [];
      st.rejected = [];
      renderAsk();
    } catch (err) {
      toast(err.message || 'Не удалось создать обращение', 'error');
    }
  }

  async function loadTickets() {
    var body = $('hpBody');
    body.innerHTML = '<p class="hp-empty">Загрузка…</p>';
    try {
      var d = await window.api('/support.php?action=my_tickets');
      var rows = d.tickets || [];
      body.innerHTML = rows.length ? '<div class="hp-list">' + rows.map(function (t) {
        return '<button type="button" class="hp-ticket" data-hp-open="' + t.id + '"><span class="hp-ticket-top">#' + t.id + ' ' + badges(t) +
          (t.user_unread ? '<span class="hp-new">Новый ответ</span>' : '') + '<time>' + esc(fmt(t.updated_at)) + '</time></span><span class="hp-ticket-subj">' + esc(t.subject) + '</span></button>';
      }).join('') + '</div>' : '<p class="hp-empty">Обращений пока нет</p>';
    } catch (err) {
      body.innerHTML = '<p class="hp-empty">' + esc(err.message || 'Не удалось загрузить обращения') + '</p>';
    }
  }

  async function loadTicket(id) {
    var body = $('hpBody');
    body.innerHTML = '<p class="hp-empty">Загрузка…</p>';
    try {
      var d = await window.api('/support.php?action=ticket&id=' + encodeURIComponent(id));
      var closed = d.ticket.status === 'resolved';
      body.innerHTML =
        '<button type="button" class="hp-link" data-hp-back>← Все обращения</button>' +
        '<div class="hp-ticket-head">#' + d.ticket.id + ' ' + badges(d.ticket) + '</div>' +
        '<div class="hp-chat hp-chat--thread">' + threadHtml(d.messages, 'user') + '</div>' +
        (closed ? '<p class="hp-note">Обращение закрыто. Если вопрос остался, задайте его заново на вкладке «Спросить».</p>' :
          '<form class="hp-form" id="hpReplyForm" data-id="' + d.ticket.id + '"><textarea class="hp-input" id="hpReplyInput" rows="2" maxlength="1000" placeholder="Дополнить обращение" aria-label="Дополнить обращение"></textarea><button type="submit" class="primary-button hp-send">Отправить</button></form>');
    } catch (err) {
      st.openTicket = null;
      body.innerHTML = '<p class="hp-empty">' + esc(err.message || 'Не удалось открыть обращение') + '</p><button type="button" class="hp-link" data-hp-back>← Все обращения</button>';
    }
  }

  function onClick(e) {
    var t = e.target;
    var tab = t.closest('[data-hp-tab]');
    if (tab) { st.tab = tab.dataset.hpTab; st.openTicket = null; render(); return; }
    var open = t.closest('[data-hp-open]');
    if (open) { st.tab = 'tickets'; st.openTicket = +open.dataset.hpOpen; render(); return; }
    if (t.closest('[data-hp-back]')) { st.openTicket = null; render(); return; }
    var again = t.closest('[data-hp-retry]');
    if (again) { again.disabled = true; retry(+again.dataset.hpRetry); return; }
    var sug = t.closest('[data-hp-suggest]');
    if (sug && st.suggest) {
      var a = st.suggest.articles[+sug.dataset.hpSuggest];
      if (a) {
        st.chat.push({ role: 'user', text: a.title });
        st.chat.push({ role: 'bot', text: a.body, articles: [], status: 'greeting' });
        renderAsk();
      }
      return;
    }
    var esca = t.closest('[data-hp-escalate]');
    if (esca) { esca.disabled = true; escalate(+esca.dataset.hpEscalate); }
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (e.target.id === 'hpAskForm') {
      var text = ($('hpAskInput').value || '').trim();
      if (text && !st.busy) {
        $('hpAskInput').value = '';
        ask(text);
      }
    } else if (e.target.id === 'hpReplyForm') {
      var msg = ($('hpReplyInput').value || '').trim();
      if (!msg) return;
      try {
        await window.api('/support.php', { method: 'POST', body: JSON.stringify({ action: 'reply', id: +e.target.dataset.id, message: msg }) });
        loadTicket(+e.target.dataset.id);
      } catch (err) {
        toast(err.message || 'Не удалось отправить', 'error');
      }
    }
  }

  window.helpLoad = function () { render(); };
  /* S6-A5: помощник, открытый кнопкой «?» из раздела, сразу предлагает статьи этого раздела. */
  window.helpOpenForSection = async function (section, label) {
    st.tab = 'ask';
    st.openTicket = null;
    try {
      var d = await window.api('/support.php?action=suggest&section=' + encodeURIComponent(section || ''));
      st.suggest = { label: label || '', articles: d.articles || [] };
    } catch (e) {
      st.suggest = null;
    }
    if (st.mounted) render();
  };
  window.helpOpenTicket = function (id) { st.tab = 'tickets'; st.openTicket = +id; if (st.mounted) render(); };

  /* ── Вкладка «Обращения» в панели модерации ──────────── */
  function admBind() {
    if (adm.bound) return;
    var panel = $('adminPanelSupport');
    if (!panel) return;
    adm.bound = true;
    panel.addEventListener('click', admOnClick);
    panel.addEventListener('submit', admOnSubmit);
  }

  function admRowHtml(t) {
    var name = esc(t.user_name || ('ID ' + t.user_id));
    return '<article class="adm-row hp-adm-row" data-sup-id="' + t.id + '">' +
      '<div class="adm-row-top"><span class="adm-row-id">#' + t.id + '</span>' + badges(t) + '<time class="adm-row-time">' + esc(window.adminFormatDate ? window.adminFormatDate(t.updated_at) : fmt(t.updated_at)) + '</time></div>' +
      '<div class="adm-row-body">' +
        '<p class="adm-row-line"><strong>Кто:</strong> ' + name + ' <span class="adm-row-email">' + esc(t.user_email) + '</span></p>' +
        '<p class="adm-row-line"><strong>Тема:</strong> ' + esc(t.topic_label) + '</p>' +
        '<p class="adm-row-preview">«' + esc(t.subject) + '»</p>' +
      '</div>' +
      '<div class="adm-row-actions">' +
        '<button type="button" class="primary-button adm-action-btn" data-sup-open="' + t.id + '">Открыть</button>' +
        '<button type="button" class="adm-link-btn" data-sup-profile="' + t.user_id + '">Профиль</button>' +
        '<button type="button" class="adm-link-btn" data-sup-user="' + esc(t.user_email) + '">В «Пользователях»</button>' +
      '</div>' +
      '<div class="hp-adm-thread" id="supThread' + t.id + '"></div>' +
    '</article>';
  }

  async function admLoadList() {
    var list = $('adminSupportList');
    if (!list) return;
    admBind();
    list.innerHTML = '<p class="adm-empty">Загрузка…</p>';
    try {
      var d = await window.moderatorApi('/support.php?action=admin_list&status=' + encodeURIComponent(adm.filter));
      var rows = d.tickets || [];
      list.innerHTML = rows.length ? rows.map(admRowHtml).join('') : '<p class="adm-empty">Обращений в этом статусе пока нет</p>';
    } catch (err) {
      list.innerHTML = '<p class="adm-empty">' + esc(err.message || 'Не удалось загрузить обращения') + '</p>';
    }
  }

  async function admOpen(id) {
    var box = $('supThread' + id);
    if (!box) return;
    box.innerHTML = '<p class="adm-empty">Загрузка…</p>';
    try {
      var d = await window.moderatorApi('/support.php?action=admin_ticket&id=' + id);
      var s = d.ticket.status;
      box.innerHTML =
        '<div class="hp-chat hp-chat--thread">' + threadHtml(d.messages, 'moderator') + '</div>' +
        '<form class="hp-form" data-sup-reply="' + id + '"><textarea class="hp-input" rows="3" maxlength="1000" placeholder="Ответ пользователю" aria-label="Ответ пользователю"></textarea><button type="submit" class="primary-button hp-send">Ответить</button></form>' +
        '<div class="adm-row-actions">' +
          (s !== 'resolved' ? '<button type="button" class="ghost-button adm-action-btn" data-sup-status="resolved" data-id="' + id + '">Решено</button>' : '') +
          (s !== 'reviewed' ? '<button type="button" class="ghost-button adm-action-btn" data-sup-status="reviewed" data-id="' + id + '">В работу</button>' : '') +
        '</div>';
    } catch (err) {
      box.innerHTML = '<p class="adm-empty">' + esc(err.message || 'Не удалось открыть') + '</p>';
    }
  }

  function admRefreshBadges() {
    if (typeof window.mfCheckPlatformAdmin === 'function') window.mfCheckPlatformAdmin();
  }

  async function admOnClick(e) {
    var t = e.target;
    var f = t.closest('[data-sup-filter]');
    if (f) {
      adm.filter = f.dataset.supFilter;
      $('adminPanelSupport').querySelectorAll('[data-sup-filter]').forEach(function (b) {
        var on = b === f;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      admLoadList();
      return;
    }
    var open = t.closest('[data-sup-open]');
    if (open) { admOpen(+open.dataset.supOpen); return; }
    var prof = t.closest('[data-sup-profile]');
    if (prof && window.openUserProfile) { window.openUserProfile({ db_id: +prof.dataset.supProfile, title: 'Пользователь', tags: [] }); return; }
    var usr = t.closest('[data-sup-user]');
    if (usr) {
      var input = $('adminUsersSearch');
      if (input) input.value = usr.dataset.supUser;
      window.adminSwitchPanel('users');
      $('adminUsersSearchBtn')?.click();
      return;
    }
    var status = t.closest('[data-sup-status]');
    if (status) {
      status.disabled = true;
      try {
        await window.moderatorApi('/support.php', { method: 'POST', body: JSON.stringify({ action: 'admin_status', id: +status.dataset.id, status: status.dataset.supStatus }) });
        toast('Статус обновлён', 'success');
        admRefreshBadges();
        admLoadList();
      } catch (err) {
        toast(err.message || 'Ошибка', 'error');
        status.disabled = false;
      }
    }
  }

  async function admOnSubmit(e) {
    var form = e.target.closest('[data-sup-reply]');
    if (!form) return;
    e.preventDefault();
    var area = form.querySelector('textarea');
    var msg = (area.value || '').trim();
    if (!msg) return;
    var btn = form.querySelector('button');
    btn.disabled = true;
    try {
      await window.moderatorApi('/support.php', { method: 'POST', body: JSON.stringify({ action: 'admin_reply', id: +form.dataset.supReply, message: msg }) });
      toast('Ответ отправлен', 'success');
      admRefreshBadges();
      admOpen(+form.dataset.supReply);
    } catch (err) {
      toast(err.message || 'Не удалось отправить', 'error');
      btn.disabled = false;
    }
  }

  window.adminLoadSupport = admLoadList;

  /* defer: при F5 на #/help раздел мог открыться раньше загрузки этого файла */
  var view = $('helpView');
  if (view && !view.classList.contains('is-hidden')) render();
})();
