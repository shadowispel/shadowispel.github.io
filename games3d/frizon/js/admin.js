// Admin panel: only for the player named "jackadmin" (the Spelhallen site name, js/online.js), behind a password.
// Opened from the pause menu (Admin) or with K while playing. The first open in a browser session asks for the password
// (checked against a salted SHA-256 digest, see sha256 below; the password itself is not in the project). Opening it
// starts "admin mode": a snapshot of everything the panel can change is taken first, and "Avsluta admin" puts it all
// back (money, garage, weapons, health, stars, time, weather, position; spawned vehicles removed). The persisted values are also
// copied to localStorage['frizon_admin_restore'] so that a reload or a closed tab during admin mode restores them too.
// Everything here is local: no network messages. This is a client-side game - the password only keeps casual players out.
import { THREE, clamp } from './util.js';
import { G } from './state.js';
import { groundY, mapCanvas, SIZE, HALF } from './terrain.js';
import { pointBlocked, supportY } from './collide.js';
import { SPECS, Vehicle, removeVehicle } from './vehicles.js';
import { WEAPONS, inv, equip, saveLoadout } from './weapons.js';
import { police } from './police.js';
import { LABELS, hud } from './hud.js';
import { curName } from './online.js';
import { GN } from './gnesta_map.js';
import { routes } from './train.js';
import { SPOTS } from './city.js';
import { resetRagdoll } from './ragdoll.js';
import { animate } from './rig.js';
import { suspendAudio, sfx } from './audio.js';
import { spotFree } from './economy.js';

const RK = 'frizon_admin_restore', PK = ['frizon_money', 'frizon_garage', 'frizon_inv'], SK = 'frizon_admin_ok';
const SALT = 'frizon-admin:', DIGEST = '2b1658eab2a3f4f926b8667024533cc23a3bd34e8bdcf6afa486dfc7b9e8c3e1';
const $ = id => document.getElementById(id);
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private mode */ } };

// ---------- at load, before js/economy.js and js/weapons.js read them: real money / garage / weapons back after admin mode was left by a reload or a closed tab ----------
(function restorePersisted() {
  const raw = lsGet(RK); if (raw == null) return;
  let d = null; try { d = JSON.parse(raw); } catch (e) { /* damaged */ }
  const ok = d && typeof d === 'object' && d.v === 1 && d.ls && typeof d.ls === 'object' && PK.every(k => d.ls[k] === null || typeof d.ls[k] === 'string');
  if (ok) for (const k of PK) lsSet(k, d.ls[k]); else console.warn('admin: ignored a damaged restore record');
  lsSet(RK, null);
})();

// ---------- SHA-256 (pure JS: crypto.subtle is missing on file:// pages) ----------
const K256 = (() => { const k = [], pr = []; for (let n = 2; pr.length < 64; n++) if (pr.every(p => n % p)) pr.push(n); for (const p of pr) k.push((Math.cbrt(p) % 1) * 4294967296 >>> 0); return k; })();
export function sha256(str) {
  const b = new TextEncoder().encode(str), l = b.length, n = ((l + 9 + 63) >> 6) << 6, m = new Uint8Array(n), W = new Uint32Array(64);
  m.set(b); m[l] = 0x80; const bits = l * 8; m[n - 5] = bits / 4294967296 >>> 0; m[n - 4] = bits >>> 24; m[n - 3] = bits >>> 16; m[n - 2] = bits >>> 8; m[n - 1] = bits;
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19], r = (x, s) => (x >>> s) | (x << (32 - s));
  for (let o = 0; o < n; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = m[o + i * 4] << 24 | m[o + i * 4 + 1] << 16 | m[o + i * 4 + 2] << 8 | m[o + i * 4 + 3];
    for (let i = 16; i < 64; i++) { const x = W[i - 15], y = W[i - 2]; W[i] = W[i - 16] + (r(x, 7) ^ r(x, 18) ^ (x >>> 3)) + W[i - 7] + (r(y, 17) ^ r(y, 19) ^ (y >>> 10)); }
    let [a, b1, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K256[i] + W[i]) | 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b1) ^ (a & c) ^ (b1 & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b1; b1 = a; a = (t1 + t2) | 0;
    }
    H[0] += a; H[1] += b1; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  return H.map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

