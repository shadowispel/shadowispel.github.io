// City builder: districts, super-blocks, streets, sidewalks, street furniture, vegetation instancing.
import { THREE, Geo, canvasTex, rnd, pick, fbm, TAU } from './util.js';
import { CITY, AIRPORT, AIRPORTS, SUBURB, SUPER, superOf, vOff, hOff, xOff, RIVER, AVENUE, inRiver, inCityBlock, getH, groundY, surfaceAt, inRect, desertW, mountainW, mats, roads, nodes } from './terrain.js';
import { addCircle } from './collide.js';
import { nightMats } from './env.js';
import { createBuilder, frames, P as FP, obox, cyl, signUV, FLOOR, GF } from './facade.js';
import { normalMap } from './tex.js';
import { walkPoints } from './world.js';
import { buildSuper, updateSupers } from './supers.js';
import { buildTown, airport } from './town.js';
import { GN } from './gnesta_map.js';
import { buildGnesta, updateGnesta, gnScatter, gnPlaceAt } from './gnesta.js';

export const spawns = [];      // parked vehicles {type,x,z,yaw,[roof]}
export const pickupSpots = []; // {kind,x,z}
export const veg = [];         // instanced props {type,x,z,yaw,s,[y],[nc]}
export const SPOTS = {};
const P = CITY.pitch, Y = CITY.y, SY = Y + 0.25;
const blockX = i => CITY.x0 + 14 + i * P, blockZ = j => CITY.z0 + 14 + j * P, XI = i => CITY.x0 + 7 + i * P, ZJ = j => CITY.z0 + 7 + j * P;
const CURB = [0.62, 0.62, 0.6], CURBS = [0.44, 0.44, 0.43], WHITE = [0.86, 0.86, 0.82], YELLOW = [0.85, 0.68, 0.14];

const DNAME = { fin: 'Finanskvarteren', old: 'Gamla stan', fun: 'Nöjeskvarteren', res: 'Bostadskvarteren', hotel: 'Strandsidan', mix: 'Centrum', mall: 'Gallerian', terminal: 'Centralstationen', hospital: 'Sjukhuset', park: 'Stadsparken', industry: 'Industriområdet', civic: 'Rådhustorget', stadium: 'Arenan', river: 'Kanalen' };
function districtOf(i, j) {
  const k = superOf[j * CITY.nx + i]; if (k >= 0) return SUPER[k].kind;
  if (j === 7) return 'hotel';
  if (i >= 4 && i <= 5 && j >= 4 && j <= 5) return 'fun';
  if (i >= 5 && i <= 7 && j >= 1 && j <= 4) return 'fin';
  if (i >= 2 && i <= 4 && j >= 1 && j <= 2) return 'old';
  if (j === 0 || i >= 8) return 'res';
  return 'mix';
}
// Swedish display name of the district at a world position ('' outside named places)
export function districtAt(x, z) {
  if (GN) return gnPlaceAt(x, z);
  if (inRect(x, z, CITY)) { const i = Math.min(CITY.nx - 1, Math.max(0, Math.floor((x - CITY.x0 - 7) / P))), j = Math.min(CITY.nz - 1, Math.max(0, Math.floor((z - CITY.z0 - 7) / P))); return DNAME[districtOf(i, j)]; }
  if (inRect(x, z, SUBURB)) return 'Villastaden';
  if (inRect(x, z, AIRPORT)) return 'Flygplatsen';
  return '';
}

// ---------- the diagonal avenue ("Diagonalen") ----------
const AV = AVENUE, AVL = Math.hypot(AV.x1 - AV.x0, AV.z1 - AV.z0), ADX = (AV.x1 - AV.x0) / AVL, ADZ = (AV.z1 - AV.z0) / AVL;
const avD = (x, z) => { const t = (x - AV.x0) * ADX + (z - AV.z0) * ADZ; return t < -8 || t > AVL + 8 ? 1e9 : Math.abs(-(x - AV.x0) * ADZ + (z - AV.z0) * ADX); };
const avHit = (cx, cz, hx, hz, m) => avD(cx, cz) < m + hx * Math.abs(ADZ) + hz * Math.abs(ADX);
const TACT = [0.74, 0.6, 0.14], GUT = [0.47, 0.47, 0.46];

