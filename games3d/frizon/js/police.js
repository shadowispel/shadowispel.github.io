import { THREE, clamp, angDiff } from './util.js';
import { G } from './state.js';
import { getH, nodes, groundY, nearestNode } from './terrain.js';
import { pointBlocked, supportY, lineOfSight, addBox } from './collide.js';
import { veg } from './city.js';
import { Vehicle, spawnParked, respawnLater } from './vehicles.js';
import { Ped, ejectDriver, scareAround, throwOut, COP, SWAT, drivers } from './npc.js';
import { sirenMats, info } from './assets.js';
import { setVest } from './rig.js';
import * as fx from './fx.js';
import { sfx } from './audio.js';
import { GN } from './gnesta_map.js';
import { GN_STATIONS } from './gnesta.js';
import { shotLine, shotImpact } from './weapons.js';

// Wanted level: every crime has a level (1-5). Committing it raises the stars TO that level, never past it.
// Response per star:        -   1    2    3    4    5   (a second van only once the first team is dead, a second helicopter only once the first is down)
const CARS = [0, 1, 1, 2, 2, 3], VANS = [0, 0, 0, 0, 1, 1], HELIS = [0, 0, 0, 0, 1, 1];
const CREW = [0, 1, 2, 2, 2, 2], FOOT = [0, 1, 2, 4, 4, 6], SPAWN = [0, 12, 10, 8, 8, 6], JOIN = 100;
// Units are dispatched from the nearest police station and drive there along the roads (a station more than FAR_ROUTE away by road:
// they start ROUTE_OUT out along its route instead). The stars start to drop while nobody sees you - also before anyone has arrived.
const FAR_ROUTE = 1200, ROUTE_OUT = 720, DROPF = [0, 10, 10, 15, 20, 25];
// Sight: a unit sees you inside its range with a clear line of sight, or always when very close. Stars drop while nobody does.
const SEE_FOOT = 70, SEE_CAR = 90, SEE_HELI = 150, SEE_CLOSE = 30, DROP_NEXT = 7, UNSEEN_REPEAT = 20;
const units = [], helis = [];
let evade = 0, spawnT = 0, lastCrimeT = -99, peakW = 0, chaseT0 = 0, lostT = -99, pendT = -99, seenNow = false, seenT = -99, copK = 0, swatK = 0, swatMsg = false;
const a3 = new THREE.Vector3(), b3 = new THREE.Vector3();
export let sirenNear = 0;

// is any police unit seeing the player right now
function look() {
  const p = G.player.pos, px = p.x, py = p.y + 1.2, pz = p.z;
  const can = (x, y, z, R) => { const d = Math.hypot(x - px, z - pz); return d < SEE_CLOSE || (d < R && lineOfSight(x, y, z, px, py, pz)); };
  for (const n of G.peds) if (n.cop && !n.dead && !n.rag && can(n.pos.x, n.pos.y + 1.6, n.pos.z, SEE_FOOT)) return true;
  for (const v of G.vehicles) {
    if (!v.cop || !v.driver || v.driver === 'player' || v.destroyed || !v.active) continue;
    if (v.kind === 'heli') { if (!v.driver.leave && v.pos.distanceTo(p) < SEE_HELI) return true; }
    else if (can(v.pos.x, v.pos.y + 1.4, v.pos.z, SEE_CAR)) return true;
  }
  return false;
}
function raise(L) {
  if (G.wanted === 0) { chaseT0 = G.now; peakW = 0; }
  sfx.star(); G.wanted = L; peakW = Math.max(peakW, L); evade = 0; lastCrimeT = G.now; pendT = -99;
  if (!units.length) spawnT = Math.min(spawnT, L <= 2 ? 2.5 : 0.5);
}
export const police = {
  // L: the crime's level. Minor crimes (1-2) nobody in uniform saw only count when repeated within 20 s; serious ones count at once.
  crime(L) {
    if (G.player.dead) return; L = clamp(Math.round(L), 1, 5);
    if (G.wanted > 0) { evade = 0; lastCrimeT = G.now; }
    if (L <= G.wanted) return;
    if (L <= 2 && !police.seen && G.now - pendT > UNSEEN_REPEAT) { pendT = G.now; return; }
    raise(L);
  },
  // somebody died by the player's hand: officers / police cars 1-3 -> 4, 4+ -> 5; two insatsstyrka members -> 5. Civilians: no stars.
  kill(n) {
    if (n.swat) { swatK++; copK++; lostT = G.now; police.crime(swatK >= 2 || copK >= 4 ? 5 : 4); }
    else if (n.cop) { copK++; lostT = G.now; police.crime(copK >= 4 ? 5 : 4); }
  },
  // a police car (counts like an officer) or a police helicopter (5) destroyed by the player - also one of another online player's (js/online.js)
  wreck(heli) { if (heli) police.crime(5); else { copK++; lostT = G.now; police.crime(copK >= 4 ? 5 : 4); } },
  // an alarm (robbery): at least this many stars at once, never fewer than you already have
  atLeast(s) { if (G.player.dead) return; s = clamp(Math.round(s), 0, 5); if (s > G.wanted) raise(s); else if (G.wanted > 0) { evade = 0; lastCrimeT = G.now; } },
  clear() {
    evade = 0; G.wanted = 0; pendT = -99; copK = swatK = 0; swatMsg = false;
    for (const u of units) { u.v.npc = true; u.v.driver = null; u.v.input.t = 0; u.v.removeRider(); } units.length = 0;
    for (const h of helis) h.leave = true;
    for (const n of [...G.peds]) if (n.cop) n.remove();
  },
  // paint shop: the stars go away, but only while no unit is looking at you
  respray() { if (G.wanted === 0 || police.seen) return false; police.clear(); return true; },
  get seen() { if (G.now - seenT > 0.2 || G.now < seenT) { seenT = G.now; seenNow = look(); } return seenNow; },
  get evading() { return G.wanted > 0 && evade > 2; },
  get units() { return units; }, get helis() { return helis; },   // (for testing in the console)
};