// ---------- state ----------
const A = { on: false, fly: false, god: false, nopol: false };   // admin mode and the cheats
const QUIT = 'Avsluta admin – återställ allt';
let quitT = -1e9, hooks = {}, open = false, snap = null, spawned = [], grace = false, fPrev = false, okMem = false;
const fv = new THREE.Vector3(), eul = new THREE.Euler();
export const allowed = () => String(curName() || '').trim().toLowerCase() === 'jackadmin';
const unlocked = () => { try { if (sessionStorage.getItem(SK) === '1') return true; } catch (e) { /* no session storage */ } return okMem; };
const say = t => { const e = $('amsg'); if (e) e.textContent = t; };

// ---------- placing things ----------
const water = (x, z, d = 1.3) => groundY(x, z) < -d;
// somewhere to stand at (x, z) or close by: free of walls, on the ground or a low slab (a station platform); a roof if nothing else
function footSpot(x, z, maxR = 40) {
  for (let r = 0; r <= maxR; r += 2) {
    const n = r ? Math.ceil(r * 6.28 / 2) : 1;
    for (let k = 0; k < n; k++) {
      const a = k / n * 6.28, px = clamp(x + Math.sin(a) * r, -HALF + 40, HALF - 40), pz = clamp(z + Math.cos(a) * r, -HALF + 40, HALF - 40), g = groundY(px, pz);
      if (g < -0.6) return [px, Math.max(g, -1.15), pz];   // water: on the surface (swimming)
      const y = supportY(px, pz, g + 1.5); if (!pointBlocked(px, y + 0.4, pz) && !pointBlocked(px, y + 1.2, pz) && !pointBlocked(px, y + 1.7, pz)) return [px, y, pz];
    }
  }
  return [x, supportY(x, z, 1e4), z];
}
const radiusOf = v => (v.kind === 'heli' || v.kind === 'plane') ? Math.max(8, v.spec.r * 2.5) : v.spec.r + 0.5;
// a free spot for a vehicle of this type around (x, z): water for a boat, flat free ground for the rest (the dealer's check, js/economy.js)
function vehicleSpot(type, x, z, yaw, maxR) {
  const boat = SPECS[type].kind === 'boat';
  for (let r = 0; r <= maxR; r += 3) {
    const n = r ? Math.ceil(r * 6.28 / 3) : 1;
    for (let k = 0; k < n; k++) {
      const a = k / n * 6.28, px = clamp(x + Math.sin(a) * r, -HALF + 40, HALF - 40), pz = clamp(z + Math.cos(a) * r, -HALF + 40, HALF - 40);
      if (boat ? water(px, pz, 1.6) && water(px + 3, pz, 1.2) && water(px - 3, pz, 1.2) && water(px, pz + 3, 1.2) && water(px, pz - 3, 1.2) && !pointBlocked(px, 0.5, pz) : spotFree(type, px, pz, yaw)) return [px, pz];
    }
  }
  return null;
}
// put a vehicle down at (x, z): stopped and upright (afloat for a boat on water)
function parkVehicle(v, x, z, yaw) {
  const g = groundY(x, z), boat = v.kind === 'boat';
  v.pos.set(x, boat && g < -0.6 ? -v.spec.draft : pointBlocked(x, g + 1, z) ? supportY(x, z, 1e4) : g, z);
  v.vel.set(0, 0, 0); v.yaw = yaw; v.pitch = v.roll = 0; v.q.setFromEuler(eul.set(0, yaw, 0, 'YXZ')); v.up.set(0, 1, 0);
  v.wp = v.wy = v.wr = 0; v.cE = v.cA = v.cR = 0; v.spinD = 0; v.fs = 0; v.throttle = 0; v.steer = 0; v.bodyPitch = v.bodyRoll = 0; v.gearOut = true;
  const i = v.input; i.t = i.s = i.up = i.pitch = i.strafe = 0; i.hb = false;
  if (v.dmg) { v.dmg.roll = 0; v.dmg.rollW = 0; v.dmg.rollHit = 0; }
  v.onGround = true; v.asleep = false; v.place();
}
// the player on foot at (x, y, z): out of every special state
function putOnFoot(x, y, z, yaw) {
  const p = G.player;
  if (p.seq) p.abortSeq();
  if (p.rag) { resetRagdoll(p.person); p.rag = null; } p.rise = null;
  p.dropChute(); p.freefall = false; p.tilt = 0; p.fx = p.fz = 0; p.vy = 0; p.vel.set(0, 0, 0); p.speedNow = 0; p.airT = 0; p.onGround = y >= -0.7; p.swim = false;
  p.pos.set(x, y, z); if (yaw !== undefined) p.yaw = yaw;
  const g = p.person.group; if (g.parent !== G.scene) G.scene.add(g); g.visible = true; g.position.copy(p.pos); g.rotation.set(0, p.yaw, 0); p.person.fresh = true;
}

