/* Sprint 7, Абылай: «Модерация → Фейки и боты».
   Данные: GET /trust.php?action=queue, решение: POST /trust.php {action: review}.
   Все строки из API вставляются через esc(). Оценка — правила из api/trust_lib.php,
   сама она никого не банит: решение принимает модератор. */
(function () {
  'use strict';

  var LEVELS = {
    suspect: { label: 'Подозрительный', cls: 'tns-level--suspect' },
    watch: { label: 'Наблюдать', cls: 'tns-level--watch' },
    ok: { label: 'Норма', cls: 'tns-level--ok' },
    trusted: { label: 'Проверен', cls: 'tns-level--ok' },
  };
  var SIGNUP_KINDS = {
    signup_honeypot: 'Заполнили скрытое поле (бот)',
    signup_too_fast: 'Форма отправлена быстрее 3 секунд',
    signup_no_token: 'Запрос в обход формы (нет токена)',
    signup_bad_token: 'Поддельный токен формы',
    signup_expired: 'Токен формы устарел',
    signup_token_reuse: 'Повторное использование токена',
    signup_disposable: 'Одноразовая почта',
  };
  var ACTION_KINDS = {
    rate_post: 'Лимит постов',
    rate_comment: 'Лимит комментариев',
    rate_message: 'Лимит сообщений',
    rate_friend_request: 'Лимит заявок в друзья',
    dup_text: 'Одинаковый текст подряд',
  };
  var minScore = 30;

  function e(s) { return typeof esc === 'function' ? esc(s) : String(s == null ? '' : s); }
  function root() { return document.getElementById('adminTrust'); }
  function fmtDate(dt) { return typeof adminFormatDate === 'function' ? adminFormatDate(dt) : (dt || ''); }

  function breakdown(map, labels) {
    var keys = Object.keys(map || {});
    if (!keys.length) return '<p class="tns-muted">Нет срабатываний</p>';
    keys.sort(function (a, b) { return map[b] - map[a]; });
    return '<ul class="tns-breakdown">' + keys.map(function (k) {
      return '<li><span>' + e(labels[k] || k) + '</span><strong>' + (+map[k]) + '</strong></li>';
    }).join('') + '</ul>';
  }

  function statsHtml(s, users) {
    var suspect = users.filter(function (u) { return u.level === 'suspect'; }).length;
    return '<section class="tns-stats">' +
      '<div class="tns-stat"><span class="tns-stat-num">' + (+s.signup_blocked_total || 0) + '</span><span class="tns-stat-label">Регистраций остановлено за 7 дней</span></div>' +
      '<div class="tns-stat"><span class="tns-stat-num">' + (+s.signups_ok || 0) + '</span><span class="tns-stat-label">Регистраций прошли проверку за 7 дней</span></div>' +
      '<div class="tns-stat"><span class="tns-stat-num">' + (+s.action_blocked_total || 0) + '</span><span class="tns-stat-label">Действий заблокировано антиспамом</span></div>' +
      '<div class="tns-stat"><span class="tns-stat-num">' + suspect + '</span><span class="tns-stat-label">Подозрительных аккаунтов в очереди</span></div>' +
      '</section>' +
      '<section class="tns-why">' +
      '<div class="tns-why-col"><h3>Почему остановлены регистрации</h3>' + breakdown(s.signup_blocked, SIGNUP_KINDS) + '</div>' +
      '<div class="tns-why-col"><h3>Что заблокировал антиспам</h3>' + breakdown(s.action_blocked, ACTION_KINDS) + '</div>' +
      '</section>';
  }

  function rowHtml(u) {
    var lv = LEVELS[u.level] || LEVELS.ok;
    var signals = (u.signals || []).map(function (s) {
      return '<li><span>' + e(s.label) + '</span><span class="tns-pts">+' + (+s.points) + '</span></li>';
    }).join('');
    var pct = Math.max(0, Math.min(100, +u.score || 0));
    return '<article class="adm-row tns-row" data-trust-user="' + (+u.user_id) + '">' +
      '<div class="tns-row-head">' +
        '<div class="tns-score ' + lv.cls + '" aria-label="Оценка риска ' + pct + ' из 100"><strong>' + pct + '</strong><span>/100</span></div>' +
        '<div class="tns-who">' +
          '<p class="tns-name"><strong>' + e(u.name) + '</strong> <span class="adm-row-id">#' + (+u.user_id) + '</span></p>' +
          '<p class="tns-meta">' + e(u.email || '—') + ' · с ' + e(fmtDate(u.created_at)) + '</p>' +
        '</div>' +
        '<span class="tns-level ' + lv.cls + '">' + lv.label + '</span>' +
      '</div>' +
      '<div class="tns-bar" aria-hidden="true"><span style="width:' + pct + '%"></span></div>' +
      '<ul class="tns-signals">' + signals + '</ul>' +
      '<div class="adm-row-actions">' +
        '<button type="button" class="adm-link-btn" data-trust-open="' + (+u.user_id) + '">Профиль</button>' +
        '<button type="button" class="ghost-button adm-action-btn" data-trust-verdict="legit" data-user-id="' + (+u.user_id) + '">Это человек</button>' +
        '<button type="button" class="ghost-button adm-action-btn adm-action-btn--danger" data-trust-verdict="fake" data-user-id="' + (+u.user_id) + '">Фейк или бот — забанить</button>' +
      '</div>' +
    '</article>';
  }

  function filterHtml() {
    var opts = [[30, 'От 30: наблюдать и выше'], [60, 'От 60: только подозрительные'], [0, 'Все недавние аккаунты']];
    return '<div class="adm-tabs tns-filter" role="tablist" aria-label="Порог оценки">' + opts.map(function (o) {
      var active = o[0] === minScore;
      return '<button class="adm-tab' + (active ? ' is-active' : '') + '" type="button" role="tab" aria-selected="' + active + '" data-trust-min="' + o[0] + '">' + o[1] + '</button>';
    }).join('') + '</div>';
  }

  async function review(userId, verdict) {
    var note = '';
    if (verdict === 'fake') {
      note = prompt('Аккаунт будет забанен, сессии завершены. Комментарий для журнала (необязательно):', '');
      if (note === null) return;
    }
    try {
      await moderatorApi('/trust.php', { method: 'POST', body: JSON.stringify({ action: 'review', user_id: userId, verdict: verdict, note: note }) });
      if (typeof showToast === 'function') showToast(verdict === 'fake' ? 'Аккаунт забанен' : 'Отмечен как настоящий');
      load();
    } catch (err) {
      alert(err.message || 'Не удалось сохранить решение');
    }
  }

  function bind(r) {
    r.querySelectorAll('[data-trust-min]').forEach(function (b) {
      b.addEventListener('click', function () { minScore = +b.dataset.trustMin; load(); });
    });
    r.querySelectorAll('[data-trust-verdict]').forEach(function (b) {
      b.addEventListener('click', function () { review(+b.dataset.userId, b.dataset.trustVerdict); });
    });
    r.querySelectorAll('[data-trust-open]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (typeof openUserProfile === 'function') openUserProfile({ db_id: +b.dataset.trustOpen, title: 'Пользователь', tags: [] });
      });
    });
  }

  async function load() {
    var r = root();
    if (!r) return;
    if (typeof mfPlatformAdmin !== 'undefined' && !mfPlatformAdmin) {
      r.innerHTML = typeof adminDeniedHtml === 'function' ? adminDeniedHtml() : '<p class="adm-empty">Нет доступа</p>';
      return;
    }
    r.innerHTML = '<p class="adm-empty">Загрузка…</p>';
    try {
      var d = await moderatorApi('/trust.php?action=queue&min_score=' + minScore);
      var users = d.users || [];
      r.innerHTML = statsHtml(d.stats || {}, users) + filterHtml() +
        '<div class="adm-list-wrap panel"><div class="adm-list">' +
        (users.length ? users.map(rowHtml).join('') : '<p class="adm-empty">Аккаунтов с такой оценкой нет</p>') +
        '</div></div>' +
        '<p class="tns-note">Оценка складывается из правил, у каждого видны баллы. Она не банит сама: подозрительные и новые аккаунты получают строгие лимиты, решение принимает модератор. «Это человек» убирает аккаунт из очереди и снимает строгие лимиты.</p>';
      bind(r);
    } catch (err) {
      r.innerHTML = typeof adminDeniedHtml === 'function' ? adminDeniedHtml(err.message || 'Не удалось загрузить') : '';
    }
  }

  window.adminLoadTrust = load;
})();
