/* ai-moderation-admin.js — вкладка «ИИ-проверка» в панели модерации (S7-R4, владелец — Рената).
 * Данные: api/ai_moderation.php (права модератора и пароль панели, как у «Обращений»). */
(function () {
  'use strict';

  var FILTERS = [
    ['pending', 'На проверке'],
    ['confirmed', 'Подтверждено'],
    ['dismissed', 'Ложная тревога'],
    ['blocked', 'Не опубликовано'],
    ['all', 'Все'],
  ];
  var TYPE_LABELS = { post: 'Пост', comment: 'Комментарий', company_comment: 'Комментарий компании' };
  var REASON_LABELS = {
    PROFANITY_RULE: 'Мат (правила)',
    HATE_SLUR_RULE: 'Язык вражды (правила)',
    TOXICITY_MODEL: 'Токсичность (нейросеть)',
    BORDERLINE_TOXICITY: 'Пограничный текст (нейросеть)',
    SERVICE_UNAVAILABLE: 'Сервис недоступен',
    MODEL_UNAVAILABLE: 'Модель недоступна',
  };
  var REVIEW_LABELS = { pending: 'На проверке', confirmed: 'Подтверждено', dismissed: 'Ложная тревога', none: 'Без проверки' };

  var st = { filter: 'pending', bound: false };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function toast(msg, kind) { if (window.mfToast) window.mfToast(msg, kind); }
  function fmtDate(iso) {
    if (window.adminFormatDate) return window.adminFormatDate(iso);
    var d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleString('ru-RU');
  }
  function pct(x) {
    if (x == null) return '—';
    var v = Math.round(x * 1000) / 10;   // 0.9982 → 99.8%, а не «100%»
    return (v % 1 ? v.toFixed(1) : String(v)) + '%';
  }

  function shell() {
    var root = $('adminAiModeration');
    if (!root || root.dataset.ready) return root;
    root.dataset.ready = '1';
    root.innerHTML =
      '<div class="aim-stats" id="aimStats" aria-live="polite"></div>' +
      '<div class="adm-tabs" role="tablist" aria-label="Фильтр ИИ-проверки">' +
        FILTERS.map(function (f, i) {
          return '<button class="adm-tab' + (i === 0 ? ' is-active' : '') + '" type="button" role="tab" aria-selected="' + (i === 0) + '" data-aim-filter="' + f[0] + '">' + f[1] + '</button>';
        }).join('') +
      '</div>' +
      '<div class="adm-list-wrap panel"><div class="adm-list" id="aimList"><p class="adm-empty">Загрузка…</p></div></div>';
    return root;
  }

  function statsHtml(s) {
    var counts = { approved: 0, needs_review: 0, rejected: 0, error: 0 };
    (s.by_status || []).forEach(function (r) { counts[r.status] = (counts[r.status] || 0) + r.count; });
    var note = !s.enabled
      ? '<p class="aim-note aim-note--warn">Проверка выключена: на сервере не задан AI_MODERATION_URL. Публикации идут без проверки.</p>'
      : '<p class="aim-note">Режим для текста, отклонённого нейросетью: ' + (s.model_action === 'block' ? 'не публиковать' : 'опубликовать и поставить в очередь') + '. Если сервис недоступен, публикация не блокируется.</p>';
    function kpi(val, label) { return '<div class="aim-kpi"><span class="aim-kpi-val">' + esc(val) + '</span><span class="aim-kpi-lbl">' + esc(label) + '</span></div>'; }
    return '<div class="aim-kpis">' +
        kpi(s.total, 'проверок за ' + s.days + ' дн.') +
        kpi(s.blocked, 'не опубликовано') +
        kpi(s.review.pending, 'ждут решения') +
        kpi(s.review_precision == null ? '—' : pct(s.review_precision), 'очередь подтвердилась') +
        kpi(counts.error, 'сбоев сервиса') +
        kpi(s.latency_ms.p95 == null ? '—' : s.latency_ms.p95 + ' мс', 'время ответа, p95') +
      '</div>' + note;
  }

  function rowHtml(it) {
    var who = esc(it.author_name || ('ID ' + it.user_id));
    var text = it.exists
      ? '<p class="adm-row-preview aim-text">' + esc(it.text) + '</p>'
      : '<p class="adm-row-line aim-muted">' + (it.target_id ? 'Объект уже удалён.' : 'Текст не опубликован и не сохранялся.') + '</p>';
    var actions = it.review_status === 'pending'
      ? '<button type="button" class="primary-button adm-action-btn adm-action-btn--danger" data-aim-decide="confirm" data-id="' + it.id + '">Нарушение: удалить</button>' +
        '<button type="button" class="ghost-button adm-action-btn" data-aim-decide="dismiss" data-id="' + it.id + '">Ложная тревога</button>'
      : '';
    return '<article class="adm-row aim-row" data-aim-id="' + it.id + '">' +
      '<div class="adm-row-top"><span class="adm-row-id">#' + it.id + '</span>' +
        '<span class="aim-badge aim-badge--' + esc(it.review_status) + '">' + esc(REVIEW_LABELS[it.review_status] || it.review_status) + '</span>' +
        '<span class="aim-badge aim-badge--type">' + esc(TYPE_LABELS[it.target_type] || it.target_type) + '</span>' +
        '<time class="adm-row-time">' + esc(fmtDate(it.created_at)) + '</time></div>' +
      '<div class="adm-row-body">' +
        '<p class="adm-row-line"><strong>Автор:</strong> ' + who + '</p>' +
        '<p class="adm-row-line"><strong>Причина:</strong> ' + esc(REASON_LABELS[it.reason] || it.reason || '—') +
          ' · <strong>токсичность:</strong> ' + pct(it.toxicity) +
          (it.categories.length ? ' · ' + esc(it.categories.join(', ')) : '') + '</p>' +
        (it.model ? '<p class="adm-row-line aim-muted">Модель: ' + esc(it.model) + '</p>' : '') +
        text +
      '</div>' +
      '<div class="adm-row-actions">' + actions +
        '<button type="button" class="adm-link-btn" data-aim-profile="' + it.user_id + '">Профиль автора</button>' +
      '</div>' +
    '</article>';
  }

  async function loadStats() {
    var box = $('aimStats');
    if (!box) return;
    try {
      box.innerHTML = statsHtml(await window.moderatorApi('/ai_moderation.php?action=stats&days=30'));
    } catch (err) {
      box.innerHTML = '<p class="aim-note aim-note--warn">' + esc(err.message || 'Не удалось загрузить сводку') + '</p>';
    }
  }

  async function loadList() {
    var list = $('aimList');
    if (!list) return;
    list.innerHTML = '<p class="adm-empty">Загрузка…</p>';
    try {
      var d = await window.moderatorApi('/ai_moderation.php?action=list&filter=' + encodeURIComponent(st.filter));
      var items = d.items || [];
      list.innerHTML = items.length ? items.map(rowHtml).join('') : '<p class="adm-empty">Здесь пока пусто</p>';
    } catch (err) {
      list.innerHTML = '<p class="adm-empty">' + esc(err.message || 'Не удалось загрузить проверки') + '</p>';
    }
  }

  async function onClick(e) {
    var t = e.target;
    var f = t.closest('[data-aim-filter]');
    if (f) {
      st.filter = f.dataset.aimFilter;
      $('adminAiModeration').querySelectorAll('[data-aim-filter]').forEach(function (b) {
        var on = b === f;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      loadList();
      return;
    }
    var prof = t.closest('[data-aim-profile]');
    if (prof && window.openUserProfile) {
      window.openUserProfile({ db_id: +prof.dataset.aimProfile, title: 'Пользователь', tags: [] });
      return;
    }
    var btn = t.closest('[data-aim-decide]');
    if (!btn) return;
    var decision = btn.dataset.aimDecide;
    if (decision === 'confirm' && !confirm('Подтвердить нарушение? Пост или комментарий будет удалён.')) return;
    btn.disabled = true;
    try {
      var r = await window.moderatorApi('/ai_moderation.php', { method: 'POST', body: JSON.stringify({ action: 'decide', id: +btn.dataset.id, decision: decision }) });
      toast(decision === 'confirm' ? (r.deleted ? 'Нарушение подтверждено, объект удалён' : 'Нарушение подтверждено') : 'Отмечено как ложная тревога', 'success');
      loadStats();
      loadList();
    } catch (err) {
      toast(err.message || 'Ошибка', 'error');
      btn.disabled = false;
    }
  }

  function load() {
    var root = shell();
    if (!root) return;
    if (!st.bound) {
      st.bound = true;
      root.addEventListener('click', onClick);
    }
    loadStats();
    loadList();
  }

  window.adminLoadAiModeration = load;
})();
