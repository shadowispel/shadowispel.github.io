// Walk-in interiors for the places you can rob. Each one is a real room inside the existing building: the facade gets a
// doorway (and a shop window on city storefronts), the building collider gets a hole and the room walls become colliders,
// so you walk in from the street without any loading. A clerk stands behind the counter, raises the hands when robbed and
// cowers when shot at. Street kiosks on the beach keep a serving hatch.
// Local room frame: origin = door centre on the facade plane at floor height, +z = into the building, +x = left looking in.
import { THREE, Geo, canvasTex, clamp, mulberry } from './util.js';
import { G } from './state.js';
import { groundY } from './terrain.js';
import { pointBlocked, rayStatic, addBox, addHole, addThin, rayThin, boxAt } from './collide.js';
import { PLACES, robNow } from './economy.js';
import { Ped } from './npc.js';

const T = 0.4, LOD = 120;   // facade wall thickness, decoration / door / clerk draw distance
// k: layout · w, d, h: wanted room size · door: opening width · snap: centre the door on the building's painted door · hatch: [y0, y1, width]
const CFG = {
  'Kiosken Gamla stan': { k: 'kiosk', w: 5.2, d: 4.6, h: 3.2, door: 1.6 },
  'Hörnbutiken': { k: 'butik', w: 10, d: 9, h: 3.4 }, 'Centrumbutiken': { k: 'butik', w: 10.5, d: 9.5, h: 3.4 },
  'Kvartersbutiken': { k: 'butik', w: 10, d: 9, h: 3.4 }, 'Villabutiken': { k: 'butik', w: 10, d: 8.6, h: 3.4 },
  'Strandkiosken': { k: 'kiosk', w: 5.2, d: 4.6, h: 3.2, door: 1.6 },
  'Glasskiosken': { k: 'glass', w: 4.2, d: 3.2, h: 2.45, hatch: [0.95, 1.8, 3] },
  'Vägkrogen': { k: 'diner', w: 15.2, d: 6.2, h: 3.0, snap: 1 },
  'Bensinmacken': { k: 'gas', w: 11, d: 7.2, h: 3.1, snap: 1 },
  'Juvelerare Guldkronan': { k: 'jewel', w: 9, d: 8, h: 3.6 },
  'Banken': { k: 'bank', w: 18, d: 15, h: 4.2, door: 2.4 },
};
const BAND = { kiosk: '#d8a316', butik: '#2f8a3e', gas: '#c41e1e', jewel: '#5b2a7a', bank: '#16305e' };
export const ROOMS = [];
let matO, matG, near = [], lodT = 0;
const RT = { x: 0, z: 0 };

// ---------- one texture atlas for every interior (8 x 8 cells of 128 px; alpha < 1 only in the glass cells) ----------
const C = { white: 0, tile: 1, check: 2, wood: 3, carpet: 4, marble: 5, goodsA: 6, goodsB: 7, fridge: 8, snacks: 9, cigs: 10, till: 11, vault: 12, safe: 13, velvet: 14, menu: 15, wall: 16, panel: 17, lamp: 18, band: 19, poster: 20, teller: 21, ceil: 22, metal: 23, counter: 24, steel: 25, logo: 26, stripe: 27, pastry: 28, glass: 29, doorGlass: 30, caseGlass: 31, jewels: 32, coffee: 33, freezer: 34, plant: 35, iceMenu: 36, rope: 37, dark: 38, wallTile: 39, booth: 40, sign: 41 };
function atlas() {
  const r = mulberry(4242), S = 128, hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;
  return canvasTex(1024, 1024, g => {
    g.clearRect(0, 0, 1024, 1024);
    const cell = (k, fn) => { const x = (k % 8) * S, y = (k >> 3) * S; g.save(); g.beginPath(); g.rect(x, y, S, S); g.clip(); g.translate(x, y); fn(); g.restore(); };
    const fill = (c, x = 0, y = 0, w = S, h = S) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    const noise = (n, a, s = 2) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${a})`; g.fillRect(r() * S, r() * S, s, s); } };
    const text = (t, x, y, px, c, w) => { g.fillStyle = c; g.font = `900 ${px}px system-ui, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y, w || S - 10); };
    cell(C.white, () => fill('#fff'));
    cell(C.tile, () => { fill('#9a9c9e'); for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { fill(`rgb(${226 + r() * 14 | 0},${226 + r() * 12 | 0},${222 + r() * 10 | 0})`, i * 64 + 2, j * 64 + 2, 60, 60); } noise(500, 0.04); });
    cell(C.check, () => { for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) fill((i + j) % 2 ? '#1d1d20' : '#efeee8', i * 64, j * 64, 64, 64); noise(400, 0.05); });
    cell(C.wood, () => { for (let i = 0; i < 6; i++) { const v = 120 + r() * 40; fill(`rgb(${v + 40},${v * 0.75 | 0},${v * 0.45 | 0})`, 0, i * 21.3, S, 21); fill('#3b2617', ((i * 53) % S), i * 21.3, 2, 21); } noise(900, 0.05); });
    cell(C.carpet, () => { fill('#6e1424'); noise(3000, 0.07, 2); g.strokeStyle = 'rgba(220,180,90,0.35)'; g.lineWidth = 3; g.strokeRect(10, 10, S - 20, S - 20); });
    cell(C.marble, () => { fill('#e7e3da'); g.strokeStyle = 'rgba(120,115,105,0.25)'; g.lineWidth = 1.5; for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(r() * S, 0); g.bezierCurveTo(r() * S, 40, r() * S, 90, r() * S, S); g.stroke(); } g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, 0, S, 2); g.fillRect(0, 0, 2, S); });
    const goods = bottles => { fill('#e9e9e6'); for (let row = 0; row < 4; row++) { const y = row * 32; fill('#b9bcbf', 0, y + 28, S, 4); for (let x = 2; x < S - 4;) { const w = bottles ? 9 + r() * 5 : 12 + r() * 14, h = bottles ? 18 + r() * 8 : 14 + r() * 12; fill(hsl(r() * 360, 60 + r() * 30, 38 + r() * 25), x, y + 28 - h, w - 2, h); if (bottles) fill('rgba(255,255,255,0.35)', x + 2, y + 28 - h + 2, 2, h - 4); else fill('rgba(255,255,255,0.5)', x + 2, y + 28 - h * 0.6, w - 6, 3); x += w; } } };
    cell(C.goodsA, () => goods(false)); cell(C.goodsB, () => goods(true));
    cell(C.fridge, () => { fill('#cfd6da'); fill('#26333a', 6, 6, S - 12, S - 12); for (let row = 0; row < 5; row++) for (let i = 0; i < 9; i++) { fill(hsl([0, 120, 210, 45, 300, 25][(i + row) % 6], 70, 50), 10 + i * 12.4, 12 + row * 23, 9, 17); fill('rgba(255,255,255,0.5)', 11 + i * 12.4, 13 + row * 23, 2, 14); } fill('rgba(200,230,255,0.25)', 6, 6, S - 12, S - 12); fill('#cfd6da', 62, 6, 4, S - 12); });
    cell(C.snacks, () => { fill('#d0d2d4'); for (let row = 0; row < 4; row++) for (let i = 0; i < 5; i++) { const x = 4 + i * 24.5, y = 4 + row * 31; fill(hsl([50, 0, 200, 120, 25][(i + row * 2) % 5], 80, 50), x, y, 21, 27); fill('rgba(255,255,255,0.6)', x + 4, y + 9, 13, 6); } });
    cell(C.cigs, () => { fill('#3a2c22'); for (let row = 0; row < 6; row++) for (let i = 0; i < 10; i++) { fill(hsl([0, 210, 45, 0, 120][(i * 3 + row) % 5], 40 + r() * 40, 30 + r() * 40), 4 + i * 12.2, 5 + row * 20.5, 10, 16); fill('#f4f1e8', 4 + i * 12.2, 5 + row * 20.5, 10, 4); } });
    cell(C.till, () => { fill('#2a2c30'); fill('#1c6b3a', 14, 12, 100, 42); text('123,00', 64, 34, 24, '#b8ffcc'); for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) fill('#cfd2d6', 16 + i * 25, 66 + j * 19, 20, 15); });
    cell(C.vault, () => { fill('#5d6166'); const gr = g.createRadialGradient(64, 64, 8, 64, 64, 62); gr.addColorStop(0, '#c9ced4'); gr.addColorStop(0.75, '#8d949b'); gr.addColorStop(1, '#4a4f55'); g.fillStyle = gr; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill(); g.strokeStyle = '#3d4247'; g.lineWidth = 4; g.beginPath(); g.arc(64, 64, 48, 0, 7); g.stroke(); g.lineWidth = 7; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * 30, 64 + Math.sin(a) * 30); g.stroke(); } fill('#2d3135', 56, 56, 16, 16); for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; fill('#30353a', 62 + Math.cos(a) * 55, 62 + Math.sin(a) * 55, 5, 5); } });
    cell(C.safe, () => { fill('#3c4146'); fill('#555b61', 8, 8, S - 16, S - 16); g.fillStyle = '#c8cdd2'; g.beginPath(); g.arc(64, 60, 18, 0, 7); g.fill(); g.fillStyle = '#2b2f33'; g.beginPath(); g.arc(64, 60, 8, 0, 7); g.fill(); fill('#b0b5ba', 96, 52, 8, 30); });
    cell(C.velvet, () => { fill('#141a3a'); noise(1500, 0.06); });
    cell(C.jewels, () => { fill('#151b3e'); noise(800, 0.05); for (let i = 0; i < 26; i++) { const x = 8 + r() * 112, y = 8 + r() * 112; g.strokeStyle = r() < 0.6 ? '#f2c94c' : '#e8ecf2'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, 4 + r() * 4, 0, 7); g.stroke(); fill('#fff', x - 1, y - 7, 2, 4); fill(hsl(r() * 360, 80, 70), x - 2, y - 6, 4, 3); } for (let i = 0; i < 14; i++) { const x = r() * S, y = r() * S; fill('#fff', x - 3, y, 7, 1); fill('#fff', x, y - 3, 1, 7); } });
    cell(C.menu, () => { fill('#1d1f22'); fill('#2b2e33', 4, 4, S - 8, S - 8); text('MENY', 64, 18, 20, '#ffd24a'); const it = ['Burgare 89', 'Pommes 35', 'Kaffe 25', 'Paj 45', 'Frukost 79', 'Milkshake 49']; it.forEach((t, i) => { g.fillStyle = '#f2f2f2'; g.font = '700 12px system-ui, Arial'; g.textAlign = 'left'; g.fillText(t, 12, 42 + i * 14); }); });
    cell(C.wall, () => { fill('#ece6da'); noise(1600, 0.025); });
    cell(C.panel, () => { fill('#6b4228'); for (let i = 0; i < 4; i++) { fill('#7b4e30', i * 32 + 3, 4, 26, S - 8); fill('rgba(0,0,0,0.25)', i * 32 + 3, 4, 26, 2); fill('rgba(255,255,255,0.08)', i * 32 + 3, S - 6, 26, 2); } noise(800, 0.04); });
    cell(C.lamp, () => { fill('#fffdf2'); g.strokeStyle = 'rgba(180,180,170,0.6)'; g.lineWidth = 6; g.strokeRect(0, 0, S, S); });
    cell(C.band, () => { fill('#202327'); fill('rgba(255,255,255,0.12)', 0, 10, S, 3); fill('rgba(255,255,255,0.12)', 0, S - 13, S, 3); });
    cell(C.poster, () => { fill('#f3e04a'); text('REA', 64, 44, 46, '#d0201c'); text('−30%', 64, 92, 34, '#1b1b1b'); });
    cell(C.teller, () => { fill('#16305e'); text('KASSA', 64, 64, 34, '#ffffff'); });
    cell(C.ceil, () => { fill('#d9d9d4'); g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 2; g.strokeRect(1, 1, 62, 62); g.strokeRect(65, 1, 62, 62); g.strokeRect(1, 65, 62, 62); g.strokeRect(65, 65, 62, 62); noise(700, 0.03); });
    cell(C.metal, () => { fill('#6b7076'); noise(600, 0.05); });
    cell(C.counter, () => { fill('#d8d2c4'); fill('#8a5a3a', 0, S - 18, S, 18); fill('rgba(0,0,0,0.12)', 0, 0, S, 4); for (let i = 1; i < 4; i++) fill('rgba(0,0,0,0.1)', i * 32, 4, 2, S - 22); });
    cell(C.steel, () => { const gr = g.createLinearGradient(0, 0, S, S); gr.addColorStop(0, '#c4c9ce'); gr.addColorStop(1, '#8e959c'); g.fillStyle = gr; g.fillRect(0, 0, S, S); for (let i = 0; i < 60; i++) fill('rgba(255,255,255,0.08)', 0, r() * S, S, 1); });
    cell(C.logo, () => { fill('#16305e'); g.strokeStyle = '#e2c26a'; g.lineWidth = 4; g.strokeRect(6, 6, S - 12, S - 12); text('BANKEN', 64, 64, 30, '#e2c26a'); });
    cell(C.stripe, () => { fill('#eae6dc'); fill('#c0262d', 0, 58, S, 18); fill('#1d1d20', 0, 76, S, 4); noise(500, 0.03); });
    cell(C.pastry, () => { fill('#f1eee6'); for (let i = 0; i < 3; i++) { const x = 22 + i * 42; g.fillStyle = '#c98b3c'; g.beginPath(); g.arc(x, 74, 17, Math.PI, 0); g.fill(); fill('#7b2032', x - 17, 74, 34, 6); fill('#e7e3d7', x - 20, 80, 40, 4); } });
    cell(C.glass, () => { g.clearRect(0, 0, S, S); fill('rgba(190,225,240,0.22)'); g.fillStyle = 'rgba(255,255,255,0.16)'; g.beginPath(); g.moveTo(0, 90); g.lineTo(70, 0); g.lineTo(100, 0); g.lineTo(0, 120); g.fill(); });
    cell(C.doorGlass, () => { g.clearRect(0, 0, S, S); fill('rgba(190,225,240,0.2)'); g.fillStyle = 'rgba(255,255,255,0.15)'; g.beginPath(); g.moveTo(10, 80); g.lineTo(70, 10); g.lineTo(90, 10); g.lineTo(10, 110); g.fill(); fill('#3d4247', 0, 0, S, 9); fill('#3d4247', 0, S - 14, S, 14); fill('#3d4247', 0, 0, 7, S); fill('#3d4247', S - 7, 0, 7, S); fill('#c3c8cd', 18, 62, 92, 5); fill('rgba(40,160,70,0.9)', 40, 26, 48, 16); text('ÖPPET', 64, 34, 12, '#fff', 44); });
    cell(C.caseGlass, () => { g.clearRect(0, 0, S, S); fill('rgba(210,235,250,0.16)'); fill('rgba(255,255,255,0.5)', 0, 0, S, 3); fill('rgba(255,255,255,0.5)', 0, 0, 3, S); g.fillStyle = 'rgba(255,255,255,0.18)'; g.beginPath(); g.moveTo(20, S); g.lineTo(S, 30); g.lineTo(S, 50); g.lineTo(40, S); g.fill(); });
    cell(C.coffee, () => { fill('#2a2b2e'); fill('#c7ccd1', 10, 10, S - 20, 30); fill('#161718', 30, 60, 68, 50); fill('#e8e2d0', 46, 84, 36, 24); fill('#d23a2a', 98, 18, 12, 12); });
    cell(C.freezer, () => { fill('#e9f0f3'); fill('rgba(150,200,230,0.6)', 6, 6, S - 12, S - 12); for (let i = 0; i < 14; i++) fill(hsl([340, 50, 30, 200, 0][i % 5], 70, 65), 10 + (i % 7) * 16, 14 + (i / 7 | 0) * 52, 14, 44); });
    cell(C.plant, () => { fill('#2f6b2a'); for (let i = 0; i < 40; i++) { g.fillStyle = hsl(100 + r() * 40, 50, 25 + r() * 25); g.beginPath(); g.ellipse(r() * S, r() * S, 10 + r() * 10, 4 + r() * 4, r() * 3, 0, 7); g.fill(); } });
    cell(C.iceMenu, () => { fill('#fff7e0'); text('GLASS', 64, 20, 22, '#d3307a'); ['Strut 25', 'Pinne 20', 'Kula 30', 'Läsk 22'].forEach((t, i) => text(t, 64, 50 + i * 20, 15, '#333')); });
    cell(C.rope, () => { fill('#8c1020'); fill('rgba(255,255,255,0.15)', 0, 30, S, 20); });
    cell(C.dark, () => fill('#1c1e21'));
    cell(C.wallTile, () => { fill('#bfc4c4'); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) fill(`rgb(${236 + r() * 8 | 0},${238 + r() * 8 | 0},${236 + r() * 8 | 0})`, i * 32 + 1, j * 32 + 1, 30, 30); });
    cell(C.booth, () => { fill('#b3202a'); for (let i = 0; i < 4; i++) fill('rgba(0,0,0,0.15)', i * 32 + 15, 0, 3, S); fill('rgba(255,255,255,0.15)', 0, 4, S, 6); });
    cell(C.sign, () => { fill('#1b1d20'); text('ÖPPET', 64, 44, 30, '#59ff8a'); text('DYGNET RUNT', 64, 88, 15, '#ffd24a'); });
  }, { aniso: 4 });
}
const UV = k => { const e = 3 / 1024, u = (k % 8) / 8, v = 1 - ((k >> 3) + 1) / 8; return [u + e, v + e, u + 1 / 8 - e, v + 1 / 8 - e]; };

