import { groundY } from './terrain.js';

// Static colliders in a spatial hash: boxes (axis aligned) and circles, each with a top height.
const CG = 64, grid = new Map();
const key = (ix, iz) => (ix + 512) * 2048 + (iz + 512);
function put(c, x0, z0, x1, z1) {
  for (let iz = Math.floor(z0 / CG); iz <= Math.floor(z1 / CG); iz++) for (let ix = Math.floor(x0 / CG); ix <= Math.floor(x1 / CG); ix++) {
    const k = key(ix, iz); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(c);
  }
}
export function addBox(x0, z0, x1, z1, top) { const c = { box: true, x0, z0, x1, z1, top, dead: false }; put(c, x0, z0, x1, z1); return c; }
export function addCircle(x, z, r, top, meta) { const c = { box: false, x, z, r, top, meta, dead: false }; put(c, x - r, z - r, x + r, z + r); return c; }
// Oriented box (the Gnesta world: real house footprints are not axis aligned). x, z = centre, hx / hz = half sizes along the box's own
// axes, yaw turns local +x towards (cos yaw, sin yaw) in the x-z plane. It also carries a bounding radius r, so code that only knows
// boxes and circles sees it as a circle. roof: the flat top can be stood on.
export function addOBox(x, z, hx, hz, yaw, top, roof = false, meta) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw), ex = Math.abs(cs) * hx + Math.abs(sn) * hz, ez = Math.abs(sn) * hx + Math.abs(cs) * hz;
  const c = { box: false, ob: true, x, z, r: Math.hypot(hx, hz), hx, hz, cs, sn, top, roof, meta, dead: false }; put(c, x - ex, z - ez, x + ex, z + ez); return c;
}
const inOB = (c, x, z) => { const dx = x - c.x, dz = z - c.z; return Math.abs(dx * c.cs + dz * c.sn) < c.hx && Math.abs(dz * c.cs - dx * c.sn) < c.hz; };
// Walk-in rooms (js/interiors.js): a hole { x0,z0,x1,z1,y0,y1 } switches off the building boxes it overlaps for points inside it
// (the room's own walls are ordinary boxes added afterwards); thin boxes are the room walls / ceiling, tested exactly by rays.
export function addHole(x0, z0, x1, z1, y0, y1) {
  const h = { x0, z0, x1, z1, y0, y1, off: false };
  for (let iz = Math.floor(z0 / CG); iz <= Math.floor(z1 / CG); iz++) for (let ix = Math.floor(x0 / CG); ix <= Math.floor(x1 / CG); ix++) { const a = grid.get(key(ix, iz)); if (a) for (const c of a) if (c.box && !c.solidHole && c.x0 < x1 && c.x1 > x0 && c.z0 < z1 && c.z1 > z0) { c.holes ||= []; if (!c.holes.includes(h)) c.holes.push(h); } }
  return h;
}
// damage holes (js/destruct.js) are switched off again when the hole is repaired
export function removeHole(h) { h.off = true; }
// every collider whose bounds come within r of (x, z) (rare queries: allocates)
export function collidersNear(x, z, r, out = []) {
  for (let iz = Math.floor((z - r) / CG); iz <= Math.floor((z + r) / CG); iz++) for (let ix = Math.floor((x - r) / CG); ix <= Math.floor((x + r) / CG); ix++) { const a = grid.get(key(ix, iz)); if (a) for (const c of a) { if (out.includes(c)) continue; if (c.box ? x > c.x0 - r && x < c.x1 + r && z > c.z0 - r && z < c.z1 + r : (c.x - x) ** 2 + (c.z - z) ** 2 < (r + c.r) ** 2) out.push(c); } }
  return out;
}
const inHole = (c, x, y, z) => { for (const h of c.holes) if (!h.off && x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1 && y >= h.y0 && y < h.y1) return true; return false; };
const thin = [];   // groups { b: [x0,y0,z0,x1,y1,z1], boxes: [[x0,y0,z0,x1,y1,z1], ...] }
// m: a turned group (js/brandstation.js off the axes): b and boxes are in its own frame, origin m.x, m.z, own x axis (m.cs, m.sn)
export function addThin(b, boxes, m) { thin.push({ b, boxes, m }); }
// slab test: entry distance of the ray into box B within [0, maxD] (maxD if missed)
function slab(B, ox, oy, oz, dx, dy, dz, maxD) {
  let t0 = 0, t1 = maxD;
  for (let k = 0; k < 3; k++) {
    const o = k === 0 ? ox : k === 1 ? oy : oz, d = k === 0 ? dx : k === 1 ? dy : dz, lo = B[k], hi = B[k + 3];
    if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return maxD; continue; }
    let a = (lo - o) / d, b = (hi - o) / d; if (a > b) { const t = a; a = b; b = t; }
    if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return maxD;
  }
  return t0;
}
// a box standing upright, turned to face (fx, fz) about (cx, cz): local x along (fz, -fx) from x0 to x1, local z along F from z0 to z1,
// y from y0 to y1 (vehicles, train carriages). Entry distance of the ray within [0, maxD], maxD if missed.
const OB = [0, 0, 0, 0, 0, 0];
export function rayOBox(ox, oy, oz, dx, dy, dz, cx, cz, fx, fz, x0, x1, y0, y1, z0, z1, maxD) {
  const rx = ox - cx, rz = oz - cz; OB[0] = x0; OB[1] = y0; OB[2] = z0; OB[3] = x1; OB[4] = y1; OB[5] = z1;
  return slab(OB, rx * fz - rz * fx, oy, rx * fx + rz * fz, dx * fz - dz * fx, dy, dx * fx + dz * fz, maxD);
}
export function rayThin(ox, oy, oz, dx, dy, dz, maxD) {
  let best = maxD;
  for (const g of thin) {
    let x = ox, z = oz, ux = dx, uz = dz; const m = g.m;
    if (m) { const rx = ox - m.x, rz = oz - m.z; x = rx * m.cs + rz * m.sn; z = rz * m.cs - rx * m.sn; ux = dx * m.cs + dz * m.sn; uz = dz * m.cs - dx * m.sn; }   // the ray in the group's frame
    if (slab(g.b, x, oy, z, ux, dy, uz, best) >= best) continue; for (const B of g.boxes) { const t = slab(B, x, oy, z, ux, dy, uz, best); if (t < best) best = t; }
  }
  return best;
}

