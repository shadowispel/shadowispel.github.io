import { THREE, clamp, smoothstep } from './util.js';
import { G } from './state.js';
import { groundY } from './terrain.js';
import { rayStatic, pointBlocked, staticNormal, rayOBox } from './collide.js';
import { T, info } from './assets.js';
import { setGun } from './rig.js';
import * as fx from './fx.js';
import { sfx } from './audio.js';
import { camDir, addShake } from './player.js';
import { pickupSpots } from './city.js';
import { startReport } from './npc.js';

// len = real-world length the model is scaled to. falloff = [full damage until, minimum damage from] in metres.
export const WEAPONS = {
  fist:    { name: 'Nävar', melee: true, rate: 0.42, dmg: 18, reach: 1.9 },
  bat:     { name: 'Basebollträ', melee: true, model: 'bat', len: 0.85, rate: 0.62, dmg: 48, reach: 2.4 },
  pistol:  { name: 'Pistol 9 mm', model: 'gun_pistol', len: 0.20, dmg: 27, rate: 0.16, mag: 17, max: 204, spread: 0.006, bloom: 0.011, recoil: 0.011, range: 110, falloff: [25, 80], reload: 1.5, give: 51 },
  smg:     { name: 'Kpist', model: 'gun_smg', len: 0.55, dmg: 18, rate: 0.072, mag: 30, max: 360, spread: 0.012, bloom: 0.0055, recoil: 0.0055, range: 110, falloff: [20, 70], auto: true, reload: 2.0, give: 90 },
  shotgun: { name: 'Pumphagelgevär', model: 'gun_shotgun', len: 1.0, dmg: 15, pellets: 9, rate: 0.95, mag: 8, max: 64, spread: 0.045, bloom: 0, recoil: 0.05, range: 55, falloff: [8, 38], shells: true, reload: 0.5, give: 16 },
  rifle:   { name: 'Automatkarbin', model: 'gun_rifle', len: 0.90, dmg: 31, rate: 0.098, mag: 30, max: 360, spread: 0.0045, bloom: 0.0048, recoil: 0.0085, range: 280, falloff: [70, 220], auto: true, reload: 2.3, give: 90 },
  sniper:  { name: 'Prickskyttegevär', model: 'gun_sniper', alt: 'gun_rifle', len: 1.15, dmg: 150, rate: 1.35, mag: 5, max: 40, spread: 0.035, bloom: 0, recoil: 0.06, range: 700, falloff: [400, 700], scope: true, reload: 2.8, give: 15 },
  rocket:  { name: 'Raketgevär', model: 'gun_rocket', len: 1.0, rate: 0.6, mag: 1, max: 12, reload: 2.5, give: 3, launcher: true },
  grenade: { name: 'Handgranat', model: 'grenade', len: 0.09, rate: 1.1, mag: 0, max: 12, give: 3, thrown: true },
};
export const SLOTS = ['fist', 'pistol', 'smg', 'shotgun', 'rifle', 'sniper', 'rocket', 'grenade'];   // weapon wheel, clockwise from the top
export const ORDER = SLOTS;
const HEAVY = new Set(['smg', 'shotgun', 'rifle', 'sniper', 'rocket', 'grenade']);
export const inv = { cur: 'fist', has: { fist: true }, mag: {}, ammo: {}, cool: 0, reloadT: 0, reloadDur: 1, bloom: 0, recoil: 0, hit: 0, kill: 0, spreadNow: 0.01, scoped: false, throwAt: -1 };
const rockets = [], grenades = [], decals = [], drops = [];
const o = new THREE.Vector3(), d = new THREE.Vector3(), e = new THREE.Vector3(), c = new THREE.Vector3(), nrm = new THREE.Vector3(), t3 = new THREE.Vector3();
let prevLeft = false, rocketGeo, rocketMat, decalI = 0, pumpT = -1, hgCool = 0, hrCool = 0, hrSide = 1;

const modelOf = w => (w.model && T[w.model]) ? w.model : w.alt;
const gunScale = w => { const m = modelOf(w); return m && w.len && info[m] ? w.len / Math.max(0.05, info[m].size.z) : 1; };
export const slotOf = kind => kind === 'bat' ? 'fist' : kind;
export function equip() { const p = G.player, w = WEAPONS[inv.cur]; setGun(p.person, p.vehicle || p.seq || G.mpRideV ? null : modelOf(w) || null, gunScale(w)); }

