/* 3D muscle body for the Progress screen. Plain WebGL 2, no libraries.
   Geometry comes from body2.bin (made by tools/build_body.py). Colors come from theme.css.
   Body3D.mount(box, { levels: {muscleId: 0..1}, selected, onSelect(idOrNull), onFail() }) */
(() => {
'use strict';
const VS = `#version 300 es
in vec4 pos, nor; uniform mat4 mvp; uniform vec3 size, mid; uniform vec2 rot;
uniform vec3 colors[32]; uniform float glow[32]; out vec3 n, c, at; out float g, ao, edge;
vec3 spin(vec3 p) { return vec3(p.x * rot.x + p.z * rot.y, p.y, p.z * rot.x - p.x * rot.y); }
void main() {
  int w = int(pos.w), r = w / 256;                 // muscle, and distance to its border
  vec3 p = pos.xyz * size + mid;
  gl_Position = mvp * vec4(p, 1.); at = spin(p); n = spin(nor.xyz);
  c = colors[r]; g = glow[r]; ao = nor.w; edge = float(w - r * 256) / 255. * 8.;
}`;
// Studio light: big soft key from the upper left, cool fill, two strips from behind. Works in linear light.
const FS = `#version 300 es
precision highp float; in vec3 n, c, at; in float g, ao, edge; uniform vec3 eye; out vec4 o;
float soft(vec3 N, vec3 L, float w) { return max((dot(N, L) + w) / (1. + w), 0.); }
float shine(vec3 N, vec3 V, vec3 L, float p) { return pow(max(dot(N, normalize(L + V)), 0.), p); }
void main() {
  vec3 N = normalize(n), V = normalize(eye - at), K = normalize(vec3(-.5, .62, .72)), F = normalize(vec3(.85, .12, .45));
  float open = ao * ao, nv = max(dot(N, V), 0.);
  float seam = mix(.42, 1., smoothstep(.2, 2.2, edge));              // thin soft groove where two muscles meet
  vec3 base = c * c * mix(1., seam, 1. - .3 * g);
  float key = soft(N, K, .18);
  vec3 light = vec3(1.62, 1.55, 1.48) * key * mix(open, 1., .35) + vec3(.30, .34, .42) * soft(N, F, .3) * open
    + mix(vec3(.13, .12, .13), vec3(.34, .35, .39), N.y * .5 + .5) * open;
  float rim = pow(1. - nv, 3.2);
  float side = smoothstep(.1, .9, abs(N.x)) * (.55 + .45 * N.y);
  vec3 lit = base * light + (shine(N, V, K, 26.) * .11 + shine(N, V, F, 14.) * .035) * open * seam
    + rim * max(side, .12) * vec3(.42, .45, .52) * (.55 + .6 * g) * open + base * g * .1;
  lit = lit / (1. + lit * .22);
  o = vec4(sqrt(lit), 1.);
}`;
const FOV = 26 * Math.PI / 180, calm = matchMedia('(prefers-reduced-motion: reduce)');
let canvas, gl, U, vao, model, loading, box, opts = {}, raf = 0, last = 0, vel = 0, drag = null;
const view = { yaw: -.35, x: 0, y: 0, dist: 0 };   // what is drawn
let goal = null;                                    // where it is easing to

const css = name => {
  const h = getComputedStyle(document.documentElement).getPropertyValue(name).trim().replace('#', '');
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
};
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// Color for a share of the weekly target: 0 is grey, then a blend through the four theme colors
const heat = v => {
  if (v <= 0) return css('--body-0');
  const t = Math.min(1, v) * 3, i = Math.min(2, Math.floor(t));
  return mix(css('--body-' + (i + 1)), css('--body-' + (i + 2)), t - i);
};

// body2.bin: uint32 header length, JSON header, then positions (int16 x4, w = part * 256 + border distance), normals (int8 x4,
// w = openness to light), indices (uint16). It holds the half with x >= 0; the other half is its mirror image.
function parse(buf) {
  const len = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len)));
  const nv = h.verts * 4, ni = h.tris * 3; let at = 4 + len;
  const pos = new Int16Array(nv * 2), nor = new Int8Array(nv * 2), idx = new Uint16Array(ni * 2);
  pos.set(new Int16Array(buf, at, nv)); at += nv * 2;
  nor.set(new Int8Array(buf, at, nv)); at += nv;
  idx.set(new Uint16Array(buf, at, ni));
  pos.copyWithin(nv, 0, nv); nor.copyWithin(nv, 0, nv);
  for (let i = nv; i < nv * 2; i += 4) { pos[i] = -pos[i]; nor[i] = -nor[i]; }
  for (let i = 0; i < ni; i += 3) { idx[ni + i] = idx[i] + h.verts; idx[ni + i + 1] = idx[i + 2] + h.verts; idx[ni + i + 2] = idx[i + 1] + h.verts; }
  return { ...h, pos, nor, idx };
}
const fetchModel = () => loading ||= fetch('body2.bin').then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); })
  .then(b => { model = parse(b); }).catch(e => { loading = null; throw e; });

