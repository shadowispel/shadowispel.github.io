// Breakable buildings. A hard hit (aircraft, heavy / fast vehicle, rocket, grenade, exploding vehicle) cuts a ragged hole
// out of the merged facade meshes: the triangles there are switched off in the index (in place, no re-allocation) and the
// parts of them outside the hole go into one small "patch" mesh per source mesh (the clipping is the Sutherland-Hodgman
// box clip of js/interiors.js). Behind the opening a burnt cavity (back wall, sides, broken floor slabs with rebar,
// rubble) closes the building, a scorched rim hides the straight cut edges, debris bursts out (js/debris.js), dust,
// fire and smoke linger. Colliders follow: the hole lets things into the cavity as far as its depth, never through.
// Repeated / very large damage high on a tall building makes the column above collapse. Small structures (sheds, village
// houses, containers…) are destroyed outright and leave rubble. Capped: the oldest hole is repaired when out of sight.
// Everything is driven by compact records { k, x, y, z, nx, nz, w, h, d, s, c } so other players can rebuild the same
// holes (js/online.js). Nothing here runs per frame unless something is burning.
import { THREE, clamp, mulberry } from './util.js';
import { G } from './state.js';
import { groundY, mats as terrMats } from './terrain.js';
import { addHole, removeHole, addBox, collidersNear } from './collide.js';
import { burst } from './debris.js';
import { breakProp } from './props.js';
import * as fx from './fx.js';
import { sfx } from './audio.js';

const CAPS = { low: 12, medium: 20, high: 28, ultra: 28 }, FLOOR = 3.4, GF = 4.6, CS = 16;
const recs = [], rubbles = [], waves = [];
let cands = null, cavMesh = null, scMesh = null, nextId = 1, fxT = 0;
const MS = new Map();
export const stats = { holes: 0, structs: 0, cutMs: 0, lastCutMs: 0, fallbacks: 0, patches: 0 };
const v1 = new THREE.Vector3(), col = new THREE.Color();

// ---------- candidate meshes (the merged world geometry) ----------
function candidates() {
  if (cands) return cands; cands = [];
  const bad = new Set(Object.values(terrMats)), ID = new THREE.Matrix4();
  G.scene.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.userData.int || o.userData.dmg || !o.geometry || !o.geometry.index || o.geometry.groups.length || !o.matrixWorld.equals(ID) || bad.has(o.material)) return;
    const A = o.geometry.attributes; if (!A.position || Object.values(A).some(a => a.isInterleavedBufferAttribute || !(a.array instanceof Float32Array))) return;
    cands.push(o);
  });
  return cands;
}
function stateOf(m) {
  let S = MS.get(m); if (S) return S;
  const g = m.geometry, attrs = Object.keys(g.attributes).map(n => ({ n, s: g.attributes[n].itemSize, arr: g.attributes[n].array, norm: g.attributes[n].normalized }));
  let po = 0; for (const A of attrs) { if (A.n === 'position') break; po += A.s; }
  S = { m, g, attrs, NC: attrs.reduce((a, A) => a + A.s, 0), po, grid: null, big: [], orig: new Map(), recs: new Set(), patch: null, stamp: null, sn: 0 };
  if (!g.boundingBox) g.computeBoundingBox();
  MS.set(m, S); return S;
}
function grid(S) {
  if (S.grid) return S.grid; const P = S.g.attributes.position.array, I = S.g.index.array, nt = I.length / 3, gr = S.grid = new Map();
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const x0 = Math.floor(Math.min(P[a], P[b], P[c]) / CS), x1 = Math.floor(Math.max(P[a], P[b], P[c]) / CS), z0 = Math.floor(Math.min(P[a + 2], P[b + 2], P[c + 2]) / CS), z1 = Math.floor(Math.max(P[a + 2], P[b + 2], P[c + 2]) / CS);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 36) { S.big.push(t); continue; }
    for (let i = x0; i <= x1; i++) for (let k = z0; k <= z1; k++) { const key = i * 65536 + k; let l = gr.get(key); if (!l) gr.set(key, l = []); l.push(t); }
  }
  S.stamp = new Uint32Array(nt); return gr;
}
function trisNear(S, x0, z0, x1, z1, out) {
  const gr = grid(S); S.sn++; out.length = 0;
  for (let i = Math.floor(x0 / CS); i <= Math.floor(x1 / CS); i++) for (let k = Math.floor(z0 / CS); k <= Math.floor(z1 / CS); k++) { const l = gr.get(i * 65536 + k); if (l) for (const t of l) if (S.stamp[t] !== S.sn) { S.stamp[t] = S.sn; out.push(t); } }
  for (const t of S.big) out.push(t); return out;
}
const triIdx = (S, t) => S.orig.get(t) || [S.g.index.array[t * 3], S.g.index.array[t * 3 + 1], S.g.index.array[t * 3 + 2]];

