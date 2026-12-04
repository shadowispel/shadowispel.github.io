// The 22 cars from Fjällracet (the arcade racer by the same author) as ordinary FRIZON cars.
// js/carmodel.js builds each car's parts at load time; this file turns them into a template in exactly the layout of a car .glb
// (body, door_l, door_r, wheel_fl/fr/rl/rr, materials named paint / glass / trim / chrome / headlight / taillight / plate /
// interior / tire / rim), so js/assets.js treats it like any other car (material tweaks, mergeVehicle, info, makeVehicleMesh)
// and js/damage.js can dent, shatter and tear it apart. It also adds what the racer never needed: doors cut out of the shell
// (hinged at the front edge, with an inner panel), a cabin (floor, seats, rear bench, dashboard, steering wheel, headliner)
// and the driver's seat position. Handling, prices and where they turn up in the world are here too.
import { THREE, clamp } from './util.js';
import { CAR_DEFS, buildCarParts, buildWheelGeo, prep, seamsOf } from './carmodel.js';

// ---------------- the cars: [id, name (maker + model), class, Fjällracet top speed m/s, accel, grip, mass, drift, price kr] ----------------
const FJ = [
  ['viggen', 'Vinda Kvick 1.6', 'Kompakt', 56, 9.6, 14.6, 1.0, 1.0, 52000],
  ['algen', 'Norden Saga Kombi T5', 'Kompakt', 56.5, 8.6, 15.0, 1.5, 0.9, 50000],
  ['pixel', 'Pella Myra 1.0T', 'Kompakt', 53, 10.0, 15.4, 0.75, 1.1, 46000],
  ['blixten', 'Kestrel RS4', 'Sport', 61, 11.6, 16.2, 0.85, 1.05, 180000],
  ['falk', 'Aurea Falk Roadster', 'Sport', 60, 11.2, 16.6, 0.8, 1.1, 150000],
  ['kaze', 'Hoshi Kaze RS', 'Sport', 62, 11.0, 15.8, 0.95, 1.4, 170000],
  ['vraken', 'Norden V8 GT', 'Muskel', 65, 10.8, 14.2, 1.35, 1.45, 175000],
  ['bison', 'Bergman Bison 440', 'Muskel', 64, 11.4, 13.8, 1.5, 1.5, 165000],
  ['aska', 'Stålberg Åska SS', 'Muskel', 66.5, 11.8, 15.0, 1.4, 1.35, 230000],
  ['lodjuret', 'Kestrel Lodjur R4', 'Rally', 58.5, 10.6, 15.4, 1.05, 1.25, 110000],
  ['tempesta', 'Ferro Tempesta S4', 'Rally', 61, 12.2, 15.6, 0.95, 1.3, 195000],
  ['vega', 'Vega 1600 Classic', 'Klassiker', 51, 8.0, 13.6, 1.1, 1.3, 35000],
  ['ankar', 'Ankar Sorella Coupé', 'Klassiker', 54, 8.8, 14.2, 1.05, 1.2, 48000],
  ['kupol', 'Kupol 600 Bubbla', 'Klassiker', 47, 8.2, 14.8, 0.6, 1.15, 30000],
  ['fjallbjorn', 'Bergman Fjällbjörn 4x4', 'Terräng', 52, 9.0, 14.6, 1.7, 0.95, 80000],
  ['timmer', 'Stålberg Timmer XL', 'Terräng', 54, 9.4, 14.2, 1.75, 1.1, 85000],
  ['spark', 'Lumi Spark e', 'El', 55, 11.0, 15.2, 1.05, 0.9, 65000],
  ['aurora', 'Lumi Aurora GT', 'El', 64, 13.0, 16.0, 1.3, 0.95, 260000],
  ['ion', 'Kvarts Ion-S', 'El', 68, 14.0, 17.0, 1.2, 1.0, 450000],
  ['norrsken', 'Norrsken Prototyp X1', 'Super', 70, 13, 17.2, 1.1, 1.15, 520000],
  ['valkyria', 'Aurea Valkyria V12', 'Super', 71, 12.6, 16.8, 1.2, 1.2, 420000],
  ['stormfagel', 'Kestrel Stormfågel RSR', 'Super', 68, 12.8, 17.8, 1.0, 1.05, 380000],
];
export const RC_IDS = FJ.map(f => f[0]);
const OFF = { Terräng: 0.9, Rally: 0.8, Kompakt: 0.5, Klassiker: 0.45, El: 0.45, Sport: 0.4, Muskel: 0.4, Super: 0.35 };
// FRIZON scale: top speed 47..71 -> max 33..70 m/s (the everyday cars; the fast ones: TOP below), accel 8..14 -> acc 7..18, grip 13.6..17.8 -> 6.3..9.7 minus a bit for cars that like to drift;
// seat / roof / pass are filled in from the built model (buildRaceCar)
export const RC_SPECS = {}, RC_PRICE = {}, RC_SELL = {};
// The fast ones are a level above FRIZON's own cars: the speed they really reach on a straight road, km/h (the old sports car does about 175).
// A car levels off where its pull acc * (1 - v / max) meets the rolling drag 0.1 * v (js/vehicles.js), so max is solved from that; the four
// fastest also pull harder so they get there in about a kilometre.
const TOP = { norrsken: 310, ion: 300, valkyria: 295, stormfagel: 280, aurora: 250, aska: 235, vraken: 215, tempesta: 215, kaze: 212, bison: 210, blixten: 208, falk: 200, lodjuret: 185 };
const PULL = { norrsken: 1.25, ion: 1.25, valkyria: 1.25, stormfagel: 1.25 };
for (const [id, name, klass, top, accel, grip, mass, drift, price] of FJ) {
  const D = CAR_DEFS[id], m = 0.5 + 0.75 * mass, r2 = n => Math.round(n * 100) / 100, acc = r2((7 + (accel - 8) * 11 / 6) * (PULL[id] || 1));
  RC_SPECS[id] = { seat: [0.36, 0.45, 0], model: 'rc_' + id, kind: 'car', max: r2(TOP[id] ? 1 / (3.6 / TOP[id] - 0.1 / acc) : 33 + (top - 47) * 37 / 24), acc,
    grip: r2(clamp(6.3 + (grip - 13.6) * 0.8 - Math.max(0, drift - 1) * 1.6, 5.5, 9.7)), off: id === 'algen' ? 0.55 : OFF[klass], hp: Math.round(55 + 50 * mass), r: r2(clamp(D.L * 0.4, 1.3, 2.15)),
    mass: r2(m), cam: r2(clamp(7.5 + (D.L - 4.6) * 1.5 + (D.offroad ? 0.5 : 0), 6.5, 9.5)), name, klass };
  RC_PRICE[id] = price; RC_SELL[id] = Math.round(price * 0.0267 / 100) * 100;
}