const hit = { nx: 0, nz: 0, depth: 0, c: null };
// Push a circle (p.x, p.z, radius r, feet height y) out of static colliders. Returns hit info or null.
// skipBreakable: breakable props do not push; the first one touched is reported in lastBreak instead.
export let lastBreak = null;
export function resolveStatic(p, r, y, skipBreakable = false) {
  let res = null, brk = null;
  const ix0 = Math.floor((p.x - r) / CG), ix1 = Math.floor((p.x + r) / CG), iz0 = Math.floor((p.z - r) / CG), iz1 = Math.floor((p.z + r) / CG);
  for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
    const a = grid.get(key(ix, iz)); if (!a) continue;
    for (const c of a) {
      if (c.dead || c.top < y + 0.4 || (c.holes && inHole(c, p.x, y, p.z))) continue;
      if (skipBreakable && c.meta && c.meta.breakable) { const dx = p.x - c.x, dz = p.z - c.z; if (dx * dx + dz * dz < (r + c.r) * (r + c.r)) brk = c; continue; }
      let nx, nz, depth;
      if (c.box) {
        const qx = Math.max(c.x0, Math.min(p.x, c.x1)), qz = Math.max(c.z0, Math.min(p.z, c.z1));
        let dx = p.x - qx, dz = p.z - qz; const d = Math.hypot(dx, dz);
        if (d >= r) continue;
        if (d > 1e-5) { nx = dx / d; nz = dz / d; depth = r - d; }
        else { // centre is inside the box: leave through the closest face
          const l = p.x - c.x0, rr = c.x1 - p.x, t = p.z - c.z0, b = c.z1 - p.z, m = Math.min(l, rr, t, b);
          nx = 0; nz = 0; if (m === l) nx = -1; else if (m === rr) nx = 1; else if (m === t) nz = -1; else nz = 1;
          depth = m + r;
        }
      } else if (c.ob) {   // the box test above, done in the box's own frame
        const ex = p.x - c.x, ez = p.z - c.z; if (ex * ex + ez * ez >= (r + c.r) * (r + c.r)) continue;
        const lx = ex * c.cs + ez * c.sn, lz = ez * c.cs - ex * c.sn, qx = Math.max(-c.hx, Math.min(lx, c.hx)), qz = Math.max(-c.hz, Math.min(lz, c.hz));
        const dx = lx - qx, dz = lz - qz, d = Math.hypot(dx, dz); let ax, az;
        if (d >= r) continue;
        if (d > 1e-5) { ax = dx / d; az = dz / d; depth = r - d; }
        else { const l = lx + c.hx, rr = c.hx - lx, t = lz + c.hz, b = c.hz - lz, m = Math.min(l, rr, t, b); ax = 0; az = 0; if (m === l) ax = -1; else if (m === rr) ax = 1; else if (m === t) az = -1; else az = 1; depth = m + r; }
        nx = ax * c.cs - az * c.sn; nz = ax * c.sn + az * c.cs;
      } else {
        const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), R = r + c.r;
        if (d >= R) continue;
        if (d > 1e-5) { nx = dx / d; nz = dz / d; } else { nx = 1; nz = 0; }
        depth = R - d;
      }
      p.x += nx * depth; p.z += nz * depth;
      if (!res || depth >= res.depth) { hit.nx = nx; hit.nz = nz; hit.depth = depth; hit.c = c; res = hit; }
    }
  }
  lastBreak = brk;
  return res;
}

