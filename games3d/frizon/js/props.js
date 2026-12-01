// Street furniture and nature react to hits: poles bend or fall over from the base, signs / meters / hydrants snap off
// (a hydrant then sprays), light things are knocked away and tumble as rigid debris (js/debris.js), fences burst into
// planks, small trees and palms snap, kiosks / bus shelters / billboards / water tanks break up into pieces and a rubble
// pile. Big trees and rocks stop you. A fallen prop is put back (instance + collider) later, out of sight.
import { THREE, clamp } from './util.js';
import { G } from './state.js';
import { groundY } from './terrain.js';
import { T } from './assets.js';
import * as fx from './fx.js';
import { sfx } from './audio.js';
import { burst, piece } from './debris.js';

const tips = [], M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), Z = new THREE.Matrix4().makeScale(0, 0, 0);
const axis = new THREE.Vector3(), dq = new THREE.Quaternion(), v1 = new THREE.Vector3();
const sprays = [], broken = [];
// mass (vehicle damage / slow-down), how it goes, energy (speed x vehicle mass) needed
const KIND = {
  cone: [0.1, 'knock', 0], trash_can: [0.3, 'knock', 0], bench: [0.6, 'knock', 0], mailbox: [0.4, 'knock', 0], parking_meter: [0.5, 'knock', 0], stop_sign: [0.5, 'knock', 0],
  hydrant: [1.2, 'knock', 0], bush: [0.1, 'bush', 0], cactus: [0.3, 'knock', 0], fence: [0.4, 'planks', 0], ac_unit: [0.6, 'knock', 0], planter: [2.5, 'shatter', 40],
  streetlight: [1.4, 'fall', 0], traffic_light: [1.6, 'fall', 0], street_tree: [1.8, 'fall', 16], palm: [2.2, 'fall', 22], tree_pine: [3, 'fall', 34], tree_oak: [4, 'fall', 60],
  dumpster: [2.5, 'knock', 18], newsstand: [2.4, 'shatter', 22], bus_stop: [2.2, 'shatter', 22], billboard: [2.5, 'fall', 30], water_tank: [3, 'shatter', 30], antenna: [0.8, 'fall', 8], rock: [9, 'none', 1e9],
};
export const propMass = c => c.meta && KIND[c.meta.type] ? KIND[c.meta.type][0] : 1;
const colCache = {};
function colsOf(type) {
  if (colCache[type]) return colCache[type]; const a = []; const t = T[type];
  if (t) t.traverse(o => { if (o.isMesh && o.material && o.material.color && a.length < 4) a.push(o.material.color.getHex()); });
  return colCache[type] = a.length ? a : [0x777777];
}
// c: the prop's collider (js/collide.js addCircle with meta), (vx, vz): velocity of what hit it, e: energy (speed x mass; omit = enough).
// Returns false when it held (a big tree, a kiosk hit too softly).
export function breakProp(c, vx, vz, e = 99, remote = false) {
  if (c.dead || !c.meta) return false;
  const m = c.meta, K = KIND[m.type] || [1, 'knock', 0]; if (K[1] === 'none' || e < K[2]) return false;
  if ((m.type === 'tree_oak' || m.type === 'tree_pine') && c.r > 0.42) return false;   // full-grown trees stop you
  c.dead = true;
  let yaw = 0, sc = 1, y = groundY(c.x, c.z);
  const rec = { c, mats: [], t: G.now, obj: null, back: false };
  if (m.ims && m.ims.length) {
    m.ims[0].getMatrixAt(m.i, M); M.decompose(P, Q, S); sc = S.x || 1; y = P.y; yaw = Math.atan2(2 * (Q.w * Q.y + Q.x * Q.z), 1 - 2 * (Q.y * Q.y + Q.x * Q.x));
    for (const im of m.ims) { const mm = new THREE.Matrix4(); im.getMatrixAt(m.i, mm); rec.mats.push(mm); im.setMatrixAt(m.i, Z); im.instanceMatrix.needsUpdate = true; }
  }
  if (m.type === 'fence') for (const o of G.collidersNear ? G.collidersNear(c.x, c.z, 2) : []) if (o.meta === m) o.dead = true;   // all three posts of the section
  broken.push(rec);
  if (!remote && G.onPropBroken) G.onPropBroken(c, vx, vz);
  const sp = Math.hypot(vx, vz) || 1, ux = vx / sp, uz = vz / sp, cols = colsOf(m.type), dist = G.camera.position.distanceTo(P.set(c.x, y + 0.8, c.z));
  fx.sparks(P, m.type === 'streetlight' || m.type === 'traffic_light' ? 16 : 5); sfx.crash(0.5, dist);
  if (m.type === 'hydrant') sprays.push({ x: c.x, y, z: c.z, t: 12 });
  if (dist > 300) return true;
  const tpl = T[m.type], k = K[1];
  if (k === 'bush') { burst(P, null, 8, { shape: 'plate', size: 0.25, col: [0x2f6a2a, 0x3d7a30], speed: 3, life: 8 }); return true; }
  if (k === 'planks') { P.y = y + 0.6; burst(P, v1.set(ux, 0.3, uz), 9, { shape: 'stick', size: 0.9, col: cols, speed: 2 + sp * 0.45, spread: 0.7, up: 3, life: 18 }); return true; }
  if (k === 'shatter') {
    const h = { bus_stop: 2.6, newsstand: 2.6, water_tank: 3.5, planter: 1 }[m.type] || 2; P.y = y + h * 0.5;
    burst(P, v1.set(ux * 0.6, 0.5, uz * 0.6), 18, { shape: 'plate', size: 0.5 * sc, sizeV: 0.8, col: cols, speed: 3 + sp * 0.25, spread: 0.9, up: 4, life: 25, big: 0.3 });
    burst(P, null, 8, { shape: 'chunk', size: 0.4, col: cols, speed: 3, life: 25 });
    if (m.type === 'bus_stop' || m.type === 'newsstand') burst(P, null, 14, { shape: 'glass', size: 0.18, col: [0xd8eef6, 0xffffff], speed: 4, life: 10 });
    for (let i = 0; i < 6; i++) fx.dust(c.x, y, c.z, 0.55, 0.52, 0.48);
    if (G.destruct) G.destruct.rubble(c.x, y, c.z, c.r * 1.2 + 0.6, cols, 0.5);
    return true;
  }
  if (!tpl) return true;
  const g = tpl.clone(true); g.position.set(c.x, y, c.z); g.rotation.y = yaw; g.scale.setScalar(sc); rec.obj = g;
  if (k === 'fall') {   // tips over about its base (a moderate hit on a light pole only bends it)
    const bend = (m.type === 'streetlight' || m.type === 'traffic_light') && e < 9 ? 0.35 + Math.random() * 0.25 : Math.PI / 2 - (m.type === 'palm' || m.type.startsWith('tree') ? 0.05 : 0);
    G.scene.add(g); tips.push({ g, vx: vx * 0.12, vz: vz * 0.12, vy: 0, ax: uz, az: -ux, w: 0.6 + Math.min(2.5, sp * 0.08), ang: 0, max: bend, rest: false, rec, h: (tpl.userData.h ||= new THREE.Box3().setFromObject(tpl).max.y) * sc, hit: false });
    if (m.type === 'palm' || m.type.startsWith('tree') || m.type === 'street_tree') { P.y = y + 1; burst(P, null, 6, { shape: 'stick', size: 0.5, col: [0x6a4a2a, 0x8a6a40], speed: 3, life: 12 }); }
    return true;
  }
  // knocked away: a tumbling rigid piece
  g.updateMatrixWorld(true);
  v1.set(vx * 0.8 + (Math.random() - 0.5) * 2, 2 + Math.min(6, sp * 0.2), vz * 0.8 + (Math.random() - 0.5) * 2);
  rec.obj = g; piece(g, { vel: v1, spin: new THREE.Vector3(uz * (3 + sp * 0.3), (Math.random() - 0.5) * 4, -ux * (3 + sp * 0.3)), life: 40, keep: 1, big: K[0] > 1 ? 0.5 : 0, bounce: 0.3, done: () => { rec.gone = true; } });
  return true;
}
G.breakProp = (c, vx, vz) => breakProp(c, vx, vz, Math.hypot(vx, vz) * 2);
G.breakPropRemote = (c, vx, vz) => breakProp(c, vx, vz, 99, true);
G.brokenProps = () => broken;

