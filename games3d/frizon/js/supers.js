// Super-blocks that break the street grid: park, canal, mall, terminal, hospital, civic plaza, arena, industry.
import { rnd, pick, TAU } from './util.js';
import { RIVER } from './terrain.js';
import { addBox, addCircle } from './collide.js';
import { frames, P as FP, obox, cyl, STYLE, SIGN, signUV, FLOOR, GF } from './facade.js';

const STONE = [0.72, 0.69, 0.62], CONC = [0.56, 0.56, 0.55], DARK = [0.1, 0.1, 0.11], WOOD = [0.42, 0.3, 0.2];
// gable roof on a box top. alongX: ridge runs along x
export function gable(g, cx, cz, hx, hz, y1, rise, col, alongX, endCol) {
  const y2 = y1 + rise, e = endCol || col;
  if (alongX) {
    g.quad([cx - hx, y1, cz + hz], [cx + hx, y1, cz + hz], [cx + hx, y2, cz], [cx - hx, y2, cz], null, col); g.quad([cx + hx, y1, cz - hz], [cx - hx, y1, cz - hz], [cx - hx, y2, cz], [cx + hx, y2, cz], null, col);
    g.tri([cx + hx, y1, cz + hz], [cx + hx, y1, cz - hz], [cx + hx, y2, cz], e); g.tri([cx - hx, y1, cz - hz], [cx - hx, y1, cz + hz], [cx - hx, y2, cz], e);
  } else {
    g.quad([cx + hx, y1, cz + hz], [cx + hx, y1, cz - hz], [cx, y2, cz - hz], [cx, y2, cz + hz], null, col); g.quad([cx - hx, y1, cz - hz], [cx - hx, y1, cz + hz], [cx, y2, cz + hz], [cx, y2, cz - hz], null, col);
    g.tri([cx - hx, y1, cz + hz], [cx + hx, y1, cz + hz], [cx, y2, cz + hz], e); g.tri([cx + hx, y1, cz - hz], [cx - hx, y1, cz - hz], [cx, y2, cz - hz], e);
  }
}
const aoBase = (C, cx, cz, hx, hz, y, d = 2) => { for (const f of frames(cx, cz, hx, hz)) C.B.ao.quad(FP(f, -d * 0.4, y, d), FP(f, f.w + d * 0.4, y, d), FP(f, f.w, y, 0), FP(f, 0, y, 0), C.B.AOUV); };
// plain solid box building (warehouses, kiosks) with collider + contact shadow
function shed(C, cx, cz, hx, hz, h, col, roofCol) { C.flat.box(cx, cz, hx, hz, C.SY - 0.1, C.SY + h, { col, topCol: roofCol || col.map(v => v * 0.7) }); addBox(cx - hx, cz - hz, cx + hx, cz + hz, C.SY + h); aoBase(C, cx, cz, hx, hz, C.SY + 0.02); }
const disc = (g, x, z, r, y, col, n = 18, sx = 1, sz = 1) => { for (let k = 0; k < n; k++) { const a0 = k / n * TAU, a1 = (k + 1) / n * TAU; g.tri([x, y, z], [x + Math.cos(a1) * r * sx, y, z + Math.sin(a1) * r * sz], [x + Math.cos(a0) * r * sx, y, z + Math.sin(a0) * r * sz], col); } };
function fountain(C, x, z, r = 5) {
  const y = C.SY; cyl(C.flat, x, z, r, r, y, y + 0.7, 16, STONE, false); cyl(C.flat, x, z, r - 0.5, r - 0.5, y + 0.7, y + 0.7, 16, STONE, false);
  for (let k = 0; k < 16; k++) { const a0 = k / 16 * TAU, a1 = (k + 1) / 16 * TAU, p = (a, rr) => [x + Math.cos(a) * rr, y + 0.7, z + Math.sin(a) * rr]; C.flat.quad(p(a1, r), p(a0, r), p(a0, r - 0.5), p(a1, r - 0.5), null, STONE); }
  disc(C.water, x, z, r - 0.5, y + 0.5, null, 16); cyl(C.flat, x, z, 0.5, 0.4, y, y + 2.4, 8, STONE); cyl(C.flat, x, z, 0.4, 1.7, y + 2.0, y + 2.5, 10, STONE, false); disc(C.water, x, z, 1.6, y + 2.45, null, 10);
  addCircle(x, z, r, y + 1.2);
}
const ring = (C, x0, z0, x1, z1, w, g, y, col) => { C.gq(g, x0, z0, x1, z0 + w, y, 4, col); C.gq(g, x0, z1 - w, x1, z1, y, 4, col); C.gq(g, x0, z0 + w, x0 + w, z1 - w, y, 4, col); C.gq(g, x1 - w, z0 + w, x1, z1 - w, y, 4, col); };
function fenceRect(C, x0, z0, x1, z1, gate = 7) {
  for (let x = x0 + 2; x < x1; x += 4) if (Math.abs(x - (x0 + x1) / 2) > gate) { C.prop('fence', x, z0, 0); C.prop('fence', x, z1, 0); }
  for (let z = z0 + 2; z < z1; z += 4) if (Math.abs(z - (z0 + z1) / 2) > gate) { C.prop('fence', x0, z, Math.PI / 2); C.prop('fence', x1, z, Math.PI / 2); }
}