// ---------- shared build context ----------
const C = { Y, SY, spawns, pickupSpots, SPOTS, veg, blockX, blockZ, XI, ZJ, WHITE, YELLOW, CURB };
C.prop = (type, x, z, yaw = 0, s = 1, y = SY, nc = false) => { if (y < SY + 1.5 && avD(x, z) < 8.2) return; veg.push({ type, x, z, yaw, s, y, nc }); };
// flat ground quad (seen from above); sc = texture tile size in metres
C.gq = (g, x0, z0, x1, z1, y, sc = 4, col) => g.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [x0 / sc, -z1 / sc, x1 / sc, -z0 / sc], col);
// vertical wall quad from (x0,z0) to (x1,z1); travelling +x it faces +z
C.wall = (g, x0, z0, x1, z1, y0, y1, col, sc = 4) => { const L = Math.hypot(x1 - x0, z1 - z0); g.quad([x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], [0, y0 / sc, L / sc, y1 / sc], col); };
C.wp = (x, z) => { walkPoints.push({ x, z, links: [] }); return walkPoints.length - 1; };
C.wl = (a, b) => { if (a !== b && !walkPoints[a].links.includes(b)) { walkPoints[a].links.push(b); walkPoints[b].links.push(a); } };
// paved footpath along a polyline, with walk points
C.path = (pts, w = 3, y = SY + 0.03, closed = false) => {
  const ids = pts.map(p => C.wp(p[0], p[1]));
  for (let k = 0; k < pts.length - (closed ? 0 : 1); k++) {
    const a = pts[k], b = pts[(k + 1) % pts.length]; let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; const nx = -tz * w / 2, nz = tx * w / 2, e = w / 2;
    C.pave.quad([a[0] - nx - tx * e, y, a[1] - nz - tz * e], [a[0] + nx - tx * e, y, a[1] + nz - tz * e], [b[0] + nx + tx * e, y, b[1] + nz + tz * e], [b[0] - nx + tx * e, y, b[1] - nz + tz * e], [0, 0, w / 4, l / 4]);
    C.wl(ids[k], ids[(k + 1) % pts.length]);
  }
  return ids;
};
// raised sidewalk slab with curb; top = 'pave' | 'grass' | 'asphalt' | 'none'
C.slab = (x0, z0, x1, z1, top = 'pave') => {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2, c = 0.32;
  C.flat.box(cx, cz, hx, hz, Y - 0.6, SY, { col: CURBS, top: false });
  for (const [a, b, d, e] of [[x0, z0, x1, z0 + c], [x0, z1 - c, x1, z1], [x0, z0 + c, x0 + c, z1 - c], [x1 - c, z0 + c, x1, z1 - c]]) C.gq(C.flat, a, b, d, e, SY, 4, CURB);
  if (top === 'pave') C.gq(C.pave, x0 + c, z0 + c, x1 - c, z1 - c, SY);
  else if (top === 'brick') C.gq(C.brick, x0 + c, z0 + c, x1 - c, z1 - c, SY, 1.6);
  else if (top === 'grass') C.gq(C.grass, x0 + c, z0 + c, x1 - c, z1 - c, SY, 9, [0.25 + rnd() * 0.04, 0.45, 0.16]);
  else if (top === 'asphalt') C.gq(C.flat, x0 + c, z0 + c, x1 - c, z1 - c, SY, 4, [0.2, 0.2, 0.21]);
  for (const [a, b, d, e] of [[x0 - 0.45, z0 - 0.45, x1 + 0.45, z0], [x0 - 0.45, z1, x1 + 0.45, z1 + 0.45], [x0 - 0.45, z0, x0, z1], [x1, z0, x1 + 0.45, z1]]) C.gq(C.paint, a, b, d, e, Y + 0.12, 4, GUT);
  for (const f of frames(cx, cz, hx, hz)) C.B.ao.quad(FP(f, 0, Y + 0.115, 1.1), FP(f, f.w, Y + 0.115, 1.1), FP(f, f.w, Y + 0.115, 0), FP(f, 0, Y + 0.115, 0), C.B.AOUV);
};
// point on side k of a rect: t along the side, d metres inside the edge; yaw faces the street
const sideFn = (x0, z0, x1, z1) => (k, t, d) => k === 0 ? [x0 + t, z0 + d, Math.PI] : k === 1 ? [x0 + t, z1 - d, 0] : k === 2 ? [x0 + d, z0 + t, -Math.PI / 2] : [x1 - d, z0 + t, Math.PI / 2];
// street furniture along the four sidewalks of a rect
C.furnish = (x0, z0, x1, z1, o = {}) => {
  const S = sideFn(x0, z0, x1, z1), put = (type, k, t, d, yaw, s = 1) => { const [x, z, yw] = S(k, t, d); if (!inRiver(x, z)) C.prop(type, x, z, yaw ?? yw, s); };
  for (let k = 0; k < 4; k++) {
    if (o.skip && o.skip.includes(k)) continue;
    const L = k < 2 ? x1 - x0 : z1 - z0;
    for (let t = 24; t < L - 10; t += 42) put('streetlight', k, t, 1.3);
    if (rnd() < (o.trees ?? 0.55)) for (let t = 13; t < L - 8; t += 25 + rnd() * 3) put(o.palm ? 'palm' : 'street_tree', k, t, 1.3, rnd() * TAU, o.palm ? 0.85 + rnd() * 0.3 : 0.62 + rnd() * 0.16);
    if (rnd() < 0.28) for (let t = 17; t < L - 8; t += 19.5) put('parking_meter', k, t, 0.7);
    if (rnd() < 0.65) put('trash_can', k, 29 + rnd() * 5, 1.0);
    if (rnd() < 0.4) put('hydrant', k, L - 30, 0.85);
    if (rnd() < 0.22) put('mailbox', k, L - 19, 1.0);
    if (rnd() < 0.16) put('bus_stop', k, L / 2 + 6, 1.15);
    if (rnd() < 0.07) for (let n = 0; n < 4; n++) { const [x, z] = S(k, 50 + n * 2.4, -1.3); C.prop('cone', x, z, 0, 1, Y + 0.1); }
    if (o.bside === false) continue;
    if (rnd() < 0.5) put('bench', k, 16 + rnd() * 10, 5.1);
    if (rnd() < 0.4) put('bench', k, L - 26 + rnd() * 8, 5.1);
    if (rnd() < 0.35) for (const t of [L / 2 - 5, L / 2, L / 2 + 5]) put('planter', k, t, 5.2);
    if (rnd() < 0.12) put('newsstand', k, 9.5, 4.9);
    if (rnd() < 0.3) { const [x, z, yw] = S(k, L - 13 - rnd() * 6, 4.7); bikeRack(x, z, yw); }
  }
};
// bicycle rack with a few parked bikes; yaw = direction facing the street. The bike in the last slot is a real one you can ride away.
function bikeRack(x, z, yaw) {
  if (avD(x, z) < 11 || inRiver(x, z)) return;
  const nx = Math.sin(yaw), nz = Math.cos(yaw), f = { ox: x - nz * 1.4, oz: z + nx * 1.4, tx: nz, tz: -nx, nx, nz, w: 2.8 }, g = C.flat, M = [0.55, 0.57, 0.6];
  let live = false;
  for (let k = 0; k < 4; k++) {
    const s = 0.2 + k * 0.8;
    obox(g, f, s - 0.03, s + 0.03, SY, SY + 0.85, -0.4, -0.34, M, 9 | 16); obox(g, f, s - 0.03, s + 0.03, SY, SY + 0.85, 0.34, 0.4, M, 9 | 16); obox(g, f, s - 0.03, s + 0.03, SY + 0.8, SY + 0.86, -0.4, 0.4, M, 2 | 4 | 8);
    if (rnd() < 0.6) {
      const b = s + 0.22, col = pick([[0.7, 0.12, 0.1], [0.1, 0.3, 0.6], [0.85, 0.7, 0.1], [0.12, 0.12, 0.13], [0.2, 0.5, 0.25], [0.85, 0.85, 0.85]], rnd), T = [0.06, 0.06, 0.07];
      if (k === 3) { const p = FP(f, b + 0.25, 0, 0); spawns.push({ type: 'bicycle', x: p[0], z: p[2], yaw }); live = true; continue; }
      for (const wo of [-0.52, 0.52]) for (let q = 0; q < 8; q++) { const a0 = q / 8 * TAU, a1 = (q + 1) / 8 * TAU, pt = (a, r) => FP(f, b, SY + 0.34 + Math.sin(a) * r, wo + Math.cos(a) * r), A = pt(a0, 0.25), B = pt(a1, 0.25), Cc = pt(a1, 0.34), D = pt(a0, 0.34); g.quad(A, B, Cc, D, null, T); g.quad(D, Cc, B, A, null, T); }
      obox(g, f, b - 0.02, b + 0.02, SY + 0.6, SY + 0.65, -0.3, 0.42, col, 15 | 16); obox(g, f, b - 0.02, b + 0.02, SY + 0.34, SY + 0.82, -0.3, -0.25, col, 15 | 16); obox(g, f, b - 0.02, b + 0.02, SY + 0.34, SY + 0.92, 0.44, 0.49, col, 15 | 16);
      obox(g, f, b - 0.22, b + 0.22, SY + 0.9, SY + 0.94, 0.43, 0.47, T, 15 | 16); obox(g, f, b - 0.07, b + 0.07, SY + 0.8, SY + 0.85, -0.38, -0.16, T, 15 | 16);
    }
  }
  if (live) { const p = FP(f, 1.2, 0, 0); addCircle(p[0], p[2], 0.95, SY + 1.1); } else addCircle(x, z, 1.25, SY + 1.1);   // (the live bike's slot stays free)
}
// orange/white construction barrier
function barrier(x, z, alongX, y) {
  const g = C.flat, O = [0.92, 0.42, 0.05], W = [0.92, 0.92, 0.9];
  for (let k = 0; k < 4; k++) { const o = -0.75 + k * 0.5; if (alongX) g.box(x + o, z, 0.25, 0.04, y + 0.7, y + 1.0, { col: k % 2 ? W : O }); else g.box(x, z + o, 0.04, 0.25, y + 0.7, y + 1.0, { col: k % 2 ? W : O }); }
  for (const o of [-0.8, 0.8]) { if (alongX) g.box(x + o, z, 0.04, 0.25, y, y + 1.0, { col: [0.3, 0.3, 0.32], top: false }); else g.box(x, z + o, 0.25, 0.04, y, y + 1.0, { col: [0.3, 0.3, 0.32], top: false }); }
  addCircle(x, z, 0.45, y + 1);
}
const noPark = [];
// a fenced-off roadworks site in the curb lane on the south side of horizontal street j, east of intersection i
function roadworks(i, j) {
  if (hOff(i, j)) return;
  const X = XI(i), Z = ZJ(j), y = Y + 0.1, x0 = X + 32, x1 = X + 58;
  noPark.push([x0 - 8, Z + 3, x1 + 8, Z + 8]);
  for (let x = x0 + 1; x < x1; x += 2.2) barrier(x, Z + 4.75, true, y);
  barrier(x0 - 0.2, Z + 5.9, false, y); barrier(x1 + 0.2, Z + 5.9, false, y);
  for (let k = 0; k < 5; k++) veg.push({ type: 'cone', x: x0 - 2 - k * 2.2, z: Z + 4.6 + k * 0.5, yaw: 0, s: 1, y, nc: false });
  C.gq(C.paint, x0 + 3, Z + 5.1, x0 + 9, Z + 6.8, y + 0.03, 4, [0.05, 0.045, 0.04]);
  cyl(C.flat, x0 + 12.5, Z + 5.9, 1.3, 0.2, y, y + 0.9, 7, [0.42, 0.32, 0.22]); cyl(C.flat, x0 + 14.2, Z + 6.1, 0.9, 0.1, y, y + 0.6, 6, [0.38, 0.3, 0.2]);
  for (let k = 0; k < 3; k++) cyl(C.flat, x0 + 5 + k * 0.5, Z + 5.4 + k * 0.45, 0.22, 0.22, y + 0.02 + k * 0.01, y + 0.5, 8, [0.5, 0.5, 0.52]);
  spawns.push({ type: 'pickup', x: x1 - 6, z: Z + 5.8, yaw: -Math.PI / 2 });
}
// wooden utility poles with sagging wires along the north side of a block
function utilityLine(bx, bz, cont) {
  const g = C.flat, WD = [0.36, 0.26, 0.17], z = bz + 0.6, ts = cont ? [8, 40, 72, 112] : [8, 40, 72];
  ts.forEach((t, k) => {
    const x = bx + t;
    if (k < 3 && avD(x, z) > 9) { g.box(x, z, 0.13, 0.13, SY, SY + 9.2, { col: WD }); g.box(x, z, 0.07, 1.0, SY + 8.3, SY + 8.45, { col: WD }); g.box(x, z, 0.07, 0.7, SY + 7.5, SY + 7.62, { col: WD }); addCircle(x, z, 0.2, SY + 9); }
    if (k === 0) return;
    const xp = bx + ts[k - 1], xm = (x + xp) / 2;
    for (const dz of [-0.9, 0, 0.9]) for (const [a, b, ya, yb] of [[xp, xm, SY + 8.5, SY + 7.6], [xm, x, SY + 7.6, SY + 8.5]]) { const A = [a, ya, z + dz], B = [b, yb, z + dz], Cc = [b, yb + 0.05, z + dz], D = [a, ya + 0.05, z + dz]; g.quad(A, B, Cc, D, null, [0.05, 0.05, 0.05]); g.quad(D, Cc, B, A, null, [0.05, 0.05, 0.05]); }
  });
}
function avenue(scene) {
  const g = new Geo(), n = Math.ceil(AVL / 1.5), hw = AV.w / 2; let prev = null, v = 0;
  for (let i = 0; i <= n; i++) {
    const t = i / n * AVL, x = AV.x0 + ADX * t, z = AV.z0 + ADZ * t, pt = o => { const px = x - ADZ * o, pz = z + ADX * o; return [px, groundY(px, pz) + 0.035, pz]; }, cur = { L: pt(hw), C: pt(0), R: pt(-hw) };
    cur.L2 = pt(hw + 3.2); cur.R2 = pt(-hw - 3.2);
    if (prev) {
      const d = AVL / n / 8; g.quad(prev.R, prev.C, cur.C, cur.R, [0, v, 0.5, v + d]); g.quad(prev.C, prev.L, cur.L, cur.C, [0.5, v, 1, v + d]);
      if (!inCityBlock(cur.L2[0], cur.L2[2]) || !inCityBlock(prev.L2[0], prev.L2[2])) g.quad(prev.L, prev.L2, cur.L2, cur.L, [0.1, v, 0.16, v + d]);
      if (!inCityBlock(cur.R2[0], cur.R2[2]) || !inCityBlock(prev.R2[0], prev.R2[2])) g.quad(prev.R2, prev.R, cur.R, cur.R2, [0.1, v, 0.16, v + d]);
      v += d;
    }
    prev = cur;
  }
  const me = new THREE.Mesh(g.build(), mats.road); me.receiveShadow = true; me.matrixAutoUpdate = false; scene.add(me);
  // traffic graph: nodes along the avenue, joined to the street lattice where it crosses a street
  const lat = new Map(); for (const nd of nodes) if (nd.ci !== undefined) lat.set(nd.ci + ',' + nd.cj, nd);
  const link = (a, b) => { if (a && b && a !== b && !a.links.includes(b)) { a.links.push(b); b.links.push(a); } };
  const mk = t => { const nd = { x: AV.x0 + ADX * t, z: AV.z0 + ADZ * t, links: [], id: nodes.length, t: true, city: true, road: -2 }; nodes.push(nd); return nd; };
  const pts = [{ t: 0, n: lat.get('2,0') }, { t: AVL, n: lat.get('8,5') }];
  for (let i = 3; i <= 7; i++) { const t = (XI(i) - AV.x0) / ADX, j = Math.floor((AV.z0 + ADZ * t - ZJ(0)) / P); if (!vOff(i, j)) pts.push({ t, ends: [lat.get(i + ',' + j), lat.get(i + ',' + (j + 1))] }); }
  for (let j = 1; j <= 4; j++) { const t = (ZJ(j) - AV.z0) / ADZ, i = Math.floor((AV.x0 + ADX * t - XI(0)) / P); if (!hOff(i, j)) pts.push({ t, ends: [lat.get(i + ',' + j), lat.get((i + 1) + ',' + j)] }); }
  pts.sort((a, b) => a.t - b.t);
  let last = null;
  for (const p of pts) {
    if (!p.n) { p.n = mk(p.t); if (p.ends) for (const e of p.ends) link(p.n, e); }
    if (last) { let a = last.n; const gap = p.t - last.t, k = Math.ceil(gap / 30) - 1; for (let q = 1; q <= k; q++) { const m = mk(last.t + gap * q / (k + 1)); link(a, m); a = m; } link(a, p.n); }
    last = p;
  }
  // tree rows and lamps along it
  for (let t = 12; t < AVL - 8; t += 16) for (const sd of [-1, 1]) {
    const x = AV.x0 + ADX * t - ADZ * sd * 8.7, z = AV.z0 + ADZ * t + ADX * sd * 8.7; if (!inCityBlock(x, z)) continue;
    if ((t / 16 | 0) % 3 === 1) veg.push({ type: 'streetlight', x, z, yaw: Math.atan2(-ADZ * -sd, ADX * -sd), s: 1, y: SY }); else veg.push({ type: 'street_tree', x, z, yaw: rnd() * TAU, s: 0.6 + rnd() * 0.15, y: SY });
  }
}
// painted H helipad
C.helipad = (x, z, y, r = 7) => {
  const g = C.paint, n = 20;
  for (let k = 0; k < n; k++) { const a0 = k / n * TAU, a1 = (k + 1) / n * TAU, p = (a, rr) => [x + Math.cos(a) * rr, y, z + Math.sin(a) * rr]; g.quad(p(a1, r), p(a0, r), p(a0, r - 0.5), p(a1, r - 0.5), null, YELLOW); }
  C.gq(g, x - 2.4, z - 3, x - 1.6, z + 3, y, 4, WHITE); C.gq(g, x + 1.6, z - 3, x + 2.4, z + 3, y, 4, WHITE); C.gq(g, x - 1.6, z - 0.4, x + 1.6, z + 0.4, y, 4, WHITE);
};
// rows of painted parking bays with random parked cars (cars along z)
C.parking = (x0, z0, x1, z1, y, fill = 0.45, types = ['sedan', 'sedan', 'suv', 'sport', 'muscle', 'pickup', 'van', 'motorcycle']) => {
  for (let z = z0 + 3; z + 5.6 <= z1; z += 13) {
    C.gq(C.paint, x0, z + 2.74, x1, z + 2.86, y, 4, WHITE);
    for (let x = x0, n = 0; x <= x1 + 0.01; x += 3, n++) {
      C.gq(C.paint, x - 0.06, z, x + 0.06, z + 5.6, y, 4, WHITE);
      if (x + 3 <= x1 && rnd() < fill) spawns.push({ type: pick(types, rnd), x: x + 1.5, z: z + (n % 2 ? 1.3 : 4.2), yaw: n % 2 ? 0 : Math.PI });
    }
  }
};

