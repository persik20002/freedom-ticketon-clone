(function () {
  'use strict';
  var countdowns = document.querySelectorAll('[data-countdown]');

  function tick() {
    var now = Date.now();
    countdowns.forEach(function (el) {
      var target = new Date(el.dataset.countdown).getTime();
      if (isNaN(target)) return;
      var diff = Math.max(0, target - now);
      var h = Math.floor(diff / 3600000); diff -= h * 3600000;
      var m = Math.floor(diff / 60000); diff -= m * 60000;
      var s = Math.floor(diff / 1000);
      el.textContent = (h > 0 ? h + ' ' + (el.dataset.hoursLabel || 'ч') + ' ' : '') + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    });
  }
  if (countdowns.length) { tick(); setInterval(tick, 1000); }

  document.addEventListener('click', async function (event) {
    var btn = event.target.closest('[data-copy]');
    if (!btn) return;
    var text = btn.dataset.copy || '';
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (err) { /* ignore */ }
      ta.remove();
    }
    var old = btn.textContent;
    btn.textContent = '✓';
    btn.classList.add('copied');
    setTimeout(function () { btn.textContent = old; btn.classList.remove('copied'); }, 1500);
  });

  var main = document.querySelector('[data-order-token]');
  var token = main ? main.dataset.orderToken : null;
  var lastStatus = main ? main.dataset.orderStatus : null;
  if (token) {
    setInterval(async function () {
      try {
        var res = await fetch('/api/orders/' + encodeURIComponent(token) + '/status', { headers: { accept: 'application/json' } });
        if (!res.ok) return;
        var data = await res.json();
        if (data.status !== lastStatus) {
          if (data.status === 'confirmed' || data.status === 'expired' || data.status === 'rejected' || data.status === 'awaiting_review') {
            location.reload();
          }
          lastStatus = data.status;
        }
      } catch (e) { /* ignore transient errors */ }
    }, 8000);
  }

  var croco = document.getElementById('crocopay-link');
  if (croco) setTimeout(function () { location.href = croco.href; }, 1500);
})();
