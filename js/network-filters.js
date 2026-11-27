/* S6-M4: фильтры людей в разделе «Сеть».
   Основные: вуз или организация, город, специальность. Под кнопкой «Ещё фильтры»: интерес, страна,
   образование, активность, «есть общие друзья». Отдельно — сортировка.
   Варианты и их количество приходят из /network.php (facets) с учётом остальных выбранных фильтров.
   Выбор передаётся в app.js через window.MF_NETWORK_FILTERS и сохраняется до конца сессии браузера. */
(function () {
  var MAIN = [
    { key: 'organization', label: 'Вуз или организация' },
    { key: 'city', label: 'Город' },
    { key: 'specialty', label: 'Специальность' },
  ];
  var MORE = [
    { key: 'interest', label: 'Интерес' },
    { key: 'country', label: 'Страна' },
    { key: 'education', label: 'Образование' },
  ];
  var ACTIVE_LABELS = { '7': 'Были на сайте за неделю', '30': 'Были на сайте за месяц' };
  var SORTS = [
    { value: 'new', label: 'Сначала новые' },
    { value: 'active', label: 'Недавно были на сайте' },
    { value: 'mutual', label: 'Больше общих друзей' },
    { value: 'name', label: 'По имени' },
  ];
  var STORE = 'mf_network_filters';
  var state = { moreOpen: false, last: null };

  function load() {
    try { return JSON.parse(sessionStorage.getItem(STORE) || '{}') || {}; } catch (e) { return {}; }
  }
  function save() {
    try { sessionStorage.setItem(STORE, JSON.stringify(window.MF_NETWORK_FILTERS)); } catch (e) {}
  }
  window.MF_NETWORK_FILTERS = window.MF_NETWORK_FILTERS || load();

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function peopleWord(n) {
    return (n % 10 === 1 && n % 100 !== 11) ? 'человек' : ([2, 3, 4].indexOf(n % 10) >= 0 && [12, 13, 14].indexOf(n % 100) < 0) ? 'человека' : 'человек';
  }

  /* Подписи для кодов из профиля: страны, интересы и образование хранятся кодами. */
  var labelMaps = null;
  function mapFromOptions(html) {
    var m = {};
    if (!html) return m;
    var box = document.createElement('select');
    box.innerHTML = html;
    Array.prototype.forEach.call(box.options, function (o) { if (o.value) m[o.value] = o.text; });
    return m;
  }
  function maps() {
    if (labelMaps) return labelMaps;
    var edu = document.getElementById('profileEducation');
    labelMaps = {
      country: mapFromOptions(typeof window.mfCountryOptionsHtml === 'function' ? window.mfCountryOptionsHtml() : ''),
      interest: mapFromOptions(typeof window.mfInterestOptionsHtml === 'function' ? window.mfInterestOptionsHtml() : ''),
      education: edu ? mapFromOptions(edu.innerHTML) : {},
    };
    return labelMaps;
  }
  function label(field, value) {
    if (field === 'specialty' && typeof window.getSpecialtyLabel === 'function') return window.getSpecialtyLabel(value) || value;
    var m = maps()[field];
    if (m && m[value]) return m[value];
    // Страна хранится как «флаг|название»: если списка стран нет, показываем без разделителя.
    return String(value).replace('|', ' ');
  }

  function mountPoint() {
    var row = document.querySelector('#connectView .network-chip-row');
    if (!row) return null;
    var box = document.getElementById('netPeopleFilters');
    if (!box) {
      box = document.createElement('div');
      box.id = 'netPeopleFilters';
      box.className = 'net-people-panel';
      row.insertAdjacentElement('afterend', box);
    }
    return box;
  }

  function selectHtml(f, options) {
    var active = window.MF_NETWORK_FILTERS;
    var opts = (options || []).map(function (o) {
      var v = String(o.value);
      return '<option value="' + esc(v) + '"' + (String(active[f.key] || '') === v ? ' selected' : '') + (o.count === 0 && String(active[f.key] || '') !== v ? ' disabled' : '') + '>'
        + esc(label(f.key, v)) + ' (' + o.count + ')</option>';
    }).join('');
    return '<label class="net-people-filter' + (active[f.key] ? ' is-set' : '') + '"><span>' + esc(f.label) + '</span>'
      + '<select data-net-filter="' + f.key + '"><option value="">Все</option>' + opts + '</select></label>';
  }

  function chipsHtml(facets) {
    var active = window.MF_NETWORK_FILTERS;
    var chips = [];
    var all = MAIN.concat(MORE);
    all.forEach(function (f) {
      if (active[f.key]) chips.push({ key: f.key, text: f.label + ': ' + label(f.key, active[f.key]) });
    });
    if (active.active) chips.push({ key: 'active', text: ACTIVE_LABELS[String(active.active)] || 'Активность' });
    if (active.mutual) chips.push({ key: 'mutual', text: 'Есть общие друзья' });
    if (!chips.length) return '';
    return '<div class="net-filter-chips" aria-label="Выбранные фильтры">' + chips.map(function (c) {
      return '<button type="button" class="net-filter-chip" data-net-chip-remove="' + c.key + '" aria-label="Убрать фильтр ' + esc(c.text) + '">' + esc(c.text) + '<span aria-hidden="true">×</span></button>';
    }).join('') + '<button type="button" class="net-people-reset" data-net-filter-reset>Сбросить всё</button></div>';
  }

  function render(data) {
    var box = mountPoint();
    if (!box || !data || !data.facets) return;
    state.last = data;
    var facets = data.facets;
    var active = window.MF_NETWORK_FILTERS;
    var moreCount = MORE.filter(function (f) { return active[f.key]; }).length + (active.active ? 1 : 0) + (active.mutual ? 1 : 0);
    var main = MAIN.filter(function (f) { return Array.isArray(facets[f.key]); }).map(function (f) { return selectHtml(f, facets[f.key]); }).join('');
    var sort = '<label class="net-people-filter net-people-sort' + (active.sort && active.sort !== 'new' ? ' is-set' : '') + '"><span>Порядок</span><select data-net-filter="sort">'
      + SORTS.map(function (o) { return '<option value="' + o.value + '"' + ((active.sort || 'new') === o.value ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('') + '</select></label>';
    var moreSelects = MORE.filter(function (f) { return Array.isArray(facets[f.key]) && facets[f.key].length; }).map(function (f) { return selectHtml(f, facets[f.key]); }).join('');
    var activity = Array.isArray(facets.active)
      ? '<label class="net-people-filter' + (active.active ? ' is-set' : '') + '"><span>Активность</span><select data-net-filter="active"><option value="">Любая</option>'
        + facets.active.map(function (o) { return '<option value="' + esc(o.value) + '"' + (String(active.active || '') === o.value ? ' selected' : '') + '>' + esc(ACTIVE_LABELS[o.value] || o.value) + ' (' + o.count + ')</option>'; }).join('') + '</select></label>'
      : '';
    var mutual = '<button type="button" class="net-toggle' + (active.mutual ? ' is-on' : '') + '" data-net-toggle="mutual" aria-pressed="' + (active.mutual ? 'true' : 'false') + '">Есть общие друзья <span class="net-toggle-count">' + (facets.mutual || 0) + '</span></button>';
    var total = typeof data.people_total === 'number' ? data.people_total : (data.people || []).length;
    var shown = (data.people || []).length;
    var summary = '<p class="net-filter-summary" aria-live="polite">Найдено ' + total + ' ' + peopleWord(total)
      + (total > shown ? ' · показаны первые ' + shown : '') + '</p>';

    box.innerHTML = '<div class="net-people-filters">' + main + sort
      + '<button type="button" class="net-more-btn' + (state.moreOpen ? ' is-open' : '') + '" data-net-more aria-expanded="' + state.moreOpen + '">Ещё фильтры' + (moreCount ? ' <span class="net-toggle-count">' + moreCount + '</span>' : '') + '</button></div>'
      + '<div class="net-people-filters net-people-more"' + (state.moreOpen ? '' : ' hidden') + '>' + moreSelects + activity + '<div class="net-toggle-wrap">' + mutual + '</div></div>'
      + chipsHtml(facets) + summary;
    syncVisibility();
  }

  /* Фильтры относятся к людям: на вкладках «Университеты» и «Компании» они скрыты. */
  function syncVisibility() {
    var box = document.getElementById('netPeopleFilters');
    if (!box) return;
    var tab = document.querySelector('#connectView .network-chip.is-active');
    var t = tab ? tab.dataset.networkFilter : 'all';
    box.hidden = t === 'universities' || t === 'companies';
  }

  function apply() {
    save();
    if (typeof window.loadNetworkData === 'function') window.loadNetworkData(true);
  }
  function setFilter(key, value) {
    if (value) window.MF_NETWORK_FILTERS[key] = value;
    else delete window.MF_NETWORK_FILTERS[key];
    if (key === 'sort' && value === 'new') delete window.MF_NETWORK_FILTERS.sort;
    apply();
  }

  document.addEventListener('mf:network-data', function (e) { render(e.detail); });
  if (window.MF_NETWORK_LAST) render(window.MF_NETWORK_LAST);

  document.addEventListener('change', function (e) {
    var sel = e.target.closest && e.target.closest('#netPeopleFilters [data-net-filter]');
    if (sel) setFilter(sel.dataset.netFilter, sel.value);
  });
  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    if (e.target.closest('[data-network-filter]')) { setTimeout(syncVisibility, 0); return; }
    var more = e.target.closest('#netPeopleFilters [data-net-more]');
    if (more) { state.moreOpen = !state.moreOpen; if (state.last) render(state.last); return; }
    var toggle = e.target.closest('#netPeopleFilters [data-net-toggle]');
    if (toggle) { setFilter(toggle.dataset.netToggle, window.MF_NETWORK_FILTERS[toggle.dataset.netToggle] ? '' : 1); return; }
    var chip = e.target.closest('#netPeopleFilters [data-net-chip-remove]');
    if (chip) { setFilter(chip.dataset.netChipRemove, ''); return; }
    if (e.target.closest('#netPeopleFilters [data-net-filter-reset]')) {
      window.MF_NETWORK_FILTERS = {};
      apply();
    }
  });
})();
