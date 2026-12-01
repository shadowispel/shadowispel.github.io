// Money, shops and robberies: G.money (saved in localStorage), ground markers with signs and map icons, the shop menu,
// the workshop, selling cars and robbing shops. Interact with E on foot (or in a car at the dealer / workshop).
import { THREE, clamp } from './util.js';
import { G } from './state.js';
import { groundY } from './terrain.js';
import { pointBlocked, rayStatic, addCircle } from './collide.js';
import { WEAPONS, inv, give } from './weapons.js';
import { Vehicle, SPECS, COLORS, removeVehicle } from './vehicles.js';
import { info, vehMat } from './assets.js';
import { scareAround } from './npc.js';
import { police } from './police.js';
import { sfx, suspendAudio } from './audio.js';
import { kr } from './hud.js';

const $ = id => document.getElementById(id);
// sign: atlas cell; css: map icon colour; rob: { seconds, min, max, stars }
const TYPES = {
  gun:    { name: 'Vapenhandel', sign: 'VAPEN', bg: '#c2401c', icon: 'V', css: '#e8642c', col: 0xff7a3a },
  car:    { name: 'Bilhall', sign: 'BILHALL', bg: '#1f5fb0', icon: 'B', css: '#2f7fe0', col: 0x3a9aff },
  air:    { name: 'Flyghandlare', sign: 'FLYGHANDLARE', bg: '#14808e', icon: 'F', css: '#1aa8b8', col: 0x30e0f0 },
  repair: { name: 'Verkstad', sign: 'VERKSTAD', bg: '#5a5f66', icon: 'R', css: '#7d6ad8', col: 0xb09aff },
  kiosk:  { name: 'Kiosk', sign: 'KIOSK', bg: '#d8a316', icon: '$', css: '#d42a2a', col: 0xff3a30, rob: [5, 400, 900, 2] },
  butik:  { name: 'Butik', sign: 'BUTIK', bg: '#2f8a3e', icon: '$', css: '#d42a2a', col: 0xff3a30, rob: [5, 400, 900, 2] },
  gas:    { name: 'Bensinmack', sign: 'BENSIN', bg: '#c41e1e', icon: '$', css: '#d42a2a', col: 0xff3a30, rob: [6, 800, 1500, 3] },
  jewel:  { name: 'Juvelerare', sign: 'JUVELERARE', bg: '#5b2a7a', icon: '$', css: '#d42a2a', col: 0xff3a30, rob: [9, 3000, 5000, 3] },
  bank:   { name: 'Banken', sign: 'BANK', bg: '#16305e', icon: '$', css: '#d42a2a', col: 0xff3a30, rob: [16, 15000, 25000, 4] },
};
// Every marker sits on the pavement in front of a door (checked in the running game: walkable, not blocked, not in a lane).
// lot: where bought vehicles are parked { x0, z0, x1, z1, yaw }; sign: [x, z, yaw] puts the board on a post instead of the nearest wall.
export const PLACES = [
  { type: 'gun', name: 'Vapenhandel Gamla stan', x: -181, z: 280.9 },
  { type: 'gun', name: 'Vapenhandel Östra', x: 339, z: 512.9 },
  { type: 'gun', name: 'Vapenhandel Strandbyn', x: 100, z: 2289 },
  { type: 'car', name: 'Bilhallen Gallerian', x: -400, z: 204, lot: { x0: -500, z0: 210, x1: -332, z1: 274, yaw: 0 } },
  { type: 'car', name: 'Bilhallen Villastaden', x: -1114, z: 449.5, lot: { x0: -1142, z0: 455, x1: -1106, z1: 472, yaw: 0 } },
  { type: 'air', name: 'Flyghandlaren', x: 1222, z: 826, lot: { x0: 1300, z0: 640, x1: 1540, z1: 800, yaw: Math.PI } },
  { type: 'repair', name: 'Verkstaden Industriområdet', x: -369, z: 582 },
  { type: 'repair', name: 'Verkstaden Ökenstaden', x: 1380, z: -1279, sign: [1397, -1267, 0] },   // between the pumps under the petrol station canopy
  { type: 'kiosk', name: 'Kiosken Gamla stan', x: -77, z: 199.1 },
  { type: 'butik', name: 'Hörnbutiken', x: -285, z: 176.5 },
  { type: 'butik', name: 'Centrumbutiken', x: -389, z: 383.1 },
  { type: 'kiosk', name: 'Strandkiosken', x: 131, z: 825 },
  { type: 'butik', name: 'Kvartersbutiken', x: -181, z: 826 },
  { type: 'butik', name: 'Villabutiken', x: -1134, z: 449.5 },
  { type: 'kiosk', name: 'Glasskiosken', x: 275, z: 2342.5 },
  { type: 'butik', name: 'Vägkrogen', x: 1375, z: -1230 },
  { type: 'gas', name: 'Bensinmacken', x: 1380, z: -1293.5 },
  { type: 'jewel', name: 'Juvelerare Guldkronan', x: 235, z: 305.1 },
  { type: 'bank', name: 'Banken', x: 156, z: 306.2 },
];
// prices: weapons (refill ≈ 15 %), vehicles (selling one back pays 20 %)
const GUNS = [['pistol', 500], ['smg', 2000], ['shotgun', 2500], ['rifle', 5000], ['sniper', 9000], ['rocket', 18000], ['grenade', 400], ['armor', 1000], ['health', 300]];
export const CAR_PRICE = { van: 4000, quad: 5000, sedan: 6000, motorcycle: 8000, pickup: 9000, suv: 12000, muscle: 22000, sport: 40000 };
export const AIR_PRICE = { plane: 90000, stunt: 110000, heli: 120000, bizjet: 300000, jet: 600000, airliner: 900000 };
const REPAIR = 500, RESPRAY = 1500, COOL = 240, R_IN = 1.6, R_CAR = 4.2;
const refill = p => Math.round(p * 0.15 / 5) * 5;

