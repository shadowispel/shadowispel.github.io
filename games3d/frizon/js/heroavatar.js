// heroavatar.js – the superheroes' bodies, from Spindelstaden (js/hero.js there): one procedural skinned body (lathe
// limbs, 39 bones with fingers), blended poses (idle, run, air, skydive, dive, swing, wall crawl, tuck, swim, flight) with
// overlays (land, punch, kick, dodge, web fire) and 2-bone IK that reaches the arms along the web lines.
// Two looks on the same skeleton: Nätsvingaren (FRIZON's own web suit, drawn below) and Stålfalken (armour plates + glow,
// palm jets). js/hero.js drives it with a state object (newState) every frame.
import { THREE } from './util.js';
import { mergeGeometries } from '../lib/jsm/utils/BufferGeometryUtils.js';

// ---------- small helpers ----------
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
function ss(a, b, x) { const t = clampN((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
const wrapA = a => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
const TAU = Math.PI * 2;

// ---------- suit texture atlas (one 1024² canvas shared by every avatar) ----------
const TS = 1024;
const RG = {
  torso: [0, 0, 512, 512], head: [512, 0, 512, 512],
  arm: [0, 512, 512, 256], leg: [512, 512, 512, 256],
  hand: [0, 768, 256, 256], band: [256, 768, 256, 128], foot: [256, 896, 256, 128], boot: [512, 768, 512, 256]
};

function inRegion(g, r, fn) {
  g.save(); g.translate(r[0], r[1]); g.beginPath(); g.rect(0, 0, r[2], r[3]); g.clip(); fn(r[2], r[3]); g.restore();
}
function suitTexture() {
  // Nätsvingaren (FRIZON's own web hero): a near-black suit with green panels and lime piping, a knot emblem on chest
  // and back, green gloves and boots, a lime visor (the lens mesh). Same atlas layout as the armour below.
  const c = document.createElement('canvas'); c.width = c.height = TS;
  const g = c.getContext('2d'), K = '#14181a', KD = '#0c0f10', GR = '#2fa866', GRD = '#1d6e42', LI = '#8dff6a';
  g.fillStyle = K; g.fillRect(0, 0, TS, TS);
  const pipe = (path, w = 3) => { g.strokeStyle = LI; g.lineWidth = w; g.stroke(path); };
  const knot = (x, y, s) => {   // the emblem: a hexagon with three lines through the middle
    g.save(); g.translate(x, y); g.scale(s, s);
    const hex = new Path2D(); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + Math.PI / 6; hex[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 30, Math.sin(a) * 30); } hex.closePath();
    g.fillStyle = KD; g.fill(hex); g.strokeStyle = LI; g.lineWidth = 4; g.stroke(hex);
    g.beginPath(); for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI; g.moveTo(Math.cos(a) * 22, Math.sin(a) * 22); g.lineTo(-Math.cos(a) * 22, -Math.sin(a) * 22); } g.lineWidth = 3; g.stroke();
    g.restore();
  };
  inRegion(g, RG.torso, (w, h) => {
    let gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1b2023'); gr.addColorStop(1, KD); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    // a green harness: from each shoulder down to the belt, front (middle) and back (both edges)
    const p = new Path2D();
    for (const cx of [256, 0, 512]) { p.moveTo(cx - 150, 40); p.lineTo(cx - 95, 40); p.lineTo(cx + 18, 330); p.lineTo(cx - 18, 330); p.closePath(); p.moveTo(cx + 150, 40); p.lineTo(cx + 95, 40); p.lineTo(cx - 18, 330); p.lineTo(cx + 18, 330); p.closePath(); }
    gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, GR); gr.addColorStop(1, GRD); g.fillStyle = gr; g.fill(p); pipe(p, 2.5);
    g.fillStyle = GRD; g.fillRect(0, 440, w, 34); g.strokeStyle = LI; g.lineWidth = 2; g.strokeRect(-2, 440, w + 4, 34);   // belt
    knot(256, 150, 1.25); knot(0, 140, 1.1); knot(512, 140, 1.1);
  });
  inRegion(g, RG.head, (w, h) => { g.fillStyle = K; g.fillRect(0, 0, w, h); g.strokeStyle = GR; g.lineWidth = 10; g.beginPath(); g.moveTo(256, 0); g.lineTo(256, 150); g.stroke(); g.fillStyle = '#050607'; g.beginPath(); g.ellipse(256, 196, 92, 34, 0, 0, TAU); g.fill(); });
  inRegion(g, RG.arm, (w, h) => { g.fillStyle = K; g.fillRect(0, 0, w, h); g.fillStyle = GR; g.fillRect(232, 0, 48, h); g.strokeStyle = LI; g.lineWidth = 2; g.strokeRect(232, -2, 48, h + 4); g.fillStyle = GRD; g.fillRect(0, 200, w, 56); });
  inRegion(g, RG.leg, (w, h) => { g.fillStyle = K; g.fillRect(0, 0, w, h); g.fillStyle = GR; g.fillRect(236, 0, 40, 120); g.fillStyle = GRD; g.beginPath(); g.ellipse(256, 128, 70, 22, 0, 0, TAU); g.fill(); g.fillStyle = GR; g.fillRect(0, 180, w, h - 180); g.strokeStyle = LI; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 180); g.lineTo(w, 180); g.stroke(); });
  inRegion(g, RG.hand, (w, h) => { g.fillStyle = GRD; g.fillRect(0, 0, w, h); });
  inRegion(g, RG.band, (w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#59616f'); gr.addColorStop(0.3, '#e3e8ef'); gr.addColorStop(0.55, '#9aa3b2'); gr.addColorStop(1, '#4a5160'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  inRegion(g, RG.foot, (w, h) => { g.fillStyle = '#0a0c0d'; g.fillRect(0, 0, w, h); });
  inRegion(g, RG.boot, (w, h) => { g.fillStyle = GR; g.fillRect(0, 0, w, h); g.fillStyle = GRD; g.fillRect(0, h * 0.6, w, h * 0.4); });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}
// ---------- "Stålfalken" armour texture: same atlas layout, gunmetal under-suit, steel-blue plates, teal seams ----------
const A_GUN = '#353c48', A_GUND = '#1e232c', A_STEEL = '#3c6fae', A_STEELL = '#6a9ad6', A_TEAL = 'rgba(70,240,255,0.85)', A_LINE = 'rgba(8,10,16,0.75)';
function armorTexture() {
  const c = document.createElement('canvas'); c.width = c.height = TS;
  const g = c.getContext('2d');
  g.fillStyle = A_GUN; g.fillRect(0, 0, TS, TS);
  const plate = (x, y, w, h, col, r = 6) => {
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, col === A_STEEL ? A_STEELL : '#4a5363'); gr.addColorStop(1, col);
    g.fillStyle = gr; g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); g.fill();
    g.strokeStyle = A_LINE; g.lineWidth = 3; g.stroke();
  };
  const seam = (x0, y0, x1, y1, w = 2.5) => { g.strokeStyle = A_TEAL; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  // torso: plated chest (front = middle, back = both edges), segmented abdomen, teal seams down the flanks
  inRegion(g, RG.torso, (w, h) => {
    let gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#3e4654'); gr.addColorStop(1, A_GUND);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (const cx of [256, 0, 512]) {
      const back = cx !== 256;
      for (const m of [-1, 1]) {
        const x = cx + m * (back ? 60 : 70);
        plate(x - 56, 120, 112, 120, A_STEEL, 14);      // pecs / shoulder blades
      }
      for (let r = 0; r < 4; r++) for (const m of [-1, 1]) plate(cx + m * 30 - 26, 262 + r * 52, 52, 44, back ? '#3a4352' : '#46505f', 6);   // abs
      seam(cx - 6, 250, cx - 6, h - 20); seam(cx + 6, 250, cx + 6, h - 20);
    }
    for (const x of [128, 384]) { seam(x, 60, x - 10, h); g.strokeStyle = A_LINE; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 14, 0); g.lineTo(x + 4, h); g.stroke(); }
    g.fillStyle = A_GUND; g.fillRect(0, 0, w, 40);    // collar
    seam(0, 42, w, 42, 2);
  });
  inRegion(g, RG.head, (w, h) => { g.fillStyle = A_GUND; g.fillRect(0, 0, w, h); });
  // arms: steel upper-arm plate, gunmetal forearm with ribs and a teal line
  inRegion(g, RG.arm, (w, h) => {
    g.fillStyle = A_GUN; g.fillRect(0, 0, w, h);
    plate(40, 10, 432, 105, A_STEEL, 10);
    for (let y = 140; y < 240; y += 22) { g.strokeStyle = A_LINE; g.lineWidth = 3; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    seam(256, 128, 256, 245); seam(0, 128, w, 128, 2);
  });
  // legs: steel thigh plates, dark knees, gunmetal shins with a teal line
  inRegion(g, RG.leg, (w, h) => {
    g.fillStyle = A_GUN; g.fillRect(0, 0, w, h);
    plate(60, 6, 392, 110, A_STEEL, 12);
    g.fillStyle = A_GUND; g.fillRect(0, 120, w, 26);
    plate(150, 150, 212, 100, '#4a5363', 10);
    seam(256, 150, 256, 250); seam(0, 118, w, 118, 2);
  });
  inRegion(g, RG.hand, (w, h) => { g.fillStyle = '#2a303a'; g.fillRect(0, 0, w, h); for (let y = 30; y < h; y += 34) { g.strokeStyle = A_LINE; g.lineWidth = 3; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } });
  inRegion(g, RG.band, (w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#59616f'); gr.addColorStop(0.4, '#aab6c6'); gr.addColorStop(1, '#3c4350'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  inRegion(g, RG.foot, (w, h) => { g.fillStyle = A_GUND; g.fillRect(0, 0, w, h); });
  inRegion(g, RG.boot, (w, h) => { g.fillStyle = '#3e4654'; g.fillRect(0, 0, w, h); seam(0, h * 0.5, w, h * 0.5, 3); });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}
// ---------- skeleton (model space, rest pose: standing, arms down, facing -Z, the hero's left = -X) ----------
const HIPS = 0, SPINE = 1, CHEST = 2, NECK = 3, HEAD = 4, SHL = 5, UAL = 6, FAL = 7, HDL = 8, SHR = 9, UAR = 10, FAR = 11, HDR = 12,
  THL = 13, KNL = 14, FTL = 15, THR = 16, KNR = 17, FTR = 18, NB = 19;
const HX = NB * 3, HY = HX + 1, HZ = HX + 2, CL = HX + 3, CR = HX + 4, TL = HX + 5, TR = HX + 6, NC = HX + 7;
const UA_LEN = 0.29, FA_LEN = 0.255, HIP_Y = 0.98;
const BONES = [   // name, parent, model x, y, z
  ['hips', -1, 0, HIP_Y, 0], ['spine', 0, 0, 1.08, 0], ['chest', 1, 0, 1.28, 0], ['neck', 2, 0, 1.49, 0], ['head', 3, 0, 1.57, 0],
  ['shL', 2, -0.05, 1.44, 0], ['uaL', 5, -0.185, 1.43, 0], ['faL', 6, -0.2, 1.14, 0], ['hdL', 7, -0.205, 0.885, 0],
  ['shR', 2, 0.05, 1.44, 0], ['uaR', 9, 0.185, 1.43, 0], ['faR', 10, 0.2, 1.14, 0], ['hdR', 11, 0.205, 0.885, 0],
  ['thL', 0, -0.095, 0.95, 0], ['knL', 13, -0.1, 0.52, 0], ['ftL', 14, -0.1, 0.09, 0],
  ['thR', 0, 0.095, 0.95, 0], ['knR', 16, 0.1, 0.52, 0], ['ftR', 17, 0.1, 0.09, 0]
];
// fingers: per hand 4 × (proximal, distal) + thumb (2) → bones 19..28 (left) and 29..38 (right)
const FING_Z = [-0.032, -0.0105, 0.0105, 0.031], FING_P = [0.043, 0.047, 0.045, 0.035], FING_D = [0.04, 0.043, 0.04, 0.031];
const fingBase = side => NB + side * 10;      // side 0 = left, 1 = right
const thumbDir = s => new THREE.Vector3(-s * 0.3, -0.62, -0.72).normalize();
function addFingerBones() {
  for (let side = 0; side < 2; side++) {
    const s = side ? 1 : -1, hand = side ? HDR : HDL;
    for (let f = 0; f < 4; f++) {
      const x = s * 0.212, y = 0.783, z = FING_Z[f];
      BONES.push(['f' + side + f + 'a', hand, x, y, z]);
      BONES.push(['f' + side + f + 'b', BONES.length - 1, x, y - FING_P[f], z]);
    }
    const tb = [s * 0.198, 0.856, -0.041], d = thumbDir(s);
    BONES.push(['t' + side + 'a', hand, tb[0], tb[1], tb[2]]);
    BONES.push(['t' + side + 'b', BONES.length - 1, tb[0] + d.x * 0.042, tb[1] + d.y * 0.042, tb[2] + d.z * 0.042]);
  }
}

// ---------- geometry: smooth parts in model space, skinned (mostly rigid, blended at waist/neck/joints) ----------
const PARTS = [];
const WT = { a: 0, b: 0, w: 1 };
const rigid = b => () => { WT.a = b; WT.b = b; WT.w = 1; };
// a limb hangs from joint y=jy: blend with the parent bone around the joint so bends stay smooth
const limbW = (b, pb, jy, len) => (x, y) => { WT.a = b; WT.b = pb; WT.w = 0.5 + 0.5 * ss(-0.08, 0.12, (jy - y) / len); };
function addPart(geo, reg, vr, wf) {
  const pos = geo.attributes.position, uv = geo.attributes.uv, n = pos.count;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    wf(x, y, z);
    si[i * 4] = WT.a; si[i * 4 + 1] = WT.b; sw[i * 4] = WT.w; sw[i * 4 + 1] = 1 - WT.w;
    const u = uv.getX(i); let v = uv.getY(i);
    if (vr) v = clampN((y - vr[0]) / (vr[1] - vr[0]), 0, 1);
    uv.setXY(i, (reg[0] + u * reg[2]) / TS, 1 - (reg[1] + (1 - v) * reg[3]) / TS);
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  PARTS.push(geo);
}
// lathe from [t, r] samples (t = 0 at the joint, 1 at the next joint, going down)
function limb(prof, jx, jy, jz, len, seg, frontBulge, backBulge) {
  const pts = [];
  for (let i = prof.length - 1; i >= 0; i--) pts.push(new THREE.Vector2(prof[i][1], jy - prof[i][0] * len));
  const geo = new THREE.LatheGeometry(pts, seg);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = (jy - p.getY(i)) / len, z = p.getZ(i);
    const k = z < 0 ? 1 + (frontBulge ? frontBulge(t) : 0) : 1 + (backBulge ? backBulge(t) : 0);
    p.setZ(i, z * k);
  }
  geo.translate(jx, 0, jz);
  return geo;
}
const bump = (c, w, a) => t => a * Math.max(0, 1 - ((t - c) / w) ** 2);
// lathe radius at height y for a [r, y] profile (used to sit the lenses exactly on the mask)
function profR(prof, y) {
  for (let i = 1; i < prof.length; i++) if (y <= prof[i][1]) { const a = prof[i - 1], b = prof[i]; return a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]); }
  return 0;
}
const HEAD_PROF = [[0, 1.44], [0.05, 1.445], [0.056, 1.47], [0.058, 1.52], [0.063, 1.555], [0.076, 1.585], [0.087, 1.612], [0.095, 1.642],
  [0.0995, 1.675], [0.1, 1.7], [0.097, 1.73], [0.088, 1.76], [0.072, 1.786], [0.046, 1.802], [0, 1.81]];
