// The train (Gnesta-läge only): commuter trains on Västra stambanan, one line of trains per track, eastbound on the left track and
// westbound on the other (Swedish trains keep left). Where a train is is a pure function of the wall clock (Date.now()), so every
// player online sees the same train without any network messages, and it carries on sensibly after the tab was hidden or paused.
// Each run: enters at one edge, stops at Gnesta and Mölnbo (doors open ~20 s), leaves at the other edge. A new run every HEAD s per track.
// You ride along (F at a door while it stands at a platform), climb onto the roof (Space), jump off in the middle of nowhere (F, hurts).
// It is unstoppable: cars are shoved aside and wrecked, people thrown. Carriages are solid (per-frame push-out against oriented boxes).
// Tests: G.trainClock = number (seconds added to the clock) or a function returning the time in seconds.
import { THREE, clamp } from './util.js';
import { G } from './state.js';
import { groundY, getH, HALF } from './terrain.js';
import { supportY, rayOBox } from './collide.js';
import { GD, gnRails, skirtH } from './gnesta_map.js';
import { sfx, railSound } from './audio.js';
import { setGun } from './rig.js';
import { equip } from './weapons.js';
import { startRoll } from './damage.js';
import { pushRagdoll } from './ragdoll.js';
import * as fx from './fx.js';

const DS = 2, CARL = 25, PITCH = 25.6, NCAR = 4, LEN = PITCH * NCAR, BOG = 8.6, RAILH = 0.16, HX = 1.66, HZ = 12.8, TOP = 4.1;
const V = 40, ACC = 0.55, DEC = 0.7, DWELL = 26, HEAD = 180, DOOR0 = 2.5, DOOR1 = DWELL - 3.5;   // cruise 144 km/h, a run every 3 min per track
const DEST = ['Stockholm', 'Katrineholm'];
export const routes = [], trains = [], lists = [[], []];
let ride = null, built = false, prevSpace = false, roofCar = null, roofV = null, roofT = -9, clackA = 0, hornN = 0;
const RV = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), speed: 0, kind: 'train', spec: { cam: 13, camY: 3.4, name: 'Tåget', r: 2 } };   // what the camera follows while you ride
const NEAR = { train: true, driver: false, spec: { name: 'Tåget' } };
const t0 = new THREE.Vector3(), t1 = new THREE.Vector3(), tmpN = new THREE.Vector3(), m4 = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0), hitT = new WeakMap();
export const clock = () => typeof G.trainClock === 'function' ? G.trainClock() : Date.now() / 1000 + (G.trainClock || 0);

// ---------------- the line: stitch the OSM pieces into two continuous tracks, west to east ----------------
function stitch() {
  const P = gnRails().filter(p => p.length > 1), used = new Set(), chains = [], end = ch => { const l = ch[ch.length - 1].pts; return l[l.length - 1][0]; };
  function grow(ch) {   // depth first: the continuation (no sharp turn, gap < 6 m) that gets furthest east
    const l = ch[ch.length - 1].pts, e = l[l.length - 1], f = l[l.length - 2]; let dx = e[0] - f[0], dz = e[1] - f[1]; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const c = [];
    for (let k = 0; k < P.length; k++) if (!used.has(k)) for (const rev of [false, true]) {
      const q = P[k], a = rev ? q[q.length - 1] : q[0], b = rev ? q[q.length - 2] : q[1], gap = Math.hypot(a[0] - e[0], a[1] - e[1]); if (gap > 6) continue;
      const ux = b[0] - a[0], uz = b[1] - a[1], ul = Math.hypot(ux, uz) || 1; if ((ux * dx + uz * dz) / ul > 0.8) c.push({ k, rev, gap });
    }
    c.sort((a, b) => a.gap - b.gap); let best = ch;
    for (const o of c) { used.add(o.k); const r = grow([...ch, { k: o.k, pts: o.rev ? P[o.k].slice().reverse() : P[o.k] }]); used.delete(o.k); if (end(r) > end(best) + 1) best = r; }
    return best;
  }
  for (let n = 0; n < 2; n++) {
    let s = null; for (let k = 0; k < P.length; k++) if (!used.has(k)) for (const rev of [false, true]) { const q = P[k], a = rev ? q[q.length - 1] : q[0]; if (!s || a[0] < s.x) s = { k, rev, x: a[0] }; }
    if (!s) break; used.add(s.k);
    const ch = grow([{ k: s.k, pts: s.rev ? P[s.k].slice().reverse() : P[s.k] }]); for (const c of ch) used.add(c.k);
    const pts = []; let gap = 0;
    for (const c of ch) for (const q of c.pts) { const l = pts[pts.length - 1]; if (l) { const d = Math.hypot(q[0] - l[0], q[1] - l[1]); if (d < 0.5) continue; if (q === c.pts[0]) gap = Math.max(gap, d); } pts.push(q); }
    chains.push({ pts, gap, pieces: ch.map(c => c.k) });
  }
  return chains;
}
function makeRoute(pts) {   // resample every DS m, smooth the corners and the heights
  const X = [], Z = []; let carry = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); let s = carry;
    for (; s < l; s += DS) { X.push(a[0] + (b[0] - a[0]) * s / l); Z.push(a[1] + (b[1] - a[1]) * s / l); }
    carry = s - l;
  }
  const n = X.length, x = Float32Array.from(X), z = Float32Array.from(Z), y = new Float32Array(n), tmp = new Float32Array(n);
  const box = (A, r, passes) => { for (let p = 0; p < passes; p++) { for (let i = 0; i < n; i++) { if (i < r || i >= n - r) { tmp[i] = A[i]; continue; } let s = 0; for (let j = -r; j <= r; j++) s += A[i + j]; tmp[i] = s / (2 * r + 1); } A.set(tmp); } };
  box(x, 4, 3); box(z, 4, 3);
  for (let i = 0; i < n; i++) { const m = Math.max(Math.abs(x[i]), Math.abs(z[i])); y[i] = m > HALF - 4 ? skirtH(x[i], z[i], getH(x[i] * HALF / m, z[i] * HALF / m)) + 0.2 : groundY(x[i], z[i]); }   // past the edge of the map: the land you see out there
  box(y, 3, 2);
  return { x, y, z, n, L: (n - 1) * DS };
}
function reverseRoute(r) { return { x: r.x.slice().reverse(), y: r.y.slice().reverse(), z: r.z.slice().reverse(), n: r.n, L: r.L }; }
// position on the route at distance s (extrapolated straight beyond the ends)
function at(R, s, out) {
  let t = s / DS, i = Math.floor(t); if (i < 0) i = 0; else if (i > R.n - 2) i = R.n - 2; const f = t - i;
  return out.set(R.x[i] + (R.x[i + 1] - R.x[i]) * f, R.y[i] + (R.y[i + 1] - R.y[i]) * f, R.z[i] + (R.z[i + 1] - R.z[i]) * f);
}
// the timetable of one run: piecewise constant acceleration [t0, s0, v0, a]
function schedule(R) {
  const seg = [], st = R.stops; let t = 0, s = LEN + 4;
  const push = (dur, v0, a) => { seg.push([t, s, v0, a]); s += v0 * dur + a * dur * dur / 2; t += dur; };
  for (const q of st) { const db = V * V / (2 * DEC); push(Math.max(0, (q.s - db - s) / V), V, 0); s = q.s - db; push(V / DEC, V, -DEC); s = q.s; q.t = t; push(DWELL, 0, 0); push(V / ACC, 0, ACC); }
  push(Math.max(0, (R.L + 30 - s) / V), V, 0); seg.push([t, s, V, 0]);
  R.seg = seg; R.T = t;
}
function sAt(R, tau, o) {
  const S = R.seg; let k = 0; while (k + 1 < S.length && S[k + 1][0] <= tau) k++;
  const g = S[k], d = tau - g[0]; o.s = g[1] + g[2] * d + g[3] * d * d / 2; o.v = Math.max(0, g[2] + g[3] * d); return o;
}
function stopsFor(R) {   // per station: the platform beside this track; the train stops with its middle at the platform's middle
  const pl = (GD.plat || []).map(p => p.map(v => v / 10)).map(([x0, z0, x1, z1, w]) => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w, L: Math.hypot(x1 - x0, z1 - z0) }));
  const res = [];
  for (const [name, west] of [['Gnesta', true], ['Mölnbo', false]]) {
    let best = null;
    for (const p of pl) {
      if ((p.x < 0) !== west) continue; let bi = 0, bd = 1e18;
      for (let i = 0; i < R.n; i++) { const d = (R.x[i] - p.x) ** 2 + (R.z[i] - p.z) ** 2; if (d < bd) { bd = d; bi = i; } }
      const j = Math.min(bi, R.n - 2), fx = R.x[j + 1] - R.x[j], fz = R.z[j + 1] - R.z[j], fl = Math.hypot(fx, fz) || 1, lat = ((p.x - R.x[bi]) * fz - (p.z - R.z[bi]) * fx) / fl;   // > 0: platform on the left
      const edge = Math.abs(lat) - p.w / 2; if (!best || Math.abs(edge - 1.6) < Math.abs(best.edge - 1.6)) best = { name, s: bi * DS + LEN / 2, side: lat > 0 ? 1 : -1, edge, lat, plat: p };
    }
    if (best) res.push(best);
  }
  return res.sort((a, b) => a.s - b.s);
}

