// Small procedural building kit used by places.js (vertex-coloured merged geometry + window quads).
import { THREE, Geo, rnd } from './util.js';
import { getH } from './terrain.js';
import { addBox, addCircle } from './collide.js';

const sh = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
export const hex = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
export const pickr = a => a[Math.floor(rnd() * a.length) % a.length];

export class Kit {
  constructor() { this.g = new Geo(); this.lit = new Geo(); this.dark = new Geo(); this.glow = new Geo(); this.pool = new Geo(); }
  // local frame at (x, y, z) rotated by yaw: local +Z = (sin yaw, cos yaw), local +X = (cos yaw, -sin yaw)
  frame(x, y, z, yaw = 0) { const s = Math.sin(yaw), c = Math.cos(yaw); return (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c]; }
  // box: base centre (x, y, z), size sx (local X) * sy (up) * sz (local Z)
  box(x, y, z, sx, sy, sz, col, yaw = 0, topCol, g = this.g) {
    const F = this.frame(x, y, z, yaw), hx = sx / 2, hz = sz / 2, c1 = sh(col, 0.93), c2 = sh(col, 0.8);
    g.quad(F(-hx, 0, hz), F(hx, 0, hz), F(hx, sy, hz), F(-hx, sy, hz), null, c1);
    g.quad(F(hx, 0, -hz), F(-hx, 0, -hz), F(-hx, sy, -hz), F(hx, sy, -hz), null, c1);
    g.quad(F(hx, 0, hz), F(hx, 0, -hz), F(hx, sy, -hz), F(hx, sy, hz), null, c2);
    g.quad(F(-hx, 0, -hz), F(-hx, 0, hz), F(-hx, sy, hz), F(-hx, sy, -hz), null, c2);
    g.quad(F(-hx, sy, hz), F(hx, sy, hz), F(hx, sy, -hz), F(-hx, sy, -hz), null, topCol || sh(col, 1.08));
  }
  // beam between two points with square section th
  beam(a, b, th, col, g = this.g) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(); if (L < 1e-4) return; d.divideScalar(L);
    const u = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), s = new THREE.Vector3().crossVectors(d, u).normalize().multiplyScalar(th / 2); u.crossVectors(s, d).normalize().multiplyScalar(th / 2);
    const P = (p, i, j) => [p[0] + s.x * i + u.x * j, p[1] + s.y * i + u.y * j, p[2] + s.z * i + u.z * j];
    const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let k = 0; k < 4; k++) { const [i0, j0] = C[k], [i1, j1] = C[(k + 1) % 4]; g.quad(P(a, i1, j1), P(a, i0, j0), P(b, i0, j0), P(b, i1, j1), null, sh(col, k % 2 ? 0.85 : 1)); }
  }
  cyl(x, y, z, r0, r1, h, col, seg = 10, cap = true, g = this.g) {
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * 6.2832, a1 = (i + 1) / seg * 6.2832, k = 0.78 + 0.26 * (0.5 + 0.5 * Math.cos(a0 + 0.8)), c = sh(col, k);
      const p = (a, r, yy) => [x + Math.cos(a) * r, yy, z + Math.sin(a) * r];
      if (r1 > 0.001) g.quad(p(a1, r0, y), p(a0, r0, y), p(a0, r1, y + h), p(a1, r1, y + h), null, c); else g.tri(p(a1, r0, y), p(a0, r0, y), [x, y + h, z], c);
      if (cap && r1 > 0.001) g.tri([x, y + h, z], p(a1, r1, y + h), p(a0, r1, y + h), sh(col, 1.06));
    }
  }
  dome(x, y, z, r, col, seg = 12, rings = 4, g = this.g) {
    for (let j = 0; j < rings; j++) { const t0 = j / rings * Math.PI / 2, t1 = (j + 1) / rings * Math.PI / 2; this.cyl(x, y + Math.sin(t0) * r, z, Math.cos(t0) * r, Math.cos(t1) * r, (Math.sin(t1) - Math.sin(t0)) * r, sh(col, 0.9 + 0.12 * j / rings), seg, false, g); }
  }
  // gable roof: ridge along local Z, eaves at ly = 0, ridge at ly = h
  gable(x, y, z, sx, sz, h, col, yaw = 0, wallCol, oh = 0.5) {
    const F = this.frame(x, y, z, yaw), hx = sx / 2 + oh, hz = sz / 2 + oh, e = -oh * h / (sx / 2);
    this.g.quad(F(hx, e, hz), F(hx, e, -hz), F(0, h, -hz), F(0, h, hz), null, col);
    this.g.quad(F(-hx, e, -hz), F(-hx, e, hz), F(0, h, hz), F(0, h, -hz), null, sh(col, 0.82));
    if (wallCol) { const wz = sz / 2, wx = sx / 2; this.g.tri(F(-wx, 0, wz), F(wx, 0, wz), F(0, h, wz), sh(wallCol, 0.93)); this.g.tri(F(wx, 0, -wz), F(-wx, 0, -wz), F(0, h, -wz), sh(wallCol, 0.93)); }
  }
  // window / door quad on a wall: centre (lx, ly) on the face whose outward normal is local dir (0:+Z 1:-Z 2:+X 3:-X) at distance d
  pane(F, dir, d, u, ly, w, h, kind) {
    const g = kind === 'lit' ? this.lit : kind === 'glow' ? this.glow : kind === 'dark' ? this.dark : this.g, o = d + 0.05, col = Array.isArray(kind) ? kind : null;
    const P = dir === 0 ? (a, b) => F(a, b, o) : dir === 1 ? (a, b) => F(-a, b, -o) : dir === 2 ? (a, b) => F(o, b, -a) : (a, b) => F(-o, b, a);
    g.quad(P(u - w / 2, ly), P(u + w / 2, ly), P(u + w / 2, ly + h), P(u - w / 2, ly + h), null, col);
  }
  // rows of windows on all four walls of a box-shaped building
  windows(x, y, z, sx, sz, yaw, floors, o = {}) {
    const F = this.frame(x, y, z, yaw), fh = o.fh || 3, w = o.w || 1.1, h = o.h || 1.3, gap = o.gap || 3.2, p = o.lit ?? 0.5;
    for (let dir = 0; dir < 4; dir++) {
      if (o.sides && !o.sides.includes(dir)) continue;
      const len = dir < 2 ? sx : sz, d = (dir < 2 ? sz : sx) / 2, n = Math.max(1, Math.floor((len - 1.5) / gap));
      for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * gap; if (o.skip && o.skip(dir, f, i, n)) continue; this.pane(F, dir, d, u, (o.y0 || 1.1) + f * fh, w, h, rnd() < p ? 'lit' : 'dark'); }
    }
  }
  collide(x, z, sx, sz, yaw, top) {
    const s = Math.abs(Math.sin(yaw)), c = Math.abs(Math.cos(yaw));
    if (s < 0.06 || c < 0.06) { const hx = (c > 0.5 ? sx : sz) / 2, hz = (c > 0.5 ? sz : sx) / 2; addBox(x - hx, z - hz, x + hx, z + hz, top); return; }
    const long = Math.max(sx, sz), r = Math.min(sx, sz) / 2, n = Math.max(1, Math.ceil(long / (r * 1.4))), alongZ = sz >= sx, sy = Math.sin(yaw), cy = Math.cos(yaw);
    for (let i = 0; i < n; i++) { const t = n === 1 ? 0 : (i / (n - 1) - 0.5) * (long - 2 * r); addCircle(x + (alongZ ? sy : cy) * t, z + (alongZ ? cy : -sy) * t, r, top); }
  }
  // complete little building. front = local +Z. returns top height
  house(x, z, yaw, sx, sz, wallH, roofH, wall, roof, o = {}) {
    const g0 = Math.min(getH(x, z), getH(x + sx / 2, z + sz / 2), getH(x - sx / 2, z - sz / 2), getH(x + sx / 2, z - sz / 2), getH(x - sx / 2, z + sz / 2)), y = (o.y ?? Math.max(getH(x, z), g0 + 0.3)) + (o.lift || 0);
    this.box(x, g0 - 1.5, z, sx + 0.3, y - g0 + 1.5 + 0.25, sz + 0.3, o.base || [0.45, 0.44, 0.42], yaw);
    this.box(x, y + 0.25, z, sx, wallH, sz, wall, yaw);
    const ty = y + 0.25 + wallH, F = this.frame(x, y + 0.25, z, yaw), floors = o.floors || Math.max(1, Math.round(wallH / 3));
    if (roofH > 0) { if (o.ridgeX) this.gable(x, ty, z, sz, sx, roofH, roof, yaw + Math.PI / 2, wall); else this.gable(x, ty, z, sx, sz, roofH, roof, yaw, wall); }
    else this.box(x, ty, z, sx + 0.5, 0.35, sz + 0.5, roof, yaw);
    if (!o.noWin) this.windows(x, y + 0.25, z, sx, sz, yaw, floors, { lit: o.lit ?? 0.55, gap: o.gap, w: o.ww, h: o.wh, fh: wallH / floors, skip: (dir, f, i, n) => dir === 0 && f === 0 && i === ((n / 2) | 0) && !o.noDoor });
    if (!o.noDoor) { this.pane(F, 0, sz / 2, ((Math.max(1, Math.floor((sx - 1.5) / (o.gap || 3.2))) % 2) ? 0 : (o.gap || 3.2) / 2), 0, 1.1, 2.1, o.door || [0.3, 0.2, 0.14]); }
    if (o.chimney) this.box(...this.frame(x, 0, z, yaw)(sx * 0.25, 0, 0).map((v, i) => i === 1 ? ty + roofH * 0.3 : v), 0.7, roofH * 0.9 + 0.6, 0.7, [0.5, 0.3, 0.25], yaw);
    if (o.porch) { const P = this.frame(x, y, z, yaw); this.box(...P(0, 0, sz / 2 + 1.1), sx * 0.7, 0.3, 2.2, [0.55, 0.45, 0.35], yaw); this.box(...P(0, 2.5, sz / 2 + 1.1), sx * 0.75, 0.15, 2.5, roof, yaw); for (const s of [-1, 1]) this.box(...P(s * sx * 0.33, 0.3, sz / 2 + 2.1), 0.15, 2.2, 0.15, [0.9, 0.9, 0.88], yaw); }
    this.collide(x, z, sx, sz, yaw, ty + Math.max(roofH, 0.4));
    return ty + roofH;
  }
  fence(pts, h, col, o = {}) {   // posts + two rails along a polyline [[x,z],...]; optional thin colliders
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / (o.step || 3)));
      for (let k = 0; k <= n; k++) { const t = k / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; if (k < n || i + 2 === pts.length) this.box(x, getH(x, z) - 0.2, z, 0.14, h + 0.3, 0.14, col); }
      for (const f of o.mesh ? [0.15, 0.4, 0.65, 0.95] : [0.45, 0.9]) this.beam([x0, getH(x0, z0) + h * f, z0], [x1, getH(x1, z1) + h * f, z1], o.mesh ? 0.05 : 0.09, col);
      if (o.solid) { const n2 = Math.ceil(L / 1.6); for (let k = 0; k <= n2; k++) { const t = k / n2; addCircle(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, 0.5, getH(x0, z0) + h); } }
    }
  }
  lamp(x, z, h, col = [0.3, 0.3, 0.32], y = getH(x, z)) { this.cyl(x, y, z, 0.12, 0.08, h, col, 6); this.box(x, y + h, z, 0.9, 0.18, 0.5, col); this.glow.quad([x - 0.4, y + h - 0.02, z - 0.2], [x + 0.4, y + h - 0.02, z - 0.2], [x + 0.4, y + h - 0.02, z + 0.2], [x - 0.4, y + h - 0.02, z + 0.2]); addCircle(x, z, 0.2, y + h); const r = Math.min(14, h * 1.5), py = y + 0.22; this.pool.quad([x - r, py, z + r], [x + r, py, z + r], [x + r, py, z - r], [x - r, py, z - r]); }
}
