import { THREE, clamp, lerp } from './util.js';
import { G } from './state.js';
import { groundY, getH, surfaceAt, HALF } from './terrain.js';
import { resolveStatic, supportY, lastBreak } from './collide.js';
import { breakProp, propMass } from './props.js';
import { makeVehicleMesh, info, vehLights, carLights } from './assets.js';
import { makePerson, animate, freePerson, seatH } from './rig.js';
import * as fx from './fx.js';
import { sfx } from './audio.js';
import { RC_SPECS } from './racecars.js';
import { reapply, hideDeco } from './carlook.js';
import { dentWorld, dentLocal, bulletHit, repairParts, stepDamage, startRoll, breakup, blowParts, hardLanding, heliStrike, splinter } from './damage.js';

export const SPECS = {
  sedan:      { seat: [0.355, 0.46, 0.12], model: 'car_sedan',  kind: 'car',  max: 44, acc: 10, grip: 7.5, off: 0.55, hp: 100, r: 1.9, mass: 1.3, cam: 7.5, name: 'Sedan' },
  sport:      { seat: [0.40, 0.34, 0.05], model: 'car_sport',  kind: 'car',  max: 68, acc: 18, grip: 9.5, off: 0.35, hp: 90,  r: 1.9, mass: 1.2, cam: 7.5, name: 'Sportbil' },
  muscle:     { seat: [0.37, 0.47, -0.05], model: 'car_muscle', kind: 'car',  max: 57, acc: 14, grip: 5.8, off: 0.40, hp: 110, r: 1.9, mass: 1.4, cam: 7.5, name: 'Muskelbil' },
  suv:        { seat: [0.38, 0.61, 0.25], model: 'car_suv',    kind: 'car',  max: 43, acc: 10, grip: 7.0, off: 0.92, hp: 150, r: 2.0, mass: 1.8, cam: 8.5, name: 'SUV' },
  pickup:     { seat: [0.38, 0.63, 0.25], model: 'car_pickup', kind: 'car',  max: 41, acc: 9,  grip: 6.5, off: 0.88, hp: 150, r: 2.1, mass: 1.8, cam: 9,   name: 'Pickup' },
  van:        { seat: [0.38, 0.55, 0.55], model: 'car_van',    kind: 'car',  max: 35, acc: 7,  grip: 6.0, off: 0.50, hp: 140, r: 2.1, mass: 2.0, cam: 9.5, name: 'Skåpbil' },
  police:     { seat: [0.355, 0.46, 0.12], model: 'car_police', kind: 'car',  max: 55, acc: 14, grip: 9.0, off: 0.65, hp: 140, r: 1.9, mass: 1.5, cam: 7.5, name: 'Polisbil', color: 0x14151a },
  swat:       { seat: [0.38, 0.55, 0.55], model: 'car_van',    kind: 'car',  max: 42, acc: 10, grip: 7.0, off: 0.60, hp: 260, r: 2.1, mass: 2.6, cam: 9.5, name: 'Insatsbil', color: 0x101113 },
  brandbil:   { seat: [0.55, 1.75, 2.55], roof: 2.9, pass: [[-0.55, 1.75, 2.55]], model: 'firetruck', kind: 'car', max: 34, acc: 6.5, grip: 6.5, off: 0.6, hp: 400, r: 1.7, mass: 6, cam: 13, camY: 2.8, name: 'Brandbil', color: 0xc41e1e },   // the fire engine: model, water cannon and call-outs in js/brandbil.js
  quad:       { seat: [0, 0.85, -0.45], model: 'quad',       kind: 'quad', max: 31, acc: 12, grip: 8.0, off: 1.0,  hp: 70,  r: 1.0, mass: 0.5, cam: 5.5, name: 'Fyrhjuling' },
  motorcycle: { seat: [0, 0.83, -0.33], model: 'motorcycle', kind: 'bike', max: 62, acc: 17, grip: 8.5, off: 0.50, hp: 60,  r: 0.9, mass: 0.35, cam: 5.5, name: 'Motorcykel' },
  // pedal power (tops out around 11 m/s on the flat, more downhill): crash = speed (m/s) that throws you off, brake = m/s² on S / Space, rev = how fast you can roll it backwards (share of max), cyc = rider IK targets (bottom bracket y/z, crank length, grip x/y/z)
  bicycle:    { seat: [0, 0.86, -0.24], model: 'bicycle',    kind: 'cycle', max: 15.5, acc: 4.2, grip: 8.0, off: 0.55, hp: 25, r: 0.8, mass: 0.15, cam: 5, crash: 6, brake: 7, rev: 0.1, name: 'Cykel', cyc: { bb: [0.28, -0.04], cr: 0.17, bar: [0.26, 0.99, 0.27] } },
  // boats: draft = how deep the keel sits below the water surface, turn = rudder authority, ride = sit astride (jet ski)
  motorboat:  { seat: [0, 0.80, -0.75], model: 'motorboat',  kind: 'boat', max: 14, acc: 4.2, grip: 2.4, turn: 1.3, draft: 0.30, hp: 80, r: 2.1, mass: 1.0, cam: 8.5, crash: 20, name: 'Motorbåt' },
  speedboat:  { seat: [-0.45, 0.78, -0.62], model: 'speedboat', kind: 'boat', max: 28, acc: 7.5, grip: 2.8, turn: 1.25, draft: 0.32, hp: 100, r: 2.6, mass: 1.4, cam: 10, crash: 20, name: 'Racerbåt' },
  jetski:     { seat: [0, 0.86, -0.45], model: 'jetski',     kind: 'boat', ride: true, max: 20, acc: 8, grip: 3.6, turn: 1.9, draft: 0.20, hp: 45, r: 1.2, mass: 0.35, cam: 6, crash: 9, name: 'Vattenskoter' },
  heli:       { seat: [0.33, 0.75, 1.5], eye: [0.33, 1.62, 2.45], model: 'helicopter', kind: 'heli', hp: 170, r: 3.0, mass: 2.0, cam: 17, name: 'Helikopter' },
  gunship:    { seat: [0.33, 0.75, 1.5], eye: [0.33, 1.62, 2.45], model: 'helicopter', kind: 'heli', hp: 260, r: 3.0, mass: 2.2, cam: 17, name: 'Attackhelikopter', color: 0x4a5340, arm: true },   // stub wings with rocket pods and a chin cannon (armHeli below, js/weapons.js heliGuns); parked now and then on the police stations' roof pads (js/police.js)
  plane:      { seat: [0.3, 1.05, 0.6], model: 'plane',      kind: 'plane', hp: 120, r: 3.6, mass: 1.5, cam: 17, name: 'Propellerplan',
                fl: { vs: 24, vmax: 62, thrust: 5.0, pitch: 2.4, stab: 7, dp: 2.6, roll: 5.5, dr: 3.6, yaw: 1.2, wv: 3, dy: 2, gmax: 5.5, vne: 82, sink: 5.5, vc: 45, stick: 2.2 } },
  stunt:      { seat: [0.3, 1.05, 0.6], model: 'plane',      kind: 'plane', hp: 110, r: 3.6, mass: 1.3, cam: 17, name: 'Konstflygplan', color: 0xe0a81c,
                fl: { vs: 23, vmax: 78, thrust: 7.5, pitch: 3.6, stab: 9.5, dp: 3, roll: 11, dr: 3.6, yaw: 1.8, wv: 3.5, dy: 2.2, gmax: 9, vne: 100, sink: 6, vc: 50, stick: 3 } },
  bizjet:     { seat: [0.30, 1.40, 5.3], model: 'plane_bizjet', kind: 'plane', hp: 150, r: 4.5, mass: 3, cam: 27, camY: 3.4, hr: 3, doorW: 1.9, name: 'Privatjet', color: 0xe8e8e6,
                fl: { vs: 40, vmax: 135, thrust: 5.2, pitch: 2.0, stab: 6, dp: 2.4, roll: 4.2, dr: 3.2, yaw: 1.0, wv: 3, dy: 2, gmax: 5, vne: 160, sink: 5, vc: 85, stick: 2 } },
  airliner:   { seat: [0.50, 2.75, 10.0], model: 'plane_airliner', kind: 'plane', hp: 260, r: 7, mass: 8, cam: 52, camY: 7, hr: 4.5, doorW: 2.9, fus: 2.0, name: 'Trafikflygplan', color: 0xf2f2f0,
                fl: { vs: 46, vmax: 125, thrust: 3.4, pitch: 1.25, stab: 4.2, dp: 2.2, roll: 2.2, dr: 3.4, yaw: 0.6, wv: 2.5, dy: 2, gmax: 3.6, vne: 150, sink: 4.5, vc: 85, stick: 1.5 } },
  jet:        { seat: [0, 2.45, 3.4], model: 'plane_jet',    kind: 'plane', hp: 150, r: 4, mass: 2.5, cam: 22, camY: 3, hr: 2.8, doorW: 1.7, showPilot: true, name: 'Stridsflyg', color: 0x6f7a80,
                fl: { vs: 50, vmax: 215, thrust: 12.5, pitch: 4.2, stab: 11, dp: 3.2, roll: 14, dr: 3.6, yaw: 1.5, wv: 4, dy: 2.5, gmax: 10, vne: 250, sink: 7, vc: 120, stick: 3 } },
  ...RC_SPECS,   // the 22 Fjällracet cars (js/racecars.js): seat, roof (outer roof height over the seat) and pass (passenger seats) come from the built model
};
// ---- aerodynamics shared by every aeroplane ----
// Lift grows with the angle of attack until the wing stalls (about 15.5 degrees); after that it collapses and drag takes over.
const STALL = 0.27;
function liftCoef(a) {
  if (a > STALL) return Math.max(1.41 * Math.max(0, 1 - (a - STALL) * 3.2), 0.9 * Math.sin(2 * a));
  if (a < -0.2) return Math.min(-0.61 * Math.max(0, 1 + (a + 0.2) * 3.2), 0.9 * Math.sin(2 * a));
  return 0.25 + 4.3 * a;
}
for (const k in SPECS) { const A = SPECS[k].fl; if (!A) continue; A.trim = 0.03; A.kL = 9.8 / (1.41 * A.vs * A.vs); const cv = 9.8 / (A.kL * A.vmax * A.vmax); A.cd = Math.max(0.004, A.thrust / (A.kL * A.vmax * A.vmax) - 0.07 * cv * cv); }
const eul = new THREE.Euler(), acc = new THREE.Vector3(), vd = new THREE.Vector3(), lf = new THREE.Vector3(), w3 = new THREE.Vector3(), dq = new THREE.Quaternion();
export const COLORS = [0xb3202a, 0x1f4fa8, 0xe8e8e6, 0x16171b, 0x8a8f96, 0xe0a81c, 0x1f7a4a, 0xd85a1a, 0x6a2a8a, 0x2aa7b8, 0x7a1820, 0xc8c2a8, 0x303a48];
const charred = new THREE.MeshStandardMaterial({ color: 0x151412, roughness: 1 });
const dP = new THREE.Vector3(), dD = new THREE.Vector3(), dPL = new THREE.Vector3(), dDL = new THREE.Vector3();
const m4 = new THREE.Matrix4(), vR = new THREE.Vector3(), vF = new THREE.Vector3(), vN = new THREE.Vector3(), probe = { x: 0, z: 0 };
const isAir = k => k === 'heli' || k === 'plane';
const STICK = 26;   // m/s² of extra pull-down from the suspension while the wheels are on the road (see updateGround)
export const seatMode = v => v.kind === 'bike' || v.spec.ride ? 'ride' : v.kind === 'quad' ? 'quad' : v.kind === 'cycle' ? 'cycle' : 'sit';
const cycS = { mode: 'cycle', crank: 0, cyc: null, seat: null };
// A hard enough crash throws the driver out: over the handlebars of a motorcycle / quad easily, through the windscreen of a car
// only in a heavy head-on hit. front: how straight into the nose the hit was (1 = dead ahead). Never from aircraft.
function crashOut(c, vx, vz, imp, front, byP) {
  const k = c.kind, lim = c.spec.crash || (k === 'bike' || k === 'quad' ? 9 : k === 'car' && front > 0.7 ? 22 : 1e9);   // bicycle 6, jet ski 9, boats 20
  if (imp <= lim || !c.driver) return;
  if (c.driver === 'player') G.player.thrown(c, vx, vz, imp, k === 'car'); else if (G.throwOut) G.throwOut(c, vx, vz, imp, byP);
}

