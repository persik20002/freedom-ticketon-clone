(function () {
  'use strict';
  var venueSelect = document.getElementById('venue-select');
  var priceFields = document.getElementById('price-fields');
  if (venueSelect && priceFields) {
    venueSelect.addEventListener('change', function () {
      var option = venueSelect.selectedOptions[0];
      var cats = [];
      try { cats = JSON.parse(option.dataset.cats || '[]'); } catch (e) { cats = []; }
      priceFields.innerHTML = '';
      cats.forEach(function (c) {
        var div = document.createElement('div');
        div.className = 'form-row';
        var label = document.createElement('label');
        label.textContent = 'Цена: ' + c.code + ' (' + c.name + ')';
        var input = document.createElement('input');
        input.type = 'number';
        input.min = '0';
        input.step = '50';
        input.name = 'price_' + c.code;
        input.value = c.price;
        div.appendChild(label);
        div.appendChild(input);
        priceFields.appendChild(div);
      });
    });
  }
})();
