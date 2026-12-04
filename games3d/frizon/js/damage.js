// Vehicle damage: crumple zones (bent metal that never reaches the cabin, the seats or the wheels), parts that come off
// (bumpers, bonnet / boot lid, doors, mirrors, wheels), shattering glass, lights going out, handling that follows the damage,
// rollovers, aircraft that break apart and helicopters that lose rotor / tail. Everything is per vehicle and lazy: nothing
// is cloned or computed until a vehicle is actually hit. The per-model facts (cabin box, which triangles are the bonnet…)
// are worked out once per model from the merged meshes (js/assets.js).
import { THREE, clamp } from './util.js';
import { G } from './state.js';
import { T, info } from './assets.js';
import * as fx from './fx.js';
import { sfx } from './audio.js';
import { burst, piece, release } from './debris.js';

const inv = new THREE.Matrix4(), rel = new THREE.Matrix4(), relI = new THREE.Matrix4(), box = new THREE.Box3(), cP = new THREE.Vector3(), nP = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion();
const charred = new THREE.MeshStandardMaterial({ color: 0x1a1816, roughness: 1 });
export const LIM = 0.95;   // never further than this from the factory shape (metres)
const TPL = new Map();
const R = (a = 1) => (Math.random() - 0.5) * 2 * a;
function meshOf(node, flag) { let m = null; if (node) node.traverse(o => { if (!m && o.isMesh && o.userData[flag]) m = o; }); return m; }
const BOOT = { car_sedan: 1, car_police: 1, car_muscle: 1, car_sport: 1 };   // models with a separate boot lid (built cars say so in userData.boot, js/racecars.js)