// ---------- tools ----------
function teleport(x, z, label) {
  const p = G.player;
  if (p.dead) return say('Inte när du är död');
  if (G.mpRideV || G.trainRide) return say('Kliv av först');
  const v = p.vehicle; let note = '';
  if (v) {
    const s = vehicleSpot(v.type, x, z, v.yaw, v.kind === 'boat' ? 400 : v.kind === 'heli' || v.kind === 'plane' ? 150 : 60) || footSpot(x, z, 20);
    parkVehicle(v, s[0], s[1], v.yaw); p.pos.copy(v.pos); p.vel.set(0, 0, 0);
    if (v.kind === 'boat' && v.pos.y > -0.1) note = ' – inget vatten i närheten, båten står på land';
  } else { const s = footSpot(x, z); putOnFoot(s[0], s[1], s[2]); if (A.fly) fv.set(0, 0, 0); }
  G.camYaw = v ? v.yaw : p.yaw; drawMap(); sfx.click();
  say('Teleporterad' + (label ? ' till ' + label : '') + (v ? ' med ' + (v.spec.klass ? v.spec.name : v.spec.name.toLowerCase()) : '') + note);
}
function places() {
  const L = LABELS.map(([n, x, z]) => [n, x, z]);
  if (GN) for (const R of routes) { for (const s of R.stops || []) if (s.plat && !L.some(q => q[0] === s.name + ' station')) L.push([s.name + ' station', s.plat.x, s.plat.z]); }
  if (SPOTS.start) L.push(['Startplatsen', SPOTS.start.x, SPOTS.start.z]);
  const top = q => /flygplats|station|Startplatsen/i.test(q[0]) ? 0 : 1;   // airports, stations and the start first, then the map's other names
  return L.map((q, i) => [q, i]).sort((a, b) => top(a[0]) - top(b[0]) || a[1] - b[1]).map(a => a[0]);
}
function spawn(type) {
  const p = G.player, S = SPECS[type]; if (!S) return;
  if (p.dead) return say('Inte när du är död');
  const yaw = p.vehicle ? p.vehicle.yaw : G.camYaw, fx = Math.sin(yaw), fz = Math.cos(yaw), air = S.kind === 'heli' || S.kind === 'plane';
  const R = air ? Math.max(10, S.r * 2.5) : S.r + 1, base = p.vehicle ? radiusOf(p.vehicle) : 1, d0 = base + R + 2;
  let s = null;
  if (S.kind === 'boat') s = vehicleSpot(type, p.pos.x + fx * (d0 + 2), p.pos.z + fz * (d0 + 2), yaw, 60);
  if (!s) for (let d = d0; d < d0 + (air ? 90 : 40) && !s; d += 2) for (const o of air ? [0, 10, -10] : [0, 3, -3, 6, -6]) { const x = p.pos.x + fx * d - fz * o, z = p.pos.z + fz * d + fx * o; if (spotFree(type, x, z, yaw)) { s = [x, z]; break; } }
  if (!s) s = [p.pos.x + fx * d0, p.pos.z + fz * d0];
  const v = new Vehicle(type, s[0], s[1], yaw); v.adminSpawn = true; parkVehicle(v, s[0], s[1], yaw); G.vehicles.push(v); spawned.push(v);
  sfx.pickup(); say(S.name + ' står framför dig');
}
function allWeapons() {
  for (const k in WEAPONS) { const w = WEAPONS[k]; inv.has[k] = true; if (!w.melee) { inv.mag[k] = w.thrown ? 0 : w.mag; inv.ammo[k] = w.max; } }
  if (!WEAPONS[inv.cur] || !inv.has[inv.cur]) inv.cur = 'pistol';
  equip(); sfx.pickup(); say('Alla vapen, fulla magasin');
}
function repairNear() {
  const p = G.player; let v = p.vehicle, bd = 30;
  if (!v) for (const q of G.vehicles) { if (q.destroyed || !q.active) continue; const d = q.pos.distanceTo(p.pos); if (d < bd) { bd = d; v = q; } }
  if (!v) return say('Inget fordon i närheten'); v.repair(); sfx.pickup(); say(v.spec.name + ' lagad');
}
function setFly(on) {
  const p = G.player; if (A.fly === on) return; A.fly = on;
  if (on) {
    if (p.vehicle || G.mpRideV || G.trainRide) { A.fly = false; return say('Kliv ur fordonet först'); }
    if (p.dead) { A.fly = false; return say('Inte när du är död'); }
    putOnFoot(p.pos.x, Math.max(p.pos.y, groundY(p.pos.x, p.pos.z), -1.15) + 0.3, p.pos.z); fv.set(0, 0, 0); fPrev = true;
  } else { p.vy = 0; p.onGround = false; p.airT = 0; grace = true; }   // drops from where it is, without fall damage
  updUI();
}
function flyStep(dt) {
  const p = G.player, k = G.keys, ax = G.axis, P = p.person;
  let mz = (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0), mx = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0); if (ax && (ax.x || ax.y)) { mz = ax.y; mx = ax.x; }
  const up = (k.Space ? 1 : 0) - (k.KeyC || k.ControlLeft || k.ControlRight ? 1 : 0), cp = Math.cos(G.camPitch), sp = Math.sin(G.camPitch), sy = Math.sin(G.camYaw), cy = Math.cos(G.camYaw);
  let wx = sy * cp * mz - cy * mx, wy = -sp * mz + up, wz = cy * cp * mz + sy * mx; const l = Math.hypot(wx, wy, wz); if (l > 1) { wx /= l; wy /= l; wz /= l; }
  const spd = k.ShiftLeft || k.ShiftRight ? 120 : 30, kk = Math.min(1, dt * 6);
  fv.x += (wx * spd - fv.x) * kk; fv.y += (wy * spd - fv.y) * kk; fv.z += (wz * spd - fv.z) * kk;
  p.pos.addScaledVector(fv, dt); p.pos.x = clamp(p.pos.x, -HALF + 30, HALF - 30); p.pos.z = clamp(p.pos.z, -HALF + 30, HALF - 30);
  const floor = Math.max(groundY(p.pos.x, p.pos.z), -1.15); if (p.pos.y < floor) { p.pos.y = floor; fv.y = Math.max(0, fv.y); } if (p.pos.y > 2000) { p.pos.y = 2000; fv.y = Math.min(0, fv.y); }
  p.vel.copy(fv); p.vy = 0; p.onGround = false; p.airT = 1; p.swim = false; p.freefall = false; p.fx = p.fz = 0; p.speedNow = 0; p.moving = l > 0; p.sprint = false; p.tilt = 0;
  if (p.chute) p.dropChute();
  const hs = Math.hypot(fv.x, fv.z), want = hs > 2 ? Math.atan2(fv.x, fv.z) : G.camYaw; let d = want - p.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); p.yaw += d * Math.min(1, dt * 8);
  p.phase += dt * 3; animate(P, dt, { mode: 'air', phase: p.phase, time: G.now }, 8);
  P.group.position.copy(p.pos); P.group.rotation.set(clamp(hs / 120, 0, 1) * 0.9, p.yaw, 0, 'YXZ');
  const f = !!k.KeyF; if (f && !fPrev) { const v = p.nearestVehicle(); if (v) { setFly(false); grace = false; p.onGround = true; p.startEnter(v); } } fPrev = f;   // F: get in (flying ends)
}
function setTime(h, name) { G.time = h; say('Tiden: ' + name); sfx.click(); }