function normalBlock(i, j, dist) {
  const bx = blockX(i), bz = blockZ(j), B = C.B;
  const cut = avHit(bx + 45, bz + 45, 45, 45, 10);
  C.slab(bx, bz, bx + 90, bz + 90, dist === 'fin' ? 'pave' : 'brick');
  C.furnish(bx, bz, bx + 90, bz + 90, { palm: dist === 'hotel' || i === 0, trees: dist === 'fin' ? 0.8 : 0.6 });
  if ((dist === 'old' || dist === 'res') && j > 0) utilityLine(bx, bz, i + 1 < CITY.nx && superOf[j * CITY.nx + i + 1] < 0 && ['old', 'res'].includes(districtOf(i + 1, j)));
  const lots = [];
  if (dist === 'old') { for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) lots.push([6 + c * 19.5, r ? 47 : 6, 19.5, 37, 1]); C.prop('dumpster', bx + 30, bz + 45, 0); C.prop('dumpster', bx + 64, bz + 45, 0); }
  else {
    const lay = cut ? 4 : dist === 'fin' ? pick([1, 1, 2, 4], rnd) : dist === 'hotel' ? 2 : dist === 'mix' || dist === 'fun' ? pick([2, 4, 4], rnd) : pick([2, 4], rnd);
    if (lay === 1) lots.push([6, 6, 78, 78]);
    else if (lay === 2) { if (dist !== 'hotel' && rnd() < 0.5) lots.push([6, 6, 37, 78], [47, 6, 37, 78]); else lots.push([6, 6, 78, 37], [6, 47, 78, 37]); }
    else lots.push([6, 6, 37, 37], [47, 6, 37, 37], [6, 47, 37, 37], [47, 47, 37, 37]);
    if (lay !== 1) { if (lots[0][2] < 40) { C.prop('dumpster', bx + 45, bz + 14, Math.PI / 2); C.prop('dumpster', bx + 45, bz + 76, Math.PI / 2); } else { C.prop('dumpster', bx + 14, bz + 45, 0); C.prop('dumpster', bx + 76, bz + 45, 0); } }
  }
  for (const [lx, lz, lw, ld, row] of lots) {
    const cx = bx + lx + lw / 2, cz = bz + lz + ld / 2;
    if (avHit(cx, cz, lw / 2, ld / 2, 11)) {   // the avenue cuts this lot: fill what is left with small buildings and a pocket plaza
      const nx = lw > 30 ? 2 : 1, nz = 2, sw = lw / nx, sd = ld / nz;
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
        const sx = bx + lx + sw * (a + 0.5), sz = bz + lz + sd * (b + 0.5);
        if (!avHit(sx, sz, sw / 2, sd / 2, 10.5)) B.tower(sx, sz, sw / 2 - 0.4, sd / 2 - 0.4, GF + (2 + (rnd() * (dist === 'fin' ? 9 : 4) | 0)) * FLOOR, dist === 'fin' ? pick([2, 4, 6, 0], rnd) : pick([3, 6, 5, 2], rnd), Y);
        else for (let n = 0; n < 4; n++) { const x = sx + (rnd() - 0.5) * (sw - 4), z = sz + (rnd() - 0.5) * (sd - 4), d = avD(x, z); if (d > 10.5 && d < 26) C.prop(n === 3 ? 'bench' : n === 2 ? 'planter' : 'street_tree', x, z, rnd() * TAU, n < 2 ? 0.65 : 1); }
      }
      continue;
    }
    if (!row && rnd() < 0.06) {   // small plaza instead of a building
      pickupSpots.push({ kind: pick(['pistol', 'smg', 'health', 'armor', 'rifle'], rnd), x: cx + 4, z: cz + 4 });
      for (const [dx, dz] of [[-8, -8], [8, -8], [-8, 8], [8, 8]]) C.prop('planter', cx + dx, cz + dz);
      C.prop('bench', cx - 5, cz, Math.PI / 2); C.prop('bench', cx + 5, cz, -Math.PI / 2); C.flat.box(cx, cz, 1.2, 1.2, SY, SY + 1, { col: CURB }); C.flat.box(cx, cz, 0.5, 0.5, SY + 1, SY + 6.5, { col: [0.3, 0.32, 0.34] }); addCircle(cx, cz, 1.6, SY + 6);
      continue;
    }
    const ins = row ? 0 : 0.5 + rnd() * 3, hx = lw / 2 - (row ? 0.02 : ins), hz = ld / 2 - ins;
    let fl, st;
    if (dist === 'fin') { fl = lots.length === 4 ? 14 + rnd() * 16 : 22 + rnd() * 22; st = pick([0, 1, 0, 1, 2, 4], rnd); }
    else if (dist === 'old') { fl = 2 + rnd() * 4; st = pick([3, 6, 5, 3, 6, 2], rnd); }
    else if (dist === 'fun') { fl = 3 + rnd() * 6; st = pick([6, 3, 5, 1], rnd); }
    else if (dist === 'res') { fl = 4 + rnd() * 7; st = pick([3, 4, 5, 6], rnd); }
    else if (dist === 'hotel') { fl = 8 + rnd() * 9; st = pick([5, 0, 4], rnd); }
    else { fl = 3 + rnd() * 10; st = pick([0, 2, 3, 4, 5, 6], rnd); }
    fl |= 0;
    const wantHeli = !C.towerHeli && dist === 'fin' && fl > 28 && lots.length <= 2;
    const top = B.tower(cx, cz, hx, hz, GF + fl * FLOOR, st, Y, { clear: wantHeli });
    if (wantHeli) { C.towerHeli = true; C.helipad(cx, cz, top + 0.06, 4.5); spawns.push({ type: 'heli', x: cx, z: cz, yaw: 0, roof: true }); }
    if (dist === 'fun' || (dist === 'hotel' && rnd() < 0.5)) {     // big glowing sign boards
      const fr = frames(cx, cz, hx, hz);
      for (let n = 0; n < (dist === 'fun' ? 3 : 1); n++) { const f = fr[rnd() * 4 | 0], w = Math.min(f.w - 2, 6 + rnd() * 8), s0 = 1 + rnd() * (f.w - w - 2), y0 = Y + GF + 0.6 + (rnd() * Math.max(1, fl - 2) | 0) * FLOOR; obox(C.flat, f, s0 - 0.15, s0 + w + 0.15, y0 - 0.15, y0 + 2.75, 0, 0.3, [0.08, 0.08, 0.09], 15); obox(C.sign, f, s0, s0 + w, y0, y0 + 2.6, 0.3, 0.36, null, 1, signUV(rnd() * 8 | 0)); }
    }
  }
}

