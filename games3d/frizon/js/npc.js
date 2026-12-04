import { THREE, clamp, angDiff, pick } from './util.js';
import { G } from './state.js';
import { CITY, groundY, getH, nodes, inRect, surfaceAt } from './terrain.js';
import { resolveStatic } from './collide.js';
import { makePerson, animate, setGun, freePerson, setVest, setHelmet, handsUp } from './rig.js';
import { startRagdoll, stepRagdoll, pushRagdoll, endRagdoll, blendFromRagdoll, ragYaw } from './ragdoll.js';
import { Vehicle } from './vehicles.js';
import { rcMix } from './racecars.js';
import * as fx from './fx.js';
import { sfx } from './audio.js';
import { camDir } from './player.js';
import { cornerOK, edgeOK, walkPoints } from './world.js';
import { shotLine, shotImpact } from './weapons.js';
import { syncProps, dropProps, stepJob, endJob, pickIdle, updateActivities, parked, chaseDrive, angryOut, blocked as fedUp, stopped, up, rain, JO } from './npcact.js';

const q = { x: 0, z: 0 }, a3 = new THREE.Vector3(), b3 = new THREE.Vector3(), smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const P = CITY.pitch;
let copHitT = -9;
export const COP = { shirt: 0x1c2740, sleeve: 'tee', bottom: 'trousers', pants: 0x14181f, shoes: 0x0c0c0e, acc: 0x141a2c, on: ['acc_cap', 'hair_short'] };
// insatsstyrkan: dark long-sleeved uniform; vest and helmet are worn gear (rig.js setVest / setHelmet)
export const SWAT = { shirt: 0x1b2230, sleeve: 'long', bottom: 'trousers', pants: 0x1a202c, shoes: 0x0a0a0b, on: [] };
const COP_RUN = 6.0, SWAT_RUN = 6.5;   // the player sprints at 8.2 m/s and walks at 4.4: a sprint gets away
const cornerPos = (c, off = 9.5) => ({ x: CITY.x0 + 7 + c.i * P + c.sx * off + (Math.random() - 0.5) * 2.2, z: CITY.z0 + 7 + c.j * P + c.sz * off + (Math.random() - 0.5) * 2.2 });
const validC = cornerOK;
function nextCorner(c, prev) {
  const opts = [];
  const add = (n, w) => { if (validC(n) && edgeOK(c, n) && !(prev && n.i === prev.i && n.j === prev.j && n.sx === prev.sx && n.sz === prev.sz)) for (let k = 0; k < w; k++) opts.push(n); };
  add({ ...c, sx: -c.sx }, 1); add({ ...c, sz: -c.sz }, 1);
  add({ ...c, i: c.i + c.sx, sx: -c.sx }, 3); add({ ...c, j: c.j + c.sz, sz: -c.sz }, 3);
  return opts.length ? pick(opts) : prev || c;
}