// ---------- builder in a room's local frame ----------
// faces: 0 +z, 1 -z, 2 +x, 3 -x, 4 +y, 5 -y ; mask bits in the same order. shade fakes the light so unlit materials still read in 3D.
const SH = [0.9, 0.8, 0.84, 0.95, 1, 0.74];
function Frame(O, F) {
  const Lx = F.z, Lz = -F.x;
  const w = (x, y, z) => [O.x + Lx * x + F.x * z, O.y + y, O.z + Lz * x + F.z * z];
  const sc = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
  const B = {
    O, F, Lx, Lz, w,
    face(g, f, x0, y0, z0, x1, y1, z1, cell, col = [1, 1, 1], uv = UV(cell)) {
      const c = sc(col, SH[f]);
      if (f === 0) g.quad(w(x0, y0, z1), w(x1, y0, z1), w(x1, y1, z1), w(x0, y1, z1), uv, c);
      else if (f === 1) g.quad(w(x1, y0, z0), w(x0, y0, z0), w(x0, y1, z0), w(x1, y1, z0), uv, c);
      else if (f === 2) g.quad(w(x1, y0, z1), w(x1, y0, z0), w(x1, y1, z0), w(x1, y1, z1), uv, c);
      else if (f === 3) g.quad(w(x0, y0, z0), w(x0, y0, z1), w(x0, y1, z1), w(x0, y1, z0), uv, c);
      else if (f === 4) g.quad(w(x0, y1, z1), w(x1, y1, z1), w(x1, y1, z0), w(x0, y1, z0), uv, c);
      else g.quad(w(x0, y0, z0), w(x1, y0, z0), w(x1, y0, z1), w(x0, y0, z1), uv, c);
    },
    // box with outward faces; cell = number or [6 cells]
    box(g, x0, y0, z0, x1, y1, z1, cell, col, m = 31) { for (let f = 0; f < 6; f++) if (m & (1 << f)) B.face(g, f, x0, y0, z0, x1, y1, z1, Array.isArray(cell) ? cell[f] : cell, col); },
    // a big face split into tiles of about `t` metres (keeps texture scale)
    tiles(g, f, x0, y0, z0, x1, y1, z1, t, cell, col) {
      const ax = f < 2 ? [x0, x1, y0, y1] : f < 4 ? [z0, z1, y0, y1] : [x0, x1, z0, z1], na = Math.max(1, Math.round((ax[1] - ax[0]) / t)), nb = Math.max(1, Math.round((ax[3] - ax[2]) / t));
      for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) {
        const a0 = ax[0] + (ax[1] - ax[0]) * i / na, a1 = ax[0] + (ax[1] - ax[0]) * (i + 1) / na, b0 = ax[2] + (ax[3] - ax[2]) * j / nb, b1 = ax[2] + (ax[3] - ax[2]) * (j + 1) / nb;
        if (f < 2) B.face(g, f, a0, b0, z0, a1, b1, z1, cell, col); else if (f < 4) B.face(g, f, x0, b0, a0, x1, b1, a1, cell, col); else B.face(g, f, a0, y0, b0, a1, y1, b1, cell, col);
      }
    },
    // world AABB [x0, z0, x1, z1] of a local rectangle
    rect(x0, z0, x1, z1) { const a = w(x0, 0, z0), b = w(x1, 0, z1); return [Math.min(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[0], b[0]), Math.max(a[2], b[2])]; },
    solid(x0, z0, x1, z1, top) { const r = B.rect(x0, z0, x1, z1); B.sol.push([r[0], r[1], r[2], r[3], O.y + top]); },   // added after the holes (js/collide.js)
    sol: [],
    yaw(dx, dz) { return Math.atan2(Lx * dx + F.x * dz, Lz * dx + F.z * dz); },
  };
  return B;
}
// rectangle minus holes -> rectangles (holes as [x0, y0, x1, y1])
function minus(x0, y0, x1, y1, holes) {
  const xs = [x0, x1]; for (const h of holes) for (const v of [h[0], h[2]]) if (v > x0 && v < x1) xs.push(v); xs.sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i], b = xs[i + 1]; if (b - a < 1e-4) continue; const m = (a + b) / 2, cut = holes.filter(h => h[0] < m && h[2] > m).map(h => [Math.max(y0, h[1]), Math.min(y1, h[3])]).sort((p, q) => p[0] - q[0]);
    let y = y0; for (const [c0, c1] of cut) { if (c0 > y) out.push([a, y, b, c0]); y = Math.max(y, c1); } if (y < y1) out.push([a, y, b, y1]);
  }
  return out;
}