// ---------------- where they turn up: a share of the parked / passing cars of a type becomes one of these ----------------
const MIX = {
  sedan: [0.6, { viggen: 5, algen: 4, pixel: 4, spark: 3, vega: 1.5, ankar: 1, kupol: 1 }],
  suv: [0.55, { fjallbjorn: 3, algen: 2, lodjuret: 1 }],
  pickup: [0.5, { timmer: 4, fjallbjorn: 1 }],
  sport: [0.75, { blixten: 4, falk: 3, kaze: 3, aurora: 2.5, tempesta: 1.5, ion: 1, valkyria: 0.8, norrsken: 0.7, stormfagel: 0.7 }],
  muscle: [0.65, { vraken: 3, bison: 3, aska: 3 }],
};
const COUNTRY = {   // out of town: more off-roaders, rally cars and old classics
  sedan: [0.6, { viggen: 3, algen: 4, pixel: 2, spark: 1, vega: 2, ankar: 1, kupol: 1, lodjuret: 1.5 }],
  suv: [0.65, { fjallbjorn: 4, lodjuret: 2, algen: 1, tempesta: 0.6 }],
  pickup: [0.6, { timmer: 4, fjallbjorn: 2 }],
  sport: [0.75, { lodjuret: 3, tempesta: 2, falk: 2, blixten: 2, kaze: 2, aurora: 1, valkyria: 0.7, norrsken: 0.6, stormfagel: 0.6, ion: 0.8 }],
  muscle: [0.65, { vraken: 3, bison: 3, aska: 3 }],
};
// type: an ordinary FRIZON type, u: a number in [0, 1) (Math.random() for traffic, rcHash(x, z) for parked cars so every player
// sees the same car in the same spot), country: out of town. Returns the type to spawn.
export function rcMix(type, u, country = false) {
  const m = (country ? COUNTRY : MIX)[type]; if (!m || u >= m[0]) return type;
  let w = 0; for (const k in m[1]) w += m[1][k];
  let t = u / m[0] * w; for (const k in m[1]) { t -= m[1][k]; if (t < 0) return k; }
  return type;
}
export function rcHash(x, z) {   // integer mix of the spot (10 cm grid): evenly spread even for parking bays on a regular grid
  let h = Math.imul(Math.round(x * 10), 0x27d4eb2d) ^ Math.imul(Math.round(z * 10), 0x165667b1);
  h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296;
}

