import { THREE, clamp, lerp, smoothstep, fbm, noise2, Geo, canvasTex, TAU } from './util.js';
import { G } from './state.js';
import { normalMap, blobs } from './tex.js';
import { GN, GSIZE, gnH, gnColor, gnRoads, gnRails, junctions, lcAt, skirtH, AIR as GNAIR } from './gnesta_map.js';

// (the Gnesta world is bigger than the island: it holds both Gnesta and Mölnbo)
export const SIZE = GN ? GSIZE : 6144, CELL = 16, N = SIZE / CELL, HALF = SIZE / 2, NV = N + 1;
export const CITY = { x0: -527, z0: 77, nx: 10, nz: 8, pitch: 104, road: 14, y: 8 };
CITY.x1 = CITY.x0 + CITY.nx * CITY.pitch + CITY.road; CITY.z1 = CITY.z0 + CITY.nz * CITY.pitch + CITY.road;
// ---- city layout: merged super-blocks break the grid (block index ranges, inclusive) ----
export const SUPER = [
  { i0: 0, j0: 0, i1: 1, j1: 1, kind: 'mall' }, { i0: 7, j0: 0, i1: 8, j1: 0, kind: 'terminal' },
  { i0: 0, j0: 3, i1: 1, j1: 3, kind: 'hospital' }, { i0: 2, j0: 3, i1: 3, j1: 5, kind: 'park' },
  { i0: 0, j0: 4, i1: 1, j1: 5, kind: 'industry' }, { i0: 6, j0: 5, i1: 7, j1: 5, kind: 'civic' },
  { i0: 8, j0: 2, i1: 9, j1: 3, kind: 'stadium' },
  { i0: 0, j0: 6, i1: 1, j1: 6, kind: 'river' }, { i0: 2, j0: 6, i1: 4, j1: 6, kind: 'river' }, { i0: 5, j0: 6, i1: 7, j1: 6, kind: 'river' }, { i0: 8, j0: 6, i1: 9, j1: 6, kind: 'river' },
];
// The Gnesta world (js/gnesta_map.js, js/gnesta.js) has no street grid, canal or avenue: move them off the map so every test
// against them fails. Only the airfield stays (same place, its own ground level).
if (GN) { CITY.x0 = CITY.x1 = CITY.z0 = CITY.z1 = 1e7; }
const NXI = CITY.nx + 1, NZI = CITY.nz + 1;
const vOffA = new Uint8Array(NXI * CITY.nz), hOffA = new Uint8Array(CITY.nx * NZI), xOffA = new Uint8Array(NXI * NZI);
export const superOf = new Int8Array(CITY.nx * CITY.nz).fill(-1);
SUPER.forEach((s, k) => {
  for (let i = s.i0; i <= s.i1; i++) for (let j = s.j0; j <= s.j1; j++) superOf[j * CITY.nx + i] = k;
  for (let i = s.i0 + 1; i <= s.i1; i++) for (let j = s.j0; j <= s.j1; j++) vOffA[i * CITY.nz + j] = 1;
  for (let j = s.j0 + 1; j <= s.j1; j++) for (let i = s.i0; i <= s.i1; i++) hOffA[j * CITY.nx + i] = 1;
  for (let i = s.i0 + 1; i <= s.i1; i++) for (let j = s.j0 + 1; j <= s.j1; j++) xOffA[j * NXI + i] = 1;
});
export const vOff = (i, j) => vOffA[i * CITY.nz + j] === 1;   // street x = X_i between Z_j and Z_j+1 is removed
export const hOff = (i, j) => hOffA[j * CITY.nx + i] === 1;   // street z = Z_j between X_i and X_i+1 is removed
export const xOff = (i, j) => xOffA[j * NXI + i] === 1;       // intersection (i, j) is removed
// The canal: a strip of open water through block row 6, crossed by causeway bridges (gaps) with boat slips.
export const RIVER = { z0: 736, z1: 784, x0: -496, x1: 496, y: -4, gaps: [[-320, -304], [-16, 16], [304, 320]], slips: [-416, -168, 160, 416] };
// A diagonal avenue cutting across the grid from intersection (2,0) to (8,5), laid over the blocks.
export const AVENUE = { x0: -312, z0: 84, x1: 312, z1: 604, w: 13 };
const AV_L = Math.hypot(AVENUE.x1 - AVENUE.x0, AVENUE.z1 - AVENUE.z0), AV_DX = (AVENUE.x1 - AVENUE.x0) / AV_L, AV_DZ = (AVENUE.z1 - AVENUE.z0) / AV_L;
export function inRiver(x, z) {
  if (z <= RIVER.z0 || z >= RIVER.z1 || x <= RIVER.x0 || x >= RIVER.x1) return false;
  for (const g of RIVER.gaps) if (x >= g[0] && x <= g[1]) return false;
  return true;
}
export const AIRPORT = { x0: 1000, x1: 1860, z0: 520, z1: 900, y: GN ? GNAIR.y : 10 };
if (GN) { RIVER.z0 = RIVER.z1 = RIVER.x0 = RIVER.x1 = 1e7; AVENUE.x0 = AVENUE.x1 = AVENUE.z0 = AVENUE.z1 = 1e7; }
export const SUBURB = { x0: -1420, x1: -830, z0: 230, z1: 770, y: 11 };
export const MOUNTAIN = { x: -1000, z: -1100 }, DESERT = { x: 1300, z: -1250 };
const FLATS = GN ? [AIRPORT] : [CITY, AIRPORT, SUBURB];
// --- pads owned by the places fork (js/places.js): rect { x0,x1,z0,z1,y,m } or circle { cx,cz,r,y,m }; m = blend margin ---
export const PADS = {
  port: { x0: -2120, x1: -1580, z0: 1620, z1: 2080, y: 3.5, m: 80 },
  pierA: { x0: -2090, x1: -2030, z0: 2060, z1: 2300, y: 3.5, m: 30 }, pierB: { x0: -1850, x1: -1790, z0: 2060, z1: 2300, y: 3.5, m: 30 },
  bwS: { x0: -2270, x1: -1640, z0: 2392, z1: 2406, y: 2.2, m: 24 }, bwW: { x0: -2270, x1: -2256, z0: 2180, z1: 2406, y: 2.2, m: 24 },
  beach: { x0: -330, x1: 330, z0: 2265, z1: 2430, y: 3.5, m: 150 },
  pier: { x0: -11, x1: 11, z0: 2400, z1: 2610, y: 3.0, m: 26 },
  fish: { cx: 1565, cz: 1955, r: 95, y: 3.6, m: 90 },
  jettyA: { x0: 1612, x1: 1628, z0: 2010, z1: 2110, y: 2.4, m: 22 },
  base: { x0: -250, x1: 250, z0: -2510, z1: -2290, y: 5, m: 70 },
  light: { cx: -2480, cz: -60, r: 30, y: 12, m: 55 },
  farm: { x0: 130, x1: 600, z0: -205, z1: -62, y: 24, m: 60 },
  desert: { cx: 1420, cz: -1250, r: 105, y: 22, m: 70 },
  top: { cx: -1045, cz: -1125, r: 30, y: 312, m: 50 },
  lake: { cx: 620, cz: 1300 }, quarry: { cx: -1620, cz: -640 },
};
if (!GN) for (const k of ['port', 'pierA', 'pierB', 'bwS', 'bwW', 'beach', 'pier', 'fish', 'jettyA', 'base', 'light', 'farm', 'desert', 'top']) FLATS.push(PADS[k]);
const circW = (x, z, R) => 1 - smoothstep(R.r, R.r + R.m, Math.hypot(x - R.cx, z - R.cz));