export function give(kind, silent, amount) {
  const w = WEAPONS[kind]; if (!w) return false; const n = amount ?? w.give;
  if (w.melee) { if (inv.has[kind]) return false; inv.has[kind] = true; if (!silent) { select(kind); G.hud.msg(w.name); } return true; }
  if (!inv.has[kind]) { inv.has[kind] = true; inv.mag[kind] = w.thrown ? 0 : Math.min(w.mag, n); inv.ammo[kind] = Math.min(w.max, n - inv.mag[kind]); if (!silent) select(kind); }
  else { if (inv.ammo[kind] >= w.max) return false; inv.ammo[kind] = Math.min(w.max, inv.ammo[kind] + n); }
  if (!silent) G.hud.msg(w.name + (w.thrown ? ' ×' + n : ' +' + n + ' skott'));
  return true;
}
export function select(kind) {
  if (G.player.dead) return;
  if (kind === 'fist' && inv.has.bat) kind = inv.cur === 'bat' ? 'fist' : 'bat';
  if (!inv.has[kind] || kind === inv.cur) return;
  inv.cur = kind; inv.reloadT = 0; inv.cool = Math.max(inv.cool, 0.3); inv.bloom = 0; pumpT = -1;
  equip(); sfx.click();
}
export function cycle(dir) { let i = SLOTS.indexOf(slotOf(inv.cur)); for (let n = 0; n < SLOTS.length; n++) { i = (i + dir + SLOTS.length) % SLOTS.length; const k = SLOTS[i]; if (inv.has[k] || (k === 'fist')) { select(k === 'fist' && inv.has.bat ? (inv.cur === 'bat' ? 'fist' : 'bat') : k); return; } } }
export function reload() {
  const w = WEAPONS[inv.cur]; if (w.melee || w.thrown || inv.reloadT > 0 || inv.mag[inv.cur] >= w.mag || inv.ammo[inv.cur] <= 0) return;
  inv.reloadT = inv.reloadDur = w.reload; inv.reloadEmpty = inv.mag[inv.cur] === 0; inv.reloadMid = false;
  w.shells ? sfx.shell() : sfx.magOut();
}
// which weapon can be used right now (only handguns / SMG from a vehicle seat)
function usable() {
  const p = G.player, v = p.vehicle;
  if (G.trainRide) return null;   // on board a train (js/train.js): weapons put away
  if (G.mpRideV) return inv.cur === 'pistol' || inv.cur === 'smg' ? inv.cur : null;   // a passenger (js/online.js): handguns / SMG like from a driver's seat
  if (!v) return inv.cur;
  if (v.kind === 'plane') return null;
  if (inv.cur === 'pistol' || inv.cur === 'smg') return inv.cur;
  return null;
}

function rayEntities(o, d, maxT, ignoreVeh) {
  let best = null, bt = maxT;
  for (const p of G.peds) {
    if (p.dead) continue;
    const t = (p.pos.x - o.x) * d.x + (p.pos.y + 1 - o.y) * d.y + (p.pos.z - o.z) * d.z; if (t < 0 || t > bt) continue;
    const qx = o.x + d.x * t, qy = o.y + d.y * t, qz = o.z + d.z * t;
    if (Math.hypot(qx - p.pos.x, qz - p.pos.z) < 0.42 && qy > p.pos.y - 0.1 && qy < p.pos.y + 1.9) { bt = t; best = { ped: p, head: qy > p.pos.y + 1.5, leg: qy < p.pos.y + 0.8 }; }
  }
  if (G.mpRay) { const r = G.mpRay(o, d, bt); if (r) { bt = r.t; best = r; } }   // other online players (js/online.js)
  for (const v of G.vehicles) {
    if (!v.active || v === ignoreVeh) continue;
    const air = v.kind === 'heli' || v.kind === 'plane', cy = v.pos.y + (air ? 1.6 : 0.8), r = v.spec.r * (air ? 0.8 : 0.85);
    const lx = v.pos.x - o.x, ly = cy - o.y, lz = v.pos.z - o.z, tc = lx * d.x + ly * d.y + lz * d.z; if (tc < 0) continue;
    const d2 = lx * lx + ly * ly + lz * lz - tc * tc; if (d2 > r * r) continue;
    const t = tc - Math.sqrt(r * r - d2); if (t > 0 && t < bt) { bt = t; best = { veh: v }; }
  }
  if (G.rayTrain) { const t = G.rayTrain(o, d, bt); if (t < bt) { bt = t; best = { train: true }; } }   // the train (js/train.js) stops bullets
  if (best) best.t = bt; return best;
}
// Shots fired AT the player (police on foot, in cars, the helicopter): from -> to, the distance to the first solid thing on the way -
// buildings, room walls, terrain and props (rayStatic, like the player's bullets), any vehicle (parked, traffic, wrecks; as its box)
// and the train. The full length when the line is clear. skipA / skipB: the shooter's own vehicle and the vehicle the player sits in
// (that one takes the hit itself).
const sd = new THREE.Vector3();
export function shotLine(from, to, skipA = null, skipB = null) {
  sd.subVectors(to, from); const L = sd.length(); if (L < 0.05) return L; sd.multiplyScalar(1 / L);
  let t = rayStatic(from.x, from.y, from.z, sd.x, sd.y, sd.z, L, 1.0);
  for (const v of G.vehicles) {
    if (!v.active || v === skipA || v === skipB) continue; const dx = v.pos.x - from.x, dz = v.pos.z - from.z, r = v.spec.r + 1;
    if (dx * dx + dz * dz > (t + r) * (t + r)) continue; const inf = info[v.spec.model], sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
    const h = rayOBox(from.x, from.y, from.z, sd.x, sd.y, sd.z, v.pos.x, v.pos.z, sy, cy, -v.hb, v.hb, v.pos.y + Math.max(0.15, inf.min.y), v.pos.y + inf.max.y * 0.92, inf.min.z, inf.max.z, t);
    if (h < t) t = h;
  }
  if (G.rayTrain) t = G.rayTrain(from, sd, t);
  return t;
}
// a shot that stopped short of where it was going: tracer to the obstacle, a spark / a puff of dust there
export function shotImpact(from, to, t) {
  c.copy(to).sub(from).setLength(t).add(from); fx.tracer(from, c);
  if (c.y < groundY(c.x, c.z) + 0.3) fx.dust(c.x, c.y, c.z, 0.55, 0.5, 0.42); else fx.sparks(c, 2);
}