const LENS_Y = 1.672, LENS_A = 0.4;

function buildBody() {
  addFingerBones();
  // torso: one lathe hips→neck, flattened front-to-back, with chest, lats, glutes and shoulder blades
  const TORSO = [[0, 0.8], [0.085, 0.815], [0.15, 0.87], [0.168, 0.94], [0.163, 1.01], [0.146, 1.08], [0.142, 1.12], [0.152, 1.18], [0.168, 1.25],
    [0.186, 1.32], [0.193, 1.38], [0.186, 1.43], [0.16, 1.475], [0.105, 1.505], [0.065, 1.525], [0, 1.535]];
  const torso = new THREE.LatheGeometry(TORSO.map(p => new THREE.Vector2(p[0], p[1])), 26);
  {
    const p = torso.attributes.position, n = torso.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const d = 0.6 + 0.08 * ss(0.95, 1.1, y) - 0.06 * ss(1.15, 1.35, y);   // depth factor
      let nz = z * d;
      const ax = Math.abs(x);
      if (z < 0) {   // front: pecs and abs
        nz -= 0.024 * Math.max(0, 1 - ((y - 1.355) / 0.06) ** 2) * ss(0.0, 0.05, ax) * (1 - ss(0.1, 0.17, ax));
        nz -= 0.006 * Math.max(0, Math.cos((y - 1.0) * 52)) * ss(1.0, 1.04, y) * (1 - ss(1.2, 1.25, y)) * (1 - ss(0.05, 0.09, ax));
      } else {       // back: shoulder blades and glutes
        nz += 0.016 * Math.max(0, 1 - ((y - 1.36) / 0.07) ** 2) * ss(0.03, 0.08, ax) * (1 - ss(0.13, 0.18, ax));
        nz += 0.03 * Math.max(0, 1 - ((y - 0.9) / 0.07) ** 2) * ss(0.01, 0.06, ax);
      }
      p.setZ(i, nz);
      const nx = n.getX(i), ny = n.getY(i), nzz = n.getZ(i) / d, l = Math.hypot(nx, ny, nzz) || 1;
      n.setXYZ(i, nx / l, ny / l, nzz / l);
    }
  }
  addPart(torso, RG.torso, [0.8, 1.535], (x, y) => {
    if (y < 1.0) { WT.a = HIPS; WT.b = HIPS; WT.w = 1; }
    else if (y < 1.16) { WT.a = SPINE; WT.b = HIPS; WT.w = ss(1.0, 1.16, y); }
    else if (y < 1.32) { WT.a = CHEST; WT.b = SPINE; WT.w = ss(1.16, 1.32, y); }
    else { WT.a = CHEST; WT.b = x < 0 ? SHL : SHR; WT.w = 1 - 0.6 * ss(0.12, 0.19, Math.abs(x)) * ss(1.36, 1.44, y); }
  });
  // head + neck
  const head = new THREE.LatheGeometry(HEAD_PROF.map(p => new THREE.Vector2(p[0], p[1])), 24);
  {
    const p = head.attributes.position, n = head.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), k = 1 + 0.12 * ss(1.53, 1.6, y);
      p.setZ(i, p.getZ(i) * k);
      if (p.getZ(i) < 0 && y < 1.62) p.setZ(i, p.getZ(i) - 0.008 * ss(1.56, 1.6, y));   // a hint of chin
      const nzz = n.getZ(i) / k, l = Math.hypot(n.getX(i), n.getY(i), nzz) || 1;
      n.setXYZ(i, n.getX(i) / l, n.getY(i) / l, nzz / l);
    }
  }
  addPart(head, RG.head, [1.44, 1.81], (x, y) => {
    if (y < 1.52) { WT.a = NECK; WT.b = CHEST; WT.w = ss(1.44, 1.52, y); }
    else { WT.a = HEAD; WT.b = NECK; WT.w = ss(1.53, 1.62, y); }
  });
  const UA = [[-0.13, 0], [-0.1, 0.036], [-0.05, 0.053], [0.05, 0.059], [0.2, 0.054], [0.45, 0.05], [0.7, 0.043], [0.92, 0.036], [1, 0.034], [1.05, 0.025], [1.08, 0]];
  const FA = [[-0.07, 0], [-0.035, 0.031], [0.05, 0.043], [0.25, 0.045], [0.5, 0.037], [0.8, 0.03], [0.95, 0.027], [1, 0.026], [1.03, 0.018], [1.05, 0]];
  const TH = [[-0.1, 0], [-0.06, 0.062], [0, 0.086], [0.15, 0.089], [0.4, 0.079], [0.7, 0.066], [0.9, 0.055], [1, 0.05], [1.05, 0.04], [1.08, 0]];
  const SN = [[-0.07, 0], [-0.035, 0.042], [0.03, 0.051], [0.2, 0.057], [0.4, 0.05], [0.7, 0.039], [0.9, 0.035], [1, 0.037], [1.04, 0.031], [1.07, 0]];
  for (let side = 0; side < 2; side++) {
    const s = side ? 1 : -1, b0 = side ? SHR : SHL;
    const ua = b0 + 1, fa = b0 + 2, hd = b0 + 3;
    addPart(limb(UA, s * 0.185, 1.43, 0, UA_LEN, 16, bump(0.45, 0.3, 0.12)), [RG.arm[0], RG.arm[1], 512, 128], [1.14, 1.43], limbW(ua, b0, 1.43, UA_LEN));
    addPart(limb(FA, s * 0.2, 1.14, 0, FA_LEN, 14, bump(0.2, 0.3, 0.08), bump(0.15, 0.25, 0.06)), [RG.arm[0], RG.arm[1] + 128, 512, 128], [0.885, 1.14], limbW(fa, ua, 1.14, FA_LEN));
    // web-shooter: metal band round the wrist and a small cartridge on the palm side
    const band = new THREE.CylinderGeometry(0.035, 0.037, 0.04, 14, 1, true); band.translate(s * 0.2015, 0.93, 0);
    addPart(band, RG.band, null, rigid(fa));
    const cart = new THREE.BoxGeometry(0.014, 0.03, 0.022); cart.translate(s * 0.2015 - s * 0.03, 0.932, 0);
    addPart(cart, RG.band, null, rigid(fa));
    // hand: palm, four two-part fingers, thumb
    const palm = new THREE.CapsuleGeometry(0.041, 0.034, 3, 10); palm.scale(0.38, 1, 1.02); palm.translate(s * 0.208, 0.834, 0);
    addPart(palm, RG.hand, null, limbW(hd, fa, 0.885, 0.1));
    const fb = fingBase(side);
    for (let f = 0; f < 4; f++) {
      const x = s * 0.212, y = 0.783, z = FING_Z[f];
      const g1 = new THREE.CapsuleGeometry(0.0088, FING_P[f] - 0.006, 2, 6); g1.translate(x, y - FING_P[f] / 2, z);
      addPart(g1, RG.hand, null, rigid(fb + f * 2));
      const g2 = new THREE.CapsuleGeometry(0.0079, FING_D[f] - 0.012, 2, 6); g2.translate(x, y - FING_P[f] - FING_D[f] / 2 + 0.003, z);
      addPart(g2, RG.hand, null, rigid(fb + f * 2 + 1));
    }
    const td = thumbDir(s), tq = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), td);
    const tb = BONES[fb + 8];
    const t1 = new THREE.CapsuleGeometry(0.0112, 0.03, 2, 6); t1.translate(0, -0.021, 0); t1.applyQuaternion(tq); t1.translate(tb[2], tb[3], tb[4]);
    addPart(t1, RG.hand, null, rigid(fb + 8));
    const t2 = new THREE.CapsuleGeometry(0.0095, 0.02, 2, 6); t2.translate(0, -0.016, 0); t2.applyQuaternion(tq); t2.translate(tb[2] + td.x * 0.042, tb[3] + td.y * 0.042, tb[4] + td.z * 0.042);
    addPart(t2, RG.hand, null, rigid(fb + 9));
    // legs and boots
    const th = side ? THR : THL, kn = th + 1, ft = th + 2;
    addPart(limb(TH, s * 0.095, 0.95, 0, 0.43, 16, bump(0.3, 0.35, 0.1), bump(0.15, 0.3, 0.06)), [RG.leg[0], RG.leg[1], 512, 128], [0.52, 0.95], limbW(th, HIPS, 0.95, 0.43));
    addPart(limb(SN, s * 0.1, 0.52, 0, 0.43, 14, null, bump(0.22, 0.25, 0.16)), [RG.leg[0], RG.leg[1] + 128, 512, 128], [0.09, 0.52], limbW(kn, th, 0.52, 0.43));
    const foot = new THREE.CapsuleGeometry(0.047, 0.15, 3, 10); foot.rotateX(Math.PI / 2); foot.scale(1, 0.74, 1); foot.translate(s * 0.1, 0.044, -0.055);
    addPart(foot, RG.boot, null, rigid(ft));
    const sole = new THREE.BoxGeometry(0.09, 0.012, 0.235); sole.translate(s * 0.1, 0.008, -0.055);
    addPart(sole, RG.foot, null, rigid(ft));
  }
  const geo = mergeGeometries(PARTS, false);
  if (!geo) throw new Error('hero: could not merge body parts');
  for (const p of PARTS) p.dispose();
  PARTS.length = 0;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.8);
  // lenses (not skinned: they ride on the head bone), in head-bone space
  const lens = [];
  for (const m of [-1, 1]) {
    const r = profR(HEAD_PROF, LENS_Y) * 1.0, a = m * LENS_A;
    const k = 1 + 0.12 * ss(1.53, 1.6, LENS_Y);
    const g = new THREE.SphereGeometry(1, 16, 10);
    g.scale(0.034, 0.025, 0.012);
    g.rotateZ(m < 0 ? 0.35 : -0.35);
    g.rotateY(Math.PI - a);
    g.translate(Math.sin(a) * r * 0.985, LENS_Y - 1.57, -Math.cos(a) * r * k * 0.985);
    lens.push(g);
  }
  const lensGeo = mergeGeometries(lens, false);
  return { geo, lensGeo };
}
// ---------- "Stålfalken" armour parts: rigid plates riding the same skeleton (2 skinned meshes: plates + glow) ----------
// Everything in model space (rest pose) with one bone per part, so the plates follow the suit through every pose.
function buildArmor() {
  const plates = [], glow = [];
  const C = new THREE.Color();
  function put(list, geo, bone, col) {
    if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()]);
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    const n = geo.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), cl = new Float32Array(n * 3);
    C.set(col || '#ffffff');
    for (let i = 0; i < n; i++) { si[i * 4] = bone; sw[i * 4] = 1; cl[i * 3] = C.r; cl[i * 3 + 1] = C.g; cl[i * 3 + 2] = C.b; }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
    list.push(geo);
  }
  const GUN = '#4f5a6b', GUNL = '#6c7a90', STEEL = '#3f7fcc', DARK = '#262b34';
  // fin: a 2D outline in (forward = -z, up = y) extruded sideways (thickness along x)
  function fin(pts, th) {
    const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
    const g = new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: false });
    g.rotateY(Math.PI / 2); g.translate(-th / 2, 0, 0);   // shape x → model -z (forward), extrusion → x
    return g;
  }
  // helmet shell: a bigger, deeper head with a falcon brow ridge and a short beak over the visor
  const HP = [[0.072, 1.49], [0.084, 1.54], [0.101, 1.6], [0.113, 1.66], [0.117, 1.71], [0.111, 1.765], [0.096, 1.805], [0.064, 1.835], [0, 1.848]];
  const shell = new THREE.LatheGeometry(HP.map(p => new THREE.Vector2(p[0], p[1])), 20);
  {
    const p = shell.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i); let z = p.getZ(i) * (1 + 0.14 * ss(1.53, 1.62, y));
      if (z < 0) {
        const cx = Math.max(0, 1 - Math.abs(x) / 0.05);
        z -= 0.03 * cx * Math.max(0, 1 - ((y - 1.625) / 0.045) ** 2);                   // beak over the mouth
        z -= 0.012 * Math.max(0, 1 - Math.abs(x) / 0.1) * Math.max(0, 1 - ((y - 1.728) / 0.02) ** 2);   // brow ridge
      }
      p.setZ(i, z);
    }
    shell.computeVertexNormals();
  }
  put(plates, shell, HEAD, GUN);
  // crest fin along the top, swept back past the head
  put(plates, fin([[0.07, 1.8], [0.0, 1.875], [-0.12, 1.885], [-0.2, 1.84], [-0.1, 1.825], [0.0, 1.835], [0.06, 1.81]], 0.014), HEAD, STEEL);
  // side fins at the temples (falcon "wings"), angled outwards
  for (const m of [-1, 1]) {
    const f = fin([[0.05, 1.68], [-0.02, 1.75], [-0.2, 1.81], [-0.13, 1.75], [-0.05, 1.69]], 0.012);
    f.translate(0, -1.74, 0); f.rotateZ(-m * 0.28); f.translate(m * 0.118, 1.74, 0);
    put(plates, f, HEAD, STEEL);
  }
  // visor: a teal band wrapped round the front, swept up at the outer ends like a falcon's eye stripe
  const vis = new THREE.CylinderGeometry(1, 1, 0.026, 18, 1, true, Math.PI - 0.95, 1.9);
  {
    const p = vis.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), ax = Math.abs(x);
      p.setXYZ(i, x * 0.12, p.getY(i) + 1.69 + 0.022 * x * x - 0.011 * Math.max(0, 1 - ax / 0.25), z * 0.12 * 1.14);
    }
  }
  put(glow, vis, HEAD);
  // neck guard + collar
  const collar = new THREE.CylinderGeometry(0.085, 0.12, 0.07, 16, 1, true); collar.translate(0, 1.485, 0); collar.scale(1, 1, 0.8);
  put(plates, collar, CHEST, DARK);
  // chest plate (front) with the falcon emblem, back plate with a small thruster pack
  const chest = new THREE.SphereGeometry(1, 14, 8, Math.PI + 0.3, Math.PI - 0.6, 0.55, 0.95);
  chest.scale(0.21, 0.2, 0.162); chest.translate(0, 1.31, 0.005);
  put(plates, chest, CHEST, STEEL);
  const back = new THREE.BoxGeometry(0.2, 0.22, 0.06); back.translate(0, 1.29, 0.125);
  put(plates, back, CHEST, GUN);
  for (const m of [-1, 1]) { const ex = new THREE.CylinderGeometry(0.026, 0.032, 0.05, 10); ex.translate(m * 0.06, 1.17, 0.13); put(plates, ex, CHEST, DARK); }
  const emb = new THREE.Shape();   // stylised falcon: swept wings round a diamond
  emb.moveTo(0, 0.03); emb.lineTo(0.022, 0.006); emb.lineTo(0.07, 0.03); emb.lineTo(0.045, -0.006); emb.lineTo(0.012, -0.012);
  emb.lineTo(0, -0.04); emb.lineTo(-0.012, -0.012); emb.lineTo(-0.045, -0.006); emb.lineTo(-0.07, 0.03); emb.lineTo(-0.022, 0.006); emb.closePath();
  const eg = new THREE.ShapeGeometry(emb); eg.rotateY(Math.PI); eg.translate(0, 1.355, -0.166);
  put(glow, eg, CHEST);
  for (const m of [-1, 1]) { const ex = new THREE.CircleGeometry(0.02, 10); ex.rotateX(Math.PI / 2); ex.translate(m * 0.06, 1.144, 0.13); put(glow, ex, CHEST); }
  // belt
  const belt = new THREE.TorusGeometry(0.155, 0.018, 5, 18); belt.rotateX(Math.PI / 2); belt.scale(1, 1, 0.68); belt.translate(0, 0.97, 0);
  put(plates, belt, HIPS, DARK);
  for (let side = 0; side < 2; side++) {
    const s = side ? 1 : -1, sh = side ? SHR : SHL, ua = sh + 1, fa = sh + 2, hd = sh + 3;
    // pauldron: a domed cap over the shoulder, tipped outwards
    const pd = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, 1.25); pd.scale(0.088, 0.075, 0.092); pd.rotateZ(-s * 0.55); pd.translate(s * 0.2, 1.425, 0);
    put(plates, pd, ua, STEEL);
    const ua1 = new THREE.CylinderGeometry(0.062, 0.056, 0.15, 10, 1, true); ua1.translate(s * 0.19, 1.26, 0); put(plates, ua1, ua, GUN);
    // gauntlet: forearm shell, teal wrist ring, palm repulsor disc
    const fg = new THREE.CylinderGeometry(0.047, 0.04, 0.17, 10, 1, true); fg.translate(s * 0.2015, 1.0, 0); put(plates, fg, fa, GUNL);
    const ring = new THREE.TorusGeometry(0.041, 0.006, 4, 14); ring.rotateX(Math.PI / 2); ring.translate(s * 0.2015, 0.912, 0); put(glow, ring, fa);
    const disc = new THREE.CircleGeometry(0.017, 12); disc.rotateY(-s * Math.PI / 2); disc.translate(s * 0.1905, 0.836, 0); put(glow, disc, hd);
    const knuck = new THREE.BoxGeometry(0.018, 0.03, 0.085); knuck.translate(s * 0.224, 0.8, 0); put(plates, knuck, hd, GUN);
    // legs: thigh plate, knee cap, shin guard, boot shell with a teal stripe
    const th = side ? THR : THL, kn = th + 1, ft = th + 2;
    const tp = new THREE.CylinderGeometry(0.096, 0.08, 0.26, 12, 1, true, Math.PI * 0.55, Math.PI * 0.9); tp.translate(s * 0.097, 0.75, 0); put(plates, tp, th, STEEL);
    const kc = new THREE.SphereGeometry(0.05, 8, 6); kc.scale(1, 1.1, 0.75); kc.translate(s * 0.1, 0.52, -0.035); put(plates, kc, kn, GUN);
    const sg = new THREE.CylinderGeometry(0.062, 0.05, 0.3, 10, 1, true, Math.PI * 0.6, Math.PI * 0.8); sg.translate(s * 0.1, 0.29, -0.004); put(plates, sg, kn, GUNL);
    const boot = new THREE.BoxGeometry(0.112, 0.085, 0.27); boot.translate(s * 0.1, 0.05, -0.055); put(plates, boot, ft, GUN);
    const ank = new THREE.CylinderGeometry(0.06, 0.066, 0.08, 10, 1, true); ank.translate(s * 0.1, 0.12, -0.0); put(plates, ank, ft, DARK);
    const strip = new THREE.BoxGeometry(0.006, 0.012, 0.2); strip.translate(s * 0.157, 0.06, -0.06); put(glow, strip, ft);
  }
  const plateGeo = mergeGeometries(plates, false), glowGeo = mergeGeometries(glow, false);
  if (!plateGeo || !glowGeo) throw new Error('hero: could not merge armour parts');
  plates.forEach(gm => gm.dispose()); glow.forEach(gm => gm.dispose());
  // palm jets (one cone per hand, child of the hand bone, pointing out of the palm = local -s·x), base at x = 0
  const jet = new THREE.ConeGeometry(0.032, 1, 8, 1, true); jet.translate(0, 0.5, 0); jet.rotateZ(-Math.PI / 2);   // base at 0, apex at +x
  return { plateGeo, glowGeo, jetGeo: jet };
}
// ---------- poses: each writes Euler channels (x, y, z per bone) + hip offset + finger curls ----------
const lp = (a, b, f) => a + (b - a) * f;
function R3(o, b, x, y, z) { o[b * 3] = x; o[b * 3 + 1] = y; o[b * 3 + 2] = z; }
// side 0 = left, 1 = right; abd > 0 = away from the body, twist > 0 = outward, flex > 0 = forward/up
function arm(o, side, flex, abd, twist, elbow, wx, wz, shrug) {
  const s = side ? 1 : -1, b = side ? SHR : SHL;
  R3(o, b, 0, 0, s * shrug); R3(o, b + 1, flex, -s * twist, s * abd); R3(o, b + 2, elbow, 0, 0); R3(o, b + 3, wx, 0, s * wz);
}
function leg(o, side, flex, abd, knee, foot, twist) {
  const s = side ? 1 : -1, b = side ? THR : THL;
  R3(o, b, flex, -s * twist, s * abd); R3(o, b + 1, -knee, 0, 0); R3(o, b + 2, foot, 0, 0);
}
function ov(o, b, x, y, z, e) { const i = b * 3; o[i] += (x - o[i]) * e; o[i + 1] += (y - o[i + 1]) * e; o[i + 2] += (z - o[i + 2]) * e; }
function ovC(o, i, v, e) { o[i] += (v - o[i]) * e; }
function ovArm(o, side, flex, abd, twist, elbow, wx, wz, shrug, e) {
  const s = side ? 1 : -1, b = side ? SHR : SHL;
  ov(o, b, 0, 0, s * shrug, e); ov(o, b + 1, flex, -s * twist, s * abd, e); ov(o, b + 2, elbow, 0, 0, e); ov(o, b + 3, wx, 0, s * wz, e);
}
function ovLeg(o, side, flex, abd, knee, foot, twist, e) {
  const s = side ? 1 : -1, b = side ? THR : THL;
  ov(o, b, flex, -s * twist, s * abd, e); ov(o, b + 1, -knee, 0, 0, e); ov(o, b + 2, foot, 0, 0, e);
}
function env(a, i, h, o) { if (a < 0) return 0; if (a < i) return ss(0, i, a); if (a < i + h) return 1; return 1 - ss(i + h, i + h + o, a); }

