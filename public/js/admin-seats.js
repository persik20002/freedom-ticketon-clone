(function () {
  'use strict';
  var editor = document.querySelector('.seat-editor');
  if (!editor) return;
  var eventId = editor.dataset.eventId;
  var meta = document.querySelector('meta[name="csrf-token"]');
  var csrf = meta ? meta.content : '';

  editor.addEventListener('click', async function (event) {
    var btn = event.target.closest('.seat-admin');
    if (!btn) return;
    var status = btn.dataset.status;
    if (status !== 'free' && status !== 'blocked') {
      alert(status === 'held' ? 'Место в брони — изменить нельзя' : 'Место продано — изменить нельзя');
      return;
    }
    btn.disabled = true;
    try {
      var res = await fetch('/api/admin/events/' + eventId + '/seat-toggle', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
        body: JSON.stringify({ seatKey: btn.dataset.key }),
      });
      var data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'error');
      btn.dataset.status = data.status;
      btn.classList.remove('seat-free', 'seat-blocked', 'seat-held', 'seat-sold');
      btn.classList.add('seat-' + data.status);
    } catch (err) {
      alert('Не удалось изменить место: ' + err.message);
    }
    btn.disabled = false;
  });
})();