let hooks = {}, shopAt = null, near = null, mode = '', ePrev = false, rob = null, robEl, robBar, robTxt, lastCar = null, visT = 0, mats = [], flashEl, money = 500, status = '';
const save = () => { try { localStorage.setItem('frizon_money', String(money)); } catch (e) { /* private mode: money just is not kept */ } };
export const robNow = () => rob;   // the robbery in progress ({ q, t, dur, ... }) or null – read by js/interiors.js
export function addMoney(n) {
  n = Math.round(n); if (!n) return; money = Math.max(0, money + n); G.money = money; save();
  flashEl.textContent = (n > 0 ? '+' : '−') + kr(Math.abs(n)).replace(' kr', ''); flashEl.className = ''; void flashEl.offsetWidth; flashEl.className = n > 0 ? 'plus' : 'minus';
}

// ---------- world: markers, signs ----------
function signAtlas() {
  const keys = Object.keys(TYPES), c = document.createElement('canvas'); c.width = 1024; c.height = 640; const g = c.getContext('2d');
  keys.forEach((k, i) => {
    const T = TYPES[k], x = (i % 2) * 512, y = (i >> 1) * 128; T.cell = i;
    g.fillStyle = '#15181c'; g.fillRect(x, y, 512, 128); g.fillStyle = T.bg; g.beginPath(); g.roundRect ? g.roundRect(x + 8, y + 8, 496, 112, 14) : g.rect(x + 8, y + 8, 496, 112); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 5; g.stroke();
    let fs = 84; g.font = `900 ${fs}px system-ui, sans-serif`; while (g.measureText(T.sign).width > 450) { fs -= 4; g.font = `900 ${fs}px system-ui, sans-serif`; }
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 6; g.fillText(T.sign, x + 256, y + 68); g.shadowBlur = 0;
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function buildWorld() {
  const tex = signAtlas(), signMat = new THREE.MeshBasicMaterial({ map: tex }), dark = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.7 });
  const board = new THREE.BoxGeometry(3.8, 1.04, 0.12), post = new THREE.CylinderGeometry(0.07, 0.07, 3.4, 6), ring = new THREE.RingGeometry(1.3, 1.45, 40).rotateX(-Math.PI / 2), disc = new THREE.CircleGeometry(1.3, 40).rotateX(-Math.PI / 2), wall = new THREE.CylinderGeometry(1.45, 1.45, 0.8, 40, 1, true).translate(0, 0.4, 0);
  const faces = {};
  for (const k in TYPES) {
    const T = TYPES[k], g = new THREE.PlaneGeometry(3.6, 0.9), uv = g.attributes.uv, u0 = (T.cell % 2) / 2, v1 = 1 - (T.cell >> 1) / 5;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * 0.5, v1 - (1 - uv.getY(i)) * 0.2);
    faces[k] = g;
    const mk = (o, side) => new THREE.MeshBasicMaterial({ color: T.col, transparent: true, opacity: o, depthWrite: false, side });
    T.m = [mk(0.5, THREE.FrontSide), mk(0.14, THREE.FrontSide), mk(0.22, THREE.DoubleSide)]; T.dim = [mk(0.14, THREE.FrontSide), mk(0.03, THREE.FrontSide), mk(0.04, THREE.DoubleSide)];
    mats.push(T);
  }
  for (const q of PLACES) {
    const T = q.T = TYPES[q.type], y = q.y = groundY(q.x, q.z), g = q.g = new THREE.Group(); g.position.set(q.x, y + 0.03, q.z);
    q.parts = [new THREE.Mesh(ring, T.m[0]), new THREE.Mesh(disc, T.m[1]), new THREE.Mesh(wall, T.m[2])]; for (const m of q.parts) { m.renderOrder = 2; g.add(m); }
    G.scene.add(g);
    // sign: on the nearest wall (wide enough to be a building, not a lamp post), else on two posts behind the marker
    const s = new THREE.Group(); let best = 99, bx = 0, bz = 0;
    for (let k = 0; k < 24 && !q.sign; k++) {
      const a = k / 24 * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a), d = rayStatic(q.x, y + 2.2, q.z, dx, 0, dz, 8, 0.2); if (d >= 8 || d >= best) continue;
      const hx = q.x + dx * (d + 0.3), hz = q.z + dz * (d + 0.3); if (!pointBlocked(hx + dz * 1.3, y + 2.2, hz - dx * 1.3) || !pointBlocked(hx - dz * 1.3, y + 2.2, hz + dx * 1.3)) continue;
      best = d; bx = dx; bz = dz;
    }
    const face = new THREE.Mesh(faces[q.type], signMat), bd = new THREE.Mesh(board, dark); face.position.z = 0.065; s.add(bd, face);
    if (best < 99) { const wx = q.x + bx * (best + 0.3), wz = q.z + bz * (best + 0.3); s.position.set(q.x + bx * (best - 0.12), y + (pointBlocked(wx, y + 4.4, wz) ? 3.7 : 2.4), q.z + bz * (best - 0.12)); s.rotation.y = Math.atan2(-bx, -bz); }   // above the door (lower on a small kiosk)
    else {
      const [sx, sz, sy] = q.sign || [q.x + 2.2, q.z, Math.PI / 2]; s.position.set(sx, groundY(sx, sz) + 3.1, sz); s.rotation.y = sy;
      for (const o of [-1.5, 1.5]) { const p = new THREE.Mesh(post, dark); p.position.set(o, -1.4, -0.12); s.add(p); addCircle(sx + Math.cos(sy) * o, sz - Math.sin(sy) * o, 0.15, groundY(sx, sz) + 3.6); }
      const back = new THREE.Mesh(faces[q.type], signMat); back.rotation.y = Math.PI; back.position.z = -0.065; s.add(back);
    }
    s.updateMatrixWorld(true); s.matrixAutoUpdate = false; s.traverse(o => { o.matrixAutoUpdate = false; }); G.scene.add(s); q.signObj = s;
    q.cool = 0;
    // hint lines, built once (no strings per frame)
    q.hShop = [q.name + ' · E – handla', q.name + ' · tryck HANDLA'];
    if (T.rob) { const st = ' (larmet ger ' + '★'.repeat(T.rob[3]) + ')'; q.hRob = [q.name + ' · E – råna' + st, q.name + ' · tryck RÅNA' + st]; q.hGun = q.name + ' · du behöver ett skjutvapen för att råna'; q.hCool = q.name + ' · nyss rånad – kom tillbaka senare'; }
    if (q.type === 'car') q.hSell = [q.name + ' · E – sälj bilen eller köp', q.name + ' · tryck HANDLA för att sälja'];
    if (q.type === 'repair') { q.hSpray = [q.name + ' · E – lacka om och bli av med stjärnorna (' + kr(RESPRAY) + ')', q.name + ' · tryck LACKA OM (' + kr(RESPRAY) + ')']; q.hRep = [q.name + ' · E – laga fordonet (' + kr(REPAIR) + ')', q.name + ' · tryck REPARERA (' + kr(REPAIR) + ')']; q.hFull = q.name + ' · fordonet är helt'; q.hFoot = q.name + ' · kör hit ett skadat fordon'; }
  }
}