// the box collider (a building) containing a point, or null
export function boxAt(x, y, z) { const a = grid.get(key(Math.floor(x / CG), Math.floor(z / CG))); if (a) for (const c of a) if (c.box && !c.dead && y < c.top && x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) return c; return null; }
export function pointBlocked(x, y, z) {
  if (y < groundY(x, z)) return true;
  const a = grid.get(key(Math.floor(x / CG), Math.floor(z / CG))); if (!a) return false;
  for (const c of a) {
    if (c.dead || y > c.top) continue;
    if (c.box) { if (x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1 && !(c.holes && inHole(c, x, y, z))) return true; }
    else if (c.ob) { if (inOB(c, x, z) && !(c.holes && inHole(c, x, y, z))) return true; }   // (holes: as for boxes, js/brandstation.js turned off the axes)
    else if ((x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r) return true;
  }
  return false;
}
// March a ray against terrain + static colliders. Returns hit distance (maxD if nothing).
export function rayStatic(ox, oy, oz, dx, dy, dz, maxD, step = 1.2) {
  if (thin.length) maxD = rayThin(ox, oy, oz, dx, dy, dz, maxD);
  for (let d = step; d < maxD; d += step) {
    if (pointBlocked(ox + dx * d, oy + dy * d, oz + dz * d)) {
      let lo = d - step, hi = d;
      for (let i = 0; i < 4; i++) { const m = (lo + hi) / 2; if (pointBlocked(ox + dx * m, oy + dy * m, oz + dz * m)) hi = m; else lo = m; }
      return hi;
    }
  }
  return maxD;
}
export function lineOfSight(ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz);
  if (L < 1) return true;
  return rayStatic(ax, ay, az, dx / L, dy / L, dz / L, L - 0.5, 3) >= L - 0.5;
}
// Highest thing to stand on at (x,z) for something whose feet are at height y (terrain or a roof below it).
export function supportY(x, z, y) {
  let h = groundY(x, z);
  const a = grid.get(key(Math.floor(x / CG), Math.floor(z / CG))); if (!a) return h;
  for (const c of a) {
    if (c.box) { if (!c.dead && c.top > h && c.top <= y + 0.6 && x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1 && !(c.holes && inHole(c, x, y, z))) h = c.top; }
    else if (c.ob && c.roof && !c.dead && c.top > h && c.top <= y + 0.6 && inOB(c, x, z) && !(c.holes && inHole(c, x, y, z))) h = c.top;
  }
  return h;
}
// Surface normal at a static hit point (for bullet holes). dx,dy,dz = incoming ray direction.
export function staticNormal(x, y, z, dx, dy, dz, out) {
  if (y < groundY(x, z) + 0.25) return out.set(0, 1, 0);
  const a = grid.get(key(Math.floor(x / CG), Math.floor(z / CG)));
  if (a) for (const c of a) {
    if (c.dead || y > c.top + 0.3) continue;
    if (c.box) {
      if (c.holes && inHole(c, x, y, z)) continue;
      if (x < c.x0 - 0.3 || x > c.x1 + 0.3 || z < c.z0 - 0.3 || z > c.z1 + 0.3) continue;
      const l = Math.abs(x - c.x0), r = Math.abs(c.x1 - x), t = Math.abs(z - c.z0), b = Math.abs(c.z1 - z), u = Math.abs(c.top - y), m = Math.min(l, r, t, b, u);
      return m === u ? out.set(0, 1, 0) : m === l ? out.set(-1, 0, 0) : m === r ? out.set(1, 0, 0) : m === t ? out.set(0, 0, -1) : out.set(0, 0, 1);
    } else if (c.ob) {
      if (c.holes && inHole(c, x, y, z)) continue;
      const ex = x - c.x, ez = z - c.z, lx = ex * c.cs + ez * c.sn, lz = ez * c.cs - ex * c.sn; if (Math.abs(lx) > c.hx + 0.3 || Math.abs(lz) > c.hz + 0.3) continue;
      const l = Math.abs(lx + c.hx), r = Math.abs(c.hx - lx), t = Math.abs(lz + c.hz), b = Math.abs(c.hz - lz), u = Math.abs(c.top - y), m = Math.min(l, r, t, b, u);
      return m === u ? out.set(0, 1, 0) : m === l ? out.set(-c.cs, 0, -c.sn) : m === r ? out.set(c.cs, 0, c.sn) : m === t ? out.set(c.sn, 0, -c.cs) : out.set(-c.sn, 0, c.cs);
    } else { const ex = x - c.x, ez = z - c.z, d = Math.hypot(ex, ez); if (d < c.r + 0.3 && d > 0.001) return out.set(ex / d, 0, ez / d); }
  }
  return out.set(-dx, -dy, -dz);
}
