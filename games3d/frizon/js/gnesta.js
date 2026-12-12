// The Gnesta world, part 2: everything that stands on the terrain. Real house footprints (OpenStreetMap) become Swedish
// houses with solid colliders, plus the railway, footpaths, car parks, jetties with boats, football pitches, trees - and
// the game's own places (shops, robberies, dealers, police stations, start and hospital spots) moved to real Gnesta addresses.
// Heights, roads and the traffic graph are made by js/terrain.js from js/gnesta_map.js; nothing here touches vehicles or physics.
import { THREE, Geo, canvasTex, mulberry, TAU, clamp } from './util.js';
import { G } from './state.js';
import { GD, lcAt, LAND, gnPaths, gnRails, gnPiers, gnParking, gnBuildingOff, skirtH } from './gnesta_map.js';
import { getH, mask, MS, MCELL, HALF, SIZE, MAPPX, roads, nodes, AIRPORT, AIRPORTS, inAirport, inRect, mats, ribbon, rails, layStrip, solidTri } from './terrain.js';
import { addOBox, addCircle } from './collide.js';
import { nightMats } from './env.js';
import { Kit } from './places_build.js';
import { walkPoints } from './world.js';
import { GF, FLOOR, STYLE, frames, P as FP } from './facade.js';

// filled while the world is built; js/economy.js and js/police.js use them as their place lists in this world
export const GN_PLACES = [], GN_STATIONS = [];
// lots that other modules build on (js/brandstation.js fills it while it loads): { x, z, hl, hw, ang } as in markRect. The map's
// houses whose middle stands on one are left out, and nothing else is put there
export const GN_CLEAR = [];
const rnd = mulberry(59048);
const pick = a => a[(rnd() * a.length) | 0];
const sh = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

// ---------------------------------------------------------------- data
const B = GD.bld.map(a => {
  const parts = []; for (let i = 2; i < a.length; i += 5) parts.push({ x: a[i] / 10, z: a[i + 1] / 10, hl: a[i + 2] / 10, hw: a[i + 3] / 10, ang: a[i + 4] / 1800 * Math.PI });
  return { ty: a[0], lev: a[1], parts, x: parts[0].x, z: parts[0].z, off: gnBuildingOff(parts[0].x, parts[0].z) };
});
const label = (re, kind) => { const l = GD.labels.find(l => re.test(l[0]) && (!kind || l[1] === kind)); return l ? [l[2], l[3]] : null; };
const labelKind = kind => GD.labels.filter(l => l[1] === kind).map(l => [l[2], l[3]]);

// occupancy on the 4 m surface grid: 1 = something stands here (house, lot, track, pitch)
const occ = new Uint8Array(MS * MS);
const cell = v => ((v + HALF) / MCELL) | 0;
const occAt = (x, z) => { const i = cell(x), j = cell(z); return i < 0 || j < 0 || i >= MS || j >= MS ? 1 : occ[j * MS + i]; };
function markRect(x, z, hl, hw, ang, m = 0, grid = occ, val = 1) {
  const cs = Math.cos(ang), sn = Math.sin(ang), R = Math.hypot(hl, hw) + m;
  for (let j = Math.max(0, cell(z - R)); j <= Math.min(MS - 1, cell(z + R)); j++) for (let i = Math.max(0, cell(x - R)); i <= Math.min(MS - 1, cell(x + R)); i++) {
    const dx = (i + 0.5) * MCELL - HALF - x, dz = (j + 0.5) * MCELL - HALF - z; if (Math.abs(dx * cs + dz * sn) < hl + m && Math.abs(dz * cs - dx * sn) < hw + m) grid[j * MS + i] = val;
  }
}
const surf = (x, z) => { const i = cell(x), j = cell(z); return i < 0 || j < 0 || i >= MS || j >= MS ? 1 : mask[j * MS + i]; };
const onRoad = (x, z, r = 3) => { for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) { const s = surf(x + dx, z + dz); if (s === 1 || s === 2) return true; } return false; };

// road nodes in a coarse grid (nearest street lookups)
let ngrid = null;
function nearNode(x, z, maxR = 120, ok = n => roads[n.road].kind <= 2) {
  if (!ngrid) { ngrid = new Map(); for (const n of nodes) { const k = Math.floor(n.x / 64) * 4096 + Math.floor(n.z / 64); let a = ngrid.get(k); if (!a) ngrid.set(k, a = []); a.push(n); } }
  let best = null, bd = maxR * maxR; const R = Math.ceil(maxR / 64);
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const a = ngrid.get((Math.floor(x / 64) + i) * 4096 + Math.floor(z / 64) + j); if (a) for (const n of a) { if (!ok(n)) continue; const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n; } } }
  return best;
}

// built-up ground: at least three houses within about a block (land-use polygons miss many streets)
const DN = SIZE / 64, dens = new Uint8Array(DN * DN); for (const b of B) { const i = ((b.x + HALF) / 64) | 0, j = ((b.z + HALF) / 64) | 0; if (i >= 0 && j >= 0 && i < DN && j < DN && dens[j * DN + i] < 250) dens[j * DN + i]++; }
const townAt = (x, z) => { const i = ((x + HALF) / 64) | 0, j = ((z + HALF) / 64) | 0; let n = 0; for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) if (a >= 0 && b >= 0 && a < DN && b < DN) n += dens[b * DN + a]; return n >= 4; };
// OpenStreetMap calls most houses in Gnesta just "house" or "yes": a footprint over 230 m² in town is no villa but a block of
// flats (the 1940s-60s lamellhus round the centre), so it gets storeys and balconies instead of a pitched-roof villa
for (const b of B) { const p = b.parts[0]; if (b.ty === 0 && p.hl * p.hw * 4 > 230 && townAt(b.x, b.z)) b.ty = 1; }
// is (x, z) clear of every road other than road ri, by at least m metres from its edge?
const offRoads = (x, z, ri, m = 1) => { const n = nearNode(x, z, 14, n => n.road !== ri && roads[n.road].kind <= 3); return !n || Math.hypot(n.x - x, n.z - z) > roads[n.road].width / 2 + m; };
// ---------------------------------------------------------------- meshes in 512 m tiles (hidden beyond the draw distance)
const TILE = 512, tiles = new Map(), M = {};
function kitAt(x, z) { const k = Math.floor(x / TILE) + '|' + Math.floor(z / TILE); let t = tiles.get(k); if (!t) tiles.set(k, t = { kit: new Kit(), cx: (Math.floor(x / TILE) + 0.5) * TILE, cz: (Math.floor(z / TILE) + 0.5) * TILE, meshes: [] }); return t.kit; }
function materials() {
  M.flat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, side: THREE.DoubleSide });
  M.lit = new THREE.MeshStandardMaterial({ color: 0x23272c, emissive: 0xffc878, emissiveIntensity: 0, roughness: 0.3, side: THREE.DoubleSide }); nightMats.push({ m: M.lit, k: 1.7 });
  M.glass = new THREE.MeshStandardMaterial({ color: 0x1b2835, roughness: 0.15, metalness: 0.6, side: THREE.DoubleSide });
  M.glow = new THREE.MeshStandardMaterial({ color: 0x555555, emissive: 0xfff0c0, emissiveIntensity: 0, side: THREE.DoubleSide }); nightMats.push({ m: M.glow, k: 5, min: 0.05 });
  M.drape = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  M.line = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const R = mulberry(77);
  M.path = new THREE.MeshStandardMaterial({ roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, map: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#b3a892'; g.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { g.fillStyle = ['rgba(70,62,50,0.28)', 'rgba(238,230,214,0.3)', 'rgba(130,118,98,0.3)'][i % 3]; g.fillRect(R() * w, R() * h, 2, 2); } g.fillStyle = 'rgba(90,110,60,0.35)'; g.fillRect(0, 0, 5, h); g.fillRect(w - 5, 0, 5, h); }) });
  M.rail = new THREE.MeshStandardMaterial({ roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5, map: canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#77726a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { g.fillStyle = i % 2 ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.13)'; g.fillRect(R() * w, R() * h, 2, 2); }
    g.fillStyle = '#4a3828'; for (let i = 0; i < 4; i++) g.fillRect(16, i * 32 + 8, 96, 13);
    g.fillStyle = '#c3c6ca'; g.fillRect(38, 0, 5, h); g.fillRect(85, 0, 5, h); g.fillStyle = '#4c4f53'; g.fillRect(43, 0, 2, h); g.fillRect(90, 0, 2, h);
  }, { aniso: 8 }) });
}
function finishTiles(scene) {
  for (const t of tiles.values()) {
    const add = (g, m, sh2) => { if (!g.p.length) return; const me = new THREE.Mesh(g.build(), m); me.castShadow = sh2; me.receiveShadow = sh2; me.matrixAutoUpdate = false; scene.add(me); t.meshes.push(me); };
    add(t.kit.g, M.flat, true); add(t.kit.lit, M.lit, false); add(t.kit.dark, M.glass, false); add(t.kit.glow, M.glow, false);
  }
}
let visT = 0, town = null;
const TOWNS = [];
export function updateGnesta(dt) {
  visT -= dt; if (visT > 0 || !G.camera) return; visT = 0.5;
  const pl = G.player; if (pl && !pl.dead) for (const t of TOWNS) if (t !== town && Math.hypot(pl.pos.x - t.x, pl.pos.z - t.z) < t.r) { if (town && G.hud) G.hud.msg(t.name + ' – här vaknar du om du dör'); town = t; G.respawnSpot = t.spot; G.respawnMsg = t.msg; }
  const cam = G.camera.position, far = (G.Q ? G.Q.far : 2300) + TILE * 0.75;
  for (const t of tiles.values()) { const vis = Math.hypot(t.cx - cam.x, t.cz - cam.z) < far; for (const m of t.meshes) m.visible = vis; }
}

