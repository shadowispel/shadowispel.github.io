// Ragdoll physics for the characters in rig.js.
// A body is 17 point masses (pelvis, spine, head, shoulders, elbows, hands, hips, knees, feet + one point in
// front of the chest that gives the torso volume) held together by distance constraints and solved with
// position based dynamics. It collides with the ground, roofs, walls, props and vehicles, and the skeleton
// of the skinned mesh is posed from the points every frame.
// The simulation runs in the character's own unscaled space (the group keeps its height / girth scale), so
// bone lengths always match the mesh.
import { THREE, clamp } from './util.js';
import { G } from './state.js';
import { info } from './assets.js';
import { supportY, resolveStatic } from './collide.js';

const HIPS = 0, CHEST = 1, NECK = 2, HEAD = 3, SHL = 4, ELL = 5, HAL = 6, SHR = 7, ELR = 8, HAR = 9, HPL = 10, KNL = 11, FTL = 12, HPR = 13, KNR = 14, FTR = 15, FRONT = 16, N = 17;
const RAD = [0.11, 0.11, 0.07, 0.105, 0.1, 0.06, 0.05, 0.1, 0.06, 0.05, 0.1, 0.07, 0.06, 0.1, 0.07, 0.06, 0.02];
const INVM = [0.4, 0.4, 0.8, 0.9, 0.7, 1.2, 1.6, 0.7, 1.2, 1.6, 0.6, 1.0, 1.3, 0.6, 1.0, 1.3, 0.6];
const SRC = [0, 1, 2, 2, 3, 4, 4, 5, 6, 6, 7, 8, 8, 9, 10, 10, 1];   // bone each point starts from (rig.js bone order)
const EQ = [[HIPS, CHEST], [CHEST, NECK], [HIPS, NECK], [SHL, SHR], [SHL, NECK], [SHR, NECK], [SHL, CHEST], [SHR, CHEST], [HPL, HPR], [HPL, HIPS], [HPR, HIPS], [HPL, CHEST], [HPR, CHEST],
  [SHL, HPL], [SHR, HPR], [SHL, HPR], [SHR, HPL], [FRONT, HIPS], [FRONT, NECK], [FRONT, SHL], [FRONT, SHR], [FRONT, HPL], [FRONT, HPR], [FRONT, CHEST],
  [NECK, HEAD], [SHL, ELL], [ELL, HAL], [SHR, ELR], [ELR, HAR], [HPL, KNL], [KNL, FTL], [HPR, KNR], [KNR, FTR]];
// [a, b, length]  length < 0: that fraction of the rest distance
const MIN = [[KNL, KNR, 0.17], [FTL, FTR, 0.14], [FTL, KNR, 0.13], [FTR, KNL, 0.13], [HAL, HIPS, 0.2], [HAR, HIPS, 0.2], [HAL, CHEST, 0.2], [HAR, CHEST, 0.2], [ELL, CHEST, 0.2], [ELR, CHEST, 0.2],
  [HAL, FRONT, 0.12], [HAR, FRONT, 0.12], [HAL, HEAD, 0.17], [HAR, HEAD, 0.17], [FTL, HPL, 0.33], [FTR, HPR, 0.33], [HAL, SHL, 0.22], [HAR, SHR, 0.22], [KNL, FRONT, 0.3], [KNR, FRONT, 0.3],
  [KNL, HPR, -0.95], [KNR, HPL, -0.95], [HEAD, CHEST, -0.93], [HEAD, SHL, -0.85], [HEAD, SHR, -0.85], [HEAD, FRONT, -0.8], [KNL, NECK, 0.45], [KNR, NECK, 0.45]];
const MAX = [[KNL, KNR, 0.75], [FTL, FTR, 1.3]];

const X = new THREE.Vector3(1, 0, 0), V3 = () => new THREE.Vector3(), Q4 = () => new THREE.Quaternion();
const _m = new THREE.Matrix4(), _bx = V3(), _by = V3(), _bz = V3(), _a = V3(), _b = V3(), _c = V3(), _n = V3(), _s = V3(), _h = V3(), _r = V3(), _o = V3(), _f = V3(), _u = V3(), _fc = V3(), _uc = V3();
const qH = Q4(), qC = Q4(), qT = Q4(), qU = Q4(), qL = Q4(), qS = Q4(), _qs = Q4(), _qi = Q4(), _qy = Q4();
const probe = { x: 0, z: 0 };

