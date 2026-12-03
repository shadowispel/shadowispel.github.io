// Everything on the island OUTSIDE the city / suburb / airport: port, villages, racetrack, landmarks...
// OWNED BY THE PLACES FORK. main.js calls: loadPlaceAssets → buildPlaces(scene) → cleanVegetation() → updatePlaces(dt) every frame.
import { THREE, Geo, canvasTex, rnd, TAU, clamp } from './util.js';
import { G } from './state.js';
import { getH, HALF, MS, MCELL, mask, roads, PADS, addRamp, SIZE, MAPPX } from './terrain.js';
import * as TER from './terrain.js';
import { addBox, addCircle } from './collide.js';
import { nightMats } from './env.js';
import { spawns, pickupSpots, veg } from './city.js';
import { walkPoints } from './world.js';
import { Kit, hex, pickr } from './places_build.js';
import { GN } from './gnesta_map.js';
import { gnPaintMap } from './gnesta.js';

const sites = [];      // { name, x, z, r, meshes: [] }
const clears = [];     // vegetation-free zones { x, z, r } or { x0, x1, z0, z1 }
const spinners = [];   // { o, axis, speed }
const M = {};
const over = {};       // ground overlay geos by material key
let scene, beam = null, mapDone = false, baseT = 0;
export async function loadPlaceAssets() {}

const C = { white: [0.9, 0.9, 0.87], falu: [0.55, 0.13, 0.1], yellow: [0.85, 0.7, 0.3], wood: [0.5, 0.36, 0.22], dwood: [0.3, 0.21, 0.14], conc: [0.6, 0.6, 0.58], dark: [0.2, 0.2, 0.22], steel: [0.5, 0.53, 0.56], roofR: [0.5, 0.2, 0.15], roofG: [0.25, 0.27, 0.3], roofB: [0.2, 0.25, 0.35], rust: [0.48, 0.28, 0.16], green: [0.25, 0.4, 0.22], army: [0.3, 0.35, 0.24], sand: [0.82, 0.74, 0.55], red: [0.75, 0.15, 0.12], blue: [0.15, 0.35, 0.65], orange: [0.9, 0.5, 0.1] };
const paintRect = (x0, z0, x1, z1, val) => { for (let j = Math.max(0, ((z0 + HALF) / MCELL) | 0); j <= Math.min(MS - 1, ((z1 + HALF) / MCELL) | 0); j++) for (let i = Math.max(0, ((x0 + HALF) / MCELL) | 0); i <= Math.min(MS - 1, ((x1 + HALF) / MCELL) | 0); i++) mask[j * MS + i] = val; };
// flat ground overlay quad (y fixed) with tiling UVs
function ground(key, x0, z0, x1, z1, y, tile = 6, surf) {
  (over[key] ||= new Geo()).quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [x0 / tile, z0 / tile, x1 / tile, z1 / tile]);
  if (surf !== undefined) paintRect(x0, z0, x1, z1, surf);
}
function path(pts, closed) { const b = walkPoints.length; pts.forEach(([x, z], i) => { const l = []; if (i > 0) l.push(b + i - 1); if (i < pts.length - 1) l.push(b + i + 1); walkPoints.push({ x, z, links: l }); }); if (closed && pts.length > 2) { walkPoints[b].links.push(b + pts.length - 1); walkPoints[b + pts.length - 1].links.push(b); } return b; }
const car = (type, x, z, yaw = 0, o) => spawns.push({ type, x, z, yaw, ...o });
const pick = (kind, x, z) => pickupSpots.push({ kind, x, z });
const plant = (type, x, z, s = 1) => veg.push({ type, x, z, yaw: rnd() * TAU, s, mine: true });
// wooden dock over the water, deck at height y (walkable: a flat addRamp platform), on piles with a bollard at the far end
function dock(k, x0, z0, x1, z1, y) {
  const alongX = x1 - x0 > z1 - z0, r = addRamp((x0 + x1) / 2, (z0 + z1) / 2, alongX ? Math.PI / 2 : 0, alongX ? x1 - x0 : z1 - z0, alongX ? z1 - z0 : x1 - x0, 0); r.y0 = y;
  ground('planks', x0, z0, x1, z1, y + 0.02, 3);
  const L = alongX ? x1 - x0 : z1 - z0;
  for (let t = 0.3; t <= L; t += 4) for (const e of [0, 1]) { const x = alongX ? x0 + t : e ? x1 - 0.2 : x0 + 0.2, z = alongX ? (e ? z1 - 0.2 : z0 + 0.2) : z0 + t; k.box(x, -6, z, 0.32, y + 6.2, 0.32, C.dwood); }
  for (const e of [0, 1]) { if (alongX) k.box((x0 + x1) / 2, y - 0.32, e ? z1 - 0.1 : z0 + 0.1, L, 0.32, 0.2, C.dwood); else k.box(e ? x1 - 0.1 : x0 + 0.1, y - 0.32, (z0 + z1) / 2, 0.2, 0.32, L, C.dwood); }
  k.cyl(alongX ? x1 - 0.6 : (x0 + x1) / 2, y, alongX ? (z0 + z1) / 2 : z1 - 0.6, 0.16, 0.13, 0.5, C.dark, 8);
}

function site(name, x, z, r, fn, clearR = r) {
  const k = new Kit();
  try { fn(k); } catch (e) { console.error('places: site ' + name + ' failed', e); }   // one broken site must never stop the game
  const s = { name, x, z, r, meshes: [] };
  const add = (g, m, shadow) => { if (!g.p.length) return; const me = new THREE.Mesh(g.build(), m); me.castShadow = shadow; me.receiveShadow = shadow; me.matrixAutoUpdate = false; scene.add(me); s.meshes.push(me); };
  add(k.g, M.flat, true); add(k.lit, M.lit, false); add(k.dark, M.glass, false); add(k.glow, M.glow, false); add(k.pool, M.pool, false);
  sites.push(s); if (clearR) clears.push({ x, z, r: clearR });
  return s;
}

