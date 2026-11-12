/* Sprint 6, S6-D4: быстрые действия по ⌘K / Ctrl+K.
   Раньше сочетание только ставило курсор в поиск; теперь открывает список команд,
   а поиск по сайту остаётся последней строкой списка. */
(function () {
  var COMMANDS = [
    { label: 'Создать пост', hint: 'Лента', run: function () { go('workspaceView'); if (typeof window.openPostModal === 'function') window.openPostModal(); } },
    { label: 'Переключить тему', hint: 'Светлая или тёмная', run: function () { if (typeof window.toggleTheme === 'function') window.toggleTheme(); } },
    { label: 'Открыть мои отклики', hint: 'Карьера', run: function () { go('internshipsView'); if (typeof window.careerSwitchTab === 'function') window.careerSwitchTab('my_apps'); } },
    { label: 'Настройки профиля', hint: 'Профиль', run: function () { go('profileView'); } },
    { label: 'Лента', hint: 'Раздел', run: function () { go('workspaceView'); } },
    { label: 'Сеть', hint: 'Раздел', run: function () { go('connectView'); } },
    { label: 'Чаты', hint: 'Раздел', run: function () { go('chatsView'); } },
    { label: 'Проекты', hint: 'Раздел', run: function () { go('projectsView'); } },
    { label: 'Карьера', hint: 'Раздел', run: function () { go('internshipsView'); } },
    { label: 'События', hint: 'Раздел', run: function () { go('eventsView'); } },
    { label: 'Курсы', hint: 'Раздел', run: function () { go('coursesView'); } },
    { label: 'Развитие', hint: 'Раздел', run: function () { go('growthView'); } },
    { label: 'Подготовка', hint: 'Раздел', run: function () { go('prepView'); } },
    { label: 'Идеи', hint: 'Раздел', run: function () { go('ideasView'); } },
    { label: 'Помощь', hint: 'Раздел', run: function () { go('helpView'); } },
    { label: 'Мой профиль', hint: 'Раздел', run: function () { go('clientProfileView'); } },
  ];
  var root = null, input = null, list = null, items = [], active = 0;

  function go(view) { if (typeof window.showView === 'function') window.showView(view); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function searchCommand(q) {
    return {
      label: 'Найти «' + q + '»', hint: 'Поиск по сайту', run: function () {
        var s = document.getElementById('globalSearchInput') || document.querySelector('#globalSearchWrap input');
        if (!s) return;
        s.value = q;
        s.dispatchEvent(new Event('input', { bubbles: true }));
        s.focus();
      },
    };
  }

  function build() {
    if (root) return;
    root = document.createElement('div');
    root.className = 'mf-cmdk';
    root.hidden = true;
    root.innerHTML = '<div class="mf-cmdk-backdrop" data-cmdk-close></div>'
      + '<div class="mf-cmdk-dialog" role="dialog" aria-modal="true" aria-label="Быстрые действия">'
      + '<input class="mf-cmdk-input" type="text" placeholder="Команда или поиск…" aria-label="Команда или поиск" autocomplete="off">'
      + '<ul class="mf-cmdk-list" role="listbox"></ul>'
      + '<p class="mf-cmdk-foot">↑↓ выбрать · Enter выполнить · Esc закрыть</p></div>';
    document.body.appendChild(root);
    input = root.querySelector('.mf-cmdk-input');
    list = root.querySelector('.mf-cmdk-list');
    input.addEventListener('input', function () { active = 0; renderList(); });
    input.addEventListener('keydown', onKey);
    root.addEventListener('click', function (e) {
      if (e.target.closest('[data-cmdk-close]')) { close(); return; }
      var li = e.target.closest('[data-cmdk-i]');
      if (li) run(+li.dataset.cmdkI);
    });
  }

  function renderList() {
    var q = input.value.trim();
    var ql = q.toLowerCase();
    items = COMMANDS.filter(function (c) { return !ql || c.label.toLowerCase().indexOf(ql) >= 0 || c.hint.toLowerCase().indexOf(ql) >= 0; });
    if (q.length >= 2) items.push(searchCommand(q));
    if (active >= items.length) active = Math.max(0, items.length - 1);
    list.innerHTML = items.map(function (c, i) {
      return '<li role="option" class="mf-cmdk-item' + (i === active ? ' is-active' : '') + '" aria-selected="' + (i === active) + '" data-cmdk-i="' + i + '">'
        + '<span>' + esc(c.label) + '</span><small>' + esc(c.hint) + '</small></li>';
    }).join('') || '<li class="mf-cmdk-empty">Ничего не найдено</li>';
  }

  function onKey(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(items.length - 1, active + 1); renderList(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); renderList(); }
    else if (e.key === 'Enter') { e.preventDefault(); run(active); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  }

  function run(i) {
    var c = items[i];
    close();
    if (c) c.run();
  }
  function open() {
    if (document.body.classList.contains('mf-auth-open')) return;
    build();
    root.hidden = false;
    input.value = '';
    active = 0;
    renderList();
    input.focus();
  }
  function close() { if (root) root.hidden = true; }

  window.mfCommandPalette = { open: open, close: close, isOpen: function () { return !!root && !root.hidden; } };
})();
