// herohands.js – first-person forearms and hands for the superheroes (from Spindelstaden's js/fphands.js): one skinned
// hand per side (forearm, palm, two-joint fingers, thumb), the web shooter with its glowing nozzle, and Stålfalken's
// gauntlet (plates, palm emitter, VR palm jet). Finger poses (relaxed / fist / web-shooting / open, VR trigger + grip)
// blend every frame; on the desktop the hand is animated in its holder (breathing, run bob, reaching up the web line,
// thwip, punches). js/hero.js owns the hands and calls handsFrame / handsEvent.
import { THREE } from './util.js';
import { mergeGeometries } from '../lib/jsm/utils/BufferGeometryUtils.js';
let G;

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

// ---------- suit texture: Nätsvingaren (same layout: forearm rows 0..320, hand rows 320..512) ----------
const TW = 512, FORE_H = 320;
function suitTex() {
  const c = document.createElement('canvas'); c.width = c.height = TW;
  const g = c.getContext('2d');
  let gr = g.createLinearGradient(0, 0, 0, FORE_H); gr.addColorStop(0, '#1b2023'); gr.addColorStop(1, '#0c0f10');
  g.fillStyle = gr; g.fillRect(0, 0, TW, FORE_H);
  g.fillStyle = '#2fa866'; g.fillRect(232, 8, 48, FORE_H); g.strokeStyle = '#8dff6a'; g.lineWidth = 2; g.strokeRect(232, 8, 48, FORE_H);   // green stripe along the top of the forearm
  g.fillStyle = '#1d6e42'; g.fillRect(0, 8, TW, 46);      // green cuff at the wrist
  g.fillStyle = '#07060c'; g.fillRect(0, 0, TW, 7);
  gr = g.createLinearGradient(0, FORE_H, 0, TW); gr.addColorStop(0, '#2a8a55'); gr.addColorStop(1, '#1d6e42');
  g.fillStyle = gr; g.fillRect(0, FORE_H, TW, TW - FORE_H);   // green gloves
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}
// "Stålfalken" gauntlet: same layout – gunmetal forearm with steel-blue plates and a teal seam, segmented dark hand
function armorTex() {
  const c = document.createElement('canvas'); c.width = c.height = TW;
  const g = c.getContext('2d');
  let gr = g.createLinearGradient(0, 0, 0, FORE_H); gr.addColorStop(0, '#4a5363'); gr.addColorStop(1, '#2b313b');
  g.fillStyle = gr; g.fillRect(0, 0, TW, FORE_H);
  g.strokeStyle = 'rgba(8,10,16,0.8)'; g.lineWidth = 3;
  for (let i = 0; i < 4; i++) {          // overlapping plates round the forearm
    const x = 40 + i * 120;
    gr = g.createLinearGradient(0, 14, 0, FORE_H); gr.addColorStop(0, '#6a9ad6'); gr.addColorStop(1, '#335f99');
    g.fillStyle = gr; g.beginPath(); if (g.roundRect) g.roundRect(x, 18, 92, FORE_H - 40, 10); else g.rect(x, 18, 92, FORE_H - 40); g.fill(); g.stroke();
  }
  for (let y = 60; y < FORE_H; y += 60) { g.beginPath(); g.moveTo(0, y); g.lineTo(TW, y); g.stroke(); }
  g.strokeStyle = 'rgba(80,240,255,0.9)'; g.lineWidth = 3; g.beginPath(); g.moveTo(256, 10); g.lineTo(256, FORE_H); g.moveTo(0, 12); g.lineTo(TW, 12); g.stroke();
  g.fillStyle = '#15191f'; g.fillRect(0, 0, TW, 7);
  gr = g.createLinearGradient(0, FORE_H, 0, TW); gr.addColorStop(0, '#3a414d'); gr.addColorStop(1, '#262b33');
  g.fillStyle = gr; g.fillRect(0, FORE_H, TW, TW - FORE_H);
  g.strokeStyle = 'rgba(8,10,16,0.85)'; g.lineWidth = 3;
  for (let y = FORE_H + 24; y < TW; y += 26) { g.beginPath(); g.moveTo(0, y); g.lineTo(TW, y); g.stroke(); }
  for (let x = 0; x < TW; x += 64) { g.beginPath(); g.moveTo(x, FORE_H); g.lineTo(x, TW); g.stroke(); }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}
const V_HAND0 = 0, V_HAND1 = (TW - FORE_H) / TW;   // uv v range of the hand rows (flipY: bottom of canvas = v 0)
function remapUV(geo, u0, u1, v0, v1) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  return geo;
}

