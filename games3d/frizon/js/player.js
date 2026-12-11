import { THREE, clamp, lerp, angDiff } from './util.js';
import { G } from './state.js';
import { groundY, getH, HALF } from './terrain.js';
import { resolveStatic, supportY, pointBlocked, rayStatic } from './collide.js';
import { makePerson, animate, setGun, setGear, freePerson, seatH, shoulderLift } from './rig.js';
import { loadLook, lookOpts, cleanLook } from './look.js';
import { startRagdoll, stepRagdoll, pushRagdoll, endRagdoll, blendFromRagdoll, ragYaw, resetRagdoll } from './ragdoll.js';
import { sfx } from './audio.js';
import { SPOTS } from './city.js';
import { seatMode } from './vehicles.js';
import { info } from './assets.js';

const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), q = { x: 0, z: 0 }, land = new THREE.Vector3();
export const camDir = new THREE.Vector3(0, 0, 1);
let shake = 0, lastMouseT = 0, fPrev = false, spPrev = false, fpYO = 0, fpPO = 0;
// first person (V, the touch 1P button, the pause menu; saved in localStorage['frizon_view']); VR is always first person (js/vr.js)
try { G.fp = localStorage.getItem('frizon_view') === 'fp'; } catch (e) { G.fp = false; }
export function setFP(on) { G.fp = !!on; try { localStorage.setItem('frizon_view', G.fp ? 'fp' : 'tp'); } catch (e) { /* private mode */ } if (G.hud && !G.vr) G.hud.msg(G.fp ? 'Förstaperson' : 'Tredjeperson'); if (G.onView) G.onView(); }
// in first person your own figure is hidden (on foot; in a vehicle the driver, so the head is not in the way); back to normal otherwise
// First person in a vehicle (and VR): the tinted windows turn almost clear, and the body is cut away in a box in front of
// your eyes (clipping planes on this vehicle's own copy of its material: seat backs, cabin blocks, pillars and the roof
// lining no longer block the view; the dashboard and the steering wheel below the eye line stay). Outside views are untouched.
let insideV = null, clearGlass = null;
const clipL = Array.from({ length: 6 }, () => new THREE.Plane()), clipW = Array.from({ length: 6 }, () => new THREE.Plane()), cbox = new THREE.Vector3(), cm = new THREE.Matrix4();
const CUT = { car: 1.9, heli: 3.3, plane: 3.2, boat: 1.6 }, CUTW = { car: 0.62, heli: 0.8, plane: 1.2, boat: 0.8 };   // how far ahead the cut reaches, and half its width (m)
export function eyeLocal(v, out) {
  const e = (G.eyeTune && G.eyeTune[v.type]) || v.spec.eye; if (e) return out.set(e[0], e[1], e[2]);
  const s = v.spec.seat, k = v.kind, eh = k === 'car' ? 0.74 : k === 'heli' || k === 'plane' ? 0.72 : 0.82;
  return out.set(s[0], s[1] + eh, s[2] + (k === 'car' ? 0.05 : 0));
}
function fpInside(v) {
  if (insideV !== v) {
    if (insideV) insideV.group.traverse(o => { if (o.isMesh && o.userData.fpMat) { o.material = o.userData.fpMat; o.userData.fpMat = null; } });
    insideV = v;
    if (v) {
      if (!clearGlass) clearGlass = new THREE.MeshBasicMaterial({ color: 0xb8d4e8, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide });
      const cut = CUT[v.kind];
      if (cut) {
        G.renderer.localClippingEnabled = true;
        const e = eyeLocal(v, cbox), x0 = e.x - CUTW[v.kind], x1 = e.x + CUTW[v.kind], y0 = e.y - (G.cutY ?? 0.06), y1 = e.y + 0.7, z0 = e.z + 0.12, z1 = e.z + cut;
        // outward normals: a point inside the box is on the negative side of all six (clipIntersection cuts only that)
        clipL[0].set(new THREE.Vector3(1, 0, 0), -x1); clipL[1].set(new THREE.Vector3(-1, 0, 0), x0); clipL[2].set(new THREE.Vector3(0, 1, 0), -y1);
        clipL[3].set(new THREE.Vector3(0, -1, 0), y0); clipL[4].set(new THREE.Vector3(0, 0, 1), -z1); clipL[5].set(new THREE.Vector3(0, 0, -1), z0);
      }
      v.group.traverse(o => {
        const m = o.isMesh && !Array.isArray(o.material) ? o.material : null; if (!m || o.userData.fpMat || o.isSkinnedMesh) return;
        if (m.transparent && !m.depthWrite && m.opacity <= 0.65) { o.userData.fpMat = m; o.material = clearGlass; }
        else if (cut && m.name === 'veh' && !(o.parent && /^wheel|^rotor|^propeller/.test(o.parent.name))) { o.userData.fpMat = m; const c = m.clone(); c.clippingPlanes = clipW; c.clipIntersection = true; c.clipShadows = false; o.material = c; }
      });
    }
  }
  if (v && CUT[v.kind]) { const ch = v.chassis || v.group; ch.updateWorldMatrix(true, false); cm.copy(ch.matrixWorld); for (let i = 0; i < 6; i++) clipW[i].copy(clipL[i]).applyMatrix4(cm); }
}
export function fpBody(foot, veh) {
  const p = G.player, g = p.person.group;
  fpInside(veh && p.vehicle ? p.vehicle : null);
  if (veh) { if (g.visible) { g.visible = false; p.fpHid = true; } }
  else if (p.fpHid) { p.fpHid = false; if (p.vehicle) g.visible = true; }
  if (!p.vehicle && !p.seq && !p.dead && !G.mpRideV && !G.trainRide) g.visible = !G.scoped && !foot;
}
// where the eyes are: on foot over the feet (the neck height of the figure), in a vehicle over the driver's seat
export function eyePos(out) {
  const p = G.player, v = p.vehicle;
  if (v && !p.seq) { eyeLocal(v, out); return v.toWorld(out.x, out.y, out.z, out); }
  const P = p.person, n = P.J[2].y * P.look.h - 1.511, dy = Math.abs(n) < 0.03 ? 0 : clamp(n, -0.4, 1.0);
  return out.set(p.pos.x, p.pos.y + (p.swim ? 0.95 : 1.62 + dy), p.pos.z);
}
// round parachute: striped canopy and suspension lines down to the shoulders
function makeChute() {
  const g = new THREE.Group(), R = 3.4, H = 6.3, N = 12, sph = new THREE.SphereGeometry(R, N, 5, 0, Math.PI * 2, 0, Math.PI * 0.45); sph.scale(1, 0.62, 1);
  const geo = sph.toNonIndexed(), P = geo.attributes.position, col = new Float32Array(P.count * 3), ca = new THREE.Color(0xe2532b), cb = new THREE.Color(0xf3f1ea);
  for (let i = 0; i < P.count; i += 3) {
    const a = Math.atan2(P.getZ(i) + P.getZ(i + 1) + P.getZ(i + 2), P.getX(i) + P.getX(i + 1) + P.getX(i + 2)) + Math.PI, c = Math.floor(a / (Math.PI * 2) * N) % 2 ? ca : cb;
    for (let j = 0; j < 3; j++) c.toArray(col, (i + j) * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  const can = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 })); can.position.y = H - 0.33; can.castShadow = true; g.add(can);
  const pts = [], rr = R * Math.sin(Math.PI * 0.45);
  for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, x = Math.cos(a) * rr, z = Math.sin(a) * rr; pts.push(x, H, z, x > 0 ? 0.22 : -0.22, 1.5, 0); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x2a2a2a })));
  return g;
}
export const addShake = a => { shake = Math.min(1.2, shake + a); };
const ease = t => t * t * (3 - 2 * t);
const quick = v => v.kind === 'cycle' || v.kind === 'boat';   // no doors: you just hop on