function muzzle(out, w) {
  const p = G.player, g = p.person.gun;
  if (g && !p.vehicle) { const m = modelOf(w); g.updateWorldMatrix(true, false); out.set(0, 0.03, info[m] ? info[m].max.z : 0.3); return g.localToWorld(out); }
  out.copy(p.pos); out.y += p.vehicle ? 1.25 : 1.45; out.x += Math.sin(p.yaw) * 0.5 - Math.cos(G.camYaw) * 0.9; out.z += Math.cos(p.yaw) * 0.5 + Math.sin(G.camYaw) * 0.9; return out;
}
function aimPoint(out, minBeyond) {
  const p = G.player, cam = G.camera.position;
  const far = rayStatic(cam.x, cam.y, cam.z, camDir.x, camDir.y, camDir.z, 700, 1.5);
  const hitE = rayEntities(cam, camDir, far, p.vehicle);
  return out.copy(cam).addScaledVector(camDir, Math.max(cam.distanceTo(p.pos) + minBeyond, hitE ? hitE.t : far));
}
function decal(pt, n) {
  if (!decals.length) { const g = new THREE.CircleGeometry(0.045, 8), m = new THREE.MeshBasicMaterial({ color: 0x0c0c0c, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); for (let i = 0; i < 70; i++) { const q = new THREE.Mesh(g, m); q.visible = false; G.scene.add(q); decals.push(q); } }
  const q = decals[decalI = (decalI + 1) % decals.length]; q.position.copy(pt).addScaledVector(n, 0.02); t3.copy(q.position).add(n); q.lookAt(t3); q.scale.setScalar(0.7 + Math.random() * 0.7); q.visible = true;
}

function fireBullet(w, kind) {
  const p = G.player, aimed = G.mouse.right && !p.vehicle;
  if (G.vrAim) { o.copy(G.vrAim.o); e.copy(o).addScaledVector(G.vrAim.d, 300); } else { aimPoint(e, 2); muzzle(o, w); }   // VR: along the barrel of the gun in your hand (js/hero.js)
  const scopedOK = !w.scope || inv.scoped;
  const base = (w.scope ? (scopedOK ? 0.0006 : w.spread) : w.spread) * (p.vehicle ? 1.9 : aimed ? 0.55 : 1) * (p.moving ? 1.6 : 1) * (p.onGround || p.vehicle ? 1 : 2.5);
  const n = w.pellets || 1; let hitAny = false, killed = false;
  for (let i = 0; i < n; i++) {
    d.copy(e).sub(o).normalize();
    const sp = base + (w.pellets ? 0 : inv.bloom);
    d.x += (Math.random() - 0.5) * 2 * sp; d.y += (Math.random() - 0.5) * 2 * sp; d.z += (Math.random() - 0.5) * 2 * sp; d.normalize();
    const ts = rayStatic(o.x, o.y, o.z, d.x, d.y, d.z, w.range, 1.0), he = rayEntities(o, d, ts, p.vehicle);
    const t = he ? he.t : ts; c.copy(o).addScaledVector(d, t);
    const dmg = w.dmg * (1 - 0.6 * smoothstep(w.falloff[0], w.falloff[1], t));
    if (i % 2 === 0 || !w.pellets) fx.tracer(o, c);
    if (he && he.ped) { const was = he.ped.dead; he.ped.hurt(dmg * (he.head ? 2.6 : he.leg ? 0.7 : he.ped.swat ? 0.65 : 1), true, d.x, d.z); fx.spawn(c.x, c.y, c.z, -d.x, 0.5, -d.z, 0.25, 0.14, 0.5, 0.45, 0.05, 0.05, 0.7); hitAny = true; if (!was && he.ped.dead) killed = true; }
    else if (he && he.train) { fx.sparks(c, 4); if (i === 0) sfx.ping(t); }
    else if (he && he.veh) { he.veh.damage(dmg * 0.8, true); if (he.veh.bulletHit) he.veh.bulletHit(c); fx.sparks(c, 4); if (i === 0) sfx.ping(t); hitAny = true; if (G.onVehicleShot) G.onVehicleShot(he.veh); }
    else if (ts < w.range) { staticNormal(c.x, c.y, c.z, d.x, d.y, d.z, nrm); decal(c, nrm); if (nrm.y > 0.9) fx.dust(c.x, c.y, c.z, 0.55, 0.5, 0.42); else { fx.sparks(c, 2); fx.spawn(c.x, c.y, c.z, nrm.x, 0.4, nrm.z, 0.5, 0.15, 0.6, 0.62, 0.62, 0.6, 0.5); } if (i === 0) sfx.thud(t); }
  }
  // muzzle flash, shell casing, sound, recoil
  fx.spawn(o.x, o.y, o.z, d.x * 2, d.y * 2, d.z * 2, 0.045, kind === 'shotgun' || kind === 'sniper' ? 0.6 : 0.36, 0, 1, 0.85, 0.45, 1);
  fx.flash(o, kind === 'pistol' || kind === 'smg' ? 18 : 34, 0.05);
  if (!w.shells) { fx.spawn(o.x - d.x * 0.25, o.y, o.z - d.z * 0.25, -d.z * 2.2 + (Math.random() - 0.5), 2.2, d.x * 2.2 + (Math.random() - 0.5), 0.7, 0.045, 0, 0.85, 0.68, 0.25, 1, 12); sfx.casing(); }
  else pumpT = 0.38;
  sfx.shot(kind);
  const kick = w.recoil * (aimed ? 0.75 : 1) * (inv.scoped ? 0.5 : 1);
  G.camPitch -= kick; G.camYaw += (Math.random() - 0.5) * kick * 0.8; inv.recoil += kick * 0.6;
  inv.bloom = Math.min(0.045, inv.bloom + w.bloom); addShake(kind === 'shotgun' || kind === 'sniper' ? 0.1 : 0.025);
  if (hitAny) { inv.hit = 0.18; if (killed) inv.kill = 0.35; }
  if (G.onGunfire) G.onGunfire(o);
}

function fireRocket(w) {
  const p = G.player; if (G.vrAim) { o.copy(G.vrAim.o); e.copy(o).addScaledVector(G.vrAim.d, 300); } else { aimPoint(e, 6); muzzle(o, w); }
  d.copy(e).sub(o).normalize();
  if (!rocketGeo) { rocketGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.6, 6).rotateX(Math.PI / 2); rocketMat = new THREE.MeshStandardMaterial({ color: 0x556655, emissive: 0xff7722, emissiveIntensity: 0.6 }); }
  const m = new THREE.Mesh(rocketGeo, rocketMat); m.position.copy(o); m.lookAt(e); G.scene.add(m);
  rockets.push({ m, v: d.clone().multiplyScalar(80), life: 4, byPlayer: true });
  for (let i = 0; i < 8; i++) fx.spawn(o.x - d.x * 0.9, o.y, o.z - d.z * 0.9, -d.x * 5 + (Math.random() - 0.5) * 2, Math.random(), -d.z * 5 + (Math.random() - 0.5) * 2, 0.8, 0.5, 1.5, 0.7, 0.7, 0.7, 0.5);
  sfx.shot('rocket'); addShake(0.15); G.camPitch -= 0.03; inv.recoil += 0.02; if (G.onGunfire) G.onGunfire(o);
}
// the armed helicopter (js/vehicles.js gunship): left = the chin cannon, right = rockets from the pods, left and right in turn; no ammo to count
function heliGuns(v, dt) {
  const m = G.mouse; hgCool -= dt; hrCool -= dt;
  if (m.left && hgCool <= 0) {
    hgCool = 0.085; aimPoint(e, 10); v.toWorld(0, 0.45, 4.8, o);
    d.copy(e).sub(o).normalize(); d.x += (Math.random() - 0.5) * 0.024; d.y += (Math.random() - 0.5) * 0.024; d.z += (Math.random() - 0.5) * 0.024; d.normalize();
    const ts = rayStatic(o.x, o.y, o.z, d.x, d.y, d.z, 500, 1.0), he = rayEntities(o, d, ts, v), t = he ? he.t : ts; c.copy(o).addScaledVector(d, t);
    fx.tracer(o, c);
    if (he && he.ped) { he.ped.hurt(30, true, d.x, d.z); fx.spawn(c.x, c.y, c.z, -d.x, 0.5, -d.z, 0.25, 0.14, 0.5, 0.45, 0.05, 0.05, 0.7); inv.hit = 0.18; }
    else if (he && he.veh) { he.veh.damage(26, true); if (he.veh.bulletHit) he.veh.bulletHit(c); fx.sparks(c, 5); inv.hit = 0.18; if (G.onVehicleShot) G.onVehicleShot(he.veh); }
    else if (he && he.train) fx.sparks(c, 4);
    else if (ts < 500) { staticNormal(c.x, c.y, c.z, d.x, d.y, d.z, nrm); decal(c, nrm); if (nrm.y > 0.9) fx.dust(c.x, c.y, c.z, 0.7, 0.5, 0.42); else fx.sparks(c, 3); }
    fx.flash(o, 30, 0.04); sfx.shot('smg'); addShake(0.02); if (G.onGunfire) G.onGunfire(o);
  }
  if (m.right && hrCool <= 0) {
    hrCool = 0.45; hrSide = -hrSide; aimPoint(e, 14); v.toWorld(hrSide * 1.95, 0.83, 1.6, o); d.copy(e).sub(o).normalize();
    if (!rocketGeo) { rocketGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.6, 6).rotateX(Math.PI / 2); rocketMat = new THREE.MeshStandardMaterial({ color: 0x556655, emissive: 0xff7722, emissiveIntensity: 0.6 }); }
    const r = new THREE.Mesh(rocketGeo, rocketMat); r.position.copy(o); r.lookAt(e); G.scene.add(r);
    rockets.push({ m: r, v: d.clone().multiplyScalar(95).add(v.vel), life: 5, byPlayer: true });
    for (let i = 0; i < 6; i++) fx.spawn(o.x - d.x * 0.9, o.y, o.z - d.z * 0.9, -d.x * 5 + (Math.random() - 0.5) * 2, Math.random(), -d.z * 5 + (Math.random() - 0.5) * 2, 0.8, 0.5, 1.5, 0.7, 0.7, 0.7, 0.5);
    sfx.shot('rocket'); addShake(0.08); if (G.onGunfire) G.onGunfire(o);
  }
}
function throwGrenade() {
  const p = G.player; aimPoint(e, 8);
  o.copy(p.pos); o.y += 1.7; o.x += Math.sin(p.yaw) * 0.4; o.z += Math.cos(p.yaw) * 0.4;
  d.copy(e).sub(o).normalize();
  const m = T.grenade.clone(true); m.position.copy(o); G.scene.add(m);
  grenades.push({ m, v: new THREE.Vector3(d.x * 19 + p.vel.x * 0.5, d.y * 19 + 5, d.z * 19 + p.vel.z * 0.5), fuse: 2.6 });
  sfx.swish();
}