export class Ped {
  constructor(x, z, o = {}) {
    this.cop = !!o.cop; this.swat = this.cop && !!o.swat;
    this.person = makePerson(this.swat ? SWAT : this.cop ? COP : (o.look || {}));
    this.pos = new THREE.Vector3(x, groundY(x, z), z); this.yaw = o.yaw ?? Math.random() * 6.28; this.hp = this.swat ? 180 : this.cop ? 90 : 55;
    this.state = o.state || 'walk'; this.act = o.act || 'idle'; this.tough = Math.random() < 0.22; this.refuse = this.tough && Math.random() < 0.5; this.phase = Math.random() * 6;   // (refuse: held up at gunpoint, fights back instead of paying - js/weapons.js)
    this.speed = 1.15 + Math.random() * 0.75; if (Math.random() < 0.07) this.speed = 3.4;   // a few joggers
    this.corner = o.corner || null; this.prevCorner = null; this.home = { x, z }; this.target = o.corner && this.state === 'walk' ? cornerPos(o.corner) : null;
    this.wp = null; this.wpPrev = -1; this.dead = false; this.deadT = 0; this.timer = o.timer || 0; this.shootT = 1 + Math.random(); this.punchT = 0; this.stuckT = 0; this.vx = 0; this.vz = 0; this.vy = 0; this.flung = false; this.threat = null; this.dist = 0; this.anim = 'idle'; this.aiming = false; this.upK = 0; this.mugged = false; this.rag = null; this.rise = null; this.downT = 0; this.stagT = 0; this.stagFwd = false; this.hitT = 0;
    if (this.cop) { this.gun = this.swat ? (Math.random() < 0.5 ? 'rifle' : 'smg') : Math.random() < 0.3 ? 'smg' : 'pistol'; setGun(this.person, 'gun_' + this.gun); this.stand = false; this.steady = 0; this.squad = 0; this.raise = 0.4 + Math.random() * 0.2; }
    if (this.swat) { setVest(this.person, true); setHelmet(this.person, true); }
    this.job = null; this.st0 = this.state; this.faceA = null; this.bag = false; this.bagK = null; this.umbK = null; this.crook = null; this.pR = this.pL = this.pRm = null; this.hands = this.cuffed = this.shopper = false; this.detT = 0; this.detX = this.detZ = 0; this.umbOK = Math.random() < 0.75;   // (activities: js/npcact.js)
    this.person.group.position.copy(this.pos); this.person.group.rotation.y = this.yaw;
    G.scene.add(this.person.group); G.peds.push(this);
  }
  remove() { if (this.job) endJob(this); dropProps(this); G.scene.remove(this.person.group); freePerson(this.person); const i = G.peds.indexOf(this); if (i >= 0) G.peds.splice(i, 1); this.removed = true; }
  die(byPlayer) {
    if (this.dead) return; this.dead = true; this.deadT = 0; if (G.onPedDied) G.onPedDied(this);
    if (!this.rag) this.knock(this.vx, this.vy, this.vz, 0.8);
    if (byPlayer && G.police) G.police.kill(this);
    if (byPlayer && this.crook) stopped(this);
  }
  // fall over: the body is handed to the ragdoll physics (bias > 0 pushes the upper body, < 0 the legs)
  knock(vx, vy, vz, bias = 0, from = null) {
    if (this.rag) { pushRagdoll(this.rag, vx, vy, vz); return; }
    this.rag = startRagdoll(this.person, vx, vy, vz, { bias, ignore: from }); this.rise = null; this.downT = 0; this.stagT = 0; this.vx = this.vz = this.vy = 0;
  }
  getUp() {
    const p = this.pos; this.yaw = ragYaw(this.rag); p.y = groundY(p.x, p.z);
    this.rise = { t: 0, snap: endRagdoll(this.person, p, this.yaw) }; this.rag = null;
    if (!this.cop && this.state !== 'fight' && !up(this)) this.scare(this.hitFrom || G.player.pos, 7);
    this.hitFrom = null;
  }
  // force / up: strength of the push (explosions). Melee hits make people stumble backwards, hard ones knock them down.
  hurt(dmg, byPlayer, dx = 0, dz = 0, melee = false, force = 0, up = 0) {
    const l = Math.hypot(dx, dz) || 1, f = force || (melee ? 3.5 : 1.5), ix = dx / l * f, iz = dz / l * f;
    if (this.dead) { if (this.rag) pushRagdoll(this.rag, ix * 0.5, up * 0.5 + 0.3, iz * 0.5); return; }
    this.hp -= dmg;
    if (this.rag) pushRagdoll(this.rag, ix * 0.5, up * 0.5, iz * 0.5); else { this.vx += ix; this.vz += iz; }
    if (this.hp <= 0) { this.vy = up; this.die(byPlayer); return; }
    if (byPlayer && this.cop && G.police) G.police.crime(3);   // (hurting civilians gives no stars)
    if (!this.rag && !this.rise) {
      if (force > 5 || (melee && (dmg >= 30 || this.stagT > 0 || this.hp < 20))) this.knock(this.vx, 1 + up, this.vz, 0.7);
      else if (melee) { this.stagT = 0.7; this.stagFwd = Math.sin(this.yaw) * ix + Math.cos(this.yaw) * iz > 0; }   // hit from behind: stumble forwards
    }
    if (!this.cop) { if (this.tough && melee) { this.state = 'fight'; this.timer = 20; } else this.scare(G.player.pos, 10); }
    if (byPlayer && this.crook) stopped(this);   // a thief stopped by you (js/npcact.js)
  }
  bumped(pl) {
    if (this.dead || this.rag || this.rise) return;
    if (G.now - (this.bumpT ?? -9) > 1.2) {   // running straight into someone can knock them over
      this.bumpT = G.now;
      if (pl.speedNow > 7 && Math.random() < 0.3) { this.knock(pl.vel.x * 0.55, 0.8, pl.vel.z * 0.55, 0.5); return; }
    }
    if (this.cop || this.state === 'fight' || this.state === 'flee') return;
    if (this.tough && Math.random() < 0.35) { this.state = 'fight'; this.timer = 12; } else if (this.state === 'stand') { this.state = 'walk'; this.target = null; }
  }
  scare(from, time = 8) { if (this.cop || this.dead) return; if (this.state === 'fight' && this.tough) return; this.state = 'flee'; this.timer = time; this.threat = { x: from.x, z: from.z }; }
  // hit by a vehicle
  fling(vx, vz, speed, byPlayer) {
    if (this.rag) return;
    sfx.punch(); if (speed > 9) this.hp = 0; else this.hp -= speed * 5;
    this.knock(vx * 0.9, 1.6 + speed * 0.1, vz * 0.9, -0.4);
    if (this.hp <= 0) this.die(byPlayer); else if (byPlayer && this.cop && G.police) G.police.crime(3);
    if (byPlayer && this.crook) stopped(this);
  }

