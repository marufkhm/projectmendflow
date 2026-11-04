/* Mendflow «Модерация → Обзор»: очередь, ключевые числа и графики.
   Данные: GET /admin.php?action=overview&days=N (api/admin_overview_lib.php).
   Подписи и значения вставляются через textContent. Графики — SVG без библиотек. */
(function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var PERIODS = [
    { days: 7, label: '7 дней', ago: 'к прошлым 7 дням' },
    { days: 30, label: '30 дней', ago: 'к прошлым 30 дням' },
    { days: 91, label: '13 недель', ago: 'к прошлым 13 неделям' },
  ];
  var ACTIVITY = [
    ['posts', 'Посты'], ['comments', 'Комментарии'], ['likes', 'Лайки'], ['reposts', 'Репосты'], ['messages', 'Сообщения'],
  ];
  var REPORT_STATUS = [
    ['new', 'Новые', 's2'], ['reviewed', 'В работе', 's1'], ['resolved', 'Решённые', 's3'],
  ];
  var FUNNEL = {
    registered: 'Зарегистрировались',
    verified: 'Подтвердили почту',
    acted: 'Сделали первое действие',
    returned: 'Были активны в 2 дня и больше',
  };
  var QUEUE = {
    reports_new: { label: 'Новые жалобы', panel: 'reports', sel: '.adm-tab[data-adm-status="new"]' },
    reports_reviewed: { label: 'Жалобы в работе', panel: 'reports', sel: '.adm-tab[data-adm-status="reviewed"]' },
    support_new: { label: 'Новые обращения', panel: 'support', sel: '[data-sup-filter="new"]' },
    support_reviewed: { label: 'Обращения в работе', panel: 'support', sel: '[data-sup-filter="reviewed"]' },
    reports_repeat: { label: 'Объекты с повторными жалобами', panel: 'reports', sel: '.adm-tab[data-adm-status="new"]', hint: 'Две и больше нерешённых жалобы' },
    ai_failures_7d: { label: 'Сбои ИИ поддержки за 7 дней', hint: 'Ответ модели с ошибкой' },
  };
  var LOW_VOLUME = 30;
  var PERCENT_MIN_BASE = 20;

  var state = { days: 30, data: null, seq: 0, width: 0, root: null, tip: null, observer: null };

  var fmtDay = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  var fmtFull = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  var fmtNum = new Intl.NumberFormat('ru-RU');

  function day(iso) { return new Date(iso + 'T00:00:00Z'); }
  function num(v) { return v === null || v === undefined ? '—' : fmtNum.format(v); }
  function sum(a) { return (a || []).reduce(function (s, v) { return s + (v || 0); }, 0); }
  function plural(n, one, few, many) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b > 1 && b < 5) return few;
    return b === 1 ? one : many;
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }
  function svg(tag, attrs) {
    var node = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    return node;
  }
  function bucketLabel(b, long) {
    var f = long ? fmtFull : fmtDay;
    if (b.from === b.to) return f.format(day(b.from));
    return fmtDay.format(day(b.from)) + ' – ' + f.format(day(b.to));
  }
  function ageLabel(iso) {
    if (!iso) return '';
    var hours = (Date.now() - new Date(iso).getTime()) / 3600000;
    if (hours < 1) return 'меньше часа';
    if (hours < 24) { var h = Math.floor(hours); return h + ' ' + plural(h, 'час', 'часа', 'часов'); }
    var d = Math.floor(hours / 24);
    return d + ' ' + plural(d, 'день', 'дня', 'дней');
  }

  /* ── Подсказка ─────────────────────────────────────────────────────────── */

  function tipShow(x, y, title, rows) {
    var tip = state.tip;
    if (!tip) return;
    tip.textContent = '';
    tip.appendChild(el('div', 'adm-ov-tip-title', title));
    rows.forEach(function (r) {
      var row = el('div', 'adm-ov-tip-row');
      var key = el('span', 'adm-ov-tip-key');
      if (r.color) key.style.background = 'var(--adm-' + r.color + ')';
      row.appendChild(key);
      row.appendChild(el('strong', '', r.value));
      row.appendChild(el('span', 'adm-ov-tip-label', r.label));
      tip.appendChild(row);
    });
    tip.hidden = false;
    var w = tip.offsetWidth, h = tip.offsetHeight;
    var left = Math.min(Math.max(8, x + 14), window.innerWidth - w - 8);
    if (x + 14 + w > window.innerWidth - 8) left = Math.max(8, x - w - 14);
    var top = Math.max(8, Math.min(y - h - 12, window.innerHeight - h - 8));
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
  }
  function tipHide() { if (state.tip) state.tip.hidden = true; }

  /* ── Оси ───────────────────────────────────────────────────────────────── */

  function niceTicks(max) {
    if (max <= 0) return [0, 1];
    var step = 1;
    var mag = Math.pow(10, Math.floor(Math.log10(Math.max(max / 3, 1))));
    [1, 2, 5, 10].some(function (m) {
      step = m * mag;
      return max / step <= 4;
    });
    var ticks = [];
    for (var v = 0; v < max + step; v += step) ticks.push(v);
    return ticks;
  }

  /* Столбцы, столбцы с накоплением или линия по корзинам времени. series: [{key,label,color,values}] */
  function timeChart(host, spec) {
    var buckets = spec.buckets;
    var n = buckets.length;
    var W = Math.max(host.clientWidth, 240);
    var H = spec.height || 200;
    var stacks = buckets.map(function (_, i) {
      return spec.series.reduce(function (s, x) { return s + (x.values[i] || 0); }, 0);
    });
    var ticks = niceTicks(Math.max.apply(null, stacks));
    var top = ticks[ticks.length - 1];
    var M = { top: 10, right: 8, bottom: 24, left: 16 + fmtNum.format(top).length * 7 };
    var pw = W - M.left - M.right, ph = H - M.top - M.bottom;
    var y = function (v) { return M.top + ph - (v / top) * ph; };
    var band = pw / n;
    var cx = function (i) { return M.left + band * (i + 0.5); };

    var root = svg('svg', {
      class: 'adm-ov-svg', width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, role: 'img', tabindex: '0',
      'aria-label': spec.aria,
    });
    ticks.forEach(function (t) {
      root.appendChild(svg('line', { class: t === 0 ? 'adm-ov-base' : 'adm-ov-gridline', x1: M.left, x2: W - M.right, y1: y(t), y2: y(t) }));
      var lab = svg('text', { class: 'adm-ov-tick', x: M.left - 8, y: y(t) + 4, 'text-anchor': 'end' });
      lab.textContent = fmtNum.format(t);
      root.appendChild(lab);
    });

    var maxLabels = Math.max(2, Math.floor(pw / 64));
    var every = Math.ceil(n / maxLabels);
    for (var i = n - 1; i >= 0; i -= every) {
      var tx = svg('text', {
        class: 'adm-ov-tick', x: Math.min(Math.max(cx(i), M.left + 22), W - 26), y: H - 6, 'text-anchor': 'middle',
      });
      tx.textContent = fmtDay.format(day(buckets[i].to));
      root.appendChild(tx);
    }

    var marks = svg('g', {});
    if (spec.kind === 'line') {
      var s = spec.series[0];
      var pts = s.values.map(function (v, idx) { return [cx(idx), y(v || 0)]; });
      if (n > 1) {
        var line = pts.map(function (p) { return p.join(','); }).join(' ');
        marks.appendChild(svg('polygon', {
          points: pts[0][0] + ',' + y(0) + ' ' + line + ' ' + pts[n - 1][0] + ',' + y(0),
          style: 'fill:var(--adm-' + s.color + ');fill-opacity:.1',
        }));
        marks.appendChild(svg('polyline', {
          points: line, fill: 'none', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round',
          style: 'stroke:var(--adm-' + s.color + ')',
        }));
      }
      pts.forEach(function (p, idx) {
        if (band < 14 && idx !== n - 1) return;
        marks.appendChild(svg('circle', {
          cx: p[0], cy: p[1], r: 4, 'stroke-width': 2, style: 'fill:var(--adm-' + s.color + ');stroke:var(--surface)',
        }));
      });
    } else {
      var bw = Math.max(2, Math.min(24, band - 2));
      for (var b = 0; b < n; b++) {
        var acc = 0;
        var visible = spec.series.filter(function (x) { return (x.values[b] || 0) > 0; });
        visible.forEach(function (x, idx) {
          var v = x.values[b];
          var y1 = y(acc + v), y0 = y(acc);
          acc += v;
          var gap = idx > 0 ? 2 : 0;
          var h = Math.max(1, y0 - y1 - gap);
          var isTop = idx === visible.length - 1;
          var r = isTop ? Math.min(4, bw / 2, h) : 0;
          var left = cx(b) - bw / 2, base = y1 + h;
          var d = 'M' + left + ' ' + base + 'V' + (y1 + r) +
            (r ? 'Q' + left + ' ' + y1 + ' ' + (left + r) + ' ' + y1 : '') +
            'H' + (left + bw - r) +
            (r ? 'Q' + (left + bw) + ' ' + y1 + ' ' + (left + bw) + ' ' + (y1 + r) : '') +
            'V' + base + 'Z';
          marks.appendChild(svg('path', { d: d, style: 'fill:var(--adm-' + x.color + ')' }));
        });
      }
    }
    root.appendChild(marks);

    var cross = svg('line', { class: 'adm-ov-cross', y1: M.top, y2: M.top + ph, visibility: 'hidden' });
    root.appendChild(cross);
    root.appendChild(svg('rect', { x: M.left, y: 0, width: pw, height: H, fill: 'transparent' }));

    var active = n - 1;
    function show(i, cxClient, cyClient) {
      active = i;
      cross.setAttribute('x1', cx(i));
      cross.setAttribute('x2', cx(i));
      cross.setAttribute('visibility', 'visible');
      var title = bucketLabel(buckets[i], true) + (buckets[i].to === spec.today ? ' (день ещё идёт)' : '');
      var rows = spec.series.map(function (x) {
        return { value: num(x.values[i] || 0), label: x.label, color: x.color };
      });
      if (spec.series.length > 1) rows.push({ value: num(stacks[i]), label: 'Всего' });
      tipShow(cxClient, cyClient, title, rows);
    }
    function hide() { cross.setAttribute('visibility', 'hidden'); tipHide(); }
    root.addEventListener('pointermove', function (e) {
      var box = root.getBoundingClientRect();
      var i = Math.max(0, Math.min(n - 1, Math.floor((e.clientX - box.left - M.left) / band)));
      show(i, e.clientX, e.clientY);
    });
    root.addEventListener('pointerleave', hide);
    root.addEventListener('blur', hide);
    root.addEventListener('focus', function () {
      var box = root.getBoundingClientRect();
      show(active, box.left + cx(active), box.top + M.top + 20);
    });
    root.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { hide(); return; }
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      var next = Math.max(0, Math.min(n - 1, active + (e.key === 'ArrowLeft' ? -1 : 1)));
      var box = root.getBoundingClientRect();
      show(next, box.left + cx(next), box.top + M.top + 20);
    });
    host.textContent = '';
    host.appendChild(root);
  }

  /* ── Карточки ──────────────────────────────────────────────────────────── */

  function legend(items) {
    var box = el('ul', 'adm-ov-legend');
    items.forEach(function (it) {
      var li = el('li');
      var sw = el('span', 'adm-ov-swatch');
      sw.style.background = 'var(--adm-' + it.color + ')';
      li.appendChild(sw);
      li.appendChild(document.createTextNode(it.label));
      box.appendChild(li);
    });
    return box;
  }

  function dataTable(head, rows) {
    var details = el('details', 'adm-ov-details');
    details.appendChild(el('summary', '', 'Таблица'));
    var scroll = el('div', 'adm-ov-table-wrap');
    var table = el('table', 'adm-ov-table');
    var tr = el('tr');
    head.forEach(function (h) { tr.appendChild(el('th', '', h)); });
    var thead = el('thead');
    thead.appendChild(tr);
    table.appendChild(thead);
    var tbody = el('tbody');
    rows.forEach(function (r) {
      var row = el('tr');
      r.forEach(function (c) { row.appendChild(el('td', '', c)); });
      tbody.appendChild(row);
    });
    table.appendChild(tbody);
    scroll.appendChild(table);
    details.appendChild(scroll);
    return details;
  }

  function card(title, sub, cls) {
    var box = el('article', 'adm-ov-card ' + (cls || ''));
    var head = el('header', 'adm-ov-card-head');
    head.appendChild(el('h3', 'adm-ov-card-title', title));
    if (sub) head.appendChild(el('p', 'adm-ov-card-sub', sub));
    box.appendChild(head);
    return box;
  }

  function emptyNote(text) { return el('p', 'adm-ov-none', text); }

  /* Карточка графика во времени: пустые данные и отсутствующая таблица не рисуются как ноль. */
  function timeCard(grid, opt) {
    var box = card(opt.title, opt.sub, opt.cls);
    grid.appendChild(box);
    var series = opt.series.filter(function (s) { return s.values; });
    if (!series.length) {
      box.appendChild(emptyNote('Этот источник в базе ещё не создан.'));
      return;
    }
    var total = series.reduce(function (s, x) { return s + sum(x.values); }, 0);
    if (total === 0) {
      box.appendChild(emptyNote(opt.empty || 'За этот период записей нет.'));
      return;
    }
    if (series.length > 1) box.appendChild(legend(series));
    var host = el('div', 'adm-ov-plot');
    box.appendChild(host);
    var d = state.data;
    var spec = {
      kind: opt.kind || (series.length > 1 ? 'stack' : 'column'),
      buckets: d.buckets, today: d.period.today, series: series, height: opt.height,
      aria: opt.title + '. ' + series.map(function (s) { return s.label + ': ' + num(sum(s.values)); }).join(', ') + ' за период. Значения в таблице под графиком.',
    };
    host._draw = function () { timeChart(host, spec); };
    state.draws.push(host);
    var head = ['Период'].concat(series.map(function (s) { return s.label; }));
    box.appendChild(dataTable(head, d.buckets.map(function (b, i) {
      return [bucketLabel(b)].concat(series.map(function (s) { return num(s.values[i] || 0); }));
    })));
  }

  /* Горизонтальные столбцы: значение у конца столбца. */
  function hbars(items, opt) {
    opt = opt || {};
    var list = el('ul', 'adm-ov-hbars');
    var max = Math.max.apply(null, items.map(function (i) { return i.value; }).concat([1]));
    var base = opt.base || 0;
    items.forEach(function (it, idx) {
      var li = el('li', 'adm-ov-hbar');
      li.appendChild(el('span', 'adm-ov-hbar-label', it.label));
      var track = el('span', 'adm-ov-hbar-track');
      var bar = el('span', 'adm-ov-hbar-fill');
      bar.style.width = (it.value / max * 100) + '%';
      bar.style.background = 'var(--adm-' + (opt.colors ? opt.colors[idx] : 's1') + ')';
      track.appendChild(bar);
      var text = num(it.value);
      if (base >= PERCENT_MIN_BASE) text += ' · ' + Math.round(it.value / base * 100) + '%';
      track.appendChild(el('span', 'adm-ov-hbar-val', text));
      li.appendChild(track);
      li.addEventListener('pointermove', function (e) {
        tipShow(e.clientX, e.clientY, it.label, [{ value: text, label: opt.unit || 'за период', color: opt.colors ? opt.colors[idx] : 's1' }]);
      });
      li.addEventListener('pointerleave', tipHide);
      list.appendChild(li);
    });
    return list;
  }

  /* Сегментная полоса: одно целое, разбитое на части. */
  function segmented(parts) {
    var total = sum(parts.map(function (p) { return p.value; }));
    var bar = el('div', 'adm-ov-seg');
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', parts.map(function (p) { return p.label + ': ' + p.value; }).join(', '));
    parts.forEach(function (p) {
      if (!p.value) return;
      var part = el('span', 'adm-ov-seg-part');
      part.style.flexGrow = String(p.value);
      part.style.background = 'var(--adm-' + p.color + ')';
      part.style.setProperty('--on', p.color === 's4' ? '#0b0b0b' : '#fff');
      if (p.value / total >= 0.12) part.textContent = num(p.value);
      part.addEventListener('pointermove', function (e) {
        tipShow(e.clientX, e.clientY, p.label, [{ value: num(p.value), label: 'из ' + num(total), color: p.color }]);
      });
      part.addEventListener('pointerleave', tipHide);
      bar.appendChild(part);
    });
    return bar;
  }

  /* ── Разделы экрана ────────────────────────────────────────────────────── */

  function renderQueue(d) {
    var section = el('section', 'adm-ov-queue');
    section.setAttribute('aria-label', 'Что требует внимания');
    var head = el('div', 'adm-ov-section-head');
    head.appendChild(el('h2', 'adm-ov-h2', 'Требует внимания'));
    head.appendChild(el('span', 'adm-ov-hint', 'Сейчас, не зависит от периода'));
    section.appendChild(head);
    var list = el('div', 'adm-ov-queue-list');
    var clear = [];
    d.queue.forEach(function (q) {
      var meta = QUEUE[q.key];
      if (!meta || q.count === null) return;
      if (q.count === 0) { clear.push(meta.label); return; }
      var item = el(meta.panel ? 'button' : 'div', 'adm-ov-queue-item');
      if (meta.panel) {
        item.type = 'button';
        item.addEventListener('click', function () {
          document.querySelector(meta.sel)?.click();
          window.adminSwitchPanel(meta.panel);
        });
      }
      item.appendChild(el('span', 'adm-ov-queue-val', num(q.count)));
      var copy = el('span', 'adm-ov-queue-copy');
      copy.appendChild(el('span', 'adm-ov-queue-label', meta.label));
      var note = q.oldest_at ? 'Самая старая ждёт ' + ageLabel(q.oldest_at) : (meta.hint || '');
      if (note) copy.appendChild(el('span', 'adm-ov-queue-note', note));
      item.appendChild(copy);
      list.appendChild(item);
    });
    if (list.children.length) section.appendChild(list);
    if (clear.length) {
      var prefix = list.children.length ? 'Пусто: ' : 'Очередь пуста: ';
      section.appendChild(el('p', 'adm-ov-queue-clear', prefix + clear.map(function (l) { return l.charAt(0).toLowerCase() + l.slice(1); }).join(', ') + '.'));
    }
    return section;
  }

  function renderTotals(d) {
    var t = d.totals || {};
    var wrap = el('section', 'adm-ov-totals-wrap');
    wrap.appendChild(el('h2', 'adm-ov-h2', 'Всего в базе'));
    var dl = el('dl', 'adm-ov-totals');
    [
      ['Пользователей', t.users_total], ['Забанено', t.users_banned], ['Постов', t.posts_total],
      ['Блокировок', t.blocks_total], ['Жалоб новых', t.reports_new], ['Жалоб в работе', t.reports_reviewed], ['Жалоб решено', t.reports_resolved],
      ['Обращений новых', t.support_new], ['Обращений в работе', t.support_reviewed], ['Действий модераторов за 24 ч', t.logs_24h],
      ['Вызовов ИИ поддержки за 30 дней', t.support_ai_calls_30d], ['Токенов ИИ поддержки за 30 дней', t.support_ai_tokens_30d],
    ].forEach(function (row) {
      var box = el('div');
      box.appendChild(el('dd', '', num(row[1])));
      box.appendChild(el('dt', '', row[0]));
      dl.appendChild(box);
    });
    wrap.appendChild(dl);
    return wrap;
  }

  function renderFilter(d) {
    var box = el('div', 'adm-ov-filter');
    var group = el('div', 'adm-ov-periods');
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', 'Период');
    PERIODS.forEach(function (p) {
      var on = p.days === d.period.days;
      var btn = el('button', 'adm-ov-period' + (on ? ' is-active' : ''), p.label);
      btn.type = 'button';
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
      btn.addEventListener('click', function () {
        if (state.days === p.days) return;
        state.days = p.days;
        load();
      });
      group.appendChild(btn);
    });
    box.appendChild(group);
    if (d.test_environment) box.appendChild(el('span', 'adm-ov-badge', 'Тестовая база'));
    return box;
  }

  function renderNotes(d) {
    var p = d.period, notes = [];
    if (p.platform_start && p.effective_from > p.from) {
      notes.push('Записи в базе есть только с ' + fmtFull.format(day(p.platform_start)) + ', поэтому дней до этой даты на графиках нет.');
    }
    if (!p.delta_available) {
      notes.push('Сравнения с прошлым периодом нет: платформа работает меньше двух таких периодов.');
    }
    var activity = ACTIVITY.reduce(function (s, a) { return s + sum(d.series.activity[a[0]]); }, 0) + sum(d.series.registrations);
    if (activity < LOW_VOLUME) {
      notes.push('Записей за период мало (' + num(activity) + '), о трендах судить рано.');
    }
    notes.push('Дни считаются по UTC, удалённые записи в подсчёт не входят.' + (p.bucket_days > 1 ? ' Один столбец равен 7 дням.' : ''));
    return el('p', 'adm-ov-notes', notes.join(' '));
  }

  function renderKpis(d) {
    var ago = (PERIODS.filter(function (p) { return p.days === d.period.days; })[0] || {}).ago;
    var box = el('div', 'adm-ov-kpis');
    [
      ['registrations', 'Регистрации'], ['active_users', 'Активные пользователи'], ['posts', 'Посты'],
      ['messages', 'Личные сообщения'], ['reports', 'Жалобы'], ['mod_actions', 'Действия модераторов'],
    ].forEach(function (row) {
      var k = d.kpi[row[0]] || {};
      var tile = el('div', 'adm-ov-kpi');
      tile.appendChild(el('div', 'adm-ov-kpi-val', num(k.value)));
      tile.appendChild(el('div', 'adm-ov-kpi-lbl', row[1]));
      if (k.prev !== null && k.prev !== undefined && k.value !== null) {
        var diff = k.value - k.prev;
        var text = diff === 0 ? 'Без изменений ' + ago : (diff > 0 ? '▲ ' : '▼ ') + num(Math.abs(diff)) + ' ' + ago;
        tile.appendChild(el('div', 'adm-ov-kpi-delta', text));
      }
      box.appendChild(tile);
    });
    return box;
  }

  function breakdownCard(grid, title, sub, items, opt) {
    var box = card(title, sub, opt && opt.cls);
    grid.appendChild(box);
    if (items === null || items === undefined) {
      box.appendChild(emptyNote('Этот источник в базе ещё не создан.'));
      return box;
    }
    var nonzero = items.filter(function (i) { return i.value > 0; });
    if (!nonzero.length) {
      box.appendChild(emptyNote((opt && opt.empty) || 'За этот период записей нет.'));
      return box;
    }
    box.appendChild(hbars(nonzero, opt));
    var zero = items.filter(function (i) { return i.value === 0; });
    if (zero.length) {
      box.appendChild(el('p', 'adm-ov-card-foot', 'Без записей: ' + zero.map(function (i) { return i.label; }).join(', ') + '.'));
    }
    return box;
  }

  function renderReportsBreakdown(grid, d) {
    var box = card('Жалобы за период', 'Статус на сейчас, причины и объекты жалоб', 'adm-ov-span-6');
    grid.appendChild(box);
    var st = d.series.reports_by_status;
    if (!st) { box.appendChild(emptyNote('Этот источник в базе ещё не создан.')); return; }
    var parts = REPORT_STATUS.map(function (s) { return { label: s[1], color: s[2], value: sum(st[s[0]]) }; });
    if (!sum(parts.map(function (p) { return p.value; }))) {
      box.appendChild(emptyNote('За этот период жалоб не было.'));
      return;
    }
    box.appendChild(segmented(parts));
    box.appendChild(legend(parts));
    var columns = el('div', 'adm-ov-columns');
    [['Причины', d.breakdowns.report_reasons], ['На что жалуются', d.breakdowns.report_targets]].forEach(function (c) {
      var col = el('div', 'adm-ov-column');
      col.appendChild(el('h4', 'adm-ov-h4', c[0]));
      col.appendChild(hbars(c[1] || [], { unit: 'жалоб за период' }));
      columns.appendChild(col);
    });
    box.appendChild(columns);
    box.appendChild(dataTable(['Статус', 'Жалоб'], parts.map(function (p) { return [p.label, num(p.value)]; })));
  }

  function renderFunnel(grid, d) {
    var box = card('Активация новых пользователей', 'Те, кто зарегистрировался за период. Этапы вложены друг в друга', 'adm-ov-span-6');
    grid.appendChild(box);
    var f = d.funnel;
    if (!f) { box.appendChild(emptyNote('Этот источник в базе ещё не создан.')); return; }
    var base = f[0].value;
    if (!base) { box.appendChild(emptyNote('За этот период новых регистраций не было.')); return; }
    var items = f.map(function (s) { return { label: FUNNEL[s.key] || s.key, value: s.value }; });
    box.appendChild(hbars(items, { base: base, colors: ['o1', 'o2', 'o3', 'o4'].slice(-items.length), unit: 'пользователей' }));
    var foot = 'Действие: пост, комментарий, лайк, репост или сообщение. Кто зарегистрировался недавно, мог ещё не успеть дойти до последнего этапа.';
    if (base < PERCENT_MIN_BASE) foot += ' Проценты появятся от ' + PERCENT_MIN_BASE + ' регистраций.';
    box.appendChild(el('p', 'adm-ov-card-foot', foot));
  }

  function renderCharts(d) {
    var grid = el('div', 'adm-ov-grid');
    var s = d.series;
    var perDay = d.period.bucket_days > 1 ? 'неделю' : 'день';

    timeCard(grid, {
      title: 'Активные пользователи', kind: 'line', cls: 'adm-ov-span-6',
      sub: 'Сделали пост, комментарий, лайк, репост или отправили сообщение за ' + perDay,
      series: [{ key: 'active', label: 'Активные', color: 's1', values: s.active_users }],
    });
    timeCard(grid, {
      title: 'Регистрации', cls: 'adm-ov-span-6', sub: 'Новые аккаунты за ' + perDay,
      series: [{ key: 'reg', label: 'Регистрации', color: 's1', values: s.registrations }],
      empty: 'За этот период регистраций не было.',
    });
    timeCard(grid, {
      title: 'Активность по типам', cls: 'adm-ov-span-8', sub: 'Сообщения только как счётчик, без содержимого',
      series: ACTIVITY.map(function (a, i) {
        return { key: a[0], label: a[1], color: 's' + (i + 1), values: s.activity[a[0]] };
      }),
    });
    breakdownCard(grid, 'Активность в разделах', 'Записи за период', d.breakdowns.sections, { cls: 'adm-ov-span-4', unit: 'записей за период' });
    timeCard(grid, {
      title: 'Жалобы', cls: 'adm-ov-span-6', sub: 'По дате подачи. Цвет показывает статус на сейчас: когда менялся статус, база не хранит',
      series: REPORT_STATUS.map(function (r) {
        return { key: r[0], label: r[1], color: r[2], values: s.reports_by_status ? s.reports_by_status[r[0]] : null };
      }),
      empty: 'За этот период жалоб не было.',
    });
    renderReportsBreakdown(grid, d);
    renderFunnel(grid, d);
    breakdownCard(grid, 'Что делали модераторы', 'Действия из журнала за период',
      (d.breakdowns.mod_actions || []).map(function (a) {
        var labels = window.MF_MOD_ACTION_LABELS || {};
        return { label: labels[a.key] || a.key, value: a.value };
      }), { cls: 'adm-ov-span-6', unit: 'действий за период', empty: 'За этот период действий в журнале нет.' });
    timeCard(grid, {
      title: 'Обращения', cls: 'adm-ov-span-4', height: 150, sub: 'Новые обращения к модераторам',
      series: [{ key: 'tickets', label: 'Обращения', color: 's1', values: s.tickets }],
      empty: 'За этот период обращений не было.',
    });
    timeCard(grid, {
      title: 'Действия модераторов', cls: 'adm-ov-span-4', height: 150, sub: 'Записи журнала',
      series: [{ key: 'mod', label: 'Действия', color: 's1', values: s.mod_actions }],
      empty: 'За этот период действий в журнале нет.',
    });
    timeCard(grid, {
      title: 'Вызовы ИИ', cls: 'adm-ov-span-4', height: 150,
      sub: d.ai_tokens === null ? 'Запросы к моделям без кэша' : 'Токенов поддержки за период: ' + num(d.ai_tokens),
      series: [
        { key: 'support', label: 'Поддержка', color: 's1', values: s.ai_calls.support },
        { key: 'growth', label: 'Развитие', color: 's2', values: s.ai_calls.growth },
      ],
      empty: 'За этот период вызовов не было.',
    });
    return grid;
  }

  function drawAll() {
    (state.draws || []).forEach(function (host) {
      if (host.isConnected) host._draw();
    });
  }

  function render(d) {
    var root = state.root;
    state.draws = [];
    root.textContent = '';
    root.classList.remove('is-loading');
    root.appendChild(renderQueue(d));
    root.appendChild(renderFilter(d));
    root.appendChild(renderNotes(d));
    root.appendChild(renderKpis(d));
    root.appendChild(renderCharts(d));
    root.appendChild(renderTotals(d));
    state.tip = el('div', 'adm-ov-tip');
    state.tip.hidden = true;
    state.tip.setAttribute('role', 'status');
    root.appendChild(state.tip);
    state.width = root.clientWidth;
    drawAll();
  }

  function watchResize() {
    if (state.observer || !window.ResizeObserver) return;
    var pending = 0;
    state.observer = new ResizeObserver(function () {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(function () {
        var w = state.root ? state.root.clientWidth : 0;
        if (w && w !== state.width) {
          state.width = w;
          drawAll();
        }
      });
    });
    state.observer.observe(state.root);
  }

  async function load() {
    var root = document.getElementById('adminOverview');
    if (!root) return;
    state.root = root;
    watchResize();
    var seq = ++state.seq;
    // Старый экран остаётся на месте, пока грузятся новые данные.
    if (state.data) root.classList.add('is-loading');
    else root.innerHTML = '<p class="adm-empty">Загрузка…</p>';
    try {
      var d = await window.moderatorApi('/admin.php?action=overview&days=' + state.days);
      if (seq !== state.seq) return;
      state.data = d;
      render(d);
    } catch (err) {
      if (seq !== state.seq) return;
      state.data = null;
      root.classList.remove('is-loading');
      root.innerHTML = window.adminDeniedHtml(err.message || 'Не удалось загрузить обзор');
    }
  }

  window.adminOverviewLoad = load;
})();
