// Suburb (Villastaden) and airport, plus roadside parked cars / pickups along the ring road.
import { rnd, pick, TAU } from './util.js';
import { AIRPORT, getH, roads } from './terrain.js';
import { addBox, addCircle } from './collide.js';
import { frames, P as FP, obox, cyl, STYLE, SIGN, signUV, FLOOR, GF } from './facade.js';
import { gable } from './supers.js';

const WALLS = [[0.9, 0.86, 0.75], [0.74, 0.81, 0.88], [0.86, 0.72, 0.6], [0.78, 0.87, 0.74], [0.93, 0.93, 0.9], [0.68, 0.28, 0.22], [0.86, 0.8, 0.5], [0.55, 0.62, 0.7]];
const ROOFS = [[0.42, 0.18, 0.14], [0.22, 0.22, 0.25], [0.45, 0.3, 0.22], [0.3, 0.36, 0.32]];
const WHITE = [0.95, 0.95, 0.93], GLASS = [0.14, 0.2, 0.27], CONC = [0.56, 0.56, 0.55], DARK = [0.1, 0.1, 0.11];
const ao = (C, cx, cz, hx, hz, y, d = 1.6) => { for (const f of frames(cx, cz, hx, hz)) C.B.ao.quad(FP(f, -d * 0.4, y, d), FP(f, f.w + d * 0.4, y, d), FP(f, f.w, y, 0), FP(f, 0, y, 0), C.B.AOUV); };
function win(C, f, s0, y0, w, h, lit) { obox(C.flat, f, s0 - 0.1, s0 + w + 0.1, y0 - 0.1, y0 + h + 0.1, 0, 0.07, WHITE, 15); if (lit) obox(C.lit, f, s0, s0 + w, y0, y0 + h, 0.07, 0.09, null, 1); else obox(C.flat, f, s0, s0 + w, y0, y0 + h, 0.07, 0.09, GLASS, 1); obox(C.flat, f, s0 + w / 2 - 0.03, s0 + w / 2 + 0.03, y0, y0 + h, 0.09, 0.1, WHITE, 1); }