// ---------- cutting openings into the existing (merged) building meshes ----------
// jobs: { del: [x0,y0,z0,x1,y1,z1] } removes triangles lying inside; { v: true, O, n, t, s0, s1, y0, y1, o0, o1 } clips a rectangle out of
// the facade-parallel triangles; { h: true, x0, z0, x1, z1, ya, yb } clips a rectangle out of horizontal triangles (plinth tops).
function cutMeshes(jobs) {
  const meshes = []; G.scene.traverse(o => { if (o.isMesh && !o.userData.int && !o.isInstancedMesh && !o.isSkinnedMesh && o.geometry && o.geometry.index && !o.geometry.groups.length && o.matrixWorld.equals(IDM)) meshes.push(o); });
  for (const j of jobs) j.bb = j.box ? j.box : j.del ? j.del : j.v ? [Math.min(j.O.x + j.t.x * j.s0, j.O.x + j.t.x * j.s1) - 1.5, j.O.y + j.y0 - 1, Math.min(j.O.z + j.t.z * j.s0, j.O.z + j.t.z * j.s1) - 1.5, Math.max(j.O.x + j.t.x * j.s0, j.O.x + j.t.x * j.s1) + 1.5, j.O.y + j.y1 + 1, Math.max(j.O.z + j.t.z * j.s0, j.O.z + j.t.z * j.s1) + 1.5] : [j.x0, j.ya, j.z0, j.x1, j.yb, j.z1];
  let cut = 0;
  for (const m of meshes) {
    const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox(); const bb = g.boundingBox;
    const rel = jobs.filter(j => j.bb[0] < bb.max.x && j.bb[3] > bb.min.x && j.bb[1] < bb.max.y && j.bb[4] > bb.min.y && j.bb[2] < bb.max.z && j.bb[5] > bb.min.z); if (!rel.length) continue;
    const cell = new Map(), CS = 32, ck = (i, k) => i * 4096 + k;   // jobs bucketed on a coarse grid: big meshes (terrain) are mostly far from any job
    for (const j of rel) for (let i = Math.floor(j.bb[0] / CS); i <= Math.floor(j.bb[3] / CS); i++) for (let k = Math.floor(j.bb[2] / CS); k <= Math.floor(j.bb[5] / CS); k++) { const key = ck(i, k); let a = cell.get(key); if (!a) cell.set(key, a = []); if (!a.includes(j)) a.push(j); }
    const near = [];
    const attrs = Object.keys(g.attributes).map(n => ({ n, a: g.attributes[n] })); if (attrs.some(A => !(A.a.array instanceof Float32Array) || A.a.isInterleavedBufferAttribute)) continue;
    const P = g.attributes.position.array, I = g.index.array, nt = I.length / 3, NC = attrs.reduce((s, A) => s + A.a.itemSize, 0);
    let kill = null; const addV = [], addI = []; let nv = g.attributes.position.count;
    const vert = i => { const a = new Float64Array(NC); let o = 0; for (const A of attrs) { const s = A.a.itemSize; for (let k = 0; k < s; k++) a[o++] = A.a.array[i * s + k]; } return a; };
    const emit = poly => { if (poly.length < 3) return; const b = nv; for (const p of poly) { addV.push(p.a); nv++; } for (let k = 1; k + 1 < poly.length; k++) addI.push(b, b + k, b + k + 1); };
    const clip = (poly, axis, c, keepLess) => {   // Sutherland-Hodgman against q[axis] = c (q: [u, v] or [x, y, z])
      const out = [];
      for (let i = 0; i < poly.length; i++) {
        const A = poly[i], B = poly[(i + 1) % poly.length], da = A.q[axis] - c, db = B.q[axis] - c, ina = keepLess ? da <= 0 : da >= 0, inb = keepLess ? db <= 0 : db >= 0;
        if (ina) out.push(A);
        if (ina !== inb) { const t = da / (da - db), a = new Float64Array(NC); for (let k = 0; k < NC; k++) a[k] = A.a[k] + (B.a[k] - A.a[k]) * t; out.push({ q: A.q.map((v, k) => v + (B.q[k] - v) * t), a }); }
      }
      return out;
    };
    for (let t = 0; t < nt; t++) {
      const i0 = I[t * 3], i1 = I[t * 3 + 1], i2 = I[t * 3 + 2];
      const ax = P[i0 * 3], ay = P[i0 * 3 + 1], az = P[i0 * 3 + 2], bx = P[i1 * 3], by = P[i1 * 3 + 1], bz = P[i1 * 3 + 2], cx = P[i2 * 3], cy = P[i2 * 3 + 1], cz = P[i2 * 3 + 2];
      const mnx = Math.min(ax, bx, cx), mxx = Math.max(ax, bx, cx), mny = Math.min(ay, by, cy), mxy = Math.max(ay, by, cy), mnz = Math.min(az, bz, cz), mxz = Math.max(az, bz, cz);
      near.length = 0;
      for (let i = Math.floor(mnx / CS), i1 = Math.floor(mxx / CS); i <= i1; i++) for (let k = Math.floor(mnz / CS), k1 = Math.floor(mxz / CS); k <= k1; k++) { const a = cell.get(ck(i, k)); if (a) for (const j of a) if (!near.includes(j)) near.push(j); }
      for (const j of near) {
        const B = j.bb; if (mxx < B[0] || mnx > B[3] || mxy < B[1] || mny > B[4] || mxz < B[2] || mnz > B[5]) continue;
        if (j.box) {   // everything that pokes into a room (a neighbour's awning, a plinth top): keep only the parts outside the box
          if (mxx <= B[0] + 1e-4 || mnx >= B[3] - 1e-4 || mxy <= B[1] + 1e-4 || mny >= B[4] - 1e-4 || mxz <= B[2] + 1e-4 || mnz >= B[5] - 1e-4) continue;
          let r = [{ q: [ax, ay, az], a: vert(i0) }, { q: [bx, by, bz], a: vert(i1) }, { q: [cx, cy, cz], a: vert(i2) }];
          for (let k = 0; k < 3; k++) { emit(clip(r, k, B[k], true)); emit(clip(r, k, B[k + 3], false)); r = clip(clip(r, k, B[k], false), k, B[k + 3], true); if (r.length < 3) break; }
          (kill ||= new Uint8Array(nt))[t] = 1; cut++; break;
        }
        if (j.del) { if (mnx >= B[0] && mxx <= B[3] && mny >= B[1] && mxy <= B[4] && mnz >= B[2] && mxz <= B[5]) { (kill ||= new Uint8Array(nt))[t] = 1; cut++; break; } continue; }
        const ux = bx - ax, uy = by - ay, uz = bz - az, wx = cx - ax, wy = cy - ay, wz = cz - az, nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, nl = Math.hypot(nx, ny, nz) || 1;
        let pts;
        if (j.v) {
          if (Math.abs(nx * j.n.x + nz * j.n.z) / nl < 0.95) continue;
          const o = (x, z) => (x - j.O.x) * j.n.x + (z - j.O.z) * j.n.z, s = (x, z) => (x - j.O.x) * j.t.x + (z - j.O.z) * j.t.z;
          const oa = o(ax, az), ob = o(bx, bz), oc = o(cx, cz); if (Math.min(oa, ob, oc) < j.o0 || Math.max(oa, ob, oc) > j.o1) continue;
          pts = [{ q: [s(ax, az), ay - j.O.y] }, { q: [s(bx, bz), by - j.O.y] }, { q: [s(cx, cz), cy - j.O.y] }];
        } else {
          if (Math.abs(ny) / nl < 0.95 || mny < j.ya || mxy > j.yb) continue;
          pts = [{ q: [ax, az] }, { q: [bx, bz] }, { q: [cx, cz] }];
        }
        const U0 = j.v ? j.s0 : j.x0, U1 = j.v ? j.s1 : j.x1, V0 = j.v ? j.y0 : j.z0, V1 = j.v ? j.y1 : j.z1;
        const pu0 = Math.min(pts[0].q[0], pts[1].q[0], pts[2].q[0]), pu1 = Math.max(pts[0].q[0], pts[1].q[0], pts[2].q[0]), pv0 = Math.min(pts[0].q[1], pts[1].q[1], pts[2].q[1]), pv1 = Math.max(pts[0].q[1], pts[1].q[1], pts[2].q[1]);
        if (pu1 <= U0 + 1e-4 || pu0 >= U1 - 1e-4 || pv1 <= V0 + 1e-4 || pv0 >= V1 - 1e-4) continue;
        pts[0].a = vert(i0); pts[1].a = vert(i1); pts[2].a = vert(i2);
        emit(clip(pts, 0, U0, true)); emit(clip(pts, 0, U1, false));
        const mid = clip(clip(pts, 0, U0, false), 0, U1, true); emit(clip(mid, 1, V0, true)); emit(clip(mid, 1, V1, false));
        (kill ||= new Uint8Array(nt))[t] = 1; cut++; break;
      }
    }
    if (!kill) continue;
    const idx = []; for (let t = 0; t < nt; t++) if (!kill[t]) idx.push(I[t * 3], I[t * 3 + 1], I[t * 3 + 2]);
    for (const v of addI) idx.push(v);
    let o = 0;
    for (const A of attrs) { const s = A.a.itemSize, old = A.a.array, arr = new Float32Array(old.length + addV.length * s); arr.set(old); for (let k = 0; k < addV.length; k++) for (let c = 0; c < s; c++) arr[old.length + k * s + c] = addV[k][o + c]; g.setAttribute(A.n, new THREE.BufferAttribute(arr, s, A.a.normalized)); o += s; }
    g.setIndex(new THREE.BufferAttribute(nv > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1)); g.computeBoundingSphere(); g.computeBoundingBox();
  }
  return cut;
}
const IDM = new THREE.Matrix4();