// ---------- geometry helpers ----------
// rounded box with exact normals (vertices bunched towards the edges so the rounding reads)
function rbox(w, h, d, r, sx = 8, sy = 4, sz = 8) {
  const g = new THREE.BoxGeometry(2, 2, 2, sx, sy, sz), p = g.attributes.position, n = g.attributes.normal;
  const hx = w / 2, hy = h / 2, hz = d / 2, ix = hx - r, iy = hy - r, iz = hz - r;
  for (let i = 0; i < p.count; i++) {
    const x = Math.sin(p.getX(i) * Math.PI / 2) * hx, y = Math.sin(p.getY(i) * Math.PI / 2) * hy, z = Math.sin(p.getZ(i) * Math.PI / 2) * hz;
    const cx = clamp(x, -ix, ix), cy = clamp(y, -iy, iy), cz = clamp(z, -iz, iz);
    let dx = x - cx, dy = y - cy, dz = z - cz; const L = Math.hypot(dx, dy, dz);
    if (L > 1e-9) { dx /= L; dy /= L; dz /= L; } else { dx = n.getX(i); dy = n.getY(i); dz = n.getZ(i); }
    p.setXYZ(i, cx + dx * r, cy + dy * r, cz + dz * r); n.setXYZ(i, dx, dy, dz);
  }
  return g;
}
// finger segment: capsule from the joint (z = 0) to z = -len, slightly flattened
function seg(r, len, flat = 0.86) {
  const g = new THREE.CapsuleGeometry(r, Math.max(0.001, len - r), 3, 9);
  g.rotateX(-Math.PI / 2); g.translate(0, 0, -(len - r) / 2); g.scale(1, flat, 1);
  return remapUV(g, 0, 0.55, V_HAND0, V_HAND1 * 0.6);
}
function skin(geo, bone) {
  const n = geo.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { si[i * 4] = bone; sw[i * 4] = 1; }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  return geo;
}
function tint(geo, col) {
  const c = new THREE.Color(col), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(a, 3));
  return geo;
}
// tapered elliptical forearm tube from the wrist (z0) back to the elbow (z0 + len), closed at the end
function forearm(z0, len, long) {
  const hs = long ? 14 : 7, g = new THREE.CylinderGeometry(1, 1, 1, 18, hs, false);
  const p = g.attributes.position, uv = g.attributes.uv, side = 19 * (hs + 1);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), t = y + 0.5;
    const dm = t * len, k = ss(0, 0.3, dm), bulge = long ? 0.0045 * Math.exp(-(((dm - 0.22) / 0.08) ** 2)) : 0;
    const end = 1 - 0.3 * ss(0.9, 1, t);
    const rx = (0.0295 + 0.0145 * k + bulge) * end, ry = (0.0245 + 0.0135 * k + bulge * 0.8) * end;
    p.setXYZ(i, x * rx, -z * ry, z0 + t * len);        // (x,y,z)→(x,-z,y) is a proper rotation, winding kept
    const vy = 9 + t * (FORE_H - 12) * (len / 0.6);     // same line density on both lengths
    if (i < side) uv.setXY(i, uv.getX(i), 1 - vy / TW); else uv.setXY(i, 0.5, 1 - (FORE_H * 0.7) / TW);
  }
  g.computeVertexNormals();
  return g;
}