// ---------- per model facts ----------
export function tplOf(v) {
  const model = v.spec.model; let t = TPL.get(model); if (t) return t;
  const root = T[model], inf = info[model]; root.updateMatrixWorld(true);
  t = { car: v.kind === 'car', wheels: [], parts: {}, panes: {}, mirror: [null, null], cab: null, inf };
  TPL.set(model, t);
  for (const n of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr', 'wheel_f', 'wheel_r']) { const w = root.getObjectByName(n); if (w) { box.setFromObject(w); t.wheels.push({ x: w.position.x, y: w.position.y, z: w.position.z, r: (box.max.y - box.min.y) / 2, tw: (box.max.x - box.min.x) / 2 }); } }
  const body = root.getObjectByName('body'), bm = meshOf(body, 'veh'), bgl = meshOf(body, 'glass');
  if (!bm || !bm.geometry.index) return t;
  let gz0 = 1e9, gz1 = -1e9, gy0 = 1e9, gy1 = -1e9;
  if (bgl) {
    const Q = bgl.geometry.attributes.position.array, I = bgl.geometry.index.array; for (let i = 0; i < Q.length; i += 3) { gz0 = Math.min(gz0, Q[i + 2]); gz1 = Math.max(gz1, Q[i + 2]); gy0 = Math.min(gy0, Q[i + 1]); gy1 = Math.max(gy1, Q[i + 1]); }
    const P = { front: [], rear: [], left: [], right: [], top: [] }, C = {};
    for (let k = 0; k < I.length / 3; k++) { const n = triN(Q, I, k), c = triC(Q, I, k), key = n[2] > 0.3 && c[2] > 0 ? 'front' : n[2] < -0.3 ? 'rear' : n[0] > 0.45 ? 'left' : n[0] < -0.45 ? 'right' : 'top'; P[key].push(k); (C[key] ||= [0, 0, 0, 0]); C[key][0] += c[0]; C[key][1] += c[1]; C[key][2] += c[2]; C[key][3]++; }
    for (const k in P) if (P[k].length) t.panes[k] = { tris: P[k], c: [C[k][0] / C[k][3], C[k][1] / C[k][3], C[k][2] / C[k][3]] };
  }
  const s = v.spec.seat, hw = inf.max.x;
  if (t.car && bgl) t.cab = { F: gz1 - 0.12, R: Math.min(Math.max(gz0 + 0.1, s[2] - 1.7), root.userData.cabR ?? 1e9), side: Math.abs(s[0]) + 0.3, head: gy1 - 0.05, belt: gy0, roof: gy1, sx: Math.abs(s[0]), sz: s[2] };
  t.yDef = t.cab ? (t.wheels[0].y + t.cab.belt) / 2 : inf.max.y * 0.45;
  if (!t.car || !bgl) return t;
  // body triangles: bonnet / boot lid (painted, facing up, in front of / behind the glasshouse), bumpers (lowest front / rear slab)
  const g = bm.geometry, P = g.attributes.position.array, F = g.attributes.vinfo.array, I = g.index.array, nt = I.length / 3;
  const L = { bonnet: [], boot: [], bumperF: [], bumperR: [] };
  for (let k = 0; k < nt; k++) {
    const c = triC(P, I, k), n = triN(P, I, k), i0 = I[k * 3], paint = F[i0 * 4] > 0.5, glow = F[i0 * 4 + 3] > 0;
    if (paint && n[1] > 0.45 && c[2] > gz1 - 0.02 && c[1] > gy0 - 0.4 && Math.abs(c[0]) < hw - 0.04) L.bonnet.push(k);
    else if ((BOOT[model] || root.userData.boot) && paint && n[1] > 0.45 && c[2] < gz0 + 0.02 && c[1] > gy0 - 0.4 && Math.abs(c[0]) < hw - 0.04) L.boot.push(k);
    else if (!glow && c[2] > inf.max.z - 0.3 && c[1] < gy0 - 0.22 && c[1] > 0.12) L.bumperF.push(k);
    else if (!glow && c[2] < inf.min.z + 0.3 && c[1] < gy0 - 0.22 && c[1] > 0.12) L.bumperR.push(k);
  }
  for (const k in L) {
    if (L[k].length < 6) continue; let y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const tr of L[k]) for (let e = 0; e < 3; e++) { const i = I[tr * 3 + e] * 3; y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]); z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); }
    t.parts[k] = { tris: L[k], y0, y1, z0, z1, hz: k === 'boot' ? z1 : z0 };   // hinge: rear edge of the bonnet, front edge of the boot lid
  }
  // dark engine bay / boot well hidden inside the shell: what you see when a panel has come off
  const wy = t.wheels[0].y, add = [];
  if (t.parts.bonnet) add.push([-(hw - 0.2), wy, gz1 - 0.25, hw - 0.2, t.parts.bonnet.y0 - 0.05, inf.max.z - 0.32]);
  if (t.parts.boot) add.push([-(hw - 0.2), wy, inf.min.z + 0.32, hw - 0.2, t.parts.boot.y0 - 0.05, gz0 + 0.25]);
  if (add.length) addBoxes(g, add);
  // door mirrors: the triangles that stick out furthest from each door
  for (const [i, n] of [[0, 'door_l'], [1, 'door_r']]) {
    const dm = meshOf(root.getObjectByName(n), 'veh'); if (!dm || !dm.geometry.index) continue;
    const Q = dm.geometry.attributes.position.array, J = dm.geometry.index.array; let mx = 0; for (let k = 0; k < Q.length; k += 3) mx = Math.max(mx, Math.abs(Q[k]));
    const tr = []; for (let k = 0; k < J.length / 3; k++) if (Math.abs(triC(Q, J, k)[0]) > mx - 0.07) tr.push(k);
    if (tr.length && tr.length < 60) t.mirror[i] = tr;
  }
  return t;
}
const _c = [0, 0, 0], _n = [0, 0, 0];
function triC(P, I, k) { const a = I[k * 3] * 3, b = I[k * 3 + 1] * 3, c = I[k * 3 + 2] * 3; _c[0] = (P[a] + P[b] + P[c]) / 3; _c[1] = (P[a + 1] + P[b + 1] + P[c + 1]) / 3; _c[2] = (P[a + 2] + P[b + 2] + P[c + 2]) / 3; return _c; }
function triN(P, I, k) {
  const a = I[k * 3] * 3, b = I[k * 3 + 1] * 3, c = I[k * 3 + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
  let x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx; const l = Math.hypot(x, y, z) || 1; _n[0] = x / l; _n[1] = y / l; _n[2] = z / l; return _n;
}
function addBoxes(g, boxes) {   // append dark boxes to a merged vehicle geometry (once per model)
  const A = {}; for (const k in g.attributes) A[k] = Array.from(g.attributes[k].array);
  const idx = Array.from(g.index.array);
  for (const [x0, y0, z0, x1, y1, z1] of boxes) {
    const F = [[[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]], [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]], [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]]];
    for (const f of F) {
      const b = A.position.length / 3;
      for (let j = 0; j < 4; j++) { A.position.push(...f[j]); A.normal.push(...f[4]); if (A.color) A.color.push(0.09, 0.09, 0.1); if (A.vinfo) A.vinfo.push(0, 0.85, 0.3, 0); if (A.uv) A.uv.push(0, 0); }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }
  for (const k in A) g.setAttribute(k, new THREE.Float32BufferAttribute(A[k], g.attributes[k].itemSize));
  g.setIndex(idx); g.computeBoundingSphere(); g.computeBoundingBox();
}

// ---------- per vehicle state ----------
function D(v) {
  return v.dmg ||= { front: 0, rear: 0, left: 0, right: 0, roof: 0, wd: [0, 0, 0, 0], wheel: [0, 0, 0, 0], door: [0, 0], hang: [0, 0], mirror: [0, 0], lid: {}, off: {}, glass: {}, lights: 0, maxK: 1, accK: 1, pull: 0, tiltP: 0, tiltR: 0, sag: 0, lostN: 0, flyT: 0, roll: 0, rollW: 0, rollHit: 0 };
}
function own(v, m) {
  let g = m.geometry; if (g.userData.own) return g;
  const o = g; g = m.geometry = o.clone(); g.userData = { own: true, orig: new Float32Array(o.attributes.position.array), src: o }; (v.dentGeos ||= []).push(g); return g;
}
function killTris(g, list) { const I = g.index.array; for (const k of list) { I[k * 3 + 1] = I[k * 3 + 2] = I[k * 3]; } g.index.needsUpdate = true; }
// a new mesh made of some triangles of a vehicle mesh, in that mesh's frame shifted by -o
function partMesh(m, list, ox = 0, oy = 0, oz = 0) {
  const g = m.geometry, I = g.index.array, A = g.attributes, out = {}, n = list.length * 3;
  for (const k in A) out[k] = new Float32Array(n * A[k].itemSize);
  let j = 0;
  for (const tr of list) for (let e = 0; e < 3; e++, j++) { const i = I[tr * 3 + e]; for (const k in A) { const s = A[k].itemSize; for (let c = 0; c < s; c++) out[k][j * s + c] = A[k].array[i * s + c] - (k === 'position' ? (c === 0 ? ox : c === 1 ? oy : oz) : 0); } }
  const ng = new THREE.BufferGeometry(); for (const k in out) ng.setAttribute(k, new THREE.BufferAttribute(out[k], A[k].itemSize)); ng.computeBoundingSphere();
  const me = new THREE.Mesh(ng, m.material); me.castShadow = true; return me;
}
const worldOf = (v, me) => { v.chassis.updateWorldMatrix(true, false); me.applyMatrix4(v.chassis.matrixWorld); return me; };
function fling(v, obj, o = {}) {   // hand a detached part to the debris system
  const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), sd = o.side || 0;
  v2.copy(v.vel).multiplyScalar(o.k ?? 0.8); v2.x += cy * sd * (o.out ?? 3) + R(1.5); v2.z += -sy * sd * (o.out ?? 3) + R(1.5); v2.y += o.up ?? 3;
  return piece(obj, { vel: v2, spin: o.spin || v1.set(R(5), R(5), R(5)), life: o.life ?? 30, big: o.big ?? 0, smoke: o.smoke || 0, done: o.done, bounce: o.bounce ?? 0.3, fr: o.fr });
}