  update(dt) {
    const p = this.pos, pl = G.player, g = this.person.group, near = this.dist < 95;
    if (this.st0 !== this.state) { if (this.st0 === 'act' && this.job) endJob(this); this.faceA = null; this.st0 = this.state; }   // an activity was interrupted (scared, held up, bumped)
    if (this.rag) {   // lying / tumbling: physics owns the body
      const r = this.rag; if (this.dist < 170) stepRagdoll(r, dt);
      p.set(r.hips.x, r.floorY, r.hips.z);
      if (this.dead) { this.deadT += dt; if (this.deadT > 16) this.remove(); return; }
      if (r.wet) { this.die(false); return; }
      this.downT += dt; if ((r.restT > 0.6 && this.downT > 2.3) || this.downT > 8) this.getUp();
      return;
    }
    if (this.rise) {   // getting back up: fade from the ragdoll pose to kneeling, then stand
      const r = this.rise; r.t += dt;
      animate(this.person, dt, { mode: 'getup', k: smooth((r.t - 0.3) / 0.6) }, 0); blendFromRagdoll(this.person, r.snap, smooth(r.t / 0.45));
      g.position.copy(p); g.rotation.set(0, this.yaw, 0); if (r.t >= 0.95) this.rise = null;
      return;
    }
    if (this.vx || this.vz || this.flung) {
      p.x += this.vx * dt; p.z += this.vz * dt; const k = Math.min(1, dt * (this.stagT > 0 ? 3 : 6)); this.vx -= this.vx * k; this.vz -= this.vz * k;
      if (Math.abs(this.vx) + Math.abs(this.vz) < 0.05) this.vx = this.vz = 0;
    }
    const gy = groundY(p.x, p.z);
    if (this.flung || p.y > gy + 0.05) { this.vy -= 22 * dt; p.y += this.vy * dt; if (p.y <= gy) { p.y = gy; this.vy = 0; this.flung = false; } } else p.y = gy;
    if (this.dead) {
      this.deadT += dt; g.rotation.x = Math.max(-Math.PI / 2, g.rotation.x - dt * 5); g.position.set(p.x, p.y + 0.12, p.z);
      if (this.deadT < 1.5) animate(this.person, dt, { mode: 'dead' }, 7);
      if (this.deadT > 16) this.remove();
      return;
    }
    if (gy < -1.4) { this.die(false); return; }
    if (this.stagT > 0) {   // stumbling after a hit
      this.stagT -= dt; this.phase += dt * (this.stagFwd ? 11 : -11);
      if (near) { q.x = p.x; q.z = p.z; if (resolveStatic(q, 0.33, p.y)) { p.x = q.x; p.z = q.z; } }
      animate(this.person, dt, { mode: 'stagger', phase: this.phase, time: G.now, k: Math.min(1, this.stagT / 0.3), fwd: this.stagFwd }, 16);
      g.position.copy(p); g.rotation.set(0, this.yaw, 0); return;
    }
    const dxp = pl.pos.x - p.x, dzp = pl.pos.z - p.z, dp = this.dist;
    let tx = null, tz = null, sp = this.speed, aim = false, punch = 0, mode = 'idle', guard = false, aimPitch = 0;
    this.timer -= dt; this.punchT = Math.max(0, this.punchT - dt * 2.5);
    if (this.cop && !(this.job && this.state === 'act' && G.wanted === 0)) {
      const w = G.wanted;
      if (w > 0 && this.job) endJob(this);   // (an NPC case, js/npcact.js: your chase comes first)
      if (w > 0 && !pl.dead) {
        const range = 26 + w * 6;
        // a clear line of fire (js/weapons.js shotLine: walls, room walls, hills, vehicles, the train), checked a few times a second
        if ((this.losT = (this.losT || 0) - dt) <= 0 || dp >= 75) { this.losT = 0.25 + Math.random() * 0.1; this.clear = false; if (dp < 75) { a3.set(p.x, p.y + 1.45, p.z); b3.copy(pl.pos); b3.y += 1.1; const L = a3.distanceTo(b3); this.clear = shotLine(a3, b3, null, pl.vehicle) >= L - 0.3; } }
        const see = this.clear;
        if (w === 1) {   // one star: they run you down and use their fists, nobody shoots
          if (dp > 1.5) { tx = pl.pos.x; tz = pl.pos.z; sp = COP_RUN; }
          else { this.yaw += angDiff(Math.atan2(dxp, dzp), this.yaw) * Math.min(1, dt * 12); this.hitT -= dt; if (this.hitT <= 0 && G.now - copHitT > 0.9 && !pl.vehicle && !pl.down) { this.hitT = 1.3 + Math.random() * 0.7; copHitT = G.now; this.punchT = 1; pl.damage(4); sfx.punch(); } }   // one at a time
          punch = this.punchT;
        } else {   // two stars and up: chase until in range with a clear line of sight, stop, raise the weapon, then fire - never on the move
          const R = range + (this.swat ? 12 : 0);
          if (this.stand ? (!see || dp > R + 3) : (see && dp < R * 0.85)) { this.stand = !this.stand; this.steady = 0; }
          if (!this.stand) { tx = pl.pos.x + (this.swat ? Math.sin(this.squad * 1.7) * 3 : 0); tz = pl.pos.z + (this.swat ? Math.cos(this.squad * 1.7) * 3 : 0); sp = this.swat ? SWAT_RUN : COP_RUN; }
          else { this.yaw += angDiff(Math.atan2(dxp, dzp), this.yaw) * Math.min(1, dt * 10); this.steady += dt; }
          aim = this.stand; aimPitch = -Math.atan2(pl.pos.y - p.y, dp || 1); this.shootT -= dt;
          if (aim && this.steady >= this.raise && this.shootT <= 0) {
            const smg = this.person.gunLong, rifle = this.gun === 'rifle';
            this.shootT = Math.max(0.5, 1.4 - w * 0.13) * (0.7 + Math.random() * 0.6) * (smg ? 0.5 : 1) * (this.swat ? 0.85 : 1);
            this.yaw = Math.atan2(dxp, dzp);
            // accuracy falls off with distance: close to nothing at the edge of their range (the insatsstyrka aims better)
            const ch = ((0.08 + 0.03 * w) * (1 - dp / R) + 0.02) * (pl.vehicle ? 0.5 : 1) * (pl.vel.lengthSq() > 30 ? 0.6 : 1) * (this.swat ? 1.6 : 1);
            a3.set(p.x + Math.sin(this.yaw) * 0.7, p.y + 1.4, p.z + Math.cos(this.yaw) * 0.7); b3.copy(pl.pos); b3.y += 1.1;
            const hit = Math.random() < ch; if (!hit) { b3.x += (Math.random() - 0.5) * 4; b3.y += Math.random() * 1.8; b3.z += (Math.random() - 0.5) * 4; }
            const L = a3.distanceTo(b3), tb = shotLine(a3, b3, null, pl.vehicle), stop = tb < L - (hit ? 0.3 : 0.05);   // (the player moved behind something since the last check: the bullet stops there)
            if (stop) { shotImpact(a3, b3, tb); if (hit) { this.clear = false; this.losT = 0.4; } } else fx.tracer(a3, b3);
            fx.flash(a3, 12, 0.04); sfx.shot(rifle ? 'rifle' : smg ? 'smg' : 'pistol', dp); if (G.onCopShot) G.onCopShot(this);
            if (hit && !stop) { if (pl.vehicle) { pl.vehicle.damage(4 + w); if (Math.random() < 0.25) pl.damage(2 + w); } else pl.damage((rifle ? 3.5 : smg ? 2 : 3) + w * 0.8); }
          }
        }
      }
    } else if (this.state === 'act') {   // a job (js/npcact.js): shopping, a bench, an errand, a fight, a theft, an arrest ...
      if (!this.job) this.state = 'walk';
      else if (stepJob(this, dt)) return;
      else { const o = JO; mode = o.mode; punch = o.punch; if (o.tx !== null) { tx = o.tx; tz = o.tz; sp = o.sp; } if (o.fx !== null) this.yaw += angDiff(Math.atan2(o.fx - p.x, o.fz - p.z), this.yaw) * Math.min(1, dt * 6); }
    } else if (this.state === 'report' && this.report) {   // a mugging victim on the way to the police (updateReports)
      tx = this.report.tx; tz = this.report.tz; sp = REP_RUN;
    } else if (this.state === 'flee') {
      if (this.timer <= 0) { this.state = 'walk'; this.target = null; }
      else { const fxd = p.x - this.threat.x, fzd = p.z - this.threat.z, l = Math.hypot(fxd, fzd) || 1; tx = p.x + fxd / l * 10; tz = p.z + fzd / l * 10; sp = 6.4; }
    } else if (this.state === 'fight') {
      guard = true;
      if (this.timer <= 0 || pl.dead || pl.vehicle || dp > 40) { this.state = pl.vehicle ? 'flee' : 'walk'; this.timer = 6; this.threat = { x: pl.pos.x, z: pl.pos.z }; }
      else if (dp > 1.3) { tx = pl.pos.x; tz = pl.pos.z; sp = 5.2; }
      else { this.yaw += angDiff(Math.atan2(dxp, dzp), this.yaw) * Math.min(1, dt * 12); this.hitT -= dt; if (this.hitT <= 0 && !pl.down) { this.hitT = 0.9 + Math.random() * 0.5; this.punchT = 1; pl.damage(6); sfx.punch(); } }
      punch = this.punchT;
    } else if (this.state === 'held') {   // held up at gunpoint (js/weapons.js): stand still facing you; refreshed every frame while you aim, otherwise they run
      this.yaw += angDiff(Math.atan2(dxp, dzp), this.yaw) * Math.min(1, dt * 8);
      if (this.timer <= 0) this.scare(pl.pos, 10);
    } else if (this.state === 'stand') {
      mode = this.act; if (this.timer <= 0) { this.state = 'walk'; this.target = null; }
      if (this.face) this.yaw += angDiff(Math.atan2(this.face.pos.x - p.x, this.face.pos.z - p.z), this.yaw) * Math.min(1, dt * 4);
      else if (this.faceA !== null) this.yaw += angDiff(this.faceA + (this.act === 'binoc' || this.act === 'photo' ? Math.sin(G.now * 0.25 + this.phase) * 0.6 : 0), this.yaw) * Math.min(1, dt * 3);   // looking out over the water / along the wall
    } else {
      if (!this.target || Math.hypot(this.target.x - p.x, this.target.z - p.z) < 1.2) {
        if (this.corner) {
          if (this.target && Math.random() < (this.dist < 90 ? 0.2 : 0.12) && !rain()) { if (G.npcActOff) { this.state = 'stand'; this.act = pick(['idle', 'phone', 'idle']); this.timer = 4 + Math.random() * 10; this.face = null; } else pickIdle(this); }
          const n = nextCorner(this.corner, this.prevCorner); this.prevCorner = this.corner; this.corner = n; this.target = cornerPos(n);
        } else if (this.wp != null && walkPoints[this.wp]) {
          const w = walkPoints[this.wp], o = (w.links || []).filter(i => i !== this.wpPrev && walkPoints[i]);
          const nx = o.length ? pick(o) : (w.links && w.links.length ? w.links[0] : this.wp);
          if (this.target && Math.random() < (this.dist < 90 ? 0.22 : 0.15) && !rain()) { if (G.npcActOff) { this.state = 'stand'; this.act = pick(['idle', 'phone', 'idle']); this.timer = 4 + Math.random() * 10; this.face = null; } else pickIdle(this); }
          this.wpPrev = this.wp; this.wp = nx; const t = walkPoints[nx]; this.target = { x: t.x + (Math.random() - 0.5) * 1.6, z: t.z + (Math.random() - 0.5) * 1.6 };
        } else { this.target = null; for (let k = 0; k < 6; k++) { const x = this.home.x + (Math.random() - 0.5) * 60, z = this.home.z + (Math.random() - 0.5) * 60; if (getH(x, z) > 1) { this.target = { x, z }; break; } } if (!this.target) this.target = { x: p.x, z: p.z }; }
      }
      if (this.state === 'walk') { tx = this.target.x; tz = this.target.z; }
    }
    if (this.detT > 0 && tx !== null) { this.detT -= dt; tx = this.detX; tz = this.detZ; }   // (a job walker stuck at a wall steps aside for a moment)
    let moving = false;
    if (G.route && (tx !== null || (this.cop && G.wanted > 0))) { const r = G.route(this, tx ?? pl.pos.x, tz ?? pl.pos.z); if (r) { tx = r.x; tz = r.z; } }   // through the door of a shop / bank (js/interiors.js)
    if (tx !== null) {
      const dx = tx - p.x, dz = tz - p.z, l = Math.hypot(dx, dz);
      if (l > 0.3) {
        this.yaw += angDiff(Math.atan2(dx, dz), this.yaw) * Math.min(1, dt * 7);
        const ox = p.x, oz = p.z; p.x += Math.sin(this.yaw) * sp * dt; p.z += Math.cos(this.yaw) * sp * dt; moving = true;
        if (near) { q.x = p.x; q.z = p.z; if (resolveStatic(q, 0.33, p.y)) { p.x = q.x; p.z = q.z; } }
        if (this.cop && groundY(p.x, p.z) < -1.1) { p.x = ox; p.z = oz; }   // police stop at the water's edge (you in a boat / swimming)
        if (Math.hypot(p.x - ox, p.z - oz) < sp * dt * 0.3) { this.stuckT += dt; if (this.stuckT > 0.8) { this.stuckT = 0; this.target = null; if (this.state === 'act') { const a = this.yaw + (Math.random() < 0.5 ? 1.4 : -1.4); this.detX = p.x + Math.sin(a) * 3.5; this.detZ = p.z + Math.cos(a) * 3.5; this.detT = 1.3; } this.yaw += 1.5; if (this.state === 'flee') this.threat = { x: p.x + Math.sin(this.yaw), z: p.z + Math.cos(this.yaw) }; } } else this.stuckT = 0;
      }
    }
    if (moving) { mode = sp > 3 ? 'run' : 'walk'; this.phase += dt * (sp > 3 ? 4.4 + sp * 1.02 : 2.6 + sp * 1.35); }
    this.anim = mode; this.aiming = aim;   // (read by js/online.js for the shared police)
    this.upK += (((this.state === 'held' && !this.refuse) || this.hands ? 1 : 0) - this.upK) * Math.min(1, dt * 7);
    if (this.dist < 120) {
      const carry = this.cop ? 0 : (this.bag ? 1 : 0) | (this.umbOK && moving && sp < 3 && rain() ? 2 : 0) | (this.cuffed ? 4 : 0);   // shopping bag, umbrella, hands behind the back
      animate(this.person, dt, { mode, phase: this.phase, time: G.now, aim, aimPitch, punch, guard, carry }); if (this.upK > 0.01) handsUp(this.person, this.upK);
      if ((!this.cop || this.pR) && !G.npcActOff) syncProps(this, mode, carry);
    }
    g.position.copy(p); g.rotation.set(0, this.yaw, 0);
  }
}