function setupGl() {
  gl = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!gl) throw Error('no webgl2');
  const p = gl.createProgram();
  for (const [t, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, 'pos'); gl.bindAttribLocation(p, 1, 'nor'); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
  gl.useProgram(p);
  U = Object.fromEntries(['mvp', 'size', 'mid', 'rot', 'colors', 'glow', 'eye'].map(k => [k, gl.getUniformLocation(p, k)]));
  vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const put = (target, data) => { gl.bindBuffer(target, gl.createBuffer()); gl.bufferData(target, data, gl.STATIC_DRAW); };
  put(gl.ARRAY_BUFFER, model.pos); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.SHORT, false, 0, 0);
  put(gl.ARRAY_BUFFER, model.nor); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 4, 0);
  put(gl.ELEMENT_ARRAY_BUFFER, model.idx);
  gl.uniform3fv(U.size, model.size); gl.uniform3fv(U.mid, model.mid);
  gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0);
}

const home = () => ({ x: 0, y: 0, dist: Math.max(model.height * .54, model.width * .54 / (canvas.clientWidth / canvas.clientHeight)) / Math.tan(FOV / 2) });

function draw(now) {
  raf = 0; if (!canvas.isConnected || !model || gl.isContextLost()) return;
  const dt = Math.min(50, now - last || 16); last = now;
  let more = false;
  if (!drag && Math.abs(vel) > .0002) { view.yaw += vel * dt; vel *= Math.exp(-dt / 260); more = true; }
  if (goal) {
    const k = calm.matches ? 1 : 1 - Math.exp(-dt / 110); let far = 0;
    for (const p in goal) { const d = goal[p] - view[p]; view[p] += d * k; far = Math.max(far, Math.abs(d)); }
    if (far > .001) more = true; else goal = null;
  }
  const dpr = Math.min(devicePixelRatio || 1, 3), W = Math.round(canvas.clientWidth * dpr), H = Math.round(canvas.clientHeight * dpr);
  if (!W || !H) return;
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  gl.viewport(0, 0, W, H); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const c = Math.cos(view.yaw), s = Math.sin(view.yaw), f = 1 / Math.tan(FOV / 2), a = W / H, near = .2, farP = 30;
  const A = (farP + near) / (near - farP), B = 2 * farP * near / (near - farP), { x, y, dist: d } = view;
  // projection * translate(-x, -y, -dist) * rotateY(yaw), column by column
  gl.uniformMatrix4fv(U.mvp, false, [f / a * c, 0, -A * s, s, 0, f, 0, 0, f / a * s, 0, A * c, -c, -f / a * x, -f * y, -A * d + B, d]);
  gl.uniform2f(U.rot, c, s); gl.uniform3f(U.eye, x, y, d);
  const base = css('--body-base'), cols = new Float32Array(96), glow = new Float32Array(32);
  model.parts.forEach((id, i) => {
    const v = opts.levels[id];
    let col = v == null ? base : heat(v);
    if (opts.selected && id !== opts.selected) col = col.map(q => q * .6);
    cols.set(col, i * 3); glow[i] = id === opts.selected ? 1 : 0;
  });
  gl.uniform3fv(U.colors, cols); gl.uniform1fv(U.glow, glow);
  gl.drawElements(gl.TRIANGLES, model.idx.length, gl.UNSIGNED_SHORT, 0);
  if (more) ask();
}
const ask = () => { if (!raf) raf = requestAnimationFrame(draw); };

