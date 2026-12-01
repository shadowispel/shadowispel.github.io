import { THREE, clamp, angDiff } from './util.js';
import { G } from './state.js';
import { getH, nodes, groundY } from './terrain.js';
import { pointBlocked, supportY, lineOfSight } from './collide.js';
import { Vehicle } from './vehicles.js';
import { Ped, ejectDriver, scareAround, throwOut, COP, SWAT, drivers } from './npc.js';
import { sirenMats, info } from './assets.js';
import { setVest } from './rig.js';
import * as fx from './fx.js';
import { sfx } from './audio.js';

// Wanted level: every crime has a level (1-5). Committing it raises the stars TO that level, never past it.
// Response per star:        -   1    2    3    4    5
const CARS = [0, 1, 2, 3, 3, 2], VANS = [0, 0, 0, 0, 1, 2], HELIS = [0, 0, 0, 1, 1, 2];
const CREW = [0, 1, 2, 2, 2, 2], FOOT = [0, 1, 3, 6, 6, 6], JOIN = [0, 110, 170, 190, 190, 190], SPAWN = [0, 7, 4.5, 2.5, 2.5, 2.5];
// Sight: a unit sees you inside its range with a clear line of sight, or always when very close. Stars drop while nobody does.
const SEE_FOOT = 70, SEE_CAR = 90, SEE_HELI = 150, SEE_CLOSE = 30, DROP_FIRST = 10, DROP_NEXT = 7, UNSEEN_REPEAT = 20;
const units = [], helis = [];
let evade = 0, spawnT = 0, lastCrimeT = -99, peakW = 0, chaseT0 = 0, lostT = -99, pendT = -99, seenNow = false, seenT = -99, civK = 0, copK = 0, swatK = 0, swatMsg = false;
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
  // somebody died by the player's hand: civilians 1-2 -> 2, 3+ -> 3; officers / police cars 1-3 -> 4, 4+ -> 5; two insatsstyrka members -> 5
  kill(n) {
    if (n.swat) { swatK++; copK++; lostT = G.now; police.crime(swatK >= 2 || copK >= 4 ? 5 : 4); }
    else if (n.cop) { copK++; lostT = G.now; police.crime(copK >= 4 ? 5 : 4); }
    else { civK++; police.crime(civK >= 3 ? 3 : 2); }
  },
  // an alarm (robbery): at least this many stars at once, never fewer than you already have
  atLeast(s) { if (G.player.dead) return; s = clamp(Math.round(s), 0, 5); if (s > G.wanted) raise(s); else if (G.wanted > 0) { evade = 0; lastCrimeT = G.now; } },
  clear() {
    evade = 0; G.wanted = 0; pendT = -99; civK = copK = swatK = 0; swatMsg = false;
    for (const u of units) { u.v.npc = true; u.v.driver = null; u.v.input.t = 0; u.v.removeRider(); } units.length = 0;
    for (const h of helis) h.leave = true;
    for (const n of [...G.peds]) if (n.cop) n.remove();
  },
  // paint shop: the stars go away, but only while no unit is looking at you
  respray() { if (G.wanted === 0 || police.seen) return false; police.clear(); return true; },
  get seen() { if (G.now - seenT > 0.2 || G.now < seenT) { seenT = G.now; seenNow = look(); } return seenNow; },
  get evading() { return G.wanted > 0 && evade > 2; },
};

const blockedAt = (x, y, z) => groundY(x, z) < -0.8 || pointBlocked(x, y + 1.2, z);