export class Vehicle {
  constructor(type, x, z, yaw = 0, color) {
    const s = this.spec = SPECS[type]; this.type = type; this.kind = s.kind;
    this.color = color ?? s.color ?? COLORS[Math.random() * COLORS.length | 0];
    Object.assign(this, makeVehicleMesh(s.model, this.kind === 'heli' && color == null && !s.color ? [0xe8e8e6, 0xb3202a, 0x1f4fa8, 0xe0a81c][Math.random() * 4 | 0] : this.color));
    this.pos = new THREE.Vector3(x, groundY(x, z), z); this.vel = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0);
    this.yaw = yaw; this.pitch = 0; this.roll = 0; this.steer = 0; this.maxHp = s.hp * (isAir(s.kind) ? 1.4 : 3); this.hp = this.maxHp; this.spin = 0; this.rotor = 0; this.throttle = 0; this.fs = 0;
    this.input = { t: 0, s: 0, hb: false, up: 0, pitch: 0, strafe: 0 };
    this.driver = null; this.onGround = true; this.planted = true; this.litOn = false; this.lampMeshes = null; this.destroyed = false; this.inScene = false; this.asleep = false; this.fuse = -1; this.wreckT = 0; this.fxT = 0; this.lean = 0;
    this.wheelR = info[s.model].wheelR || 0.34; this.len = info[s.model].size.z; this.byPlayer = false; this.lastHitT = -99;
    for (const w of this.wheels) { w.rotation.order = 'YXZ'; w.userData.y0 = w.position.y; }
    const roof = s.roof ?? { sedan: 1.45, police: 1.45, sport: 1.15, muscle: 1.35, suv: 1.85, pickup: 1.85, van: 2.2, swat: 2.2 }[type];   // roof height over the seat: the driver leans back under a low one
    this.recline = roof ? Math.acos(clamp((roof - 0.1 - (s.seat[1] + 0.1)) / 0.88, s.roof ? 0.45 : 0.55, 1)) : 0;
    this.doorA = [0, 0]; this.doorT = [0, 0]; this.bodyPitch = 0; this.bodyRoll = 0; this.prevVf = 0; this.rider = null;
    this.group.rotation.order = 'YXZ';
    this.q = new THREE.Quaternion().setFromEuler(eul.set(0, yaw, 0, 'YXZ')); this.wp = this.wy = this.wr = 0; this.cE = this.cA = this.cR = 0; this.spinD = 0; this.warn = ''; this.gLoad = 1;
    this.gear = this.group.getObjectByName('gear') || null; this.gearOut = true;
    this.bobP = Math.random() * 20; this.fxW = 0; this.hb = info[s.model].size.x / 2; this.crank = 0; this.crankN = this.standN = null; this.dmg = null; this.rotorLost = this.tailLost = this.gearLost = false; this.tipLost = 0;   // (same fields on every vehicle: keeps them one shape for the JIT)
    if (s.kind === 'boat') this.pos.y = -s.draft;   // afloat
    if (s.kind === 'cycle') { this.lean = -0.17; this.crankN = this.group.getObjectByName('crank'); this.standN = this.group.getObjectByName('stand'); }   // on its kick stand
    if (s.arm) armHeli(this);
    this.place();
  }
  get speed() { return Math.hypot(this.vel.x, this.vel.z); }
  get fwdSpeed() { return this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw); }
  setScene(on) { if (on === this.inScene) return; this.inScene = on; on ? G.scene.add(this.group) : G.scene.remove(this.group); }
  wake() { this.asleep = false; }
  // local (left, up, forward) offset -> world position (ignores body tilt)
  toWorld(lx, ly, lz, out) { const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw); return out.set(this.pos.x + cy * lx + sy * lz, this.pos.y + ly, this.pos.z - sy * lx + cy * lz); }
  seatWorld(out) { const s = this.spec.seat; return this.toWorld(s[0], s[1], s[2], out); }
  doorPoint(side, out) { const s = this.spec.seat, car = this.kind === 'car', w = car ? info[this.spec.model].size.x / 2 + 0.45 : this.kind === 'heli' || this.kind === 'plane' ? this.spec.doorW || 1.5 : 0.75; return this.toWorld(side * w, 0, s[2] + (car ? 0.15 : 0), out); }
  // put a seated dummy driver in the vehicle (NPC traffic / police)
  addRider(o) {
    if (this.rider) return; const R = makePerson(o), s = this.spec.seat, k = this.kind;
    animate(R, 0, { mode: seatMode(this), recline: this.recline, crank: this.crank, cyc: this.spec.cyc, seat: s }, 0);
    R.group.position.set(s[0], s[1] + 0.1 - seatH(R, seatMode(this)), s[2]); this.chassis.add(R.group); this.rider = R;
  }
  removeRider() { if (this.rider) { this.chassis.remove(this.rider.group); freePerson(this.rider); this.rider = null; } }

  damage(a, byPlayer = false) {
    if (this.destroyed || a <= 0) return;
    this.hp -= a; this.asleep = false; if (byPlayer) { this.byPlayer = true; this.lastHitT = G.now; }
    if (this.hp <= 0) { this.hp = 0; if (this.fuse < 0) this.fuse = 0.6 + Math.random() * 1.2; }
  }
  // Crumple the bodywork where something hit it (js/damage.js). (wx, wz): world contact point, (nx, nz): direction the metal is pushed, depth in metres.
  dent(wx, wz, nx, nz, depth) { dentWorld(this, wx, null, wz, nx, 0, nz, depth); }
  dentWorld(wx, wy, wz, dx, dy, dz, depth) { dentWorld(this, wx, wy, wz, dx, dy, dz, depth); }
  dentLocal(c, n, depth) { dentLocal(this, c, n, depth); }
  bulletHit(p) { if (this.kind === 'car' && !this.destroyed) bulletHit(this, p); }
  freeDents() { if (this.dmg) for (const k in this.dmg.lid) { const me = this.dmg.lid[k]; if (me) { me.geometry.dispose(); this.dmg.lid[k] = null; } } if (this.dentGeos) { for (const g of this.dentGeos) if (!g.userData.fly) g.dispose(); this.dentGeos = null; } }
  // workshop: back to the factory shape (the shared original geometry), full health, no smoke or fire
  repair() { repairParts(this); this.chassis.traverse(m => { if (m.isMesh && m.geometry.userData.own) m.geometry = m.geometry.userData.src; }); this.freeDents(); this.hp = this.maxHp; this.fuse = -1; this.asleep = false; if (this.style) reapply(this); }   // (doors that flew off come back in the car's style)
  explode() {
    if (this.destroyed) return;
    this.destroyed = true; this.hp = 0; this.wreckT = 40; this.input.t = 0;
    const p = vR.copy(this.pos); p.y += 1;
    fx.boom(p); sfx.boom(G.camera.position.distanceTo(p));
    if (isAir(this.kind)) breakup(this); else blowParts(this);
    if (G.onVehicleDestroyed) G.onVehicleDestroyed(this);
    hideDeco(this); this.group.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && !o.userData.deco) o.material = charred; });   // (neon and plate text just go out)
    if (G.explodeAt) G.explodeAt(p.clone(), 9, this.byPlayer, this);
    this.removeRider(); this.driver = null; this.vel.y += 4;
  }
  sink() { if (this.destroyed) return; this.destroyed = true; this.wreckT = 12; this.sunk = true; if (G.onVehicleDestroyed) G.onVehicleDestroyed(this); this.driver = null; }

  update(dt) {
    const p = this.pos;
    if (this.destroyed) {
      this.wreckT -= dt; this.vel.multiplyScalar(1 - Math.min(1, dt * 2)); this.vel.y -= 20 * dt; if (this.kind === 'boat' && p.y < 0) this.vel.y = Math.max(this.vel.y, -0.5);   // a burnt-out boat goes down slowly
      p.addScaledVector(this.vel, dt); const gy = this.sunk || this.kind === 'boat' ? getH(p.x, p.z) - 0.5 : groundY(p.x, p.z);
      if (p.y < gy) { p.y = gy; this.vel.y = 0; }
      this.fxT -= dt; if (!this.sunk && this.fxT < 0 && this.wreckT > 15 && p.y > -1.2) { this.fxT = 0.12; vR.copy(p).y += 1.2; fx.smoke(vR, 0.1, 1.1); if (this.wreckT > 30) fx.fire(vR); }
      this.group.position.copy(p); return;
    }
    for (let i = 0; i < 2; i++) this.doorA[i] += clamp(this.doorT[i] - this.doorA[i], -dt * 5, dt * 5);
    if (this.fuse >= 0) { this.fuse -= dt; if (this.fuse < 0) { this.explode(); return; } }
    if (this.kind === 'heli') this.updateHeli(dt); else if (this.kind === 'plane') this.updatePlane(dt); else if (this.kind === 'boat') this.updateBoat(dt); else this.updateGround(dt);
    if (this.dmg) stepDamage(this, dt);
    if (this.rider && this.crankN) { cycS.crank = this.crank; cycS.cyc = this.spec.cyc; cycS.seat = this.spec.seat; animate(this.rider, dt, cycS, 10); }   // NPC cyclist pedals
    p.x = clamp(p.x, -HALF + 20, HALF - 20); p.z = clamp(p.z, -HALF + 20, HALF - 20);
    // damage smoke / fire
    if (this.hp < this.maxHp * 0.4) {
      this.fxT -= dt;
      if (this.fxT < 0) {
        this.fxT = 0.09; const k = isAir(this.kind) ? 0 : this.len * 0.33;
        vR.set(p.x + Math.sin(this.yaw) * k, p.y + (isAir(this.kind) ? 2 : 1), p.z + Math.cos(this.yaw) * k);
        fx.smoke(vR, this.hp < this.maxHp * 0.15 ? 0.08 : 0.4); if (this.hp < this.maxHp * 0.15) { fx.fire(vR); this.damage(1.1); }   // burning: get out
      }
    }
    this.place();
  }

  place() {
    const g = this.group; g.position.copy(this.pos);
    if (this.kind === 'plane') { g.quaternion.copy(this.q); if (this.gear && !this.gearLost) this.gear.visible = this.gearOut; if (this.gearLost && this.onGround) g.position.y -= this.spec.hr ? this.spec.hr * 0.55 : 1; }
    else if (isAir(this.kind)) g.rotation.set(-this.pitch, this.yaw, this.roll);
    else {
      vF.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); vN.copy(this.up);
      vR.crossVectors(vN, vF).normalize();
      if (this.lean) { vN.addScaledVector(vR, -Math.tan(this.lean)).normalize(); vR.crossVectors(vN, vF).normalize(); }
      vF.crossVectors(vR, vN);
      m4.makeBasis(vR, vN, vF); g.quaternion.setFromRotationMatrix(m4);
      const d = this.dmg;
      this.wheels.forEach((w, i) => { if (w.userData.off) return; w.rotation.x = this.spin; if (i < 2 && (this.wheels.length === 4 || i === 0)) w.rotation.y = this.steer * 0.45; if (d && d.wheel[i] === 1) w.rotation.z = 0.12 * Math.sin(this.spin); });
      if (d) { this.chassis.rotation.set(this.bodyPitch + d.tiltP, 0, this.bodyRoll + d.tiltR); this.chassis.position.y = -d.sag;
        if (d.roll) { const hc = 0.75; dq.setFromAxisAngle(w3.set(0, 0, 1), d.roll); g.quaternion.multiply(dq); g.position.y += hc - hc * Math.cos(d.roll) + Math.abs(Math.sin(d.roll)) * 0.25; } }
      else this.chassis.rotation.set(this.bodyPitch, 0, this.bodyRoll);
      if (this.crankN) { this.crankN.rotation.x = this.crank; this.standN.rotation.x = this.driver ? 1.2 : 0; }   // pedals turn, kick stand folds up while ridden
    }
    for (let i = 0; i < 2; i++) { const d = this.doors[i]; if (d && !d.userData.off) d.rotation.y = (i === 0 ? -1 : 1) * this.doorA[i]; }
    if (this.rotorMain) this.rotorMain.rotation.y += this.rotor * 0.9;
    if (this.rotorTail) this.rotorTail.rotation.x += this.rotor * 1.3;
    if (this.prop) this.prop.rotation.z += this.throttle * 1.1 + (this.driver ? 0.25 : 0);
  }

  hitStatic(off, r, dt) {
    const p = this.pos, v = this.vel, sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    probe.x = p.x + sy * off; probe.z = p.z + cy * off; const ox = probe.x, oz = probe.z;
    let h = resolveStatic(probe, r, p.y, true);
    if (lastBreak) {
      const sp = Math.hypot(v.x, v.z), c = lastBreak, pm = propMass(c);
      if (sp * this.spec.mass > 5.5 * (pm > 1.2 ? pm * 0.8 : 1) && breakProp(c, v.x, v.z, sp * this.spec.mass) !== false) { const k = Math.min(0.5, pm * 0.07 / this.spec.mass); v.x *= 1 - k; v.z *= 1 - k; this.damage(1 + sp * pm * 0.2); if (pm > 0.4 && sp > 6) this.dent(c.x, c.z, v.x / sp, v.z / sp, clamp(sp * pm * 0.012, 0.04, 0.4)); }
      else h = resolveStatic(probe, r, p.y, false);
    }
    if (!h) return 0;
    p.x += probe.x - ox; p.z += probe.z - oz;
    const vn = v.x * h.nx + v.z * h.nz; if (vn >= 0) return 0;
    if (off >= 0 && this.driver) crashOut(this, v.x, v.z, -vn, -(sy * h.nx + cy * h.nz), this.byPlayer && G.now - this.lastHitT < 4);   // over the handlebars / through the windscreen
    v.x -= h.nx * vn * 1.2; v.z -= h.nz * vn * 1.2; v.x *= 0.985; v.z *= 0.985;
    const imp = -vn;
    if (off !== 0) this.yaw += clamp(cy * h.nx - sy * h.nz, -1, 1) * Math.min(imp, 12) * 0.035 * Math.sign(off);
    if (imp > 4) {
      this.damage((imp - 5) * 1.5, false); vR.set(ox - h.nx * r, p.y + 0.7, oz - h.nz * r); fx.sparks(vR, 8);
      this.dent(vR.x, vR.z, h.nx, h.nz, clamp((imp - 4) * 0.032, 0.04, 0.95) * (this.kind === 'car' ? 1 : 0.6));
      sfx.crash(imp / 20, G.camera.position.distanceTo(p));
      if (G.onVehicleImpact) G.onVehicleImpact(this, imp, vR.x, p.y + (isAir(this.kind) ? 1.5 : 0.8), vR.z, h.nx, h.nz, h.c);
      if (this.kind === 'car' && imp > 15 && this.onGround && Math.abs(cy * h.nx - sy * h.nz) > 0.75) startRoll(this, Math.sign(cy * h.nx - sy * h.nz));
      if (this.kind === 'boat' || this.kind === 'cycle') splinter(this, vR, imp);
    }
    return imp;
  }

  updateGround(dt) {
    const s = this.spec, inp = this.input, p = this.pos, v = this.vel, parked = !this.driver;
    const surf = surfaceAt(p.x, p.z), paved = surf === 1 || surf === 3;
    const offK = paved || this.type === 'motorcycle' ? 1 : surf === 2 ? lerp(0.85, 1, s.off) : lerp(0.48, 0.97, s.off), gripK = paved ? 1 : surf === 2 ? 0.82 : lerp(0.55, 0.9, s.off);   // (motorcycles keep their speed on grass, sand and dirt)
    this.steer += clamp(inp.s - this.steer, -dt * 5, dt * 5);
    let sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), vf = v.x * sy + v.z * cy;
    if (this.onGround) {
      const turn = this.steer * clamp(vf / 5, -1, 1) * 2.4 / (1 + Math.abs(vf) / (this.kind === 'car' ? 21 : 26)) * (inp.hb ? 1.5 : 1);
      this.yaw += turn * dt; sy = Math.sin(this.yaw); cy = Math.cos(this.yaw);
      vf = v.x * sy + v.z * cy; let vr = v.x * cy - v.z * sy;
      const dm = this.dmg, maxV = s.max * offK * (dm ? dm.maxK : 1), aK = dm ? dm.accK : 1;
      if (dm && dm.pull) this.yaw += dm.pull * clamp(vf / 12, -1, 1) * dt;
      if (parked || (dm && dm.rollW)) { vf -= vf * Math.min(1, dt * 2.5); vr -= vr * Math.min(1, dt * 6); }
      else {
        if (inp.t > 0) vf += vf < -0.5 ? 24 * dt : s.acc * aK * inp.t * offK * (this.npc && this.crankN ? 0.55 : 1) * Math.max(0, 1 - vf / maxV) * dt;   // (town cyclists take it easy)
        else if (inp.t < 0) vf += vf > 0.5 ? (s.brake || 28) * inp.t * dt : s.acc * 0.6 * inp.t * Math.max(0, 1 + vf / (maxV * (s.rev || 0.3))) * dt;
        vf -= vf * (0.1 + (1 - offK) * 0.8 + (inp.t === 0 ? (s.brake ? 0.06 : 0.3) : 0)) * dt;   // a bicycle freewheels
        if (inp.hb) vf -= Math.sign(vf) * Math.min(Math.abs(vf), (s.brake || 9) * dt);
        vr -= vr * Math.min(1, s.grip * gripK * (inp.hb && !s.brake ? 0.2 : 1) * (this.npc || !G.weather ? 1 : G.weather.grip) * dt);   // (a wet / snowy road: a little less grip, js/weather.js)
      }
      v.x = sy * vf + cy * vr; v.z = cy * vf - sy * vr;
      if (!parked) { v.x += this.up.x * 11 * dt; v.z += this.up.z * 11 * dt; }
      this.spin += vf * dt / this.wheelR;
      if (this.crankN && !parked && inp.t > 0) this.crank += Math.max(vf, 1.5) * dt / this.wheelR / 2.2;   // pedalling (it freewheels when you stop)
      if (this.kind !== 'bike' && this.kind !== 'cycle') {
        const acc = clamp((vf - this.prevVf) / Math.max(dt, 0.001), -40, 40), kb = Math.min(1, dt * 7);
        this.bodyPitch += (clamp(-acc * 0.0045, -0.07, 0.06) - this.bodyPitch) * kb; this.bodyRoll += (clamp(turn * vf * 0.0045, -0.08, 0.08) - this.bodyRoll) * kb;
      }
      this.prevVf = vf;
      if (this.kind === 'bike' || this.kind === 'cycle') this.lean = lerp(this.lean, parked && this.crankN && Math.abs(vf) < 1.5 ? -0.17 : clamp(-this.steer * vf * 0.03, -0.6, 0.6), Math.min(1, dt * 6));
      // tyre dust / smoke
      if (this.driver && Math.abs(vf) > 6 && (!paved || Math.abs(vr) > 5) && Math.random() < dt * 20) paved ? fx.dust(p.x - sy * this.len * 0.4, p.y, p.z - cy * this.len * 0.4, 0.75, 0.75, 0.75) : fx.dust(p.x - sy * this.len * 0.4, p.y, p.z - cy * this.len * 0.4);
    }
    p.x += v.x * dt; p.z += v.z * dt;
    if (this.kind === 'car') { this.hitStatic(this.len * 0.3, 1.0, dt); this.hitStatic(-this.len * 0.3, 1.0, dt); } else this.hitStatic(0, 0.6, dt);
    // Ground contact. On the ground the vertical speed is the slope of the road over a wheelbase-like stretch (longer at speed), not
    // the height change of one step: that turned every few centimetres of unevenness into a hop. A drop ahead far below that line is
    // a ramp lip or a ledge: the slope we came up is kept, so jumps still fly. The suspension holds a planted car down a little
    // harder than gravity (STICK), so crests let go only when speed and curvature really call for it.
    const gy = groundY(p.x, p.z), hs = Math.hypot(v.x, v.z), was = this.planted;
    v.y -= (was ? 22 + STICK : 22) * dt; p.y += v.y * dt;
    if (p.y <= gy + 0.02) {
      if (!this.onGround && v.y < -13) { this.damage((-v.y - 13) * 5); sfx.crash(0.6, G.camera.position.distanceTo(p)); }
      let gv = 0;
      if (hs > 0.3) {
        const a = clamp(hs * 0.05, 1.2, 4), ux = v.x / hs * a, uz = v.z / hs * a, sb = (gy - groundY(p.x - ux, p.z - uz)) / a, sf = (groundY(p.x + ux, p.z + uz) - gy) / a;
        gv = (sb - sf > 0.3 / a ? sb : (sb + sf) / 2) * hs;
      }
      p.y = gy; v.y = clamp(gv, -40, 13); this.onGround = this.planted = true;
    } else { this.planted = false; this.onGround = p.y - gy < 0.3; }
    if (this.onGround) {
      const a = 1.2, hf = groundY(p.x + sy * a, p.z + cy * a), hb = groundY(p.x - sy * a, p.z - cy * a), hl = groundY(p.x + cy * a, p.z - sy * a), hr = groundY(p.x - cy * a, p.z + sy * a);
      const dF = (hf - hb) / (2 * a), dR = (hl - hr) / (2 * a);
      vN.set(-sy * dF - cy * dR, 1, -cy * dF + sy * dR).normalize(); this.up.lerp(vN, Math.min(1, dt * 9)).normalize();
    } else this.up.lerp(vN.set(0, 1, 0), Math.min(1, dt * 0.8)).normalize();
    if (groundY(p.x, p.z) < -1.7) this.sink();
    // wheels follow the ground a little (suspension travel)
    if (this.wheels.length === 4 && this.onGround && (this.driver || v.lengthSq() > 0.05)) {
      const up = this.up;
      for (const w of this.wheels) {
        if (w.userData.off) continue; const lx = w.position.x, lz = w.position.z, wx = p.x + cy * lx + sy * lz, wz = p.z - sy * lx + cy * lz;
        const plane = p.y - (up.x * (wx - p.x) + up.z * (wz - p.z)) / up.y;
        w.position.y += (w.userData.y0 + clamp(groundY(wx, wz) - plane, -0.1, 0.14) - w.position.y) * Math.min(1, dt * 14);
      }
    }
    if (parked && this.onGround && v.lengthSq() < 0.01 && (!this.crankN || this.lean < -0.16) && this.fuse < 0 && this.hp >= s.hp * 0.45 && this.doorA[0] === this.doorT[0] && this.doorA[1] === this.doorT[1]) { v.set(0, 0, 0); this.bodyPitch = this.bodyRoll = 0; this.asleep = true; }
  }

  // Boats float at the sea surface (y = 0): they bob and roll, lift the bow with speed, steer only while moving and drift to a
  // stop on water drag. Shallow water grounds them (sharp slow-down, damage at speed); a quay, jetty or the shore stops them dead.
  updateBoat(dt) {
    const s = this.spec, inp = this.input, p = this.pos, v = this.vel, on = !!this.driver, base = -s.draft, t = G.now + this.bobP;
    this.steer += clamp((on ? inp.s : 0) - this.steer, -dt * 3, dt * 3);
    const gy = groundY(p.x, p.z), wet = gy < base - 0.12, air = p.y > base + 0.7;   // keel clear of the bottom / jumping off a wave
    let sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), vf = v.x * sy + v.z * cy, vr = v.x * cy - v.z * sy;
    const mv = Math.abs(vf) < 1.2 && on && inp.t ? inp.t * 1.2 : vf;   // (the propeller wash still swings the stern when you are pinned against a jetty)
    const turn = air ? 0 : this.steer * clamp(mv / 4, -1, 1) * s.turn * (wet ? 1 : 0.3) / (1 + Math.abs(vf) / 45);
    this.yaw += turn * dt; sy = Math.sin(this.yaw); cy = Math.cos(this.yaw); vf = v.x * sy + v.z * cy; vr = v.x * cy - v.z * sy;
    if (!air) {
      const mx = s.max * 1.15, k = wet ? 1 : 0.35;   // aground the propeller barely bites: back off with S
      if (on && inp.t > 0) vf += s.acc * inp.t * k * Math.max(0, 1 - vf / mx) * dt;
      else if (on && inp.t < 0) vf += (vf > 0.5 ? s.acc * 1.3 : s.acc * 0.5 * Math.max(0, 1 + vf / (s.max * 0.25))) * inp.t * k * dt;
      vf -= vf * (0.04 + (on && inp.t ? 0 : 0.3)) * dt; vr -= vr * Math.min(1, s.grip * dt);
      if (!wet) { const kb = Math.min(1, dt * 3.5); vf -= vf * kb; vr -= vr * kb; if (Math.abs(vf) > 5) this.damage((Math.abs(vf) - 5) * 4 * dt); }
    }
    v.x = sy * vf + cy * vr; v.z = cy * vf - sy * vr;
    const ox = p.x, oz = p.z; p.x += v.x * dt; p.z += v.z * dt;
    // keep the hull in the water: probe the bow (or stern) and the side it slides towards; dry land there undoes the move
    const dir = vf >= 0 ? 1 : -1, L = this.len * 0.46, bx = p.x + sy * L * dir, bz = p.z + cy * L * dir;
    if (groundY(bx, bz) > -0.05 || groundY(p.x, p.z) > base + 0.3) {
      const imp = Math.abs(vf), vx0 = v.x, vz0 = v.z; p.x = ox; p.z = oz; vf *= -0.15; v.x = sy * vf + cy * vr; v.z = cy * vf - sy * vr;
      if (imp > 3) {
        this.damage((imp - 3) * 3.5); fx.dust(bx, 0, bz, 0.9, 0.93, 0.95); sfx.crash(imp / 20, G.camera.position.distanceTo(p));
        this.dent(bx, bz, -sy * dir, -cy * dir, clamp((imp - 3) * 0.03, 0.05, 0.3));
        if (this.driver) crashOut(this, vx0, vz0, imp, 1, this.byPlayer && G.now - this.lastHitT < 4);
      }
    } else if (Math.abs(vr) > 0.2) {
      const sd = Math.sign(vr) * (this.hb + 0.15);
      if (groundY(p.x + cy * sd, p.z - sy * sd) > -0.05) { p.x = ox; p.z = oz; vr *= -0.2; v.x = sy * vf + cy * vr; v.z = cy * vf - sy * vr; }
    }
    this.hitStatic(this.len * 0.3, this.hb, dt); this.hitStatic(-this.len * 0.3, this.hb, dt);   // ships, piles, crane legs
    // float: a gentle swell, a little higher when planing; resting on the bottom in the shallows
    const sp = Math.hypot(v.x, v.z), calm = 1 - Math.min(1, sp / 10), pl = clamp(vf / s.max, 0, 1);
    const fy = Math.max(base + Math.sin(t * 1.3) * 0.05 * (0.4 + calm) + 0.1 * pl, gy + 0.02);
    if (p.y > fy + 0.15 || v.y > 0) { v.y -= 20 * dt; p.y += v.y * dt; if (p.y <= fy) { if (v.y < -4) for (let i = 0; i < 10; i++) fx.spawn(p.x, 0.1, p.z, (Math.random() - 0.5) * 6, 2 + Math.random() * 3, (Math.random() - 0.5) * 6, 0.8, 0.5, 1, 0.92, 0.95, 0.97, 0.7, 9); p.y = fy; v.y = 0; } }
    else { p.y += (fy - p.y) * Math.min(1, dt * 5); v.y = 0; }
    this.onGround = !air;
    // the hull: bow up with speed (most of it while climbing onto the plane), squat on the throttle, bank into turns, roll on the swell
    const acc = clamp((vf - this.prevVf) / Math.max(dt, 0.001), -10, 10); this.prevVf = vf;
    const pitchT = (vf > 0.5 ? -(0.02 + 0.1 * Math.sin(Math.min(1, pl * 1.7) * Math.PI / 2) - 0.045 * pl) : 0) - acc * 0.006 + Math.sin(t * 1.1) * 0.02 * calm;
    const rollT = clamp(-turn * Math.min(Math.abs(vf), 20) * (s.ride ? 0.035 : 0.018), -0.35, 0.35) + Math.sin(t * 0.9 + 1) * 0.04 * calm, kb = Math.min(1, dt * 3);
    this.bodyPitch += (pitchT - this.bodyPitch) * kb; this.bodyRoll += (rollT - this.bodyRoll) * kb;
    // wake: foam spreading from the stern in a V, spray off the bow at speed (only where you can see it)
    if (this.inScene && wet && !air && (sp > 1.2 || (on && inp.t)) && p.distanceTo(G.camera.position) < 160) {
      this.fxW += dt * (8 + sp * 3); const L2 = this.len * 0.5;
      while (this.fxW > 1) {   // (small flecks: the water surface hides the lower half of each)
        this.fxW -= 1; const sd = Math.random() < 0.5 ? 1 : -1, w = this.hb * (0.2 + Math.random() * 0.7) * sd, o = 0.5 + sp * 0.06, b = Math.random() * 0.8;
        fx.spawn(p.x - sy * (L2 + b) + cy * w, 0.05, p.z - cy * (L2 + b) - sy * w, -sy * sp * 0.1 + cy * sd * o, 0, -cy * sp * 0.1 - sy * sd * o, 1.4 + Math.random() * 1.2, 0.28 + sp * 0.012, 0.55, 0.94, 0.97, 0.99, 0.5);
      }
      if (sp > 7 && Math.random() < dt * sp * 0.9) { const sd = Math.random() < 0.5 ? 1 : -1, bz = L2 * 0.45, w = this.hb * 0.9 * sd; fx.spawn(p.x + sy * bz + cy * w, 0.25, p.z + cy * bz - sy * w, sy * sp * 0.25 + cy * sd * 3, 2 + Math.random() * 2, cy * sp * 0.25 - sy * sd * 3, 0.6, 0.3, 0.9, 0.95, 0.97, 1, 0.7, 9); }
    }
  }

  updateHeli(dt) {
    const inp = this.input, p = this.pos, v = this.vel, on = !!this.driver;
    this.rotor += ((on ? 1 : 0) - this.rotor) * Math.min(1, dt * (on ? 0.9 : 0.35));
    const gy = supportY(p.x, p.z, p.y), air = p.y > gy + 0.15, fly = this.rotor > 0.7 && on && !this.rotorLost;
    if (fly) this.yaw += inp.s * 1.5 * dt * (air ? 1 : 0.3) * (this.tailLost ? 0.3 : 1);
    if (this.tailLost && air) this.yaw += 2.6 * this.rotor * dt;   // no tail rotor: the torque spins it
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw); let vf = v.x * sy + v.z * cy, vr = v.x * cy - v.z * sy;
    if (fly && air) { vf += (inp.t * 50 - vf) * Math.min(1, dt * 0.8); vr += (-inp.strafe * 20 - vr) * Math.min(1, dt * 1.2); }
    else if (!air) { vf -= vf * Math.min(1, dt * 4); vr -= vr * Math.min(1, dt * 4); }
    else { vf -= vf * dt * 0.2; vr -= vr * dt * 0.2; }
    if (fly) v.y += (inp.up * 14 - v.y) * Math.min(1, dt * 1.7); else v.y -= 16 * dt * (1 - this.rotor * 0.5);
    v.x = sy * vf + cy * vr; v.z = cy * vf - sy * vr;
    p.addScaledVector(v, dt); if (p.y > 900) { p.y = 900; v.y = Math.min(v.y, 0); }
    const imp = this.hitStatic(0, 2.4, dt); if (imp > 4) { this.damage(imp * 5); heliStrike(this, imp); }
    const g2 = supportY(p.x, p.z, p.y - v.y * dt + 0.1);
    if (p.y <= g2) {
      const hs = Math.hypot(v.x, v.z);
      if (v.y < -8 || hs > 16) { this.damage((Math.max(0, -v.y - 8) + Math.max(0, hs - 16)) * 14 + 10); heliStrike(this, Math.max(-v.y, hs) - 2); }
      p.y = g2; v.y = 0; this.onGround = true;
      if (groundY(p.x, p.z) < -1.2) this.sink();
    } else this.onGround = false;
    const k = Math.min(1, dt * 4);
    this.pitch = lerp(this.pitch, air ? -vf / 50 * 0.34 : 0, k); this.roll = lerp(this.roll, air ? -vr / 20 * 0.3 - inp.s * 0.12 : 0, k);
    if (!on && !air && this.rotor < 0.02 && v.lengthSq() < 0.01) { this.rotor = 0; this.asleep = true; }
  }

  // Aeroplanes fly on real forces: lift from speed and angle of attack, drag, thrust and gravity. Nothing levels the
  // wings or holds the nose for you: bank and it stays banked, pull too hard and the wing stalls or the airframe
  // overloads, and a touchdown that is too hard, too banked or nose first ends the flight.
  updatePlane(dt) {
    const n = dt > 0.021 ? 2 : 1; for (let i = 0; i < n && !this.destroyed; i++) this.stepPlane(dt / n);
  }
  stepPlane(dt) {
    const inp = this.input, p = this.pos, v = this.vel, on = !!this.driver, A = this.spec.fl, q = this.q, ground = this.onGround;
    this.throttle = clamp(this.throttle + (on ? inp.t * 0.6 : -0.4) * dt, 0, 1);
    // the controls move at a finite rate: a tap is a small input, holding a key gives full deflection
    const ctl = (c, t) => { const r = dt * (t ? A.stick : A.stick * 1.6); return c + clamp(t - c, -r, r); };
    this.cE = ctl(this.cE, on ? inp.pitch : 0); this.cA = ctl(this.cA, on ? inp.s : 0); this.cR = ctl(this.cR, on ? inp.strafe : 0);
    if (ground) q.setFromEuler(eul.set(-this.pitch, this.yaw, 0, 'YXZ'));   // on its wheels: wings level
    vF.set(0, 0, 1).applyQuaternion(q); vN.set(0, 1, 0).applyQuaternion(q); vR.set(1, 0, 0).applyQuaternion(q);   // forward, up, left
    const V = v.length(), vf = v.dot(vF), vu = v.dot(vN), vl = v.dot(vR);
    const alpha = V > 3 ? Math.atan2(-vu, vf) : 0, beta = V > 3 ? clamp(Math.atan2(vl, Math.abs(vf) + 0.01), -0.7, 0.7) : 0;
    const k = A.kL * V * V, cl = liftCoef(alpha), sa = Math.sin(alpha), stalled = V > 3 ? clamp((Math.abs(alpha) - STALL) * 6, 0, 1) : 0;
    const agl = p.y - groundY(p.x, p.z); this.gearOut = ground || agl < 30;
    const aL = k * cl, aD = k * (A.cd * (this.gearOut ? 1.5 : 1) + 0.07 * cl * cl + 1.6 * sa * sa), qd = clamp(V * V / (A.vc * A.vc), 0, 1.5);
    acc.copy(vF).multiplyScalar(this.throttle * A.thrust * clamp(1.7 - p.y / 1400, 0, 1)); acc.y -= 9.8;
    if (V > 0.5) {
      vd.copy(v).multiplyScalar(1 / V); lf.crossVectors(vd, vR); const ll = lf.length();
      if (ll > 1e-4) acc.addScaledVector(lf, aL / ll);
      acc.addScaledVector(vd, -aD); acc.addScaledVector(vR, -k * 3 * beta);
    }
    const da = clamp(alpha - A.trim, -0.8, 0.8);
    if (ground) {
      // tyres: rolling resistance, brakes (S with the throttle closed), no sideways sliding, nose-wheel steering
      const brake = !on ? 5 : inp.t < 0 && this.throttle <= 0.02 ? 9 : 0.3, rough = surfaceAt(p.x, p.z) === 1 ? 0 : 1.6, hs = Math.hypot(v.x, v.z);
      if (hs > 0.01) { const dec = Math.min(hs, (brake + rough) * dt); v.x -= v.x / hs * dec; v.z -= v.z / hs * dec; }
      const sk = Math.min(1, dt * 8), vs = v.x * vR.x + v.z * vR.z; v.x -= vR.x * vs * sk; v.z -= vR.z * vs * sk;
      this.yaw += clamp(this.cA + this.cR, -1, 1) * clamp(hs / 5, 0, 1) * 0.75 / (1 + hs / 28) * dt;
      this.wp += ((this.cE * A.pitch - da * A.stab) * qd - this.wp * A.dp - 1.3) * dt; this.pitch += this.wp * dt;
      if (this.pitch <= 0) { this.pitch = 0; this.wp = Math.max(0, this.wp); } else if (this.pitch > 0.26) { this.pitch = 0.26; this.wp = Math.min(0, this.wp); }
      this.roll = 0; this.wr = this.wy = 0; this.spinD = 0;
    } else {
      if (stalled > 0) { if (!this.spinD) this.spinD = (this.roll || Math.random() - 0.5) > 0 ? 1 : -1; } else this.spinD = 0;   // a stalled wing drops to one side
      this.wp += ((this.cE * A.pitch - da * A.stab) * qd - this.wp * A.dp * (0.35 + qd)) * dt;
      if (this.tipLost) this.wr += this.tipLost * 0.9 * qd * dt;   // one wing tip gone: it wants to roll
      this.wr += (this.cA * A.roll * qd * (1 - 0.6 * stalled) - this.wr * A.dr * (0.3 + qd) - beta * A.wv * 0.5 * qd - this.spinD * 1.7 * stalled) * dt;   // (a little dihedral: a slip rolls the wings back, it does not level them for you)
      this.wy += (this.cR * A.yaw * qd + beta * A.wv * qd - this.wy * A.dy * (0.3 + qd)) * dt;
      w3.set(-this.wp, this.wy, -this.wr); const wl = w3.length();   // rotate about the aircraft's own axes: X left, Y up, Z forward
      if (wl > 1e-6) { dq.setFromAxisAngle(w3.multiplyScalar(1 / wl), wl * dt); q.multiply(dq).normalize(); }
      vF.set(0, 0, 1).applyQuaternion(q); vN.set(0, 1, 0).applyQuaternion(q); vR.set(1, 0, 0).applyQuaternion(q);
      let roll = Math.atan2(vR.y, vN.y);
      // With the stick centred the bank stays where you left it (a turn would otherwise slowly wind itself tighter). It is never levelled for you.
      if (Math.abs(this.cA) < 0.05 && !stalled && Math.abs(vF.y) < 0.9) {
        let d = roll - this.roll; if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
        if (Math.abs(d) < 0.2) { dq.setFromAxisAngle(w3.set(0, 0, 1), -d * 0.9); q.multiply(dq).normalize(); vN.set(0, 1, 0).applyQuaternion(q); vR.set(1, 0, 0).applyQuaternion(q); roll = Math.atan2(vR.y, vN.y); }
      }
      this.yaw = Math.atan2(vF.x, vF.z); this.pitch = Math.asin(clamp(vF.y, -1, 1)); this.roll = roll;
    }
    v.addScaledVector(acc, dt); p.addScaledVector(v, dt);
    if (p.y > 2200) { p.y = 2200; if (v.y > 0) v.y = 0; }
    // the airframe has limits
    const g = aL / 9.8; this.gLoad = g; this.warn = '';
    if (this.gearLost && ground && V > 3 && Math.random() < dt * 20) fx.sparks(p, 4);   // on its belly
    if (!ground) {
      if (Math.abs(g) > A.gmax) { this.damage(((Math.abs(g) - A.gmax) * 60 + 4) * dt); this.warn = 'ÖVERBELASTNING – planet håller inte!'; }
      else if (V > A.vne) { this.damage((V - A.vne) * 3 * dt); this.warn = 'FÖR HÖG FART'; }
      else if (stalled > 0.2 && agl > 3) this.warn = 'STALL – nos ner och ge gas';
      else if (Math.abs(g) > A.gmax * 0.8) this.warn = 'Hög belastning';
    }
    if (this.hitStatic(ground ? this.len * 0.3 : 0, ground ? 1.5 : this.spec.hr || 2.5, dt) > (ground ? 9 : 3)) { this.explode(); return; }
    const gy = groundY(p.x, p.z);
    if (p.y <= gy + 0.02) {
      if (gy < -1.2) { this.sink(); return; }
      if (!ground) {   // touchdown: this is where bad flying is punished
        const sink = -v.y, bank = Math.abs(this.roll), side = Math.abs(v.dot(vR));
        if (sink > A.sink || bank > 0.42 || this.pitch < -0.2 || this.pitch > 0.5 || side > 15 || vN.y < 0.3) { this.explode(); return; }
        if (sink > A.sink * 0.55) { this.damage((sink - A.sink * 0.55) * 45); hardLanding(this, sink, bank); } else if (bank > 0.24) hardLanding(this, 0, bank);
        if (bank > 0.2 || side > 8) this.damage(35);   // a wingtip or the tyres scraping
        sfx.crash(clamp(sink / 12, 0.15, 0.6), G.camera.position.distanceTo(p)); this.wp = this.wr = this.wy = 0; this.pitch = clamp(this.pitch, 0, 0.26);
      }
      p.y = gy; if (v.y < 0) v.y = 0; this.onGround = true;
    } else if (p.y > gy + 0.3) this.onGround = false;
    if (!on && this.onGround && V < 0.05 && this.throttle <= 0) { v.set(0, 0, 0); this.asleep = true; }
    this.fs = V;
  }
}