// ---- getting into a car: walk round the body to a door, never through it (car-local frame: x = left, z = forward) ----
const RM = 0.6, RIN = 0.22, tw = new THREE.Vector3(), tl = { x: 0, z: 0 };   // RM: corner waypoints this far out from the body; RIN: half the player's width when testing a path against it
const RT = [[], [1, 1], [1, -1], [-1, 1, 1, 1], [-1, -1, 1, -1]];   // routes: corner waypoints as (which side: 1 = the door's side, -1 = the far side; 1 = front / -1 = back) pairs, then the door
const passSeat = v => v.spec.pass ? v.spec.pass[0] : [-v.spec.seat[0], v.spec.seat[1], v.spec.seat[2]];   // front passenger seat (the same as js/online.js seatsOf)
const moveHeld = () => { const k = G.keys, ax = G.axis; return !!(k.KeyW || k.KeyA || k.KeyS || k.KeyD || (ax && (ax.x || ax.y))); };
function toLocal(v, x, z, o) { const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), dx = x - v.pos.x, dz = z - v.pos.z; o.x = cy * dx - sy * dz; o.z = sy * dx + cy * dz; return o; }
function segBox(ax, az, bx, bz, x0, z0, x1, z1) {   // does the segment a-b cross the rectangle?
  let lo = 0, hi = 1; const dx = bx - ax, dz = bz - az;
  if (Math.abs(dx) < 1e-6) { if (ax <= x0 || ax >= x1) return false; } else { let a = (x0 - ax) / dx, b = (x1 - ax) / dx; if (a > b) { const t = a; a = b; b = t; } lo = Math.max(lo, a); hi = Math.min(hi, b); }
  if (Math.abs(dz) < 1e-6) { if (az <= z0 || az >= z1) return false; } else { let a = (z0 - az) / dz, b = (z1 - az) / dz; if (a > b) { const t = a; a = b; b = t; } lo = Math.max(lo, a); hi = Math.min(hi, b); }
  return lo < hi;
}
function vehAt(x, z, y, skip, pad = 0.3) {   // inside (the box of) another vehicle?
  for (const u of G.vehicles) {
    if (u === skip || !u.active || Math.abs(u.pos.y - y) > 2.5) continue;
    const dx = x - u.pos.x, dz = z - u.pos.z, d2 = dx * dx + dz * dz, R = u.spec.r + 1; if (d2 > R * R) continue;
    const f = info[u.spec.model]; if (u.kind !== 'car' || !f || !f.min) { if (d2 < (u.spec.r * 0.6 + pad) ** 2) return true; continue; }
    const sy = Math.sin(u.yaw), cy = Math.cos(u.yaw), lx = cy * dx - sy * dz, lz = sy * dx + cy * dz;
    if (lx > f.min.x - pad && lx < f.max.x + pad && lz > f.min.z - pad && lz < f.max.z + pad) return true;
  }
  return false;
}
function walkBad(x, z, v) {   // can't stand here on the way round car v: wall / prop, another vehicle, water, a drop or a steep bank
  const h = supportY(x, z, v.pos.y + 0.3);
  return h < -1.0 || h < v.pos.y - 1.5 || h > v.pos.y + 1.2 || pointBlocked(x, Math.max(h, v.pos.y) + 1, z) || vehAt(x, z, v.pos.y, v);
}
function routeBad(v, px, pz, pts) {   // sampled every half metre (not the start: that is where we stand)
  let ax = px, az = pz;
  for (const b of pts) {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - ax, b[1] - az) / 0.5));
    for (let i = 1; i <= n; i++) { const t = i / n; v.toWorld(ax + (b[0] - ax) * t, 0, az + (b[1] - az) * t, tw); if (walkBad(tw.x, tw.z, v)) return true; }
    ax = b[0]; az = b[1];
  }
  return false;
}
// the shortest free way from (px, pz) to the door on side s (1 = driver / left, -1 = passenger): { pts: [[x, z]...] ending at the door, len } or null
function planRoute(v, s, px, pz, loose = false) {
  const f = info[v.spec.model], dw = f.size.x / 2 + 0.45, dz = v.spec.seat[2] + 0.15;   // (the door spot = Vehicle.doorPoint)
  const X = k => k * s > 0 ? f.max.x + RM : f.min.x - RM, Z = e => e > 0 ? f.max.z + RM : f.min.z - RM;
  const x0 = f.min.x - RIN, x1 = f.max.x + RIN, z0 = f.min.z - RIN, z1 = f.max.z + RIN, cand = [];
  if (px > x0 && px < x1 && pz > z0 && pz < z1) { const a = px - x0, b = x1 - px, c = pz - z0, d = z1 - pz, m = Math.min(a, b, c, d); if (m === a) px = x0 - 0.01; else if (m === b) px = x1 + 0.01; else if (m === c) pz = z0 - 0.01; else pz = z1 + 0.01; }   // pressed against the body (by the bonnet): plan from just outside it
  for (const r of RT) {
    const pts = []; for (let i = 0; i < r.length; i += 2) pts.push([X(r[i]), Z(r[i + 1])]); pts.push([s * dw, dz]);
    let ax = px, az = pz, len = 0, ok = true;
    for (let i = 0; i < pts.length && ok; i++) { const b = pts[i]; if (segBox(ax, az, b[0], b[1], x0, z0, x1, z1)) ok = false; len += Math.hypot(b[0] - ax, b[1] - az); ax = b[0]; az = b[1]; }
    if (ok) cand.push({ pts, len });
  }
  cand.sort((a, b) => a.len - b.len);
  for (const c of cand) if (loose || !routeBad(v, px, pz, c.pts)) return c;   // (loose: just the shortest way that keeps clear of the body)
  return null;
}