function basisQ(xv, yv, out) {   // frame with x along xv and y as close to yv as possible
  xv.normalize(); _bz.crossVectors(xv, yv); if (_bz.lengthSq() < 1e-10) _bz.set(0, 0, 1); _bz.normalize(); _by.crossVectors(_bz, xv);
  return out.setFromRotationMatrix(_m.makeBasis(xv, _by, _bz));
}
function limbQ(dir, hint, out) {   // frame whose -y runs along the limb and whose x is as close to hint as possible
  _by.copy(dir).normalize().negate(); _bz.crossVectors(hint, _by); if (_bz.lengthSq() < 1e-10) _bz.set(0, 0, 1); _bz.normalize(); _bx.crossVectors(_by, _bz);
  return out.setFromRotationMatrix(_m.makeBasis(_bx, _by, _bz));
}

// rest points + constraints: per body template, or per person for a figure with proportions (rig.js setBody: R.J rest joints, R.bsc bone scales)
function restOf(R) {
  const tpl = R.tpl, base = tpl.rag || (tpl.rag = tplRest(tpl));
  if (!R.comp) return base;
  if (R.ragRest) return R.ragRest;
  const P = new Float32Array(N * 3), J = R.J, S = R.bsc;
  for (let i = 0; i < N; i++) { const b = SRC[i], o = base.off[i], s = S[b]; P[i * 3] = J[b].x + o.x * s[0]; P[i * 3 + 1] = J[b].y + o.y * s[1]; P[i * 3 + 2] = J[b].z + o.z * s[2]; }
  return R.ragRest = restFrom(P, base.off);
}
function tplRest(tpl) {
  const J = tpl.joints, P = new Float32Array(N * 3), set = (i, x, y, z) => { P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; }, sj = (i, b) => set(i, J[b].x, J[b].y, J[b].z), hd = tpl.hand;
  sj(HIPS, 0); sj(CHEST, 1); sj(NECK, 2); set(HEAD, J[2].x, J[2].y + 0.15, J[2].z);
  sj(SHL, 3); sj(ELL, 4); set(HAL, J[4].x - hd.x, J[4].y + hd.y, J[4].z + hd.z);
  sj(SHR, 5); sj(ELR, 6); set(HAR, J[6].x + hd.x, J[6].y + hd.y, J[6].z + hd.z);
  sj(HPL, 7); sj(KNL, 8); set(FTL, J[8].x, 0.07, J[8].z + 0.03);
  sj(HPR, 9); sj(KNR, 10); set(FTR, J[10].x, 0.07, J[10].z + 0.03);
  set(FRONT, J[1].x, J[1].y + 0.16, J[1].z + 0.13);
  const off = []; for (let i = 0; i < N; i++) off.push(new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).sub(J[SRC[i]]));
  return restFrom(P, off);
}
function restFrom(P, off) {
  const pv = i => new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), d = (a, b) => pv(b).sub(pv(a)), dist = (a, b) => d(a, b).length();
  const ca = [], cb = [], cl = [], ck = [];
  for (const [a, b] of EQ) { ca.push(a); cb.push(b); cl.push(dist(a, b)); ck.push(0); }
  for (const [a, b, l] of MIN) { ca.push(a); cb.push(b); cl.push(l < 0 ? -l * dist(a, b) : l); ck.push(1); }
  for (const [a, b, l] of MAX) { ca.push(a); cb.push(b); cl.push(l); ck.push(2); }
  const dUA = [d(SHL, ELL).normalize(), d(SHR, ELR).normalize()], dTH = [d(HPL, KNL).normalize(), d(HPR, KNR).normalize()];
  return { P, ca, cb, cl, ck, off, nc: ca.length,
    qPel: basisQ(d(HPR, HPL), d(HIPS, CHEST), Q4()).invert(), qCh: basisQ(d(SHR, SHL), d(CHEST, NECK), Q4()).invert(), dHead: d(NECK, HEAD).normalize(),
    dUA, dFA: [d(ELL, HAL).normalize(), d(ELR, HAR).normalize()], dTH, dSH: [d(KNL, FTL).normalize(), d(KNR, FTR).normalize()],
    qUA: dUA.map(v => limbQ(v, X, Q4()).invert()), qTH: dTH.map(v => limbQ(v, X, Q4()).invert()) };
}