class Unit {
  constructor(v, van = false) { this.v = v; this.van = van; v.driver = this; v.npc = true; v.cop = true; v.addRider(van ? SWAT : COP); this.stuckT = 0; this.revT = 0; this.shootT = 1; this.deployed = false; }
  update(dt) {
    const v = this.v, p = v.pos, pl = G.player, tp = pl.pos, w = G.wanted;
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
      const hit = Math.random() < 0.09; if (!hit) { b3.x += (Math.random() - 0.5) * 4; b3.z += (Math.random() - 0.5) * 4; b3.y += Math.random(); }
      fx.tracer(a3, b3); sfx.shot('pistol', G.camera.position.distanceTo(p));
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
      const hit = Math.random() < 0.06; if (!hit) { b3.x += (Math.random() - 0.5) * 6; b3.z += (Math.random() - 0.5) * 6; }
      fx.tracer(a3, b3); sfx.shot('rifle', dist * 0.6);
      if (hit) { if (pl.vehicle) pl.vehicle.damage(5); else pl.damage(7); } else fx.dust(b3.x, groundY(b3.x, b3.z), b3.z);
    }
  }
}

// a light bar for the insatsstyrka van (the van model has none): two shared boxes with the flashing siren materials
let barGeo = null;
function lightBar(v) {
  const red = sirenMats.find(m => m.name === 'siren_red'), blue = sirenMats.find(m => m.name === 'siren_blue'); if (!red || !blue) return;
  barGeo ||= new THREE.BoxGeometry(0.5, 0.13, 0.22); const inf = info[v.spec.model];
  for (const [x, m] of [[0.3, red], [-0.3, blue]]) { const b = new THREE.Mesh(barGeo, m); b.position.set(x, inf.max.y + 0.06, inf.max.z * 0.42); v.chassis.add(b); }
}
function spawnCar(van) {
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
function spawnHeli() {
  const pl = G.player.pos, a = Math.random() * 6.28, x = pl.x + Math.sin(a) * 420, z = pl.z + Math.cos(a) * 420;
  const v = new Vehicle('heli', x, z, a + Math.PI, 0x14151a); v.pos.y = Math.max(groundY(x, z), G.player.pos.y) + 190; v.onGround = false;
  G.vehicles.push(v); helis.push(new HeliUnit(v));
}

export function initPolice() {
  G.police = police; G.throwOut = throwOut;
  G.onPlayerRam = (other, imp) => { if (other.cop) { if (imp > 10) police.crime(3); } else if (other.driver && imp > 11) police.crime(1); if (other.driver && other.driver.panic !== undefined) other.driver.panic = 6; };
  G.onCarjack = (v, side = 1) => { if (v.cop) { police.crime(3); const u = units.findIndex(u => u.v === v); if (u >= 0) units.splice(u, 1); ejectDriver(v, false, side, true); } else { ejectDriver(v, Math.random() < 0.8, side, true); police.crime(1); } };
  G.onEnterVehicle = v => { if ((v.type === 'police' || v.type === 'swat') && !v.stolen) { v.stolen = true; police.crime(1); } };
  G.onGunfire = pos => { scareAround(pos, 45); if (G.peds.some(n => !n.dead && Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z) < 60)) police.crime(2); };
  G.onVehicleShot = v => { if (v.cop) police.crime(3); else if (v.driver && v.driver !== 'player') { police.crime(2); if (v.driver.panic !== undefined) v.driver.panic = 8; } };
  G.onVehicleDestroyed = v => {
    const pl = G.player;
    if (v.driver === 'player') { pl.leave(true); if (!v.sunk) pl.damage(v.kind === 'heli' || v.kind === 'plane' ? 300 : 85); }
    else if (v.driver && v.driver.pickNext && !v.sunk) { const n = ejectDriver(v, false); if (n) { n.knock(v.vel.x, 6, v.vel.z); n.die(v.byPlayer && G.now - v.lastHitT < 20); } }
    const byP = v.byPlayer && !v.sunk;
    let i = units.findIndex(u => u.v === v); if (i >= 0) { units.splice(i, 1); lostT = G.now; }
    i = helis.findIndex(u => u.v === v); if (i >= 0) helis.splice(i, 1);
    if (byP) { if (v.kind === 'heli' && v.cop) police.crime(5); else if (v.cop) { copK++; police.crime(copK >= 4 ? 5 : 4); } else police.crime(3); }
  };
  G.onVehicleRemoved = v => { let i = units.findIndex(u => u.v === v); if (i >= 0) units.splice(i, 1); i = helis.findIndex(u => u.v === v); if (i >= 0) helis.splice(i, 1); };
}

