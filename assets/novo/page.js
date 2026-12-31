(() => {
  'use strict';
  const name = document.querySelector('.p-card #nm');
  if (name && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const full = name.textContent, chars = 'ABCDEFGHJKLMNPRSTUVXZ0123456789', t0 = performance.now();
    name.setAttribute('aria-label', full);
    const tick = () => {
      const p = (performance.now() - t0) / 900;
      name.textContent = [...full].map((c, i) => (c === ' ' || p >= 1 || i / full.length < p ? c : chars[(Math.random() * chars.length) | 0])).join('');
      if (p < 1) setTimeout(tick, 55);
    };
    tick();
  }
  if ('IntersectionObserver' in window && !document.body.classList.contains('p-igor')) {
    document.documentElement.classList.add('js');
    const seen = new IntersectionObserver((l) => l.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); } }), { threshold: 0.1 });
    document.querySelectorAll('.experience, .method-item, .business, .work-link, .connect, .intro, .outro').forEach((el) => { el.dataset.reveal = ''; seen.observe(el); });
  }
  const layers = document.querySelector('.layers');
  if (!layers) return;
  const items = [...layers.querySelectorAll('.layer-list li')];
  let queued = false;
  const step = () => {
    queued = false;
    const box = layers.getBoundingClientRect(), run = box.height - innerHeight;
    const p = run <= 0 ? 0 : Math.min(1, Math.max(0, -box.top / run));
    const raw = p * (items.length - 1), base = Math.floor(raw);
    const at = base + Math.min(1, Math.max(0, (raw - base - 0.25) / 0.5));
    if (window.morph) window.morph.set(Math.min(items.length - 1, at));
    items.forEach((li, i) => li.classList.toggle('on', i === Math.round(at)));
  };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(step); } }, { passive: true });
  addEventListener('resize', step);
  step();
})();