export const H = new Float32Array(NV * NV);
export const COL = new Float32Array(NV * NV * 3);
export const MS = SIZE / 4, MCELL = SIZE / MS;
export const mask = new Uint8Array(MS * MS);   // 0 grass 1 paved 2 dirt 3 sidewalk 4 sand
export const roads = [], nodes = [];

const rectW = (x, z, R, m) => smoothstep(R.x0 - m, R.x0, x) * (1 - smoothstep(R.x1, R.x1 + m, x)) * smoothstep(R.z0 - m, R.z0, z) * (1 - smoothstep(R.z1, R.z1 + m, z));
export const inRect = (x, z, R, m = 0) => x > R.x0 - m && x < R.x1 + m && z > R.z0 - m && z < R.z1 + m;
export const mountainW = (x, z) => Math.exp(-(((x - MOUNTAIN.x) ** 2 + (z - MOUNTAIN.z) ** 2) / (520 * 520)));
export const desertW = (x, z) => Math.exp(-(((x - DESERT.x) ** 2 + (z - DESERT.z) ** 2) / (650 * 650)));

function rawH(x, z) {
  if (GN) { const R = AIRPORT; return lerp(gnH(x, z), R.y, rectW(x, z, R, 150)); }   // real heights, flattened under the airfield
  const r = Math.hypot(x, z) / 3000;
  const coast = fbm(x / 700 + 5, z / 700 + 9, 4);
  const m = 1 - smoothstep(0.68, 1.0, r + (coast - 0.5) * 0.32);
  const e = fbm(x / 1100 + 2, z / 1100 + 4, 5);
  let h = -25 + m * (34 + e * 46);
  const ridged = 1 - Math.abs(fbm(x / 380 + 3, z / 380 + 7, 5) * 2 - 1);
  h += mountainW(x, z) * (110 + ridged * ridged * 340) * m;
  h += desertW(x, z) * m * Math.abs(fbm(x / 170, z / 170, 3) - 0.5) * 46;
  h += m * (fbm(x / 60, z / 60, 2) - 0.5) * 2.2;
  { // lake bowl and terraced quarry pit (places fork)
    const dl = Math.hypot(x - PADS.lake.cx, z - PADS.lake.cz); if (dl < 520) h -= 27 * Math.exp(-((dl / 140) ** 2));
    const dq = Math.hypot(x - PADS.quarry.cx, z - PADS.quarry.cz);
    if (dq < 190) { const t = smoothstep(190, 150, dq), fl = 36 + Math.floor(Math.max(0, dq - 55) / 30) * 7; h = lerp(h, Math.min(h, fl), t); }
  }
  for (const R of FLATS) h = lerp(h, R.y, R.r ? circW(x, z, R) : rectW(x, z, R, R.m || 120));
  return h;
}