// ---------------------------------------------------------------- houses
const FALU = [0.56, 0.14, 0.1], WHITE = [0.92, 0.92, 0.88], TILE_R = [0.55, 0.23, 0.16], BLACK = [0.15, 0.15, 0.16], SLATE = [0.33, 0.35, 0.38], PLINTH = [0.5, 0.5, 0.48];
const HOUSE = [FALU, FALU, FALU, FALU, [0.87, 0.73, 0.36], [0.87, 0.73, 0.36], WHITE, WHITE, WHITE, [0.9, 0.84, 0.68], [0.56, 0.65, 0.72], [0.5, 0.6, 0.47], [0.3, 0.31, 0.34], [0.72, 0.42, 0.3]];
const STUCCO = [[0.91, 0.85, 0.68], [0.9, 0.8, 0.52], [0.84, 0.84, 0.82], [0.86, 0.7, 0.6], WHITE, [0.74, 0.8, 0.78]];
const SHEET = [[0.72, 0.73, 0.74], [0.76, 0.7, 0.6], [0.45, 0.55, 0.65], [0.86, 0.86, 0.84], [0.5, 0.56, 0.5]];
const BAND = [[0.75, 0.15, 0.12], [0.1, 0.45, 0.25], [0.12, 0.3, 0.6], [0.9, 0.5, 0.1], [0.2, 0.2, 0.22]];
const BRICK = [[0.56, 0.3, 0.22], [0.8, 0.68, 0.44], [0.62, 0.36, 0.26]];
function styleOf(b) {
  const r = rnd, ty = b.ty, a = b.parts[0], area = a.hl * a.hw * 4, sx = a.hw * 2;
  if (ty === 0) { const wall = pick(HOUSE), fl = b.lev > 1 ? 2 : b.lev === 1 ? 1 : area > 125 && r() < 0.4 ? 2 : r() < 0.18 ? 2 : 1; return { wall, roof: wall === FALU ? pick([TILE_R, BLACK, BLACK]) : pick([TILE_R, TILE_R, BLACK, SLATE]), floors: fl, fh: 2.75, wallH: fl === 1 ? 3.05 : 5.6, roofH: clamp(sx * (fl === 1 ? 0.44 : 0.36), 1.5, 3.6), trim: wall === WHITE ? [0.3, 0.32, 0.35] : WHITE, win: 0.55, chimney: r() < 0.7, door: true, gap: 3.0 }; }
  if (ty === 1) { const fl = b.lev || 2 + ((r() * 3) | 0); return { wall: pick(STUCCO), roof: pick([TILE_R, BLACK, SLATE]), floors: fl, fh: 2.9, wallH: fl * 2.9 + 0.5, roofH: clamp(sx * 0.16, 1.0, 2.2), win: 0.5, door: true, gap: 3.3, balcony: r() < 0.7 }; }
  if (ty === 2) { const wall = pick([FALU, FALU, WHITE, [0.5, 0.5, 0.5], [0.87, 0.73, 0.36], [0.35, 0.3, 0.26]]); return { wall, roof: pick([BLACK, BLACK, TILE_R]), floors: 0, wallH: 2.45, roofH: clamp(sx * 0.22, 0.4, 1.2), trim: wall === FALU ? WHITE : null, garage: sx > 3.2 && r() < 0.6 }; }
  if (ty === 3) return { wall: pick([FALU, FALU, [0.5, 0.36, 0.24]]), roof: pick([BLACK, [0.42, 0.42, 0.44], TILE_R]), floors: 0, wallH: 4.2, roofH: clamp(sx * 0.38, 2, 5), trim: WHITE, barn: true };
  if (ty === 4) return { wall: pick(SHEET), roof: [0.4, 0.41, 0.43], floors: 1, fh: 3, wallH: area > 900 ? 8 : 6, roofH: 0, band: pick([[0.3, 0.32, 0.36], [0.2, 0.3, 0.5], [0.6, 0.15, 0.12]]), strip: true, gap: 4.5 };
  if (ty === 5) return { wall: pick([[0.86, 0.86, 0.84], [0.8, 0.76, 0.68], [0.7, 0.71, 0.72]]), roof: [0.36, 0.37, 0.4], floors: 1, fh: 3, wallH: 5, roofH: 0, band: pick(BAND), shop: true, gap: 4 };
  if (ty === 6) { const fl = b.lev || 2; return { wall: pick(BRICK), roof: pick([BLACK, TILE_R]), floors: fl, fh: 3.3, wallH: fl * 3.3 + 0.4, roofH: clamp(sx * 0.2, 1.2, 3), win: 0.35, door: true, gap: 3.4, trim: WHITE }; }
  return { church: true, wall: [0.94, 0.93, 0.9], roof: [0.44, 0.5, 0.47], floors: 0, wallH: 8, roofH: clamp(sx * 0.6, 4, 8) };   // white render, grey-green sheet roof (as Frustuna kyrka)
}
function part(b, p, S, main) {
  const yaw = Math.PI / 2 - p.ang, sx = p.hw * 2, sz = p.hl * 2, k = kitAt(p.x, p.z), F0 = k.frame(p.x, 0, p.z, yaw);
  let y = getH(p.x, p.z), lo = y; for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = F0(a * p.hw, 0, c * p.hl), h = getH(q[0], q[2]); if (h > y) y = h; if (h < lo) lo = h; }
  y += 0.1; const wallH = main ? S.wallH : Math.max(2.4, S.wallH - (S.floors > 1 ? S.fh : 0.5)), roofH = S.roofH ? clamp(S.roofH * (main ? 1 : sx / (b.parts[0].hw * 2)), 0.4, S.roofH) : 0, by = y + 0.3;
  k.box(p.x, lo - 0.8, p.z, sx + 0.16, y - lo + 1.1, sz + 0.16, PLINTH, yaw);
  k.box(p.x, by, p.z, sx, wallH, sz, S.wall, yaw, S.roof);
  const F = k.frame(p.x, by, p.z, yaw), ty = by + wallH;
  if (roofH && S.hip) hip(k, p.x, ty, p.z, sx, sz, roofH, S.roof, yaw, 0.6);
  else if (roofH && S.gambrel) gambrel(k, p.x, ty, p.z, sx, sz, roofH, S.roof, yaw, S.wall);
  else if (roofH) k.gable(p.x, ty, p.z, sx, sz, roofH, S.roof, yaw, S.wall, S.barn || S.church ? 0.35 : 0.55);
  else { k.box(p.x, ty - 0.55, p.z, sx + 0.3, 0.75, sz + 0.3, S.band || sh(S.wall, 0.7), yaw, S.roof); }
  if (S.trim && sx > 3 && !S.barn) for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = F(a * (p.hw - 0.02), 0, c * (p.hl - 0.02)); k.box(q[0], by, q[2], 0.2, wallH, 0.2, S.trim, yaw); }
  // which long wall faces the street?
  const n = nearNode(p.x, p.z, 90), ax = Math.cos(yaw), az = -Math.sin(yaw), side = n && (n.x - p.x) * ax + (n.z - p.z) * az < 0 ? 3 : 2;
  if (S.floors > 0 && !S.strip && !S.shop) {
    const gap = S.gap, nz = Math.max(1, Math.floor((sz - 1.5) / gap)), di = nz >> 1, door = S.door && main;
    k.windows(p.x, by, p.z, sx, sz, yaw, S.floors, { fh: S.fh, gap, lit: S.win, w: 1.15, h: 1.35, y0: 1.0, skip: (dir, f, i) => door && dir === side && f === 0 && i === di });
    if (S.trim && S.floors <= 2) for (let dir = 0; dir < 4; dir++) { const len = dir < 2 ? sx : sz, d = (dir < 2 ? sz : sx) / 2, nn = Math.max(1, Math.floor((len - 1.5) / gap)); for (let f = 0; f < S.floors; f++) for (let i = 0; i < nn; i++) { if (door && dir === side && f === 0 && i === di) continue; k.pane(F, dir, d - 0.03, (i - (nn - 1) / 2) * gap, 0.9 + f * S.fh, 1.4, 1.55, S.trim); } }
    if (door) {
      const u = (di - (nz - 1) / 2) * gap;
      k.pane(F, side, p.hw - 0.03, u, 0, 1.3, 2.25, S.trim || sh(S.wall, 0.7)); k.pane(F, side, p.hw, u, 0, 1.0, 2.1, pick([[0.2, 0.3, 0.25], [0.35, 0.2, 0.14], [0.16, 0.22, 0.36], [0.5, 0.12, 0.1], [0.85, 0.85, 0.8]]));
      const q = side === 2 ? F(p.hw + 0.7, -0.3, -u) : F(-p.hw - 0.7, -0.3, u); k.box(q[0], q[1] - 0.6, q[2], 1.4, 0.85, 1.8, [0.6, 0.6, 0.58], yaw);
    }
    if (S.balcony && sz > 9) for (let f = 1; f < S.floors; f++) for (let i = 0; i < nz; i += 2) { const u = (i - (nz - 1) / 2) * gap, q = side === 2 ? F(-p.hw - 0.6, f * S.fh + 0.75, u) : F(p.hw + 0.6, f * S.fh + 0.75, u); k.box(q[0], q[1], q[2], 1.2, 1.0, 2.6, sh(S.wall, 0.78), yaw); }
    if (S.veranda && main) {   // a glazed veranda on the long wall towards the street: white frame, glass, a low roof
      const vs = side === 2 ? 1 : -1, u = sz * 0.22, q = F(vs * (p.hw + 1.1), 0, u), VL = Math.min(4.4, sz * 0.45);
      k.box(q[0], by, q[2], 2.2, 0.5, VL, WHITE, yaw); const g = F(vs * (p.hw + 1.1), 0.5, u); k.box(g[0], g[1], g[2], 2.0, 1.9, VL - 0.2, [0.2, 0.27, 0.33], yaw, null, k.dark);
      const r = F(vs * (p.hw + 1.1), 2.4, u); k.box(r[0], r[1], r[2], 2.5, 0.18, VL + 0.3, WHITE, yaw, S.roof); addOBox(q[0], q[2], VL / 2, 1.1, p.ang, by + 2.6);
    }
    if (S.chimney && main && roofH) { const q = F(sx * 0.14, wallH + roofH * 0.45, sz * 0.18); k.box(q[0], q[1], q[2], 0.65, roofH * 0.75 + 0.5, 0.65, [0.5, 0.3, 0.25], yaw); }
  } else if (S.strip) {
    k.windows(p.x, by, p.z, sx, sz, yaw, 1, { fh: 3, gap: S.gap, lit: 0.25, w: 2.6, h: 0.9, y0: wallH - 2.2 });
    if (main && sz > 8) for (const u of sz > 22 ? [-sz * 0.25, sz * 0.25] : [0]) k.pane(F, side, p.hw, u, 0, 4, 4.2, [0.3, 0.32, 0.35]);
  } else if (S.shop) {
    k.windows(p.x, by, p.z, sx, sz, yaw, 1, { fh: 3, gap: S.gap, lit: 0.6, w: 3.1, h: 2.3, y0: 0.5, sides: main ? [side] : [side] });
    if (main) k.pane(F, side, p.hw + 0.02, 0, 0, 2.2, 2.5, [0.12, 0.14, 0.17]);
  } else if (S.garage) { k.pane(F, side, p.hw, 0, 0, Math.min(2.6, sz - 1), 2.05, S.wall === WHITE ? [0.35, 0.37, 0.4] : WHITE); }
  else if (S.barn && main) { k.pane(F, side, p.hw, 0, 0, 3.2, 3.2, [0.25, 0.08, 0.06]); k.pane(F, side, p.hw - 0.03, 0, 0, 3.6, 3.4, WHITE); }
  if (S.church && main) {   // nave with tall windows, west tower with a spire
    for (const dir of [2, 3]) for (let u = -p.hl + 3; u < p.hl - 2; u += 3.6) k.pane(F, dir, p.hw, u, 2, 1.0, 4, 'dark');
    const t = F(0, 0, -p.hl + 2.5), tw = Math.min(sx * 0.7, 7), th = wallH + roofH + 6;
    k.box(t[0], by, t[2], tw, th, tw, S.wall, yaw); k.box(t[0], by + th, t[2], tw + 0.3, 0.4, tw + 0.3, sh(S.wall, 0.8), yaw);
    // a copper spire gone green, a lantern stage under it and a small pinnacle on each corner of the tower
    k.cyl(t[0], by + th + 0.4, t[2], tw * 0.42, tw * 0.36, 2.2, COPPER, 8, false); k.cyl(t[0], by + th + 2.6, t[2], tw * 0.4, 0, Math.max(9, tw * 1.9), COPPER, 8, false);
    { const TF = k.frame(t[0], by + th + 0.4, t[2], yaw); for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = TF(a * (tw / 2 - 0.3), 0, c * (tw / 2 - 0.3)); k.cyl(q[0], q[1], q[2], 0.35, 0, 2.6, COPPER, 6, false); } }
    k.cyl(t[0], by + th + 2.6 + Math.max(9, tw * 1.9), t[2], 0.05, 0.05, 1.4, [0.75, 0.62, 0.3], 4);
    for (let dir = 0; dir < 4; dir++) k.pane(k.frame(t[0], by, t[2], yaw), dir, tw / 2, 0, th - 3.2, 0.9, 1.8, 'dark');
    addOBox(t[0], t[2], tw / 2, tw / 2, p.ang, by + th + 2.6 + Math.max(9, tw * 1.9));
  }
  addOBox(p.x, p.z, p.hl, p.hw, p.ang, ty + roofH * 0.7, !roofH);
  markRect(p.x, p.z, p.hl, p.hw, p.ang, 1.2);
  return { yaw, side, y };
}
// ---------------------------------------------------------------- landmarks
// A few real buildings that people know, modelled after how they look from the street instead of the generic house: they
// stand on their own OpenStreetMap footprint (found by position) and no shop of the game may take their place.
const BRK = [0.6, 0.27, 0.19], BRK_D = [0.47, 0.2, 0.15], SKIFFER = [0.3, 0.31, 0.34], DOORG = [0.13, 0.33, 0.24], COPPER = [0.38, 0.6, 0.5];
// hip roof: ridge along local Z, eaves at ly = 0
function hip(k, x, y, z, sx, sz, h, col, yaw, oh = 0.45) {
  const F = k.frame(x, y, z, yaw), hx = sx / 2 + oh, hz = sz / 2 + oh, r = Math.max(0, hz - hx), e = -oh * h / (sx / 2);
  k.g.quad(F(hx, e, hz), F(hx, e, -hz), F(0, h, -r), F(0, h, r), null, col);
  k.g.quad(F(-hx, e, -hz), F(-hx, e, hz), F(0, h, r), F(0, h, -r), null, sh(col, 0.82));
  k.g.tri(F(-hx, e, hz), F(hx, e, hz), F(0, h, r), sh(col, 0.9)); k.g.tri(F(hx, e, -hz), F(-hx, e, -hz), F(0, h, -r), sh(col, 0.9));
}
// gambrel roof (brutet tak, the Swedish 1900s-20s farmhouse roof): a steep lower slope and a shallow upper one, ridge along local Z
function gambrel(k, x, y, z, sx, sz, h, col, yaw, wallCol, oh = 0.4) {
  const F = k.frame(x, y, z, yaw), hx = sx / 2, hz = sz / 2 + oh, bx = hx * 0.58, bh = h * 0.68, e = -0.25;
  for (const sd of [1, -1]) {
    const c = sd > 0 ? col : sh(col, 0.82), A = (a, yy, zz) => F(sd * a, yy, zz);
    if (sd > 0) { k.g.quad(A(hx + oh * 0.4, e, hz), A(hx + oh * 0.4, e, -hz), A(bx, bh, -hz), A(bx, bh, hz), null, c); k.g.quad(A(bx, bh, hz), A(bx, bh, -hz), A(0, h, -hz), A(0, h, hz), null, sh(c, 1.06)); }
    else { k.g.quad(A(hx + oh * 0.4, e, -hz), A(hx + oh * 0.4, e, hz), A(bx, bh, hz), A(bx, bh, -hz), null, c); k.g.quad(A(bx, bh, -hz), A(bx, bh, hz), A(0, h, hz), A(0, h, -hz), null, sh(c, 1.06)); }
  }
  if (wallCol) for (const zs of [1, -1]) {   // the gable ends: a five-sided wall with a window up in the roof storey
    const wz = zs * sz / 2, w = sh(wallCol, 0.93), P = (a, yy) => F(a, yy, wz);
    k.g.tri(P(-hx, 0), P(hx, 0), P(bx, bh), w); k.g.tri(P(-hx, 0), P(bx, bh), P(-bx, bh), w); k.g.tri(P(-bx, bh), P(bx, bh), P(0, h), w);
    k.pane(F, zs > 0 ? 0 : 1, sz / 2, 0, bh * 0.35, 1.1, 1.2, rnd() < 0.4 ? 'lit' : 'dark');
  }
}
// ground under a footprint (as part() does): the highest corner, with a plinth down to the lowest
function lmBase(k, p, yaw) {
  const F0 = k.frame(p.x, 0, p.z, yaw); let y = getH(p.x, p.z), lo = y;
  for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = F0(a * p.hw, 0, c * p.hl), h = getH(q[0], q[2]); if (h > y) y = h; if (h < lo) lo = h; }
  k.box(p.x, lo - 0.8, p.z, p.hw * 2 + 0.16, y + 0.4 - lo + 0.8, p.hl * 2 + 0.16, PLINTH, yaw);
  return y + 0.4;
}
const streetSide = (p, yaw) => { const n = nearNode(p.x, p.z, 90), ax = Math.cos(yaw), az = -Math.sin(yaw); return n && (n.x - p.x) * ax + (n.z - p.z) * az < 0 ? 3 : 2; };
// Gnesta station (1880s): red brick, a two-storey middle with a shaped gable and a clock towards the square, lower wings with
// hipped slate roofs on both sides, tall round-headed windows, green double doors up a few steps
function lmStation(b, C) {
  const p = b.parts[0], yaw = Math.PI / 2 - p.ang, k = kitAt(p.x, p.z), sx = p.hw * 2, L = p.hl * 2, by = lmBase(k, p, yaw), side = streetSide(p, yaw), sg = side === 2 ? 1 : -1;
  const F = k.frame(p.x, by, p.z, yaw), mid = Math.min(14, L * 0.36), wing = (L - mid) / 2, wH = 4.7, mH = 7.6;
  // middle block, roof ridge across the building so the gable ends face the square and the tracks
  k.box(p.x, by, p.z, sx, mH, mid, BRK, yaw, SKIFFER);
  k.gable(p.x, by + mH, p.z, mid, sx, 3.6, SKIFFER, yaw + Math.PI / 2, BRK, 0.4);
  // the shaped gable: brick steps up the front, a white clock in the middle
  for (let s = 0; s < 4; s++) { const w = mid * (0.92 - s * 0.2), q = F(sg * (p.hw + 0.25), mH + s * 0.95, 0); k.box(q[0], q[1], q[2], 0.5, 1.0, w, BRK_D, yaw); }
  { const q = F(sg * (p.hw + 0.55), mH + 1.6, 0); k.box(q[0], q[1], q[2], 0.12, 1.15, 1.15, WHITE, yaw); const c = F(sg * (p.hw + 0.63), mH + 2.1, 0); k.box(c[0], c[1], c[2], 0.04, 0.5, 0.08, BLACK, yaw); k.box(c[0], c[1] - 0.05, c[2], 0.04, 0.08, 0.42, BLACK, yaw); }
  // wings
  for (const s of [-1, 1]) { const q = F(0, 0, s * (mid / 2 + wing / 2)); k.box(q[0], by, q[2], sx * 0.94, wH, wing, BRK, yaw, SKIFFER); hip(k, q[0], by + wH, q[2], sx * 0.94, wing, 3.0, SKIFFER, yaw); }
  // windows: tall and round-headed (a light arch stone over a dark pane) on both long walls, three big ones in the middle
  for (const dir of [2, 3]) {
    for (let i = -1; i <= 1; i++) { const u = i * 3.6; k.pane(F, dir, p.hw, u, 1.4, 2.2, 3.4, 'dark'); k.pane(F, dir, p.hw - 0.02, u, 4.7, 2.5, 0.45, [0.82, 0.74, 0.62]); k.pane(F, dir, p.hw, u, 5.4, 1.1, 1.3, rnd() < 0.5 ? 'lit' : 'dark'); }
    for (const s of [-1, 1]) for (let u = mid / 2 + 2.2; u < mid / 2 + wing - 1.2; u += 3.1) { k.pane(F, dir, p.hw * 0.94, s * u, 1.2, 1.3, 2.2, rnd() < 0.35 ? 'lit' : 'dark'); k.pane(F, dir, p.hw * 0.94 - 0.02, s * u, 3.4, 1.5, 0.35, [0.82, 0.74, 0.62]); }
  }
  // the door to the square: green double doors under the middle window, steps in front
  k.pane(F, side, p.hw + 0.02, 0, 0.1, 1.9, 2.7, DOORG); const st = F(sg * (p.hw + 1.1), -0.9, 0); k.box(st[0], st[1], st[2], 2.2, 1.0, 5.5, [0.58, 0.58, 0.56], yaw);
  addOBox(p.x, p.z, mid / 2, p.hw, p.ang, by + mH + 2.5);
  for (const s of [-1, 1]) { const q = F(0, 0, s * (mid / 2 + wing / 2)); addOBox(q[0], q[2], wing / 2, p.hw * 0.94, p.ang, by + wH + 2); }
  markRect(p.x, p.z, p.hl, p.hw, p.ang, 1.2);
  // the station square in front is paved (asphalt and slabs), not a lawn: out to the street, at most 24 m
  let D = 6; while (D < 24 && !onRoad(...(q => [q[0], q[2]])(F(sg * (p.hw + D + 2), 0, 0)), 2)) D += 2;
  const c = F(sg * (p.hw + D / 2), 0, 0); drape(C.gPave, c[0], c[2], p.hl + 4, D / 2, p.ang, null, 0.06, 4);
  b.info = { yaw, side, y: by };
}
// Gnesta kommunhus: a six-storey brick block with a flat roof and even rows of windows ...
function lmTownHall(b) {
  const p = b.parts[0], yaw = Math.PI / 2 - p.ang, k = kitAt(p.x, p.z), sx = p.hw * 2, sz = p.hl * 2, by = lmBase(k, p, yaw), H = 6 * 3.1 + 0.6;
  k.box(p.x, by, p.z, sx, H, sz, BRK, yaw, [0.36, 0.36, 0.37]); k.box(p.x, by + H, p.z, sx + 0.3, 0.6, sz + 0.3, BRK_D, yaw);
  k.windows(p.x, by, p.z, sx, sz, yaw, 6, { fh: 3.1, gap: 2.6, lit: 0.45, w: 1.5, h: 1.45, y0: 1.2 });
  const F = k.frame(p.x, by, p.z, yaw), side = streetSide(p, yaw); k.pane(F, side, p.hw + 0.02, 0, 0, 4.5, 2.8, 'dark');
  addOBox(p.x, p.z, p.hl, p.hw, p.ang, by + H + 0.6, true); markRect(p.x, p.z, p.hl, p.hw, p.ang, 1.2);
  b.info = { yaw, side, y: by };
}
// ... and the long two-storey wing beside it with a square brick tower at the end towards the block
function lmTownWing(b, toward) {
  const p = b.parts[0], yaw = Math.PI / 2 - p.ang, k = kitAt(p.x, p.z), sx = p.hw * 2, sz = p.hl * 2, by = lmBase(k, p, yaw), H = 2 * 3.3 + 0.5;
  k.box(p.x, by, p.z, sx, H, sz, BRK, yaw, [0.36, 0.36, 0.37]); k.box(p.x, by + H, p.z, sx + 0.3, 0.5, sz + 0.3, BRK_D, yaw);
  k.windows(p.x, by, p.z, sx, sz, yaw, 2, { fh: 3.3, gap: 2.4, lit: 0.45, w: 1.6, h: 1.6, y0: 1.1 });
  const F = k.frame(p.x, by, p.z, yaw), ez = (toward[0] - p.x) * Math.sin(yaw) + (toward[1] - p.z) * Math.cos(yaw) > 0 ? 1 : -1, tw = Math.min(7, sx * 0.6), TH = 17;
  const t = F(0, 0, ez * (p.hl - tw / 2 - 0.5)); k.box(t[0], by, t[2], tw, TH, tw, BRK, yaw, [0.36, 0.36, 0.37]); k.box(t[0], by + TH, t[2], tw + 0.4, 0.6, tw + 0.4, BRK_D, yaw);
  const TF = k.frame(t[0], by, t[2], yaw); for (let dir = 0; dir < 4; dir++) for (let f = 0; f < 3; f++) k.pane(TF, dir, tw / 2, 0, 8 + f * 2.8, 0.7, 1.8, 'dark');
  const side = streetSide(p, yaw); k.pane(F, side, p.hw + 0.02, ez * (p.hl - tw - 3), 0, 4, 2.7, 'dark');
  addOBox(p.x, p.z, p.hl, p.hw, p.ang, by + H + 0.5, true); addOBox(t[0], t[2], tw / 2, tw / 2, p.ang, by + TH + 0.6, true); markRect(p.x, p.z, p.hl, p.hw, p.ang, 1.2);
  b.info = { yaw, side, y: by };
}
// Gnesta gamla vattentorn (1910s): a round, slightly tapering tower in pale yellow render, a wider tank storey at the top with
// small windows, a dark dome and a little lantern on it
function lmWaterTower(b) {
  const p = b.parts[0], k = kitAt(p.x, p.z), r = Math.min(p.hl, p.hw) * 0.9, y = getH(p.x, p.z) - 0.6, H = 17, TK = 5.2, PALE = [0.9, 0.83, 0.62], DOME = [0.13, 0.16, 0.22];
  k.cyl(p.x, y - 1, p.z, r + 0.4, r + 0.4, 1.6, [0.55, 0.53, 0.5], 16);                                  // plinth
  k.cyl(p.x, y + 0.6, p.z, r, r * 0.86, H, PALE, 16, false);                                             // shaft
  k.cyl(p.x, y + 0.6 + H, p.z, r * 0.86, r * 1.12, 1.0, sh(PALE, 0.9), 16, false);                       // corbel out to the tank
  k.cyl(p.x, y + 1.6 + H, p.z, r * 1.12, r * 1.12, TK, PALE, 16, false);                                 // tank storey
  k.cyl(p.x, y + 1.6 + H + TK, p.z, r * 1.2, r * 1.2, 0.35, sh(PALE, 0.8), 16);                          // cornice
  k.dome(p.x, y + 1.95 + H + TK, p.z, r * 1.15, DOME, 16, 4);
  const top = y + 1.95 + H + TK + r * 1.15; k.cyl(p.x, top - 0.2, p.z, 0.8, 0.8, 1.3, PALE, 8); k.cyl(p.x, top + 1.1, p.z, 1.0, 0, 1.2, DOME, 8, false);
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, rr = r * 1.12 + 0.03, x = p.x + Math.cos(a) * rr, z = p.z + Math.sin(a) * rr; k.box(x, y + 2.8 + H, z, 0.06, 1.3, 0.8, BLACK, -a); }
  for (const f of [0.35, 0.65]) { const a = 0.6, rr = r * (1 - f * 0.14) + 0.03; k.box(p.x + Math.cos(a) * rr, y + 0.6 + H * f, p.z + Math.sin(a) * rr, 0.06, 1.1, 0.55, BLACK, -a); }
  { const a = 0.6 + Math.PI, rr = r + 0.03; k.box(p.x + Math.cos(a) * rr, y + 0.6, p.z + Math.sin(a) * rr, 0.08, 2.3, 1.2, [0.3, 0.2, 0.14], -a); }
  addCircle(p.x, p.z, r, top + 2); markRect(p.x, p.z, p.hl, p.hw, p.ang, 1.2);
  b.info = { yaw: 0, side: 2, y };
}
// Tingshuset: a rendered two-storey house in pale cream with white trim, a dark roof and a small cross gable over the door
function lmTingshus(b) {
  const S = { wall: [0.92, 0.86, 0.7], roof: [0.29, 0.3, 0.32], floors: 2, fh: 2.9, wallH: 6.2, roofH: 0, trim: WHITE, win: 0.5, chimney: true, door: true, gap: 3.0 };
  let info = null;
  b.parts.forEach((p, i) => { S.roofH = clamp(p.hw * 2 * 0.36, 2, 3.6); const r = part(b, p, S, i === 0); if (i === 0) info = r; });
  const p = b.parts[0], k = kitAt(p.x, p.z), yaw = info.yaw, by = info.y + 0.3, sg = info.side === 2 ? 1 : -1, F = k.frame(p.x, by, p.z, yaw), q = F(sg * (p.hw - 1.2), S.wallH, 0);
  k.box(q[0], q[1], q[2], 2.6, 1.7, 5.4, S.wall, yaw); k.gable(q[0], q[1] + 1.7, q[2], 5.4, 2.6, 1.9, S.roof, yaw + Math.PI / 2, S.wall, 0.35);
  const W = k.frame(q[0], q[1], q[2], yaw); k.pane(W, sg > 0 ? 2 : 3, 1.3, 0, 0.3, 1.1, 1.2, 'dark'); k.pane(W, sg > 0 ? 2 : 3, 1.28, 0, 0.2, 1.4, 1.45, WHITE);
  b.info = info;
}
// The real buildings that get a landmark model: [x, z] of the footprint's middle (as in the map data), builder
const LANDMARKS = [
  [[-3101.8, -989.7], lmStation],
  [[-3441.1, -1008.0], lmTownHall],
  [[-3416.8, -986.3], b => lmTownWing(b, [-3441.1, -1008.0])],
  [[-2787.2, -694.2], lmWaterTower],
  [[-3073.5, -752.2], lmTingshus],
];
for (const [[x, z], fn] of LANDMARKS) { let best = null, bd = 6 * 6; for (const b of B) { const d = (b.x - x) ** 2 + (b.z - z) ** 2; if (d < bd) { bd = d; best = b; } } if (best) { best.lm = fn; for (const q of best.parts) markRect(q.x, q.z, q.hl, q.hw, q.ang, 2); } }   // (their lots are taken before the game's shops look for one)