// ---------------- the model: an SL-style commuter train, built from lofted profiles (vertex colours, two materials) ----------------
class MB {
  constructor() { this.p = []; this.n = []; this.c = []; }
  tri(a, b, c, na, nb, nc, col) { this.p.push(...a, ...b, ...c); this.n.push(...na, ...nb, ...nc); for (let i = 0; i < 3; i++) this.c.push(col.r, col.g, col.b); }
  // flat triangle / quad, wound to face away from `inside`
  triO(a, b, c, col, ins) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const cx = (a[0] + b[0] + c[0]) / 3 - ins[0], cy = (a[1] + b[1] + c[1]) / 3 - ins[1], cz = (a[2] + b[2] + c[2]) / 3 - ins[2], n = [nx, ny, nz];
    if (nx * cx + ny * cy + nz * cz < 0) { n[0] = -nx; n[1] = -ny; n[2] = -nz; this.tri(a, c, b, n, n, n, col); } else this.tri(a, b, c, n, n, n, col);
  }
  quadO(a, b, c, d, col, ins) { this.triO(a, b, c, col, ins); this.triO(a, c, d, col, ins); }
  hexa(q, col) {   // 8 corners, index = x | y << 1 | z << 2
    const ins = [0, 0, 0]; for (const v of q) for (let k = 0; k < 3; k++) ins[k] += v[k] / 8;
    for (const f of [[0, 2, 6, 4], [1, 5, 7, 3], [0, 4, 5, 1], [2, 3, 7, 6], [0, 1, 3, 2], [4, 6, 7, 5]]) this.quadO(q[f[0]], q[f[1]], q[f[2]], q[f[3]], col, ins);
  }
  box(x0, y0, z0, x1, y1, z1, col) { const q = []; for (let i = 0; i < 8; i++) q.push([i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0]); this.hexa(q, col); }
  beam(a, b, w, col) {   // a bar between two points in the y-z plane
    let dy = b[1] - a[1], dz = b[2] - a[2]; const l = Math.hypot(dy, dz) || 1; const uy = -dz / l * w, uz = dy / l * w, q = [];
    for (let i = 0; i < 8; i++) { const e = i & 4 ? b : a, sx = i & 1 ? w : -w, s = i & 2 ? 1 : -1; q.push([e[0] + sx, e[1] + uy * s, e[2] + uz * s]); }
    this.hexa(q, col);
  }
  wheel(x0, x1, y, z, r, col) {
    const N = 10;
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2, b = (i + 1) / N * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      const A0 = [x0, y + sa * r, z + ca * r], A1 = [x1, y + sa * r, z + ca * r], B0 = [x0, y + sb * r, z + cb * r], B1 = [x1, y + sb * r, z + cb * r];
      this.tri(A0, B1, A1, [0, sa, ca], [0, sb, cb], [0, sa, ca], col); this.tri(A0, B0, B1, [0, sa, ca], [0, sb, cb], [0, sb, cb], col);
      this.triO([x0, y, z], A0, B0, col, [x1, y, z]); this.triO([x1, y, z], A1, B1, col, [x0, y, z]);
    }
  }
  // rows[k][i] = [x, y, z] of the right half (x >= 0); mirrored for the left. col(k, i) -> [Color, glass?]. Smooth normals, crisp colours.
  loft(rows, col, G2) {
    const K = rows.length, I = rows[0].length, N = rows.map(() => []);
    for (let k = 0; k < K; k++) for (let i = 0; i < I; i++) {
      const pa = rows[k][Math.max(0, i - 1)], pb = rows[k][Math.min(I - 1, i + 1)], ra = rows[Math.max(0, k - 1)][i], rb = rows[Math.min(K - 1, k + 1)][i];
      const tx = pb[0] - pa[0], ty = pb[1] - pa[1], tz = pb[2] - pa[2], ux = rb[0] - ra[0], uy = rb[1] - ra[1], uz = rb[2] - ra[2];
      let nx = ty * uz - tz * uy, ny = tz * ux - tx * uz, nz = tx * uy - ty * ux; const l = Math.hypot(nx, ny, nz) || 1; N[k][i] = [nx / l, ny / l, nz / l];
    }
    for (let k = 0; k + 1 < K; k++) for (let i = 0; i + 1 < I; i++) {
      const [c, gl] = col(k, i), B = gl ? G2 : this, A = rows[k][i], Bp = rows[k][i + 1], C = rows[k + 1][i + 1], D = rows[k + 1][i], nA = N[k][i], nB = N[k][i + 1], nC = N[k + 1][i + 1], nD = N[k + 1][i];
      B.tri(A, Bp, C, nA, nB, nC, c); B.tri(A, C, D, nA, nC, nD, c);
      const m = v => [-v[0], v[1], v[2]];
      B.tri(m(A), m(C), m(Bp), m(nA), m(nC), m(nB), c); B.tri(m(A), m(D), m(C), m(nA), m(nD), m(nC), c);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere(); return g;
  }
}
const C = h => new THREE.Color(h);
const COL = { skirt: C(0x2b2f36), blue: C(0x1f57b5), white: C(0xeef0f2), glass: C(0x121a24), upper: C(0xd6dade), roof: C(0x8d939b), door: C(0xcfd4da), dglass: C(0x243140), frame: C(0x3a3f46), under: C(0x26282b), bogie: C(0x33363a), wheelc: C(0x55585c), bellows: C(0x2a2c30), end: C(0x9aa0a6), pant: C(0x4a4d52), inside: C(0x5d564c), floor: C(0xd8c58a) };
// half profile, bottom outer edge to the roof centre, and what each of its segments is
const PROF = [[1.42, 0.62], [1.58, 0.8], [1.62, 1.1], [1.62, 1.4], [1.62, 1.75], [1.58, 2.7], [1.5, 3.3], [1.3, 3.72], [0.85, 3.98], [0, 4.08]];
const SEG_W = ['skirt', 'blue', 'white', 'white', 'glass', 'white', 'upper', 'roof', 'roof'], SEG_D = ['door', 'door', 'door', 'door', 'dglass', 'white', 'upper', 'roof', 'roof'], SEG_F = ['frame', 'frame', 'frame', 'frame', 'frame', 'white', 'upper', 'roof', 'roof'];
const segCol = (kind, i) => { const n = (kind === 'd' ? SEG_D : kind === 'f' ? SEG_F : SEG_W)[i]; return [COL[n], n === 'glass' || n === 'dglass']; };
const DOORS = { cab: [-6.5, 4.0], mid: [-6.5, 6.5] }, DW = 0.74;
const ZN0 = 9.3, Ln = y => y <= 1.5 ? 3.2 : 3.2 - (y - 1.5) / 2.6 * 1.9;
function buildCar(cab) {
  const B = new MB(), Gl = new MB(), H = new MB(), T = new MB(), O = new MB(), z0 = -CARL / 2, z1 = cab ? ZN0 : CARL / 2, doors = cab ? DOORS.cab : DOORS.mid;
  // body: window / door / frame intervals along z
  const cuts = [[z0, 'w']]; for (const d of doors) cuts.push([d - DW - 0.06, 'f'], [d - DW, 'd'], [d + DW, 'f'], [d + DW + 0.06, 'w']); cuts.push([z1, null]);
  for (let k = 0; k + 1 < cuts.length; k++) { const za = cuts[k][0], zb = cuts[k + 1][0], kind = cuts[k][1]; B.loft([PROF.map(([x, y]) => [x, y, za]), PROF.map(([x, y]) => [x, y, zb])], (_, i) => segCol(kind, i), Gl); }
  const cap = (z, dir) => {   // flat end wall
    const ins = [0, 2.3, z - dir], ring = [...PROF.map(([x, y]) => [x, y, z]), ...PROF.slice(0, -1).reverse().map(([x, y]) => [-x, y, z])], c = [0, 2.3, z];
    for (let i = 0; i + 1 < ring.length; i++) B.triO(c, ring[i], ring[i + 1], COL.end, ins); B.triO(c, ring[ring.length - 1], ring[0], COL.end, ins);
    B.box(-1.1, 0.8, dir > 0 ? z : z - 0.32, 1.1, 3.6, dir > 0 ? z + 0.32 : z, COL.bellows);   // gangway bellows to the next car
  };
  cap(z0, -1); if (!cab) cap(z1, 1);
  B.quadO([-1.42, 0.62, z0], [1.42, 0.62, z0], [1.42, 0.62, z1], [-1.42, 0.62, z1], COL.under, [0, 2, 0]);
  if (cab) {   // the driving end: a rounded nose with a wrap-around windscreen
    const U = [0, 0.25, 0.5, 0.7, 0.85, 0.95, 1], sx = u => 1 - 0.38 * u ** 2.2, yf = (u, y) => y <= 1.5 ? y : 1.5 + (y - 1.5) * (1 - 0.1 * u * u);
    const rows = U.map(u => PROF.map(([x, y]) => [x * sx(u), yf(u, y), ZN0 + u * Ln(y)]));
    B.loft(rows, (k, i) => { const n = SEG_W[i]; if (U[k] >= 0.5 && i >= 4 && i <= 6) return [COL.glass, true]; return [COL[n], n === 'glass']; }, Gl);
    const tip = rows[rows.length - 1], ins = [0, 2, ZN0 - 2], m = v => [-v[0], v[1], v[2]];   // the front face: bands across, like the sides (windscreen above)
    for (let i = 0; i + 1 < tip.length; i++) { const gl = i >= 4 && i <= 6, M = gl ? Gl : B, cc = gl ? COL.glass : i >= 7 ? COL.upper : COL[SEG_W[i]]; M.quadO(m(tip[i]), tip[i], tip[i + 1], m(tip[i + 1]), cc, ins); }
    B.quadO([-1.0, 0.62, ZN0], [1.0, 0.62, ZN0], [0.6, 0.62, ZN0 + 3.2], [-0.6, 0.62, ZN0 + 3.2], COL.under, [0, 2, ZN0]);
    for (const s of [-1, 1]) for (const [M, ox] of [[H, 0], [T, 0]]) M.quadO([s * 0.45 - 0.17 + ox, 1.18, ZN0 + 3.23], [s * 0.45 + 0.17 + ox, 1.18, ZN0 + 3.23], [s * 0.45 + 0.17 + ox, 1.36, ZN0 + 3.23], [s * 0.45 - 0.17 + ox, 1.36, ZN0 + 3.23], C(0xffffff), [0, 1.3, ZN0]);
    H.quadO([-0.3, 3.62, ZN0 + 1.68], [0.3, 3.62, ZN0 + 1.68], [0.3, 3.74, ZN0 + 1.6], [-0.3, 3.74, ZN0 + 1.6], C(0xffffff), [0, 3, ZN0]);
    // pantograph
    B.box(-0.75, 4.02, -4.3, 0.75, 4.18, -1.7, COL.pant); B.beam([0, 4.18, -3.9], [0, 5.25, -2.5], 0.05, COL.pant); B.beam([0, 5.25, -2.5], [0, 6.0, -3.5], 0.04, COL.pant); B.box(-0.9, 5.98, -3.6, 0.9, 6.06, -3.4, COL.pant);
  } else B.box(-0.9, 4.0, -4.2, 0.9, 4.32, 4.2, COL.roof);   // roof units
  B.box(-1.25, 0.32, -6.2, 1.25, 0.64, 6.2, COL.under);       // equipment under the floor
  for (const zc of [-BOG, BOG]) { B.box(-1.15, 0.3, zc - 1.7, 1.15, 0.72, zc + 1.7, COL.bogie); for (const dz of [-1.3, 1.3]) for (const s of [-1, 1]) B.wheel(s * 0.66, s * 0.82, 0.43, zc + dz, 0.43, COL.wheelc); }
  // open doorways (shown while the doors are open): dark inside, lit floor edge
  for (const s of [1, -1]) { const M = new MB(); for (const d of doors) { const x = s * 1.645; M.quadO([x, 0.62, d - DW], [x, 0.62, d + DW], [x, 2.7, d + DW], [x, 2.7, d - DW], COL.inside, [0, 1.5, d]); M.quadO([x * 1.003, 0.62, d - DW], [x * 1.003, 0.62, d + DW], [x * 1.003, 0.74, d + DW], [x * 1.003, 0.74, d - DW], COL.floor, [0, 1.5, d]); } O[s > 0 ? 'L' : 'R'] = M; }
  return { body: B.build(), glass: Gl.build(), head: cab ? H.build() : null, tail: cab ? T.build() : null, openL: O.L.build(), openR: O.R.build(), doors };
}
let MAT = null, GEO = null;
function makeTrain(k) {
  const tr = { k, n: -1, active: false, seen: false, dist: 1e9, R: null, s: 0, v: 0, vel: new THREE.Vector3(), cars: [], stop: null, doors: false, hornT: 0, near: false, fx: 0, fz: 0, rx: 0, rz: 0, tau: 0 };
  for (let j = 0; j < NCAR; j++) {
    const cab = j === 0 || j === NCAR - 1, geo = cab ? GEO.cab : GEO.mid, g = new THREE.Group(), body = new THREE.Mesh(geo.body, MAT.body), glass = new THREE.Mesh(geo.glass, MAT.glass);
    body.castShadow = true; g.add(body, glass);
    const openL = new THREE.Mesh(geo.openL, MAT.body), openR = new THREE.Mesh(geo.openR, MAT.body); openL.visible = openR.visible = false; g.add(openL, openR);
    if (cab) { const lit = new THREE.Mesh(j === 0 ? geo.head : geo.tail, j === 0 ? MAT.head : MAT.tail); g.add(lit); }
    g.visible = false; G.scene.add(g);
    tr.cars.push({ tr, g, openL, openR, flip: j === NCAR - 1, doors: geo.doors, c: new THREE.Vector3(), prev: new THREE.Vector3(), F: new THREE.Vector3(), Rt: new THREE.Vector3(), top: 0, posed: false });
  }
  return tr;
}

