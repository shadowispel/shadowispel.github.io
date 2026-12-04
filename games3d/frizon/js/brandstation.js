// Brandstationen: a complete fire station you can walk through. An apparatus bay with three gates (two open, fire vans inside),
// a two-storey wing (reception, turnout room, day room, bunk room), a sliding pole from the upper floor down into the bay and a
// hose tower with stairs to the roof and a lookout at the top. Its own module: js/main.js calls buildFireStations() while the
// world is built and updateFireStations() every frame; nothing else in the game needs to know about it.
// Collision is the game's 2.5D model (js/collide.js): every part is an axis aligned box with a top. A part that hangs above the
// ground (upper floors, landings, lintels, the roof) gets a hole underneath it, so you walk freely below it and stand on it from
// above. All colliders are marked solidHole: an explosion scorches the station but never cuts it open or flattens it, and the
// meshes are marked userData.int so js/destruct.js leaves them alone.
// Local frame: u = to the right seen from the street, v = into the building from the facade, y = up from the lot.
import { THREE, Geo, canvasTex, lerp } from './util.js';
import { G } from './state.js';
import { groundY } from './terrain.js';
import { addBox, addCircle, addThin } from './collide.js';
import { veg } from './city.js';
import { Vehicle } from './vehicles.js';
import { GN } from './gnesta_map.js';

// x, z = the middle of the facade line at u = 0 · f = the way the facade faces (one of the four axes). The lot must be flat.
export const FIRE_STATIONS = GN ? [] : [{ name: 'Brandstationen', x: -1319, z: 531, f: [0, -1] }];

const C = {
  wall: [0.84, 0.66, 0.36], red: [0.72, 0.1, 0.08], redD: [0.5, 0.08, 0.07], roof: [0.2, 0.2, 0.22], conc: [0.56, 0.56, 0.55], asph: [0.2, 0.2, 0.22],
  floor: [0.33, 0.34, 0.36], inn: [0.64, 0.6, 0.5], ceil: [0.66, 0.65, 0.62], wood: [0.62, 0.46, 0.3], woodD: [0.4, 0.28, 0.18], lino: [0.28, 0.4, 0.38], floorW: [0.72, 0.6, 0.44], chair: [0.26, 0.42, 0.6], rug: [0.22, 0.3, 0.5], sofa2: [0.24, 0.46, 0.44],
  steel: [0.62, 0.64, 0.67], dark: [0.14, 0.14, 0.16], yellow: [0.95, 0.78, 0.1], brass: [0.82, 0.64, 0.22], blue: [0.13, 0.3, 0.62], white: [0.95, 0.95, 0.93],
  hose: [0.86, 0.78, 0.55], green: [0.2, 0.45, 0.27], grey: [0.42, 0.44, 0.47], bed: [0.3, 0.42, 0.62], sofa: [0.45, 0.2, 0.18], glass: [0.5, 0.6, 0.7],
  plinth: [0.2, 0.2, 0.22], sill: [0.6, 0.58, 0.54], gravel: [0.25, 0.22, 0.18], cont: [0.55, 0.1, 0.08], contD: [0.38, 0.07, 0.06], pal: [0.58, 0.44, 0.28],
};
// interior palettes (the interior material is unlit, so colours are given as display values and squared in box()): wall, dado
const P = {
  bay: { inn: [0.74, 0.66, 0.46], pan: [0.48, 0.17, 0.14] }, gnd: { inn: [0.46, 0.64, 0.58], pan: [0.2, 0.32, 0.34] },
  up: { inn: [0.88, 0.86, 0.78], pan: [0.44, 0.56, 0.58] }, tw: { inn: [0.58, 0.6, 0.64], pan: [0.3, 0.31, 0.35] },
};
const UA = -16, UB = 2, UC = 14, UD = 18, VD = 16, TW = 0.3, F1 = 3.3, RF = 6.6;   // bay | wing | tower along u, depth, wall thickness, upper floor, roof
const TV0 = 11, TV1 = 15, TOP = 15;                                                // the tower along v, the height of its lookout floor
const sh = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
function wbox(g, x0, y0, z0, x1, y1, z1, col, top, bot) {
  g.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], null, top || sh(col, 1.05));
  g.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], null, bot || sh(col, 0.7));
  g.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], null, sh(col, 0.95));
  g.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], null, sh(col, 0.95));
  g.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], null, sh(col, 0.84));
  g.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], null, sh(col, 0.84));
}

let mats = null; const built = [];
function materials() {
  const sign = canvasTex(1024, 128, (g, w, h) => { g.fillStyle = '#b81a14'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = '900 96px system-ui, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('BRANDSTATION', w / 2, h / 2 + 6); });
  return {
    o: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }),
    i: new THREE.MeshBasicMaterial({ vertexColors: true }),
    g: new THREE.MeshStandardMaterial({ color: 0x24384a, roughness: 0.12, metalness: 0.5, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }),
    e: new THREE.MeshStandardMaterial({ color: 0x6a6a66, emissive: 0xfff2cc, emissiveIntensity: 0.6 }),
    b: new THREE.MeshStandardMaterial({ color: 0x551111, emissive: 0xff2200, emissiveIntensity: 0.4 }),
    s: new THREE.MeshBasicMaterial({ map: sign }),
    a: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  };
}