// ---------- admin mode: snapshot and full restore ----------
function startAdmin() {
  const p = G.player, v = p.vehicle;
  saveLoadout();   // the saved loadout = the real one right now
  let foot = { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw };
  if (v) {   // beside the vehicle, on foot
    const t = new THREE.Vector3(); let ok = false;
    for (const s of [1, -1]) { v.toWorld((v.spec.r * 0.55 + 1.1) * s, 0, 0, t); const g = groundY(t.x, t.z), y = g < -0.6 ? -1.15 : supportY(t.x, t.z, v.pos.y + 1); if (!pointBlocked(t.x, y + 1, t.z)) { foot = { x: t.x, y, z: t.z, yaw: v.yaw }; ok = true; break; } }
    if (!ok) { const s = footSpot(v.pos.x, v.pos.z, 20); foot = { x: s[0], y: s[1], z: s[2], yaw: v.yaw }; }
  } else if (p.rag || p.dead) foot.y = Math.max(groundY(p.pos.x, p.pos.z), -1.15);
  const ls = {}; for (const k of PK) ls[k] = lsGet(k);
  snap = { money: G.money || 0, garage: G.garage ? G.garage.list.map(e => ({ ...e, ...(e.s ? { s: { ...e.s } } : {}) })) : [], cd: G.garage ? G.garage.cd : 0, inv: { cur: inv.cur, has: { ...inv.has }, mag: { ...inv.mag }, ammo: { ...inv.ammo } },
    hp: p.dead ? 100 : p.hp, armor: p.armor, wanted: G.wanted, time: G.time, wx: G.weather ? G.weather.save() : null, foot, vehicles: new Set(G.vehicles), myCar: G.myCar || null, ls };
  lsSet(RK, JSON.stringify({ v: 1, t: Date.now(), ls }));
  spawned = []; A.on = true; A.fly = A.god = A.nopol = false; grace = false;
  updUI();
}
function endAdmin() {
  if (!A.on || !snap) return;
  const p = G.player, s = snap;
  A.fly = A.god = A.nopol = false; grace = false;
  if (G.mpRideV && G.mpUnboard) G.mpUnboard(false);
  if (G.trainRide && G.trainOff) G.trainOff(false);
  if (p.vehicle) p.leave(true, true);
  if (p.dead) { p.dead = false; p.deadT = 0; G.hud.death(false); }
  // vehicles: the spawned ones, and owned ones fetched / bought during admin mode that were not owned before
  const types = new Set(s.garage.map(e => e.t));
  for (const v of [...G.vehicles]) if (spawned.includes(v) || (v.owned && !s.vehicles.has(v) && !types.has(v.type))) { if (G.myCar === v) G.myCar = null; removeVehicle(v); }
  if (s.myCar && G.vehicles.includes(s.myCar)) G.myCar = s.myCar;
  spawned = [];
  // money, garage, weapons (memory and the saved copies, exactly as they were)
  if (G.setMoney) G.setMoney(s.money);
  if (G.garage) { const L = G.garage.list; L.length = 0; for (const e of s.garage) L.push({ ...e }); G.garage.cd = s.cd; }
  if (G.carStyleSync) G.carStyleSync();   // owned cars in the world look like their (restored) garage entry again (js/carstyle.js)
  for (const k of Object.keys(inv.has)) delete inv.has[k]; for (const k of Object.keys(inv.mag)) delete inv.mag[k]; for (const k of Object.keys(inv.ammo)) delete inv.ammo[k];
  Object.assign(inv.has, s.inv.has); Object.assign(inv.mag, s.inv.mag); Object.assign(inv.ammo, s.inv.ammo); inv.cur = s.inv.cur; inv.reloadT = 0; inv.scoped = false;
  p.hp = s.hp; p.armor = s.armor; p.hurtAt = -99;
  for (const k of PK) lsSet(k, s.ls[k]);
  saveLoadout();
  police.clear(); if (s.wanted > 0) police.atLeast(s.wanted);
  G.time = s.time; if (s.wx && G.weather) G.weather.load(s.wx);
  putOnFoot(s.foot.x, s.foot.y, s.foot.z, s.foot.yaw); G.camYaw = s.foot.yaw; equip();
  lsSet(RK, null); snap = null; A.on = false; updUI();
}

