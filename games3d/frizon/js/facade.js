// Procedural building facades: textures (colour + night emissive + normal map) and a builder that
// adds real relief (ledges, pilasters, balconies, awnings, parapets, crowns) on top of textured walls.
import { THREE, Geo, canvasTex, rnd, pick } from './util.js';
import { nightMats } from './env.js';
import { addBox } from './collide.js';
import { aoMaterial } from './tex.js';

export const FLOOR = 3.4, GF = 4.6, TW = 25.6, TH = FLOOR * 8;

// face frames of an axis aligned box: origin = bottom-left seen from outside, t = to the right, n = outward
export const frames = (cx, cz, hx, hz) => [
  { ox: cx - hx, oz: cz + hz, tx: 1, tz: 0, nx: 0, nz: 1, w: 2 * hx },
  { ox: cx + hx, oz: cz - hz, tx: -1, tz: 0, nx: 0, nz: -1, w: 2 * hx },
  { ox: cx + hx, oz: cz + hz, tx: 0, tz: -1, nx: 1, nz: 0, w: 2 * hz },
  { ox: cx - hx, oz: cz - hz, tx: 0, tz: 1, nx: -1, nz: 0, w: 2 * hz },
];
export const P = (f, s, y, o) => [f.ox + f.tx * s + f.nx * o, y, f.oz + f.tz * s + f.nz * o];
// box in face space. mask bits: 1 front, 2 top, 4 bottom, 8 sides, 16 back
export function obox(g, f, s0, s1, y0, y1, o0, o1, col, m = 15, uv) {
  if (m & 1) g.quad(P(f, s0, y0, o1), P(f, s1, y0, o1), P(f, s1, y1, o1), P(f, s0, y1, o1), uv, col);
  if (m & 2) g.quad(P(f, s0, y1, o1), P(f, s1, y1, o1), P(f, s1, y1, o0), P(f, s0, y1, o0), uv, col);
  if (m & 4) g.quad(P(f, s0, y0, o0), P(f, s1, y0, o0), P(f, s1, y0, o1), P(f, s0, y0, o1), uv, col);
  if (m & 8) { g.quad(P(f, s1, y0, o1), P(f, s1, y0, o0), P(f, s1, y1, o0), P(f, s1, y1, o1), uv, col); g.quad(P(f, s0, y0, o0), P(f, s0, y0, o1), P(f, s0, y1, o1), P(f, s0, y1, o0), uv, col); }
  if (m & 16) g.quad(P(f, s1, y0, o0), P(f, s0, y0, o0), P(f, s0, y1, o0), P(f, s1, y1, o0), uv, col);
}
// vertical cylinder / cone frustum (n sides) with optional top cap
export function cyl(g, cx, cz, r0, r1, y0, y1, n, col, cap = true, uv) {
  const p = (k, r, y) => { const a = k / n * Math.PI * 2; return [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]; };
  for (let k = 0; k < n; k++) {
    g.quad(p(k + 1, r0, y0), p(k, r0, y0), p(k, r1, y1), p(k + 1, r1, y1), uv, col);
    if (cap && r1 > 0.01) g.tri([cx, y1, cz], p(k + 1, r1, y1), p(k, r1, y1), col);
  }
}
// colour cells of the sign palette texture (emissive at night)
export const SIGN = { red: 0, cyan: 1, yellow: 2, magenta: 3, green: 4, white: 5, orange: 6, blue: 7 };
export const signUV = k => [(k + 0.3) / 8, 0.3, (k + 0.7) / 8, 0.7];
const SIGNCOL = ['#ff3528', '#22e0ff', '#ffd22e', '#ff3fd0', '#3dff6a', '#fff6e0', '#ff8a1e', '#3a6cff'];

