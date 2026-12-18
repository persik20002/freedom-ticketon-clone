(function () {
  'use strict';
  var slider = document.querySelector('[data-slider]');
  if (!slider) return;
  var track = slider.querySelector('[data-slider-track]');
  var prev = slider.querySelector('.slider-prev');
  var next = slider.querySelector('.slider-next');
  if (!track) return;

  function step() {
    var slide = track.querySelector('.slide');
    if (!slide) return track.clientWidth;
    var styles = window.getComputedStyle(track);
    var gap = parseFloat(styles.columnGap || styles.gap || '0') || 0;
    return slide.getBoundingClientRect().width + gap;
  }

  function go(direction) {
    var max = track.scrollWidth - track.clientWidth;
    if (max <= 0) return;
    var target = track.scrollLeft + direction * step();
    if (direction > 0 && track.scrollLeft >= max - 4) target = 0;
    if (direction < 0 && track.scrollLeft <= 4) target = max;
    track.scrollTo({ left: target, behavior: 'smooth' });
  }

  var timer = null;
  function start() {
    stop();
    timer = setInterval(function () { go(1); }, 5000);
  }
  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  if (prev) prev.addEventListener('click', function () { go(-1); start(); });
  if (next) next.addEventListener('click', function () { go(1); start(); });
  slider.addEventListener('mouseenter', stop);
  slider.addEventListener('mouseleave', start);
  slider.addEventListener('touchstart', stop, { passive: true });
  slider.addEventListener('touchend', start, { passive: true });
  start();
})();