let spawnT = 0;
function trySpawnPed(pl) {
  const a = Math.random() * 6.28, r = 38 + Math.random() * 85, x = pl.pos.x + Math.sin(a) * r, z = pl.pos.z + Math.cos(a) * r;
  // don't pop in right in front of the camera
  if (r < 75 && (Math.sin(a) * camDir.x + Math.cos(a) * camDir.z) > 0.45) return;
  if (inRect(x, z, CITY)) {
    const c = { i: Math.round((x - CITY.x0 - 7) / P), j: Math.round((z - CITY.z0 - 7) / P), sx: Math.random() < 0.5 ? -1 : 1, sz: Math.random() < 0.5 ? -1 : 1 };
    if (!validC(c)) return;
    if (Math.random() < 0.22) {   // two people chatting near the corner
      const cp = cornerPos(c, 11.3), ya = Math.random() * 6.28, A = new Ped(cp.x, cp.z, { corner: c, state: 'stand', act: 'talk', timer: 15 + Math.random() * 25 }), B = new Ped(cp.x + Math.sin(ya) * 0.95, cp.z + Math.cos(ya) * 0.95, { corner: c, state: 'stand', act: Math.random() < 0.5 ? 'talk' : 'idle', timer: 15 + Math.random() * 25 });
      A.face = B; B.face = A; return;
    }
    // somewhere along the sidewalk between two corners, already walking
    const n = nextCorner(c, null), p0 = cornerPos(c), p1 = cornerPos(n), t = Math.random();
    const ped = new Ped(p0.x + (p1.x - p0.x) * t, p0.z + (p1.z - p0.z) * t, { corner: n }); ped.prevCorner = c; ped.target = p1; ped.yaw = Math.atan2(p1.x - p0.x, p1.z - p0.z);
  } else if (walkPoints.length && Math.random() < 0.8) {
    let best = -1, bd = 30 * 30;
    for (let i = 0; i < walkPoints.length; i++) { const w = walkPoints[i], d = (w.x - x) ** 2 + (w.z - z) ** 2; if (d < bd) { bd = d; best = i; } }
    if (best >= 0) { const w = walkPoints[best]; if (Math.hypot(w.x - pl.pos.x, w.z - pl.pos.z) > 30) { const ped = new Ped(w.x + (Math.random() - 0.5) * 2, w.z + (Math.random() - 0.5) * 2); ped.wp = best; ped.wpPrev = -1; } }
  } else if (getH(x, z) > 2 && surfaceAt(x, z) !== 1 && surfaceAt(x, z) !== 2) {
    for (const [dx, dz] of [[12, 0], [-12, 0], [0, 12], [0, -12]]) if (surfaceAt(x + dx, z + dz) === 1) { if (Math.random() < 0.6) new Ped(x, z); return; }
  }
}
// ---- a mugging victim runs to the nearest police (officer on foot, police car with a crew or station) and reports you ----
export const reports = [];
const REP_RUN = 6, REP_MAX = 45;
function policeNear(x, z) {
  let bx = 0, bz = 0, bd = Infinity; const take = (px, pz) => { const d = Math.hypot(px - x, pz - z); if (d < bd) { bd = d; bx = px; bz = pz; } };
  for (const n of G.peds) if (n.cop && !n.dead && !n.rag) take(n.pos.x, n.pos.z);
  for (const v of G.vehicles) if (v.cop && v.driver && v.driver !== 'player' && !v.destroyed && v.kind === 'car') take(v.pos.x, v.pos.z);
  for (const S of G.stations || []) take(S.fx ?? S.x, S.fz ?? S.z);
  return bd < Infinity ? { x: bx, z: bz, d: bd } : null;
}
export function startReport(n) {
  const r = { n, t0: G.now, tx: n.pos.x, tz: n.pos.z, d0: 0, retT: 0, eta: 0, gone: false, last: null }; n.report = r; n.state = 'report'; reports.push(r);
  const t = policeNear(n.pos.x, n.pos.z); if (t) { r.tx = t.x; r.tz = t.z; r.d0 = t.d; }
  G.hud.msg('»Hjälp! Polis!«');
}
function updateReports(dt) {
  for (let i = reports.length - 1; i >= 0; i--) {
    const r = reports[i], n = r.n, age = G.now - r.t0;
    if (n.dead) { n.report = null; reports.splice(i, 1); continue; }   // stopped for good
    if (!r.gone && n.removed) { r.gone = true; r.last = { x: n.pos.x, z: n.pos.z }; r.eta = G.now + Math.hypot(r.tx - n.pos.x, r.tz - n.pos.z) / REP_RUN; }   // out of range: the rest of the run still happens
    if (!r.gone && (r.retT -= dt) < 0) { r.retT = 1; const t = policeNear(n.pos.x, n.pos.z); if (t) { r.tx = t.x; r.tz = t.z; } }
    const there = r.gone ? G.now >= r.eta : Math.hypot(r.tx - n.pos.x, r.tz - n.pos.z) < 4;
    if (there || age >= REP_MAX) {
      if (!G.player.dead && G.police) { G.police.atLeast(1); G.hud.msg('Någon har anmält dig till polisen!'); }
      r.done = { t: age, d: r.d0 }; G.lastReport = r.done; n.report = null; reports.splice(i, 1);
      if (!r.gone && n.state === 'report') { n.state = 'stand'; n.act = 'phone'; n.timer = 8; n.face = null; }
      continue;
    }
    if (!r.gone && !n.rag && (n.state === 'walk' || n.state === 'stand')) n.state = 'report';   // scared off course / knocked down: back on the way
  }
}
G.reports = reports;
export function updatePeds(dt) {
  const pl = G.player, L = G.peds;
  if (reports.length) updateReports(dt);
  if (!G.npcActOff) updateActivities(dt);   // (G.npcActOff: switched off, for measuring) idle activities, shopping, parking, NPC crimes and the police's NPC cases (js/npcact.js)
  for (let i = L.length - 1; i >= 0; i--) {
    const n = L[i], d = n.dist = Math.hypot(n.pos.x - pl.pos.x, n.pos.z - pl.pos.z);
    if (d > (n.cop ? 150 : 175) || (n.cop && G.wanted === 0 && d > (n.job ? 150 : 60))) { n.remove(); continue; }
    const cp = G.camera.position, ex = n.pos.x - cp.x, ez = n.pos.z - cp.z, el = Math.hypot(ex, ez);
    n.person.group.visible = d < 150 && (el < 10 || (ex * camDir.x + ez * camDir.z) / el > 0.4 || Math.abs(camDir.y) > 0.6);
    n.person.mesh.castShadow = el < 45;
    n.update(dt);
  }
  // people keep a little distance from each other
  for (let i = 0; i < L.length; i++) { const a = L[i]; if (a.dead || a.dist > 90) continue;
    for (let j = i + 1; j < L.length; j++) { const b = L[j]; if (b.dead) continue; const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z; if (Math.abs(dx) > 0.6 || Math.abs(dz) > 0.6) continue; const d = Math.hypot(dx, dz); if (d < 0.6 && d > 0.001) { const k = (0.6 - d) / d * 0.5; a.pos.x -= dx * k; a.pos.z -= dz * k; b.pos.x += dx * k; b.pos.z += dz * k; } } }
  // vehicles: run people over, and people jump out of the way / walk around parked cars
  for (const v of G.vehicles) {
    if (!v.active || (v.kind === 'plane' && !v.onGround) || (v.kind === 'heli' && !v.onGround)) continue;
    const sp = v.speed, R = v.spec.r * 0.72 + 0.3;
    for (const n of L) {
      if (n.rag || n.rise || Math.abs(n.pos.y - v.pos.y) > 2) continue;
      const dx = n.pos.x - v.pos.x, dz = n.pos.z - v.pos.z, d2 = dx * dx + dz * dz;
      if (d2 < R * R) {
        if (sp >= 2.5 && dx * v.vel.x + dz * v.vel.z > 0) n.fling(v.vel.x, v.vel.z, sp, v.driver === 'player');
        else if (!n.dead) { const d = Math.sqrt(d2) || 0.01; n.pos.x += dx / d * (R - d); n.pos.z += dz / d * (R - d); }
      } else if (sp > 7 && !n.dead && !n.cop && d2 < 196 && n.state !== 'flee') {
        const along = (dx * v.vel.x + dz * v.vel.z) / sp, side = (dx * v.vel.z - dz * v.vel.x) / sp;   // ahead of the car and close to its path?
        if (!(along > 0 && Math.abs(side) < 2.2)) continue;
        // People need a moment to notice a car the player is driving at them (longer with their back to it) - often a moment too long.
        if (v.driver === 'player') {
          if (n.seeV !== v || G.now - n.seeL > 0.4) { n.seeV = v; n.seeT = G.now + (n.react ??= 0.4 + Math.random() * 0.75) + (dx * Math.sin(n.yaw) + dz * Math.cos(n.yaw) > 0 ? 0.35 : 0); }
          n.seeL = G.now; if (G.now < n.seeT) continue;
        }
        { n.seeV = null; n.state = 'flee'; n.timer = 1.6; n.threat = { x: n.pos.x - v.vel.z / sp * Math.sign(side || 1) * -3, z: n.pos.z + v.vel.x / sp * Math.sign(side || 1) * -3 }; }
      }
    }
  }
  spawnT -= dt; if (spawnT > 0) return; spawnT = 0.15;
  let civ = 0; for (const n of L) if (!n.cop && !n.dead) civ++;
  for (let k = 0; k < 5 && civ < G.Q.peds; k++) { const before = L.length; trySpawnPed(pl); civ += L.length - before; }
}

