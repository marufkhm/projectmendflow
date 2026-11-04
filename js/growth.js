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
  const GR_STEP_LABEL = {
    entry: 'Вход',
    lesson: 'Урок',
    test: 'Тест',
    cases: 'Кейс',
    sim: 'Симулятор',
    review: 'Повтор',
    done: 'Итог',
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
    { key: 'session', label: 'Сессия' },
    { key: 'map', label: 'Карта навыков' },
    { key: 'teacher', label: 'Кабинет' },
    { key: 'quality', label: 'Качество' },
  ];
  const GR_CONF = [
    [1, 'Сомневаюсь'],
    [2, 'Нормально'],
    [3, 'Уверен'],
  ];
  const GR_REPORT_REASONS = [
    ['fact_error', 'Ошибка в факте'],
    ['wrong_key', 'Неверный ответ'],
    ['unclear', 'Непонятно'],
    ['broken_link', 'Битая ссылка'],
    ['offensive', 'Некорректно'],
    ['other', 'Другое'],
  ];

  const GR_ICON_ATTRS = 'viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
  const GR_ICONS = {
    entry: '<path d="M4 12h11M11 7.5l4.5 4.5-4.5 4.5"/><path d="M15 4.5h4.5v15H15"/>',
    lesson: '<path d="M12 6.5C10.5 5 8 4.5 4 4.5v14c4 0 6.5.5 8 2 1.5-1.5 4-2 8-2v-14c-4 0-6.5.5-8 2zM12 6.5v14"/>',
    test: '<rect x="4.5" y="4.5" width="15" height="15" rx="3"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
    cases: '<rect x="3.5" y="8" width="17" height="11.5" rx="2.5"/><path d="M9 8V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v2"/>',
    sim: '<rect x="3.5" y="6" width="17" height="12" rx="3"/><path d="M8 10.5v3M6.5 12h3M15 11h.5M17 13h.5"/>',
    review: '<path d="M4.5 12a7.5 7.5 0 0 1 13-5l2 2M19.5 12a7.5 7.5 0 0 1-13 5l-2-2"/><path d="M19.5 4.5V9H15M4.5 19.5V15H9"/>',
    done: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    compass: '<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".5"/>',
    bars: '<path d="M5 20V11M12 20V5M19 20v-7M3 20h18"/>',
    lock: '<rect x="6" y="11" width="12" height="9" rx="2"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>',
    shield: '<path d="M12 3.5l7 2.5v5.5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/>',
    people: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6"/><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5c1.9.8 3 2.8 3 5.5"/>',
    calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="3"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  };
  const GR_BLOCK_ICONS = ['compass', 'search', 'target', 'bars'];
  const GR_BLOCK_TONES = ['lav', 'pink', 'blue', 'green'];

  function grIcon(id) {
    return `<svg ${GR_ICON_ATTRS}>${GR_ICONS[id] || ''}</svg>`;
  }

  const grState = {
    tab: 'map',
    map: null,
    mapBlock: -1,
    mapTopic: 0,
    requestId: 0,
    pick: '',
    confidence: 2,
    testId: 0,
    phase: 'test',
    topicId: 0,
    claimId: 0,
    deleteArmed: false,
    teacherGroupId: 0,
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

  function grPluralWord(n, forms) {
    return grPlural(n, forms).replace(/^\S+\s/, '');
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

  function grTabLocked(key) {
    if (key !== 'teacher' && key !== 'quality') return false;
    const user = window.currentUser || (typeof currentUser !== 'undefined' ? currentUser : null);
    return !user || (!user.is_admin && (user.role || 'student') === 'student');
  }

  function grApplyHero(d) {
    const title = $('grTitle');
    if (title && d.role) title.textContent = `Путь ${d.role.name}`;
    const box = $('grHeroStats');
    const s = d.stats;
    if (!box || !s) return;
    const total = +s.topics || 0;
    const mastered = +s.mastered || 0;
    const later = +s.later || 0;
    const radius = 42;
    const length = 2 * Math.PI * radius;
    const part = (n) => (total ? (n / total) * length : 0);
    const arc = (color, n, offset) => `<circle cx="50" cy="50" r="${radius}" fill="none" stroke="${color}" stroke-width="9" stroke-dasharray="${part(n)} ${length - part(n)}" stroke-dashoffset="${-offset}"/>`;
    const rest = Math.max(0, total - mastered - later);
    box.innerHTML = `
      <div class="gr-ring" role="img" aria-label="Освоено ${mastered} из ${total} тем">
        <svg viewBox="0 0 100 100"><g transform="rotate(-90 50 50)">
          <circle cx="50" cy="50" r="${radius}" fill="none" stroke="rgba(255,255,255,.22)" stroke-width="9"/>
          ${arc('#7eeab8', rest, part(mastered) + part(later))}${arc('#fbc48d', later, part(mastered))}${arc('#fff', mastered, 0)}
        </g></svg>
        <span class="gr-ring-value"><strong>${mastered}</strong><small>из ${total}</small></span>
      </div>
      <ul class="gr-hero-legend">
        <li><i style="background:rgba(255,255,255,.5)"></i><strong>${total}</strong>Тем</li>
        <li><i style="background:#7eeab8"></i><strong>${+s.available || 0}</strong>Доступно</li>
        <li><i style="background:#fbc48d"></i><strong>${later}</strong>Позже</li>
        <li><i style="background:#fff"></i><strong>${mastered}</strong>Освоено</li>
      </ul>`;
    box.classList.remove('is-hidden');
  }

  function grLoadHero() {
    const known = grState.map || window.MF_CACHE?.peek('growth_map');
    if (known) grApplyHero(known);
    if (grState.tab === 'map' || !grHasToken()) return;
    window.api('/growth.php?action=map').then((d) => {
      grState.map = d;
      window.MF_CACHE?.set('growth_map', d);
      grApplyHero(d);
    }).catch(() => {});
  }

  function grRenderShell() {
    const root = $('growthRoot');
    if (!root || root.dataset.ready) return;
    root.dataset.ready = '1';
    root.innerHTML = `
      <header class="gr-hero">
        <svg class="gr-hero-net" viewBox="0 0 520 260" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
          <g stroke="#fff" stroke-opacity=".3" stroke-dasharray="3 5" fill="none"><path d="M60 170L170 40 300 40M170 40l-30 180M300 40l150 40M60 170l240 60"/></g>
          <g fill="#fff" fill-opacity=".28"><circle cx="60" cy="170" r="10"/><circle cx="170" cy="40" r="6"/><circle cx="300" cy="40" r="15"/><circle cx="450" cy="80" r="7"/><circle cx="300" cy="230" r="6"/></g>
        </svg>
        <div class="gr-hero-main">
          <span class="gr-kicker">Развитие</span>
          <h1 class="gr-title" id="grTitle">Путь Product Manager</h1>
          <p class="gr-sub">Карта навыков роли и план на неделю. Уровень каждого понятия считается по вашим ответам, а не по самооценке.</p>
          <div class="gr-tabs" role="tablist" aria-label="Разделы развития">
            ${GR_TABS.map((t) => `<button type="button" class="gr-tab" role="tab" data-gr-tab="${t.key}" aria-selected="false">${esc(t.label)}${grTabLocked(t.key) ? `<span class="gr-tab-lock" title="Для преподавателей">${grIcon('lock')}</span>` : ''}</button>`).join('')}
          </div>
        </div>
        <div class="gr-hero-stats is-hidden" id="grHeroStats"></div>
      </header>
      <div class="gr-body" id="grBody" aria-live="polite"></div>`;

    root.addEventListener('click', grOnClick);
    root.addEventListener('submit', grOnSubmit);
    root.addEventListener('change', (e) => {
      const block = e.target.closest('[data-gr-finale-block]');
      if (block) grFinaleOptions(block.value);
      const consent = e.target.closest('[data-gr-group-consent]');
      if (consent) {
        grPost({
          action: 'group_consent',
          group_id: +consent.dataset.grGroupConsent,
          consent_visible: !!consent.checked,
        }).catch(() => { consent.checked = !consent.checked; });
      }
      const push = e.target.closest('[data-gr-group-push]');
      if (push) {
        const box = push.closest('li')?.querySelector('[data-gr-group-consent]');
        grPost({
          action: 'group_consent',
          group_id: +push.dataset.grGroupPush,
          consent_visible: box ? !!box.checked : true,
          push_ok: !!push.checked,
        }).catch(() => { push.checked = !push.checked; });
      }
    });
  }

  /* Кабинет и Качество — только для ролей, которым их разрешает сервер (growthRoleCanFlag) */
  function grIsStaff() {
    const role = typeof currentUser !== 'undefined' ? currentUser?.role : null;
    return !!window.mfPlatformAdmin || ['admin', 'backoffice', 'moderator', 'university', 'teacher'].includes(role);
  }

  function grSyncTabs() {
    const staff = grIsStaff();
    document.querySelectorAll('.gr-tab[data-gr-tab="teacher"], .gr-tab[data-gr-tab="quality"]').forEach((b) => {
      b.classList.toggle('is-hidden', !staff);
    });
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
    if (err && (err.code === 'MF_TIMEOUT' || /дольше обычного|слишком много времени/i.test(String(err.message || '')))) {
      return grMessageHtml(
        'Загрузка затянулась',
        'Сервер «Развитие» иногда отвечает медленнее. Нажмите «Повторить» — часто срабатывает со второй попытки.',
        true
      );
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

  function grReportForm(entity, id) {
    if (!id) return '';
    return `<form class="gr-report" data-gr-report data-entity="${esc(entity)}" data-id="${+id}">
      <label class="gr-report-label">Сообщить об ошибке
        <select name="reason">${GR_REPORT_REASONS.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select>
      </label>
      <button type="submit" class="ghost-button">Отправить</button>
      <p class="gr-report-note" hidden></p>
    </form>`;
  }

  function grStepBar(steps) {
    const rows = steps && steps.length ? steps : Object.keys(GR_STEP_LABEL).map((id) => ({ id, state: id === 'entry' ? 'current' : 'todo' }));
    return `<ol class="gr-steps">${rows.map((s) => `<li class="gr-step-pip is-${esc(s.state)}">${esc(GR_STEP_LABEL[s.id] || s.id)}</li>`).join('')}</ol>`;
  }

  function grTopicBodyHtml(t) {
    const similar = t.similar.length
      ? `<p class="gr-topic-meta">Похоже на: ${t.similar.map((s) => esc(s.name)).join(', ')}</p>`
      : '';
    const concepts = (t.concepts || []).map((c) => `
      <details class="gr-concept">
        <summary>
          <span class="gr-concept-name">${esc(c.name)}</span>
          ${grLevelBar(c.p, c.touched, true)}
        </summary>
        ${c.why ? `<p class="gr-why">${esc(c.why)}</p>` : ''}
        <dl class="gr-concept-card">
          ${GR_CARD_PARTS.filter(([k]) => c[k]).map(([k, label]) => `<dt>${esc(label)}</dt><dd>${esc(c[k])}</dd>`).join('')}
        </dl>
        ${c.attribution ? `<p class="gr-attr">${esc(c.attribution)}</p>` : ''}
        ${c.content_status === 'probation' ? '<p class="gr-attr">Материал на испытательном сроке: ответ идёт в уровень с половинным весом.</p>' : ''}
        ${grReportForm('concept', c.id)}
      </details>`).join('');
    const cases = (t.cases || []).map((c) => `
      <article class="gr-case">
        <h3 class="gr-case-title">Кейс</h3>
        <p>${esc(c.context)}</p>
        <p><strong>Что пошло не так.</strong> ${esc(c.what_went_wrong)}</p>
        <p><a href="${esc(c.source_url)}" target="_blank" rel="noopener noreferrer">Источник</a></p>
        ${c.attribution ? `<p class="gr-attr">${esc(c.attribution)}</p>` : ''}
        ${grReportForm('case', c.id)}
      </article>`).join('');

    return `${similar}
      <div class="gr-concepts">${concepts || '<p class="gr-topic-meta">Понятия темы ещё не добавлены.</p>'}</div>
      ${cases}`;
  }

  function grTopicCardHtml(t, active) {
    const st = GR_STATUS[t.status] || GR_STATUS.available;
    const steps = (t.steps && t.steps.length ? t.steps : Object.keys(GR_STEP_LABEL).map((id) => ({ id, state: id === 'entry' ? 'current' : 'todo' })));
    return `
      <article class="gr-topic ${st.cls}${active ? ' is-selected' : ''}" id="grTopic${t.id}">
        <button type="button" class="gr-topic-head" data-gr-select-topic="${t.id}" aria-pressed="${active ? 'true' : 'false'}">
          <span class="gr-topic-top">
            <span class="gr-topic-ico">${grIcon(t.layer === 'soft' ? 'people' : 'compass')}</span>
            <span class="gr-chip ${st.cls}">${esc(st.label)}</span>
          </span>
          <span class="gr-topic-name">${esc(t.name)}</span>
          <span class="gr-topic-pips">${steps.map((s) => `<span class="gr-pip is-${esc(s.state)}" title="${esc(GR_STEP_LABEL[s.id] || s.id)}">${grIcon(s.id)}</span>`).join('')}</span>
          ${grLevelBar(t.level, t.touched)}
          <span class="gr-topic-count">${grPlural((t.concepts || []).length, ['понятие', 'понятия', 'понятий'])}${t.n_items ? '' : ' · задания готовятся'}</span>
        </button>
      </article>`;
  }

  function grTopicSideHtml(t) {
    const st = GR_STATUS[t.status] || GR_STATUS.available;
    const steps = (t.steps && t.steps.length ? t.steps : Object.keys(GR_STEP_LABEL).map((id) => ({ id, state: id === 'entry' ? 'current' : 'todo' })));
    const stateLabel = { done: 'пройдено', current: 'сейчас', todo: '' };
    return `
      <div class="gr-side-head">
        <span class="gr-side-ico">${grIcon(t.layer === 'soft' ? 'people' : 'compass')}</span>
        <span class="gr-chip ${st.cls}">${esc(st.label)}</span>
        <h2 class="gr-side-title">${esc(t.name)}</h2>
        <p class="gr-topic-count">${grPlural((t.concepts || []).length, ['понятие', 'понятия', 'понятий'])}${t.n_items ? '' : ' · задания готовятся'}</p>
      </div>
      <div class="gr-side-body">
        <ol class="gr-side-steps">${steps.map((s) => `
          <li class="gr-side-step is-${esc(s.state)}">
            <span class="gr-side-step-ico">${grIcon(s.id)}</span>
            <span>${esc(GR_STEP_LABEL[s.id] || s.id)}</span>
            ${stateLabel[s.state] ? `<small>${stateLabel[s.state]}</small>` : ''}
          </li>`).join('')}</ol>
        ${t.status === 'later' && t.prereqs.length
          ? `<p class="gr-topic-note">Сначала: ${t.prereqs.map((p) => esc(p.name)).join(', ')}</p>`
          : `<button type="button" class="primary-button gr-side-start" data-gr-session-topic="${t.id}">Начать сессию</button>`}
        ${grTopicBodyHtml(t)}
      </div>`;
  }

  function grTeacherGroupsHtml(groups) {
    if (!(groups || []).length) {
      return '<p class="gr-card-text">Групп пока нет. Создайте первую и раздайте код.</p>';
    }
    return `<ul class="gr-list">${groups.map((g) => `<li>
      <strong>${esc(g.title)}</strong> · код <code>${esc(g.invite_code)}</code> · ${+g.members || 0}
      <div class="gr-card-actions">
        <button type="button" class="ghost-button" data-gr-teacher-group="${+g.id}">Прогресс</button>
        <button type="button" class="ghost-button" data-gr-teacher-queue="${+g.id}">Очередь</button>
        <button type="button" class="ghost-button" data-gr-teacher-assign="${+g.id}">Назначить</button>
        <button type="button" class="ghost-button" data-gr-teacher-csv="${+g.id}">CSV</button>
      </div>
    </li>`).join('')}</ul>`;
  }

  async function grRenderTeacherHome() {
    const body = grBody();
    if (!body) return;
    body.innerHTML = grLoadingHtml('Открываем кабинет…');
    try {
      const d = await window.api('/growth_teacher.php?action=groups');
      grState.teacherGroups = d.groups || [];
      body.innerHTML = `<section class="gr-card">
        <h2 class="gr-card-title">Кабинет преподавателя</h2>
        <p class="gr-card-text">Без согласия студента виден только факт участия. Оценка в очереди даёт полный шаг, флаги скрывают задание в группе.</p>
        <form data-gr-teacher-create class="gr-field">
          <label class="gr-field">Новая группа<input name="title" maxlength="200" placeholder="Например, ПМ-21"></label>
          <button type="submit" class="primary-button">Создать</button>
        </form>
        ${grTeacherGroupsHtml(d.groups)}
      </section>`;
    } catch (err) {
      body.innerHTML = grErrorHtml(err);
    }
  }

  async function grRenderTeacherGroup(groupId) {
    const body = grBody();
    if (!body) return;
    grState.teacherGroupId = groupId;
    body.innerHTML = grLoadingHtml('Собираем прогресс группы…');
    try {
      const d = await window.api('/growth_teacher.php?action=group&group_id=' + groupId);
      const m = d.metrics || {};
      const rows = (d.members || []).map((s) => `<li>
        <button type="button" class="gr-link" data-gr-teacher-student="${+s.user_id}" data-group="${groupId}">${esc(s.name || ('Студент ' + s.user_id))}</button>
        ${s.progress_visible
          ? `<span class="gr-card-hint">просрочено ${+s.overdue || 0} · застряло ${(s.stuck || []).length}</span>`
          : '<span class="gr-card-hint">только участие</span>'}
      </li>`).join('');
      body.innerHTML = `<section class="gr-card">
        <h2 class="gr-card-title">Прогресс группы</h2>
        <p class="gr-card-text">Участников ${+m.members || 0}, открыли прогресс ${+m.visible || 0}, скрыли ${+m.hidden || 0}. Застрявшие темы: ${+m.stuck_topics || 0}. Просроченные повторения: ${+m.overdue_reviews || 0}.${m.calibration != null ? ' Калибровка уверенности: ' + Math.round(m.calibration * 100) + '%.' : ''}</p>
        <ul class="gr-list">${rows || '<li>Пока никого нет</li>'}</ul>
        <div class="gr-card-actions">
          <button type="button" class="ghost-button" data-gr-teacher-queue="${groupId}">Очередь работ</button>
          <button type="button" class="ghost-button" data-gr-tab="teacher">К группам</button>
        </div>
      </section>`;
    } catch (err) {
      body.innerHTML = grErrorHtml(err);
    }
  }

  async function grRenderTeacherStudent(groupId, studentId) {
    const body = grBody();
    if (!body) return;
    body.innerHTML = grLoadingHtml('Открываем карточку…');
    try {
      const d = await window.api('/growth_teacher.php?action=student&group_id=' + groupId + '&student_id=' + studentId);
      const levels = Object.entries(d.levels || {}).map(([k, v]) => `<li>${esc(k)} · ${Math.round((+v || 0) * 100)}%</li>`).join('');
      body.innerHTML = `<section class="gr-card">
        <h2 class="gr-card-title">${esc(d.name || ('Студент ' + studentId))}</h2>
        <p class="gr-card-text">${d.progress_visible ? 'Просмотр записан в журнал доступа.' : esc(d.note || 'Прогресс закрыт.')}</p>
        ${d.progress_visible ? `<ul class="gr-list">${levels || '<li>Уровней пока нет</li>'}</ul>
          <p class="gr-card-text">Просроченные повторения: ${+d.overdue || 0}</p>
          <p class="gr-card-text">Застрявшие: ${esc((d.stuck || []).join(', ') || 'нет')}</p>` : ''}
        <button type="button" class="ghost-button" data-gr-teacher-group="${groupId}">К группе</button>
      </section>`;
    } catch (err) {
      body.innerHTML = grErrorHtml(err);
    }
  }

  async function grRenderTeacherQueue(groupId) {
    const body = grBody();
    if (!body) return;
    grState.teacherGroupId = groupId;
    body.innerHTML = grLoadingHtml('Открываем очередь…');
    try {
      const d = await window.api('/growth_teacher.php?action=queue&group_id=' + groupId);
      const rows = (d.items || []).map((it) => `<li class="gr-review">
        <span class="gr-review-skill">${esc(it.name)} · ${esc(it.kind || '')}</span>
        <span class="gr-review-prompt">${esc(it.prompt)}</span>
        <form data-gr-teacher-grade data-queue="${+it.queue_id}" data-group="${groupId}" data-item="${+it.item_id}">
          <label class="gr-field">Оценка 0–1<input name="score" type="number" min="0" max="1" step="0.1" value="1"></label>
          <div class="gr-card-actions">
            <button type="submit" class="primary-button">Засчитать</button>
            <button type="button" class="ghost-button" data-gr-teacher-flag="${+it.item_id}" data-group="${groupId}">Флаг</button>
            <button type="button" class="ghost-button" data-gr-teacher-revise="${+it.item_id}" data-group="${groupId}" data-prompt="${esc(it.prompt)}">Править</button>
          </div>
        </form>
      </li>`).join('');
      body.innerHTML = `<section class="gr-card">
        <h2 class="gr-card-title">Очередь работ</h2>
        <p class="gr-card-text">Сюда попадают низкое согласие модели и апелляции студентов группы.</p>
        <ul class="gr-list">${rows || '<li>Очередь пуста</li>'}</ul>
        <button type="button" class="ghost-button" data-gr-teacher-group="${groupId}">К группе</button>
      </section>`;
    } catch (err) {
      body.innerHTML = grErrorHtml(err);
    }
  }

  function grRenderTeacherAssign(groupId) {
    const body = grBody();
    if (!body) return;
    body.innerHTML = `<form class="gr-card" data-gr-teacher-assign-form data-group="${groupId}">
      <h2 class="gr-card-title">Назначение</h2>
      <p class="gr-card-text">Попадёт в план недели студентов группы. Напоминание уйдёт тем, кто не отключил push.</p>
      <label class="gr-field">Заголовок<input name="title" maxlength="200" required></label>
      <label class="gr-field">ID темы<input name="topic_id" type="number" min="1"></label>
      <label class="gr-field">Или код блока<input name="block_code" maxlength="120" placeholder="pm.b07_metrics"></label>
      <label class="gr-field">Срок<input name="due_at" type="date"></label>
      <div class="gr-card-actions">
        <button type="submit" class="primary-button">Назначить</button>
        <button type="button" class="ghost-button" data-gr-tab="teacher">Отмена</button>
      </div>
    </form>`;
  }

  function grStudentGroupsHtml(groups) {
    const rows = (groups || []).map((g) => `<li>
      <strong>${esc(g.title)}</strong>
      <label class="gr-check"><input type="checkbox" data-gr-group-consent="${+g.id}" ${g.consent_visible ? 'checked' : ''}> Видно преподавателю</label>
      <label class="gr-check"><input type="checkbox" data-gr-group-push="${+g.id}" ${g.push_ok ? 'checked' : ''}> Напоминания о повторениях</label>
    </li>`).join('');
    return `<section class="gr-card gr-card--blue">
      <h2 class="gr-card-title gr-card-title--ico"><span class="gr-card-ico">${grIcon('people')}</span>Группа преподавателя</h2>
      <p class="gr-card-text">Без согласия преподаватель видит только, что вы в группе.</p>
      <form data-gr-join-group>
        <label class="gr-field">Код приглашения<input name="code" maxlength="16" placeholder="ABCD2345"></label>
        <button type="submit" class="ghost-button">Вступить</button>
      </form>
      <ul class="gr-list">${rows || '<li>Вы ещё не в группе</li>'}</ul>
    </section>`;
  }

  function grRenderQuality(d) {
    const body = grBody();
    if (!body) return;
    const candidates = d.candidates || {};
    const total = Object.values(candidates).reduce((s, n) => s + (+n || 0), 0);
    const gates = (d.gates || []).map((g) => `<li>${esc(g.gate)}: ${g.passed ? 'прошли' : 'отклонены'} — ${+g.n}</li>`).join('');
    const rejected = (d.rejected || []).map((r) => `<li>${esc(r.target)} · ${esc(r.gate || '')} · ${esc(r.reason || '')}</li>`).join('');
    const content = d.content || {};
    const m = d.metrics || {};
    const pilot = d.pilot_day || {};
    const sample = d.sample || [];
    const open = d.checklist_open || [];
    const line = (table, label) => {
      const rows = content[table] || {};
      const bits = Object.entries(rows).map(([st, n]) => `${esc(st)} ${+n}`);
      return `<p class="gr-metric"><span class="gr-metric-name">${esc(label)}:</span><span class="gr-metric-value">${bits.length ? bits.join(', ') : 'пока пусто'}</span></p>`;
    };
    const metric = (name, value) => `<p class="gr-metric"><span class="gr-metric-name">${name}:</span><span class="gr-metric-value">${value}</span></p>`;
    const pct = (x) => (x == null ? '—' : Math.round((+x) * 1000) / 10 + '%');
    const complaintsValue = `${m.complaints_per_thousand == null ? '—' : Math.round(m.complaints_per_thousand * 10) / 10} (цель &lt; ${+m.target_complaints_per_thousand || 20})`;
    const transferValue = m.transfer_gain == null ? '—' : `${Math.round(m.transfer_gain * 1000) / 10} п.п.`;
    body.innerHTML = `
      <section class="gr-card">
        <h2 class="gr-card-title">Метрики пилота</h2>
        <div class="gr-metrics">
          ${metric('Жалобы на 1000 показов', complaintsValue)}
          ${metric('Калибровка уверенности', pct(m.calibration))}
          ${metric('Рост переноса', transferValue)}
          ${metric('Снято за 30 дней', String(+m.retired_30d || 0))}
        </div>
        <p class="gr-card-text">${m.complaints_ok === false ? 'Выше цели.' : 'В норме или данных мало.'}</p>
        <p class="gr-card-text">День пилота (40 учеников): ${pilot.fits ? 'укладывается в квоту' : 'нужны очередь / режим без ИИ'}. ${esc(pilot.note || '')}</p>
      </section>
      <section class="gr-card">
        <h2 class="gr-card-title">Ворота качества</h2>
        <div class="gr-metrics">${metric('Кандидатов', String(total))}</div>
        <p class="gr-card-text">Публикация идёт без ручной очереди, новое задание получает статус probation.</p>
        ${gates ? `<ul class="gr-list">${gates}</ul>` : '<p class="gr-card-text">Прогонов ещё не было.</p>'}
        <div class="gr-metrics">
          ${line('pd_concepts', 'Понятия')}
          ${line('pd_items', 'Задания')}
          ${line('pd_cases', 'Кейсы')}
          ${metric('Снято по статистике', String(+d.retired || 0))}
        </div>
      </section>
      <section class="gr-card">
        <h2 class="gr-card-title">Выборка на просмотр</h2>
        <p class="gr-card-text">Необязательные 20 заданий недели. На пилоте можно ужесточить, если жалобы ≥ 2%.</p>
        ${sample.length ? `<ul class="gr-list">${sample.map((s) => `<li>#${+s.id} · ${esc(s.status)} · ${esc(s.prompt)}</li>`).join('')}</ul>` : '<p class="gr-card-text">Пока нет заданий для выборки.</p>'}
      </section>
      <section class="gr-card">
        <h2 class="gr-card-title">152-ФЗ: открытые пункты</h2>
        ${open.length ? `<ul class="gr-list">${open.map((r) => {
          const word = String(r.status || '');
          const badge = (word === 'blocked' || word === 'open')
            ? `<span class="gr-badge gr-badge--${word}">${esc(word)}</span>`
            : esc(word);
          return `<li>${esc(r.title || r.id)} · ${badge}</li>`;
        }).join('')}</ul>` : '<p class="gr-card-text">Кодовые пункты закрыты. Юрист и дата пилота — снаружи.</p>'}
      </section>
      <section class="gr-card">
        <h2 class="gr-card-title">Почему отклонены</h2>
        ${rejected ? `<ul class="gr-list">${rejected}</ul>` : '<p class="gr-card-text">Отклонённых кандидатов нет.</p>'}
      </section>
      <section class="gr-card">
        <h2 class="gr-card-title">Жалобы</h2>
        ${(d.reports || []).length ? `<ul class="gr-list">${(d.reports || []).map((r) => `<li>${esc(r.entity)} ${+r.entity_id || ''} · ${esc(r.reason || '')} · ${esc(r.status || '')}</li>`).join('')}</ul>` : '<p class="gr-card-text">Жалоб пока нет.</p>'}
      </section>`;
  }

  function grRenderMap(d) {
    const body = grBody();
    if (!body) return;
    grApplyHero(d);

    const blocks = (d.blocks || []).filter((b) => (b.topics || []).length);
    if (!blocks.length) {
      body.innerHTML = grMessageHtml('Карта пока пуста', 'Темы этой роли ещё не добавлены в библиотеку.', false);
      return;
    }
    if (grState.mapTopic) {
      const owner = blocks.findIndex((b) => b.topics.some((t) => t.id === grState.mapTopic));
      if (owner >= 0) grState.mapBlock = owner;
    }
    if (grState.mapBlock < 0 || grState.mapBlock >= blocks.length) grState.mapBlock = 0;
    const block = blocks[grState.mapBlock];
    const topic = block.topics.find((t) => t.id === grState.mapTopic) || block.topics[0];
    grState.mapTopic = topic.id;
    const blockIcon = GR_BLOCK_ICONS[grState.mapBlock % GR_BLOCK_ICONS.length];

    body.innerHTML = `
      <p class="gr-notice gr-notice--warm">Статус «Позже» — не запрет: тема откроется полностью, когда предпосылки дойдут до 70%.</p>
      <section class="gr-card gr-modules">
        <div class="gr-card-row">
          <h2 class="gr-card-title">Карта навыков</h2>
          <span class="gr-card-hint">${grPlural(blocks.length, ['модуль', 'модуля', 'модулей'])}</span>
        </div>
        <ol class="gr-module-list">${blocks.map((b, i) => {
          const later = b.topics.filter((t) => t.status === 'later').length;
          return `<li><button type="button" class="gr-module${i === grState.mapBlock ? ' is-active' : ''}" data-gr-block="${i}" aria-pressed="${i === grState.mapBlock ? 'true' : 'false'}">
            <span class="gr-module-ico gr-tone--${GR_BLOCK_TONES[i % GR_BLOCK_TONES.length]}">${grIcon(GR_BLOCK_ICONS[i % GR_BLOCK_ICONS.length])}<b>${i + 1}</b></span>
            <strong>${esc(b.title)}</strong>
            <small>${grPlural(b.topics.length, ['тема', 'темы', 'тем'])}${later ? ` · ${later} позже` : ''}</small>
          </button></li>`;
        }).join('')}</ol>
      </section>
      <div class="gr-map-layout">
        <div class="gr-map-main">
          <header class="gr-block-banner">
            <span class="gr-block-banner-ico">${grIcon(blockIcon)}</span>
            <div>
              <h2 class="gr-block-title">${grState.mapBlock + 1}. ${esc(block.title)}</h2>
              ${block.description ? `<p class="gr-block-desc">${esc(block.description)}</p>` : ''}
            </div>
          </header>
          <div class="gr-topics">${block.topics.map((t) => grTopicCardHtml(t, t.id === topic.id)).join('')}</div>
        </div>
        <aside class="gr-topic-side" id="grTopicSide">${grTopicSideHtml(topic)}</aside>
      </div>`;
    const activeModule = body.querySelector('.gr-module.is-active')?.parentElement;
    if (activeModule?.parentElement) {
      activeModule.parentElement.scrollLeft = activeModule.offsetLeft - activeModule.parentElement.offsetLeft;
    }
  }

  function grPlanStepHtml(s, i) {
    const num = `<span class="gr-step-num${s.layer === 'soft' ? ' is-soft' : ''}">${i + 1}</span>`;
    if (s.kind === 'review') {
      return `<li class="gr-step">${num}<span class="gr-step-main"><span class="gr-chip is-review">Повторение</span><span class="gr-step-title">${esc(s.title)}</span></span><span class="gr-step-min">${+s.minutes} мин</span>
        <button type="button" class="ghost-button" data-gr-kanban="${esc(s.title)}">Добавить в Kanban</button></li>`;
    }
    return `<li class="gr-step">
      ${num}
      <span class="gr-step-main">
        <span class="gr-chip ${s.layer === 'soft' ? 'is-soft' : 'is-available'}">${s.layer === 'soft' ? 'Soft skill' : 'Тема'}</span>
        <button type="button" class="gr-step-title gr-link" data-gr-open-topic="${s.topic_id}">${esc(s.title)}</button>
      </span>
      <span class="gr-step-min">${+s.minutes} мин</span>
      <button type="button" class="ghost-button" data-gr-kanban="${esc(s.title)}">Добавить в Kanban</button>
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
        <svg class="gr-next-art" viewBox="0 0 150 150" aria-hidden="true">
          <circle cx="112" cy="130" r="74" fill="#dcd2fb"/>
          <circle cx="66" cy="62" r="56" fill="#fff"/>
          <path d="M38 80l18-17 13 10 24-27" fill="none" stroke="#6a45e0" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
          <circle cx="95" cy="44" r="7" fill="#f0659d"/>
          <path d="M60 18l2.5 7 7 2.5-7 2.5-2.5 7-2.5-7-7-2.5 7-2.5z" fill="#f4b740"/>
        </svg>
        <span class="gr-card-kicker">Следующий шаг · ${esc(next.block)}</span>
        <h2 class="gr-card-title">${esc(next.title)}</h2>
        ${next.next_concept ? `<p class="gr-card-text">Понятие: <strong>${esc(next.next_concept.name)}</strong></p>` : ''}
        <p class="gr-card-text">${esc(GR_ENTRY[next.entry_mode] || GR_ENTRY.novice)}</p>
        <div class="gr-card-actions">
          <button type="button" class="primary-button" data-gr-session-topic="${next.topic_id}">Начать сессию (${+d.session_minutes || 25} мин)</button>
          <button type="button" class="ghost-button" data-gr-open-topic="${next.topic_id}">На карте</button>
        </div>
      </section>`
      : `<section class="gr-card"><h2 class="gr-card-title">Все темы освоены</h2><p class="gr-card-text">Новые темы появятся, когда библиотека роли пополнится.</p></section>`;

    const reviews = d.reviews || [];
    const reviewsHtml = reviews.length
      ? `<ul class="gr-list">${reviews.map((r) => `<li class="gr-review${r.confident_error ? ' is-confident' : ''}">
          <span class="gr-review-skill">${esc(r.skill_name)}${r.confident_error ? ' · уверенная ошибка' : ''}</span>
          <span class="gr-review-prompt">${esc(r.prompt)}</span>
          <button type="button" class="ghost-button" data-gr-session-review="${r.item_id}">Ответить</button>
        </li>`).join('')}</ul>`
      : `<p class="gr-card-text gr-empty"><svg class="gr-empty-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="5" width="16" height="15" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 3.5v3M16 3.5v3M4 9.5h16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg><span>На сегодня повторений нет. Ошибки из тестов вернутся сюда через день, неделю и месяц.</span></p>`;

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
          <div class="gr-card-row"><h2 class="gr-card-title">Неделя</h2><span class="gr-card-hint">${+week.minutes_done || 0} из ${budget} мин</span></div>
          <div class="gr-week-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${weekPct}"><div style="width:${weekPct}%"></div></div>
          <div class="gr-metric-chips">
            <span class="gr-metric-chip gr-tone--lav"><strong>${+week.minutes_done || 0}</strong>из ${budget} мин</span>
            <span class="gr-metric-chip gr-tone--green"><strong>${+week.attempts || 0}</strong>${grPluralWord(+week.attempts || 0, ['ответ', 'ответа', 'ответов'])}</span>
            <span class="gr-metric-chip gr-tone--orange"><strong>${+week.active_days || 0}</strong>${grPluralWord(+week.active_days || 0, ['активный день', 'активных дня', 'активных дней'])}</span>
          </div>
          ${d.goal ? '' : '<p class="gr-card-hint">Бюджет по умолчанию — 3 часа в неделю.</p>'}
        </section>
        <section class="gr-card gr-card--blue gr-card--iconed">
          <span class="gr-card-ico">${grIcon('calendar')}</span>
          <h2 class="gr-card-title">Повторения на сегодня${reviews.length ? ` · ${reviews.length}` : ''}</h2>
          ${reviewsHtml}
        </section>
        <section class="gr-card gr-card--wide">
          <div class="gr-card-row"><h2 class="gr-card-title">План недели</h2>${plan && steps.length ? `<span class="gr-card-hint">${+plan.minutes_used} из ${+plan.minutes_budget} мин · повторения ${+plan.review_minutes} мин</span>` : ''}</div>
          ${planHtml}
        </section>
      </div>`;
  }

  function grAiNote(ai, note) {
    if (ai) return '';
    return `<p class="gr-notice">${esc(note || 'ИИ сейчас недоступен — проверка идёт по ключу ответа, без модели.')}</p>`;
  }

  function grConsentHtml(consent) {
    const c = consent || {};
    return `<form class="gr-card gr-consent" data-gr-consent>
      <h2 class="gr-card-title gr-card-title--ico"><span class="gr-card-ico gr-tone--green">${grIcon('shield')}</span>Приватность</h2>
      <p class="gr-card-text">Без согласия на обработку ответов «Развитие» их не сохраняет. Согласие на ИИ — это и трансграничная передача зарубежному провайдеру: без него квизы, план и повторения работают локально. Портфолио публикуется только с отдельной галочкой.</p>
      <label class="gr-check"><input type="checkbox" name="data_ok" ${c.data_ok ? 'checked' : ''}> Обрабатывать мои ответы в «Развитии»</label>
      <label class="gr-check"><input type="checkbox" name="ai_ok" ${c.ai_ok ? 'checked' : ''}> Можно отправлять ответы зарубежному ИИ (трансграничная передача)</label>
      <label class="gr-check"><input type="checkbox" name="portfolio_ok" ${c.portfolio_ok ? 'checked' : ''}> Публиковать итоги в портфолио</label>
      <button type="submit" class="primary-button">Сохранить</button>
    </form>`;
  }

  function grQuestionHtml(item) {
    if (!item) {
      return '<p class="gr-card-text">Вопросов с автопроверкой пока нет. Когда библиотека пополнится, они появятся здесь.</p>';
    }
    grState.pick = '';
    const options = (item.options || []).map((o) =>
      `<button type="button" class="gr-option" data-gr-opt="${esc(o.id)}">${esc(o.text)}</button>`
    ).join('');
    const conf = GR_CONF.map(([n, label]) =>
      `<button type="button" class="gr-conf${n === grState.confidence ? ' is-on' : ''}" data-gr-conf="${n}">${esc(label)}</button>`
    ).join('');
    const open = !!item.needs_text && (item.type === 'explain' || item.type === 'task');
    const field = item.needs_text
      ? '<label class="gr-field">Ответ<textarea name="text" rows="4" maxlength="4000"></textarea></label>'
      : `<div class="gr-options" role="group" aria-label="Варианты">${options}</div>`;
    return `<form class="gr-card gr-q" data-gr-answer data-item="${+item.id || 0}" data-open="${open ? '1' : '0'}">
      <p class="gr-card-kicker">${open ? 'Задание' : (item.status === 'probation' ? 'Испытательный срок · вес ответа 0.5' : 'Вопрос')}</p>
      <h2 class="gr-card-title">${esc(item.prompt)}</h2>
      ${field}
      <div class="gr-confs" role="group" aria-label="Уверенность">${conf}</div>
      <button type="submit" class="primary-button">${open ? 'Проверить' : 'Ответить'}</button>
    </form>
    ${grReportForm('item', item.id)}`;
  }

  function grGradePanel(data) {
    if (!data) return '';
    if (data.deferred || data.queued) {
      return `<p class="gr-notice gr-later">${esc(data.message || 'Оценим позже. Уровень не изменился.')}</p>`;
    }
    const quotes = (data.criteria || []).map((c) =>
      `<li><strong>${esc(c.criterion)}</strong> — уровень ${+c.level || 0}. «${esc(c.evidence_quote || '')}» ${c.advice ? esc(c.advice) : ''}</li>`
    ).join('');
    if (!quotes) return '';
    const disagree = data.attempt_id
      ? `<button type="button" class="ghost-button" data-gr-disagree="${+data.attempt_id}">Не согласен с оценкой</button>`
      : '';
    return `<section class="gr-grade">
      <h3 class="gr-card-title">Разбор</h3>
      <ul class="gr-quotes">${quotes}</ul>
      <div class="gr-card-actions">
        <button type="button" class="ghost-button" data-gr-revise>Доработать ответ</button>
        ${disagree}
      </div>
    </section>`;
  }

  function grCaseHtml(c, openItem) {
    if (!c) return '';
    const task = openItem ? grQuestionHtml(openItem) : '<p class="gr-card-hint">Открытый вопрос появится, когда в теме будет задание без вариантов. Вопрос «какой метод» проверяется по ключу.</p>';
    return `<article class="gr-card gr-case-screen">
      <p class="gr-card-kicker">Кейс · условие</p>
      <h2 class="gr-card-title">Что произошло</h2>
      <p class="gr-card-text">${esc(c.context)}</p>
      <p class="gr-card-text"><strong>Проблема.</strong> ${esc(c.problem)}</p>
      <p class="gr-card-text"><strong>Что сделали.</strong> ${esc(c.method)}</p>
      <p class="gr-card-text"><strong>Чем кончилось.</strong> ${esc(c.result)}</p>
      <p class="gr-card-text"><strong>Что пошло не так.</strong> ${esc(c.what_went_wrong)}</p>
      ${c.source_url ? `<p><a href="${esc(c.source_url)}" target="_blank" rel="noopener noreferrer">Источник</a></p>` : ''}
      ${c.attribution ? `<p class="gr-attr">${esc(c.attribution)}</p>` : ''}
      ${task}
    </article>`;
  }

  function grCoachForm(coach) {
    const left = coach && coach.hints_left != null ? coach.hints_left : '—';
    const limit = coach && coach.hints_limit != null ? coach.hints_limit : 20;
    return `<section class="gr-card gr-coach">
      <h2 class="gr-card-title">Наставник</h2>
      <p class="gr-card-text">Подсказка только из каталога платформы. Курс вне каталога не появится. Осталось подсказок сегодня: <strong class="gr-hints">${esc(left)}</strong> из ${esc(limit)}.</p>
      <form data-gr-coach>
        <label class="gr-field">Вопрос<textarea name="question" rows="3" maxlength="2000"></textarea></label>
        <button type="submit" class="ghost-button">Спросить</button>
      </form>
      <div class="gr-coach-out"></div>
    </section>`;
  }

  function grFlashHtml(text) {
    return text ? `<p class="gr-flash">${esc(text)}</p>` : '';
  }

  async function grPost(body) {
    return window.api('/growth.php', { method: 'POST', body: JSON.stringify(body) });
  }

  function grAnswerFlash(data) {
    if (!data) return '';
    if (data.deferred) return data.message || 'Оценим позже.';
    if (data.show_now === false) return data.message || 'Ответ записан. Разбор после мини-теста.';
    const bits = [];
    if (data.explanation) bits.push(data.explanation);
    if (data.review && data.review.due_days) bits.push('Повторение вернётся через ' + data.review.due_days + ' дн.');
    if (data.test) {
      bits.push(data.test.passed ? 'Мини-тест сдан.' : 'Мини-тест пока не сдан.');
      (data.test.reasons || []).forEach((r) => bits.push(r));
    }
    if (data.mastery && data.counted) bits.push('Уровень понятия: ' + Math.round(data.mastery.p * 100) + '%.');
    return bits.join(' ');
  }

  function grPracticeCard(practice) {
    const sims = (practice && practice.sims) || [];
    if (!sims.length) {
      return `<section class="gr-card"><h2 class="gr-card-title">Практика блока</h2><p class="gr-card-text">Симулятор, тренажёр и итог откроются вместе с остальной сессией.</p></section>`;
    }
    const options = sims.map((s) => `<option value="${esc(s.code)}">${esc(s.title)} · ${+s.minutes || 8} мин</option>`).join('');
    const dialog = practice.dialog || {};
    return `<section class="gr-card">
      <h2 class="gr-card-title">Практика блока</h2>
      <p class="gr-card-text">${esc(practice.ai_note || 'Последствия считает движок. Разбор без модели — шаблон.')}</p>
      <label class="gr-field">Симулятор
        <select data-gr-sim-code>${options}</select>
      </label>
      <div class="gr-card-actions">
        <button type="button" class="primary-button" data-gr-sim-open>Начать симулятор</button>
        <button type="button" class="ghost-button" data-gr-dialog-open>${esc(dialog.title || 'Недовольный стейкхолдер')}</button>
        <button type="button" class="ghost-button" data-gr-finale-open>Итог блока</button>
      </div>
    </section>`;
  }

  function grRenderSim(data) {
    const body = grBody();
    if (!body) return;
    const params = Object.entries(data.params || {}).map(([k, v]) => `${esc(k)} ${+v}`).join(' · ');
    const choices = (data.choices || []).map((c) =>
      `<button type="button" class="gr-option" data-gr-sim-choice="${esc(c.id)}" data-run="${+data.run_id}">${esc(c.label)}</button>`
    ).join('');
    const debriefBtn = data.finished && !data.debrief
      ? `<button type="button" class="primary-button" data-gr-sim-debrief="${+data.run_id}">Разобрать</button>`
      : '';
    body.innerHTML = `<section class="gr-card gr-sim">
      <p class="gr-card-kicker">${esc(data.title || 'Симулятор')} · зерно ${+data.seed || ''}</p>
      <h2 class="gr-card-title">${esc(data.prompt || '')}</h2>
      <p class="gr-sim-params">${params || 'Показатели появятся после старта.'}</p>
      ${data.hint ? `<p class="gr-card-hint">${esc(data.hint)}</p>` : ''}
      ${data.hints_allowed ? `<button type="button" class="ghost-button" data-gr-sim-hint="${+data.run_id}">Подсказка</button>` : ''}
      ${choices ? `<div class="gr-options">${choices}</div>` : ''}
      <p class="gr-card-hint">${data.counted ? 'Прохождение засчитано.' : 'Без разбора прохождение не считается.'}</p>
      <div class="gr-card-actions">${debriefBtn}<button type="button" class="ghost-button" data-gr-tab="session">К сессии</button></div>
    </section>
    ${data.debrief ? `<section class="gr-card"><h2 class="gr-card-title">Разбор</h2><p class="gr-card-text">${esc(data.debrief)}</p></section>` : ''}`;
  }

  function grRenderDialog(data) {
    const body = grBody();
    if (!body) return;
    const replies = (data.replies || []).map((r) =>
      `<button type="button" class="gr-option" data-gr-dialog-reply="${esc(r.id)}" data-thread="${+data.thread_id}">${esc(r.text)}</button>`
    ).join('');
    const best = data.best_line ? `<p class="gr-best">Лучшая реплика: ${esc(data.best_line)}</p>` : '';
    const worst = data.worst_line ? `<p class="gr-worst">Слабая реплика: ${esc(data.worst_line)}</p>` : '';
    body.innerHTML = `<section class="gr-card">
      <p class="gr-card-kicker">${esc(data.title || 'Тренажёр')} · ход ${+data.turns || 0}</p>
      <h2 class="gr-card-title">${esc(data.speaker || '')}</h2>
      <p class="gr-card-text">${esc(data.line || '')}</p>
      ${replies ? `<div class="gr-options">${replies}</div>` : ''}
      ${data.debrief ? `<p class="gr-card-text">${esc(data.debrief)}</p>${best}${worst}` : '<p class="gr-card-hint">Диалог идёт по веткам, без модели.</p>'}
      <button type="button" class="ghost-button" data-gr-tab="session">К сессии</button>
    </section>`;
  }

  function grRenderFinale(practice) {
    const body = grBody();
    if (!body) return;
    const finales = (practice && practice.finales) || [];
    grState.finales = finales;
    const first = finales[0] || { block: '', prompt: '', options: [] };
    const blocks = finales.map((f) => `<option value="${esc(f.block)}">${esc(f.title || f.block)}</option>`).join('');
    body.innerHTML = `<form class="gr-card" data-gr-finale>
      <h2 class="gr-card-title">Итог блока</h2>
      <p class="gr-card-text">Сначала мини-проект по своему продукту, затем сквозной кейс. Бейдж виден только когда тема освоена.</p>
      <label class="gr-field">Блок<select name="block" data-gr-finale-block>${blocks}</select></label>
      <label class="gr-field">Мини-проект<textarea name="project_text" rows="4" maxlength="4000" placeholder="Что сделаете в своём продукте"></textarea></label>
      <p class="gr-card-text" data-gr-finale-prompt>${esc(first.prompt || '')}</p>
      <div class="gr-options" data-gr-finale-options>
        ${(first.options || []).map((o) => `<button type="button" class="gr-option" data-gr-finale-opt="${esc(o.id)}">${esc(o.text)}</button>`).join('')}
      </div>
      <button type="submit" class="primary-button">Сдать итог</button>
    </form>`;
  }

  function grFinaleOptions(block) {
    const finale = (grState.finales || []).find((f) => f.block === block) || { prompt: '', options: [] };
    const prompt = document.querySelector('[data-gr-finale-prompt]');
    const box = document.querySelector('[data-gr-finale-options]');
    if (prompt) prompt.textContent = finale.prompt || '';
    if (box) {
      box.innerHTML = (finale.options || []).map((o) =>
        `<button type="button" class="gr-option" data-gr-finale-opt="${esc(o.id)}">${esc(o.text)}</button>`
      ).join('');
    }
    grState.finalePick = '';
  }

  async function grOpenSim() {
    const body = grBody();
    const code = document.querySelector('[data-gr-sim-code]')?.value || '';
    if (!body || !code) return;
    body.innerHTML = grLoadingHtml('Собираем неделю симулятора…');
    try {
      grRenderSim(await grPost({ action: 'sim_start', code, p: 0.3 }));
    } catch (err) {
      body.innerHTML = grErrorHtml(err);
    }
  }

  async function grSimChoose(runId, choiceId) {
    const body = grBody();
    if (!body) return;
    try {
      grRenderSim(await grPost({ action: 'sim_choose', run_id: runId, choice_id: choiceId }));
    } catch (err) {
      body.innerHTML = grErrorHtml(err);
    }
  }

  async function grSimHint(runId) {
    const body = grBody();
    if (!body) return;
    try {
      grRenderSim(await grPost({ action: 'sim_hint', run_id: runId }));
    } catch (err) {
      body.innerHTML = grErrorHtml(err);
    }
  }

  async function grSimDebrief(runId) {
    const body = grBody();
    if (!body) return;
    body.innerHTML = grLoadingHtml('Собираем разбор…');
    try {
      grRenderSim(await grPost({ action: 'sim_debrief', run_id: runId }));
    } catch (err) {
      body.innerHTML = grErrorHtml(err);
    }
  }

  async function grOpenDialog() {
    const body = grBody();
    if (!body) return;
    body.innerHTML = grLoadingHtml('Открываем разговор…');
    try {
      grRenderDialog(await grPost({ action: 'dialog_start' }));
    } catch (err) {
      body.innerHTML = grErrorHtml(err);
    }
  }

  async function grDialogReply(threadId, replyId) {
    const body = grBody();
    if (!body) return;
    try {
      grRenderDialog(await grPost({ action: 'dialog_reply', thread_id: threadId, reply_id: replyId }));
    } catch (err) {
      body.innerHTML = grErrorHtml(err);
    }
  }

  async function grAddKanban(title, button) {
    if (button) button.disabled = true;
    try {
      const data = await grPost({ action: 'kanban', title });
      const note = `Шаг стоит в «${data.project_title || 'Мой план развития'}».`;
      if (button) button.insertAdjacentHTML('afterend', `<p class="gr-flash">${esc(note)}</p>`);
    } catch (err) {
      if (button) button.insertAdjacentHTML('afterend', `<p class="gr-flash">${esc((err && err.message) || 'Не добавилось')}</p>`);
    }
    if (button) button.disabled = false;
  }

  async function grRenderSessionHome() {
    const body = grBody();
    if (!body) return;
    body.innerHTML = grLoadingHtml('Открываем сессию…');
    const reqId = grState.requestId;
    try {
      const [consent, privacyRes, diag, week, coach, practice, groupsRes] = await Promise.all([
        window.api('/growth.php?action=consent'),
        window.api('/growth.php?action=privacy').catch(() => null),
        window.api('/growth.php?action=diagnostic'),
        window.api('/growth.php?action=week_summary'),
        window.api('/growth.php?action=coach'),
        window.api('/growth.php?action=practice').catch(() => null),
        window.api('/growth.php?action=my_groups').catch(() => ({ groups: [] })),
      ]);
      const groups = (groupsRes && groupsRes.groups) || [];
      grState.practice = practice;
      if (reqId !== grState.requestId) return;
      const privacy = (privacyRes && (privacyRes.privacy || privacyRes)) || {};
      const c = Object.assign({}, consent.consent || {}, {
        portfolio_ok: privacy.portfolio_ok != null ? privacy.portfolio_ok : (consent.consent || {}).portfolio_ok,
        data_ok: privacy.data_ok != null ? privacy.data_ok : (consent.consent || {}).data_ok,
        ai_ok: privacy.ai_ok != null ? privacy.ai_ok : (consent.consent || {}).ai_ok,
      });
      const asked = +diag.asked || 0;
      const length = +diag.length || 12;
      const diagBtn = diag.done
        ? `<p class="gr-card-text">${esc(diag.message || 'Диагностика уже пройдена.')}</p>`
        : `<button type="button" class="primary-button" data-gr-go="diagnostic">${asked ? `Продолжить диагностику (${asked} из ${length})` : `Диагностика (${length} вопросов)`}</button>`;
      const teacherNote = privacy.teacher_visible
        ? 'В хотя бы одной группе преподаватель видит ваши ответы (флаг «видно преподавателю»).'
        : 'Преподаватель видит только факт участия, пока вы не включите «видно преподавателю» в группе.';
      body.innerHTML = `
        ${grAiNote(consent.ai_available, diag.ai_note)}
        <div class="gr-session-layout">
          <div class="gr-session-main">
        <section class="gr-card gr-card--session">
          <span class="gr-session-badge"><strong>25</strong>минут</span>
          <div class="gr-session-copy">
          <h2 class="gr-card-title">Сессия</h2>
          <p class="gr-card-text">25 минут: диагностика или одна тема. Ошибка в тесте возвращается завтра. Без согласия на ИИ квизы и план работают локально.</p>
          <div class="gr-card-actions">${diagBtn}
            <button type="button" class="ghost-button" data-gr-tab="today">К плану на сегодня</button>
          </div>
          </div>
        </section>
        <section class="gr-card">
          <h2 class="gr-card-title">Неделя</h2>
          <p class="gr-card-text">${+week.attempts || 0} ответов, верных ${+week.correct || 0}. Повторений на сегодня: ${+week.reviews_due || 0}.</p>
          <form class="gr-reflect" data-gr-reflect>
            <label class="gr-field">${esc(week.prompt || 'Что сдвинулось за неделю?')}
              <textarea name="answer" rows="3" maxlength="4000"></textarea>
            </label>
            <button type="submit" class="ghost-button">Сохранить рефлексию</button>
          </form>
        </section>
        <section class="gr-card">
          <h2 class="gr-card-title">Поиск по каталогу</h2>
          <p class="gr-card-text">Без модели: находятся карточки понятий из вашей ветки.</p>
          <form class="gr-catalog" data-gr-catalog>
            <label class="gr-field">Запрос<input name="q" maxlength="80" placeholder="Например, воронка"></label>
            <button type="submit" class="ghost-button">Найти</button>
          </form>
          <div class="gr-catalog-out"></div>
        </section>
            ${grPracticeCard(practice)}
            ${grCoachForm(coach)}
        <section class="gr-card">
          <h2 class="gr-card-title">Мои данные</h2>
          <p class="gr-card-text">Удаляются ответы, уровни, план, повторения и согласия по 152-ФЗ. Карта навыков роли остаётся.</p>
          <button type="button" class="ghost-button" data-gr-delete>${grState.deleteArmed ? 'Подтвердить удаление' : 'Удалить мои данные'}</button>
        </section>
          </div>
          <aside class="gr-session-side">
            ${grConsentHtml(c)}
            <p class="gr-card-hint">${esc(privacy.note || teacherNote)}</p>
            <p class="gr-card-hint">${esc(teacherNote)}</p>
            ${grStudentGroupsHtml(groups)}
          </aside>
        </div>`;
    } catch (err) {
      if (reqId !== grState.requestId) return;
      body.innerHTML = grErrorHtml(err);
    }
  }

  async function grShowItem(item, flash, extra) {
    const body = grBody();
    if (!body) return;
    const more = extra || '';
    body.innerHTML = `${grFlashHtml(flash)}${grQuestionHtml(item)}${more}`;
  }

  async function grRunDiagnostic(payload) {
    const body = grBody();
    if (!body) return;
    body.innerHTML = grLoadingHtml('Следующий вопрос диагностики…');
    try {
      const data = payload || await window.api('/growth.php?action=diagnostic');
      if (data.needs_consent) {
        grState.tab = 'session';
        grSyncTabs();
        body.innerHTML = grAiNote(data.ai_available) + grConsentHtml(data.consent) + '<p class="gr-card-hint">Диагностика начнётся после согласия на обработку ответов.</p>';
        return;
      }
      const flash = grAnswerFlash(data.last);
      if (data.done) {
        body.innerHTML = `${grAiNote(data.ai_available, data.ai_note)}${grFlashHtml(flash)}
          <section class="gr-card"><h2 class="gr-card-title">Диагностика</h2>
          <p class="gr-card-text">${esc(data.message || 'Готово.')}</p>
          <button type="button" class="primary-button" data-gr-tab="map">Открыть карту</button></section>`;
        return;
      }
      grState.phase = 'probe';
      grState.testId = 0;
      body.innerHTML = `${grAiNote(data.ai_available, data.ai_note)}
        <p class="gr-card-hint">Диагностика · ${+data.asked || 0} из ${+data.length || 12}</p>
        ${grFlashHtml(flash)}${grQuestionHtml(data.item)}`;
    } catch (err) {
      if (err && err.status === 403 && err.data && err.data.needs_consent) {
        body.innerHTML = grConsentHtml(null);
        return;
      }
      body.innerHTML = grErrorHtml(err);
    }
  }

  async function grOpenTopicSession(topicId) {
    const body = grBody();
    if (!body) return;
    grState.tab = 'session';
    grSyncTabs();
    grState.topicId = topicId;
    body.innerHTML = grLoadingHtml('Открываем тему…');
    try {
      const [data, coach] = await Promise.all([
        window.api('/growth.php?action=topic&id=' + topicId),
        window.api('/growth.php?action=coach'),
      ]);
      grState.phase = data.entry_mode === 'base' && data.try_item ? 'pf' : 'lesson';
      const card = data.card ? `<section class="gr-card">
        <p class="gr-card-kicker">${esc(data.entry_note || '')}</p>
        <h2 class="gr-card-title">${esc(data.topic.name)}</h2>
        ${grStepBar(data.steps)}
        ${data.card.problem ? `<p class="gr-card-text"><strong>Зачем.</strong> ${esc(data.card.problem)}</p>` : ''}
        ${data.card.concept ? `<p class="gr-card-text">${esc(data.card.concept)}</p>` : ''}
        ${data.card.example ? `<p class="gr-card-text"><strong>Пример.</strong> ${esc(data.card.example)}</p>` : ''}
        ${data.card.typical_mistake ? `<p class="gr-card-text"><strong>Ошибка.</strong> ${esc(data.card.typical_mistake)}</p>` : ''}
        ${data.card.attribution ? `<p class="gr-attr">${esc(data.card.attribution)}</p>` : ''}
        ${grReportForm('concept', data.card.id)}
        <div class="gr-card-actions">
          <button type="button" class="primary-button" data-gr-begin="${topicId}">К мини-тесту</button>
          <button type="button" class="ghost-button" data-gr-claim="know" data-topic="${topicId}">Я это знаю</button>
          <button type="button" class="ghost-button" data-gr-claim="dont_know" data-topic="${topicId}">Я это не знаю</button>
        </div>
      </section>` : `<section class="gr-card"><h2 class="gr-card-title">${esc(data.topic.name)}</h2><p class="gr-card-text">Карточка темы ещё не опубликована.</p></section>`;
      if (data.try_item) {
        grState.phase = 'pf';
        body.innerHTML = `${grAiNote(data.ai_available, data.ai_note)}
          <p class="gr-card-hint">${esc(data.entry_note || '')} Этот ответ уровень не меняет.</p>
          ${grQuestionHtml(data.try_item)}`;
        return;
      }
      body.innerHTML = `${grAiNote(data.ai_available, data.ai_note)}${card}${grCaseHtml(data.case, data.open_item)}${grCoachForm(coach)}`;
    } catch (err) {
      body.innerHTML = grErrorHtml(err);
    }
  }

  async function grOpenReview(itemId) {
    const body = grBody();
    if (!body) return;
    grState.tab = 'session';
    grSyncTabs();
    grState.phase = 'review';
    grState.testId = 0;
    body.innerHTML = grLoadingHtml('Открываем повторение…');
    try {
      const data = await window.api('/growth.php?action=item&id=' + itemId);
      body.innerHTML = `<p class="gr-card-hint">Повторение. Ошибка снова вернётся завтра.</p>${grQuestionHtml(data.item)}`;
    } catch (err) {
      body.innerHTML = grErrorHtml(err);
    }
  }

  async function grSendAnswer(form) {
    const body = grBody();
    const itemId = +form.dataset.item;
    const text = form.querySelector('textarea[name="text"]')?.value || '';
    const button = form.querySelector('button[type="submit"]');
    if (form.querySelector('[data-gr-opt]') && !grState.pick) {
      form.insertAdjacentHTML('beforeend', '<p class="gr-flash">Выберите вариант.</p>');
      return;
    }
    if (button) button.disabled = true;
    try {
      const open = form.dataset.open === '1';
      const data = await grPost({
        action: open ? 'submit_task' : (grState.phase === 'probe' ? 'diagnostic' : 'answer'),
        item_id: itemId,
        option_id: grState.pick,
        text,
        confidence: grState.confidence,
        phase: grState.phase === 'probe' ? 'probe' : (open && grState.phase !== 'review' ? 'case' : grState.phase),
        topic_test_id: grState.testId || undefined,
        diagnostic: grState.phase === 'probe' ? 1 : 0,
      });
      if (open) {
        form.parentElement?.querySelectorAll('.gr-grade, .gr-later').forEach((node) => node.remove());
        form.insertAdjacentHTML('beforebegin', grGradePanel(data));
        const hints = grBody()?.querySelector('.gr-hints');
        if (hints && data.hints_left != null) hints.textContent = String(data.hints_left);
        if (button) button.disabled = false;
        return;
      }
      if (grState.phase === 'probe') {
        await grRunDiagnostic(data);
        return;
      }
      const flash = grAnswerFlash(data);
      if (data.next_item) {
        await grShowItem(data.next_item, flash);
        return;
      }
      if (data.test) {
        body.innerHTML = `${grFlashHtml(flash)}<section class="gr-card"><h2 class="gr-card-title">${data.test.passed ? 'Можно идти дальше' : 'Пока рано закрывать тему'}</h2>
          <button type="button" class="primary-button" data-gr-tab="today">К сегодня</button></section>`;
        return;
      }
      if (grState.phase === 'pf' && grState.topicId) {
        body.innerHTML = grFlashHtml(flash);
        const keep = body.innerHTML;
        await grOpenTopicSession(grState.topicId);
        body.insertAdjacentHTML('afterbegin', keep);
        return;
      }
      body.innerHTML = `${grFlashHtml(flash || 'Ответ сохранён.')}<button type="button" class="ghost-button" data-gr-tab="today">К сегодня</button>`;
    } catch (err) {
      if (button) button.disabled = false;
      if (err && err.status === 403 && err.data && err.data.needs_consent) {
        body.innerHTML = grConsentHtml(null) + `<p class="gr-flash">${esc(err.message)}</p>`;
        return;
      }
      const note = form.querySelector('.gr-report-note') || document.createElement('p');
      note.className = 'gr-flash';
      note.textContent = (err && err.message) || 'Не удалось сохранить ответ.';
      form.appendChild(note);
    }
  }

  async function grLoadTab(tab) {
    grRenderShell();
    grState.tab = tab || grState.tab;
    if (!grIsStaff() && (grState.tab === 'teacher' || grState.tab === 'quality')) grState.tab = 'today';
    grSyncTabs();
    grLoadHero();
    const body = grBody();
    if (!body) return;

    if (!grHasToken()) {
      body.innerHTML = grErrorHtml({ status: 401 });
      return;
    }
    const reqId = ++grState.requestId;
    const loading = grState.tab === 'map'
      ? 'Загружаем карту навыков…'
      : (grState.tab === 'quality' ? 'Загружаем ворота качества…'
        : (grState.tab === 'teacher' ? 'Открываем кабинет…'
          : (grState.tab === 'session' ? 'Открываем сессию…' : 'Собираем план на сегодня…')));
    body.innerHTML = grLoadingHtml(loading);
    try {
      if (grState.tab === 'session') {
        if (reqId !== grState.requestId) return;
        await grRenderSessionHome();
      } else if (grState.tab === 'map') {
        const cachedMap = window.MF_CACHE?.peek('growth_map');
        if (cachedMap) {
          grState.map = cachedMap;
          grRenderMap(cachedMap);
        }
        const d = await window.api('/growth.php?action=map');
        if (reqId !== grState.requestId) return;
        grState.map = d;
        window.MF_CACHE?.set('growth_map', d);
        grRenderMap(d);
      } else if (grState.tab === 'teacher') {
        if (reqId !== grState.requestId) return;
        await grRenderTeacherHome();
      } else if (grState.tab === 'quality') {
        const d = await window.api('/growth_admin.php?action=quality');
        if (reqId !== grState.requestId) return;
        grRenderQuality(d);
      } else {
        const cachedToday = window.MF_CACHE?.peek('growth_today');
        const cachedPlan = window.MF_CACHE?.peek('growth_plan');
        if (cachedToday && cachedPlan !== undefined && cachedPlan !== null) {
          grRenderToday(cachedToday, cachedPlan);
        }
        const [today, plan] = await Promise.all([
          window.api('/growth.php?action=today'),
          window.api('/growth.php?action=plan'),
        ]);
        if (reqId !== grState.requestId) return;
        window.MF_CACHE?.set('growth_today', today);
        window.MF_CACHE?.set('growth_plan', plan.plan);
        grRenderToday(today, plan.plan);
      }
    } catch (err) {
      if (reqId !== grState.requestId) return;
      if ((grState.tab === 'quality' || grState.tab === 'teacher') && err && (err.status === 403 || err.status === 401)) {
        body.innerHTML = grMessageHtml(
          err.status === 401 ? 'Войдите в аккаунт' : 'Раздел только для преподавателя',
          err.status === 403 ? 'Кабинет и ворота качества открыты ролям university, teacher и администратору.' : 'Карта и жалобы сохраняются в вашем профиле.',
          false
        );
        return;
      }
      body.innerHTML = grErrorHtml(err);
    }
  }

  async function grOpenTopic(topicId) {
    grState.mapTopic = topicId;
    if (grState.tab !== 'map' || !grState.map) {
      await grLoadTab('map');
    } else {
      grRenderMap(grState.map);
    }
    $('grTopicSide')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
    const go = e.target.closest('[data-gr-go]');
    if (go && go.dataset.grGo === 'diagnostic') {
      grRunDiagnostic();
      return;
    }
    const topicBtn = e.target.closest('[data-gr-session-topic]');
    if (topicBtn) {
      grOpenTopicSession(+topicBtn.dataset.grSessionTopic);
      return;
    }
    const reviewBtn = e.target.closest('[data-gr-session-review]');
    if (reviewBtn) {
      grOpenReview(+reviewBtn.dataset.grSessionReview);
      return;
    }
    const opt = e.target.closest('[data-gr-opt]');
    if (opt) {
      grState.pick = opt.dataset.grOpt;
      opt.parentElement?.querySelectorAll('[data-gr-opt]').forEach((b) => b.classList.toggle('is-on', b === opt));
      return;
    }
    const conf = e.target.closest('[data-gr-conf]');
    if (conf) {
      grState.confidence = +conf.dataset.grConf || 2;
      conf.parentElement?.querySelectorAll('[data-gr-conf]').forEach((b) => b.classList.toggle('is-on', b === conf));
      return;
    }
    const begin = e.target.closest('[data-gr-begin]');
    if (begin) {
      grBeginTest(+begin.dataset.grBegin);
      return;
    }
    const claim = e.target.closest('[data-gr-claim]');
    if (claim) {
      grStartClaim(claim.dataset.grClaim, +claim.dataset.topic);
      return;
    }
    if (e.target.closest('[data-gr-delete]')) {
      grDeleteData();
      return;
    }
    const revise = e.target.closest('[data-gr-revise]');
    if (revise) {
      grBody()?.querySelector('textarea[name="text"]')?.focus();
      return;
    }
    const disagree = e.target.closest('[data-gr-disagree]');
    if (disagree) {
      grPost({
        action: 'report',
        entity: 'grade',
        entity_id: +disagree.dataset.grDisagree,
        reason: 'disagree_grade',
      }).then(() => {
        disagree.insertAdjacentHTML('afterend', '<p class="gr-flash">Несогласие отправлено. Оценку посмотрит человек.</p>');
      }).catch((err) => {
        disagree.insertAdjacentHTML('afterend', `<p class="gr-flash">${esc((err && err.message) || 'Не отправилось')}</p>`);
      });
      return;
    }
    const simOpen = e.target.closest('[data-gr-sim-open]');
    if (simOpen) {
      grOpenSim();
      return;
    }
    const simChoice = e.target.closest('[data-gr-sim-choice]');
    if (simChoice) {
      grSimChoose(+simChoice.dataset.run, simChoice.dataset.grSimChoice);
      return;
    }
    const simHint = e.target.closest('[data-gr-sim-hint]');
    if (simHint) {
      grSimHint(+simHint.dataset.grSimHint);
      return;
    }
    const simDebrief = e.target.closest('[data-gr-sim-debrief]');
    if (simDebrief) {
      grSimDebrief(+simDebrief.dataset.grSimDebrief);
      return;
    }
    const dialogOpen = e.target.closest('[data-gr-dialog-open]');
    if (dialogOpen) {
      grOpenDialog();
      return;
    }
    const dialogReply = e.target.closest('[data-gr-dialog-reply]');
    if (dialogReply) {
      grDialogReply(+dialogReply.dataset.thread, dialogReply.dataset.grDialogReply);
      return;
    }
    const finaleOpen = e.target.closest('[data-gr-finale-open]');
    if (finaleOpen) {
      grRenderFinale(grState.practice);
      return;
    }
    const finaleOpt = e.target.closest('[data-gr-finale-opt]');
    if (finaleOpt) {
      grState.finalePick = finaleOpt.dataset.grFinaleOpt;
      finaleOpt.parentElement?.querySelectorAll('[data-gr-finale-opt]').forEach((b) => b.classList.toggle('is-on', b === finaleOpt));
      return;
    }
    const kanban = e.target.closest('[data-gr-kanban]');
    if (kanban) {
      grAddKanban(kanban.dataset.grKanban || '', kanban);
      return;
    }
    const teacherGroup = e.target.closest('[data-gr-teacher-group]');
    if (teacherGroup) {
      grRenderTeacherGroup(+teacherGroup.dataset.grTeacherGroup);
      return;
    }
    const teacherQueue = e.target.closest('[data-gr-teacher-queue]');
    if (teacherQueue) {
      grRenderTeacherQueue(+teacherQueue.dataset.grTeacherQueue);
      return;
    }
    const teacherAssign = e.target.closest('[data-gr-teacher-assign]');
    if (teacherAssign) {
      grRenderTeacherAssign(+teacherAssign.dataset.grTeacherAssign);
      return;
    }
    const teacherStudent = e.target.closest('[data-gr-teacher-student]');
    if (teacherStudent) {
      grRenderTeacherStudent(+teacherStudent.dataset.group, +teacherStudent.dataset.grTeacherStudent);
      return;
    }
    const teacherRevise = e.target.closest('[data-gr-teacher-revise]');
    if (teacherRevise) {
      const next = window.prompt('Новый текст задания', teacherRevise.dataset.prompt || '');
      if (next == null || !String(next).trim()) return;
      window.api('/growth_teacher.php', {
        method: 'POST',
        body: JSON.stringify({
          action: 'revise',
          group_id: +teacherRevise.dataset.group,
          item_id: +teacherRevise.dataset.grTeacherRevise,
          prompt: String(next).trim(),
        }),
      }).then((data) => {
        teacherRevise.insertAdjacentHTML('afterend', `<p class="gr-flash">Новая версия #${+data.new_id || ''} на испытательном сроке.</p>`);
      }).catch((err) => {
        teacherRevise.insertAdjacentHTML('afterend', `<p class="gr-flash">${esc((err && err.message) || 'Не удалось')}</p>`);
      });
      return;
    }
    const teacherCsv = e.target.closest('[data-gr-teacher-csv]');
    if (teacherCsv) {
      window.api('/growth_teacher.php?action=csv&group_id=' + +teacherCsv.dataset.grTeacherCsv)
        .then((data) => {
          const text = data && data.csv != null ? data.csv : '';
          const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'growth-group-' + teacherCsv.dataset.grTeacherCsv + '.csv';
          a.click();
          URL.revokeObjectURL(url);
        })
        .catch((err) => {
          teacherCsv.insertAdjacentHTML('afterend', `<p class="gr-flash">${esc((err && err.message) || 'CSV недоступен')}</p>`);
        });
      return;
    }
    const teacherFlag = e.target.closest('[data-gr-teacher-flag]');
    if (teacherFlag) {
      window.api('/growth_teacher.php', {
        method: 'POST',
        body: JSON.stringify({
          action: 'flag',
          group_id: +teacherFlag.dataset.group,
          item_id: +teacherFlag.dataset.grTeacherFlag,
          reason: 'fact_error',
        }),
      }).then((data) => {
        teacherFlag.insertAdjacentHTML('afterend', `<p class="gr-flash">${data.retire ? 'Задание снято после двух флагов.' : 'Скрыто в группе и ушло на перепроверку.'}</p>`);
      }).catch((err) => {
        teacherFlag.insertAdjacentHTML('afterend', `<p class="gr-flash">${esc((err && err.message) || 'Не удалось')}</p>`);
      });
      return;
    }
    const openBtn = e.target.closest('[data-gr-open-topic]');
    if (openBtn) {
      grOpenTopic(+openBtn.dataset.grOpenTopic);
      return;
    }
    const report = e.target.closest('[data-gr-report]');
    if (report && e.target.closest('button[type="submit"]')) {
      e.preventDefault();
      grSendReport(report);
      return;
    }
    const blockBtn = e.target.closest('[data-gr-block]');
    if (blockBtn && grState.map) {
      grState.mapBlock = +blockBtn.dataset.grBlock;
      grState.mapTopic = 0;
      grRenderMap(grState.map);
      return;
    }
    const selectBtn = e.target.closest('[data-gr-select-topic]');
    if (selectBtn && grState.map) {
      grState.mapTopic = +selectBtn.dataset.grSelectTopic;
      grRenderMap(grState.map);
      if (window.matchMedia('(max-width: 900px)').matches) {
        $('grTopicSide')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }

  async function grBeginTest(topicId) {
    const body = grBody();
    if (!body) return;
    body.innerHTML = grLoadingHtml('Собираем мини-тест…');
    try {
      const data = await grPost({ action: 'begin_test', topic_id: topicId });
      grState.phase = 'test';
      grState.testId = +data.test_id || 0;
      grState.topicId = topicId;
      const hint = data.feedback_mode === 'end'
        ? 'Разбор откроется после всего мини-теста.'
        : 'Разбор виден после каждого ответа.';
      body.innerHTML = `${grAiNote(data.ai_available)}<p class="gr-card-hint">${esc(hint)} Вопрос 1 из ${+data.total || 1}. Порог ${Math.round((+data.threshold || 0.8) * 100)}%.</p>${grQuestionHtml(data.item)}`;
    } catch (err) {
      if (err && err.status === 403 && err.data && err.data.needs_consent) {
        body.innerHTML = grConsentHtml(null);
        return;
      }
      body.innerHTML = grErrorHtml(err);
    }
  }

  async function grStartClaim(claim, topicId) {
    const body = grBody();
    if (!body) return;
    try {
      const data = await grPost({ action: 'level_claim', topic_id: topicId, claim });
      grState.claimId = +data.claim_id || 0;
      grState.phase = 'probe';
      const items = data.items || [];
      if (!items.length) {
        body.innerHTML = `<section class="gr-card"><p class="gr-card-text">${esc(data.note || 'Проверочных вопросов пока нет.')}</p></section>`;
        return;
      }
      grState.claimQueue = items;
      body.innerHTML = `<p class="gr-card-hint">${esc(data.note || '')}</p>${grQuestionHtml(items[0])}`;
    } catch (err) {
      body.innerHTML = grErrorHtml(err);
    }
  }

  async function grDeleteData() {
    const body = grBody();
    if (!grState.deleteArmed) {
      grState.deleteArmed = true;
      await grRenderSessionHome();
      return;
    }
    grState.deleteArmed = false;
    try {
      await grPost({ action: 'delete_my_data' });
      body.innerHTML = '<section class="gr-card"><h2 class="gr-card-title">Данные «Развития» удалены</h2><p class="gr-card-text">Ответы, уровни, план и согласия стёрты. Карта роли на месте.</p></section>';
    } catch (err) {
      body.innerHTML = grErrorHtml(err);
    }
  }

  async function grOnSubmit(e) {
    const consent = e.target.closest('[data-gr-consent]');
    if (consent) {
      e.preventDefault();
      try {
        await grPost({
          action: 'consent',
          data_ok: !!consent.querySelector('[name="data_ok"]')?.checked,
          ai_ok: !!consent.querySelector('[name="ai_ok"]')?.checked,
          portfolio_ok: !!consent.querySelector('[name="portfolio_ok"]')?.checked,
        });
        await grRenderSessionHome();
      } catch (err) {
        consent.insertAdjacentHTML('beforeend', `<p class="gr-flash">${esc(err.message || 'Не сохранилось')}</p>`);
      }
      return;
    }
    const answer = e.target.closest('[data-gr-answer]');
    if (answer) {
      e.preventDefault();
      if (grState.claimId && grState.claimQueue) {
        await grSendClaim(answer);
        return;
      }
      await grSendAnswer(answer);
      return;
    }
    const join = e.target.closest('[data-gr-join-group]');
    if (join) {
      e.preventDefault();
      try {
        await grPost({ action: 'join_group', code: join.querySelector('[name="code"]')?.value || '' });
        await grRenderSessionHome();
      } catch (err) {
        join.insertAdjacentHTML('beforeend', `<p class="gr-flash">${esc(err.message || 'Не вступили')}</p>`);
      }
      return;
    }
    const createGroup = e.target.closest('[data-gr-teacher-create]');
    if (createGroup) {
      e.preventDefault();
      try {
        await window.api('/growth_teacher.php', {
          method: 'POST',
          body: JSON.stringify({ action: 'create_group', title: createGroup.querySelector('[name="title"]')?.value || '' }),
        });
        await grRenderTeacherHome();
      } catch (err) {
        createGroup.insertAdjacentHTML('beforeend', `<p class="gr-flash">${esc(err.message || 'Не создалось')}</p>`);
      }
      return;
    }
    const grade = e.target.closest('[data-gr-teacher-grade]');
    if (grade) {
      e.preventDefault();
      try {
        await window.api('/growth_teacher.php', {
          method: 'POST',
          body: JSON.stringify({
            action: 'grade',
            group_id: +grade.dataset.group,
            queue_id: +grade.dataset.queue,
            score: +(grade.querySelector('[name="score"]')?.value || 0),
          }),
        });
        await grRenderTeacherQueue(+grade.dataset.group);
      } catch (err) {
        grade.insertAdjacentHTML('beforeend', `<p class="gr-flash">${esc(err.message || 'Не засчиталось')}</p>`);
      }
      return;
    }
    const assignForm = e.target.closest('[data-gr-teacher-assign-form]');
    if (assignForm) {
      e.preventDefault();
      const topicRaw = assignForm.querySelector('[name="topic_id"]')?.value || '';
      const block = assignForm.querySelector('[name="block_code"]')?.value || '';
      try {
        await window.api('/growth_teacher.php', {
          method: 'POST',
          body: JSON.stringify({
            action: 'assign',
            group_id: +assignForm.dataset.group,
            title: assignForm.querySelector('[name="title"]')?.value || '',
            topic_id: topicRaw ? +topicRaw : undefined,
            block_code: block || undefined,
            due_at: assignForm.querySelector('[name="due_at"]')?.value || undefined,
          }),
        });
        assignForm.insertAdjacentHTML('beforeend', '<p class="gr-flash">Назначение в планах студентов.</p>');
      } catch (err) {
        assignForm.insertAdjacentHTML('beforeend', `<p class="gr-flash">${esc(err.message || 'Не назначилось')}</p>`);
      }
      return;
    }
    const finale = e.target.closest('[data-gr-finale]');
    if (finale) {
      e.preventDefault();
      const block = finale.querySelector('[name="block"]')?.value || '';
      const project = finale.querySelector('[name="project_text"]')?.value || '';
      if (!grState.finalePick) {
        finale.insertAdjacentHTML('beforeend', '<p class="gr-flash">Выберите ответ сквозного кейса.</p>');
        return;
      }
      try {
        const data = await grPost({
          action: 'finale',
          block_code: block,
          project_text: project,
          option_id: grState.finalePick,
        });
        const badges = (data.badges || []).map((b) => esc(b.key)).join(', ');
        finale.insertAdjacentHTML('afterend', `<section class="gr-card">
          <h2 class="gr-card-title">${data.portfolio ? 'Проект в портфолио' : 'Текст проекта пустой'}</h2>
          <p class="gr-card-text">${data.transfer ? 'Сквозной кейс засчитан как перенос.' : 'Переноса нет: сквозной кейс неверный.'}</p>
          <p class="gr-card-text">${esc(data.badge_note || '')}${badges ? ' ' + badges : ''}</p>
          <button type="button" class="ghost-button" data-gr-kanban="${esc(project.slice(0, 180) || 'Итог блока')}">Добавить в Kanban</button>
        </section>`);
      } catch (err) {
        finale.insertAdjacentHTML('beforeend', `<p class="gr-flash">${esc(err.message || 'Не сохранилось')}</p>`);
      }
      return;
    }
    const reflect = e.target.closest('[data-gr-reflect]');
    if (reflect) {
      e.preventDefault();
      const text = reflect.querySelector('textarea')?.value || '';
      try {
        await grPost({ action: 'reflect', kind: 'week', answer: text });
        reflect.insertAdjacentHTML('beforeend', '<p class="gr-flash">Рефлексия сохранена.</p>');
      } catch (err) {
        reflect.insertAdjacentHTML('beforeend', `<p class="gr-flash">${esc((err && err.message) || 'Не сохранилось')}</p>`);
      }
      return;
    }
    const coach = e.target.closest('[data-gr-coach]');
    if (coach) {
      e.preventDefault();
      const q = coach.querySelector('textarea')?.value || '';
      const out = coach.parentElement?.querySelector('.gr-coach-out');
      try {
        const data = await grPost({
          action: 'coach',
          question: q,
          topic_id: grState.topicId || undefined,
        });
        const left = coach.parentElement?.querySelector('.gr-hints');
        if (left && data.hints_left != null) left.textContent = String(data.hints_left);
        const link = data.source_url
          ? `<p><a href="${esc(data.source_url)}" target="_blank" rel="noopener noreferrer">Источник в каталоге</a></p>`
          : '';
        if (out) {
          out.innerHTML = data.show
            ? `<p class="gr-card-text">${esc(data.answer)}</p>${link}`
            : `<p class="gr-notice">${esc(data.message || 'Курс не будет выдуман.')}</p>`;
        }
      } catch (err) {
        if (out) out.innerHTML = `<p class="gr-flash">${esc((err && err.message) || 'Наставник сейчас недоступен. Каталог выше работает без него.')}</p>`;
      }
      return;
    }
    const catalog = e.target.closest('[data-gr-catalog]');
    if (catalog) {
      e.preventDefault();
      const q = catalog.querySelector('input')?.value || '';
      const out = catalog.parentElement?.querySelector('.gr-catalog-out');
      try {
        const data = await window.api('/growth.php?action=catalog&q=' + encodeURIComponent(q));
        const rows = (data.items || []).map((c) => `<li><button type="button" class="gr-link" data-gr-session-topic="${c.topic_id}">${esc(c.name)}</button> · ${esc(c.topic)}<p class="gr-card-text">${esc(c.concept || c.problem || '')}</p></li>`).join('');
        if (out) out.innerHTML = rows ? `<ul class="gr-list">${rows}</ul><p class="gr-card-hint">${esc(data.note || '')}</p>` : '<p class="gr-card-text">Ничего не нашлось.</p>';
      } catch (err) {
        if (out) out.innerHTML = `<p class="gr-flash">${esc(err.message || 'Поиск не удался')}</p>`;
      }
    }
  }

  async function grSendClaim(form) {
    const itemId = +form.dataset.item;
    const queue = grState.claimQueue || [];
    grState.claimAnswers = grState.claimAnswers || [];
    grState.claimAnswers.push({
      item_id: itemId,
      option_id: grState.pick,
      text: form.querySelector('textarea[name="text"]')?.value || '',
      confidence: grState.confidence,
    });
    const rest = queue.filter((item) => !grState.claimAnswers.some((a) => a.item_id === item.id));
    if (rest.length) {
      grState.claimQueue = rest;
      await grShowItem(rest[0], '');
      return;
    }
    const body = grBody();
    try {
      const data = await grPost({
        action: 'level_claim',
        claim_id: grState.claimId,
        answers: grState.claimAnswers,
      });
      grState.claimId = 0;
      grState.claimQueue = null;
      grState.claimAnswers = null;
      body.innerHTML = `<section class="gr-card"><h2 class="gr-card-title">${data.outcome === 'confirmed' ? 'Проверка совпала с самооценкой' : 'Проверка разошлась с самооценкой'}</h2><p class="gr-card-text">${esc(data.note || '')} Верных: ${+data.correct || 0} из ${+data.n || 0}.</p></section>`;
    } catch (err) {
      body.innerHTML = grErrorHtml(err);
    }
  }

  async function grSendReport(form) {
    const note = form.querySelector('.gr-report-note');
    const reason = form.querySelector('select')?.value || 'other';
    const show = (text) => {
      if (!note) return;
      note.hidden = false;
      note.textContent = text;
    };
    try {
      const data = await window.api('/growth.php', {
        method: 'POST',
        body: JSON.stringify({
          action: 'report',
          entity: form.dataset.entity,
          entity_id: +form.dataset.id,
          reason,
        }),
      });
      show(data.already ? 'Вы уже отправили эту жалобу.' : 'Жалоба сохранена. Если их наберётся несколько, материал скроется.');
    } catch (err) {
      show((err && err.message) || 'Не удалось отправить жалобу.');
    }
  }

  function growthLoad() {
    return grLoadTab(grState.tab);
  }

  window.growthSyncTabs = grSyncTabs;
  window.growthLoad = growthLoad;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', grRenderShell);
  } else {
    grRenderShell();
  }
})();