export class Player {
  constructor() {
    this.person = makePerson(lookOpts(loadLook()));   // the saved look from the character creator (js/creator.js, js/look.js); the old fixed look when nothing is saved
    this.pendingLook = null;
    G.scene.add(this.person.group);
    this.pos = new THREE.Vector3(SPOTS.start.x, 0, SPOTS.start.z); this.pos.y = groundY(this.pos.x, this.pos.z);
    this.vy = 0; this.yaw = 0; this.hp = 100; this.armor = 0; this.vehicle = null; this.phase = 0; this.onGround = true;
    this.punchT = 0; this.swim = false; this.dead = false; this.deadT = 0; this.aimT = 0; this.moving = false; this.sprint = false;
    this.vel = new THREE.Vector3(); this.seq = null; this.speedNow = 0; this.airT = 0; this.rag = null; this.rise = null; this.downT = 0;
    this.chute = null; this.chuteMesh = null; this.chuteLean = 0; this.freefall = false; this.tilt = 0; this.fx = 0; this.fz = 0;
  }
  get inVehicle() { return !!this.vehicle; }
  // a new look from the character creator: the figure is rebuilt in place (weapon, vest, pose, seat, visibility kept).
  // Not while dead, ragdolling, getting up or getting in / out of a vehicle: then it waits (pendingLook) and is applied as soon as that is over. Returns true when applied now.
  get lookSafe() { return !this.dead && !this.rag && !this.rise && !this.seq; }
  setLook(look) {
    look = cleanLook(look);
    if (!this.lookSafe) { this.pendingLook = look; return false; }
    this.pendingLook = null;
    const old = this.person, og = old.group, P = makePerson(lookOpts(look)), g = P.group;
    (og.parent || G.scene).add(g); g.position.copy(og.position); g.rotation.copy(og.rotation); g.visible = og.visible;
    const sv = this.vehicle || G.mpRideV; if (sv && og.parent && og.parent !== G.scene) { const m = seatMode(sv); g.position.y += seatH(old, m) - seatH(P, m); }   // seated on a vehicle: the hips stay on the seat
    for (let i = 0; i < P.bones.length; i++) P.bones[i].quaternion.copy(old.bones[i].quaternion);
    P.bones[0].position.y = P.hipsY + (old.bones[0].position.y - old.hipsY); P.cur.set(old.cur); P.fresh = false; P.seed = old.seed;
    if (old.gun && old.gunModel) setGun(P, old.gunModel, old.gunScale);
    if (old.vest && old.vest.visible) setGear(P, 'vest', true);
    if (og.parent) og.parent.remove(og); freePerson(old);
    this.person = P;
    if (G.onLookChange) G.onLookChange();   // (js/online.js: tell the other players)
    return true;
  }
  get busy() { return !!this.seq || !!this.rag || !!this.rise; }
  get down() { return !!this.rag || !!this.rise; }

  // fall over: the body is handed to the ragdoll physics until it has come to rest (bias > 0 pushes the upper body, < 0 the legs)
  knock(vx, vy, vz, bias = 0, from = null) {
    if (this.vehicle || G.mpRideV || G.trainRide) return;   // (mpRideV: riding as a passenger in another online player's vehicle, js/online.js; trainRide: on board a train, js/train.js)
    if (this.rag) { pushRagdoll(this.rag, vx, vy, vz); return; }
    if (this.seq) this.abortSeq();
    this.dropChute(); this.freefall = false; this.tilt = 0; this.fx = this.fz = 0;
    this.rag = startRagdoll(this.person, vx, vy, vz, { bias, ignore: from }); this.rise = null; this.downT = 0; this.onGround = false; this.speedNow = 0; this.moving = false; this.sprint = false; this.swim = false;
  }
  openChute() {
    if (this.chute) return; if (!this.chuteMesh) this.chuteMesh = makeChute();
    G.scene.add(this.chuteMesh); this.chute = { g: this.chuteMesh, t: 0 }; this.freefall = false; setGun(this.person, null); G.hud.msg('Fallskärm');
  }
  dropChute() { if (!this.chute) return; G.scene.remove(this.chute.g); this.chute = null; this.chuteLean = 0; if (G.onLeaveVehicle && !this.dead) G.onLeaveVehicle(null); }
  // thrown off a motorcycle / quad in a crash
  thrown(v, vx, vz, imp, front) {   // front: out through the windscreen of a car
    if (this.vehicle !== v || this.dead) return;
    this.leave(true, true);
    if (front) { const s = v.spec.seat; v.toWorld(0, s[1] - 0.3, s[2] + 1.0, tmp); this.pos.copy(tmp); this.person.group.position.copy(tmp); }
    this.knock(vx * 0.75, 3.2, vz * 0.75, 0.5, v); this.damage(Math.max(0, (imp - 8) * 2.2));
  }
  getUp() {
    this.yaw = ragYaw(this.rag); this.pos.y = supportY(this.pos.x, this.pos.z, this.pos.y + 0.5); this.vy = 0; this.onGround = true; this.airT = 0;
    this.rise = { t: 0, snap: endRagdoll(this.person, this.pos, this.yaw) }; this.rag = null;
  }
  updateRag(dt) {
    const g = this.rag; stepRagdoll(g, dt);
    this.pos.set(g.hips.x, Math.max(g.floorY, g.hips.y - 0.9), g.hips.z); this.vel.copy(g.vel); this.vy = 0;
    const imp = g.impact; g.impact = 0; if (imp > 15 && !g.wet) this.damage((imp - 15) * 6);
    if (this.dead) return;
    this.downT += dt;
    if (g.wet) { resetRagdoll(this.person); this.rag = null; this.pos.y = -1.15; this.swim = true; return; }   // landed in water: start swimming
    if ((g.restT > 0.3 && this.downT > 1.0) || this.downT > 6) this.getUp();
  }

  damage(a, why) {
    if (this.dead || a <= 0) return;
    if (this.armor > 0) { const ab = Math.min(this.armor, a * 0.8); this.armor -= ab; a -= ab; }
    this.hp -= a; this.hurtAt = G.now; G.hud.hurt(); if (a > 3) sfx.hurt();
    if (this.hp <= 0) { this.hp = 0; this.dead = true; this.deadT = 0; this.abortSeq(); if (G.mpRideV && G.mpUnboard) G.mpUnboard(true); if (G.trainRide && G.trainOff) G.trainOff(true); if (this.vehicle) this.leave(true); G.hud.death(true); if (!this.rag) this.knock(this.vel.x * 0.6, 0, this.vel.z * 0.6, 0.7); }
  }
  respawn() {
    this.dead = false; this.hp = 100; this.armor = 0; this.vy = 0; this.swim = false; resetRagdoll(this.person); this.rag = null; this.rise = null; this.speedNow = 0; this.dropChute(); this.freefall = false; this.tilt = 0; this.fx = this.fz = 0;
    const sp = G.respawnSpot || SPOTS.hospital;   // (Gnesta world: the town you were in last, see js/gnesta.js)
    this.pos.set(sp.x, 0, sp.z); this.pos.y = groundY(this.pos.x, this.pos.z);
    this.person.group.rotation.set(0, 0, 0); this.person.group.visible = true; this.person.fresh = true;
    if (G.police) G.police.clear(); G.hud.death(false); G.hud.msg(G.respawnMsg || 'Du vaknade på sjukhuset'); if (G.onRespawn) G.onRespawn();
  }

  nearestVehicle() {
    let best = null, bd = 1e9;
    for (const v of G.vehicles) {
      if (!v.active || v.destroyed || (this.swim && v.kind !== 'boat')) continue;   // from the water you can only climb into a boat
      let d = Math.hypot(v.pos.x - this.pos.x, v.pos.z - this.pos.z) - v.spec.r - (v.kind === 'boat' ? 1.6 : 0);
      if (v.spec.doorW) { d = 1e9; for (const s of [1, -1]) { v.doorPoint(s, tmp); d = Math.min(d, Math.hypot(tmp.x - this.pos.x, tmp.z - this.pos.z) - 1.4); } }   // big aircraft: stand by the cockpit
      if (d < 2.6 && Math.abs(v.pos.y - this.pos.y) < (v.kind === 'boat' ? 4.5 : 3) && d < bd) { bd = d; best = v; }   // (a boat from a quay a few metres up)
    }
    return best;
  }