function melee(w) {
  const p = G.player; p.punchT = 1; p.aimT = 0.4; w.model ? sfx.swish() : sfx.click();
  const fx_ = Math.sin(p.yaw), fz = Math.cos(p.yaw);
  for (const n of G.peds) {
    if (n.dead) continue; const dx = n.pos.x - p.pos.x, dz = n.pos.z - p.pos.z, dist = Math.hypot(dx, dz);
    if (dist < w.reach && Math.abs(n.pos.y - p.pos.y) < 1.5 && (dx * fx_ + dz * fz) / (dist || 1) > 0.3) { n.hurt(w.dmg, true, fx_, fz, true); sfx.hit(); addShake(0.06); inv.hit = 0.15; return; }
  }
  if (G.mpMelee && G.mpMelee(p, w, fx_, fz)) { sfx.hit(); addShake(0.06); inv.hit = 0.15; return; }   // other online players
  for (const v of G.vehicles) if (v.active && Math.hypot(v.pos.x - p.pos.x, v.pos.z - p.pos.z) < v.spec.r + 0.9) { v.damage(w.model ? 8 : 2, true); sfx.punch(); if (w.model) { t3.copy(p.pos); t3.y += 1; fx.sparks(t3, 3); } return; }
}

export function explodeAt(p, radius, byPlayer, src) {
  if (G.mpBlast) G.mpBlast(p, radius, byPlayer, src);
  if (G.destruct) G.destruct.blast(p, radius, src);   // other online players: hits + the blast on their screens
  for (const v of G.vehicles) {
    if (v === src || v.destroyed || !v.active) continue; const dist = v.pos.distanceTo(p); if (dist > radius + v.spec.r) continue;
    const k = clamp(1 - dist / (radius + v.spec.r), 0, 1); v.damage(420 * k, byPlayer);
    const dx = v.pos.x - p.x, dz = v.pos.z - p.z, l = Math.hypot(dx, dz) || 1; if (v.dentWorld && k > 0.1) v.dentWorld(p.x, p.y, p.z, dx / l, 0, dz / l, Math.min(0.7, k * 0.6)); v.vel.x += dx / l * 9 * k / v.spec.mass; v.vel.z += dz / l * 9 * k / v.spec.mass; v.vel.y += 4 * k; v.wake();
  }
  for (const n of G.peds) { const dist = n.pos.distanceTo(p); if (dist < radius && !(G.wallBetween && G.wallBetween(p, n.pos))) { const k = 1 - dist / radius; n.hurt(220 * k, byPlayer, n.pos.x - p.x, n.pos.z - p.z, false, 4 + 12 * k, 3 + 6 * k); } }
  const pl = G.player, dist = pl.pos.distanceTo(p);
  if (dist < radius && !(G.wallBetween && G.wallBetween(p, pl.pos))) { const k = 1 - dist / radius, dx = pl.pos.x - p.x, dz = pl.pos.z - p.z, l = Math.hypot(dx, dz) || 1; if (!pl.dead) pl.damage(120 * k * (pl.vehicle ? 0.35 : 1)); if (!pl.vehicle && k > 0.12) pl.knock(dx / l * (3 + 11 * k), 3 + 5 * k, dz / l * (3 + 11 * k), 0.3); }
  addShake(clamp(1.2 - dist / 60, 0, 1));
  if (byPlayer && G.police && G.police.seen) G.police.crime(2);   // only when the police see it
  if (G.onGunfire) G.onGunfire(p);
}

