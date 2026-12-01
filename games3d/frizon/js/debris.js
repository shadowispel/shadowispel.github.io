// Rigid debris: one pooled, capped physics system for everything that breaks off (bricks, glass, splinters, car doors,
// wheels, aircraft sections, fallen street furniture). Small pieces are instances of three InstancedMeshes (one draw call
// per shape); a detached part keeps its own mesh. Each piece is an oriented box: gravity, the ground / roofs (supportY),
// buildings and props (resolveStatic), bounce, friction, settling flat on a face, sleeping, fading out and recycling
// (the oldest first). Sleeping pieces get nudged by the player and nearby vehicles. Nothing runs while the pool is empty.
import { THREE, clamp } from './util.js';
import { G } from './state.js';
import { supportY, resolveStatic, lastBreak } from './collide.js';
import * as fx from './fx.js';

const MAX = 300, CAPS = { low: 60, medium: 150, high: 300, ultra: 300 }, MCAPS = { low: 8, medium: 16, high: 28, ultra: 28 };
const SHAPES = ['box', 'chunk', 'glass'];
const P = [];   // slot pool
for (let i = 0; i < MAX; i++) P.push({ on: false, i, sh: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), s: new THREE.Vector3(1, 1, 1), born: 0, life: 0, life0: 1, sleep: false, rest: 0, big: 0, hurtT: 0, smoke: 0, smT: 0, obj: null, done: null, keep: 0, br: 0.4, bounce: 0.3, fr: 4 });
const M = [];   // meshes: live custom-mesh pieces
let ims = null, nOn = 0, nAwake = 0, cursorHi = 0, pushT = 0, dirty = false;
const m4 = new THREE.Matrix4(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), ZERO = new THREE.Matrix4().makeScale(0, 0, 0), col = new THREE.Color(), probe = { x: 0, z: 0 }, box3 = new THREE.Box3(), eu = new THREE.Euler(), any = [false, false, false];
export const stats = { on: 0, awake: 0, meshes: 0, made: 0, recycled: 0 };
const cap = () => CAPS[G.quality] || 150, mcap = () => MCAPS[G.quality] || 16;
const R = (a = 1) => (Math.random() - 0.5) * 2 * a;

