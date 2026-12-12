// The Gnesta world, part 1: the map data decoded into what js/terrain.js needs (heights, land cover, roads).
// No scene objects here and no imports from the game, so terrain.js can use it without import cycles.
// The world itself (houses, scenery, shops...) is built in js/gnesta.js.
//
// The original island is the default world. "Gnesta-läge" is a setting in the game menu (saved in localStorage as frizon_world);
// ?world=gnesta or ?world=island in the address overrides it for that visit. The choice is read once, at load: changing it reloads the page.
import { GD } from './gnesta_data.js';

export const WORLD = (() => {
  try { const q = new URLSearchParams(location.search).get('world'); if (q === 'gnesta' || q === 'island') return q; } catch (e) { /* no address to read */ }
  try { return localStorage.getItem('frizon_world') === 'gnesta' ? 'gnesta' : 'island'; } catch (e) { return 'island'; }
})();
// switch world: remember the choice and load the game again in that world (an explicit ?world= in the address is dropped so the saved choice applies)
export function setWorld(w) {
  if (w !== 'gnesta' && w !== 'island') return; try { localStorage.setItem('frizon_world', w); } catch (e) { /* private mode: fall back to the address */ }
  if (w === WORLD) return;
  const u = new URL(location.href); u.searchParams.delete('world'); try { if (localStorage.getItem('frizon_world') !== w) u.searchParams.set('world', w); } catch (e) { u.searchParams.set('world', w); }
  location.href = u.href;
}
export const GN = WORLD === 'gnesta';
export { GD };

export const GSIZE = GD.size;   // side of the square world in metres
const HALF = GSIZE / 2, CELL = 16, NV = GSIZE / CELL + 1, LCN = GSIZE / 8, LCC = 8;
const bytes = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };

// ---- heights (the terrain grid of the engine, 16 m) and land cover (cells of 8 m) ----
// The stored heights exaggerate the real relief 2.4 times, which makes hillsides steeper than a 16 m ground grid can carry a street on.
// Above the shoreline the relief is halved here (shores and lake beds keep their shape).
// (Since the heights come from Lantmäteriet's laser terrain model, tools/gnesta_dtm.py, they are stored at real scale, ex 1:
// then nothing is scaled. The rule keeps older data, ex 2.4, at about 1.2 times the real relief.)
const RK = Math.min(1, 1.2 / (GD.ex || 2.4));
export const relief = h => h > 2 ? 2 + (h - 2) * RK : h;
export const GH = new Float32Array(NV * NV), LC = new Uint8Array(LCN * LCN);
// Two airfields, both the island's airport moved onto open farmland: the one in the map data lies towards Mölnbo, the other was added east of Gnesta.
export const AIRS = [{ ...GD.air, y: relief(GD.air.y), name: 'Mölnbo flygplats' }, { x0: -1584, x1: -724, z0: -2416, z1: -2036, y: 0, name: 'Gnesta flygplats', added: true }], AIR = AIRS[0];
export const inAirs = (x, z, m = 0) => { for (const R of AIRS) if (x > R.x0 - m && x < R.x1 + m && z > R.z0 - m && z < R.z1 + m) return R; return null; };
const inNew = (x, z, m = 0) => { const R = inAirs(x, z, m); return R && R.added ? R : null; };   // what the map data still has standing on the added airfield is cleared when it is read
if (GN) {
  const hb = bytes(GD.H), dv = new DataView(hb.buffer); for (let i = 0; i < NV * NV; i++) GH[i] = relief(dv.getInt16(i * 2, true) / 10);
  const rb = bytes(GD.LC); let o = 0; for (let i = 0; i < rb.length; i += 2) { LC.fill(rb[i], o, o + rb[i + 1]); o += rb[i + 1]; }
  for (const R of AIRS) if (R.added) {   // level = the median height of the field; the land around it becomes open grass
    const hs = []; for (let z = R.z0; z <= R.z1; z += CELL) for (let x = R.x0; x <= R.x1; x += CELL) hs.push(GH[Math.round((z + HALF) / CELL) * NV + Math.round((x + HALF) / CELL)]); hs.sort((a, b) => a - b); R.y = Math.round(hs[hs.length >> 1] * 10) / 10;
    for (let j = Math.floor((R.z0 - 40 + HALF) / LCC); j <= Math.floor((R.z1 + 40 + HALF) / LCC); j++) for (let i = Math.floor((R.x0 - 40 + HALF) / LCC); i <= Math.floor((R.x1 + 40 + HALF) / LCC); i++) if (LC[j * LCN + i] !== 3) LC[j * LCN + i] = 0;
  }
}
export function gnH(x, z) {
  let gx = (x + HALF) / CELL, gz = (z + HALF) / CELL; gx = gx < 0 ? 0 : gx > NV - 1.001 ? NV - 1.001 : gx; gz = gz < 0 ? 0 : gz > NV - 1.001 ? NV - 1.001 : gz;
  const ix = gx | 0, iz = gz | 0, fx = gx - ix, fz = gz - iz, k = iz * NV + ix;
  return (GH[k] * (1 - fx) + GH[k + 1] * fx) * (1 - fz) + (GH[k + NV] * (1 - fx) + GH[k + NV + 1] * fx) * fz;
}
// 0 open grass · 1 forest · 2 farmland · 3 water · 4 gardens · 5 yards · 6 wetland · 7 lawn / park · 8 sand
export const LAND = { open: 0, forest: 1, farm: 2, water: 3, garden: 4, yard: 5, wet: 6, lawn: 7, sand: 8 };
export const gnTown = (x, z) => { const l = lcAt(x, z); return l === 4 || l === 5 || l === 7; };
// The land goes on beyond the playable square: from the height at the edge it settles into rolling forest hills (lakes at the edge close again).
export function skirtH(x, z, edgeH) {
  const m = Math.max(Math.abs(x), Math.abs(z)), k = m > HALF ? HALF / m : 1, ex = x * k, ez = z * k, d = Math.hypot(x - ex, z - ez);
  const e = edgeH !== undefined ? edgeH : gnH(ex, ez), t = Math.min(1, d / 650), s = t * t * (3 - 2 * t);
  const far = 14 + 30 * (0.5 + 0.5 * Math.sin(x / 700 + 1.3) * Math.cos(z / 560 + 0.4)) + 9 * Math.sin((x + z) / 310);
  return e + (far - e) * s;
}
export function lcAt(x, z) { const i = ((x + HALF) / LCC) | 0, j = ((z + HALF) / LCC) | 0; return i < 0 || j < 0 || i >= LCN || j >= LCN ? 0 : LC[j * LCN + i]; }

