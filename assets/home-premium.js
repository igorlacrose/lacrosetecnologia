/* Coreografia da home: apresentação visual independente do agente comercial. */
(() => {
  'use strict';
  const replay = document.querySelector('#homeReplay');
  if (typeof Element === 'undefined' || typeof Element.prototype.animate !== 'function' || typeof window.matchMedia !== 'function') return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const effects = new Map();
  let observer;
  let prepared = false;

  function cancel() {
    for (const effect of effects.keys()) effect.cancel();
    effects.clear();
  }
  function play(element, frames, options = {}) {
    if (!element || reduce.matches || document.visibilityState === 'hidden') return;
    try {
      const effect = element.animate(frames, { duration: 850, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards', ...options });
      effects.set(effect, element);
      effect.finished.then(() => effects.delete(effect), () => effects.delete(effect));
    } catch { /* O HTML estático já contém a apresentação completa. */ }
  }
  function rise(element, delay = 0, distance = 22) {
    play(element, [{ opacity: 0, transform: `translateY(${distance}px)` }, { opacity: 1, transform: 'translateY(0)' }], { delay });
  }
  function prepare() {
    if (prepared) return;
    for (const node of document.querySelectorAll('[data-home-letters]')) {
      const fragment = document.createDocumentFragment();
      for (const letter of node.textContent) {
        const character = document.createElement('span');
        character.className = 'home-char';
        character.textContent = letter;
        fragment.append(character);
      }
      node.replaceChildren(fragment);
    }
    for (const label of document.querySelectorAll('.action-text, .closing-main > span')) {
      const roll = document.createElement('span');
      roll.className = 'home-roll';
      const track = document.createElement('span');
      track.className = 'home-roll-track';
      const text = label.textContent;
      for (let index = 0; index < 2; index++) {
        const copy = document.createElement('span');
        copy.textContent = text;
        if (index) copy.setAttribute('aria-hidden', 'true');
        track.append(copy);
      }
      roll.append(track);
      label.replaceChildren(roll);
    }
    prepared = true;
  }
  function intro() {
    cancel();
    if (reduce.matches || document.visibilityState === 'hidden') return;
    prepare();
    rise(document.querySelector('.hero-meta'), 0, 10);
    rise(document.querySelector('.hero-pretitle'), 100, 12);
    let index = 0;
    for (const character of document.querySelectorAll('.home-char')) {
      play(character, [{ opacity: 0, transform: 'translateY(110%)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 900, delay: 130 + index++ * 19 });
    }
    rise(document.querySelector('.hero-decision > p'), 600, 18);
    rise(document.querySelector('.hero-actions'), 770, 16);
    rise(document.querySelector('.hero-baseline'), 900, 10);
    play(document.querySelector('.hero-visual'), [{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 1350, delay: 180 });
  }
  function observe() {
    if (reduce.matches || typeof IntersectionObserver !== 'function') return;
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        rise(entry.target, 0, 25);
      }
    }, { threshold: .1, rootMargin: '0px 0px -20px 0px' });
    for (const section of document.querySelectorAll('[data-home-reveal], .manifesto-content h2, .capabilities-section .section-heading h2, .method-header h2, .method-step, .system-showcase-grid article, .closing-inner h2')) observer.observe(section);
  }
  function syncPreference() {
    if (replay) replay.hidden = reduce.matches;
    if (reduce.matches) { cancel(); observer?.disconnect(); }
  }
  reduce.addEventListener?.('change', syncPreference);
  replay?.addEventListener('click', intro);
  document.addEventListener('focusin', event => {
    for (const [effect, node] of effects) {
      if (node === event.target || node.contains(event.target)) { effect.cancel(); effects.delete(effect); }
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') cancel(); });
  window.addEventListener('pagehide', () => { cancel(); observer?.disconnect(); });
  syncPreference();
  if (!reduce.matches) { intro(); observe(); }
})();