// facade facts at a place: outward normal, the plane, the painted shop bay (city towers) or painted door (small houses)
function scanFacade(q, snap) {
  let best = null;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const d = rayStatic(q.x, q.y + 1.5, q.z, dx, 0, dz, 10, 0.05); if (!best || d < best.d) best = { d, dx, dz }; }
  const n = { x: -best.dx, z: -best.dz }, t = { x: -n.z, z: n.x }, Fp = { x: q.x + best.dx * best.d, z: q.z + best.dz * best.d };
  const res = { n, t, Fp, bay: null, pane: null };
  G.scene.traverse(m => {
    if (!m.isMesh || m.userData.int || m.isInstancedMesh || m.isSkinnedMesh || !m.geometry.index || m.geometry.groups.length || !(m.material.map || snap)) return;   // bays are textured, painted doors only matter when snapping
    const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox(); const bb = g.boundingBox; if (Fp.x < bb.min.x - 3 || Fp.x > bb.max.x + 3 || Fp.z < bb.min.z - 3 || Fp.z > bb.max.z + 3) return;
    const P = g.attributes.position.array, I = g.index.array;
    for (let k = 0; k < I.length; k += 3) {
      let o0 = 1e9, o1 = -1e9, s0 = 1e9, s1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (let e = 0; e < 3; e++) { const i = I[k + e] * 3, x = P[i] - Fp.x, z = P[i + 2] - Fp.z, o = x * n.x + z * n.z, s = x * t.x + z * t.z, y = P[i + 1] - q.y; o0 = Math.min(o0, o); o1 = Math.max(o1, o); s0 = Math.min(s0, s); s1 = Math.max(s1, s); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      if (o1 - o0 > 0.01) continue;
      if (Math.abs(o0) < 0.02 && s0 < 0 && s1 > 0 && y0 < 1.2 && y1 > 1.2 && s1 - s0 < 14 && m.material.map) res.bay = { s0, s1, y0, y1 };   // a textured shop bay on a city tower
      if (Math.abs(o0 - 0.05) < 0.02 && s1 - s0 > 0.9 && s1 - s0 < 1.4 && y0 < 0.4 && y1 > 2 && y1 < 2.6 && Math.abs((s0 + s1) / 2) < 2.5) res.pane = { s: (s0 + s1) / 2 };   // a painted door
    }
  });
  return res;
}
// free extent of the building box from the facade (before any hole exists)
function extent(B, fy, dx, dz, max) { let a = 0; for (; a < max; a += 0.25) { const p = B.w(dx * a, 1.5, dz * a + 0.7); if (!pointBlocked(p[0], fy + 1.5, p[2])) break; } return a; }

// ---------- per layout decoration. Everything is in the room's local frame; R / RG = opaque / glass geometry of this room ----------
const GREY = [0.78, 0.8, 0.82], WH = [1, 1, 1], WOOD = [0.62, 0.4, 0.25], DK = [0.25, 0.26, 0.28];
function shelfUnit(B, R, x0, z0, x1, z1, h, face, cell) {   // shelving with goods on the face (0 +z / 1 -z / 2 +x / 3 -x)
  B.box(R, x0, 0, z0, x1, h, z1, C.white, GREY, 31 & ~(1 << face)); B.box(R, x0, h, z0, x1, h + 0.06, z1, C.white, GREY, 31);
  B.tiles(R, face, x0, 0.1, z0, x1, h, z1, 0.62, cell, WH);
}
function lamps(B, R, x0, z0, x1, z1, H, nx, nz, w = 1.2, l = 0.35) {
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const x = x0 + (x1 - x0) * (i + 0.5) / nx, z = z0 + (z1 - z0) * (j + 0.5) / nz; B.face(R, 5, x - w / 2, H - 0.04, z - l / 2, x + w / 2, H - 0.04, z + l / 2, C.lamp, [1.35, 1.35, 1.35]); }
}
function counterBox(B, R, x0, z0, x1, z1, h = 1.0) { B.box(R, x0, 0, z0, x1, h - 0.05, z1, C.counter, WH, 15); B.box(R, x0 - 0.04, h - 0.05, z0 - 0.04, x1 + 0.04, h, z1 + 0.04, C.steel, WH); B.solid(x0, z0, x1, z1, h); }
function till(B, R, x, z, yaw = 0) { B.box(R, x - 0.2, 1.0, z - 0.17, x + 0.2, 1.12, z + 0.17, C.dark, WH); B.box(R, x - 0.18, 1.12, z - 0.05, x + 0.18, 1.38, z + 0.03, [C.till, C.till, C.dark, C.dark, C.dark, C.dark], WH); }