const STY = [
  { n: 'glassBlue', wall: '#3c4f5e', glass: 1, g0: [150, 195, 228], g1: '#27425c', frame: '#2b3540', fw: 3, win: [4, 4, 120, 94], mv: [0.5], mh: [], lit: 0.42, rough: 0.16, metal: 0.55, blind: 'rgba(225,230,235,0.45)', trim: [0.36, 0.42, 0.48] },
  { n: 'glassDark', wall: '#1b2024', glass: 1, g0: [120, 140, 150], g1: '#12161a', frame: '#0d1012', fw: 3, win: [3, 3, 122, 102], mv: [], mh: [], lit: 0.34, rough: 0.1, metal: 0.7, blind: 'rgba(200,200,190,0.3)', trim: [0.14, 0.15, 0.16] },
  { n: 'stone', wall: '#b9ad94', g0: [128, 152, 170], g1: '#27323c', frame: '#5b5547', fw: 4, win: [38, 16, 52, 92], mv: [0.5], mh: [0.38], sill: '#d6ccb4', lit: 0.4, rough: 0.9, metal: 0, blind: 'rgba(235,228,205,0.85)', trim: [0.76, 0.71, 0.6], pil: 1, ledge: 4, crown: 1 },
  { n: 'brick', wall: [138, 72, 52], brick: 1, g0: [130, 150, 165], g1: '#232c34', frame: '#e9e4d8', fw: 5, win: [36, 22, 56, 84], mv: [0.5], mh: [0.5], sill: '#cfc8b8', lit: 0.46, rough: 0.92, metal: 0, blind: 'rgba(240,236,220,0.9)', trim: [0.8, 0.78, 0.72], balcony: 1, fire: 1, ledge: 0, neon: 1, tank: 1 },
  { n: 'concrete', wall: '#a9abaa', panels: 1, g0: [120, 150, 175], g1: '#1e2a34', frame: '#33383d', fw: 3, win: [8, 34, 112, 62], mv: [0.33, 0.66], mh: [], lit: 0.4, rough: 0.8, metal: 0, blind: 'rgba(230,232,235,0.6)', trim: [0.68, 0.69, 0.68], balcony: 1, pil: 1 },
  { n: 'stucco', wall: '#dcc9a2', g0: [125, 150, 165], g1: '#263039', frame: '#f3efe6', fw: 4, win: [42, 24, 44, 80], mv: [0.5], mh: [0.33, 0.66], sill: '#efe8d8', lit: 0.5, rough: 0.9, metal: 0, blind: 'rgba(250,245,230,0.9)', shutter: '#4d6b4a', trim: [0.88, 0.84, 0.76], balcony: 1, neon: 1, tank: 1 },
  { n: 'brickTan', wall: [176, 140, 96], brick: 1, g0: [125, 148, 160], g1: '#222a30', frame: '#3b2f28', fw: 4, win: [30, 20, 68, 88], mv: [0.33, 0.66], mh: [0.3], sill: '#8c7a62', lit: 0.44, rough: 0.92, metal: 0, blind: 'rgba(235,225,200,0.85)', trim: [0.5, 0.42, 0.34], ledge: 5, fire: 1, neon: 1, tank: 1, crown: 1 },
];
export const STYLE = { glassBlue: 0, glassDark: 1, stone: 2, brick: 3, concrete: 4, stucco: 5, brickTan: 6 };