// ---------- UI ----------
const GROUPS = [['Bilar', t => SPECS[t].kind === 'car' && !SPECS[t].klass], ['Fjällracet', t => !!SPECS[t].klass], ['Motorcykel, fyrhjuling, cykel', t => ['bike', 'quad', 'cycle'].includes(SPECS[t].kind)], ['Båtar', t => SPECS[t].kind === 'boat'], ['Flyg', t => SPECS[t].kind === 'heli' || SPECS[t].kind === 'plane']];
function build() {
  const ov = document.createElement('div'); ov.id = 'admin'; ov.className = 'overlay';
  ov.innerHTML = '<div class="panel show" id="adminp"><div class="ahead"><h2>Admin</h2><button id="ax">Stäng</button></div>'
    + '<div id="alock"><p>Lösenord</p><div class="nmrow"><input id="apw" type="password" autocomplete="off" enterkeyhint="go"><button id="apwb">Lås upp</button></div><p id="apwm" class="small"></p></div>'
    + '<div id="amain"><p class="small" id="amsg"></p><div class="agrid"><div class="asec"><h3>Teleportera</h3><canvas id="amap" width="512" height="512"></canvas><p class="small">Klicka på kartan</p><div id="aplaces"></div></div>'
    + '<div><div class="asec"><h3>Pengar</h3><button data-m="10000">+10 000 kr</button><button data-m="100000">+100 000 kr</button><button data-m="1000000">+1 000 000 kr</button></div>'
    + '<div class="asec"><h3>Fusk</h3><button id="afly">Flyg (fritt flygläge)</button><button id="agod">Odödlig</button><button id="anopol">Ingen polis</button><br><button id="aheal">Full hälsa</button><button id="aguns">Alla vapen + ammunition</button><button id="afix">Laga fordonet</button></div>'
    + '<div class="asec"><h3>Tid</h3><button data-t="7">Morgon</button><button data-t="12">Dag</button><button data-t="19">Kväll</button><button data-t="23">Natt</button></div>'
    + '<div class="asec"><h3>Väder</h3><button data-wx="clear">Klart</button><button data-wx="partly">Halvklart</button><button data-wx="overcast">Mulet</button><button data-wx="rain">Regn</button><button data-wx="storm">Åska</button><button data-wx="fog">Dimma</button>' + (GN ? '<button data-wx="snow">Snö</button>' : '') + '</div>'
    + '<div class="asec" id="aveh"><h3>Fordon</h3></div>'
    + '<div class="asec"><button id="aquit">Avsluta admin – återställ allt</button><p class="small">Stänger av allt fusk och återställer pengar, garage, vapen, hälsa, stjärnor, tid, väder och plats som när admin startade.</p></div></div></div></div></div>';
  document.body.appendChild(ov);
  const vb = $('aveh');
  for (const [name, f] of GROUPS) {
    const ts = Object.keys(SPECS).filter(f).sort((a, b) => (SPECS[a].klass || '').localeCompare(SPECS[b].klass || '', 'sv') || SPECS[a].name.localeCompare(SPECS[b].name, 'sv')); if (!ts.length) continue;
    const d = document.createElement('div'); d.className = 'agrp'; d.innerHTML = '<p class="small"></p>'; d.firstChild.textContent = name; vb.appendChild(d);
    for (const t of ts) { const b = document.createElement('button'); b.dataset.v = t; b.textContent = SPECS[t].name; if (SPECS[t].klass) b.title = SPECS[t].klass; d.appendChild(b); }
  }
  const pl = $('aplaces'); for (const [n, x, z] of places()) { const b = document.createElement('button'); b.textContent = n; b.dataset.x = x; b.dataset.z = z; pl.appendChild(b); }
  // pause menu button + HUD badge
  const pb = document.createElement('div'); pb.id = 'padmin'; pb.innerHTML = '<button id="padminb">Admin</button>'; pb.style.display = 'none'; document.querySelector('#pause .panel').appendChild(pb);
  const bd = document.createElement('div'); bd.id = 'adminbadge'; bd.textContent = 'ADMIN'; $('hud').appendChild(bd);
  const stop = e => e.stopPropagation();
  for (const t of ['click', 'pointerdown', 'mousedown', 'touchstart']) { pb.addEventListener(t, stop); ov.addEventListener(t, stop); }
  $('padminb').addEventListener('click', openPanel);
  $('ax').addEventListener('click', closePanel);
  $('apwb').addEventListener('click', tryUnlock);
  const pw = $('apw');
  pw.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); tryUnlock(); } else if (e.key === 'Escape') { e.preventDefault(); closePanel(); } });
  pw.addEventListener('keyup', stop);
  ov.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !A.on) return;
    if (b.dataset.m) { G.addMoney(+b.dataset.m); sfx.pickup(); say('+' + (+b.dataset.m).toLocaleString('sv-SE') + ' kr'); }
    else if (b.dataset.t) setTime(+b.dataset.t, b.textContent.toLowerCase());
    else if (b.dataset.wx) { if (G.weather) G.weather.set(b.dataset.wx, 8); say('Väder: ' + b.textContent.toLowerCase()); sfx.click(); }   // (js/weather.js; online only the host's counts)
    else if (b.dataset.v) spawn(b.dataset.v);
    else if (b.dataset.x) teleport(+b.dataset.x, +b.dataset.z, b.textContent);
    else if (b.id === 'afly') { setFly(!A.fly); if (A.fly) say('Flygläge på: W/S framåt/bakåt dit du tittar, A/D i sidled, mellanslag upp, Ctrl/C ner, Shift fort'); else say('Flygläge av'); }
    else if (b.id === 'agod') { A.god = !A.god; say(A.god ? 'Odödlig' : 'Odödlig av'); }
    else if (b.id === 'anopol') { A.nopol = !A.nopol; if (A.nopol) police.clear(); say(A.nopol ? 'Ingen polis' : 'Polisen tillbaka'); }
    else if (b.id === 'aheal') { const p = G.player; if (p.dead) return say('Inte när du är död'); p.hp = 100; say('Full hälsa'); }
    else if (b.id === 'aguns') allWeapons();
    else if (b.id === 'afix') repairNear();
    else if (b.id === 'aquit') {   // two taps: the first one asks
      if (performance.now() - quitT > 4000) { quitT = performance.now(); b.textContent = 'Säker? Tryck igen för att återställa allt'; setTimeout(() => { if (performance.now() - quitT >= 3900) b.textContent = QUIT; }, 4000); return; }
      quitT = -1e9; b.textContent = QUIT; endAdmin(); closePanel(); hud.msg('Admin avslutat – allt återställt'); return;
    }
    updUI();
  });
  $('amap').addEventListener('click', e => {
    if (!A.on) return; const c = e.currentTarget, r = c.getBoundingClientRect(); if (!r.width) return;
    teleport((e.clientX - r.left) / r.width * SIZE - HALF, (e.clientY - r.top) / r.height * SIZE - HALF, '');
  });
}
function drawMap() {
  const c = $('amap'); if (!c || !mapCanvas) return; const g = c.getContext('2d'), W = c.width, s = W / SIZE, p = G.player;
  g.imageSmoothingEnabled = true; g.drawImage(mapCanvas, 0, 0, W, W);
  g.font = '600 13px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3;
  for (const [t, x, z] of LABELS) { const a = (x + HALF) * s, b = (z + HALF) * s; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(t, a, b); g.fillStyle = '#fff'; g.fillText(t, a, b); }
  const x = (p.pos.x + HALF) * s, y = (p.pos.z + HALF) * s, yw = p.vehicle ? p.vehicle.yaw : p.yaw;
  g.strokeStyle = '#ffd23a'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.sin(yw) * 16, y + Math.cos(yw) * 16); g.stroke();
  g.fillStyle = '#ff3a3a'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); g.stroke();
}
function updUI() {
  const pb = $('padmin'); if (!pb) return;
  pb.style.display = allowed() ? '' : 'none';
  $('adminbadge').style.display = A.on ? 'block' : 'none';
  const u = unlocked(); $('alock').style.display = u ? 'none' : 'block'; $('amain').style.display = u ? 'block' : 'none';
  $('afly').classList.toggle('sel', A.fly); $('agod').classList.toggle('sel', A.god); $('anopol').classList.toggle('sel', A.nopol);
}
function tryUnlock() {
  const pw = $('apw'), v = pw.value; pw.value = '';
  if (sha256(SALT + v) !== DIGEST) { $('apwm').textContent = 'Fel lösenord'; sfx.click(); pw.focus(); return; }
  okMem = true; try { sessionStorage.setItem(SK, '1'); } catch (e) { /* kept in memory for this page */ }
  $('apwm').textContent = ''; pw.blur(); if (!A.on) startAdmin(); say('Admin-läge på'); drawMap(); updUI();
}
export function openPanel() {
  if (open || !allowed() || !G.started) return;
  open = true; G.adminOpen = true; G.paused = true; suspendAudio(true);
  if (hooks.touchReset) hooks.touchReset(); G.keys = {}; G.mouse.left = G.mouse.right = false;
  if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
  $('pause').style.display = 'none'; $('admin').style.display = 'flex'; $('apwm').textContent = '';
  say(''); if (unlocked()) { if (!A.on) { startAdmin(); say('Admin-läge på'); } drawMap(); }
  updUI(); $('adminp').scrollTop = 0;
  if (!unlocked() && !G.touch) $('apw').focus();
}
export function closePanel() {
  if (!open) return; open = false; G.adminOpen = false; $('admin').style.display = 'none'; const pw = $('apw'); pw.value = ''; pw.blur();
  G.paused = false; suspendAudio(false); G.keys = {};
  if (!G.touch && hooks.lockPointer) hooks.lockPointer();
}