// Hand a person (from makePerson) over to the physics. vx,vy,vz: starting velocity (world, m/s).
// o.bias > 0: the upper body gets more of the push (shot, punched), < 0: the legs do (hit by a bumper). o.ignore: vehicle to ignore briefly.
export function startRagdoll(R, vx = 0, vy = 0, vz = 0, o = {}) {
  if (R.rag) { pushRagdoll(R.rag, vx, vy, vz); return R.rag; }
  const rest = restOf(R), grp = R.group, B = R.bones;
  grp.updateWorldMatrix(true, true);
  const O = grp.getWorldPosition(new THREE.Vector3()), sx = grp.scale.x, sy = grp.scale.y;
  const p = new Float32Array(N * 3), v = new Float32Array(N * 3), bias = o.bias || 0;
  for (let i = 0; i < N; i++) {
    _a.copy(rest.off[i]).applyMatrix4(B[SRC[i]].matrixWorld);
    p[i * 3] = (_a.x - O.x) / sx; p[i * 3 + 1] = (_a.y - O.y) / sy; p[i * 3 + 2] = (_a.z - O.z) / sx;
  }
  const hy = p[1];
  for (let i = 0; i < N; i++) {
    const f = 1 + bias * clamp((p[i * 3 + 1] - hy) / 0.6, -1.4, 1), j = () => (Math.random() - 0.5) * 0.5;
    v[i * 3] = (vx * f + j()) / sx; v[i * 3 + 1] = (vy + j()) / sy; v[i * 3 + 2] = (vz * f + j()) / sx;
  }
  if (grp.parent !== G.scene) G.scene.add(grp);
  grp.position.copy(O); grp.rotation.set(0, 0, 0); grp.visible = true;
  const g = R.rag = { R, rest, O, sx, sy, p, v, x0: new Float32Array(N * 3), fl: new Float32Array(N), vy0: new Float32Array(N), ct: new Uint8Array(N), veh: [],
    hips: new THREE.Vector3(O.x + p[0] * sx, O.y + p[1] * sy, O.z + p[2] * sx), vel: new THREE.Vector3(vx, vy, vz), floorY: O.y, t: 0, restT: 0, impact: 0, asleep: false, wet: false,
    ignoreV: o.ignore || null, ignoreT: 0.7, rad: R.comp ? RAD.map((r, i) => { const b = R.bsc[SRC[i]]; return r * Math.max(b[0], b[2]); }) : RAD };   // (rad: point radii, thicker for a figure with thicker parts, js/rig.js setBody)
  writeBones(g);
  return g;
}

export function pushRagdoll(g, vx, vy, vz) {
  const v = g.v; for (let i = 0; i < N; i++) { v[i * 3] += vx / g.sx; v[i * 3 + 1] += vy / g.sy; v[i * 3 + 2] += vz / g.sx; }
  g.asleep = false; g.restT = 0;
}

export function stepRagdoll(g, dt) {
  g.t += dt; if (dt <= 0) return;
  gatherVehicles(g);
  if (g.asleep) { for (const v of g.veh) if (v.speed > 0.8) { g.asleep = false; g.restT = 0; } if (g.asleep) return; }
  dt = Math.min(dt, 0.034);
  const n = dt > 0.021 ? 2 : 1, h = dt / n, p = g.p, ox = p[0], oy = p[1], oz = p[2];
  let rest = true;
  for (let i = 0; i < n; i++) if (!substep(g, h)) rest = false;
  writeBones(g); g.R.group.position.copy(g.O); g.R.group.rotation.set(0, 0, 0);
  g.vel.set((p[0] - ox) * g.sx / dt, (p[1] - oy) * g.sy / dt, (p[2] - oz) * g.sx / dt);
  g.hips.set(g.O.x + p[0] * g.sx, g.O.y + p[1] * g.sy, g.O.z + p[2] * g.sx);
  g.floorY = g.O.y + (g.fl[HIPS] - g.rad[HIPS]) * g.sy;
  g.restT = rest ? g.restT + dt : 0;
  if (g.restT > 1.6) { g.asleep = true; g.v.fill(0); }
}