function build(S, scene) {
  const [fx, fz] = S.f, ix = -fx, iz = -fz, lx = -iz, lz = ix;
  // the lot is only nearly flat: the floors sit just above its highest point and are colliders, so you stand on them
  let gy = -1e9; for (let u = UA - 1; u <= UD + 1; u += 2) for (let v = -13; v <= VD + 1; v += 2) gy = Math.max(gy, groundY(S.x + lx * u + ix * v, S.z + lz * u + iz * v)); gy = S.y = gy + 0.03;
  const o = new Geo(), ib = new Geo(), gl = new Geo(), em = new Geo(), bc = new Geo(), sg = new Geo(), ap = new Geo(), thin = [];
  const wx = (u, v) => S.x + lx * u + ix * v, wz = (u, v) => S.z + lz * u + iz * v;
  const R = (u0, v0, u1, v1) => { const xa = wx(u0, v0), xb = wx(u1, v1), za = wz(u0, v0), zb = wz(u1, v1); return [Math.min(xa, xb), Math.min(za, zb), Math.max(xa, xb), Math.max(za, zb)]; };
  // interior colours (ib) are squared: the unlit material plus tone mapping would wash them out
  const ic = (g, c) => g === ib && c ? [c[0] * c[0], c[1] * c[1], c[2] * c[2]] : c;
  const box = (g, u0, v0, u1, v1, y0, y1, col, top, bot) => { const [x0, z0, x1, z1] = R(u0, v0, u1, v1); wbox(g, x0, gy + y0, z0, x1, gy + y1, z1, ic(g, col), ic(g, top), ic(g, bot)); };
  const fq = (g, u0, v0, u1, v1, y, col) => { const [x0, z0, x1, z1] = R(u0, v0, u1, v1); g.quad([x0, gy + y, z1], [x1, gy + y, z1], [x1, gy + y, z0], [x0, gy + y, z0], null, ic(g, col)); };
  const cyl = (g, u, v, r, y0, y1, col, n = 8) => {
    col = ic(g, col);
    const x = wx(u, v), z = wz(u, v), p = (a, y) => [x + Math.cos(a) * r, gy + y, z + Math.sin(a) * r];
    for (let k = 0; k < n; k++) { const a0 = k / n * 6.2832, a1 = (k + 1) / n * 6.2832; g.quad(p(a1, y0), p(a0, y0), p(a0, y1), p(a1, y1), null, sh(col, 0.8 + 0.25 * (0.5 + 0.5 * Math.cos(a0 + 0.8)))); g.tri([x, gy + y1, z], p(a1, y1), p(a0, y1), sh(col, 1.05)); }
  };
  // a collider. Anything that starts above the ground lets you pass underneath (the hole reaches well outside the box: the
  // collision tests ask about the centre of a body, and a van is wide)
  // drop: how far below its underside it already stops you (walls and railings: so you cannot slip past under them from a stair)
  const solid = (u0, v0, u1, v1, y0, y1, drop = 0.02) => {
    const [x0, z0, x1, z1] = R(u0, v0, u1, v1), c = addBox(x0, z0, x1, z1, gy + y1); c.solidHole = true;
    if (y0 > 0.05) c.holes = [{ x0: x0 - 4, z0: z0 - 4, x1: x1 + 4, z1: z1 + 4, y0: -1e9, y1: gy + y0 - drop, off: false }];
    thin.push([x0, gy + Math.max(y0, -0.5), z0, x1, gy + y1, z1]); return c;
  };
  // a floor you stand on: T = its top, th = thickness
  const plat = (g, u0, v0, u1, v1, T, th, col, top, bot) => { box(g, u0, v0, u1, v1, T - th, T, col, top, bot); solid(u0, v0, u1, v1, T - th, T); };
  // a wall. a = 'u': runs along u at v = c · a = 'v': runs along v at u = c. ex = +1 / -1: outdoors on that side of it, 0: indoors
  // on both sides, 2: outdoors on both. ops = openings { s0, s1, y0, y1, k: 'door' | 'win' }: you walk through a door, a window has glass.
  const wall = (a, c, s0, s1, y0, y1, ex, ops = [], w = {}) => {
    const t = w.t ?? TW, cOut = w.out || C.wall, cIn = w.inn || C.inn, cPan = w.pan || sh(cIn, 0.5), PB = 0.45, pb = (y0 >= F1 - 0.01 ? F1 : 0) + 1.0;
    const part = (g, col, n0, n1, sa, sb, ya, yb) => a === 'u' ? box(g, sa, c + n0, sb, c + n1, ya, yb, col) : box(g, c + n0, sa, c + n1, sb, ya, yb, col);
    const seg = (g, col, n0, n1, sa, sb, ya, yb) => { if (sb - sa > 0.005 && yb - ya > 0.005) part(g, col, n0, n1, sa, sb, ya, yb); };
    // the indoor half: a dark dado below pb. At an outdoor corner its end face would show the indoor colour from outside, so the
    // last wall thickness of that end is drawn in the outdoor colour (it is hidden inside the neighbouring wall on the room side)
    const inner = (n0, n1, sa, sb, ya, yb, cIn = w.inn || C.inn, cPan = w.pan || sh(cIn, 0.5)) => {
      let a0 = sa, b0 = sb;
      if (w.e0 && sa <= s0 + 0.001) { a0 = Math.min(sb, sa + t); seg(o, cOut, n0, n1, sa, a0, ya, yb); }
      if (w.e1 && sb >= s1 - 0.001) { b0 = Math.max(a0, sb - t); seg(o, cOut, n0, n1, b0, sb, ya, yb); }
      const ym = Math.min(Math.max(pb, ya), yb);
      seg(ib, cPan, n0, n1, a0, b0, ya, ym); seg(ib, cIn, n0, n1, a0, b0, ym, yb);
    };
    const piece = (sa, sb, ya, yb) => {
      if (sb - sa < 0.01 || yb - ya < 0.01) return;
      if (ex === 2) part(o, cOut, -t / 2, t / 2, sa, sb, ya, yb);
      else if (ex === 0) { if (w.b) { inner(-t / 2, 0, sa, sb, ya, yb); inner(0, t / 2, sa, sb, ya, yb, w.b.inn, w.b.pan); } else inner(-t / 2, t / 2, sa, sb, ya, yb); }   // w.b: the other side has its own colours
      else {
        const n0 = ex > 0 ? 0 : -t / 2, n1 = ex > 0 ? t / 2 : 0;
        seg(o, cOut, n0, n1, sa, sb, Math.max(ya, PB), yb);
        // the plinth: dark, a little proud of the wall, starts below the ground
        if (ya < PB) seg(o, C.plinth, ex > 0 ? 0 : -t / 2 - 0.03, ex > 0 ? t / 2 + 0.03 : 0, sa, sb, ya, Math.min(yb, PB));
        inner(ex > 0 ? -t / 2 : 0, ex > 0 ? 0 : t / 2, sa, sb, ya, yb);
      }
    };
    const sol = (sa, sb, ya, yb) => { if (sb - sa > 0.01 && yb - ya > 0.01) { if (a === 'u') solid(sa, c - t / 2, sb, c + t / 2, ya, yb, 0.6); else solid(c - t / 2, sa, c + t / 2, sb, ya, yb, 0.6); } };
    let cur = s0, cs = s0;
    for (const p of [...ops].sort((p, q) => p.s0 - q.s0)) {
      piece(cur, p.s0, y0, y1); piece(p.s0, p.s1, y0, p.y0); piece(p.s0, p.s1, p.y1, y1); cur = p.s1;
      if (p.k === 'win') {
        part(gl, C.glass, -0.02, 0.02, p.s0, p.s1, p.y0, p.y1); const m = (p.s0 + p.s1) / 2; part(ex === 0 ? ib : o, C.white, -0.04, 0.04, m - 0.03, m + 0.03, p.y0, p.y1);
        if (ex === 1 || ex === -1) part(o, C.sill, ex > 0 ? 0 : -t / 2 - 0.07, ex > 0 ? t / 2 + 0.07 : 0, p.s0 - 0.06, p.s1 + 0.06, p.y0 - 0.07, p.y0);   // outdoor sill
      } else { sol(cs, p.s0, Math.max(y0, 0), y1); sol(p.s0, p.s1, p.y1, y1); sol(p.s0, p.s1, Math.max(y0, 0), p.y0); cs = p.s1; }
    }
    piece(cur, s1, y0, y1); sol(cs, s1, Math.max(y0, 0), y1);
    // a plinth end cap at an outdoor corner, so the plinth turns the corner without a notch
    if ((w.e0 || w.e1) && (ex === 1 || ex === -1) && y0 < PB) for (const [on, sa, sb] of [[w.e0, s0 - 0.03, s0], [w.e1, s1, s1 + 0.03]]) if (on) seg(o, C.plinth, ex > 0 ? -t / 2 : -t / 2 - 0.03, ex > 0 ? t / 2 + 0.03 : t / 2, sa, sb, y0, PB);
  };
  const door = (s0, s1, y0 = 0, h = 2.2) => ({ s0, s1, y0, y1: y0 + h, k: 'door' }), win = (s0, s1, y0, y1) => ({ s0, s1, y0, y1, k: 'win' });
  // a railing along the longer side of a thin rect, standing on yb
  const rail = (u0, v0, u1, v1, yb) => {
    const along = u1 - u0 > v1 - v0, L = along ? u1 - u0 : v1 - v0, n = Math.max(1, Math.round(L));
    for (const y of [0.5, 1.02]) box(ib, u0, v0, u1, v1, yb + y, yb + y + 0.07, C.steel);
    for (let k = 0; k <= n; k++) { const q = (L - 0.08) * k / n; if (along) box(ib, u0 + q, v0, u0 + q + 0.08, v1, yb, yb + 1.02, C.steel); else box(ib, u0, v0 + q, u1, v0 + q + 0.08, yb, yb + 1.02, C.steel); }
    solid(u0, v0, u1, v1, yb, yb + 1.1, 0.6);
  };
  // furniture: a box, solid unless told otherwise
  const F = (u0, v0, u1, v1, y0, y1, col, top, free) => { box(ib, u0, v0, u1, v1, y0, y1, col, top); if (!free) solid(u0, v0, u1, v1, y0, y1); };
  const lamp = (u, v, y, w = 0.25, d = 1.3) => box(em, u - w / 2, v - d / 2, u + w / 2, v + d / 2, y - 0.07, y, C.white);

  // ================= the shell =================
  const A = UA + TW / 2, Cc = UC - TW / 2, V0 = TW / 2, V1 = VD - TW / 2, G1 = [-15.2, -10.6], G2 = [-9.4, -4.8], G3 = [-3.6, 1.0], GH = 4.4;
  // facade: the bay with its three gates, the wing with the entrance
  wall('u', V0, UA, UB, -0.5, RF, -1, [G1, G2, G3].map(g => door(g[0], g[1], 0, GH)), { ...P.bay, e0: true });
  wall('u', V0, UB, UC, -0.5, F1, -1, [win(3.2, 5.8, 1.0, 2.4), door(7.3, 8.7, 0, 2.3), win(10.2, 12.8, 1.0, 2.4)], { ...P.gnd, e1: true });
  wall('u', V0, UB, UC, F1, RF, -1, [win(3.2, 5.8, 4.3, 5.7), win(6.7, 9.3, 4.3, 5.7), win(10.2, 12.8, 4.3, 5.7)], { ...P.up, e1: true });
  // back
  wall('u', V1, UA, UB, -0.5, RF, 1, [win(-14.5, -11.5, 3.8, 5.2), win(-8.5, -5.5, 3.8, 5.2), door(-1.4, -0.2)], { ...P.bay, e0: true });
  wall('u', V1, UB, UC, -0.5, F1, 1, [win(4, 6.4, 1.2, 2.4)], { ...P.gnd, e1: true });
  wall('u', V1, UB, UC, F1, RF, 1, [win(3.6, 5.6, 4.4, 5.6), win(8.4, 10.4, 4.4, 5.6)], { ...P.up, e1: true });
  // sides, and the wall between the bay and the wing (ground: door to the bay; upstairs: door out to the pole)
  wall('v', A, TW, VD - TW, -0.5, RF, -1, [win(3, 6, 3.8, 5.2), win(10, 13, 3.8, 5.2)], P.bay);
  wall('v', Cc, TW, VD - TW, -0.5, F1, 1, [win(2, 4.5, 1.0, 2.4), door(11.4, 12.3)], P.gnd);
  wall('v', Cc, TW, VD - TW, F1, RF, 1, [win(2, 4.5, 4.3, 5.7), win(6.6, 9, 4.3, 5.7)], P.up);
  wall('v', UB, TW, VD - TW, -0.5, F1, 0, [door(12.6, 13.8)], { ...P.bay, b: P.gnd });
  wall('v', UB, TW, VD - TW, F1, RF, 0, [door(7.5, 8.7, F1)], { ...P.bay, b: P.up });
  // roof (a ceiling below, roofing felt on top) and its parapet
  box(ib, A, V0, Cc, V1, RF - 0.3, RF - 0.15, C.ceil); box(o, A, V0, Cc, V1, RF - 0.15, RF, C.roof); solid(UA, 0, UC, VD, RF - 0.3, RF);
  const par = { out: C.wall }, PH = RF + 0.5;
  wall('u', V0, UA, UC, RF, PH, 2, [], par); wall('u', V1, UA, UC, RF, PH, 2, [], par); wall('v', A, TW, VD - TW, RF, PH, 2, [], par);
  wall('v', Cc, TW, TV0, RF, PH, 2, [], par); wall('v', Cc, TV1, VD - TW, RF, PH, 2, [], par);
  for (const [u0, v0, u1, v1] of [[UA - 0.05, -0.05, UC + 0.05, TW + 0.05], [UA - 0.05, VD - TW - 0.05, UC + 0.05, VD + 0.05], [UA - 0.05, TW, UA + TW + 0.05, VD - TW], [UC - TW - 0.05, TW, UC + 0.05, TV0], [UC - TW - 0.05, TV1, UC + 0.05, VD - TW]]) box(o, u0, v0, u1, v1, PH, PH + 0.08, C.red);
  // red band with the sign over the gates, a canopy over the entrance, bollards at the gate posts
  box(o, UA + 0.4, -0.07, UB - 0.4, 0, 4.75, 5.95, C.red);
  { const q = (u, y) => [wx(u, -0.09), gy + y, wz(u, -0.09)]; sg.quad(q(-11, 4.85), q(-3, 4.85), q(-3, 5.85), q(-11, 5.85)); }
  box(o, 6.8, -1.3, 9.2, 0, 2.5, 2.64, C.red); lamp(8, -0.6, 2.5, 0.9, 0.5);
  for (const u of [UA + 0.4, -10, -4.2, UB - 0.5]) { box(o, u - 0.14, -0.75, u + 0.14, -0.47, 0, 1.0, C.yellow, C.dark); solid(u - 0.14, -0.75, u + 0.14, -0.47, 0, 1.0); }
  // facade dressing: a floor-line band round the wing, a cornice stripe round the bay, downpipes (window sills and the plinth come from wall())
  box(o, UB, -0.03, UC + 0.03, 0, 3.2, 3.4, C.redD); box(o, UB, VD, UC + 0.03, VD + 0.03, 3.2, 3.4, C.redD);
  box(o, UC, 0, UC + 0.03, TV0, 3.2, 3.4, C.redD); box(o, UC, TV1, UC + 0.03, VD, 3.2, 3.4, C.redD);
  box(o, UA - 0.03, 0, UA, VD, 5.5, 5.8, C.red); box(o, UA - 0.03, VD, UB, VD + 0.03, 5.5, 5.8, C.red);
  const pipe = (u0, v0, u1, v1) => { box(o, u0, v0, u1, v1, 0, RF - 0.1, C.dark); };
  for (const u of [UA + 0.25, UB - 0.3, UC - 0.4]) pipe(u, VD, u + 0.12, VD + 0.08);
  for (const u of [UB + 0.3, UC - 0.4]) pipe(u, -0.08, u + 0.12, 0);
  for (const v of [1.5, 14.5]) pipe(UA - 0.08, v, UA, v + 0.12);
  for (const v of [1.0, 10.4]) pipe(UC, v, UC + 0.08, v + 0.12);
  // back door: a concrete stoop with one step, a canopy and a lamp. The stoop is 0.18 above the bay floor, a step you simply walk up
  box(o, -2.3, VD, 0.7, VD + 1.1, -0.5, 0.18, C.conc); solid(-2.3, VD, 0.7, VD + 1.1, -0.5, 0.18);
  box(o, -2.1, VD + 1.1, 0.5, VD + 1.55, -0.5, 0.09, C.conc); solid(-2.1, VD + 1.1, 0.5, VD + 1.55, -0.5, 0.09);
  box(o, -1.8, VD, 0.2, VD + 0.8, 2.5, 2.62, C.red); lamp(-0.8, VD + 0.4, 2.5, 0.3, 0.3);
  for (const u of [-2.5, 0.9]) { box(o, u - 0.1, VD + 1.7, u + 0.1, VD + 1.9, 0, 0.9, C.yellow, C.dark); solid(u - 0.1, VD + 1.7, u + 0.1, VD + 1.9, 0, 0.9); }

  // ================= the apparatus bay =================
  // the floors run out to the wall faces, so no strip of ground shows in a doorway
  box(ib, A, 0, UB, VD, -0.5, 0, C.floor); solid(UA, 0, UC, VD, -0.5, 0); solid(UC, TV0, UD, TV1, -0.5, 0); solid(UA - 0.5, -12.6, UC, 0, -0.5, 0);
  for (const u of [-10, -4.2]) fq(ib, u - 0.07, 0.6, u + 0.07, 15.2, 0.012, C.yellow);
  for (const g of [G2, G3]) { fq(ib, g[0] + 0.3, 0.5, g[1] - 0.3, 0.62, 0.012, C.yellow); box(ib, g[0], 0.4, g[1], 4.3, 5.92, 6.0, C.redD, C.red, C.redD); }   // stop line + the door rolled up under the ceiling
  // gate 1 is shut: a sectional door with a row of windows
  box(o, G1[0], 0.06, G1[1], 0.15, 0, GH, C.red); box(ib, G1[0], 0.15, G1[1], 0.24, 0, GH, C.redD); solid(G1[0], 0.04, G1[1], 0.26, 0, GH);
  for (const y of [1.1, 2.2, 3.3]) box(o, G1[0], 0.04, G1[1], 0.06, y - 0.03, y + 0.03, C.redD);
  for (let k = 0; k < 4; k++) { const u = G1[0] + 0.35 + k * 1.05; box(gl, u, 0.03, u + 0.8, 0.26, 2.45, 3.05, C.glass); }
  for (const u of [-13, -7.1, -1.3]) for (const v of [4, 11.5]) lamp(u, v, RF - 0.3);
  // workshop corner behind the shut gate: bench, tool board, hose shelves, barrels, a stack of tyres
  F(A + 0.15, 4.5, A + 0.95, 9, 0, 0.9, C.woodD, C.wood); box(ib, A + 0.15, 4.8, A + 0.2, 8.7, 1.25, 2.3, C.green); for (let k = 0; k < 6; k++) box(ib, A + 0.2, 5.1 + k * 0.6, A + 0.24, 5.2 + k * 0.6, 1.45, 2.1 - (k % 3) * 0.15, k % 2 ? C.steel : C.red);
  box(ib, A + 0.3, 6.2, A + 0.7, 6.6, 0.9, 1.12, C.steel);
  solid(-15.5, 15.0, -10.6, V1, 0, 2.0);
  for (const y of [0.55, 1.2, 1.85]) { box(ib, -15.5, 15.0, -10.6, V1, y, y + 0.06, C.woodD); for (let k = 0; k < 7; k++) { const u = -15.35 + k * 0.68; cyl(ib, u + 0.25, 15.38, 0.24, y + 0.06, y + 0.3, (k + Math.round(y * 3)) % 3 ? C.hose : C.red, 8); } }
  for (const u of [-15.5, -13.05, -10.66]) box(ib, u, 15.0, u + 0.06, V1, 0, 1.91, C.woodD);
  for (const [u, v, c] of [[-15.2, 11.2, C.red], [-15.2, 12.0, C.blue], [-14.45, 11.6, C.red]]) { cyl(ib, u, v, 0.3, 0, 0.9, c, 10); solid(u - 0.28, v - 0.28, u + 0.28, v + 0.28, 0, 0.9); }
  for (let k = 0; k < 4; k++) cyl(ib, -11.6, 1.6, 0.42, k * 0.24, k * 0.24 + 0.22, C.dark, 10); solid(-12, 1.2, -11.2, 2.0, 0, 0.96);
  for (const v of [5.4, 14.6]) { box(ib, UB - TW / 2 - 0.2, v, UB - TW / 2, v + 0.18, 0.7, 1.25, C.red); box(ib, UB - TW / 2 - 0.16, v + 0.05, UB - TW / 2 - 0.04, v + 0.13, 1.25, 1.35, C.dark); }   // extinguishers on the wall
  // hall dressing. Nothing in the lanes of the vans (u -9.4 to 1.0, v < 12) or round the pole
  const WI = UA + TW, EI = UB - TW / 2, WB = VD - TW;   // the inner faces of the west, east and back walls
  box(ib, WI, 1.0, WI + 0.3, 3.8, 1.5, 1.56, C.woodD); solid(WI, 1.0, WI + 0.3, 3.8, 1.5, 1.74);   // helmet shelf over a row of coats and boots
  for (const v of [1.1, 2.4, 3.65]) box(ib, WI, v, WI + 0.3, v + 0.06, 1.34, 1.5, C.dark);
  for (let k = 0; k < 7; k++) cyl(ib, WI + 0.15, 1.2 + k * 0.38, 0.13, 1.56, 1.74, [C.red, C.yellow, C.white][k % 3], 8);
  for (let k = 0; k < 6; k++) { const v = 1.1 + k * 0.45; box(ib, WI, v, WI + 0.14, v + 0.36, 0.75, 1.4, k % 2 ? C.dark : sh(C.yellow, 0.55)); box(ib, WI + 0.14, v + 0.04, WI + 0.16, v + 0.32, 1.0, 1.06, C.white); box(ib, WI, v, WI + 0.3, v + 0.26, 0, 0.3, C.dark); }
  solid(WI, 1.0, WI + 0.32, 3.8, 0, 0.35);
  F(-15.7, 9.4, -14.9, 10.5, 0, 0.95, C.red, C.steel);   // tool chest
  for (const y of [0.25, 0.5, 0.75]) { box(ib, -14.9, 9.45, -14.88, 10.45, y - 0.01, y + 0.01, C.dark); box(ib, -14.9, 9.8, -14.87, 10.1, y + 0.08, y + 0.12, C.steel); }
  for (let k = 0; k < 4; k++) { const v0 = 2.6 + k * 0.6, c = k % 2 ? C.grey : C.steel; F(1.3, v0, EI, v0 + 0.58, 0, 1.95, c, C.dark); box(ib, 1.28, v0 + 0.04, 1.3, v0 + 0.54, 0.1, 1.85, sh(c, 0.88)); box(ib, 1.26, v0 + 0.46, 1.28, v0 + 0.5, 0.9, 1.1, C.dark); }   // lockers
  box(ib, 1.1, 0.9, 1.8, 1.6, 0, 0.4, C.dark); cyl(ib, 1.45, 1.25, 0.32, 0.4, 0.85, C.hose, 10); cyl(ib, 1.45, 1.25, 0.12, 0.85, 1.0, C.steel, 8); box(ib, 1.65, 1.2, 1.8, 1.3, 0.4, 1.0, C.red); solid(1.1, 0.9, 1.8, 1.6, 0, 1.0);   // hose reel
  box(ib, 1.8, 10.0, EI, 11.4, 1.2, 2.1, C.woodD); box(ib, 1.78, 10.08, 1.8, 11.32, 1.28, 2.02, C.green);   // notice board and a first aid box
  for (let k = 0; k < 5; k++) box(ib, 1.76, 10.2 + k * 0.22, 1.78, 10.35 + k * 0.22, 1.4 + (k % 2) * 0.3, 1.7 + (k % 2) * 0.3, k % 2 ? C.white : C.yellow);
  box(ib, 1.8, 11.65, EI, 12.05, 1.3, 1.7, C.white); box(ib, 1.78, 11.8, 1.8, 11.9, 1.35, 1.65, C.red); box(ib, 1.78, 11.7, 1.8, 12.0, 1.45, 1.55, C.red);
  for (let k = 0; k < 8; k++) { const u0 = -9.2 + k * 0.5; box(ib, u0, 15.5, u0 + 0.4, WB, 0.9, 1.8, k % 2 ? C.dark : sh(C.yellow, 0.55)); box(ib, u0, 15.48, u0 + 0.4, 15.5, 1.15, 1.23, C.white); cyl(ib, u0 + 0.2, 15.58, 0.12, 1.85, 2.0, k % 3 ? C.yellow : C.red, 8); box(ib, u0 + 0.05, 15.35, u0 + 0.35, 15.65, 0, 0.3, C.dark); }   // turnout gear on the back wall
  solid(-9.3, 15.3, -5.0, WB, 0, 0.35);
  F(-4.6, 15.2, -2.2, WB, 0, 0.5, C.steel, C.dark); box(ib, -4.55, 15.35, -2.25, 15.55, 0.9, 0.95, C.dark);   // breathing apparatus rack
  for (let k = 0; k < 6; k++) cyl(ib, -4.4 + k * 0.4, 15.45, 0.1, 0.5, 1.25, C.yellow, 8);
  for (const y of [2.5, 2.95]) box(ib, -9.7, 15.55, -2.5, 15.65, y, y + 0.05, C.steel);   // a ladder along the back wall
  for (let k = 0; k <= 23; k++) { const u = -9.7 + k * 0.3; box(ib, u, 15.57, u + 0.04, 15.63, 2.55, 2.95, C.steel); }
  for (const u of [-9.5, -6.2, -2.7]) box(ib, u, 15.5, u + 0.06, WB, 2.35, 2.5, C.dark);
  { const cu = -3.4, cy = 4.75, r = 0.45;   // a clock
    box(ib, cu - r - 0.05, 15.58, cu + r + 0.05, WB, cy - r - 0.05, cy + r + 0.05, C.dark); box(ib, cu - r, 15.54, cu + r, 15.58, cy - r, cy + r, C.white);
    box(ib, cu - 0.025, 15.52, cu + 0.025, 15.54, cy, cy + 0.3, C.dark); box(ib, cu, 15.52, cu + 0.28, 15.54, cy - 0.025, cy + 0.025, C.dark);
    for (const [du, dy] of [[0, r - 0.08], [0, -r + 0.08], [r - 0.08, 0], [-r + 0.08, 0]]) box(ib, cu + du - 0.03, 15.52, cu + du + 0.03, 15.54, cy + dy - 0.03, cy + dy + 0.03, C.dark); }
  box(ib, -1.25, 15.62, -0.35, WB, 2.3, 2.55, C.green); box(ib, -1.15, 15.6, -0.45, 15.62, 2.36, 2.49, C.white);   // exit sign over the back door
  [[G1, 1], [G2, 2], [G3, 3]].forEach(([g, n]) => { const m = (g[0] + g[1]) / 2; box(ib, m - 0.7, 0.3, m + 0.7, 0.36, 4.55, 5.25, C.blue); for (let k = 0; k < n; k++) box(ib, m + (k - (n - 1) / 2) * 0.36 - 0.05, 0.36, m + (k - (n - 1) / 2) * 0.36 + 0.05, 0.38, 4.7, 5.1, C.white); });   // gate numbers
  for (const g of [G2, G3]) for (let k = 0; k * 0.3 < g[1] - g[0] - 0.01; k++) fq(ib, g[0] + k * 0.3, 0.02, Math.min(g[1], g[0] + k * 0.3 + 0.3), 0.3, 0.012, k % 2 ? C.dark : C.yellow);   // hazard strips in the gate openings
  for (const u of [-7.1, -1.5]) { fq(ib, u - 0.3, 13.2, u + 0.3, 13.8, 0.012, C.dark); for (let j = 0; j < 3; j++) fq(ib, u - 0.27, 13.3 + j * 0.17, u + 0.27, 13.34 + j * 0.17, 0.014, C.steel); }   // floor drains
  // the pole landing upstairs: a steel deck around the hole, railings, the brass pole down to the bay floor
  const PU = 0.55, PV = 8.1, MD = 0.2;
  for (const [u0, v0, u1, v1] of [[-0.2, 6.6, 0.05, 9.6], [1.05, 6.6, UB, 9.6], [0.05, 6.6, 1.05, 7.6], [0.05, 8.6, 1.05, 9.6]]) plat(ib, u0, v0, u1, v1, F1, MD, C.grey, sh(C.steel, 0.9), C.dark);
  rail(-0.2, 6.6, -0.12, 9.6, F1); rail(-0.12, 6.6, UB - TW / 2, 6.68, F1); rail(-0.12, 9.52, UB - TW / 2, 9.6, F1);
  cyl(ib, PU, PV, 0.07, 0, RF - 0.3, C.brass, 8); cyl(ib, PU, PV, 0.5, 0, 0.06, C.dark, 12);
  for (const v of [6.66, 9.54]) box(ib, -0.2, v - 0.06, -0.08, v + 0.06, 0, F1 - MD, C.steel);
  S.pole = [wx(PU, PV), wz(PU, PV)];

  // ================= the wing, ground floor =================
  box(ib, UB, 0, UC, VD, -0.5, 0, C.lino);
  wall('u', 6, UB + TW / 2, Cc - TW / 2, 0, F1 - 0.2, 0, [door(3.6, 4.8)], { t: 0.2, ...P.gnd });
  // reception: counter, bench, plant, notice board
  F(9.4, 3.2, 12.6, 3.95, 0, 1.05, C.woodD, C.wood); F(12.0, 3.95, 12.6, 5.4, 0, 1.05, C.woodD, C.wood); box(ib, 10.4, 3.4, 11.0, 3.6, 1.05, 1.4, C.dark);
  F(2.25, 1.2, 2.75, 3.6, 0, 0.45, C.wood); box(ib, 2.16, 1.2, 2.25, 3.6, 0.45, 0.95, C.wood);
  F(12.8, 0.6, 13.4, 1.2, 0, 0.5, C.dark); box(ib, 12.75, 0.55, 13.45, 1.25, 0.5, 1.5, C.green);
  box(ib, 6.4, 5.84, 9, 5.9, 1.2, 2.2, C.woodD); for (let k = 0; k < 5; k++) box(ib, 6.55 + k * 0.48, 5.82, 6.9 + k * 0.48, 5.84, 1.35 + (k % 2) * 0.3, 1.8 + (k % 2) * 0.3, k % 2 ? C.white : C.yellow);
  for (const [u, v] of [[5, 3], [10.5, 1.6]]) lamp(u, v, F1 - 0.2);
  // turnout room: lockers along the back, helmets and jackets on the wall, a bench, the stairs
  for (let k = 0; k < 9; k++) { const u = 2.4 + k * 0.95; if (u > 3.7 && u < 6.6) continue; F(u, 15.15, u + 0.9, V1 - TW / 2, 0, 1.95, k % 2 ? C.grey : C.steel, C.dark); box(ib, u + 0.4, 15.13, u + 0.5, 15.15, 0.9, 1.1, C.dark); }
  for (let k = 0; k < 6; k++) { const u = 5.4 + k * 1.05; box(ib, u, 6.1, u + 0.7, 6.25, 0.75, 1.75, k % 2 ? C.dark : sh(C.yellow, 0.55)); box(ib, u + 0.17, 6.1, u + 0.53, 6.4, 1.85, 2.08, k % 3 ? C.yellow : C.red); box(ib, u + 0.1, 6.1, u + 0.6, 6.45, 0, 0.38, C.dark); }
  F(5.2, 10.4, 9.4, 10.9, 0, 0.45, C.wood);
  for (const [u, v] of [[5, 9], [9, 13]]) lamp(u, v, F1 - 0.2);
  const SU0 = 12.4, SU1 = Cc - TW / 2, SV0 = 6.8, NS = 17, SDP = 0.25, RH = F1 / NS, SV1 = SV0 + (NS - 1) * SDP;
  // (low, shallow steps: a step more than 0.4 above your feet stops you like a wall, so none may come within a body's radius)
  for (let k = 1; k < NS; k++) { const v = SV0 + (k - 1) * SDP; box(ib, SU0, v, SU1, v + SDP, 0, k * RH, C.woodD, C.wood); solid(SU0, v, SU1, v + SDP, 0, k * RH); }
  box(ib, SU0 - 0.06, SV0, SU0, SV1, 0, 0.5, C.woodD);

  // ================= the wing, upper floor =================
  for (const [u0, v0, u1, v1] of [[UB, V0, SU0, V1], [SU0, V0, Cc, SV0], [SU0, SV1, Cc, V1]]) plat(ib, u0, v0, u1, v1, F1, 0.2, C.floorW, sh(C.floorW, 1.1), C.ceil);
  rail(SU0 - 0.08, SV0, SU0, SV1, F1); rail(SU0, SV0 - 0.08, SU1, SV0, F1);
  wall('u', 12, UB + TW / 2, Cc - TW / 2, F1, RF - 0.3, 0, [door(5, 6.2, F1)], { t: 0.2, ...P.up });
  // day room: kitchen along the partition, table and chairs, sofa and tv, a rug
  F(2.3, 11.25, 9, 11.9, F1, F1 + 0.9, C.white, C.dark); F(9, 11.2, 9.75, 11.9, F1, F1 + 1.9, C.steel); box(ib, 4, 11.4, 4.8, 11.8, F1 + 0.9, F1 + 0.93, C.steel); box(ib, 2.3, 11.6, 9, 11.9, F1 + 1.55, F1 + 2.2, C.white);
  F(4.4, 3.2, 7, 4.5, F1 + 0.7, F1 + 0.76, C.white); for (const [u, v] of [[4.55, 3.35], [6.75, 3.35], [4.55, 4.25], [6.75, 4.25]]) box(ib, u, v, u + 0.1, v + 0.1, F1, F1 + 0.7, C.woodD);
  for (const [u, v] of [[4.9, 2.55], [6.1, 2.55], [4.9, 4.7], [6.1, 4.7]]) { F(u, v, u + 0.45, v + 0.45, F1, F1 + 0.45, C.chair); }
  F(9.6, 0.5, 12.0, 1.4, F1, F1 + 0.42, C.sofa2); box(ib, 9.6, 0.32, 12.0, 0.55, F1, F1 + 0.85, C.sofa2); F(10.1, 2.3, 11.5, 2.9, F1, F1 + 0.4, C.woodD, C.wood);
  box(ib, 10.2, 5.2, 11.6, 5.3, F1 + 0.5, F1 + 1.3, C.dark); F(10.0, 5.1, 11.8, 5.5, F1, F1 + 0.5, C.woodD);   // the tv sits on its stand
  fq(ib, 9.3, 1.6, 12.3, 4.8, F1 + 0.012, C.rug);
  for (const [u, v] of [[5.6, 3.8], [10.5, 3], [6, 9]]) lamp(u, v, RF - 0.3);
  // bunk room: three bunk beds and a wardrobe
  for (const u of [2.4, 5.9, 9.4]) { F(u, 14.75, u + 2.05, V1 - TW / 2, F1, F1 + 0.45, C.woodD, C.bed); box(ib, u, 14.75, u + 2.05, V1 - TW / 2, F1 + 1.35, F1 + 1.5, C.woodD, C.bed); for (const q of [0, 1.97]) for (const v of [14.75, 15.62]) box(ib, u + q, v, u + q + 0.08, v + 0.08, F1, F1 + 1.9, C.woodD); box(ib, u + 0.1, 14.85, u + 0.6, 15.6, F1 + 0.45, F1 + 0.55, C.white); box(ib, u + 0.1, 14.85, u + 0.6, 15.6, F1 + 1.5, F1 + 1.6, C.white); }
  F(2.3, 12.2, 2.9, 14.2, F1, F1 + 2.0, C.wood); lamp(7, 14, RF - 0.3);

  // ================= the hose tower =================
  const TA = UC + TW / 2, TB = UD - TW / 2, T0 = TV0 + TW / 2, T1 = TV1 - TW / 2, IU0 = UC + TW, IU1 = UD - TW, IV0 = TV0 + TW, IV1 = TV1 - TW, LW = 1.1;
  const tw = { ...P.tw }, twE = { ...P.tw, e1: true };
  wall('u', T0, UC, UD, -0.5, TOP, -1, [win(15.1, 15.7, 5.2, 6.4), win(16.3, 16.9, 10, 11.2)], twE);
  wall('u', T1, UC, UD, -0.5, TOP, 1, [win(15.7, 16.3, 12, 13.2)], twE);
  wall('v', TB, IV0, IV1, -0.5, TOP, 1, [win(12.1, 12.7, 3, 4.2), win(13.3, 13.9, 8, 9.2)], tw);
  wall('v', TA, IV0, IV1, -0.5, TOP, -1, [door(11.4, 12.3), door(13.7, 14.6, 7, 2)], tw);
  box(ib, UC, IV0, IU1, IV1, -0.5, 0, C.conc);
  for (const [u0, v0, u1, v1] of [[UC - 0.02, TV0 - 0.03, UD + 0.03, TV0], [UC - 0.02, TV1, UD + 0.03, TV1 + 0.03], [UD, TV0, UD + 0.03, TV1]]) box(o, u0, v0, u1, v1, 13.5, 14.2, C.red);
  // stairs: a square spiral. Corner landings every metre up, three steps between them; the well in the middle is open (mind the gap)
  const CR = [[IU0, IV0], [IU1 - LW, IV0], [IU1 - LW, IV1 - LW], [IU0, IV1 - LW]], SD = (IU1 - IU0 - 2 * LW) / 3;
  for (let k = 0; k < TOP; k++) {
    const q = k % 4, [cu, cv] = CR[q];
    if (k > 0) plat(ib, cu, cv, cu + LW, cv + LW, k, 0.12, C.grey, C.steel, C.dark);
    for (let s = 0; s < 3; s++) {
      const T = k + (s + 1) * 0.25, a = s * SD, b = a + SD;
      if (q === 0) plat(ib, IU0 + LW + a, IV0, IU0 + LW + b, IV0 + LW, T, 0.1, C.grey, C.steel, C.dark);
      else if (q === 1) plat(ib, IU1 - LW, IV0 + LW + a, IU1, IV0 + LW + b, T, 0.1, C.grey, C.steel, C.dark);
      else if (q === 2) plat(ib, IU1 - LW - b, IV1 - LW, IU1 - LW - a, IV1, T, 0.1, C.grey, C.steel, C.dark);
      else plat(ib, IU0, IV1 - LW - b, IU0 + LW, IV1 - LW - a, T, 0.1, C.grey, C.steel, C.dark);
    }
  }
  // a step from the roof up to the tower door
  box(o, UC - 0.9, 13.6, UC, 14.7, RF, RF + 0.22, C.conc); solid(UC - 0.9, 13.6, UC, 14.7, RF, RF + 0.22);
  // hoses hung to dry in the well
  box(ib, IU0 + LW, IV0 + LW + 0.55, IU1 - LW, IV0 + LW + 0.65, TOP - 0.5, TOP - 0.4, C.steel);
  for (let k = 0; k < 5; k++) { const u = IU0 + LW + 0.15 + k * 0.22; box(ib, u, IV0 + LW + 0.56, u + 0.09, IV0 + LW + 0.64, 2.2 + (k % 3) * 0.7, TOP - 0.5, k % 2 ? C.hose : C.red); }
  for (const y of [3.6, 7.6, 11.6]) lamp((IU0 + IU1) / 2, IV0 + 0.25, y, 0.6, 0.12);
  // the lookout: a deck (open where the stairs come up), a breast wall, corner posts, a red roof, the mast with its lamp
  plat(o, IU0, IV0, IU1, IV1 - LW, TOP, 0.2, C.conc); plat(o, IU0, IV1 - LW, IU0 + LW, IV1, TOP, 0.2, C.conc);
  wall('u', T0, UC, UD, TOP, TOP + 1.1, 2); wall('u', T1, UC, UD, TOP, TOP + 1.1, 2); wall('v', TA, IV0, IV1, TOP, TOP + 1.1, 2); wall('v', TB, IV0, IV1, TOP, TOP + 1.1, 2);
  for (const u of [UC, UD - TW]) for (const v of [TV0, TV1 - TW]) box(o, u, v, u + TW, v + TW, TOP + 1.1, TOP + 2.6, C.wall);
  box(o, UC - 0.3, TV0 - 0.3, UD + 0.3, TV1 + 0.3, TOP + 2.6, TOP + 2.85, C.red); solid(UC - 0.3, TV0 - 0.3, UD + 0.3, TV1 + 0.3, TOP + 2.6, TOP + 2.85);
  box(o, 15.96, 12.96, 16.04, 13.04, TOP + 2.85, TOP + 6, C.steel); box(bc, 15.88, 12.88, 16.12, 13.12, TOP + 6, TOP + 6.25, C.red);
  // on the main roof: the siren and a ventilation unit
  cyl(o, -7, 8, 0.12, RF, RF + 1.5, C.steel, 6); cyl(o, -7, 8, 0.45, RF + 1.5, RF + 1.85, C.yellow, 10); solid(-7.3, 7.7, -6.7, 8.3, RF, RF + 1.85);
  box(o, 6, 6, 8.2, 7.6, RF, RF + 0.9, C.steel); solid(6, 6, 8.2, 7.6, RF, RF + 0.9);

  // ================= the yard =================
  box(ap, UA - 0.5, -12.6, UB + 0.6, 0, -0.5, 0, C.asph); box(ap, 6.9, -12.6, 9.1, 0, -0.5, 0, C.conc); box(ap, UB + 0.6, -1.6, UC, 0, -0.5, 0, C.conc);
  for (const g of [G1, G2, G3]) for (let k = 0; k < 6; k++) fq(ap, g[0] + 0.2 + k * 0.72, -4.4, g[0] + 0.45 + k * 0.72, -0.9, 0.012, C.yellow);
  cyl(o, 11.6, -5, 0.07, 0, 9, C.white, 8); addCircle(wx(11.6, -5), wz(11.6, -5), 0.15, gy + 9).solidHole = true;
  box(o, 11.67, -5.02, 13.3, -4.98, 7.9, 8.9, C.blue); box(o, 12.1, -5.03, 12.32, -4.97, 7.9, 8.9, C.yellow); box(o, 11.67, -5.03, 13.3, -4.97, 8.3, 8.5, C.yellow);
  // the back yard: gravel, a red practice container, pallets, tyres, drums, concrete barriers, a ladder rack, bins and a few wall fittings
  box(ap, -19, VD + 0.03, 21, 19, -0.5, 0, C.gravel); box(ap, UD + 0.03, TV0 - 1, 21, VD + 0.03, -0.5, 0, C.gravel); box(ap, -19, 10, UA - 0.03, VD + 0.03, -0.5, 0, C.gravel);
  { const U0 = -17.6, U1 = -11.6, W0 = 16.45, W1 = 18.9, H = 2.6, mid = (W0 + W1) / 2;
    box(o, U0, W0, U1, W1, 0.12, H, C.cont); box(o, U0 - 0.04, W0 - 0.04, U1 + 0.04, W1 + 0.04, 0, 0.12, C.dark); box(o, U0 - 0.04, W0 - 0.04, U1 + 0.04, W1 + 0.04, H, H + 0.06, C.contD); solid(U0, W0, U1, W1, 0, H + 0.06);
    for (let k = 1; k < 15; k++) { const u = U0 + k * 0.4; box(o, u - 0.04, W0 - 0.02, u + 0.04, W0, 0.2, H - 0.06, C.contD); box(o, u - 0.04, W1, u + 0.04, W1 + 0.02, 0.2, H - 0.06, C.contD); }
    box(o, U0 - 0.03, mid - 0.02, U0, mid + 0.02, 0.2, H - 0.1, C.dark);   // the door end, facing west: two leaves with lock rods
    for (const d of [-0.75, -0.45, 0.45, 0.75]) box(o, U0 - 0.03, mid + d - 0.015, U0, mid + d + 0.015, 0.25, H - 0.15, C.steel);
    box(o, U0 - 0.04, mid - 0.2, U0, mid - 0.14, 1.0, 1.3, C.steel); box(o, U0 - 0.04, mid + 0.14, U0, mid + 0.2, 1.0, 1.3, C.steel); }
  for (const [u, v, n] of [[-9.0, 17.2, 3], [-7.6, 17.4, 2]]) { for (let k = 0; k < n; k++) { box(o, u, v, u + 1.2, v + 0.8, k * 0.15, k * 0.15 + 0.14, C.pal); box(o, u + 0.1, v + 0.02, u + 0.2, v + 0.78, k * 0.15 + 0.14, k * 0.15 + 0.15, C.woodD); } solid(u, v, u + 1.2, v + 0.8, 0, n * 0.15 + 0.5); }
  box(o, -8.9, 17.3, -7.9, 18.0, 0.45, 1.0, C.woodD); box(o, -7.5, 17.5, -6.9, 18.0, 0.3, 0.8, [0.78, 0.7, 0.55]);
  for (const [u, v, n] of [[19.4, 12.6, 5], [19.4, 13.6, 3]]) { for (let k = 0; k < n; k++) cyl(o, u, v, 0.42, k * 0.2, k * 0.2 + 0.19, C.dark, 10); solid(u - 0.4, v - 0.4, u + 0.4, v + 0.4, 0, n * 0.2); }
  for (const [u, v, c] of [[20.3, 17.4, C.red], [19.6, 17.9, C.blue], [20.4, 16.7, C.red]]) { cyl(o, u, v, 0.3, 0, 0.9, c, 10); solid(u - 0.28, v - 0.28, u + 0.28, v + 0.28, 0, 0.9); }
  for (const [u0, u1] of [[2.0, 4.2], [4.5, 6.7]]) { box(o, u0, 17.3, u1, 18.0, 0, 0.3, C.conc); box(o, u0, 17.42, u1, 17.88, 0.3, 0.8, C.conc); solid(u0, 17.3, u1, 18.0, 0, 0.8); }
  for (const u of [8.0, 10.0, 12.0]) box(o, u, 17.55, u + 0.1, 17.65, 0, 1.0, C.steel);
  for (const v of [17.45, 17.75]) box(o, 7.8, v, 12.6, v + 0.05, 1.0, 1.06, C.yellow);
  for (let k = 0; k <= 13; k++) { const u = 7.85 + k * 0.36; box(o, u, 17.47, u + 0.04, 17.78, 1.0, 1.06, C.yellow); }
  solid(7.8, 17.4, 12.6, 17.85, 0, 1.1);
  box(o, -18.6, 12.0, -17.5, 12.8, 0, 1.05, C.green); box(o, -18.65, 11.95, -17.45, 12.85, 1.05, 1.12, C.dark); solid(-18.65, 11.95, -17.45, 12.85, 0, 1.12);
  box(o, -18.6, 13.1, -17.5, 13.9, 0, 1.05, C.grey); box(o, -18.65, 13.05, -17.45, 13.95, 1.05, 1.12, C.dark); solid(-18.65, 13.05, -17.45, 13.95, 0, 1.12);
  box(o, UA - 0.3, 8.0, UA, 8.9, 0.3, 1.6, [0.62, 0.64, 0.62]); box(o, UA - 0.32, 8.05, UA - 0.3, 8.45, 0.4, 1.5, C.grey); box(o, UA - 0.32, 8.5, UA - 0.3, 8.85, 0.4, 1.5, C.grey); solid(UA - 0.32, 8.0, UA, 8.9, 0.3, 1.6);   // electrical cabinet
  box(o, UC, 5.2, UC + 0.8, 6.7, 0, 0.85, [0.72, 0.74, 0.72]); cyl(o, UC + 0.4, 5.95, 0.3, 0.85, 0.87, C.dark, 10); solid(UC, 5.2, UC + 0.8, 6.7, 0, 0.87);   // heat pump
  box(o, UC, 7.4, UC + 0.22, 8.1, 1.2, 2.0, [0.78, 0.78, 0.76]); box(o, UC + 0.22, 7.55, UC + 0.24, 7.95, 1.4, 1.8, C.dark); solid(UC, 7.4, UC + 0.22, 8.1, 1.2, 2.0);   // meter box
  box(o, UC + 0.2, 8.8, UC + 1.0, 10.8, 0, 0.9, C.woodD); for (let r = 0; r < 4; r++) for (let c = 0; c < 8; c++) box(o, UC + 1.0, 8.85 + c * 0.24, UC + 1.02, 8.99 + c * 0.24, 0.07 + r * 0.22, 0.2 + r * 0.22, C.pal); solid(UC + 0.2, 8.8, UC + 1.0, 10.8, 0, 0.9);   // wood pile
  cyl(o, 19.6, 6.1, 0.04, 0, 2.5, C.steel, 6); addCircle(wx(19.6, 6.1), wz(19.6, 6.1), 0.1, gy + 2.5).solidHole = true;   // assembly point sign
  box(o, 19.15, 6.07, 20.05, 6.13, 1.6, 2.5, C.green); box(o, 19.3, 6.05, 19.9, 6.07, 1.75, 2.35, C.white); box(o, 19.55, 6.04, 19.65, 6.05, 1.85, 2.25, C.green); box(o, 19.4, 6.04, 19.8, 6.05, 1.99, 2.11, C.green);
  // clear the lot of trees, then plant the station's own bushes and street furniture
  const [bx0, bz0, bx1, bz1] = R(UA - 3, -13, UD + 3, VD + 3);
  for (let k = veg.length - 1; k >= 0; k--) { const p = veg[k]; if (p.x > bx0 && p.x < bx1 && p.z > bz0 && p.z < bz1) veg.splice(k, 1); }
  const yawF = Math.atan2(fx, fz), prop = (type, u, v, yaw = 0, s = 1) => veg.push({ type, x: wx(u, v), z: wz(u, v), yaw: yawF + yaw, s, y: gy, mine: true });
  for (const u of [3.4, 4.6, 5.6, 10.6, 11.8]) prop('bush', u, -0.9, u, 0.8);
  prop('hydrant', 4.2, -11.2); prop('bench', 12.6, -2.6, Math.PI); prop('streetlight', UA - 1.6, -11.5, 0, 0.9); prop('streetlight', UC + 1, -11.5, 0, 0.9); prop('trash_can', 9.6, -1.2);

  // ================= meshes, colliders for rays =================
  const add = (g, m, cast) => { if (!g.p.length) return null; const me = new THREE.Mesh(g.build(), m); me.matrixAutoUpdate = false; me.userData.int = 1; me.castShadow = !!cast; me.receiveShadow = true; scene.add(me); return me; };
  add(o, mats.o, true); add(ib, mats.i); add(gl, mats.g); add(em, mats.e); add(bc, mats.b); add(sg, mats.s); add(ap, mats.a);
  const [ax0, az0, ax1, az1] = R(UA - 1, -2, UD + 1, VD + 1); addThin([ax0, gy - 1, az0, ax1, gy + TOP + 7, az1], thin);
  S.box = [ax0, az0, ax1, az1]; S.W = (u, v) => [wx(u, v), wz(u, v)]; S.yaw = yawF; S.inside = false;
}