// ---------- denting ----------
// world contact (wy null = a bit below the window line), push direction (unit world vector), depth in metres
export function dentWorld(v, wx, wy, wz, dx, dy, dz, depth) {
  if (v.destroyed || depth <= 0 || G.now - (v.dentT ?? -9) < 0.1) return; v.dentT = G.now;
  const t = tplOf(v), inf = t.inf; v.chassis.updateWorldMatrix(true, false); inv.copy(v.chassis.matrixWorld).invert();
  cP.set(wx, wy ?? v.pos.y + t.yDef, wz).applyMatrix4(inv); if (wy == null) cP.y = t.yDef;
  cP.x = clamp(cP.x, inf.min.x, inf.max.x); cP.y = clamp(cP.y, inf.min.y, inf.max.y); cP.z = clamp(cP.z, inf.min.z, inf.max.z);
  nP.set(dx, dy, dz).transformDirection(inv); if (nP.lengthSq() < 1e-6) return;
  dentLocal(v, cP, nP, depth);
}
export function dentLocal(v, c, n, depth) {
  const t = tplOf(v), d = D(v); depth = Math.min(depth, LIM);
  const zone = n.z < -0.55 ? 'front' : n.z > 0.55 ? 'rear' : n.x < -0.55 ? 'left' : n.x > 0.55 ? 'right' : n.y < -0.5 ? 'roof' : c.z > 0 ? 'front' : 'rear';
  d[zone] += depth;
  if (v.pos.distanceToSquared(G.camera.position) < 160 * 160) deform(v, t, c, n, depth);
  parts(v, t, d, c, n, depth, zone);
  handling(v, d);
}
function deform(v, t, c, n, depth) {
  const Rr = 0.55 + depth * 1.3, R2 = Rr * Rr, reach = depth * 1.5 + 0.8, cab = t.cab, W = t.wheels, lostW = v.dmg.wheel;
  const px = Math.abs(n.y) > 0.7 ? 1 : 0, py = 1 - px;   // buckle across the push
  let lights = 0;
  v.chassis.updateWorldMatrix(true, true); inv.copy(v.chassis.matrixWorld).invert();
  v.chassis.traverse(m => {
    if (!m.isMesh || !m.userData.veh) return;
    rel.multiplyMatrices(inv, m.matrixWorld); let g = m.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
    v1.copy(g.boundingSphere.center).applyMatrix4(rel); if (v1.distanceTo(c) > g.boundingSphere.radius + Rr + reach) return;
    relI.copy(rel).invert(); g = own(v, m);
    const e = rel.elements, f = relI.elements, P = g.attributes.position.array, O = g.userData.orig, C = g.attributes.color && g.attributes.color.array, F = g.attributes.vinfo && g.attributes.vinfo.array; let hit = false;
    for (let i = 0, nv = P.length / 3; i < nv; i++) {
      const k = i * 3, x = P[k], y = P[k + 1], z = P[k + 2];
      const pcx = e[0] * x + e[4] * y + e[8] * z + e[12], pcy = e[1] * x + e[5] * y + e[9] * z + e[13], pcz = e[2] * x + e[6] * y + e[10] * z + e[14];
      const rx = pcx - c.x, ry = pcy - c.y, rz = pcz - c.z, a = rx * n.x + ry * n.y + rz * n.z, lat2 = rx * rx + ry * ry + rz * rz - a * a;
      if (lat2 >= R2 || a > reach) continue;
      const ox = O[k], oy = O[k + 1], oz = O[k + 2], ocx = e[0] * ox + e[4] * oy + e[8] * oz + e[12], ocy = e[1] * ox + e[5] * oy + e[9] * oz + e[13], ocz = e[2] * ox + e[6] * oy + e[10] * oz + e[14];
      let wl = 1 - lat2 / R2; wl *= wl; let wa = a <= 0 ? 1 : 1 - a / reach; wa *= wa;
      const s = depth * wl * wa * (0.82 + 0.18 * Math.sin(ocx * 5.3 + ocz * 3.1) * Math.sin(ocy * 6.7 + ocz * 2.3)), b = Math.sin(ocx * 7.1 + ocy * 5.3 + ocz * 9.7) * 0.16 * s;
      let qx = pcx + n.x * s + px * b, qy = pcy + n.y * s + py * b, qz = pcz + n.z * s;
      // never further than LIM from the factory shape
      let tx = qx - ocx, ty = qy - ocy, tz = qz - ocz; const tl = Math.hypot(tx, ty, tz); if (tl > LIM) { const q = LIM / tl; tx *= q; ty *= q; tz *= q; qx = ocx + tx; qy = ocy + ty; qz = ocz + tz; }
      if (cab) {   // the cabin keeps its shape where people sit
        if (ocz < cab.F && ocz > cab.R && ocy > 0.2 && ocy < cab.roof + 0.25) {
          if (ocx > 0) qx = Math.max(qx, Math.min(ocx, cab.side)); else qx = Math.min(qx, Math.max(ocx, -cab.side));
          const head = (Math.abs(ocx - cab.sx) < 0.3 || (v.passengers && Math.abs(ocx + cab.sx) < 0.3)) && Math.abs(ocz - cab.sz) < 0.5;   // the driver's (and an online passenger's) head room
          qy = Math.max(qy, Math.min(ocy, head ? cab.head : cab.belt + 0.12));
        }
        if (ocz >= cab.F) qz = Math.max(qz, Math.min(ocz, cab.F)); else if (ocz <= cab.R) qz = Math.min(qz, Math.max(ocz, cab.R));
      }
      for (let w = 0; w < W.length; w++) {   // the bodywork folds around the wheels, never into them
        if (lostW[w] === 2) continue; const wh = W[w]; if (Math.abs(qx - wh.x) > wh.tw + 0.08) continue;
        const dy = qy - wh.y, dz = qz - wh.z, dd = Math.hypot(dy, dz), rr = wh.r + 0.05; if (dd >= rr) continue;
        if (dd < 1e-3) qy = wh.y + rr; else { qy = wh.y + dy / dd * rr; qz = wh.z + dz / dd * rr; }
      }
      if (qy < 0.06) qy = 0.06;
      P[k] = f[0] * qx + f[4] * qy + f[8] * qz + f[12]; P[k + 1] = f[1] * qx + f[5] * qy + f[9] * qz + f[13]; P[k + 2] = f[2] * qx + f[6] * qy + f[10] * qz + f[14]; hit = true;
      const ww = wl * wa;
      if (C) { if (F && F[i * 4] > 0.02) { const q = Math.min(1, 0.6 * ww + 0.2); C[k] += (0.3 - C[k]) * q; C[k + 1] += (0.3 - C[k + 1]) * q; C[k + 2] += (0.31 - C[k + 2]) * q; } else { const q = 1 - 0.32 * ww; C[k] *= q; C[k + 1] *= q; C[k + 2] *= q; } }   // scraped paint shows grey metal
      if (F) { const j = i * 4; F[j] *= 1 - 0.25 * ww; F[j + 1] = Math.min(1, F[j + 1] + 0.4 * ww); if (F[j + 3] > 0 && ww > 0.2 && depth > 0.06) { F[j + 3] = 0; if (C) { C[k] = C[k + 1] = C[k + 2] = 0.12; } lights++; } }
    }
    if (hit) { g.attributes.position.needsUpdate = true; if (C) g.attributes.color.needsUpdate = true; if (F) g.attributes.vinfo.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere(); }
  });
  if (lights > 4) { v.chassis.localToWorld(v1.copy(c)); burst(v1, null, 5, { shape: 'glass', size: 0.09, speed: 3, col: [0xfff4d0, 0xff3020, 0xffffff], life: 8 }); }
}