function restore(rec) {
  const m = rec.c.meta; rec.c.dead = false;
  if (m.ims) m.ims.forEach((im, k) => { if (rec.mats[k]) { im.setMatrixAt(m.i, rec.mats[k]); im.instanceMatrix.needsUpdate = true; } });
  if (m.type === 'fence' && G.collidersNear) for (const o of G.collidersNear(rec.c.x, rec.c.z, 2)) if (o.meta === m) o.dead = false;
  if (rec.obj && rec.obj.parent && rec.obj.parent === G.scene) G.scene.remove(rec.obj);
}
let restT = 0;
export function updateProps(dt) {
  for (let i = tips.length - 1; i >= 0; i--) {
    const d = tips[i], p = d.g.position;
    if (d.rec.back) { G.scene.remove(d.g); tips.splice(i, 1); continue; }
    if (d.rest) continue;
    d.vy -= 20 * dt; p.x += d.vx * dt; p.y += d.vy * dt; p.z += d.vz * dt;
    if (d.ang < d.max) { d.w += dt * 3.5 * Math.cos(d.ang); const st = Math.min(d.w * dt, d.max - d.ang); d.ang += st; axis.set(d.ax, 0, d.az); dq.setFromAxisAngle(axis, st); d.g.quaternion.premultiply(dq); }
    else if (!d.hit && d.max > 1) { d.hit = true; landHit(d); }
    const gy = groundY(p.x, p.z) + 0.05;
    if (p.y <= gy) { p.y = gy; d.vy = 0; const k = Math.min(1, dt * 5); d.vx -= d.vx * k; d.vz -= d.vz * k; if (d.ang >= d.max && Math.abs(d.vx) + Math.abs(d.vz) < 0.2) d.rest = true; }
  }
  for (let i = sprays.length - 1; i >= 0; i--) {
    const s = sprays[i]; s.t -= dt; if (s.t <= 0) { sprays.splice(i, 1); continue; }
    if (G.camera.position.distanceToSquared(P.set(s.x, s.y, s.z)) > 200 * 200) continue;
    for (let k = 0; k < 3; k++) fx.spawn(s.x, s.y + 0.3, s.z, (Math.random() - 0.5) * 2.5, 11 + Math.random() * 5, (Math.random() - 0.5) * 2.5, 1.4, 0.32, 0.5, 0.78, 0.86, 1, 0.5, 14);
  }
  // put fallen props back once nobody is looking (out of sight, far away)
  if (broken.length && (restT -= dt) < 0) {
    restT = 1; const pp = G.player.pos;
    for (let i = broken.length - 1; i >= 0; i--) {
      const r = broken[i]; if (G.now - r.t < 60) continue;
      if (Math.hypot(r.c.x - pp.x, r.c.z - pp.z) < 160) continue;
      if (r.obj && !r.gone && r.obj.parent && r.obj.parent !== G.scene) continue;   // still a live debris piece
      r.back = true; restore(r); broken.splice(i, 1);
    }
  }
}
// a falling pole / tree lands on whatever lies along it
function landHit(d) {   // (the fall direction is (-az, ax))
  const p = d.g.position, L = d.h, fx0 = -d.az, fz0 = d.ax;
  for (const v of G.vehicles) {
    if (!v.active || v.destroyed) continue;
    for (let s = 0.35; s <= 1; s += 0.2) {
      const x = p.x + fx0 * L * s, z = p.z + fz0 * L * s;
      if (Math.hypot(v.pos.x - x, v.pos.z - z) < v.spec.r * 0.8) { v.damage(10 + L * 2, false); if (v.dentWorld) v.dentWorld(x, v.pos.y + 3, z, 0, -1, 0, clamp(L * 0.04, 0.1, 0.45)); fx.sparks(v.pos, 8); sfx.crash(0.6, G.camera.position.distanceTo(v.pos)); return; }
    }
  }
  const pl = G.player; if (pl && !pl.vehicle && !pl.dead) for (let s = 0.35; s <= 1; s += 0.2) { const x = p.x + fx0 * L * s, z = p.z + fz0 * L * s; if (Math.hypot(pl.pos.x - x, pl.pos.z - z) < 0.8) { pl.damage(25); break; } }
}
export const brokenProps = () => broken;