// ---------------- pickups: weapon cases, first-aid kits, vests, dropped guns ----------------
const ring = new THREE.RingGeometry(0.42, 0.47, 28).rotateX(-Math.PI / 2);
function ringMesh(col) { const m = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.3, depthWrite: false })); m.position.y = 0.04; return m; }
function looseGun(kind, n = 1) {   // a weapon lying on its side at real size
  const w = WEAPONS[kind], m = modelOf(w), g = new THREE.Group(); if (!m) return g;
  for (let i = 0; i < n; i++) { const q = T[m].clone(true); q.scale.setScalar(gunScale(w)); if (w.thrown) q.position.set((i - (n - 1) / 2) * 0.12, 0.045, 0); else { q.rotation.set(0, 0, Math.PI / 2); q.position.y = 0.03; q.position.z = -w.len * 0.45; } g.add(q); }
  return g;
}
// a bundle of banknotes: a few shared boxes
let cashGeo, cashMat, bandMat;
function cashMesh() {
  if (!cashGeo) { cashGeo = new THREE.BoxGeometry(0.27, 0.05, 0.12); cashMat = new THREE.MeshStandardMaterial({ color: 0x7fae6a, roughness: 0.85 }); bandMat = new THREE.MeshStandardMaterial({ color: 0xe9e2c8, roughness: 0.7 }); }
  const g = new THREE.Group();
  for (const [x, y, z, r] of [[0, 0.025, 0, 0], [0.02, 0.075, 0.01, 0.25], [-0.05, 0.025, 0.15, -0.4]]) { const m = new THREE.Mesh(cashGeo, cashMat); m.position.set(x, y, z); m.rotation.y = r; g.add(m); const b = new THREE.Mesh(cashGeo, bandMat); b.scale.set(0.16, 1.08, 1.06); m.add(b); }
  return g;
}
export const cashAmount = (a, b) => Math.round((a + Math.random() * (b - a)) / 10) * 10;
export function addPickup(kind, x, z, o = {}) {
  const g = new THREE.Group(), y = o.y ?? groundY(x, z); g.position.set(x, y + 0.02, z); g.rotation.y = o.yaw ?? Math.random() * 6.28;
  const k = { kind, g, x, z, y, t: 0, lid: null, open: 0, inner: null, drop: !!o.drop, life: o.life ?? 0, amount: o.amount, cash: o.cash };
  const w = WEAPONS[kind];
  if (w && !o.drop && !w.melee) {   // inside a hard case that opens when you walk up to it
    const cs = T.weapon_case.clone(true); if (w.len < 0.4) cs.scale.set(0.5, 0.8, 0.75); g.add(cs); k.lid = cs.getObjectByName('lid');
    k.inner = looseGun(kind, w.thrown ? 3 : 1); k.inner.rotation.y = Math.PI / 2; k.inner.position.y = 0.05; g.add(k.inner);
  } else if (w) { k.inner = looseGun(kind); g.add(k.inner); }
  else if (kind === 'cash') { k.inner = cashMesh(); g.add(k.inner); }
  else { const m = T[kind === 'health' ? 'medkit' : kind === 'armor' ? 'armor_vest' : 'ammo_box'].clone(true); g.add(m); k.inner = m; }
  k.ring = ringMesh(w ? 0xffffff : kind === 'health' ? 0x55ff77 : kind === 'cash' ? 0x9dff6a : 0x55aaff); g.add(k.ring);
  G.scene.add(g); G.pickups.push(k); return k;
}
export function dropWeapon(kind, pos, amount) { if (WEAPONS[kind]) addPickup(kind, pos.x + (Math.random() - 0.5), pos.z + (Math.random() - 0.5), { drop: true, life: 90, amount }); }

