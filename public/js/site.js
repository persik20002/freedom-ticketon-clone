(function () {
  'use strict';
  // Smooth-close flash messages if any appear later.
  document.querySelectorAll('.alert').forEach(function (el) {
    if (el.dataset.autohide === '1') setTimeout(function () { el.style.display = 'none'; }, 6000);
  });
})();