export function getH(x, z) {
  if (z > RIVER.z0 && z < RIVER.z1 && inRiver(x, z)) {
    if (z > 768) for (const sx of RIVER.slips) if (Math.abs(x - sx) < 6) return -3 + (z - 768) / 16 * 11.2;
    return RIVER.y;
  }
  let gx = (x + HALF) / CELL, gz = (z + HALF) / CELL;
  gx = clamp(gx, 0, N - 0.001); gz = clamp(gz, 0, N - 0.001);
  const ix = gx | 0, iz = gz | 0, fx = gx - ix, fz = gz - iz, k = iz * NV + ix;
  const h00 = H[k], h10 = H[k + 1], h01 = H[k + NV], h11 = H[k + NV + 1];
  return fx + fz <= 1 ? h00 + (h10 - h00) * fx + (h01 - h00) * fz : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
}
export function inCityBlock(x, z) {
  if (!inRect(x, z, CITY)) return false;
  const P = CITY.pitch, ax = x - CITY.x0, az = z - CITY.z0, i = Math.floor(ax / P), j = Math.floor(az / P);
  const sx = ax - i * P <= CITY.road, sz = az - j * P <= CITY.road;
  if (!sx && !sz) return true;
  if (sx && sz) return xOff(i, j);
  if (sx) return j < CITY.nz && vOff(i, j);
  return i < CITY.nx && hOff(i, j);
}
// Height that things stand on (terrain + pavement thickness)
// stunt ramps (places fork): wedges registered in a coarse grid, checked only where one exists
const RAMPC = 32, RAMPN = SIZE / RAMPC, rampCells = new Array(RAMPN * RAMPN).fill(null);
export function addRamp(x, z, yaw, len, wid, hgt) {
  const s = Math.sin(yaw), c = Math.cos(yaw), r = { x, z, s, c, hl: len / 2, hw: wid / 2, k: hgt / len, y0: getH(x - s * len / 2, z - c * len / 2) }, R = Math.hypot(len, wid) / 2;
  for (let gz = Math.floor((z - R + HALF) / RAMPC); gz <= Math.floor((z + R + HALF) / RAMPC); gz++) for (let gx = Math.floor((x - R + HALF) / RAMPC); gx <= Math.floor((x + R + HALF) / RAMPC); gx++) {
    if (gx < 0 || gz < 0 || gx >= RAMPN || gz >= RAMPN) continue; (rampCells[gz * RAMPN + gx] ||= []).push(r);
  }
  return r;
}
export function groundY(x, z) {
  let h = getH(x, z);
  const rc = rampCells[(((z + HALF) / RAMPC) | 0) * RAMPN + (((x + HALF) / RAMPC) | 0)];
  if (rc) for (const r of rc) { const dx = x - r.x, dz = z - r.z, lz = dx * r.s + dz * r.c, lx = dx * r.c - dz * r.s; if (lz > -r.hl && lz < r.hl && lx > -r.hw && lx < r.hw) { const y = r.y0 + (lz + r.hl) * r.k; if (y > h) h = y; } }
  if (inRect(x, z, CITY)) {
    const blk = inCityBlock(x, z);
    if (!blk) {   // the diagonal avenue runs at sidewalk level: where it crosses a street it is a raised table with 3 m ramps
      const t = (x - AVENUE.x0) * AV_DX + (z - AVENUE.z0) * AV_DZ;
      if (t > 10 && t < AV_L - 10) { const d = Math.abs(-(x - AVENUE.x0) * AV_DZ + (z - AVENUE.z0) * AV_DX); if (d < 9.5) return h + 0.08 + 0.17 * Math.min(1, (9.5 - d) / 3); }
    }
    h += blk ? 0.25 : 0.08;
  }
  return h;
}
export function surfaceAt(x, z) {
  const mx = ((x + HALF) / MCELL) | 0, mz = ((z + HALF) / MCELL) | 0;
  if (mx < 0 || mz < 0 || mx >= MS || mz >= MS) return 4;
  return mask[mz * MS + mx];
}
function paint(x, z, r, val) {
  const x0 = Math.max(0, ((x - r + HALF) / MCELL) | 0), x1 = Math.min(MS - 1, ((x + r + HALF) / MCELL) | 0);
  const z0 = Math.max(0, ((z - r + HALF) / MCELL) | 0), z1 = Math.min(MS - 1, ((z + r + HALF) / MCELL) | 0);
  for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
    const dx = (i + 0.5) * MCELL - HALF - x, dz = (j + 0.5) * MCELL - HALF - z;
    if (dx * dx + dz * dz <= r * r && (val === 1 || mask[j * MS + i] !== 1)) mask[j * MS + i] = val;
  }
}