// ---------------- traffic ----------------
export const drivers = [];
const TYPES = ['sedan', 'sedan', 'sedan', 'suv', 'suv', 'pickup', 'van', 'sport', 'muscle', 'motorcycle', 'sedan', 'van', 'bicycle'];   // (cyclists only in the city)
class Driver {
  // park: pulling in at the kerb ({ a, b, along, off }); reckless: seconds of speeding; chase: an NPC case (police); pull: pulled over; angry: seconds to a stop, then out (js/npcact.js)
  constructor(v, prev, next, look) { this.v = v; this.prev = prev; this.next = next; this.panic = 0; this.stuckT = 0; this.wait = 0; this.hornT = 0; this.park = null; this.reckless = 0; this.chase = null; this.pull = false; this.angry = 0; this.revT = 0; this.revS = 0; v.driver = this; v.npc = true; v.addRider(look); }
  pickNext() {
    const c = this.next, o = c.links.filter(n => n !== this.prev && n.t);
    this.prev = c; this.next = o.length ? pick(o) : (c.links.find(n => n.t) || c);
  }
  update(dt) {
    const v = this.v, p = v.pos, a = this.prev, b = this.next;
    if (this.chase) { chaseDrive(this, dt); if (this.chase) return; }
    if (this.wait > 0 || this.pull || this.angry > 0) {
      this.wait -= dt; v.input.t = v.fwdSpeed > 0.5 ? -1 : 0; v.input.hb = true; v.input.s = 0;
      if (this.angry > 0 && (this.angry -= dt) <= 0) { if (Math.abs(v.fwdSpeed) < 0.8) angryOut(this); else this.angry = 0.2; }
      return;
    }
    let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    let lane = b.lane ?? 3.3; const tx = b.x - dz * lane, tz = b.z + dx * lane;
    const along = (p.x - a.x) * dx + (p.z - a.z) * dz;
    if (along > l - 7 || Math.hypot(tx - p.x, tz - p.z) < 7) { this.pickNext(); return; }
    const ah = Math.min(l, along + 9 + v.speed * 0.5), pk = this.park, sy0 = Math.sin(v.yaw), cy0 = Math.cos(v.yaw), left = pk ? (pk.x - p.x) * sy0 + (pk.z - p.z) * cy0 : 0;
    if (pk) { if (left < -4 || Math.hypot(pk.x - p.x, pk.z - p.z) > 90) this.park = null; else lane += (pk.off - lane) * clamp((33 - left) / 16, 0, 1); }   // pull in towards the kerb (js/npcact.js)
    const ax = a.x + dx * ah - dz * lane, az = a.z + dz * ah + dx * lane;
    const diff = angDiff(Math.atan2(ax - p.x, az - p.z), v.yaw), sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), sp = v.fwdSpeed;
    v.input.s = clamp(diff * 2.4, -1, 1);
    this.panic -= dt;
    let limit = (b.city ? 12.5 : 24) * (1 - Math.min(0.6, Math.abs(diff) * 0.9)); if (this.panic > 0) limit = (b.city ? 22 : 32);
    if (this.reckless > 0) { this.reckless -= dt; limit = Math.max(limit, (b.city ? 21 : 33) * (1 - Math.min(0.5, Math.abs(diff) * 0.6))); this.hornT -= dt; if (this.hornT <= 0 && v.active) { this.hornT = 3 + Math.random() * 5; sfx.horn(G.camera.position.distanceTo(p)); } if (this.reckless <= 0) v.crookCar = null; }   // speeding (js/npcact.js)
    if (this.park) { limit = Math.min(limit, Math.max(2.2, left * 0.45)); if (left < 1.2 || (left < 4 && sp < 0.8)) { v.input.t = sp > 0.3 ? -1 : 0; v.input.hb = true; if (Math.abs(sp) < 0.25) { this.park = null; parked(this); } return; } }
    let blocked = false, byPlayer = false;
    if (this.panic <= 0) {
      const look = 7 + sp * 1.1;
      const chk = (x, z, r) => { const rx = x - p.x, rz = z - p.z, f = rx * sy + rz * cy; return f > 1 && f < look + r && Math.abs(rx * cy - rz * sy) < 1.4 + r * 0.5; };
      for (const o of G.vehicles) if (o !== v && o.active && Math.abs(o.pos.y - p.y) < 3 && chk(o.pos.x, o.pos.z, o.kerb && !this.park ? -1.2 : o.spec.r)) { blocked = true; byPlayer = o.driver === 'player'; break; }   // (a car parked at the kerb is not in the way)
      if (!blocked && !G.player.vehicle && chk(G.player.pos.x, G.player.pos.z, 0.5)) blocked = byPlayer = true;
      if (!blocked) for (const n of G.peds) if (!n.dead && n.dist < 200 && chk(n.pos.x, n.pos.z, 0.4)) { blocked = true; break; }
    }
    v.input.hb = false; this.hornT -= dt;
    if (blocked) {
      v.input.t = sp > 0.5 ? -1 : 0; v.input.hb = sp < 1; this.stuckT += dt;
      if (byPlayer && sp < 1 && this.hornT <= 0 && this.stuckT > 1.2) { this.hornT = 2.5 + Math.random() * 3; sfx.horn && sfx.horn(G.camera.position.distanceTo(p)); }
      if (byPlayer && this.stuckT > 6 && this.stuckT - dt <= 6) fedUp(this);   // fed up: might get out and tell you off (js/npcact.js)
      if (this.stuckT > 9) { this.stuckT = 0; this.panic = 2.5; }   // squeeze past
    } else { v.input.t = sp < limit ? 0.7 : sp > limit + 2 ? -0.4 : 0; if (sp < 0.5) this.stuckT += dt; else this.stuckT = 0; }
    if (this.stuckT > 4 && !blocked) { v.input.t = -0.6; v.input.s = -v.input.s; if (this.stuckT > 6) this.stuckT = 0; }
  }
}
export function makeDriver(v, prev, next, look) { const d = new Driver(v, prev, next, look); drivers.push(d); return d; }
// side: +1 = pulled out on the driver's (left) side
export function ejectDriver(v, scared = true, side = 1, pulled = false) {
  const d = v.driver; if (!d || d === 'player') return null;
  const i = drivers.indexOf(d); if (i >= 0) drivers.splice(i, 1);
  const look = v.rider && !v.cop ? { ...v.rider.look, model: v.rider.tpl.model } : undefined;   // the same person that was sitting in the car
  v.driver = null; v.input.t = 0; v.input.s = 0; v.removeRider();
  const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw); let n;
  if (pulled) {   // dragged out through the door: starts in the seat and is thrown onto the road
    v.seatWorld(a3); n = new Ped(a3.x, a3.z, { cop: !!v.cop, look }); n.pos.y = v.pos.y; n.yaw = v.yaw;
    const R = n.person; R.group.position.set(a3.x, a3.y + 0.1 - R.hipsH, a3.z); R.group.rotation.set(0, v.yaw, 0);
    animate(R, 0, { mode: v.kind === 'bike' ? 'ride' : v.kind === 'quad' ? 'quad' : 'sit' }, 0);
    n.knock(cy * side * 3.6 - sy * 1.5, 1.8, -sy * side * 3.6 - cy * 1.5, 0.45, v);
  } else {
    v.toWorld(side * (v.spec.r * 0.55 + 1.2), 0, v.spec.seat[2] - 0.6, a3);
    n = new Ped(a3.x, a3.z, { cop: !!v.cop, look }); n.knock(cy * side * 3, 0.6, -sy * side * 3, 0.4);
  }
  if (scared && !v.cop) n.scare(v.pos, 12);
  return n;
}