// Streets done house by house after Street View: [x, z] of the footprint's middle (as in the map data), the look that replaces
// the random one (the random style is still drawn first, so every other house keeps its look)
const BEIGE = [0.8, 0.73, 0.58], TEGEL_B = [0.46, 0.26, 0.18], CONC = [0.42, 0.43, 0.45], PALEG = [0.84, 0.85, 0.85];
const VILLA70 = { wall: BEIGE, roof: TEGEL_B, hip: true, floors: 1, wallH: 2.9, roofH: 1.6, trim: [0.36, 0.26, 0.2], chimney: false };   // 60s-70s one-storey villa: light wood, brown tiled hip roof
const LOOKS = [
  // Alpvägen, Mölnbo: a narrow lane in the trees
  [[2891.7, -1260.4], VILLA70],
  [[2889.4, -1252.9], { wall: BEIGE, roof: TEGEL_B, trim: null, garage: true }],
  [[2883.8, -1276.2], { wall: FALU, roof: CONC, floors: 1, wallH: 3.0, roofH: 2.0, trim: WHITE, veranda: true, chimney: false }],   // nr 21: red, white trim, glazed veranda
  [[2866.8, -1240.4], { ...VILLA70, wall: [0.86, 0.8, 0.62] }],
  [[2908.9, -1240.2], { ...VILLA70, wall: [0.62, 0.56, 0.46] }],
  [[2939.9, -1242.5], { ...VILLA70 }],
  [[3057.2, -1321.1], { wall: FALU, roof: BLACK, floors: 2, wallH: 5.2, roofH: 2.6, trim: WHITE, chimney: true }],   // red 1½-storey among fruit trees
  [[3198.3, -1284.9], { wall: PALEG, roof: SLATE, floors: 3, wallH: 3 * 2.9 + 0.5, roofH: 1.2, balcony: false }],   // the pale three-storey block at the Fjällvägen corner
  [[3214.2, -1361.5], { wall: [0.9, 0.9, 0.88], roof: CONC, floors: 2, wallH: 5.6, roofH: 2.2, trim: [0.4, 0.42, 0.45], chimney: false }],
  // Alpgatan, Gnesta: old wooden houses in orchards along a narrow lane south of Höjdgatan (in the map data the lane is part of Höjdgatan)
  [[-3071.3, -700.6], { wall: [0.9, 0.72, 0.26], roof: [0.55, 0.56, 0.58], gambrel: true, floors: 2, wallH: 5.4, roofH: 3.4, trim: WHITE, chimney: false }],   // nr 2: yellow, gambrel roof
  [[-3087.8, -666.1], { wall: [0.36, 0.14, 0.11], roof: [0.68, 0.29, 0.17], floors: 2, wallH: 5.2, roofH: 2.8, trim: WHITE, chimney: true }],   // nr 5: dark red-brown cottage, red tiles
  [[-3089.4, -642.2], { wall: [0.93, 0.91, 0.84], roof: [0.68, 0.29, 0.17], floors: 2, wallH: 5.2, roofH: 2.6, trim: [0.5, 0.5, 0.5], chimney: true }],   // white house, red tiles
  [[-3045.9, -647.7], { wall: FALU, roof: [0.72, 0.33, 0.2], floors: 2, wallH: 5.2, roofH: 3.0, trim: WHITE, chimney: true }],   // falu red 1½-storey at the corner
  [[-3056.1, -669.6], { wall: WHITE, roof: [0.68, 0.29, 0.17], floors: 1, wallH: 2.8, roofH: 1.8, trim: null, chimney: false }],
  [[-3036.5, -673.1], { wall: [0.3, 0.2, 0.17], roof: BLACK, floors: 1, wallH: 2.9, roofH: 2.0, trim: WHITE, chimney: false }],   // dark brown with a white door
  [[-3092.5, -692.5], { wall: [0.88, 0.75, 0.35], roof: [0.68, 0.29, 0.17], trim: WHITE }],   // little yellow house at the back
];
// Alpgatan's tall hedges along the east side of the lane (gaps for the driveways)
const HEDGES = [[[-3062.5, -648], [-3060.0, -662]], [[-3059.6, -668], [-3056.8, -688]], [[-3056.5, -694], [-3055.8, -704]]];
for (const [[x, z], st] of LOOKS) { let best = null, bd = 4 * 4; for (const b of B) { const d = (b.x - x) ** 2 + (b.z - z) ** 2; if (d < bd) { bd = d; best = b; } } if (best) best.st = st; }