const blockedAt = (x, y, z) => groundY(x, z) < -0.8 || pointBlocked(x, y + 1.2, z);

class Unit {
  constructor(v, van = false, path = null) { this.v = v; this.van = van; v.driver = this; v.npc = true; v.cop = true; v.keep = true; v.addRider(van ? SWAT : COP); this.stuckT = 0; this.revT = 0; this.shootT = 1; this.deployed = false; this.path = path; this.pi = 0; this.losT = 0; this.reT = 8; }
  // on the way from the station: follow the road route until close to the player (or the route ends), then the direct chase below
  drive(dt) {
    const v = this.v, p = v.pos, tp = G.player.pos, inp = v.input, P = this.path, sp = v.fwdSpeed, dist = Math.hypot(tp.x - p.x, tp.z - p.z);
    this.losT -= dt; if (this.losT <= 0) { this.losT = 0.5; if (dist < 35 || (dist < 75 && lineOfSight(p.x, p.y + 1.4, p.z, tp.x, tp.y + 1.2, tp.z))) { this.path = null; return false; } }
    this.reT -= dt; if (this.reT <= 0) { this.reT = 8; const e = nodes[P[P.length - 1]]; if (Math.hypot(e.x - tp.x, e.z - tp.z) > 80) { const r = route(nearestNode(p.x, p.z), tp); if (r) { this.path = r; this.pi = 0; return true; } } }
    let n = nodes[P[this.pi]];
    while (this.pi < P.length - 1 && Math.hypot(n.x - p.x, n.z - p.z) < 10) n = nodes[P[++this.pi]];
    if (this.pi >= P.length - 1 && Math.hypot(n.x - p.x, n.z - p.z) < 10) { this.path = null; return false; }
    const a = this.pi > 0 ? nodes[P[this.pi - 1]] : null; let dx = n.x - (a ? a.x : p.x), dz = n.z - (a ? a.z : p.z); const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const tx = n.x - dz * 2.2, tz = n.z + dx * 2.2, diff = angDiff(Math.atan2(tx - p.x, tz - p.z), v.yaw);   // (the right-hand lane, like the traffic)
    let s = clamp(diff * 2.4, -1, 1), lim = (n.city ? 21 : 27) * (1 - Math.min(0.6, Math.abs(diff) * 0.8));   // (about 75 / 95 km/h with the siren on)
    if (this.pi < P.length - 1) { const m = nodes[P[this.pi + 1]], turn = Math.abs(angDiff(Math.atan2(m.x - n.x, m.z - n.z), Math.atan2(dx, dz))), dn = Math.hypot(n.x - p.x, n.z - p.z); if (turn > 0.5 && dn < 12 + sp * 1.2) lim = Math.min(lim, 8 + (1 - Math.min(1, turn / 1.6)) * 12); }
    const L = 6 + Math.abs(sp) * 0.45, fa = 0.45, sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
    const bl = blockedAt(p.x + Math.sin(v.yaw + fa) * L, p.y, p.z + Math.cos(v.yaw + fa) * L), br = blockedAt(p.x + Math.sin(v.yaw - fa) * L, p.y, p.z + Math.cos(v.yaw - fa) * L), bc = blockedAt(p.x + sy * L * 0.8, p.y, p.z + cy * L * 0.8);
    if (bl && !br) s = -1; else if (br && !bl) s = 1; else if (bc) { s = diff > 0 ? 1 : -1; lim = Math.min(lim, 6); }
    for (const o of G.vehicles) {   // traffic ahead in our lane: slow down and pull out to the left to get past
      if (o === v || !o.active || o.destroyed || Math.abs(o.pos.y - p.y) > 3) continue; const rx = o.pos.x - p.x, rz = o.pos.z - p.z, f = rx * sy + rz * cy;
      if (f < 1 || f > 9 + sp * 1.1 || Math.abs(rx * cy - rz * sy) > 2.2 + o.spec.r * 0.4) continue;
      s = clamp(s + 0.6, -1, 1); lim = Math.min(lim, Math.max(7, o.speed + 3)); break;
    }
    inp.hb = false; inp.s = s; inp.t = sp < lim ? 1 : sp > lim + 3 ? -0.7 : 0.15;
    if (Math.abs(sp) < 1) { this.stuckT += dt; if (this.stuckT > 1.4) { this.stuckT = 0; this.revT = 1.3; this.revS = -s || 1; } } else this.stuckT = 0;
    return true;
  }
  update(dt) {
    const v = this.v, p = v.pos, pl = G.player, tp = pl.pos, w = G.wanted;
    if (this.revT <= 0 && this.path && this.drive(dt)) return;
    const lead = pl.vehicle ? clamp(Math.hypot(tp.x - p.x, tp.z - p.z) / 60, 0, 0.8) : 0;
    const tx = tp.x + pl.vel.x * lead, tz = tp.z + pl.vel.z * lead, dx = tx - p.x, dz = tz - p.z, dist = Math.hypot(dx, dz);
    const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), sp = v.fwdSpeed, inp = v.input;
    const diff = angDiff(Math.atan2(dx, dz), v.yaw);
    inp.hb = false;
    if (this.revT > 0) { this.revT -= dt; inp.t = -1; inp.s = this.revS; return; }
    let s = clamp(diff * 2.6, -1, 1), t = 1;
    // feelers
    const L = 7 + Math.abs(sp) * 0.55, fa = 0.5;
    const bl = blockedAt(p.x + Math.sin(v.yaw + fa) * L, p.y, p.z + Math.cos(v.yaw + fa) * L), br = blockedAt(p.x + Math.sin(v.yaw - fa) * L, p.y, p.z + Math.cos(v.yaw - fa) * L);
    const bc = blockedAt(p.x + sy * L * 0.8, p.y, p.z + cy * L * 0.8);
    if (bl && !br) s = -1; else if (br && !bl) s = 1; else if (bc) { s = diff > 0 ? 1 : -1; if (sp > 8) t = -0.6; }
    if (Math.abs(diff) > 1.1 && sp > 14) { t = -0.4; inp.hb = true; }
    const slowTarget = !pl.vehicle || pl.vel.lengthSq() < 16;
    if (slowTarget && dist < (this.van ? 34 : pl.vehicle ? 20 : 30)) {      // stop and get out (earlier when you are on foot, so they do not run you over; the insatsstyrka keeps its distance)
      t = sp > 1 ? -1 : 0; inp.hb = true; s = 0;
      if (Math.abs(sp) < 2.5 && !this.deployed) {
        let foot = 0; for (const n of G.peds) if (n.cop && !n.swat && !n.dead) foot++;
        const crew = this.van ? 4 : Math.min(CREW[w], FOOT[w] - foot);
        if (crew > 0) {
          this.deployed = true; v.driver = null; inp.t = 0; v.removeRider(); v.doorT[0] = v.doorT[1] = 1.1;
          for (let k = 0; k < crew; k++) {
            const side = k % 2 ? -1 : 1, back = (k >> 1) * 1.6 - (this.van ? 0.8 : 0), R = v.spec.r + 0.5;
            const n = new Ped(p.x + cy * side * R - sy * back, p.z - sy * side * R - cy * back, { cop: true, swat: this.van }); n.shootT = 0.6 + Math.random(); n.squad = k;
          }
          return;
        }
      }
    }
    inp.t = t; inp.s = s;
    if (Math.abs(sp) < 1 && t > 0) { this.stuckT += dt; if (this.stuckT > 1.1) { this.stuckT = 0; this.revT = 1.3; this.revS = -s || 1; } } else this.stuckT = 0;
    // shoot from the car
    this.shootT -= dt;
    if (w >= 3 && !this.van && dist < 35 && this.shootT <= 0) {
      this.shootT = 1.2 - w * 0.08;
      a3.set(p.x, p.y + 1.3, p.z); b3.copy(tp); b3.y += 1;
      if (shotLine(a3, b3, v, pl.vehicle) < a3.distanceTo(b3) - 0.3) { this.shootT = 0.4; return; }   // no clear line of fire: hold it (js/weapons.js)
      const hit = Math.random() < 0.09; if (!hit) { b3.x += (Math.random() - 0.5) * 4; b3.z += (Math.random() - 0.5) * 4; b3.y += Math.random(); }
      const tb = hit ? Infinity : shotLine(a3, b3, v, pl.vehicle); if (tb < a3.distanceTo(b3) - 0.05) shotImpact(a3, b3, tb); else fx.tracer(a3, b3);
      sfx.shot('pistol', G.camera.position.distanceTo(p)); if (G.onCopShot) G.onCopShot(v);
      if (hit) { if (pl.vehicle) pl.vehicle.damage(4 + w); else pl.damage(5 + w); }
    }
  }
}

