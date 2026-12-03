import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../igor/motion.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../igor/index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../igor/motion.css', import.meta.url), 'utf8');

function environment({ reduced = false, supported = true, animationThrows = false, observerSupported = true } = {}) {
  const animations = [], handlers = {}, windowHandlers = {}, observers = [];
  class Node {
    constructor(text = '', className = '') { this.text = text; this.className = className; this.children = []; this.hidden = true; this.listeners = {}; }
    get textContent() { return this.children.length ? this.children.map(child => child.textContent).join('') : this.text; }
    set textContent(value) { this.text = value; }
    get classList() { return { contains: name => this.className.split(' ').includes(name) }; }
    addEventListener(type, handler) { this.listeners[type] = handler; }
    append(child) { this.children.push(child); }
    prepend(child) { this.children.unshift(child); }
    replaceChildren(fragment) { this.children = fragment.children; }
    setAttribute() {}
    contains(target) { return this.children.includes(target); }
    matches(selector) { return selector.includes('.business-section') && this.className === 'business-section'; }
    querySelector(selector) { return this.children.find(child => child.className === selector.slice(1)); }
    querySelectorAll() { return this.children.filter(child => child.className !== 'section-rule'); }
    animate(frames, options) {
      if (animationThrows) throw Error('Animation unavailable');
      const effect = { element: this, frames, options, canceled: false, finished: new Promise(() => {}), cancel() { this.canceled = true; } };
      animations.push(effect);
      return effect;
    }
  }
  if (!supported) Node.prototype.animate = undefined;
  const replay = new Node();
  const lines = [new Node('Igor'), new Node('Lacrose.')];
  const generic = new Node('Texto presente');
  const section = new Node('', 'business-section');
  section.append(new Node('Empresa A')); section.append(new Node('Empresa B'));
  const preference = { matches: reduced, addEventListener(type, handler) { this.change = handler; } };
  const document = {
    visibilityState: 'visible',
    addEventListener(type, handler) { handlers[type] = handler; },
    querySelector(selector) { return selector === '#motion-replay' ? replay : generic; },
    querySelectorAll(selector) {
      if (selector === '[data-name-line]') return lines;
      if (selector === '.motion-char') return lines.flatMap(line => line.children);
      if (selector === '.hero-statement .motion-inner') return [generic, generic];
      if (selector === '.identity-orbit') return [generic];
      return [section];
    },
    createDocumentFragment() { return new Node(); }, createElement() { return new Node(); }
  };
  class Observer {
    constructor(callback) { this.callback = callback; this.observed = []; this.unobserved = []; this.disconnected = false; observers.push(this); }
    observe(element) { this.observed.push(element); }
    unobserve(element) { this.unobserved.push(element); }
    disconnect() { this.disconnected = true; }
  }
  vm.runInNewContext(source, {
    Element: Node, document,
    window: { matchMedia() { return preference; }, addEventListener(type, handler) { windowHandlers[type] = handler; } },
    ...(observerSupported ? { IntersectionObserver: Observer } : {})
  });
  return { animations, handlers, windowHandlers, replay, lines, section, preference, document, observers, generic };
}

test('static page retains real contact details, full content and a restrictive CSP', () => {
  assert.match(html, /aria-label="Igor Lacrose"/);
  for (const detail of ['5573981097097', '5573982455573', '20+', 'CESMT', 'Studio Liberty', '/igor/perfil/']) assert.ok(html.includes(detail));
  assert.doesNotMatch(html, /5573999999999|99\.9|SLA CORPORATIVO|24\/7|avatar\.jpg|cdn\.tailwindcss/);
  assert.doesNotMatch(html, /<script(?![^>]*src=)|\son\w+\s*=|\sstyle\s*=/i);
  assert.match(html, /connect-src 'none'/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.doesNotMatch(source, /innerHTML|eval\(|localStorage|fetch\(|setInterval/);
});

test('reduced motion keeps original name text, hides replay and creates no animations or observers', () => {
  const app = environment({ reduced: true });
  assert.equal(app.animations.length, 0);
  assert.equal(app.observers.length, 0);
  assert.equal(app.replay.hidden, true);
  assert.equal(app.lines.map(line => line.textContent).join(' '), 'Igor Lacrose.');
});

test('unsupported animation APIs preserve original text and the static presentation', () => {
  const app = environment({ supported: false });
  assert.equal(app.animations.length, 0);
  assert.equal(app.replay.hidden, true);
  assert.equal(app.lines.map(line => line.textContent).join(' '), 'Igor Lacrose.');
});

test('name animation preserves content, finishes without persistent hidden styles and can replay', () => {
  const app = environment();
  assert.equal(app.lines.map(line => line.textContent).join(' '), 'Igor Lacrose.');
  assert.equal(app.replay.hidden, false);
  assert.ok(app.animations.length > 0);
  assert.ok(app.animations.every(effect => effect.options.fill === 'backwards'));
  const previous = [...app.animations];
  app.replay.listeners.click();
  assert.ok(previous.every(effect => effect.canceled));
  assert.deepEqual(app.lines.map(line => line.children.length), ['Igor'.length, 'Lacrose.'.length]);
});

test('changing preference while animation runs cancels effects and disconnects reveals', () => {
  const app = environment();
  app.preference.matches = true;
  app.preference.change();
  assert.ok(app.animations.every(effect => effect.canceled));
  assert.equal(app.replay.hidden, true);
  assert.equal(app.observers[0].disconnected, true);
  const count = app.animations.length;
  app.replay.listeners.click();
  assert.equal(app.animations.length, count);
});

test('keyboard focus and backgrounding cancel transient effects immediately', () => {
  const app = environment();
  app.handlers.focusin({ target: app.generic });
  assert.ok(app.animations.filter(effect => effect.element === app.generic).every(effect => effect.canceled));
  app.document.visibilityState = 'hidden'; app.handlers.visibilitychange();
  assert.ok(app.animations.every(effect => effect.canceled));
});

test('scroll reveals detach after entry; reduced motion during scrolling creates no new effects', () => {
  const app = environment();
  const observer = app.observers[0];
  observer.callback([{ isIntersecting: true, target: app.section }]);
  assert.deepEqual(observer.unobserved, [app.section]);
  const count = app.animations.length;
  app.preference.matches = true;
  observer.callback([{ isIntersecting: true, target: app.section }]);
  assert.equal(app.animations.length, count);
});

test('missing observers or an animation exception never prevent content from being rendered', () => {
  for (const options of [{ observerSupported: false }, { animationThrows: true }]) {
    const app = environment(options);
    assert.equal(app.lines.map(line => line.textContent).join(' '), 'Igor Lacrose.');
  }
});
