/* Movimento progressivo: o HTML continua completo se este arquivo não carregar. */
(() => {
  'use strict';

  const replay = document.querySelector('#motion-replay');
  if (typeof Element === 'undefined' || typeof Element.prototype.animate !== 'function' || typeof window.matchMedia !== 'function') return;

  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const effects = new Map();
  const ease = 'cubic-bezier(.16,1,.3,1)';
  let observer;
  let namePrepared = false;

  function cancelAll() {
    for (const effect of effects.keys()) effect.cancel();
    effects.clear();
  }

  function animate(element, keyframes, options = {}) {
    if (!element || preference.matches || document.visibilityState === 'hidden') return;
    try {
      const effect = element.animate(keyframes, { duration: 850, easing: ease, fill: 'backwards', ...options });
      effects.set(effect, element);
      effect.finished.then(() => effects.delete(effect), () => effects.delete(effect));
    } catch {
      // A apresentação estática já é o estado final; nenhuma classe a mantém oculta.
    }
  }

  function reveal(element, delay = 0, distance = 20) {
    animate(element, [
      { opacity: 0, transform: `translateY(${distance}px)` },
      { opacity: 1, transform: 'translateY(0)' }
    ], { delay, duration: 850 });
  }

  function prepareName() {
    if (namePrepared) return;
    for (const line of document.querySelectorAll('[data-name-line]')) {
      const fragment = document.createDocumentFragment();
      for (const character of line.textContent) {
        const span = document.createElement('span');
        span.className = character === '.' ? 'motion-char name-period' : 'motion-char';
        span.textContent = character;
        fragment.append(span);
      }
      line.replaceChildren(fragment);
    }
    namePrepared = true;
  }

  function playIntro() {
    cancelAll();
    if (preference.matches || document.visibilityState === 'hidden') return;
    prepareName();
    reveal(document.querySelector('.topbar'), 0, 8);
    reveal(document.querySelector('.hero-copy > .eyebrow'), 80, 12);

    let index = 0;
    for (const character of document.querySelectorAll('.motion-char')) {
      animate(character, [
        { transform: 'translateY(110%)', opacity: 0 },
        { transform: 'translateY(0)', opacity: 1 }
      ], { delay: 130 + index++ * 27, duration: 880 });
    }

    reveal(document.querySelector('.role'), 400, 15);
    let lineIndex = 0;
    for (const line of document.querySelectorAll('.hero-statement .motion-inner')) {
      animate(line, [
        { transform: 'translateY(110%)', opacity: 0 },
        { transform: 'translateY(0)', opacity: 1 }
      ], { delay: 520 + lineIndex++ * 125, duration: 900 });
    }
    reveal(document.querySelector('.hero-description'), 720, 16);
    reveal(document.querySelector('.hero-business-links'), 830, 12);
    reveal(document.querySelector('.hero-profile'), 920, 10);

    const identity = document.querySelector('.hero-identity');
    animate(identity, [
      { opacity: 0, transform: 'scale(.92)' },
      { opacity: 1, transform: 'scale(1)' }
    ], { delay: 160, duration: 1300 });

    for (const orbit of document.querySelectorAll('.identity-orbit')) {
      animate(orbit, [
        { transform: 'rotate(-28deg) scale(.86)', opacity: 0 },
        { transform: 'rotate(0) scale(1)', opacity: 1 }
      ], { delay: 260, duration: 1350 });
    }
  }

  function setupSectionReveals() {
    if (preference.matches || typeof IntersectionObserver !== 'function') return;
    const sections = document.querySelectorAll('.experience, .method, .business-section, .business, .work-section, .connect');
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        if (preference.matches) continue;
        const children = entry.target.matches('.business-section')
          ? entry.target.querySelectorAll('.section-heading')
          : entry.target.children;
        let index = 0;
        for (const child of children) {
          if (child.classList.contains('section-rule')) continue;
          reveal(child, index++ * 90, 22);
        }
        animate(entry.target.querySelector('.section-rule'), [
          { transform: 'scaleX(0)' },
          { transform: 'scaleX(1)' }
        ], { duration: 1200 });
      }
    }, { threshold: .08, rootMargin: '0px 0px -20px 0px' });

    for (const section of sections) {
      const rule = document.createElement('span');
      rule.className = 'section-rule';
      rule.setAttribute('aria-hidden', 'true');
      section.prepend(rule);
      observer.observe(section);
    }
  }

  function syncPreference() {
    if (replay) replay.hidden = preference.matches;
    if (preference.matches) {
      cancelAll();
      observer?.disconnect();
    }
  }

  // Uma pessoa que começa a navegar por teclado tem acesso imediato ao conteúdo.
  document.addEventListener('focusin', event => {
    for (const [effect, element] of effects) {
      if (element === event.target || element.contains(event.target)) {
        effect.cancel();
        effects.delete(effect);
      }
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') cancelAll();
  });
  window.addEventListener('pagehide', () => {
    cancelAll();
    observer?.disconnect();
  });
  preference.addEventListener?.('change', syncPreference);
  replay?.addEventListener('click', playIntro);
  syncPreference();
  if (!preference.matches) {
    playIntro();
    setupSectionReveals();
  }
})();