export function updatePolice(dt) {
  const pl = G.player, w = G.wanted; let nearCar = 0, cars = 0, vans = 0;
  setVest(pl.person, pl.armor > 0);
  for (let i = units.length - 1; i >= 0; i--) {
    const u = units[i], d = Math.hypot(u.v.pos.x - pl.pos.x, u.v.pos.z - pl.pos.z);
    if (u.deployed || u.v.destroyed || !G.vehicles.includes(u.v) || u.v.driver !== u) { if (!u.deployed) lostT = G.now; units.splice(i, 1); continue; }
    if (w === 0) { u.v.input.t = 0; u.v.input.hb = true; u.v.driver = null; u.v.removeRider(); units.splice(i, 1); continue; }
    if (d < 220) nearCar++; if (u.van) vans++; else cars++;
    if (u.v.active) u.update(dt);
  }
  let foot = 0, swat = 0; for (const n of G.peds) if (n.cop && !n.dead) { if (n.swat) swat++; else foot++; }
  if (w > 0) for (let i = drivers.length - 1; i >= 0 && cars < CARS[w] && foot + CREW[w] <= FOOT[w]; i--) {   // patrol cars that are close by join the chase (only as many as this level calls for)
    const d = drivers[i], v = d.v;
    if (v.patrol && !v.destroyed && Math.hypot(v.pos.x - pl.pos.x, v.pos.z - pl.pos.z) < JOIN[w]) { drivers.splice(i, 1); v.patrol = false; units.push(new Unit(v)); cars++; }
  }
  for (let i = helis.length - 1; i >= 0; i--) {
    const h = helis[i], d = Math.hypot(h.v.pos.x - pl.pos.x, h.v.pos.z - pl.pos.z);
    if (h.v.destroyed || !G.vehicles.includes(h.v) || h.v.driver !== h) { helis.splice(i, 1); continue; }
    if (w === 0) h.leave = true;
    if (h.leave && d > 700) { h.v.setScene(false); G.vehicles.splice(G.vehicles.indexOf(h.v), 1); helis.splice(i, 1); continue; }
    h.v.wake(); h.update(dt);
  }
  sirenNear = w > 0 && nearCar > 0 ? 1 : 0;
  // flashing light bars
  const ph = (G.now * 4) % 1;
  for (const m of sirenMats) m.emissiveIntensity = w > 0 ? ((m.name === 'siren_red') === (ph < 0.5) ? 6 : 0.1) : 0.3;
  if (w === 0 || pl.dead) return;
  if (police.seen) evade = 0; else evade += dt;
  // Out of sight: the wanted level drops one star at a time (10 s for the first, 7 s for each one after that).
  if (evade > DROP_FIRST) {
    if (w <= 1) { if (G.onEscape) G.onEscape(peakW, G.now - chaseT0); police.clear(); G.hud.msg('Du kom undan polisen!'); return; }
    G.wanted = w - 1; evade = DROP_FIRST - DROP_NEXT;
    let hn = 0; for (const h of helis) if (!h.leave && ++hn > HELIS[G.wanted]) h.leave = true;
    return;
  }
  spawnT -= dt;
  if (spawnT <= 0) {
    spawnT = SPAWN[w];
    if (w > 1 || G.now - lostT > 10) {   // at one star a lost unit is not replaced right away
      if (cars < CARS[w] && foot + CREW[w] <= FOOT[w]) spawnCar(false);
      else if (vans < VANS[w] && swat + 4 * (vans + 1) <= 4 * VANS[w]) spawnCar(true);   // (counting the crews still on their way)
    }
    let hn = 0; for (const h of helis) if (!h.leave) hn++;
    if (hn < HELIS[w]) spawnHeli();
  }
}
