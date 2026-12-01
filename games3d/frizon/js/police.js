import { THREE, clamp, angDiff } from './util.js';
import { G } from './state.js';
import { getH, nodes, groundY } from './terrain.js';
import { pointBlocked, supportY } from './collide.js';
import { Vehicle } from './vehicles.js';
import { Ped, ejectDriver, scareAround, COP, drivers } from './npc.js';
import { sirenMats } from './assets.js';
import * as fx from './fx.js';
import { sfx } from './audio.js';

const units = [], helis = [];
const THRESH = [0, 2.5, 6, 11, 17, 24], CARS = [0, 1, 2, 3, 4, 4], HELIS = [0, 0, 0, 1, 1, 2];
let points = 0, evade = 0, spawnT = 0, lastCrimeT = -99, peakW = 0, chaseT0 = 0;
const a3 = new THREE.Vector3(), b3 = new THREE.Vector3();
export let sirenNear = 0;

function setWanted() {
  let w = 0; for (let i = 5; i >= 1; i--) if (points >= THRESH[i]) { w = i; break; }
  if (w !== G.wanted) { if (w > G.wanted) sfx.star(); if (G.wanted === 0) { chaseT0 = G.now; peakW = 0; } G.wanted = w; }
  peakW = Math.max(peakW, w);
}
function copNear() {
  const p = G.player.pos;
  for (const n of G.peds) if (n.cop && !n.dead && Math.hypot(n.pos.x - p.x, n.pos.z - p.z) < 75) return true;
  for (const v of G.vehicles) if (v.cop && v.driver && v.active && Math.hypot(v.pos.x - p.x, v.pos.z - p.z) < 85) return true;
  return false;
}
export const police = {
  // Crimes nobody in uniform saw count for less while you are not wanted yet, and small ones are forgotten after a while.
  crime(n) { if (G.player.dead) return; if (G.wanted === 0 && !copNear()) n *= 0.6; points = Math.min(28, points + n); evade = 0; lastCrimeT = G.now; setWanted(); if (G.wanted > 0 && !units.length) spawnT = Math.min(spawnT, 0.5); },
  // an alarm (robbery): at least this many stars at once, never fewer than you already have
  atLeast(s) { if (G.player.dead) return; points = Math.min(28, Math.max(points, THRESH[clamp(s, 0, 5)] + 0.5)); evade = 0; lastCrimeT = G.now; setWanted(); if (G.wanted > 0 && !units.length) spawnT = Math.min(spawnT, 0.5); },
  clear() {
    points = 0; evade = 0; G.wanted = 0;
    for (const u of units) { u.v.npc = true; u.v.driver = null; u.v.input.t = 0; u.v.removeRider(); } units.length = 0;
    for (const h of helis) h.leave = true;
    for (const n of [...G.peds]) if (n.cop) n.remove();
  },
  get evading() { return G.wanted > 0 && evade > 2; },
};

const blockedAt = (x, y, z) => groundY(x, z) < -0.8 || pointBlocked(x, y + 1.2, z);

