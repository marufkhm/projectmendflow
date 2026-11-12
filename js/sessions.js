/* S6-A2: активные сессии на странице настроек профиля. */
(function () {
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function fmt(d) {
    var x = d ? new Date(d) : null;
    return x && !isNaN(x) ? x.toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
  }
  function call(action, extra) {
    return window.api('/session.php', { method: 'POST', body: JSON.stringify(Object.assign({ action: action }, extra || {})) });
  }

  function boxes() {
    var card = document.getElementById('profileSessionsCard');
    return card ? [card] : [];
  }

  function render(list) {
    var others = list.filter(function (s) { return !s.is_current; }).length;
    var rows = list.map(function (s) {
      return '<li class="mf-session">'
        + '<div><strong>' + esc(s.device) + '</strong>' + (s.is_current ? ' <span class="mf-session-current">это устройство</span>' : '')
        + '<span class="mf-session-meta">Вход: ' + esc(fmt(s.created_at)) + ' · IP ' + esc(s.ip) + '</span></div>'
        + (s.is_current ? '' : '<button type="button" class="ghost-button" data-session-revoke="' + s.id + '">Завершить</button>')
        + '</li>';
    }).join('');
    boxes().forEach(function (box) {
      box.innerHTML = '<div class="upf-security-head"><h3 class="upf-card-title">Активные сессии</h3>'
        + '<p class="upf-security-sub">Устройства, на которых открыт ваш аккаунт. Если какое-то вам незнакомо, завершите его и смените пароль.</p></div>'
        + '<ul class="mf-session-list">' + rows + '</ul>'
        + (others ? '<button type="button" class="ghost-button" data-session-revoke-others>Выйти на всех остальных устройствах</button>' : '');
    });
  }

  async function load() {
    if (!window.currentToken && !localStorage.getItem('mendflow_token')) return;
    try {
      var d = await call('list');
      render(d.sessions || []);
    } catch (e) {
      boxes().forEach(function (box) { box.innerHTML = '<p class="mf-session-meta">Не удалось загрузить сессии.</p>'; });
    }
  }

  document.addEventListener('click', async function (e) {
    var one = e.target.closest && e.target.closest('[data-session-revoke]');
    var all = e.target.closest && e.target.closest('[data-session-revoke-others]');
    if (!one && !all) return;
    (one || all).disabled = true;
    try {
      if (one) await call('revoke', { id: +one.dataset.sessionRevoke });
      else await call('revoke_others');
      window.mfToast && window.mfToast(one ? 'Сессия завершена' : 'Вы вышли на всех остальных устройствах', 'success');
    } catch (err) {
      window.mfToast && window.mfToast(err.message || 'Не удалось завершить сессию', 'error');
    }
    load();
  });

  // Список обновляется каждый раз, когда открывается страница настроек профиля.
  function watchProfileView() {
    var view = document.getElementById('profileView');
    if (!view) return;
    var wasActive = false;
    new MutationObserver(function () {
      var active = view.classList.contains('app-view-active');
      if (active && !wasActive) load();
      wasActive = active;
    }).observe(view, { attributes: true, attributeFilter: ['class'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchProfileView);
  else watchProfileView();

  window.mfOpenSecuritySettings = function () {
    if (typeof window.showView === 'function') window.showView('profileView');
    load().then(function () {
      var card = document.getElementById('profileSessionsCard');
      if (card) card.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  };
})();