// Which muscle is under this point? Tests the tap's ray against every triangle; only runs on a tap.
function pick(px, py) {
  const r = canvas.getBoundingClientRect(), t = Math.tan(FOV / 2), c = Math.cos(view.yaw), s = Math.sin(view.yaw);
  const vx = ((px - r.left) / r.width * 2 - 1) * t * r.width / r.height, vy = (1 - (py - r.top) / r.height * 2) * t;
  const back = (x, z) => [c * x - s * z, s * x + c * z];       // undo the spin
  const [ox, oz] = back(view.x, view.dist), [dx, dz] = back(vx, -1), oy = view.y, dy = vy;
  const { pos, idx, size: S, mid: M } = model; let best = Infinity, part = -1;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 4, b = idx[i + 1] * 4, e = idx[i + 2] * 4;
    const ax = pos[a] * S[0] + M[0], ay = pos[a + 1] * S[1] + M[1], az = pos[a + 2] * S[2] + M[2];
    const ux = (pos[b] - pos[a]) * S[0], uy = (pos[b + 1] - pos[a + 1]) * S[1], uz = (pos[b + 2] - pos[a + 2]) * S[2];
    const wx = (pos[e] - pos[a]) * S[0], wy = (pos[e + 1] - pos[a + 1]) * S[1], wz = (pos[e + 2] - pos[a + 2]) * S[2];
    const hx = dy * wz - dz * wy, hy = dz * wx - dx * wz, hz = dx * wy - dy * wx, det = ux * hx + uy * hy + uz * hz;
    if (Math.abs(det) < 1e-12) continue;
    const kx = ox - ax, ky = oy - ay, kz = oz - az, u = (kx * hx + ky * hy + kz * hz) / det; if (u < 0 || u > 1) continue;
    const qx = ky * uz - kz * uy, qy = kz * ux - kx * uz, qz = kx * uy - ky * ux, v = (dx * qx + dy * qy + dz * qz) / det;
    if (v < 0 || u + v > 1) continue;
    const dist = (wx * qx + wy * qy + wz * qz) / det; if (dist > 0 && dist < best) { best = dist; part = pos[a + 3] >> 8; }
  }
  return part < 0 ? null : { id: model.parts[part], side: ox + dx * best < 0 ? -1 : 1 };
}

// Turn to the muscle and move in; null goes back to the whole body.
function focus(id, side = 1) {
  opts.selected = id; vel = 0;
  if (!model) return;
  if (!id) goal = home();
  else {
    const f = model.focus[id], yaw = -Math.atan2(f.dir[0] * side, f.dir[2]), turn = Math.round((view.yaw - yaw) / (2 * Math.PI)) * 2 * Math.PI;
    const x = f.at[0] * side, z = f.at[2], far = home().dist;
    goal = { yaw: yaw + turn, x: x * Math.cos(yaw) + z * Math.sin(yaw), y: f.at[1], dist: Math.min(far, Math.max(far * .5, f.r * 3.4 / Math.tan(FOV / 2))) };
  }
  ask();
}

function setupCanvas() {
  canvas = document.createElement('canvas'); canvas.className = 'body3d';
  canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', '3D body. The same numbers are in the All muscles list.');
  canvas.addEventListener('pointerdown', e => {
    if (!e.isPrimary) return;
    drag = { x: e.clientX, y: e.clientY, last: e.clientX, t: e.timeStamp, moved: false }; vel = 0;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag || !e.isPrimary) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7) return;
    if (!drag.moved) { drag.moved = true; if (goal) delete goal.yaw; }
    const step = (e.clientX - drag.last) * 2.6 * Math.PI / Math.max(260, canvas.clientWidth), dt = Math.max(1, e.timeStamp - drag.t);
    view.yaw += step; vel = .6 * step / dt + .4 * vel; drag.last = e.clientX; drag.t = e.timeStamp; ask();
  });
  canvas.addEventListener('pointerup', e => {
    if (!drag || !e.isPrimary) return; const d = drag; drag = null;
    if (e.timeStamp - d.t > 80) vel = 0;
    if (!d.moved && model) { const hit = pick(e.clientX, e.clientY), id = hit && opts.levels[hit.id] != null && hit.id !== opts.selected ? hit.id : null; focus(id, hit?.side); opts.onSelect(id); }
    ask();
  });
  canvas.addEventListener('pointercancel', () => { drag = null; vel = 0; });   // the page took over to scroll
  canvas.addEventListener('webglcontextlost', e => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { setupGl(); ask(); });
  new ResizeObserver(() => { if (model && gl && !opts.selected) Object.assign(view, home()); ask(); }).observe(canvas);
}

window.Body3D = {
  async mount(el, o) {
    box = el; opts = o; if (!canvas) setupCanvas();
    drag = null; box.prepend(canvas);
    try {
      await fetchModel(); if (!gl) { setupGl(); }
      if (!view.dist) Object.assign(view, home());
      box.classList.add('ready'); ask();
    } catch (e) { console.error(e); canvas.remove(); if (box.isConnected) o.onFail(); }
  },
  focus,
  color: v => 'rgb(' + heat(v).map(x => Math.round(x * 255)).join(' ') + ')',
  flip() { vel = 0; const back = Math.cos(view.yaw) > 0, n = Math.round(view.yaw / (2 * Math.PI)); goal = { ...home(), yaw: n * 2 * Math.PI + (back ? Math.PI : 0) }; ask(); },
};
})();