function layoutShop(P, B, R, RG, gas) {   // butik and the petrol station shop
  const { xa, xb, z0, z1, H } = P, s = Math.abs(xb) >= Math.abs(xa) ? 1 : -1, wx = s > 0 ? xb : xa, ox = s > 0 ? xa : xb, mid = (xa + xb) / 2;
  // counter along the wall on the roomier side, the clerk between it and the wall (tobacco wall behind)
  const c0 = wx - s * 1.95, c1 = wx - s * 1.25, cz0 = z0 + 0.9, cz1 = z0 + 3.7;
  counterBox(B, R, Math.min(c0, c1), cz0, Math.max(c0, c1), cz1); till(B, R, (c0 + c1) / 2, cz0 + 1.2);
  B.box(R, Math.min(wx, wx - s * 0.35), 1.15, z0 + 0.6, Math.max(wx, wx - s * 0.35), 2.45, z0 + 4.0, s > 0 ? [C.white, C.white, C.white, C.cigs, C.white, C.white] : [C.white, C.white, C.cigs, C.white, C.white, C.white], WH);
  B.box(R, Math.min(c0, c1) + 0.1, 1.0, cz1 - 0.6, Math.max(c0, c1) - 0.1, 1.35, cz1 - 0.1, C.snacks, WH);   // candy on the counter
  P.clerks.push({ x: wx - s * 0.65, z: (cz0 + cz1) / 2, dx: -s, dz: 0 }); P.spot = { x: wx - s * 2.85, z: (cz0 + cz1) / 2 };
  // back wall: shelves and fridges
  const fw = gas ? 3.6 : 2.6, fx0 = s > 0 ? ox + 0.1 : ox - fw - 0.1, fx1 = fx0 + fw;
  B.box(R, fx0, 0, z1 - 0.75, fx1, 2.2, z1, [C.white, C.fridge, C.white, C.white, C.white, C.white], WH, 31); B.solid(fx0, z1 - 0.75, fx1, z1, 2.2);
  const bx0 = s > 0 ? fx1 + 0.1 : wx + 0.1, bx1 = s > 0 ? wx - 0.1 : fx0 - 0.1;
  for (let x = bx0; x < bx1 - 0.3; x += 1.25) shelfUnit(B, R, x, z1 - 0.5, Math.min(bx1, x + 1.2), z1, gas ? 1.8 : 2.0, 1, (x * 7 | 0) % 2 ? C.goodsA : C.goodsB);
  B.solid(bx0, z1 - 0.5, bx1, z1, 2);
  // shelves along the other wall
  const sz0 = z0 + (gas ? 1.6 : 1.4), sz1 = z1 - 1.1, sx0 = s > 0 ? ox : ox - 0.5, sx1 = sx0 + 0.5;
  for (let z = sz0; z < sz1 - 0.3; z += 1.25) shelfUnit(B, R, sx0, z, sx1, Math.min(sz1, z + 1.2), 1.9, s > 0 ? 2 : 3, (z * 5 | 0) % 2 ? C.goodsB : C.goodsA);
  B.solid(sx0, sz0, sx1, sz1, 1.9);
  // aisle: a double shelf (butik) or a snack rack (petrol station)
  const ax = (ox + (c0 + c1) / 2) / 2 + s * 0.2, az0 = z0 + (gas ? 3.0 : 3.6), az1 = z1 - (gas ? 1.9 : 2.0);
  if (az1 - az0 > 1) {
    const hh = gas ? 1.3 : 1.55; B.box(R, ax - 0.45, 0, az0, ax + 0.45, hh, az1, C.white, GREY, 19); B.tiles(R, 2, ax - 0.45, 0.1, az0, ax + 0.45, hh, az1, 0.62, gas ? C.snacks : C.goodsA, WH); B.tiles(R, 3, ax - 0.45, 0.1, az0, ax + 0.45, hh, az1, 0.62, gas ? C.snacks : C.goodsB, WH); B.box(R, ax - 0.47, hh, az0 - 0.02, ax + 0.47, hh + 0.05, az1 + 0.02, C.white, GREY); B.solid(ax - 0.45, az0, ax + 0.45, az1, hh);
    B.face(R, 1, ax - 0.45, 0.2, az0 - 0.01, ax + 0.45, hh - 0.1, az0 - 0.01, C.poster, WH);
  }
  if (gas) { B.box(R, Math.min(c0, c1) + 0.15, 1.0, cz0 + 0.1, Math.max(c0, c1) - 0.15, 1.55, cz0 + 0.55, [C.coffee, C.coffee, C.coffee, C.coffee, C.dark, C.dark], WH); }
  B.face(R, 1, ox * 0.5 + mid * 0.5 - 0.6, 2.4, z1 - 0.02, ox * 0.5 + mid * 0.5 + 0.6, 3.0, z1 - 0.02, C.sign, WH);
  lamps(B, R, xa + 0.6, z0 + 0.6, xb - 0.6, z1 - 0.6, H, Math.max(2, Math.round((xb - xa) / 3.2)), Math.max(2, Math.round((z1 - z0) / 3)));
}
function layoutKiosk(P, B, R) {   // tiny walk-in kiosk: counter across the room
  const { xa, xb, z0, z1, H } = P, cz0 = z0 + 1.9, cz1 = cz0 + 0.6, gap = xb - 0.85;
  counterBox(B, R, xa, cz0, gap, cz1); till(B, R, (xa + gap) / 2 - 0.6, cz0 + 0.3);
  B.box(R, xa + 0.2, 1.0, cz0 + 0.05, xa + 1.1, 1.3, cz1 - 0.05, C.snacks, WH);
  B.box(R, xa, 1.1, z1 - 0.3, xb - 1.0, 2.5, z1, [C.white, C.cigs, C.white, C.white, C.white, C.white], WH);
  B.box(R, xb - 0.95, 0, z1 - 0.65, xb, 2.0, z1, [C.white, C.fridge, C.white, C.fridge, C.white, C.white], WH); B.solid(xb - 0.95, z1 - 0.65, xb, z1, 2);
  shelfUnit(B, R, xa, z0 + 0.1, xa + 0.45, cz0 - 0.2, 1.6, 2, C.goodsA); B.solid(xa, z0 + 0.1, xa + 0.45, cz0 - 0.2, 1.6);
  B.face(R, 1, xa + 0.4, 2.55, z1 - 0.02, xa + 1.8, 3.0, z1 - 0.02, C.sign, WH);
  P.clerks.push({ x: (xa + gap) / 2, z: cz1 + 0.6, dx: 0, dz: -1 }); P.spot = { x: (xa + gap) / 2, z: z0 + 1.05 };
  lamps(B, R, xa + 0.5, z0 + 0.5, xb - 0.5, z1 - 0.5, H, 2, 1, 1.0, 0.3);
}
function layoutGlass(P, B, R) {   // beach ice-cream kiosk behind a serving hatch
  const { xa, xb, z0, z1, H } = P;
  B.box(R, -1.5, 0, z0, 1.5, 0.9, z0 + 0.5, [C.white, C.counter, C.white, C.white, C.steel, C.white], WH); B.solid(-1.5, z0, 1.5, z0 + 0.5, 0.9);
  B.box(R, xa, 0, z1 - 0.7, xa + 1.6, 0.9, z1, [C.white, C.white, C.white, C.white, C.freezer, C.white], [0.9, 0.95, 1]); B.solid(xa, z1 - 0.7, xa + 1.6, z1, 0.9);
  B.box(R, xb - 0.7, 0, z1 - 0.6, xb, 1.9, z1, [C.white, C.fridge, C.white, C.fridge, C.white, C.white], WH); B.solid(xb - 0.7, z1 - 0.6, xb, z1, 1.9);
  B.face(R, 1, -0.7, 1.2, z1 - 0.02, 0.7, 2.2, z1 - 0.02, C.iceMenu, WH);
  till(B, R, 1.0, z0 + 0.3);
  P.clerks.push({ x: 0, z: z0 + 1.1, dx: 0, dz: -1 });
  lamps(B, R, xa + 0.5, z0 + 0.5, xb - 0.5, z1 - 0.5, H, 1, 1, 1.2, 0.3);
}
function layoutDiner(P, B, R, RG) {
  const { xa, xb, z0, z1, H } = P, xm = (xa + xb) / 2, bz0 = z1 - 2.45, bz1 = bz0 + 0.65, bx0 = xm - 4.2, bx1 = xm + 4.2;
  counterBox(B, R, bx0, bz0, bx1, bz1, 1.05); till(B, R, xm + 2.6, bz0 + 0.32);
  B.box(R, xm - 1.0, 1.05, bz0 + 0.08, xm + 0.2, 1.5, bz1 - 0.08, [C.pastry, C.pastry, C.pastry, C.pastry, C.white, C.white], WH); B.box(RG, xm - 1.0, 1.05, bz0 + 0.08, xm + 0.2, 1.5, bz1 - 0.08, C.caseGlass, WH);
  for (let x = bx0 + 0.6; x < bx1 - 0.3; x += 1.05) if (Math.abs(x - (xm + 2.6)) > 0.7) { B.box(R, x - 0.05, 0, bz0 - 0.55, x + 0.05, 0.72, bz0 - 0.45, C.steel, WH); B.box(R, x - 0.22, 0.72, bz0 - 0.72, x + 0.22, 0.8, bz0 - 0.28, C.booth, WH); }
  B.box(R, bx0 - 0.4, 0, z1 - 0.65, bx1 + 0.4, 0.95, z1, [C.white, C.counter, C.white, C.white, C.steel, C.white], WH); B.solid(bx0 - 0.4, z1 - 0.65, bx1 + 0.4, z1, 0.95);
  B.box(R, xm - 3.6, 0.95, z1 - 0.55, xm - 2.7, 1.55, z1 - 0.1, C.coffee, WH);
  B.face(R, 1, xm - 1.6, 1.6, z1 - 0.02, xm + 1.6, 2.7, z1 - 0.02, C.menu, WH);
  P.clerks.push({ x: xm + 2.0, z: bz1 + 0.55, dx: 0, dz: -1 }); P.spot = { x: xm + 2.6, z: bz0 - 1.15 };
  // booths along the front wall, away from the door
  for (let x = xa + 1.45; x < xb - 1.3; x += 2.9) {
    if (Math.abs(x) < 2.3) continue;
    B.box(R, x - 0.55, 0.72, z0 + 0.05, x + 0.55, 0.78, z0 + 1.25, C.white, [0.9, 0.88, 0.85]); B.box(R, x - 0.06, 0, z0 + 0.55, x + 0.06, 0.72, z0 + 0.7, C.steel, WH); B.solid(x - 0.55, z0, x + 0.55, z0 + 1.25, 0.78);
    for (const sd of [-1, 1]) { const bx = x + sd * 1.0; B.box(R, bx - 0.28, 0, z0, bx + 0.28, 0.45, z0 + 1.3, C.booth, WH); B.box(R, sd > 0 ? bx + 0.12 : bx - 0.28, 0.45, z0, sd > 0 ? bx + 0.28 : bx - 0.12, 1.15, z0 + 1.3, C.booth, WH); B.solid(bx - 0.28, z0, bx + 0.28, z0 + 1.3, 0.45); }
  }
  lamps(B, R, xa + 0.8, z0 + 0.6, xb - 0.8, z1 - 0.6, H, 5, 2, 0.9, 0.3);
}
function layoutJewel(P, B, R, RG) {
  const { xa, xb, z0, z1, H } = P, xm = (xa + xb) / 2, cz0 = z1 - 2.5, cz1 = cz0 + 0.65;
  const vitrine = (x0, z0_, x1, z1_, glass = true) => { B.box(R, x0, 0, z0_, x1, 0.9, z1_, C.panel, WH, 15); B.tiles(R, 4, x0, 0.9, z0_, x1, 0.9, z1_, 0.5, C.jewels, WH); if (glass) B.box(RG, x0 + 0.03, 0.9, z0_ + 0.03, x1 - 0.03, 1.3, z1_ - 0.03, C.caseGlass, WH, 31); B.solid(x0, z0_, x1, z1_, glass ? 1.3 : 0.9); };
  vitrine(xm - 2.6, cz0, xm + 2.6, cz1);
  for (let z = z0 + 1.2; z < cz0 - 0.9; z += 1.7) { vitrine(xa, z, xa + 0.7, z + 1.4); vitrine(xb - 0.7, z, xb, z + 1.4); }
  if (cz0 - z0 > 4.2) { vitrine(xm - 2.1, z0 + 2.4, xm - 0.85, z0 + 3.3); vitrine(xm + 0.85, z0 + 2.4, xm + 2.1, z0 + 3.3); }
  B.box(R, xm - 0.7, 0, z1 - 0.65, xm + 0.7, 1.5, z1, [C.white, C.safe, C.metal, C.metal, C.metal, C.white], WH); B.solid(xm - 0.7, z1 - 0.65, xm + 0.7, z1, 1.5);
  for (const sd of [-1, 1]) B.box(R, xm + sd * 2.2 - 0.4, 1.2, z1 - 0.3, xm + sd * 2.2 + 0.4, 2.2, z1, [C.white, C.jewels, C.white, C.white, C.white, C.white], WH);
  P.clerks.push({ x: xm - 1.1, z: cz1 + 0.55, dx: 0, dz: -1 }); P.spot = { x: xm, z: cz0 - 1.0 };
  for (let i = 0; i < 2; i++) { const x = xm + (i ? 1.8 : -1.8), z = (z0 + z1) / 2; B.box(R, x - 0.02, H - 0.6, z - 0.02, x + 0.02, H, z + 0.02, C.metal, WH); B.box(R, x - 0.35, H - 0.75, z - 0.35, x + 0.35, H - 0.6, z + 0.35, C.lamp, [1.3, 1.2, 1]); }
  lamps(B, R, xa + 0.8, z0 + 0.8, xb - 0.8, z1 - 0.8, H, 2, 2, 0.5, 0.5);
}
function layoutBank(P, B, R, RG) {
  const { xa, xb, z0, z1, H } = P, xm = (xa + xb) / 2 - 0.8, zc = z0 + (z1 - z0) * 0.58, gx = xb - 1.9;
  // teller line with a glass screen and three windows, a gate on the left side to the staff area
  B.box(R, xa, 0, zc, gx, 1.05, zc + 0.7, [C.white, C.panel, C.white, C.white, C.marble, C.white], WH); B.box(R, xa, 1.05, zc - 0.05, gx, 1.1, zc + 0.75, C.marble, [0.9, 0.9, 0.88]); B.solid(xa, zc, gx, zc + 0.7, 1.1);
  const wins = [xm - 4, xm, xm + 4];
  let x = xa; for (const wx of [...wins, gx + 0.6]) { const e = Math.min(gx, wx - 0.6); if (e > x) { B.box(RG, x, 1.1, zc + 0.3, e, 2.5, zc + 0.36, C.glass, WH, 15); } x = wx + 0.6; }
  B.box(R, xa, 2.5, zc + 0.25, gx, 2.85, zc + 0.42, C.dark, WH);
  for (const wx of wins) { B.face(R, 1, wx - 0.55, 2.52, zc + 0.24, wx + 0.55, 2.82, zc + 0.24, C.teller, WH); P.clerks.push({ x: wx, z: zc + 1.25, dx: 0, dz: -1 }); till(B, R, wx + 0.45, zc + 0.45); }
  P.spot = { x: xm, z: zc - 0.95 };
  // vault door on the back wall and desks behind the line
  B.box(R, xm - 1.9, 0, z1 - 0.3, xm + 1.9, 3.5, z1, C.steel, [0.8, 0.82, 0.85]); B.face(R, 1, xm - 1.5, 0.15, z1 - 0.31, xm + 1.5, 3.15, z1 - 0.31, C.vault, WH);
  B.box(R, xm + 1.55, 1.2, z1 - 0.55, xm + 1.7, 2.1, z1 - 0.3, C.steel, WH); B.solid(xm - 1.9, z1 - 0.6, xm + 1.9, z1, 3.5);
  B.face(R, 1, xm - 1.2, 3.55, z1 - 0.02, xm + 1.2, 4.1, z1 - 0.02, C.logo, WH);
  for (const dx of [-6.2, 5.0]) { const cx = xm + dx; if (cx - 1 < xa || cx + 1 > gx) continue; B.box(R, cx - 0.9, 0.72, z1 - 2.2, cx + 0.9, 0.78, z1 - 1.4, C.wood, WH); B.box(R, cx - 0.85, 0, z1 - 2.15, cx + 0.85, 0.72, z1 - 2.05, C.panel, WH); B.box(R, cx - 0.2, 0.78, z1 - 1.9, cx + 0.2, 1.1, z1 - 1.85, C.dark, WH); B.solid(cx - 0.9, z1 - 2.2, cx + 0.9, z1 - 1.4, 0.78); }
  // lobby: queue ropes, benches, plants
  const qz0 = zc - 3.6, qz1 = zc - 1.6;
  for (let i = 0; i < 4; i++) { const px = xm - 2.4 + i * 1.6; for (const pz of [qz0, qz1]) { B.box(R, px - 0.05, 0, pz - 0.05, px + 0.05, 0.95, pz + 0.05, C.steel, WH); B.box(R, px - 0.12, 0, pz - 0.12, px + 0.12, 0.04, pz + 0.12, C.steel, WH); } if (i < 3) B.box(R, px + 0.05, 0.82, qz0 - 0.02, px + 1.55, 0.86, qz0 + 0.02, C.rope, WH); }
  for (const sd of [-1, 1]) { const bx = sd > 0 ? xb - 0.55 : xa + 0.05; for (const bz of [z0 + 2.2, z0 + 5.0]) { if (bz + 1.8 > zc - 0.5) continue; B.box(R, bx, 0.42, bz, bx + 0.5, 0.5, bz + 1.8, C.wood, WH); B.box(R, bx + 0.05, 0, bz + 0.1, bx + 0.45, 0.42, bz + 0.2, C.metal, WH); B.box(R, bx + 0.05, 0, bz + 1.6, bx + 0.45, 0.42, bz + 1.7, C.metal, WH); B.solid(bx, bz, bx + 0.5, bz + 1.8, 0.5); } }
  for (const px of [xa + 0.5, xb - 0.5]) { B.box(R, px - 0.3, 0, z0 + 0.6, px + 0.3, 0.55, z0 + 1.2, C.dark, WH); B.box(R, px - 0.45, 0.55, z0 + 0.45, px + 0.45, 1.6, z0 + 1.35, C.plant, WH); B.solid(px - 0.3, z0 + 0.6, px + 0.3, z0 + 1.2, 1.2); }
  lamps(B, R, xa + 1, z0 + 1, xb - 1, z1 - 1, H, 4, 4, 1.4, 0.4);
}