// ---------- parts ----------
function parts(v, t, d, c, n, depth, zone) {
  if (t.car && t.cab) {
    if (d.front >= 0.35) shatter(v, t, 'front'); if (d.rear >= 0.35) shatter(v, t, 'rear');
    if (d.left >= 0.12) { shatter(v, t, 'left'); doorGlass(v, 0); } if (d.right >= 0.12) { shatter(v, t, 'right'); doorGlass(v, 1); }
    if (d.roof >= 0.12) { for (const k of ['front', 'rear', 'left', 'right', 'top']) shatter(v, t, k); doorGlass(v, 0); doorGlass(v, 1); }
    if (zone === 'front' && depth > 0.15 && c.y > t.cab.belt) shatter(v, t, 'front');
    if (d.front >= 0.3) bodyPart(v, t, 'bumperF'); if (d.rear >= 0.3) bodyPart(v, t, 'bumperR');
    if (d.front >= 0.2) lid(v, t, 'bonnet', d.front >= 0.55 || (d.lid.bonnet && zone === 'front' && depth > 0.22));
    if (d.rear >= 0.2) lid(v, t, 'boot', d.rear >= 0.55 || (d.lid.boot && zone === 'rear' && depth > 0.22));
    if (d.left >= 0.1) mirror(v, t, 0); if (d.right >= 0.1) mirror(v, t, 1);
    if (d.left >= 0.15 || d.front >= 0.7) hang(v, 0); if (d.right >= 0.15 || d.front >= 0.7) hang(v, 1);
    if (d.left >= 0.42 || (zone === 'left' && d.hang[0] && depth > 0.25)) doorOff(v, 0); if (d.right >= 0.42 || (zone === 'right' && d.hang[1] && depth > 0.25)) doorOff(v, 1);
  }
  if (v.wheels.length === 4 && zone !== 'roof') for (let i = 0; i < 4; i++) {
    const w = t.wheels[i], dd = Math.hypot(w.x - c.x, w.z - c.z); if (dd > 1.1 || d.wheel[i] === 2) continue;
    d.wd[i] += depth * (1 - dd / 1.1);
    if (d.wd[i] >= 0.6) wheelOff(v, i); else if (d.wd[i] >= 0.26 && !d.wheel[i]) { d.wheel[i] = 1; }
  }
  if (v.wheels.length === 2 && depth > 0.15 && !d.wheel[0]) d.wheel[0] = 1;   // a bent front wheel on a two-wheeler
}
function shatter(v, t, key) {
  const d = D(v); if (d.glass[key] || !t.panes[key]) return; d.glass[key] = 1;
  const gm = meshOf(v.chassis.getObjectByName('body'), 'glass'); if (!gm) return;
  const g = own(v, gm); killTris(g, t.panes[key].tris);
  const c = t.panes[key].c; v.chassis.localToWorld(v1.set(c[0], c[1], c[2]));
  glassFx(v, v1);
}
function glassFx(v, p) {
  burst(p, null, 14, { shape: 'glass', size: 0.14, speed: 3.5, up: 2, col: [0xd8eef6, 0xbfdbe6, 0xffffff], life: 10, vel: v.vel });
  for (let i = 0; i < 8; i++) fx.spawn(p.x, p.y, p.z, R(3), Math.random() * 3, R(3), 0.5, 0.08, 0, 0.85, 0.95, 1, 1, 14);
  sfx.ping(G.camera.position.distanceTo(p)); sfx.thud(G.camera.position.distanceTo(p));
}
function doorGlass(v, i) {
  const d = D(v), dn = v.doors[i]; if (!dn || d.glass['door' + i]) return; d.glass['door' + i] = 1;
  const gm = meshOf(dn, 'glass'); if (!gm) return; gm.visible = false; gm.getWorldPosition(v1); glassFx(v, v1);
}
// bullets: the pane nearest to where it hit
export function bulletHit(v, p) {
  const t = tplOf(v); if (!t.cab) return;
  v.chassis.updateWorldMatrix(true, false); inv.copy(v.chassis.matrixWorld).invert(); v1.copy(p).applyMatrix4(inv);
  let best = null, bd = 1.0;
  for (const k in t.panes) { const c = t.panes[k].c, dd = Math.hypot(c[0] - v1.x, c[1] - v1.y, c[2] - v1.z); if (dd < bd) { bd = dd; best = k; } }
  if (best && Math.random() < 0.6) shatter(v, t, best);
  else if (Math.abs(v1.x) > t.inf.max.x - 0.4 && v1.z < t.cab.F && v1.z > t.cab.R && v1.y > t.cab.belt && Math.random() < 0.5) doorGlass(v, v1.x > 0 ? 0 : 1);
}
function bodyPart(v, t, key) {
  const d = D(v), P = t.parts[key]; if (!P || d.off[key]) return; d.off[key] = 1;
  const bm = meshOf(v.chassis.getObjectByName('body'), 'veh'), g = own(v, bm), me = worldOf(v, partMesh(bm, P.tris)); killTris(g, P.tris);
  fling(v, me, { k: 0.6, up: 2, out: 0, life: 25, done: o => o.geometry.dispose() });
  v.chassis.localToWorld(v1.set(0, 0.5, key === 'bumperF' ? t.inf.max.z : t.inf.min.z)); fx.sparks(v1, 10);
  burst(v1, null, 4, { size: 0.12, col: [0x222222, v.color ?? 0x888888], speed: 3 });
}
function lid(v, t, key, off) {
  const d = D(v), P = t.parts[key]; if (!P || d.off[key]) return;
  let me = d.lid[key];
  if (!me) {   // pops up on its hinge
    const bm = meshOf(v.chassis.getObjectByName('body'), 'veh'), g = own(v, bm);
    me = partMesh(bm, P.tris, 0, P.y1, P.hz); me.position.set(0, P.y1, P.hz); me.userData.lidS = key === 'bonnet' ? -1 : 1; me.userData.lidA = 0.35 + Math.random() * 0.25;
    killTris(g, P.tris); v.chassis.add(me); d.lid[key] = me; sfx.crash(0.3, G.camera.position.distanceTo(v.pos));
  }
  if (off) lidOff(v, key);
}
function lidOff(v, key) {
  const d = D(v), me = d.lid[key]; if (!me || d.off[key]) return; d.off[key] = 1; d.lid[key] = null;
  fling(v, me, { k: 0.75, up: 7, out: 0, spin: v1.set(R(8), R(2), R(2)), life: 30, bounce: 0.35, done: o => o.geometry.dispose() });
}
function mirror(v, t, i) {
  const d = D(v); if (d.mirror[i] || !t.mirror[i] || !v.doors[i] || v.doors[i].userData.off) return; d.mirror[i] = 1;
  const dm = meshOf(v.doors[i], 'veh'), g = own(v, dm); dm.updateWorldMatrix(true, false);
  const me = partMesh(dm, t.mirror[i]); me.applyMatrix4(dm.matrixWorld); killTris(g, t.mirror[i]);
  fling(v, me, { side: i ? -1 : 1, out: 2, up: 2, life: 15, done: o => o.geometry.dispose() });
}
function hang(v, i) { const d = D(v); if (d.hang[i] || !v.doors[i] || v.doors[i].userData.off) return; d.hang[i] = 0.55 + Math.random() * 0.45; sfx.door(); }
function doorOff(v, i) {
  const d = D(v), dn = v.doors[i]; if (!dn || dn.userData.off) return;
  dn.userData.off = true; dn.userData.home ||= { p: dn.position.clone(), q: dn.quaternion.clone() };
  dn.traverse(m => { if (m.isMesh && m.geometry.userData.own) m.geometry.userData.fly = true; });
  fling(v, dn, { side: i ? -1 : 1, out: 4, up: 3.5, life: 35, big: 0.5, done: o => backHome(v, o) });
  d.door[i] = 2; sfx.crash(0.5, G.camera.position.distanceTo(v.pos));
}
function backHome(v, o) {   // a part's debris life is over: drop its own (dented) geometry, keep the node for a later repair
  o.traverse(m => { if (m.isMesh && m.geometry.userData.own && m.geometry.userData.fly) { const g = m.geometry; m.geometry = g.userData.src; g.dispose(); if (v.dentGeos) { const k = v.dentGeos.indexOf(g); if (k >= 0) v.dentGeos.splice(k, 1); } } });
  o.userData.gone = true;
}
function wheelOff(v, i) {
  const d = D(v), w = v.wheels[i]; if (!w || w.userData.off) return;
  w.userData.off = true; w.userData.home ||= { p: w.position.clone(), q: w.quaternion.clone() }; d.wheel[i] = 2;
  const sd = w.position.x > 0 ? 1 : -1, sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
  fling(v, w, { side: sd, out: 3, up: 2.5, k: 0.9, spin: v1.set(cy * v.speed * 2, R(2), -sy * v.speed * 2), life: 35, bounce: 0.45, fr: 1.5, done: o => { o.userData.gone = true; } });
  w.getWorldPosition(v1); fx.sparks(v1, 14); sfx.crash(0.6, G.camera.position.distanceTo(v1));
}
function handling(v, d) {
  let lost = 0, pull = 0, tp = 0, tr = 0, bent = 0;
  const t = tplOf(v);
  for (let i = 0; i < v.wheels.length; i++) {
    const s = t.wheels[i] ? (t.wheels[i].x > 0 ? 1 : -1) : 0, f = t.wheels[i] && t.wheels[i].z > 0 ? 1 : -1;
    if (d.wheel[i] === 2) { lost++; pull += s * 0.28; tp += f * 0.11; tr -= s * 0.09; }
    else if (d.wheel[i] === 1) { bent++; pull += s * 0.07 * (i % 2 ? -1 : 1); }
  }
  d.lostN = lost; d.pull = pull; d.tiltP = tp; d.tiltR = tr; d.sag = lost * 0.05;
  d.maxK = (1 - Math.min(0.45, d.front * 0.5)) * (lost === 1 ? 0.55 : lost >= 2 ? 0.18 : 1) * (bent ? 0.92 : 1);
  d.accK = (1 - Math.min(0.4, d.front * 0.4)) * (lost === 1 ? 0.6 : lost >= 2 ? 0.25 : 1);
}