// ---------- vehicles for sale: a free spot next to the dealer ----------
const isAir = t => SPECS[t].kind === 'heli' || SPECS[t].kind === 'plane';
const radiusOf = (type, spec = SPECS[type]) => isAir(type) ? Math.max(info[spec.model].size.x, info[spec.model].size.z) / 2 + 1 : spec.r + 0.4;
function spotFree(type, x, z, yaw) {
  const R = radiusOf(type), y = groundY(x, z), q = G.player.pos;
  if (y < -0.5 || Math.abs(y - groundY(x + 2, z + 2)) > 0.6) return false;
  if (Math.hypot(q.x - x, q.z - z) < R + 1.5) return false;
  for (const v of G.vehicles) { if (v.destroyed) continue; if (Math.hypot(v.pos.x - x, v.pos.z - z) < R + radiusOf(v.type, v.spec) + 0.6) return false; }
  const sy = Math.sin(yaw), cy = Math.cos(yaw), hx = isAir(type) ? R : 1.3, hz = isAir(type) ? R : 3;
  for (let a = -1; a <= 1; a += 0.5) for (let b = -1; b <= 1; b += 0.5) { const lx = a * hx, lz = b * hz, px = x + cy * lx + sy * lz, pz = z - sy * lx + cy * lz; for (const h of [0.6, 2.4]) if (pointBlocked(px, groundY(px, pz) + h, pz)) return false; if (Math.abs(groundY(px, pz) - y) > 1.2) return false; }
  return true;
}
function findSpot(q, type) {
  const L = q.lot, step = isAir(type) ? 6 : 3; let best = null, bd = 1e9;
  for (let x = L.x0; x <= L.x1; x += step) for (let z = L.z0; z <= L.z1; z += step) { const d = Math.hypot(x - q.x, z - q.z); if (d < bd && spotFree(type, x, z, L.yaw)) { bd = d; best = [x, z]; } }
  return best;
}
function buyVehicle(q, type, price) {
  const s = findSpot(q, type); if (!s) { status = 'Ingen ledig plats just nu – flytta på något fordon'; return; }
  const v = new Vehicle(type, s[0], s[1], q.lot.yaw, isAir(type) ? undefined : COLORS[Math.random() * COLORS.length | 0]); v.bought = G.now; v.place(); G.vehicles.push(v);
  addMoney(-price); sfx.pickup(); status = 'Köpt: ' + SPECS[type].name + ' – ' + (isAir(type) ? 'den står på plattan' : 'den står på parkeringen');
}