function buildings(C) {
  for (const b of B) {
    if (b.off) continue;
    let S = styleOf(b); let info = null;
    if (b.st) S = { ...S, ...b.st };
    if (b.clear) { b.off = true; continue; }   // (on a GN_CLEAR lot: its style is still drawn, so the shared random stream stays the same)
    if (b.lm) { b.lm(b, C); b.S = S; continue; }
    b.parts.forEach((p, i) => { const r = part(b, p, S, i === 0); if (i === 0) info = r; });
    b.info = info; b.S = S;
  }
  for (const [[ax, az], [bx2, bz2]] of HEDGES) {
    const mx = (ax + bx2) / 2, mz = (az + bz2) / 2, L = Math.hypot(bx2 - ax, bz2 - az), a = Math.atan2(bz2 - az, bx2 - ax), k = kitAt(mx, mz), y = Math.min(getH(ax, az), getH(bx2, bz2)) - 0.3;
    for (let i = 0; i < 3; i++) k.box(mx, y + i * 0.85, mz, 1.3 - i * 0.12, 0.95, L - i * 0.3, sh([0.24, 0.42, 0.19], 0.9 + i * 0.07), Math.PI / 2 - a);
    addOBox(mx, mz, L / 2, 0.65, a, y + 2.7); markRect(mx, mz, L / 2, 0.65, a, 0.3);
  }
  // driveways: a car, sometimes a bike, beside every fifth house or so
  const CARS = ['sedan', 'sedan', 'sedan', 'suv', 'suv', 'pickup', 'van', 'muscle', 'sport', 'motorcycle', 'quad'];
  for (const b of B) {
    if (b.off || b.ty !== 0 || rnd() > 0.1) continue;
    const p = b.parts[0], yaw = b.info.yaw, s = rnd() < 0.5 ? 1 : -1, d = p.hl + 3.4, x = p.x + Math.sin(yaw) * d * s, z = p.z + Math.cos(yaw) * d * s;
    if (occAt(x, z) || onRoad(x, z, 2.5) || lcAt(x, z) === LAND.water || Math.abs(getH(x + 2, z) - getH(x - 2, z)) + Math.abs(getH(x, z + 2) - getH(x, z - 2)) > 0.7) continue;
    markRect(x, z, 2.6, 2.6, 0); const ax = Math.cos(yaw), az = -Math.sin(yaw), f = b.info.side === 2 ? 1 : -1;
    if (rnd() < 0.22) C.spawns.push({ type: 'bicycle', x, z, yaw: Math.atan2(ax * f, az * f) }); else C.spawns.push({ type: pick(CARS), x, z, yaw: Math.atan2(ax * f, az * f) });
  }
}