// ---------- roads ----------
const ringPt = i => { const a = i / 28 * TAU, r = 2100 + Math.sin(a * 3) * 100; return [Math.cos(a) * r, Math.sin(a) * r]; };
function defineRoads() {
  if (GN) { for (const rd of gnRoads()) roads.push(rd); return; }
  const ring = []; for (let i = 0; i < 28; i++) ring.push(ringPt(i));
  const R = (pts, o = {}) => roads.push({ pts, closed: false, width: 12, dirt: false, traffic: true, ...o });
  R(ring, { closed: true, width: 13 });
  R([[0, CITY.z0], [-20, -150], [-100, -400], [150, -1000], [40, -1600], ringPt(21)]);
  R([[0, CITY.z1], [0, 1200], [60, 1650], ringPt(7)]);
  R([[CITY.x1, 500], [760, 500], [960, 410], [1400, 385], [1880, 330], ringPt(0)]);
  R([[CITY.x0, 500], [-830, 500], [-1420, 500], [-1800, 300], ringPt(14)]);
  R([[-1250, 240], [-1250, 500], [-1250, 760]], { width: 10, traffic: false });
  R([[-1000, 240], [-1000, 500], [-1000, 760]], { width: 10, traffic: false });
  R([[1400, 385], [1400, 460], [1400, 530]], { width: 10, traffic: false });
  const D = (pts, o = {}) => R(pts, { dirt: true, width: 6.5, traffic: false, ...o });
  D([[-100, -400], [-450, -520], [-700, -650], [-560, -800], [-800, -880], [-700, -1020], [-900, -1000], [-990, -1090]]);
  const loop = []; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, r = 380 + Math.sin(a * 2 + 1) * 110; loop.push([DESERT.x + Math.cos(a) * r, DESERT.z + Math.sin(a) * r]); }
  D(loop, { closed: true });
  D([[150, -1000], [500, -1120], [800, -1180], loop[6]]);
  D([[60, 1650], [-400, 1500], [-800, 1250], [-1100, 900], [-1125, 760]]);
  D([[-560, -800], [-300, -1100], [-350, -1500], [-700, -1750]]);
  // --- places fork: roads that lead somewhere ---
  R([ringPt(10), [-1470, 1700], [-1590, 1760]], { width: 11, traffic: false });                                   // port gate
  R([[60, 1650], [-420, 1705], [-900, 1735], ringPt(10)], { width: 12 });                                           // Hamnleden: S connector -> port
  for (const [k, pv] of [[7, [60, 1650]], [21, [40, -1600]]]) {                                                     // slip roads: connector <-> ring both ways
    const e = ringPt(k), L = Math.hypot(e[0] - pv[0], e[1] - pv[1]), st = [e[0] + (pv[0] - e[0]) * 190 / L, e[1] + (pv[1] - e[1]) * 190 / L];
    for (const d of [-0.42, 0.42]) { const r = ringPt(k + d), mid = [(st[0] + r[0]) / 2 * 0.72 + e[0] * 0.28, (st[1] + r[1]) / 2 * 0.72 + e[1] * 0.28]; R([st, mid, r], { width: 8 }); }
  }
  R([ringPt(4), [1420, 1790], [1500, 1880]], { width: 8, traffic: false });                           // fishing village
  R([ringPt(7), [0, 2110], [0, 2200], [0, 2268]], { width: 10, traffic: false });                                   // down to the beach town
  R([[-300, 2300], [-150, 2300], [0, 2300], [150, 2300], [300, 2300]], { width: 9, traffic: false });               // beach promenade
  R([[480, -330], [700, -290], [960, -330], [1010, -470], [900, -560], [760, -520], [680, -640], [520, -650], [430, -520]], { closed: true, width: 15, traffic: false });   // racetrack
  R([[-20, -150], [200, -235], [400, -290], [480, -330]], { width: 9, traffic: false });                            // farm road -> racetrack
  R([ringPt(21), [0, -2250], [0, -2300]], { width: 10, traffic: false });                                           // military base
  D([ringPt(14), [-2280, -40], [-2450, -60]]);                                                                      // lighthouse
  D([[0, 1200], [300, 1265], [470, 1295]]);                                                                         // lake cabins
  D([ringPt(16), [-1720, -760], [-1650, -690]]);                                                                    // quarry
  D([[40, -1600], [250, -1700], [450, -1830]]);                                                                     // forest camp
  D([loop[6], [1100, -1262], [1330, -1250]]);                                                                       // desert town
  D([[-990, -1090], [-1020, -1108], [-1045, -1125]]);                                                               // observatory
  D([ringPt(26), [1760, -780], [1700, -640]]);                                                                      // wind ridge
  // --- inner ring: country roads that tie the four highways together half way out, plus two links to the coast road ---
  R([[960, 410], [1180, 80], [1240, -300], [1100, -760], [700, -900], [150, -1000]], { width: 11 });                // east highway -> past the racetrack and the desert edge -> north highway
  R([[-1420, 500], [-1480, 220], [-1330, 0], [-1000, -60], [-650, -120], [-330, -170], [-20, -150]], { width: 11 }); // west highway -> foot of the mountain -> north highway
  R([[760, 500], [840, 760], [700, 1000], [350, 1080], [0, 1060]], { width: 11 });                                  // east highway -> south highway
  R([[-680, 500], [-720, 820], [-520, 1080], [-250, 1130], [0, 1060]], { width: 11 });                              // west highway -> south highway
  R([[700, 1000], [1000, 1350], [1250, 1600], ringPt(4)], { width: 10 });                                           // south-east link to the coast road
  R([[-1520, 455], [-1560, 800], [-1650, 1100], ringPt(11)], { width: 10 });                                        // south-west link to the coast road
}
function sampleRoad(rd) {
  const P = rd.pts, n = P.length, S = [];
  const get = i => rd.closed ? P[(i % n + n) % n] : P[clamp(i, 0, n - 1)];
  const segs = rd.closed ? n : n - 1;
  for (let s = 0; s < segs; s++) {
    const p0 = get(s - 1), p1 = get(s), p2 = get(s + 1), p3 = get(s + 2);
    const steps = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 13));
    for (let k = 0; k < steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      const f = j => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3);
      S.push({ x: f(0), z: f(1), h: 0 });
    }
  }
  if (!rd.closed) S.push({ x: P[n - 1][0], z: P[n - 1][1], h: 0 });
  for (const s of S) s.h = Math.max(rawH(s.x, s.z), GN ? 0.75 : 3.5);
  const m = S.length, tmp = new Float32Array(m);
  for (let pass = 0; pass < (rd.rail ? 0 : rd.dirt ? 10 : GN ? (rd.kind < 2 ? 50 : 22) : 40); pass++) {
    for (let i = 0; i < m; i++) {
      const a = rd.closed ? S[(i - 1 + m) % m].h : S[Math.max(0, i - 1)].h, b = rd.closed ? S[(i + 1) % m].h : S[Math.min(m - 1, i + 1)].h;
      tmp[i] = (!rd.closed && (i === 0 || i === m - 1)) ? S[i].h : (a + 2 * S[i].h + b) / 4;
    }
    for (let i = 0; i < m; i++) S[i].h = tmp[i];
  }
  rd.S = S;
}