// ---------- the shop menu (pauses the game) ----------
let rows = [];
function sellable(q) {
  if (q.type !== 'car') return null; const p = G.player;
  const v = p.vehicle && Math.hypot(p.pos.x - q.x, p.pos.z - q.z) < R_CAR + 2 ? p.vehicle : lastCar && G.vehicles.includes(lastCar) && !lastCar.driver && Math.hypot(lastCar.pos.x - q.x, lastCar.pos.z - q.z) < 16 ? lastCar : null;
  return v && !v.destroyed && CAR_PRICE[v.type] && !v.cop ? v : null;
}
function menuRows(q) {
  const p = G.player, R = [];
  if (q.type === 'gun') for (const [k, price] of GUNS) {
    if (k === 'armor') R.push({ name: 'Skyddsväst', price, note: p.armor >= 100 ? 'du har redan en hel' : '', off: p.armor >= 100, buy: () => { p.armor = 100; } });
    else if (k === 'health') R.push({ name: 'Förbandslåda', price, note: p.hp >= 100 ? 'du är oskadd' : 'full hälsa', off: p.hp >= 100, buy: () => { p.hp = 100; } });
    else {
      const w = WEAPONS[k], own = inv.has[k], full = own && inv.ammo[k] >= w.max;
      if (w.thrown) R.push({ name: w.name, price, note: (own ? inv.ammo[k] : 0) + ' / ' + w.max + (full ? ' – fullt' : ' · styck'), off: full, buy: () => give(k, !!own, 1) });
      else if (own) R.push({ name: w.name + ' – ammunition', price: refill(price), note: full ? 'fullt' : '+' + w.give + ' skott (' + (inv.mag[k] + inv.ammo[k]) + ' nu)', off: full, buy: () => give(k, true) });
      else R.push({ name: w.name, price, note: 'med ' + w.give + ' skott', buy: () => give(k, false) });
    }
  }
  else if (q.type === 'car' || q.type === 'air') {
    const P = q.type === 'car' ? CAR_PRICE : AIR_PRICE;
    for (const t in P) R.push({ name: SPECS[t].name, price: P[t], note: q.type === 'air' || SPECS[t].kind === 'car' ? '' : SPECS[t].kind === 'bike' ? 'tvåhjulig' : 'terräng', buy: () => buyVehicle(q, t, P[t]), self: true });
    const v = sellable(q);
    if (v) { const rec = v.bought && G.now - v.bought < 60; R.unshift({ name: 'Sälj ' + v.spec.name.toLowerCase(), price: -Math.round(CAR_PRICE[v.type] * 0.2), note: rec ? 'nyss köpt – går inte att sälja än' : 'bilhallen köper den för 20 %', off: rec, sell: v }); }
  }
  return R;
}
function render() {
  const q = shopAt; rows = menuRows(q);
  $('shopt').textContent = q.name; $('shopm').textContent = status || 'Du har ' + kr(money); $('shopm').className = status ? 'small st' : 'small';
  const list = $('shoplist'); list.textContent = '';
  rows.forEach((r, i) => {
    const b = document.createElement('button'), sell = r.price < 0, poor = !sell && r.price > money, off = r.off || poor;
    b.className = 'row' + (off ? ' off' : '') + (sell ? ' sell' : ''); b.dataset.i = i;
    b.innerHTML = '<span></span><b></b><small></small>'; b.children[0].textContent = r.name; b.children[1].textContent = (sell ? '+' : '') + kr(Math.abs(r.price)); b.children[2].textContent = poor && !r.off ? 'för lite pengar' : r.note || '';
    list.appendChild(b);
  });
}
function buy(i) {
  const r = rows[i], p = G.player; if (!r || !shopAt) return; status = '';
  if (r.sell) { const v = r.sell; if (r.off || !G.vehicles.includes(v)) return; if (p.vehicle === v) p.leave(true, true); removeVehicle(v); if (lastCar === v) lastCar = null; addMoney(-r.price); sfx.pickup(); status = 'Sålde ' + v.spec.name.toLowerCase() + ' för ' + kr(-r.price); render(); return; }
  if (r.off || r.price > money) { sfx.click(); return; }
  if (r.self) r.buy(); else { r.buy(); addMoney(-r.price); sfx.pickup(); status = 'Köpt: ' + r.name; }
  render();
}
function openShop(q) {
  shopAt = q; status = ''; G.shopOpen = true; G.paused = true; suspendAudio(true);
  if (hooks.touchReset) hooks.touchReset(); G.keys = {}; G.mouse.left = G.mouse.right = false;
  if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
  render(); $('shop').style.display = 'flex';
}
export function closeShop() {
  if (!G.shopOpen) return; $('shop').style.display = 'none'; shopAt = null; G.shopOpen = false; G.paused = false; suspendAudio(false); G.keys = {}; ePrev = false;
  if (!G.touch && hooks.lockPointer) hooks.lockPointer();
}