// ---------- the frame of a record: origin on the facade, outward normal n, along-facade t ----------
function frame(r) { const nx = r.nx, nz = r.nz; r.F = { ox: r.x, oz: r.z, nx, nz, tx: -nz, tz: nx }; }
const W = (F, s, y, o) => [F.ox + F.tx * s + F.nx * o, y, F.oz + F.tz * s + F.nz * o];
function coord(a, po, F, k) { return k === 1 ? a[po + 1] : k === 0 ? (a[po] - F.ox) * F.tx + (a[po + 2] - F.oz) * F.tz : (a[po] - F.ox) * F.nx + (a[po + 2] - F.oz) * F.nz; }
function wbox(r) {   // world AABB of the record's cut box
  const B = r.B, F = r.F; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const s of [B[0], B[1]]) for (const o of [B[4], B[5]]) { const p = W(F, s, 0, o); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); }
  return [x0, B[2], z0, x1, B[3], z1];
}
function hits(S, t, r) {
  for (const B of r.cuts) if (hitsBox(S, t, r, B)) return true; return false;
}
function hitsBox(S, t, r, B) {
  const P = S.g.attributes.position.array, ix = triIdx(S, t), F = r.F;
  let s0 = 1e9, s1 = -1e9, y0 = 1e9, y1 = -1e9, o0 = 1e9, o1 = -1e9;
  for (const i of ix) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], s = (x - F.ox) * F.tx + (z - F.oz) * F.tz, o = (x - F.ox) * F.nx + (z - F.oz) * F.nz; s0 = Math.min(s0, s); s1 = Math.max(s1, s); y0 = Math.min(y0, y); y1 = Math.max(y1, y); o0 = Math.min(o0, o); o1 = Math.max(o1, o); }
  const e = 1e-4; return s1 > B[0] + e && s0 < B[1] - e && y1 > B[2] + e && y0 < B[3] - e && o1 > B[4] + e && o0 < B[5] - e;
}
function clip(poly, po, F, k, c, less, NC) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const A = poly[i], Bv = poly[(i + 1) % poly.length], da = coord(A, po, F, k) - c, db = coord(Bv, po, F, k) - c, ina = less ? da <= 0 : da >= 0, inb = less ? db <= 0 : db >= 0;
    if (ina) out.push(A);
    if (ina !== inb) { const t = da / (da - db), a = new Float64Array(NC); for (let j = 0; j < NC; j++) a[j] = A[j] + (Bv[j] - A[j]) * t; out.push(a); }
  }
  return out;
}
function outside(poly, S, r) {   // the parts of a polygon outside all the record's cut boxes
  let polys = [poly];
  for (const B of r.cuts) { const nx = []; for (const p of polys) for (const q of outside1(p, S, r, B)) nx.push(q); polys = nx; if (!polys.length) break; }
  return polys;
}
function outside1(poly, S, r, B) {
  const out = []; let p = poly;
  for (let k = 0; k < 3; k++) {
    const lo = B[k * 2], hi = B[k * 2 + 1];
    const a = clip(p, S.po, r.F, k, lo, true, S.NC), b = clip(p, S.po, r.F, k, hi, false, S.NC); if (a.length > 2) out.push(a); if (b.length > 2) out.push(b);
    p = clip(clip(p, S.po, r.F, k, lo, false, S.NC), S.po, r.F, k, hi, true, S.NC); if (p.length < 3) break;
  }
  return out;
}
// switch the affected triangles off (in place) and rebuild this mesh's patch from every live record touching it
function rebuild(S) {
  const g = S.g, I = g.index.array, union = new Set();
  for (const r of S.recs) for (const t of r.tris.get(S)) union.add(t);
  let lo = 1e9, hi = -1;
  for (const [t, ix] of S.orig) if (!union.has(t)) { I[t * 3] = ix[0]; I[t * 3 + 1] = ix[1]; I[t * 3 + 2] = ix[2]; S.orig.delete(t); lo = Math.min(lo, t); hi = Math.max(hi, t); }
  for (const t of union) if (!S.orig.has(t)) { S.orig.set(t, [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]]); I[t * 3 + 1] = I[t * 3 + 2] = I[t * 3]; lo = Math.min(lo, t); hi = Math.max(hi, t); }
  if (hi >= 0) { g.index.addUpdateRange(lo * 3, (hi - lo + 1) * 3); g.index.needsUpdate = true; }
  const V = [], idx = [];
  for (const t of union) {
    let polys = [triIdx(S, t).map(i => { const a = new Float64Array(S.NC); let o = 0; for (const A of S.attrs) { for (let j = 0; j < A.s; j++) a[o++] = A.arr[i * A.s + j]; } return a; })];
    for (const r of S.recs) { if (!r.tris.get(S).includes(t)) continue; const nx = []; for (const p of polys) for (const q of outside(p, S, r)) nx.push(q); polys = nx; if (!polys.length) break; }
    for (const p of polys) { const b = V.length; for (const a of p) V.push(a); for (let k = 1; k + 1 < p.length; k++) idx.push(b, b + k, b + k + 1); }
  }
  if (S.patch) { S.patch.geometry.dispose(); if (!V.length) { G.scene.remove(S.patch); S.patch = null; stats.patches--; } }
  if (!V.length) return;
  const ng = new THREE.BufferGeometry(); let o = 0;
  for (const A of S.attrs) { const arr = new Float32Array(V.length * A.s); for (let k = 0; k < V.length; k++) for (let j = 0; j < A.s; j++) arr[k * A.s + j] = V[k][o + j]; ng.setAttribute(A.n, new THREE.BufferAttribute(arr, A.s, A.norm)); o += A.s; }
  ng.setIndex(idx); ng.computeBoundingSphere();
  if (!S.patch) { const p = S.patch = new THREE.Mesh(ng, S.m.material); p.castShadow = S.m.castShadow; p.receiveShadow = S.m.receiveShadow; p.renderOrder = S.m.renderOrder; p.matrixAutoUpdate = false; p.userData.dmg = 1; G.scene.add(p); stats.patches++; }
  else S.patch.geometry = ng;
}
// cut (or un-cut) a record in every candidate mesh it touches; returns the number of triangles affected
function cut(r) {
  const bb = wbox(r), tmp = []; r.tris = new Map(); let n = 0;
  for (const m of candidates()) {
    const b = m.geometry.boundingBox || (m.geometry.computeBoundingBox(), m.geometry.boundingBox);
    if (bb[0] > b.max.x || bb[3] < b.min.x || bb[1] > b.max.y || bb[4] < b.min.y || bb[2] > b.max.z || bb[5] < b.min.z) continue;
    const S = stateOf(m), list = [];
    for (const t of trisNear(S, bb[0], bb[2], bb[3], bb[5], tmp)) if (hits(S, t, r)) list.push(t);
    if (!list.length) continue; r.tris.set(S, list); S.recs.add(r); n += list.length;
    if (!r.cols) r.cols = sampleCols(S, list);
  }
  for (const S of r.tris.keys()) rebuild(S);
  return n;
}
function uncut(r) { if (!r.tris) return; for (const S of r.tris.keys()) { S.recs.delete(r); rebuild(S); } r.tris = null; }
// facade colours for the debris: material x vertex colour x average texture colour
const texAvg = new WeakMap();
function avgOf(tex) {
  if (!tex || !tex.image) return [1, 1, 1]; let a = texAvg.get(tex); if (a) return a;
  a = [0.8, 0.8, 0.8]; try { const c = document.createElement('canvas'); c.width = c.height = 4; const x = c.getContext('2d'); x.drawImage(tex.image, 0, 0, 4, 4); const d = x.getImageData(0, 0, 4, 4).data; let r = 0, g = 0, b = 0; for (let i = 0; i < 64; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; } col.setRGB(r / 4080, g / 4080, b / 4080, THREE.SRGBColorSpace); a = [col.r, col.g, col.b]; } catch (e) { /* tainted / no image */ }
  texAvg.set(tex, a); return a;
}
function sampleCols(S, list) {
  const mat = S.m.material, C = S.g.attributes.color, I = S.g.index.array, out = [], ta = avgOf(mat.map), mc = mat.color || col.set(1, 1, 1);
  for (let k = 0; k < Math.min(list.length, 40) && out.length < 4; k += 7) {
    const i = triIdx(S, list[k])[0]; let r = mc.r * ta[0], g = mc.g * ta[1], b = mc.b * ta[2]; if (C) { r *= C.array[i * C.itemSize]; g *= C.array[i * C.itemSize + 1]; b *= C.array[i * C.itemSize + 2]; }
    out.push(col.setRGB(Math.min(1, r), Math.min(1, g), Math.min(1, b)).getHex());
  }
  return out.length ? out : null;
}