// ---------------- materials (named like the ones in the car .glb files; js/assets.js tweaks them by name) ----------------
const named = (name, color, o = {}) => { const m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, ...o }); m.name = name; return m; };
let MAT = null;
const rimMats = new Map();
function mats() {
  return MAT ||= { paint: named('paint', 0xaa3333), glass: named('glass', 0x1a2630), trim: named('trim', 0x141518, { roughness: 0.6 }), chrome: named('chrome', 0xd8dce2),
    head: named('headlight', 0xf2f4fa, { roughness: 0.2 }), tail: named('taillight', 0x7a0a08, { roughness: 0.25 }), plate: named('plate', 0xe8e8e2, { roughness: 0.4 }),
    stripe: named('stripe', 0xf2f2ee, { roughness: 0.35 }), interior: named('interior', 0x3b3733, { roughness: 0.85, metalness: 0 }), tire: named('tire', 0x1a1a1c, { roughness: 0.9, metalness: 0 }) };
}
function rimMat(color, painted) {
  const k = color + (painted ? 'p' : ''); let m = rimMats.get(k);
  if (!m) { m = painted ? named('rim_painted', color, { roughness: 0.45, metalness: 0.3 }) : named('rim', color); rimMats.set(k, m); }
  return m;
}

// ---------------- geometry helpers ----------------
const BOX = (x0, x1, y0, y1, z0, z1) => new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
// a bucket of triangles: flat position / normal arrays (non-indexed)
class Bucket { constructor() { this.p = []; this.n = []; } }
function bucket(node, k) { return node[k] ||= new Bucket(); }
function pushTri(b, P, N, i) { for (let e = 0; e < 3; e++) { const j = (i + e) * 3; b.p.push(P[j], P[j + 1], P[j + 2]); b.n.push(N[j], N[j + 1], N[j + 2]); } }
function pushGeo(b, g) { g = prep(g); const P = g.attributes.position.array, N = g.attributes.normal.array; for (let i = 0; i < P.length; i++) { b.p.push(P[i]); b.n.push(N[i]); } }
function toMesh(b, mat, ox = 0, oy = 0, oz = 0) {
  const g = weld(b.p, b.n, ox, oy, oz);
  const m = new THREE.Mesh(g, mat); m.name = mat.name; return m;
}