function makeMaterials() {
  M.flat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, side: THREE.DoubleSide });
  M.drape = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  M.lit = new THREE.MeshStandardMaterial({ color: 0x23272c, emissive: 0xffc878, emissiveIntensity: 0, roughness: 0.3, side: THREE.DoubleSide }); nightMats.push({ m: M.lit, k: 1.7 });
  M.glass = new THREE.MeshStandardMaterial({ color: 0x1b2835, roughness: 0.15, metalness: 0.6, side: THREE.DoubleSide });
  M.glow = new THREE.MeshStandardMaterial({ color: 0x555555, emissive: 0xfff0c0, emissiveIntensity: 0, side: THREE.DoubleSide }); nightMats.push({ m: M.glow, k: 5, min: 0.05 });
  M.pool = new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, (g, w, h) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,225,170,1)'); gr.addColorStop(0.5, 'rgba(255,215,150,0.35)'); gr.addColorStop(1, 'rgba(255,210,140,0)'); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = gr; g.fillRect(0, 0, w, h); }), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, fog: false });
  M.red = new THREE.MeshStandardMaterial({ color: 0x551111, emissive: 0xff2200, emissiveIntensity: 0.4 }); nightMats.push({ m: M.red, k: 6, min: 0.15 });
  const po = { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 };
  const noise = (g, w, h, n, cols, s = 2) => { for (let i = 0; i < n; i++) { g.fillStyle = cols[i % cols.length]; g.fillRect(Math.random() * w, Math.random() * h, s, s); } };
  M.concrete = new THREE.MeshStandardMaterial({ roughness: 0.95, ...po, map: canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#8b8b88'; g.fillRect(0, 0, w, h); noise(g, w, h, 5000, ['rgba(255,255,255,0.07)', 'rgba(0,0,0,0.08)']); g.strokeStyle = 'rgba(40,40,40,0.5)'; g.lineWidth = 2; g.strokeRect(0, 0, w, h); g.strokeStyle = 'rgba(30,30,30,0.25)'; g.beginPath(); g.moveTo(30, 0); g.lineTo(90, 120); g.lineTo(70, 256); g.stroke(); }) });
  M.planks = new THREE.MeshStandardMaterial({ roughness: 0.9, ...po, map: canvasTex(256, 256, (g, w, h) => { for (let i = 0; i < 8; i++) { const v = 105 + Math.random() * 40; g.fillStyle = `rgb(${v + 30},${v},${v * 0.66})`; g.fillRect(0, i * 32, w, 31); g.fillStyle = '#3a2a1c'; g.fillRect(0, i * 32 + 31, w, 1); g.fillRect((i * 97) % w, i * 32, 2, 32); } noise(g, w, h, 1500, ['rgba(0,0,0,0.08)']); }) });
  M.sand = new THREE.MeshStandardMaterial({ roughness: 1, ...po, map: canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#e3d19c'; g.fillRect(0, 0, w, h); noise(g, w, h, 7000, ['rgba(255,255,240,0.25)', 'rgba(150,120,70,0.18)']); }) });
  M.dirt = new THREE.MeshStandardMaterial({ roughness: 1, ...po, map: canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#8a6c48'; g.fillRect(0, 0, w, h); noise(g, w, h, 6000, ['rgba(60,40,20,0.25)', 'rgba(190,160,120,0.2)'], 3); }) });
  const crop = (a, b) => new THREE.MeshStandardMaterial({ roughness: 1, ...po, map: canvasTex(128, 128, (g, w, h) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = b; for (let i = 0; i < 8; i++) g.fillRect(i * 16 + 3, 0, 8, h); noise(g, w, h, 1500, ['rgba(0,0,0,0.1)', 'rgba(255,255,200,0.1)']); }) });
  M.rail = new THREE.MeshStandardMaterial({ roughness: 0.9, ...po, map: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#6f6a62'; g.fillRect(0, 0, w, h); noise(g, w, h, 2500, ['rgba(0,0,0,0.2)', 'rgba(255,255,255,0.12)']); g.fillStyle = '#3d2c1e'; for (let i = 0; i < 5; i++) g.fillRect(i * 25.6 + 6, 14, 12, 100); g.fillStyle = '#b9bcc0'; g.fillRect(0, 32, w, 5); g.fillRect(0, 91, w, 5); g.fillStyle = '#55585c'; g.fillRect(0, 37, w, 2); g.fillRect(0, 96, w, 2); }) });
  M.gravel = new THREE.MeshStandardMaterial({ roughness: 1, ...po, map: canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#9a9488'; g.fillRect(0, 0, w, h); noise(g, w, h, 9000, ['rgba(60,55,50,0.3)', 'rgba(230,225,215,0.3)', 'rgba(120,110,95,0.3)'], 3); }) });
  M.cobble = new THREE.MeshStandardMaterial({ roughness: 0.95, ...po, map: canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#5c5750'; g.fillRect(0, 0, w, h); for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const v = 120 + Math.random() * 50; g.fillStyle = `rgb(${v},${v * 0.96},${v * 0.9})`; g.fillRect(i * 32 + (j % 2) * 16 + 2 - 16, j * 32 + 2, 28, 28); } }) });
  const SIGNS = ['Flygplatsen · Centrum', 'Fiskeläget', 'Strandbyn · Centrum', 'Hamnen · Centrum', 'Fyren · Förorten', 'Stenbrottet', 'Militärområde · Racerbanan', 'Vindkraftparken'];
  const st = canvasTex(1024, 512, (g, w, h) => { SIGNS.forEach((t, i) => { const x = (i % 2) * 512, y = (i >> 1) * 128; g.fillStyle = '#0a6a3c'; g.fillRect(x, y, 512, 128); g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(x + 8, y + 8, 496, 112); g.fillStyle = '#fff'; g.font = '700 44px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('↗  ' + t, x + 256, y + 66, 470); }); }, { aniso: 8 });
  M.signs = new THREE.MeshStandardMaterial({ map: st, emissiveMap: st, emissive: 0xffffff, emissiveIntensity: 0.2, roughness: 0.5, side: THREE.DoubleSide }); nightMats.push({ m: M.signs, k: 0.7, min: 0.3 });
  M.cropA = crop('#6b5235', '#4f8a2e'); M.cropB = crop('#b99a3e', '#d9bf5a'); M.cropC = crop('#5a432b', '#6b5235');
  M.grassT = new THREE.MeshStandardMaterial({ roughness: 1, ...po, map: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#3f7a2c'; g.fillRect(0, 0, w, h); for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'; g.fillRect(i * 8, 0, 8, h); } }) });
  const ads = canvasTex(1024, 256, (g, w, h) => {
    const A = [['#d92b2b', '#fff', 'FRIZON FM 99,9', 'Musiken som aldrig bromsar'], ['#f2b01e', '#1a1300', 'ÖKENMOTELLET', 'Pool · Kall läsk · 2 km'], ['#11406e', '#fff', 'RACERBANAN', 'Fri körning varje dag'], ['#1c7a5a', '#fff', 'FISKELÄGET', 'Nyrökt fisk vid bryggan']];
    A.forEach(([bg, fg, t1, t2], i) => { const x = i * 256; g.fillStyle = bg; g.fillRect(x, 0, 256, h); g.fillStyle = 'rgba(255,255,255,0.14)'; g.beginPath(); g.arc(x + 210, 40, 90, 0, 7); g.fill(); g.fillStyle = fg; g.textAlign = 'center'; g.font = '900 30px system-ui, sans-serif'; g.fillText(t1, x + 128, 115, 240); g.font = '600 17px system-ui, sans-serif'; g.fillText(t2, x + 128, 160, 240); g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(x + 8, 8, 240, h - 16); });
  }, { aniso: 8 });
  M.ads = new THREE.MeshStandardMaterial({ map: ads, emissiveMap: ads, emissive: 0xffffff, emissiveIntensity: 0.1, roughness: 0.6, side: THREE.DoubleSide }); nightMats.push({ m: M.ads, k: 0.9, min: 0.12 });
}

// ---------------------------------------------------------------- sites
// soft-edged textured skin laid exactly on the terrain triangles (16 m grid), so settlements never sit on bare terrain colour.
// shape: { cx, cz, r } or { x0, z0, x1, z1 }; fade = width of the soft edge
function skin(key, shape, tile = 5, fade = 14) {
  const base = M[key] || TER.mats[key]; if (!base) return;
  const mk = key + '_skin'; if (!M[mk]) { M[mk] = base.clone(); M[mk].transparent = true; M[mk].vertexColors = true; M[mk].depthWrite = false; M[mk].polygonOffset = true; M[mk].polygonOffsetFactor = -3; M[mk].polygonOffsetUnits = -3; }
  const circ = shape.r !== undefined, x0 = circ ? shape.cx - shape.r : shape.x0, x1 = circ ? shape.cx + shape.r : shape.x1, z0 = circ ? shape.cz - shape.r : shape.z0, z1 = circ ? shape.cz + shape.r : shape.z1;
  const i0 = Math.floor((x0 + HALF) / 16), i1 = Math.ceil((x1 + HALF) / 16), j0 = Math.floor((z0 + HALF) / 16), j1 = Math.ceil((z1 + HALF) / 16), W = i1 - i0 + 1;
  const pos = [], uv = [], col = [], nor = [], idx = [], al = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = i * 16 - HALF, z = j * 16 - HALF; let a;
    if (circ) a = 1 - Math.min(1, Math.max(0, (Math.hypot(x - shape.cx, z - shape.cz) - (shape.r - fade)) / fade));
    else { const d = Math.max(x0 - x, x - x1, z0 - z, z - z1); a = 1 - Math.min(1, Math.max(0, (d + fade) / fade)); }
    pos.push(x, getH(x, z) + 0.13, z); uv.push(x / tile, z / tile); col.push(1, 1, 1, a); nor.push(0, 1, 0); al.push(a);
  }
  for (let j = 0; j < j1 - j0; j++) for (let i = 0; i < i1 - i0; i++) { const a = j * W + i; if (al[a] + al[a + 1] + al[a + W] + al[a + W + 1] <= 0) continue; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
  if (!idx.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, M[mk]); m.receiveShadow = true; m.matrixAutoUpdate = false; m.renderOrder = 2; scene.add(m);
}
// horizontal cylinder along local Z
function hcyl(k, x, y, z, r, len, col, yaw = 0, seg = 10) {
  const F = k.frame(x, y, z, yaw), h = len / 2;
  for (let i = 0; i < seg; i++) { const a0 = i / seg * TAU, a1 = (i + 1) / seg * TAU, c = [col[0] * (0.8 + 0.25 * Math.sin(a0 + 0.5)), col[1] * (0.8 + 0.25 * Math.sin(a0 + 0.5)), col[2] * (0.8 + 0.25 * Math.sin(a0 + 0.5))];
    k.g.quad(F(Math.cos(a0) * r, Math.sin(a0) * r, -h), F(Math.cos(a1) * r, Math.sin(a1) * r, -h), F(Math.cos(a1) * r, Math.sin(a1) * r, h), F(Math.cos(a0) * r, Math.sin(a0) * r, h), null, c);
    k.g.tri(F(0, 0, h), F(Math.cos(a0) * r, Math.sin(a0) * r, h), F(Math.cos(a1) * r, Math.sin(a1) * r, h), col); k.g.tri(F(0, 0, -h), F(Math.cos(a1) * r, Math.sin(a1) * r, -h), F(Math.cos(a0) * r, Math.sin(a0) * r, -h), col); }
}
const CONT = [0xb23a2a, 0x2a5fa0, 0x2f7a4a, 0xd98a1e, 0x8a8f96, 0x6a3a7a, 0xd9d4c4, 0x1f4a4a, 0xa02a4a, 0x3a3f8a].map(hex);
// ship with its length along local Z (bow at +Z)
function ship(k, x, z, yaw, hullCol) {
  const F = k.frame(x, 0, z, yaw), B = (lx, ly, lz, sx, sy, sz, c, top) => { const p = F(lx, ly, lz); k.box(p[0], p[1], p[2], sx, sy, sz, c, yaw, top); };
  B(0, -3, 0, 26, 10.5, 150, hullCol, [0.45, 0.2, 0.15]); B(0, -3, 82, 18, 12, 16, hullCol); B(0, -3, 94, 9, 12.6, 10, hullCol);
  B(0, 7.5, -58, 22, 12, 20, C.white); k.windows(...F(0, 7.5, -58), 22, 20, yaw, 3, { gap: 2.6, lit: 0.6, y0: 1.2, fh: 3.6 }); B(0, 19.5, -58, 26, 0.6, 22, C.white);
  { const p = F(0, 20.1, -62); k.cyl(p[0], p[1], p[2], 2.6, 2.2, 7, C.red, 10); } { const p = F(0, 20.1, -52); k.cyl(p[0], p[1], p[2], 0.15, 0.15, 9, C.white, 5); }
  for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) { const n = 1 + (rnd() * 4 | 0); for (let s2 = 0; s2 < n; s2++) B(-8.4 + j * 5.6, 7.5 + s2 * 2.9, -38 + i * 13.5, 2.5, 2.85, 12.2, pickr(CONT)); }
  k.collide(x, z, 26, 170, yaw, 12);
}
// gantry crane, boom reaching towards local +Z
function crane(k, x, y, z, yaw, col) {
  const F = k.frame(x, y, z, yaw), B = (lx, ly, lz, sx, sy, sz, c) => { const p = F(lx, ly, lz); k.box(p[0], p[1], p[2], sx, sy, sz, c, yaw); };
  for (const [dx, dz] of [[-9, -9], [9, -9], [-9, 9], [9, 9]]) { B(dx, 0, dz, 1.4, 34, 1.4, col); const p = F(dx, 0, dz); addCircle(p[0], p[2], 1, y + 34); }
  B(0, 34, 14, 20, 2.2, 78, col); B(0, 30, 0, 20, 1, 1.2, col); B(-9, 16, 0, 1, 1, 18, col); B(9, 16, 0, 1, 1, 18, col); B(0, 36, -6, 1.2, 12, 1.2, col);
  k.beam(F(0, 48, -6), F(0, 36, 50), 0.5, col); k.beam(F(0, 48, -6), F(0, 36, -24), 0.5, col);
  B(4, 30.5, 20, 4, 3.4, 5, C.white); k.pane(k.frame(...F(4, 30.5, 20), yaw), 0, 2.5, 0, 0.8, 3, 1.6, 'lit');
  for (const dz of [34, 38]) k.beam(F(0, 34, dz), F(0, 12, dz), 0.12, C.dark); B(0, 9.2, 36, 2.5, 2.85, 12.2, pickr(CONT));
  k.glow.quad(F(-1, 33.9, 30), F(1, 33.9, 30), F(1, 33.9, 32), F(-1, 33.9, 32));
}
function wagon(k, x, y, z, type) {   // rolling stock standing on a track that runs along X
  const yaw = Math.PI / 2; for (const dx of [-4.2, 4.2]) { k.box(x + dx, y + 0.15, z, 1.6, 0.7, 2.6, C.dark, yaw); }
  k.box(x, y + 0.85, z, 2.5, 0.35, 12.6, C.dark, yaw);
  if (type === 'box') k.box(x, y + 1.2, z, 2.7, 2.7, 12.2, pickr([C.rust, C.falu, [0.3, 0.4, 0.3], [0.35, 0.35, 0.4]]), yaw);
  else if (type === 'tank') { hcyl(k, x, y + 2.6, z, 1.45, 11.4, pickr([C.white, C.dark, [0.75, 0.75, 0.7]]), yaw); k.box(x, y + 3.9, z, 0.8, 0.5, 0.8, C.steel); }
  else if (type === 'cont') k.box(x, y + 1.2, z, 2.5, 2.85, 12.2, pickr(CONT), yaw);
  else { k.box(x, y + 1.2, z, 2.8, 2.4, 13, [0.9, 0.6, 0.1], yaw); k.box(x + 4.2, y + 3.6, z, 2.8, 1.3, 3.4, [0.9, 0.6, 0.1], yaw); k.windows(x + 4.2, y + 3.6, z, 2.8, 3.4, yaw, 1, { y0: 0.25, h: 0.8, w: 0.9, gap: 1.2, lit: 0.3 }); k.box(x - 1, y + 3.6, z, 0.6, 0.5, 0.6, C.dark); }
  addBox(x - 6.4, z - 1.5, x + 6.4, z + 1.5, y + 4);
}

function port(k) {
  const P = PADS.port, y = P.y;
  dock(k, -2003, 2082, -1999, 2142, y); car('speedboat', -2005.0, 2126, 0); car('motorboat', -1996.6, 2120, 0);   // boats at the quay
  ground('concrete', P.x0, P.z0, P.x1, P.z1, y + 0.1, 8, 1);
  for (const Q of [PADS.pierA, PADS.pierB]) ground('concrete', Q.x0, P.z1, Q.x1, Q.z1, y + 0.1, 8, 1);
  // fence + gate
  k.fence([[P.x1, P.z0], [P.x1, 1748]], 2.6, C.steel, { mesh: true, solid: true, step: 6 }); k.fence([[P.x1, 1772], [P.x1, P.z1 - 40]], 2.6, C.steel, { mesh: true, solid: true, step: 6 });
  k.fence([[P.x0 + 40, P.z0], [P.x1, P.z0]], 2.6, C.steel, { mesh: true, solid: true, step: 6 });
  k.house(-1592, 1738, -Math.PI / 2, 4, 3, 2.6, 0, C.white, C.roofG, { y, noDoor: true });
  for (const s2 of [-1, 1]) { k.box(-1583, y, 1760 + s2 * 11, 0.5, 6, 0.5, C.steel); } k.box(-1583, y + 6, 1760, 0.8, 1.6, 23, C.blue); k.pane(k.frame(-1583, y + 6, 1760, Math.PI / 2), 0, 0.4, 0, 0.2, 20, 1.2, 'glow');
  // rail yard along the north edge
  for (const tz of [1632, 1641, 1650]) { ground('rail', P.x0 + 20, tz - 1.5, -1700, tz + 1.5, y + 0.14, 3); k.box(P.x0 + 20, y, tz, 1, 1.2, 3, C.red); k.box(-1700, y, tz, 1, 1.2, 3, C.red); }
  { let x = -2080; const seq = ['loco', 'tank', 'tank', 'tank', 'box', 'cont', 'cont', 'box', 'tank', 'cont', 'box', 'box']; for (const t of seq) { wagon(k, x, y + 0.15, 1632, t); x += 14.2; }
    x = -2040; for (let i = 0; i < 16; i++) { if (i % 6 !== 5) wagon(k, x, y + 0.15, 1650, pickr(['cont', 'cont', 'box', 'tank'])); x += 14.2; }
    x = -1930; for (let i = 0; i < 7; i++) { wagon(k, x, y + 0.15, 1641, i === 0 ? 'loco' : 'cont'); x += 14.2; } }
  // tank farm (west) inside a bund wall, with pipe runs
  for (let i = 0; i < 3; i++) for (let j = 0; j < 5; j++) { const tx = -2082 + i * 36, tz = 1700 + j * 37, r = 13, h = 12 + ((i + j) % 3) * 3; k.cyl(tx, y, tz, r, r, h, C.white, 18); k.cyl(tx, y + h, tz, r, 2, 1.8, [0.82, 0.82, 0.8], 18); k.beam([tx + r + 0.2, y, tz], [tx + r + 0.2, y + h, tz], 0.3, C.steel); k.box(tx, y + h * 0.55, tz, 0.1, 0.1, 0.1, C.steel); addCircle(tx, tz, r, y + h + 2); if (j < 4) k.beam([tx, y + 0.5, tz + r], [tx, y + 0.5, tz + 37 - r], 0.5, C.steel); }
  for (const [a, b] of [[[-2104, 1680], [-1990, 1680]], [[-1990, 1680], [-1990, 1868]], [[-1990, 1868], [-2104, 1868]]]) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); k.box((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, a[0] === b[0] ? 0.6 : L, 1.2, a[0] === b[0] ? L : 0.6, C.conc); addBox(Math.min(a[0], b[0]) - 0.3, Math.min(a[1], b[1]) - 0.3, Math.max(a[0], b[0]) + 0.3, Math.max(a[1], b[1]) + 0.3, y + 1.2); }
  k.beam([-1990, y + 0.5, 1700], [-1700, y + 0.5, 1670], 0.5, C.steel);
  // container yard: thousands of boxes in blocks with lanes
  for (const z0 of [1684, 1716, 1790, 1822, 1854, 1886, 1918, 1950, 1982, 2014, 2046]) for (let row = 0; row < 6; row++) for (let col = 0; col < 19; col++) {
    if (col % 5 === 4 || rnd() < 0.16 || (z0 > 2040 && row > 2)) continue;
    const x = -1968 + col * 14.2, z = z0 + row * 3, n = 1 + (rnd() * rnd() * 6 | 0), c0 = pickr(CONT);
    for (let s2 = 0; s2 < n; s2++) k.box(x, y + 0.1 + s2 * 2.9, z, 12.2, 2.85, 2.5, rnd() < 0.65 ? c0 : pickr(CONT));
    addBox(x - 6.1, z - 1.25, x + 6.1, z + 1.25, y + n * 2.9);
  }
  for (const Q of [PADS.pierA, PADS.pierB]) for (let i = 0; i < 12; i++) for (const dx of [-14, 0, 14]) {   // boxes waiting on the finger piers
    if (rnd() < 0.3 || (i > 4 && i < 8)) continue; const x = (Q.x0 + Q.x1) / 2 + dx, z = 2100 + i * 15, n = 1 + (rnd() * 3 | 0);
    for (let s2 = 0; s2 < n; s2++) k.box(x, y + 0.1 + s2 * 2.9, z, 2.5, 2.85, 12.2, pickr(CONT)); addBox(x - 1.25, z - 6.1, x + 1.25, z + 6.1, y + n * 2.9);
  }
  for (const z0 of [1890, 1922, 1954, 1986, 2018]) for (let row = 0; row < 6; row++) for (let col = 0; col < 7; col++) {   // empties depot (west)
    if (col === 3 || rnd() < 0.12) continue; const x = -2100 + col * 14.2, z = z0 + row * 3, n = 2 + (rnd() * 5 | 0), c0 = pickr(CONT);
    for (let s2 = 0; s2 < n; s2++) k.box(x, y + 0.1 + s2 * 2.9, z, 12.2, 2.85, 2.5, c0); addBox(x - 6.1, z - 1.25, x + 6.1, z + 1.25, y + n * 2.9);
  }
  for (let i = 0; i < 14; i++) { const tx = -1694 + (i % 7) * 5.5, tz = 1905 + ((i / 7) | 0) * 110; k.box(tx, y + 1.1, tz, 2.5, 0.25, 12.5, C.dark); if (i % 4) k.box(tx, y + 1.35, tz, 2.5, 2.7, 12.2, pickr(CONT)); for (const dz of [-4.5, -3.2, 4.8]) for (const sx2 of [-1, 1]) k.cyl(tx + sx2 * 1.0, y, tz + dz, 0.5, 0.5, 1, C.dark, 8); addBox(tx - 1.3, tz - 6.2, tx + 1.3, tz + 6.2, y + 4); }
  // trailers, straddle carriers, lane markings
  for (let i = 0; i < 9; i++) { const tx = -1690 + i * 5.5, tz = 1726; k.box(tx, y + 1.1, tz, 2.5, 0.25, 12.5, C.dark); if (i % 3) k.box(tx, y + 1.35, tz, 2.5, 2.7, 12.2, pickr(CONT)); for (const dz of [-4.5, -3.2, 4.8]) for (const sx2 of [-1, 1]) k.cyl(tx + sx2 * 1.0, y, tz + dz, 0.5, 0.5, 1, C.dark, 8); addBox(tx - 1.3, tz - 6.2, tx + 1.3, tz + 6.2, y + 4); }
  for (const [sx2, sz2] of [[-1830, 1763], [-1700, 1900], [-1990, 1930], [-1895, 2068]]) { for (const dx of [-2.2, 2.2]) for (const dz of [-5, 5]) k.box(sx2 + dx, y, sz2 + dz, 0.6, 9, 0.6, C.yellow); k.box(sx2, y + 9, sz2, 5.4, 1, 11.4, C.yellow); k.box(sx2, y + 10, sz2 - 4, 2.2, 2, 2.2, C.white); k.box(sx2, y + 4, sz2, 2.5, 2.85, 12.2, pickr(CONT)); k.collide(sx2, sz2, 5.4, 11.4, 0, y + 10); }
  for (let x = P.x0 + 20; x < P.x1 - 10; x += 12) { k.box(x, y + 0.11, 1752, 5, 0.03, 0.3, C.yellow); k.box(x, y + 0.11, 1770, 5, 0.03, 0.3, C.yellow); }
  for (let z = 1680; z < 2070; z += 12) { k.box(-1690, y + 0.11, z, 0.3, 0.03, 5, C.yellow); k.box(-1978, y + 0.11, z, 0.3, 0.03, 5, C.yellow); }
  // sheds + office
  for (const wz of [1672, 1850, 1962]) {
    k.house(-1636, wz, Math.PI / 2, 44, wz === 1672 ? 62 : 70, 10, 4, pickr([[0.62, 0.66, 0.7], [0.7, 0.66, 0.58], [0.55, 0.62, 0.6]]), C.roofB, { y, noWin: true, noDoor: true });
    const F = k.frame(-1636, y + 0.25, wz, Math.PI / 2), hl = wz === 1672 ? 31 : 35; for (const u of [-14, 0, 14]) k.pane(F, 0, hl, u, 0, 8, 6.5, [0.25, 0.27, 0.3]); for (const u of [-18, -6, 6, 18]) k.pane(F, 0, hl, u, 7.6, 3, 1.2, rnd() < 0.6 ? 'lit' : 'dark');
  }
  k.house(-1612, 1790, -Math.PI / 2, 16, 10, 9.6, 0, [0.7, 0.72, 0.75], C.dark, { y, floors: 3, lit: 0.6, gap: 2.8 });
  // cranes on the south quay and on the piers, ships alongside
  crane(k, -1960, y, P.z1 - 14, 0, C.orange); crane(k, -1915, y, P.z1 - 14, 0, C.orange); crane(k, -1725, y, P.z1 - 14, 0, C.blue);
  crane(k, PADS.pierB.x0 + 14, y, 2190, -Math.PI / 2, C.blue); crane(k, PADS.pierA.x1 - 14, y, 2200, Math.PI / 2, C.orange);
  ship(k, PADS.pierB.x0 - 52, 2200, 0, [0.12, 0.14, 0.2]); ship(k, PADS.pierA.x1 + 54, 2190, Math.PI, [0.3, 0.1, 0.1]); ship(k, -1665, P.z1 + 62, Math.PI / 2, [0.1, 0.22, 0.3]);
  // breakwater rocks
  for (const Q of [PADS.bwS, PADS.bwW]) { const n = Q === PADS.bwS ? 90 : 34; for (let i = 0; i < n; i++) { const x = Q.x0 + rnd() * (Q.x1 - Q.x0), z = Q.z0 + rnd() * (Q.z1 - Q.z0), s2 = 2 + rnd() * 3; k.cyl(x + (rnd() - 0.5) * 8, Math.min(getH(x, z), 2.2) - 0.8, z + (rnd() - 0.5) * 8, s2, s2 * 0.35, s2 * 0.8, pickr([[0.4, 0.4, 0.42], [0.5, 0.49, 0.47], [0.33, 0.34, 0.36]]), 6); } }
  { const lx = PADS.bwS.x1 - 6, lz = PADS.bwS.z0 + 7; k.cyl(lx, 2, lz, 1.2, 0.8, 7, C.red, 8); const l = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 6), M.red); l.position.set(lx, 9.4, lz); scene.add(l); addCircle(lx, lz, 1.2, 9); }
  // floodlight masts, bollards, stunt ramps
  for (let lx = -2090; lx <= -1620; lx += 78) for (const lz of [1761, 1905, 2060]) k.lamp(lx + (lz === 1761 ? 6 : 0), lz + (lz === 1761 ? 13 : 0), 18, C.steel, y);
  for (let bx = P.x0 + 10; bx < P.x1; bx += 18) k.cyl(bx, y, P.z1 - 1.5, 0.5, 0.35, 0.9, C.dark, 8);
  ramp(k, P.x0 + 9, 1760, -Math.PI / 2, 16, 7, 4, C.steel); ramp(k, (PADS.pierB.x0 + PADS.pierB.x1) / 2 + 18, PADS.pierB.z1 - 12, 0, 14, 6, 3.6, C.steel);
  for (const [t, x, z, yw] of [['van', -1626, 1806, 0], ['pickup', -1634, 1806, 0], ['van', -1690, 1740, 1.57], ['pickup', -1760, 1745, 1.57], ['sedan', -1604, 1720, 3.14], ['motorcycle', -1880, 1765, 1.57], ['suv', -1700, 2064, 1.57], ['van', -1985, 1880, 0], ['pickup', -2060, 1668, 1.57], ['van', -1812, 2110, 0], ['pickup', -2070, 2090, 0], ['sedan', -1600, 1700, 3.14]]) car(t, x, z, yw);
  pick('rifle', -1846, 2062); pick('armor', -1636, 1808); pick('health', -1596, 1746); pick('smg', -2100, 1762); pick('rocket', -1820, 2290); pick('shotgun', -2060, 2280); pick('health', -1985, 1900);
  path([[-1600, 1762], [-1700, 1762], [-1840, 1762], [-1976, 1762], [-1978, 1900], [-1978, 2064], [-1830, 2066], [-1692, 2064], [-1690, 1900]], true); path([[-1820, 2080], [-1820, 2180], [-1820, 2280]]);
}

function ramp(k, x, z, yaw, len, wid, h, col) {
  const r = addRamp(x, z, yaw, len, wid, h), F = k.frame(x, r.y0, z, yaw), hl = len / 2, hw = wid / 2, top = [col[0] * 1.1, col[1] * 1.1, col[2] * 1.1];
  k.g.quad(F(-hw, 0, -hl), F(hw, 0, -hl), F(hw, h, hl), F(-hw, h, hl), null, top);
  k.g.quad(F(hw, -1, hl), F(-hw, -1, hl), F(-hw, h, hl), F(hw, h, hl), null, col);
  k.g.tri(F(hw, 0, -hl), F(hw, -1, hl), F(hw, h, hl), col); k.g.tri(F(-hw, 0, -hl), F(-hw, h, hl), F(-hw, -1, hl), col);
  for (const s of [-1, 1]) k.beam(F(s * hw, 0.1, -hl), F(s * hw, h + 0.1, hl), 0.14, C.yellow);
}

function beachTown(k) {
  const P = PADS.beach, y = P.y;
  ground('sand', P.x0, 2306, P.x1, P.z1 + 20, y + 0.1, 7, 4); ground('asphalt', -6, 2266, 6, 2296, y + 0.11, 6, 1);
  skin('cobble', { x0: P.x0, z0: 2262, x1: P.x1, z1: 2316 }, 4, 10); paintRect(P.x0, 2262, P.x1, 2295, 3); paintRect(P.x0, 2305, P.x1, 2316, 3);
  // seafront row: hotels, shops, cafés (north side of the promenade, facing the sea)
  const pastel = [hex(0xf2c9a0), hex(0xa8d4e6), hex(0xf0e2a0), hex(0xe8a8a0), hex(0xb8e0c0), hex(0xf4f0e8), hex(0xd8b8e0)];
  for (let x = -300; x <= 300; x += 0) {
    const w = 16 + rnd() * 12; if (Math.abs(x + w / 2) < 16) { x = 16; continue; } if (x + w > 312) break;
    const fl = 2 + (rnd() * 4 | 0), wall = pickr(pastel), cx = x + w / 2, top = k.house(cx, 2279, 0, w - 1.2, 15, fl * 3.2, 0, wall, [0.8, 0.8, 0.78], { floors: fl, lit: 0.7, gap: 3 });
    const F = k.frame(cx, Math.max(getH(cx, 2279), y) + 0.25, 2279, 0), aw = pickr([C.red, C.blue, C.green, C.orange, [0.9, 0.9, 0.9]]);
    k.g.quad(F(-w / 2 + 1, 2.5, 9.6), F(w / 2 - 1, 2.5, 9.6), F(w / 2 - 1, 3.1, 7.5), F(-w / 2 + 1, 3.1, 7.5), null, aw);       // awning
    k.pane(F, 0, 7.5, 0, 3.15, w - 3, 0.7, 'glow');                                                                             // shop sign band
    if (fl > 3) { k.box(cx, top, 2279, 3, 2.2, 3, C.conc); }
    x += w;
  }
  // beach huts, parasols, loungers, volleyball, lifeguard towers
  const hut = [C.red, C.blue, C.yellow, C.green, C.white, hex(0xe88ab0)];
  for (let i = 0; i < 20; i++) { const x = -290 + i * 13; if (Math.abs(x) < 14 || (x > 185 && x < 300)) continue; k.house(x, 2322, 0, 3, 3.4, 2.3, 1.3, pickr(hut), C.white, { y, noWin: true, door: [0.95, 0.95, 0.9] }); }
  for (let i = 0; i < 150; i++) {
    const x = -310 + rnd() * 620, z = 2338 + rnd() * 78; if (Math.abs(x) < 16 || (x > 150 && x < 310 && z < 2400)) continue;
    const c = pickr(hut); k.cyl(x, y, z, 0.05, 0.05, 2.2, C.white, 5, false); k.cyl(x, y + 2.0, z, 1.6, 0.05, 0.55, c, 10, false);
    for (const s of [-1, 1]) { k.box(x + s * 1.2, y + 0.25, z + 0.4, 0.7, 0.12, 1.9, C.white, 0.2 * s); k.box(x + s * 1.2, y + 0.37, z + 0.4, 0.6, 0.06, 1.7, pickr(hut), 0.2 * s); }
  }
  for (const vx of [-120, 90]) { ground('sand', vx - 9, 2352, vx + 9, 2368, y + 0.12, 3); for (const s of [-1, 1]) k.cyl(vx, y, 2360 + s * 5, 0.07, 0.07, 2.5, C.white, 6); k.box(vx, y + 1.5, 2360, 0.04, 1, 10, [0.95, 0.95, 0.95]); for (const [a, b, c2, d] of [[-9, -8, 9, -8], [-9, 8, 9, 8], [-9, -8, -9, 8], [9, -8, 9, 8]]) k.beam([vx + a, y + 0.16, 2360 + b], [vx + c2, y + 0.16, 2360 + d], 0.08, C.blue); }
  for (const lx of [-200, 60, 250]) { for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.beam([lx + dx * 1.3, y, 2408 + dz * 1.3], [lx + dx * 0.9, y + 3, 2408 + dz * 0.9], 0.14, C.white); k.box(lx, y + 3, 2408, 2.4, 0.15, 2.4, C.white); k.house(lx, 2408, 0, 2, 2, 1.9, 0.6, C.white, C.red, { y: y + 2.9, noWin: true, base: C.white }); addCircle(lx, 2408, 1.4, y + 5); }
  for (const bx of [-230, -70, 110]) { k.house(bx, 2334, 0, 7, 4, 2.6, 0.9, C.wood, [0.85, 0.75, 0.45], { y, noWin: true, noDoor: true }); const F = k.frame(bx, y + 0.25, 2334, 0); k.pane(F, 0, 2, 0, 1.1, 5.5, 1.2, C.dark); k.pane(F, 0, 2, 0, 2.35, 5, 0.4, 'glow'); for (let s2 = -2; s2 <= 2; s2++) k.cyl(bx + s2 * 1.3, y, 2337.3, 0.2, 0.2, 0.75, C.red, 6); }   // beach bars
  for (let x = -300; x <= 300; x += 30) { if (Math.abs(x) < 12) continue; k.lamp(x, 2306.5, 5, C.white, y); k.box(x + 6, y, 2309.5, 2, 0.45, 0.5, C.wood); k.box(x + 6, y + 0.45, 2309.25, 2, 0.5, 0.08, C.wood); }
  for (let i = 0; i < 10; i++) { const x = -280 + rnd() * 560; k.box(x, y, 2327.5, 0.45, 2.1, 0.08, pickr(hut), 0.2); }   // surfboards leaning by the huts
  // amusement corner with ferris wheel
  const fx = 240, fz = 2360, R = 21, hub = y + R + 4;
  for (const s of [-1, 1]) { k.beam([fx + s * 3.2, y, fz - 9], [fx + s * 1.2, hub, fz], 0.6, C.white); k.beam([fx + s * 3.2, y, fz + 9], [fx + s * 1.2, hub, fz], 0.6, C.white); addCircle(fx, fz + s * 9, 1.6, y + 8); }
  const wk = new Kit(), cols = [C.red, C.yellow, C.blue, C.green, C.orange, hex(0xb060c0)];
  for (let i = 0; i < 16; i++) {
    const a0 = i / 16 * TAU, a1 = (i + 1) / 16 * TAU, p = (a, r, x) => [x, Math.sin(a) * r, Math.cos(a) * r];
    for (const s of [-1, 1]) { wk.beam(p(a0, R, s), p(a1, R, s), 0.22, C.white); wk.beam(p(a0, 1, s), p(a0, R, s), 0.14, C.white); }
    wk.beam(p(a0, R, -1), p(a0, R, 1), 0.14, C.white); const g0 = p(a0, R, 0); wk.box(0, g0[1] - 2.3, g0[2], 1.6, 1.7, 1.6, cols[i % 6]); wk.glow.quad([-0.6, g0[1] - 0.3, g0[2] - 0.3], [0.6, g0[1] - 0.3, g0[2] - 0.3], [0.6, g0[1] + 0.3, g0[2] + 0.3], [-0.6, g0[1] + 0.3, g0[2] + 0.3]);
  }
  wk.cyl(0, 0, 0, 1.2, 1.2, 0.01, C.red, 8);
  const wheel = new THREE.Group(); wheel.add(new THREE.Mesh(wk.g.build(), M.flat), new THREE.Mesh(wk.glow.build(), M.glow)); wheel.children[0].castShadow = true; wheel.position.set(fx, hub, fz); scene.add(wheel); spinners.push({ o: wheel, axis: 'x', speed: 0.22 });
  k.house(205, 2340, 0, 6, 4, 2.8, 1, C.red, C.white, { y, noWin: true }); k.house(275, 2338, 0, 5, 4, 2.6, 0, C.yellow, C.red, { y, noWin: true });   // ticket booth, kiosk
  k.cyl(190, y, 2385, 5, 5, 0.5, C.blue, 12); k.cyl(190, y + 0.5, 2385, 0.3, 0.3, 4, C.white, 6); k.cyl(190, y + 4, 2385, 5.5, 0.2, 2, C.red, 12, false); addCircle(190, 2385, 5, y + 5);   // carousel
  // pier
  const Q = PADS.pier; ground('planks', Q.x0 + 2, Q.z0, Q.x1 - 2, Q.z1 - 4, Q.y + 0.12, 4, 3);
  for (let z = Q.z0 + 6; z < Q.z1 - 4; z += 8) { for (const s of [-1, 1]) { k.box(s * 9, Q.y, z, 0.2, 1.1, 0.2, C.dwood); k.box(s * 10.5, -6, z, 0.6, Q.y + 6, 0.6, C.dwood); if (z + 8 < Q.z1 - 4) k.beam([s * 9, Q.y + 1.05, z], [s * 9, Q.y + 1.05, z + 8], 0.1, C.dwood); } if (((z - Q.z0) / 8 | 0) % 4 === 1) k.lamp(8.4, z, 4.5, C.dark, Q.y); }
  k.house(-4.5, 2500, Math.PI / 2, 6, 5, 2.8, 1.2, C.white, C.blue, { y: Q.y, lit: 0.9 });
  ramp(k, 3, Q.z1 - 12, 0, 13, 5.5, 3.3, C.wood);
  for (let i = 0; i < 14; i++) plant('palm', -310 + i * 48 + (Math.abs(-310 + i * 48) < 20 ? 30 : 0), 2313, 0.9 + rnd() * 0.3);
  dock(k, 12, 2553, 31, 2557, 2.0); car('motorboat', 26, 2549.6, Math.PI / 2); car('jetski', 23.5, 2560.2, Math.PI / 2); car('jetski', 29.5, 2560.2, Math.PI / 2);   // finger dock off the pier
  car('bicycle', -122, 2304, Math.PI / 2); car('bicycle', 74, 2304.5, -Math.PI / 2); car('bicycle', 196, 2304, Math.PI / 2);
  for (const [t, x, z, yw] of [['sport', -40, 2291, 1.57], ['motorcycle', -52, 2291, 1.57], ['muscle', 40, 2291, 1.57], ['sport', 120, 2291, -1.57], ['quad', -60, 2345, 0.5], ['quad', 80, 2400, 2], ['sedan', -180, 2291, 1.57], ['suv', 210, 2291, -1.57], ['motorcycle', 30, 2420, 0]]) car(t, x, z, yw);
  pick('health', 22, 2318); pick('pistol', -150, 2330); pick('smg', 0, 2585); pick('armor', 262, 2372); pick('shotgun', -250, 2410);
  const b = path([[-290, 2308], [-200, 2308], [-100, 2308], [0, 2308], [100, 2308], [200, 2308], [290, 2308]]); const b2 = path([[0, 2340], [0, 2410], [-3, 2480], [-3, 2560]]); walkPoints[b + 3].links.push(b2); walkPoints[b2].links.push(b + 3);
  path([[-250, 2350], [-150, 2380], [-60, 2360], [60, 2390], [150, 2350]]);
}

function fishing(k) {
  skin('gravel', { cx: 1548, cz: 1958, r: 125 }, 6, 40);
  const P = PADS.fish, y = P.y, col = [C.falu, C.falu, C.yellow, C.white, C.falu, hex(0x3a5a70)];
  const H = [[1500, 1905, 0.9, 9, 7], [1522, 1935, 2.3, 8, 7], [1500, 1950, 0.4, 7, 6], [1528, 1988, 0.8, 9, 7], [1585, 1912, -0.7, 8, 7], [1612, 1938, -1.2, 9, 6], [1560, 2012, 0.2, 7, 6], [1596, 1975, -1.6, 7, 6], [1470, 1930, 1.2, 8, 7], [1440, 1890, 0.9, 8, 6], [1455, 1850, 1.4, 7, 6], [1632, 1900, -0.9, 8, 7], [1520, 2018, 0.5, 7, 6], [1648, 1968, -1.5, 7, 6], [1418, 1955, 1.1, 8, 7]];
  for (const [x, z, yw, sx, sz] of H) k.house(x, z, yw, sx, sz, 2.9, 2.4, pickr(col), pickr([C.roofR, C.roofG]), { chimney: rnd() < 0.7, porch: rnd() < 0.4, lit: 0.7, gap: 2.8 });
  // chapel with spire
  k.house(1470, 1975, 0.5, 8, 14, 5, 3.5, C.white, C.roofG, { lit: 0.8, gap: 3.4, wh: 2.2 }); { const F = k.frame(1470, getH(1470, 1975), 1975, 0.5), p = F(0, 0, 7); k.box(p[0], p[1], p[2], 3.4, 10, 3.4, C.white, 0.5); k.cyl(p[0], p[1] + 10, p[2], 2.6, 0, 6, C.roofG, 4); }
  // boathouses on the shore + jetty with boats
  for (let i = 0; i < 4; i++) k.house(1575 + i * 11, 2030 + (i % 2) * 3, 0, 5, 8, 2.6, 1.6, C.falu, C.roofG, { noWin: true, door: [0.9, 0.9, 0.85] });
  const J = PADS.jettyA; ground('planks', J.x0 + 3, J.z0, J.x1 - 3, J.z1 - 3, J.y + 0.12, 3, 3);
  for (let z = J.z0 + 5; z < J.z1; z += 9) for (const s of [-1, 1]) k.box(1620 + s * 5.2, -4, z, 0.5, J.y + 5, 0.5, C.dwood);
  const boat = (x, yb, z, yaw, c, L = 6) => { const F = k.frame(x, yb, z, yaw); k.box(x, yb, z, 1.9, 0.8, L * 0.7, c, yaw, C.wood); k.g.tri(F(-0.95, 0.8, L * 0.35), F(0.95, 0.8, L * 0.35), F(0, 0.9, L * 0.62), C.wood); k.g.quad(F(0.95, 0, L * 0.35), F(0, 0.1, L * 0.62), F(0, 0.9, L * 0.62), F(0.95, 0.8, L * 0.35), null, c); k.g.quad(F(0, 0.1, L * 0.62), F(-0.95, 0, L * 0.35), F(-0.95, 0.8, L * 0.35), F(0, 0.9, L * 0.62), null, c); if (L > 7) { k.box(x, yb + 0.8, z, 1.5, 1.6, 2, C.white, yaw); k.cyl(x, yb + 2.4, z, 0.05, 0.05, 2.5, C.dark, 4, false); } };
  dock(k, 1618, 2104, 1622, 2176, J.y);   // the jetty stands on the spit: the dock carries on out to deep water
  const slots = [[-4.3, 2132], [4.3, 2145], [-4.3, 2158], [-4.3, 2171], [4.3, 2171]];
  for (let i = 0; i < 7; i++) { const yw = rnd() * 0.3 - 0.15, c = pickr([C.white, C.blue, C.red, C.green, C.yellow]); if (i < 5) boat(1620 + slots[i][0], -0.35, slots[i][1], yw * 0.2, c, i % 3 === 0 ? 9 : 6); }
  car('motorboat', 1623.6, 2132, 0); car('speedboat', 1616.0, 2146, 0); car('jetski', 1623.0, 2158, 0);
  for (let i = 0; i < 4; i++) boat(1540 + i * 7, getH(1540 + i * 7, 2040) + 0.1, 2040, 0.3 * i, pickr([C.white, C.blue, C.red]));
  // drying racks, crates, nets
  for (let i = 0; i < 5; i++) { const x = 1545 + i * 6, z = 1968; for (const s of [-1, 1]) { k.beam([x - 2, getH(x, z), z + s * 0.8], [x - 2, getH(x, z) + 2.2, z], 0.1, C.wood); k.beam([x + 2, getH(x, z), z + s * 0.8], [x + 2, getH(x, z) + 2.2, z], 0.1, C.wood); } k.beam([x - 2, getH(x, z) + 2.2, z], [x + 2, getH(x, z) + 2.2, z], 0.08, C.wood); for (let f = 0; f < 6; f++) k.box(x - 1.6 + f * 0.64, getH(x, z) + 1.55, z, 0.12, 0.6, 0.3, [0.75, 0.7, 0.6]); }
  for (let i = 0; i < 14; i++) { const x = 1560 + rnd() * 60, z = 1995 + rnd() * 20; k.box(x, getH(x, z), z, 0.9, 0.6 + (rnd() < 0.3 ? 0.6 : 0), 0.7, pickr([C.wood, C.blue, C.orange]), rnd() * 3); }
  for (const [lx, lz] of [[1556, 1948], [1590, 1990], [1520, 1915], [1620, 2020], [1620, 2080]]) k.lamp(lx, lz, 4.5, C.dwood);
  car('pickup', 1548, 1934, 2.4); car('van', 1572, 1960, 0.6); car('motorcycle', 1515, 1900, 1); car('sedan', 1600, 1955, -1.2);
  pick('shotgun', 1620, 2100); pick('health', 1476, 1986); pick('pistol', 1562, 2026);
  path([[1500, 1885], [1545, 1940], [1572, 1975], [1600, 2005], [1620, 2020], [1620, 2060], [1620, 2100]]); path([[1545, 1940], [1500, 1962], [1478, 1990]]);
}

function militaryBase(k) {
  const P = PADS.base, y = P.y;
  skin('gravel', { x0: P.x0 - 30, z0: P.z0 - 10, x1: P.x1 + 30, z1: P.z1 + 30 }, 6, 24);
  ground('concrete', P.x0, P.z0, P.x1, P.z1, y + 0.1, 8, 1);
  const f = (a, b) => k.fence([a, b], 3.2, C.army, { mesh: true, solid: true, step: 6 });
  f([P.x0, P.z1], [-9, P.z1]); f([9, P.z1], [P.x1, P.z1]); f([P.x0, P.z0 + 30], [P.x0, P.z1]); f([P.x1, P.z0 + 30], [P.x1, P.z1]);
  for (const [tx, tz] of [[P.x0 + 6, P.z1 - 6], [P.x1 - 6, P.z1 - 6], [P.x0 + 6, P.z0 + 40], [P.x1 - 6, P.z0 + 40]]) {   // watch towers
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.beam([tx + dx * 1.6, y, tz + dz * 1.6], [tx + dx * 1.2, y + 9, tz + dz * 1.2], 0.2, C.army);
    k.box(tx, y + 9, tz, 3.4, 0.2, 3.4, C.army); k.box(tx, y + 9.2, tz, 3.2, 1.1, 3.2, C.army); k.box(tx, y + 11.6, tz, 3.8, 0.2, 3.8, C.dark); k.glow.quad([tx - 0.5, y + 11.5, tz - 0.5], [tx + 0.5, y + 11.5, tz - 0.5], [tx + 0.5, y + 11.5, tz + 0.5], [tx - 0.5, y + 11.5, tz + 0.5]); addCircle(tx, tz, 2, y + 12);
  }
  k.house(-14, P.z1 - 6, 0, 4, 3, 2.6, 0, C.army, C.dark, { y, noDoor: true }); k.beam([-9, y + 1.1, P.z1], [9, y + 1.1, P.z1], 0.18, C.red);   // guard house + barrier (visual)
  for (let i = 0; i < 3; i++) {   // hangars
    const hx = -160 + i * 90, hz = P.z0 + 62; k.house(hx, hz, 0, 46, 40, 9, 6, [0.42, 0.46, 0.4], [0.32, 0.36, 0.32], { y, noWin: true, noDoor: true });
    k.pane(k.frame(hx, y + 0.25, hz, 0), 0, 20, 0, 0, 34, 8, [0.16, 0.18, 0.17]);
  }
  for (let i = 0; i < 4; i++) k.house(-190 + i * 42, P.z1 - 52, 0, 30, 10, 3.2, 1.6, C.army, C.dark, { y, lit: 0.5, gap: 3.6 });   // barracks
  k.house(150, P.z1 - 60, 0, 12, 12, 6.5, 0, C.conc, C.dark, { y, lit: 0.8 }); k.box(150, y + 7, P.z1 - 60, 5, 7, 5, C.conc); k.box(150, y + 14, P.z1 - 60, 7.5, 2.6, 7.5, [0.16, 0.24, 0.3]); k.box(150, y + 16.6, P.z1 - 60, 8.2, 0.3, 8.2, C.conc);   // control tower
  k.windows(150, y + 14, P.z1 - 60, 7.5, 7.5, 0, 1, { y0: 0.4, h: 1.8, w: 1.8, gap: 2.2, lit: 1 });
  k.cyl(205, y, P.z1 - 110, 3, 2.4, 6, C.conc, 10); k.dome(205, y + 6, P.z1 - 110, 5.5, C.white, 12, 5); addCircle(205, P.z1 - 110, 3.2, y + 12);   // radar dome
  for (let i = 0; i < 3; i++) { const tx = 190 + i * 16, tz = P.z0 + 56; k.cyl(tx, y, tz, 5.5, 5.5, 7, C.army, 12); addCircle(tx, tz, 5.6, y + 7); }
  for (let i = 0; i < 2; i++) { const bx = -215 + i * 26, bz = P.z1 - 110; k.box(bx, y, bz, 16, 3, 12, [0.3, 0.38, 0.25]); k.pane(k.frame(bx, y, bz, 0), 0, 6, 0, 0, 4, 2.4, C.dark); addBox(bx - 8, bz - 6, bx + 8, bz + 6, y + 3); }   // bunkers
  for (const hx of [60, 110]) { for (let i = 0; i < 20; i++) { const a = i / 20 * TAU, a2 = (i + 1) / 20 * TAU; k.beam([hx + Math.cos(a) * 9, y + 0.16, P.z1 - 120 + Math.sin(a) * 9], [hx + Math.cos(a2) * 9, y + 0.16, P.z1 - 120 + Math.sin(a2) * 9], 0.12, C.yellow); } k.box(hx - 2, y + 0.12, P.z1 - 120, 0.6, 0.06, 6, C.white); k.box(hx + 2, y + 0.12, P.z1 - 120, 0.6, 0.06, 6, C.white); k.box(hx, y + 0.12, P.z1 - 120, 4, 0.06, 0.6, C.white); car('heli', hx, P.z1 - 120, Math.PI, { police: true }); }
  for (const [lx, lz] of [[-100, P.z1 - 80], [0, P.z1 - 80], [100, P.z1 - 80], [-100, P.z0 + 100], [60, P.z0 + 100]]) k.lamp(lx, lz, 12, C.army, y);
  ground('asphalt', P.x0 + 6, P.z0 + 8, P.x1 - 6, P.z0 + 28, y + 0.13, 6, 1);   // airstrip along the shore
  for (let x = P.x0 + 20; x < P.x1 - 20; x += 16) k.box(x, y + 0.14, P.z0 + 18, 7, 0.03, 0.4, C.white);
  car('jet', P.x0 + 30, P.z0 + 18, Math.PI / 2);
  for (let i = 0; i < 40; i++) { const x = -230 + rnd() * 440, z = P.z0 + 110 + rnd() * 40; if (Math.abs(x) < 14) continue; const n = 1 + (rnd() * 3 | 0); for (let s2 = 0; s2 < n; s2++) k.box(x, y + s2 * 1.1, z, 1.4, 1.05, 1.4, pickr([C.army, C.wood, [0.35, 0.4, 0.3]]), rnd()); addCircle(x, z, 0.9, y + n * 1.1); }   // supply crates
  for (const [sx2, sz2, yw] of [[-30, P.z1 - 14, 0], [30, P.z1 - 14, 0], [-60, P.z1 - 34, 1.57], [60, P.z1 - 34, 1.57]]) { k.box(sx2, y, sz2, 8, 1.1, 1.2, [0.62, 0.56, 0.42], yw); k.box(sx2, y + 1.1, sz2, 7, 0.5, 1, [0.58, 0.52, 0.4], yw); k.collide(sx2, sz2, 8, 1.2, yw, y + 1.6); }   // sandbags
  k.cyl(-24, y, P.z1 - 40, 0.1, 0.07, 11, C.steel, 6, false); k.box(-22.6, y + 9.3, P.z1 - 40, 2.6, 1.6, 0.05, [0.1, 0.3, 0.6]); k.box(-22.6, y + 9.95, P.z1 - 40, 2.6, 0.3, 0.07, C.yellow);   // flag
  for (let i = 0; i < 6; i++) { const ox = 80 + i * 9, oz = P.z1 - 32; k.box(ox, y, oz, 0.3, 1 + (i % 3) * 0.6, 4, C.wood); addBox(ox - 0.2, oz - 2, ox + 0.2, oz + 2, y + 1 + (i % 3) * 0.6); }   // obstacle course
  for (const [t, x, z, yw] of [['suv', -40, P.z1 - 26, 1.57], ['pickup', -60, P.z1 - 26, 1.57], ['pickup', 30, P.z1 - 26, -1.57], ['suv', -150, P.z0 + 96, 0], ['pickup', -70, P.z0 + 96, 0], ['quad', 20, P.z0 + 96, 0]]) car(t, x, z, yw);
  pick('rocket', -215, P.z1 - 101); pick('rifle', -189, P.z1 - 101); pick('armor', 150, P.z1 - 50); pick('smg', -160, P.z0 + 88); pick('health', -100, P.z1 - 44); pick('rocket', 20, P.z0 + 86);
}

function lighthouse(k) {
  const P = PADS.light, x = P.cx, z = P.cz, y = P.y;
  skin('gravel', { cx: x + 6, cz: z, r: 48 }, 6, 22);
  k.cyl(x, y - 2, z, 6.5, 6, 3, C.conc, 14);
  for (let i = 0; i < 6; i++) k.cyl(x, y + 1 + i * 4.2, z, 4.6 - i * 0.36, 4.6 - (i + 1) * 0.36, 4.2, i % 2 ? C.red : C.white, 14, false);
  const ty = y + 26.2; k.cyl(x, ty, z, 3.8, 3.8, 0.4, C.dark, 14); for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; k.box(x + Math.cos(a) * 3.6, ty + 0.4, z + Math.sin(a) * 3.6, 0.08, 1, 0.08, C.dark); }
  k.cyl(x, ty + 0.4, z, 2, 2, 2.6, [0.9, 0.9, 0.7], 10, false, k.glow); k.cyl(x, ty + 3, z, 2.6, 0, 2.4, C.red, 10); addCircle(x, z, 6, ty + 5);
  k.house(x + 16, z + 10, -0.6, 9, 7, 3, 2.4, C.white, C.roofR, { chimney: true, lit: 0.8, gap: 2.8 }); k.house(x + 8, z - 18, 0.4, 5, 4, 2.4, 1.2, C.falu, C.roofG, { noWin: true });
  k.fence([[x - 22, z - 26], [x + 24, z - 28], [x + 30, z + 24], [x - 12, z + 28]], 1.1, C.white);
  const bg = new THREE.ConeGeometry(7, 90, 12, 1, true).translate(0, -45, 0).rotateZ(Math.PI / 2);
  beam = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xfff2c0, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
  const b2 = beam.clone(); b2.rotation.y = Math.PI; const piv = new THREE.Group(); piv.add(beam, b2); piv.position.set(x, ty + 1.7, z); scene.add(piv); spinners.push({ o: piv, axis: 'y', speed: 0.5 }); beam.userData.piv = piv;
  car('motorcycle', x + 20, z - 6, 1); car('sedan', x + 26, z + 2, 2.5); pick('rifle', x - 9, z); pick('health', x + 12, z + 18);
  path([[x + 30, z - 4], [x + 14, z - 2], [x + 6, z + 14], [x + 22, z + 22]], true);
}

function farm(k) {
  const P = PADS.farm, y = P.y;
  const fields = [['cropA', 150, -195, 300, -130], ['cropB', 150, -125, 300, -70], ['cropC', 450, -200, 590, -140], ['cropA', 450, -134, 590, -70], ['cropB', 310, -112, 440, -70]];
  for (const [m, x0, z0, x1, z1] of fields) { ground(m, x0, z0, x1, z1, y + 0.09, 6); k.fence([[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]], 1.1, C.wood, { step: 5 }); }
  ground('dirt', 310, -200, 440, -118, y + 0.08, 6, 2); skin('gravel', { x0: 120, z0: -250, x1: 330, z1: -200 }, 6, 16);
  k.house(338, -180, Math.PI, 12, 9, 5.6, 3, C.white, C.roofR, { y, chimney: true, porch: true, floors: 2, lit: 0.8, gap: 2.8 });       // farmhouse
  const bt = k.house(400, -165, Math.PI / 2, 14, 24, 6, 5, C.falu, C.roofG, { y, noWin: true, noDoor: true });                             // barn
  { const F = k.frame(400, y + 0.25, -165, Math.PI / 2); k.pane(F, 0, 12, 0, 0, 5, 4.6, C.white); k.pane(F, 0, 12, 0, 0.2, 4.4, 4.2, [0.4, 0.1, 0.08]); k.pane(F, 0, 12, 0, 7, 1.6, 1.6, C.white); }
  for (const sx of [424, 432]) { k.cyl(sx, y, -178, 3.4, 3.4, 13, [0.75, 0.77, 0.8], 12); k.dome(sx, y + 13, -178, 3.4, [0.6, 0.62, 0.66], 12, 3); addCircle(sx, -178, 3.4, y + 16); }
  k.house(352, -132, 0, 16, 8, 3.6, 1.4, [0.5, 0.52, 0.5], C.roofG, { y, noWin: true, noDoor: true }); { const F = k.frame(352, y + 0.25, -132, 0); for (const u of [-5, 0, 5]) k.pane(F, 1, 4, u, 0, 4, 3.2, C.dark); }   // machine shed
  for (let i = 0; i < 16; i++) { const x = 320 + rnd() * 110, z = -112 + rnd() * 36; k.cyl(x, y, z, 0.8, 0.8, 1.25, [0.82, 0.72, 0.4], 8); }
  for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) k.cyl(382 + j * 1.7, y, -140 + i * 1.7, 0.8, 0.8, 1.25, [0.82, 0.72, 0.4], 8);
  { const sx = 225, sz = -160; k.beam([sx, y, sz], [sx, y + 2.2, sz], 0.1, C.wood); k.beam([sx - 0.9, y + 1.7, sz], [sx + 0.9, y + 1.7, sz], 0.08, C.wood); k.box(sx, y + 1.2, sz, 0.6, 0.8, 0.3, C.red); k.cyl(sx, y + 2.1, sz, 0.22, 0.2, 0.3, [0.9, 0.8, 0.5], 6); }   // scarecrow
  { const wx = 318, wz = -150; for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.beam([wx + dx * 1.4, y, wz + dz * 1.4], [wx + dx * 0.3, y + 10, wz + dz * 0.3], 0.12, C.steel); const wk = new Kit(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; wk.beam([0, 0, 0], [Math.cos(a) * 2.2, Math.sin(a) * 2.2, 0], 0.3, C.steel); } const fan = new THREE.Mesh(wk.g.build(), M.flat); fan.position.set(wx, y + 10.2, wz + 0.5); scene.add(fan); spinners.push({ o: fan, axis: 'z', speed: 1.6 }); addCircle(wx, wz, 1.2, y + 10); }   // wind pump
  for (const [lx, lz] of [[330, -160], [385, -190], [370, -140]]) k.lamp(lx, lz, 5, C.wood, y);
  car('pickup', 362, -190, 1.2); car('quad', 372, -150, 0.3); car('sedan', 325, -195, 1.57); car('pickup', 345, -122, 0);
  pick('shotgun', 400, -146); pick('health', 338, -166); pick('pistol', 428, -168);
  for (let i = 0; i < 8; i++) plant('tree_oak', 312 + i * 18, -206, 0.9 + rnd() * 0.3);
  path([[338, -172], [360, -160], [392, -150], [420, -168], [380, -190]], true);
}

function racetrack(k) {
  const rd = roads.find(r => r.closed && r.width === 15); if (!rd) return; const S = rd.S, n = S.length;
  let area = 0; for (let i = 0; i < n; i++) { const a = S[i], b = S[(i + 1) % n]; area += a.x * b.z - b.x * a.z; }
  const out = area > 0 ? -1 : 1;   // sign that points left-normal to the outside
  for (let i = 0; i < n; i++) {
    const a = S[(i - 1 + n) % n], p = S[i], b = S[(i + 1) % n]; let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; const nx = -tz, nz = tx;
    const q = S[(i + 1) % n], y = Math.max(getH(p.x, p.z), getH(q.x, q.z)) + 0.2, col = i % 2 ? C.red : C.white;
    for (const s of [-1, 1]) { const e0 = 6.6, e1 = 8.1; k.g.quad([p.x + nx * s * e0, y, p.z + nz * s * e0], [p.x + nx * s * e1, y, p.z + nz * s * e1], [q.x + nx * s * e1, y, q.z + nz * s * e1], [q.x + nx * s * e0, y, q.z + nz * s * e0], null, col); }
    // tyre / armco barrier on the outside, with a gap at the access road
    const bx = p.x + nx * out * 13, bz = p.z + nz * out * 13;
    if (Math.hypot(p.x - 480, p.z + 330) > 45) { const by = getH(bx, bz); k.box(bx, by, bz, 1.1, 0.9, l * 0.52, i % 2 ? C.red : C.white, Math.atan2(tx, tz)); addCircle(bx, bz, 0.8, by + 0.9); const q2x = (bx + S[(i + 1) % n].x + nx * out * 13) / 2, q2z = (bz + S[(i + 1) % n].z + nz * out * 13) / 2; addCircle(q2x, q2z, 0.8, by + 0.9); }
  }
  // main straight furniture: grandstand (outside), pit building (inside), start gantry
  const gy = getH(715, -252);
  for (let t = 0; t < 7; t++) k.box(715, gy, -264 + t * 2.2, 110, 1.1 + t * 1.1, 2.3, t % 2 ? [0.3, 0.4, 0.6] : [0.25, 0.33, 0.5]);
  k.box(715, gy, -248.4, 110, 13, 1.6, C.conc); k.box(715, gy + 13, -257, 112, 0.5, 19, C.white); for (let x = -50; x <= 50; x += 20) k.box(715 + x, gy + 8.8, -251, 0.4, 4.3, 0.4, C.steel); addBox(660, -265.5, 770, -247.5, gy + 13);
  skin('asphalt', { x0: 632, z0: -356, x1: 770, z1: -316 }, 6, 10); skin('gravel', { x0: 640, z0: -276, x1: 800, z1: -238 }, 6, 10); skin('gravel', { x0: 470, z0: -318, x1: 540, z1: -270 }, 6, 14);
  const py = getH(700, -336); k.house(700, -340, 0, 96, 12, 4.2, 0, C.white, C.dark, { y: py, noDoor: true, lit: 0.7, gap: 6 }); { const F = k.frame(700, py + 0.25, -340, 0); for (let u = -42; u <= 42; u += 12) k.pane(F, 0, 6, u, 0, 8, 3.2, [0.18, 0.2, 0.24]); k.pane(F, 0, 6, 0, 4.4, 60, 1, 'glow'); }
  ground('concrete', 648, -333, 752, -322, py + 0.12, 6, 1);
  { const p = S.reduce((b, s) => Math.hypot(s.x - 640, s.z + 300) < Math.hypot(b.x - 640, b.z + 300) ? s : b), y = getH(p.x, p.z); k.box(p.x, y, p.z - 10, 0.6, 8, 0.6, C.steel); k.box(p.x, y, p.z + 10, 0.6, 8, 0.6, C.steel); k.box(p.x, y + 7, p.z, 1.2, 1.4, 21, C.dark); for (let i = 0; i < 10; i++) k.box(p.x + 0.65, y + 7.2 + (i % 2) * 0.5, p.z - 9 + i * 2, 0.06, 0.5, 2, C.white); addCircle(p.x, p.z - 10, 0.5, y + 8); addCircle(p.x, p.z + 10, 0.5, y + 8); for (let i = 0; i < 5; i++) k.glow.quad([p.x - 0.7, y + 7.1, p.z - 4 + i * 2 - 0.4], [p.x - 0.7, y + 7.1, p.z - 4 + i * 2 + 0.4], [p.x - 0.7, y + 7.9, p.z - 4 + i * 2 + 0.4], [p.x - 0.7, y + 7.9, p.z - 4 + i * 2 - 0.4]); }
  for (const [lx, lz] of [[600, -258], [830, -262], [1030, -470], [600, -660], [760, -500], [440, -420]]) k.lamp(lx, lz, 14, C.steel);
  for (let i = 0; i < 5; i++) car(['sport', 'sport', 'muscle', 'sport', 'motorcycle'][i], 660 + i * 16, -328, Math.PI / 2);
  car('motorcycle', 752, -328, 1.57); car('sedan', 500, -300, 0.4); car('suv', 508, -292, 0.4); car('van', 640, -270, 1.57); clears.push({ x0: 630, x1: 800, z0: -275, z1: -240 });
  ramp(k, 780, -420, 0.6, 12, 6, 3, C.red);
  pick('armor', 700, -349); pick('health', 660, -330); pick('smg', 715, -269);
  path([[660, -269], [715, -269], [770, -269]]); path([[650, -332], [700, -332], [750, -332]]);
}

function desertTown(k) {
  const P = PADS.desert, x = P.cx, z = P.cz, y = P.y;
  skin('dirt', { cx: x, cz: z, r: 135 }, 7, 45);
  ground('dirt', x - 100, z - 7, x + 95, z + 7, y + 0.08, 6, 2);
  // gas station
  { const gx = x - 40, gz = z - 30; ground('concrete', gx - 16, gz - 12, gx + 16, gz + 14, y + 0.1, 6, 1);
    for (const [dx, dz] of [[-10, -4], [10, -4], [-10, 6], [10, 6]]) k.box(gx + dx, y, gz + dz, 0.5, 5, 0.5, C.white);
    k.box(gx, y + 5, gz + 1, 26, 0.9, 16, C.red, 0, C.white); k.glow.quad([gx - 11, y + 4.98, gz - 5], [gx + 11, y + 4.98, gz - 5], [gx + 11, y + 4.98, gz + 7], [gx - 11, y + 4.98, gz + 7]);
    for (const dx of [-5, 5]) { k.box(gx + dx, y, gz + 1, 1.2, 0.25, 6, C.conc); for (const dz of [-1.4, 1.6]) { k.box(gx + dx, y + 0.25, gz + dz, 0.8, 1.7, 0.6, C.red); addCircle(gx + dx, gz + dz, 0.6, y + 2); } }
    k.house(gx, gz - 20, 0, 18, 8, 3.4, 0, C.white, C.red, { y, lit: 1, gap: 3 }); k.pane(k.frame(gx, y + 0.25, gz - 20, 0), 0, 4, 0, 3.5, 14, 0.9, 'glow');
    k.box(gx + 24, y, gz + 14, 0.5, 12, 0.5, C.steel); k.box(gx + 24, y + 9, gz + 14, 5, 3, 0.5, C.red); k.glow.quad([gx + 22, y + 9.5, gz + 14.3], [gx + 26, y + 9.5, gz + 14.3], [gx + 26, y + 11.5, gz + 14.3], [gx + 22, y + 11.5, gz + 14.3]); addCircle(gx + 24, gz + 14, 0.4, y + 12);
    car('muscle', gx - 5, gz + 4, 0); car('pickup', gx + 8, gz - 10, 1.57); pick('health', gx, gz - 14); }
  // motel (L-shape) with pool
  { const mx = x + 40, mz = z - 44; k.house(mx, mz, 0, 44, 8, 3.2, 0, hex(0xe8c9a0), hex(0x2a8a8a), { y, lit: 0.6, gap: 4.4 }); k.house(mx + 26, mz + 18, Math.PI / 2, 28, 8, 3.2, 0, hex(0xe8c9a0), hex(0x2a8a8a), { y, lit: 0.6, gap: 4.4 });
    ground('concrete', mx - 14, mz + 9, mx + 14, mz + 27, y + 0.1, 4, 3); k.box(mx, y + 0.02, mz + 18, 16, 0.15, 8, hex(0x49b5d9));
    k.box(mx - 26, y, mz + 12, 0.4, 9, 0.4, C.steel); k.box(mx - 26, y + 6, mz + 12, 0.4, 3, 6, hex(0x2a8a8a)); k.glow.quad([mx - 26.3, y + 6.4, mz + 9.5], [mx - 26.3, y + 6.4, mz + 14.5], [mx - 26.3, y + 8.6, mz + 14.5], [mx - 26.3, y + 8.6, mz + 9.5]); addCircle(mx - 26, mz + 12, 0.4, y + 9);
    car('sedan', mx - 10, mz + 34, 1.57); car('van', mx + 6, mz + 34, 1.57); pick('pistol', mx + 20, mz + 6); }
  // diner
  k.house(x - 45, z + 26, Math.PI, 16, 7, 3, 0, [0.8, 0.82, 0.85], C.red, { y, lit: 1, gap: 2.2, ww: 1.7, wh: 1.4 }); k.pane(k.frame(x - 45, y + 0.25, z + 26, Math.PI), 0, 3.5, 0, 3.1, 10, 1, 'glow');
  for (let i = 0; i < 6; i++) { const hx = x - 78 + i * 31, hz = z - 80 - (i % 2) * 8; if (i === 3) continue; k.house(hx, hz, 0, 9, 8, 3, 0, pickr([hex(0xd9b48a), hex(0xc9a070), hex(0xe6d2b0)]), [0.55, 0.4, 0.3], { y, lit: 0.6, gap: 2.8 }); }
  // trailer park
  for (let i = 0; i < 7; i++) { const tx = x + 8 + (i % 4) * 17, tz = z + 28 + ((i / 4) | 0) * 22, yw = 0.15 * ((i % 3) - 1); k.box(tx, y + 0.6, tz, 9, 2.6, 3, i % 2 ? [0.88, 0.88, 0.84] : [0.7, 0.8, 0.82], yw + 1.57, [0.75, 0.75, 0.72]); k.box(tx, y + 1.2, tz, 9.05, 0.35, 3.05, pickr([C.blue, C.red, C.green]), yw + 1.57); k.windows(tx, y + 0.6, tz, 9, 3, yw + 1.57, 1, { y0: 1.1, h: 0.8, gap: 2.6, lit: 0.5 }); for (const s of [-1, 1]) k.box(tx, y, tz + s * 3, 0.6, 0.6, 0.6, C.conc); k.collide(tx, tz, 9, 3, yw + 1.57, y + 3.2); }
  { const wx = x + 80, wz = z + 30; for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.beam([wx + dx * 3, y, wz + dz * 3], [wx + dx * 2, y + 11, wz + dz * 2], 0.25, C.rust); k.cyl(wx, y + 11, wz, 3.6, 3.6, 4.5, C.rust, 12); k.cyl(wx, y + 15.5, wz, 3.6, 0, 1.6, [0.4, 0.24, 0.14], 12); addCircle(wx, wz, 3, y + 16); }   // water tower
  // scrapyard
  { const sx = x - 75, sz = z + 62; k.fence([[sx - 22, sz - 18], [sx + 22, sz - 18], [sx + 22, sz + 18], [sx - 22, sz + 18], [sx - 22, sz - 6]], 2.4, C.rust, { mesh: true, solid: true, step: 4 });
    for (let i = 0; i < 22; i++) { const cx = sx - 17 + rnd() * 34, cz = sz - 13 + rnd() * 26, n = 1 + (rnd() * 3 | 0), yw = rnd() * 3; for (let s = 0; s < n; s++) { const c = pickr([C.rust, C.blue, C.red, C.white, C.dark, C.yellow]); k.box(cx, y + s * 1.15, cz, 1.8, 0.7, 4.2, c, yw + s * 0.2); k.box(cx, y + s * 1.15 + 0.7, cz, 1.6, 0.45, 2, [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7], yw + s * 0.2); } addCircle(cx, cz, 1.6, y + n * 1.15); }
    pick('shotgun', sx, sz); car('quad', sx + 28, sz - 8, 0.4); }
  for (const [lx, lz] of [[x - 70, z + 9], [x - 10, z - 9], [x + 50, z + 9], [x + 90, z - 9]]) k.lamp(lx, lz, 6.5, C.wood, y);
  car('motorcycle', x - 60, z + 14, 0.2); car('motorcycle', x - 56, z + 15, 0.2); car('quad', x + 70, z - 12, 1.2); pick('smg', x + 62, z - 30);
  for (let i = 0; i < 14; i++) { const a = rnd() * TAU, r = 60 + rnd() * 60; plant(rnd() < 0.7 ? 'cactus' : 'rock', x + Math.cos(a) * r, z + Math.sin(a) * r, 0.8 + rnd() * 0.5); }
  path([[x - 90, z + 9], [x - 40, z + 9], [x + 10, z + 9], [x + 60, z + 9]]); path([[x - 40, z - 9], [x - 40, z - 22], [x + 20, z - 36], [x + 40, z - 26]]);
}

function mountainTop(k) {
  const P = PADS.top, x = P.cx, z = P.cz, y = P.y;
  skin('concrete', { cx: x, cz: z, r: 40 }, 6, 16); skin('gravel', { cx: -805, cz: -885, r: 45 }, 6, 25);
  k.cyl(x - 6, y, z - 4, 8.5, 8.5, 5, C.white, 16); k.dome(x - 6, y + 5, z - 4, 8.5, [0.85, 0.87, 0.9], 16, 5); k.box(x - 6, y + 9, z - 4, 2.2, 5, 9, C.dark, 0.6); addCircle(x - 6, z - 4, 8.6, y + 14);
  k.house(x + 12, z + 12, 0.8, 9, 7, 3, 2.6, C.wood, C.roofG, { y, chimney: true, lit: 0.8, gap: 2.8 });
  { const mx = x + 14, mz = z - 14, Hh = 46; for (let s = 0; s < 4; s++) { const dx = s < 2 ? -1 : 1, dz = s % 2 ? -1 : 1; k.beam([mx + dx * 2, y, mz + dz * 2], [mx + dx * 0.25, y + Hh, mz + dz * 0.25], 0.2, s % 2 ? C.red : C.white); }
    for (let h = 4; h < Hh; h += 4) { const r = 2 - 1.75 * h / Hh, r2 = 2 - 1.75 * (h + 4) / Hh; k.beam([mx - r, y + h, mz - r], [mx + r2, y + h + 4, mz - r2], 0.1, C.steel); k.beam([mx + r, y + h, mz + r], [mx - r2, y + h + 4, mz + r2], 0.1, C.steel); k.beam([mx - r, y + h, mz + r], [mx + r, y + h, mz + r], 0.1, C.steel); k.beam([mx - r, y + h, mz - r], [mx + r, y + h, mz - r], 0.1, C.steel); }
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 6), M.red); l.position.set(mx, y + Hh + 0.5, mz); scene.add(l); for (const a of [0.5, 2.6, 4.4]) k.cyl(mx + Math.cos(a) * 1.6, y + 30 + a * 2, mz + Math.sin(a) * 1.6, 1.1, 0.2, 0.5, C.white, 8); addCircle(mx, mz, 2.2, y + Hh); }
  const rail = []; for (let i = 0; i <= 10; i++) { const a = 1.9 + i / 10 * 3.2; rail.push([x + Math.cos(a) * 28, z + Math.sin(a) * 28]); } k.fence(rail, 1.1, C.steel, { step: 3, solid: true });
  for (const a of [2.4, 3.4, 4.4]) { const bx = x + Math.cos(a) * 24, bz = z + Math.sin(a) * 24; k.box(bx, y, bz, 2, 0.45, 0.5, C.wood, -a + 1.57); k.cyl(bx + 2, y, bz + 1, 0.06, 0.06, 1.4, C.steel, 5); k.box(bx + 2, y + 1.4, bz + 1, 0.25, 0.25, 0.5, C.dark, -a); }
  k.lamp(x + 4, z + 4, 5, C.steel, y);
  car('quad', x + 20, z - 2, 2.2); car('suv', x + 22, z + 4, 2.2); car('motorcycle', x - 16, z + 16, 0.5);
  pick('rocket', x - 20, z + 6); pick('rifle', x + 8, z - 20); pick('health', x + 14, z + 6);
  // ski / mountain cabins at the switchback below
  for (const [cx, cz, yw] of [[-812, -862, 2.2], [-828, -900, 1.2], [-780, -905, 3]]) { k.house(cx, cz, yw, 7, 8, 1.2, 5.5, C.wood, C.dwood, { chimney: true, lit: 0.9, gap: 2.4 }); clears.push({ x: cx, z: cz, r: 9 }); }
  car('suv', -800, -888, 1); pick('armor', -805, -872);
}

// vertex-coloured skin laid exactly on the terrain triangles (same 16 m grid + diagonal), for bare rock / gravel areas
function drape(cx, cz, r, colFn) {
  const g = new Geo(), C16 = 16, i0 = Math.floor((cx - r + HALF) / C16), i1 = Math.ceil((cx + r + HALF) / C16), j0 = Math.floor((cz - r + HALF) / C16), j1 = Math.ceil((cz + r + HALF) / C16);
  const P = (i, j) => { const x = i * C16 - HALF, z = j * C16 - HALF; return [x, getH(x, z) + 0.14, z]; };
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const x = (i + 0.5) * C16 - HALF, z = (j + 0.5) * C16 - HALF, d = Math.hypot(x - cx, z - cz); if (d > r) continue;
    const a = P(i, j), b = P(i, j + 1), c = P(i + 1, j), e = P(i + 1, j + 1);
    g.tri(a, b, c, colFn(x - 3, z - 3, (a[1] + b[1] + c[1]) / 3, d)); g.tri(c, b, e, colFn(x + 3, z + 3, (c[1] + b[1] + e[1]) / 3, d));
  }
  const m = new THREE.Mesh(g.build(), M.drape); m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m);
}
function quarry(k) {
  const x = PADS.quarry.cx, z = PADS.quarry.cz, y = getH(x, z);
  drape(x, z, 178, (px, pz, h, d) => { const band = ((h - 36) / 7) % 1, v = 0.52 + 0.16 * ((Math.sin(px * 0.31) * Math.cos(pz * 0.27) + 1) / 2) + (band > 0.25 && band < 0.9 ? -0.1 : 0.06); return d < 62 ? [v * 1.05, v * 0.98, v * 0.86] : [v, v * 0.96, v * 0.9]; });
  k.house(x + 30, z + 20, 0.4, 9, 3.5, 2.7, 0, C.yellow, C.dark, { lit: 0.8, gap: 2.6 });
  { const a = [x - 30, getH(x - 30, z - 20) + 0.5, z - 20], b = [x + 5, y + 11, z - 30]; k.beam(a, b, 1.2, C.steel); for (let t = 0.1; t < 1; t += 0.22) { const px = a[0] + (b[0] - a[0]) * t, py = a[1] + (b[1] - a[1]) * t, pz = a[2] + (b[2] - a[2]) * t; k.box(px, getH(px, pz), pz, 0.4, py - getH(px, pz), 0.4, C.steel); }
    k.box(x + 9, y, z - 31, 7, 9, 7, C.rust); k.cyl(x + 9, y + 9, z - 31, 2.5, 4.5, 3, C.steel, 8); addBox(x + 5.5, z - 34.5, x + 12.5, z - 27.5, y + 9); }
  for (let i = 0; i < 9; i++) { const a = rnd() * TAU, r = 15 + rnd() * 40, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, s = 3 + rnd() * 5; if (Math.hypot(px - x - 30, pz - z - 20) < 12) continue; k.cyl(px, getH(px, pz) - 0.3, pz, s, 0.4, s * 0.75, pickr([[0.55, 0.53, 0.5], [0.62, 0.58, 0.5], [0.45, 0.44, 0.43]]), 9, false); addCircle(px, pz, s * 0.55, getH(px, pz) + s * 0.5); }
  ramp(k, x - 5, z + 25, 1.6, 12, 6, 3.2, C.rust); k.lamp(x + 22, z + 12, 9, C.steel);
  car('pickup', x + 22, z + 28, 2); car('pickup', x + 12, z + 34, 2.4); car('quad', x - 20, z + 8, 0); pick('shotgun', x + 34, z + 26); pick('armor', x + 9, z - 22);
}

function lake(k) {
  const x = PADS.lake.cx, z = PADS.lake.cz;
  skin('gravel', { cx: x - 112, cz: z + 6, r: 48 }, 6, 30);
  for (const a of [2.75, 3.2, 3.7, 4.25]) { const r = 108, cx = x + Math.cos(a) * r, cz = z + Math.sin(a) * r; k.house(cx, cz, Math.atan2(x - cx, z - cz), 7, 6, 2.7, 2.2, pickr([C.falu, C.wood, C.yellow]), C.roofG, { chimney: true, porch: true, lit: 0.8, gap: 2.6 }); clears.push({ x: cx, z: cz, r: 10 }); }
  // jetties are platforms (addRamp with zero slope) so you can walk out on them
  for (const a of [3.0, 3.95]) { const sx = x + Math.cos(a) * 80, sz = z + Math.sin(a) * 80, yaw = Math.atan2(-Math.cos(a), -Math.sin(a)), mx = x + Math.cos(a) * 71, mz = z + Math.sin(a) * 71; const r = addRamp(mx, mz, yaw, 20, 2.6, 0); r.y0 = Math.max(r.y0, 0.7); const F = k.frame(mx, r.y0, mz, yaw); k.g.quad(F(-1.3, 0, 10), F(1.3, 0, 10), F(1.3, 0, -10), F(-1.3, 0, -10), null, C.wood); for (let l = -8; l <= 9; l += 4) for (const s of [-1, 1]) { const p = F(s * 1.3, 0, l); k.box(p[0], -3, p[2], 0.25, r.y0 + 3.4, 0.25, C.dwood); }
    const p = F(2.4, 0, 6); k.box(p[0], -0.3, p[2], 1.4, 0.6, 3.4, pickr([C.red, C.blue, C.white]), yaw, C.wood); if (a === 3.0) { const q = F(-2.6, 0, 4); car('jetski', q[0], q[2], yaw); } }
  { const fx = x - 96, fz = z + 30, y = getH(fx, fz); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; k.box(fx + Math.cos(a) * 0.7, y, fz + Math.sin(a) * 0.7, 0.3, 0.25, 0.3, C.conc); } k.cyl(fx, y + 0.1, fz, 0.35, 0.05, 0.7, [1, 0.6, 0.15], 6, false, k.glow); for (const a of [0.5, 2.5, 4.5]) k.box(fx + Math.cos(a) * 2.2, y, fz + Math.sin(a) * 2.2, 1.6, 0.4, 0.4, C.dwood, -a + 1.57); }
  car('quad', x - 122, z - 6, 1); car('motorcycle', x - 128, z + 20, 0.4); car('pickup', x - 134, z + 4, 1.4); pick('health', x - 100, z + 24); pick('pistol', x - 82, z - 12);
  path([[x - 118, z + 36], [x - 110, z - 4], [x - 96, z - 44], [x - 60, z - 88]]);
}

function camp(k) {
  skin('dirt', { cx: 480, cz: -1850, r: 62 }, 7, 34);
  const x = 480, z = -1850, cols = [C.orange, C.blue, C.green, C.red, C.yellow, hex(0x7a45a5)];
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + 0.3, r = 16 + (i % 3) * 7, tx = x + Math.cos(a) * r, tz = z + Math.sin(a) * r, y = getH(tx, tz), yaw = -a, F = k.frame(tx, y, tz, yaw), c = cols[i % 6];
    k.g.quad(F(1.3, 0, 1.6), F(1.3, 0, -1.6), F(0, 1.5, -1.6), F(0, 1.5, 1.6), null, c); k.g.quad(F(-1.3, 0, -1.6), F(-1.3, 0, 1.6), F(0, 1.5, 1.6), F(0, 1.5, -1.6), null, [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8]); k.g.tri(F(1.3, 0, -1.6), F(-1.3, 0, -1.6), F(0, 1.5, -1.6), [c[0] * 0.6, c[1] * 0.6, c[2] * 0.6]); addCircle(tx, tz, 1.2, y + 1.4); }
  { const y = getH(x, z); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; k.box(x + Math.cos(a) * 0.8, y, z + Math.sin(a) * 0.8, 0.35, 0.28, 0.35, C.conc); } k.cyl(x, y + 0.1, z, 0.45, 0.05, 0.9, [1, 0.6, 0.15], 6, false, k.glow); for (const a of [0, 1.6, 3.1, 4.7]) k.box(x + Math.cos(a) * 2.6, y, z + Math.sin(a) * 2.6, 2, 0.4, 0.45, C.dwood, -a + 1.57); }
  for (const [dx, dz, yw] of [[30, 6, 0.3], [34, -8, 0.5], [-30, 14, 1.9]]) { const cx = x + dx, cz = z + dz, y = getH(cx, cz); k.box(cx, y + 0.5, cz, 2.3, 2.2, 5.5, C.white, yw, [0.85, 0.85, 0.8]); k.box(cx, y + 1.1, cz, 2.35, 0.3, 5.55, pickr([C.blue, C.orange]), yw); k.windows(cx, y + 0.5, cz, 2.3, 5.5, yw, 1, { y0: 0.9, h: 0.7, gap: 2.2, lit: 0.8, sides: [2, 3] }); k.collide(cx, cz, 2.3, 5.5, yw, y + 2.8); }
  for (const [dx, dz] of [[12, -22], [-18, -18], [20, 24]]) { const tx = x + dx, tz = z + dz, y = getH(tx, tz); k.box(tx, y + 0.7, tz, 1.8, 0.08, 0.8, C.wood); for (const s of [-1, 1]) { k.box(tx, y + 0.4, tz + s * 0.75, 1.8, 0.07, 0.3, C.wood); k.box(tx + s * 0.7, y, tz, 0.08, 0.7, 1.6, C.dwood); } }
  k.house(x - 40, z - 14, 0.7, 3.2, 2.6, 2.3, 0.7, C.green, C.roofG, { noWin: true }); k.lamp(x - 12, z + 30, 4.5, C.wood);
  car('suv', x - 26, z + 30, 2.6); car('quad', x + 6, z + 34, 0.4); car('quad', x + 12, z + 36, 0.5); car('motorcycle', x + 40, z + 16, 1); pick('pistol', x + 4, z - 6); pick('health', x - 38, z - 8); pick('rifle', x + 36, z + 0);
  path([[x - 24, z + 26], [x - 6, z + 6], [x + 10, z - 12], [x + 28, z + 2]], true);
}

function windFarm(k) {
  const T = [[2560, 520], [2700, 640], [2580, 780], [2740, 900], [2600, 1040], [2760, 1160], [2880, 760], [1688, -610], [1640, -700], [1760, -690]];
  const bk = new Kit(); for (let b = 0; b < 3; b++) { const a = b / 3 * TAU; bk.beam([0, 0, 0], [Math.cos(a) * 30, Math.sin(a) * 30, 0], 1.6, C.white); } bk.cyl(0, -1, 0, 1.6, 1.6, 2, C.white, 8);
  const bg = bk.g.build();
  for (const [x, z] of T) {
    const y = Math.max(getH(x, z), -8), H = 68 + (y < 0 ? -y : 0), yaw = 0.6;
    k.cyl(x, y, z, 2.3, 1.3, H, C.white, 10, false); if (y < 0.5) k.cyl(x, y, z, 3.2, 3.2, 2.5 - y, C.yellow, 10);
    k.box(x, y + H, z, 2.6, 2.6, 7, C.white, yaw); addCircle(x, z, 2.4, y + H);
    const rot = new THREE.Mesh(bg, M.flat); rot.position.set(x + Math.sin(yaw) * 4.2, y + H + 1.3, z + Math.cos(yaw) * 4.2); rot.rotation.order = 'YXZ'; rot.rotation.y = yaw; rot.rotation.z = rnd() * 6; scene.add(rot); spinners.push({ o: rot, axis: 'z', speed: 0.9 + rnd() * 0.4 });
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.5, 6, 5), M.red); l.position.set(x, y + H + 3, z); scene.add(l);
  }
  k.house(1700, -655, 0.4, 6, 4, 2.6, 0, C.conc, C.dark, { lit: 0.5 }); car('pickup', 1712, -648, 0.6); car('quad', 1694, -640, 0); pick('smg', 1704, -662);
  for (const [x, z] of T.slice(7)) clears.push({ x, z, r: 8 });
}

// things that run along the whole road network: utility poles + wires, billboards, guard rails, stunt ramps
function roadside(k) {
  const ring = roads[0].S, n = ring.length, tops = [];
  for (let i = 0; i < n; i += 5) {
    const a = ring[(i - 1 + n) % n], p = ring[i], b = ring[(i + 1) % n]; let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    let ox = p.x, oz = p.z; const r = Math.hypot(ox, oz); ox /= r; oz /= r; const x = p.x + ox * 12.5, z = p.z + oz * 12.5, y = getH(x, z);
    if (y < 1.5 || nearPad(x, z, 25)) { tops.push(null); continue; }
    k.cyl(x, y - 0.3, z, 0.16, 0.11, 9.3, C.dwood, 6, false); k.beam([x - tx * 1.2, y + 8.4, z - tz * 1.2], [x + tx * 1.2, y + 8.4, z + tz * 1.2], 0.14, C.dwood); addCircle(x, z, 0.22, y + 9);
    tops.push([x, y + 8.5, z, tx, tz]);
  }
  for (let i = 0; i < tops.length; i++) { const a = tops[i], b = tops[(i + 1) % tops.length]; if (!a || !b) continue; for (const s of [-1, 0, 1]) { const m = [(a[0] + b[0]) / 2 + (a[3] + b[3]) / 2 * 0, (a[1] + b[1]) / 2 - 0.9, (a[2] + b[2]) / 2]; const pa = [a[0] + a[3] * s * 1.1, a[1], a[2] + a[4] * s * 1.1], pb = [b[0] + b[3] * s * 1.1, b[1], b[2] + b[4] * s * 1.1], pm = [(pa[0] + pb[0]) / 2, m[1], (pa[2] + pb[2]) / 2]; k.beam(pa, pm, 0.05, C.dark); k.beam(pm, pb, 0.05, C.dark); } }
  // billboards (textured) on the inside of the ring
  const bb = new Geo(); let ad = 0;
  for (let i = 12; i < n; i += Math.floor(n / 9)) {
    const p = ring[i], q = ring[(i + 1) % n], r = Math.hypot(p.x, p.z), x = p.x * (1 - 15 / r), z = p.z * (1 - 15 / r), y = getH(x, z); if (y < 2 || nearPad(x, z, 20)) continue;
    const yaw = Math.atan2(q.x - p.x, q.z - p.z) + Math.PI / 2 + 0.5, F = k.frame(x, y, z, yaw), u0 = (ad % 4) / 4; ad++;
    for (const s of [-1, 1]) { const b = F(s * 3.5, 0, -0.2); k.box(b[0], y - 0.5, b[2], 0.35, 6.5, 0.35, C.steel, yaw); addCircle(b[0], b[2], 0.3, y + 10); }
    k.box(x, y + 5.6, z, 11.4, 4.6, 0.3, C.dark, yaw); bb.quad(F(-5.5, 5.8, 0.2), F(5.5, 5.8, 0.2), F(5.5, 10, 0.2), F(-5.5, 10, 0.2), [u0, 0, u0 + 0.25, 1]); bb.quad(F(5.5, 5.8, -0.2), F(-5.5, 5.8, -0.2), F(-5.5, 10, -0.2), F(5.5, 10, -0.2), [u0, 0, u0 + 0.25, 1]);
    k.box(x, y + 5.3, z, 11.4, 0.2, 1.2, C.steel, yaw);
  }
  if (bb.p.length) { const m = new THREE.Mesh(bb.build(), M.ads); m.matrixAutoUpdate = false; scene.add(m); }
  // guard rails along the mountain switchback (both sides where it is high)
  const mr = roads.find(r => r.dirt && r.pts[0][0] === -100 && r.pts[0][1] === -400);
  if (mr) for (let i = 1; i < mr.S.length - 1; i++) { const a = mr.S[i - 1], p = mr.S[i], b = mr.S[i + 1]; if (p.h < 70) continue; let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    for (const s of [-1, 1]) { const x = p.x - tz * s * 4.6, z = p.z + tx * s * 4.6, y = getH(x, z), x2 = b.x - tz * s * 4.6, z2 = b.z + tx * s * 4.6; if (Math.abs(getH(p.x - tz * s * 14, p.z + tx * s * 14) - p.h) < 3) continue; k.box(x, y - 0.2, z, 0.14, 1, 0.14, C.steel); k.beam([x, y + 0.7, z], [x2, getH(x2, z2) + 0.7, z2], 0.16, [0.75, 0.77, 0.8]); addCircle(x, z, 0.3, y + 0.8); } }
  // ---- highway dressing: guard rails (outer side), lamp posts (inner side), overhead direction signs ----
  const ends = []; for (const r of roads) if (!r.closed && r !== roads[0]) { ends.push(r.pts[0], r.pts[r.pts.length - 1]); }
  const nearEnd = (x, z, d) => ends.some(e => Math.abs(e[0] - x) < d && Math.abs(e[1] - z) < d);
  const frameAt = i0 => { const i = ((i0 % n) + n) % n, a = ring[(i - 1 + n) % n], p = ring[i], b = ring[(i + 1) % n]; let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; let ox = -tz, oz = tx; if (ox * p.x + oz * p.z < 0) { ox = -ox; oz = -oz; } return { p, tx, tz, ox, oz }; };
  let prev = null;
  for (let i = 0; i <= n; i++) {
    const f = frameAt(i), x = f.p.x + f.ox * 8.2, z = f.p.z + f.oz * 8.2, y = getH(x, z);
    const ok = (Math.floor(i / 11) % 4 !== 3) && y > 1.5 && !nearPad(x, z, 12) && !nearEnd(f.p.x, f.p.z, 60);
    if (ok) { k.box(x, y - 0.2, z, 0.16, 1.0, 0.16, C.steel); addCircle(x, z, 0.3, y + 0.8); if (prev) { k.beam([prev[0], prev[1] + 0.62, prev[2]], [x, y + 0.62, z], 0.22, [0.78, 0.8, 0.82]); addCircle((prev[0] + x) / 2, (prev[2] + z) / 2, 0.3, y + 0.8); } prev = [x, y, z]; } else prev = null;
    if (i % 4 === 2) { const lx = f.p.x - f.ox * 8.6, lz = f.p.z - f.oz * 8.6, ly = getH(lx, lz); if (ly > 1.5 && !nearPad(lx, lz, 8) && !nearEnd(f.p.x, f.p.z, 30)) { k.cyl(lx, ly - 0.2, lz, 0.14, 0.09, 9.2, C.steel, 6, false); k.beam([lx, ly + 8.9, lz], [lx + f.ox * 2.6, ly + 9.2, lz + f.oz * 2.6], 0.12, C.steel); const gx = lx + f.ox * 2.4, gz = lz + f.oz * 2.4; k.glow.quad([gx - 0.5, ly + 9.05, gz - 0.3], [gx + 0.5, ly + 9.05, gz - 0.3], [gx + 0.5, ly + 9.05, gz + 0.3], [gx - 0.5, ly + 9.05, gz + 0.3]); addCircle(lx, lz, 0.22, ly + 9); const py = getH(gx, gz) + 0.3; k.pool.quad([gx - 9, py, gz + 9], [gx + 9, py, gz + 9], [gx + 9, py, gz - 9], [gx - 9, py, gz - 9]); } }
  }
  const sg = new Geo();
  [0, 4, 7, 10, 14, 16, 21, 26].forEach((kk, si) => {
    const a = kk / 28 * TAU, r = 2100 + Math.sin(a * 3) * 100, jx = Math.cos(a) * r, jz = Math.sin(a) * r; let bi = 0, bd = 1e9; ring.forEach((p, i) => { const d = (p.x - jx) ** 2 + (p.z - jz) ** 2; if (d < bd) { bd = d; bi = i; } });
    for (const off of [-9, 9]) {
      const f = frameAt(bi + off), y = Math.max(getH(f.p.x, f.p.z), 2), yaw = Math.atan2(f.tx, f.tz), F = k.frame(f.p.x, y, f.p.z, yaw);
      for (const s2 of [-1, 1]) { const b = F(s2 * 9.4, 0, 0); k.box(b[0], y - 0.4, b[2], 0.45, 7.6, 0.45, C.steel, yaw); addCircle(b[0], b[2], 0.4, y + 7); }
      k.beam(F(-9.4, 7, 0), F(9.4, 7, 0), 0.4, C.steel); k.beam(F(-9.4, 6.2, 0), F(9.4, 6.2, 0), 0.25, C.steel);
      const u0 = (si % 2) * 0.5, v1 = 1 - (si >> 1) * 0.25, v0 = v1 - 0.25, sgn = off < 0 ? -1 : 1, lx = sgn * 3.2;   // panel over the lane driving towards the junction
      sg.quad(F(lx - 3.6, 5.6, -0.28), F(lx + 3.6, 5.6, -0.28), F(lx + 3.6, 7.9, -0.28), F(lx - 3.6, 7.9, -0.28), [u0 + 0.5, v0, u0, v1]);
      sg.quad(F(lx + 3.6, 5.6, 0.28), F(lx - 3.6, 5.6, 0.28), F(lx - 3.6, 7.9, 0.28), F(lx + 3.6, 7.9, 0.28), [u0 + 0.5, v0, u0, v1]);
      k.box(...F(lx, 5.5, 0), 7.4, 2.5, 0.2, [0.05, 0.3, 0.18], yaw);
    }
  });
  if (sg.p.length) { const m = new THREE.Mesh(sg.build(), M.signs); m.matrixAutoUpdate = false; scene.add(m); }
  // junction islands: planted triangles between the slip roads
  for (const kk of [7, 21]) { const a = kk / 28 * TAU, r = 2100 + Math.sin(a * 3) * 100, jx = Math.cos(a) * r, jz = Math.sin(a) * r; for (const sd of [-1, 1]) for (let q = 0; q < 9; q++) { const tA = a + sd * (0.025 + rnd() * 0.05), rr = r - 30 - rnd() * 70, x = Math.cos(tA) * rr, z = Math.sin(tA) * rr; if (TER.surfaceAt(x, z) === 0 || TER.surfaceAt(x, z) === 4) plant(rnd() < 0.5 ? 'bush' : 'tree_oak', x, z, 0.7 + rnd() * 0.4); } }
  // stunt ramps on highway shoulders and the desert loop
  for (const i of [8, 60, 116, 172, 220, 300, 380, 460]) { if (i >= n) continue; const p = ring[i % n], q = ring[(i + 2) % n], yaw = Math.atan2(q.x - p.x, q.z - p.z), r = Math.hypot(p.x, p.z), x = p.x * (1 - 10 / r), z = p.z * (1 - 10 / r); if (getH(x, z) < 2 || nearPad(x, z, 30)) continue; ramp(k, x, z, yaw, 13, 5, 3.4, C.orange); }
  const dl = roads.find(r => r.dirt && r.closed); if (dl) for (const i of [8, 40, 75, 110]) { const S = dl.S, p = S[i % S.length], q = S[(i + 2) % S.length]; ramp(k, p.x, p.z, Math.atan2(q.x - p.x, q.z - p.z), 12, 5.5, 3.2, [0.6, 0.45, 0.3]); }
}
const padList = () => Object.values(PADS).filter(p => p.y !== undefined);
function nearPad(x, z, m) { for (const p of padList()) { if (p.r ? Math.hypot(x - p.cx, z - p.cz) < p.r + m : (x > p.x0 - m && x < p.x1 + m && z > p.z0 - m && z < p.z1 + m)) return true; } return false; }

export function buildPlaces(sc) { if (GN) return;   // the island's sites do not exist in Gnesta (js/gnesta.js builds that world)
  try { buildAll(sc); } catch (e) { console.error('places: build failed', e); } }
function buildAll(sc) {
  scene = sc; makeMaterials();
  const P = PADS;
  site('Hamnen', -1880, 1960, 520, port, 0);
  site('Strandbyn', 0, 2380, 420, beachTown, 0);
  site('Fiskeläget', 1565, 1975, 190, fishing, 0);
  site('Militärbasen', 0, -2400, 300, militaryBase, 0);
  site('Fyren', P.light.cx, P.light.cz, 90, lighthouse, 40);
  site('Gården', 365, -134, 260, farm, 0);
  site('Racerbanan', 720, -470, 380, racetrack, 0);
  site('Ökenstaden', P.desert.cx, P.desert.cz, 150, desertTown, 0);
  site('Observatoriet', P.top.cx, P.top.cz, 110, mountainTop, 34);
  site('Stenbrottet', P.quarry.cx, P.quarry.cz, 190, quarry, 0);
  site('Sjön', P.lake.cx, P.lake.cz, 170, lake, 0);
  site('Campingen', 480, -1850, 90, camp, 48);
  site('Vindkraftparken', 2680, 840, 420, windFarm, 0);
  const rs = site(null, 0, 0, 0, roadside, 0); rs.always = true;
  for (const p of padList()) clears.push(p.r ? { x: p.cx, z: p.cz, r: p.r + 4 } : { x0: p.x0 - 3, x1: p.x1 + 3, z0: p.z0 - 3, z1: p.z1 + 3 });
  clears.push({ x0: 640, x1: 790, z0: -350, z1: -240 }, { x: 1545, z: 1960, r: 140 }, { x: P.quarry.cx, z: P.quarry.cz, r: 75 }, { x: 1700, z: -655, r: 14 });
  for (const key in over) { const m = new THREE.Mesh(over[key].build(), M[key] || TER.mats[key] || M.concrete); m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m); }
}