function streets() {
  const g = C.paint, y = Y + 0.13, R = RIVER;
  // base asphalt under all streets (split around the canal)
  C.gq(C.ground, CITY.x0, CITY.z0, CITY.x1, R.z0, Y + 0.06, 24); C.gq(C.ground, CITY.x0, R.z1, CITY.x1, CITY.z1, Y + 0.06, 24);
  for (const [a, b] of [[CITY.x0, R.x0], ...R.gaps, [R.x1, CITY.x1]]) C.gq(C.ground, a, R.z0, b, R.z1, Y + 0.06, 24);
  for (let i = 0; i <= CITY.nx; i++) for (let j = 0; j <= CITY.nz; j++) {
    if (xOff(i, j)) continue;
    const X = XI(i), Z = ZJ(j), n = j > 0 && !vOff(i, j - 1), s = j < CITY.nz && !vOff(i, j), w = i > 0 && !hOff(i - 1, j), e = i < CITY.nx && !hOff(i, j), cnt = n + s + w + e;
    if (cnt >= 3) {
      for (let k = 0; k < 14; k++) {      // zebra crossings
        const a = -7 + k + 0.25, b = a + 0.5;
        if (n) C.gq(g, X + a, Z - 10.8, X + b, Z - 7.8, y, 4, WHITE); if (s) C.gq(g, X + a, Z + 7.8, X + b, Z + 10.8, y, 4, WHITE);
        if (w) C.gq(g, X - 10.8, Z + a, X - 7.8, Z + b, y, 4, WHITE); if (e) C.gq(g, X + 7.8, Z + a, X + 10.8, Z + b, y, 4, WHITE);
      }
      if (n) C.gq(g, X - 6.3, Z - 12, X - 0.3, Z - 11.6, y, 4, WHITE); if (s) C.gq(g, X + 0.3, Z + 11.6, X + 6.3, Z + 12, y, 4, WHITE);
      if (e) C.gq(g, X + 11.6, Z - 6.3, X + 12, Z - 0.3, y, 4, WHITE); if (w) C.gq(g, X - 12, Z + 0.3, X - 11.6, Z + 6.3, y, 4, WHITE);
      const pad = (a, b, c, d) => { const mx = (a + c) / 2, mz = (b + d) / 2; if (inCityBlock(mx, mz) && !inRiver(mx, mz)) C.gq(g, a, b, c, d, SY + 0.03, 4, TACT); };
      if (n) { pad(X + 7.35, Z - 10.4, X + 8.3, Z - 8.2); pad(X - 8.3, Z - 10.4, X - 7.35, Z - 8.2); } if (s) { pad(X + 7.35, Z + 8.2, X + 8.3, Z + 10.4); pad(X - 8.3, Z + 8.2, X - 7.35, Z + 10.4); }
      if (w) { pad(X - 10.4, Z + 7.35, X - 8.2, Z + 8.3); pad(X - 10.4, Z - 8.3, X - 8.2, Z - 7.35); } if (e) { pad(X + 8.2, Z + 7.35, X + 10.4, Z + 8.3); pad(X + 8.2, Z - 8.3, X + 10.4, Z - 7.35); }
      for (const [dx, dz, yaw] of [[7.9, 7.9, -Math.PI / 2], [-7.9, -7.9, Math.PI / 2]]) { const x = X + dx, z = Z + dz; if (inCityBlock(x, z) && !inRiver(x, z)) C.prop('traffic_light', x, z, yaw); }
    }
    // street segments leaving this intersection to the south / east: parking lane lines, manholes, median
    if (s && j !== 6) for (const sd of [-1, 1]) { C.gq(g, X + sd * 4.3 - 0.06, Z + 13, X + sd * 4.3 + 0.06, Z + 91, y, 4, WHITE); for (let t = 13; t <= 91; t += 6.5) C.gq(g, X + sd * 4.3 + (sd > 0 ? 0 : -2.5), Z + t - 0.06, X + sd * 4.3 + (sd > 0 ? 2.5 : 0), Z + t + 0.06, y, 4, WHITE); }
    if (e) for (const sd of [-1, 1]) { C.gq(g, X + 13, Z + sd * 4.3 - 0.06, X + 91, Z + sd * 4.3 + 0.06, y, 4, WHITE); for (let t = 13; t <= 91; t += 6.5) C.gq(g, X + t - 0.06, Z + sd * 4.3 + (sd > 0 ? 0 : -2.5), X + t + 0.06, Z + sd * 4.3 + (sd > 0 ? 2.5 : 0), y, 4, WHITE); }
    for (const [ok, dx, dz] of [[s, 0, 1], [e, 1, 0]]) if (ok && rnd() < 0.6) { const t = 25 + rnd() * 55, o = rnd() < 0.5 ? -2.6 : 2.6; cyl(g, X + dx * t + dz * o, Z + dz * t + dx * o, 0.5, 0.5, y - 0.02, y, 8, [0.13, 0.13, 0.14]); }
    if (i === 5 && s && j !== 2) {   // the boulevard: planted median
      const z0 = Z + 13, z1 = Z + 91; C.flat.box(X, (z0 + z1) / 2, 0.85, (z1 - z0) / 2, Y, Y + 0.38, { col: CURB, topCol: [0.24, 0.42, 0.16] });
      for (let z = z0 + 5; z < z1 - 3; z += 12) C.prop(j === 6 ? 'streetlight' : 'street_tree', X, z, j === 6 ? Math.PI / 2 : rnd() * TAU, 0.9 + rnd() * 0.25, Y + 0.38);
      for (let z = z0 + 11; z < z1 - 3; z += 12) C.prop('bush', X, z, rnd() * TAU, 0.6, Y + 0.38, true);
    }
  }
  // curb-side parked cars (one per bay at most)
  const T = ['sedan', 'sedan', 'sedan', 'suv', 'sport', 'muscle', 'pickup', 'van', 'motorcycle', 'sport'], seen = new Set();
  for (let n = 0; n < 100; n++) {
    const side = rnd() < 0.5 ? -1 : 1, slot = 1 + (rnd() * 10 | 0), t = 13 + slot * 6.5 + 3.25, type = pick(T, rnd), vert = rnd() < 0.5, a = rnd() * (CITY.nx + 1) | 0, b = rnd() * (CITY.nz + 1) | 0;
    const key = (vert ? 'v' : 'h') + a + '_' + b + side + slot; if (seen.has(key)) continue; seen.add(key);
    if (vert) { if (b < CITY.nz && !vOff(a, b) && b !== 6 && !(a === 0 && side < 0) && !(a === CITY.nx && side > 0)) spawns.push({ type, x: XI(a) + side * 5.6, z: ZJ(b) + t, yaw: side > 0 ? 0 : Math.PI }); }
    else if (a < CITY.nx && !hOff(a, b) && !(b === 0 && side < 0) && !(b === CITY.nz && side > 0)) spawns.push({ type, x: XI(a) + t, z: ZJ(b) + side * 5.6, yaw: side > 0 ? -Math.PI / 2 : Math.PI / 2 });
  }
}

