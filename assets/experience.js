(() => {
  'use strict';
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = window.matchMedia('(pointer: coarse)');

  // Responsive navigation; keep focus and ARIA state synchronized.
  const toggle = $('#menuToggle');
  const mobileMenu = $('#mobileMenu');
  const setMenu = (open) => {
    if (!toggle || !mobileMenu) return;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
    mobileMenu.classList.toggle('is-open', open);
    mobileMenu.inert = !open;
  };
  toggle?.addEventListener('click', () => setMenu(toggle.getAttribute('aria-expanded') !== 'true'));
  $$('#mobileMenu a').forEach((link) => link.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') setMenu(false); });
  document.addEventListener('click', (event) => {
    if (mobileMenu?.classList.contains('is-open') && !mobileMenu.contains(event.target) && !toggle.contains(event.target)) setMenu(false);
  });

  // Content and diagram change together; usable with pointer and keyboard.
  const capabilities = {
    construir: {
      category: 'DESENVOLVIMENTO DIGITAL',
      title: 'Soluções com a sua lógica.<br>Não com limitações prontas.',
      description: 'Sites de alto nível, sistemas sob medida, plataformas SaaS e experiências digitais desenhadas para o trabalho real da sua empresa.',
      label: 'Conversar sobre desenvolvimento digital',
    },
    automatizar: {
      category: 'AUTOMAÇÃO EMPRESARIAL + IA',
      title: 'Menos tarefas repetidas.<br>Mais inteligência em cada fluxo.',
      description: 'Conectamos informações, regras e ações. Do lead ao follow-up, do documento ao cadastro, com automação responsável e controle humano.',
      label: 'Conversar sobre automação empresarial',
    },
    fortalecer: {
      category: 'REDES, INFRAESTRUTURA & SEGURANÇA',
      title: 'Uma operação sólida.<br>Pronta para o que vem depois.',
      description: 'Infraestrutura de redes, segurança, segmentação, conectividade e continuidade: a base técnica para uma empresa crescer com confiança.',
      label: 'Conversar sobre redes e segurança',
    },
  };
  const tabs = $$('.capability-tab');
  const panel = $('#panel-capability');
  const activateTab = (mode, focus = false) => {
    if (!capabilities[mode]) return;
    const item = capabilities[mode];
    tabs.forEach((tab) => {
      const selected = tab.dataset.mode === mode;
      tab.classList.toggle('is-active', selected);
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected && focus) tab.focus();
    });
    $('#blueprint').dataset.mode = mode;
    $('#capCategory').textContent = item.category;
    $('#capTitle').innerHTML = item.title;
    $('#capDescription').textContent = item.description;
    $('#capLink').setAttribute('aria-label', item.label);
    panel.setAttribute('aria-labelledby', `tab-${mode}`);
  };
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activateTab(tab.dataset.mode));
    tab.addEventListener('keydown', (event) => {
      if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const newIndex = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1) + tabs.length) % tabs.length;
      activateTab(tabs[newIndex].dataset.mode, true);
    });
  });

  // Scroll reveals are progressive enhancement: content remains visible without JS.
  const revealEls = $$('[data-reveal]');
  if ('IntersectionObserver' in window && !reducedMotion.matches) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(({ target, isIntersecting }) => {
        if (!isIntersecting) return;
        target.classList.add('is-visible');
        observer.unobserve(target);
      });
    }, { rootMargin: '0px 0px -30px 0px', threshold: 0.06 });
    revealEls.forEach((el) => observer.observe(el));
  } else revealEls.forEach((el) => el.classList.add('is-visible'));

  // Custom 3D projection, drawn in a single 2D canvas. No WebGL, libraries or assets.
  const canvas = $('#orbCanvas');
  const stage = $('#orbStage');
  if (!canvas || !stage) return;
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return;
  let w = 480, h = 480, dpr = 1, visible = true, running = true, last = 0, tick = 0;
  let targetX = 0, targetY = 0, pointerX = 0, pointerY = 0;
  const twopi = Math.PI * 2;
  const resize = () => {
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    w = rect.width; h = rect.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (reducedMotion.matches) render(performance.now());
  };

  const intersection = new IntersectionObserver((entries) => {
    visible = entries[0]?.isIntersecting ?? true;
    if (visible && running && !reducedMotion.matches) requestAnimationFrame(frame);
  }, { threshold: 0.01 });
  intersection.observe(stage);
  const inViewPointer = (event) => {
    if (coarse.matches) return;
    const r = stage.getBoundingClientRect();
    targetX = Math.max(-1, Math.min(1, (event.clientX - (r.left + r.width / 2)) / (r.width / 2)));
    targetY = Math.max(-1, Math.min(1, (event.clientY - (r.top + r.height / 2)) / (r.height / 2)));
  };
  stage.addEventListener('pointermove', inViewPointer, { passive: true });
  stage.addEventListener('pointerleave', () => { targetX = 0; targetY = 0; });
  document.addEventListener('visibilitychange', () => {
    running = !document.hidden;
    if (running && visible && !reducedMotion.matches) requestAnimationFrame(frame);
  });
  const rotate = (x,y,z,ay,ax,az) => {
    const cy = Math.cos(ay),sy = Math.sin(ay),cx = Math.cos(ax),sx = Math.sin(ax),cz = Math.cos(az),sz = Math.sin(az);
    let X = x*cy + z*sy, Z = -x*sy + z*cy;
    let Y = y*cx - Z*sx; Z = y*sx + Z*cx;
    return [X*cz - Y*sz, X*sz + Y*cz, Z];
  };
  const dots = Array.from({ length: 1100 }, (_, i) => {
    const y = 1 - 2 * (i + .5) / 1100, ring = Math.sqrt(1 - y * y), a = i * 2.399963;
    return [Math.cos(a) * ring, y, Math.sin(a) * ring];
  });
  const render = (time) => {
    ctx.clearRect(0,0,w,h);
    const r = Math.min(w,h)*.42;
    pointerX += (targetX-pointerX) * .055;
    pointerY += (targetY-pointerY) * .055;
    const angle = (reducedMotion.matches ? .35 : time*.000133) + pointerX*1.1;
    const ax = -.35 + pointerY*.7;
    for (const [x,y,z] of dots) {
      const [X,Y,Z] = rotate(x,y,z,angle,ax,0);
      const band = Math.abs(y - .22*Math.sin(Math.atan2(z,x)*2)) < .09;
      ctx.fillStyle = Z<0 ? '#2a3340' : band ? '#3b8cf0' : Z>.6 ? '#dfe3e8' : '#8993a3';
      ctx.beginPath();
      ctx.arc(w/2+X*r, h/2+Y*r, (Z<0 ? 1 : 1.3+Z*1.1)*(band ? 1.35 : 1), 0, twopi);
      ctx.fill();
    }
  };
  const frame = (time) => {
    if (!visible || !running || reducedMotion.matches) return;
    const limit = coarse.matches ? 33.3 : 20;
    if(time-last>=limit){last=time;render(time)}
    requestAnimationFrame(frame);
  };
  const stageResizeObserver = new ResizeObserver(resize);
  stageResizeObserver.observe(stage);
  resize();
  reducedMotion.addEventListener?.('change', () => {
    if (reducedMotion.matches) render(performance.now());
    else if (visible && running) requestAnimationFrame(frame);
  });
  render(0);
  if (!reducedMotion.matches && running) requestAnimationFrame(frame);
})();
