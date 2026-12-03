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
export const GH = new Float32Array(NV * NV), LC = new Uint8Array(LCN * LCN);
if (GN) {
  const hb = bytes(GD.H), dv = new DataView(hb.buffer); for (let i = 0; i < NV * NV; i++) GH[i] = dv.getInt16(i * 2, true) / 10;
  const rb = bytes(GD.LC); let o = 0; for (let i = 0; i < rb.length; i += 2) { LC.fill(rb[i], o, o + rb[i + 1]); o += rb[i + 1]; }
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
  return GD.roads.map(([kind, jA, jB, name, a]) => { const K = ROADK[kind]; return { pts: pts(a), closed: false, width: K.width, dirt: !!K.dirt, traffic: K.traffic && (kind < 2 || (jA >= 0 && jB >= 0)), kind, mat: K.mat, F: K.F, R: K.R, jA, jB, name }; });
}
export const gnPaths = () => GD.paths.map(pts), gnRails = () => GD.rails.map(pts), gnPiers = () => GD.piers.map(pts), gnParking = () => GD.park.map(pts);
export const AIR = GD.air;