export function generateTerrain() {
  for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) H[j * NV + i] = rawH(i * CELL - HALF, j * CELL - HALF);
  defineRoads();
  const sumW = new Float32Array(NV * NV), sumH = new Float32Array(NV * NV), maxW = new Float32Array(NV * NV);
  // Gnesta: the railway is graded like a real one (long, even gradients) and cut into the hills, but it is not a road
  const lines = roads.slice();
  if (GN) {
    const rails = gnRails().map(pts => ({ pts, closed: false, dirt: true, width: 4, F: 9, R: 48, rail: true })); for (const r of rails) sampleRoad(r);
    const ends = []; for (const r of rails) for (const e of [0, r.S.length - 1]) { let best = null, bd = 25 * 25; for (const o of rails) { if (o === r) continue; for (const q of o.S) { const d = (q.x - r.S[e].x) ** 2 + (q.z - r.S[e].z) ** 2; if (d < bd) { bd = d; best = q; } } } ends.push(best); }
    for (let pass = 0; pass < 1400; pass++) rails.forEach((r, k) => { const S = r.S, m = S.length, t = r.tmp || (r.tmp = new Float32Array(m)); for (let i = 0; i < m; i++) { const a = i > 0 ? S[i - 1] : ends[k * 2], b = i < m - 1 ? S[i + 1] : ends[k * 2 + 1]; t[i] = a && b ? (a.h + 2 * S[i].h + b.h) / 4 : S[i].h; } for (let i = 0; i < m; i++) S[i].h = t[i]; });
    lines.push(...rails);
  }
  for (const rd of lines) {
    if (!rd.S) sampleRoad(rd);
    const F = rd.F || (rd.dirt ? 18 : 27), R = rd.R || (rd.dirt ? 46 : 66);
    for (const s of rd.S) {
      const i0 = Math.max(0, Math.floor((s.x - R + HALF) / CELL)), i1 = Math.min(N, Math.ceil((s.x + R + HALF) / CELL));
      const j0 = Math.max(0, Math.floor((s.z - R + HALF) / CELL)), j1 = Math.min(N, Math.ceil((s.z + R + HALF) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const d = Math.hypot(i * CELL - HALF - s.x, j * CELL - HALF - s.z), w = 1 - smoothstep(F, R, d);
        if (w <= 0) continue;
        const k = j * NV + i, wt = w * w * w + 1e-4;
        sumW[k] += wt; sumH[k] += wt * s.h; if (w > maxW[k]) maxW[k] = w;
      }
      if (!rd.rail) paint(s.x, s.z, rd.width / 2 + 1, rd.dirt ? 2 : 1);
    }
    if (GN && !rd.rail) for (let i = 1; i < rd.S.length; i++) {   // narrow streets: paint between the samples too, so the paved surface has no gaps
      const a = rd.S[i - 1], b = rd.S[i], n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 3); for (let k = 1; k < n; k++) paint(a.x + (b.x - a.x) * k / n, a.z + (b.z - a.z) * k / n, rd.width / 2 + 1, rd.dirt ? 2 : 1);
    }
  }
  for (let k = 0; k < NV * NV; k++) if (maxW[k] > 0) H[k] = lerp(H[k], sumH[k] / sumW[k], maxW[k]);
  // city + airport masks
  for (let j = 0; j < MS; j++) for (let i = 0; i < MS; i++) {
    const x = (i + 0.5) * MCELL - HALF, z = (j + 0.5) * MCELL - HALF;
    if (inRect(x, z, CITY)) mask[j * MS + i] = inCityBlock(x, z) ? 3 : 1;
    else if (inRect(x, z, AIRPORT)) mask[j * MS + i] = 1;
    else if (GN) { if (mask[j * MS + i] === 0 && (lcAt(x, z) === 8 || getH(x, z) < 0.7)) mask[j * MS + i] = 4; }
    else if (mask[j * MS + i] === 0 && (getH(x, z) < 2.6 || desertW(x, z) > 0.4)) mask[j * MS + i] = 4;
  }
  // vertex colours
  const c = [0, 0, 0];
  for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) {
    const x = i * CELL - HALF, z = j * CELL - HALF, k = j * NV + i, h = H[k];
    const hx = H[j * NV + Math.min(N, i + 1)] - H[j * NV + Math.max(0, i - 1)], hz = H[Math.min(N, j + 1) * NV + i] - H[Math.max(0, j - 1) * NV + i];
    const slope = Math.hypot(hx, hz) / (2 * CELL), n1 = fbm(x / 140, z / 140, 3), n2 = noise2(x / 23, z / 23);
    const mix = (r, g, b, t) => { c[0] = lerp(c[0], r, t); c[1] = lerp(c[1], g, t); c[2] = lerp(c[2], b, t); };
    if (GN) { gnColor(x, z, h, slope, n1, c); const v = 0.92 + n2 * 0.16; COL[k * 3] = c[0] * v; COL[k * 3 + 1] = c[1] * v; COL[k * 3 + 2] = c[2] * v; continue; }
    c[0] = 0.24; c[1] = 0.44; c[2] = 0.13;
    mix(0.14, 0.31, 0.09, smoothstep(0.45, 0.62, n1));           // forest
    mix(0.46, 0.52, 0.18, smoothstep(0.55, 0.3, n1) * 0.55);       // dry meadow
    mix(0.80, 0.60, 0.36, smoothstep(0.2, 0.55, desertW(x, z)));  // desert
    mix(0.47, 0.44, 0.40, smoothstep(0.35, 0.75, slope));         // rock
    mix(0.80, 0.82, 0.86, smoothstep(250, 300, h + n2 * 30));     // snow
    mix(0.87, 0.80, 0.58, smoothstep(4.5, 2.2, h));               // beach
    mix(0.55, 0.50, 0.36, smoothstep(0, -6, h));                  // sea bed
    const v = 0.9 + n2 * 0.2;
    COL[k * 3] = c[0] * v; COL[k * 3 + 1] = c[1] * v; COL[k * 3 + 2] = c[2] * v;
  }
  buildGraph();
}

function buildGraph() {
  const add = (x, z, o) => { const n = { x, z, links: [], id: nodes.length, ...o }; nodes.push(n); return n; };
  const link = (a, b) => { if (a !== b && !a.links.includes(b)) { a.links.push(b); b.links.push(a); } };
  const grid = [];
  if (GN) {   // real streets: the map data says which road ends meet at which junction
    const J = junctions.map(() => []);
    roads.forEach((rd, ri) => {
      rd.nodes = rd.S.map(s => add(s.x, s.z, { t: rd.traffic, dirt: rd.dirt, road: ri, city: rd.kind > 0 || lcAt(s.x, s.z) === 4 || lcAt(s.x, s.z) === 5, lane: rd.width * 0.24 }));
      for (let i = 1; i < rd.nodes.length; i++) link(rd.nodes[i - 1], rd.nodes[i]);
      if (rd.jA >= 0) J[rd.jA].push(rd.nodes[0]); if (rd.jB >= 0) J[rd.jB].push(rd.nodes[rd.nodes.length - 1]);
      rd.nodes[0].w = rd.nodes[rd.nodes.length - 1].w = rd.width;
    });
    for (const a of J) for (let i = 0; i < a.length; i++) for (let k = i + 1; k < a.length; k++) link(a[i], a[k]);
    return;
  }
  for (let j = 0; j <= CITY.nz; j++) for (let i = 0; i <= CITY.nx; i++) {
    const off = xOff(i, j), n = off ? { x: 0, z: 0, links: [], t: false } : add(CITY.x0 + 7 + i * CITY.pitch, CITY.z0 + 7 + j * CITY.pitch, { t: true, city: true, road: -1, ci: i, cj: j });
    grid.push(n); if (off) continue;
    if (i > 0 && !hOff(i - 1, j)) link(n, grid[grid.length - 2]);
    if (j > 0 && !vOff(i, j - 1)) link(n, grid[(j - 1) * (CITY.nx + 1) + i]);
  }
  roads.forEach((rd, ri) => {
    rd.nodes = rd.S.map(s => add(s.x, s.z, { t: rd.traffic, dirt: rd.dirt, road: ri }));
    for (let i = 1; i < rd.nodes.length; i++) link(rd.nodes[i - 1], rd.nodes[i]);
    if (rd.closed) link(rd.nodes[0], rd.nodes[rd.nodes.length - 1]);
  });
  for (const rd of roads) {
    if (rd.closed) continue;
    for (const e of [rd.nodes[0], rd.nodes[rd.nodes.length - 1]]) {
      let best = null, bd = 80 * 80;
      for (const n of nodes) { if (n.road === e.road) continue; const d = (n.x - e.x) ** 2 + (n.z - e.z) ** 2; if (d < bd) { bd = d; best = n; } }
      if (best) link(e, best);
    }
  }
}