// called from Vehicle.update while a vehicle carries damage
export function stepDamage(v, dt) {
  const d = v.dmg, sp = v.speed;
  for (let i = 0; i < 2; i++) if (d.hang[i] && v.doors[i] && !v.doors[i].userData.off) {
    v.doorT[i] = Math.max(v.doorT[i], d.hang[i]); v.doorA[i] = Math.max(v.doorA[i], d.hang[i] * 0.8);
    if (sp > 28) { d.flyT += dt; if (d.flyT > 1.2) { doorOff(v, i); d.flyT = 0; } }
  }
  for (const k in d.lid) { const me = d.lid[k]; if (!me) continue; me.rotation.x = me.userData.lidS * (me.userData.lidA + Math.sin(G.now * 23) * 0.04 * Math.min(1, sp / 25)); if (sp > 30 && k === 'bonnet') { d.flyT += dt; if (d.flyT > 1) { lidOff(v, k); d.flyT = 0; } } }
  if (d.lostN && sp > 3 && v.onGround && Math.random() < dt * 25) { for (let i = 0; i < 4; i++) if (d.wheel[i] === 2) { const w = tplOf(v).wheels[i]; v.chassis.localToWorld(v1.set(w.x, 0.1, w.z)); fx.sparks(v1, 3); } }
  // rollover: the body turns over once about its long axis while it slides
  if (d.rollW) {
    d.roll += d.rollW * dt; const a = d.roll;
    if (d.rollHit === 0 && Math.abs(a) > 1.4) { d.rollHit = 1; dentLocal(v, v1.set(Math.sign(a) * -tplOf(v).inf.max.x, tplOf(v).yDef, 0), v2.set(Math.sign(a), 0, 0), 0.2); sfx.crash(0.6, G.camera.position.distanceTo(v.pos)); }
    if (d.rollHit === 1 && Math.abs(a) > 2.9) { d.rollHit = 2; dentLocal(v, v1.set(-0.35, tplOf(v).cab ? tplOf(v).cab.roof + 0.05 : tplOf(v).inf.max.y, -0.2), v2.set(0.15, -1, 0).normalize(), 0.4 + Math.min(0.3, sp * 0.015)); fx.sparks(v.pos, 16); sfx.crash(0.8, G.camera.position.distanceTo(v.pos)); }
    if (Math.abs(a) >= Math.PI * 2) { d.roll = 0; d.rollW = 0; d.rollHit = 0; sfx.crash(0.5, G.camera.position.distanceTo(v.pos)); }
  }
}
export function startRoll(v, dir) { const d = D(v); if (d.rollW || v.kind !== 'car') return; d.rollW = dir * (5 + Math.random() * 2); d.rollHit = 0; v.vel.y = Math.max(v.vel.y, 5); v.onGround = false; }