// ---------- the hand rig (right hand; the left one is the same model mirrored with scale.x = -1) ----------
const WRIST = 0.03;
const KN = [[-0.0265, 0.003, -0.049], [-0.0088, 0.003, -0.052], [0.0088, 0.003, -0.049], [0.0248, 0.001, -0.042]];
const LP = [0.041, 0.045, 0.042, 0.033], LD = [0.036, 0.039, 0.036, 0.029], RF = [0.0093, 0.0096, 0.0091, 0.0081];
const TH0 = [-0.025, -0.008, 0.006], LT0 = 0.04, LT1 = 0.033;
const NOZ = [0, -0.0335, 0.027];        // nozzle tip in model space
const B_ROOT = 0, B_FS = 1, B_FL = 2, B_HAND = 3, B_F = 4, B_T0 = 12, B_T1 = 13;
let SH = null;
function shared() {
  if (SH) return SH;
  const parts = [];
  // forearms: short (VR) on bone 1, long (desktop) on bone 2 – the unused one is scaled to a point
  parts.push(skin(forearm(WRIST - 0.004, 0.19, false), B_FS));
  parts.push(skin(forearm(WRIST - 0.004, 1.1, true), B_FL));   // reaches behind the eye, so the end never shows, even mid-punch
  // palm: rounded slab, narrower at the heel, domed back of the hand
  const palm = rbox(0.08, 0.029, 0.092, 0.012);
  const pp = palm.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    const z = pp.getZ(i), k = (0.046 - z) / 0.092;              // 0 at the heel, 1 at the knuckles
    let x = pp.getX(i) * (0.8 + 0.2 * ss(0, 0.7, k)), y = pp.getY(i);
    if (y > 0) y *= 1 + 0.22 * (1 - (x / 0.04) ** 2);
    pp.setXYZ(i, x, y, z);
  }
  palm.translate(0.001, 0, WRIST - 0.04);
  remapUV(palm, 0, 1, V_HAND0, V_HAND1); parts.push(skin(palm, B_HAND));
  // thumb muscle under the palm + knuckle ridge on the back
  const then = new THREE.SphereGeometry(1, 10, 8); then.scale(0.017, 0.012, 0.03); then.translate(-0.021, -0.007, WRIST - 0.035);
  remapUV(then, 0, 0.5, V_HAND0, V_HAND1 * 0.5); parts.push(skin(then, B_HAND));
  const ridge = new THREE.CapsuleGeometry(0.0085, 0.05, 3, 8); ridge.rotateZ(Math.PI / 2); ridge.rotateY(-0.12); ridge.scale(1, 0.8, 1);
  ridge.translate(0, 0.0055, WRIST - 0.079); remapUV(ridge, 0, 0.6, V_HAND0, V_HAND1 * 0.4); parts.push(skin(ridge, B_HAND));
  for (let f = 0; f < 4; f++) {
    const a = seg(RF[f], LP[f]); a.translate(KN[f][0], KN[f][1], KN[f][2]); parts.push(skin(a, B_F + f * 2));
    const b = seg(RF[f] * 0.9, LD[f]); b.translate(KN[f][0], KN[f][1], KN[f][2] - LP[f]); parts.push(skin(b, B_F + f * 2 + 1));
  }
  const t0 = seg(0.0118, LT0, 0.9); t0.translate(TH0[0], TH0[1], TH0[2]); parts.push(skin(t0, B_T0));
  const t1 = seg(0.0104, LT1, 0.88); t1.translate(TH0[0], TH0[1], TH0[2] - LT0); parts.push(skin(t1, B_T1));
  const handGeo = mergeGeometries(parts, false);

  // web shooter: steel wrist band + housing under the wrist + barrel (vertex colours, one mesh)
  const sp = [];
  const band = new THREE.CylinderGeometry(1, 1, 0.01, 20, 1, true); band.rotateX(Math.PI / 2); band.scale(0.0308, 0.0258, 1);
  band.translate(0, 0, WRIST + 0.007); sp.push(tint(band, '#c9d0db'));
  const band2 = new THREE.CylinderGeometry(1, 1, 0.0025, 20, 1, true); band2.rotateX(Math.PI / 2); band2.scale(0.0316, 0.0266, 1);
  band2.translate(0, 0, WRIST + 0.0115); sp.push(tint(band2, '#3a404c'));
  const hous = rbox(0.025, 0.014, 0.046, 0.005, 4, 3, 4); hous.translate(0, -0.032, WRIST + 0.03); sp.push(tint(hous, '#8a93a3'));
  const plate = rbox(0.017, 0.004, 0.03, 0.0015, 2, 2, 2); plate.translate(0, -0.0395, WRIST + 0.03); sp.push(tint(plate, '#2c313b'));
  const barrel = new THREE.CylinderGeometry(0.0062, 0.0068, 0.012, 12, 1, false); barrel.rotateX(Math.PI / 2);
  barrel.translate(0, NOZ[1], NOZ[2] + 0.007); sp.push(tint(barrel, '#dfe4ec'));
  for (const g of sp) if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
  const shooterGeo = mergeGeometries(sp, false);

  // glowing nozzle: lens disc + thin ring
  const lens = new THREE.CylinderGeometry(0.0046, 0.0046, 0.002, 12); lens.rotateX(Math.PI / 2); lens.translate(NOZ[0], NOZ[1], NOZ[2] + 0.0005);
  const ring = new THREE.TorusGeometry(0.0058, 0.0011, 5, 14); ring.translate(NOZ[0], NOZ[1], NOZ[2]);
  const nozGeo = mergeGeometries([lens, ring], false);

  const hc = document.createElement('canvas'); hc.width = hc.height = 64;
  const hg = hc.getContext('2d'), rg = hg.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, 'rgba(220,250,255,1)'); rg.addColorStop(0.3, 'rgba(120,220,255,0.6)'); rg.addColorStop(1, 'rgba(60,160,255,0)');
  hg.fillStyle = rg; hg.fillRect(0, 0, 64, 64);
  const haloTex = new THREE.CanvasTexture(hc); haloTex.colorSpace = THREE.SRGBColorSpace;

  // Stålfalken gauntlet extras: wrist cuff + forearm ridge (model space), knuckle plate, palm emitter, VR jet
  const ap = [];
  const cuff = new THREE.CylinderGeometry(1, 1.06, 0.022, 20, 1, true); cuff.rotateX(Math.PI / 2); cuff.scale(0.0335, 0.0285, 1);
  cuff.translate(0, 0, WRIST + 0.012); ap.push(tint(cuff, '#5f8fcc'));
  const ridge2 = rbox(0.03, 0.01, 0.13, 0.004, 3, 2, 4); ridge2.translate(0, 0.031, WRIST + 0.09); ap.push(tint(ridge2, '#3f7fcc'));
  const pod = rbox(0.022, 0.012, 0.05, 0.004, 3, 2, 3); pod.translate(0, -0.03, WRIST + 0.04); ap.push(tint(pod, '#3b4350'));
  for (const g of ap) if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
  const armorGeo = mergeGeometries(ap, false);
  const knuckle = tint(rbox(0.066, 0.009, 0.026, 0.003, 4, 2, 2), '#3f7fcc');
  const aRing = new THREE.TorusGeometry(1, 0.06, 4, 20); aRing.scale(0.0338, 0.0288, 0.6); aRing.translate(0, 0, WRIST + 0.024);
  const palmDisc = new THREE.CircleGeometry(0.0135, 14); palmDisc.rotateX(Math.PI / 2);
  const palmRing = new THREE.TorusGeometry(0.0152, 0.0018, 4, 16); palmRing.rotateX(Math.PI / 2);
  const emitGeo = mergeGeometries([palmDisc.toNonIndexed(), palmRing.toNonIndexed()].map(g => { g.deleteAttribute('uv'); return g; }), false);
  const jetGeo = new THREE.ConeGeometry(0.02, 1, 8, 1, true); jetGeo.translate(0, 0.5, 0); jetGeo.rotateX(-Math.PI / 2);   // base at 0, apex at -z

  SH = {
    handGeo, shooterGeo, nozGeo, armorGeo, knuckle, aRing, emitGeo, jetGeo,
    suit: new THREE.MeshLambertMaterial({ map: suitTex() }),
    armorSuit: new THREE.MeshLambertMaterial({ map: armorTex() }),
    steel: new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#1a1e26' }),
    plate: new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#0d1118', flatShading: true }),
    glow: new THREE.MeshBasicMaterial({ color: '#b6ff8a', fog: false }),
    aGlow: new THREE.MeshBasicMaterial({ color: '#56eeff', fog: false, side: THREE.DoubleSide }),
    jet: new THREE.MeshBasicMaterial({ color: '#7ff4ff', transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
    halo: haloTex
  };
  return SH;
}

function buildHand(h) {
  const sh = shared(), s = h.side === 'left' ? -1 : 1;
  const model = new THREE.Group(); model.name = 'fpHand'; model.scale.x = s;
  const bones = [];
  const mk = (parent, x, y, z) => { const b = new THREE.Bone(); b.position.set(x, y, z); if (parent) parent.add(b); bones.push(b); return b; };
  const root = mk(null, 0, 0, 0);
  const fs = mk(root, 0, 0, WRIST), fl = mk(root, 0, 0, WRIST), hand = mk(root, 0, 0, WRIST);
  const fp = [], fd = [];
  for (let f = 0; f < 4; f++) {
    const a = mk(hand, KN[f][0], KN[f][1], KN[f][2] - WRIST); fp.push(a);
    fd.push(mk(a, 0, 0, -LP[f]));
  }
  const t0 = mk(hand, TH0[0], TH0[1], TH0[2] - WRIST), t1 = mk(t0, 0, 0, -LT0);
  const mesh = new THREE.SkinnedMesh(sh.handGeo, sh.suit);
  mesh.add(root); mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.frustumCulled = false;
  model.add(mesh);
  const shooter = new THREE.Mesh(sh.shooterGeo, sh.steel); model.add(shooter);
  const noz = new THREE.Mesh(sh.nozGeo, sh.glow); model.add(noz);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: sh.halo, color: '#9be8ff', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
  halo.position.set(NOZ[0], NOZ[1], NOZ[2] - 0.002); halo.scale.setScalar(0.02); model.add(halo);
  // Stålfalken parts (hidden until the armour is the hero): cuff/ridge on the forearm, the rest rides the hand bone
  const aParts = new THREE.Group(); aParts.visible = false; model.add(aParts);
  aParts.add(new THREE.Mesh(sh.armorGeo, sh.plate), new THREE.Mesh(sh.aRing, sh.aGlow));
  const aHand = new THREE.Group(); aHand.visible = false; hand.add(aHand);
  const kn = new THREE.Mesh(sh.knuckle, sh.plate); kn.position.set(0, 0.02, -0.07); kn.rotation.x = 0.08; aHand.add(kn);
  const emit = new THREE.Mesh(sh.emitGeo, sh.aGlow); emit.position.set(0, -0.0158, -0.04); aHand.add(emit);
  const pHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: sh.halo, color: '#7ff4ff', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
  pHalo.position.set(0, -0.024, -0.04); pHalo.scale.setScalar(0.03); aHand.add(pHalo);
  // VR jet: out along the controller's pointing direction (the way the thrust pushes from), from the fingers
  const jet = new THREE.Mesh(sh.jetGeo, sh.jet); jet.position.set(0, -0.012, WRIST - 0.1); jet.visible = false; jet.frustumCulled = false; model.add(jet);
  return {
    h, s, model, mesh, fs, fl, hand, fp, fd, t0, t1, halo, shooter, noz, aParts, aHand, pHalo, jet, look: 0,
    cur: Float32Array.from(RELAX), tgt: new Float32Array(NP),
    webW: 0, swW: 0, aim: new THREE.Vector3(0, 0.5, -1).normalize(), flash: 0, ph: s > 0 ? 0 : 1.7,
    pT: 99, pDur: 0.2, pStrong: false, kT: 99, dT: 99, dDir: 1, fT: 99, hT: 99, thT: 99, atT: 99, rlT: 99
  };
}

// ---------- finger poses (right-hand values; mirroring is done by the model's scale) ----------
// per finger f: [f*3] knuckle curl, [f*3+1] tip curl, [f*3+2] spread; 12 thumb yaw, 13 thumb pitch, 14 thumb roll,
// 15 thumb tip, 16 wrist pitch (+ = cocked back), 17 wrist yaw
const NP = 18;
const RELAX = [-0.3, -0.36, 0.07, -0.4, -0.44, 0.02, -0.48, -0.52, -0.03, -0.56, -0.6, -0.09, 0.55, -0.22, 0.8, -0.25, 0.04, 0];
const FIST = [-1.5, -1.75, -0.02, -1.55, -1.8, 0, -1.55, -1.8, 0, -1.5, -1.75, 0.02, -0.5, -0.45, 1.2, -0.6, 0, 0];
const WEB = [-0.02, 0, 0.12, -1.55, -1.85, 0, -1.55, -1.85, 0, -0.05, 0, -0.24, 1.1, 0.12, 0.6, 0.08, 0.6, 0];
const OPEN = [-0.05, -0.05, 0.2, -0.04, -0.04, 0.06, -0.05, -0.05, -0.07, -0.06, -0.06, -0.26, 0.95, -0.05, 0.6, 0, 0.22, 0];
function mix(t, P, w, a = 0, b = NP) { if (w <= 0) return; for (let i = a; i < b; i++) t[i] += (P[i] - t[i]) * w; }

const HS = [];
const sh = { guard: 0, run: 0, phase: 0, air: 0, cling: 0, fly: 0, T: 0, xr: null };
let _v, _w;

function webPoint(H, out) {
  const w = H.h.web;
  if (w.kind === 'prop' && w.prop && w.prop.body) { const p = w.prop.body.position; return out.set(p.x, p.y, p.z); }
  if (w.anchor) return out.copy(w.anchor);
  if (w.target && w.target.point) return out.copy(w.target.point);
  return out.copy(H.h.aimO).addScaledVector(w.dir || G.camDir(), 40);
}

function setMode(xr) {
  sh.xr = xr;
  for (const H of HS) {
    H.fs.scale.setScalar(xr ? 1 : 1e-4); H.fl.scale.setScalar(xr ? 1e-4 : 1);
    H.model.rotation.set(0, 0, H.s * (xr ? -0.85 : -0.55));   // palm turned inwards (more so around a controller)
  }
}

function poseHand(H, dt, xr) {
  const h = H.h, w = h.web, st = w && w.state, webOn = st === 'fly' || st === 'attached', t = H.tgt;
  t.set(RELAX);
  if (xr) {
    const trig = h.in.trig || 0, grip = h.in.grip || 0;
    mix(t, FIST, 0.22);                       // fingers rest around the controller
    if (h.holding) { mix(t, FIST, 0.9, 3, 16); mix(t, FIST, 0.35 + 0.65 * trig, 0, 3); }   // a gun in the hand: a firm grip, the index finger on the trigger
    mix(t, FIST, trig, 0, 3);
    mix(t, FIST, grip, 3, 12);
    mix(t, FIST, Math.max(trig, grip) * 0.6, 12, 16);
  }
  const webT = webOn ? (xr ? 1 - (h.in.grip || 0) * 0.85 : 1) : (H.thT < 0.25 ? 1 : 0);
  H.webW += (webT - H.webW) * ease(20, dt);
  mix(t, WEB, H.webW);
  let open = !xr && sh.cling > 0.3 && !webOn ? 0.8 * sh.cling : 0;
  if (H.rlT < 0.3) open = Math.max(open, 1 - H.rlT / 0.3);
  if (H.dT < 0.38) open = Math.max(open, Math.sin(Math.PI * H.dT / 0.38) * 0.6);
  mix(t, OPEN, open);
  let fist = sh.guard * 0.85;
  if (H.pT < H.pDur) fist = Math.max(fist, H.pT / H.pDur < 0.85 ? 1 : (1 - H.pT / H.pDur) / 0.15);
  if (H.fT < 0.8) fist = Math.max(fist, 1 - ss(0.62, 1, H.fT / 0.8));
  if (H.kT < 0.42) fist = Math.max(fist, 0.6);
  mix(t, FIST, fist);
  const k = ease(fist > 0.5 ? 38 : 18, dt), c = H.cur;
  for (let i = 0; i < NP; i++) c[i] += (t[i] - c[i]) * k;
  for (let f = 0; f < 4; f++) { H.fp[f].rotation.set(c[f * 3], c[f * 3 + 2], 0); H.fd[f].rotation.x = c[f * 3 + 1]; }
  H.t0.rotation.set(c[13], c[12], c[14]); H.t1.rotation.x = c[15];
  H.hand.rotation.set(c[16], c[17], 0);
  // nozzle glow: flash on fire, steady while a web is out
  H.flash = Math.max(0, H.flash - dt * 4);
  if (H.look === 1) {
    // palm emitter: idle shimmer, grows with the jet's throttle, flashes on a repulsor blast
    const th = (G.armor && G.armor.thr[H.s > 0 ? 1 : 0]) || 0;
    H.pHalo.scale.setScalar(0.022 + 0.05 * th + 0.07 * H.flash + 0.003 * Math.sin(sh.T * 9 + H.ph));
    H.jet.visible = xr && th > 0.04;
    if (H.jet.visible) { const L = (0.08 + 0.32 * th) * (0.9 + 0.1 * Math.sin(sh.T * 45 + H.ph)); H.jet.scale.set(0.8 + 0.5 * th, 0.8 + 0.5 * th, L); }
  } else H.halo.scale.setScalar(0.016 + 0.05 * H.flash + (webOn ? 0.01 : 0) + 0.002 * Math.sin(sh.T * 6 + H.ph));
  return webOn;
}
// plain hands for an ordinary person in VR (look 2): skin, a sleeve in the shirt colour (js/hero.js passes the colours)
let plainKey = '', plainMat = null;
function plainMaterial() {
  const c = G.plainColors ? G.plainColors() : { skin: 0xe0ac80, sleeve: 0xf2f2f2, long: false }, key = [c.skin, c.sleeve, c.long].join();
  if (key === plainKey && plainMat) return plainMat;
  plainKey = key;
  const cv = document.createElement('canvas'); cv.width = cv.height = TW; const g = cv.getContext('2d'), hex = v => '#' + (v >>> 0).toString(16).padStart(6, '0');
  g.fillStyle = hex(c.skin); g.fillRect(0, 0, TW, TW);
  g.fillStyle = hex(c.sleeve); if (c.long) g.fillRect(0, 26, TW, FORE_H - 26); else g.fillRect(0, FORE_H * 0.62, TW, FORE_H * 0.38);   // a long sleeve to the wrist, or a T-shirt sleeve up the arm
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  if (plainMat) { plainMat.map.dispose(); plainMat.map = tex; plainMat.needsUpdate = true; } else plainMat = new THREE.MeshLambertMaterial({ map: tex });
  return plainMat;
}
function setLook(H, look) {
  H.look = look;
  H.mesh.material = look === 1 ? SH.armorSuit : look === 2 ? plainMaterial() : SH.suit;
  H.shooter.visible = H.noz.visible = H.halo.visible = !look;
  H.aParts.visible = H.aHand.visible = look === 1;
  if (look !== 1) H.jet.visible = false;
}

function bump(T, dur) { return T < dur ? Math.sin(Math.PI * T / dur) : 0; }
function punchExt(u) {      // fast out with overshoot (easeOutBack), then recover
  if (u < 0.3) { const e = u / 0.3 - 1, c1 = 1.9; return 1 + (c1 + 1) * e * e * e + c1 * e * e; }
  return 1 - ss(0.3, 1, u);
}

function animDesk(H, dt, webOn, other) {
  const g = H.h.glove, s = H.s, T = sh.T;
  // base: a bit closer to the eye than the holder (bigger on screen), wrist relaxed, palm turned in
  let px = -s * 0.015, py = 0.075, pz = 0.08, rx = -0.05, ry = s * 0.06, rz = 0;
  // idle breathing
  const br = Math.sin(T * 1.7 + H.ph);
  px += s * 0.002 * Math.sin(T * 0.9 + H.ph); py += 0.004 * br; rx += 0.012 * br;
  // walk / run: arms pump in opposite phase, a bob on every step
  if (sh.run > 0.001) {
    const a = Math.sin(sh.phase + (s > 0 ? 0 : Math.PI)), r = sh.run;
    py += -0.016 * r * Math.abs(Math.cos(sh.phase)); pz += 0.04 * r * a; rx += 0.2 * r * a; px += s * 0.006 * r;
  }
  // free fall: arms spread a little, tremble with speed
  if (sh.air > 0.001) {
    const sp = Math.min(1, G.pBody.velocity.length() / 30);
    py += 0.03 * sh.air; px += s * 0.045 * sh.air; rz += -s * 0.22 * sh.air;
    py += Math.sin(T * 33 + H.ph * 5) * 0.0025 * sp * sh.air;
  }
  if (sh.cling > 0.001) { py += 0.05 * sh.cling; pz -= 0.06 * sh.cling; rx += 0.45 * sh.cling; }
  // armour jets burning: hands drop a little and spread, palms tipped down towards the thrust
  if (sh.fly > 0.001) { py -= 0.035 * sh.fly; px += s * 0.03 * sh.fly; pz += 0.02 * sh.fly; rx -= 0.35 * sh.fly; rz -= s * 0.15 * sh.fly; py += Math.sin(T * 38 + H.ph * 3) * 0.0015 * sh.fly; }
  if (sh.guard > 0.001) { py += 0.035 * sh.guard; px -= s * 0.03 * sh.guard; pz -= 0.02 * sh.guard; rx += 0.14 * sh.guard; }
  // swinging / web out: reach up and forward towards the anchor
  H.swW += ((webOn ? 1 : 0) - H.swW) * ease(webOn ? 9 : 5, dt);
  if (H.swW > 0.001) {
    if (webOn) { H.h.holder.worldToLocal(webPoint(H, _v)).normalize(); H.aim.lerp(_v, ease(10, dt)); }
    const d = H.aim, w = H.swW, hz = Math.max(0.05, -d.z);
    const pitch = clamp(Math.atan2(d.y, hz), -0.4, 1.35), yaw = clamp(Math.atan2(-d.x, hz), -0.7, 0.7);
    rx += pitch * 0.85 * w; ry += yaw * 0.6 * w;
    py += (0.04 + 0.1 * Math.max(0, d.y)) * w; pz -= 0.05 * w; px += d.x * 0.06 * w;
  }
  // thwip: quick thrust; attach: tug back
  let b = bump(H.thT, 0.22); pz -= 0.07 * b; px -= s * 0.025 * b; py += 0.01 * b;
  b = bump(H.atT, 0.22); pz += 0.035 * b; py += 0.015 * b; rx -= 0.1 * b;
  // punches: jab/cross straight at the centre, strong = uppercut arc
  if (H.pT < H.pDur) {
    const u = H.pT / H.pDur, e = punchExt(u);
    if (H.pStrong) {
      const dip = u < 0.3 ? Math.sin(Math.PI * u / 0.3) : 0;
      px -= s * 0.13 * e; py += 0.2 * e - 0.08 * dip; pz -= 0.2 * e; rx += 1.0 * e; ry += s * 0.2 * e; rz -= s * 0.15 * e;
    } else {
      px -= s * 0.16 * e; py += 0.1 * e; pz -= 0.25 * e; rx += 0.12 * e; ry += s * 0.22 * e; rz -= s * 0.5 * e;
    }
  }
  if (other && other.pT < other.pDur) { const e2 = Math.sin(Math.PI * other.pT / other.pDur); pz += 0.05 * e2; py += 0.015 * e2; }
  b = bump(H.kT, 0.42); pz += 0.09 * b; py -= 0.05 * b; px += s * 0.05 * b; rx -= 0.25 * b;
  b = bump(H.dT, 0.38); px += H.dDir * 0.16 * b; py -= 0.03 * b; rz -= H.dDir * 0.45 * b; ry += H.dDir * 0.25 * b;
  if (H.fT < 0.8) {     // finisher: both fists up high, then slam down
    const u = H.fT / 0.8, r = ss(0, 0.42, u), sl = ss(0.42, 0.56, u), rc = ss(0.62, 1, u), up = r * (1 - sl), dn = sl * (1 - rc);
    px -= s * (0.13 * up + 0.15 * dn); py += 0.3 * up - 0.14 * dn; pz += -0.04 * up - 0.3 * dn; rx += 1.2 * up - 0.7 * dn; rz -= s * 0.2 * up;
  }
  if (H.hT < 0.32) { const u = H.hT / 0.32, e = (1 - u) * (1 - u); pz += 0.06 * e; py -= 0.03 * e; rx -= 0.2 * e; rz += s * Math.sin(u * 28) * 0.1 * e; }
  g.position.set(px, py, pz); g.rotation.set(rx, ry, rz);
}

function frame(dt) {
  if (!(dt > 0) || !HS.length) return;
  dt = Math.min(dt, 0.05);
  sh.T += dt;
  const xr = !!G.inXR;
  if (xr !== sh.xr) setMode(xr);
  const look = G.character === 'armor' ? 1 : G.character === 'plain' ? 2 : 0;
  if (look !== HS[0].look || (look === 2 && HS[0].mesh.material !== plainMaterial())) for (const H of HS) setLook(H, look);
  const desk = !xr && G.playing && !G.thirdPerson;
  if (desk) {
    const S = G.S, v = G.pBody.velocity, hs = Math.hypot(v.x, v.z), anyWeb = HS[0].h.web || HS[1].h.web;
    sh.run += ((S.grounded ? clamp(hs / 9, 0, 1) : 0) - sh.run) * ease(6, dt);
    if (S.grounded) sh.phase = (sh.phase + Math.min(hs, 14) * 2.2 * dt) % TAU;
    const thr = look && G.armor ? Math.max(G.armor.thr[0], G.armor.thr[1]) : 0;
    sh.fly += ((look && G.armor && G.armor.flying ? clamp(thr * 1.6, 0, 1) : 0) - sh.fly) * ease(5, dt);
    sh.air += ((!S.grounded && !S.clinging && !S.inWater && !anyWeb ? 1 - sh.fly : 0) - sh.air) * ease(4, dt);
    sh.cling += ((S.clinging ? 1 : 0) - sh.cling) * ease(6, dt);
  }
  sh.guard = Math.max(0, sh.guard - dt / 1.8);
  for (let i = 0; i < HS.length; i++) {
    const H = HS[i];
    H.pT += dt; H.kT += dt; H.dT += dt; H.fT += dt; H.hT += dt; H.thT += dt; H.atT += dt; H.rlT += dt;
    const webOn = poseHand(H, dt, xr);
    if (desk) animDesk(H, dt, webOn, HS[1 - i]);
    else if (!xr && G.thirdPerson) { H.h.glove.position.set(0, 0, 0); H.h.glove.rotation.set(0, 0, 0); }
    H.model.updateMatrix();
    H.h.glove.userData.nozzle.set(NOZ[0], NOZ[1], NOZ[2]).applyMatrix4(H.model.matrix);
  }
}

function handFor(d) { return d && d.hand === 'left' ? HS[0] : HS[1]; }
function dodgeDir() {
  const k = G.keys || {};
  if (k.KeyA && !k.KeyD) return -1;
  if (k.KeyD && !k.KeyA) return 1;
  const f = G.camDir(), v = G.pBody.velocity, side = v.x * -f.z + v.z * f.x;
  if (Math.abs(side) > 1) return Math.sign(side);
  return HS[0].dDir > 0 ? -1 : 1;
}

// G here is the small view of the hero state js/hero.js hands us: hands (left/right: glove, holder, web, in), S (grounded,
// clinging, inWater), armor (thr, flying), pBody.velocity, camDir(), inXR, character, playing, thirdPerson, keys
export function initHands(g) {
  G = g;
  _v = new THREE.Vector3(); _w = new THREE.Vector3();
  for (const h of [G.hands.left, G.hands.right]) {
    const H = buildHand(h);
    h.glove.add(H.model);
    if (!h.glove.userData.nozzle) h.glove.userData.nozzle = new THREE.Vector3();
    HS.push(H);
  }
  setMode(!!G.inXR);
  frame(0.016);
}
export const handsFrame = dt => { try { frame(dt); } catch (e) { console.warn('herohands', e); } };
export function handsEvent(n, d) {
  try {
    if (n === 'punch') { const H = handFor(d); H.pT = 0; H.pStrong = (d && d.strength || 0) >= 1; H.pDur = H.pStrong ? 0.3 : 0.2; sh.guard = 1; }
    else if (n === 'webFire') { const H = handFor(d); H.thT = 0; H.flash = 1; }
    else if (n === 'webAttach') handFor(d).atT = 0;
    else if (n === 'webRelease') handFor(d).rlT = 0;
    else if (n === 'armorBlast') { const H = handFor(d); H.thT = 0; H.flash = 1; H.rlT = 0; }
  } catch (e) { console.warn('herohands', n, e); }
}