// ---------------- setup ----------------
export function initTrains(scene) {
  if (built) return; built = true;
  const ch = stitch(); if (ch.length < 2) { console.warn('train: could not stitch two tracks'); return; }
  const A = makeRoute(ch[0].pts), B = makeRoute(ch[1].pts);
  // which one is the left track for a train going east?
  const m = A.n >> 1, fx = A.x[m + 1] - A.x[m], fz = A.z[m + 1] - A.z[m]; let bi = 0, bd = 1e18;
  for (let i = 0; i < B.n; i++) { const d = (B.x[i] - A.x[m]) ** 2 + (B.z[i] - A.z[m]) ** 2; if (d < bd) { bd = d; bi = i; } }
  const bLeft = (B.x[bi] - A.x[m]) * fz - (B.z[bi] - A.z[m]) * fx > 0;
  const east = bLeft ? B : A, west = reverseRoute(bLeft ? A : B);
  east.info = bLeft ? ch[1] : ch[0]; west.info = bLeft ? ch[0] : ch[1]; east.dest = DEST[0]; west.dest = DEST[1]; east.off = 0; west.off = HEAD / 2;
  routes.push(east, west);
  for (const R of routes) { R.stops = stopsFor(R); schedule(R); }
  MAT = { body: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 }), glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.6, emissive: 0xffe2a8, emissiveIntensity: 0 }),
    head: new THREE.MeshBasicMaterial({ color: 0xfff4d6 }), tail: new THREE.MeshBasicMaterial({ color: 0xff2a1a }) };
  GEO = { cab: buildCar(true), mid: buildCar(false) };
  const per = Math.ceil(routes[0].T / HEAD) + 1;   // trains that can be under way on one track at once
  for (let k = 0; k < 2; k++) for (let i = 0; i < per; i++) { const tr = makeTrain(k); trains.push(tr); lists[k].push(tr); }
  G.trainBoard = board; G.trainOff = off; G.rayTrain = rayTrain; G.trainBlips = blips; G.trainDebug = { routes, trains, clock, ride: () => ride, board, off, poseRun, HEAD };
}

