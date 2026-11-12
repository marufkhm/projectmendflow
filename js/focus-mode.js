/* Sprint 6, S6-D6: режим «Фокус» в «Развитии», «Подготовке» и «Курсах».
   Боковое меню сворачивается в узкую полоску с иконками. Выбор сохраняется в браузере. */
(function () {
  var VIEWS = ['growthView', 'prepView', 'courseDetailView'];
  var KEY = 'mf_focus_mode';

  function stored() {
    try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; }
  }
  function save(on) {
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) {}
  }
  function activeView() {
    var v = document.querySelector('.app-view.app-view-active');
    return v ? v.id : '';
  }

  var btn = null;
  function ensureButton() {
    if (btn) return btn;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mf-focus-toggle';
    btn.addEventListener('click', function () {
      var on = !document.body.classList.contains('mf-focus-mode');
      save(on);
      apply();
    });
    document.body.appendChild(btn);
    return btn;
  }

  function apply() {
    var inLearning = VIEWS.indexOf(activeView()) >= 0 && !document.body.classList.contains('mf-auth-open');
    var on = inLearning && stored();
    document.body.classList.toggle('mf-focus-mode', on);
    var b = ensureButton();
    b.hidden = !inLearning;
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.textContent = on ? 'Выйти из фокуса' : 'Режим «Фокус»';
  }

  function init() {
    apply();
    new MutationObserver(apply).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