// triangle soup -> indexed geometry (shared corners welded: about a third of the vertices; much faster than mergeVertices)
function weld(p, n, ox, oy, oz) {
  const nv = p.length / 3, idx = new Uint32Array(nv), P = new Float32Array(p.length), N = new Float32Array(p.length), Q = new Int32Array(nv * 6), next = new Int32Array(nv), map = new Map(); let m = 0;
  for (let i = 0; i < nv; i++) {
    const j = i * 3, qx = Math.round((p[j] - ox) * 1e4), qy = Math.round((p[j + 1] - oy) * 1e4), qz = Math.round((p[j + 2] - oz) * 1e4), nx = Math.round(n[j] * 100), ny = Math.round(n[j + 1] * 100), nz = Math.round(n[j + 2] * 100);
    const key = (Math.imul(qx, 73856093) ^ Math.imul(qy, 19349663) ^ Math.imul(qz, 83492791) ^ Math.imul(nx, 2654435761) ^ Math.imul(ny, 40503) ^ Math.imul(nz, 97)) | 0;
    const head = map.get(key); let c = head === undefined ? -1 : head;
    while (c >= 0) { const o = c * 6; if (Q[o] === qx && Q[o + 1] === qy && Q[o + 2] === qz && Q[o + 3] === nx && Q[o + 4] === ny && Q[o + 5] === nz) break; c = next[c]; }
    if (c < 0) {
      c = m++; const o = c * 6, q = c * 3; Q[o] = qx; Q[o + 1] = qy; Q[o + 2] = qz; Q[o + 3] = nx; Q[o + 4] = ny; Q[o + 5] = nz;
      P[q] = p[j] - ox; P[q + 1] = p[j + 1] - oy; P[q + 2] = p[j + 2] - oz; N[q] = n[j]; N[q + 1] = n[j + 1]; N[q + 2] = n[j + 2];
      next[c] = head === undefined ? -1 : head; map.set(key, c);
    }
    idx[i] = c;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P.slice(0, m * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(N.slice(0, m * 3), 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// ---------------- one car ----------------
// Builds T['rc_<id>']: a Group with body, door_l, door_r and the four wheels, and fills in RC_SPECS[id].seat / roof / pass.
export function buildRaceCar(id) {
  const P = buildCarParts(id), S = P.S, D = P.D, cab = S.cab, open = !!D.open, M = mats(), F = D.feat || {}, sp0 = RC_SPECS[id];
  const [zr, zf] = seamsOf(D).door;                     // the front door, rear and front edge
  const foot = open ? { z0: F.cockpit[0], z1: F.cockpit[1], k: 0.78 } : { z0: cab.zA, z1: cab.zE, k: D.cabW ?? 0.9 };   // cabin footprint (opening in the shell's top)
  const hbF = z => S.hwBase(z) * foot.k, yb = D.by + 0.08, roofAt = z => open ? 9 : cab.roofF(z);
  const N = { body: {}, door_l: {}, door_r: {} }, side = x => x > 0 ? N.door_l : N.door_r;
  const hx = [0, 0], c = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  const inDoor = z => z > zr + 0.004 && z < zf - 0.004;
  // 1. sort every triangle of the shell, the cabin and the details into body / left door / right door (or drop it)
  for (const k in P.parts) {
    const mat = M[k]; if (!mat) continue;
    for (const part of P.parts[k]) {
      const g = prep(part.g), Pa = g.attributes.position.array, Na = g.attributes.normal.array, nt = Pa.length / 9;
      let whole = null;
      if (!part.tag) {   // a detail: small ones go with the door as a whole (mirror, handle), long ones (side strips) are cut like the shell
        g.computeBoundingBox(); const bb = g.boundingBox; bb.getCenter(c);
        if (bb.max.z - bb.min.z < (zf - zr) * 0.8) whole = c.z > zr + 0.01 && c.z < zf - 0.01 && Math.abs(c.x) > hbF(c.z) - 0.05 && c.y > yb && c.y < roofAt(c.z) - 0.05 ? side(c.x) : N.body;
      }
      if (whole) { for (let t = 0; t < nt; t++) pushTri(bucket(whole, k), Pa, Na, t * 3); continue; }
      for (let t = 0; t < nt; t++) {
        const o = t * 9; c.set((Pa[o] + Pa[o + 3] + Pa[o + 6]) / 3, (Pa[o + 1] + Pa[o + 4] + Pa[o + 7]) / 3, (Pa[o + 2] + Pa[o + 5] + Pa[o + 8]) / 3);
        a.set(Pa[o + 3] - Pa[o], Pa[o + 4] - Pa[o + 1], Pa[o + 5] - Pa[o + 2]); b.set(Pa[o + 6] - Pa[o], Pa[o + 7] - Pa[o + 1], Pa[o + 8] - Pa[o + 2]); a.cross(b).normalize();
        if (part.tag === 'shell' && a.y > 0.3 && c.z > foot.z0 && c.z < foot.z1) {   // the lid over the cabin goes: cut back to the cabin's base line
          const sg = Math.sign(c.x) || 1; let n = 0;
          for (let e = 0; e < 3; e++) { const j = o + e * 3, w = hbF(Pa[j + 2]) - 0.012; if (Pa[j] * sg < w) { Pa[j] = sg * w; n++; } }
          if (n === 3) continue;
          if (n) { c.x = (Pa[o] + Pa[o + 3] + Pa[o + 6]) / 3; a.set(Pa[o + 3] - Pa[o], Pa[o + 4] - Pa[o + 1], Pa[o + 5] - Pa[o + 2]); b.set(Pa[o + 6] - Pa[o], Pa[o + 7] - Pa[o + 1], Pa[o + 8] - Pa[o + 2]); if (a.cross(b).length() < 1e-6) continue; }
        }
        const ax = Math.abs(c.x); let dst = N.body;
        if (part.tag === 'cab') { if (inDoor(c.z) && a.x * Math.sign(c.x) > 0.3 && c.y < roofAt(c.z) - 0.05) dst = side(c.x); }
        else if (inDoor(c.z) && ax > hbF(c.z) - 0.02 && c.y > yb && c.y < roofAt(c.z) - 0.05) dst = side(c.x);
        if (dst !== N.body && part.tag === 'shell') for (let e = 0; e < 3; e++) { const i = c.x > 0 ? 0 : 1; hx[i] = Math.max(hx[i], Math.abs(Pa[o + e * 3])); }
        pushTri(bucket(dst, k), Pa, Na, t * 3);
        if (part.tag === 'cab' && dst === N.body && !open && k === 'paint' && a.y > 0.4) {   // headliner / pillar lining: the roof seen from inside
          const bi = bucket(N.body, 'interior');
          for (const e of [0, 2, 1]) { const j = o + e * 3; bi.p.push(Pa[j] - Na[j] * 0.025, Pa[j + 1] - Na[j + 1] * 0.025, Pa[j + 2] - Na[j + 2] * 0.025); bi.n.push(-Na[j], -Na[j + 1], -Na[j + 2]); }
        }
      }
    }
  }
  for (const g of P.plates) pushGeo(bucket(N.body, 'plate'), g);
  // 2. the cabin: floor, dashboard / bulkhead, side linings, rear wall, seats, rear bench, steering wheel
  const I = bucket(N.body, 'interior'), add = g => pushGeo(I, g), Tr = bucket(N.body, 'trim');
  const minTop = (z0, z1) => { let m = 9; for (let k = 0; k <= 6; k++) m = Math.min(m, S.topF(z0 + (z1 - z0) * k / 6)); return m; };
  let zPk = 0, yPk = 0; if (!open) for (let z = foot.z0; z < foot.z1; z += 0.05) if (cab.roofF(z) > yPk) { yPk = cab.roofF(z); zPk = z; }
  const yF = D.by + (open ? 0.1 : clamp(yPk - D.by - 1.05, 0, 0.1)), zRear = foot.z0;   // floor (lower in the low cars)
  const dashR = open ? foot.z1 : Math.max(zr + 0.6, cab.zE - 0.5), dashF = Math.max(foot.z1, zf) + 0.03;
  // the driver's hips: under the highest part of the roof (the head ends up above them), behind the wheel, inside the door opening
  const zs = Math.max(clamp(open ? dashR - 0.62 : zPk, zr + 0.1, Math.min(dashR - 0.58, zf - 0.3)), zRear + 0.45), xs = clamp(hbF(zs) * 0.5, 0.3, 0.42), seatY = yF + (open ? 0.13 : clamp((yPk - D.by - 1.0) * 0.6, 0.05, 0.13));   // (thinner bucket seats in the low cars)
  const wF = hbF(dashR) - 0.01;
  add(BOX(-wF, wF, yF - 0.08, open ? minTop(dashR, dashF) - 0.03 : minTop(dashR, foot.z1) - 0.025, dashR, dashF));   // dashboard + bulkhead
  add(BOX(-hbF(zs) + 0.02, hbF(zs) - 0.02, D.by + 0.02, yF, zRear, dashR));   // floor
  // the seated driver's feet end about 0.43 m below the seat height, under the body (as in FRIZON's own cars); where the body
  // sits high (off-roaders, the rally car) a dark skid plate under the footwells keeps them out of sight
  const fy = Math.max(0.07, seatY - 0.46);
  if (D.by > 0.25) pushGeo(Tr, BOX(-xs - 0.28, xs + 0.28, fy, D.by + 0.03, zs + 0.1, Math.min(zs + 0.68, dashF)));
  for (const s of [-1, 1]) {
    if (zr - zRear > 0.05) { const w = Math.min(hbF(zRear), hbF(zr)); add(BOX(s * (w - 0.06), s * (w - 0.005), yF, minTop(zRear, zr) - 0.02, zRear, zr)); }
    // seats: cushion + backrest (leant back)
    const x = s * xs, back = clamp(roofAt(zs - 0.35) - 0.12 - (seatY + 0.02), 0.35, 0.72);
    add(BOX(x - 0.24, x + 0.24, yF, seatY + 0.07, zs - 0.28, zs + 0.24));
    add(BOX(-0.23, 0.23, 0, back, -0.06, 0.06).rotateX(-0.22).translate(x, seatY + 0.02, zs - 0.3));
  }
  // rear seats only where there is room and head room (never in the mid-engined cars); otherwise a bulkhead right behind the
  // front seats and a deck behind it (luggage shelf, or the engine cover under the rear window of a mid-engined car)
  const mid = sp0.klass === 'Super' || id === 'tempesta' || id === 'ion', zb = Math.max(zRear + 0.38, zs - 0.95);
  const bench = !open && !mid && zs - 0.42 - (zRear + 0.06) > 0.6 && (D.doors === 4 || roofAt(zb - 0.1) - (yF + 0.18) > 0.6);
  const zw = bench ? zRear : Math.max(zRear, zs - 0.55), rw = hbF(zw) - 0.01;
  add(BOX(-rw, rw, yF, minTop(zw, zw + 0.1) - 0.02, zw, zw + 0.06));   // rear wall / bulkhead
  if (zw - zRear > 0.1) { const w = Math.min(hbF(zRear), hbF(zw)) - 0.01; pushGeo(mid ? Tr : I, BOX(-w, w, yF, minTop(zRear, zw) - (mid ? 0.1 : 0.16), zRear, zw)); }
  if (bench) {
    const w = hbF(zb) - 0.08, back = clamp(roofAt(zb - 0.3) - 0.14 - (yF + 0.15), 0.3, 0.62);
    add(BOX(-w, w, yF, yF + 0.18, zb - 0.26, zb + 0.24)); add(BOX(-w, w, 0, back, -0.06, 0.06).rotateX(-0.2).translate(0, yF + 0.13, zb - 0.3));
  }
  // steering wheel on the column, in front of the driver (FRIZON drives on the right: the driver sits on the left, +x)
  const wy = seatY + 0.42, wz = zs + 0.5;
  pushGeo(Tr, new THREE.TorusGeometry(0.17, 0.02, 5, 14).rotateX(0.45).translate(xs, wy, wz));   // (top leans away from the driver)
  pushGeo(Tr, new THREE.CylinderGeometry(0.025, 0.03, 0.45, 6).rotateX(PI2 + 0.45).translate(xs, wy - 0.098, wz + 0.2));
  pushGeo(Tr, new THREE.BoxGeometry(0.3, 0.03, 0.03).rotateX(0.45).translate(xs, wy, wz));
  // 3. the doors: hinge at the front edge on the outer skin, inner panel + end caps so an open door has some thickness
  const nodes = {};
  for (const [name, s, i] of [['door_l', 1, 0], ['door_r', -1, 1]]) {
    const B = N[name]; if (!B.paint) continue;
    const xo = hx[i] || S.hwBase((zr + zf) / 2), top = minTop(zr, zf), hy = (yb + top) / 2, xi = Math.min(hbF(zr), hbF(zf)), Ii = bucket(B, 'interior');
    let skin = 9; for (const z of [zr + 0.03, zf - 0.03]) for (let k = 0; k <= 4; k++) skin = Math.min(skin, S.sideX(yb + 0.04 + (top - yb - 0.1) * k / 4, z));
    pushGeo(Ii, BOX(s * (xi - 0.075), s * (xi - 0.015), yb + 0.03, top - 0.03, zr + 0.015, zf - 0.015));   // inner panel
    pushGeo(Ii, BOX(s * (xi - 0.13), s * (xi - 0.07), yb + 0.26, yb + 0.31, zr + 0.1, zf - 0.25));          // arm rest
    for (const z of [zr + 0.02, zf - 0.02]) pushGeo(Ii, BOX(s * (xi - 0.075), s * (skin - 0.012), yb + 0.03, top - 0.04, z - 0.01, z + 0.01));   // end caps
    const g = new THREE.Group(); g.name = name; g.position.set(s * xo, hy, zf);
    for (const k in B) g.add(toMesh(B[k], k === 'interior' ? M.interior : M[k], s * xo, hy, zf));
    nodes[name] = g;
  }
  // 4. assemble: body, doors, wheels
  const root = new THREE.Group(); root.name = 'rc_' + id;
  const body = new THREE.Group(); body.name = 'body'; root.add(body);
  for (const k in N.body) body.add(toMesh(N.body[k], k === 'interior' ? M.interior : M[k]));
  for (const n of ['door_l', 'door_r']) if (nodes[n]) root.add(nodes[n]);
  const wg = buildWheelGeo(id), WP = prep(wg), wp = WP.attributes.position.array, wn = WP.attributes.normal.array, wu = WP.attributes.uv.array, rim = rimMat(D.rimColor, !!D.rimPainted);
  const wb = { tire: new Bucket(), rim: new Bucket(), chrome: new Bucket() };
  for (let t = 0; t < wp.length / 9; t++) { const u = wu[t * 6]; pushTri(u < 1 / 3 ? wb.tire : u < 2 / 3 ? wb.rim : wb.chrome, wp, wn, t * 3); }
  for (const [name, s, i] of [['wheel_fl', 1, 0], ['wheel_fr', -1, 0], ['wheel_rl', 1, 1], ['wheel_rr', -1, 1]]) {
    const w = new THREE.Group(); w.name = name; w.position.set(s * P.wheelX[i], D.r, S.wz[i]);
    const inner = new THREE.Group(); if (s < 0) inner.rotation.y = Math.PI;   // rim face outwards
    inner.add(toMesh(wb.tire, M.tire), toMesh(wb.rim, rim), toMesh(wb.chrome, M.chrome)); w.add(inner); root.add(w);
  }
  // 5. what the rest of the game needs to know
  const sp = RC_SPECS[id];
  sp.seat = [Math.round(xs * 1000) / 1000, Math.round(seatY * 1000) / 1000, Math.round(zs * 1000) / 1000];
  if (!open) sp.roof = Math.round((roofAt(zs) - (roofAt(zs) - seatY < 0.95 ? 0.06 : 0)) * 100) / 100;   // (a low roof: the driver leans back a bit more, see Vehicle.recline)
  sp.pass = [[-xs, seatY, zs], ...(bench ? [[xs, seatY, zb], [-xs, seatY, zb]] : [])];   // online passengers (js/online.js)
  root.userData.boot = !open && !P.isHatch && !F.bed && D.roof[0][0] + S.hl > 0.45 ? 1 : 0;   // a separate boot lid (js/damage.js)
  if (open) root.userData.cabR = foot.z0;   // the roadster's cockpit reaches further back than its windscreen
  return root;
}
const PI2 = Math.PI / 2;