// ---------- the facade at an impact point ----------
function facadeAt(p, n0) {
  let best = null, bd = 2.5; const tmp = [];
  for (const m of candidates()) {
    const b = m.geometry.boundingBox || (m.geometry.computeBoundingBox(), m.geometry.boundingBox); if (p.x < b.min.x - 3 || p.x > b.max.x + 3 || p.z < b.min.z - 3 || p.z > b.max.z + 3 || p.y < b.min.y - 3 || p.y > b.max.y + 3) continue;
    const S = stateOf(m), P = S.g.attributes.position.array;
    for (const t of trisNear(S, p.x - 3, p.z - 3, p.x + 3, p.z + 3, tmp)) {
      const ix = triIdx(S, t), a = ix[0] * 3, b2 = ix[1] * 3, c = ix[2] * 3;
      const ux = P[b2] - P[a], uy = P[b2 + 1] - P[a + 1], uz = P[b2 + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const nl = Math.hypot(nx, ny, nz); if (nl < 1e-6) continue; nx /= nl; ny /= nl; nz /= nl;
      if (Math.abs(ny) > 0.25 || nx * n0.x + nz * n0.z < 0.55) continue;
      const y0 = Math.min(P[a + 1], P[b2 + 1], P[c + 1]), y1 = Math.max(P[a + 1], P[b2 + 1], P[c + 1]); if (p.y < y0 - 2 || p.y > y1 + 2) continue;
      const hl = Math.hypot(nx, nz), hx = nx / hl, hz = nz / hl, d = (p.x - P[a]) * hx + (p.z - P[a + 2]) * hz;
      const tx = -hz, tz = hx, s = (p.x - P[a]) * tx + (p.z - P[a + 2]) * tz, sb = (P[b2] - P[a]) * tx + (P[b2 + 2] - P[a + 2]) * tz, sc = (P[c] - P[a]) * tx + (P[c + 2] - P[a + 2]) * tz;
      if (s < Math.min(0, sb, sc) - 2 || s > Math.max(0, sb, sc) + 2) continue;
      if (Math.abs(d) < bd) { bd = Math.abs(d); best = { nx: hx, nz: hz, x: p.x - hx * d, z: p.z - hz * d, S }; }
    }
  }
  return best;
}
// shop rooms, doorways and the police stations are never cut
function protectedAt(bb) {
  for (const P of G.rooms || []) for (const b of [P.room, P.chan, P.thinBB]) if (b && bb[0] < b[3] + 1.5 && bb[3] > b[0] - 1.5 && bb[2] < b[5] + 1.5 && bb[5] > b[2] - 1.5 && bb[1] < b[4] + 1.5 && bb[4] > b[1] - 1.5) return true;
  for (const S of G.stations || []) if (Math.hypot(S.x - (bb[0] + bb[3]) / 2, S.z - (bb[2] + bb[5]) / 2) < 18) return true;
  return false;
}
const smallBox = c => c && c.box && !c.dead && !c.solidHole && (c.x1 - c.x0) * (c.z1 - c.z0) <= 160 && (c.x1 - c.x0) * (c.z1 - c.z0) >= 6 && Math.min(c.x1 - c.x0, c.z1 - c.z0) >= 1.5 && c.top - groundY((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2) <= 13;

// ---------- entry points ----------
// a vehicle hit something static: (x, y, z) contact, (nx, nz) the surface normal (out of the wall), c the collider
export function vehicleImpact(v, imp, x, y, z, nx, nz, c) {
  if (!c) return; const m = v.spec.mass, E = 0.5 * m * imp * imp, air = v.kind === 'plane' || v.kind === 'heli';
  if (c.meta) { breakProp(c, v.vel.x, v.vel.z, imp * m); return; }
  if (!c.box || (!air && E < 300) || imp < 3 || G.now - (v._holeT ?? -9) < 0.6) return; v._holeT = G.now;
  impactWall(v1.set(x, y, z), nx, nz, air ? E * 1.6 : E, c);
}
// an explosion: props around it go flying, a wall within reach gets a hole (or a small structure is destroyed)
export function blast(p, radius, src) {
  const near = collidersNear(p.x, p.z, radius * 0.7); let wall = null, wd = 1e9, wn = null;
  for (const c of near) {
    if (c.dead) continue;
    if (c.meta) { if (p.y > c.top + 1) continue; const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz) || 0.1, k = 1 - d / (radius * 0.7); if (k > 0) breakProp(c, dx / d * 14 * k, dz / d * 14 * k, 40 * k); continue; }
    if (!c.box || p.y > c.top + 0.5) continue;
    const qx = clamp(p.x, c.x0, c.x1), qz = clamp(p.z, c.z0, c.z1); let d = Math.hypot(p.x - qx, p.z - qz), nx, nz;
    if (d > 1e-4) { nx = (p.x - qx) / d; nz = (p.z - qz) / d; }
    else { const l = p.x - c.x0, rr = c.x1 - p.x, t = p.z - c.z0, b = c.z1 - p.z, mm = Math.min(l, rr, t, b); d = 0; nx = mm === l ? -1 : mm === rr ? 1 : 0; nz = mm === t ? -1 : mm === b ? 1 : 0; }
    if (d < wd) { wd = d; wall = c; wn = [nx, nz]; }
  }
  if (!wall || wd > radius * 0.45) return;
  const E = (src && src.spec ? 900 : radius >= 10 ? 700 : 420) * (1 - wd / (radius * 0.6));
  const x = wd > 0 ? p.x - wn[0] * wd : p.x - wn[0] * 0, z = wd > 0 ? p.z - wn[1] * wd : p.z;
  impactWall(v1.set(x, p.y, z), wn[0], wn[1], E, wall);
}
function impactWall(p, nx, nz, E, c) {
  if (smallBox(c) && E >= 600) { const b = [c.x0, groundY(p.x, p.z), c.z0, c.x1, c.top, c.z1]; if (!protectedAt(b)) { destroyStructure(c); return; } }
  const D = clamp(0.2 * Math.pow(E, 0.4), 1.2, 16); if (D < 1.4) return;
  makeHole(p, nx, nz, D, c);
}
function makeHole(p, nx, nz, D, c) {
  const n0 = { x: nx, z: nz }, f = facadeAt(p, n0), gy = groundY(p.x, p.z), top = c && c.box ? c.top : p.y + 30, seed = (Math.random() * 1e9) | 0, rr = mulberry(seed);
  let w = D * (1 + rr() * 0.3), h = Math.max(D * 0.85, 1.9), yc = p.y;
  let dep = clamp(D * 0.55, 1.2, 7);
  if (c && c.box) { const ext = Math.abs(nx) > Math.abs(nz) ? c.x1 - c.x0 : c.z1 - c.z0; dep = Math.min(dep, ext - 1.2); }
  const r = { k: 'h', x: f ? f.x : p.x, y: yc, z: f ? f.z : p.z, nx: f ? f.nx : nx, nz: f ? f.nz : nz, w, h, d: Math.max(0.6, dep), s: seed, c: 0, top, gy };
  if (!f || dep < 0.8) { r.k = 'f'; return addRec(r); }   // nothing cuttable here: a scorched, broken patch instead
  addRec(r);
  // collapse: a second big hit on the same part of a tall building, or one huge one, brings the column above down
  if (top - gy > 14 && r.k === 'h') {
    const over = recs.some(o => o !== r && o.k === 'h' && o.F && Math.abs(o.nx * r.nx + o.nz * r.nz) > 0.95 && Math.abs((o.x - r.x) * r.nx + (o.z - r.z) * r.nz) < 1.5 && Math.abs((o.x - r.x) * -r.nz + (o.z - r.z) * r.nx) < (o.w + r.w) / 2 && Math.abs(o.y - r.y) < (o.h + r.h) / 2 + 3);
    if (over || D > 9) {
      const y0 = r.y + r.h / 2 - 0.5, y1 = top - y0 < 22 ? top + 2 : y0 + FLOOR * 4;
      addRec({ k: 'c', x: r.x, y: (y0 + y1) / 2, z: r.z, nx: r.nx, nz: r.nz, w: r.w * 1.1, h: y1 - y0, d: Math.min(r.d + 1.5, dep + 1.5), s: seed + 1, c: 1, top, gy });
    }
  }
}
export function destroyStructure(c, remote = false) {
  if (!smallBox(c)) return false;
  const cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2, gy = Math.max(groundY(c.x0, c.z0), groundY(c.x1, c.z1), groundY(cx, cz), groundY(c.x0, c.z1), groundY(c.x1, c.z0));
  if (protectedAt([c.x0, gy, c.z0, c.x1, c.top, c.z1])) return null;
  return addRec({ k: 's', x: cx, y: gy, z: cz, nx: 0, nz: 1, w: c.x1 - c.x0, h: c.top - gy, d: c.z1 - c.z0, s: (Math.random() * 1e9) | 0, c: 0, top: c.top, gy, col: c }, remote);
}

// ---------- records ----------
function addRec(r, remote = false) {
  const t0 = performance.now(); r.id = nextId++; r.born = G.now;
  frame(r);
  const gy = r.gy ?? groundY(r.x, r.z); r.gy = gy;
  if (r.k === 's') {
    r.B = [-r.w / 2 - 0.3, r.w / 2 + 0.3, gy + 0.12, r.top + (r.w * r.d > 20 ? 1 : 0.4), -r.d / 2 - 0.3, r.d / 2 + 0.3]; r.cuts = [r.B]; r.M = r.B;
    const c = r.col || findStruct(r.x, r.z); if (!c) return null; r.col = c;
    if (recs.some(o => o.col === c)) return null;
    c.dead = true;
  } else {
    const y0 = Math.max(gy + 0.45, r.y - r.h / 2), y1 = r.k === 'c' ? r.y + r.h / 2 : Math.min(r.top - 0.6, r.y + r.h / 2);
    if (y1 - y0 < 1) r.k = 'f';
    r.B = [-r.w / 2, r.w / 2, y0, Math.max(y0 + 1, y1), -r.d - 0.15, 1.3];
    // a cross of three boxes: a less rectangular opening (the cavity covers their bounds)
    const B = r.B, rr = mulberry(r.s + 7), hw = r.w / 2, hh = (B[3] - B[2]) / 2, ym = (B[2] + B[3]) / 2, e = r.k === 'c' ? 0 : 1;
    const Bt = [-hw * (0.45 + rr() * 0.3), hw * (0.45 + rr() * 0.3), Math.max(gy + 0.45, ym - hh * (1 + 0.3 * rr() * e)), r.k === 'c' ? B[3] : Math.min(r.top - 0.6, ym + hh * (1 + 0.35 * rr())), B[4], B[5]];
    const Bw = [-hw * (1.1 + rr() * 0.25), hw * (1.1 + rr() * 0.25), ym - hh * (0.4 + rr() * 0.3), ym + hh * (0.4 + rr() * 0.3), B[4], B[5]];
    r.cuts = [B, Bt, Bw]; r.B = [Math.min(B[0], Bt[0], Bw[0]), Math.max(B[1], Bt[1], Bw[1]), Math.min(B[2], Bt[2], Bw[2]), Math.max(B[3], Bt[3], Bw[3]), B[4], B[5]]; r.M = B;
    if (r.k !== 'f' && protectedAt(wbox(r))) r.k = 'f';
  }
  if (r.k !== 'f') { const n = cut(r); if (!n && r.k !== 's') { uncut(r); r.k = 'f'; } }
  if (r.k === 'h' || r.k === 'c') colliders(r);
  if (r.k === 'f') stats.fallbacks++;
  recs.push(r); stats.holes = recs.filter(o => o.k !== 's').length; stats.structs = recs.filter(o => o.k === 's').length;
  r.fire = r.k === 's' ? 12 : 10 + Math.min(25, r.w * 2); r.smoke = r.fire * 2.5;
  rebuildFx(); effects(r);
  const ms = performance.now() - t0; stats.lastCutMs = ms; stats.cutMs += ms;
  if (!remote && G.onDestruct) G.onDestruct(r);
  enforceCap();
  return r;
}
function findStruct(x, z) { for (const c of collidersNear(x, z, 0.5)) if (c.box && Math.abs((c.x0 + c.x1) / 2 - x) < 0.6 && Math.abs((c.z0 + c.z1) / 2 - z) < 0.6 && smallBox(c)) return c; return null; }
function colliders(r) {
  const F = r.F, B = r.B; if (Math.abs(F.nx) < 0.98 && Math.abs(F.nz) < 0.98) return;   // only axis-aligned buildings have axis-aligned boxes
  const D = r.d, bx = (s0, s1, o0, o1) => { const a = W(F, s0, 0, o0), b = W(F, s1, 0, o1); return [Math.min(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[0], b[0]), Math.max(a[2], b[2])]; };
  const street = B[2] < r.gy + 1, y0 = street ? r.gy - 2 : B[2], h = bx(B[0] + 0.35, B[1] - 0.35, -D + 0.4, 1.2);
  r.cols2 = [addHole(h[0], h[1], h[2], h[3], y0, B[3])];
  const top = r.top + 0.5, box = (b, t) => { const c = addBox(b[0], b[1], b[2], b[3], t); c.solidHole = true; r.cols2.push(c); };
  box(bx(B[0] - 0.6, B[1] + 0.6, -D - 1.5, -D + 0.4), top); box(bx(B[0] - 1.5, B[0] + 0.35, -D - 1.5, 0), top); box(bx(B[1] - 0.35, B[1] + 1.5, -D - 1.5, 0), top);
  if (!street) box(bx(B[0], B[1], -D - 0.2, 0.05), B[2]);
}
function removeRec(r) {
  const i = recs.indexOf(r); if (i < 0) return; recs.splice(i, 1);
  if (r.k === 's' && r.col) r.col.dead = false;
  uncut(r);
  if (r.cols2) for (const c of r.cols2) { if (c.box) c.dead = true; else removeHole(c); }
  stats.holes = recs.filter(o => o.k !== 's').length; stats.structs = recs.filter(o => o.k === 's').length;
  rebuildFx();
}
function enforceCap() {
  const cap = CAPS[G.quality] || 20, cam = G.camera; if (recs.length <= cap) return;
  cam.getWorldDirection(v1);
  for (const r of recs.slice()) {
    if (recs.length <= cap) return;
    const dx = r.x - cam.position.x, dz = r.z - cam.position.z, d = Math.hypot(dx, dz), seen = d < 450 && (dx * v1.x + dz * v1.z) / (d || 1) > -0.2;
    if (!seen || recs.length > cap + 6) removeRec(r);
  }
}
export function clearAll() { for (const r of recs.slice()) removeRec(r); rubbles.length = 0; rebuildFx(); }

// ---------- one-off effects ----------
function effects(r) {
  const F = r.F, B = r.B, big = r.k === 's' ? r.w * r.d / 30 : r.w / 3, cols = r.cols || [0x9a958c, 0x8a8178, 0x6c6862];
  const cx = r.k === 's' ? r.x : F.ox, cz = r.k === 's' ? r.z : F.oz, cy = r.k === 's' ? r.gy + r.h * 0.4 : (B[2] + B[3]) / 2, dist = G.camera.position.distanceTo(v1.set(cx, cy, cz));
  sfx.rumble(clamp(0.4 + big * 0.2, 0.4, 1), dist);
  if (dist > 600) return;
  const dir = r.k === 's' ? null : v1.set(F.nx, 0.25, F.nz).clone(), p = new THREE.Vector3(cx + (dir ? F.nx * 0.4 : 0), cy, cz + (dir ? F.nz * 0.4 : 0));
  if (r.k === 'c') { for (let i = 0; i < 5; i++) waves.push({ t: G.now + i * 0.35, r }); }
  else {
    const n = clamp(Math.round(10 + big * 14), 10, 70), sz = clamp(0.22 + big * 0.06, 0.22, 0.9);
    burst(p, dir, n, { size: sz, sizeV: 0.9, col: cols, speed: 5 + Math.min(8, big * 2), spread: 0.7, up: 3, jit: Math.min(2, r.w * 0.25), big: sz > 0.45 ? 0.5 : 0 });
    burst(p, dir, Math.round(n * 0.4), { shape: 'chunk', size: sz * 0.8, col: [0x5a5650, 0x77726a, ...cols], speed: 4, spread: 0.8, up: 2, jit: 1 });
    if (r.k !== 's' || Math.random() < 0.5) burst(p, dir, Math.round(6 + big * 4), { shape: 'glass', size: 0.2, col: [0xcfe6f0, 0xffffff], speed: 6, spread: 0.9, life: 10 });
  }
  for (let i = 0; i < 14 + big * 10 && i < 40; i++) fx.spawn(p.x + (Math.random() - 0.5) * r.w, p.y + (Math.random() - 0.5) * Math.min(6, r.h), p.z + (Math.random() - 0.5) * r.w, (Math.random() - 0.5) * 3 + (dir ? F.nx * 2 : 0), Math.random() * 1.5, (Math.random() - 0.5) * 3 + (dir ? F.nz * 2 : 0), 3 + Math.random() * 2, 2 + big * 0.4, 2.5, 0.62, 0.6, 0.56, 0.55);
}
// lingering fire / smoke in the holes, collapse waves; nothing to do when nothing burns
export function updateDestruct(dt) {
  if (!recs.length && !waves.length) return;
  for (let i = waves.length - 1; i >= 0; i--) {
    const w = waves[i]; if (G.now < w.t) continue; waves.splice(i, 1); const r = w.r, F = r.F, B = r.B, rr = Math.random;
    const p = new THREE.Vector3(...W(F, B[0] + rr() * (B[1] - B[0]), B[2] + rr() * (B[3] - B[2]), 0.3));
    burst(p, new THREE.Vector3(F.nx * 0.6, -0.4, F.nz * 0.6), 9, { size: 1.1, sizeV: 0.9, col: r.cols || [0x8a857c, 0x6c6862], speed: 4, spread: 0.6, up: 1, jit: r.w * 0.4, big: 1, life: 30 });
    for (let k = 0; k < 8; k++) fx.spawn(p.x + (rr() - 0.5) * r.w, p.y - rr() * 6, p.z + (rr() - 0.5) * r.w, (rr() - 0.5) * 3, -1 + rr(), (rr() - 0.5) * 3, 4, 3, 3, 0.6, 0.58, 0.55, 0.6);
    if (rr() < 0.5) sfx.rumble(0.5, G.camera.position.distanceTo(p));
  }
  if ((fxT -= dt) > 0) return; fxT = 0.15;
  const cam = G.camera.position;
  for (const r of recs) {
    const age = G.now - r.born; if (age > r.smoke) continue;
    const F = r.F, B = r.B, p = r.k === 's' ? v1.set(r.x, r.gy + 0.6, r.z) : v1.set(...W(F, (Math.random() - 0.5) * (B[1] - B[0]) * 0.6, B[2] + 0.4, -0.6));
    if (cam.distanceToSquared(p) > 500 * 500) continue;
    fx.smoke(p, age < r.fire ? 0.12 : 0.3, 1.6); if (age < r.fire) { fx.fire(p); if (Math.random() < 0.5) fx.fire(p); }
  }
}

// ---------- cavities, scorch, rubble: two shared meshes rebuilt when the set changes ----------
export function rubble(x, y, z, rad, cols, h = 0.6) { rubbles.push({ x, y, z, rad, cols: cols || [0x7a756c], h, s: (Math.random() * 1e9) | 0 }); if (rubbles.length > 40) rubbles.shift(); rebuildFx(); }
function rebuildFx() {
  if (!cavMesh) {
    cavMesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); cavMesh.userData.dmg = 1; cavMesh.matrixAutoUpdate = false; cavMesh.frustumCulled = false; G.scene.add(cavMesh);
    scMesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); scMesh.userData.dmg = 1; scMesh.matrixAutoUpdate = false; scMesh.frustumCulled = false; scMesh.renderOrder = 3; G.scene.add(scMesh);
  }
  let P = [], C = [], SP = [], SC = [];   // (filled per record and cached on it: only new records are built)
  const AP = [], AC = [], ASP = [], ASC = [];
  const quad = (a, b, c, d, ca, cb = ca) => { P.push(...a, ...b, ...c, ...a, ...c, ...d); C.push(...ca, ...ca, ...cb, ...ca, ...cb, ...cb); };
  const boxW = (F, s0, s1, y0, y1, o0, o1, cl) => { const p = (s, y, o) => W(F, s, y, o); const k = [cl, cl.map(x => x * 0.8), cl.map(x => x * 0.65)];
    quad(p(s0, y1, o0), p(s1, y1, o0), p(s1, y1, o1), p(s0, y1, o1), k[0]); quad(p(s0, y0, o1), p(s1, y0, o1), p(s1, y1, o1), p(s0, y1, o1), k[1]); quad(p(s0, y0, o0), p(s0, y0, o1), p(s0, y1, o1), p(s0, y1, o0), k[2]); quad(p(s1, y0, o0), p(s1, y0, o1), p(s1, y1, o1), p(s1, y1, o0), k[2]); quad(p(s0, y0, o0), p(s1, y0, o0), p(s1, y0, o1), p(s0, y0, o1), k[2]); };
  const hexC = h => { col.setHex(h); return [col.r, col.g, col.b]; };
  for (const r of recs) {
    if (!r.fx) { P = []; C = []; SP = []; SC = []; build(r); r.fx = [P, C, SP, SC]; }
    AP.push(r.fx[0]); AC.push(r.fx[1]); ASP.push(r.fx[2]); ASC.push(r.fx[3]);
  }
  for (const q of rubbles) { if (!q.fx) { P = []; C = []; SP = []; SC = []; heap(boxW, q.x, q.y, q.z, q.rad, q.cols, q.h, mulberry(q.s), null); q.fx = [P, C]; } AP.push(q.fx[0]); AC.push(q.fx[1]); }
  const cat = A => { let n = 0; for (const a of A) n += a.length; const o = new Float32Array(n); n = 0; for (const a of A) { o.set(a, n); n += a.length; } return o; };
  cavMesh.geometry = set(cavMesh.geometry, cat(AP), cat(AC), 3); scMesh.geometry = set(scMesh.geometry, cat(ASP), cat(ASC), 4);
  cavMesh.visible = cavMesh.geometry.attributes.position.count > 0; scMesh.visible = scMesh.geometry.attributes.position.count > 0;
  function build(r) {
    const F = r.F, B = r.B, rr = mulberry(r.s);
    if (r.k === 's') { heap(boxW, r.x, r.gy, r.z, Math.max(r.w, r.d) * 0.45, r.cols || [0x7a756c], 1.6, rr, F); return; }
    const s0 = B[0], s1 = B[1], y0 = B[2], y1 = B[3], D = r.d, cx = (s0 + s1) / 2, cy = (y0 + y1) / 2;
    if (r.k !== 'f') {
      const dk = [0.05, 0.045, 0.04], md = [0.11, 0.1, 0.09], lt = [0.2, 0.18, 0.16], p = (s, y, o) => W(F, s, y, o);
      quad(p(s0, y0, -D), p(s1, y0, -D), p(s1, y1, -D), p(s0, y1, -D), dk);
      quad(p(s0, y0, -D), p(s0, y1, -D), p(s0, y1, 0.02), p(s0, y0, 0.02), dk, lt); quad(p(s1, y0, -D), p(s1, y1, -D), p(s1, y1, 0.02), p(s1, y0, 0.02), dk, lt);
      quad(p(s0, y0, -D), p(s1, y0, -D), p(s1, y0, 0.02), p(s0, y0, 0.02), md, lt);
      if (r.k !== 'c' || y1 < r.top) quad(p(s0, y1, -D), p(s1, y1, -D), p(s1, y1, 0.02), p(s0, y1, 0.02), dk, md);
      // broken floor slabs with rebar
      const base = r.gy + GF;
      for (let yf = base; yf < y1 - 0.4; yf += FLOOR) {
        if (yf < y0 + 0.4) continue; const n = 4 + (rr() * 3 | 0);
        for (let i = 0; i < n; i++) {
          const a = s0 + (s1 - s0) * i / n, b = s0 + (s1 - s0) * (i + 1) / n, ext = -0.2 + rr() * 0.6, droop = rr() * 0.3;
          boxW(F, a, b, yf - 0.3 - droop * 0.5, yf - droop * 0.5, -D, ext, [0.46, 0.45, 0.42]);
          for (let k = 0; k < 2; k++) { const s = a + rr() * (b - a); boxW(F, s - 0.02, s + 0.02, yf - 0.2 - droop - rr() * 0.3, yf - 0.16 - droop * 0.5, ext, ext + 0.3 + rr() * 0.5, [0.3, 0.17, 0.1]); }
        }
      }
      for (let i = 0; i < 10; i++) { const s = s0 + rr() * (s1 - s0), o = -D + rr() * (D + 0.2), a = 0.15 + rr() * 0.5, c = 0.18 + rr() * 0.2; boxW(F, s - a, s + a * 0.8, y0, y0 + a * (0.5 + rr()), o - a * 0.6, o + a * 0.6, [c, c * 0.95, c * 0.9]); }
    }
    // scorched rim: a ragged ring that hides the straight cut and fades out over the facade
    const Mb = r.M || B, mx = (Mb[0] + Mb[1]) / 2, my = (Mb[2] + Mb[3]) / 2, hx = (Mb[1] - Mb[0]) / 2, hy = (Mb[3] - Mb[2]) / 2;
    const N = 32, ix = r.k === 'f' ? 0.05 : hx * 0.85, iy = r.k === 'f' ? 0.05 : hy * 0.85, ox = (B[1] - B[0]) / 2 + 0.7 + 0.22 * r.w, oy = (B[3] - B[2]) / 2 + 0.7 + 0.22 * r.w, ring = [];
    for (let i = 0; i <= N; i++) { const a = (i % N) / N * Math.PI * 2, j1 = 0.8 + rr() * 0.35, j2 = 0.8 + rr() * 0.4, ca = Math.cos(a), sa = Math.sin(a), mr = 1.12 + rr() * 0.25; ring.push([ca * ix * j1, sa * iy * j1, ca * ((B[1] - B[0]) / 2) * mr, sa * ((B[3] - B[2]) / 2) * mr, ca * ox * j2, sa * oy * j2]); }
    ring[N] = ring[0];
    const yMin = r.gy + 0.05, sp = (s, y) => W(F, mx + s, Math.max(yMin, my + y), 0.08), ci = [0.03, 0.028, 0.025, r.k === 'f' ? 0.92 : 0.97], cm = [0.05, 0.045, 0.04, 0.9], co = [0.07, 0.065, 0.06, 0];
    const tri2 = (a, b, c, d, ca, cb) => { SP.push(...a, ...b, ...c, ...a, ...c, ...d); SC.push(...ca, ...ca, ...cb, ...ca, ...cb, ...cb); };
    for (let i = 0; i < N; i++) { const a = ring[i], b = ring[i + 1]; tri2(sp(a[0], a[1]), sp(b[0], b[1]), sp(b[2], b[3]), sp(a[2], a[3]), ci, cm); tri2(sp(a[2], a[3]), sp(b[2], b[3]), sp(b[4], b[5]), sp(a[4], a[5]), cm, co); }
    if (r.k === 'f') for (let i = 0; i < N; i++) { const a = ring[i], b = ring[i + 1]; SP.push(...sp(0, 0), ...sp(b[0], b[1]), ...sp(a[0], a[1])); SC.push(...ci, ...ci, ...ci); }
  }
  function heap(bw, x, y, z, rad, cols, h, rr, F0) {
    const F = { ox: x, oz: z, nx: 0, nz: 1, tx: 1, tz: 0 };
    for (let i = 0; i < 30; i++) { const a = rr() * Math.PI * 2, d = Math.sqrt(rr()) * rad, s = Math.cos(a) * d, o = Math.sin(a) * d, k = 0.2 + rr() * 0.45, hh = h * (1 - d / (rad + 0.01)) * (0.6 + rr() * 0.8) + 0.15, c = hexC(cols[(rr() * cols.length) | 0]).map(v => v * (0.55 + rr() * 0.35));
      bw(F, s - k, s + k, groundY(x + s, z + o) - 0.05, groundY(x + s, z + o) + hh, o - k * 0.8, o + k * 0.8, c); }
  }
}
function set(old, P, C, cs) {   // a fresh geometry every time (sizes change)
  old.dispose(); const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, cs));
  if (cs === 3) g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}