class Unit {
  constructor(v) { this.v = v; v.driver = this; v.npc = true; v.cop = true; v.addRider(COP); this.stuckT = 0; this.revT = 0; this.shootT = 1; this.deployed = false; }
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
    if (slowTarget && dist < (pl.vehicle ? 20 : 30)) {      // stop and get out (earlier when you are on foot, so they do not run you over)
      t = sp > 1 ? -1 : 0; inp.hb = true; s = 0;
      if (Math.abs(sp) < 2.5 && !this.deployed) {
        this.deployed = true; v.driver = null; inp.t = 0; v.removeRider(); v.doorT[0] = v.doorT[1] = 1.1;
        for (const side of [1, -1]) { const n = new Ped(p.x + cy * side * (v.spec.r + 0.5), p.z - sy * side * (v.spec.r + 0.5), { cop: true }); n.shootT = 0.6 + Math.random(); }
        return;
      }
    }
    inp.t = t; inp.s = s;
    if (Math.abs(sp) < 1 && t > 0) { this.stuckT += dt; if (this.stuckT > 1.1) { this.stuckT = 0; this.revT = 1.3; this.revS = -s || 1; } } else this.stuckT = 0;
    // shoot from the car
    this.shootT -= dt;
    if (w >= 3 && dist < 35 && this.shootT <= 0) {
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

function spawnCar() {
  const pl = G.player.pos; let best = null;
  for (let i = 0; i < 40; i++) {
    const n = nodes[Math.random() * nodes.length | 0], d = Math.hypot(n.x - pl.x, n.z - pl.z);
    if (d > 110 && d < 230 && !G.vehicles.some(v => Math.hypot(v.pos.x - n.x, v.pos.z - n.z) < 10)) { best = n; break; }
  }
  let x, z;
  if (best) { x = best.x; z = best.z; }
  else { for (let i = 0; i < 20; i++) { const a = Math.random() * 6.28; x = pl.x + Math.sin(a) * 220; z = pl.z + Math.cos(a) * 220; if (getH(x, z) > 1 && !pointBlocked(x, getH(x, z) + 1, z)) break; x = undefined; } }
  if (x === undefined) return;
  const v = new Vehicle(G.wanted >= 4 && Math.random() < 0.5 ? 'suv' : 'police', x, z, Math.atan2(pl.x - x, pl.z - z), 0x14151a);
  G.vehicles.push(v); units.push(new Unit(v));
}
function spawnHeli() {
  const pl = G.player.pos, a = Math.random() * 6.28, x = pl.x + Math.sin(a) * 420, z = pl.z + Math.cos(a) * 420;
  const v = new Vehicle('heli', x, z, a + Math.PI, 0x14151a); v.pos.y = Math.max(groundY(x, z), G.player.pos.y) + 190; v.onGround = false;
  G.vehicles.push(v); helis.push(new HeliUnit(v));
}

export function initPolice() {
  G.police = police;
  G.onPlayerRam = (other, imp) => { if (other.cop) police.crime(imp > 10 ? 1.5 : 0.8); else if (other.driver && imp > 11) police.crime(0.2); if (other.driver && other.driver.panic !== undefined) other.driver.panic = 6; };
  G.onCarjack = (v, side = 1) => { if (v.cop) { police.crime(2); const u = units.findIndex(u => u.v === v); if (u >= 0) units.splice(u, 1); ejectDriver(v, false, side, true); } else { ejectDriver(v, Math.random() < 0.8, side, true); police.crime(G.peds.some(n => n.cop) || Math.random() < 0.6 ? 0.8 : 0.3); } };
  G.onEnterVehicle = v => { if (v.type === 'police' && !v.stolen) { v.stolen = true; police.crime(1); } };
  G.onGunfire = pos => { scareAround(pos, 45); if (G.peds.some(n => !n.dead && Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z) < 60)) police.crime(G.wanted === 0 ? 0.25 : 0.05); };
  G.onVehicleShot = v => { if (v.cop) police.crime(0.6); else if (v.driver && v.driver !== 'player') { police.crime(0.2); if (v.driver.panic !== undefined) v.driver.panic = 8; } };
  G.onVehicleDestroyed = v => {
    const pl = G.player;
    if (v.driver === 'player') { pl.leave(true); if (!v.sunk) pl.damage(v.kind === 'heli' || v.kind === 'plane' ? 300 : 85); }
    else if (v.driver && v.driver.pickNext && !v.sunk) { const n = ejectDriver(v, false); if (n) { n.knock(v.vel.x, 6, v.vel.z); n.die(v.byPlayer && G.now - v.lastHitT < 20); } }
    let i = units.findIndex(u => u.v === v); if (i >= 0) { units.splice(i, 1); if (v.byPlayer) police.crime(2); }
    i = helis.findIndex(u => u.v === v); if (i >= 0) { helis.splice(i, 1); if (v.byPlayer) police.crime(3); }
  };
  G.onVehicleRemoved = v => { let i = units.findIndex(u => u.v === v); if (i >= 0) units.splice(i, 1); i = helis.findIndex(u => u.v === v); if (i >= 0) helis.splice(i, 1); };
}

export function updatePolice(dt) {
  const pl = G.player, w = G.wanted; let near = false, nearCar = 0;
  for (let i = units.length - 1; i >= 0; i--) {
    const u = units[i], d = Math.hypot(u.v.pos.x - pl.pos.x, u.v.pos.z - pl.pos.z);
    if (u.deployed || u.v.destroyed || !G.vehicles.includes(u.v) || u.v.driver === 'player') { units.splice(i, 1); continue; }
    if (w === 0) { u.v.input.t = 0; u.v.input.hb = true; u.v.driver = null; u.v.removeRider(); units.splice(i, 1); continue; }
    if (d < 130) near = true; if (d < 220) nearCar++;
    if (u.v.active) u.update(dt);
  }
  if (w > 0) for (let i = drivers.length - 1; i >= 0; i--) {   // patrol cars that are nearby join the chase
    const d = drivers[i], v = d.v;
    if (v.patrol && !v.destroyed && Math.hypot(v.pos.x - pl.pos.x, v.pos.z - pl.pos.z) < 190) { drivers.splice(i, 1); v.patrol = false; units.push(new Unit(v)); }
  }
  for (let i = helis.length - 1; i >= 0; i--) {
    const h = helis[i], d = Math.hypot(h.v.pos.x - pl.pos.x, h.v.pos.z - pl.pos.z);
    if (h.v.destroyed || !G.vehicles.includes(h.v) || h.v.driver !== h) { helis.splice(i, 1); continue; }
    if (w === 0) h.leave = true;
    if (h.leave && d > 700) { h.v.setScene(false); G.vehicles.splice(G.vehicles.indexOf(h.v), 1); helis.splice(i, 1); continue; }
    if (!h.leave && d < 200) near = true;
    h.v.wake(); h.update(dt);
  }
  for (const n of G.peds) if (n.cop && !n.dead && Math.hypot(n.pos.x - pl.pos.x, n.pos.z - pl.pos.z) < 110) near = true;
  sirenNear = w > 0 && nearCar > 0 ? 1 : 0;
  // flashing light bars
  const ph = (G.now * 4) % 1;
  for (const m of sirenMats) m.emissiveIntensity = w > 0 ? ((m.name === 'siren_red') === (ph < 0.5) ? 6 : 0.1) : 0.3;
  if (w === 0) { if (points > 0 && G.now - lastCrimeT > 8) { points = Math.max(0, points - dt * 0.12); } return; }
  if (pl.dead) return;
  if (near) evade = 0; else evade += dt;
  // Out of sight long enough: the wanted level drops one star at a time (16 s for the first, 10 s for each one after that).
  if (evade > 16) {
    if (w <= 1) { if (G.onEscape) G.onEscape(peakW, G.now - chaseT0); police.clear(); G.hud.msg('Du kom undan polisen!'); return; }
    points = THRESH[w - 1] + (THRESH[w] - THRESH[w - 1]) * 0.4; evade = 6; setWanted();
    let hn = 0; for (const h of helis) if (!h.leave && ++hn > HELIS[G.wanted]) h.leave = true;
  }
  spawnT -= dt;
  if (spawnT <= 0) {
    spawnT = 2.5;
    let cp = 0; for (const n of G.peds) if (n.cop && !n.dead) cp++;
    if (units.length + cp / 2 < CARS[w]) spawnCar();
    if (helis.filter(h => !h.leave).length < HELIS[w]) spawnHeli();
  }
}