function substep(g, h) {
  const p = g.p, v = g.v, x0 = g.x0, fl = g.fl, ct = g.ct, vy0 = g.vy0, O = g.O, sx = g.sx, sy = g.sy, c = g.rest;
  const gy = -22 / sy, drag = 1 - 0.3 * h;
  g.wet = false;
  for (let i = 0; i < N; i++) {
    const k = i * 3;
    v[k + 1] += gy * h; v[k] *= drag; v[k + 1] *= drag; v[k + 2] *= drag; vy0[i] = v[k + 1]; ct[i] = 0;
    x0[k] = p[k]; x0[k + 1] = p[k + 1]; x0[k + 2] = p[k + 2];
    p[k] += v[k] * h; p[k + 1] += v[k + 1] * h; p[k + 2] += v[k + 2] * h;
    const wy = O.y + p[k + 1] * sy; let f = supportY(O.x + p[k] * sx, O.z + p[k + 2] * sx, wy - 0.4);
    if (f < -0.75) { f = -0.62; if (wy < -0.3) g.wet = true; }   // bodies float
    fl[i] = (f - O.y) / sy + g.rad[i];
  }
  const ca = c.ca, cb = c.cb, cl = c.cl, ck = c.ck, nc = c.nc;
  for (let it = 0; it < 6; it++) {
    for (let j = 0; j < nc; j++) {
      const a = ca[j] * 3, b = cb[j] * 3, L = cl[j], kind = ck[j];
      const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d2 = dx * dx + dy * dy + dz * dz;
      if (kind === 1 ? d2 >= L * L : kind === 2 ? d2 <= L * L : false) continue;
      const d = Math.sqrt(d2) || 1e-5, wa = INVM[ca[j]], wb = INVM[cb[j]], s = (d - L) / d / (wa + wb);
      p[a] += dx * s * wa; p[a + 1] += dy * s * wa; p[a + 2] += dz * s * wa; p[b] -= dx * s * wb; p[b + 1] -= dy * s * wb; p[b + 2] -= dz * s * wb;
    }
    if (it === 1 || it === 3) limits(g);
    if (it === 2) { statics(g); vehicles(g); }
    for (let i = 0; i < N; i++) if (p[i * 3 + 1] < fl[i]) { p[i * 3 + 1] = fl[i]; ct[i] = 1; }
  }
  let maxV = 0, contacts = 0; const fr = (g.wet ? 5 : 15) * h;
  for (let i = 0; i < N; i++) {
    const k = i * 3; let ax = (p[k] - x0[k]) / h, ay = (p[k + 1] - x0[k + 1]) / h, az = (p[k + 2] - x0[k + 2]) / h;
    if (ct[i]) {
      contacts++; const pre = vy0[i];
      if (pre < -4 && (i <= HEAD || i === SHL || i === SHR)) g.impact = Math.max(g.impact, -pre * sy);
      if (ay < 0) ay = 0; if (pre < -6) ay = -pre * 0.15;
      const sp = Math.hypot(ax, az), q = sp > fr ? 1 - fr / sp : 0; ax *= q; az *= q;
    }
    const s2 = ax * ax + ay * ay + az * az; if (s2 > 2025) { const q = 45 / Math.sqrt(s2); ax *= q; ay *= q; az *= q; }
    if (s2 > maxV) maxV = s2;
    v[k] = ax; v[k + 1] = ay; v[k + 2] = az;
  }
  const calm = maxV < 0.2 && contacts >= 3;
  if (calm) for (let i = 0; i < N * 3; i++) v[i] *= 0.7;   // kill the last jitter so the body settles
  return calm;
}

// knees and elbows only bend the right way, thighs do not swing far behind the pelvis
function limits(g) {
  const p = g.p, V = (out, a, b) => out.set(p[b * 3] - p[a * 3], p[b * 3 + 1] - p[a * 3 + 1], p[b * 3 + 2] - p[a * 3 + 2]);
  const add = (i, d, k) => { p[i * 3] += d.x * k; p[i * 3 + 1] += d.y * k; p[i * 3 + 2] += d.z * k; };
  V(_a, HPR, HPL).normalize(); V(_b, HIPS, CHEST); _f.crossVectors(_a, _b).normalize(); _u.crossVectors(_f, _a);
  V(_a, SHR, SHL).normalize(); V(_b, CHEST, NECK); _fc.crossVectors(_a, _b).normalize(); _uc.crossVectors(_fc, _a);
  const hinge = (H, K, F, up, front, sign, min) => {
    V(_n, H, F); const l = _n.length(); if (l < 1e-4) return; _n.multiplyScalar(1 / l);
    _s.copy(up).negate(); _qs.setFromUnitVectors(_s, _n); _r.copy(front).multiplyScalar(sign).applyQuaternion(_qs);
    V(_o, H, K); _o.addScaledVector(_n, -_o.dot(_n)); const d = _o.dot(_r);
    if (d < min) { const e = min - d; add(K, _r, e * 0.7); add(H, _r, -e * 0.15); add(F, _r, -e * 0.15); }
  };
  hinge(HPL, KNL, FTL, _u, _f, 1, 0.015); hinge(HPR, KNR, FTR, _u, _f, 1, 0.015);
  hinge(SHL, ELL, HAL, _uc, _fc, -1, 0); hinge(SHR, ELR, HAR, _uc, _fc, -1, 0);
  for (const [H, K] of [[HPL, KNL], [HPR, KNR]]) { V(_o, H, K); const l = _o.length() || 1, b = _o.dot(_f) / l; if (b < -0.45) add(K, _f, (-0.45 - b) * l * 0.5); }
}