// ---------- repair: everything back ----------
export function repairParts(v) {
  const d = v.dmg || D(v);
  for (const k in d.lid) { const me = d.lid[k]; if (me) { v.chassis.remove(me); me.geometry.dispose(); } }
  for (let i = 0; i < 2; i++) { const dn = v.doors[i]; if (dn && dn.userData.off) { release(dn); if (dn.parent) dn.parent.remove(dn); backHome(v, dn); const h = dn.userData.home; dn.position.copy(h.p); dn.quaternion.copy(h.q); v.chassis.add(dn); dn.userData.off = dn.userData.gone = false; } v.doorA[i] = v.doorT[i] = 0; }
  for (const w of v.wheels) if (w.userData.off) { release(w); if (w.parent) w.parent.remove(w); const h = w.userData.home; w.position.copy(h.p); w.quaternion.copy(h.q); v.group.add(w); w.userData.off = w.userData.gone = false; }
  for (const w of v.wheels) w.rotation.z = 0;
  v.group.traverse(o => { if (o.isMesh && o.userData.glass) o.visible = true; });
  for (const n of ['rotor_main', 'rotor_tail', 'gear', 'propeller']) { const o = v.group.userData['lost_' + n]; if (o) { release(o); if (o.parent) o.parent.remove(o); const h = o.userData.home; o.position.copy(h.p); o.quaternion.copy(h.q); h.parent.add(o); v.group.userData['lost_' + n] = null; } }
  v.rotorMain = v.group.getObjectByName('rotor_main'); v.rotorTail = v.group.getObjectByName('rotor_tail'); v.rotorLost = v.tailLost = v.gearLost = false; v.tipLost = 0; v.group.userData.tailGone = false; v.group.visible = true;
  v.dmg = null; v.chassis.position.set(0, 0, 0);
}

