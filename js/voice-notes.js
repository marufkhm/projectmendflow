/* Sprint 7, S7-D2 (Аделя): голосовые сообщения в чате.
   Запись — MediaRecorder браузера, отправка — api/voice_notes.php (base64 в JSON),
   проигрывание — аудио загружается с токеном и отдаётся плееру как blob.
   Расшифровка только по нажатию «Текст»: аудио уходит в Google Gemini. */
(function () {
  'use strict';

  var MAX_MS = 120000;
  var rec = null;          // { recorder, stream, chunks, startedAt, timer, cancelled }
  var blobCache = {};      // voiceId -> objectURL

  function $(id) { return document.getElementById(id); }
  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  function apiBase() {
    return typeof getMfApiBase === 'function' ? getMfApiBase() : (location.origin + '/api');
  }
  function authHeaders() {
    var t = typeof resolveAuthToken === 'function' ? resolveAuthToken() : '';
    return t ? { Authorization: 'Bearer ' + t, 'X-Auth-Token': t } : {};
  }
  function supported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  }
  function pickMime() {
    var list = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
    for (var i = 0; i < list.length; i++) {
      if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(list[i])) return list[i];
    }
    return '';
  }

  /* ── Запись ─────────────────────────────────────────────── */
  function setRecordingUi(on) {
    var form = $('liveChatForm');
    if (!form) return;
    form.classList.toggle('is-recording', on);
    var bar = $('voiceRecBar');
    if (bar) bar.hidden = !on;
    var mic = $('voiceMicBtn');
    if (mic) {
      mic.classList.toggle('is-active', on);
      mic.setAttribute('aria-label', on ? 'Отправить голосовое' : 'Записать голосовое');
      mic.title = on ? 'Отправить голосовое' : 'Записать голосовое';
    }
  }

  async function start() {
    if (!supported()) { alert('Браузер не умеет записывать звук. Попробуйте Chrome, Safari или Firefox.'); return; }
    if (typeof chatUid === 'undefined' || !chatUid) return;
    if (typeof mfIsFriend === 'function' && !mfIsFriend(chatUid)) { alert('Сообщения доступны только друзьям.'); return; }
    var stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      alert('Нет доступа к микрофону. Разрешите его в настройках браузера.');
      return;
    }
    var mime = pickMime();
    var recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    rec = { recorder: recorder, stream: stream, chunks: [], startedAt: Date.now(), cancelled: false, to: chatUid };
    recorder.ondataavailable = function (e) { if (e.data && e.data.size) rec.chunks.push(e.data); };
    recorder.onstop = onStop;
    recorder.start(250);
    setRecordingUi(true);
    var t = $('voiceRecTime');
    rec.timer = setInterval(function () {
      var ms = Date.now() - rec.startedAt;
      if (t) t.textContent = fmt(ms) + ' / 2:00';
      if (ms >= MAX_MS) stop(false);
    }, 200);
    if (t) t.textContent = '0:00 / 2:00';
  }

  function stop(cancel) {
    if (!rec) return;
    rec.cancelled = !!cancel;
    rec.durationMs = Math.min(Date.now() - rec.startedAt, MAX_MS);
    clearInterval(rec.timer);
    try { rec.recorder.state !== 'inactive' && rec.recorder.stop(); } catch (e) { onStop(); }
    rec.stream.getTracks().forEach(function (tr) { tr.stop(); });
    setRecordingUi(false);
  }

  async function onStop() {
    var r = rec; rec = null;
    if (!r || r.cancelled) return;
    if (r.durationMs < 600) { alert('Запись слишком короткая'); return; }
    var blob = new Blob(r.chunks, { type: (r.recorder.mimeType || 'audio/webm') });
    if (blob.size > 2 * 1024 * 1024) { alert('Запись больше 2 МБ'); return; }
    var b64 = await new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(String(fr.result).split(',')[1] || ''); };
      fr.onerror = rej;
      fr.readAsDataURL(blob);
    });
    var c = $('liveChatMessages');
    var tmpId = 'tmpv_' + Date.now();
    if (c && typeof renderBubble === 'function') {
      var tmp = renderBubble({ id: tmpId, from_id: window.currentUser && currentUser.id, to_id: r.to, content: '🎤 Отправка…', created_at: new Date().toISOString() });
      tmp.style.opacity = '.6';
      c.appendChild(tmp);
      c.scrollTop = c.scrollHeight;
    }
    try {
      var d = await api('/voice_notes.php', {
        method: 'POST',
        timeoutMs: 30000,
        body: JSON.stringify({ action: 'send', to_id: r.to, audio: b64, duration_ms: r.durationMs }),
      });
      blobCache[d.message.voice.id] = URL.createObjectURL(blob);
      var el = c && c.querySelector('[data-mid="' + tmpId + '"]');
      if (el) el.replaceWith(renderBubble(d.message));
      if (typeof chatLastId !== 'undefined' && d.message.id > chatLastId) chatLastId = d.message.id;
      if (typeof loadConversations === 'function') loadConversations();
    } catch (e) {
      var el2 = c && c.querySelector('[data-mid="' + tmpId + '"]');
      if (el2) el2.remove();
      alert('Голосовое не отправлено: ' + e.message);
    }
  }

  /* ── Пузырь ─────────────────────────────────────────────── */
  function transcriptHtml(v) {
    if (v.transcript_status === 'done') return '<div class="vn-text">' + escHtml(v.transcript) + '</div>';
    if (v.transcript_status === 'empty') return '<div class="vn-text vn-text-muted">Речь не распознана</div>';
    return '';
  }

  function bodyHtml(m) {
    var v = m.voice;
    var showBtn = v.transcript_status !== 'done' && v.transcript_status !== 'empty';
    return '<div class="vn" data-voice-id="' + v.id + '">' +
      '<button type="button" class="vn-play" aria-label="Слушать">' +
        '<svg class="vn-ico-play" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>' +
        '<svg class="vn-ico-pause" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>' +
      '</button>' +
      '<div class="vn-track"><div class="vn-progress"></div></div>' +
      '<span class="vn-dur">' + fmt(v.duration_ms) + '</span>' +
      (showBtn ? '<button type="button" class="vn-tr-btn" title="Расшифровать. Запись будет отправлена в Google Gemini">Текст</button>' : '') +
    '</div>' + '<div class="vn-tr">' + transcriptHtml(v) + '</div>';
  }

  async function audioUrl(id) {
    if (blobCache[id]) return blobCache[id];
    var res = await fetch(apiBase() + '/voice_notes.php?id=' + encodeURIComponent(id), { headers: authHeaders(), credentials: 'same-origin' });
    if (!res.ok) throw new Error('Запись недоступна');
    blobCache[id] = URL.createObjectURL(await res.blob());
    return blobCache[id];
  }

  var current = null; // { audio, root }
  function bind(root, m) {
    var v = m.voice;
    var box = root.querySelector('.vn');
    if (!box) return;
    var play = box.querySelector('.vn-play');
    var prog = box.querySelector('.vn-progress');
    var dur = box.querySelector('.vn-dur');
    play.addEventListener('click', async function () {
      if (current && current.box === box) {
        if (current.audio.paused) current.audio.play(); else current.audio.pause();
        return;
      }
      if (current) { current.audio.pause(); }
      play.disabled = true;
      try {
        var a = new Audio(await audioUrl(v.id));
        current = { audio: a, box: box };
        a.addEventListener('play', function () { box.classList.add('is-playing'); });
        a.addEventListener('pause', function () { box.classList.remove('is-playing'); });
        a.addEventListener('ended', function () { box.classList.remove('is-playing'); prog.style.width = '0'; dur.textContent = fmt(v.duration_ms); current = null; });
        a.addEventListener('timeupdate', function () {
          var total = v.duration_ms / 1000;
          prog.style.width = Math.min(100, a.currentTime / total * 100) + '%';
          dur.textContent = fmt(a.currentTime * 1000);
        });
        await a.play();
      } catch (e) {
        alert(e.message || 'Не удалось воспроизвести');
      } finally { play.disabled = false; }
    });
    var trBtn = box.querySelector('.vn-tr-btn');
    if (trBtn) trBtn.addEventListener('click', async function () {
      trBtn.disabled = true;
      trBtn.textContent = '…';
      try {
        var d = await api('/voice_notes.php', { method: 'POST', timeoutMs: 35000, body: JSON.stringify({ action: 'transcribe', id: v.id }) });
        m.voice = d.voice;
        root.querySelector('.vn-tr').innerHTML = transcriptHtml(d.voice);
        trBtn.remove();
      } catch (e) {
        trBtn.disabled = false;
        trBtn.textContent = 'Текст';
        root.querySelector('.vn-tr').innerHTML = '<div class="vn-text vn-text-muted">' + escHtml(e.message) + '</div>';
      }
    });
  }

  /* ── Кнопка микрофона в форме ───────────────────────────── */
  function mount() {
    var form = $('liveChatForm');
    if (!form || $('voiceMicBtn')) return;
    var send = form.querySelector('.msg-send-btn');
    var mic = document.createElement('button');
    mic.type = 'button';
    mic.id = 'voiceMicBtn';
    mic.className = 'msg-emoji-btn vn-mic';
    mic.title = 'Записать голосовое';
    mic.setAttribute('aria-label', 'Записать голосовое');
    mic.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v1a7 7 0 0 0 14 0v-1"/><line x1="12" y1="18" x2="12" y2="22"/></svg>';
    var bar = document.createElement('div');
    bar.id = 'voiceRecBar';
    bar.className = 'vn-rec-bar';
    bar.hidden = true;
    bar.innerHTML = '<span class="vn-rec-dot" aria-hidden="true"></span><span id="voiceRecTime">0:00 / 2:00</span>' +
      '<button type="button" class="vn-rec-cancel" id="voiceRecCancel">Отмена</button>';
    form.insertBefore(bar, send);
    form.insertBefore(mic, send);
    if (!supported()) { mic.disabled = true; mic.title = 'Браузер не поддерживает запись звука'; }
    mic.addEventListener('click', function () { rec ? stop(false) : start(); });
    $('voiceRecCancel').addEventListener('click', function () { stop(true); });
  }

  window.MfVoiceNotes = { bodyHtml: bodyHtml, bind: bind, mount: mount, stopIfRecording: function () { if (rec) stop(true); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