// ---------- building one place ----------
function build(q, cfg, glob, jobs) {
  const f = scanFacade(q, cfg.snap), hw = (cfg.door || 1.8) / 2, hatch = cfg.hatch;
  const sd = cfg.snap && f.pane ? f.pane.s : 0, F = { x: -f.n.x, z: -f.n.z };
  const O0 = { x: f.Fp.x + f.t.x * sd, y: 0, z: f.Fp.z + f.t.z * sd }, fy = groundY(O0.x + F.x * 1.2, O0.z + F.z * 1.2);
  const O = { x: O0.x, y: fy + 0.02, z: O0.z }, B = Frame(O, F);
  // room size inside the building box (scanned before any hole exists); local +x = left looking in = world t
  let L = extent(B, fy, 1, 0, 40), Rr = extent(B, fy, -1, 0, 40), D = extent(B, fy, 0, 1, 60) + 0.7;
  const bp = B.w(0, 1.5, 0.7), bx = boxAt(bp[0], fy + 1.5, bp[2]);   // stay inside this building's own box (a neighbour's awnings may poke into the block)
  if (bx) { const lx = (x, z) => (x - O.x) * B.Lx + (z - O.z) * B.Lz, lz = (x, z) => (x - O.x) * F.x + (z - O.z) * F.z, xs = [lx(bx.x0, bx.z0), lx(bx.x1, bx.z1)], zs = [lz(bx.x0, bx.z0), lz(bx.x1, bx.z1)]; L = Math.min(L, Math.max(...xs)); Rr = Math.min(Rr, -Math.min(...xs)); D = Math.min(D, Math.max(...zs)); }
  const H = cfg.h, W = Math.min(cfg.w, L + Rr - 0.9); let xa = -W / 2, xb = W / 2;
  if (xb > L - 0.45) { xb = L - 0.45; xa = xb - W; } if (xa < -Rr + 0.45) { xa = -Rr + 0.45; xb = xa + W; }
  const z0 = T, z1 = T + Math.min(cfg.d, D - T - 0.45);
  const P = { q, cfg, k: cfg.k, B, O, F, fy, hw, eL: L + 2, eR: -Rr - 2, xa, xb, z0, z1, H, hatch, clerks: [], peds: [], spot: null, door: null, dk: 0, open: 0 };
  // openings in the front wall: [x0, y0, x1, y1]
  const dh = cfg.k === 'bank' ? 2.9 : 2.5, doorR = hatch ? [-hatch[2] / 2, hatch[0], hatch[2] / 2, hatch[1]] : [-hw, 0, hw, dh], open = [doorR];
  P.dh = dh;
  let win = null;
  if (f.bay && !hatch) {   // city storefront: replace the whole painted bay, add a shop window on the wider side
    const sL = f.bay.s1 - sd, sR = f.bay.s0 - sd, left = sL - hw > -hw - sR;
    const a = left ? hw + 0.55 : Math.max(sR + 0.5, -hw - 0.55 - 4.2), b = left ? Math.min(sL - 0.5, hw + 0.55 + 4.2) : -hw - 0.55;
    if (b - a > 1.2) { win = [Math.max(a, xa + 0.3), 0.75, Math.min(b, xb - 0.3), 2.7]; if (win[2] - win[0] > 1) open.push(win); else win = null; }
    jobs.push({ v: true, O: { x: O.x, y: O.y, z: O.z }, n: f.n, t: f.t, s0: f.bay.s0 - sd, s1: f.bay.s1 - sd, y0: f.bay.y0 - 0.04, y1: f.bay.y1, o0: -0.03, o1: 0.03 });
    const p0 = B.w(f.bay.s0 - sd, 0, 0), p1 = B.w(f.bay.s1 - sd, 0, 0), p2 = B.w(0, 0, -1.0);
    jobs.unshift({ del: [Math.min(p0[0], p1[0], p2[0]) - 0.01, fy - 0.4, Math.min(p0[2], p1[2], p2[2]) - 0.01, Math.max(p0[0], p1[0], p2[0]) + 0.01, fy + 1.2, Math.max(p0[2], p1[2], p2[2]) + 0.01] });   // planters in front of the bay
    P.bay = [f.bay.s0 - sd, f.bay.y0 - 0.02, f.bay.s1 - sd, f.bay.y1];
  } else {
    const r = doorR, p0 = B.w(r[0] - 0.75, 0, 0.12), p1 = B.w(r[2] + 0.75, 0, -0.12);
    jobs.unshift({ del: [Math.min(p0[0], p1[0]), fy + 0.1, Math.min(p0[2], p1[2]), Math.max(p0[0], p1[0]), fy + 2.45, Math.max(p0[2], p1[2])] });   // the painted door
    jobs.push({ v: true, O: { x: O.x, y: O.y, z: O.z }, n: f.n, t: f.t, s0: r[0], s1: r[2], y0: hatch ? r[1] : -0.5, y1: r[3], o0: -0.05, o1: 0.3 });
  }
  // anything of the old building inside the room (plinth tops of small houses, a neighbour's awning) is clipped away; the plinth in the doorway too
  const fr = B.rect(xa + 0.01, z0 + 0.01, xb - 0.01, z1 - 0.01); jobs.push({ box: [fr[0], O.y + 0.01, fr[1], fr[2], O.y + H - 0.01, fr[3]] });
  if (!hatch) { const dr = B.rect(-hw, -0.3, hw, z0 + 0.1); jobs.push({ h: true, x0: dr[0], z0: dr[1], x1: dr[2], z1: dr[3], ya: fy + 0.12, yb: fy + 0.4 }); }
  P.win = win;
  // ---- shell (always drawn: stops you seeing through the building from afar) ----
  const S = glob.o, SG = glob.g, k = cfg.k, wallC = k === 'jewel' || k === 'bank' ? C.wall : k === 'diner' ? C.stripe : k === 'glass' ? C.wall : C.wallTile, floorC = { butik: C.tile, gas: C.tile, kiosk: C.tile, glass: C.wood, diner: C.check, jewel: C.carpet, bank: C.marble }[k];
  B.tiles(S, 4, xa, 0, z0, xb, 0, z1, k === 'bank' ? 1.6 : 1.0, floorC, WH);
  if (!hatch) B.tiles(S, 4, -hw, 0, 0, hw, 0, z0, 1, floorC, [0.85, 0.85, 0.85]);
  B.tiles(S, 5, xa, H, z0, xb, H, z1, 1.2, C.ceil, WH);
  const WC = { butik: [0.86, 0.93, 0.86], gas: [0.95, 0.9, 0.84], kiosk: [0.97, 0.92, 0.8], glass: [1, 0.9, 0.95], diner: WH, jewel: [0.93, 0.86, 0.8], bank: [0.9, 0.88, 0.84] }[k];
  const wallT = (f2, x0, y0, z0_, x1, y1, z1_) => { const lo = k === 'jewel' || k === 'bank' ? 1.0 : 0.12; B.tiles(S, f2, x0, y0 + lo, z0_, x1, y1, z1_, 1.4, wallC, WC); B.tiles(S, f2, x0, y0, z0_, x1, y0 + lo, z1_, 1.4, lo > 0.5 ? C.panel : C.dark, WH); };
  wallT(3, xb, 0, z0, xb, H, z1); wallT(2, xa, 0, z0, xa, H, z1); wallT(1, xa, 0, z1, xb, H, z1);
  for (const r of minus(xa, 0, xb, H, open)) { const lo = Math.min(r[3], k === 'jewel' || k === 'bank' ? 1.0 : 0.12); if (r[1] < lo) B.tiles(S, 0, r[0], r[1], z0, r[2], lo, z0, 1.4, lo > 0.5 ? C.panel : C.dark, WH); if (r[3] > Math.max(r[1], lo)) B.tiles(S, 0, r[0], Math.max(r[1], lo), z0, r[2], r[3], z0, 1.4, wallC, WC); }
  for (const r of open) {   // reveals through the wall thickness
    B.face(S, 3, r[2], r[1], 0, r[2], r[3], z0, C.metal, [0.75, 0.75, 0.75]); B.face(S, 2, r[0], r[1], 0, r[0], r[3], z0, C.metal, [0.75, 0.75, 0.75]); B.face(S, 5, r[0], r[3], 0, r[2], r[3], z0, C.metal, [0.75, 0.75, 0.75]);
    if (r[1] > 0.01) B.face(S, 4, r[0], r[1], 0, r[2], r[1], z0, r === win ? C.white : C.steel, r === win ? GREY : WH);
  }
  // facade side: a new storefront over the bay (city) or just frames
  if (P.bay) {
    const [s0, y0, s1, y1] = P.bay, band = 3.05;
    for (const r of minus(s0, y0, s1, y1, open)) { if (r[1] < band) B.tiles(S, 1, r[0], r[1], 0, r[2], Math.min(band, r[3]), 0, 1.6, C.wallTile, [0.36, 0.37, 0.39]); if (r[3] > band) B.face(S, 1, r[0], Math.max(band, r[1]), 0, r[2], r[3], 0, C.white, hexRGB(BAND[k] || '#333')); }
    if (win) { B.box(S, win[0] - 0.06, win[1] - 0.12, -0.12, win[2] + 0.06, win[1], 0, C.steel, WH, 2 | 4 | 8 | 16); B.face(SG, 1, win[0], win[1], 0.12, win[2], win[3], 0.12, C.glass, WH); for (const x of [win[0], win[2]]) B.box(S, x - 0.06, win[1], -0.06, x + 0.06, win[3] + 0.06, 0, C.dark, WH, 2 | 4 | 8); B.box(S, win[0] - 0.06, win[3], -0.06, win[2] + 0.06, win[3] + 0.1, 0, C.dark, WH, 2 | 4 | 8 | 16 | 32); }
  }
  const dr = doorR; for (const x of [dr[0], dr[2]]) B.box(S, x - 0.08, dr[1], -0.08, x + 0.08, dr[3] + 0.08, 0, C.dark, WH, 2 | 4 | 8); B.box(S, dr[0] - 0.08, dr[3], -0.08, dr[2] + 0.08, dr[3] + 0.16, 0, C.dark, WH, 2 | 4 | 8 | 16 | 32);
  if (hatch) { B.box(S, dr[0] - 0.1, hatch[0] - 0.06, -0.38, dr[2] + 0.1, hatch[0], 0, C.steel, WH, 2 | 4 | 8 | 16 | 32); }
  // ---- decoration (drawn near only) ----
  const R = new Geo(), RG = new Geo();
  ({ butik: (a, b, c, d) => layoutShop(a, b, c, d, false), gas: (a, b, c, d) => layoutShop(a, b, c, d, true), kiosk: layoutKiosk, glass: layoutGlass, diner: layoutDiner, jewel: layoutJewel, bank: layoutBank })[k](P, B, R, RG);
  P.mesh = new THREE.Group();
  for (const [g, m] of [[R, matO], [RG, matG]]) if (g.p.length) { const me = new THREE.Mesh(g.build(), m); me.matrixAutoUpdate = false; me.userData.int = 1; P.mesh.add(me); }
  P.mesh.matrixAutoUpdate = false; G.scene.add(P.mesh);
  // sliding glass doors: one mesh, two panels, vertices moved when they open
  if (!hatch) {
    const g = new THREE.BufferGeometry(), pos = new Float32Array(24), uv = new Float32Array(16), c = UV(C.doorGlass);
    for (let i = 0; i < 2; i++) uv.set([c[2], c[1], c[0], c[1], c[0], c[3], c[2], c[3]], i * 8);   // reads right from the street
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    const dm = new THREE.Mesh(g, matDoor); dm.matrixAutoUpdate = false; dm.userData.int = 1; dm.frustumCulled = false; G.scene.add(dm); P.door = dm; setDoor(P, 0);
  }
  // ---- collision: holes in the building box, room walls, thin walls for rays ----
  const r1 = B.rect(xa - 0.2, z0 - 0.2, xb + 0.2, z1 + 0.2); addHole(r1[0], r1[1], r1[2], r1[3], fy - 1, fy + H);
  if (hatch) { const r2 = B.rect(dr[0], -0.45, dr[2], z0 + 0.1); addHole(r2[0], r2[1], r2[2], r2[3], fy + hatch[0], fy + hatch[1]); }
  else { const r2 = B.rect(-hw, -0.45, hw, z0 + 0.1); addHole(r2[0], r2[1], r2[2], r2[3], fy - 1, fy + dh); }
  const top = H + 0.3, WT = 0.6;
  B.solid(xb, 0, xb + WT, z1 + WT, top); B.solid(xa - WT, 0, xa, z1 + WT, top); B.solid(xa - WT, z1, xb + WT, z1 + WT, top);
  if (hatch) B.solid(xa - WT, 0, xb + WT, z0, top);
  else { B.solid(hw, 0, xb + WT, z0, top); B.solid(xa - WT, 0, -hw, z0, top); }
  for (const b of B.sol) addBox(...b); B.sol.length = 0;
  const tb = (x0, y0, z0_, x1, y1, z1_) => { const a = B.w(x0, y0, z0_), b = B.w(x1, y1, z1_); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])]; };
  const thin = [tb(xb, 0, 0, xb + 0.3, top, z1 + 0.3), tb(xa - 0.3, 0, 0, xa, top, z1 + 0.3), tb(xa - 0.3, 0, z1, xb + 0.3, top, z1 + 0.3), tb(xa - 0.3, H, -0.1, xb + 0.3, H + 0.3, z1 + 0.3)];
  for (const r of minus(xa - 0.3, -0.3, xb + 0.3, H + 0.3, [doorR])) thin.push(tb(r[0], r[1], 0, r[2], r[3], z0));
  const all = tb(xa - 0.3, -0.3, -0.5, xb + 0.3, H + 0.3, z1 + 0.3); addThin(all, thin); P.thinBB = all;
  // world boxes for quick tests: room interior and the doorway channel
  P.room = tb(xa, -1, z0, xb, H, z1); P.chan = tb(dr[0], -1, -0.45, dr[2], hatch ? H : dh, z0);
  // robbery marker (city kiosks / shops / diner / jeweller / bank: inside at the counter; hatch kiosks keep theirs outside)
  if (P.spot) { const p = B.w(P.spot.x, 0, P.spot.z); q.x = p[0]; q.z = p[2]; q.g.position.set(q.x, q.y + 0.03, q.z); q.g.updateMatrixWorld(true); }
  P.cx = O.x + F.x * (z0 + z1) / 2; P.cz = O.z + F.z * (z0 + z1) / 2;
  P.out = B.w(0, 0, -1.6); P.inn = B.w(0, 0, z0 + 1.1); P.dc = B.w(0, 0, 0.2);
  ROOMS.push(P); q.room = P;
  return P;
}
const hexRGB = h => { const c = new THREE.Color(h); return [c.r * 1.1, c.g * 1.1, c.b * 1.1]; };
let matDoor;
function setDoor(P, k) {
  const a = P.door.geometry.attributes.position, A = a.array, hw = P.hw, z = 0.14, h = P.dh - 0.02, s = hw * 0.92 * k; let i = 0;
  const put = (x, y) => { const p = P.B.w(x, y, z); A[i++] = p[0]; A[i++] = p[1]; A[i++] = p[2]; };
  put(s, 0); put(s + hw, 0); put(s + hw, h); put(s, h);
  put(-s - hw, 0); put(-s, 0); put(-s, h); put(-s - hw, h);
  a.needsUpdate = true; P.dk = k;
}