// ---------------------------------------------------------------- the game's places at Gnesta addresses
const DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0]];   // facade normals in the order of facade.js frames()
function clearBuildings(x0, z0, x1, z1) {
  for (const b of B) if (!b.off && !b.lm) for (const p of b.parts) { const r = Math.min(p.hl, p.hw); if (p.x > x0 - r && p.x < x1 + r && p.z > z0 - r && p.z < z1 + r) { b.off = true; for (const q of b.parts) markRect(q.x, q.z, q.hl, q.hw, q.ang, 1, occ, 0); break; } }
}
// a free, level lot beside a street near (tx, tz): hw = half width along the street, hd = half depth, ap = forecourt depth towards the street
function findLot(tx, tz, hw, hd, ap, maxR = 420) {
  const test = (cx, cz, d) => {
    const [fx, fz] = DIRS[d], lx = -fz, lz = fx; let lo = 1e9, hi = -1e9;
    for (let u = -hw - 2; u <= hw + 2.01; u += 3) for (let v = -hd - 2; v <= hd + ap + 0.01; v += 3) {
      const x = cx + lx * u + fx * v, z = cz + lz * u + fz * v; if (occAt(x, z) || lcAt(x, z) === LAND.water || (v < hd + 1 && onRoad(x, z, 1.5)) || inAirport(x, z, 30)) return false;
      const h = getH(x, z); if (h < lo) lo = h; if (h > hi) hi = h; if (hi - lo > 2 || h < 0.8) return false;
    }
    const n = nearNode(cx + fx * (hd + ap + 3), cz + fz * (hd + ap + 3), 16); return !!n;
  };
  for (let r = 0; r <= maxR; r += 7) for (let k = 0, n = Math.max(1, Math.round(r * 0.5)); k < n; k++) {
    const a = k / n * TAU + r * 0.37, cx = tx + Math.cos(a) * r, cz = tz + Math.sin(a) * r;
    for (let d = 0; d < 4; d++) if (test(cx, cz, d)) return { x: cx, z: cz, d };
  }
  return null;
}
// One of the game's shops as a proper storefront (js/facade.js tower, axis aligned so the walk-in interiors of js/interiors.js fit).
// It replaces the real building at that address when there is one of about the right size, else it takes the nearest free lot.
function host(C, o) {
  const [tx, tz] = o.at, hw = o.w / 2, hd = o.d / 2, ap = o.ap ?? 4; let cx, cz, d = -1;
  let rb = null, bd = 40 * 40; for (const b of B) { if (b.off || b.lm) continue; const dd = (b.x - tx) ** 2 + (b.z - tz) ** 2, p = b.parts[0]; if (dd < bd && p.hl * 2 > o.w * 0.55 && p.hw * 2 > o.d * 0.45) { bd = dd; rb = b; } }
  if (rb && !o.lotOnly) {
    const n = nearNode(rb.x, rb.z, 80); if (n) {
      let best = -1e9; DIRS.forEach(([fx, fz], k) => { const s = (n.x - rb.x) * fx + (n.z - rb.z) * fz; if (s > best) { best = s; d = k; } });
      cx = rb.x; cz = rb.z; const [fx, fz] = DIRS[d], lx = -fz, lz = fx;
      for (let tries = 0; tries < 8; tries++) { let bad = false; for (let u = -hw; u <= hw; u += 2) if (onRoad(cx + lx * u + fx * (hd + 0.5), cz + lz * u + fz * (hd + 0.5), 1)) bad = true; if (!bad) break; cx -= fx * 1.5; cz -= fz * 1.5; if (tries === 7) d = -1; }
    }
  }
  if (d < 0) { const L = findLot(tx, tz, hw, hd, ap, o.maxR); if (!L) { console.warn('gnesta: no lot for ' + o.name); return null; } cx = L.x; cz = L.z; d = L.d; }
  const [fx, fz] = DIRS[d], hx = fx ? hd : hw, hz = fx ? hw : hd;
  clearBuildings(cx - hx - 1.5, cz - hz - 1.5, cx + hx + 1.5, cz + hz + 1.5);
  const Y = getH(cx + fx * (hd + 1), cz + fz * (hd + 1)) - 0.12;
  C.flat.box(cx, cz, hx + 0.06, hz + 0.06, Y - 4, Y + 0.22, { col: [0.5, 0.5, 0.48], top: false });
  C.B.tower(cx, cz, hx, hz, GF + (o.floors ?? 1) * FLOOR, o.style ?? STYLE.stucco, Y, { noTier: true, plain: o.plain });
  markRect(cx, cz, hx, hz, 0, 2);
  const f = frames(cx, cz, hx, hz)[d], nb = Math.max(1, Math.round(f.w / 8)), bw = f.w / nb, s = (Math.floor(nb / 2) + 0.5) * bw, m = FP(f, s, 0, o.out ?? 1.9);
  // a paved forecourt so the door never opens onto a lawn
  const lx = -fz, lz = fx, a0 = [cx - lx * (hw + 1) + fx * hd, cz - lz * (hw + 1) + fz * hd], a1 = [cx + lx * (hw + 1) + fx * (hd + ap), cz + lz * (hw + 1) + fz * (hd + ap)];
  drape(C.gPave, (a0[0] + a1[0]) / 2, (a0[1] + a1[1]) / 2, Math.abs(a1[0] - a0[0]) / 2, Math.abs(a1[1] - a0[1]) / 2, 0, null, 0.07, 4); markRect((a0[0] + a1[0]) / 2, (a0[1] + a1[1]) / 2, Math.abs(a1[0] - a0[0]) / 2, Math.abs(a1[1] - a0[1]) / 2, 0, 0.5);
  const q = { type: o.type, name: o.name, cfg: o.cfg, x: m[0], z: m[2] };
  if (o.lot) {   // dealers: an asphalt yard beside the shop where bought vehicles are parked
    const L = findLot(cx + fx * 6, cz + fz * 6, 15, 8, 0, 200) || { x: cx + lx * (hw + 18), z: cz + lz * (hw + 18), d };
    const h2x = DIRS[L.d][0] ? 8 : 15, h2z = DIRS[L.d][0] ? 15 : 8; drape(C.gLot, L.x, L.z, h2x, h2z, 0, [0.2, 0.2, 0.21], 0.08, 6); markRect(L.x, L.z, h2x, h2z, 0, 1); markRect(L.x, L.z, h2x, h2z, 0, 0, mask, 1);
    q.lot = { x0: L.x - h2x + 2, z0: L.z - h2z + 2, x1: L.x + h2x - 2, z1: L.z + h2z - 2, yaw: 0 };
  }
  GN_PLACES.push(q); return { cx, cz, hx, hz, d, fx, fz, Y, q };
}
function gameplay(C) {
  const centre = label(/^Gnesta$/, 'station') || [-3073, -1032], mol = label(/^Mölnbo$/, 'station') || label(/^Mölnbo$/) || [3006, -902];
  const at = (re, fb) => label(re) || fb, dx = (p, x, z) => [p[0] + x, p[1] + z];
  const coop = at(/Coop/, dx(centre, -76, 60)), ica = at(/ICA/, dx(centre, -333, -70)), stopp = at(/Stopp/, dx(centre, 795, 953)), fuel = at(/Circle K/, dx(centre, 953, 953));
  const repair = at(/Allservice|Autoexperten/, dx(centre, -1026, -921)), press = at(/Pressbyr/, dx(centre, -22, 45)), bank = labelKind('bank')[0] || dx(centre, -120, 110), pol = label(/Polis/) || dx(centre, -103, 82);
  const hemkop = at(/Hemk/, dx(stopp, 30, 10)), grann = at(/Granng/, dx(centre, -529, -137)), sys = at(/Systembolaget/, dx(centre, -303, -21)), elon = at(/Elon/, dx(centre, -170, 38)), bistro = at(/Bistro/, dx(centre, -35, 45));
  const beach = (() => { let b = null, bd = 1e9; for (const p of gnPiers()) { const d = Math.hypot(p[0][0] - centre[0], p[0][1] - centre[1]); if (d < bd) { bd = d; b = p[0]; } } return b || dx(centre, 300, -700); })();
  // police first (they need the roomiest lots): the real station address and one for the east side of town
  for (const [name, p] of [['Polisen Gnesta', pol], ['Polisen Dansut', dx(stopp, -160, -120)], ['Polisen Vackerby', dx(repair, 120, 90)], ['Polisen Mölnbo', dx(mol, -60, 80)]]) {
    const L = findLot(p[0], p[1], 9.5, 5.5, 8, 700); if (!L) continue;
    const [fx, fz] = DIRS[L.d], a = Math.atan2(fx, fz); GN_STATIONS.push({ name, x: L.x, z: L.z, a, ap: 7 });
    const mx = L.x + fx * 4, mz = L.z + fz * 4, h = fx ? [10, 11.5] : [11.5, 10]; markRect(mx, mz, h[0], h[1], 0, 1);
    C.SPOTS.police = C.SPOTS.police || { x: L.x + fx * 10, z: L.z + fz * 10 };
  }
  host(C, { type: 'kiosk', name: 'Stationskiosken', cfg: 'Kiosken Gamla stan', at: press, w: 7, d: 6, style: STYLE.brick });
  const torg = host(C, { type: 'butik', name: 'Torgbutiken', cfg: 'Centrumbutiken', at: coop, w: 22, d: 16, floors: 2, style: STYLE.stucco });
  if (torg) { const k = kitAt(torg.cx, torg.cz), top = torg.Y + GF + 2 * FLOOR + 0.15, lx = torg.hx >= torg.hz; hip(k, torg.cx, top, torg.cz, 2 * Math.min(torg.hx, torg.hz) + 0.6, 2 * Math.max(torg.hx, torg.hz) + 0.6, 3.4, [0.42, 0.27, 0.19], lx ? Math.PI / 2 : 0, 0.3); k.box(torg.cx + torg.hx * 0.3, top + 1, torg.cz - torg.hz * 0.3, 0.8, 3.4, 0.8, [0.55, 0.3, 0.22]); }   // the yellow corner house at the square has a brown hipped roof
  host(C, { type: 'butik', name: 'Storgatans livs', cfg: 'Hörnbutiken', at: ica, w: 22, d: 15, style: STYLE.stucco });
  host(C, { type: 'butik', name: 'Dansutbutiken', cfg: 'Kvartersbutiken', at: hemkop, w: 24, d: 16, style: STYLE.concrete });
  host(C, { type: 'butik', name: 'Bolagsbutiken', cfg: 'Villabutiken', at: sys, w: 16, d: 12, style: STYLE.stone });
  host(C, { type: 'butik', name: 'Wärdshuset', cfg: 'Vägkrogen', at: bistro, w: 18, d: 10, floors: 2, style: STYLE.stucco });
  host(C, { type: 'kiosk', name: 'Strandkiosken Frösjön', cfg: 'Strandkiosken', at: beach, w: 7, d: 6, style: STYLE.stucco, lotOnly: true, maxR: 700 });
  host(C, { type: 'kiosk', name: 'Kiosken Dansut', cfg: 'Kiosken Gamla stan', at: dx(stopp, 60, 60), w: 7, d: 6, style: STYLE.brickTan, lotOnly: true });
  host(C, { type: 'jewel', name: 'Guldsmeden', cfg: 'Juvelerare Guldkronan', at: dx(elon, 14, 6), w: 12, d: 11, floors: 2, style: STYLE.stone });
  host(C, { type: 'bank', name: 'Banken', cfg: 'Banken', at: bank, w: 24, d: 20, floors: 2, style: STYLE.stone });
  host(C, { type: 'gun', name: 'Jakt & Fritid Centrum', at: dx(elon, -30, -12), w: 12, d: 10, floors: 2, style: STYLE.brick });
  host(C, { type: 'gun', name: 'Jaktboden Vackerby', at: dx(repair, 60, 40), w: 12, d: 10, style: STYLE.concrete });
  host(C, { type: 'gun', name: 'Jakt & Fiske Dansut', at: dx(stopp, -40, 30), w: 12, d: 10, style: STYLE.concrete });
  host(C, { type: 'car', name: 'Bilhallen Vackerby', at: dx(repair, -40, -30), w: 26, d: 14, style: STYLE.glassBlue, lot: true, plain: true, ap: 6 });
  host(C, { type: 'car', name: 'Bilhallen Dansut', at: dx(stopp, 90, -60), w: 26, d: 14, style: STYLE.glassDark, lot: true, plain: true, ap: 6 });
  host(C, { type: 'repair', name: 'Verkstaden Vackerby', at: repair, w: 18, d: 12, style: STYLE.concrete, plain: true, out: 6, ap: 10 });
  host(C, { type: 'repair', name: 'Verkstaden Granngården', at: grann, w: 18, d: 12, style: STYLE.concrete, plain: true, out: 6, ap: 10 });
  const gas = host(C, { type: 'gas', name: 'Macken Dansut', cfg: 'Bensinmacken', at: fuel, w: 16, d: 9, style: STYLE.concrete, ap: 16 });
  if (gas) {   // pump island under a canopy on the forecourt
    const k = kitAt(gas.cx, gas.cz), { fx, fz } = gas, lx = -fz, lz = fx, px = gas.cx + fx * 13, pz = gas.cz + fz * 13, y = getH(px, pz), yaw = fx ? Math.PI / 2 : 0;
    k.box(px, y + 4.6, pz, 13, 0.6, 7, [0.8, 0.12, 0.1], yaw, WHITE);
    for (const u of [-5, 5]) { const x = px + lx * u, z = pz + lz * u; k.box(x, y, z, 0.35, 4.6, 0.35, WHITE, yaw); addCircle(x, z, 0.3, y + 4.6); }
    for (const u of [-2.2, 2.2]) { const x = px + lx * u, z = pz + lz * u; k.box(x, y, z, 1.2, 0.2, 0.9, [0.6, 0.6, 0.58], yaw); k.box(x, y + 0.2, z, 0.9, 1.6, 0.6, [0.85, 0.85, 0.83], yaw); k.box(x, y + 1.8, z, 0.95, 0.3, 0.65, [0.8, 0.12, 0.1], yaw); addCircle(x, z, 0.6, y + 2); }
  }
  // Mölnbo, six kilometres east along the railway: a village shop, a kiosk at the station, a workshop and a hunting shop
  host(C, { type: 'butik', name: 'Mölnbo livs', cfg: 'Kvartersbutiken', at: dx(mol, -30, 50), w: 18, d: 13, style: STYLE.stucco, maxR: 500 });
  host(C, { type: 'kiosk', name: 'Mölnbokiosken', cfg: 'Kiosken Gamla stan', at: dx(mol, 20, 30), w: 7, d: 6, style: STYLE.brick, lotOnly: true, maxR: 500 });
  host(C, { type: 'repair', name: 'Verkstaden Mölnbo', at: dx(mol, 150, 120), w: 16, d: 11, style: STYLE.concrete, plain: true, out: 6, ap: 10, lotOnly: true, maxR: 600 });
  host(C, { type: 'gun', name: 'Jaktboden Mölnbo', at: dx(mol, -140, 20), w: 11, d: 9, style: STYLE.brickTan, lotOnly: true, maxR: 600 });
  AIRPORTS.forEach((R, k) => { const ox = R.x0 - 1000, oz = R.z0 - 520; GN_PLACES.push({ type: 'air', name: k ? 'Flyghandlaren Gnesta' : 'Flyghandlaren', x: 1222 + ox, z: 826 + oz, lot: { x0: 1300 + ox, z0: 640 + oz, x1: 1540 + ox, z1: 800 + oz, yaw: Math.PI } }); });
  // where you start (the station square) and where you wake up (the health centre)
  const spot = (p, fb) => { for (let r = 4; r < 90; r += 3) for (let k = 0; k < 10; k++) { const a = k / 10 * TAU + r, x = p[0] + Math.cos(a) * r, z = p[1] + Math.sin(a) * r; if (!occAt(x, z) && !onRoad(x, z, 2.5) && getH(x, z) > 0.8 && nearNode(x, z, 14)) return { x, z }; } return fb; };
  C.SPOTS.start = spot(centre, { x: centre[0], z: centre[1] });
  C.SPOTS.hospital = spot(labelKind('clinic')[0] || labelKind('pharmacy')[0] || dx(centre, -130, 120), C.SPOTS.start);
  C.SPOTS.police = C.SPOTS.police || C.SPOTS.start;
  // you wake up in the town you were in last: Mölnbo only counts once you have made your way there
  TOWNS.push({ name: 'Gnesta', x: centre[0], z: centre[1], r: 1900, spot: C.SPOTS.hospital, msg: 'Du vaknade på vårdcentralen i Gnesta' }, { name: 'Mölnbo', x: mol[0], z: mol[1], r: 750, spot: spot(dx(mol, -20, 40), C.SPOTS.hospital), msg: 'Du vaknade i Mölnbo' });
  const n = nearNode(C.SPOTS.start.x, C.SPOTS.start.z, 40); if (n && n.links[0]) { const m = n.links[0], l = Math.hypot(m.x - n.x, m.z - n.z) || 1, ux = (m.x - n.x) / l, uz = (m.z - n.z) / l, w = roads[n.road].width / 2 + 1.3; C.spawns.push({ type: 'sedan', x: n.x - uz * w + ux * 5, z: n.z + ux * w + uz * 5, yaw: Math.atan2(ux, uz) }); }
}