// ---------- interaction ----------
function firearm() { const w = WEAPONS[inv.cur]; return !w.melee && !w.thrown && inv.has[inv.cur]; }
function interact() {
  const q = near, p = G.player; if (!q) return;
  if (mode === 'shop' || mode === 'sell') openShop(q);
  else if (mode === 'repair') {
    const v = p.vehicle; if (!v) return;
    if (G.wanted > 0) {   // a new coat of paint: the police no longer recognise the car, as long as none of them is watching
      if (police.seen) { G.hud.msg('Polisen ser dig – skaka av dem först'); sfx.click(); return; }
      if (money < RESPRAY) { G.hud.msg('Omlackering kostar ' + kr(RESPRAY) + ' – du har för lite pengar'); sfx.click(); return; }
      if (!police.respray()) return;
      let c = v.color; while (c === v.color) c = COLORS[Math.random() * COLORS.length | 0];
      v.color = c; const m = vehMat(c); v.group.traverse(o => { if (o.isMesh && o.userData.veh) o.material = m; });
      v.repair(); addMoney(-RESPRAY); sfx.pickup(); G.hud.msg('Omlackad och lagad – polisen har tappat spåret'); return;
    }
    if (v.hp >= v.maxHp && !v.dentGeos) { G.hud.msg('Fordonet är redan helt'); return; }
    if (money < REPAIR) { G.hud.msg('Lagning kostar ' + kr(REPAIR) + ' – du har för lite pengar'); sfx.click(); return; }
    v.repair(); addMoney(-REPAIR); sfx.pickup(); G.hud.msg(v.spec.name + ' lagad');
  } else if (mode === 'rob') {
    const T = q.T, [dur, a, b, st] = T.rob;
    rob = { q, t: 0, dur, total: Math.round((a + Math.random() * (b - a)) / 10) * 10, paid: 0, steps: Math.round(dur) };
    q.cool = G.now + COOL; robEl.style.display = 'block'; robBar.style.width = '0%'; police.atLeast(st); scareAround(q, 45); sfx.star(); G.hud.msg('Rån! Stanna i markeringen tills påsen är full');
  }
}
function endRob(why) {
  const r = rob; rob = null; robEl.style.display = 'none';
  G.hud.msg(why === 'done' ? 'Rånet lyckades: ' + kr(r.paid) : r.paid > 0 ? 'Du drog med ' + kr(r.paid) : 'Rånet avbröts');
}
function updateRob(dt) {
  const r = rob, p = G.player, q = r.q;
  if (p.dead) { endRob(); return; }
  if (p.vehicle || Math.hypot(p.pos.x - q.x, p.pos.z - q.z) > 4) { endRob(); return; }
  r.t += dt; const k = Math.min(1, r.t / r.dur), due = Math.round(r.total * Math.floor(k * r.steps + 1e-6) / r.steps);
  if (due > r.paid) { addMoney(due - r.paid); r.paid = due; sfx.click(); }
  robBar.style.width = (k * 100).toFixed(1) + '%'; robTxt.textContent = 'Rånar ' + q.T.name.toLowerCase() + ' · ' + kr(r.paid);
  if (k >= 1) endRob('done');
}