export function initAdmin(h) {
  hooks = h || {}; build();
  const p = G.player, upd = p.update.bind(p), dmg = p.damage.bind(p);
  // cheats ride on the player's own update / damage, so every source of harm (shots, blasts, falls, crashes, other online players) is covered
  p.damage = (a, why) => { if (A.god || grace) return; dmg(a, why); };
  p.update = dt => {
    if (A.fly && (p.dead || p.vehicle || p.seq || G.mpRideV || G.trainRide)) setFly(false);
    if (A.fly) flyStep(dt); else upd(dt);
    if (grace && ((p.onGround && !p.rag && !p.rise) || p.swim || p.vehicle || p.dead)) grace = false;
    if (A.nopol && G.wanted > 0) police.clear();
  };
  for (const k of ['crime', 'atLeast', 'kill', 'wreck']) { const f = police[k]; police[k] = (...a) => A.nopol ? undefined : f(...a); }   // Ingen polis: crimes are not reported
  const prevPause = G.onPause; G.onPause = () => { if (prevPause) prevPause(); updUI(); };
  G.adminRefresh = () => { if (!allowed() && A.on) { endAdmin(); hud.msg('Admin avslutat – allt återställt'); } if (!allowed()) closePanel(); updUI(); };
  // keyboard: the open panel has it (Esc closes); K opens it while playing
  G.adminKey = e => {
    if (open) { e.preventDefault(); if (!e.repeat && e.code === 'Escape') closePanel(); return true; }
    if (e.code === 'KeyK' && !e.repeat && !G.paused && !G.shopOpen && allowed() && !e.metaKey && !e.ctrlKey) { e.preventDefault(); openPanel(); return true; }
    return false;
  };
  G.admin = { A, open: openPanel, close: closePanel, start: startAdmin, end: endAdmin, teleport, spawn, setFly, get spawned() { return spawned; }, get snap() { return snap; }, sha256 };   // (tests / console)
  updUI();
}