// ---------------------------------------------------------------- ground overlays
// a rectangle laid on the terrain in cells of at most `step` metres (so it follows the ground); col: fixed colour, a function (i, j) or null (white, for textured geos)
function drape(g, cx, cz, hl, hw, ang, col, lift = 0.08, tile = 4, step = 8) {
  const cs = Math.cos(ang), sn = Math.sin(ang), nu = Math.max(1, Math.ceil(hl * 2 / step)), nv = Math.max(1, Math.ceil(hw * 2 / step));
  const P = (u, v) => { const x = cx + u * cs - v * sn, z = cz + u * sn + v * cs; return [x, getH(x, z) + lift, z]; };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const u0 = -hl + i / nu * 2 * hl, u1 = -hl + (i + 1) / nu * 2 * hl, v0 = -hw + j / nv * 2 * hw, v1 = -hw + (j + 1) / nv * 2 * hw;
    g.quad(P(u0, v1), P(u1, v1), P(u1, v0), P(u0, v0), [u0 / tile, v1 / tile, u1 / tile, v0 / tile], typeof col === 'function' ? col(i, j) : col || undefined);
  }
}
function overlays(C, scene) {
  // the railway (Västra stambanan): ballast, sleepers and rails laid on the ground, power-line masts beside it
  // (the track bed is laid by js/terrain.js: its surface is what you stand and drive on)
  const gr = new Geo(), yS = (x, z, lx, lz, rx, rz, p) => p.y;
  for (const R of rails) {
    const In = R.S; if (In.length < 2) continue;
    ribbon(gr, In, R.width, false, yS, 3.2 * R.width / 3.6);
    for (const s of In) markRect(s.x, s.z, 3, 3, 0);
    for (let i = 3; i < In.length - 1; i += 6) { const s = In[i], t = In[i + 1], l = Math.hypot(t.x - s.x, t.z - s.z) || 1, nx = -(t.z - s.z) / l, nz = (t.x - s.x) / l, x = s.x + nx * 3.1, z = s.z + nz * 3.1, y = getH(x, z), k = kitAt(x, z); if (occAt(x + nx * 3, z + nz * 3) && rnd() < 0.5) continue; k.box(x, y, z, 0.22, 6.6, 0.22, [0.34, 0.36, 0.38]); k.beam([x, y + 6.1, z], [x - nx * 3.1, y + 6.1, z - nz * 3.1], 0.12, [0.34, 0.36, 0.38]); }   // (no collider: cars and people pass through the masts)
  }
  // station platforms: a low concrete slab you can step up on
  for (const [x0, z0, x1, z1, w] of (GD.plat || []).map(p => p.map(v => v / 10))) {
    const L = Math.hypot(x1 - x0, z1 - z0); if (L < 15) continue; const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, k = kitAt(mx, mz), yaw = Math.atan2(x1 - x0, z1 - z0);
    let y = -1e9; for (let t = 0; t <= 1; t += 0.1) y = Math.max(y, getH(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t));
    k.box(mx, y - 1.5, mz, w, 2.02, L, [0.62, 0.62, 0.6], yaw, [0.7, 0.7, 0.68]); k.box(mx, y + 0.52, mz, w - 0.5, 0.012, L - 0.5, [0.85, 0.85, 0.82], yaw);
    addOBox(mx, mz, L / 2, w / 2, Math.atan2(z1 - z0, x1 - x0), y + 0.52, true); markRect(mx, mz, L / 2, w / 2, Math.atan2(z1 - z0, x1 - x0), 0.5);
    for (let t = 12; t < L - 6; t += 24) { const px = x0 + (x1 - x0) * t / L, pz = z0 + (z1 - z0) * t / L; C.prop('bench', px, pz, yaw + Math.PI / 2, 1, y + 0.52); C.prop('streetlight', px + (x1 - x0) / L * 6, pz + (z1 - z0) / L * 6, yaw + Math.PI / 2, 0.8, y + 0.52); }
    // glass shelters with a flat roof (as on the platforms in Mölnbo and Gnesta), between the benches
    if (w > 3) for (const f of L > 70 ? [0.3, 0.7] : [0.5]) {
      const px = x0 + (x1 - x0) * f, pz = z0 + (z1 - z0) * f, F = k.frame(px, y + 0.52, pz, yaw), SW = 1.5, SL = 5.2, STEEL = [0.24, 0.26, 0.28];
      for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = F(a * SW / 2, 0, c * SL / 2); k.box(q[0], q[1], q[2], 0.1, 2.45, 0.1, STEEL, yaw); }
      const r = F(0, 2.45, 0); k.box(r[0], r[1], r[2], SW + 0.5, 0.14, SL + 0.4, STEEL, yaw, [0.33, 0.35, 0.37]);
      const g = F(-SW / 2, 0.15, 0); k.box(g[0], g[1], g[2], 0.04, 2.2, SL - 0.1, [0.2, 0.27, 0.33], yaw, null, k.dark);
      for (const c of [-1, 1]) { const e = F(0, 0.15, c * SL / 2); k.box(e[0], e[1], e[2], SW - 0.1, 2.2, 0.04, [0.2, 0.27, 0.33], yaw, null, k.dark); }
      addOBox(px, pz, SL / 2, SW / 2, Math.atan2(z1 - z0, x1 - x0), y + 2.6);
    }
  }
  // footpaths and cycle paths, which the pedestrians walk along
  const gp = new Geo(), ends = new Map();
  const wp = (x, z) => { walkPoints.push({ x, z, links: [] }); return walkPoints.length - 1; }, wl = (a, b) => { if (a !== b && !walkPoints[a].links.includes(b)) { walkPoints[a].links.push(b); walkPoints[b].links.push(a); } };
  const join = (id, x, z, r) => { const k = Math.round(x / r) + '|' + Math.round(z / r); const o = ends.get(k); if (o !== undefined) wl(o, id); else ends.set(k, id); };
  for (const P of gnPaths()) {
    const S = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[i + 1]; if (!b) { S.push({ x: a[0], z: a[1] }); break; } const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10)); for (let k = 0; k < n; k++) S.push({ x: a[0] + (b[0] - a[0]) * k / n, z: a[1] + (b[1] - a[1]) * k / n }); }
    if (S.some(s => getH(s.x, s.z) < 0.3)) continue;
    layStrip(S, 2.3, 0.06); ribbon(gp, S, 2.3, false, yS, 2.3);
    let prev = -1; S.forEach((s, i) => { if (i % 2 && i !== S.length - 1) return; const id = wp(s.x, s.z); if (prev >= 0) wl(prev, id); prev = id; if (i === 0 || i === S.length - 1) join(id, s.x, s.z, 6); });
  }
  // people also walk along the edge of the streets in town
  for (const rd of roads) {
    if (rd.kind < 1 || rd.kind > 2 || rd.S.length < 3) continue; let prev = -1; const S = rd.S, o = rd.width / 2 + 0.9;
    for (let i = 0; i < S.length; i += 2) { const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, x = S[i].x - (b.z - a.z) / l * o, z = S[i].z + (b.x - a.x) / l * o, h = getH(x, z); if (!townAt(x, z) || h < 0.6) { prev = -1; continue; } const id = wp(x, z); if (prev >= 0) wl(prev, id); else join(id, x, z, 14); prev = id; }
    if (prev >= 0) join(prev, walkPoints[prev].x, walkPoints[prev].z, 14);
  }
  // car parks: asphalt, a few parked cars
  const gl = C.gLot, CARS = ['sedan', 'sedan', 'sedan', 'suv', 'suv', 'van', 'pickup', 'sport', 'muscle', 'motorcycle'];
  for (const P of gnParking()) {
    const pts = P.slice(0, -1).map(p => new THREE.Vector2(p[0], p[1])); if (pts.length < 3) continue; let tris; try { tris = THREE.ShapeUtils.triangulateShape(pts, []); } catch (e) { continue; }
    const col = [0.2, 0.2, 0.215], VM = new Map(), V = (x, z) => { const k = Math.round(x * 20) + '|' + Math.round(z * 20); let v = VM.get(k); if (!v) VM.set(k, v = [x, getH(x, z) + 0.085, z]); return v; }, T = []; let area = 0;
    const split = (a, b, c, d) => { const ab = Math.hypot(b[0] - a[0], b[1] - a[1]), bc = Math.hypot(c[0] - b[0], c[1] - b[1]), ca = Math.hypot(a[0] - c[0], a[1] - c[1]), m = Math.max(ab, bc, ca); if (m < 7 || d > 7) { T.push([V(a[0], a[1]), V(b[0], b[1]), V(c[0], c[1])]); return; }
      if (m === ab) { const q = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; split(a, q, c, d + 1); split(q, b, c, d + 1); } else if (m === bc) { const q = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2]; split(a, b, q, d + 1); split(a, q, c, d + 1); } else { const q = [(c[0] + a[0]) / 2, (c[1] + a[1]) / 2]; split(a, b, q, d + 1); split(q, b, c, d + 1); } };
    for (const [a, b, c] of tris) { const A = pts[a], Bp = pts[b], Cp = pts[c], cr = (Bp.x - A.x) * (Cp.y - A.y) - (Bp.y - A.y) * (Cp.x - A.x); area += Math.abs(cr) / 2; if (cr > 0) split([A.x, A.y], [Cp.x, Cp.y], [Bp.x, Bp.y], 0); else split([A.x, A.y], [Bp.x, Bp.y], [Cp.x, Cp.y], 0); }
    for (let pass = 0; pass < 2; pass++) for (const [a, b, c] of T) { let def = 0; for (const [u, v] of [[1 / 3, 1 / 3], [0.5, 0.5], [0.5, 0], [0, 0.5], [0.6, 0.2], [0.2, 0.6], [0.2, 0.2]]) { const w = 1 - u - v, x = a[0] * u + b[0] * v + c[0] * w, z = a[2] * u + b[2] * v + c[2] * w, d = getH(x, z) + 0.04 - (a[1] * u + b[1] * v + c[1] * w); if (d > def) def = d; } if (def > 0) { a[1] += def; b[1] += def; c[1] += def; } }
    for (const [a, b, c] of T) { gl.tri(a, b, c, col); solidTri(a, b, c); }
    const inside = (x, z) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) if ((pts[i].y > z) !== (pts[j].y > z) && x < (pts[j].x - pts[i].x) * (z - pts[i].y) / (pts[j].y - pts[i].y) + pts[i].x) c = !c; return c; };
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, le = 0, yaw = 0; pts.forEach((p, i) => { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.y); z1 = Math.max(z1, p.y); const q = pts[(i + 1) % pts.length], l = Math.hypot(q.x - p.x, q.y - p.y); if (l > le) { le = l; yaw = Math.atan2(q.x - p.x, q.y - p.y) + Math.PI / 2; } });
    for (let j = cell(z0); j <= cell(z1); j++) for (let i = cell(x0); i <= cell(x1); i++) if (i >= 0 && j >= 0 && i < MS && j < MS && inside((i + 0.5) * MCELL - HALF, (j + 0.5) * MCELL - HALF)) mask[j * MS + i] = 1;
    const want = Math.min(7, Math.round(area / 140)), put = [];
    for (let t = 0; t < want * 6 && put.length < want; t++) { const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0); if (!inside(x, z) || !inside(x + 3, z) || !inside(x - 3, z) || !inside(x, z + 3) || !inside(x, z - 3) || occAt(x, z) || put.some(p => Math.hypot(p[0] - x, p[1] - z) < 5.5)) continue; put.push([x, z]); C.spawns.push({ type: pick(CARS), x, z, yaw: yaw + (rnd() < 0.5 ? Math.PI : 0) }); }
  }
  // football pitches: mown stripes and white lines
  for (const [x, z, hl, hw, a] of GD.pitch.map(p => [p[0] / 10, p[1] / 10, p[2] / 10, p[3] / 10, p[4] / 1800 * Math.PI])) {
    drape(C.gDrape, x, z, hl, hw, a, i => i % 2 ? [0.2, 0.5, 0.15] : [0.25, 0.58, 0.18], 0.07, 4, Math.max(4, hl / 7)); markRect(x, z, hl, hw, a, 1);
    if (hl > 25) { const W = [0.95, 0.95, 0.92], cs = Math.cos(a), sn = Math.sin(a), L = (u, v, l, w) => drape(C.gLine, x + u * cs - v * sn, z + u * sn + v * cs, l, w, a, W, 0.1, 4, 8); L(0, hw - 1, hl - 1, 0.07); L(0, -hw + 1, hl - 1, 0.07); L(hl - 1, 0, 0.07, hw - 1); L(-hl + 1, 0, 0.07, hw - 1); L(0, 0, 0.07, hw - 1);
      for (const s of [-1, 1]) { const gx = x + s * (hl - 1) * cs, gz = z + s * (hl - 1) * sn, k = kitAt(gx, gz), y = getH(gx, gz); for (const v of [-3.6, 3.6]) { const px = gx - v * sn, pz = gz + v * cs; k.box(px, y, pz, 0.12, 2.44, 0.12, W); addCircle(px, pz, 0.12, y + 2.4); } k.beam([gx + 3.6 * sn, y + 2.44, gz - 3.6 * cs], [gx - 3.6 * sn, y + 2.44, gz + 3.6 * cs], 0.12, W); } }
  }
  // jetties in the lakes, most with a boat tied up beside them
  const BOATS = ['motorboat', 'jetski', 'motorboat', 'speedboat', 'motorboat', 'jetski']; let nb = 0;
  for (const P of gnPiers()) {
    let a = P[0], b = P[P.length - 1]; if (getH(a[0], a[1]) < getH(b[0], b[1])) { const t = a; a = b; b = t; }   // a = the shore end
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 6 || getH(b[0], b[1]) > 0.2) continue; const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, k = kitAt(a[0], a[1]), top = 0.62;
    const x0 = a[0] - ux * 3, z0 = a[1] - uz * 3, len = L + 3, mx = x0 + ux * len / 2, mz = z0 + uz * len / 2, yaw = Math.atan2(ux, uz);
    k.box(mx, top - 0.22, mz, 2.4, 0.22, len, [0.5, 0.38, 0.25], yaw, [0.62, 0.5, 0.34]);
    for (let t = 2; t < len; t += 4) for (const s of [-1.05, 1.05]) { const x = x0 + ux * t - uz * s, z = z0 + uz * t + ux * s, h = getH(x, z); if (h < top - 0.3) k.cyl(x, h - 0.3, z, 0.13, 0.13, top - h + 0.4, [0.36, 0.27, 0.18], 6); }
    addOBox(mx, mz, len / 2, 1.2, Math.atan2(uz, ux), top, true);
    const s = nb % 2 ? 1 : -1, bx = b[0] - ux * 3.5 - uz * s * 3.6, bz = b[1] - uz * 3.5 + ux * s * 3.6;
    if (getH(bx, bz) < -0.9 && getH(bx + ux * 4, bz + uz * 4) < -0.9 && nb < 26) C.spawns.push({ type: BOATS[nb++ % BOATS.length], x: bx, z: bz, yaw });
    if (nb % 5 === 1) C.pickupSpots.push({ kind: pick(['health', 'armor', 'smg']), x: a[0] - ux * 4, z: a[1] - uz * 4 });
  }
  const po = f => ({ polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: f });
  const add = (g, m) => { if (!g.p.length) return; const me = new THREE.Mesh(g.build(), m); me.receiveShadow = true; me.matrixAutoUpdate = false; scene.add(me); };
  add(gr, M.rail); add(gp, M.path);
}