  // ---------- getting in / out (animated) ----------
  startEnter(v) {
    let side = 1, path = null; const f = info[v.spec.model];
    if (v.kind === 'car' && f && f.min) {   // a car: walk round it to the driver's door, or the passenger door when that is clearly closer (or the only one free) and slide across
      toLocal(v, this.pos.x, this.pos.z, tl); const a = planRoute(v, 1, tl.x, tl.z), b = planRoute(v, -1, tl.x, tl.z);
      if (a || b) { side = !a || (b && b.len + 1.5 < a.len) ? -1 : 1; path = (side > 0 ? a : b).pts; }
    }
    if (!path) {   // (no free way round, or not a car: straight to the door as before)
      v.doorPoint(1, tmp);
      const dl = Math.hypot(tmp.x - this.pos.x, tmp.z - this.pos.z), bl = pointBlocked(tmp.x, tmp.y + 1, tmp.z);
      v.doorPoint(-1, tmp2); const dr = Math.hypot(tmp2.x - this.pos.x, tmp2.z - this.pos.z), br = pointBlocked(tmp2.x, tmp2.y + 1, tmp2.z);
      if ((bl && !br) || (!bl && !br && v.kind !== 'car' && dr < dl)) side = -1;
      if (v.kind === 'car' && f && f.min) { const c = planRoute(v, side, tl.x, tl.z, true); if (c) path = c.pts; }   // a car hemmed in on both sides: still round it, never through it (the 3 s limit snaps to the door if we get stuck)
    }
    if (v.driver && v.driver !== 'player' && v.driver.wait !== undefined) v.driver.wait = 4;
    this.seq = { type: 'enter', v, side, phase: 'walk', t: 0, from: new THREE.Vector3(), yaw0: 0, path, wi: 0, held: moveHeld(), slide: v.kind === 'car' && side < 0 };   // slide: in at the passenger door, then across to the wheel
    if (v.kind === 'boat') { const s = this.seq; s.phase = 'in'; s.from.copy(this.person.group.position); s.yaw0 = this.yaw; }   // jump aboard from the jetty / climb in from the water
    setGun(this.person, null);
  }
  startExit() {
    const v = this.vehicle, air = (v.kind === 'heli' || v.kind === 'plane') && !v.onGround, boat = v.kind === 'boat';
    if (v.speed > (boat ? 4 : 7) || air || v.destroyed || (boat && !this.landing(v, land))) { this.leave(); return; }   // a boat with nowhere to step: over the side into the water
    const shut = () => pointBlocked(tmp.x, tmp.y + 1, tmp.z) || vehAt(tmp.x, tmp.z, tmp.y, v, 0.15);   // a wall or another vehicle right outside the door
    let side = 1; v.doorPoint(1, tmp); if (shut()) { v.doorPoint(-1, tmp); if (!shut()) side = -1; }
    this.seq = { type: 'exit', v, side, phase: 'open', t: 0, from: new THREE.Vector3(), yaw0: v.yaw, to: boat ? land.clone() : null };
    const i = v.input; i.t = 0; i.s = 0; i.hb = true; i.up = 0; i.pitch = 0; i.strafe = 0;
  }
  // leaving a boat: the closest spot within a few metres to stand on (jetty, quay, slip, shore - dry before wading), or false
  landing(v, out) {
    let bd = 1e9;
    for (let r = v.hb + 0.6; r < v.hb + 4.5; r += 0.7) for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2, x = v.pos.x + Math.sin(a) * r, z = v.pos.z + Math.cos(a) * r, y = supportY(x, z, v.pos.y + 4.6), c = r + Math.max(0, -y) * 3;
      if (y < -1.0 || y > v.pos.y + 4.6 || c >= bd || pointBlocked(x, y + 1, z)) continue;
      bd = c; out.set(x, y, z);
    }
    return bd < 1e9;
  }
  abortSeq() {
    const s = this.seq; if (!s) return; this.seq = null; s.v.doorT[0] = s.v.doorT[1] = 0;
    if (s.type === 'enter' && s.v.kind === 'car' && !this.vehicle && (s.phase === 'in' || s.phase === 'slide')) {   // half in: back out at the door, not left standing inside the car
      const g = this.person.group; s.v.doorPoint(s.side, this.pos); this.pos.y = Math.max(groundY(this.pos.x, this.pos.z), s.v.pos.y - 0.3); g.position.copy(this.pos); g.rotation.set(0, this.yaw, 0);
    }
    if (this.person.group.parent !== G.scene) G.scene.add(this.person.group);
    this.person.group.visible = true; this.person.fresh = true;
    if (G.onLeaveVehicle && !this.vehicle) G.onLeaveVehicle(s.v);
  }
  sit(v) {   // attach the character to the seat
    const g = this.person.group, s = v.spec.seat;
    v.chassis.add(g); g.position.set(s[0], s[1] + 0.1 - seatH(this.person, seatMode(v)), s[2]); g.rotation.set(0, 0, 0);
    g.visible = v.kind !== 'plane' || !!v.spec.showPilot;
  }
  updateSeq(dt) {
    const s = this.seq, v = s.v, P = this.person, g = P.group, di = s.side > 0 ? 0 : 1; s.t += dt;
    if (v.destroyed || !v.active) { this.abortSeq(); return; }
    if (s.type === 'enter') {
      if (s.phase === 'walk' && s.path) {   // round the car: waypoints in its own frame, so they follow it if it rolls or gets shoved
        if (!moveHeld()) s.held = false; else if (!s.held) { this.abortSeq(); return; }   // steering away calls it off (keys still held from before F don't)
        const L = s.path; let w = L[s.wi]; v.toWorld(w[0], 0, w[1], tmp); let dx = tmp.x - this.pos.x, dz = tmp.z - this.pos.z, d = Math.hypot(dx, dz);
        while (s.wi < L.length - 1 && d < 0.4) { w = L[++s.wi]; v.toWorld(w[0], 0, w[1], tmp); dx = tmp.x - this.pos.x; dz = tmp.z - this.pos.z; d = Math.hypot(dx, dz); }
        if (Math.hypot(v.pos.x - this.pos.x, v.pos.z - this.pos.z) > v.spec.r + 8 || v.driver === 'player') { this.abortSeq(); return; }   // it drove off
        if ((s.wi === L.length - 1 && d < 0.25) || s.t > 3) { v.doorPoint(s.side, tmp); this.pos.x = tmp.x; this.pos.z = tmp.z; s.phase = 'open'; s.t = 0; s.yaw0 = this.yaw; s.from.copy(this.pos); }   // at the door (or the hard time limit: snap there)
        else {
          let rem = d; for (let i = s.wi; i < L.length - 1; i++) rem += Math.hypot(L[i + 1][0] - L[i][0], L[i + 1][1] - L[i][1]);
          const sp = Math.max(6, rem / Math.max(0.3, 2.6 - s.t)), st = Math.min(sp * dt, d);   // a run; faster when the way round is long, so it is done in about 2.6 s
          this.pos.x += dx / d * st; this.pos.z += dz / d * st; this.yaw += angDiff(Math.atan2(dx, dz), this.yaw) * Math.min(1, dt * 14);
          const f = info[v.spec.model]; toLocal(v, this.pos.x, this.pos.z, tl);   // never inside the body (it may have moved under us)
          const x0 = f.min.x - 0.15, x1 = f.max.x + 0.15, z0 = f.min.z - 0.15, z1 = f.max.z + 0.15;
          if (tl.x > x0 && tl.x < x1 && tl.z > z0 && tl.z < z1) { const a = tl.x - x0, b = x1 - tl.x, c = tl.z - z0, e = z1 - tl.z, m = Math.min(a, b, c, e); if (m === a) tl.x = x0; else if (m === b) tl.x = x1; else if (m === c) tl.z = z0; else tl.z = z1; v.toWorld(tl.x, 0, tl.z, tmp2); this.pos.x = tmp2.x; this.pos.z = tmp2.z; }
          q.x = this.pos.x; q.z = this.pos.z; resolveStatic(q, 0.3, this.pos.y); this.pos.x = q.x; this.pos.z = q.z;
          this.phase += dt * (4.4 + sp * 1.02); animate(P, dt, { mode: 'run', phase: this.phase, time: G.now });
        }
        this.pos.y = Math.max(groundY(this.pos.x, this.pos.z), v.pos.y - 0.3);
        g.position.copy(this.pos); g.rotation.set(0, this.yaw, 0);
      } else if (s.phase === 'walk') {
        v.doorPoint(s.side, tmp); const dx = tmp.x - this.pos.x, dz = tmp.z - this.pos.z, d = Math.hypot(dx, dz);
        if (d > 9 || s.t > 2.2 || (v.driver === 'player')) { this.abortSeq(); return; }
        if (d < 0.25 || s.t > 1.6) { this.pos.x = tmp.x; this.pos.z = tmp.z; s.phase = quick(v) && !v.driver ? 'in' : 'open'; s.t = 0; s.yaw0 = this.yaw; s.from.copy(this.pos); }
        else {
          const sp = Math.min(6, d / dt); this.pos.x += dx / d * sp * dt; this.pos.z += dz / d * sp * dt; this.yaw += angDiff(Math.atan2(dx, dz), this.yaw) * Math.min(1, dt * 14);
          this.phase += dt * 12; animate(P, dt, { mode: 'run', phase: this.phase, time: G.now });
        }
        this.pos.y = Math.max(groundY(this.pos.x, this.pos.z), v.pos.y - 0.3);
        g.position.copy(this.pos); g.rotation.set(0, this.yaw, 0);
      } else if (s.phase === 'open') {
        const k = Math.min(1, s.t / 0.3); v.wake(); v.doorT[di] = 1.15; if (s.t < dt * 1.5) sfx.door();
        v.doorPoint(s.side, tmp); this.pos.x = tmp.x; this.pos.z = tmp.z;
        this.yaw += angDiff(Math.atan2(v.pos.x - this.pos.x, v.pos.z - this.pos.z), this.yaw) * Math.min(1, dt * 12);
        animate(P, dt, { mode: v.kind === 'car' ? 'reach' : 'idle', time: G.now }, 18);
        g.position.copy(this.pos); g.rotation.set(0, this.yaw, 0);
        if (k >= 1) {
          if (v.driver && v.driver !== 'player' && G.onCarjack) { G.onCarjack(v, s.slide ? 1 : s.side); s.phase = 'pull'; s.t = 0; sfx.punch(); }   // drag the driver out first (from the passenger side: shoved out of their own door)
          else { s.phase = 'in'; s.t = 0; s.from.copy(this.pos); s.yaw0 = this.yaw; }
        }
      } else if (s.phase === 'pull') {
        v.wake(); v.doorT[di] = 1.15; if (s.slide) v.doorT[0] = 1.15; v.doorPoint(s.side, tmp); this.pos.x = tmp.x; this.pos.z = tmp.z;
        animate(P, dt, { mode: s.t < 0.22 ? 'reach' : 'idle', time: G.now, guard: s.t >= 0.22 }, 12);
        g.position.copy(this.pos); g.rotation.set(0, this.yaw + (s.t >= 0.22 ? s.side * 0.7 : 0), 0);
        if (s.t >= 0.5) { s.phase = 'in'; s.t = 0; s.from.copy(this.pos); s.yaw0 = this.yaw; if (s.slide) v.doorT[0] = 0; }
      } else if (s.phase === 'in') {
        const T = v.kind === 'cycle' ? 0.3 : 0.5, k = ease(Math.min(1, s.t / T)), ps = s.slide ? passSeat(v) : null;
        if (ps) v.toWorld(ps[0], ps[1], ps[2], tmp); else v.seatWorld(tmp); tmp.y += 0.1 - seatH(P, seatMode(v));
        g.position.lerpVectors(s.from, tmp, k); g.position.y += Math.sin(k * Math.PI) * (v.kind === 'boat' ? 0.7 : 0.18);
        g.rotation.set(0, s.yaw0 + angDiff(v.yaw, s.yaw0) * k, 0);
        animate(P, dt, { mode: seatMode(v), recline: v.recline }, 10);
        this.pos.copy(v.pos);
        if (s.t >= T && ps) {   // in the passenger seat: shut that door, then slide across
          if (v.driver) { this.abortSeq(); return; }   // (someone took the wheel meanwhile)
          v.chassis.add(g); g.position.set(ps[0], ps[1] + 0.1 - seatH(P, 'sit'), ps[2]); g.rotation.set(0, 0, 0); v.doorT[di] = 0; sfx.door(); s.phase = 'slide'; s.t = 0;
        } else if (s.t >= T) {
          this.sit(v); v.driver = 'player'; v.wake(); this.vehicle = v; s.phase = 'close'; s.t = 0; v.doorT[di] = 0;
          G.hud.msg(v.spec.arm ? v.spec.name + (G.touch ? ' – SKJUT: kanon · RAKET: raketer' : ' – vänster mus: kanon · höger mus: raketer') : v.spec.name); if (G.onEnterVehicle) G.onEnterVehicle(v);
        }
      } else if (s.phase === 'slide') {   // seated, shuffling sideways over to the driver's seat
        const T = 0.42, k = ease(Math.min(1, s.t / T)), ps = passSeat(v), S = v.spec.seat, h = 0.1 - seatH(P, 'sit'), b = Math.sin(k * Math.PI);
        if (v.driver) { this.abortSeq(); return; }
        g.position.set(lerp(ps[0], S[0], k), lerp(ps[1], S[1], k) + h + b * 0.05, lerp(ps[2], S[2], k)); g.rotation.set(0, 0, -b * 0.1);
        animate(P, dt, { mode: 'sit', recline: v.recline }, 10); this.pos.copy(v.pos); v.wake();
        if (s.t >= T) { this.sit(v); v.driver = 'player'; this.vehicle = v; this.seq = null; G.hud.msg(v.spec.arm ? v.spec.name + (G.touch ? ' – SKJUT: kanon · RAKET: raketer' : ' – vänster mus: kanon · höger mus: raketer') : v.spec.name); if (G.onEnterVehicle) G.onEnterVehicle(v); }
      } else { if (s.t > 0.25) { sfx.door(); this.seq = null; } this.drive(dt); }
    } else {   // exit
      if (s.phase === 'open') {
        v.doorT[di] = 1.15; if (s.t < dt * 1.5) sfx.door(); this.pos.copy(v.pos);
        animate(P, dt, { mode: seatMode(v), recline: v.recline }, 10);
        if (s.t >= 0.24 || v.kind !== 'car') {
          v.driver = null; this.vehicle = null; G.scene.add(g); g.visible = true;
          v.seatWorld(s.from); s.from.y += 0.1 - seatH(P, seatMode(v)); s.phase = 'out'; s.t = 0;
        }
      } else if (s.phase === 'out') {
        const k = ease(Math.min(1, s.t / 0.45)); if (s.to) tmp.copy(s.to); else { v.doorPoint(s.side, tmp); tmp.y = Math.max(groundY(tmp.x, tmp.z), v.pos.y - 0.4); }
        g.position.lerpVectors(s.from, tmp, k); g.position.y += Math.sin(k * Math.PI) * (s.to ? 0.6 : 0.15);
        this.yaw = v.yaw + s.side * 0.9 * k; g.rotation.set(0, this.yaw, 0);
        animate(P, dt, { mode: k < 0.5 ? seatMode(v) : 'idle', time: G.now, recline: v.recline }, 9);
        this.pos.copy(g.position);
        if (s.t >= 0.45) { this.pos.copy(tmp); this.vy = 0; v.doorT[di] = 0; v.input.hb = false; this.seq = null; sfx.door(); if (G.onLeaveVehicle) G.onLeaveVehicle(v); }
      }
    }
  }
  // instant bail-out (moving vehicle, aircraft in the air, wreck)
  leave(force, noRag) {
    const v = this.vehicle; if (!v) return;
    const side = v.spec.r * 0.55 + 1.1; let sd = 0;
    for (const s of [1, -1, 0]) { sd = s; v.toWorld(side * s, 0.2 + (s === 0 ? 1.2 : 0), 0, tmp); if (s === 0 || !pointBlocked(tmp.x, tmp.y + 1, tmp.z)) break; }
    this.pos.copy(tmp); this.vy = v.vel.y; this.yaw = v.yaw;
    const sp = v.speed;
    v.driver = null; const i = v.input; i.t = 0; i.s = 0; i.hb = false; i.up = 0; i.pitch = 0; i.strafe = 0;
    this.vehicle = null; this.seq = null; v.doorT[0] = v.doorT[1] = 0; sfx.door(); this.exitV = v; this.exitT = G.now + 2;
    if (this.person.group.parent !== G.scene) G.scene.add(this.person.group);
    this.person.group.visible = true; this.person.group.rotation.set(0, this.yaw, 0); this.person.group.position.copy(this.pos); this.person.fresh = true;
    if (G.onLeaveVehicle) G.onLeaveVehicle(v);
    // jumping out at speed (or being blown out): you hit the road and tumble
    const boom = v.destroyed && !v.sunk;
    const high = !v.onGround && this.pos.y - supportY(this.pos.x, this.pos.z, this.pos.y) > 25;
    if (high && !boom) { this.fx = v.vel.x; this.fz = v.vel.z; this.onGround = false; this.airT = 1; }   // bailing out at altitude: free fall, the parachute is yours to open
    else if (!noRag && (sp > 6 || boom)) { const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw); this.knock(v.vel.x + cy * sd * 2.5, v.vel.y + (boom ? 5.5 : 1.2), v.vel.z - sy * sd * 2.5, 0.3, v); }
    if (sp > 14 && !force && !high) this.damage((sp - 14) * 1.8);
  }

  update(dt) {
    if (this.pendingLook && this.lookSafe) this.setLook(this.pendingLook);
    const k = G.keys, P = this.person;
    if (!this.dead && this.hp < 100 && G.now - (this.hurtAt ?? -99) > 7) this.hp = Math.min(100, this.hp + dt * 4);   // health comes back after 7 s without taking damage
    if (this.rag) {
      fPrev = !!k.KeyF; this.updateRag(dt);
      if (this.dead) { this.deadT += dt; if (this.deadT > 4.5) this.respawn(); }
      return;
    }
    if (this.rise && !this.dead) {   // getting back up: fade from the ragdoll pose to kneeling, then stand
      const r = this.rise; r.t += dt; fPrev = !!k.KeyF;
      animate(P, dt, { mode: 'getup', k: ease(clamp((r.t - 0.3) / 0.55, 0, 1)) }, 0); blendFromRagdoll(P, r.snap, ease(clamp(r.t / 0.42, 0, 1)));
      P.group.position.copy(this.pos); P.group.rotation.set(0, this.yaw, 0); this.vel.set(0, 0, 0);
      if (r.t >= 0.9) this.rise = null;
      return;
    }
    if (this.dead) {
      this.deadT += dt; P.group.rotation.x = Math.max(-Math.PI / 2, P.group.rotation.x - dt * 4);
      this.vy -= 25 * dt; this.pos.y = Math.max(groundY(this.pos.x, this.pos.z) + 0.12, this.pos.y + this.vy * dt);
      animate(P, dt, { mode: 'dead' }, 6); P.group.position.copy(this.pos);
      if (this.deadT > 4.5) this.respawn();
      return;
    }
    const fNow = !!k.KeyF;
    if (G.mpRideV) { if (fNow && !fPrev && G.mpUnboard) G.mpUnboard(false); fPrev = fNow; return; }   // a passenger: js/online.js seats and moves us
    if (G.trainRide) { if (fNow && !fPrev && G.trainOff) G.trainOff(false); fPrev = fNow; return; }   // on board a train: js/train.js moves us
    if (fNow && !fPrev && !this.seq && !G.heroAir) { if (this.vehicle) this.startExit(); else if (G.trainNear && G.trainBoard && G.trainBoard()) { /* got on the train */ } else { const v = this.nearestVehicle(); if (v) this.startEnter(v); else if (G.mpBoard) G.mpBoard(); } }   // (swimming: boats only; no vehicle of our own close by: ride along with another online player)
    else if (fNow && !fPrev && this.seq && this.seq.type === 'enter' && this.seq.phase === 'walk' && this.seq.t > 0.1) this.abortSeq();   // F again on the way round: never mind
    fPrev = fNow;
    if (this.rag) return;   // bailed out of a moving vehicle this frame
    this.punchT = Math.max(0, this.punchT - dt * 2.6); this.aimT -= dt;
    if (this.seq) { this.updateSeq(dt); return; }
    if (this.vehicle) { this.drive(dt); return; }

    // ----- on foot -----
    let mz = (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0), mx = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0);
    const ax = G.axis; if (ax && (ax.x || ax.y)) { mz = ax.y; mx = ax.x; }   // analogue touch stick
    if (G.heroStep && G.heroStep(this, dt, mx, mz)) { spPrev = !!k.Space; return; }   // superhero moves: web swinging, wall climbing, flying (js/hero.js)
    const sy = Math.sin(G.camYaw), cy = Math.cos(G.camYaw);
    let dx = sy * mz - cy * mx, dz = cy * mz + sy * mx; const l = Math.hypot(dx, dz);
    this.moving = l > 0; this.sprint = this.moving && !!k.ShiftLeft && !this.swim;
    const aiming = (G.mouse.right && !G.heroHands) || this.aimT > 0;
    const want = this.swim ? (k.ShiftLeft ? 7 : 5) : G.heroHands ? 9.5 : this.sprint ? 8.2 : aiming ? 3.4 : 4.4;   // (superheroes always run)
    this.speedNow += ((l > 0 ? want : 0) - this.speedNow) * Math.min(1, dt * 9);   // accelerate / decelerate smoothly
    const ox = this.pos.x, oz = this.pos.z, oy = this.pos.y;
    if (this.chute) {   // under the canopy: A/D turn, W trades height for speed, S brakes
      this.yaw -= mx * 1.3 * dt; const gl = 7 + mz * 4; this.pos.x += Math.sin(this.yaw) * gl * dt; this.pos.z += Math.cos(this.yaw) * gl * dt;
      this.speedNow = 0; this.chuteLean += (mx * 0.35 - this.chuteLean) * Math.min(1, dt * 3);
    } else {
      if (l > 0) { dx /= l; dz /= l; this.mdx = dx; this.mdz = dz; }
      if (this.speedNow > 0.05 && this.mdx !== undefined) { this.pos.x += this.mdx * this.speedNow * dt; this.pos.z += this.mdz * this.speedNow * dt; }
      const wantYaw = aiming || G.fpNow ? G.camYaw : l > 0 ? Math.atan2(dx, dz) : this.yaw;
      this.yaw += angDiff(wantYaw, this.yaw) * Math.min(1, dt * (aiming || G.fpNow ? 20 : 10));
    }
    if (!this.onGround && (this.fx || this.fz)) {   // speed carried over from the aircraft you left
      this.pos.x += this.fx * dt; this.pos.z += this.fz * dt; const kd = Math.min(1, dt * (this.chute ? 1.5 : 0.3)); this.fx -= this.fx * kd; this.fz -= this.fz * kd;
    }
    q.x = this.pos.x; q.z = this.pos.z; resolveStatic(q, 0.38, this.pos.y); this.pos.x = q.x; this.pos.z = q.z;
    for (const v of G.vehicles) {
      if (!v.active || Math.abs(v.pos.y - this.pos.y) > 2.2 || (v === this.exitV && G.now < this.exitT)) continue;   // (not the vehicle you just jumped out of)
      const ddx = this.pos.x - v.pos.x, ddz = this.pos.z - v.pos.z, R = v.spec.r * 0.7 + 0.35, d = Math.hypot(ddx, ddz);
      if (d < R && d > 0.01) {
        this.pos.x += ddx / d * (R - d); this.pos.z += ddz / d * (R - d);
        if (v.speed > 5.5 && ddx * v.vel.x + ddz * v.vel.z > 0) {   // run over
          sfx.punch(); this.damage(Math.min(40, (v.speed - 5) * 2)); this.knock(v.vel.x * 0.9, 2.2 + v.speed * 0.15, v.vel.z * 0.9, -0.4); return;
        }
      }
    }
    for (const n of G.peds) {   // people are solid: you bump into them and shove them a little
      if (n.dead) continue; const ddx = this.pos.x - n.pos.x, ddz = this.pos.z - n.pos.z, d = Math.hypot(ddx, ddz);
      if (d < 0.62 && d > 0.001 && Math.abs(n.pos.y - this.pos.y) < 1.6) { const pen = 0.62 - d; this.pos.x += ddx / d * pen * 0.6; this.pos.z += ddz / d * pen * 0.6; n.pos.x -= ddx / d * pen * 0.4; n.pos.z -= ddz / d * pen * 0.4; if (this.sprint) n.bumped(this); }
    }
    this.pos.x = clamp(this.pos.x, -HALF + 30, HALF - 30); this.pos.z = clamp(this.pos.z, -HALF + 30, HALF - 30);
    if (k.Space && this.onGround && !this.swim && !G.heroHands) { this.vy = 7.6; this.onGround = false; }   // (superheroes: hold to charge, js/hero.js)
    if (this.chute) this.vy += (-(5.5 - mz * 1.5) - this.vy) * Math.min(1, dt * 2.5); else this.vy = Math.max(-58, this.vy - 25 * dt);
    this.pos.y += this.vy * dt;
    const gy = supportY(this.pos.x, this.pos.z, oy + 0.3);
    if (this.pos.y <= gy) {
      const hard = this.vy < -12.5 && gy > -0.6;
      if (this.vy < -16 && gy > -0.6) this.damage((-this.vy - 16) * 7);   // water breaks the fall
      this.pos.y = gy; this.vy = 0; this.onGround = true; this.airT = 0; this.fx = this.fz = 0; this.freefall = false; this.dropChute();
      if (hard) this.knock((this.pos.x - ox) / dt * 0.8, 0, (this.pos.z - oz) / dt * 0.8, 0.5);   // a hard landing takes you off your feet
      if (this.rag) return;
    } else {
      this.onGround = false; this.airT += dt;
      if (!this.chute) {
        const agl = this.pos.y - gy, can = agl > 22 && this.vy < -9;   // high enough for the parachute: Space opens it, and it opens by itself before it is too late
        this.freefall = can;
        if (can && ((k.Space && !spPrev) || agl < 55)) this.openChute();
        else if (!can && this.vy < -19) { this.knock((this.pos.x - ox) / dt, this.vy, (this.pos.z - oz) / dt, 0.2); return; }   // too low for it: tumbling through the air
      }
    }
    this.swim = gy < -1.3 && this.pos.y <= -1.15;
    if (this.swim) { this.pos.y = -1.15; this.vy = 0; this.onGround = false; }
    this.vel.set((this.pos.x - ox) / dt, this.vy, (this.pos.z - oz) / dt);
    const sp = this.speedNow, run = sp > 5.6;
    this.phase += dt * (this.swim ? 3.4 + sp * 0.62 : run ? 4.4 + sp * 1.02 : 2.6 + sp * 1.35) * (sp > 0.3 ? 1 : 0);
    spPrev = !!k.Space; this.tilt += ((this.freefall ? 1.2 : 0) - this.tilt) * Math.min(1, dt * 4);
    const mode = this.swim ? 'swim' : this.chute ? 'chute' : this.freefall ? 'skydive' : this.airT > 0.12 ? 'air' : sp > 0.5 ? (run ? 'run' : 'walk') : 'idle';
    animate(P, dt, { mode, phase: this.phase, time: G.now, aim: aiming && !this.swim && !this.chute && !this.freefall && !(this.reloadP > 0), aimPitch: G.camPitch, punch: this.punchT, reload: this.reloadP || 0, throwing: this.throwT || 0 });
    if (P.step && this.onGround) sfx.step && sfx.step(run);
    P.group.position.copy(this.pos); P.group.rotation.set(this.swim ? 1.25 : this.tilt, this.yaw, this.chute ? this.chuteLean : 0, 'YXZ');
    if (this.chute) { const c = this.chute; c.t += dt; const sc = Math.min(1, 0.15 + c.t * 1.8); c.g.scale.set(sc, Math.min(1, 0.35 + c.t * 1.4), sc); c.g.position.copy(this.pos); c.g.position.y += shoulderLift(P); c.g.rotation.set(0, this.yaw, this.chuteLean, 'YXZ'); }
    if (this.swim) { const d = P.fit ? P.J[1].y * P.look.h - 1.068 : 0; P.group.position.y += 0.75 - (Math.abs(d) < 0.02 ? 0 : 0.315 * d); }   // (a longer / shorter body from the creator: the chest stays at the surface)
  }

  drive(dt) {
    const k = G.keys, v = this.vehicle, i = v.input;
    if (v.destroyed) { this.leave(true); return; }
    i.t = (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0); i.s = (k.KeyA ? 1 : 0) - (k.KeyD ? 1 : 0);
    const down = k.KeyC || k.ControlLeft || k.ShiftLeft;
    if (v.kind === 'heli') { i.up = (k.Space ? 1 : 0) - (down ? 1 : 0); i.strafe = (k.KeyE ? 1 : 0) - (k.KeyQ ? 1 : 0); }
    else if (v.kind === 'plane') { i.pitch = (k.Space || k.ArrowDown ? 1 : 0) - (k.KeyC || k.ControlLeft || k.ArrowUp ? 1 : 0); i.strafe = (k.KeyQ ? 1 : 0) - (k.KeyE ? 1 : 0); }
    else i.hb = !!k.Space;
    const ax = G.axis;   // analogue touch stick: steer / roll on x; heli forward-back and plane pitch (pull back = nose up) on y
    if (ax) { i.s = clamp(i.s - ax.x, -1, 1); if (v.kind === 'heli') i.t = clamp(i.t + ax.y, -1, 1); else if (v.kind === 'plane') i.pitch = clamp(i.pitch - ax.y, -1, 1); }
    this.pos.copy(v.pos); this.vel.copy(v.vel); this.yaw = v.yaw; this.onGround = v.onGround; this.vy = 0; this.swim = false; this.speedNow = 0;
    if (this.person.group.visible) animate(this.person, dt, { mode: seatMode(v), steer: v.steer, recline: v.recline, crank: v.crank, cyc: v.spec.cyc, seat: v.spec.seat }, 10);
  }
}

