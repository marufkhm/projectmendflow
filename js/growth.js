/**
 * Mendflow «Развитие» — карта навыков роли и экран «Сегодня» (api/growth.php)
 */
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const GR_STATUS = {
    mastered: { label: 'Освоено', cls: 'is-mastered' },
    available: { label: 'Доступно', cls: 'is-available' },
    later: { label: 'Позже', cls: 'is-later' },
  };
  const GR_ENTRY = {
    novice: 'Начнём с короткого объяснения и разобранного примера',
    base: 'Начнём с задачи «попробуйте сами», объяснение — после',
  };
  const GR_CARD_PARTS = [
    ['problem', 'Зачем это нужно'],
    ['concept', 'Суть'],
    ['example', 'Пример'],
    ['typical_mistake', 'Типичная ошибка'],
  ];
  const GR_TABS = [
    { key: 'today', label: 'Сегодня' },
    { key: 'map', label: 'Карта навыков' },
  ];

  const grState = {
    tab: 'map',
    map: null,
    openTopics: new Set(),
    requestId: 0,
  };

  function grPct(p) {
    return Math.round(Math.max(0, Math.min(1, +p || 0)) * 100);
  }

  function grPlural(n, forms) {
    const a = Math.abs(n) % 100;
    const b = a % 10;
    if (a > 10 && a < 20) return `${n} ${forms[2]}`;
    if (b === 1) return `${n} ${forms[0]}`;
    if (b >= 2 && b <= 4) return `${n} ${forms[1]}`;
    return `${n} ${forms[2]}`;
  }

  function grHasToken() {
    const token = typeof window.resolveAuthToken === 'function'
      ? window.resolveAuthToken()
      : localStorage.getItem('mendflow_token');
    return !!token;
  }

  function grBody() {
    return $('grBody');
  }

  function grRenderShell() {
    const root = $('growthRoot');
    if (!root || root.dataset.ready) return;
    root.dataset.ready = '1';
    root.innerHTML = `
      <header class="gr-hero">
        <span class="gr-kicker">Развитие</span>
        <h1 class="gr-title" id="grTitle">Путь Product Manager</h1>
        <p class="gr-sub">Карта навыков роли и план на неделю. Уровень каждого понятия считается по вашим ответам, а не по самооценке.</p>
        <div class="gr-tabs" role="tablist" aria-label="Разделы развития">
          ${GR_TABS.map((t) => `<button type="button" class="gr-tab" role="tab" data-gr-tab="${t.key}" aria-selected="false">${esc(t.label)}</button>`).join('')}
        </div>
      </header>
      <div class="gr-body" id="grBody" aria-live="polite"></div>`;

    root.addEventListener('click', grOnClick);
  }

  function grSyncTabs() {
    document.querySelectorAll('[data-gr-tab]').forEach((b) => {
      const on = b.dataset.grTab === grState.tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  function grLoadingHtml(text) {
    return `<div class="gr-state gr-state--loading"><div class="gr-spinner" aria-hidden="true"></div><p>${esc(text)}</p></div>`;
  }

  function grMessageHtml(title, hint, withRetry) {
    return `<div class="gr-state">
      <p class="gr-state-title">${esc(title)}</p>
      ${hint ? `<p class="gr-state-hint">${esc(hint)}</p>` : ''}
      ${withRetry ? '<button type="button" class="primary-button gr-retry" data-gr-retry>Повторить</button>' : ''}
    </div>`;
  }

  function grErrorHtml(err) {
    if (err && err.status === 401) {
      return grMessageHtml('Войдите в аккаунт', 'Карта навыков и план сохраняются в вашем профиле.', false);
    }
    if (err && err.status === 429) {
      return grMessageHtml('Слишком много запросов', 'Подождите пару минут и обновите раздел.', true);
    }
    return grMessageHtml('Не удалось загрузить раздел', (err && err.message) || 'Проверьте соединение и попробуйте ещё раз.', true);
  }

  function grLevelBar(p, touched, small) {
    const pct = grPct(p);
    const label = touched ? `${pct}%` : 'нет ответов';
    return `<div class="gr-level${small ? ' gr-level--sm' : ''}" title="Вероятность, что понятие усвоено (BKT)">
      <div class="gr-level-track"><div class="gr-level-fill${touched ? '' : ' is-prior'}" style="width:${pct}%"></div></div>
      <span class="gr-level-label">${esc(label)}</span>
    </div>`;
  }

  function grTopicHtml(t) {
    const st = GR_STATUS[t.status] || GR_STATUS.available;
    const open = grState.openTopics.has(t.id);
    const prereqNote = t.status === 'later' && t.prereqs.length
      ? `<p class="gr-topic-note">Сначала: ${t.prereqs.map((p) => esc(p.name)).join(', ')}</p>`
      : '';
    const similar = t.similar.length
      ? `<p class="gr-topic-meta">Похоже на: ${t.similar.map((s) => esc(s.name)).join(', ')}</p>`
      : '';
    const concepts = (t.concepts || []).map((c) => `
      <details class="gr-concept">
        <summary>
          <span class="gr-concept-name">${esc(c.name)}</span>
          ${grLevelBar(c.p, c.touched, true)}
        </summary>
        <dl class="gr-concept-card">
          ${GR_CARD_PARTS.filter(([k]) => c[k]).map(([k, label]) => `<dt>${esc(label)}</dt><dd>${esc(c[k])}</dd>`).join('')}
        </dl>
      </details>`).join('');

    return `
      <article class="gr-topic ${st.cls}${open ? ' is-open' : ''}" data-gr-topic="${t.id}" id="grTopic${t.id}">
        <button type="button" class="gr-topic-head" data-gr-toggle="${t.id}" aria-expanded="${open ? 'true' : 'false'}" aria-controls="grTopicBody${t.id}">
          <span class="gr-topic-top">
            <span class="gr-chip ${st.cls}">${esc(st.label)}</span>
            ${t.layer === 'soft' ? '<span class="gr-chip is-soft">soft skill</span>' : ''}
          </span>
          <span class="gr-topic-name">${esc(t.name)}</span>
          ${grLevelBar(t.level, t.touched)}
          <span class="gr-topic-count">${grPlural((t.concepts || []).length, ['понятие', 'понятия', 'понятий'])} · ${t.n_items ? grPlural(t.n_items, ['задание', 'задания', 'заданий']) : 'задания готовятся'}</span>
        </button>
        ${prereqNote}
        <div class="gr-topic-body" id="grTopicBody${t.id}">
          ${similar}
          <div class="gr-concepts">${concepts || '<p class="gr-topic-meta">Понятия темы ещё не добавлены.</p>'}</div>
        </div>
      </article>`;
  }

  function grStatsHtml(stats) {
    const items = [
      ['Тем', stats.topics],
      ['Доступно', stats.available],
      ['Позже', stats.later],
      ['Освоено', stats.mastered],
    ];
    return `<div class="gr-stats">${items.map(([l, n]) => `<div class="gr-stat"><strong>${+n || 0}</strong><span>${esc(l)}</span></div>`).join('')}</div>`;
  }

  function grRenderMap(d) {
    const body = grBody();
    if (!body) return;
    const title = $('grTitle');
    if (title && d.role) title.textContent = `Путь ${d.role.name}`;

    const blocks = (d.blocks || []).filter((b) => (b.topics || []).length);
    if (!blocks.length) {
      body.innerHTML = grMessageHtml('Карта пока пуста', 'Темы этой роли ещё не добавлены в библиотеку.', false);
      return;
    }
    body.innerHTML = `
      ${grStatsHtml(d.stats || {})}
      <p class="gr-legend">Статус «Позже» — не запрет: тема откроется полностью, когда предпосылки дойдут до 70%.</p>
      ${blocks.map((b, i) => `
        <section class="gr-block">
          <header class="gr-block-head">
            <span class="gr-block-num">${i + 1}</span>
            <div>
              <h2 class="gr-block-title">${esc(b.title)}</h2>
              ${b.description ? `<p class="gr-block-desc">${esc(b.description)}</p>` : ''}
            </div>
          </header>
          <div class="gr-topics">${b.topics.map(grTopicHtml).join('')}</div>
        </section>`).join('')}`;
  }

  function grPlanStepHtml(s) {
    if (s.kind === 'review') {
      return `<li class="gr-step"><span class="gr-chip is-review">Повторение</span><span class="gr-step-title">${esc(s.title)}</span><span class="gr-step-min">${+s.minutes} мин</span></li>`;
    }
    return `<li class="gr-step">
      <span class="gr-chip ${s.layer === 'soft' ? 'is-soft' : 'is-available'}">${s.layer === 'soft' ? 'Soft skill' : 'Тема'}</span>
      <button type="button" class="gr-step-title gr-link" data-gr-open-topic="${s.topic_id}">${esc(s.title)}</button>
      <span class="gr-step-min">${+s.minutes} мин</span>
    </li>`;
  }

  function grRenderToday(d, plan) {
    const body = grBody();
    if (!body) return;
    const week = d.week || {};
    const budget = Math.max(1, +week.minutes_budget || 1);
    const weekPct = Math.min(100, Math.round((+week.minutes_done || 0) / budget * 100));
    const next = d.next;

    const nextHtml = next ? `
      <section class="gr-card gr-card--next">
        <span class="gr-card-kicker">Следующий шаг · ${esc(next.block)}</span>
        <h2 class="gr-card-title">${esc(next.title)}</h2>
        ${next.next_concept ? `<p class="gr-card-text">Понятие: <strong>${esc(next.next_concept.name)}</strong></p>` : ''}
        <p class="gr-card-text">${esc(GR_ENTRY[next.entry_mode] || GR_ENTRY.novice)}</p>
        <div class="gr-card-actions">
          <button type="button" class="primary-button" data-gr-open-topic="${next.topic_id}">Открыть тему</button>
          <span class="gr-card-hint">Сессия — ${+d.session_minutes || 25} мин</span>
        </div>
      </section>`
      : `<section class="gr-card"><h2 class="gr-card-title">Все темы освоены</h2><p class="gr-card-text">Новые темы появятся, когда библиотека роли пополнится.</p></section>`;

    const reviews = d.reviews || [];
    const reviewsHtml = reviews.length
      ? `<ul class="gr-list">${reviews.map((r) => `<li class="gr-review${r.confident_error ? ' is-confident' : ''}">
          <span class="gr-review-skill">${esc(r.skill_name)}${r.confident_error ? ' · уверенная ошибка' : ''}</span>
          <span class="gr-review-prompt">${esc(r.prompt)}</span>
        </li>`).join('')}</ul>`
      : '<p class="gr-card-text">На сегодня повторений нет. Ошибки из тестов вернутся сюда через день, неделю и месяц.</p>';

    const steps = (plan && plan.steps) || [];
    const planHtml = steps.length
      ? `<ol class="gr-plan">${steps.map(grPlanStepHtml).join('')}</ol>
         <p class="gr-card-hint">${+plan.minutes_used} из ${+plan.minutes_budget} мин · повторения ${+plan.review_minutes} мин. План пересчитывается при каждом заходе.</p>`
      : '<p class="gr-card-text">В плане пока пусто: все темы освоены или бюджет времени равен нулю.</p>';

    body.innerHTML = `
      ${d.ai_available ? '' : '<p class="gr-notice">ИИ сейчас недоступен — карта, план и повторения работают без него.</p>'}
      <div class="gr-today">
        ${nextHtml}
        <section class="gr-card">
          <h2 class="gr-card-title">Неделя</h2>
          <div class="gr-week-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${weekPct}"><div style="width:${weekPct}%"></div></div>
          <p class="gr-card-text">${+week.minutes_done || 0} из ${budget} мин · ${grPlural(+week.attempts || 0, ['ответ', 'ответа', 'ответов'])} · ${grPlural(+week.active_days || 0, ['активный день', 'активных дня', 'активных дней'])}</p>
          ${d.goal ? '' : '<p class="gr-card-hint">Бюджет по умолчанию — 3 часа в неделю.</p>'}
        </section>
        <section class="gr-card">
          <h2 class="gr-card-title">Повторения на сегодня${reviews.length ? ` · ${reviews.length}` : ''}</h2>
          ${reviewsHtml}
        </section>
        <section class="gr-card gr-card--wide">
          <h2 class="gr-card-title">План недели</h2>
          ${planHtml}
        </section>
      </div>`;
  }

  async function grLoadTab(tab) {
    grRenderShell();
    grState.tab = tab || grState.tab;
    grSyncTabs();
    const body = grBody();
    if (!body) return;

    if (!grHasToken()) {
      body.innerHTML = grErrorHtml({ status: 401 });
      return;
    }
    const reqId = ++grState.requestId;
    body.innerHTML = grLoadingHtml(grState.tab === 'map' ? 'Загружаем карту навыков…' : 'Собираем план на сегодня…');
    try {
      if (grState.tab === 'map') {
        const d = await window.api('/growth.php?action=map');
        if (reqId !== grState.requestId) return;
        grState.map = d;
        grRenderMap(d);
      } else {
        const [today, plan] = await Promise.all([
          window.api('/growth.php?action=today'),
          window.api('/growth.php?action=plan'),
        ]);
        if (reqId !== grState.requestId) return;
        grRenderToday(today, plan.plan);
      }
    } catch (err) {
      if (reqId !== grState.requestId) return;
      body.innerHTML = grErrorHtml(err);
    }
  }

  async function grOpenTopic(topicId) {
    grState.openTopics.add(topicId);
    if (grState.tab !== 'map' || !grState.map) {
      await grLoadTab('map');
    }
    const el = $('grTopic' + topicId);
    if (el) {
      el.classList.add('is-open');
      el.querySelector('[data-gr-toggle]')?.setAttribute('aria-expanded', 'true');
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function grOnClick(e) {
    const tabBtn = e.target.closest('[data-gr-tab]');
    if (tabBtn) {
      if (tabBtn.dataset.grTab !== grState.tab) grLoadTab(tabBtn.dataset.grTab);
      return;
    }
    if (e.target.closest('[data-gr-retry]')) {
      grLoadTab(grState.tab);
      return;
    }
    const openBtn = e.target.closest('[data-gr-open-topic]');
    if (openBtn) {
      grOpenTopic(+openBtn.dataset.grOpenTopic);
      return;
    }
    const toggle = e.target.closest('[data-gr-toggle]');
    if (toggle) {
      const id = +toggle.dataset.grToggle;
      const card = $('grTopic' + id);
      const open = !grState.openTopics.has(id);
      if (open) grState.openTopics.add(id); else grState.openTopics.delete(id);
      card?.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
  }

  function growthLoad() {
    return grLoadTab(grState.tab);
  }

  window.growthLoad = growthLoad;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', grRenderShell);
  } else {
    grRenderShell();
  }
})();
