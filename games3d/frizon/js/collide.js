import { groundY } from './terrain.js';

// Static colliders in a spatial hash: boxes (axis aligned) and circles, each with a top height.
const CG = 64, grid = new Map();
const key = (ix, iz) => (ix + 512) * 2048 + (iz + 512);
function put(c, x0, z0, x1, z1) {
  for (let iz = Math.floor(z0 / CG); iz <= Math.floor(z1 / CG); iz++) for (let ix = Math.floor(x0 / CG); ix <= Math.floor(x1 / CG); ix++) {
    const k = key(ix, iz); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(c);
  }
}
export function addBox(x0, z0, x1, z1, top) { put({ box: true, x0, z0, x1, z1, top }, x0, z0, x1, z1); }
export function addCircle(x, z, r, top, meta) { const c = { box: false, x, z, r, top, meta, dead: false }; put(c, x - r, z - r, x + r, z + r); return c; }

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
      if (c.dead || c.top < y + 0.4) continue;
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

export function pointBlocked(x, y, z) {
  if (y < groundY(x, z)) return true;
  const a = grid.get(key(Math.floor(x / CG), Math.floor(z / CG))); if (!a) return false;
  for (const c of a) {
    if (c.dead || y > c.top) continue;
    if (c.box) { if (x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) return true; }
    else if ((x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r) return true;
  }
  return false;
}
// March a ray against terrain + static colliders. Returns hit distance (maxD if nothing).
export function rayStatic(ox, oy, oz, dx, dy, dz, maxD, step = 1.2) {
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
  for (const c of a) if (c.box && c.top > h && c.top <= y + 0.6 && x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) h = c.top;
  return h;
}
// Surface normal at a static hit point (for bullet holes). dx,dy,dz = incoming ray direction.
export function staticNormal(x, y, z, dx, dy, dz, out) {
  if (y < groundY(x, z) + 0.25) return out.set(0, 1, 0);
  const a = grid.get(key(Math.floor(x / CG), Math.floor(z / CG)));
  if (a) for (const c of a) {
    if (c.dead || y > c.top + 0.3) continue;
    if (c.box) {
      if (x < c.x0 - 0.3 || x > c.x1 + 0.3 || z < c.z0 - 0.3 || z > c.z1 + 0.3) continue;
      const l = Math.abs(x - c.x0), r = Math.abs(c.x1 - x), t = Math.abs(z - c.z0), b = Math.abs(c.z1 - z), u = Math.abs(c.top - y), m = Math.min(l, r, t, b, u);
      return m === u ? out.set(0, 1, 0) : m === l ? out.set(-1, 0, 0) : m === r ? out.set(1, 0, 0) : m === t ? out.set(0, 0, -1) : out.set(0, 0, 1);
    } else { const ex = x - c.x, ez = z - c.z, d = Math.hypot(ex, ez); if (d < c.r + 0.3 && d > 0.001) return out.set(ex / d, 0, ez / d); }
  }
  return out.set(-dx, -dy, -dz);
}