const K = {
  park(C, x0, z0, x1, z1) {
    const SY = C.SY, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, G = [0.24, 0.44, 0.15];
    C.slab(x0, z0, x1, z1, 'none'); ring(C, x0 + 0.32, z0 + 0.32, x1 - 0.32, z1 - 0.32, 5, C.pave, SY);
    C.gq(C.grass, x0 + 5.3, z0 + 5.3, x1 - 5.3, z1 - 5.3, SY, 9, G);
    C.furnish(x0, z0, x1, z1, { bside: false, trees: 0.9 });
    for (let t = 7; t < x1 - x0 - 6; t += 3.6) if (Math.abs(t - (x1 - x0) / 2) > 5) { C.prop('bush', x0 + t, z0 + 6.3, rnd() * 6, 1.25, SY, true); C.prop('bush', x0 + t, z1 - 6.3, rnd() * 6, 1.25, SY, true); }
    for (let t = 7; t < z1 - z0 - 6; t += 3.6) if (Math.abs(t - (z1 - z0) / 2) > 5) { C.prop('bush', x0 + 6.3, z0 + t, rnd() * 6, 1.25, SY, true); C.prop('bush', x1 - 6.3, z0 + t, rnd() * 6, 1.25, SY, true); }
    const pond = { x: cx, z: cz - 70, rx: 30, rz: 22 }, gaz = { x: cx, z: cz + 78 }, pad = { x: x0 + 42, z: z1 - 42 };
    // paths
    const paths = [], P = pts => { paths.push(pts); return C.path(pts, 3.2); };
    const ns = P([[cx, z0 + 3], [cx, pond.z - pond.rz - 6]]), ns2 = P([[cx, pond.z + pond.rz + 6], [cx, cz], [cx, gaz.z - 9], [cx, z1 - 3]]), ew = P([[x0 + 3, cz], [cx - 14, cz], [cx + 14, cz], [x1 - 3, cz]]);
    const loop = []; for (let k = 0; k < 14; k++) { const a = k / 14 * TAU; loop.push([pond.x + Math.cos(a) * (pond.rx + 6), pond.z + Math.sin(a) * (pond.rz + 6)]); }
    paths.push([...loop, loop[0]]); const lp = C.path(loop, 3, SY + 0.03, true);
    C.wl(ns[1], lp[10]); C.wl(ns[1], lp[11]); C.wl(ns2[0], lp[3]); C.wl(ns2[0], lp[4]); C.wl(ns2[1], ew[1]); C.wl(ns2[1], ew[2]);
    const d1 = P([[x0 + 8, z1 - 8], [pad.x + 14, pad.z - 10], [cx - 10, cz + 12]]), d2 = P([[x1 - 8, z1 - 8], [cx + 30, cz + 50], [cx + 10, cz + 12]]); C.wl(d1[2], ns2[1]); C.wl(d2[2], ns2[1]);
    C.gq(C.pave, cx - 13, cz - 13, cx + 13, cz + 13, SY + 0.03); fountain(C, cx, cz, 5.5);
    C.spawns.push({ type: 'bicycle', x: cx + 2.5, z: cz + 30, yaw: 0.15 }, { type: 'bicycle', x: cx - 34, z: cz - 2.5, yaw: Math.PI / 2 });
    // pond with stone rim
    disc(C.water, pond.x, pond.z, 1, SY + 0.05, null, 28, pond.rx, pond.rz);
    for (let k = 0; k < 28; k++) { const a0 = k / 28 * TAU, a1 = (k + 1) / 28 * TAU, p = (a, e, y) => [pond.x + Math.cos(a) * (pond.rx + e), y, pond.z + Math.sin(a) * (pond.rz + e)]; C.flat.quad(p(a1, 1, SY + 0.3), p(a0, 1, SY + 0.3), p(a0, 0, SY + 0.3), p(a1, 0, SY + 0.3), null, STONE); C.flat.quad(p(a1, 1, SY), p(a0, 1, SY), p(a0, 1, SY + 0.3), p(a1, 1, SY + 0.3), null, STONE); }
    for (const [dx, dz] of [[-12, 0], [0, 0], [12, 0], [-6, -9], [6, -9], [-6, 9], [6, 9]]) addCircle(pond.x + dx * 1.5, pond.z + dz * 1.2, 11, SY + 0.9);
    // gazebo
    cyl(C.flat, gaz.x, gaz.z, 6, 6, SY, SY + 0.45, 8, STONE);
    for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * TAU; cyl(C.flat, gaz.x + Math.cos(a) * 5.4, gaz.z + Math.sin(a) * 5.4, 0.16, 0.16, SY + 0.45, SY + 3.6, 6, [0.9, 0.9, 0.86], false); }
    cyl(C.flat, gaz.x, gaz.z, 6.6, 0.3, SY + 3.6, SY + 6.2, 8, [0.45, 0.2, 0.16]); disc(C.flat, gaz.x, gaz.z, 6.6, SY + 3.6, [0.3, 0.14, 0.1], 8);
    C.pickupSpots.push({ kind: 'smg', x: gaz.x + 9, z: gaz.z }, { kind: 'health', x: cx + 9, z: cz + 9 });
    // helipad lawn
    C.gq(C.flat, pad.x - 9, pad.z - 9, pad.x + 9, pad.z + 9, SY + 0.03, 4, CONC); C.helipad(pad.x, pad.z, SY + 0.07, 7); C.spawns.push({ type: 'heli', x: pad.x, z: pad.z, yaw: 0 }, { type: 'motorcycle', x: cx + 4, z: z0 + 9, yaw: 0 });
    // trees, benches, lamps
    const near = (x, z) => { for (const pts of paths) for (let k = 0; k < pts.length - 1; k++) { const a = pts[k], b = pts[k + 1], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); if (Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < 3.4) return true; } return false; };
    for (let n = 0; n < 190; n++) {
      const x = x0 + 9 + rnd() * (x1 - x0 - 18), z = z0 + 9 + rnd() * (z1 - z0 - 18);
      if (near(x, z) || ((x - pond.x) / (pond.rx + 4)) ** 2 + ((z - pond.z) / (pond.rz + 4)) ** 2 < 1 || Math.hypot(x - cx, z - cz) < 16 || Math.hypot(x - gaz.x, z - gaz.z) < 9 || Math.hypot(x - pad.x, z - pad.z) < 16) continue;
      const r = rnd(); C.prop(r < 0.55 ? 'tree_oak' : r < 0.75 ? 'street_tree' : r < 0.85 ? 'tree_pine' : 'bush', x, z, rnd() * TAU, 0.75 + rnd() * 0.5, SY, r >= 0.85);
    }
    for (let z = z0 + 22; z < z1 - 12; z += 26) if (Math.abs(z - pond.z) > pond.rz + 8 && Math.abs(z - cz) > 16 && Math.abs(z - gaz.z) > 10) { C.prop('bench', cx + 2.7, z, -Math.PI / 2); C.prop('streetlight', cx - 2.6, z + 9, Math.PI / 2, 0.8); C.prop('trash_can', cx + 2.6, z + 3, 0); }
    for (let x = x0 + 20; x < x1 - 12; x += 28) if (Math.abs(x - cx) > 16) { C.prop('bench', x, cz + 2.7, Math.PI); C.prop('streetlight', x + 9, cz - 2.6, 0, 0.8); }
    for (let k = 0; k < 14; k += 2) { const a = k / 14 * TAU; C.prop('bench', pond.x + Math.cos(a) * (pond.rx + 8.6), pond.z + Math.sin(a) * (pond.rz + 8.6), Math.atan2(-Math.cos(a), -Math.sin(a))); }
  },

  river(C, x0, z0, x1, z1) {
    const R = RIVER, SY = C.SY;
    C.slab(x0, z0, x1, R.z0); C.slab(x0, R.z1, x1, z1);
    C.furnish(x0, z0, x1, z1, { bside: false, skip: [2, 3], trees: 0 });
    for (let x = x0 + 8; x < x1 - 4; x += 13) { C.prop('street_tree', x, z0 + 8, rnd() * 6, 1); C.prop('street_tree', x, z1 - 8, rnd() * 6, 1); }
    for (let x = x0 + 15; x < x1 - 8; x += 26) { C.prop('bench', x, R.z0 - 3.2, 0); C.prop('bench', x, R.z1 + 3.2, Math.PI); C.prop('streetlight', x + 13, R.z0 - 1.6, 0, 0.8); C.prop('streetlight', x + 13, R.z1 + 1.6, Math.PI, 0.8); if (rnd() < 0.5) C.prop('planter', x + 6, R.z0 - 9, 0); if (rnd() < 0.4) C.prop('trash_can', x + 4, R.z1 + 3.4, 0); }
    C.path([[x0 + 3, R.z0 - 6], [(x0 + x1) / 2, R.z0 - 6], [x1 - 3, R.z0 - 6]], 0.01); C.path([[x0 + 3, R.z1 + 6], [(x0 + x1) / 2, R.z1 + 6], [x1 - 3, R.z1 + 6]], 0.01);
    if (C.riverDone) return; C.riverDone = true;
    // land strips of the causeways + border quays
    C.slab(-513, R.z0, R.x0, R.z1); C.slab(R.x1, R.z0, 513, R.z1);
    for (const [g0, g1] of R.gaps) { const X = (g0 + g1) / 2; if (X - 7 - g0 > 0.3) { C.slab(g0, R.z0, X - 7, R.z1); C.slab(X + 7, R.z0, g1, R.z1); } }
    let xa = R.x0; const QUAY = null;
    for (const gp of [...R.gaps, [R.x1, R.x1]]) {
      const xb = gp[0];
      C.wall(C.pave, xa, R.z0, xb, R.z0, -4.5, SY, QUAY); C.wall(C.pave, xb, R.z1, xa, R.z1, -4.5, SY, QUAY); C.wall(C.pave, xa, R.z1, xa, R.z0, -4.5, SY, QUAY); C.wall(C.pave, xb, R.z0, xb, R.z1, -4.5, SY, QUAY);
      C.gq(C.flat, xa, R.z0, xb, R.z1, -4.4, 4, [0.12, 0.2, 0.2]);
      for (const zc of [748, 760, 772]) { C.wall(C.flat, xa + 0.06, zc + 4.5, xa + 0.06, zc - 4.5, -4.5, 3.2, DARK); C.wall(C.flat, xb - 0.06, zc - 4.5, xb - 0.06, zc + 4.5, -4.5, 3.2, DARK); }
      for (let x = xa + 2; x < xb; x += 4) { C.prop('fence', x, R.z0 - 0.45, 0); if (!R.slips.some(s => Math.abs(x - s) < 8)) C.prop('fence', x, R.z1 + 0.45, 0); }
      for (const sx of R.slips) if (sx > xa && sx < xb) {
        const a = sx - 6, b = sx + 6, yt = SY - 0.02;
        C.pave.quad([a, yt, R.z1], [b, yt, R.z1], [b, -3, 768], [a, -3, 768], [0, 0, 3, 5]);
        C.pave.quad([b, -4.5, R.z1], [b, -4.5, 768], [b, -3, 768], [b, yt, R.z1], [0, 0, 4, 3]); C.pave.quad([a, -4.5, 768], [a, -4.5, R.z1], [a, yt, R.z1], [a, -3, 768], [0, 0, 4, 3]);
      }
      for (let n = 0; n < 2; n++) {   // moored boats
        const bx = xa + 30 + rnd() * (xb - xa - 60), bz = n ? R.z0 + 4.5 : R.z1 - 4.5, col = pick([[0.9, 0.9, 0.88], [0.15, 0.3, 0.5], [0.6, 0.15, 0.12], [0.85, 0.75, 0.3]], rnd);
        if (n) { const sl = R.slips.find(s => s > xa && s < xb), t = ['motorboat', 'speedboat', 'jetski', 'motorboat'][R.slips.indexOf(sl)]; if (sl !== undefined) C.spawns.push({ type: t, x: sl + { motorboat: 9.4, speedboat: 9.9, jetski: 8 }[t], z: 773.5, yaw: Math.PI / 2 }); continue; }   // the north-side boat is a real one, moored by the slip
        if (R.slips.some(s => Math.abs(bx - s) < 14)) continue;
        C.flat.box(bx, bz, 4.2, 1.5, -0.5, 0.75, { col, topCol: WOOD }); C.flat.box(bx - 1, bz, 1.6, 1.1, 0.75, 2.2, { col: [0.92, 0.92, 0.9], topCol: col }); C.lit.box(bx - 1, bz, 1.62, 0.8, 1.3, 1.9, { top: false });
      }
      xa = gp[1];
    }
  },

  mall(C, x0, z0, x1, z1) {
    const SY = C.SY, cx = (x0 + x1) / 2;
    C.slab(x0, z0, x1, z1); C.furnish(x0, z0, x1, z1, { bside: false });
    C.B.tower(cx, z0 + 56, 84, 44, GF + 2 * FLOOR, STYLE.concrete, C.Y, { noTier: true });
    const top = C.B.tower(cx, z0 + 104, 18, 6, GF + 3 * FLOOR, STYLE.glassBlue, C.Y, { noTier: true, clear: true });
    const f = frames(cx, z0 + 104, 18, 6)[0]; let s = 2; for (const k of [SIGN.red, SIGN.yellow, SIGN.cyan, SIGN.magenta, SIGN.green, SIGN.orange, SIGN.white, SIGN.blue]) { obox(C.sign, f, s, s + 3.2, top - 4.2, top - 1.2, 0.4, 0.5, null, 1, signUV(k)); s += 4; }
    obox(C.flat, f, 1.5, 34.5, top - 4.5, top - 0.9, 0, 0.4, DARK, 15);
    C.gq(C.flat, x0 + 8, z0 + 116, x1 - 8, z1 - 8, SY + 0.02, 4, [0.2, 0.2, 0.21]);
    C.parking(x0 + 11, z0 + 117, x1 - 11, z1 - 9, SY + 0.05, 0.16);
    for (let x = x0 + 24; x < x1 - 20; x += 36) for (const z of [z0 + 125.6, z0 + 151.6, z0 + 177.6]) if (z < z1 - 9) C.prop('streetlight', x + 0.1, z, 0, 0.9);
    C.pickupSpots.push({ kind: 'armor', x: cx - 30, z: z0 + 108 }, { kind: 'pistol', x: cx + 30, z: z0 + 108 }, { kind: 'shotgun', x: x1 - 12, z: z1 - 12 });
  },

  terminal(C, x0, z0, x1, z1) {
    const SY = C.SY, cx = (x0 + x1) / 2;
    C.slab(x0, z0, x1, z1); C.furnish(x0, z0, x1, z1, { bside: false, skip: [1] });
    const top = C.B.tower(cx - 8, z0 + 30, 72, 19, GF + 2 * FLOOR, STYLE.stone, C.Y, { noTier: true, clear: true });
    gable(C.flat, cx - 8, z0 + 30, 71, 18, top + 0.4, 7, [0.3, 0.42, 0.46], true, STONE);
    const tt = C.B.tower(x1 - 16, z0 + 30, 6, 6, GF + 8 * FLOOR, STYLE.stone, C.Y, { noTier: true, clear: true });
    gable(C.flat, x1 - 16, z0 + 30, 6.4, 6.4, tt + 0.2, 5, [0.25, 0.4, 0.36], true); for (const f of frames(x1 - 16, z0 + 30, 6, 6)) { obox(C.sign, f, 3.5, 8.5, tt - 6.5, tt - 1.5, 0.3, 0.4, null, 1, signUV(SIGN.white)); obox(C.flat, f, 5.8, 6.2, tt - 4, tt - 2, 0.4, 0.46, DARK, 1); obox(C.flat, f, 5.8, 7.6, tt - 4.2, tt - 3.8, 0.4, 0.46, DARK, 1); }
    C.gq(C.flat, x0 + 8, z0 + 56, x1 - 8, z1 - 3, SY + 0.02, 4, [0.2, 0.2, 0.21]);
    for (let k = 0; k < 7; k++) {
      const x = x0 + 22 + k * 25;
      C.flat.box(x, z0 + 62, 9, 3.2, SY + 3.6, SY + 3.9, { col: [0.82, 0.83, 0.85] }); C.flat.quad([x - 9, SY + 3.6, z0 + 58.8], [x + 9, SY + 3.6, z0 + 58.8], [x + 9, SY + 3.6, z0 + 65.2], [x - 9, SY + 3.6, z0 + 65.2], null, [0.5, 0.5, 0.52]);
      for (const dx of [-7, 7]) { C.flat.box(x + dx, z0 + 62, 0.15, 0.15, SY, SY + 3.6, { col: DARK, top: false }); addCircle(x + dx, z0 + 62, 0.2, SY + 3.6); }
      C.prop('bench', x, z0 + 61, 0); obox(C.sign, frames(x, z0 + 62, 9, 3.2)[0], 7.5, 10.5, SY + 3.1, SY + 3.6, 0.02, 0.06, null, 1, signUV(SIGN.yellow));
      C.gq(C.paint, x - 12.5, z0 + 67, x - 12.3, z1 - 4, SY + 0.05, 4, C.YELLOW);
      if (rnd() < 0.6) C.spawns.push({ type: k % 3 === 0 ? 'van' : pick(['sedan', 'van', 'suv'], rnd), x: x, z: z0 + 73, yaw: Math.PI / 2 });
    }
    C.pickupSpots.push({ kind: 'health', x: cx - 40, z: z0 + 54 }, { kind: 'smg', x: cx + 40, z: z0 + 54 });
  },

  hospital(C, x0, z0, x1, z1) {
    const SY = C.SY, mx = x0 + 78, W = [0.9, 0.9, 0.88];
    C.slab(x0, z0, x1, z1); C.furnish(x0, z0, x1, z1, { bside: false });
    const top = C.B.tower(mx, z0 + 32, 52, 20, GF + 8 * FLOOR, STYLE.concrete, C.Y, { noTier: true, plain: true, clear: true });
    C.B.tower(x1 - 36, z0 + 40, 24, 26, GF + 4 * FLOOR, STYLE.concrete, C.Y, { noTier: true, plain: true });
    C.helipad(mx, z0 + 32, top + 0.06, 7);
    for (const f of [frames(mx, z0 + 32, 52, 20)[0], frames(mx, z0 + 32, 52, 20)[1]]) { const s = f.w / 2; obox(C.flat, f, s - 4.6, s + 4.6, top - 10.6, top - 1.4, 0, 0.25, W, 15); obox(C.sign, f, s - 1.2, s + 1.2, top - 10, top - 2, 0.25, 0.4, null, 9, signUV(SIGN.red)); obox(C.sign, f, s - 4, s + 4, top - 7.2, top - 4.8, 0.25, 0.4, null, 9, signUV(SIGN.red)); }
    C.flat.box(mx, z0 + 58, 9, 6, SY + 3.8, SY + 4.2, { col: W }); C.flat.quad([mx - 9, SY + 3.8, z0 + 52], [mx + 9, SY + 3.8, z0 + 52], [mx + 9, SY + 3.8, z0 + 64], [mx - 9, SY + 3.8, z0 + 64], null, [0.6, 0.6, 0.6]);
    for (const dx of [-8, 8]) { C.flat.box(mx + dx, z0 + 63, 0.25, 0.25, SY, SY + 3.8, { col: [0.75, 0.2, 0.18], top: false }); addCircle(mx + dx, z0 + 63, 0.3, SY + 3.8); }
    obox(C.sign, frames(mx, z0 + 58, 9, 6)[0], 3, 15, SY + 4.2, SY + 5.4, -0.3, -0.2, null, 1, signUV(SIGN.red));
    C.gq(C.flat, x0 + 8, z0 + 66, x0 + 150, z1 - 6, SY + 0.02, 4, [0.2, 0.2, 0.21]); C.parking(x0 + 10, z0 + 66.5, x0 + 62, z1 - 8, SY + 0.05, 0.3);
    C.spawns.push({ type: 'van', x: mx - 4, z: z0 + 70, yaw: Math.PI / 2 }, { type: 'van', x: mx + 12, z: z0 + 70, yaw: Math.PI / 2 });
    C.pickupSpots.push({ kind: 'health', x: mx + 14, z: z0 + 56 }, { kind: 'health', x: x1 - 36, z: z0 + 72 }, { kind: 'pistol', x: x0 + 8, z: z1 - 6 });
    C.SPOTS.hospital = { x: mx, z: z0 + 80 };
    for (let n = 0; n < 8; n++) C.prop(n % 2 ? 'tree_oak' : 'bush', x0 + 12 + rnd() * 10, z0 + 10 + n * 6, rnd() * 6, 0.8, SY, n % 2 === 0);
  },

  civic(C, x0, z0, x1, z1) {
    const SY = C.SY, cx = (x0 + x1) / 2, hx = x0 + 48, px = x1 - 44;
    C.slab(x0, z0, x1, z1); C.furnish(x0, z0, x1, z1, { bside: false });
    // city hall with portico and dome
    const top = C.B.tower(hx, z0 + 34, 36, 22, GF + 4 * FLOOR, STYLE.stone, C.Y, { noTier: true, plain: true, clear: true });
    for (let k = 0; k < 6; k++) { const x = hx - 15 + k * 6; cyl(C.flat, x, z0 + 60, 0.75, 0.65, SY + 0.9, SY + 11, 10, STONE, false); addCircle(x, z0 + 60, 0.8, SY + 11); }
    C.flat.box(hx, z0 + 58.5, 18, 3.2, SY + 11, SY + 12.6, { col: STONE }); C.flat.quad([hx - 18, SY + 11, z0 + 55.3], [hx + 18, SY + 11, z0 + 55.3], [hx + 18, SY + 11, z0 + 61.7], [hx - 18, SY + 11, z0 + 61.7], null, [0.5, 0.48, 0.44]);
    gable(C.flat, hx, z0 + 58.5, 18, 3.2, SY + 12.6, 4.2, [0.5, 0.48, 0.44], true, STONE);
    for (let st = 0; st < 3; st++) C.flat.box(hx, z0 + 59 + st * 0.6, 19 + st, 3.6 + st * 0.6, SY - 0.1, SY + 0.9 - st * 0.3, { col: STONE });
    cyl(C.flat, hx, z0 + 34, 9, 9, top, top + 5, 16, STONE); cyl(C.flat, hx, z0 + 34, 8.6, 5.5, top + 5, top + 9, 16, [0.3, 0.5, 0.44], false); cyl(C.flat, hx, z0 + 34, 5.5, 1.2, top + 9, top + 12, 16, [0.3, 0.5, 0.44]); cyl(C.flat, hx, z0 + 34, 0.25, 0.1, top + 12, top + 18, 6, [0.8, 0.7, 0.3]);
    // police station with roof helipad
    const pt = C.B.tower(px, z0 + 32, 34, 20, GF + 3 * FLOOR, STYLE.concrete, C.Y, { noTier: true, plain: true, clear: true });
    C.helipad(px - 12, z0 + 32, pt + 0.06, 7); C.spawns.push({ type: 'heli', x: px - 12, z: z0 + 32, yaw: Math.PI / 2, police: true, roof: true });
    C.prop('antenna', px + 24, z0 + 22, 0, 1.2, pt); C.prop('ac_unit', px + 22, z0 + 40, 0, 1, pt);
    const pf = frames(px, z0 + 32, 34, 20)[0]; obox(C.flat, pf, 22, 46, SY + GF - 0.3, SY + GF + 1.9, 0, 0.35, DARK, 15); obox(C.sign, pf, 22.5, 45.5, SY + GF, SY + GF + 1.6, 0.35, 0.45, null, 1, signUV(SIGN.blue));
    for (let k = 0; k < 5; k++) C.spawns.push({ type: 'police', x: px - 20 + k * 9, z: z0 + 60, yaw: 0 });
    for (let k = 0; k <= 5; k++) C.gq(C.paint, px - 24.5 + k * 9 - 0.06, z0 + 56.5, px - 24.5 + k * 9 + 0.06, z0 + 63.5, SY + 0.05, 4, C.WHITE);
    C.pickupSpots.push({ kind: 'armor', x: px - 30, z: z0 + 70 }, { kind: 'shotgun', x: px + 30, z: z0 + 70 });
    C.SPOTS.police = { x: px, z: z0 + 68 };
    // monument square
    const mz = z0 + 42;
    for (let st = 0; st < 3; st++) C.flat.box(cx, mz, 5 - st * 1.2, 5 - st * 1.2, SY + st * 0.5 - 0.1, SY + (st + 1) * 0.5, { col: STONE });
    C.flat.box(cx, mz, 1.1, 1.1, SY + 1.5, SY + 4, { col: [0.3, 0.3, 0.32] }); cyl(C.flat, cx, mz, 0.9, 0.2, SY + 4, SY + 17, 4, [0.78, 0.76, 0.7]); addCircle(cx, mz, 5, SY + 3);
    const lp = C.path([[cx - 9, mz - 9], [cx + 9, mz - 9], [cx + 9, mz + 9], [cx - 9, mz + 9]], 0.01, SY, true), dn = C.path([[cx, mz + 12], [cx, z1 - 3]], 0.01, SY); C.wl(lp[2], dn[0]); C.wl(lp[3], dn[0]);
    for (const [dx, dz, yw] of [[-9, 0, Math.PI / 2], [9, 0, -Math.PI / 2], [0, -9, 0]]) C.prop('bench', cx + dx, mz + dz, yw);
    for (const [dx, dz] of [[-8, -8], [8, -8], [-8, 8], [8, 8]]) C.prop('planter', cx + dx, mz + dz);
    for (let k = 0; k < 3; k++) { const x = cx - 5 + k * 5, z = z0 + 72; C.flat.box(x, z, 0.08, 0.08, SY, SY + 9, { col: [0.85, 0.85, 0.85], top: false }); const col = [[0.1, 0.35, 0.65], [0.9, 0.78, 0.15], [0.1, 0.35, 0.65]][k]; C.flat.quad([x, SY + 7.2, z], [x + 2.6, SY + 7.2, z], [x + 2.6, SY + 8.9, z], [x, SY + 8.9, z], null, col); C.flat.quad([x + 2.6, SY + 7.2, z], [x, SY + 7.2, z], [x, SY + 8.9, z], [x + 2.6, SY + 8.9, z], null, col); addCircle(x, z, 0.15, SY + 9); }
  },

  stadium(C, x0, z0, x1, z1) {
    const SY = C.SY, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, n = 32, Ri = 52, Ro = 84, yt = SY + 23, g = C.flat;
    C.slab(x0, z0, x1, z1); C.furnish(x0, z0, x1, z1, { bside: false });
    const p = (k, r, y) => { const a = k / n * TAU; return [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]; };
    const TEAM = [[0.75, 0.12, 0.12], [0.92, 0.92, 0.9], [0.14, 0.3, 0.62], [0.92, 0.92, 0.9]];
    for (let k = 0; k < n; k++) {
      const gate = k === 0 || k === n / 2 || k === n - 1 || k === n / 2 - 1;
      if (gate) {   // tunnel: only the upper part exists
        g.quad(p(k + 1, Ro, SY + 5.5), p(k, Ro, SY + 5.5), p(k, Ro, yt), p(k + 1, Ro, yt), null, CONC); g.quad(p(k, Ri + 9, SY + 5.5), p(k + 1, Ri + 9, SY + 5.5), p(k + 1, Ro - 1, yt - 1), p(k, Ro - 1, yt - 1), null, TEAM[k % 4]);
        g.quad(p(k, Ro, SY + 5.5), p(k + 1, Ro, SY + 5.5), p(k + 1, Ri + 9, SY + 5.5), p(k, Ri + 9, SY + 5.5), null, DARK); g.quad(p(k, Ri + 9, SY + 5.5), p(k + 1, Ri + 9, SY + 5.5), p(k + 1, Ri + 9, SY + 5.5 + 0.01), p(k, Ri + 9, SY + 5.5 + 0.01), null, CONC);
      } else {
        g.quad(p(k + 1, Ro, SY), p(k, Ro, SY), p(k, Ro, yt), p(k + 1, Ro, yt), null, k % 2 ? CONC : [0.5, 0.5, 0.5]);
        for (let b = 0; b < 4; b++) { const r0 = Ri + b * 7.75, r1 = r0 + 7.75, y0 = SY + 1.6 + b * 5.1, y1 = y0 + 5.1; g.quad(p(k, r0, y0), p(k + 1, r0, y0), p(k + 1, r1, y1), p(k, r1, y1), null, TEAM[(k + b) % 4].map(v => v * (0.8 + (b % 2) * 0.2))); }
        g.quad(p(k, Ri, SY), p(k + 1, Ri, SY), p(k + 1, Ri, SY + 1.6), p(k, Ri, SY + 1.6), null, [0.2, 0.3, 0.6]);
        for (const [r, rr] of [[59, 8], [72, 8.5], [80, 6]]) addCircle(cx + Math.cos((k + 0.5) / n * TAU) * r, cz + Math.sin((k + 0.5) / n * TAU) * r, rr, yt);
      }
      g.quad(p(k + 1, Ro, yt), p(k, Ro, yt), p(k, Ro - 1, yt), p(k + 1, Ro - 1, yt), null, CONC); g.quad(p(k, Ro - 1, yt - 1), p(k + 1, Ro - 1, yt - 1), p(k + 1, Ro - 1, yt), p(k, Ro - 1, yt), null, CONC);
      if (k % 4 === 2) obox(C.sign, { ox: p(k, Ro + 0.2, 0)[0], oz: p(k, Ro + 0.2, 0)[2], tx: (p(k + 1, Ro, 0)[0] - p(k, Ro, 0)[0]) / 16.5, tz: (p(k + 1, Ro, 0)[2] - p(k, Ro, 0)[2]) / 16.5, nx: Math.cos((k + 0.5) / n * TAU), nz: Math.sin((k + 0.5) / n * TAU), w: 16 }, 3, 13, SY + 12, SY + 16, 0, 0.3, null, 1, signUV(k * 3 % 8));
    }
    for (const k of [1, n / 2 - 1, n / 2 + 1, n - 1]) { const a = p(k, Ri + 9, SY), b = p(k, Ro, SY), c = p(k, Ro, SY + 5.5), d = p(k, Ri + 9, SY + 5.5); g.quad(a, b, c, d, null, CONC); g.quad(b, a, d, c, null, CONC); }
    // pitch
    C.gq(C.grass, cx - 61, cz - 61, cx + 61, cz + 61, SY + 0.04, 9, [0.2, 0.5, 0.16]);
    const L = (a, b, c, d) => C.gq(C.paint, a, b, c, d, SY + 0.09, 4, C.WHITE), w = 0.3;
    L(cx - 45, cz - 30, cx + 45, cz - 30 + w); L(cx - 45, cz + 30 - w, cx + 45, cz + 30); L(cx - 45, cz - 30, cx - 45 + w, cz + 30); L(cx + 45 - w, cz - 30, cx + 45, cz + 30); L(cx - w / 2, cz - 30, cx + w / 2, cz + 30);
    for (const s of [-1, 1]) { L(cx + s * 45 - (s > 0 ? 14 : 0), cz - 16, cx + s * 45 + (s > 0 ? 0 : 14), cz - 16 + w); L(cx + s * 45 - (s > 0 ? 14 : 0), cz + 16 - w, cx + s * 45 + (s > 0 ? 0 : 14), cz + 16); L(cx + s * 31 - w / 2, cz - 16, cx + s * 31 + w / 2, cz + 16); C.flat.box(cx + s * 46, cz, 0.12, 3.7, SY + 2.3, SY + 2.5, { col: [0.95, 0.95, 0.95] }); for (const dz of [-3.7, 3.7]) C.flat.box(cx + s * 46, cz + dz, 0.12, 0.12, SY, SY + 2.5, { col: [0.95, 0.95, 0.95] }); }
    for (let k = 0; k < 24; k++) { const a0 = k / 24 * TAU, a1 = (k + 1) / 24 * TAU, q = (a, r) => [cx + Math.cos(a) * r, SY + 0.09, cz + Math.sin(a) * r]; C.paint.quad(q(a1, 9), q(a0, 9), q(a0, 9 - w), q(a1, 9 - w), null, C.WHITE); }
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const x = cx + sx * 64, z = cz + sz * 64; C.flat.box(x, z, 0.7, 0.7, SY, SY + 40, { col: CONC }); C.flat.box(x - sx * 0.6, z - sz * 0.6, 3.6, 3.6, SY + 40, SY + 44, { col: DARK }); C.sign.box(x - sx * 1.5, z - sz * 1.5, 3, 3, SY + 40.4, SY + 43.6, { top: false }); C.B.recolorSign(SIGN.white, 4); addCircle(x, z, 0.9, SY + 44); }
    C.pickupSpots.push({ kind: 'health', x: cx, z: cz }, { kind: 'rifle', x: cx + 40, z: cz + 25 }); C.spawns.push({ type: 'quad', x: cx - 20, z: cz + 10, yaw: 1 }, { type: 'motorcycle', x: cx + 76, z: cz + 4, yaw: 0 });
    C.path([[cx + 92, cz], [cx + 60, cz], [cx + 20, cz], [cx - 20, cz], [cx - 60, cz], [cx - 92, cz]], 0.01, SY);
  },

  industry(C, x0, z0, x1, z1) {
    const SY = C.SY, YARD = [0.36, 0.36, 0.35];
    C.slab(x0, z0, x1, z1, 'none'); ring(C, x0 + 0.32, z0 + 0.32, x1 - 0.32, z1 - 0.32, 5, C.pave, SY); C.gq(C.flat, x0 + 5.3, z0 + 5.3, x1 - 5.3, z1 - 5.3, SY, 4, YARD);
    C.furnish(x0, z0, x1, z1, { bside: false, trees: 0.2 }); fenceRect(C, x0 + 6, z0 + 6, x1 - 6, z1 - 6, 8);
    const WH = [[x0 + 54, z0 + 44, 40, 28, 11, [0.45, 0.52, 0.58]], [x1 - 50, z0 + 42, 34, 26, 13, [0.62, 0.5, 0.36]], [x0 + 62, z1 - 46, 46, 26, 10, [0.5, 0.56, 0.5]]];
    WH.forEach(([cx, cz, hx, hz, h, col], n) => {
      shed(C, cx, cz, hx, hz, h, col); gable(C.flat, cx, cz, hx + 0.6, hz + 0.6, SY + h, 4.5, col.map(v => v * 0.62), true, col);
      const f = frames(cx, cz, hx, hz)[n === 2 ? 1 : 0];
      for (let s = 6; s + 7 < f.w; s += 13) { obox(C.flat, f, s, s + 7, SY, SY + 5.4, 0, 0.12, [0.2, 0.21, 0.22], 1 | 2 | 8); for (let y = 0.6; y < 5.2; y += 0.6) obox(C.flat, f, s, s + 7, SY + y, SY + y + 0.06, 0.12, 0.16, [0.32, 0.33, 0.34], 1); }
      obox(C.flat, f, 3, f.w - 3, SY - 0.1, SY + 1.2, 0, 3, CONC, 15);
      for (const ff of frames(cx, cz, hx, hz)) for (let s = 3; s + 4 < ff.w; s += 7) obox(C.lit, ff, s, s + 4, SY + h - 2.4, SY + h - 1.1, 0, 0.06, null, 1);
      obox(C.sign, f, f.w / 2 - 2, f.w / 2 + 2, SY + h - 4.8, SY + h - 3, 0.02, 0.1, null, 1, signUV([SIGN.orange, SIGN.cyan, SIGN.yellow][n]));
    });
    const sx = x1 - 34, sz = z1 - 78;
    cyl(C.flat, sx, sz, 3, 2.4, SY, SY + 26, 14, [0.6, 0.36, 0.3], false); for (let b = 0; b < 4; b++) cyl(C.flat, sx, sz, 2.4 - b * 0.12, 2.28 - b * 0.12, SY + 26 + b * 4, SY + 30 + b * 4, 14, b % 2 ? [0.9, 0.9, 0.88] : [0.75, 0.15, 0.12], b === 3);
    C.sign.box(sx, sz, 0.5, 0.5, SY + 42, SY + 42.8, { top: false }); C.B.recolorSign(SIGN.red, 4); addCircle(sx, sz, 3, SY + 42);
    for (const [tx, tz] of [[x1 - 28, z1 - 30], [x1 - 50, z1 - 28]]) { cyl(C.flat, tx, tz, 8, 8, SY, SY + 9, 18, [0.86, 0.86, 0.84]); cyl(C.flat, tx, tz, 8.15, 8.15, SY + 4, SY + 4.5, 18, [0.3, 0.45, 0.6], false); addCircle(tx, tz, 8, SY + 9); }
    const CC = [[0.7, 0.2, 0.15], [0.15, 0.35, 0.6], [0.85, 0.6, 0.12], [0.2, 0.5, 0.3], [0.5, 0.5, 0.52], [0.55, 0.25, 0.5]];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const x = x0 + 122 + c * 6.6, z = z1 - 96 + r * 13.5, st = 1 + (rnd() * 3 | 0); if (rnd() < 0.2) continue;
      for (let k = 0; k < st; k++) { const col = pick(CC, rnd); C.flat.box(x, z, 1.25, 6.05, SY + k * 2.6, SY + (k + 1) * 2.6, { col, topCol: col.map(v => v * 0.75) }); }
      addBox(x - 1.25, z - 6.05, x + 1.25, z + 6.05, SY + st * 2.6);
    }
    C.spawns.push({ type: 'pickup', x: x0 + 20, z: z0 + 86, yaw: Math.PI / 2 }, { type: 'van', x: x0 + 32, z: z0 + 86, yaw: Math.PI / 2 }, { type: 'pickup', x: x1 - 96, z: z0 + 84, yaw: 0 }, { type: 'quad', x: x0 + 114, z: z1 - 20, yaw: 1 }, { type: 'van', x: x0 + 120, z: z0 + 90, yaw: 2 });
    C.pickupSpots.push({ kind: 'shotgun', x: x0 + 14, z: z1 - 14 }, { kind: 'rifle', x: x1 - 40, z: z1 - 52 }, { kind: 'armor', x: x0 + 110, z: z0 + 20 });
    for (const [dx, dz] of [[12, 80], [102, 20], [104, 110], [170, 96]]) C.prop('dumpster', x0 + dx, z0 + dz, rnd() * 6);
  },
};
export function buildSuper(C, sb) { K[sb.kind](C, C.blockX(sb.i0), C.blockZ(sb.j0), C.blockX(sb.i1) + 90, C.blockZ(sb.j1) + 90, sb); }
export function updateSupers(dt) {}