export function initEconomy(h) {
  hooks = h || {};
  try { const s = localStorage.getItem('frizon_money'); if (s !== null && isFinite(+s)) money = Math.max(0, Math.round(+s)); } catch (e) { /* no storage */ }
  G.money = money; G.addMoney = addMoney; G.closeShop = closeShop; G.places = PLACES; flashEl = $('mflash'); robEl = $('rob'); robBar = $('robbar'); robTxt = $('robtxt');
  G.onRespawn = () => { const bill = Math.min(2000, Math.round(money * 0.1)); if (rob) endRob(); if (bill > 0) { addMoney(-bill); G.hud.msg('Du vaknade på sjukhuset · räkning ' + kr(bill)); } };
  const prevEnter = G.onEnterVehicle; G.onEnterVehicle = v => { if (prevEnter) prevEnter(v); lastCar = v; };
  buildWorld();
  $('shoplist').addEventListener('click', e => { const b = e.target.closest('button.row'); if (b) buy(+b.dataset.i); });
  $('shopx').addEventListener('click', e => { e.stopPropagation(); closeShop(); });
}

export function updateEconomy(dt) {
  const p = G.player, v = p.vehicle, foot = !v && !p.seq && !p.dead && !p.down && !p.swim && !p.chute && !p.freefall;
  const ground = v && (v.kind === 'car' || v.kind === 'bike' || v.kind === 'quad') && v.speed < 4;
  // markers: pulse, fade while recently robbed, hide far away
  const pulse = 0.38 + 0.14 * Math.sin(G.now * 3); for (const T of mats) T.m[0].opacity = pulse;
  visT -= dt; const doVis = visT <= 0; if (doVis) visT = 0.3;
  near = null; mode = ''; let bd = 1e9;
  for (const q of PLACES) {
    const d = Math.hypot(q.x - p.pos.x, q.z - p.pos.z);
    if (doVis) { q.g.visible = d < 220; q.signObj.visible = d < 450; const dim = q.cool > G.now; if (q.dimmed !== dim) { q.dimmed = dim; const M = dim ? q.T.dim : q.T.m; q.parts.forEach((m, i) => { m.material = M[i]; }); } }
    if (d > R_CAR + 2 || d > bd || Math.abs(p.pos.y - q.y) > 2.5) continue;
    if (foot && d < R_IN) { bd = d; near = q; mode = q.T.rob ? 'rob' : q.type === 'repair' ? 'info' : 'shop'; }
    else if (ground && d < R_CAR && q.type === 'repair') { bd = d; near = q; mode = 'repair'; }
    else if (ground && d < R_CAR && q.type === 'car') { bd = d; near = q; mode = 'sell'; }
  }
  if (rob) { updateRob(dt); near = null; mode = ''; }
  // hint line + touch button label
  let hint = '', act = ''; const ti = G.touch ? 1 : 0;
  if (rob) hint = 'Rånar – stanna kvar tills påsen är full';
  else if (mode === 'shop') { hint = near.hShop[ti]; act = 'HANDLA'; }
  else if (mode === 'sell') { hint = near.hSell[ti]; act = 'HANDLA'; }
  else if (mode === 'info') hint = near.hFoot;
  else if (mode === 'repair') { const full = v.hp >= v.maxHp && !v.dentGeos; if (G.wanted > 0) { hint = near.hSpray[ti]; act = 'LACKA OM'; } else { hint = full ? near.hFull : near.hRep[ti]; act = full ? '' : 'REPARERA'; } }
  else if (mode === 'rob') { if (near.cool > G.now) hint = near.hCool; else if (!firearm()) hint = near.hGun; else { hint = near.hRob[ti]; act = 'RÅNA'; } }
  G.econHint = hint; G.econAct = act;
  const e = !!G.keys.KeyE, air = v && (v.kind === 'heli' || v.kind === 'plane');
  if (e && !ePrev && !air && act) interact();
  ePrev = e;
}