function statics(g) {
  const p = g.p, O = g.O, sx = g.sx, sy = g.sy;
  for (let i = 0; i < FRONT; i++) {
    const k = i * 3; probe.x = O.x + p[k] * sx; probe.z = O.z + p[k + 2] * sx;
    if (resolveStatic(probe, g.rad[i] * sx, O.y + (p[k + 1] - g.rad[i]) * sy)) { p[k] = (probe.x - O.x) / sx; p[k + 2] = (probe.z - O.z) / sx; }
  }
}

function gatherVehicles(g) {
  const L = g.veh, hx = g.hips.x, hy = g.hips.y, hz = g.hips.z; L.length = 0;
  for (const v of G.vehicles) {
    if (!v.active || (v === g.ignoreV && g.t < g.ignoreT) || !info[v.spec.model]) continue;
    const dx = v.pos.x - hx, dz = v.pos.z - hz, R = v.spec.r + 1.6;
    if (dx * dx + dz * dz < R * R && Math.abs(v.pos.y + 0.8 - hy) < 4) L.push(v);
  }
}
// vehicles are oriented boxes (cars have a lower bonnet and boot, so a body can roll over them)
function vehicles(g) {
  const p = g.p, O = g.O, sx = g.sx, sy = g.sy, fl = g.fl;
  for (const v of g.veh) {
    const inf = info[v.spec.model], sn = Math.sin(v.yaw), cs = Math.cos(v.yaw), air = v.kind === 'heli' || v.kind === 'plane', car = v.kind === 'car';
    const fw = v.spec.fus || 1.0, x1 = air ? fw : inf.max.x, xm = air ? -fw : inf.min.x, z0 = inf.min.z, z1 = inf.max.z, top = inf.max.y * (air ? 0.6 : 0.93), low = top * 0.62;
    for (let i = 0; i < FRONT; i++) {
      const k = i * 3, r = g.rad[i] * sx, dx = O.x + p[k] * sx - v.pos.x, dz = O.z + p[k + 2] * sx - v.pos.z, ly = O.y + p[k + 1] * sy - v.pos.y;
      const lx = cs * dx - sn * dz, lz = sn * dx + cs * dz;
      if (lx < xm - r || lx > x1 + r || lz < z0 - r || lz > z1 + r || ly < -0.6) continue;
      const tp = car && (lz > z1 * 0.42 || lz < z0 * 0.6) ? low : top;
      if (ly > tp + r) continue;
      const dl = lx - (xm - r), dr = x1 + r - lx, db = lz - (z0 - r), df = z1 + r - lz, du = tp + r - ly, m = Math.min(dl, dr, db, df);
      if (du < m && du < 0.4) { const f = (v.pos.y + tp - O.y) / sy + g.rad[i]; if (f > fl[i]) fl[i] = f; continue; }   // lying on top of it
      let ex = 0, ez = 0; if (m === dl) ex = -dl; else if (m === dr) ex = dr; else if (m === db) ez = -db; else ez = df;
      p[k] += (cs * ex + sn * ez) / sx; p[k + 2] += (-sn * ex + cs * ez) / sx;
    }
  }
}