// ---------------- per frame ----------------
const so = { s: 0, v: 0 };
// pose a train for run time tau on its track (cars follow curves through their bogies and pitch with the gradient)
function poseRun(tr, R, tau) {
  sAt(R, tau, so); tr.s = so.s; tr.v = so.v; tr.tau = tau;
  for (let j = 0; j < NCAR; j++) {
    const c = tr.cars[j], sc = so.s - CARL / 2 - j * PITCH; at(R, sc + BOG, t0); at(R, sc - BOG, t1);
    c.prev.copy(c.c); c.c.addVectors(t0, t1).multiplyScalar(0.5); c.c.y += RAILH; c.top = c.c.y + TOP;
    c.F.subVectors(t0, t1).normalize(); c.Rt.crossVectors(UP, c.F).normalize();   // Rt: the train's left
  }
  const c0 = tr.cars[0]; tr.vel.set(c0.F.x * so.v, 0, c0.F.z * so.v);
  at(R, so.s, t0); tr.fx = t0.x; tr.fz = t0.z; at(R, so.s - LEN, t0); tr.rx = t0.x; tr.rz = t0.z;
  let st = null; for (const q of R.stops) if (tau >= q.t && tau < q.t + DWELL) st = q; tr.stop = st;
  tr.doors = !!st && tau >= st.t + DOOR0 && tau < st.t + DOOR1;
}
function place(tr) {
  for (const c of tr.cars) {
    const F = c.flip ? t0.copy(c.F).negate() : t0.copy(c.F), Rr = t1.crossVectors(UP, F).normalize(), N = tmpN.crossVectors(F, Rr);
    m4.makeBasis(Rr, N, F); c.g.quaternion.setFromRotationMatrix(m4); c.g.position.copy(c.c); c.g.visible = true;
    const side = tr.doors ? tr.stop.side * (c.flip ? -1 : 1) : 0; c.openL.visible = side > 0; c.openR.visible = side < 0;
  }
}
export function updateTrains(dt) {
  if (!routes.length) return;
  const T = clock(), p = G.player, cam = G.camera.position, far = (G.Q ? G.Q.far : 2300) + 200;
  let near = null, nd = 2.4, noise = 0, nsp = 0;
  const onFoot = !p.vehicle && !p.dead && !p.seq && !ride && !G.mpRideV;
  for (let k = 0; k < 2; k++) {
    const R = routes[k], list = lists[k], per = list.length, nHi = Math.floor((T - R.off) / HEAD), nLo = Math.floor((T - R.off - R.T) / HEAD) + 1;
    for (const tr of list) tr.seen = false;
    for (let n = nLo; n <= nHi; n++) {
      const tr = list[((n % per) + per) % per], tau = T - R.off - n * HEAD; if (tau < 0 || tau >= R.T) continue;
      const fresh = tr.n !== n; tr.n = n; tr.seen = true; tr.R = R;
      const wasDoors = tr.doors, wasStop = tr.stop; poseRun(tr, R, tau); if (fresh) for (const c of tr.cars) c.prev.copy(c.c);
      const mx = (tr.fx + tr.rx) / 2, mz = (tr.fz + tr.rz) / 2, dc = Math.hypot(mx - cam.x, mz - cam.z);
      tr.near = dc < far; tr.dist = dc;
      if (tr.near) place(tr); else for (const c of tr.cars) c.g.visible = false;
      if (!fresh && tr.doors !== wasDoors) { const d = Math.hypot(tr.cars[1].c.x - cam.x, tr.cars[1].c.z - cam.z); if (d < 160 || (ride && ride.tr === tr)) { sfx.door(); if (tr.doors) sfx.chime(ride && ride.tr === tr ? 0 : d); } if (ride && ride.tr === tr) arrival(tr, tr.doors); }
      if (!fresh && wasStop && !tr.stop && ride && ride.tr === tr) depart(tr);
      if (tr.v > 1 && dc < 400) { const k2 = clamp(1 - dc / 400, 0, 1) ** 2 * clamp(tr.v / 25, 0.25, 1); if (k2 > noise) { noise = k2; nsp = tr.v; } }
      if (tr.near && dc < 450) { collide(tr, dt); horn(tr, dc); }
      // a door to get on by
      if (tr.doors && onFoot && !p.down && dc < 120) for (let j = 0; j < NCAR; j++) {
        const c = tr.cars[j], tl = tr.stop.side; for (const lz of c.doors) {
          const f = c.flip ? -lz : lz, x = c.c.x + c.F.x * f + c.Rt.x * tl * (HX + 0.7), z = c.c.z + c.F.z * f + c.Rt.z * tl * (HX + 0.7), d = Math.hypot(x - p.pos.x, z - p.pos.z);
          if (d < nd && Math.abs(p.pos.y - (c.c.y + 0.5)) < 2.6) { nd = d; near = DOORQ; DOORQ.tr = tr; DOORQ.j = j; DOORQ.lz = f; }
        }
      }
    }
    for (const tr of list) { if (tr.seen) tr.active = true; else if (tr.active) { tr.active = false; tr.n = -1; for (const c of tr.cars) c.g.visible = false; } }
  }
  nearDoor = near; G.trainNear = near ? NEAR : null;
  if (ride) rideStep(dt); else roof(dt);
  hint();
  if (ride) { noise = Math.max(noise, 0.55 * clamp(ride.tr.v / 30, 0.15, 1)); nsp = ride.tr.v; clackA += ride.tr.v * dt; if (clackA > PITCH) { clackA -= PITCH; if (ride.tr.v > 4) sfx.clack(0.5); } }
  railSound(noise, nsp);
  MAT.glass.emissiveIntensity = G.night * 0.45;   // lit windows at night
}
let nearDoor = null; const DOORQ = { tr: null, j: 0, lz: 0 };