// ---------------- saved loadout: weapons, ammunition, the selected weapon and the vest survive closing the page ----------------
let saveT = 0, saved = '';
export function saveLoadout() {
  if (!G.player) return; const s = JSON.stringify({ cur: inv.cur, has: inv.has, mag: inv.mag, ammo: inv.ammo, armor: Math.round(G.player.armor) });
  if (s === saved) return; saved = s; try { localStorage.setItem('frizon_inv', s); } catch (e) { /* private mode: nothing is kept */ }
}
export function loadLoadout() {
  try {
    const d = JSON.parse(localStorage.getItem('frizon_inv') || 'null'); if (!d || typeof d !== 'object' || !d.has) return;
    for (const k in WEAPONS) {
      const w = WEAPONS[k]; if (!d.has[k]) continue; inv.has[k] = true;
      if (!w.melee) { inv.mag[k] = clamp(Math.round(+(d.mag || {})[k] || 0), 0, w.mag || 0); inv.ammo[k] = clamp(Math.round(+(d.ammo || {})[k] || 0), 0, w.max || 0); }
    }
    if (WEAPONS[d.cur] && inv.has[d.cur]) inv.cur = d.cur;
    G.player.armor = clamp(+d.armor || 0, 0, 100);
  } catch (e) { /* damaged save: start fresh */ }
}

export function initWeapons() {
  addEventListener('pagehide', saveLoadout);
  G.explodeAt = explodeAt; G.inv = inv;
  const cnt = {};
  for (const s of pickupSpots) {
    let kind = s.kind; const i = cnt[kind] = (cnt[kind] || 0) + 1;
    if (kind === 'rifle' && i % 3 === 0) kind = 'sniper'; else if (kind === 'smg' && i % 3 === 0) kind = 'grenade'; else if (kind === 'pistol' && i % 3 === 0) kind = 'bat'; else if (kind === 'shotgun' && i % 4 === 0) kind = 'grenade';
    if (HEAVY.has(kind)) addPickup('cash', s.x, s.z, { amount: cashAmount(100, 400), cash: [100, 400] });   // heavy weapons are bought now: the case is a bundle of cash instead
    else addPickup(kind, s.x, s.z);
  }
  G.onPedDied = n => {
    if (n.cop && n.person.gun) { const k = n.gun || (n.person.gunLong ? 'smg' : 'pistol'); dropWeapon(k, n.pos, k === 'pistol' ? 17 : 30); setGun(n.person, null); }
    else if (!n.cop && !n.mugged && Math.random() < 0.55 && groundY(n.pos.x, n.pos.z) > -0.5) addPickup('cash', n.pos.x + (Math.random() - 0.5), n.pos.z + (Math.random() - 0.5), { drop: true, life: 60, amount: cashAmount(20, 150) });   // a wallet
  };
}

// ---------------- mugging: aim a firearm at a passer-by close by for a second and they hand over their money ----------------
const MUG_R = 9, MUG_T = 1, MUG_HINT = Array.from({ length: 11 }, (_, i) => 'Håll siktet kvar… ' + '▮'.repeat(i) + '▯'.repeat(10 - i));
let mugN = null, mugT = 0;
// VR: the person the gun in your hand points at (js/economy.js: pointing it at a shop clerk starts the robbery)
export function vrAimPed(maxD = 30) {
  if (!G.vr || !G.vrAim) return null; const { o: O, d: D } = G.vrAim;
  const far = rayStatic(O.x, O.y, O.z, D.x, D.y, D.z, maxD, 1.0), he = rayEntities(O, D, far, null); return he && he.ped ? he.ped : null;
}
function mugging(dt) {
  const p = G.player, w = WEAPONS[inv.cur]; G.mugHint = '';
  const vrA = G.vr && G.vrAim;   // VR: pointing the gun in your hand at someone is aiming (no button)
  if ((!G.mouse.right && !vrA) || !inv.has[inv.cur] || w.melee || w.thrown || p.vehicle || G.mpRideV || p.seq || p.dead || p.down || p.swim || p.chute || p.freefall || G.wheelOpen) { mugN = null; return; }
  const cam = vrA ? G.vrAim.o : G.camera.position, dir = vrA ? G.vrAim.d : camDir, far = rayStatic(cam.x, cam.y, cam.z, dir.x, dir.y, dir.z, 40, 1.5), he = rayEntities(cam, dir, far, null), n = he && he.ped;
  // a living passer-by on foot: not the police, not a shop clerk (they have the till), not other online players (no scare()), not someone already robbed
  if (!n || !n.scare || n.cop || n.clerk || n.dead || n.rag || n.rise || n.mugged || n.state === 'fight' || Math.hypot(n.pos.x - p.pos.x, n.pos.z - p.pos.z) > MUG_R || Math.abs(n.pos.y - p.pos.y) > 2) { mugN = null; return; }
  if (n !== mugN) { mugN = n; mugT = 0; }
  mugT += dt; n.state = 'held'; n.timer = 0.35;   // (js/npc.js: stands still facing you; flees when you stop aiming)
  if (n.refuse && mugT > 0.6) { n.state = 'fight'; n.timer = 15; mugN = null; G.hud.msg('Hen vägrar – och går till attack!'); return; }   // some tough ones fight back instead
  if (mugT < MUG_T) { G.mugHint = MUG_HINT[Math.min(10, mugT / MUG_T * 10 | 0)]; return; }
  const amt = cashAmount(30, 250), seen = G.police && G.police.seen; n.mugged = true; mugN = null; sfx.pickup();
  if (seen) n.scare(p.pos, 12); else startReport(n);   // unseen: the victim runs to the police and reports you (js/npc.js)
  if (G.addMoney) G.addMoney(amt); G.hud.msg('Du rånade en förbipasserande: ' + amt + '\u00a0kr');
  for (const o of G.peds) if (o !== n && !o.cop && !o.clerk && !o.dead && Math.hypot(o.pos.x - n.pos.x, o.pos.z - n.pos.z) < 25) o.scare(p.pos, 8 + Math.random() * 4);   // the people around run
  if (seen) G.police.crime(1);   // seen by the police: wanted right away
}

