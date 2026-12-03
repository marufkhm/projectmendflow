/* Sprint 7, S7-D1 (Аделя): отметка на мероприятии по QR-коду.
   Организатор: кнопка «QR для входа» → полноэкранный код, меняется каждые 30 секунд,
   рядом живой счётчик «Пришли N из M» и список отметившихся.
   Участник: сканирует код камерой телефона → открывается сайт со ссылкой ?checkin=ID.TOKEN →
   отметка проходит сама (если не вошёл — после входа).
   QR рисует библиотека qrcode-generator 1.4.4 (MIT), подключена в index.html. */
(function () {
  'use strict';

  var PENDING_KEY = 'mf_pending_checkin';
  var state = { event: null, qrTimer: null, attTimer: null };

  function $(id) { return document.getElementById(id); }
  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function token() { return typeof resolveAuthToken === 'function' ? resolveAuthToken() : ''; }
  function checkinUrl(eventId, tok) {
    var base = location.origin + (window.__MF_APP_BASE__ || '') + '/';
    return base + '?checkin=' + encodeURIComponent(eventId + '.' + tok);
  }

  /* ── Детали мероприятия ─────────────────────────────────── */
  function onDetail(event) {
    state.event = event;
    var actions = $('eventDetailActionBtns');
    if (!actions) return;
    var btn = $('eventCheckinQrBtn');
    var canShow = event.is_owner && event.event_format === 'offline' && event.status === 'active';
    if (canShow && !btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'eventCheckinQrBtn';
      btn.className = 'ghost-button wide event-action-btn';
      btn.innerHTML = '<span class="event-btn-icon" aria-hidden="true">▦</span> QR для входа';
      btn.addEventListener('click', function () { openQr(state.event); });
      actions.insertBefore(btn, actions.firstChild);
    }
    if (btn) btn.hidden = !canShow;

    var badge = $('eventCheckedInBadge');
    if (!badge) {
      badge = document.createElement('div');
      badge.id = 'eventCheckedInBadge';
      badge.className = 'ec-badge';
      actions.parentNode.insertBefore(badge, actions);
    }
    var parts = [];
    if (event.my_checked_in) parts.push('<strong>✓ Вы отметились на месте</strong>');
    if (event.event_format === 'offline' && event.checked_in_count > 0) parts.push('Пришли по QR: ' + event.checked_in_count);
    badge.innerHTML = parts.join('<br>');
    badge.hidden = !parts.length;
  }

  /* ── Экран организатора ─────────────────────────────────── */
  function ensureModal() {
    var m = $('ecModal');
    if (m) return m;
    m = document.createElement('div');
    m.id = 'ecModal';
    m.className = 'ec-modal';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    m.setAttribute('aria-labelledby', 'ecTitle');
    m.innerHTML =
      '<div class="ec-card">' +
        '<button type="button" class="ec-close" id="ecClose" aria-label="Закрыть">×</button>' +
        '<h2 id="ecTitle">Отметка на входе</h2>' +
        '<p class="ec-sub" id="ecSub"></p>' +
        '<div class="ec-qr" id="ecQr" aria-label="QR-код для отметки"></div>' +
        '<div class="ec-timer"><div class="ec-timer-bar" id="ecTimerBar"></div></div>' +
        '<p class="ec-hint" id="ecHint">Попросите гостей навести камеру телефона на код. Код меняется каждые 30 секунд.</p>' +
        '<div class="ec-count" id="ecCount">—</div>' +
        '<ul class="ec-people" id="ecPeople"></ul>' +
      '</div>';
    document.body.appendChild(m);
    m.addEventListener('click', function (e) { if (e.target === m) closeQr(); });
    $('ecClose').addEventListener('click', closeQr);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && m.classList.contains('is-open')) closeQr(); });
    return m;
  }

  function drawQr(text) {
    var box = $('ecQr');
    if (typeof window.qrcode !== 'function') {
      box.innerHTML = '<p class="ec-err">Библиотека QR не загрузилась. Ссылка для отметки:<br><code>' + escHtml(text) + '</code></p>';
      return;
    }
    var qr = window.qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    box.innerHTML = qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
  }

  async function refreshQr(event) {
    try {
      var d = await api('/events.php?action=checkin_qr&id=' + encodeURIComponent(event.id));
      drawQr(checkinUrl(event.id, d.token));
      $('ecSub').textContent = event.title;
      $('ecHint').textContent = d.open
        ? 'Попросите гостей навести камеру телефона на код. Код меняется каждые 30 секунд.'
        : 'Отметка работает с ' + new Date(d.opens_at * 1000).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) +
          ' до ' + new Date(d.closes_at * 1000).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + '.';
      var bar = $('ecTimerBar');
      bar.style.transition = 'none';
      bar.style.width = (d.expires_in / d.window_s * 100) + '%';
      void bar.offsetWidth;
      bar.style.transition = 'width ' + d.expires_in + 's linear';
      bar.style.width = '0%';
      clearTimeout(state.qrTimer);
      state.qrTimer = setTimeout(function () { refreshQr(event); }, (d.expires_in + 0.3) * 1000);
    } catch (e) {
      $('ecQr').innerHTML = '<p class="ec-err">' + escHtml(e.message) + '</p>';
      clearTimeout(state.qrTimer);
      state.qrTimer = setTimeout(function () { refreshQr(event); }, 5000);
    }
  }

  async function refreshAttendance(event) {
    try {
      var d = await api('/events.php?action=attendance&id=' + encodeURIComponent(event.id));
      $('ecCount').innerHTML = 'Пришли <strong>' + d.checked_in + '</strong> из ' + d.going + ' записавшихся';
      $('ecPeople').innerHTML = d.people.slice(0, 50).map(function (p) {
        var t = new Date(p.checked_in_at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
        return '<li><span>' + escHtml((p.first_name || '') + ' ' + (p.last_name || '')) + '</span><time>' + t + '</time></li>';
      }).join('');
    } catch (e) { /* счётчик обновится на следующем шаге */ }
  }

  function openQr(event) {
    var m = ensureModal();
    m.classList.add('is-open');
    document.body.classList.add('ec-lock');
    $('ecQr').innerHTML = '';
    $('ecPeople').innerHTML = '';
    refreshQr(event);
    refreshAttendance(event);
    clearInterval(state.attTimer);
    state.attTimer = setInterval(function () { refreshAttendance(event); }, 4000);
    $('ecClose').focus();
  }

  function closeQr() {
    var m = $('ecModal');
    if (m) m.classList.remove('is-open');
    document.body.classList.remove('ec-lock');
    clearTimeout(state.qrTimer);
    clearInterval(state.attTimer);
    if (state.event && typeof openEventDetail === 'function') openEventDetail(state.event.id);
  }

  /* ── Сторона участника ──────────────────────────────────── */
  function readLinkParam() {
    var p = new URLSearchParams(location.search).get('checkin');
    if (!p) return null;
    var m = /^(\d+)\.([0-9a-f]{16})$/i.exec(p);
    var url = new URL(location.href);
    url.searchParams.delete('checkin');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    return m ? { eventId: +m[1], token: m[2].toLowerCase(), at: Date.now() } : null;
  }

  function toast(html, ok) {
    var t = document.createElement('div');
    t.className = 'ec-toast ' + (ok ? 'is-ok' : 'is-err');
    t.setAttribute('role', 'status');
    t.innerHTML = html;
    document.body.appendChild(t);
    setTimeout(function () { t.classList.add('is-gone'); }, 5000);
    setTimeout(function () { t.remove(); }, 5600);
  }

  async function submit(p) {
    try { sessionStorage.removeItem(PENDING_KEY); } catch (e) {}
    try {
      var d = await api('/events.php?action=checkin', {
        method: 'POST',
        body: JSON.stringify({ action: 'checkin', event_id: p.eventId, token: p.token }),
      });
      toast(d.already ? '✓ Вы уже отмечены на этом мероприятии' : '✓ Вы отметились. Хорошего мероприятия!', true);
    } catch (e) {
      toast(escHtml(e.message), false);
    }
    if (typeof openEventDetail === 'function') openEventDetail(p.eventId);
  }

  function init() {
    var p = readLinkParam();
    if (!p) {
      try { p = JSON.parse(sessionStorage.getItem(PENDING_KEY) || 'null'); } catch (e) { p = null; }
      // Код живёт ~60 секунд; если вход занял дольше, сервер честно ответит «код устарел».
      if (p && Date.now() - p.at > 10 * 60 * 1000) p = null;
    }
    if (!p) return;
    try { sessionStorage.setItem(PENDING_KEY, JSON.stringify(p)); } catch (e) {}
    var tries = 0;
    var t = setInterval(function () {
      tries++;
      // Ждём, пока приложение загрузит пользователя (после входа, если нужно).
      if (token() && window.currentUser) { clearInterval(t); submit(p); }
      else if (tries === 20 && !token()) toast('Войдите в аккаунт — отметка на мероприятии пройдёт сразу после входа', true);
      else if (tries > 900) clearInterval(t);
    }, 400);
  }

  window.MfEventCheckin = { onDetail: onDetail, open: openQr };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
