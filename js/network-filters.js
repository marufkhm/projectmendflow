/* S6-M4: фильтры людей в разделе «Сеть» по организации, городу и специальности.
   Значения приходят из /network.php (facets), выбор передаётся обратно через window.MF_NETWORK_FILTERS. */
(function () {
  var FIELDS = [
    { key: 'organization', label: 'Вуз или организация' },
    { key: 'city', label: 'Город' },
    { key: 'specialty', label: 'Специальность' },
  ];
  window.MF_NETWORK_FILTERS = window.MF_NETWORK_FILTERS || {};

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function label(field, value) {
    if (field === 'specialty' && typeof window.getSpecialtyLabel === 'function') {
      return window.getSpecialtyLabel(value) || value;
    }
    return value;
  }

  function mountPoint() {
    var row = document.querySelector('#connectView .network-chip-row');
    if (!row) return null;
    var box = document.getElementById('netPeopleFilters');
    if (!box) {
      box = document.createElement('div');
      box.id = 'netPeopleFilters';
      box.className = 'net-people-filters';
      row.insertAdjacentElement('afterend', box);
    }
    return box;
  }

  function render(facets) {
    var box = mountPoint();
    if (!box || !facets) return;
    var active = window.MF_NETWORK_FILTERS;
    var html = FIELDS.filter(function (f) { return Array.isArray(facets[f.key]); }).map(function (f) {
      var opts = facets[f.key].map(function (o) {
        var v = String(o.value);
        return '<option value="' + esc(v) + '"' + (active[f.key] === v ? ' selected' : '') + '>' + esc(label(f.key, v)) + ' (' + o.count + ')</option>';
      }).join('');
      return '<label class="net-people-filter"><span>' + esc(f.label) + '</span><select data-net-filter="' + f.key + '"><option value="">Все</option>' + opts + '</select></label>';
    }).join('');
    var any = Object.keys(active).some(function (k) { return active[k]; });
    box.innerHTML = html + (any ? '<button type="button" class="net-people-reset" data-net-filter-reset>Сбросить</button>' : '');
  }

  function apply() {
    if (typeof window.loadNetworkData === 'function') window.loadNetworkData(true);
  }

  document.addEventListener('mf:network-data', function (e) {
    render(e.detail && e.detail.facets);
  });
  // Данные могли загрузиться раньше этого файла: тогда берём последний ответ.
  if (window.MF_NETWORK_LAST) render(window.MF_NETWORK_LAST.facets);
  document.addEventListener('change', function (e) {
    var sel = e.target.closest && e.target.closest('[data-net-filter]');
    if (!sel) return;
    if (sel.value) window.MF_NETWORK_FILTERS[sel.dataset.netFilter] = sel.value;
    else delete window.MF_NETWORK_FILTERS[sel.dataset.netFilter];
    apply();
  });
  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('[data-net-filter-reset]')) return;
    window.MF_NETWORK_FILTERS = {};
    apply();
  });
})();