// ---------------------------------------------------------------- street furniture and things to find
function furniture(C) {
  const town = townAt;
  for (const rd of roads) {
    if (rd.kind > 2) continue; const S = rd.S; let sd = 1;
    for (let i = 2; i < S.length - 2; i += rd.kind === 2 ? 5 : 3) {
      const s = S[i], a = S[i - 1], b = S[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l; if (!town(s.x, s.z)) continue; sd = -sd;
      const ri = roads.indexOf(rd), o = rd.width / 2 + 1.3, x = s.x + nx * o * sd, z = s.z + nz * o * sd; if (occAt(x, z) || !offRoads(x, z, ri) || getH(x, z) < 0.6) continue;
      C.prop('streetlight', x, z, Math.atan2(-nx * sd, -nz * sd), rd.kind === 2 ? 0.85 : 1, getH(x, z));
      if (rd.kind < 2 && rnd() < 0.5) { const x2 = s.x - nx * (o + 1.5) * sd, z2 = s.z - nz * (o + 1.5) * sd; if (!occAt(x2, z2) && offRoads(x2, z2, ri, 1.5)) C.prop('street_tree', x2, z2, rnd() * TAU, 0.7 + rnd() * 0.25, getH(x2, z2) - 0.1); }
      if (rd.kind < 2 && rnd() < 0.12) { const t = pick(['bench', 'trash_can', 'mailbox', 'bus_stop', 'bench']), x3 = s.x + nx * (o + 0.6) * sd + (b.x - a.x) / l * 5, z3 = s.z + nz * (o + 0.6) * sd + (b.z - a.z) / l * 5; if (!occAt(x3, z3) && offRoads(x3, z3, ri)) C.prop(t, x3, z3, Math.atan2(-nx * sd, -nz * sd), 1, getH(x3, z3)); }
    }
  }
  // kerb-side parked cars on town streets
  const CARS = ['sedan', 'sedan', 'suv', 'van', 'pickup', 'sport', 'muscle', 'sedan'];
  for (const rd of roads) {
    if (rd.kind !== 2 || rd.S.length < 8) continue;
    for (let i = 3; i < rd.S.length - 3; i += 9) { if (rnd() > 0.16) continue; const s = rd.S[i], b = rd.S[i + 1], l = Math.hypot(b.x - s.x, b.z - s.z) || 1, ux = (b.x - s.x) / l, uz = (b.z - s.z) / l; if (!town(s.x, s.z)) continue; const w = rd.width / 2 + 1.25, x = s.x - uz * w, z = s.z + ux * w; if (occAt(x, z) || !offRoads(x, z, roads.indexOf(rd), 1.5) || getH(x, z) < 0.7) continue; markRect(x, z, 2.6, 2.6, 0); C.spawns.push({ type: pick(CARS), x, z, yaw: Math.atan2(ux, uz) }); }
  }
  // weapons, first aid and cash lying about: at the pitches, the church, along the paths out of town
  const K = ['pistol', 'smg', 'health', 'armor', 'rifle', 'shotgun', 'pistol', 'health', 'rocket', 'smg'];
  for (const [x, z, hl] of GD.pitch.map(p => [p[0] / 10, p[1] / 10, p[2] / 10])) C.pickupSpots.push({ kind: pick(K), x: x + hl + 3, z });
  for (const b of B) if (!b.off && (b.ty === 7 || b.ty === 3) && rnd() < (b.ty === 7 ? 1 : 0.35)) { const p = b.parts[0], x = p.x + Math.cos(p.ang) * (p.hl + 3), z = p.z + Math.sin(p.ang) * (p.hl + 3); if (!occAt(x, z) && getH(x, z) > 0.8) C.pickupSpots.push({ kind: pick(K), x, z }); }
  let n = 0; for (const w of walkPoints) { if (++n % 37 === 0 && !town(w.x, w.z) && getH(w.x, w.z) > 0.8) C.pickupSpots.push({ kind: pick(K), x: w.x + 1.6, z: w.z }); }
}

// ---------------------------------------------------------------- vegetation (called by scatterVegetation in js/city.js)
export function gnScatter(veg) {
  const r = mulberry(4711), tree = (type, x, z, s) => veg.push({ type, x, z, yaw: r() * TAU, s });
  // full forest density near the roads, thinner deep in the woods where nobody drives
  const RG = SIZE / 128, rg = new Uint8Array(RG * RG); for (const nd of nodes) { const i = ((nd.x + HALF) / 128) | 0, j = ((nd.z + HALF) / 128) | 0; for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) if (a >= 0 && b >= 0 && a < RG && b < RG) rg[b * RG + a] = 1; }
  const nearRoad = (x, z) => rg[(((z + HALF) / 128) | 0) * RG + (((x + HALF) / 128) | 0)];
  for (let n = 0, N2 = Math.round(170000 * (SIZE / 6144) ** 2); n < N2; n++) {
    const x = (r() - 0.5) * (SIZE - 70), z = (r() - 0.5) * (SIZE - 70), lc = lcAt(x, z), a = r(), b = r();
    let type = null, s = 0.8 + r() * 0.6;
    if (lc === LAND.forest) { if (a < (nearRoad(x, z) ? 0.62 : 0.2)) { type = b < 0.58 ? 'tree_pine' : b < 0.9 ? 'tree_oak' : b < 0.96 ? 'bush' : 'rock'; if (type !== 'rock' && type !== 'bush') s = 1.15 + r() * 0.85; } }
    else if (lc === LAND.garden) { if (a < 0.26) { type = b < 0.3 ? 'tree_oak' : b < 0.5 ? 'street_tree' : b < 0.58 ? 'tree_pine' : 'bush'; if (type === 'bush') s = 0.7 + r() * 0.7; else s = 0.7 + r() * 0.5; } }
    else if (lc === LAND.lawn) { if (a < 0.05) type = b < 0.6 ? 'tree_oak' : b < 0.85 ? 'street_tree' : 'bush'; }
    else if (lc === LAND.open) { if (a < 0.04) type = b < 0.5 ? 'tree_oak' : b < 0.75 ? 'bush' : b < 0.9 ? 'tree_pine' : 'rock'; }
    else if (lc === LAND.wet) { if (a < 0.1) { type = 'bush'; s = 0.6 + r() * 0.5; } }
    else if (lc === LAND.farm) { if (a < 0.0025) { type = 'tree_oak'; s = 1.3 + r() * 0.5; } }
    if (!type) continue;
    const h = getH(x, z); if (h < 0.75 || occAt(x, z) || onRoad(x, z, type === 'bush' || type === 'rock' ? 3 : 6) || inAirport(x, z, 25)) continue;
    if (Math.hypot(getH(x + 4, z) - h, getH(x, z + 4) - h) / 4 > 0.7) continue;
    tree(type, x, z, s);
  }
  // gardens: a few trees and shrubs around every house, a hedge towards the street at some
  for (const b of B) {
    if (b.off || b.ty !== 0 || !b.info) continue; const p = b.parts[0], n = 4 + ((r() * 4) | 0);
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, d = p.hl + 3 + r() * 9, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, t = r();
      if (occAt(x, z) || onRoad(x, z, 3) || getH(x, z) < 0.8) continue;
      if (t < 0.3) tree('tree_oak', x, z, 0.6 + r() * 0.5); else if (t < 0.52) tree('street_tree', x, z, 0.8 + r() * 0.4); else if (t < 0.6) tree('tree_pine', x, z, 0.7 + r() * 0.5); else tree('bush', x, z, 1.1 + r() * 0.9);
    }
    if (r() < 0.3) {
      const yaw = b.info.yaw, ax = Math.cos(yaw), az = -Math.sin(yaw), ux = Math.sin(yaw), uz = Math.cos(yaw), f = b.info.side === 2 ? 1 : -1, d = p.hw + 5.5 + r() * 2;
      for (let u = -p.hl - 3; u <= p.hl + 3; u += 1.5) { if (Math.abs(u) < 1.8) continue; const x = p.x + ax * f * d + ux * u, z = p.z + az * f * d + uz * u; if (occAt(x, z) || onRoad(x, z, 1.6) || getH(x, z) < 0.8) continue; veg.push({ type: 'bush', x, z, yaw: r() * TAU, s: 1.25 + r() * 0.25 }); }
    }
  }
  // the forest carries on beyond the edge of the map (scenery only, no colliders)
  for (let n = 0; n < 26000; n++) {
    const a = r() * TAU, m = HALF + 6 + r() * r() * 900, c = Math.cos(a), s2 = Math.sin(a), k = m / Math.max(Math.abs(c), Math.abs(s2)), x = c * k, z = s2 * k, h = skirtH(x, z);
    if (h < 1.2) continue; veg.push({ type: r() < 0.6 ? 'tree_pine' : 'tree_oak', x, z, yaw: r() * TAU, s: 1.2 + r() * 0.9, y: h - 0.2, nc: true });
  }
  // reeds and bushes along the roads out of town, stones at the verge
  for (const rd of roads) for (const s of rd.S) {
    if (r() < 0.86) continue; const a = r() * TAU, d = rd.width / 2 + 2.5 + r() * 9, x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d, lc = lcAt(x, z);
    if (getH(x, z) < 0.8 || occAt(x, z) || onRoad(x, z, 2.5) || lc === LAND.garden || lc === LAND.yard || lc === LAND.farm || inAirport(x, z, 10)) continue;
    veg.push({ type: r() < 0.6 ? 'bush' : 'rock', x, z, yaw: r() * TAU, s: 0.25 + r() * 0.3, nc: true });
  }
}