// ---- pose the skeleton from the points ----
function swingFrom(qParent, restDir, nowDir, out) {
  _s.copy(restDir).applyQuaternion(qParent); if (nowDir.lengthSq() < 1e-10) return out.copy(qParent);
  _qs.setFromUnitVectors(_s, nowDir.normalize()); return out.copy(_qs).multiply(qParent);
}
function writeBones(g) {
  const p = g.p, B = g.R.bones, r = g.rest;
  const V = (out, a, b) => out.set(p[b * 3] - p[a * 3], p[b * 3 + 1] - p[a * 3 + 1], p[b * 3 + 2] - p[a * 3 + 2]);
  const limb = (qP, A, K, E, bU, bL, dU, qUR, dL, sign) => {
    V(_a, A, K); V(_b, K, E); const ll = _a.length() * _b.length() || 1;
    swingFrom(qP, dU, _n.copy(_a), qS); _h.copy(X).applyQuaternion(qS);
    _c.crossVectors(_a, _b).multiplyScalar(1 / ll); const s = _c.length();
    _h.multiplyScalar(Math.max(0.03, 1 - 3 * s)).addScaledVector(_c, 3 * sign); if (_h.lengthSq() < 1e-6) _h.copy(X).applyQuaternion(qS);
    limbQ(_a, _h, qU).multiply(qUR); swingFrom(qU, dL, _b, qL);
    bU.quaternion.copy(_qi.copy(qP).invert()).multiply(qU); bL.quaternion.copy(_qi.copy(qU).invert()).multiply(qL);
  };
  basisQ(V(_a, HPR, HPL), V(_b, HIPS, CHEST), qH).multiply(r.qPel);
  basisQ(V(_a, SHR, SHL), V(_b, CHEST, NECK), qC).multiply(r.qCh);
  B[0].position.set(p[0], p[1], p[2]); B[0].quaternion.copy(qH);
  B[1].quaternion.copy(_qi.copy(qH).invert()).multiply(qC);
  swingFrom(qC, r.dHead, V(_a, NECK, HEAD), qT); B[2].quaternion.copy(_qi.copy(qC).invert()).multiply(qT);
  limb(qC, SHL, ELL, HAL, B[3], B[4], r.dUA[0], r.qUA[0], r.dFA[0], -1);
  limb(qC, SHR, ELR, HAR, B[5], B[6], r.dUA[1], r.qUA[1], r.dFA[1], -1);
  limb(qH, HPL, KNL, FTL, B[7], B[8], r.dTH[0], r.qTH[0], r.dSH[0], 1);
  limb(qH, HPR, KNR, FTR, B[9], B[10], r.dTH[1], r.qTH[1], r.dSH[1], 1);
}

// Which way the person should face when getting up: towards the feet when lying on the back, the other way when face down.
export function ragYaw(g) {
  const p = g.p, V = (out, a, b) => out.set(p[b * 3] - p[a * 3], p[b * 3 + 1] - p[a * 3 + 1], p[b * 3 + 2] - p[a * 3 + 2]);
  V(_a, HPR, HPL); V(_b, HIPS, CHEST); _f.crossVectors(_a, _b);
  const dx = p[0] - p[HEAD * 3], dz = p[2] - p[HEAD * 3 + 2];
  if (Math.hypot(dx, dz) < 0.15) return Math.atan2(_f.x, _f.z);
  return _f.y > 0 ? Math.atan2(dx, dz) : Math.atan2(-dx, -dz);
}

// Stop the physics and put the group back as an upright character at pos / yaw without changing how it looks.
// Returns the frozen pose; blendFromRagdoll() fades from it into the normal animation.
export function endRagdoll(R, pos, yaw) {
  const g = R.rag, B = R.bones; if (!g) return null;
  _qy.setFromAxisAngle(_a.set(0, 1, 0), -yaw);
  const hp = new THREE.Vector3((g.hips.x - pos.x) / g.sx, (g.hips.y - pos.y) / g.sy, (g.hips.z - pos.z) / g.sx).applyQuaternion(_qy);
  const q = B.map(b => b.quaternion.clone()); q[0].premultiply(_qy);
  R.group.position.copy(pos); R.group.rotation.set(0, yaw, 0);
  B[0].position.copy(hp); B[0].quaternion.copy(q[0]);
  R.rag = null;
  return { q, hp };
}
// call right after animate(): k = 0 frozen ragdoll pose ... 1 animation
export function blendFromRagdoll(R, snap, k) {
  const B = R.bones, J = (R.J || R.tpl.joints)[0];
  if (k < 1) for (let i = 0; i < B.length; i++) { _qi.copy(B[i].quaternion); B[i].quaternion.slerpQuaternions(snap.q[i], _qi, k); }
  B[0].position.set(snap.hp.x + (J.x - snap.hp.x) * k, snap.hp.y + (B[0].position.y - snap.hp.y) * k, snap.hp.z + (J.z - snap.hp.z) * k);
}
// drop the physics without blending (respawn)
export function resetRagdoll(R) {
  const J = (R.J || R.tpl.joints)[0]; R.rag = null; R.bones[0].position.set(J.x, J.y, J.z); R.group.rotation.set(0, 0, 0); R.fresh = true;
}