export function buildFireStations(scene) {
  if (!FIRE_STATIONS.length) return; mats = materials();
  for (const S of FIRE_STATIONS) { try { build(S, scene); built.push(S); } catch (e) { console.error('brandstation', e); } }
  G.fireStations = built;
}
// the two fire vans: parked in the open bays, nose out
function park() {
  for (const S of built) for (const [u, v] of [[-7.1, 7.5], [-1.5, 5.2]]) { const [x, z] = S.W(u, v), c = new Vehicle('van', x, z, S.yaw, 0xc41e1e); c.fire = true; G.vehicles.push(c); }
}
let parked = false, blink = 0;
export function updateFireStations(dt) {
  if (!built.length) return;
  if (!parked) { parked = true; try { park(); } catch (e) { console.error('brandstation: vans', e); } }
  const p = G.player, n = G.night || 0;
  mats.e.emissiveIntensity = lerp(0.6, 2.4, n); mats.i.color.setScalar(lerp(1, 0.8, n));
  blink += dt; mats.b.emissiveIntensity = n > 0.2 && blink % 1.6 < 0.8 ? 5 : 0.4;
  if (!p || p.vehicle) return;
  for (const S of built) {
    const b = S.box, ins = p.pos.x > b[0] && p.pos.x < b[2] && p.pos.z > b[1] && p.pos.z < b[3];
    if (ins && !S.inside && G.hud) G.hud.msg(S.name);
    S.inside = ins; if (!ins) continue;
    // the pole: close to it and in the air between the floors, you slide instead of falling
    const dx = p.pos.x - S.pole[0], dz = p.pos.z - S.pole[1], h = p.pos.y - S.y;
    if (!p.onGround && !p.rag && h > 0.15 && h < F1 + 0.1 && dx * dx + dz * dz < 0.8 && p.vy < -4.2) p.vy = -4.2;
  }
}