// ---------- network: other players' records ----------
export function applyRemote(r) {
  if (r.k === 's') { const c = findStruct(r.x, r.z); if (c) destroyStructure(c, true); return; }
  if (recs.some(o => o.k === r.k && Math.abs(o.x - r.x) < 0.3 && Math.abs(o.z - r.z) < 0.3 && Math.abs(o.y - r.y) < 0.3)) return;
  addRec({ k: r.k, x: r.x, y: r.y, z: r.z, nx: r.nx, nz: r.nz, w: r.w, h: r.h, d: r.d, s: r.s, c: r.c, top: r.top, gy: groundY(r.x, r.z) }, true);
}
export const records = () => recs;
G.collidersNear = collidersNear; G.onVehicleImpact = vehicleImpact;
// build the triangle grids of the big world meshes in idle time after the start (one mesh per idle callback), so the first hole does not stall
export function warmDestruct() {
  const idle = window.requestIdleCallback || (f => setTimeout(f, 50)); let i = 0;
  const next = () => { if (!G.scene) return; const L = candidates(); if (i >= L.length) return; const m = L[i++]; if (m.geometry.index.count > 3000) grid(stateOf(m)); idle(next); };
  setTimeout(() => idle(next), 4000);
}
G.destruct = { vehicleImpact, blast, rubble, destroyStructure, applyRemote, records, clearAll, stats, makeHole: (x, y, z, nx, nz, D, c) => makeHole(new THREE.Vector3(x, y, z), nx, nz, D, c) };