export function updateWeapons(dt) {
  saveT -= dt; if (saveT <= 0) { saveT = 2; saveLoadout(); }
  const p = G.player, m = G.mouse, kind = usable(), w = kind ? WEAPONS[kind] : null, cur = WEAPONS[inv.cur];
  inv.cool -= dt; inv.hit -= dt; inv.kill -= dt;
  inv.bloom = Math.max(0, inv.bloom - dt * 0.07);
  if (inv.recoil > 0) { const r = Math.min(inv.recoil, dt * 0.25 + inv.recoil * dt * 6); inv.recoil -= r; G.camPitch += r; }
  inv.scoped = G.scoped = inv.cur === 'sniper' && m.right && !G.heroHands && !p.vehicle && !p.seq && !p.dead && !p.down && inv.reloadT <= 0 && !p.swim;
  inv.spreadNow = !w || w.melee || w.thrown ? 0 : (w.scope ? 0.02 : w.spread * (p.vehicle ? 1.9 : m.right ? 0.55 : 1) * (p.moving ? 1.6 : 1)) + inv.bloom;
  if (pumpT > 0) { pumpT -= dt; if (pumpT <= 0) { sfx.rack(); muzzle(o, cur); fx.spawn(o.x, o.y, o.z, (Math.random() - 0.5) * 2, 2, (Math.random() - 0.5) * 2, 0.8, 0.07, 0, 0.75, 0.15, 0.1, 1, 12); } }
  // reloading
  if (inv.reloadT > 0) {
    inv.reloadT -= dt; const k = inv.cur;
    if (!cur.shells && !inv.reloadMid && inv.reloadT < inv.reloadDur * 0.4) { inv.reloadMid = true; sfx.magIn(); }
    if (inv.reloadT <= 0) {
      if (cur.shells) { inv.mag[k]++; inv.ammo[k]--; if (inv.mag[k] < cur.mag && inv.ammo[k] > 0 && !m.left) { inv.reloadT = inv.reloadDur = cur.reload; sfx.shell(); } else sfx.rack(); }
      else { const need = Math.min(cur.mag - inv.mag[k], inv.ammo[k]); inv.mag[k] += need; inv.ammo[k] -= need; if (inv.reloadEmpty) sfx.rack(); }
    }
  }
  p.reloadP = inv.reloadT > 0 && !p.vehicle ? 1 - inv.reloadT / inv.reloadDur + 0.001 : 0;
  // trigger
  const can = w && !p.dead && !p.swim && !p.seq && !p.down && !p.chute && !p.freefall && !G.wheelOpen, av = p.vehicle && p.vehicle.spec.arm && !p.seq && !p.dead ? p.vehicle : null;
  if (av) heliGuns(av, dt);   // the armed helicopter's own guns instead of the one in your hand
  else if (G.heroHands) { /* a superhero on foot: the mouse buttons are webs / jets (js/hero.js) */ }
  else if (m.left && can && inv.cool <= 0 && (w.auto || !prevLeft)) {
    if (w.melee) { melee(w); inv.cool = w.rate; }
    else if (w.thrown) { if (inv.ammo[kind] > 0) { inv.ammo[kind]--; inv.cool = w.rate; p.throwT = 1; inv.throwAt = G.now + 0.2; p.aimT = 0.6; } else if (!prevLeft) sfx.dry(); }
    else if (inv.reloadT > 0 && !(w.shells && inv.mag[kind] > 0)) { /* busy reloading */ }
    else if (inv.mag[kind] > 0) {
      inv.reloadT = 0; inv.mag[kind]--; inv.cool = w.rate; p.aimT = 1.4;
      w.launcher ? fireRocket(w) : fireBullet(w, kind);
      if (inv.mag[kind] === 0 && inv.ammo[kind] > 0) inv.cool = Math.max(inv.cool, 0.25);
    } else if (inv.ammo[kind] > 0) reload();
    else if (!prevLeft) { sfx.dry(); G.hud.msg('Slut på ammunition'); }
  }
  if (can && !w.melee && !w.thrown && inv.mag[kind] === 0 && inv.ammo[kind] > 0 && inv.reloadT <= 0 && inv.cool <= 0) reload();
  prevLeft = m.left;
  if (inv.throwAt > 0 && G.now >= inv.throwAt) { inv.throwAt = -1; if (!p.dead && !p.vehicle) throwGrenade(); }
  if (p.throwT > 0) p.throwT = Math.max(0, p.throwT - dt * 2.4);
  mugging(dt);

  for (let i = rockets.length - 1; i >= 0; i--) {
    const r = rockets[i], q = r.m.position; r.life -= dt; q.addScaledVector(r.v, dt);
    fx.spawn(q.x, q.y, q.z, 0, 0.3, 0, 0.7, 0.35, 0.9, 0.75, 0.75, 0.75, 0.5); fx.spawn(q.x, q.y, q.z, 0, 0, 0, 0.12, 0.4, 0, 1, 0.6, 0.1, 1);
    let hit = r.life <= 0 || pointBlocked(q.x, q.y, q.z);
    if (!hit && G.wallBetween) { t3.copy(q).addScaledVector(r.v, -dt); if (G.wallBetween(t3, q)) { q.copy(t3); hit = true; } }   // room walls are thin (js/interiors.js)
    if (!hit) for (const v2 of G.vehicles) if (v2.active && v2 !== p.vehicle && v2.pos.distanceTo(q) < v2.spec.r + 0.6) { hit = true; break; }
    if (!hit) for (const n of G.peds) if (!n.dead && Math.hypot(n.pos.x - q.x, n.pos.z - q.z) < 0.8 && Math.abs(n.pos.y + 1 - q.y) < 1.2) { hit = true; break; }
    if (!hit && G.mpNear) hit = G.mpNear(q);
    if (hit) { G.scene.remove(r.m); rockets.splice(i, 1); fx.boom(q, 10); sfx.boom(G.camera.position.distanceTo(q)); explodeAt(q.clone(), 10, r.byPlayer, null); }
  }
  for (let i = grenades.length - 1; i >= 0; i--) {
    const g = grenades[i], q = g.m.position, v = g.v; g.fuse -= dt; v.y -= 17 * dt;
    const nx = q.x + v.x * dt, ny = q.y + v.y * dt, nz = q.z + v.z * dt, gy = groundY(nx, nz) + 0.05;
    if (ny <= gy) { q.set(nx, gy, nz); if (v.y < -2) sfx.thud(G.camera.position.distanceTo(q)); v.y = v.y < -2 ? -v.y * 0.35 : 0; v.x *= 0.6; v.z *= 0.6; }
    else if (pointBlocked(nx, ny, nz)) { v.x *= -0.35; v.z *= -0.35; v.y *= 0.5; sfx.thud(G.camera.position.distanceTo(q)); }
    else q.set(nx, ny, nz);
    g.m.rotation.x += dt * 9; g.m.rotation.z += dt * 6;
    if (g.fuse <= 0) { G.scene.remove(g.m); grenades.splice(i, 1); t3.copy(q); t3.y += 0.3; fx.boom(t3, 9); sfx.boom(G.camera.position.distanceTo(q)); explodeAt(t3.clone(), 9, true, null); }
  }

  // pickups
  const L = G.pickups, onFoot = !p.dead && !p.vehicle && !p.seq;
  for (let i = L.length - 1; i >= 0; i--) {
    const k = L[i];
    if (k.drop) { k.life -= dt; if (k.life <= 0) { G.scene.remove(k.g); L.splice(i, 1); continue; } }
    const dd = Math.hypot(k.x - p.pos.x, k.z - p.pos.z);
    if (k.t > 0) { k.t -= dt; if (k.t <= 0) { if (k.inner) k.inner.visible = true; k.ring.visible = true; if (!k.lid) k.g.visible = true; } }
    if (dd > 160) { k.g.visible = false; continue; }
    k.g.visible = k.t <= 0 || !!k.lid;
    if (k.lid) { const want = k.t > 0 ? (k.t > 3 ? 1 : 0) : k.open; k.lidA = (k.lidA || 0) + clamp(want - (k.lidA || 0), -dt * 3.5, dt * 3.5); k.lid.rotation.x = -1.9 * k.lidA; }
    if (k.t > 0) continue;
    k.ring.material.opacity = dd < 45 ? 0.2 + 0.15 * Math.sin(G.now * 3 + k.x) : 0;
    const w2 = WEAPONS[k.kind], closeBy = onFoot && dd < 1.5 && Math.abs(p.pos.y - k.y) < 2.2;
    if (!closeBy) { k.open = 0; continue; }
    if (w2) { if (!w2.melee && inv.has[k.kind] && inv.ammo[k.kind] >= w2.max) continue; if (w2.melee && inv.has[k.kind]) continue; }
    else if (k.kind === 'cash') { /* always welcome */ }
    else if (k.kind === 'health' ? p.hp >= 100 : p.armor >= 100) continue;
    if (k.lid) { if (!k.open) { k.open = 1; sfx.magOut(); } if ((k.lidA || 0) < 0.95) continue; }
    if (w2) give(k.kind, false, k.amount);
    else if (k.kind === 'cash') { if (G.addMoney) G.addMoney(k.amount); if (k.cash) k.amount = cashAmount(k.cash[0], k.cash[1]); }
    else if (k.kind === 'health') { p.hp = Math.min(100, p.hp + 60); G.hud.msg('Första hjälpen +60'); }
    else { p.armor = 100; G.hud.msg('Skyddsväst'); }
    sfx.pickup(); k.open = 0;
    if (k.drop) { G.scene.remove(k.g); L.splice(i, 1); continue; }
    k.t = 150; if (k.inner) k.inner.visible = false; k.ring.visible = false; if (!k.lid) k.g.visible = false;
  }
}