export function buildCity(scene) {
  const B = C.B = createBuilder(C.prop);
  C.flat = B.flat; C.sign = B.sign; C.shop = B.shop; C.fac = B.fac;
  C.pave = new Geo(); C.brick = new Geo(); C.paint = new Geo(); C.grass = new Geo(); C.ground = new Geo(); C.ground2 = new Geo(); C.lit = new Geo(); C.water = new Geo(); C.scene = scene;
  if (GN) { for (const R of AIRPORTS) airport(C, R); buildGnesta(C, scene); }   // Gnesta: real streets and houses (js/gnesta.js); the airfield is the island's, unchanged
  else {
  for (const [i, j] of [[3, 2], [6, 1], [8, 4], [1, 2], [4, 7]]) roadworks(i, j);
  streets(); avenue(scene);
  for (let i = 0; i < CITY.nx; i++) for (let j = 0; j < CITY.nz; j++) if (superOf[j * CITY.nx + i] < 0) normalBlock(i, j, districtOf(i, j));
  for (const sb of SUPER) buildSuper(C, sb);
  buildTown(C);
  SPOTS.start = { x: XI(5) + 9.5, z: ZJ(4) + 20 };
  }
  for (let k = spawns.length - 1; k >= 0; k--) { const sp = spawns[k]; if (!sp.roof && (avD(sp.x, sp.z) < 9.5 || noPark.some(r => sp.type !== 'pickup' && sp.x > r[0] && sp.x < r[2] && sp.z > r[1] && sp.z < r[3]))) spawns.splice(k, 1); }

  const R = Math.random;
  const paveTex = canvasTex(256, 256, (g, w) => {
    g.fillStyle = '#8f8e89'; g.fillRect(0, 0, w, w);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const v = 138 + R() * 34 | 0; g.fillStyle = `rgb(${v},${v},${v - 4})`; g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60); }
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '0,0,0'},0.07)`; g.fillRect(R() * w, R() * w, 2, 2); }
    for (let i = 0; i < 10; i++) { const x = R() * w, y = R() * w, r = 4 + R() * 10, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(40,36,30,0.35)'); gr.addColorStop(1, 'rgba(40,36,30,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  }, { aniso: 8 });
  const paveN = normalMap(256, (g, w) => { g.fillStyle = '#c0c0c0'; g.fillRect(0, 0, w, w); g.fillStyle = '#404040'; for (let k = 0; k < 4; k++) { g.fillRect(k * 64 - 2, 0, 4, w); g.fillRect(0, k * 64 - 2, w, 4); } for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '0,0,0'},0.12)`; g.fillRect(R() * w, R() * w, 2, 2); } }, 2.5, 8);
  const po = f => ({ polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: f });
  const lit = new THREE.MeshStandardMaterial({ color: 0x1c2630, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.25, metalness: 0.3 }); nightMats.push({ m: lit, k: 1.6 });
  const add = (g, m, cast = false) => { if (!g.p.length) return null; const me = new THREE.Mesh(g.build(), m); me.castShadow = cast; me.receiveShadow = true; me.matrixAutoUpdate = false; scene.add(me); return me; };
  add(C.pave, new THREE.MeshStandardMaterial({ map: paveTex, normalMap: paveN, roughness: 0.9 }));
  // herringbone brick paving: 16x16 cells, bricks cover 2 cells
  const herring = (g, w, fill) => { const u = w / 16; for (let cy = 0; cy < 16; cy++) for (let cx = 0; cx < 16; cx++) { const k = (((cx - cy) % 4) + 4) % 4; if (k === 0) fill(cx * u, cy * u, 2 * u, u); else if (k === 3) fill(cx * u, cy * u, u, 2 * u); } };
  const wrapFill = (g, w, x, y, bw, bh) => { for (const ox of [0, -w]) for (const oy of [0, -w]) g.fillRect(x + ox + 1, y + oy + 1, bw - 2, bh - 2); };
  const brickTex = canvasTex(256, 256, (g, w) => {
    g.fillStyle = '#4a3a33'; g.fillRect(0, 0, w, w);
    herring(g, w, (x, y, bw, bh) => { const v = 0.8 + R() * 0.4; g.fillStyle = `rgb(${150 * v | 0},${78 * v | 0},${58 * v | 0})`; wrapFill(g, w, x, y, bw, bh); });
    for (let i = 0; i < 2200; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '255,235,220' : '0,0,0'},0.08)`; g.fillRect(R() * w, R() * w, 2, 2); }
    for (let i = 0; i < 8; i++) { const x = R() * w, y = R() * w, r = 6 + R() * 14, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(30,24,20,0.4)'); gr.addColorStop(1, 'rgba(30,24,20,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  }, { aniso: 8 });
  const brickN = normalMap(256, (g, w) => { g.fillStyle = '#303030'; g.fillRect(0, 0, w, w); g.fillStyle = '#c8c8c8'; herring(g, w, (x, y, bw, bh) => wrapFill(g, w, x, y, bw, bh)); }, 2.2, 8);
  add(C.brick, new THREE.MeshStandardMaterial({ map: brickTex, normalMap: brickN, roughness: 0.88 }));
  add(C.paint, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, ...po(-6) }));
  add(C.grass, mats.terrain); add(C.ground, mats.asphaltFlat); add(C.ground2, mats.asphalt); add(C.lit, lit);
  add(C.water, new THREE.MeshStandardMaterial({ color: 0x2a7fa6, roughness: 0.12, metalness: 0.4, transparent: true, opacity: 0.9 }));
  B.finish(scene);
}
export function updateCity(dt) { if (GN) updateGnesta(dt); else updateSupers(dt); }

// ---------- natural vegetation + roadside clutter ----------
export function scatterVegetation() {
  if (GN) { gnScatter(veg); return; }
  const blocked = (x, z) => { for (const [dx, dz] of [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8]]) { const s = surfaceAt(x + dx, z + dz); if (s >= 1 && s <= 3) return true; } return false; };
  for (let n = 0; n < 30000; n++) {
    const x = (rnd() - 0.5) * 5600, z = (rnd() - 0.5) * 5600, h = getH(x, z);
    if (h < 1.6 || blocked(x, z) || inRect(x, z, CITY, 12) || inRect(x, z, AIRPORT, 25) || inRect(x, z, SUBURB, -10)) continue;
    const slope = Math.hypot(getH(x + 4, z) - h, getH(x, z + 4) - h) / 4; if (slope > 0.75) continue;
    const dw = desertW(x, z), mw = mountainW(x, z), f = fbm(x / 140, z / 140, 3), r = rnd(), r2 = rnd();
    let type = null;
    if (h < 5) { if (r < 0.3) type = 'palm'; }
    else if (dw > 0.35) { if (r < 0.2) type = r2 < 0.55 ? 'cactus' : r2 < 0.88 ? 'rock' : 'bush'; }
    else if (h > 270) { if (r < 0.1) type = 'rock'; }
    else if (h > 110 || mw > 0.45) { if (r < 0.5) type = r2 < 0.68 ? 'tree_pine' : 'rock'; }
    else if (f > 0.47) { if (r < 0.9) type = r2 < 0.5 ? 'tree_oak' : r2 < 0.85 ? 'tree_pine' : 'bush'; }
    else if (r < 0.16) type = r2 < 0.5 ? 'tree_oak' : r2 < 0.8 ? 'bush' : 'rock';
    if (type) veg.push({ type, x, z, yaw: rnd() * TAU, s: 0.75 + rnd() * 0.6 });
  }
  // small tufts and stones along the roads so the verges are not a painted plane
  for (const rd of roads) for (const s of rd.S) for (let k = 0; k < 2; k++) {
    if (rnd() < 0.8) continue;
    const a = rnd() * TAU, d = rd.width / 2 + 2.5 + rnd() * 16, x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d, h = getH(x, z), sf = surfaceAt(x, z);
    if (h < 2 || (sf !== 0 && sf !== 4) || inRect(x, z, CITY, 5) || inRect(x, z, AIRPORT, 5) || inRect(x, z, SUBURB, 0)) continue;
    veg.push({ type: rnd() < (desertW(x, z) > 0.35 ? 0.2 : 0.5) ? 'bush' : 'rock', x, z, yaw: rnd() * TAU, s: 0.22 + rnd() * 0.3, nc: true });
  }
}

const vegMeshes = [];
// collider radius, height, breakable
const COLL = { tree_oak: [0.45, 7, 0], tree_pine: [0.4, 7, 0], palm: [0.35, 7, 0], rock: [1.1, 1.6, 0], street_tree: [0.3, 5, 0], streetlight: [0.2, 6, 1], traffic_light: [0.22, 6, 1], hydrant: [0.3, 0.9, 1], parking_meter: [0.15, 1.3, 1], stop_sign: [0.15, 2.5, 1], mailbox: [0.3, 1.2, 1], trash_can: [0.35, 1, 1], bench: [0.7, 0.9, 1], cone: [0.25, 0.7, 1], newsstand: [1.2, 2.6, 0], bus_stop: [1.0, 2.7, 0], planter: [0.6, 1, 0], billboard: [0.4, 6, 0], dumpster: [1.0, 1.4, 0], fence: [0.35, 1.1, 1], bush: [0.5, 1, 1], cactus: [0.35, 3, 1] };
const SMALL = new Set(['bush', 'streetlight', 'cactus', 'traffic_light', 'bench', 'trash_can', 'hydrant', 'mailbox', 'planter', 'cone', 'dumpster', 'newsstand', 'parking_meter', 'stop_sign', 'fence', 'ac_unit', 'bus_stop']);
const NATURAL = new Set(['tree_oak', 'tree_pine', 'palm', 'cactus', 'rock', 'bush']);
const SHADOW = new Set(['tree_oak', 'tree_pine', 'palm', 'street_tree', 'water_tank', 'billboard', 'bus_stop']);
export function buildVegetation(scene, props) {
  const groups = new Map();
  for (const v of veg) {
    if (v.y === undefined) v.y = getH(v.x, v.z) - (v.nc ? 0.05 : 0.15);
    const RS = NATURAL.has(v.type) ? 512 : 300, k = v.type + '|' + Math.floor(v.x / RS) + '|' + Math.floor(v.z / RS);
    let a = groups.get(k); if (!a) { groups.set(k, a = []); a.ims = []; }
    const i = a.length; a.push(v);
    const c = COLL[v.type]; if (!c || v.nc || v.y > getH(v.x, v.z) + 3) continue;
    const meta = { type: v.type, i, ims: a.ims, breakable: !!c[2] }, r = c[0] * (c[2] ? 1 : v.s), top = v.y + c[1] * v.s;
    if (v.type === 'fence') for (const o of [-1.4, 0, 1.4]) addCircle(v.x + Math.cos(v.yaw) * o, v.z - Math.sin(v.yaw) * o, r, top, meta);
    else addCircle(v.x, v.z, r, top, meta);
  }
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), W = new THREE.Matrix4();
  for (const [k, list] of groups) {
    const [type, rx, rz] = k.split('|'), tpl = props[type]; if (!tpl) continue;
    const RS = NATURAL.has(type) ? 512 : 300, OX = 0;
    tpl.updateMatrixWorld(true);
    tpl.traverse(o => {
      if (!o.isMesh) return;
      const im = new THREE.InstancedMesh(o.geometry, o.material, list.length);
      list.forEach((v, i) => { q.setFromAxisAngle(up, v.yaw); s.setScalar(v.s); p.set(v.x, v.y, v.z); M.compose(p, q, s); W.multiplyMatrices(M, o.matrixWorld); im.setMatrixAt(i, W); });
      im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
      im.castShadow = SHADOW.has(type); im.userData.shadow = im.castShadow; im.receiveShadow = false; im.matrixAutoUpdate = false;
      im.userData.cx = (+rx + 0.5) * RS - OX; im.userData.cz = (+rz + 0.5) * RS; im.userData.small = SMALL.has(type); im.userData.slack = RS * 0.71; im.userData.full = NATURAL.has(type) ? list.length : 0;
      scene.add(im); vegMeshes.push(im); list.ims.push(im);
    });
  }
}
export function updateVegetation(cam, vegDist) {
  for (const m of vegMeshes) {
    const d = Math.hypot(m.userData.cx - cam.x, m.userData.cz - cam.z) - m.userData.slack;
    m.visible = d < (m.userData.small ? Math.min(240, vegDist * 0.4) : m.userData.full ? vegDist : vegDist * 0.7);
    if (m.visible && !m.userData.small && m.userData.full > 40) m.count = d < vegDist * 0.22 ? m.userData.full : Math.ceil(m.userData.full * 0.4);
    if (m.userData.shadow) m.castShadow = d < 60;   // thin out distant trees
  }
}