function init() {
  const geos = [new THREE.BoxGeometry(1, 1, 1), new THREE.IcosahedronGeometry(0.62, 0), new THREE.BoxGeometry(1, 1, 1)];
  const mats = [new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0.05 }), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), new THREE.MeshStandardMaterial({ color: 0xcfe6f0, roughness: 0.05, metalness: 0.5, transparent: true, opacity: 0.55, depthWrite: false })];
  ims = geos.map((g, k) => {
    const im = new THREE.InstancedMesh(g, mats[k], MAX); im.frustumCulled = false; im.castShadow = im.receiveShadow = false; im.count = 0; im.visible = false;
    for (let i = 0; i < MAX; i++) { im.setMatrixAt(i, ZERO); im.setColorAt(i, col.set(0xffffff)); } im.userData.debris = 1; G.scene.add(im); return im;
  });
}
function oldest() { let b = null; for (const d of P) if (d.on && !d.obj && (!b || d.born < b.born)) b = d; return b; }
function alloc() {
  if (!ims) init();
  let d = null;
  if (nOn - M.length >= cap()) { d = oldest(); if (d) kill(d); }
  if (!d) for (const e of P) if (!e.on) { d = e; break; }
  if (!d) { d = oldest(); if (!d) return null; kill(d); }
  d.on = true; d.sleep = false; d.rest = 0; d.born = G.now; d.hurtT = 0; d.smoke = 0; d.big = 0; d.obj = null; d.done = null; d.bounce = 0.3; d.fr = 4; d.keep = 0; d.w.set(0, 0, 0);
  nOn++; nAwake++; stats.made++; if (d.i >= cursorHi) cursorHi = d.i + 1; return d;
}
function kill(d) {
  if (!d.on) return; d.on = false; nOn--; if (!d.sleep) nAwake--; stats.recycled++;
  if (d.obj) { const o = d.obj; d.obj = null; const k = M.indexOf(d); if (k >= 0) M.splice(k, 1); if (o.parent) o.parent.remove(o); if (d.done) d.done(o.children[0] || o); }
  else { ims[d.sh].setMatrixAt(d.i, ZERO); ims[d.sh].instanceMatrix.needsUpdate = true; }
  d.done = null;
}
const shapeOf = s => s === 'chunk' ? 1 : s === 'glass' ? 2 : 0;
// A spray of small pieces from p (THREE.Vector3-like) roughly along dir (may be null = all round).
// o: size (m), sizeV (variation 0..1), col (hex / array of hex), speed, spread (0 = tight cone .. 1 = all round), up (extra vy),
// shape 'box' | 'plate' | 'stick' | 'chunk' | 'glass', life (s), big (hurts when it lands), vel (a velocity to inherit), smoke.
export function burst(p, dir, n, o = {}) {
  if (!G.scene || !G.Q) return 0;
  const sc = G.quality === 'low' ? 0.4 : G.quality === 'medium' ? 0.7 : 1; n = Math.max(1, Math.round(n * sc));
  if (G.camera && G.camera.position.distanceTo(p) > 450) return 0;
  const sz = o.size || 0.25, sv = o.sizeV ?? 0.5, spd = o.speed ?? 6, spr = o.spread ?? 0.6, cols = Array.isArray(o.col) ? o.col : [o.col ?? 0x8a8580], shape = o.shape || 'box', sh = shapeOf(shape);
  for (let k = 0; k < n; k++) {
    const d = alloc(); if (!d) return k;
    d.sh = sh; d.p.set(p.x + R(o.jit ?? 0.3), p.y + R(o.jit ?? 0.3), p.z + R(o.jit ?? 0.3));
    if (dir) { v1.set(dir.x + R(spr), dir.y + R(spr) * 0.7, dir.z + R(spr)).normalize(); } else v1.set(R(), Math.random(), R()).normalize();
    const s = spd * (0.45 + Math.random() * 0.8); d.v.copy(v1).multiplyScalar(s); d.v.y += (o.up ?? 2) * Math.random(); if (o.vel) d.v.addScaledVector(o.vel, 0.6 + Math.random() * 0.3);
    const a = sz * (1 - sv * 0.5 + Math.random() * sv);
    if (shape === 'plate') d.s.set(a, a * (0.12 + Math.random() * 0.1), a * (0.6 + Math.random() * 0.6));
    else if (shape === 'stick') d.s.set(a * 0.14, a * 0.14, a * (1.2 + Math.random() * 1.6));
    else if (shape === 'glass') d.s.set(a, a * 0.04, a * (0.5 + Math.random() * 0.7));
    else d.s.set(a * (0.7 + Math.random() * 0.6), a * (0.5 + Math.random() * 0.6), a * (0.7 + Math.random() * 0.6));
    d.q.setFromEuler(eu.set(Math.random() * 6, Math.random() * 6, Math.random() * 6)); d.w.set(R(9), R(9), R(9));
    d.life = d.life0 = (o.life ?? (G.quality === 'low' ? 10 : 22)) * (0.8 + Math.random() * 0.4); d.big = o.big || 0; d.smoke = o.smoke || 0;
    d.bounce = shape === 'glass' ? 0.15 : 0.32; d.fr = shape === 'glass' ? 8 : 4;
    ims[sh].setColorAt(d.i, col.set(cols[(Math.random() * cols.length) | 0]).multiplyScalar(0.8 + Math.random() * 0.3)); ims[sh].instanceColor.needsUpdate = true;
    d.br = Math.min(d.s.x, d.s.y, d.s.z) * 0.5;
  }
  dirty = true; return n;
}
// A detached part with its own mesh (already placed in the world). o: vel, spin (Vector3 rad/s), life, big, smoke, bounce,
// done(obj) when it is recycled (the part's owner takes it back or disposes it), keep (seconds it never fades).
export function piece(obj, o = {}) {
  if (!G.scene) return null;
  if (M.length >= mcap()) { let b = null; for (const e of M) if (!b || e.born < b.born) b = e; if (b) kill(b); }
  const d = alloc(); if (!d) return null;
  obj.updateWorldMatrix(true, true); box3.setFromObject(obj); box3.getCenter(v1); box3.getSize(v2);
  const g = new THREE.Group(); g.position.copy(v1); G.scene.add(g); g.updateMatrixWorld(true); g.attach(obj);
  d.obj = g; d.sh = -1; d.p.copy(v1); d.q.identity(); d.s.set(v2.x / 2, v2.y / 2, v2.z / 2); M.push(d);
  if (o.vel) d.v.copy(o.vel); else d.v.set(0, 0, 0);
  if (o.spin) d.w.copy(o.spin); else d.w.set(R(3), R(3), R(3));
  d.life = d.life0 = o.life ?? (G.quality === 'low' ? 14 : 30); d.big = o.big ?? (v2.x * v2.y * v2.z > 0.4 ? 1 : 0); d.smoke = o.smoke || 0; d.done = o.done || null; d.bounce = o.bounce ?? 0.25; d.fr = o.fr ?? 3; d.keep = o.keep || 0;
  d.br = Math.max(0.15, Math.min(1.5, Math.min(d.s.x, d.s.z)));
  return d;
}
// take a part back before it expires (a workshop repair): no callback
export function release(obj) { for (const d of M) if (d.obj && d.obj.children[0] === obj) { d.done = null; d.obj.remove(obj); kill(d); return true; } return false; }
export function clear() { for (const d of P) if (d.on) kill(d); }
export const count = () => nOn;