function speckle(g, W, n, a = 0.05) { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '0,0,0'},${a})`; g.fillRect(rnd() * W, rnd() * W, 2 + rnd() * 3, 2 + rnd() * 3); } }
function facadeMat(s) {
  const wins = [], C = 128;
  const map = canvasTex(1024, 1024, (g, W) => {
    if (s.brick) {
      g.fillStyle = `rgb(${s.wall.map(v => v * 0.62 | 0)})`; g.fillRect(0, 0, W, W);
      for (let y = 0, r = 0; y < W; y += 8, r++) for (let x = (r % 2) * -11; x < W; x += 22) { const v = 0.82 + rnd() * 0.32; g.fillStyle = `rgb(${s.wall.map(c => Math.min(255, c * v) | 0)})`; g.fillRect(x + 1, y + 1, 20, 6); }
    } else { g.fillStyle = s.wall; g.fillRect(0, 0, W, W); speckle(g, W, 7000); }
    if (s.panels) { g.fillStyle = 'rgba(0,0,0,0.2)'; for (let i = 0; i <= 8; i++) { g.fillRect(0, i * C - 1, W, 2); g.fillRect(i * C - 1, 0, 2, W); } g.fillStyle = 'rgba(255,255,255,0.08)'; for (let i = 0; i < 8; i++) g.fillRect(0, i * C + 1, W, 3); }
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const x = c * C + s.win[0], y = r * C + s.win[1], w = s.win[2], h = s.win[3], fw = s.fw;
      if (s.glass) { g.fillStyle = s.wall; g.fillRect(c * C, y + h, C, C - s.win[1] - h); g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(c * C, y + h + 2, C, 3); }
      g.fillStyle = s.frame; g.fillRect(x - fw, y - fw, w + 2 * fw, h + 2 * fw);
      const t = 0.55 + rnd() * 0.45, gr = g.createLinearGradient(0, y, 0, y + h);
      gr.addColorStop(0, `rgb(${s.g0.map(v => v * t | 0)})`); gr.addColorStop(1, s.g1); g.fillStyle = gr; g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(255,255,255,0.08)'; g.beginPath(); g.moveTo(x, y + h * 0.75); g.lineTo(x + w * 0.55, y); g.lineTo(x + w * 0.9, y); g.lineTo(x, y + h); g.fill();
      const b = rnd();
      if (b < 0.3) { g.fillStyle = s.blind; const bh = h * (0.2 + rnd() * 0.55); g.fillRect(x, y, w, bh); g.fillStyle = 'rgba(0,0,0,0.12)'; for (let yy = y + 3; yy < y + bh; yy += 5) g.fillRect(x, yy, w, 1); }
      else if (b < 0.42 && !s.glass) { g.fillStyle = `rgba(${200 + rnd() * 50 | 0},${190 + rnd() * 40 | 0},${170 + rnd() * 50 | 0},0.7)`; g.fillRect(x, y, w * 0.26, h); g.fillRect(x + w * 0.74, y, w * 0.26, h); }
      g.fillStyle = 'rgba(0,0,0,0.33)'; g.fillRect(x, y, w, 5); g.fillRect(x, y, 3, h);     // recess shadow
      g.fillStyle = s.frame; for (const k of s.mv) g.fillRect(x + w * k - 1.5, y, 3, h); for (const k of s.mh) g.fillRect(x, y + h * k - 1.5, w, 3);
      if (s.sill) {
        g.fillStyle = s.sill; g.fillRect(x - fw - 5, y + h + fw, w + 2 * fw + 10, 7); g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(x - fw - 5, y + h + fw + 7, w + 2 * fw + 10, 3);
        const y2 = y + h + fw + 10, dg = g.createLinearGradient(0, y2, 0, (r + 1) * C); dg.addColorStop(0, 'rgba(0,0,0,0.16)'); dg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = dg; g.fillRect(x + 4, y2, w - 8, (r + 1) * C - y2);
        g.fillStyle = s.sill; g.fillRect(x - fw - 3, y - fw - 6, w + 2 * fw + 6, 6);   // lintel
      }
      if (s.shutter) { g.fillStyle = s.shutter; g.fillRect(x - fw - 17, y, 15, h); g.fillRect(x + w + fw + 2, y, 15, h); g.fillStyle = 'rgba(0,0,0,0.2)'; for (let yy = y + 4; yy < y + h; yy += 6) { g.fillRect(x - fw - 17, yy, 15, 1); g.fillRect(x + w + fw + 2, yy, 15, 1); } }
      wins.push([x, y, w, h, rnd() < s.lit, rnd(), rnd()]);
    }
    speckle(g, W, 2500, 0.03);
  }, { aniso: 8 });
  const emis = canvasTex(512, 512, (g, W) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, W, W); g.scale(0.5, 0.5);
    for (const [x, y, w, h, lit, a, b] of wins) {
      if (!lit) continue; const v = 0.45 + a * 0.55;
      g.fillStyle = b < 0.72 ? `rgb(${255 * v | 0},${214 * v | 0},${150 * v | 0})` : b < 0.9 ? `rgb(${190 * v | 0},${220 * v | 0},${255 * v | 0})` : `rgb(${255 * v | 0},${170 * v | 0},${120 * v | 0})`;
      g.fillRect(x, y, w, h); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x, y + h * 0.62, w, h * 0.38);
      g.fillStyle = '#000'; for (const k of s.mv) g.fillRect(x + w * k - 2, y, 4, h); for (const k of s.mh) g.fillRect(x, y + h * k - 2, w, 4);
    }
  });
  const nrm = canvasTex(512, 512, (g, W) => {
    g.fillStyle = s.glass ? '#888' : '#b0b0b0'; g.fillRect(0, 0, W, W); g.scale(0.5, 0.5);
    for (const [x, y, w, h] of wins) { g.fillStyle = '#d8d8d8'; g.fillRect(x - s.fw - 2, y - s.fw - 2, w + 2 * s.fw + 4, h + 2 * s.fw + 4); g.fillStyle = s.glass ? '#606060' : '#383838'; g.fillRect(x, y, w, h); g.fillStyle = '#909090'; for (const k of s.mv) g.fillRect(x + w * k - 2, y, 4, h); for (const k of s.mh) g.fillRect(x, y + h * k - 2, w, 4); }
    g.setTransform(1, 0, 0, 1, 0, 0);
    const src = g.getImageData(0, 0, W, W).data, out = g.createImageData(W, W), H = (x, y) => src[(((y + W) % W) * W + ((x + W) % W)) * 4] / 255, k = 3.2;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      let nx = -(H(x + 1, y) - H(x - 1, y)) * k, ny = (H(x, y + 1) - H(x, y - 1)) * k; const l = Math.hypot(nx, ny, 1), o = (y * W + x) * 4;
      out.data[o] = 128 + nx / l * 127; out.data[o + 1] = 128 + ny / l * 127; out.data[o + 2] = 128 + 127 / l; out.data[o + 3] = 255;
    }
    g.putImageData(out, 0, 0);
  }, { data: true });
  const m = new THREE.MeshStandardMaterial({ map, emissiveMap: emis, emissive: 0xffffff, emissiveIntensity: 0, normalMap: nrm, normalScale: new THREE.Vector2(0.9, 0.9), roughness: s.rough, metalness: s.metal });
  nightMats.push({ m, k: 1.25 });
  return m;
}

const WORDS = ['CAFÉ NOVA', 'PIZZA ROSSO', 'BAGERI', 'VICE MODE', 'BÖCKER', 'KIOSK 24', 'FRUKT & GRÖNT', 'BAR LUNA', 'GYM', 'TEKNIK', 'BLOMMOR', 'SKOR', 'APOTEK', 'SUSHI KOI', 'GRILL', 'MUSIK', 'EVEN', 'FRISÖR', 'CYKEL', 'TATTOO', 'LOTUS THAI', 'PANT & LÅN', 'BURGER 66', 'OPTIK'];
function shopMat() {
  const cells = []; for (let k = 0; k < 16; k++) cells.push({ word: WORDS[(k * 5 + (rnd() * 4 | 0)) % WORDS.length], sign: pick(['#b3261e', '#1d4f91', '#1f6b45', '#222428', '#c77a12', '#6a2a8a', '#0f6f78', '#8a1c4a'], rnd), txt: pick(['#fff', '#ffe27a', '#fff'], rnd), wall: pick(['#3a3d42', '#5a4636', '#2d3a44', '#4a4a48', '#6b5a4a'], rnd), door: rnd() < 0.5 ? 0 : 1, items: Array.from({ length: 9 }, () => [rnd(), rnd(), rnd() * 360 | 0]) });
  const draw = (g, em) => {
    cells.forEach((c, k) => {
      const x = (k % 4) * 256, y = (k >> 2) * 256;
      g.fillStyle = em ? '#000' : c.wall; g.fillRect(x, y, 256, 256);
      // sign band
      g.fillStyle = c.sign; g.globalAlpha = em ? 0.55 : 1; g.fillRect(x + 6, y + 8, 244, 52); g.globalAlpha = 1;
      g.fillStyle = c.txt; g.font = '900 34px system-ui, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(c.word, x + 128, y + 36, 228);
      // glazing
      const dx = c.door ? x + 186 : x + 14, wx = c.door ? x + 14 : x + 76, ww = 166;
      if (em) { const gr = g.createLinearGradient(0, y + 70, 0, y + 228); gr.addColorStop(0, 'rgb(255,226,170)'); gr.addColorStop(1, 'rgb(150,110,60)'); g.fillStyle = gr; g.fillRect(wx, y + 72, ww, 152); g.fillStyle = 'rgb(120,100,70)'; g.fillRect(dx, y + 72, 56, 176); }
      else {
        g.fillStyle = '#14181b'; g.fillRect(wx - 5, y + 67, ww + 10, 162); g.fillRect(dx - 4, y + 67, 64, 185);
        const gr = g.createLinearGradient(0, y + 70, 0, y + 228); gr.addColorStop(0, '#5b7482'); gr.addColorStop(1, '#1a252c'); g.fillStyle = gr; g.fillRect(wx, y + 72, ww, 152); g.fillRect(dx, y + 72, 56, 176);
        g.fillStyle = 'rgba(255,255,255,0.09)'; g.beginPath(); g.moveTo(wx, y + 190); g.lineTo(wx + 90, y + 72); g.lineTo(wx + 140, y + 72); g.lineTo(wx, y + 224); g.fill();
        g.fillStyle = '#c9ccd0'; g.fillRect(dx + (c.door ? 6 : 46), y + 150, 4, 26);
        g.fillStyle = '#2a2c2e'; g.fillRect(x, y + 232, 256, 24); g.fillStyle = c.wall; g.fillRect(dx, y + 248, 56, 8);
      }
      for (const [a, b, hue] of c.items) { g.fillStyle = `hsla(${hue},65%,${em ? 55 : 45}%,${em ? 0.7 : 0.55})`; g.fillRect(wx + 6 + a * (ww - 34), y + 150 + b * 50, 22, 22 + b * 10); }
    });
  };
  const map = canvasTex(1024, 1024, g => draw(g, false), { aniso: 8 }), emis = canvasTex(512, 512, g => { g.scale(0.5, 0.5); draw(g, true); });
  const m = new THREE.MeshStandardMaterial({ map, emissiveMap: emis, emissive: 0xffffff, emissiveIntensity: 0.1, roughness: 0.45, metalness: 0.1 });
  nightMats.push({ m, k: 1.7, min: 0.06 });
  return m;
}
function signMat() {
  const map = canvasTex(64, 8, g => SIGNCOL.forEach((c, i) => { g.fillStyle = c; g.fillRect(i * 8, 0, 8, 8); }));
  const m = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.4, roughness: 0.5 });
  nightMats.push({ m, k: 2.4, min: 0.3 });
  return m;
}

const AWN = [[0.7, 0.14, 0.12], [0.12, 0.3, 0.55], [0.13, 0.42, 0.25], [0.85, 0.62, 0.12], [0.2, 0.2, 0.22], [0.86, 0.84, 0.78], [0.55, 0.2, 0.45], [0.1, 0.45, 0.5]];
const ROOFS = [[0.3, 0.3, 0.32], [0.36, 0.35, 0.34], [0.24, 0.25, 0.27], [0.42, 0.4, 0.37], [0.33, 0.27, 0.24], [0.5, 0.5, 0.5], [0.27, 0.33, 0.3]];
const RAIL = [0.13, 0.14, 0.16], IRON = [0.1, 0.1, 0.11], ROOF = [0.3, 0.3, 0.32], MECH = [0.52, 0.53, 0.55];

// prop(type, x, z, yaw, scale, y) places an instanced Blender prop
export function createBuilder(prop) {
  const fac = STY.map(() => new Geo()), flat = new Geo(), shop = new Geo(), sign = new Geo(), ao = new Geo();
  const AOUV = [0, 1, 1, 0];
  // contact shadow on the ground along a face, and a soft shadow band on the wall under an overhang
  const aoGround = (f, y, d = 2.2) => ao.quad(P(f, -d * 0.4, y, d), P(f, f.w + d * 0.4, y, d), P(f, f.w, y, 0), P(f, 0, y, 0), AOUV);
  const aoUnder = (f, y, d = 1.3, o = 0.02) => ao.quad(P(f, 0, y - d, o), P(f, f.w, y - d, o), P(f, f.w, y, o), P(f, 0, y, o), AOUV);
  flat.useCol = true;

  function awning(f, s0, s1, Y, col) {
    const a = P(f, s0, Y + 2.65, 1.5), b = P(f, s1, Y + 2.65, 1.5), c = P(f, s1, Y + 3.3, 0.05), d = P(f, s0, Y + 3.3, 0.05);
    flat.quad(a, b, c, d, null, col); flat.quad(d, c, b, a, null, col.map(v => v * 0.6));
    const e = P(f, s0, Y + 2.35, 1.5), g = P(f, s1, Y + 2.35, 1.5), c2 = col.map(v => v * 0.85);
    flat.quad(e, g, b, a, null, c2); flat.quad(g, e, a, b, null, c2);
  }
  function groundFloor(cx, cz, hx, hz, Y, s, o) {
    const y0 = Y + 0.2, y1 = Y + GF;
    for (const f of frames(cx, cz, hx, hz)) {
      const nb = Math.max(1, Math.round(f.w / 8)), bw = f.w / nb, lamps = !o.plain && rnd() < 0.6, hedge = !o.plain && rnd() < 0.3, hp = rnd() < 0.5 ? 0 : 1;
      for (let b = 0; b < nb; b++) {
        const k = rnd() * 16 | 0, u0 = (k % 4) / 4, v0 = 0.75 - (k >> 2) * 0.25;
        shop.quad(P(f, b * bw, y0, 0), P(f, (b + 1) * bw, y0, 0), P(f, (b + 1) * bw, y1, 0), P(f, b * bw, y1, 0), [u0 + 0.003, v0 + 0.003, u0 + 0.247, v0 + 0.247]);
        if (!o.plain && rnd() < 0.5) awning(f, b * bw + 0.5, (b + 1) * bw - 0.5, Y, pick(AWN, rnd));
        if (b > 0) { obox(flat, f, b * bw - 0.22, b * bw + 0.22, y0, y1, 0, 0.16, s.trim, 9); if (lamps) { obox(flat, f, b * bw - 0.1, b * bw + 0.1, Y + 3.25, Y + 3.4, 0.16, 0.55, [0.08, 0.08, 0.09], 15); obox(sign, f, b * bw - 0.14, b * bw + 0.14, Y + 2.95, Y + 3.25, 0.34, 0.6, null, 13, signUV(SIGN.white)); } }
        if (hedge && b % 2 === hp) { const a = b * bw + bw * 0.16, e = (b + 1) * bw - bw * 0.16; obox(flat, f, a, e, y0, Y + 0.72, 0.03, 0.95, [0.6, 0.6, 0.58], 11); obox(flat, f, a + 0.08, e - 0.08, Y + 0.72, Y + 1.25, 0.1, 0.87, [0.13, 0.33, 0.12], 11); }
      }
      obox(flat, f, -0.18, 0.45, y0, y1, 0, 0.2, s.trim, 9); obox(flat, f, f.w - 0.45, f.w + 0.18, y0, y1, 0, 0.2, s.trim, 9);
      obox(flat, f, -0.38, f.w + 0.38, y1 - 0.22, y1 + 0.22, 0, 0.38, s.trim, 7);
      aoGround(f, Y + 0.27); aoUnder(f, y1 - 0.22, 1.1);
    }
  }

  // A complete building. h = total height. Returns top height.
  function tower(cx, cz, hx, hz, h, si, Y, o = {}) {
    const s = STY[si], floors = Math.max(1, Math.round((h - GF) / FLOOR));
    const nt = o.noTier ? 1 : floors > 26 ? 3 : floors > 15 ? 2 : 1, tiers = [];
    let rem = floors, y = Y + GF, thx = hx, thz = hz;
    for (let t = 0; t < nt; t++) {
      const n = t === nt - 1 ? rem : Math.max(3, Math.round(rem * (0.5 + rnd() * 0.18)));
      tiers.push({ hx: thx, hz: thz, y0: y, y1: y + n * FLOOR, n }); y += n * FLOOR; rem -= n; const k = 0.7 + rnd() * 0.12; thx = Math.max(5, thx * k); thz = Math.max(5, thz * k);
    }
    groundFloor(cx, cz, hx, hz, Y, s, o);
    let bal = 0;
    tiers.forEach((T, ti) => {
      fac[si].box(cx, cz, T.hx, T.hz, T.y0, T.y1, { tu: TW, tv: TH, fracV: true, top: false, uo: (rnd() * 8 | 0) / 8 });
      const fr = frames(cx, cz, T.hx, T.hz), last = ti === tiers.length - 1;
      for (const f of fr) {
        const nb = Math.max(1, Math.round(f.w / TW)) * 8, bw = f.w / nb;
        if (s.pil) { const step = nb > 16 ? 4 : 2; for (let b = 0; b <= nb; b += step) obox(flat, f, b * bw - 0.3, b * bw + 0.3, T.y0, T.y1, 0, 0.28, s.trim, 9); }
        if (s.ledge) for (let fl = s.ledge; fl < T.n; fl += s.ledge) obox(flat, f, -0.3, f.w + 0.3, T.y0 + fl * FLOOR - 0.2, T.y0 + fl * FLOOR + 0.12, 0, 0.3, s.trim, 7);
        obox(flat, f, -0.5, f.w + 0.5, T.y1 - 0.4, T.y1 + 0.2, 0, 0.5, s.trim, 7);          // cornice
        aoUnder(f, T.y1 - 0.4, 1.6); if (ti > 0) aoGround(f, T.y0 + 0.03, 1.6);
        obox(flat, f, 0, f.w, T.y1, T.y1 + 1.0, -0.3, 0, s.trim, 1 | 2 | 16);                  // parapet
        if (s.balcony && floors <= 14 && ti === 0 && (f.nz !== 0 || si === STYLE.concrete)) {
          for (let b = 1 + (rnd() * 3 | 0); b < nb - 1; b += 3 + (rnd() * 2 | 0)) for (let fl = 0; fl < T.n; fl++) {
            if (bal++ > 26) break; const yb = T.y0 + fl * FLOOR + 0.06, s0 = b * bw + 0.12, s1 = (b + 1) * bw - 0.12;
            obox(flat, f, s0, s1, yb - 0.16, yb, 0, 1.15, s.trim, 15); obox(flat, f, s0, s1, yb, yb + 0.95, 1.09, 1.15, RAIL, 1 | 8 | 16);
          }
        }
      }
      if (s.fire && ti === 0 && T.n >= 3 && T.n <= 14 && rnd() < 0.6) {
        const f = fr[rnd() * 4 | 0], s0 = f.w * 0.25 + rnd() * f.w * 0.4;
        for (let fl = 1; fl < T.n; fl++) {
          const yb = T.y0 + fl * FLOOR + 0.05;
          obox(flat, f, s0, s0 + 3.4, yb - 0.08, yb, 0, 1.05, IRON, 15); obox(flat, f, s0, s0 + 3.4, yb, yb + 0.95, 1.0, 1.05, IRON, 1 | 16);
          const u = fl % 2 ? [s0 + 0.5, s0 + 2.9] : [s0 + 2.9, s0 + 0.5], a = P(f, u[0], yb - FLOOR, 0.2), b = P(f, u[0], yb - FLOOR, 0.9), c = P(f, u[1], yb, 0.9), d = P(f, u[1], yb, 0.2);
          if (fl > 1) { flat.quad(a, b, c, d, null, IRON); flat.quad(d, c, b, a, null, IRON); }
        }
      }
      if (s.neon && ti === 0 && T.n >= 3 && rnd() < 0.45) {
        const f = fr[rnd() * 4 | 0], s0 = 1.5 + rnd() * (f.w - 3), y0 = T.y0 + 0.8, hh = Math.min(T.n * FLOOR - 1.5, 5 + rnd() * 5), k = rnd() * 8 | 0;
        obox(flat, f, s0 - 0.08, s0 + 0.38, y0 - 0.15, y0 + hh + 0.15, 0, 1.75, IRON, 15); obox(sign, f, s0 - 0.1, s0 + 0.4, y0, y0 + hh, 0.3, 1.6, null, 8, signUV(k));
      }
      const rc = pick(ROOFS, rnd), ri = 0.3;
      flat.quad([cx - T.hx + ri, T.y1, cz + T.hz - ri], [cx + T.hx - ri, T.y1, cz + T.hz - ri], [cx + T.hx - ri, T.y1, cz - T.hz + ri], [cx - T.hx + ri, T.y1, cz - T.hz + ri], null, rc);
      if (T.hx > 8 && T.hz > 8 && !o.clear) { const m = rc.map(v => v * 0.8), a2 = cx - T.hx * 0.5 + rnd() * T.hx, b2 = cz - T.hz * 0.5 + rnd() * T.hz; flat.quad([a2 - 3, T.y1 + 0.03, b2 + 2.2], [a2 + 3, T.y1 + 0.03, b2 + 2.2], [a2 + 3, T.y1 + 0.03, b2 - 2.2], [a2 - 3, T.y1 + 0.03, b2 - 2.2], null, m); for (let q = 0; q < 2; q++) { const e = cx + (rnd() - 0.5) * T.hx * 1.5, h2 = cz + (rnd() - 0.5) * T.hz * 1.5; flat.box(e, h2, 0.5, 0.5, T.y1, T.y1 + 0.7, { col: [0.6, 0.6, 0.62] }); } }
      ao.quad([cx - T.hx + ri, T.y1 + 0.02, cz + T.hz - ri], [cx + T.hx - ri, T.y1 + 0.02, cz + T.hz - ri], [cx + T.hx - ri, T.y1 + 0.02, cz + T.hz - ri - 1.4], [cx - T.hx + ri, T.y1 + 0.02, cz + T.hz - ri - 1.4], [0, 0, 1, 1]); ao.quad([cx + T.hx - ri, T.y1 + 0.02, cz - T.hz + ri], [cx - T.hx + ri, T.y1 + 0.02, cz - T.hz + ri], [cx - T.hx + ri, T.y1 + 0.02, cz - T.hz + ri + 1.4], [cx + T.hx - ri, T.y1 + 0.02, cz - T.hz + ri + 1.4], [0, 0, 1, 1]);
      addBox(cx - T.hx, cz - T.hz, cx + T.hx, cz + T.hz, T.y1);
      if (!last) return;
      if (o.clear) return;
      const top = T.y1, rx = T.hx - 2.5, rz = T.hz - 2.5;
      if (floors > 20) {
        if (s.crown || rnd() < 0.5) { flat.box(cx, cz, T.hx * 0.62, T.hz * 0.62, top, top + 4.5, { col: s.trim }); flat.box(cx, cz, T.hx * 0.36, T.hz * 0.36, top + 4.5, top + 9, { col: s.trim }); }
        else flat.box(cx + (rnd() - 0.5) * rx, cz + (rnd() - 0.5) * rz, T.hx * 0.35, T.hz * 0.3, top, top + 5, { col: MECH });
        const sh = 14 + rnd() * 18, by = top + (s.crown ? 9 : 0); flat.box(cx, cz, 0.35, 0.35, by, by + sh, { col: IRON });
        sign.box(cx, cz, 0.5, 0.5, by + sh, by + sh + 0.9, { top: false }); recolorSign(SIGN.red, 4);
        obox(sign, frames(cx, cz, T.hx, T.hz)[rnd() * 4 | 0], T.hx * 0.3, T.hx * 0.3 + Math.min(9, T.hx), top - 3.2, top - 0.9, 0.52, 0.6, null, 1, signUV(rnd() * 8 | 0));
      } else {
        if (rnd() < 0.7) flat.box(cx + (rnd() - 0.5) * rx, cz + (rnd() - 0.5) * rz, 2.2 + rnd() * 2, 1.8 + rnd() * 2, top, top + 2.6, { col: MECH });
        const n = 1 + (rnd() * 3 | 0); for (let i = 0; i < n; i++) prop('ac_unit', cx + (rnd() - 0.5) * 2 * rx, cz + (rnd() - 0.5) * 2 * rz, (rnd() * 4 | 0) * Math.PI / 2, 1, top);
        if (s.tank && floors >= 4 && rnd() < 0.5) prop('water_tank', cx + (rnd() - 0.5) * rx, cz + (rnd() - 0.5) * rz, rnd() * 6, 1, top);
        if (rnd() < 0.3) prop('antenna', cx + (rnd() - 0.5) * rx, cz + (rnd() - 0.5) * rz, rnd() * 6, 0.8 + rnd() * 0.5, top);
        if (floors <= 6 && rnd() < 0.3) { const q = rnd() * 4 | 0; prop('billboard', cx + [0, 0, rx, -rx][q], cz + [rz, -rz, 0, 0][q], [0, Math.PI, Math.PI / 2, -Math.PI / 2][q], 1, top); }
      }
    });
    return y;
  }
  // give the quads just added to `sign` (count boxes*5... ) a palette colour
  function recolorSign(k, quads) { const uv = signUV(k), n = sign.u.length; for (let q = 0; q < quads; q++) { const o = n - (q + 1) * 8; sign.u[o] = uv[0]; sign.u[o + 1] = uv[1]; sign.u[o + 2] = uv[2]; sign.u[o + 3] = uv[1]; sign.u[o + 4] = uv[2]; sign.u[o + 5] = uv[3]; sign.u[o + 6] = uv[0]; sign.u[o + 7] = uv[3]; } }

  function finish(scene) {
    const add = (g, m, cast = true) => { if (!g.p.length) return null; const me = new THREE.Mesh(g.build(), m); me.castShadow = cast; me.receiveShadow = true; me.matrixAutoUpdate = false; scene.add(me); return me; };
    fac.forEach((g, i) => { if (g.p.length) add(g, facadeMat(STY[i])); });
    add(flat, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }));
    add(shop, shopMat()); add(sign, signMat(), false);
    const am = add(ao, aoMaterial(), false); if (am) { am.receiveShadow = false; am.renderOrder = 2; }
  }
  return { fac, flat, shop, sign, ao, AOUV, tower, finish, recolorSign };
}
