/* Estica o conteúdo ao puxar além do fim da página. Somente visual. */
(() => {
  'use strict';
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const parts = () => document.querySelectorAll('main, body > footer, .case-footer, .page > footer, .shell > footer');
  let pull = 0, startY = null, timer;
  const atEnd = () => window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
  const inScroller = node => {
    for (; node && node !== document.body; node = node.parentElement) {
      if (node.tagName === 'DIALOG' || node.tagName === 'TEXTAREA') return true;
      if (node.scrollHeight > node.clientHeight + 4 && /auto|scroll/.test(window.getComputedStyle(node).overflowY)) return true;
    }
    return false;
  };
  const stretch = value => {
    const scale = 1 + 0.11 * (1 - Math.exp(-value / 220));
    const bottom = window.scrollY + window.innerHeight;
    for (const part of parts()) {
      if (!part.classList.contains('is-stretching')) {
        part.dataset.top = String(part.getBoundingClientRect().top + window.scrollY);
        part.classList.add('is-stretching');
      }
      part.classList.remove('is-releasing');
      part.style.transformOrigin = `50% ${bottom - Number(part.dataset.top)}px`;
      part.style.transform = `scaleY(${scale})`;
    }
  };
  const release = () => {
    if (!pull) return;
    pull = 0;
    for (const part of parts()) {
      part.classList.remove('is-stretching');
      part.classList.add('is-releasing');
      part.style.transform = '';
    }
  };
  window.addEventListener('wheel', event => {
    if (event.ctrlKey || event.deltaY <= 0 || !atEnd() || inScroller(event.target)) return;
    pull = Math.min(600, pull + event.deltaY * (event.deltaMode ? 30 : 1) * 0.6);
    stretch(pull);
    clearTimeout(timer);
    timer = setTimeout(release, 140);
  }, { passive: true });
  window.addEventListener('touchstart', event => {
    startY = event.touches.length === 1 && !inScroller(event.target) ? event.touches[0].clientY : null;
  }, { passive: true });
  window.addEventListener('touchmove', event => {
    if (startY === null) return;
    const y = event.touches[0].clientY;
    if (!atEnd()) { startY = y; return; }
    const distance = startY - y;
    if (distance > 0) { pull = distance; stretch(distance); } else release();
  }, { passive: true });
  window.addEventListener('touchend', release);
  window.addEventListener('touchcancel', release);
})();