export function nearestNode(x, z, filter) {
  let best = null, bd = Infinity;
  for (const n of nodes) { if (filter && !filter(n)) continue; const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n; } }
  return best;
}

export function ribbon(geo, S, width, closed, yFn, vScale = 8) {
  const m = S.length; let v = 0, prev = null;
  const at = i => {
    const a = closed ? S[(i - 1 + m) % m] : S[Math.max(0, i - 1)], b = closed ? S[(i + 1) % m] : S[Math.min(m - 1, i + 1)], p = S[i % m];
    let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const lx = p.x - tz * width / 2, lz = p.z + tx * width / 2, rx = p.x + tz * width / 2, rz = p.z - tx * width / 2;
    const y = yFn(p.x, p.z, lx, lz, rx, rz);
    return { L: [lx, y, lz], R: [rx, y, rz], p };
  };
  for (let i = 0; i < (closed ? m + 1 : m); i++) {
    const cur = at(i);
    if (prev) {
      const d = Math.hypot(cur.p.x - prev.p.x, cur.p.z - prev.p.z) / vScale;
      geo.quad(prev.R, prev.L, cur.L, cur.R, [0, v, 1, v + d]); v += d;
    }
    prev = cur;
  }
}

export const mats = {};
export function buildTerrainMeshes(scene) {
  // ground: albedo detail (tufts, patches) + normal map so the terrain is not a painted plane
  const R = Math.random;
  const detail = canvasTex(512, 512, (g, w, h) => {
    const im = g.createImageData(w, h);
    for (let i = 0; i < w * h; i++) { const v = 196 + R() * 59; im.data.set([v, v, v, 255], i * 4); }
    g.putImageData(im, 0, 0);
    blobs(g, w, 90, 20, 70, 0.16);
    for (let i = 0; i < 2600; i++) { const x = R() * w, y = R() * h, l = 3 + R() * 6; g.strokeStyle = `rgba(${R() < 0.5 ? '255,255,235' : '70,80,60'},0.22)`; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 3, y - l); g.stroke(); }
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '90,90,90'},0.16)`; g.beginPath(); g.arc(R() * w, R() * h, 1 + R() * 3, 0, 7); g.fill(); }
  }, { aniso: 8 });
  const terrN = normalMap(512, (g, w) => { blobs(g, w, 260, 6, 30, 0.35); blobs(g, w, 900, 2, 7, 0.4); }, 3.2, 8);
  mats.terrain = new THREE.MeshStandardMaterial({ vertexColors: true, map: detail, normalMap: terrN, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.96, metalness: 0 });
  const CH = 48;
  for (let cj = 0; cj < N / CH; cj++) for (let ci = 0; ci < N / CH; ci++) {
    const pos = [], nor = [], col = [], uv = [], idx = [], W = CH + 1;
    for (let j = 0; j <= CH; j++) for (let i = 0; i <= CH; i++) {
      const gi = ci * CH + i, gj = cj * CH + j, k = gj * NV + gi, x = gi * CELL - HALF, z = gj * CELL - HALF;
      pos.push(x, H[k], z);
      const hx = H[gj * NV + Math.min(N, gi + 1)] - H[gj * NV + Math.max(0, gi - 1)], hz = H[Math.min(N, gj + 1) * NV + gi] - H[Math.max(0, gj - 1) * NV + gi];
      const l = Math.hypot(hx, 2 * CELL, hz); nor.push(-hx / l, 2 * CELL / l, -hz / l);
      col.push(COL[k * 3], COL[k * 3 + 1], COL[k * 3 + 2]); uv.push(x / 9, z / 9);
    }
    for (let j = 0; j < CH; j++) for (let i = 0; i < CH; i++) { const ccx = (ci * CH + i + 0.5) * CELL - HALF, ccz = (cj * CH + j + 0.5) * CELL - HALF; if (!GN && ccx > -512 && ccx < 512 && ccz > 80 && ccz < 912) continue;   // the city has its own ground
      const a = j * W + i; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, mats.terrain); m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m);
  }
  // roads
  const crack = (g, w, n, col) => { for (let i = 0; i < n; i++) { let x = R() * w, y = R() * w; g.strokeStyle = col; g.lineWidth = 0.6 + R() * 1.2; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 7; k++) { x += (R() - 0.5) * 34; y += (R() - 0.3) * 30; g.lineTo(x, y); } g.stroke(); } };
  const grain = (g, w, n) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '120,120,126' : '18,18,20'},0.45)`; g.fillRect(R() * w, R() * w, 1 + R() * 2, 1 + R() * 2); } };
  const roadTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#37373b'; g.fillRect(0, 0, w, h); grain(g, w, 16000);
    for (let i = 0; i < 5; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '70,70,74' : '30,30,33'},0.5)`; g.fillRect(40 + R() * 380, R() * h, 40 + R() * 90, 30 + R() * 80); }
    for (const x of [150, 362]) { const gr = g.createLinearGradient(x - 46, 0, x + 46, 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.22)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - 46, 0, 92, h); }
    blobs(g, w, 9, 10, 26, 0.0); for (let i = 0; i < 7; i++) { const x = 110 + R() * 290, y = R() * h, r = 8 + R() * 16, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(8,8,10,0.55)'); gr.addColorStop(1, 'rgba(8,8,10,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    crack(g, w, 9, 'rgba(12,12,14,0.8)');
    g.fillStyle = '#dcdcd4'; g.fillRect(20, 0, 9, h); g.fillRect(w - 29, 0, 9, h);
    if (GN) { g.fillStyle = '#dcdcd4'; g.fillRect(w / 2 - 4, 0, 8, h * 0.36); }   // Sweden: a white broken centre line
    else { g.fillStyle = '#e2bd36'; g.fillRect(w / 2 - 6, 0, 5, h / 2 - 30); g.fillRect(w / 2 + 1, 0, 5, h / 2 - 30); }
    g.fillStyle = 'rgba(55,55,59,0.35)'; for (let i = 0; i < 60; i++) g.fillRect(R() < 0.5 ? 18 + R() * 12 : w - 31 + R() * 12, R() * h, 3 + R() * 5, 2 + R() * 9);
  }, { aniso: 8 });
  const roadN = normalMap(512, (g, w) => { grain(g, w, 14000); crack(g, w, 9, 'rgba(0,0,0,0.9)'); }, 1.6, 8);
  const dirtTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#7a5d3e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 7000; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '160,128,90' : '62,44,26'},0.5)`; g.fillRect(R() * w, R() * h, 1 + R() * 3, 1 + R() * 4); }
    g.fillStyle = 'rgba(45,32,18,0.5)'; g.fillRect(56, 0, 30, h); g.fillRect(w - 86, 0, 30, h);
    for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(150,150,140,0.7)'; g.beginPath(); g.arc(R() * w, R() * h, 1 + R() * 2.5, 0, 7); g.fill(); }
  }, { aniso: 8 });
  const dirtN = normalMap(256, (g, w) => { blobs(g, w, 300, 3, 12, 0.5); g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(56, 0, 30, w); g.fillRect(w - 86, 0, 30, w); }, 3, 8);
  const asphTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#343438'; g.fillRect(0, 0, w, h); grain(g, w, 18000);
    for (let i = 0; i < 10; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '64,64,68' : '26,26,29'},0.55)`; g.fillRect(R() * w, R() * h, 30 + R() * 110, 24 + R() * 90); }
    for (let i = 0; i < 12; i++) { const x = R() * w, y = R() * h, r = 8 + R() * 22, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(6,6,8,0.6)'); gr.addColorStop(1, 'rgba(6,6,8,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    crack(g, w, 16, 'rgba(10,10,12,0.85)');
  }, { aniso: 8 });
  const po = { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 };
  mats.road = new THREE.MeshStandardMaterial({ map: roadTex, normalMap: roadN, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.82, ...po });
  mats.dirt = new THREE.MeshStandardMaterial({ map: dirtTex, normalMap: dirtN, roughness: 1, ...po });
  mats.asphalt = new THREE.MeshStandardMaterial({ map: asphTex, normalMap: roadN, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.85, ...po });
  mats.asphaltFlat = mats.asphalt.clone(); mats.asphaltFlat.polygonOffset = false;
  const gp = new Geo(), gd = new Geo();
  const yT = (x, z, lx, lz, rx, rz) => Math.max(getH(x, z), getH(lx, lz), getH(rx, rz)) + 0.13;
  if (GN) {   // the countryside continues past the edge of the playable square (no collision out there: nobody can leave the square)
    const gs = new Geo(), D = [0, 60, 150, 320, 650, 1300, 2600, 4800, 8000], M4 = 4 * N, F = [0.12, 0.25, 0.09];
    const edge = k => { const s = (k / N) | 0, t = (k % N) * CELL - HALF; return s === 0 ? [t, -HALF] : s === 1 ? [HALF, t] : s === 2 ? [-t, HALF] : [-HALF, -t]; };
    const V = (k, r) => { const [ex, ez] = edge(k % M4), l = Math.hypot(ex, ez), x = ex + ex / l * D[r], z = ez + ez / l * D[r], e = getH(ex, ez), h = r ? skirtH(x, z, e) : e, ki = (Math.min(N, Math.round((ez + HALF) / CELL)) * NV + Math.min(N, Math.round((ex + HALF) / CELL))) * 3, t = Math.min(1, D[r] / 500), w = h < 0 ? 0 : t;
      return { p: [x, h, z], c: [lerp(COL[ki], F[0], w) * (0.9 + 0.2 * noise2(x / 90, z / 90)), lerp(COL[ki + 1], F[1], w) * (0.9 + 0.2 * noise2(x / 90, z / 90)), lerp(COL[ki + 2], F[2], w)] }; };
    for (let k = 0; k < M4; k++) for (let r = 0; r + 1 < D.length; r++) { const a = V(k, r), b = V(k + 1, r), c = V(k + 1, r + 1), d = V(k, r + 1); gs.quad(a.p, b.p, c.p, d.p, [a.p[0] / 9, a.p[2] / 9, c.p[0] / 9, c.p[2] / 9], [(a.c[0] + c.c[0]) / 2, (a.c[1] + c.c[1]) / 2, (a.c[2] + c.c[2]) / 2]); }
    const sk = new THREE.Mesh(gs.build(), mats.terrain); sk.receiveShadow = false; sk.matrixAutoUpdate = false; scene.add(sk);
  }
  if (GN) {   // main roads carry lane markings, streets are plain asphalt; a round patch closes every junction and road end
    const ga = new Geo(), yA = (x, z, lx, lz, rx, rz) => Math.max(getH(x, z), getH(lx, lz), getH(rx, rz)) + 0.1, yD = (x, z, lx, lz, rx, rz) => Math.max(getH(x, z), getH(lx, lz), getH(rx, rz)) + 0.07;
    for (const rd of roads) ribbon(rd.mat === 'road' ? gp : rd.dirt ? gd : ga, rd.S, rd.width, false, rd.mat === 'road' ? yT : rd.dirt ? yD : yA);
    const done = new Set();
    for (const rd of roads) for (const n of [rd.nodes[0], rd.nodes[rd.nodes.length - 1]]) {
      if (done.has(n)) continue; let w = n.w || rd.width, dirt = rd.dirt; for (const m of n.links) if (m.w && Math.hypot(m.x - n.x, m.z - n.z) < 0.5) { done.add(m); w = Math.max(w, m.w); dirt = dirt && m.dirt; }
      done.add(n); const r = w / 2, g = dirt ? gd : ga, y = getH(n.x, n.z) + (dirt ? 0.08 : 0.115), P = a => [n.x + Math.cos(a) * r, Math.max(y, getH(n.x + Math.cos(a) * r, n.z + Math.sin(a) * r) + 0.09), n.z + Math.sin(a) * r];
      for (let k = 0; k < 12; k++) g.tri([n.x, y, n.z], P((k + 1) / 12 * TAU), P(k / 12 * TAU));
    }
    mats.street = mats.asphalt.clone(); mats.street.polygonOffsetFactor = mats.street.polygonOffsetUnits = -2;
    for (const [g, m] of [[gp, mats.road], [gd, mats.dirt], [ga, mats.street]]) { const me = new THREE.Mesh(g.build(), m); me.receiveShadow = true; me.matrixAutoUpdate = false; scene.add(me); }
    return;
  }
  for (const rd of roads) ribbon(rd.dirt ? gd : gp, rd.S, rd.width, rd.closed, yT);
  const yC = () => CITY.y + 0.1, P = CITY.pitch;
  for (let i = 0; i <= CITY.nx; i++) for (let j = 0; j < CITY.nz; j++) {
    const x = CITY.x0 + 7 + i * P, z = CITY.z0 + 14 + j * P; if (vOff(i, j)) continue;
    ribbon(gp, [{ x, z }, { x, z: z + 90 }], 14, false, yC, 7.5);
  }
  for (let j = 0; j <= CITY.nz; j++) for (let i = 0; i < CITY.nx; i++) {
    const z = CITY.z0 + 7 + j * P, x = CITY.x0 + 14 + i * P; if (hOff(i, j)) continue;
    ribbon(gp, [{ x, z }, { x: x + 90, z }], 14, false, yC, 7.5);
  }
  for (const [g, m] of [[gp, mats.road], [gd, mats.dirt]]) { const me = new THREE.Mesh(g.build(), m); me.receiveShadow = true; me.matrixAutoUpdate = false; scene.add(me); }
}

// ---------- minimap base image ----------
export let mapCanvas = null;
export const MAPPX = GN ? 1280 : 768;
export function buildMapCanvas() {
  const c = document.createElement('canvas'); c.width = c.height = MAPPX; const g = c.getContext('2d');
  const im = g.createImageData(MAPPX, MAPPX), s = SIZE / MAPPX;
  for (let j = 0; j < MAPPX; j++) for (let i = 0; i < MAPPX; i++) {
    const x = (i + 0.5) * s - HALF, z = (j + 0.5) * s - HALF, h = getH(x, z), o = (j * MAPPX + i) * 4;
    const k = Math.min(N, Math.round((z + HALF) / CELL)) * NV + Math.min(N, Math.round((x + HALF) / CELL));
    if (h < 0) { const d = clamp(1 + h / 25, 0, 1); im.data[o] = 30 + 40 * d; im.data[o + 1] = 90 + 60 * d; im.data[o + 2] = 150 + 50 * d; }
    else { const sh = clamp(0.9 + (h - getH(x - 12, z - 12)) * 0.03, 0.6, 1.25) * 255; im.data[o] = COL[k * 3] * sh; im.data[o + 1] = COL[k * 3 + 1] * sh; im.data[o + 2] = COL[k * 3 + 2] * sh; }
    im.data[o + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const px = v => (v + HALF) / s;
  if (GN) {
    g.fillStyle = '#6a6b70'; g.fillRect(px(AIRPORT.x0), px(AIRPORT.z0), (AIRPORT.x1 - AIRPORT.x0) / s, (AIRPORT.z1 - AIRPORT.z0) / s); g.fillStyle = '#2c2c30'; g.fillRect(px(1040), px(578), 780 / s, 44 / s);
    g.lineCap = g.lineJoin = 'round';
    for (const pass of [4, 3, 2, 1, 0]) for (const rd of roads) {
      if (rd.kind !== pass) continue; g.strokeStyle = rd.dirt ? '#8a6a45' : pass < 2 ? '#fbfbf4' : '#dcdcd2'; g.lineWidth = pass === 0 ? 2.2 : pass === 1 ? 1.7 : pass === 2 ? 1.1 : 0.7; g.beginPath();
      rd.S.forEach((p, i) => i ? g.lineTo(px(p.x), px(p.z)) : g.moveTo(px(p.x), px(p.z))); g.stroke();
    }
    mapCanvas = c; return c;
  }
  g.fillStyle = '#55565c'; g.fillRect(px(CITY.x0), px(CITY.z0), (CITY.x1 - CITY.x0) / s, (CITY.z1 - CITY.z0) / s);
  g.fillStyle = '#8d8f98';
  for (let i = 0; i < CITY.nx; i++) for (let j = 0; j < CITY.nz; j++) g.fillRect(px(CITY.x0 + 14 + i * 104), px(CITY.z0 + 14 + j * 104), 90 / s, 90 / s);
  const KC = { park: '#5d9a4a', river: '#8d8f98', stadium: '#9a9488', mall: '#a09aa8', industry: '#7d7a72', civic: '#a8a498', hospital: '#b0aaa8', terminal: '#8a8f9a' };
  for (const sb of SUPER) { g.fillStyle = KC[sb.kind]; g.fillRect(px(CITY.x0 + 14 + sb.i0 * 104), px(CITY.z0 + 14 + sb.j0 * 104), ((sb.i1 - sb.i0) * 104 + 90) / s, ((sb.j1 - sb.j0) * 104 + 90) / s); }
  g.fillStyle = '#3f86b5'; let rx = RIVER.x0; for (const gp of [...RIVER.gaps, [RIVER.x1, RIVER.x1]]) { g.fillRect(px(rx), px(RIVER.z0), (gp[0] - rx) / s, (RIVER.z1 - RIVER.z0) / s); rx = gp[1]; }
  g.fillStyle = '#6a6b70'; g.fillRect(px(AIRPORT.x0), px(AIRPORT.z0), (AIRPORT.x1 - AIRPORT.x0) / s, (AIRPORT.z1 - AIRPORT.z0) / s);
  g.fillStyle = '#2c2c30'; g.fillRect(px(1040), px(578), 780 / s, 44 / s);
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = '#55565c'; g.lineWidth = AVENUE.w / s; g.beginPath(); g.moveTo(px(AVENUE.x0), px(AVENUE.z0)); g.lineTo(px(AVENUE.x1), px(AVENUE.z1)); g.stroke();
  for (const rd of roads) {
    g.strokeStyle = rd.dirt ? '#8a6a45' : '#f2f2ea'; g.lineWidth = rd.dirt ? 1.2 : 2.2; g.beginPath();
    rd.S.forEach((p, i) => i ? g.lineTo(px(p.x), px(p.z)) : g.moveTo(px(p.x), px(p.z)));
    if (rd.closed) g.closePath(); g.stroke();
  }
  mapCanvas = c; return c;
}