let houseN = 0;
function house(C, sx, z, s) {
  const hx = 5.5 + rnd() * 1.5, hz = 5 + rnd() * 2, cx = sx + s * 24, cz = z, yb = getH(cx, cz) + 0.02, two = rnd() < 0.45, y1 = yb + (two ? 5.8 : 3.2), wc = pick(WALLS, rnd), rc = pick(ROOFS, rnd), g = C.flat;
  g.box(cx, cz, hx, hz, yb - 0.8, y1, { col: wc, top: false }); gable(g, cx, cz, hx + 0.6, hz + 0.6, y1 - 0.12, 2.9, rc, false, wc);
  g.quad([cx - hx - 0.6, y1 - 0.12, cz - hz - 0.6], [cx + hx + 0.6, y1 - 0.12, cz - hz - 0.6], [cx + hx + 0.6, y1 - 0.12, cz + hz + 0.6], [cx - hx - 0.6, y1 - 0.12, cz + hz + 0.6], null, wc.map(v => v * 0.7));
  ao(C, cx, cz, hx, hz, yb + 0.03);
  const fr = frames(cx, cz, hx, hz), f = s > 0 ? fr[3] : fr[2], back = s > 0 ? fr[2] : fr[3], w = f.w;
  obox(g, f, w / 2 - 0.55, w / 2 + 0.55, yb, yb + 2.15, 0, 0.08, pick([[0.35, 0.2, 0.12], [0.6, 0.12, 0.1], [0.15, 0.3, 0.4], [0.9, 0.9, 0.88]], rnd), 11);
  for (let fl = 0; fl < (two ? 2 : 1); fl++) {
    const y = yb + 1 + fl * 2.7;
    win(C, f, w * 0.14, y, 1.5, 1.25, rnd() < 0.5); win(C, f, w * 0.86 - 1.5, y, 1.5, 1.25, rnd() < 0.5); if (fl) win(C, f, w / 2 - 0.6, y, 1.2, 1.25, rnd() < 0.4);
    win(C, back, w * 0.2, y, 1.4, 1.25, rnd() < 0.5); win(C, back, w * 0.8 - 1.4, y, 1.4, 1.25, rnd() < 0.5); win(C, fr[1], hx - 0.8, y, 1.6, 1.25, rnd() < 0.5);
  }
  obox(g, f, w / 2 - 2.6, w / 2 + 2.6, yb - 0.3, yb + 0.22, 0, 2.2, CONC, 15); obox(g, f, w / 2 - 2.8, w / 2 + 2.8, yb + 2.55, yb + 2.72, 0, 2.5, rc, 15);
  for (const o of [-2.4, 2.4]) obox(g, f, w / 2 + o - 0.08, w / 2 + o + 0.08, yb + 0.22, yb + 2.55, 2.0, 2.16, WHITE, 9 | 16);
  g.box(cx + hx * 0.45, cz - hz * 0.4, 0.45, 0.45, y1, y1 + 3.7, { col: [0.5, 0.26, 0.2] });
  // garage + driveway
  const gz = cz + hz + 2.9, gf = frames(cx, gz, 3.3, 2.9)[s > 0 ? 3 : 2];
  g.box(cx, gz, 3.3, 2.9, yb - 0.8, yb + 2.9, { col: wc, topCol: rc }); obox(g, gf, 0.5, 5.3, yb, yb + 2.3, 0, 0.06, WHITE, 11); for (let y = 0.45; y < 2.2; y += 0.45) obox(g, gf, 0.5, 5.3, yb + y, yb + y + 0.04, 0.06, 0.08, [0.7, 0.7, 0.68], 1);
  addBox(cx - hx, cz - hz, cx + hx, gz + 2.9, y1 + 2.5);
  const xa = s > 0 ? sx + 5 : cx + 3.3, xb = s > 0 ? cx - 3.3 : sx - 5;
  C.gq(C.pave, xa, gz - 2.5, xb, gz + 2.5, yb + 0.05); C.gq(C.pave, s > 0 ? sx + 5 : cx + hx + 2.2, cz - 0.6, s > 0 ? cx - hx - 2.2 : sx - 5, cz + 0.6, yb + 0.05);
  if (rnd() < 0.55) C.spawns.push({ type: pick(['sedan', 'suv', 'pickup', 'motorcycle', 'muscle', 'quad', 'sedan', 'van'], rnd), x: sx + s * 13, z: gz, yaw: s * Math.PI / 2 });
  if (++houseN % 4 === 2) C.spawns.push({ type: 'bicycle', x: sx + s * 8.6, z: gz + 1.9, yaw: s * Math.PI / 2 });   // a bike on every fourth driveway
  // garden
  const px = sx + s * 7.5, hedge = rnd() < 0.5;
  for (let t = -17; t <= 17; t += hedge ? 2.9 : 4) { const zz = cz + t; if (Math.abs(zz - cz) < 1.6 || Math.abs(zz - gz) < 3.6) continue; if (hedge) C.prop('bush', px, zz, rnd() * 6, 1.05, yb, true); else C.prop('fence', px, zz, Math.PI / 2, 1, yb); }
  C.prop('mailbox', sx + s * 6.3, cz - 1.6, s > 0 ? -Math.PI / 2 : Math.PI / 2, 1, yb);
  for (let n = 0; n < 3; n++) if (rnd() < 0.75) C.prop(rnd() < 0.55 ? 'tree_oak' : rnd() < 0.5 ? 'street_tree' : 'bush', cx + s * (hx + 5 + rnd() * 9), cz - 14 + rnd() * 28, rnd() * TAU, 0.6 + rnd() * 0.5, yb);
  if (rnd() < 0.5) C.prop('bush', cx - s * (hx + 1.2), cz + (rnd() < 0.5 ? -1 : 1) * (hz * 0.55), 0, 0.7, yb, true);
}