// support extent of an oriented box along world up
function ext(d) {
  const e = d.q, x = e.x, y = e.y, z = e.z, w = e.w;   // world-y components of the box axes = second row of the rotation matrix
  const r0 = 2 * (x * y + w * z), r1 = 1 - 2 * (x * x + z * z), r2 = 2 * (y * z - w * x), k = d.obj ? 1 : 0.5;
  return (Math.abs(r0) * d.s.x + Math.abs(r1) * d.s.y + Math.abs(r2) * d.s.z) * k;
}
function settle(d, dt) {   // in contact and slow: rotate towards lying flat on the nearest face
  const e = d.q;
  const ax = [2 * (e.x * e.y + e.w * e.z), 1 - 2 * (e.x * e.x + e.z * e.z), 2 * (e.y * e.z - e.w * e.x)];
  let k = 0; for (let i = 1; i < 3; i++) if (Math.abs(ax[i]) > Math.abs(ax[k])) k = i;
  if (k === 0) v1.set(1, 0, 0); else if (k === 1) v1.set(0, 1, 0); else v1.set(0, 0, 1);
  v1.applyQuaternion(e); if (v1.y < 0) v1.negate();
  q1.setFromUnitVectors(v1, UP); q2.identity().slerp(q1, Math.min(1, dt * 7)); e.premultiply(q2);
}
function hurt(d) {   // a big piece falling or flying: player, pedestrians, vehicles
  const p = d.p, sp = d.v.length(); if (sp < 6 || G.now < d.hurtT) return;
  const r = Math.max(d.s.x, d.s.y, d.s.z) * (d.obj ? 1 : 0.5) + 0.5, pl = G.player;
  if (pl && !pl.dead) {
    const q = pl.vehicle ? null : pl.pos;
    if (q && Math.hypot(q.x - p.x, q.z - p.z) < r && p.y > q.y - 0.3 && p.y < q.y + 2.2) { pl.damage(Math.min(80, sp * 3 * d.big)); if (pl.knock) pl.knock(d.v.x * 0.4, 3, d.v.z * 0.4, 0.3); d.hurtT = G.now + 0.6; d.v.multiplyScalar(0.5); return; }
  }
  for (const n of G.peds) { if (n.dead) continue; if (Math.hypot(n.pos.x - p.x, n.pos.z - p.z) < r && p.y > n.pos.y - 0.3 && p.y < n.pos.y + 2.2) { n.hurt(Math.min(120, sp * 4 * d.big), false, d.v.x, d.v.z, false, 3 + sp * 0.3, 2); d.hurtT = G.now + 0.6; d.v.multiplyScalar(0.5); return; } }
  for (const v of G.vehicles) {
    if (!v.active || v.destroyed) continue; const dx = v.pos.x - p.x, dz = v.pos.z - p.z, rr = v.spec.r * 0.8 + r * 0.5;
    if (dx * dx + dz * dz < rr * rr && p.y > v.pos.y - 0.5 && p.y < v.pos.y + 3) {
      v.damage(sp * 1.5 * d.big, false); if (v.dentLocal) { const top = d.v.y < -4 && p.y > v.pos.y + 1; v.dentWorld(p.x, top ? v.pos.y + 3 : p.y, p.z, top ? 0 : d.v.x, top ? -1 : 0, top ? 0 : d.v.z, clamp(sp * 0.03 * d.big, 0.05, 0.5)); }
      d.hurtT = G.now + 0.6; d.v.multiplyScalar(-0.3); d.v.y = Math.abs(d.v.y) * 0.3; return;
    }
  }
}
export function updateDebris(dt) {
  if (!nOn) return;
  const cam = G.camera.position;
  for (const d of P) {
    if (!d.on) continue;
    d.life -= dt;
    if (d.life <= 0 || (G.now - d.born > 2 && cam.distanceToSquared(d.p) > 400 * 400)) {
      if (d.obj && d.keep && d.life > -600 && cam.distanceToSquared(d.p) < 60 * 60) { d.life = 1; continue; }   // (a fallen prop stays while you are next to it)
      kill(d); dirty = true; continue;
    }
    if (d.smoke && G.now - d.born < d.smoke && (d.smT -= dt) < 0) { d.smT = 0.18; v1.copy(d.p); v1.y += 0.5; fx.smoke(v1, 0.12, 1.2); if (G.now - d.born < d.smoke * 0.5) fx.fire(v1); }
    const fade = d.life < 1.5 && !d.obj;
    if (d.sleep) { if (fade) { compose(d); dirty = true; } continue; }
    // integrate
    d.v.y -= 20 * dt; d.p.addScaledVector(d.v, dt);
    const wl = d.w.length(); if (wl > 1e-4) { v1.copy(d.w).multiplyScalar(1 / wl); q1.setFromAxisAngle(v1, wl * dt); d.q.premultiply(q1); }
    // buildings, props: push out sideways
    const sp2 = d.v.x * d.v.x + d.v.z * d.v.z, ey = ext(d);
    if (sp2 > 0.04) {
      probe.x = d.p.x; probe.z = d.p.z; const h = resolveStatic(probe, d.br, d.p.y - ey, d.big > 0 && sp2 > 25);
      if (d.big && lastBreak && G.breakProp) G.breakProp(lastBreak, d.v.x, d.v.z);
      if (h) { d.p.x = probe.x; d.p.z = probe.z; const vn = d.v.x * h.nx + d.v.z * h.nz; if (vn < 0) { d.v.x -= h.nx * vn * (1 + d.bounce); d.v.z -= h.nz * vn * (1 + d.bounce); d.w.multiplyScalar(0.7); } }
    }
    // ground / roofs
    const gy = supportY(d.p.x, d.p.z, d.p.y - ey + 0.4); let contact = false;
    if (d.p.y - ey <= gy) {
      d.p.y = gy + ey; contact = true;
      if (d.v.y < -2) { d.v.y = -d.v.y * d.bounce; d.w.x += R(3); d.w.z += R(3); if (d.v.y > 1.5 && d.big && G.camera) fx.dust(d.p.x, gy, d.p.z, 0.5, 0.48, 0.45); } else d.v.y = 0;
      const k = Math.min(1, dt * d.fr); d.v.x -= d.v.x * k; d.v.z -= d.v.z * k; d.w.multiplyScalar(1 - Math.min(1, dt * 5));
      if (sp2 < 4) settle(d, dt);
    }
    if (d.big) hurt(d);
    if (contact && sp2 < 0.05 && d.v.y === 0 && d.w.lengthSq() < 0.2) { if ((d.rest += dt) > 0.35) { d.sleep = true; nAwake--; d.v.set(0, 0, 0); d.w.set(0, 0, 0); } } else d.rest = 0;
    compose(d); dirty = true;
  }
  if (dirty && ims) { for (const im of ims) { im.count = cursorHi; im.instanceMatrix.needsUpdate = true; } dirty = false; }
  if (ims) { any[0] = any[1] = any[2] = false; for (const d of P) if (d.on && !d.obj) any[d.sh] = true; for (let k = 0; k < 3; k++) ims[k].visible = any[k]; }
  // sleeping pieces get nudged by the player and the vehicles around (every few frames)
  if ((pushT -= dt) < 0) { pushT = 0.05; nudge(); }
  stats.on = nOn; stats.awake = nAwake; stats.meshes = M.length;
}
function compose(d) {
  const f = !d.obj && d.life < 1.5 ? Math.max(0, d.life / 1.5) : 1;
  if (d.obj) { d.obj.position.copy(d.p); d.obj.quaternion.copy(d.q); return; }
  v1.copy(d.s).multiplyScalar(f); m4.compose(d.p, d.q, v1); ims[d.sh].setMatrixAt(d.i, m4);
}
function nudge() {
  const pl = G.player; if (!pl) return;
  const movers = []; if (pl.vehicle) movers.push(pl.vehicle); else movers.push(pl);
  for (const v of G.vehicles) if (v !== pl.vehicle && v.active && !v.asleep && v.speed > 2 && Math.abs(v.pos.x - pl.pos.x) < 80 && Math.abs(v.pos.z - pl.pos.z) < 80) movers.push(v);
  for (const m of movers) {
    const mv = m.vel, sp = Math.hypot(mv.x, mv.z); if (sp < 1) continue;
    const rr = m.spec ? m.spec.r * 0.75 : 0.5, mp = m.pos;
    for (const d of P) {
      if (!d.on || !d.sleep) continue; const dx = d.p.x - mp.x, dz = d.p.z - mp.z, r = rr + d.br; if (dx * dx + dz * dz > r * r || Math.abs(d.p.y - mp.y - 0.5) > 1.5) continue;
      const big = d.obj && d.s.x * d.s.y * d.s.z > 1.5; if (big && m.spec && m.spec.mass < 1) continue;
      d.sleep = false; d.rest = 0; nAwake++; const l = Math.hypot(dx, dz) || 1, k = Math.min(sp, 14) * (big ? 0.35 : 0.9);
      d.v.set(dx / l * k * 0.6 + mv.x * 0.5 * (big ? 0.3 : 1), 1 + Math.random() * 1.5 * (big ? 0.3 : 1), dz / l * k * 0.6 + mv.z * 0.5 * (big ? 0.3 : 1)); d.w.set(R(6), R(6), R(6));
      if (m.spec && big) { m.vel.multiplyScalar(0.92); }
    }
  }
}
G.debris = { burst, piece, release, clear, stats, count: () => nOn, get pieces() { return P; }, caps: () => [cap(), mcap()] };
