/** Mendflow — модалки Terms / Privacy. */
  // Юридические документы (Terms / Privacy) — открытие и закрытие модалок
  (function () {
    function openLegal(kind) {
      var id = kind === 'privacy' ? 'privacyModal' : 'termsModal';
      var m = document.getElementById(id);
      if (m) m.classList.remove('is-hidden');
    }
    function closeLegal() {
      var t = document.getElementById('termsModal');
      var p = document.getElementById('privacyModal');
      if (t) t.classList.add('is-hidden');
      if (p) p.classList.add('is-hidden');
    }
    document.addEventListener('click', function (e) {
      var opener = e.target.closest('[data-legal]');
      if (opener) {
        e.preventDefault();
        openLegal(opener.getAttribute('data-legal'));
        return;
      }
      if (e.target.closest('[data-legal-close]')) {
        e.preventDefault();
        closeLegal();
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeLegal();
    });
  })();