function pIdle(o, t) {
  const b = Math.sin(t * 1.7), w = Math.sin(t * 0.45), w2 = Math.sin(t * 0.45 + 1.3);
  o[HX] = 0.022 * w; o[HY] = -0.012 + 0.004 * b;
  R3(o, HIPS, 0, 0.04 * w2, 0.03 * w);
  R3(o, SPINE, -0.02 + 0.012 * b, -0.02 * w2, -0.02 * w);
  R3(o, CHEST, 0.02 * b, -0.015 * w2, -0.015 * w);
  R3(o, HEAD, -0.05 + 0.025 * Math.sin(t * 0.6), 0.14 * Math.sin(t * 0.21), 0.02 * w);
  arm(o, 0, 0.05 + 0.02 * b, 0.13 + 0.01 * b, 0.25, 0.22, 0.05, 0.08, 0.02 * b);
  arm(o, 1, 0.07 + 0.02 * b, 0.13 + 0.01 * b, 0.25, 0.27, 0.05, 0.08, 0.02 * b);
  const l = Math.max(0, w), r = Math.max(0, -w);
  leg(o, 0, 0.03 + 0.08 * l, 0.05, 0.05 + 0.17 * l, 0.02 + 0.09 * l, 0.08);
  leg(o, 1, 0.03 + 0.08 * r, 0.05, 0.05 + 0.17 * r, 0.02 + 0.09 * r, 0.08);
  o[CL] = o[CR] = 0.38;
}
function pLoco(o, ph, r) {
  const f = ph * TAU, sf = Math.sin(f), cf = Math.cos(f);
  const A = 0.4 + 0.36 * r, bias = 0.04 + 0.2 * r;
  for (let side = 0; side < 2; side++) {
    const fx = f + side * Math.PI, sx = Math.sin(fx), k = 0.5 + 0.5 * Math.cos(fx - 0.9);
    const flex = bias + A * sx, knee = 0.08 + 0.1 * r + (0.5 + 1.05 * r) * k * k;
    leg(o, side, flex, 0.03, knee, (knee - flex) * 0.7 - 0.25 * r * Math.max(0, -Math.cos(fx)), 0.05);
    const as = -(0.32 + 0.5 * r) * sx;
    arm(o, side, as + 0.1 * r, 0.1 + 0.06 * r, 0.2, 0.25 + 1.05 * r + 0.25 * Math.max(0, as), 0.05, 0.05, 0);
  }
  o[HX] = 0.018 * (1 - r) * sf; o[HY] = -0.015 - 0.04 * r + (0.018 + 0.03 * r) * Math.cos(2 * f);
  R3(o, HIPS, 0, -0.13 * sf, 0.04 * cf);
  R3(o, SPINE, -(0.04 + 0.2 * r), 0.07 * sf, -0.02 * cf);
  R3(o, CHEST, -0.05 * r, 0.1 * sf, 0);
  R3(o, NECK, 0.02 + 0.1 * r, -0.03 * sf, 0); R3(o, HEAD, 0.03 + 0.1 * r, 0, 0);
  o[CL] = o[CR] = 0.5 + 0.45 * r;
}
function pAir(o, vy, t) {
  const f = clampN((-vy + 3) / 12, 0, 1), fl = Math.sin(t * 6.5), fl2 = Math.sin(t * 5.3 + 1);
  leg(o, 0, lp(1.0, 0.3 + 0.12 * fl, f), lp(0.06, 0.16, f), lp(1.45, 0.65 + 0.2 * fl2, f), lp(-0.35, -0.1, f), 0.1);
  leg(o, 1, lp(-0.15, 0.55 - 0.12 * fl, f), lp(0.06, 0.16, f), lp(0.55, 0.95 - 0.2 * fl2, f), lp(-0.45, -0.1, f), 0.1);
  arm(o, 0, lp(0.55, 0.35 + 0.15 * fl2, f), lp(0.45, 1.7, f), lp(0.2, 0.6, f), lp(0.7, 0.55, f), 0.1, 0.1, lp(0, 0.12, f));
  arm(o, 1, lp(-0.35, 0.25 - 0.15 * fl, f), lp(0.6, 1.75, f), lp(0.2, 0.6, f), lp(0.45, 0.55, f), 0.1, 0.1, lp(0, 0.12, f));
  R3(o, SPINE, lp(-0.1, 0.06, f), 0, 0); R3(o, CHEST, lp(-0.05, 0.05, f), 0, 0);
  R3(o, NECK, lp(0.05, -0.15, f), 0, 0); R3(o, HEAD, lp(0.1, -0.2, f), 0, 0);
  o[CL] = o[CR] = lp(0.7, 0.3, f);
}
function pSky(o, t) {   // spread-eagle; the root is already tipped belly-down
  const a = Math.sin(t * 9) * 0.05, b = Math.sin(t * 7.3) * 0.05;
  arm(o, 0, 0.15 + a, 1.45, 1.5, 1.15, 0.2, 0, 0.1); arm(o, 1, 0.15 + b, 1.45, 1.5, 1.15, 0.2, 0, 0.1);
  leg(o, 0, -0.12, 0.38, 1.0 + b, -0.5, 0.25); leg(o, 1, -0.12, 0.38, 1.0 + a, -0.5, 0.25);
  R3(o, SPINE, 0.22, 0, 0); R3(o, CHEST, 0.12, 0, 0); R3(o, NECK, 0.35, 0, 0); R3(o, HEAD, 0.4, 0, 0);
  o[CL] = o[CR] = 0.1;
}
function pDive(o, t) {  // head first, arms forward like an arrow; the root points the head along the velocity
  const w = Math.sin(t * 5) * 0.04;
  arm(o, 0, 2.95, 0.12, 0, 0.08, 0.3, 0, 0.25); arm(o, 1, 2.95, 0.12, 0, 0.08, 0.3, 0, 0.25);
  leg(o, 0, w, -0.02, 0.05, -0.7, 0); leg(o, 1, -w, -0.02, 0.05, -0.7, 0);
  R3(o, NECK, 0.15, 0, 0); R3(o, HEAD, 0.2, 0, 0);
  o[CL] = o[CR] = 0.05;
}
function pSwing(o, sx, cl, mask) {   // legs tuck on the way up, extend through the bottom, trail when swinging back
  const fw = Math.max(0, sx), bk = Math.max(0, -sx), up = Math.max(0, cl);
  const flex = 0.22 + 0.75 * fw + 0.55 * up - 0.4 * bk, knee = 0.3 + 1.25 * up + 0.85 * bk + 0.2 * fw;
  leg(o, 0, flex + 0.12, 0.12, knee + 0.4, -0.35, 0.12);
  leg(o, 1, flex - 0.05, 0.1, knee, -0.45, 0.1);
  for (let side = 0; side < 2; side++) {
    if (mask & (1 << side)) arm(o, side, 2.6, 0.35, 0, 0.12, 0.25, 0, 0.3);
    else arm(o, side, -0.25 + 0.2 * sx, 1.15, 0.6, 0.75, 0.2, 0.1, 0.05);
  }
  R3(o, SPINE, 0.16 * sx - 0.12 * up, 0, 0); R3(o, CHEST, 0.08 * sx, 0, 0);
  R3(o, NECK, -0.05, 0, 0); R3(o, HEAD, -0.12 + 0.1 * bk, 0, 0);
  o[CL] = (mask & 1) ? 0.9 : 0.35; o[CR] = (mask & 2) ? 0.9 : 0.35;
}
function pCrawl(o, ph, m) {   // frog-legged spider crawl, diagonal limbs move together
  const f = ph * TAU;
  for (let side = 0; side < 2; side++) {
    const sl = Math.sin(f + side * Math.PI), sa = Math.sin(f + (1 - side) * Math.PI);
    leg(o, side, 0.6 + 0.35 * m * sl, 0.95, 1.75 - 0.45 * m * sl, 0.55, 0.45);
    arm(o, side, 2.15 + 0.45 * m * sa, 0.6, 0.3, 1.15 - 0.45 * m * sa, -0.45, 0, 0.15);
  }
  o[HX] = 0.05 * m * Math.sin(f); o[HY] = -0.3; o[HZ] = 0.04;
  R3(o, HIPS, 0, 0.08 * m * Math.sin(f), 0);
  R3(o, SPINE, 0.02, 0, 0.1 * m * Math.sin(f)); R3(o, CHEST, -0.06, 0, 0);
  R3(o, NECK, 0.25, 0, 0); R3(o, HEAD, 0.3, 0, 0);
  o[CL] = o[CR] = 0.15;
}
function pTuck(o) {
  leg(o, 0, 2.1, 0.14, 2.3, -0.3, 0.1); leg(o, 1, 2.1, 0.14, 2.3, -0.3, 0.1);
  arm(o, 0, 1.05, 0.22, 0.2, 1.6, 0.1, 0, 0); arm(o, 1, 1.05, 0.22, 0.2, 1.6, 0.1, 0, 0);
  R3(o, SPINE, -0.45, 0, 0); R3(o, CHEST, -0.25, 0, 0); R3(o, NECK, -0.2, 0, 0); R3(o, HEAD, -0.25, 0, 0);
  o[CL] = o[CR] = 1;
}
function pSwim(o, t) {
  const a = Math.sin(t * 3), b = Math.cos(t * 3);
  arm(o, 0, 0.35 + 0.3 * a, 1.25, 0.4, 0.6 + 0.2 * b, 0.2, 0, 0); arm(o, 1, 0.35 - 0.3 * a, 1.25, 0.4, 0.6 - 0.2 * b, 0.2, 0, 0);
  leg(o, 0, 0.35 + 0.3 * a, 0.12, 0.7 - 0.3 * b, -0.4, 0.1); leg(o, 1, 0.35 - 0.3 * a, 0.12, 0.7 + 0.3 * b, -0.4, 0.1);
  o[HY] = -0.9; R3(o, SPINE, -0.05, 0, 0); R3(o, HEAD, 0.15, 0, 0);
  o[CL] = o[CR] = 0.3;
}
// armour flight: arms at the sides, palms turned down and back (wrists bent), legs together with pointed toes.
// fw 0 = hovering upright, 1 = fast flight (the root is already tipped along the velocity, arms trail back)
function pFly(o, t, fw) {
  const b = Math.sin(t * 2.3) * 0.03, c = Math.sin(t * 1.7 + 1) * 0.03;
  arm(o, 0, lp(-0.12, -0.3, fw) + b, lp(0.3, 0.16, fw), 1.3, lp(0.22, 0.08, fw), 0, 1.45, 0);
  arm(o, 1, lp(-0.12, -0.3, fw) + c, lp(0.3, 0.16, fw), 1.3, lp(0.22, 0.08, fw), 0, 1.45, 0);
  leg(o, 0, lp(0.08, 0.02, fw) + c, 0.05, lp(0.22, 0.06, fw) + c, -0.55, 0.05);
  leg(o, 1, lp(0.02, 0.0, fw) - c, 0.05, lp(0.1, 0.04, fw), -0.6, 0.05);
  R3(o, SPINE, lp(0.04, -0.05, fw), 0, 0); R3(o, CHEST, 0.02, 0, 0);
  R3(o, NECK, lp(0, -0.25, fw), 0, 0); R3(o, HEAD, lp(0, -0.3, fw), 0, 0);   // fast: chin up, looking ahead
  o[CL] = o[CR] = 0.15;
}
// overlays (blend towards an action pose with envelope e)
function oCrouch(o, e) {
  ovLeg(o, 0, 1.05, 0.08, 1.9, 0.85, 0.1, e); ovLeg(o, 1, 1.05, 0.08, 1.9, 0.85, 0.1, e);
  ovC(o, HY, -0.36, e); ov(o, SPINE, -0.35, 0, 0, e); ov(o, NECK, 0.15, 0, 0, e); ov(o, HEAD, 0.15, 0, 0, e);
  ovArm(o, 0, 0.45, 0.25, 0.2, 0.6, 0, 0, 0, e); ovArm(o, 1, 0.45, 0.25, 0.2, 0.6, 0, 0, 0, e);
}
function oHeroLand(o, e) {   // one knee down, fist on the ground, head up
  ovC(o, HY, -0.55, e); ovC(o, HZ, 0.05, e);
  ovLeg(o, 0, 1.45, 0.12, 1.45, 0.05, 0.1, e);
  ovLeg(o, 1, -0.25, 0.1, 1.35, -0.6, 0.05, e);
  ov(o, HIPS, 0, 0.2, 0, e); ov(o, SPINE, -0.55, 0.1, 0, e); ov(o, CHEST, -0.15, 0, 0, e); ov(o, NECK, 0.25, 0, 0, e); ov(o, HEAD, 0.35, 0, 0, e);
  ovArm(o, 1, 0.45, 0.25, 0.2, 0.15, 0.1, 0, 0, e); ovC(o, CR, 1, e);
  ovArm(o, 0, -0.75, 0.95, 0.4, 0.35, 0.2, 0, 0.1, e); ovC(o, CL, 0.2, e);
}
function oPunch(o, side, e) {
  const t = side ? 1 : -1;
  ovArm(o, side, 1.55, -0.08, 0, 0.06, 0, 0, 0.12, e); ovC(o, CL + side, 1, e);
  ovArm(o, 1 - side, 0.8, 0.12, 0.3, 1.95, 0.1, 0, 0.05, e); ovC(o, CL + 1 - side, 1, e);
  ov(o, HIPS, 0, 0.18 * t, 0, e); ov(o, SPINE, -0.08, 0.2 * t, 0, e); ov(o, CHEST, -0.05, 0.25 * t, 0, e); ov(o, HEAD, 0, -0.3 * t, 0, e);
  ovC(o, HZ, -0.07, e);
}
function oKick(o, age, e) {
  const ext = ss(0.06, 0.16, age);
  ovLeg(o, 1, 1.65, 0.05, 1.5 * (1 - ext) + 0.05, -0.3, 0, e); ovLeg(o, 0, 0.05, 0.05, 0.25, 0.2, 0.1, e);
  ov(o, SPINE, 0.28, 0, 0, e); ov(o, CHEST, 0.1, 0, 0, e); ov(o, HEAD, -0.25, 0, 0, e);
  ovArm(o, 0, 0.8, 0.15, 0.3, 1.9, 0.1, 0, 0.05, e); ovArm(o, 1, 0.5, 0.3, 0.3, 1.6, 0.1, 0, 0.05, e);
  ovC(o, CL, 1, e); ovC(o, CR, 1, e); ovC(o, HY, -0.04, e);
}
function oDodge(o, d, e) {
  ovC(o, HX, 0.22 * d, e); ovC(o, HY, -0.22, e);
  ov(o, SPINE, -0.15, 0, -0.45 * d, e); ov(o, CHEST, 0, 0, -0.2 * d, e); ov(o, HEAD, 0, 0, 0.35 * d, e);
  ovArm(o, 0, 0.3, 0.9, 0.2, 0.5, 0, 0, 0.1, e); ovArm(o, 1, 0.3, 0.9, 0.2, 0.5, 0, 0, 0.1, e);
  ovLeg(o, 0, 0.55, 0.25, 1.0, 0.45, 0.1, e); ovLeg(o, 1, 0.55, 0.25, 1.0, 0.45, 0.1, e);
}
function poseFingers(bones, o) {
  for (let side = 0; side < 2; side++) {
    const s = side ? 1 : -1, c = clampN(o[CL + side], 0, 1), tw = clampN(o[TL + side], 0, 1), fb = fingBase(side);
    for (let f = 0; f < 4; f++) {
      // web-shooting gesture: middle and ring fingers press the palm, index and pinky stay straight
      const cf = (f === 0 || f === 3) ? c * (1 - tw) : c + (1 - c) * tw;
      bones[fb + f * 2].rotation.set((1.5 - f) * 0.07 * (1 - cf), 0, -s * cf * 1.45);
      bones[fb + f * 2 + 1].rotation.set(0, 0, -s * cf * 1.6);
    }
    const ct = c * (1 - tw);
    bones[fb + 8].rotation.set(-ct * 0.35, 0, -s * (0.15 + ct * 0.45));
    bones[fb + 9].rotation.set(0, 0, -s * ct * 0.8);
  }
}

