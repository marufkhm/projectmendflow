/* S6-A5: кнопка «?» помощника на всех страницах. Открывает «Помощь» со статьями текущего раздела. */
(function () {
  var LABELS = {
    workspaceView: 'Лента', connectView: 'Сеть', chatsView: 'Чаты', projectsView: 'Проекты',
    internshipsView: 'Карьера', eventsView: 'События', ideasView: 'Идеи', coursesView: 'Курсы',
    growthView: 'Развитие', prepView: 'Подготовка', profileView: 'Профиль',
    clientProfileView: 'Профиль', publicProfileView: 'Профиль пользователя',
  };

  function activeView() {
    var v = document.querySelector('.app-view.app-view-active');
    return v ? v.id : '';
  }

  function update(btn) {
    var hidden = document.body.classList.contains('mf-auth-open') || activeView() === 'helpView';
    btn.hidden = hidden;
    // Нижняя панель на узких экранах: кнопка поднимается над ней, а не перекрывает пункты меню.
    var nav = document.querySelector('.mobile-bottom-nav');
    var navTop = nav && nav.offsetParent !== null ? nav.getBoundingClientRect().top : 0;
    btn.style.bottom = navTop > 0 ? (window.innerHeight - navTop + 12) + 'px' : '';
  }

  function init() {
    if (document.getElementById('mfHelpFab')) return;
    var btn = document.createElement('button');
    btn.id = 'mfHelpFab';
    btn.type = 'button';
    btn.className = 'mf-help-fab';
    btn.setAttribute('aria-label', 'Помощь по этому разделу');
    btn.title = 'Помощь по этому разделу';
    btn.textContent = '?';
    btn.addEventListener('click', function () {
      var section = activeView();
      if (typeof window.showView === 'function') window.showView('helpView');
      if (typeof window.helpOpenForSection === 'function') window.helpOpenForSection(section, LABELS[section] || '');
    });
    document.body.appendChild(btn);
    update(btn);
    new MutationObserver(function () { update(btn); }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', function () { update(btn); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