function suburb(C) {
  for (const sx of [-1250, -1000]) {
    const L = [], Rr = [];
    for (let z = 262; z <= 740; z += 40) {
      if (Math.abs(z - 500) < 34) continue;
      for (const s of [-1, 1]) house(C, sx, z, s);
    }
    for (let z = 250; z <= 750; z += 36) { const y = getH(sx, z); if (Math.abs(z - 500) > 12) { C.prop('streetlight', sx + 6.6, z, -Math.PI / 2, 0.9, y); C.prop('streetlight', sx - 6.6, z + 18, Math.PI / 2, 0.9, y); } }
    for (let z = 250; z <= 750; z += 50) { L.push(C.wp(sx - 7, z)); Rr.push(C.wp(sx + 7, z)); }
    for (let k = 1; k < L.length; k++) { C.wl(L[k - 1], L[k]); C.wl(Rr[k - 1], Rr[k]); } C.wl(L[5], Rr[5]);
    C.prop('stop_sign', sx + 6.2, 488, Math.PI, 1, getH(sx, 488)); C.prop('stop_sign', sx - 6.2, 512, 0, 1, getH(sx, 512));
  }
  // corner shop with a small car park
  const y = getH(-1125, 440);
  C.B.tower(-1125, 438, 13, 9, GF + FLOOR, STYLE.stucco, y - 0.2, { noTier: true });
  C.gq(C.ground2, -1146, 452, -1104, 474, y + 0.06, 24); C.parking(-1143, 455, -1107, 472, y + 0.1, 0.4, ['sedan', 'suv', 'pickup', 'motorcycle']);
  C.prop('bench', -1140, 449, 0, 1, y); C.prop('trash_can', -1110, 449, 0, 1, y); C.prop('newsstand', -1100, 440, -Math.PI / 2, 1, y); C.prop('bus_stop', -1125, 489, 0, 1, y);
  C.pickupSpots.push({ kind: 'pistol', x: -1250, z: 252 }, { kind: 'smg', x: -1000, z: 752 }, { kind: 'health', x: -1125, z: 450 }, { kind: 'armor', x: -1260, z: 520 });
}