// ---------- init ----------
export function initInteriors() {
  const t0 = performance.now(), tex = atlas();
  matO = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true });
  matG = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  matDoor = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const glob = { o: new Geo(), g: new Geo() }, jobs = [];
  for (const q of PLACES) { const c = CFG[q.name]; if (!c || !q.T.rob) continue; try { build(q, c, glob, jobs); } catch (e) { console.error('interior ' + q.name, e); } }
  try { G.interiorCut = cutMeshes(jobs); } catch (e) { console.error('interior cut', e); }
  for (const [g, m] of [[glob.o, matO], [glob.g, matG]]) if (g.p.length) { const me = new THREE.Mesh(g.build(), m); me.matrixAutoUpdate = false; G.scene.add(me); }
  if (G.timing) G.timing.interiors = performance.now() - t0;
  G.rooms = ROOMS; G.route = route; G.camClamp = camClamp; G.wallBetween = wallBetween; G.roomAt = roomAt;
}

// ---------- queries ----------
const inB = (b, x, y, z) => x > b[0] && x < b[3] && z > b[2] && z < b[5] && y > b[1] && y < b[4];
export function roomAt(x, y, z) { for (const P of near) if (inB(P.room, x, y, z) || inB(P.chan, x, y, z)) return P; return null; }
// segment a -> b crosses a room wall?
function wallBetween(a, b) {
  if (!near.length) return false; const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz); if (l < 0.05) return false;
  return rayThin(a.x, a.y, a.z, dx / l, dy / l, dz / l, l) < l - 0.05;
}
// walking targets for people: through the door when the target and the walker are on different sides of a room wall
function route(n, tx, tz) {
  if (!near.length || n.clerk) return null; const p = n.pos, y = p.y + 0.5;
  for (const P of near) {
    if (P.hatch || Math.abs(p.x - P.cx) + Math.abs(p.z - P.cz) > 140) continue;
    const pR = inB(P.room, p.x, y, p.z), pC = !pR && inB(P.chan, p.x, y, p.z), tin = inB(P.room, tx, y, tz) || inB(P.chan, tx, y, tz);
    if (!pR && !pC && !tin) continue;
    let t = null;
    if (!n.cop && n.state !== 'fight') { t = P.out; if (tin && !pR && !pC && n.state === 'walk') n.target = null; }   // passers-by never go in (and walk out if pushed in)
    else if (tin) {
      if (pR) return null; if (pC) t = P.inn;
      else {
        const lx = (p.x - P.O.x) * P.B.Lx + (p.z - P.O.z) * P.B.Lz, lz = (p.x - P.O.x) * P.F.x + (p.z - P.O.z) * P.F.z;
        if (lz > -0.3) {   // beside / behind the building: out past its side, then along it to the front
          const ex = lx > 0 ? P.eL : P.eR, w = Math.abs(lx) < Math.abs(ex) - 0.6 ? [ex, lz] : [ex, -2.5];
          RT.x = P.O.x + P.B.Lx * w[0] + P.F.x * w[1]; RT.z = P.O.z + P.B.Lz * w[0] + P.F.z * w[1]; return RT;
        }
        t = Math.abs(lx) < P.hw - 0.25 && lz > -2.2 ? P.inn : P.out;
      }
    } else if (pC) t = P.out;
    else { const lx = (p.x - P.O.x) * P.B.Lx + (p.z - P.O.z) * P.B.Lz, lz = (p.x - P.O.x) * P.F.x + (p.z - P.O.z) * P.F.z; t = Math.abs(lx) < P.hw - 0.25 && lz < P.z0 + 1.4 ? P.out : P.inn; }
    RT.x = t[0]; RT.z = t[2]; return RT;
  }
  return null;
}
// keep the third-person camera inside the room the player is in (and off the walls, so the near plane never pokes through)
function camClamp(c) {
  const pl = G.player, P = G.inRoom; if (!P || pl.vehicle) return;
  const B = P.B, lx = (c.x - P.O.x) * B.Lx + (c.z - P.O.z) * B.Lz, lz = (c.x - P.O.x) * P.F.x + (c.z - P.O.z) * P.F.z, m = 0.6;
  let x = lx, z = lz, y = c.y - P.O.y;
  if (z < -0.05) return;   // out on the street, looking in through the door
  if (z > P.z0 - 0.05 || Math.abs(x) > P.hw) { x = clamp(x, P.xa + m, P.xb - m); z = clamp(z, P.z0 + m, P.z1 - m); }
  else x = clamp(x, -P.hw + 0.25, P.hw - 0.25);
  y = clamp(y, 0.4, P.H - 0.45);
  c.x = P.O.x + B.Lx * x + P.F.x * z; c.z = P.O.z + B.Lz * x + P.F.z * z; c.y = P.O.y + y;
  const hx = c.x - pl.pos.x, hz = c.z - pl.pos.z, hy = c.y - pl.pos.y - 1.5; if (hx * hx + hy * hy + hz * hz < 0.36 && !G.scoped) pl.person.group.visible = false;
}