// ---------- third person camera ----------
export function updateCamera(dt) {
  const p = G.player, cam = G.camera, m = G.mouse, v = p.vehicle || (p.seq && p.seq.phase !== 'walk' ? p.seq.v : null) || G.mpRideV || G.trainRide || null;
  if (m.dx || m.dy) lastMouseT = G.now;
  const sens = G.scoped ? 0.0005 : 0.0024, fpFoot = G.fp && !v && !p.rag && !p.rise && !p.dead && !p.seq, fpVeh = G.fp && !!v && v === p.vehicle && !p.seq && !p.dead;
  G.fpNow = fpFoot || fpVeh; fpBody(fpFoot, fpVeh);
  if (fpVeh) {   // first person in a vehicle: the mouse looks around from the seat, and the view drifts back to straight ahead
    fpYO -= m.dx * sens; fpPO = clamp(fpPO + m.dy * sens, -1.1, 1.2); m.dx = m.dy = 0;
    if (G.now - lastMouseT > 1.4 && !m.left) { const k = Math.min(1, dt * 2.2); fpYO += angDiff(0, fpYO) * k; fpPO += (0 - fpPO) * k; }
    G.camYaw = v.yaw + fpYO; G.camPitch = clamp(fpPO + (v.kind === 'plane' ? -(v.pitch || 0) : 0.06), -1.45, 1.45);
  } else { fpYO = fpPO = 0; G.camYaw -= m.dx * sens; G.camPitch = clamp(G.camPitch + m.dy * sens, fpFoot ? -1.45 : -0.75, fpFoot ? 1.45 : 1.35); m.dx = m.dy = 0; }
  if (G.fpNow) {
    const cp = Math.cos(G.camPitch); camDir.set(Math.sin(G.camYaw) * cp, -Math.sin(G.camPitch), Math.cos(G.camYaw) * cp);
    eyePos(cam.position); p.camDist = 0;
    if (shake > 0) { cam.position.x += (Math.random() - 0.5) * shake * 0.3; cam.position.y += (Math.random() - 0.5) * shake * 0.3; shake = Math.max(0, shake - dt * 2.5); }
    tmp.copy(cam.position).add(camDir); cam.lookAt(tmp);
    if (v && (v.kind === 'plane' || v.kind === 'heli')) cam.rotateZ(-(v.roll || 0) * (v.onGround ? 0 : 0.8));
    const near = v ? 0.3 : 0.15; if (cam.near !== near) { cam.near = near; cam.updateProjectionMatrix(); }
    const fov = G.scoped ? 11 : 70 + (v ? Math.min(14, v.speed * 0.2) : 0) - (G.mouse.right && !v && !G.heroHands ? 14 : 0);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * (G.scoped || cam.fov < 40 ? 14 : 4)); cam.updateProjectionMatrix(); }
    return;
  }
  if (cam.near !== 0.4) { cam.near = 0.4; cam.updateProjectionMatrix(); }
  let dist, ty;
  if (v) {
    dist = v.spec.cam + v.speed * 0.035; ty = v.spec.camY || (v.kind === 'heli' || v.kind === 'plane' ? 2.2 : 1.5);
    if (v.speed > 3 && G.now - lastMouseT > 1.4 && !m.left) {
      G.camYaw += angDiff(Math.atan2(v.vel.x, v.vel.z), G.camYaw) * Math.min(1, dt * 2.6);
      const wantP = v.kind === 'plane' ? clamp(0.2 - v.pitch * 0.6, -0.5, 0.9) : 0.26;
      G.camPitch += (wantP - G.camPitch) * Math.min(1, dt * 1.5);
    }
  } else {   // on foot: the camera height follows the neck of a taller / shorter figure (js/creator.js); 0 for the default look
    const P = p.person, n = P.J[2].y * P.look.h - 1.511, dy = Math.abs(n) < 0.03 ? 0 : clamp(n, -0.4, 1.0);
    if (G.scoped) { dist = 0.05; ty = 1.66 + dy; p.camDist = dist; } else { dist = (G.mouse.right && !G.heroHands ? 2.5 : 4.4) + Math.max(0, dy) * 1.2; ty = 1.6 + dy; }
  }
  p.camDist = lerp(p.camDist ?? dist, dist, Math.min(1, dt * 5)); dist = p.camDist;
  const cp = Math.cos(G.camPitch), sy = Math.sin(G.camYaw), cy = Math.cos(G.camYaw);
  camDir.set(sy * cp, -Math.sin(G.camPitch), cy * cp);
  const fp = v ? v.pos : p.pos, sh = v || G.scoped ? 0 : 0.55;
  const tx = fp.x - cy * sh, tz = fp.z + sy * sh, tY = fp.y + ty;   // shoulder offset (screen right)
  const free = rayStatic(tx, tY, tz, -camDir.x, -camDir.y, -camDir.z, dist + 0.4, 0.5) - 0.4;
  dist = G.scoped ? 0.05 : Math.max(0.6, Math.min(dist, free));
  cam.position.set(tx - camDir.x * dist, tY - camDir.y * dist, tz - camDir.z * dist);
  const gy = groundY(cam.position.x, cam.position.z) + 0.35; if (cam.position.y < gy) cam.position.y = gy;
  if (cam.position.y < 0.3 && getH(cam.position.x, cam.position.z) < 0) cam.position.y = 0.3;
  if (G.camClamp) G.camClamp(cam.position);   // inside a shop / bank (js/interiors.js)
  if (shake > 0) { cam.position.x += (Math.random() - 0.5) * shake; cam.position.y += (Math.random() - 0.5) * shake; shake = Math.max(0, shake - dt * 2.5); }
  tmp.copy(cam.position).add(camDir); cam.lookAt(tmp);
  if (v && v.kind === 'plane' && !v.onGround) cam.rotateZ(-v.roll * 0.35);   // lean with the aircraft a little so a bank reads as a bank
  const fov = G.scoped ? 11 : 62 + (v ? Math.min(18, v.speed * 0.28) : 0) - (G.mouse.right && !v && !G.heroHands ? 12 : 0);
  if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * (G.scoped || cam.fov < 40 ? 14 : 4)); cam.updateProjectionMatrix(); }
}