class HeliUnit {
  constructor(v) { this.v = v; v.driver = this; v.cop = true; v.rotor = 1; this.ang = Math.random() * 6.28; this.shootT = 2; this.leave = false; }
  update(dt) {
    const v = this.v, p = v.pos, pl = G.player, tp = pl.pos, inp = v.input;
    this.ang += dt * 0.22;
    let tx = tp.x + Math.sin(this.ang) * 42, tz = tp.z + Math.cos(this.ang) * 42, ty = Math.max(tp.y + 36, supportY(p.x, p.z, 2000) + 30);
    if (Math.hypot(tx - p.x, tz - p.z) > 90) ty = Math.max(ty, 190);
    if (this.leave) { tx = p.x + Math.sin(v.yaw) * 200; tz = p.z + Math.cos(v.yaw) * 200; ty = p.y + 60; }
    const dx = tx - p.x, dz = tz - p.z, sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
    const face = this.leave ? v.yaw : Math.atan2(tp.x - p.x, tp.z - p.z);
    inp.s = clamp(angDiff(face, v.yaw) * 1.5, -1, 1);
    inp.t = clamp((dx * sy + dz * cy) / 40, -1, 1); inp.strafe = clamp(-(dx * cy - dz * sy) / 25, -1, 1);
    inp.up = clamp((ty - p.y) / 8, -1, 1);
    this.shootT -= dt; const dist = p.distanceTo(tp);
    if (!this.leave && G.wanted >= 3 && dist < 95 && this.shootT <= 0) {
      this.shootT = 0.5; a3.copy(p); a3.y += 1; b3.copy(tp); b3.y += 1;
      if (shotLine(a3, b3, v, pl.vehicle) < a3.distanceTo(b3) - 0.3) return;   // under a roof, behind a wall or a vehicle: no shot
      const hit = Math.random() < 0.06; if (!hit) { b3.x += (Math.random() - 0.5) * 6; b3.z += (Math.random() - 0.5) * 6; }
      const tb = hit ? Infinity : shotLine(a3, b3, v, pl.vehicle); if (tb < a3.distanceTo(b3) - 0.05) shotImpact(a3, b3, tb); else fx.tracer(a3, b3);
      sfx.shot('rifle', dist * 0.6); if (G.onCopShot) G.onCopShot(v);
      if (hit) { if (pl.vehicle) pl.vehicle.damage(5); else pl.damage(7); } else if (tb >= a3.distanceTo(b3) - 0.05) fx.dust(b3.x, groundY(b3.x, b3.z), b3.z);
    }
  }
}