// ---------- aircraft ----------
const SECT = new Map();
function sectionsOf(v) {
  const model = v.spec.model; if (SECT.has(model)) return SECT.get(model);
  const root = T[model], bm = meshOf(root.getObjectByName('body'), 'veh'); if (!bm || !bm.geometry.index) { SECT.set(model, null); return null; }
  const g = bm.geometry, P = g.attributes.position.array, I = g.index.array, inf = info[model], L = inf.max.z - inf.min.z, heli = v.kind === 'heli';
  let fw = 0.4; for (let k = 0; k < I.length / 3; k++) { const c = triC(P, I, k); if (c[2] > inf.max.z - 0.12 * L) fw = Math.max(fw, Math.abs(c[0])); }
  fw = (v.spec.fus || fw) * 1.15; const mid = inf.min.z + L * 0.55, tz = inf.min.z + L * (heli ? 0.42 : 0.24), span = inf.max.x;
  const S = { nose: [], aft: [], wl: [], wr: [], tail: [], tipl: [], tipr: [] };
  for (let k = 0; k < I.length / 3; k++) {
    const c = triC(P, I, k), x = c[0];
    if (c[2] < tz && (heli || Math.abs(x) < span * 0.5)) S.tail.push(k);
    else if (!heli && Math.abs(x) > fw) { (x > 0 ? S.wl : S.wr).push(k); if (Math.abs(x) > span * 0.72) (x > 0 ? S.tipl : S.tipr).push(k); }
    else (c[2] > mid ? S.nose : S.aft).push(k);
  }
  const out = { list: [], tris: S };
  for (const k of ['nose', 'aft', 'wl', 'wr', 'tail']) if (S[k].length) { const me = partMesh(bm, S[k]); out.list.push({ k, geo: me.geometry }); }
  SECT.set(model, out); return out;
}
function detachNode(v, name, o = {}) {
  const n = v.group.getObjectByName(name); if (!n || !n.parent || v.group.userData['lost_' + name]) return null;
  n.userData.home ||= { p: n.position.clone(), q: n.quaternion.clone(), parent: n.parent };
  v.group.userData['lost_' + name] = n; fling(v, n, { k: 0.6, up: 4, out: 0, life: o.life ?? 40, spin: o.spin, big: 1, done: x => { x.userData.gone = true; } }); return n;
}
// the airframe comes apart: big sections, the gear and the rotors fly, plus a spray of small bits
export function breakup(v) {
  if (v.pos.distanceToSquared(G.camera.position) > 900 * 900) return false;
  const S = sectionsOf(v); if (!S) return false;
  v.group.updateWorldMatrix(true, true);
  const bm = meshOf(v.chassis.getObjectByName('body'), 'veh'), mat = bm ? bm.material : charred, big = v.spec.mass > 2.5;
  for (const s of S.list) {
    if (s.k === 'tail' && v.group.userData.tailGone) continue;
    const me = new THREE.Mesh(s.geo, s.k === 'nose' || s.k === 'aft' ? charred : mat); me.castShadow = true; me.applyMatrix4(v.chassis.matrixWorld);
    v2.copy(v.vel).multiplyScalar(0.45); v2.x += R(6); v2.z += R(6); v2.y += 3 + Math.random() * 5;
    piece(me, { vel: v2, spin: v1.set(R(2), R(2), R(2)), life: 60, big: 1, smoke: s.k === 'nose' || s.k === 'aft' ? 30 : 0, bounce: 0.12, fr: 2, keep: 1, done: () => {} });
  }
  for (const n of ['gear', 'rotor_main', 'rotor_tail', 'propeller']) detachNode(v, n, { spin: v1.set(R(4), n === 'rotor_main' ? 14 : R(4), R(4)) });
  v.pos.y += 0.5; v1.copy(v.pos); v1.y += 2;
  burst(v1, null, big ? 46 : 30, { size: big ? 0.8 : 0.45, sizeV: 0.8, col: [v.color ?? 0xdddddd, 0x2a2a2a, 0x6a6e72, 0x1a1816], speed: 14, up: 6, shape: 'plate', big: 0.4, vel: v.vel });
  burst(v1, null, 16, { size: 0.5, col: [0x1a1816, 0x333333], speed: 9, up: 4, shape: 'chunk', smoke: 6 });
  v.group.visible = false; return true;
}
// a hard but survivable landing: the gear (jets) or a wing tip (propeller planes) can go
export function hardLanding(v, sink, bank) {
  if (v.kind !== 'plane') return;
  if (v.gear && !v.gearLost && sink > v.spec.fl.sink * 0.8) { v.gearLost = true; detachNode(v, 'gear'); fx.sparks(v.pos, 24); }
  else if (!v.gear && !v.tipLost && bank > 0.24) {
    const S = sectionsOf(v); if (!S) return; const side = v.roll > 0 ? 'tipr' : 'tipl', tr = S.tris[side]; if (!tr.length) return;
    const bm = meshOf(v.chassis.getObjectByName('body'), 'veh'), g = own(v, bm), me = worldOf(v, partMesh(bm, tr)); killTris(g, tr);
    v.tipLost = side === 'tipl' ? 1 : -1; fling(v, me, { k: 0.5, up: 3, life: 40, done: o => o.geometry.dispose() }); fx.sparks(v.pos, 20);
  }
}
// helicopter strikes: the blades shear off first, a harder hit takes the tail boom (it then spins)
export function heliStrike(v, imp) {
  if (v.kind !== 'heli' || v.destroyed) return;
  if (!v.rotorLost && v.rotor > 0.3 && imp > 6) { v.rotorLost = true; detachNode(v, 'rotor_main', { spin: v1.set(R(3), 16, R(3)) }); v.rotorMain = null; fx.sparks(v.pos, 20); sfx.crash(0.8, G.camera.position.distanceTo(v.pos)); }
  if (!v.group.userData.tailGone && imp > 10) {
    const S = sectionsOf(v); if (!S || !S.tris.tail.length) return; v.group.userData.tailGone = true;
    const bm = meshOf(v.chassis.getObjectByName('body'), 'veh'), g = own(v, bm), me = worldOf(v, partMesh(bm, S.tris.tail)); killTris(g, S.tris.tail);
    detachNode(v, 'rotor_tail'); v.rotorTail = null; v.tailLost = true; fling(v, me, { k: 0.5, up: 2, life: 40, big: 1, done: o => o.geometry.dispose() });
  }
}
// a boat or a bicycle: splinters / a bent wheel
export function splinter(v, p, imp) {
  if (v.kind === 'boat') burst(p, null, Math.min(18, imp * 1.5), { shape: 'plate', size: 0.3, col: [0xf2f2ee, v.color ?? 0xffffff, 0x8a6a48], speed: 3 + imp * 0.3, up: 3, life: 14 });
  else if (v.kind === 'cycle') { const d = D(v); d.wheel[0] = 1; handling(v, d); burst(p, null, 3, { shape: 'stick', size: 0.25, col: [0x333333, 0xaaaaaa], speed: 3 }); }
}
// whole vehicle blown up: lids and a door fly, all glass goes
export function blowParts(v) {
  const t = tplOf(v); if (!t.car || v.pos.distanceToSquared(G.camera.position) > 200 * 200) return;
  for (const k of ['front', 'rear', 'left', 'right', 'top']) if (t.panes[k]) { const d = D(v); if (!d.glass[k]) { d.glass[k] = 1; const gm = meshOf(v.chassis.getObjectByName('body'), 'glass'); if (gm) killTris(own(v, gm), t.panes[k].tris); } }
  v.group.traverse(o => { if (o.isMesh && o.userData.glass && o.parent && o.parent.name.startsWith('door')) o.visible = false; });
  v1.copy(v.pos); v1.y += 1; burst(v1, null, 18, { shape: 'glass', size: 0.14, speed: 9, col: [0xd8eef6, 0xffffff] });
  lid(v, t, 'bonnet', true); if (Math.random() < 0.6) lid(v, t, 'boot', true);
  doorOff(v, Math.random() < 0.5 ? 0 : 1); if (Math.random() < 0.4) doorOff(v, Math.random() < 0.5 ? 0 : 1);
}