// a hard crash throws the NPC driver out through the windscreen (or over the handlebars) with the vehicle's speed
export function throwOut(v, vx, vz, imp, byPlayer) {
  const d = v.driver; if (!d || d === 'player' || !d.update || v.kind === 'heli' || v.kind === 'plane') return null;
  const n = ejectDriver(v, false, 1, true); if (!n) return null;
  if (n.rag) pushRagdoll(n.rag, vx * 0.75, 2.6, vz * 0.75); sfx.punch();
  n.hp -= Math.max(0, (imp - 8) * 3);
  if (n.hp <= 0) n.die(byPlayer); else { if (byPlayer && n.cop && G.police) G.police.crime(3); if (!n.cop) n.scare(v.pos, 12); }
  return n;
}
export function scareAround(pos, radius) {
  for (const n of G.peds) if (!n.cop && !n.dead && Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z) < radius) n.scare(pos, 6 + Math.random() * 6);
  for (const d of drivers) if (Math.hypot(d.v.pos.x - pos.x, d.v.pos.z - pos.z) < radius) d.panic = 8;
}
let tSpawn = 0; const cand = [];
export function updateTraffic(dt) {
  for (let i = drivers.length - 1; i >= 0; i--) {
    const d = drivers[i];
    if (d.v.destroyed || d.v.driver !== d || !G.vehicles.includes(d.v)) { drivers.splice(i, 1); continue; }
    if (d.v.active) d.update(dt);
  }
  tSpawn -= dt; if (tSpawn > 0 || drivers.length >= G.Q.traffic) return; tSpawn = 0.3;
  const pl = G.player.pos, R = G.Q.active - 25; cand.length = 0;
  for (const n of nodes) {
    if (!n.t) continue; const dx = n.x - pl.x, dz = n.z - pl.z, d = Math.hypot(dx, dz);
    if (d > R || d < 55) continue;
    if (d < 130 && (dx * camDir.x + dz * camDir.z) / d > 0.35) continue;   // not right in view
    cand.push(n);
  }
  for (let k = 0; k < 3 && cand.length && drivers.length < G.Q.traffic; k++) {
    const n = pick(cand), o = n.links.filter(m => m.t); if (!o.length) continue; const b = pick(o);
    let dx = b.x - n.x, dz = b.z - n.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const ln = n.lane ?? 3.3, x = n.x - dz * ln + dx * 4, z = n.z + dx * ln + dz * 4;
    if (G.vehicles.some(v => Math.abs(v.pos.x - x) < 13 && Math.abs(v.pos.z - z) < 13)) continue;
    const cop = Math.random() < 0.07, ty = rcMix(pick(TYPES), Math.random(), !n.city), v = new Vehicle(cop ? 'police' : ty === 'bicycle' && !n.city ? 'sedan' : ty, x, z, Math.atan2(dx, dz));
    v.vel.set(dx * 8, 0, dz * 8); G.vehicles.push(v); drivers.push(new Driver(v, n, b, cop ? COP : undefined)); if (cop) { v.cop = true; v.patrol = true; }
  }
}
export const trafficCount = () => drivers.length;