// ---------- clerks ----------
const LOOK = { kiosk: 0xd8a316, butik: 0x2f8a3e, gas: 0xc41e1e, glass: 0xe05a9a, diner: 0xf2f2ee, jewel: 0x22262c, bank: 0x1c2b4c };
function spawnClerk(P, c) {
  const p = P.B.w(c.x, 0, c.z), n = new Ped(p[0], p[2], { state: 'stand', act: 'idle', timer: 1e9, look: { shirt: LOOK[P.k], sleeve: P.k === 'bank' || P.k === 'jewel' ? 'long' : 'tee', bottom: 'trousers' }, yaw: P.B.yaw(c.dx, c.dz) });
  n.clerk = P; n.tough = false; n.face = null; n.mode = 'idle'; n.k = 0; n.hold = 0; n.facePt = { pos: { x: p[0] + (P.B.Lx * c.dx + P.F.x * c.dz) * 3, z: p[2] + (P.B.Lz * c.dx + P.F.z * c.dz) * 3 } };
  n.bumped = () => {}; n.scare = () => { if (n.dead) return; const r = robNow(); if (r && r.q === P.q) return; n.mode = 'cower'; n.hold = 7 + Math.random() * 4; };
  n.update(0); return n;
}
const BI = { CH: 1, HD: 2, UAL: 3, FAL: 4, UAR: 5, FAR: 6, THL: 7, SHL: 8, THR: 9, SHR: 10 };
// hands up / cower on top of whatever the rig animated this frame (blend k)
function pose(n, k) {
  if (k < 0.01 || !n.person.bones) return; const b = n.person.bones, tpl = n.person.tpl, set = (i, x, y, z, ap = 0) => { const r = b[i].rotation; r.x += (x - r.x) * k; r.y += (y - r.y) * k; r.z += (z - ap - r.z) * k; };
  if (n.mode === 'up' || (n.mode === 'idle' && n.last === 'up')) {
    set(BI.UAL, -2.55, 0, 0.45, tpl.apL); set(BI.UAR, -2.55, 0, -0.45, tpl.apR); set(BI.FAL, -0.85, 0, 0); set(BI.FAR, -0.85, 0, 0); set(BI.HD, -0.12, 0, 0); set(BI.CH, -0.06, 0, 0);
  } else {
    set(BI.THL, -1.45, 0, 0.12); set(BI.THR, -1.45, 0, -0.12); set(BI.SHL, 2.25, 0, 0); set(BI.SHR, 2.25, 0, 0); set(BI.CH, 0.65, 0, 0); set(BI.HD, 0.35, 0, 0);
    set(BI.UAL, -2.3, 0, 0.3, tpl.apL); set(BI.UAR, -2.3, 0, -0.3, tpl.apR); set(BI.FAL, -2.1, 0, 0); set(BI.FAR, -2.1, 0, 0);
    b[0].position.y += (n.person.hipsY - 0.5 - b[0].position.y) * k;
  }
}
function updateClerks(P, dt, d) {
  const r = robNow(), robbing = r && r.q === P.q, pl = G.player, inside = G.inRoom === P;
  for (let i = 0; i < P.clerks.length; i++) {
    let n = P.peds[i];
    if (n && (n.removed || n.dead)) { if (!n.removed && !P.deadT) P.deadT = G.now; if (n.removed) P.peds[i] = n = null; }
    if (!n) {
      if (d > 110) continue;
      if (P.deadT && (G.now - P.deadT < 60 || inside || d < 25)) continue;   // a new clerk after a minute, not in front of you
      P.deadT = 0; P.peds[i] = n = spawnClerk(P, P.clerks[i]);
    }
    if (n.dead || n.rag || n.rise) continue;
    if (robbing) { n.mode = 'up'; n.hold = 3.5; } else if (n.hold > 0) { n.hold -= dt; if (n.hold <= 0) { n.last = n.mode; n.mode = 'idle'; } }
    n.state = 'stand'; n.timer = 1e9; n.face = inside && n.mode !== 'cower' ? pl : n.facePt;
    n.k += ((n.mode === 'idle' ? 0 : 1) - n.k) * Math.min(1, dt * 6);
    if (n.dist < 120) pose(n, n.k);
  }
}

// ---------- per frame ----------
export function updateInteriors(dt) {
  if (!ROOMS.length) return;
  const pl = G.player, p = pl.pos;
  lodT -= dt;
  if (lodT <= 0) {
    lodT = 0.25; near.length = 0;
    for (const P of ROOMS) { P.d = Math.hypot(p.x - P.cx, p.z - P.cz); const vis = P.d < LOD; P.mesh.visible = vis; if (P.door) P.door.visible = vis; if (P.d < 160) near.push(P); }
  }
  let inR = null;
  for (const P of near) {
    if (!pl.vehicle && (inB(P.room, p.x, p.y + 0.5, p.z) || inB(P.chan, p.x, p.y + 0.5, p.z))) inR = P;
    if (P.door && P.d < 60) {   // doors slide open for anyone close
      const dx = P.dc[0], dz = P.dc[2]; let want = Math.hypot(p.x - dx, p.z - dz) < 3.4 && Math.abs(p.y - P.O.y) < 2.5 ? 1 : 0;
      if (!want) for (const n of G.peds) if (!n.dead && Math.abs(n.pos.x - dx) < 3 && Math.abs(n.pos.z - dz) < 3) { want = 1; break; }
      const k = clamp(P.dk + (want ? dt * 2.6 : -dt * 1.6), 0, 1); if (k !== P.dk) setDoor(P, k);
    }
    updateClerks(P, dt, P.d);
  }
  G.inRoom = inR;
}