// ---------------------------------------------------------------- names
const AREAS = GD.labels.filter(l => /^place:(suburb|town|village)/.test(l[1])).map(l => ({ name: l[1] === 'place:town' ? 'Gnesta centrum' : l[0], x: l[2], z: l[3], r: l[1] === 'place:suburb' ? 380 : l[1] === 'place:town' ? 420 : 600 }));
export const GN_LABELS = [...AREAS.map(a => [a.name === 'Gnesta centrum' ? 'Gnesta' : a.name, a.x, a.z]), ...GD.lakes.map(l => [l[0], l[1], l[2]]), ...AIRPORTS.map(R => [R.name, (R.x0 + R.x1) / 2, (R.z0 + R.z1) / 2 - 20])];
export function gnPlaceAt(x, z) {
  const air = inAirport(x, z); if (air) return air.name;
  if (getH(x, z) < -0.3) { let b = '', bd = 2600; for (const l of GD.lakes) { const d = Math.hypot(l[1] - x, l[2] - z); if (d < bd) { bd = d; b = l[0]; } } return b; }
  // the lane north from the bend in Höjdgatan is Alpgatan (the map data has it as part of Höjdgatan)
  if (x > -3075 && x < -3050 && z > -712 && z < -642 && nearNode(x, z, 9)) return 'Alpgatan';
  const st = nearNode(x, z, 9, n => !!roads[n.road].name); if (st) return roads[st.road].name;   // on a named street
  let best = '', bd = 1e9; for (const a of AREAS) { const d = Math.hypot(a.x - x, a.z - z) - a.r; if (d < 0 && d < bd) { bd = d; best = a.name; } }
  return best;
}
// houses, the railway and shop footprints on the map (M)
export function gnPaintMap(c) {
  const g = c.getContext('2d'), s = SIZE / MAPPX, px = v => (v + HALF) / s;
  g.strokeStyle = '#2b2b2f'; g.lineWidth = 1.3; g.setLineDash([3, 2]);
  for (const P of gnRails()) { g.beginPath(); P.forEach((p, i) => i ? g.lineTo(px(p[0]), px(p[1])) : g.moveTo(px(p[0]), px(p[1]))); g.stroke(); }
  g.setLineDash([]);
  for (const b of B) { if (b.off) continue; g.fillStyle = b.ty === 0 ? '#c9b9a4' : b.ty === 2 ? '#b5aa9c' : b.ty === 7 ? '#f4f0e6' : '#a9a4a0'; for (const p of b.parts) { g.save(); g.translate(px(p.x), px(p.z)); g.rotate(p.ang); g.fillRect(-p.hl / s, -p.hw / s, 2 * p.hl / s, 2 * p.hw / s); g.restore(); } }
}

// ---------------------------------------------------------------- entry point (called by buildCity in js/city.js with its build context)
export function buildGnesta(C, scene) {
  materials();
  C.gPave = C.pave; C.gLot = new Geo(); C.gDrape = new Geo(); C.gLine = new Geo();
  for (const P of gnRails()) for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4); for (let k = 0; k <= n; k++) markRect(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, 3.5, 3.5, 0); }
  for (const b of B) for (const p of b.parts) markRect(p.x, p.z, p.hl, p.hw, p.ang, 1);
  gameplay(C);
  for (const q of GN_PLACES) markRect(q.x, q.z, 3, 3, 0);
  for (const r of GN_CLEAR) { const cs = Math.cos(r.ang), sn = Math.sin(r.ang); for (const b of B) if (!b.off && b.parts.some(p => Math.abs((p.x - r.x) * cs + (p.z - r.z) * sn) < r.hl && Math.abs((p.z - r.z) * cs - (p.x - r.x) * sn) < r.hw)) b.clear = true; markRect(r.x, r.z, r.hl, r.hw, r.ang, 0); }
  buildings(C);
  overlays(C, scene);
  furniture(C);
  finishTiles(scene);
  const add = (g, m) => { if (!g.p.length) return; const me = new THREE.Mesh(g.build(), m); me.receiveShadow = true; me.matrixAutoUpdate = false; scene.add(me); };
  add(C.gLot, M.drape); add(C.gDrape, M.drape); add(C.gLine, M.line);
}