// a light bar for the insatsstyrka van (the van model has none): two shared boxes with the flashing siren materials
let barGeo = null;
export function lightBar(v) {
  const red = sirenMats.find(m => m.name === 'siren_red'), blue = sirenMats.find(m => m.name === 'siren_blue'); if (!red || !blue) return;
  barGeo ||= new THREE.BoxGeometry(0.5, 0.13, 0.22); const inf = info[v.spec.model];
  for (const [x, m] of [[0.3, red], [-0.3, blue]]) { const b = new THREE.Mesh(barGeo, m); b.position.set(x, inf.max.y + 0.06, inf.max.z * 0.42); v.chassis.add(b); }
}
// ---------------- police stations ----------------
// The lots were checked in the running game: next to a road, clear flat ground, not in a lane, a building or water. a = facing (towards the road).
export const STATIONS = GN ? GN_STATIONS : [
  { name: 'Polisstationen Centrum', x: 83, z: 420, a: Math.PI / 2, ap: 7 },
  { name: 'Polisstationen Villastaden', x: -825, z: 482, a: 0, ap: 6 },
  { name: 'Polisstationen Strandbyn', x: -16, z: 2284, a: Math.PI / 2, ap: 4 },
];
const SW = 14, SD = 10, SH = 6.5;
function texOf(draw) { const c = document.createElement('canvas'); c.width = 512; c.height = 128; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
// the buildings (called while the world is built, before the vegetation is planted: clears the trees on the lot)
export function buildStations(scene) {
  const signT = texOf(g => { g.fillStyle = '#1f4fa8'; g.fillRect(0, 0, 512, 128); g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(8, 8, 496, 112); g.fillStyle = '#fff'; g.font = '900 88px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('POLIS', 256, 68); });
  const padT = texOf(g => { g.canvas.height = 256; g.canvas.width = 256; g.fillStyle = '#3b3e44'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#f2c230'; g.lineWidth = 12; g.beginPath(); g.arc(128, 128, 110, 0, 7); g.stroke(); g.fillStyle = '#fff'; g.font = '900 150px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', 128, 136); });
  const M = o => new THREE.MeshStandardMaterial(o), wall = M({ color: 0xd9dce1, roughness: 0.85 }), blue = M({ color: 0x1f4fa8, roughness: 0.6 }), glass = M({ color: 0x1b2633, roughness: 0.15, metalness: 0.3 });
  const lamp = M({ color: 0x2050ff, emissive: 0x3060ff, emissiveIntensity: 2.5 }), asph = M({ color: 0x46494f, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const signM = new THREE.MeshBasicMaterial({ map: signT }), padM = M({ map: padT, roughness: 0.9 });
  for (const S of STATIONS) {
    const y = S.y = groundY(S.x, S.z), g = new THREE.Group(); g.position.set(S.x, y, S.z); g.rotation.y = S.a;
    const box = (w, h, d, m, x, yy, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, yy, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
    box(SW, SH, SD, wall, 0, SH / 2 - 0.3, 0); box(SW + 0.06, 0.9, SD + 0.06, blue, 0, SH - 1.3, 0); box(SW + 0.3, 0.25, SD + 0.3, wall, 0, SH, 0);
    box(3.2, 2.7, 0.12, glass, 0, 1.35, SD / 2 + 0.02); for (const u of [-5, -2.9, 2.9, 5]) box(1.4, 1.5, 0.1, glass, u, 2.1, SD / 2 + 0.02); for (const u of [-1.95, 1.95]) box(0.28, 0.28, 0.28, lamp, u, 3, SD / 2 + 0.16);
    for (const [u, z, r] of [[0, SD / 2 + 0.05, 0], [SW / 2 + 0.05, 0, Math.PI / 2], [-SW / 2 - 0.05, 0, -Math.PI / 2]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.85), signM); m.position.set(u, SH - 1.3, z); m.rotation.y = r; g.add(m); }
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), padM); pad.rotation.x = -Math.PI / 2; pad.position.y = SH + 0.14; g.add(pad);
    const ap = new THREE.Mesh(new THREE.PlaneGeometry(SW + 4, S.ap), asph); ap.rotation.x = -Math.PI / 2; ap.position.set(0, 0.06, SD / 2 + S.ap / 2); ap.receiveShadow = true; g.add(ap);
    scene.add(g);
    const ca = Math.abs(Math.cos(S.a)) > 0.5, hx = (ca ? SW : SD) / 2, hz = (ca ? SD : SW) / 2; addBox(S.x - hx, S.z - hz, S.x + hx, S.z + hz, y + SH + 0.15);   // (the lots face along the axes)
    const sa = Math.sin(S.a), ca2 = Math.cos(S.a), W = (u, v) => [S.x + ca2 * u + sa * v, S.z - sa * u + ca2 * v];
    [S.fx, S.fz] = W(0, SD / 2 + S.ap + 3); S.pad = new THREE.Vector3(S.x, y + SH + 0.3, S.z); S.W = W;
    for (let i = veg.length - 1; i >= 0; i--) { const o = veg[i], dx = o.x - S.x, dz = o.z - S.z, u = ca2 * dx - sa * dz, v = sa * dx + ca2 * dz; if (Math.abs(u) < SW / 2 + 3 && v > -SD / 2 - 3 && v < SD / 2 + S.ap + 1) veg.splice(i, 1); }
  }
}
// two parked police cars in front of each station (theirs to take: stealing one is a crime)
function parkStationCars() {
  for (const S of STATIONS) for (const u of [-4.4, 4.4]) { const [x, z] = S.W(u, SD / 2 + 2.4), v = new Vehicle('police', x, z, S.a + Math.PI / 2); v.cop = true; v.station = true; G.vehicles.push(v); }
  // now and then an armed helicopter on the roof pad (taking it is a crime, like the cars); after it is gone it may come back, or not
  const GUN = 0.55;
  for (const S of STATIONS) { const s = { type: 'gunship', x: S.pad.x, z: S.pad.z, yaw: S.a, roof: true, chance: GUN, cop: true }; if (Math.random() < GUN) spawnParked(s); else respawnLater(s); }
}
export const stationAt = (x, z) => { let b = null, bd = Infinity; for (const S of STATIONS) { const d = Math.hypot(S.x - x, S.z - z); if (d < bd) { bd = d; b = S; } } return b; };

// ---------------- routes: shortest way along the roads (Dijkstra over the road graph) ----------------
let dD = null, dP = null; const hk = [], hv = [];
function hpush(k, v) { let i = hk.length; hk.push(k); hv.push(v); while (i > 0) { const q = (i - 1) >> 1; if (hk[q] <= k) break; hk[i] = hk[q]; hv[i] = hv[q]; i = q; } hk[i] = k; hv[i] = v; }
function hpop() { const v = hv[0], k = hk.pop(), w = hv.pop(), n = hk.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = k; hv[i] = w; } return v; }
// distances from the node nearest the target to every node (dD) and the next node towards it (dP)
function routeTo(t) {
  const N = nodes.length, n0 = nearestNode(t.x, t.z); if (!n0) return null;
  if (!dD || dD.length !== N) { dD = new Float64Array(N); dP = new Int32Array(N); }
  dD.fill(Infinity); dP.fill(-1); dD[n0.id] = 0; hk.length = hv.length = 0; hpush(0, n0.id);
  while (hk.length) { const d = hk[0], i = hpop(); if (d > dD[i]) continue; const a = nodes[i]; for (const b of a.links) { const nd = d + Math.hypot(b.x - a.x, b.z - a.z); if (nd < dD[b.id]) { dD[b.id] = nd; dP[b.id] = i; hpush(nd, b.id); } } }
  return n0;
}
const pathFrom = n => { const P = []; for (let i = n.id, k = 0; i >= 0 && k < 5000; i = dP[i], k++) P.push(i); return P; };
function route(from, t) { if (!from || !routeTo(t) || dD[from.id] === Infinity) return null; return pathFrom(from); }
// where a new unit starts: in front of the nearest station by road - or out along its route when that station is far away
function dispatchStart() {
  const pl = G.player.pos; if (!routeTo(pl)) return null;
  let best = null, bd = Infinity; for (const S of STATIONS) { const n = S.node || (S.node = nearestNode(S.fx, S.fz)); if (dD[n.id] < bd) { bd = dD[n.id]; best = n; } }
  if (!best) return null;
  let n = best; if (bd > FAR_ROUTE) while (dP[n.id] >= 0 && dD[n.id] > ROUTE_OUT) n = nodes[dP[n.id]];
  for (let k = 0; k < 12 && n; k++) { if (!G.vehicles.some(v => !v.destroyed && Math.hypot(v.pos.x - n.x, v.pos.z - n.z) < 7)) break; n = dP[n.id] >= 0 ? nodes[dP[n.id]] : null; }   // the first clear spot along the route
  return n ? { n, path: pathFrom(n), d: dD[n.id] } : null;
}
function spawnCar(van) {
  const st = dispatchStart();
  if (st) {
    const n = st.n, m = st.path.length > 1 ? nodes[st.path[1]] : G.player.pos;
    const v = new Vehicle(van ? 'swat' : 'police', n.x, n.z, Math.atan2(m.x - n.x, m.z - n.z), van ? 0x101113 : 0x14151a);
    if (van) { lightBar(v); if (!swatMsg) { swatMsg = true; G.hud.msg('Insatsstyrkan är på väg!'); } }
    G.vehicles.push(v); units.push(new Unit(v, van, st.path)); return;
  }
  spawnNear(van);   // no road route (off the road network): the old way, close by
}
function spawnNear(van) {
  const pl = G.player.pos; let best = null;
  for (let i = 0; i < 40; i++) {
    const n = nodes[Math.random() * nodes.length | 0], d = Math.hypot(n.x - pl.x, n.z - pl.z);
    if (d > 110 && d < 230 && !G.vehicles.some(v => Math.hypot(v.pos.x - n.x, v.pos.z - n.z) < 10)) { best = n; break; }
  }
  let x, z;
  if (best) { x = best.x; z = best.z; }
  else { for (let i = 0; i < 20; i++) { const a = Math.random() * 6.28; x = pl.x + Math.sin(a) * 220; z = pl.z + Math.cos(a) * 220; if (getH(x, z) > 1 && !pointBlocked(x, getH(x, z) + 1, z)) break; x = undefined; } }
  if (x === undefined) return;
  const v = new Vehicle(van ? 'swat' : 'police', x, z, Math.atan2(pl.x - x, pl.z - z), van ? 0x101113 : 0x14151a);
  if (van) { lightBar(v); if (!swatMsg) { swatMsg = true; G.hud.msg('Insatsstyrkan är på väg!'); } }
  G.vehicles.push(v); units.push(new Unit(v, van));
}
function spawnHeli() {   // from the pad on the nearest station's roof (far away: 700 m out in its direction, at height)
  const pl = G.player.pos, S = stationAt(pl.x, pl.z), d = Math.hypot(S.x - pl.x, S.z - pl.z), far = d > FAR_ROUTE;
  const x = far ? pl.x + (S.x - pl.x) / d * ROUTE_OUT : S.x, z = far ? pl.z + (S.z - pl.z) / d * ROUTE_OUT : S.z;
  const v = new Vehicle('heli', x, z, Math.atan2(pl.x - x, pl.z - z), 0x14151a); v.pos.y = far ? Math.max(groundY(x, z), pl.y) + 150 : S.pad.y + 1.5; v.onGround = false; v.rotor = 1;
  G.vehicles.push(v); helis.push(new HeliUnit(v));
}

export function initPolice() {
  G.police = police; G.throwOut = throwOut; G.stations = STATIONS; parkStationCars();
  // Violence against civilians gives no stars (hurting, killing, running over, carjacking, ramming their cars); gunfire and explosions only when the police see it.
  G.onPlayerRam = (other, imp) => { if (other.cop && imp > 10) police.crime(3); if (other.driver && other.driver.panic !== undefined) { other.driver.panic = 6; if (G.npcAct) G.npcAct.rammed(other, imp); } };   // (a rammed driver may get out and tell you off, js/npcact.js)
  G.onCarjack = (v, side = 1) => { if (v.cop) { police.crime(3); const u = units.findIndex(u => u.v === v); if (u >= 0) units.splice(u, 1); ejectDriver(v, false, side, true); } else ejectDriver(v, Math.random() < 0.8, side, true); };
  G.onEnterVehicle = v => { if ((v.type === 'police' || v.type === 'swat') && !v.stolen) { v.stolen = true; police.crime(1); } };
  G.onGunfire = pos => { scareAround(pos, 45); if (police.seen) police.crime(2); };
  G.onVehicleShot = v => { if (v.cop) police.crime(3); else if (v.driver && v.driver !== 'player' && v.driver.panic !== undefined) v.driver.panic = 8; };
  G.onVehicleDestroyed = v => {
    const pl = G.player;
    if (v.driver === 'player') { pl.leave(true); if (!v.sunk) pl.damage(v.kind === 'heli' || v.kind === 'plane' ? 300 : 85); }
    else if (v.driver && v.driver.pickNext && !v.sunk) { const n = ejectDriver(v, false); if (n) { n.knock(v.vel.x, 6, v.vel.z); n.die(v.byPlayer && G.now - v.lastHitT < 20); } }
    const byP = v.byPlayer && !v.sunk;
    let i = units.findIndex(u => u.v === v); if (i >= 0) { units.splice(i, 1); lostT = G.now; }
    i = helis.findIndex(u => u.v === v); if (i >= 0) helis.splice(i, 1);
    if (byP) { if (v.cop) police.wreck(v.kind === 'heli'); else if (police.seen) police.crime(3); }
  };
  G.onVehicleRemoved = v => { let i = units.findIndex(u => u.v === v); if (i >= 0) units.splice(i, 1); i = helis.findIndex(u => u.v === v); if (i >= 0) helis.splice(i, 1); };
}

export function updatePolice(dt) {
  const pl = G.player, w = G.wanted; let nearCar = 0, cars = 0, vans = 0;
  setVest(pl.person, pl.armor > 0);
  for (let i = units.length - 1; i >= 0; i--) {
    const u = units[i], d = Math.hypot(u.v.pos.x - pl.pos.x, u.v.pos.z - pl.pos.z);
    if (u.deployed || u.v.destroyed || !G.vehicles.includes(u.v) || u.v.driver !== u) { u.v.keep = false; if (!u.deployed) lostT = G.now; units.splice(i, 1); continue; }
    if (w === 0) { u.v.input.t = 0; u.v.input.hb = true; u.v.driver = null; u.v.keep = false; u.v.removeRider(); units.splice(i, 1); continue; }
    if (d < 220) nearCar++; if (u.van) vans++; else cars++;
    if (u.v.active) u.update(dt);
  }
  let foot = 0, swat = 0; for (const n of G.peds) if (n.cop && !n.dead) { if (n.swat) swat++; else foot++; }
  if (w > 0) for (let i = drivers.length - 1; i >= 0 && cars < CARS[w] && foot + CREW[w] <= FOOT[w]; i--) {   // a patrol car that is close and sees you joins the chase (only as many as this level calls for)
    const d = drivers[i], v = d.v;
    if (v.patrol && !v.destroyed && Math.hypot(v.pos.x - pl.pos.x, v.pos.z - pl.pos.z) < JOIN && lineOfSight(v.pos.x, v.pos.y + 1.4, v.pos.z, pl.pos.x, pl.pos.y + 1.2, pl.pos.z)) { drivers.splice(i, 1); v.patrol = false; units.push(new Unit(v)); cars++; }
  }
  for (let i = helis.length - 1; i >= 0; i--) {
    const h = helis[i], d = Math.hypot(h.v.pos.x - pl.pos.x, h.v.pos.z - pl.pos.z);
    if (h.v.destroyed || !G.vehicles.includes(h.v) || h.v.driver !== h) { helis.splice(i, 1); continue; }
    if (w === 0) h.leave = true;
    if (h.leave && d > 700) { h.v.setScene(false); G.vehicles.splice(G.vehicles.indexOf(h.v), 1); helis.splice(i, 1); continue; }
    h.v.wake(); h.update(dt);
  }
  sirenNear = (w > 0 && nearCar > 0) || G.mpSirenNear || G.npcSirenNear ? 1 : 0;   // (G.mpSiren*: another online player's chase close by, js/online.js; G.npcSiren*: a police car on an NPC case, js/npcact.js)
  // flashing light bars
  const ph = (G.now * 4) % 1;
  for (const m of sirenMats) m.emissiveIntensity = w > 0 || G.mpSiren || G.npcSiren ? ((m.name === 'siren_red') === (ph < 0.5) ? 6 : 0.1) : 0.3;
  if (w === 0 || pl.dead) return;
  if (police.seen) evade = 0; else evade += dt;
  // Out of sight (also before the first unit has arrived): the wanted level drops one star at a time (10-25 s for the first, 7 s for each one after that).
  if (evade > DROPF[w]) {
    if (w <= 1) { if (G.onEscape) G.onEscape(peakW, G.now - chaseT0); police.clear(); G.hud.msg('Du kom undan polisen!'); return; }
    G.wanted = w - 1; evade = DROPF[w - 1] - DROP_NEXT;
    let hn = 0; for (const h of helis) if (!h.leave && ++hn > HELIS[G.wanted]) h.leave = true;
    return;
  }
  spawnT -= dt;
  if (spawnT <= 0) {
    spawnT = SPAWN[w];
    if (w > 1 || G.now - lostT > 20) {   // at one star a lost unit is not replaced right away
      if (cars < CARS[w] && foot + CREW[w] <= FOOT[w]) spawnCar(false);
      else if (vans < VANS[w] && swat + 4 * (vans + 1) <= 4 * VANS[w]) spawnCar(true);   // (counting the crews still on their way)
    }
    let hn = 0; for (const h of helis) if (!h.leave) hn++;
    if (hn < HELIS[w]) spawnHeli();
  }
}