// The airport is drawn at fixed coordinates (where it stands on the island). R moves the whole of it somewhere else (the Gnesta world has two).
const RAW = { addBox, addCircle, ao, cyl, frames, gable };
export function airport(C, R = AIRPORT) {
  const A = { x0: 1000, x1: 1860, z0: 520, z1: 900 }, ox = R.x0 - A.x0, oz = R.z0 - A.z0, AY = R.y, g = C.flat, yp = AY + 0.16, W = C.WHITE, Yl = C.YELLOW;
  const S = (f, i, n = 1) => (...a) => { for (let k = 0; k < n; k++) { a[i + 2 * k] += ox; a[i + 2 * k + 1] += oz; } return f(...a); }, mv = o => ({ ...o, x: o.x + ox, z: o.z + oz });
  const gq = S(C.gq.bind(C), 1, 2), helipad = S(C.helipad.bind(C), 0), parking = S(C.parking.bind(C), 0, 2), prop = S(C.prop.bind(C), 1), sbox = S(C.sign.box.bind(C.sign), 0), tower = S(C.B.tower.bind(C.B), 0), gbox = S(g.box.bind(g), 0);
  const path = (P, ...r) => C.path(P.map(([x, z]) => [x + ox, z + oz]), ...r), spots = (...a) => C.pickupSpots.push(...a.map(mv)), spawn = o => C.spawns.push(mv(o)), gquad = (...a) => g.quad(...a.map((p, i) => i < 4 ? [p[0] + ox, p[1], p[2] + oz] : p));
  const addBox = S(RAW.addBox, 0, 2), addCircle = S(RAW.addCircle, 0), ao = S(RAW.ao, 1), cyl = S(RAW.cyl, 1), frames = S(RAW.frames, 0), gable = S(RAW.gable, 1);
  gq(C.ground2, A.x0, A.z0, A.x1, A.z1, AY + 0.06, 24);
  // runway surface + markings
  gq(C.paint, 1040, 578, 1820, 622, AY + 0.1, 4, [0.115, 0.115, 0.125]);
  gq(C.paint, 1040, 578.6, 1820, 579.5, yp, 4, W); gq(C.paint, 1040, 620.5, 1820, 621.4, yp, 4, W);
  for (let x = 1120; x < 1750; x += 60) gq(C.paint, x, 599.55, x + 30, 600.45, yp, 4, W);
  for (const [x0, x1] of [[1046, 1076], [1784, 1814]]) for (let k = 0; k < 10; k++) { const z = 581.5 + k * 4 + (k > 4 ? 1 : 0); gq(C.paint, x0, z, x1, z + 1.8, yp, 4, W); }
  for (const x of [1180, 1240, 1300, 1560, 1620, 1680]) for (const z of [588, 608]) gq(C.paint, x, z, x + 22, z + 4, yp, 4, W);
  // taxi lines + stands
  const tl = (a, b, c, d) => gq(C.paint, a, b, c, d, yp, 4, Yl);
  tl(1060, 689.8, 1520, 690.2); tl(1074.8, 622, 1075.2, 690); tl(1499.8, 622, 1500.2, 690); tl(1299.8, 622, 1300.2, 690);
  for (let k = 0; k < 4; k++) { const x = 1090 + k * 52; tl(x - 0.2, 690, x + 0.2, 772); tl(x - 6, 771.8, x + 6, 772.2); spawn({ type: ['plane', 'bizjet', 'jet', 'airliner'][k], x, z: 760, yaw: Math.PI }); }
  spawn({ type: 'stunt', x: 1298, z: 760, yaw: Math.PI });
  spawn({ type: 'plane', x: 1075, z: 600, yaw: Math.PI / 2 });
  for (const [x, z] of [[1380, 760], [1440, 735]]) { helipad(x, z, yp, 8); spawn({ type: 'heli', x, z, yaw: Math.PI }); }
  // runway + taxi lights
  for (let x = 1040; x <= 1820; x += 60) for (const z of [576.6, 623.4]) { sbox(x, z, 0.22, 0.22, AY + 0.1, AY + 0.5, {}); C.B.recolorSign(x < 1050 ? SIGN.green : x > 1810 ? SIGN.red : SIGN.white, 5); }
  for (let x = 1070; x <= 1510; x += 40) { sbox(x, 692, 0.18, 0.18, AY + 0.1, AY + 0.4, {}); C.B.recolorSign(SIGN.blue, 5); }
  // hangars with open sliding doors
  for (let k = 0; k < 3; k++) {
    const cx = 1100 + k * 62, cz = 850, hx = 24, hz = 20, h = 12, col = [[0.6, 0.65, 0.7], [0.72, 0.7, 0.62], [0.58, 0.66, 0.6]][k], f = frames(cx, cz, hx, hz)[1];
    gbox(cx, cz, hx, hz, AY, AY + h, { col, top: false }); gable(g, cx, cz, hx + 0.5, hz + 0.5, AY + h, 4.5, col.map(v => v * 0.6), false, col); addBox(cx - hx, cz - hz, cx + hx, cz + hz, AY + h + 3); ao(C, cx, cz, hx, hz, AY + 0.09, 2.5);
    obox(g, f, 5, 43, AY + 0.1, AY + 9.5, 0, 0.05, [0.06, 0.07, 0.08], 1); obox(g, f, 4.3, 43.7, AY + 9.5, AY + 10.2, 0, 0.4, DARK, 15);
    for (const [a, b] of [[5, 15], [33, 43]]) { obox(g, f, a, b, AY + 0.1, AY + 9.5, 0.05, 0.3, col.map(v => v * 0.85), 11); for (let s = a + 1; s < b; s += 1.5) obox(g, f, s, s + 0.12, AY + 0.1, AY + 9.5, 0.3, 0.36, col.map(v => v * 0.6), 1); }
    obox(C.sign, f, 21, 27, AY + 10.6, AY + 12.6, 0.02, 0.1, null, 1, signUV([SIGN.orange, SIGN.cyan, SIGN.yellow][k]));
    for (const ff of [frames(cx, cz, hx, hz)[2], frames(cx, cz, hx, hz)[3]]) for (let s = 4; s + 4 < ff.w; s += 9) obox(C.lit, ff, s, s + 4, AY + 8, AY + 9.4, 0, 0.06, null, 1);
  }
  // control tower
  const tx = 1420, tz = 852;
  cyl(g, tx, tz, 3.4, 2.9, AY, AY + 27, 10, [0.82, 0.82, 0.8], false); cyl(g, tx, tz, 4.6, 6.2, AY + 27, AY + 28.2, 10, CONC, false); cyl(C.lit, tx, tz, 5.6, 6.4, AY + 28.2, AY + 31.4, 10, null, false); cyl(g, tx, tz, 7, 7, AY + 31.4, AY + 31.9, 10, [0.3, 0.3, 0.32]);
  for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; gbox(tx + Math.cos(a) * 6.05, tz + Math.sin(a) * 6.05, 0.12, 0.12, AY + 28.2, AY + 31.4, { col: DARK, top: false }); }
  prop('antenna', tx, tz, 0, 1, AY + 31.9); sbox(tx + 2, tz + 2, 0.3, 0.3, AY + 31.9, AY + 32.6, {}); C.B.recolorSign(SIGN.red, 5); addCircle(tx, tz, 3.6, AY + 32); ao(C, tx, tz, 3.4, 3.4, AY + 0.09, 3);
  // terminal
  const top = tower(1640, 864, 82, 14, GF + 3 * FLOOR, STYLE.glassBlue, AY - 0.15, { noTier: true });
  gbox(1640, 843, 74, 5, AY + 4.7, AY + 5.0, { col: [0.86, 0.87, 0.9] }); gquad([1566, AY + 4.7, 838], [1714, AY + 4.7, 838], [1714, AY + 4.7, 848], [1566, AY + 4.7, 848], null, [0.55, 0.56, 0.6]);
  for (let x = 1572; x <= 1708; x += 17) { gbox(x, 839.5, 0.2, 0.2, AY, AY + 4.7, { col: [0.3, 0.32, 0.36], top: false }); addCircle(x, 839.5, 0.25, AY + 4.7); }
  const tf = frames(1640, 864, 82, 14)[1]; obox(g, tf, 60, 104, top + 0.2, top + 4, -1.2, -0.9, DARK, 15 | 16); obox(C.sign, tf, 61, 103, top + 0.6, top + 3.6, -0.9, -0.8, null, 1, signUV(SIGN.cyan));
  gq(C.paint, 1556, 806, 1724, 836, AY + 0.1, 4, [0.15, 0.15, 0.16]); parking(1560, 807, 1720, 833, yp, 0.2, ['sedan', 'suv', 'van', 'sport', 'pickup', 'sedan']);
  for (let x = 1580; x <= 1700; x += 30) { prop('bench', x, 845, Math.PI, 1, AY + 0.06); prop('planter', x + 12, 836.8, 0, 1, AY + 0.06); prop('streetlight', x + 15, 820.5, 0, 1, AY + 0.06); }
  const wpA = path([[1570, 837], [1640, 837], [1710, 837]], 0.01, AY); C.wl(wpA[0], wpA[1]);
  // windsock + fence + access
  gbox(1060, 646, 0.1, 0.1, AY, AY + 7, { col: [0.9, 0.9, 0.9], top: false }); gquad([1060, AY + 6.2, 646], [1064, AY + 6.5, 646.6], [1064, AY + 7, 646.6], [1060, AY + 7.2, 646], null, [0.95, 0.45, 0.1]); gquad([1064, AY + 6.5, 646.6], [1060, AY + 6.2, 646], [1060, AY + 7.2, 646], [1064, AY + 7, 646.6], null, [0.95, 0.45, 0.1]);
  for (let x = A.x0 + 8; x < A.x1 - 6; x += 4) { if (Math.abs(x - 1400) > 14) prop('fence', x, A.z0 + 6, 0, 1, AY + 0.06); }
  for (let z = A.z0 + 8; z < A.z1 - 6; z += 4) if (z < 556 || z > 644) prop('fence', A.x0 + 6, z, Math.PI / 2, 1, AY + 0.06);
  spots({ kind: 'rifle', x: 1420, z: 838 }, { kind: 'rocket', x: 1800, z: 700 }, { kind: 'armor', x: 1640, z: 840 }, { kind: 'health', x: 1260, z: 800 });
}

export function buildTown(C) {
  suburb(C); airport(C);
  const ring = roads[0].S, T = ['sedan', 'suv', 'pickup', 'sport', 'muscle', 'van', 'motorcycle', 'quad'];
  ring.forEach((s, i) => {
    if (i % 9 === 0) C.spawns.push({ type: pick(T, rnd), x: s.x * 0.993, z: s.z * 0.993, yaw: Math.atan2(-s.z, s.x) + Math.PI / 2 });
    if (i % 41 === 5) C.pickupSpots.push({ kind: pick(['pistol', 'smg', 'shotgun', 'health', 'rifle'], rnd), x: s.x * 0.985, z: s.z * 0.985 });
  });
}