// ---------------- riding ----------------
function board() {
  const p = G.player, q = nearDoor; if (!q || ride || p.vehicle || p.dead || p.seq || p.down) return false;
  ride = { tr: q.tr, j: q.j, lz: q.lz, n: q.tr.n }; G.trainRide = RV;
  p.speedNow = 0; p.swim = false; if (p.chute) p.dropChute(); setGun(p.person, null); p.person.group.visible = false; roofCar = null; roofV = null;
  sfx.door(); G.hud.msg('Du åker tåg mot ' + q.tr.R.dest); rideStep(0); return true;
}
// F on board: step out onto the platform while it stands, otherwise jump (and get hurt)
function off(force) {
  if (!ride) return; const p = G.player, tr = ride.tr, j = ride.j, c = tr.cars[j], lz = ride.lz, P = p.person, sp = tr.v; ride = null; G.trainRide = null;
  P.group.visible = true; P.fresh = true; p.vy = 0; p.speedNow = 0; p.fx = p.fz = 0;
  if (force) { p.vel.set(0, 0, 0); equip(); return; }
  if (sp < 0.6) {   // standing: out of the door on the platform side
    const side = tr.stop ? tr.stop.side : 1; alight(tr.cars, j, lz, tr.stop || STOP0, p.pos);
    p.yaw = Math.atan2(c.Rt.x * side, c.Rt.z * side); p.vel.set(0, 0, 0); p.onGround = true; P.group.position.copy(p.pos); P.group.rotation.set(0, p.yaw, 0);
    sfx.door(); equip(); return;
  }
  // moving: jump out on the side the camera looks at
  const side = Math.sin(G.camYaw) * c.Rt.x + Math.cos(G.camYaw) * c.Rt.z >= 0 ? 1 : -1; door(c, lz, side, HX + 0.5, t0);
  p.pos.set(t0.x, c.c.y + 0.9, t0.z); P.group.position.copy(p.pos); p.yaw = Math.atan2(c.F.x, c.F.z); P.group.rotation.set(0, p.yaw, 0);
  equip(); sfx.door();
  p.knock(tr.vel.x * 0.85 + c.Rt.x * side * 2.5, 2.4, tr.vel.z * 0.85 + c.Rt.z * side * 2.5, 0.2);
  p.damage(Math.max(0, (sp - 5) * 1.5));
}
const STOP0 = { side: 1, edge: 0 };
function alight(cars, j, lz, st, o) {   // out of the door nearest to where you sat that has the platform outside it
  const w = Math.max(HX + 0.9, st.edge + 1.2), c0 = cars[j], ax = c0.c.x + c0.F.x * lz, az = c0.c.z + c0.F.z * lz; let bd = 1e9;
  for (const c of cars) for (const l of c.doors) {
    door(c, c.flip ? -l : l, st.side, w, t1); const y = supportY(t1.x, t1.z, c.c.y + 2), d = Math.hypot(t1.x - ax, t1.z - az) + (y - groundY(t1.x, t1.z) > 0.25 ? 0 : 1000);
    if (d < bd) { bd = d; o.set(t1.x, y, t1.z); }
  }
  return o;
}
const door = (c, lz, side, out, o) => o.set(c.c.x + c.F.x * lz + c.Rt.x * side * out, c.c.y, c.c.z + c.F.z * lz + c.Rt.z * side * out);
function rideStep(dt) {
  const p = G.player, tr = ride.tr;
  if (p.dead || p.vehicle || p.rag || p.seq) { off(true); return; }
  if (!tr.active || tr.n !== ride.n) { putOff(tr); return; }   // the run ended under us (paused for a long time): off at its last station
  const R = tr.R, last = R.stops[R.stops.length - 1], c = tr.cars[ride.j];
  if (last && tr.tau > last.t + DWELL && (Math.abs(tr.cars[0].c.x) > HALF - 60 || Math.abs(tr.cars[0].c.z) > HALF - 60)) { putOff(tr); return; }   // riding out of the map: off at the last station
  door(c, ride.lz, 0, 0, t0); p.pos.set(t0.x, c.c.y + 0.75, t0.z); p.vel.copy(tr.vel); p.yaw = Math.atan2(c.F.x, c.F.z); p.vy = 0; p.onGround = true; p.airT = 0; p.speedNow = 0;
  p.person.group.position.copy(p.pos); p.person.group.visible = false;
  RV.pos.set(c.c.x, c.c.y + 0.4, c.c.z); RV.vel.copy(tr.vel); RV.speed = tr.v;
  const sp = !!G.keys.Space; if (sp && !prevSpace && dt > 0) climb(); prevSpace = sp;
}
const ghost = { vel: new THREE.Vector3(), cars: Array.from({ length: NCAR }, () => ({ c: new THREE.Vector3(), prev: new THREE.Vector3(), F: new THREE.Vector3(), Rt: new THREE.Vector3(), top: 0 })) };   // a pose worked out without touching a real train
function putOff(tr) {   // to the platform of the last station this run called at
  const R = tr.R, j = ride.j, lz = ride.lz; let q = null; for (const s of R.stops) if (tr.tau >= s.t || !q) q = s;
  if (!q) { off(true); return; }
  poseRun(ghost, R, q.t + DWELL * 0.5); ghost.cars.forEach((g, i) => { g.doors = tr.cars[i].doors; g.flip = tr.cars[i].flip; });
  off(true); const p = G.player; alight(ghost.cars, j, lz, q, p.pos); p.person.group.position.copy(p.pos); p.onGround = true;
  G.hud.msg('Du klev av tåget i ' + q.name);
}
function climb() {   // up through the roof hatch: train surfing
  const p = G.player, c = ride.tr.cars[ride.j], lz = ride.lz; off(true); p.pos.set(c.c.x + c.F.x * lz, c.top, c.c.z + c.F.z * lz); p.onGround = true; p.vy = 0; roofCar = c; roofT = G.now;
  p.person.group.position.copy(p.pos); G.hud.msg('Tågsurfning! Håll dig kvar…');
}
function arrival(tr, open) { if (open) G.hud.msg(tr.stop.name + (tr.stop === tr.R.stops[tr.R.stops.length - 1] ? ' · sista stationen på kartan' : '')); }
function depart(tr) { const R = tr.R; let nx = null; for (const s of R.stops) if (s.t > tr.tau) { nx = s; break; } G.hud.msg(nx ? 'Nästa station: ' + nx.name : 'Sista stationen – tåget lämnar kartan efter den här'); }
function hint() {
  const T = G.touch;
  if (ride) { const st = ride.tr.v < 0.6; G.trainHint = T ? (st ? 'Tåget mot ' + ride.tr.R.dest : 'Tåget i farten – KLIV AV = hoppa') : st ? 'Tåget mot ' + ride.tr.R.dest + ' · F – kliv av · Mellanslag – upp på taket' : 'F – hoppa av i farten (gör ont) · Mellanslag – upp på taket'; }
  else if (nearDoor) G.trainHint = (T ? 'Kliv på tåget mot ' : 'F – kliv på tåget mot ') + nearDoor.tr.R.dest;
  else G.trainHint = '';
}

