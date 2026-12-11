/* Sprint 7, S7-M1 (Маруф): голосовой интерфейс.
   Речь распознаёт сам браузер (Web Speech API), ответы озвучивает speechSynthesis.
   Mendflow аудио не получает и не хранит; на сервер уходят только обычные действия
   (поиск, вопрос помощнику), как если бы их ввели с клавиатуры.
   Разбор команд — js/voice-intents.js. Кнопка — #voiceButton в верхней панели, сочетание Alt+V. */
(function () {
  'use strict';
  var I = window.MfVoiceIntents;
  if (!I) return;

  var Rec = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  var LS_SPEAK = 'mf_voice_speak';
  var LS_LANG = 'mf_voice_lang';

  var root, statusEl, transcriptEl, form, input, modeBtns, speakToggle, langSel, helpList, micBtn;
  var rec = null, listening = false, mode = 'command';
  var lastEditable = null, lastEditableAt = 0;

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function speakOn() { return localStorage.getItem(LS_SPEAK) !== '0'; }
  function lang() { return localStorage.getItem(LS_LANG) || 'ru-RU'; }

  function isEditable(el) {
    if (!el || !el.tagName) return false;
    if (root && root.contains(el)) return false;
    if (el.isContentEditable) return true;
    if (el.tagName === 'TEXTAREA') return !el.disabled && !el.readOnly;
    if (el.tagName === 'INPUT') {
      var t = (el.type || 'text').toLowerCase();
      return ['text', 'search', ''].indexOf(t) >= 0 && !el.disabled && !el.readOnly;
    }
    return false;
  }
  function visible(el) { return !!(el && el.isConnected && el.getClientRects().length); }

  // Поле, в котором был курсор до нажатия на микрофон: в него и диктуем.
  document.addEventListener('focusin', function (e) {
    if (isEditable(e.target)) { lastEditable = e.target; lastEditableAt = Date.now(); }
  });

  /* ── Панель ─────────────────────────────────────────────── */
  function build() {
    if (root) return;
    root = document.createElement('section');
    root.className = 'mf-voice';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Голосовое управление');
    root.innerHTML =
      '<header class="mf-voice-head">' +
        '<button type="button" class="mf-voice-mic" data-voice-mic aria-label="Начать слушать"><span class="mf-voice-pulse" aria-hidden="true"></span>' + micSvg(22) + '</button>' +
        '<div class="mf-voice-state"><strong data-voice-status aria-live="polite">Голосовое управление</strong>' +
        '<span class="mf-voice-transcript" data-voice-transcript></span></div>' +
        '<button type="button" class="mf-voice-close" data-voice-close aria-label="Закрыть">×</button>' +
      '</header>' +
      '<div class="mf-voice-modes" role="group" aria-label="Режим">' +
        '<button type="button" data-voice-mode="command" aria-pressed="true">Команда</button>' +
        '<button type="button" data-voice-mode="dictate" aria-pressed="false">Диктовка в поле</button>' +
      '</div>' +
      '<form class="mf-voice-form" data-voice-form>' +
        '<input type="text" class="mf-voice-input" data-voice-input autocomplete="off" placeholder="Скажите или введите команду" aria-label="Команда текстом">' +
        '<button type="submit" class="mf-voice-go">OK</button>' +
      '</form>' +
      '<details class="mf-voice-help"><summary>Что можно сказать</summary><ul data-voice-help></ul></details>' +
      '<footer class="mf-voice-foot">' +
        '<label><input type="checkbox" data-voice-speak> Озвучивать ответы</label>' +
        '<select data-voice-lang aria-label="Язык распознавания"><option value="ru-RU">Русский</option><option value="en-US">English</option><option value="kk-KZ">Қазақша</option></select>' +
      '</footer>' +
      '<p class="mf-voice-note">Речь распознаёт браузер. В Chrome и Edge звук обрабатывает облачный сервис производителя браузера. Mendflow аудио не получает и не хранит.</p>';
    document.body.appendChild(root);

    statusEl = root.querySelector('[data-voice-status]');
    transcriptEl = root.querySelector('[data-voice-transcript]');
    form = root.querySelector('[data-voice-form]');
    input = root.querySelector('[data-voice-input]');
    modeBtns = root.querySelectorAll('[data-voice-mode]');
    speakToggle = root.querySelector('[data-voice-speak]');
    langSel = root.querySelector('[data-voice-lang]');
    helpList = root.querySelector('[data-voice-help]');

    helpList.innerHTML = I.EXAMPLES.map(function (x) {
      return '<li><button type="button" data-voice-example="' + esc(x) + '">«' + esc(x) + '»</button></li>';
    }).join('') + '<li class="mf-voice-help-note">В диктовке: «запятая», «точка», «вопросительный знак», «новая строка», «отправить».</li>';

    speakToggle.checked = speakOn();
    langSel.value = lang();
    if (!Rec) {
      root.querySelector('[data-voice-mic]').disabled = true;
      setStatus('Этот браузер не распознаёт речь', 'Команду можно ввести текстом. Голос работает в Chrome, Edge и Safari.');
    }

    root.addEventListener('click', function (e) {
      if (e.target.closest('[data-voice-close]')) { close(); return; }
      if (e.target.closest('[data-voice-mic]')) { listening ? stop() : start(); return; }
      var m = e.target.closest('[data-voice-mode]');
      if (m) { setMode(m.dataset.voiceMode); return; }
      var ex = e.target.closest('[data-voice-example]');
      if (ex) { setMode('command'); handle(ex.dataset.voiceExample); }
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = input.value.trim();
      if (!v) return;
      input.value = '';
      handle(v);
    });
    speakToggle.addEventListener('change', function () { localStorage.setItem(LS_SPEAK, speakToggle.checked ? '1' : '0'); if (!speakToggle.checked) silence(); });
    langSel.addEventListener('change', function () { localStorage.setItem(LS_LANG, langSel.value); if (rec) rec.lang = langSel.value; });
    root.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); close(); } });
  }

  function micSvg(size) {
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><line x1="12" y1="17" x2="12" y2="22"/></svg>';
  }

  function setStatus(main, sub) {
    if (!statusEl) return;
    statusEl.textContent = main;
    transcriptEl.textContent = sub || '';
  }

  function dictTarget() {
    return lastEditable && visible(lastEditable) ? lastEditable : null;
  }

  function setMode(m) {
    if (m === 'dictate' && !dictTarget()) {
      setStatus('Нет поля для диктовки', 'Поставьте курсор в поле ввода и снова нажмите микрофон.');
      m = 'command';
    }
    mode = m;
    modeBtns.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.voiceMode === m)); });
    root.classList.toggle('is-dictate', m === 'dictate');
    if (m === 'dictate') setStatus('Диктовка', 'Текст попадёт в поле «' + fieldName(dictTarget()) + '».');
  }

  function fieldName(el) {
    if (!el) return '';
    return (el.getAttribute('aria-label') || el.getAttribute('placeholder') || 'текст').replace(/\.\.\.$|…$/, '');
  }

  function open() {
    if (document.body.classList.contains('mf-auth-open')) return;
    build();
    var recentField = dictTarget() && Date.now() - lastEditableAt < 15000;
    root.hidden = false;
    if (micBtn) micBtn.setAttribute('aria-expanded', 'true');
    setMode(recentField ? 'dictate' : 'command');
    if (!recentField && Rec) setStatus('Голосовое управление', 'Нажмите микрофон или Alt+V и скажите команду.');
    if (Rec) start(); else input.focus();
  }
  function close() {
    stop();
    silence();
    if (root) root.hidden = true;
    if (micBtn) { micBtn.setAttribute('aria-expanded', 'false'); micBtn.classList.remove('is-listening'); }
  }
  function toggle() { if (root && !root.hidden) close(); else open(); }

  /* ── Распознавание ──────────────────────────────────────── */
  function start() {
    if (!Rec || listening) return;
    silence();
    rec = new Rec();
    rec.lang = lang();
    rec.interimResults = true;
    rec.continuous = mode === 'dictate';
    rec.maxAlternatives = 1;
    var finalText = '';
    rec.onstart = function () {
      listening = true;
      root.classList.add('is-listening');
      if (micBtn) micBtn.classList.add('is-listening');
      setStatus(mode === 'dictate' ? 'Диктуйте…' : 'Слушаю…', '');
    };
    rec.onresult = function (e) {
      var interim = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        var r = e.results[i];
        if (r.isFinal) {
          if (mode === 'dictate') dictate(r[0].transcript);
          else finalText += r[0].transcript;
        } else interim += r[0].transcript;
      }
      transcriptEl.textContent = interim || finalText;
    };
    rec.onerror = function (e) {
      var msg = {
        'not-allowed': 'Нет доступа к микрофону. Разрешите его в настройках сайта.',
        'service-not-allowed': 'Браузер запретил распознавание речи.',
        'no-speech': 'Ничего не услышал. Попробуйте ещё раз.',
        'audio-capture': 'Микрофон не найден.',
        'network': 'Нет связи с сервисом распознавания браузера.',
        'language-not-supported': 'Этот язык браузер не распознаёт.',
      }[e.error];
      if (e.error !== 'aborted') setStatus('Не получилось', msg || ('Ошибка распознавания: ' + e.error));
    };
    rec.onend = function () {
      listening = false;
      root.classList.remove('is-listening');
      if (micBtn) micBtn.classList.remove('is-listening');
      if (mode === 'command' && finalText.trim()) handle(finalText.trim());
      else if (mode === 'dictate' && !root.hidden) setStatus('Диктовка остановлена', 'Нажмите микрофон, чтобы продолжить.');
    };
    try { rec.start(); } catch (_) { listening = false; }
  }
  function stop() {
    if (rec && listening) { try { rec.stop(); } catch (_) {} }
  }

  /* ── Диктовка ───────────────────────────────────────────── */
  function dictate(raw) {
    var el = dictTarget();
    var t = I.normalize(raw);
    if (/^(стоп|хватит|stop)$/.test(t)) { stop(); return; }
    if (/^(отправить|отправь|опубликовать|send)$/.test(t)) { submitField(el); stop(); return; }
    if (!el) { setStatus('Поле пропало', 'Поставьте курсор в поле ввода.'); stop(); return; }
    var text = I.applyDictation(raw);
    if (!text) return;
    var start = typeof el.selectionStart === 'number' ? el.selectionStart : el.value.length;
    var end = typeof el.selectionEnd === 'number' ? el.selectionEnd : start;
    var before = el.value.slice(0, start);
    var sep = before && !/\s$/.test(before) && !/^[.,!?;:]/.test(text) ? ' ' : '';
    if (el.maxLength > 0 && (el.value.length - (end - start) + sep.length + text.length) > el.maxLength) {
      text = text.slice(0, Math.max(0, el.maxLength - el.value.length + (end - start) - sep.length));
    }
    el.value = before + sep + text + el.value.slice(end);
    var pos = start + sep.length + text.length;
    try { el.setSelectionRange(pos, pos); } catch (_) {}
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function submitField(el) {
    var f = el && el.form;
    if (f && typeof f.requestSubmit === 'function') { f.requestSubmit(); say('Отправлено'); }
    else if (el) { el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true })); say('Отправлено'); }
  }

  /* ── Команды ────────────────────────────────────────────── */
  function handle(text) {
    var cmd = I.parse(text);
    transcriptEl.textContent = '«' + text + '»';
    switch (cmd.type) {
      case 'navigate':
        go(cmd.view);
        done('Открываю: ' + cmd.label);
        break;
      case 'search': {
        var s = $('globalSearchInput');
        if (!cmd.query) { if (s) s.focus(); done('Что найти?'); break; }
        if (s) {
          s.value = cmd.query;
          s.dispatchEvent(new Event('input', { bubbles: true }));
          s.focus();
        }
        done('Ищу: ' + cmd.query, true);
        break;
      }
      case 'post':
        go('workspaceView');
        if (typeof window.openPostModal === 'function') window.openPostModal();
        setTimeout(function () {
          var ta = $('modalPostInput');
          if (!ta) return;
          if (cmd.text) {
            ta.value = I.applyDictation(cmd.text);
            ta.dispatchEvent(new Event('input', { bubbles: true }));
          }
          ta.focus();
          lastEditable = ta; lastEditableAt = Date.now();
        }, 60);
        // Публикует сам человек кнопкой: голосом пост не отправляется без проверки текста.
        done(cmd.text ? 'Черновик поста готов. Проверьте текст и нажмите «Опубликовать».' : 'Открыл новый пост. Можно диктовать.', true);
        break;
      case 'ask':
        go('helpView');
        waitFor(function () { return $('hpAskInput'); }, 3000).then(function (ta) {
          if (!ta) { done('Раздел «Помощь» не загрузился'); return; }
          ta.value = cmd.text;
          var f = $('hpAskForm');
          if (f && typeof f.requestSubmit === 'function') f.requestSubmit();
          done('Спросил помощника. Ответ появится в разделе «Помощь». Скажите «прочитай ответ».', true);
          watchHelpAnswer();
        });
        break;
      case 'theme': {
        var cur = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
        var want = cmd.mode === 'toggle' ? (cur === 'dark' ? 'light' : 'dark') : cmd.mode;
        if (want !== cur && typeof window.toggleTheme === 'function') window.toggleTheme();
        done(want === 'dark' ? 'Тёмная тема' : 'Светлая тема');
        break;
      }
      case 'read': {
        var txt = readableText();
        if (!txt) { done('Нечего читать: выделите текст или спросите помощника'); break; }
        setStatus('Читаю вслух', txt.slice(0, 140) + (txt.length > 140 ? '…' : ''));
        speak(txt, true);
        break;
      }
      case 'silence': silence(); done('Хорошо'); break;
      case 'help':
        root.querySelector('.mf-voice-help').open = true;
        done('Можно открыть раздел, найти, создать пост, спросить помощника, сменить тему и прочитать ответ.');
        break;
      case 'submit': submitField(dictTarget()); break;
      case 'cancel': close(); break;
      case 'empty': break;
      default:
        setStatus('Не понял команду', '«' + text + '». Скажите «что ты умеешь».');
        say('Не понял команду');
    }
  }

  function go(view) { if (typeof window.showView === 'function') window.showView(view); }

  function done(msg, keepOpen) {
    setStatus(msg, transcriptEl.textContent);
    say(msg);
    if (!keepOpen) setTimeout(function () { if (!listening && root && !root.hidden && statusEl.textContent === msg) close(); }, 2200);
  }

  function waitFor(fn, ms) {
    return new Promise(function (resolve) {
      var t0 = Date.now();
      (function tick() {
        var v = fn();
        if (v || Date.now() - t0 > ms) resolve(v || null);
        else setTimeout(tick, 80);
      })();
    });
  }

  // Ответ помощника приходит асинхронно; озвучиваем его, если включено.
  function watchHelpAnswer() {
    var chat = $('hpChat');
    if (!chat || !speakOn()) return;
    var before = chat.querySelectorAll('.hp-msg:not(.hp-msg--mine)').length;
    var obs = new MutationObserver(function () {
      var list = chat.querySelectorAll('.hp-msg:not(.hp-msg--mine)');
      if (list.length > before) { obs.disconnect(); speak(list[list.length - 1].innerText, true); }
    });
    obs.observe(chat, { childList: true, subtree: true });
    setTimeout(function () { obs.disconnect(); }, 30000);
  }

  function readableText() {
    var sel = String(window.getSelection ? window.getSelection() : '').trim();
    if (sel) return sel.slice(0, 2000);
    var view = document.querySelector('.app-view.app-view-active');
    if (view && view.id === 'helpView') {
      var msgs = view.querySelectorAll('.hp-msg:not(.hp-msg--mine)');
      if (msgs.length) return msgs[msgs.length - 1].innerText.trim().slice(0, 2000);
    }
    var modal = document.querySelector('#postModal:not(.is-hidden) textarea');
    if (modal && modal.value.trim()) return modal.value.trim();
    return '';
  }

  /* ── Озвучивание ────────────────────────────────────────── */
  function say(msg) { if (speakOn()) speak(msg, false); }
  function speak(text, force) {
    if (!('speechSynthesis' in window) || (!force && !speakOn())) return;
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(String(text).slice(0, 2000));
      u.lang = lang();
      u.rate = 1.05;
      window.speechSynthesis.speak(u);
    } catch (_) {}
  }
  function silence() { try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (_) {} }

  /* ── Кнопка и сочетание клавиш ──────────────────────────── */
  function mountButton() {
    micBtn = $('voiceButton');
    if (!micBtn) return;
    micBtn.innerHTML = micSvg(18) + '<span class="sr-only">Голосовое управление</span>';
    // pointerdown раньше blur: запоминаем поле, из которого нажали микрофон.
    micBtn.addEventListener('pointerdown', function () {
      if (isEditable(document.activeElement)) { lastEditable = document.activeElement; lastEditableAt = Date.now(); }
    });
    micBtn.addEventListener('click', toggle);
  }
  document.addEventListener('keydown', function (e) {
    if (e.altKey && !e.metaKey && !e.ctrlKey && (e.code === 'KeyV')) {
      e.preventDefault();
      if (isEditable(document.activeElement)) { lastEditable = document.activeElement; lastEditableAt = Date.now(); }
      toggle();
    }
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountButton);
  else mountButton();

  window.mfVoice = { open: open, close: close, handle: function (t) { build(); handle(t); }, supported: !!Rec };
})();
