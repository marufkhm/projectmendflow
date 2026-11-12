/* Sprint 6, S6-D5: карточка профиля при наведении на имя автора в ленте и на участника события.
   Профиль запрашивается без view=1, поэтому наведение не считается заходом на профиль.
   На сенсорных экранах карточка не показывается. */
(function () {
  if (window.matchMedia && !window.matchMedia('(hover: hover)').matches) return;
  var SELECTOR = '.post-author-name[data-post-user-id], [data-hover-user]';
  var cache = {};
  var card = null, showTimer = null, hideTimer = null, currentId = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function mutualWord(n) {
    return (n % 10 === 1 && n % 100 !== 11) ? 'общий друг' : ([2, 3, 4].indexOf(n % 10) >= 0 && [12, 13, 14].indexOf(n % 100) < 0) ? 'общих друга' : 'общих друзей';
  }
  function userIdOf(el) {
    return el.dataset.postUserId || el.dataset.hoverUser || '';
  }

  function ensureCard() {
    if (card) return card;
    card = document.createElement('div');
    card.className = 'mf-hover-card';
    card.setAttribute('role', 'dialog');
    card.hidden = true;
    card.addEventListener('mouseenter', function () { clearTimeout(hideTimer); });
    card.addEventListener('mouseleave', scheduleHide);
    document.body.appendChild(card);
    return card;
  }

  function html(pd) {
    var u = pd.user || {};
    var name = [u.first_name, u.last_name].filter(Boolean).join(' ') || 'Участник';
    var spec = u.specialty && typeof window.getSpecialtyLabel === 'function' ? window.getSpecialtyLabel(u.specialty) : (u.specialty || '');
    var sub = [spec, u.organization].filter(Boolean).join(' · ');
    var mutual = +((pd.stats && pd.stats.mutual) || 0);
    var av = u.avatar ? '<img src="' + esc(u.avatar) + '" alt="">' : esc(name.charAt(0).toUpperCase());
    var status = pd.friendship_status || 'none';
    var action = pd.is_me ? ''
      : status === 'friends' ? '<span class="mf-hover-note">В вашей сети</span>'
      : status === 'pending_sent' ? '<span class="mf-hover-note">Заявка отправлена</span>'
      : status === 'pending_received' ? '<span class="mf-hover-note">Хочет добавить вас в сеть</span>'
      : '<button type="button" class="primary-button mf-hover-add" data-hover-add="' + esc(String(u.id)) + '">Добавить в сеть</button>';
    return '<div class="mf-hover-head"><span class="mf-hover-av">' + av + '</span><div><strong>' + esc(name) + '</strong>'
      + (sub ? '<span class="mf-hover-sub">' + esc(sub) + '</span>' : '') + '</div></div>'
      + (mutual ? '<p class="mf-hover-mutual">' + mutual + ' ' + mutualWord(mutual) + '</p>' : '')
      + '<div class="mf-hover-actions">' + action + '<button type="button" class="ghost-button" data-hover-open="' + esc(String(u.id)) + '">Профиль</button></div>';
  }

  function place(anchor) {
    var r = anchor.getBoundingClientRect();
    var c = ensureCard();
    var top = r.bottom + 8 + window.scrollY;
    var left = Math.min(r.left + window.scrollX, window.scrollX + document.documentElement.clientWidth - c.offsetWidth - 12);
    c.style.top = top + 'px';
    c.style.left = Math.max(12, left) + 'px';
  }

  async function show(anchor) {
    var id = userIdOf(anchor);
    if (!id || (window.currentUser && String(window.currentUser.id) === String(id))) return;
    currentId = id;
    try {
      if (!cache[id]) cache[id] = await window.api('/profile.php?user_id=' + encodeURIComponent(id));
    } catch (e) {
      return;
    }
    if (currentId !== id || !cache[id] || !cache[id].user) return;
    var c = ensureCard();
    c.innerHTML = html(cache[id]);
    c.hidden = false;
    place(anchor);
  }

  function scheduleHide() {
    clearTimeout(showTimer);
    hideTimer = setTimeout(function () {
      currentId = null;
      if (card) card.hidden = true;
    }, 200);
  }

  document.addEventListener('mouseover', function (e) {
    var el = e.target.closest && e.target.closest(SELECTOR);
    if (!el || (e.relatedTarget && el.contains(e.relatedTarget))) return;
    clearTimeout(hideTimer);
    clearTimeout(showTimer);
    showTimer = setTimeout(function () { show(el); }, 400);
  });
  document.addEventListener('mouseout', function (e) {
    var el = e.target.closest && e.target.closest(SELECTOR);
    if (!el || (e.relatedTarget && el.contains(e.relatedTarget))) return;
    scheduleHide();
  });
  document.addEventListener('scroll', function () { if (card && !card.hidden) { card.hidden = true; currentId = null; } }, true);

  document.addEventListener('click', async function (e) {
    var add = e.target.closest && e.target.closest('[data-hover-add]');
    var open = e.target.closest && e.target.closest('[data-hover-open]');
    if (add) {
      add.disabled = true;
      try {
        await window.api('/friends.php', { method: 'POST', body: JSON.stringify({ action: 'send', to_id: +add.dataset.hoverAdd }) });
        add.outerHTML = '<span class="mf-hover-note">Заявка отправлена</span>';
        if (cache[add.dataset.hoverAdd]) cache[add.dataset.hoverAdd].friendship_status = 'pending_sent';
      } catch (err) {
        add.disabled = false;
        window.mfToast && window.mfToast(err.message || 'Не удалось отправить заявку', 'error');
      }
    } else if (open) {
      if (card) card.hidden = true;
      if (typeof window.openUserProfile === 'function') window.openUserProfile({ type: 'people', db_id: open.dataset.hoverOpen });
    }
  });
})();
