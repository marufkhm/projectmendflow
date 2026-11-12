/* Sprint 6, S6-D7: опросы в ленте.
   Пост рендерит пустой блок [data-poll-slot]; этот файл находит такие блоки, загружает опросы пачкой и рисует их.
   В форме нового поста добавляет переключатель «Опрос» и поля вариантов. */
(function () {
  var MIN = 2, MAX = 6;
  var cache = {};
  var pending = {};
  var timer = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function word(n) {
    return (n % 10 === 1 && n % 100 !== 11) ? 'голос' : ([2, 3, 4].indexOf(n % 10) >= 0 && [12, 13, 14].indexOf(n % 100) < 0) ? 'голоса' : 'голосов';
  }

  function pollHtml(poll) {
    var voted = poll.my_vote != null;
    var showResults = poll.total != null;
    var rows = poll.options.map(function (o) {
      if (showResults) {
        var mine = poll.my_vote === o.id;
        return '<div class="mf-poll-result' + (mine ? ' is-mine' : '') + '">'
          + '<span class="mf-poll-bar" style="width:' + (o.percent || 0) + '%"></span>'
          + '<span class="mf-poll-text">' + esc(o.text) + (mine ? ' ✓' : '') + '</span>'
          + '<span class="mf-poll-pct">' + (o.percent || 0) + '%</span></div>';
      }
      return '<button type="button" class="mf-poll-option" data-poll-vote="' + poll.id + ':' + o.id + '">' + esc(o.text) + '</button>';
    }).join('');
    var foot = showResults ? poll.total + ' ' + word(poll.total) + (voted ? '' : ' · вы автор опроса') : 'Проголосуйте, чтобы увидеть результаты';
    return '<div class="mf-poll" role="group" aria-label="Опрос">' + rows + '<p class="mf-poll-foot">' + esc(foot) + '</p></div>';
  }

  function paint(postId) {
    var poll = cache[postId];
    document.querySelectorAll('[data-poll-slot="' + postId + '"]').forEach(function (slot) {
      slot.innerHTML = poll ? pollHtml(poll) : '';
    });
  }

  function flush() {
    timer = null;
    var ids = Object.keys(pending);
    pending = {};
    if (!ids.length || typeof window.api !== 'function') return;
    window.api('/polls.php?post_ids=' + ids.join(',')).then(function (d) {
      var polls = (d && d.polls) || {};
      ids.forEach(function (id) {
        cache[id] = polls[id] || null;
        paint(id);
      });
    }).catch(function () {});
  }

  function scan(root) {
    (root.querySelectorAll ? root.querySelectorAll('[data-poll-slot]') : []).forEach(function (slot) {
      var id = slot.dataset.pollSlot;
      if (!id || slot.dataset.pollSeen) return;
      slot.dataset.pollSeen = '1';
      if (id in cache) { paint(id); return; }
      pending[id] = true;
    });
    if (Object.keys(pending).length && !timer) timer = setTimeout(flush, 80);
  }

  new MutationObserver(function (muts) {
    muts.forEach(function (m) {
      m.addedNodes.forEach(function (n) { if (n.nodeType === 1) scan(n); });
    });
  }).observe(document.documentElement, { childList: true, subtree: true });

  document.addEventListener('click', async function (e) {
    var btn = e.target.closest && e.target.closest('[data-poll-vote]');
    if (!btn) return;
    var parts = btn.dataset.pollVote.split(':');
    var slot = btn.closest('[data-poll-slot]');
    btn.closest('.mf-poll').querySelectorAll('button').forEach(function (b) { b.disabled = true; });
    try {
      await window.api('/polls.php', { method: 'POST', body: JSON.stringify({ action: 'vote', poll_id: +parts[0], option_id: +parts[1] }) });
    } catch (err) {
      window.mfToast && window.mfToast(err.message || 'Не удалось проголосовать', 'error');
    }
    if (slot) {
      delete cache[slot.dataset.pollSlot];
      pending[slot.dataset.pollSlot] = true;
      flush();
    }
  });

  /* ── Форма нового поста ── */
  function optionRow(i) {
    return '<div class="mf-poll-draft-row"><input class="auth-input mf-poll-draft-input" type="text" maxlength="80" placeholder="Вариант ' + (i + 1) + '"></div>';
  }

  function mountComposer() {
    var form = document.getElementById('modalPostForm');
    if (!form || document.getElementById('mfPollDraft')) return;
    var actions = form.querySelector('.compose-modal-submit');
    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'ghost-button mf-poll-toggle';
    toggle.id = 'mfPollToggle';
    toggle.textContent = 'Опрос';
    var box = document.createElement('div');
    box.id = 'mfPollDraft';
    box.className = 'mf-poll-draft';
    box.hidden = true;
    box.innerHTML = '<p class="mf-poll-draft-hint">Текст поста станет вопросом. Варианты: от 2 до 6.</p>'
      + '<div class="mf-poll-draft-list">' + optionRow(0) + optionRow(1) + '</div>'
      + '<button type="button" class="ghost-button mf-poll-add">+ Вариант</button>';
    if (actions && actions.parentNode) {
      actions.parentNode.insertBefore(toggle, actions);
      actions.parentNode.parentNode.insertBefore(box, actions.parentNode);
    } else {
      form.appendChild(toggle);
      form.appendChild(box);
    }
    toggle.addEventListener('click', function () {
      box.hidden = !box.hidden;
      toggle.classList.toggle('is-active', !box.hidden);
    });
    box.querySelector('.mf-poll-add').addEventListener('click', function () {
      var list = box.querySelector('.mf-poll-draft-list');
      if (list.children.length >= MAX) return;
      list.insertAdjacentHTML('beforeend', optionRow(list.children.length));
    });
  }

  /** null — опроса нет; массив — варианты; строка — ошибка заполнения. */
  window.mfPollDraft = function () {
    var box = document.getElementById('mfPollDraft');
    if (!box || box.hidden) return null;
    var opts = Array.prototype.map.call(box.querySelectorAll('.mf-poll-draft-input'), function (i) { return i.value.trim(); }).filter(Boolean);
    if (opts.length < MIN) return 'Добавьте минимум ' + MIN + ' варианта ответа';
    var seen = {};
    for (var i = 0; i < opts.length; i++) {
      var k = opts[i].toLowerCase();
      if (seen[k]) return 'Варианты не должны повторяться';
      seen[k] = true;
    }
    return opts;
  };
  window.mfPollCreate = function (postId, options) {
    return window.api('/polls.php', { method: 'POST', body: JSON.stringify({ action: 'create', post_id: postId, options: options }) });
  };
  window.mfPollReset = function () {
    var box = document.getElementById('mfPollDraft');
    if (!box) return;
    box.hidden = true;
    document.getElementById('mfPollToggle') && document.getElementById('mfPollToggle').classList.remove('is-active');
    box.querySelector('.mf-poll-draft-list').innerHTML = optionRow(0) + optionRow(1);
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountComposer);
  else mountComposer();
  scan(document);
})();
