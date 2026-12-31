(() => {
  'use strict';
  const root = document.documentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];

  if ('IntersectionObserver' in window) {
    root.classList.add('js');
    const seen = new IntersectionObserver((list) => list.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); }
    }), { threshold: 0.15 });
    $$('[data-reveal]').forEach((el) => seen.observe(el));
  }

  const top = $('.top'), layers = $('.layers'), items = $$('.layer-list li');
  let queued = false;
  const onScroll = () => {
    queued = false;
    top.classList.toggle('solid', scrollY > 30);
    const box = layers.getBoundingClientRect();
    const run = box.height - innerHeight;
    const p = run <= 0 ? 0 : Math.min(1, Math.max(0, -box.top / run));
    // cada etapa fica parada um tempo e depois se transforma na próxima
    const raw = p * (items.length - 1), base = Math.floor(raw);
    const step = base + Math.min(1, Math.max(0, (raw - base - 0.25) / 0.5));
    if (window.morph) window.morph.set(Math.min(items.length - 1, step));
    const at = Math.round(step);
    items.forEach((li, i) => li.classList.toggle('on', i === at));
  };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(onScroll); } }, { passive: true });
  addEventListener('resize', onScroll);
  onScroll();

  const tabs = $$('[role=tab]');
  const pick = (i, focus) => {
    tabs.forEach((t, n) => { t.setAttribute('aria-selected', String(n === i)); t.tabIndex = n === i ? 0 : -1; });
    $$('.rows').forEach((r, n) => { r.hidden = n !== i; });
    $('#tp').setAttribute('aria-labelledby', tabs[i].id);
    if (focus) tabs[i].focus();
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => pick(i));
    t.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (step) { e.preventDefault(); pick((i + step + tabs.length) % tabs.length, true); }
    });
  });

  if (matchMedia('(pointer: fine)').matches && !still.matches) {
    addEventListener('pointermove', (e) => {
      const x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5;
      $$('[data-depth]').forEach((el) => {
        el.style.setProperty('--mx', `${(-x * el.dataset.depth).toFixed(1)}px`);
        el.style.setProperty('--my', `${(-y * el.dataset.depth).toFixed(1)}px`);
      });
    }, { passive: true });
  }

  const canvas = $('.ribbons'), ctx = canvas.getContext('2d');
  if (!ctx) return;
  let w = 0, h = 0, visible = true, frame = 0;
  const size = () => {
    const d = Math.min(devicePixelRatio || 1, 1.5);
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = w * d; canvas.height = h * d;
    ctx.setTransform(d, 0, 0, d, 0, 0);
  };
  const paint = (ms) => {
    const t = ms / 4200;
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 9; k++) {
      ctx.strokeStyle = k % 3 === 2 ? 'rgba(212,20,143,.34)' : 'rgba(184,255,54,.22)';
      ctx.lineWidth = k % 4 === 0 ? 2.2 : 1;
      ctx.beginPath();
      for (let x = -20; x <= w + 20; x += 24) {
        const u = x / w;
        const y = h * (1.02 - 0.34 * u) + Math.sin(u * 4.2 + t + k * 0.22) * (34 + k * 7) * (0.35 + u) + k * 7;
        if (x === -20) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  };
  const loop = (ms) => { paint(ms); frame = visible && !document.hidden && !still.matches ? requestAnimationFrame(loop) : 0; };
  const start = () => { if (!frame) frame = requestAnimationFrame(loop); };
  size(); start();
  addEventListener('resize', () => { size(); start(); });
  document.addEventListener('visibilitychange', start);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); }).observe(canvas);
})();