// ---- ground colour per terrain vertex ----
const hash = (a, b) => { let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const FIELD = [[0.66, 0.58, 0.24], [0.36, 0.54, 0.17], [0.74, 0.68, 0.14], [0.44, 0.33, 0.21], [0.42, 0.56, 0.2], [0.6, 0.6, 0.26]];
const BASE = [[0.3, 0.48, 0.16], [0.12, 0.26, 0.09], null, [0.3, 0.33, 0.27], [0.27, 0.47, 0.15], [0.44, 0.43, 0.4], [0.33, 0.39, 0.17], [0.25, 0.53, 0.16], [0.86, 0.79, 0.57]];
export function gnColor(x, z, h, slope, n1, c) {
  const k = lcAt(x, z); let b = BASE[k];
  if (k === 2) {   // a patchwork of fields: strips running in slightly different directions
    const u = x * 0.94 + z * 0.34, v = z * 0.94 - x * 0.34; b = FIELD[(hash(Math.floor(u / 210), Math.floor(v / 130)) * FIELD.length) | 0];
  }
  c[0] = b[0]; c[1] = b[1]; c[2] = b[2];
  const mix = (r, g, bl, t) => { if (t <= 0) return; if (t > 1) t = 1; c[0] += (r - c[0]) * t; c[1] += (g - c[1]) * t; c[2] += (bl - c[2]) * t; };
  if (k === 0 || k === 4 || k === 7) mix(0.4, 0.5, 0.18, (n1 - 0.5) * 1.6);          // drier patches in the grass
  if (k === 1) mix(0.17, 0.31, 0.1, (n1 - 0.45) * 2.2);                                // lighter glades
  mix(0.5, 0.48, 0.44, (slope - 0.38) * 2.6);                                          // bare rock on steep ground
  if (k !== 8) mix(0.55, 0.53, 0.36, (1.0 - h) * 1.1);                                 // reeds and gravel at the water's edge
  mix(0.2, 0.27, 0.24, -h * 0.5);                                                      // lake bed
}

// ---- roads ----
// kind: 0 main road (primary / secondary) · 1 through street (tertiary) · 2 street · 3 service road · 4 dirt track
export const ROADK = [
  { width: 10, mat: 'road', traffic: true, F: 13, R: 42 },
  { width: 8.6, mat: 'road', traffic: true, F: 12, R: 38 },
  { width: 7, mat: 'asphalt', traffic: true, F: 10, R: 32 },
  { width: 4.4, mat: 'asphalt', traffic: false, F: 8, R: 24 },
  { width: 3.6, mat: 'dirt', traffic: false, dirt: true, F: 7, R: 22 },
];
const pts = a => { const o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i] / 10, a[i + 1] / 10]); return o; };
export const junctions = GN ? pts(GD.junc) : [];
export function gnRoads() {
  const out = [], mk = (kind, jA, jB, name, P) => out.push({ pts: P, closed: false, kind, jA, jB, name });
  for (const [kind, jA, jB, name, a] of GD.roads) {
    let P = pts(a); if (clear(P)) { mk(kind, jA, jB, name, P); continue; }
    P = dense(P);
    let cur = [], i0 = 0; const flush = i1 => { if (cur.length > 1) mk(kind, i0 === 0 ? jA : -1, i1 === P.length - 1 ? jB : -1, name, cur); cur = []; };   // roads stop at the fence of the added airfield
    P.forEach((p, i) => { if (inNew(p[0], p[1], 30)) flush(i - 1); else { if (!cur.length) i0 = i; cur.push(p); } }); flush(P.length - 1);
  }
  for (const R of AIRS) if (R.added) {   // its access road: from the gate in the fence straight out, then to the nearest street on that side
    const gate = [R.x0 + 400, R.z0 - 60]; let bd = Infinity, br = null, bi = 0;
    for (const r of out) if (r.kind <= 2) r.pts.forEach((p, i) => { const d = Math.hypot(p[0] - gate[0], p[1] - gate[1]); if (d < bd && p[1] < R.z0 - 40) { bd = d; br = r; bi = i; } });
    if (!br) continue; const p = br.pts[bi]; let j = junctions.length;
    if (bi > 0 && bi < br.pts.length - 1) { junctions.push(p); mk(br.kind, j, br.jB, br.name, br.pts.slice(bi)); br.pts = br.pts.slice(0, bi + 1); br.jB = j; }
    else if (bi === 0) { if (br.jA < 0) { junctions.push(p); br.jA = j; } else j = br.jA; } else if (br.jB < 0) { junctions.push(p); br.jB = j; } else j = br.jB;
    const n = Math.max(2, Math.round(bd / 60)), P = []; for (let k = 0; k <= n; k++) P.push([p[0] + (gate[0] - p[0]) * k / n, p[1] + (gate[1] - p[1]) * k / n]); P.push([gate[0], R.z0 - 30], [gate[0], R.z0 - 2]); mk(1, j, -1, 'Flygfältsvägen', P);
  }
  for (const r of out) { const K = ROADK[r.kind]; Object.assign(r, { width: K.width, dirt: !!K.dirt, traffic: K.traffic && (r.kind < 2 || (r.jA >= 0 && r.jB >= 0)), mat: K.mat, F: K.F, R: K.R }); }
  return out;
}
const dense = P => { const o = []; for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 15)); for (let k = 0; k < n; k++) o.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } o.push(P[P.length - 1]); return o; };
const clear = P => !dense(P).some(p => inNew(p[0], p[1], 30));
export const gnPaths = () => GD.paths.map(pts).filter(clear), gnRails = () => GD.rails.map(pts), gnPiers = () => GD.piers.map(pts), gnParking = () => GD.park.map(pts).filter(clear);
export const gnBuildingOff = (x, z) => !!inNew(x, z, 45);