// standing on a roof: carried along; stepping or jumping off at speed is a tumble
function roof(dt) {
  const p = G.player; let on = null;
  if (!p.vehicle && !p.dead && !p.rag && !p.seq && !G.mpRideV && p.vy <= 0.01) for (const tr of trains) {
    if (!tr.active || !tr.near || tr.dist > 300) continue;
    for (const c of tr.cars) {
      const dx = p.pos.x - c.c.x, dz = p.pos.z - c.c.z, lz = dx * c.F.x + dz * c.F.z, lx = dx * c.Rt.x + dz * c.Rt.z;
      if (Math.abs(lx) < HX - 0.05 && Math.abs(lz) < HZ && p.pos.y > c.top - 1.1 && p.pos.y < c.top + 1.5) { on = c; break; }
    }
    if (on) break;
  }
  if (on) {
    p.pos.x += on.c.x - on.prev.x; p.pos.z += on.c.z - on.prev.z; p.pos.y = on.top; p.vy = 0; p.onGround = true; p.airT = 0; p.fx = p.fz = 0;
    p.person.group.position.copy(p.pos); roofCar = on; roofT = G.now; roofV = null; p.vel.x += on.tr.vel.x; p.vel.z += on.tr.vel.z;
  } else if (roofCar) {   // just left it: keep the train's speed in the air
    const v = roofCar.tr.vel; roofCar = null; if (!p.dead && !p.rag && v.length() > 6) { p.fx = v.x; p.fz = v.z; p.onGround = false; roofV = { x: v.x, z: v.z, t: G.now }; }
  } else if (roofV) {
    if (p.vehicle || p.dead || G.now - roofV.t > 6) roofV = null;
    else if (p.onGround || p.rag) { const s = Math.hypot(roofV.x, roofV.z); if (!p.rag) p.knock(roofV.x * 0.8, 1.5, roofV.z * 0.8, 0.3); p.damage(Math.max(0, (s - 8) * 1.6)); roofV = null; }   // (a hard landing may have knocked us over already)
  }
}