export function cleanVegetation() {
  if (!clears.length) return;
  for (let i = veg.length - 1; i >= 0; i--) {
    const v = veg[i]; if (v.mine) continue;
    for (const c of clears) if (c.r !== undefined ? (v.x - c.x) ** 2 + (v.z - c.z) ** 2 < c.r * c.r : (v.x > c.x0 && v.x < c.x1 && v.z > c.z0 && v.z < c.z1)) { veg.splice(i, 1); break; }
  }
}

export function updatePlaces(dt) { try { tick(dt); } catch (e) { if (!updatePlaces.warned) { updatePlaces.warned = true; console.error('places: update failed', e); } } }
function tick(dt) {
  if (GN) { if (!mapDone && TER.mapCanvas) { mapDone = true; gnPaintMap(TER.mapCanvas); } return; }
  const cam = G.camera.position, far = (G.Q ? G.Q.far : 2300) + 300;
  for (const s of sites) { if (s.always) continue; const vis = Math.hypot(s.x - cam.x, s.z - cam.z) - s.r < far; for (const m of s.meshes) m.visible = vis; }
  for (const s of spinners) s.o.rotation[s.axis] += s.speed * dt;
  if (M.pool) { M.pool.opacity = G.night * 0.9; M.pool.visible = G.night > 0.02; }
  if (beam) { const o = clamp(G.night * 0.16, 0, 0.16); beam.material.opacity = o; beam.userData.piv.visible = o > 0.005; }
  // trespassing on the military base brings the law down on you
  const p = G.player; if (p && G.police && !p.dead) { const B = PADS.base; if (p.pos.x > B.x0 && p.pos.x < B.x1 && p.pos.z > B.z0 && p.pos.z < B.z1 && p.pos.y < 80) { baseT -= dt; if (baseT <= 0) { baseT = 4; if (G.wanted < 3) { G.police.crime(2.2); if (G.hud) G.hud.msg('Militärt område – stick härifrån!'); } } } }
  if (!mapDone && TER.mapCanvas) { mapDone = true; paintMap(TER.mapCanvas); }
}
function paintMap(c) {
  const g = c.getContext('2d'), s = SIZE / MAPPX, px = v => (v + HALF) / s;
  const rect = (p, col) => { g.fillStyle = col; if (p.r) { g.beginPath(); g.arc(px(p.cx), px(p.cz), p.r / s, 0, 7); g.fill(); } else g.fillRect(px(p.x0), px(p.z0), (p.x1 - p.x0) / s, (p.z1 - p.z0) / s); };
  rect(PADS.port, '#77787d'); rect(PADS.base, '#5c6452'); rect(PADS.pier, '#9a7a52'); rect(PADS.jettyA, '#9a7a52'); rect({ x0: -330, x1: 330, z0: 2306, z1: 2430 }, '#e6d6a2'); rect({ x0: -330, x1: 330, z0: 2268, z1: 2296 }, '#a9aab0');
  g.fillStyle = '#c9c2b2'; for (const p of [PADS.fish, PADS.desert, PADS.top, PADS.light]) { g.beginPath(); g.arc(px(p.cx), px(p.cz), 5, 0, 7); g.fill(); }
  g.fillStyle = '#b9a24a'; g.fillRect(px(150), px(-200), 450 / s, 130 / s);
}

export function placeAt(x, z) {
  if (GN) return null;
  let best = null, bd = 1e9;
  for (const s of sites) { if (!s.name) continue; const d = Math.hypot(x - s.x, z - s.z) - s.r; if (d < 0 && d < bd) { bd = d; best = s.name; } }
  return best;
}
