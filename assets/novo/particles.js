(() => {
  'use strict';
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const small = innerWidth < 900;
  const N = small ? 5200 : 8000;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const j = (v) => (rnd() - 0.5) * v;

  // cada forma é uma lista de [x, y, z, cor] (cor: 0 lilás, 1 limão, 2 magenta, 3 azul)
  const line = (a, b, c, spread = 0.012) => () => { const t = rnd(); return [a[0] + (b[0] - a[0]) * t + j(spread), a[1] + (b[1] - a[1]) * t + j(spread), (a[2] || 0) + ((b[2] || 0) - (a[2] || 0)) * t + j(spread), c]; };
  const area = (x, y, w, h, c, z = 0) => () => [x + rnd() * w, y + rnd() * h, z + j(0.03), c];
  const mix = (parts) => {
    const total = parts.reduce((s, p) => s + p[0], 0);
    return () => { let r = rnd() * total; for (const p of parts) { r -= p[0]; if (r <= 0) return p[1](); } return parts[0][1](); };
  };
  const box = (x0, y0, x1, y1, c, w) => [[w, line([x0, y0], [x1, y0], c)], [w * 0.7, line([x1, y0], [x1, y1], c)], [w, line([x1, y1], [x0, y1], c)], [w * 0.7, line([x0, y1], [x0, y0], c)]];

  const screen = mix([
    ...box(-1.15, -0.78, 1.15, 0.8, 0, 9), [8, line([-1.15, 0.54], [1.15, 0.54], 0)],
    [1, area(-1.05, 0.63, 0.07, 0.07, 2)], [1, area(-0.93, 0.63, 0.07, 0.07, 1)], [1, area(-0.81, 0.63, 0.07, 0.07, 3)],
    [22, area(-0.98, -0.12, 1.25, 0.5, 2)], [7, area(0.4, 0.1, 0.58, 0.28, 3)], [7, area(0.4, -0.3, 0.58, 0.28, 1)],
    [4, area(-0.98, -0.36, 1.1, 0.07, 0)], [3, area(-0.98, -0.54, 0.8, 0.07, 0)], [3, area(-0.98, -0.7, 0.45, 0.1, 1)]
  ]);

  const layers = [3, 5, 5, 2].map((n, i) => Array.from({ length: n }, (_, k) => [-1.1 + i * 0.73, (k - (n - 1) / 2) * 0.38, ((i + k) % 2 ? 0.22 : -0.22)]));
  const nodes = layers.flat();
  const links = [];
  for (let i = 0; i < 3; i++) layers[i].forEach((a) => layers[i + 1].forEach((b) => links.push([a, b])));
  const neural = () => {
    if (rnd() < 0.55) {
      const n = nodes[(rnd() * nodes.length) | 0], a = rnd() * 6.283, u = rnd() * 2 - 1, r = 0.095 * Math.cbrt(rnd()), s = Math.sqrt(1 - u * u);
      return [n[0] + r * s * Math.cos(a), n[1] + r * s * Math.sin(a), n[2] + r * u, 1];
    }
    const l = links[(rnd() * links.length) | 0];
    return line(l[0], l[1], rnd() < 0.3 ? 2 : 0, 0.004)();
  };

  const data = () => {
    const disk = (rnd() * 3) | 0, base = -0.82 + disk * 0.6, a = rnd() * 6.283, k = rnd();
    let r = 0.78, y = base + rnd() * 0.4, c = 3;
    if (k < 0.3) { y = base + (rnd() < 0.5 ? 0 : 0.4); c = 1; }
    else if (k < 0.45) { r = 0.78 * Math.sqrt(rnd()); y = base + 0.4; c = 2; }
    else if (rnd() < 0.55) c = 0;
    return [r * Math.cos(a), y, r * Math.sin(a), c];
  };

  const globe = () => {
    const k = rnd();
    let lat = Math.asin(rnd() * 2 - 1), lon = rnd() * 6.283, r = 0.98, c = 0;
    if (k < 0.3) { lat = (((rnd() * 7) | 0) - 3) * 0.4; c = 3; }
    else if (k < 0.55) { lon = ((rnd() * 12) | 0) * 0.5236; c = 3; }
    else if (k < 0.75) { const tilt = ((rnd() * 3) | 0) - 1, a = rnd() * 6.283; return [1.3 * Math.cos(a), 1.3 * Math.sin(a) * Math.sin(tilt * 0.6), 1.3 * Math.sin(a) * Math.cos(tilt * 0.6), tilt ? 1 : 2]; }
    return [r * Math.cos(lat) * Math.cos(lon), r * Math.sin(lat), r * Math.cos(lat) * Math.sin(lon), c];
  };

  const outline = [[0, 1.08], [0.9, 0.74], [0.82, -0.14], [0.5, -0.72], [0, -1.08], [-0.5, -0.72], [-0.82, -0.14], [-0.9, 0.74], [0, 1.08]];
  const edge = (scale, c, z) => outline.slice(1).map((p, i) => [1, line([outline[i][0] * scale, outline[i][1] * scale, z], [p[0] * scale, p[1] * scale, z], c, 0.02)]);
  const fill = () => { for (;;) { const x = j(1.6), y = j(1.9); if (Math.abs(x) < 0.7 - Math.max(0, -y) * 0.55 && y < 0.66 - Math.abs(x) * 0.3) return [x, y, -0.16 + j(0.05), 3]; } };
  const shield = mix([...edge(1, 0, 0.1), ...edge(0.87, 3, 0), [4, fill], [3, line([-0.38, 0.04, 0.2], [-0.08, -0.26, 0.2], 1, 0.07)], [5, line([-0.08, -0.26, 0.2], [0.44, 0.36, 0.2], 1, 0.07)]]);

  const orb = (i) => {
    if (i % 4) { const y = 1 - 2 * ((i + 0.5) / N), r = Math.sqrt(1 - y * y), a = i * 2.39996; return [0.78 * r * Math.cos(a), 0.78 * y, 0.78 * r * Math.sin(a), i % 9 < 2 ? 2 : i % 9 < 4 ? 1 : 3]; }
    const ring = (i / 4) % 3, a = rnd() * 6.283, R = 1.08 + ring * 0.16, t = [0.35, -0.9, 1.35][ring], x = R * Math.cos(a), z = R * Math.sin(a);
    return [x * Math.cos(t) - z * Math.sin(t) * 0.25, x * Math.sin(t) * 0.55 + z * 0.34, z * Math.cos(t), [1, 2, 0][ring]];
  };

  const build = (make) => {
    const pos = new Float32Array(N * 3), col = new Float32Array(N);
    for (let i = 0; i < N; i++) { const p = make(i); pos.set([p[0], p[1], p[2]], i * 3); col[i] = p[3]; }
    return { pos, col };
  };

  const VS = `
attribute vec3 a; attribute vec3 b; attribute vec2 c; attribute float s;
uniform float m, time, ry, rx, scale, size, orbit, energy; uniform vec2 aspect;
varying vec3 vc; varying float va;
vec3 pal(float i){ return i<.5?vec3(.80,.74,1.):i<1.5?vec3(.72,1.,.21):i<2.5?vec3(1.,.16,.66):vec3(.22,.55,1.); }
void main(){
  float t = clamp((m*1.5) - s*.5, 0., 1.); t = t*t*(3.-2.*t);
  vec3 p = mix(a,b,t);
  float fly = sin(t*3.14159);
  p += fly*.45*vec3(sin(s*40.+p.y*3.), cos(s*31.+p.x*3.), sin(s*23.+time));
  p += .012*vec3(sin(time*1.7+s*60.), cos(time*1.3+s*50.), sin(time+s*30.));
  p *= 1. + orbit*(.07*sin(p.y*7.+time*2.4)+.05*sin(p.x*9.-time*3.1)) + energy*.22*(.5+.5*sin(s*25.));
  float cy=cos(ry), sy=sin(ry), cx=cos(rx), sx=sin(rx);
  p = vec3(cy*p.x+sy*p.z, p.y, -sy*p.x+cy*p.z);
  p = vec3(p.x, cx*p.y-sx*p.z, sx*p.y+cx*p.z);
  float d = 3.6 - p.z;
  gl_Position = vec4(p.xy*scale*3.6/d/aspect, 0., 1.);
  float spark = step(.975, s);
  gl_PointSize = size*(3.6/d)*(1.+spark*1.9);
  vc = mix(pal(c.x), pal(c.y), t);
  va = clamp(.42 + p.z*.3, .16, .85)*(1.+spark*.6)*(.8+.2*sin(time*3.+s*90.));
}`;
  const FS = `
precision mediump float; varying vec3 vc; varying float va;
void main(){ float r = length(gl_PointCoord-.5)*2.; if(r>1.) discard; float g = pow(1.-r,1.6)*va; gl_FragColor = vec4(vc*g, g); }`;

  const make = (canvas, shapes, opt) => {
    const gl = canvas.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
    if (!gl) { canvas.parentElement.classList.add('no-gl'); return null; }
    let loc = {}, buffers = [], visible = false, frame = 0, from = -1, W = 1, H = 1;
    const state = { m: 0, at: 0, energy: 0, px: 0, py: 0 };
    const setup = () => {
      const prog = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(prog, sh); }
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { canvas.parentElement.classList.add('no-gl'); return false; }
      gl.useProgram(prog);
      for (const n of ['m', 'time', 'ry', 'rx', 'scale', 'size', 'orbit', 'energy', 'aspect']) loc[n] = gl.getUniformLocation(prog, n);
      const attr = (name, n, data) => { const l = gl.getAttribLocation(prog, name), buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 0, 0); return buf; };
      buffers = [attr('a', 3, shapes[0].pos), attr('b', 3, shapes[0].pos), attr('c', 2, new Float32Array(N * 2)), attr('s', 1, Float32Array.from({ length: N }, rnd))];
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      from = -1;
      return true;
    };
    const pair = (k) => {
      const A = shapes[k], B = shapes[Math.min(shapes.length - 1, k + 1)], col = new Float32Array(N * 2);
      for (let i = 0; i < N; i++) { col[i * 2] = A.col[i]; col[i * 2 + 1] = B.col[i]; }
      [A.pos, B.pos, col].forEach((d, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, buffers[i]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d); });
      from = k;
    };
    const draw = (ms) => {
      const t = still.matches ? 0 : ms / 1000;
      const k = Math.min(shapes.length - 1, Math.floor(state.at));
      if (k !== from) pair(k);
      state.energy *= 0.94;
      const f = state.at - k;
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(loc.m, f);
      gl.uniform1f(loc.time, t);
      gl.uniform1f(loc.ry, opt.spin(state.at, t) + state.px);
      gl.uniform1f(loc.rx, opt.tilt + state.py);
      gl.uniform1f(loc.scale, Math.min(0.66, (W / H) * 0.66));
      gl.uniform2f(loc.aspect, W / H, 1);
      gl.uniform1f(loc.size, Math.max(2.2, Math.min(W, H) / 150) * (devicePixelRatio > 1 ? 1.5 : 1));
      gl.uniform1f(loc.orbit, opt.orbit);
      gl.uniform1f(loc.energy, state.energy);
      gl.drawArrays(gl.POINTS, 0, N);
    };
    const loop = (ms) => { draw(ms); frame = visible && !document.hidden && !still.matches ? requestAnimationFrame(loop) : 0; };
    const wake = () => { if (!frame && visible) frame = requestAnimationFrame(loop); };
    const size = () => {
      const d = Math.min(devicePixelRatio || 1, 1.75);
      W = canvas.clientWidth || 1; H = canvas.clientHeight || 1;
      canvas.width = W * d; canvas.height = H * d; gl.viewport(0, 0, canvas.width, canvas.height); wake();
    };
    if (!setup()) return null;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(frame); frame = 0; });
    canvas.addEventListener('webglcontextrestored', () => { setup(); size(); });
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); }, { rootMargin: '80px' }).observe(canvas);
    document.addEventListener('visibilitychange', wake);
    addEventListener('resize', size);
    size();
    return { set(at) { state.at = at; wake(); }, pulse() { state.energy = 1; wake(); }, look(x, y) { state.px = x; state.py = y; } };
  };

  const morph = document.querySelector('#morph');
  if (morph) {
    const lib = { screen, neural, data, globe, shield };
    const names = (morph.dataset.shapes || 'screen,neural,data,globe,shield').split(',');
    const shapes = names.map((n) => build(lib[n]));
    const flat = names.map((n) => ({ screen: 0.34, neural: 0.3, shield: 0.42 })[n] || 0);
    window.morph = make(morph, shapes, { orbit: 0, tilt: 0.16, spin: (at, t) => {
      const sway = (i) => (names[i] === 'data' || names[i] === 'globe' ? t * 0.32 : Math.sin(t * 0.55) * flat[i]);
      const k = Math.floor(at), n = Math.min(shapes.length - 1, k + 1), f = at - k;
      const a = sway(k) % 6.283, b = sway(n) % 6.283;
      return a + (b - a) * f;
    } });
  }
  const core = document.querySelector('#core');
  if (core) {
    const api = make(core, [build(orb)], { orbit: 1, tilt: 0.34, spin: (_, t) => t * 0.3 });
    if (api) {
      core.addEventListener('pointerdown', () => api.pulse());
      core.addEventListener('pointermove', (e) => { const r = core.getBoundingClientRect(); api.look(((e.clientX - r.left) / r.width - 0.5) * 0.9, ((e.clientY - r.top) / r.height - 0.5) * 0.5); });
      document.querySelectorAll('.intents a').forEach((el) => ['pointerenter', 'pointerdown', 'focus'].forEach((ev) => el.addEventListener(ev, () => api.pulse())));
    }
  }
})();
