(function () {
  'use strict';
  var map = document.querySelector('.seat-map');
  if (!map) return;
  var form = document.getElementById('seat-form');
  var input = document.getElementById('seats-input');
  var button = document.getElementById('seat-checkout-btn');
  var countEl = document.getElementById('selected-count');
  var totalEl = document.getElementById('selected-total');
  var seatsEl = document.getElementById('selected-seats');
  var hintEl = document.getElementById('seat-hint');
  var originalHint = hintEl ? hintEl.textContent : '';
  var fee = Number(map.dataset.fee || 0);
  var eventId = map.dataset.eventId;
  var locale = map.dataset.locale || 'ru';
  var maxSeats = 10;
  var rowLabel = map.dataset.rowLabel || 'Ряд';
  var seatLabel = map.dataset.seatLabel || 'место';
  var selected = new Map();

  function formatPrice(value) {
    return new Intl.NumberFormat('ru-RU').format(Number(value) || 0) + ' ₸';
  }

  function update() {
    var keys = Array.from(selected.keys());
    input.value = keys.join(',');
    var total = 0;
    selected.forEach(function (seat) { total += Number(seat.price || 0); });
    total += fee * selected.size;
    countEl.textContent = String(selected.size);
    totalEl.textContent = formatPrice(total);
    seatsEl.textContent = selected.size
      ? '· ' + Array.from(selected.values()).map(function (s) { return (s.sector ? s.sector + ', ' : '') + rowLabel + ' ' + s.row + ', ' + seatLabel + ' ' + s.seat; }).join(', ')
      : '';
    button.disabled = selected.size === 0;
    map.querySelectorAll('.seat').forEach(function (b) {
      b.classList.toggle('seat-selected', selected.has(b.dataset.key));
    });
  }

  map.addEventListener('click', function (event) {
    var b = event.target.closest('.seat');
    if (!b || b.disabled || b.dataset.status !== 'free') return;
    var key = b.dataset.key;
    if (selected.has(key)) {
      selected.delete(key);
    } else {
      if (selected.size >= maxSeats) {
        if (hintEl) {
          hintEl.textContent = map.dataset.maxText || 'Можно выбрать не более 10 мест за один заказ';
          hintEl.style.color = '#164734';
          setTimeout(function () { hintEl.textContent = originalHint; hintEl.style.color = ''; }, 2500);
        }
        return;
      }
      selected.set(key, { price: b.dataset.price, row: b.dataset.row, seat: b.dataset.seat, sector: b.dataset.sector || '' });
    }
    update();
  });

  button.addEventListener('click', function () {
    if (selected.size > 0) form.submit();
  });

  async function refresh() {
    try {
      var res = await fetch('/api/events/' + eventId + '/seats?locale=' + encodeURIComponent(locale), {
        headers: { accept: 'application/json' },
      });
      if (!res.ok) return;
      var data = await res.json();
      var byKey = new Map(data.seats.map(function (s) { return [s.seat_key, s]; }));
      map.querySelectorAll('.seat').forEach(function (b) {
        var s = byKey.get(b.dataset.key);
        if (!s) return;
        b.dataset.status = s.status;
        b.disabled = s.status !== 'free';
        b.classList.toggle('seat-unavailable', s.status !== 'free');
        if (s.status !== 'free' && selected.has(b.dataset.key)) selected.delete(b.dataset.key);
      });
      update();
    } catch (e) { /* ignore transient errors */ }
  }

  setInterval(refresh, 20000);
  update();
})();
