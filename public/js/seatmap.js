(function () {
  'use strict';
  var map = document.querySelector('.seat-map');
  if (!map) return;
  var modal = document.getElementById('seat-modal');
  var body = document.querySelector('.seat-modal-body');
  var openBtn = document.getElementById('open-seat-modal');
  var backBtn = document.getElementById('seat-modal-back');
  var form = document.getElementById('seat-form');
  var input = document.getElementById('seats-input');
  var buyBtn = document.getElementById('seat-checkout-btn');
  var sheet = document.getElementById('seat-sheet');
  var sheetTotal = document.getElementById('seat-sheet-total');
  var sheetBreakdown = document.getElementById('seat-sheet-breakdown');
  var sheetList = document.getElementById('seat-sheet-list');
  var sheetNote = document.getElementById('seat-sheet-note');
  var freedomBtn = document.getElementById('seat-sheet-freedom');
  var freedomTotal = document.getElementById('freedom-total');
  var selectedTotal = document.getElementById('selected-total');
  var fee = Number(map.dataset.fee || 0);
  var feeShort = map.dataset.feeShort || '';
  var eventId = map.dataset.eventId;
  var locale = map.dataset.locale || 'ru';
  var maxSeats = 10;
  var rowLabel = map.dataset.rowLabel || 'Ряд';
  var seatLabel = map.dataset.seatLabel || 'место';
  var selected = new Map();
  var catNames = {};
  var hideTimer = null;
  var noteTimer = null;
  var pollTimer = null;

  document.querySelectorAll('.legend-pill[data-cat]').forEach(function (el) {
    catNames[el.dataset.cat] = el.dataset.catName;
  });

  map.querySelectorAll('.seat').forEach(function (b) {
    b.setAttribute('tabindex', '0');
    b.setAttribute('role', 'button');
    b.setAttribute('aria-pressed', 'false');
    b.setAttribute(
      'aria-label',
      (b.dataset.sector ? b.dataset.sector + ', ' : '') +
        rowLabel + ' ' + b.dataset.row + ', ' + seatLabel + ' ' + b.dataset.seat +
        ', ' + formatPrice(b.dataset.price),
    );
  });
  window.addEventListener('resize', syncPadding);

  function formatPrice(value) {
    return new Intl.NumberFormat('ru-RU').format(Number(value) || 0) + ' ₸';
  }

  function showNote(text) {
    sheetNote.textContent = text;
    sheetNote.hidden = false;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(function () { sheetNote.hidden = true; }, 2600);
  }

  function syncPadding() {
    if (!body) return;
    var visible = !sheet.hidden && selected.size > 0;
    body.style.paddingBottom = visible ? sheet.offsetHeight + 28 + 'px' : '';
  }

  function renderSheet() {
    var items = Array.from(selected.values());
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
    if (!items.length) {
      sheet.classList.remove('is-open');
      buyBtn.disabled = true;
      sheetList.innerHTML = '';
      syncPadding();
      hideTimer = setTimeout(function () {
        if (!selected.size) sheet.hidden = true;
        syncPadding();
      }, 280);
      return;
    }
    sheet.hidden = false;
    requestAnimationFrame(function () { sheet.classList.add('is-open'); });
    var subtotal = 0;
    items.forEach(function (s) { subtotal += Number(s.price || 0); });
    var feeTotal = fee * items.length;
    var total = subtotal + feeTotal;
    sheetTotal.textContent = formatPrice(total);
    sheetBreakdown.textContent = formatPrice(subtotal) + ' билет + ' + formatPrice(feeTotal) + ' ' + feeShort;
    selectedTotal.textContent = formatPrice(total);
    freedomTotal.textContent = 'От ' + formatPrice(Math.round(total * 0.85));

    sheetList.innerHTML = '';
    items.forEach(function (s) {
      var row = document.createElement('div');
      row.className = 'seat-sheet-item';
      var left = document.createElement('div');
      var title = document.createElement('strong');
      title.textContent = (s.sector ? s.sector + ' · ' : '') + rowLabel + ' ' + s.row + ' · ' + seatLabel + ' ' + s.seat;
      var sub = document.createElement('small');
      sub.textContent = catNames[s.category] || '';
      left.appendChild(title);
      if (sub.textContent) left.appendChild(sub);
      var right = document.createElement('div');
      right.className = 'seat-sheet-item-right';
      var price = document.createElement('span');
      price.textContent = formatPrice(s.price);
      var rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'seat-sheet-remove';
      rm.dataset.key = s.key;
      rm.setAttribute('aria-label', 'Убрать');
      rm.textContent = '×';
      right.appendChild(price);
      right.appendChild(rm);
      row.appendChild(left);
      row.appendChild(right);
      sheetList.appendChild(row);
    });
    buyBtn.disabled = false;
    syncPadding();
  }

  function update() {
    input.value = Array.from(selected.keys()).join(',');
    map.querySelectorAll('.seat').forEach(function (b) {
      var on = selected.has(b.dataset.key);
      b.classList.toggle('seat-selected', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (b.dataset.status !== 'free') b.setAttribute('aria-disabled', 'true');
      else b.removeAttribute('aria-disabled');
    });
    renderSheet();
  }

  function startPolling() {
    stopPolling();
    refresh();
    pollTimer = setInterval(refresh, 15000);
  }

  function stopPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }

  function openModal() {
    modal.hidden = false;
    document.body.classList.add('modal-open');
    requestAnimationFrame(function () { modal.classList.add('is-open'); });
    startPolling();
    if (backBtn) backBtn.focus({ preventScroll: true });
  }

  function closeModal() {
    stopPolling();
    modal.classList.remove('is-open');
    document.body.classList.remove('modal-open');
    setTimeout(function () { modal.hidden = true; }, 220);
    if (openBtn) openBtn.focus({ preventScroll: true });
  }

  if (openBtn) openBtn.addEventListener('click', openModal);
  if (backBtn) backBtn.addEventListener('click', closeModal);
  if (freedomBtn) freedomBtn.addEventListener('click', function () { if (selected.size) form.submit(); });
  buyBtn.addEventListener('click', function () { if (selected.size) form.submit(); });

  map.addEventListener('click', function (event) {
    var b = event.target.closest('.seat');
    if (!b || b.dataset.status !== 'free') return;
    toggleSeat(b);
  });

  map.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
    var b = event.target.closest('.seat');
    if (!b || b.dataset.status !== 'free') return;
    event.preventDefault();
    toggleSeat(b);
  });

  function toggleSeat(b) {
    var key = b.dataset.key;
    if (selected.has(key)) {
      selected.delete(key);
    } else {
      if (selected.size >= maxSeats) {
        showNote(map.dataset.maxText || 'Можно выбрать не более 10 мест');
        return;
      }
      selected.set(key, {
        key: key,
        price: b.dataset.price,
        row: b.dataset.row,
        seat: b.dataset.seat,
        sector: b.dataset.sector || '',
        category: b.dataset.category || '',
      });
    }
    update();
  }

  // tab trap inside the dialog
  modal.addEventListener('keydown', function (event) {
    if (event.key !== 'Tab') return;
    var nodes = Array.from(modal.querySelectorAll('button, [tabindex="0"]')).filter(function (el) {
      return !el.disabled && el.offsetParent !== null;
    });
    if (!nodes.length) return;
    var first = nodes[0];
    var last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  sheetList.addEventListener('click', function (event) {
    var rm = event.target.closest('.seat-sheet-remove');
    if (!rm) return;
    selected.delete(rm.dataset.key);
    update();
  });

  async function refresh() {
    try {
      var res = await fetch('/api/events/' + eventId + '/seats?locale=' + encodeURIComponent(locale), {
        headers: { accept: 'application/json' },
      });
      if (!res.ok) return;
      var data = await res.json();
      var byKey = new Map(data.seats.map(function (s) { return [s.seat_key, s]; }));
      var dropped = false;
      map.querySelectorAll('.seat').forEach(function (b) {
        var s = byKey.get(b.dataset.key);
        if (!s) return;
        b.dataset.status = s.status;
        b.classList.toggle('seat-unavailable', s.status !== 'free');
        if (s.status !== 'free' && selected.has(b.dataset.key)) {
          selected.delete(b.dataset.key);
          dropped = true;
        }
      });
      if (dropped) showNote(map.dataset.takenText || 'Часть мест уже заняли — выбор обновлён');
      update();
    } catch (e) { /* ignore transient errors */ }
  }

  update();
})();