// keep the player's vehicle and nearby ones simulated; everything else sleeps out of the scene
export function updateVehicles(dt) {
  const pp = G.player.pos, list = G.vehicles, R = G.Q.active;
  carLights.k = clamp((G.night || 0) * 2.5, 0, 1);   // headlights come on at dusk and go off at dawn
  for (let i = list.length - 1; i >= 0; i--) {
    const v = list[i], d = Math.hypot(v.pos.x - pp.x, v.pos.z - pp.z), far = isAir(v.kind) ? Math.max(R, 900) : v.asleep && !v.driver ? R * 0.7 : R;
    const active = d < far || v.driver === 'player' || v.keep;   // (keep: a police unit on its way from the station, js/police.js)
    v.setScene(active); v.active = active;
    if (v.destroyed && v.wreckT <= 0) { v.setScene(false); v.freeDents(); list.splice(i, 1); if (v.home || v.npcHome) respawnQ.push({ ...(v.home || v.npcHome), t: G.now + 30 }); continue; }
    if (v.npc && !active) { v.setScene(false); v.freeDents(); list.splice(i, 1); if (G.onVehicleRemoved) G.onVehicleRemoved(v); if (v.npcHome) respawnQ.push({ ...v.npcHome, t: G.now + 30 }); continue; }   // (npcHome: a parked car an NPC car thief took, js/npcact.js)
    if (active && (v.driver || v.litOn) && !isAir(v.kind) && v.kind !== 'boat') vehLights(v, !!v.driver);   // lamps on while somebody drives it at night
    if (active && !v.asleep) { const n = v.kind === 'car' ? Math.min(4, Math.ceil(v.speed * dt / 1.6)) : 1; if (n > 1) for (let k = 0; k < n && !v.destroyed; k++) v.update(dt / n); else v.update(dt); }   // a very fast car moves in steps of at most 1.6 m so it cannot pass through a wall
  }
  // vehicle vs vehicle
  for (let i = 0; i < list.length; i++) {
    const a = list[i]; if (!a.active) continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j]; if (!b.active || (a.asleep && b.asleep)) continue;
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, R2 = (a.spec.r + b.spec.r) * 0.78, d2 = dx * dx + dz * dz;
      if (d2 >= R2 * R2 || Math.abs(a.pos.y - b.pos.y) > 2.6) continue;
      const d = Math.sqrt(d2) || 0.01, nx = dx / d, nz = dz / d, pen = R2 - d, ma = a.spec.mass, mb = b.spec.mass, t = ma + mb;
      a.pos.x -= nx * pen * mb / t; a.pos.z -= nz * pen * mb / t; b.pos.x += nx * pen * ma / t; b.pos.z += nz * pen * ma / t;
      const vn = (b.vel.x - a.vel.x) * nx + (b.vel.z - a.vel.z) * nz;
      a.asleep = b.asleep = false;
      if (vn < 0) {
        const avx = a.vel.x, avz = a.vel.z, bvx = b.vel.x, bvz = b.vel.z, byP0 = a.driver === 'player' || b.driver === 'player';
        const jm = -(1.3) * vn / (1 / ma + 1 / mb);
        a.vel.x -= nx * jm / ma; a.vel.z -= nz * jm / ma; b.vel.x += nx * jm / mb; b.vel.z += nz * jm / mb;
        if (a.kind === 'plane') a.fs = a.speed; if (b.kind === 'plane') b.fs = b.speed;
        const imp = -vn;
        if (imp > 5) {
          const byP = a.driver === 'player' || b.driver === 'player';
          a.damage((imp - 5) * 1.6 * mb / t * 2, byP && a.driver !== 'player'); b.damage((imp - 5) * 1.6 * ma / t * 2, byP && b.driver !== 'player');
          a.dent(a.pos.x + nx * 9, a.pos.z + nz * 9, -nx, -nz, clamp((imp - 4) * 0.055 * mb / t, 0.04, 0.95)); b.dent(b.pos.x - nx * 9, b.pos.z - nz * 9, nx, nz, clamp((imp - 4) * 0.055 * ma / t, 0.04, 0.95));
          if (imp * mb / t > 9) { const sa = Math.cos(a.yaw) * nx - Math.sin(a.yaw) * nz; if (Math.abs(sa) > 0.8 && a.onGround) startRoll(a, -Math.sign(sa)); }
          if (imp * ma / t > 9) { const sb = Math.cos(b.yaw) * nx - Math.sin(b.yaw) * nz; if (Math.abs(sb) > 0.8 && b.onGround) startRoll(b, Math.sign(sb)); }
          vR.set(a.pos.x + nx * a.spec.r * 0.8, a.pos.y + 0.8, a.pos.z + nz * a.spec.r * 0.8); fx.sparks(vR, 10); sfx.crash(imp / 18, G.camera.position.distanceTo(a.pos));
          if (byP && G.onPlayerRam) G.onPlayerRam(a.driver === 'player' ? b : a, imp);
        }
        if (imp > 8 || a.kind === 'cycle' || b.kind === 'cycle') {   // the hit each one takes depends on the other's mass (equal masses: the closing speed); a cyclist goes flying from much less
          crashOut(a, avx, avz, imp * 2 * mb / t, Math.sin(a.yaw) * nx + Math.cos(a.yaw) * nz, byP0 && a.driver !== 'player');
          crashOut(b, bvx, bvz, imp * 2 * ma / t, -(Math.sin(b.yaw) * nx + Math.cos(b.yaw) * nz), byP0 && b.driver !== 'player');
        }
      }
    }
  }
  for (let i = respawnQ.length - 1; i >= 0; i--) {
    const r = respawnQ[i];
    if (G.now > r.t && Math.hypot(r.x - pp.x, r.z - pp.z) > 320) { if (r.chance && Math.random() > r.chance) { r.t = G.now + 120; continue; } respawnQ.splice(i, 1); spawnParked(r); }   // (chance: not every time, e.g. the armed helicopter on a police roof)
  }
}
const respawnQ = [];
export const respawnLater = (home, t = 120) => respawnQ.push({ ...home, t: G.now + t });   // try again later (with home.chance)
// take a vehicle out of the world (sold); a parked one comes back at its spot later
export function removeVehicle(v) {
  const i = G.vehicles.indexOf(v); if (i < 0) return; v.setScene(false); v.freeDents(); G.vehicles.splice(i, 1); v.active = false;
  if (G.onVehicleRemoved) G.onVehicleRemoved(v); if (v.home || v.npcHome) respawnQ.push({ ...(v.home || v.npcHome), t: G.now + 60 });
}
// the armed helicopter's extras on the body (helicopter model: body ±0.99 m wide, nose at z 4.5, skids at y 0): stub wings, two rocket
// pods and a chin cannon under the nose, in dark gunmetal; a hazard stripe on each wing tip
let armM = null;
function armHeli(v) {
  if (!armM) armM = { metal: new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.55, metalness: 0.5 }), dark: new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.8 }), olive: new THREE.MeshStandardMaterial({ color: 0x4a5340, roughness: 0.7 }), stripe: new THREE.MeshStandardMaterial({ color: 0xe0a81c, roughness: 0.6 }) };
  const host = v.group.getObjectByName('chassis') || v.group, g = new THREE.Group(); g.name = 'arms';
  const add = (geo, m, x, y, z, rx = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = true; g.add(o); return o; };
  add(new THREE.BoxGeometry(5.0, 0.1, 0.85), armM.olive, 0, 1.15, 0.55);   // the stub wing through the cabin
  for (const sd of [-1, 1]) {
    add(new THREE.BoxGeometry(0.34, 0.11, 0.86), armM.stripe, sd * 2.34, 1.15, 0.55);
    add(new THREE.CylinderGeometry(0.26, 0.26, 1.75, 12).rotateX(Math.PI / 2), armM.metal, sd * 1.95, 0.83, 0.65);   // rocket pod
    add(new THREE.CircleGeometry(0.22, 12), armM.dark, sd * 1.95, 0.83, 1.53);   // its open front
    add(new THREE.ConeGeometry(0.26, 0.35, 12).rotateX(-Math.PI / 2), armM.metal, sd * 1.95, 0.83, -0.4);   // tail cone
    add(new THREE.BoxGeometry(0.07, 0.25, 0.5), armM.metal, sd * 1.95, 1.02, 0.65);   // pylon
    add(new THREE.CylinderGeometry(0.075, 0.075, 1.5, 8).rotateX(Math.PI / 2), armM.metal, sd * 1.3, 0.95, 0.8);   // a missile on its rail
    add(new THREE.ConeGeometry(0.075, 0.25, 8).rotateX(Math.PI / 2), armM.stripe, sd * 1.3, 0.95, 1.67);
  }
  add(new THREE.SphereGeometry(0.3, 12, 8), armM.metal, 0, 0.5, 3.7);   // chin turret
  add(new THREE.CylinderGeometry(0.06, 0.08, 1.3, 8).rotateX(Math.PI / 2), armM.dark, 0, 0.45, 4.35);   // barrel
  host.add(g);
}
export function spawnParked(s) {
  const v = new Vehicle(s.type, s.x, s.z, s.yaw, s.type === 'heli' && s.police ? 0x14151a : undefined);
  if (s.roof) { v.pos.y = supportY(s.x, s.z, 1e4); v.place(); }
  v.home = { type: s.type, x: s.x, z: s.z, yaw: s.yaw, police: s.police, roof: s.roof, chance: s.chance, cop: s.cop }; if (s.cop) { v.cop = true; v.station = true; } G.vehicles.push(v); return v;
}