// ---------- 2-bone IK in world space (hinge = the bone's local X, limb runs down the bone's -Y) ----------
let _iS, _iD, _iP, _iE, _iX, _iY, _iZ, _iT, _iM, _iQ, _iQP, _iQL;
function setWorldQ(bone, q, wt) { bone.parent.getWorldQuaternion(_iQP); _iQL.copy(_iQP).invert().multiply(q); bone.quaternion.slerp(_iQL, wt); }
function ik2(ub, lb, T, pole, wt) {
  ub.getWorldPosition(_iS);
  _iD.subVectors(T, _iS); let d = _iD.length(); if (d < 1e-4) return; _iD.divideScalar(d);
  const a = UA_LEN, b = FA_LEN;
  d = clampN(d, 0.12, (a + b) * 0.999);
  const ca = clampN((a * a + d * d - b * b) / (2 * a * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
  _iP.copy(pole).addScaledVector(_iD, -pole.dot(_iD));
  if (_iP.lengthSq() < 1e-6) { _iP.set(0, 1, 0).addScaledVector(_iD, -_iD.y); if (_iP.lengthSq() < 1e-6) _iP.set(1, 0, 0); }
  _iP.normalize();
  _iE.copy(_iS).addScaledVector(_iD, a * ca).addScaledVector(_iP, a * sa);
  _iX.crossVectors(_iP, _iD).normalize();
  _iY.subVectors(_iS, _iE).normalize(); _iZ.crossVectors(_iX, _iY);
  _iM.makeBasis(_iX, _iY, _iZ); _iQ.setFromRotationMatrix(_iM); setWorldQ(ub, _iQ, wt);
  _iT.copy(_iS).addScaledVector(_iD, d);
  _iY.subVectors(_iE, _iT).normalize(); _iZ.crossVectors(_iX, _iY);
  _iM.makeBasis(_iX, _iY, _iZ); _iQ.setFromRotationMatrix(_iM); setWorldQ(lb, _iQ, wt);
}
// ---------- avatar ----------
const S_IDLE = 0, S_LOCO = 1, S_AIR = 2, S_SKY = 3, S_DIVE = 4, S_SWING = 5, S_CRAWL = 6, S_TUCK = 7, S_SWIM = 8, S_FLY = 9, NS = 10;
const EV_KEYS = ['punch', 'kick', 'dodge', 'land', 'fireL', 'fireR'];
let SH = null;
function shared() {
  if (SH) return SH;
  const { geo, lensGeo } = buildBody();
  SH = {
    geo, lensGeo,
    mat: new THREE.MeshLambertMaterial({ map: suitTexture() }),
    lensMat: new THREE.MeshBasicMaterial({ color: '#9dff6a' }),   // a lime visor
    webGeo: new THREE.CylinderGeometry(1, 1, 1, 5, 1, true).translate(0, 0.5, 0),
    webMat: new THREE.MeshBasicMaterial({ color: '#f3f6fb', transparent: true, opacity: 0.9 }),
    armor: null
  };
  // the armour is optional: if it fails to build, everybody simply keeps the spider suit
  try {
    const a = buildArmor();
    SH.armor = {
      ...a,
      bodyMat: new THREE.MeshLambertMaterial({ map: armorTexture() }),
      plateMat: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: '#0b0f16' })
    };
  } catch (e) { console.error('hero.js: armour look failed', e); }
  return SH;
}
// a fresh state object (the same shape localState() fills and the network decoder writes)
function newState() {
  return {
    t: 0, p: new THREE.Vector3(), q: new THREE.Quaternion(), v: new THREE.Vector3(),
    g: true, c: false, wa: false, d: false, sk: 0, sw: 0, spin: 0, hy: 0, hp: 0, cy: 0,
    x: false, hL: new THREE.Vector3(-0.2, 1.0, -0.25), hR: new THREE.Vector3(0.2, 1.0, -0.25),
    wS: [0, 0], wA: [new THREE.Vector3(), new THREE.Vector3()],
    e: { punch: -99, punchH: 1, kick: -99, dodge: -99, dodgeS: 1, land: -99, landV: 0, fireL: -99, fireR: -99 },
    act: '', sc: 0, he: 100, n: 1,
    ch: 0, fl: false, tL: 0, tR: 0     // hero (0 spider, 1 Stålfalken), flying, palm-jet throttles
  };
}
let _aA, _aB, _aF, _aP, _aQ;
function createAvatar(opts = {}) {
  const sh = shared();
  const group = new THREE.Group(); group.name = 'natsvingaren';
  const mesh = new THREE.SkinnedMesh(sh.geo, sh.mat);
  const bones = [];
  for (const [nm, par, x, y, z] of BONES) {
    const b = new THREE.Bone(); b.name = nm;
    if (par < 0) b.position.set(x, y, z);
    else { const P = BONES[par]; b.position.set(x - P[2], y - P[3], z - P[4]); bones[par].add(b); }
    bones.push(b);
  }
  // twist first, then out to the side, then forward: so a raised arm can still roll its elbow
  for (const i of [UAL, UAR, THL, THR]) bones[i].rotation.order = 'XZY';
  mesh.add(bones[0]);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.8);   // covers every pose, so culling never pops
  const lens = new THREE.Mesh(sh.lensGeo, opts.lensMat || sh.lensMat);
  bones[HEAD].add(lens);
  group.add(mesh);
  // the armour look is made on first use (plates + glow share this skeleton; two palm jets on the hand bones)
  let look = 0, armr = null;
  const jetLen = [0, 0];
  function makeArmor() {
    const A = sh.armor;
    const glowMat = new THREE.MeshBasicMaterial({ color: '#56eeff' });
    const plates = new THREE.SkinnedMesh(A.plateGeo, A.plateMat), glow = new THREE.SkinnedMesh(A.glowGeo, glowMat);
    for (const m of [plates, glow]) {
      m.bind(mesh.skeleton, mesh.bindMatrix);
      m.boundingSphere = mesh.boundingSphere;
      group.add(m);
    }
    const jetMat = new THREE.MeshBasicMaterial({ color: '#7ff4ff', transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const jets = [0, 1].map(i => {
      const j = new THREE.Mesh(A.jetGeo, jetMat); j.frustumCulled = false; j.visible = false;
      j.position.set(i ? -0.016 : 0.016, -0.05, 0);   // palm surface, hand-bone space
      bones[i ? HDR : HDL].add(j);
      return j;
    });
    return { plates, glow, glowMat, jets, jetMat };
  }
  function setLook(ch) {
    ch = ch && sh.armor ? 1 : 0;
    if (ch === look) return;
    look = ch;
    if (ch && !armr) armr = makeArmor();
    mesh.material = ch ? sh.armor.bodyMat : sh.mat;
    lens.visible = !ch;
    if (armr) { armr.plates.visible = armr.glow.visible = !!ch; if (!ch) armr.jets[0].visible = armr.jets[1].visible = false; }
    group.name = ch ? 'stalfalken' : 'natsvingaren';
  }
  function updateJets(s, dt) {
    const k = 1 - Math.exp(-12 * dt);
    let hot = 0;
    for (let i = 0; i < 2; i++) {
      const tgt = s.ch ? (i ? s.tR : s.tL) || 0 : 0;
      jetLen[i] += (tgt - jetLen[i]) * k;
      const j = armr.jets[i], L = jetLen[i];
      j.visible = L > 0.04;
      // out of the palm: local -x on the right hand, +x on the left (base stays at the palm)
      if (j.visible) j.scale.set((i ? -1 : 1) * (0.12 + 0.55 * L) * (0.9 + 0.1 * Math.sin(t * 40 + i * 2)), 0.7 + 0.5 * L, 0.7 + 0.5 * L);
      hot = Math.max(hot, L);
    }
    armr.glowMat.color.setRGB(0.34 + 0.55 * hot, 0.93 + 0.07 * hot, 1);   // teal, white-hot under full thrust
    armr.jetMat.opacity = 0.45 + 0.4 * hot;
  }

  const W = new Float32Array(NS), T = new Float32Array(NS), pose = new Float32Array(NC), tmp = new Float32Array(NC);
  W[S_IDLE] = 1;
  const ik = [0, 0], ikT = [new THREE.Vector3(), new THREE.Vector3()];
  const seen = {}, ev = { punch: -9, punchH: 1, kick: -9, dodge: -9, dodgeS: 1, land: -9, landV: 0, fireL: -9, fireR: -9 };
  let t = 0, walkP = 0, crawlP = 0, inited = false;

  // events arrive as sender timestamps; replay them on our own clock, already aged
  function syncEvents(s) {
    const e = s.e;
    if (!inited) { for (const k of EV_KEYS) seen[k] = e[k]; inited = true; return; }
    for (const k of EV_KEYS) {
      if (e[k] === seen[k]) continue;
      seen[k] = e[k];
      const age = clampN(s.t - e[k], 0, 3);
      ev[k] = t - age;
      if (k === 'punch') ev.punchH = e.punchH ? 1 : 0;
      else if (k === 'dodge') ev.dodgeS = e.dodgeS < 0 ? -1 : 1;
      else if (k === 'land') ev.landV = e.landV;
    }
  }

  function apply(s, dt) {
    t += dt;
    group.position.copy(s.p); group.quaternion.copy(s.q);
    syncEvents(s);
    setLook(s.ch);
    if (armr && look) updateJets(s, dt);
    const v = s.v, hs = Math.hypot(v.x, v.z), sp = v.length();
    T.fill(0);
    if (s.wa) T[S_SWIM] = 1;
    else if (s.c) T[S_CRAWL] = 1;
    else if (s.g) { const m = clampN((hs - 0.3) / 1.4, 0, 1); T[S_IDLE] = 1 - m; T[S_LOCO] = m; }
    else if (look && s.fl && s.spin < 3) T[S_FLY] = 1;
    else if (s.sw) T[S_SWING] = 1;
    else if (s.d) T[S_DIVE] = 1;
    else if (s.sk > 0.35) T[S_SKY] = 1;
    else if (s.spin > 3) T[S_TUCK] = 1;
    else T[S_AIR] = 1;
    const kw = 1 - Math.exp(-9 * dt);
    let sum = 0;
    for (let i = 0; i < NS; i++) { W[i] += (T[i] - W[i]) * kw; sum += W[i]; }
    const run = clampN((hs - 3) / 4, 0, 1);
    walkP = (walkP + dt * (0.85 + hs * 0.17)) % 1;
    const cm = clampN((sp - 1.4) / 2.5, 0, 1);
    crawlP = (crawlP + dt * (0.5 + sp * 0.3) * cm) % 1;
    _aF.set(0, 0, -1).applyQuaternion(s.q);
    const fh = Math.hypot(_aF.x, _aF.z);
    const sx = fh > 0.2 ? clampN((v.x * _aF.x + v.z * _aF.z) / fh / 14, -1, 1) : 0, climb = clampN(v.y / 9, -1, 1);
    const mask = (s.wS[0] === 2 ? 1 : 0) | (s.wS[1] === 2 ? 2 : 0);

    pose.fill(0);
    for (let i = 0; i < NS; i++) {
      const w = W[i] / sum; if (w < 0.003) continue;
      tmp.fill(0);
      switch (i) {
        case S_IDLE: pIdle(tmp, t); break;
        case S_LOCO: pLoco(tmp, walkP, run); break;
        case S_AIR: pAir(tmp, v.y, t); break;
        case S_SKY: pSky(tmp, t); break;
        case S_DIVE: pDive(tmp, t); break;
        case S_SWING: pSwing(tmp, sx, climb, mask); break;
        case S_CRAWL: pCrawl(tmp, crawlP, cm); break;
        case S_TUCK: pTuck(tmp); break;
        case S_SWIM: pSwim(tmp, t); break;
        case S_FLY: pFly(tmp, t, clampN((sp - 8) / 14, 0, 1)); break;
      }
      for (let j = 0; j < NC; j++) pose[j] += tmp[j] * w;
    }
    // overlays
    if (s.g && s.cy < -0.05) oCrouch(pose, clampN(-s.cy / 0.36, 0, 1));
    const la = t - ev.land;
    if (la < 1.1) {
      if (ev.landV > 22) oHeroLand(pose, env(la, 0.05, 0.5, 0.45) * (s.g ? 1 : 0.3));
      else oCrouch(pose, env(la, 0.04, 0.06, 0.3) * clampN(ev.landV / 18, 0.25, 1));
    }
    const pa = t - ev.punch; if (pa < 0.4) oPunch(pose, ev.punchH, env(pa, 0.06, 0.1, 0.2));
    const ka = t - ev.kick; if (ka < 0.5) oKick(pose, ka, env(ka, 0.07, 0.18, 0.22));
    const da = t - ev.dodge; if (da < 0.55) oDodge(pose, ev.dodgeS, env(da, 0.08, 0.2, 0.25));
    for (let i = 0; i < 2; i++) {
      const fe = env(t - (i ? ev.fireR : ev.fireL), 0.03, 0.15, 0.2);
      if (fe > 0) { ovC(pose, TL + i, 1, fe); ovC(pose, CL + i, 0.9, fe); ov(pose, i ? HDR : HDL, -0.55, 0, 0, fe); }
    }
    // head look (relative to the body)
    const hy = clampN(s.hy, -1.3, 1.3), hp = clampN(s.hp, -1.0, 0.9);
    pose[NECK * 3] += hp * 0.35; pose[NECK * 3 + 1] += hy * 0.4; pose[HEAD * 3] += hp * 0.55; pose[HEAD * 3 + 1] += hy * 0.6;

    for (let i = 0; i < NB; i++) bones[i].rotation.set(pose[i * 3], pose[i * 3 + 1], pose[i * 3 + 2]);
    bones[0].position.set(pose[HX], HIP_Y + pose[HY], pose[HZ]);
    poseFingers(bones, pose);

    // arms: reach along web lines / to a held prop, or follow the VR controllers
    group.updateMatrixWorld(true);
    group.getWorldQuaternion(_aQ);
    for (let i = 0; i < 2; i++) {
      let goal = 0;
      const ua = bones[i ? UAR : UAL];
      if (s.x) { group.localToWorld(ikT[i].copy(i ? s.hR : s.hL)); goal = 1; }
      else if (s.wS[i]) {
        ua.getWorldPosition(_aA);
        _aB.copy(s.wA[i]).sub(_aA);
        const d = _aB.length();
        if (d > 0.01) { ikT[i].copy(_aA).addScaledVector(_aB, Math.min(d, 0.62) / d); goal = 1; }
      }
      ik[i] += (goal - ik[i]) * (1 - Math.exp(-16 * dt));
      if (ik[i] > 0.01) {
        _aP.set(i ? 0.55 : -0.55, -0.45, 0.7).applyQuaternion(_aQ);
        ik2(ua, bones[i ? FAR : FAL], ikT[i], _aP, ik[i]);
      }
    }
  }
  // world position of a palm (for web lines and the third-person web start)
  function handWorld(i, out) {
    const b = bones[i ? HDR : HDL];
    b.updateWorldMatrix(true, false);
    return b.localToWorld(out.set(0, -0.06, 0));
  }
  return { group, mesh, lens, bones, apply, handWorld, setLook, get look() { return look; } };
}

// ---------- temps ----------
{
  const V3 = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
  _iS = V3(); _iD = V3(); _iP = V3(); _iE = V3(); _iX = V3(); _iY = V3(); _iZ = V3(); _iT = V3();
  _iM = new THREE.Matrix4(); _iQ = Q(); _iQP = Q(); _iQL = Q();
  _aA = V3(); _aB = V3(); _aF = V3(); _aP = V3(); _aQ = Q();
}
export { createAvatar, newState, HIP_Y };
