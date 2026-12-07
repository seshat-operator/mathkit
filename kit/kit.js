/* MathKit: shared input + shader library + WebGPU/WebGL2 runner.
   Edit THIS file, then run `python sync-kit.py` to copy it into every piece.

   Uniform block (19 x vec4, same in GLSL, WGSL and later TouchDesigner):
     U[0] = resolution.x, resolution.y, progress 0..1, time (s)
     U[1] = pointer.x, pointer.y, pointerDown, opacity
     U[2] = tilt.x, tilt.y, pulse, 0
     U[3..18] = P(0..15), per-piece values computed in JS
   Coordinates: uv is centred, y up, shorter screen side spans -1..1. */
(() => {
'use strict';

const GLSL_LIB = `#version 300 es
precision highp float;
precision highp int;
uniform vec4 U[19];
out vec4 outColor;
#define PI 3.14159265359
#define TAU 6.28318530718
vec2  uRes()      { return U[0].xy; }
float uProgress() { return U[0].z; }
float uTime()     { return U[0].w; }
vec2  uPointer()  { return U[1].xy; }
float uDown()     { return U[1].z; }
vec2  uTilt()     { return U[2].xy; }
float uPulse()    { return U[2].z; }
vec4  P(int i)    { return U[3 + i]; }
// complex numbers
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x*b.x - a.y*b.y, a.x*b.y + a.y*b.x); }
vec2 cconj(vec2 a)        { return vec2(a.x, -a.y); }
vec2 cdiv(vec2 a, vec2 b) { return cmul(a, cconj(b)) / max(dot(b, b), 1e-12); }
vec2 cexp(vec2 a)         { return exp(a.x) * vec2(cos(a.y), sin(a.y)); }
vec2 clog(vec2 a)         { return vec2(0.5*log(max(dot(a, a), 1e-24)), atan(a.y, a.x + 1e-20)); }
// Mobius, inversion, Poincare disk
vec2 mobius(vec2 z, vec2 a, vec2 b, vec2 c, vec2 d) { return cdiv(cmul(a, z) + b, cmul(c, z) + d); }
vec2 invertCircle(vec2 z, vec2 c, float R) { vec2 d = z - c; return c + d * (R*R / max(dot(d, d), 1e-9)); }
vec2 diskMove(vec2 z, vec2 a) { return cdiv(z - a, vec2(1.0, 0.0) - cmul(cconj(a), z)); }
float diskDist(vec2 a, vec2 b) { float r = min(length(diskMove(a, b)), 0.999999); return log((1.0 + r) / (1.0 - r)); }
// folds
vec2 kaleido(vec2 z, float n) {   // fold into the wedge 0..PI/n
  float w = TAU / n; float a = mod(atan(z.y, z.x + 1e-20), w); if (a > 0.5*w) a = w - a;
  return length(z) * vec2(cos(a), sin(a));
}
// colour
vec3 palette(float t) { return 0.5 + 0.5*cos(TAU*(t + vec3(0.0, 0.33, 0.67))); }
vec3 phaseColor(float ang) { return palette(ang / TAU); }
vec2 chromaShift(vec2 uv, float amt) { return uv * (1.0 + amt * dot(uv, uv)); }  // use +amt, 0, -amt for r, g, b
float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
`;

const GLSL_MAIN = `
void main() {
  float m = min(uRes().x, uRes().y);
  vec2 uv = (2.0*gl_FragCoord.xy - uRes()) / m;
  vec3 col = piece(uv, 2.0 / m) * U[1].w;
  col += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  outColor = vec4(col, 1.0);
}`;

const WGSL_LIB = `
struct Globals { U: array<vec4f, 19> };
@group(0) @binding(0) var<uniform> G: Globals;
const PI = 3.14159265359;
const TAU = 6.28318530718;
fn uRes() -> vec2f { return G.U[0].xy; }
fn uProgress() -> f32 { return G.U[0].z; }
fn uTime() -> f32 { return G.U[0].w; }
fn uPointer() -> vec2f { return G.U[1].xy; }
fn uDown() -> f32 { return G.U[1].z; }
fn uTilt() -> vec2f { return G.U[2].xy; }
fn uPulse() -> f32 { return G.U[2].z; }
fn P(i: i32) -> vec4f { return G.U[3 + i]; }
fn cmul(a: vec2f, b: vec2f) -> vec2f { return vec2f(a.x*b.x - a.y*b.y, a.x*b.y + a.y*b.x); }
fn cconj(a: vec2f) -> vec2f { return vec2f(a.x, -a.y); }
fn cdiv(a: vec2f, b: vec2f) -> vec2f { return cmul(a, cconj(b)) / max(dot(b, b), 1e-12); }
fn cexp(a: vec2f) -> vec2f { return exp(a.x) * vec2f(cos(a.y), sin(a.y)); }
fn clog(a: vec2f) -> vec2f { return vec2f(0.5*log(max(dot(a, a), 1e-24)), atan2(a.y, a.x + 1e-20)); }
fn mobius(z: vec2f, a: vec2f, b: vec2f, c: vec2f, d: vec2f) -> vec2f { return cdiv(cmul(a, z) + b, cmul(c, z) + d); }
fn invertCircle(z: vec2f, c: vec2f, R: f32) -> vec2f { let d = z - c; return c + d * (R*R / max(dot(d, d), 1e-9)); }
fn diskMove(z: vec2f, a: vec2f) -> vec2f { return cdiv(z - a, vec2f(1.0, 0.0) - cmul(cconj(a), z)); }
fn diskDist(a: vec2f, b: vec2f) -> f32 { let r = min(length(diskMove(a, b)), 0.999999); return log((1.0 + r) / (1.0 - r)); }
fn fmod(a: f32, b: f32) -> f32 { return a - b*floor(a / b); }
fn kaleido(z: vec2f, n: f32) -> vec2f {
  let w = TAU / n; var a = fmod(atan2(z.y, z.x + 1e-20), w); if (a > 0.5*w) { a = w - a; }
  return length(z) * vec2f(cos(a), sin(a));
}
fn palette(t: f32) -> vec3f { return 0.5 + 0.5*cos(TAU*(t + vec3f(0.0, 0.33, 0.67))); }
fn phaseColor(ang: f32) -> vec3f { return palette(ang / TAU); }
fn chromaShift(uv: vec2f, amt: f32) -> vec2f { return uv * (1.0 + amt * dot(uv, uv)); }
fn hash12(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
`;

const WGSL_MAIN = `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  return vec4f(p[i], 0.0, 1.0);
}
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let fc = vec2f(pos.x, uRes().y - pos.y);   // y up, same as GLSL
  let m = min(uRes().x, uRes().y);
  let uv = (2.0*fc - uRes()) / m;
  var col = piece(uv, 2.0 / m) * G.U[1].w;
  col += vec3f((hash12(fc) - 0.5) / 255.0);
  return vec4f(col, 1.0);
}`;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* ---------- input: one progress value, one pointer, optional tilt ---------- */
function makeInput(canvas, cfg, query) {
  const embed = query.has('embed');
  const forced = query.has('p') ? clamp(+query.get('p') || 0, 0, 1) : null;
  const target = { progress: forced ?? 0, pointer: [0, 0], down: 0, tilt: [0, 0], opacity: 1 };
  const now = JSON.parse(JSON.stringify(target));

  const toUv = (x, y) => {
    const m = Math.min(innerWidth, innerHeight);
    return [(2 * x - innerWidth) / m, (innerHeight - 2 * y) / m];
  };
  const release = () => { target.down = 0; target.pointer = [0, 0]; };

  if (!embed) {
    const spacer = document.createElement('div');
    spacer.style.height = (cfg.scrollLength ?? 600) + 'vh';
    document.body.appendChild(spacer);
    const onScroll = () => {
      if (forced !== null) return;
      const max = document.documentElement.scrollHeight - innerHeight;
      target.progress = max > 0 ? clamp(scrollY / max, 0, 1) : 0;
    };
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll);
    onScroll();
    // mouse and pen
    addEventListener('pointermove', e => { if (e.pointerType !== 'touch') target.pointer = toUv(e.clientX, e.clientY); });
    addEventListener('pointerdown', e => { if (e.pointerType !== 'touch') target.down = 1; });
    addEventListener('pointerup', e => { if (e.pointerType !== 'touch') target.down = 0; });
    document.documentElement.addEventListener('pointerleave', release);
    // touch: passive, so a drag still scrolls; letting go returns to rest
    const touch = e => { const t = e.touches[0]; if (t) { target.pointer = toUv(t.clientX, t.clientY); target.down = 1; } };
    addEventListener('touchstart', touch, { passive: true });
    addEventListener('touchmove', touch, { passive: true });
    addEventListener('touchend', release, { passive: true });
    addEventListener('touchcancel', release, { passive: true });
  }

  // a host page (layers.html, or any site using an iframe) can drive the piece
  addEventListener('message', e => {
    const d = e.data;
    if (e.source !== parent || !d || d.type !== 'mathkit') return;
    for (const k of ['progress', 'down', 'opacity']) if (Number.isFinite(d[k])) target[k] = clamp(d[k], 0, 1);
    for (const k of ['pointer', 'tilt']) if (Array.isArray(d[k]) && d[k].every(Number.isFinite)) target[k] = [d[k][0], d[k][1]];
  });

  function enableGyro() {
    const listen = () => {
      let zero = null;
      addEventListener('deviceorientation', e => {
        if (e.gamma == null) return;
        zero ??= [e.gamma, e.beta];
        target.tilt = [clamp((e.gamma - zero[0]) / 35, -1, 1), clamp(-(e.beta - zero[1]) / 35, -1, 1)];
      });
    };
    const D = window.DeviceOrientationEvent;
    if (D && D.requestPermission) D.requestPermission().then(r => r === 'granted' && listen()).catch(() => {});
    else listen();
  }

  // exponential easing that lands exactly on the target, so scrubbing back is exact
  function step(dt) {
    const k = 1 - Math.exp(-dt * (cfg.smoothing ?? 10));
    const ease = (a, b) => Math.abs(b - a) < 1e-4 ? b : a + (b - a) * k;
    now.progress = forced ?? ease(now.progress, target.progress);
    now.opacity = ease(now.opacity, target.opacity);
    now.down = ease(now.down, target.down);
    for (const key of ['pointer', 'tilt']) now[key] = now[key].map((v, i) => ease(v, target[key][i]));
    return now;
  }
  return { step, enableGyro, target, now };
}

/* ---------- backends ---------- */
async function initWebGPU(canvas, piece) {
  if (!navigator.gpu) throw new Error('no navigator.gpu');
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('no adapter');
  const device = await adapter.requestDevice();
  const module = device.createShaderModule({ code: WGSL_LIB + piece.wgsl + WGSL_MAIN });
  const info = await module.getCompilationInfo();
  const errors = info.messages.filter(m => m.type === 'error');
  if (errors.length) throw new Error('WGSL: ' + errors.map(m => m.lineNum + ': ' + m.message).join(' | '));
  const format = navigator.gpu.getPreferredCanvasFormat();
  const buffer = device.createBuffer({ size: 19 * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const layout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: {} }] });
  const make = f => device.createRenderPipelineAsync({
    layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
    vertex: { module, entryPoint: 'vs' },
    fragment: { module, entryPoint: 'fs', targets: [{ format: f }] },
  });
  const pipeline = await make(format);
  const bind = device.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer } }] });
  const ctx = canvas.getContext('webgpu');   // only after everything compiled, so WebGL2 stays possible
  if (!ctx) throw new Error('no webgpu context');
  ctx.configure({ device, format, alphaMode: 'opaque' });

  const draw = (view, pipe, data) => {
    device.queue.writeBuffer(buffer, 0, data);
    const enc = device.createCommandEncoder();
    const pass = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }] });
    pass.setPipeline(pipe); pass.setBindGroup(0, bind); pass.draw(3); pass.end();
    return enc;
  };
  let capturePipe = null;
  return {
    name: 'webgpu',
    lost: device.lost,
    render: data => device.queue.submit([draw(ctx.getCurrentTexture().createView(), pipeline, data).finish()]),
    async capture(w, h, data) {
      capturePipe ??= await make('rgba8unorm');
      const tex = device.createTexture({ size: [w, h], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
      const row = Math.ceil(w * 4 / 256) * 256;
      const out = device.createBuffer({ size: row * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const enc = draw(tex.createView(), capturePipe, data);
      enc.copyTextureToBuffer({ texture: tex }, { buffer: out, bytesPerRow: row }, [w, h]);
      device.queue.submit([enc.finish()]);
      await out.mapAsync(GPUMapMode.READ);
      const src = new Uint8Array(out.getMappedRange()), px = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) px.set(src.subarray(y * row, y * row + w * 4), y * w * 4);
      out.destroy(); tex.destroy();
      return px;
    },
  };
}

function initWebGL2(canvas, piece) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('no WebGL2');
  const compile = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('GLSL: ' + gl.getShaderInfoLog(s));
    return s;
  };
  let loc;
  const setup = () => {
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, `#version 300 es
      void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p*2.0 - 1.0, 0.0, 1.0); }`));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, GLSL_LIB + piece.glsl + GLSL_MAIN));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    loc = gl.getUniformLocation(prog, 'U');
  };
  setup();
  canvas.addEventListener('webglcontextlost', e => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', setup);
  const draw = (w, h, data) => { gl.viewport(0, 0, w, h); gl.uniform4fv(loc, data); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  return {
    name: 'webgl2',
    render: data => draw(canvas.width, canvas.height, data),
    async capture(w, h, data) {
      const tex = gl.createTexture(), fb = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      draw(w, h, data);
      const raw = new Uint8Array(w * h * 4), px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw);
      for (let y = 0; y < h; y++) px.set(raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteTexture(tex);
      return px;
    },
  };
}

/* ---------- runner ---------- */
async function run(piece) {
  const cfg = piece.config, query = new URLSearchParams(location.search);
  const embed = query.has('embed');
  const style = document.createElement('style');
  style.textContent = `html,body{margin:0;background:#000}body{-webkit-user-select:none;user-select:none}
    canvas.mk{position:fixed;left:0;top:0;width:100vw;height:100vh;height:100lvh;display:block}
    .mk-hud{position:fixed;left:12px;bottom:calc(12px + env(safe-area-inset-bottom));font:12px/1.4 ui-monospace,monospace;color:#ffffffa0;pointer-events:none}
    .mk-gyro{position:fixed;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));font:12px ui-monospace,monospace;color:#fff;background:#0008;border:1px solid #fff4;border-radius:99px;padding:8px 14px}`;
  document.head.appendChild(style);
  let canvas = document.createElement('canvas');
  canvas.className = 'mk';
  document.body.appendChild(canvas);
  const input = makeInput(canvas, cfg, query);

  let backend, fallbackReason = '';
  try {
    if (query.has('gl')) throw new Error('forced by ?gl');
    backend = await initWebGPU(canvas, piece);
  } catch (e) {
    fallbackReason = e.message;
    console.info('MathKit: using WebGL2 (' + e.message + ')');
    try { backend = initWebGL2(canvas, piece); }
    catch (err) {
      const msg = document.createElement('pre');
      msg.textContent = 'This device could not run the shader.\n' + err.message;
      msg.style.cssText = 'position:fixed;inset:20px;color:#fff;white-space:pre-wrap';
      document.body.appendChild(msg);
      window.__mk = { error: err.message, fallbackReason };
      return;
    }
  }
  backend.lost?.then(info => { if (info.reason !== 'destroyed') { query.set('gl', '1'); location.search = query; } });

  const data = new Float32Array(19 * 4);
  const fill = (s, w, h, time) => {
    data.fill(0);
    data.set([w, h, s.progress, time, s.pointer[0], s.pointer[1], s.down, s.opacity, s.tilt[0], s.tilt[1], cfg.pulse ?? 1, 0]);
    const p = piece.params ? piece.params(s, cfg, time, { w, h }) : [];
    data.set(p.slice(0, 64), 12);
    return data;
  };

  let hud = null;
  if (!embed && query.get('hud') !== '0') {
    hud = document.createElement('div'); hud.className = 'mk-hud'; document.body.appendChild(hud);
    if ('ontouchstart' in window && window.DeviceOrientationEvent) {
      const b = document.createElement('button'); b.className = 'mk-gyro'; b.textContent = 'gyro';
      b.onclick = () => { input.enableGyro(); b.remove(); };
      document.body.appendChild(b);
    }
  }

  // resolution drops on slow GPUs and creeps back up when there is room
  let scale = 1, last = performance.now(), acc = 0, frames = 0, calm = 0, fps = 0;
  const fixedTime = query.has('t') ? +query.get('t') || 0 : null;
  let paused = false;
  function frame(t) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0, (t - last) / 1000)); last = t;
    if (paused) return;
    const s = input.step(dt);
    const dpr = Math.min(devicePixelRatio || 1, cfg.maxDpr ?? 1.5) * scale;
    const w = Math.max(2, Math.round(canvas.clientWidth * dpr)), h = Math.max(2, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    backend.render(fill(s, w, h, fixedTime ?? t / 1000));
    acc += dt; frames++;
    if (acc >= 1) {
      fps = frames / acc;
      if (fps < 50 && scale > 0.4) { scale = Math.max(0.4, scale * 0.85); calm = 0; }
      else if (fps > 58 && scale < 1 && ++calm >= 4) { scale = Math.min(1, scale * 1.08); calm = 0; }
      if (hud) hud.textContent = `${piece.name} · ${backend.name} · ${Math.round(fps)} fps · ${w}×${h} · p ${s.progress.toFixed(3)}`;
      acc = 0; frames = 0;
    }
  }
  requestAnimationFrame(frame);

  // test and embedding hooks
  window.__mk = {
    backend: backend.name, fallbackReason, input,
    get fps() { return fps; }, get scale() { return scale; },
    pause(v) { paused = v; },
    capture(w, h, s = {}) {
      const state = { progress: 0, pointer: [0, 0], down: 0, tilt: [0, 0], opacity: 1, ...s };
      return backend.capture(w, h, fill(state, w, h, s.time ?? 0).slice());   // copy: the live loop reuses the buffer
    },
    async bench(w, h, n = 20, s = {}) {   // ms per frame at a given size, including pixel readback
      paused = true;
      const t0 = performance.now();
      for (let i = 0; i < n; i++) await this.capture(w, h, { progress: i / n, time: i / 60, ...s });
      paused = false;
      return (performance.now() - t0) / n;
    },
  };
}

window.MathKit = { run, clamp, smooth };
})();