// ---------------- the train hits things ----------------
function cool(o, t = 0.6) { const l = hitT.get(o); if (l !== undefined && G.now - l < t) return false; hitT.set(o, G.now); return true; }
function collide(tr, dt) {
  const p = G.player, sp = tr.v; ctr = tr; cmx = (tr.fx + tr.rx) / 2; cmz = (tr.fz + tr.rz) / 2;
  // the player on foot (or tumbling)
  if (!p.vehicle && !ride && !p.dead && !G.mpRideV) {
    const h = test(p.pos.x, p.pos.y, p.pos.z, 0.38, 1.8);
    if (h) {
      const c = h.c;
      if (p.rag) { if (sp > 2 && cool(p, 0.5)) { pushRagdoll(p.rag, tr.vel.x + c.Rt.x * h.side * 5, 2, tr.vel.z + c.Rt.z * h.side * 5); p.damage(sp * 1.2); } }
      else if (h.front) { sfx.punch(); G.hud.msg('Påkörd av tåget!'); p.knock(tr.vel.x * 1.05 + c.Rt.x * h.side * (4 + sp * 0.12), 2.5 + sp * 0.1, tr.vel.z * 1.05 + c.Rt.z * h.side * (4 + sp * 0.12), -0.3); p.damage(sp < 4 ? 8 : sp * 3.2); }
      else push(p.pos, c, h);
      if (!p.rag) p.person.group.position.copy(p.pos);
    }
  }
  // vehicles
  for (const v of G.vehicles) {
    if (!v.active || v.destroyed && v.wreckT < 1) continue; const r = v.spec.r * 0.62, h = test(v.pos.x, v.pos.y, v.pos.z, r, 2); if (!h) continue;
    const c = h.c; v.asleep = false;
    if (h.front && cool(v, 0.7)) {
      const k = h.side, kick = 5 + sp * 0.22;
      v.vel.set(tr.vel.x * 1.08 + c.Rt.x * k * kick, 2.5 + sp * 0.06, tr.vel.z * 1.08 + c.Rt.z * k * kick);
      v.pos.x += c.Rt.x * k * h.px * 0.6; v.pos.z += c.Rt.z * k * h.px * 0.6;
      v.damage(20 + sp * 7, false); v.dent(v.pos.x - c.F.x * 2, v.pos.z - c.F.z * 2, c.F.x, c.F.z, clamp(0.15 + sp * 0.02, 0.1, 0.95));
      if (v.kind === 'car' && sp > 10 && v.onGround) startRoll(v, k);
      t0.set(v.pos.x, v.pos.y + 1, v.pos.z); fx.sparks(t0, 14); sfx.crash(1, G.camera.position.distanceTo(t0));
      if (v.driver === 'player' && sp > 12) p.thrown(v, v.vel.x, v.vel.z, sp * 1.4, true); else if (v.driver && v.driver !== 'player' && G.throwOut && sp > 8) G.throwOut(v, v.vel.x, v.vel.z, sp * 1.4, false);
    } else if (!h.front) {
      if (h.px < h.pz) {   // side: out sideways, and no speed into the train
        v.pos.x += c.Rt.x * h.side * h.px; v.pos.z += c.Rt.z * h.side * h.px;
        const vl = (v.vel.x - tr.vel.x) * c.Rt.x * h.side + (v.vel.z - tr.vel.z) * c.Rt.z * h.side;
        if (vl < 0) { v.vel.x -= c.Rt.x * h.side * vl * 1.3; v.vel.z -= c.Rt.z * h.side * vl * 1.3; }
        const rel = Math.max(-vl, Math.abs((v.vel.x - tr.vel.x) * c.F.x + (v.vel.z - tr.vel.z) * c.F.z) * (sp > 3 ? 0.5 : 0));
        if (rel > 5 && cool(v, 0.5)) { v.damage((rel - 4) * 2.5, false); t0.set(v.pos.x - c.Rt.x * h.side * r, v.pos.y + 0.8, v.pos.z - c.Rt.z * h.side * r); v.dent(t0.x, t0.z, c.Rt.x * h.side, c.Rt.z * h.side, clamp(rel * 0.03, 0.05, 0.6)); fx.sparks(t0, 8); sfx.crash(rel / 20, G.camera.position.distanceTo(t0)); }
        if (sp > 3) { v.vel.x += (tr.vel.x - v.vel.x) * Math.min(1, dt * 1.5); v.vel.z += (tr.vel.z - v.vel.z) * Math.min(1, dt * 1.5); }   // scraped along a little
      } else {   // an end of the train
        const s = h.lz >= 0 ? 1 : -1; v.pos.x += c.F.x * s * h.pz; v.pos.z += c.F.z * s * h.pz;
        const vl = (v.vel.x - tr.vel.x) * c.F.x * s + (v.vel.z - tr.vel.z) * c.F.z * s; if (vl < 0) { v.vel.x -= c.F.x * s * vl * 1.3; v.vel.z -= c.F.z * s * vl * 1.3; if (-vl > 6 && cool(v, 0.5)) { v.damage((-vl - 5) * 2.5, false); sfx.crash(-vl / 20, G.camera.position.distanceTo(v.pos)); } }
      }
    }
  }
  // pedestrians
  for (const n of G.peds) {
    if (n.dist > 220) continue; const h = test(n.pos.x, n.pos.y, n.pos.z, 0.35, 1.8); if (!h) continue; const c = h.c;
    if (n.rag) { if (sp > 2 && cool(n, 0.5)) pushRagdoll(n.rag, tr.vel.x + c.Rt.x * h.side * 5, 2, tr.vel.z + c.Rt.z * h.side * 5); }
    else if (h.front) n.fling(tr.vel.x * 1.05 + c.Rt.x * h.side * (4 + sp * 0.12), tr.vel.z * 1.05 + c.Rt.z * h.side * (4 + sp * 0.12), sp, false);
    else push(n.pos, c, h);
  }
}
const hit = { c: null, j: 0, lx: 0, lz: 0, px: 0, pz: 0, front: false, side: 1 }, CR2 = (LEN / 2 + 8) ** 2;
let ctr = null, cmx = 0, cmz = 0;
function test(x, y, z, r, h) {   // is (x, y, z) with radius r and height h inside a carriage of ctr? -> hit (car, local lx / lz, penetrations)
  if ((x - cmx) ** 2 + (z - cmz) ** 2 > CR2) return null;
  for (let j = 0; j < NCAR; j++) {
    const c = ctr.cars[j]; if (y > c.top - 0.2 || y + h < c.c.y - 0.3) continue;
    const dx = x - c.c.x, dz = z - c.c.z, lz = dx * c.F.x + dz * c.F.z, lx = dx * c.Rt.x + dz * c.Rt.z, px = HX + r - Math.abs(lx), pz = HZ + r - Math.abs(lz);
    if (px > 0 && pz > 0) { hit.c = c; hit.j = j; hit.lx = lx; hit.lz = lz; hit.px = px; hit.pz = pz; hit.front = j === 0 && lz > HZ - 2.2 && ctr.v > 2.5; hit.side = lx >= 0 ? 1 : -1; return hit; }
  }
  return null;
}
function push(pos, c, h) { if (h.px < h.pz) { pos.x += c.Rt.x * h.side * h.px; pos.z += c.Rt.z * h.side * h.px; } else { const s = h.lz >= 0 ? 1 : -1; pos.x += c.F.x * s * h.pz; pos.z += c.F.z * s * h.pz; } }
// the horn: something on the track ahead
function horn(tr, dc) {
  tr.hornT -= G.dt; if (tr.v < 5 || tr.hornT > 0 || dc > 700) return;
  const c = tr.cars[0]; htr = tr; hlook = 25 + tr.v * 5;
  let hit2 = !ride && !G.player.dead && ahead(G.player.pos.x, G.player.pos.z) && Math.abs(G.player.pos.y - c.c.y) < 6;
  if (!hit2) for (const v of G.vehicles) if (v.active && !v.destroyed && Math.abs(v.pos.y - c.c.y) < 4 && ahead(v.pos.x, v.pos.z)) { hit2 = true; break; }
  if (!hit2) for (const n of G.peds) if (!n.dead && n.dist < 250 && ahead(n.pos.x, n.pos.z)) { hit2 = true; break; }
  if (hit2) { tr.hornT = 3.5; hornN++; sfx.trainHorn(ride && ride.tr === tr ? 60 : dc); }
}
let htr = null, hlook = 0;
function ahead(x, z) { const c = htr.cars[0], dx = x - htr.fx, dz = z - htr.fz, f = dx * c.F.x + dz * c.F.z; return f > 0 && f < hlook && Math.abs(dx * c.Rt.x + dz * c.Rt.z) < 2.6 + f * 0.015; }
export const hornCount = () => hornN;
// bullets: distance along a ray to the first carriage it enters (maxD if none) - shots stop at the train both ways (js/weapons.js)
export function rayTrain(o, d, maxD) {
  let best = maxD;
  for (const tr of trains) {
    if (!tr.active || !tr.near) continue; const mx = (tr.fx + tr.rx) / 2 - o.x, mz = (tr.fz + tr.rz) / 2 - o.z, R = LEN / 2 + 4, tc = mx * d.x + mz * d.z;
    const h2 = d.x * d.x + d.z * d.z; if (mx * mx + mz * mz > (best + R) ** 2 || tc < -R || (h2 > 1e-4 && mx * mx + mz * mz - tc * tc / h2 > R * R)) continue;   // (roughly: is the train anywhere near the ray)
    for (const c of tr.cars) { const t = rayOBox(o.x, o.y, o.z, d.x, d.y, d.z, c.c.x, c.c.z, c.F.x, c.F.z, -HX, HX, c.c.y - 0.6, c.top, -HZ, HZ, best); if (t < best) best = t; }
  }
  return best;
}

// ---------------- minimap ----------------
function blips(ctx, tf, s, range) {
  const p = G.player;
  for (const tr of trains) {
    if (!tr.active || Math.hypot(tr.fx - p.pos.x, tr.fz - p.pos.z) > range + LEN) continue;
    const [ax, ay] = tf(tr.fx, tr.fz), [bx, by] = tf(tr.rx, tr.rz);
    ctx.lineCap = 'round'; ctx.strokeStyle = '#000'; ctx.lineWidth = 6.5 * s; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.strokeStyle = tr.doors ? '#ffd23a' : '#e8452c'; ctx.lineWidth = 4 * s; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ax, ay, 2 * s, 0, 7); ctx.fill(); ctx.lineCap = 'butt';
  }
}
