// Touch controls for phones and tablets: a floating stick on the left half, drag-to-look on the right half and
// context-sensitive buttons. Everything is written into G.keys / G.mouse (plus the analogue stick in G.axis), so the
// game reads touch exactly like keyboard + mouse. Active on touch devices, or when the player picks "Mobil" as the device.
import { G } from './state.js';
import { WEAPONS, inv, reload } from './weapons.js';
import { ICONS, openWheel, closeWheel, wheelAim } from './wheel.js';
import { hud } from './hud.js';

export const touch = { on: false };
const $ = id => document.getElementById(id);
const ptr = new Map(), rel = new Set(), btns = [], DEF = {};
let root, stickEl, knobEl, wIcon, hooks = {}, ctx = '', sig = '', aimOn = false, fireRel = false, u = 50, curIcon = '', stick = null;

// slots are fixed spots in the bottom-right cluster (see #touch [data-slot] in style.css); a button shows in the contexts it has a slot for
const DEFS = [
  { id: 'fire', label: 'SKJUT', slots: { foot: 'A', car: 'D', heli: 'C', ride: 'D' }, when: s => s.c === 'foot' || s.gun, cls: 'red' },
  { id: 'jump', label: 'HOPPA', k: 'Space', slots: { foot: 'B', train: 'B' } },
  { id: 'aim', label: 'SIKTA', slots: { foot: 'C' }, when: s => !s.w.melee },
  { id: 'reload', label: 'LADDA', slots: { foot: 'D', car: 'G', ride: 'G' }, when: s => s.ranged && (s.c === 'foot' || s.gun) },
  { id: 'weapon', icon: true, slots: { foot: 'E', car: 'E', heli: 'E', ride: 'E' } },
  { id: 'enter', label: 'KÖR', k: 'KeyF', slots: { foot: 'F', swim: 'F' }, when: s => !!s.near, cls: 'pill gold' },
  { id: 'exit', label: 'KLIV UR', k: 'KeyF', slots: { car: 'F', heli: 'F', plane: 'F', ride: 'F', train: 'F' }, cls: 'pill' },
  { id: 'gas', label: 'GAS', k: 'KeyW', slots: { car: 'A' }, cls: 'green' },
  { id: 'brake', label: 'BROMS', sub: 'back', k: 'KeyS', slots: { car: 'B' } },
  { id: 'hb', label: 'HAND-<br>BROMS', k: 'Space', slots: { car: 'C' }, when: s => s.vk !== 'boat' && s.vk !== 'cycle' },   // boats and bicycles have no handbrake
  { id: 'up', label: '▲<br>UPP', k: 'Space', slots: { heli: 'A' }, cls: 'green' },
  { id: 'down', label: '▼<br>NER', k: 'KeyC', slots: { heli: 'B' } },
  { id: 'left', label: '◀', k: 'KeyQ', slots: { heli: 'G', plane: 'G' }, subs: { heli: 'sidled', plane: 'roder' } },
  { id: 'right', label: '▶', k: 'KeyE', slots: { heli: 'D', plane: 'D' }, subs: { heli: 'sidled', plane: 'roder' } },
  { id: 'thrup', label: 'GAS +', k: 'KeyW', slots: { plane: 'A' }, cls: 'green' },
  { id: 'thrdn', label: 'GAS −', sub: 'broms', k: 'KeyS', slots: { plane: 'B' } },
  { id: 'act', label: 'HANDLA', k: 'KeyE', slots: { foot: 'H', car: 'H' }, when: s => !!s.act, cls: 'pill gold' },   // shops, robberies, workshop (js/economy.js)
  { id: 'rocket', label: 'RAKET', slots: { heli: 'H' }, when: s => !!s.arm, cls: 'pill red' },   // the armed helicopter's rockets (right mouse)
  { id: 'chute', label: 'FALL-<br>SKÄRM', k: 'Space', slots: { fall: 'A' }, cls: 'gold' },
];
for (const d of DEFS) DEF[d.id] = d;

// Which device: 'auto' (a touch screen gets the touch controls), 'pc' (always mouse + keyboard with a locked pointer, e.g. a phone
// in Samsung DeX or with a mouse attached) or 'touch' (always the touch controls). Picked in the start and pause menus, saved in
// localStorage['frizon_device']; ?device=pc|touch (or the older ?touch) overrides it for one visit.
const DEVS = ['auto', 'pc', 'touch'];
let mode = 'auto', sawTouch = false, built = false;
export const deviceMode = () => mode;
export function setDevice(m) { if (!DEVS.includes(m)) return; mode = m; try { localStorage.setItem('frizon_device', m); } catch (e) { /* private mode */ } apply(); if (hooks.onChange) hooks.onChange(); }
function apply() { if (mode === 'touch' || (mode === 'auto' && (sawTouch || matchMedia('(pointer: coarse)').matches))) enable(); else disable(); }
export function initTouch(h) {
  hooks = h || {};
  const q = new URLSearchParams(location.search), d = q.get('device');
  let saved = null; try { saved = localStorage.getItem('frizon_device'); } catch (e) { /* private mode */ }
  mode = DEVS.includes(d) ? d : q.has('touch') ? 'touch' : DEVS.includes(saved) ? saved : 'auto';
  addEventListener('touchstart', () => { if (sawTouch) return; sawTouch = true; if (mode === 'auto') { apply(); if (hooks.onChange) hooks.onChange(); } }, { passive: true });
  apply();
}
function enable() {
  if (touch.on) return; touch.on = true; G.touch = true; if (!G.axis) G.axis = { x: 0, y: 0 };
  document.documentElement.classList.add('touch');
  if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
  sig = '';
  if (!built) {
    built = true; build(); addEventListener('resize', sizeUp);
    // no page scrolling, rubber banding, pinch zoom, double-tap zoom or long-press menus (only while the touch controls are on)
    const stop = e => { if (touch.on) e.preventDefault(); };
    document.addEventListener('touchmove', e => { if (touch.on && !(e.target.closest && e.target.closest('#shoplist, #glist, #pause .panel, #menu .panel, #adminp, #ccbody, #csbody'))) e.preventDefault(); }, { passive: false });   // (the dealer's and the garage's lists, the pause and start menus, the admin panel, the character creator and the car customizer scroll)
    document.addEventListener('gesturestart', stop); document.addEventListener('dblclick', stop);
  }
  sizeUp();
  if (hooks.onEnable) hooks.onEnable();
}
// back to mouse + keyboard: let go of everything the touch buttons held and hide them (html.touch drives all the touch styling)
function disable() {
  if (!touch.on) return;
  if (G.wheelOpen) closeWheel(false);
  touchReset(); for (const d of DEFS) if (d.k) G.keys[d.k] = false; G.keys.ShiftLeft = false; aimOn = false; G.mouse.right = false;
  touch.on = false; G.touch = false;
  document.documentElement.classList.remove('touch'); if (root) root.classList.remove('wheel');
}
function sizeUp() { u = Math.max(44, Math.min(74, Math.min(innerWidth, innerHeight) * 0.125)); document.documentElement.style.setProperty('--u', u + 'px'); }

function build() {
  root = document.createElement('div'); root.id = 'touch';
  root.innerHTML = '<div id="tstick"><i id="tknob"></i></div><div id="tsys"><b data-b="pause">❚❚</b><b data-b="zout" class="mz">−</b><b data-b="map">KARTA</b><b data-b="zin" class="mz">+</b><b data-b="view">VY</b><b data-b="help">?</b><b data-b="style">LACK</b></div><div id="twhint">Tryck på ett vapen · mitten stänger</div>';
  for (const d of DEFS) {
    const e = document.createElement('div'); e.className = 'tb' + (d.cls ? ' ' + d.cls : ''); e.dataset.b = d.id; e.style.display = 'none';
    e.innerHTML = (d.icon ? '<svg viewBox="0 0 64 32"><path/></svg>' : '') + '<span>' + (d.label || '') + '</span><small>' + (d.sub || '') + '</small>';
    root.appendChild(e); btns.push({ d, e, lab: e.querySelector('span'), sub: e.querySelector('small') });
  }
  $('c').after(root); stickEl = $('tstick'); knobEl = $('tknob'); wIcon = root.querySelector('[data-b=weapon] path');
  root.addEventListener('pointerdown', down);
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  root.addEventListener('touchstart', e => e.preventDefault(), { passive: false });   // no synthetic mouse events, callouts or magnifier
  root.addEventListener('contextmenu', e => e.preventDefault());
}

const lookK = () => (2 * Math.PI / innerWidth) / 0.0024;   // a swipe across half the screen turns the camera ~180°
const wheelR0 = () => Math.min(innerWidth, innerHeight) * 0.72 * 82 / 420;   // inner radius of the SVG wheel on screen
const held = (f) => { for (const q of ptr.values()) if (f(q)) return true; return false; };

function down(e) {
  if (!G.started || G.paused) return;
  e.preventDefault();
  const b = e.target.closest ? e.target.closest('[data-b]') : null, id = b && b.dataset.b;
  if (hud.helpOpen()) { hud.toggleHelp(); if (id === 'help') return; }
  const p = { id, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, el: b, role: '' };
  ptr.set(e.pointerId, p);
  if (G.wheelOpen) { p.role = 'wheel'; p.el = null; aimWheel(p); return; }
  if (!b) { if (e.clientX < innerWidth * 0.5 && !stick) startStick(p); else p.role = 'look'; return; }
  b.classList.add('on'); G.keys.used = true;
  const d = DEF[id];
  if (id === 'fire') { p.role = 'fire'; G.mouse.left = true; fireRel = false; }
  else if (d && d.k) { p.role = 'key'; p.k = d.k; G.keys[d.k] = true; rel.delete(d.k); }
  else if (id === 'rocket') { p.role = 'rkt'; G.mouse.right = true; }
  else if (id === 'weapon') { p.role = 'wheelbtn'; openWheel(); root.classList.toggle('wheel', !!G.wheelOpen); }
  else {
    p.role = 'tap';
    if (id === 'aim') aimOn = !aimOn;
    else if (id === 'reload') reload();
    else if (id === 'map') hud.toggleMap();
    else if (id === 'zin' || id === 'zout') hud.zoomMap(id === 'zin' ? 1 : -1);
    else if (id === 'help') hud.toggleHelp();
    else if (id === 'view' && hooks.toggleView) hooks.toggleView();   // first / third person
    else if (id === 'pause' && hooks.setPaused) hooks.setPaused(true);
    else if (id === 'style' && G.openCarStyle) { touchReset(); G.openCarStyle('game'); }   // the car customizer (js/carstyle.js)
  }
}
function move(e) {
  const p = ptr.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (G.paused) return;
  if (p.role === 'stick') moveStick(p);
  else if (p.role === 'look' || p.role === 'fire') { const k = lookK(); G.mouse.dx += dx * k; G.mouse.dy += dy * k; }   // fire keeps aiming while held
  else if (p.role === 'wheel') aimWheel(p);
  else if (p.role === 'wheelbtn' && G.wheelOpen && Math.hypot(p.x - p.x0, p.y - p.y0) > 30) { p.role = 'wheel'; aimWheel(p); }   // press the weapon button and slide onto a weapon
}
function up(e) {
  const p = ptr.get(e.pointerId); if (!p) return; ptr.delete(e.pointerId);
  if (p.el) p.el.classList.remove('on');
  if (p.role === 'stick') endStick();
  else if (p.role === 'fire') fireRel = true;
  else if (p.role === 'rkt') G.mouse.right = false;   // released after the next step, so even a very short tap fires once
  else if (p.role === 'key') { if (!held(q => q.k === p.k)) rel.add(p.k); }
  else if (p.role === 'wheel' && G.wheelOpen) { closeWheel(Math.hypot(p.x - innerWidth / 2, p.y - innerHeight / 2) > wheelR0()); root.classList.remove('wheel'); }   // the centre cancels
}
function aimWheel(p) { wheelAim(p.x - innerWidth / 2, p.y - innerHeight / 2); }

// ---------- floating stick ----------
function startStick(p) {
  p.role = 'stick'; const R = u * 1.3;
  stick = { cx: Math.max(p.x, R * 0.8), cy: Math.min(Math.max(p.y, R * 0.8), innerHeight - R * 0.8), rx: 0, ry: 0 };
  stickEl.classList.add('act'); moveStick(p);
}
function moveStick(p) {
  const R = u * 1.3, M = R * 1.35; let dx = p.x - stick.cx, dy = p.y - stick.cy, l = Math.hypot(dx, dy);
  if (l > M) { const k = (l - M) / l; stick.cx += dx * k; stick.cy += dy * k; dx -= dx * k; dy -= dy * k; l = M; }   // the base follows a finger that slides away
  stickEl.style.left = stick.cx + 'px'; stickEl.style.top = stick.cy + 'px';
  const kl = l > 0 ? Math.min(l, R) / l : 0; knobEl.style.transform = `translate(${dx * kl}px, ${dy * kl}px)`;
  stick.rx = dx / R; stick.ry = -dy / R; applyAxis();
}
function endStick() { stick = null; stickEl.classList.remove('act'); stickEl.style.left = stickEl.style.top = ''; knobEl.style.transform = ''; applyAxis(); }
function applyAxis() {
  const a = G.axis; if (!a) return;
  if (!stick) { a.x = a.y = 0; G.keys.ShiftLeft = false; return; }
  let x = stick.rx, y = stick.ry; const l = Math.hypot(x, y), DZ = 0.12;
  if (l < DZ) x = y = 0; else { const k = Math.min(1, (l - DZ) / (1 - DZ)) / l; x *= k; y *= k; }
  if (ctx === 'plane') { x *= Math.abs(x); y *= Math.abs(y); }   // flight: finer control around the centre
  a.x = x; a.y = y;
  G.keys.ShiftLeft = ctx === 'foot' && l >= 1;   // pushed to the edge: sprint (Shift means "down" in the helicopter, so only on foot)
}

// ---------- per step: deferred releases and the context-sensitive layout ----------
export function touchUpdate() {
  if (!root) return;
  for (const k of rel) G.keys[k] = false; rel.clear();
  if (fireRel) { fireRel = false; if (!held(q => q.role === 'fire')) G.mouse.left = false; }
  const p = G.player, v = p.vehicle;
  const c = p.dead || p.down ? 'down' : p.seq ? 'busy' : G.trainRide ? 'train' : G.mpRideV ? 'ride' : v ? (v.kind === 'heli' || v.kind === 'plane' ? v.kind : 'car') : p.chute ? 'chute' : p.freefall ? 'fall' : p.swim ? 'swim' : 'foot';
  const near = c === 'foot' || c === 'swim' ? (c === 'foot' && G.trainNear) || p.nearestVehicle() || G.mpRideNear || null : null, vk = v ? v.kind : '', w = WEAPONS[inv.cur], gun = (c === 'car' || c === 'heli' || c === 'ride') && (inv.cur === 'pistol' || inv.cur === 'smg') || !!(v && v.spec.arm);   // (mpRideNear: another online player's vehicle to ride along in, js/online.js)
  const ranged = !w.melee && !w.thrown, act = c === 'foot' || c === 'car' ? G.econAct || '' : '';
  if (c !== 'foot') aimOn = false;
  if (!held(q => q.role === 'rkt')) G.mouse.right = aimOn;
  if (c !== ctx) { ctx = c; applyAxis(); }
  const s = [c, near ? (near.driver ? 's' : 'k') + near.spec.name : '', gun, ranged, inv.cur, !!G.wheelOpen, act, vk, !!(v && v.spec.arm)].join('|');
  if (s !== sig) { sig = s; layout({ c, near, gun, ranged, w, act, vk, arm: !!(v && v.spec.arm) }); }
  if (curIcon !== inv.cur) { curIcon = inv.cur; wIcon.setAttribute('d', ICONS[inv.cur] || ''); }
  root.querySelector('[data-b=aim]').classList.toggle('lit', aimOn);
  root.classList.toggle('map', hud.mapOpen()); root.classList.toggle('csok', !!G.carStyleOk);   // the + / − zoom buttons beside KARTA
  if (!root.classList.contains('live')) root.classList.add('live');
}
function layout(s) {
  root.classList.toggle('wheel', !!G.wheelOpen);
  for (const b of btns) {
    const d = b.d, slot = d.slots[s.c], show = !!slot && (!d.when || d.when(s));
    b.e.style.display = show ? '' : 'none'; if (show) b.e.dataset.slot = slot;
    if (d.subs) b.sub.textContent = d.subs[s.c] || '';
  }
  if (s.act) { const b = btns.find(q => q.d.id === 'act'); b.lab.textContent = s.act; b.e.classList.toggle('red', s.act === 'RÅNA'); b.e.classList.toggle('gold', s.act !== 'RÅNA'); }
  if (s.c === 'car') { const g = btns.find(q => q.d.id === 'gas'), b = btns.find(q => q.d.id === 'brake'); g.lab.textContent = s.vk === 'cycle' ? 'TRAMPA' : 'GAS'; b.lab.textContent = s.vk === 'boat' ? 'BACK' : 'BROMS'; b.sub.textContent = s.vk === 'cycle' || s.vk === 'boat' ? '' : 'back'; }
  if (s.near) { const b = btns.find(q => q.d.id === 'enter'); b.lab.textContent = s.near.train ? 'KLIV PÅ' : s.near.ride ? 'ÅK MED' : s.near.driver ? 'SNO' : 'KÖR'; b.sub.textContent = s.near.ride ? s.near.spec.name : (s.near.spec.klass ? s.near.spec.name : s.near.spec.name.toLowerCase()); }
  btns.find(q => q.d.id === 'exit').lab.textContent = s.c === 'train' ? 'KLIV AV' : 'KLIV UR'; btns.find(q => q.d.id === 'jump').lab.textContent = s.c === 'train' ? 'TAKET' : 'HOPPA';   // on board a train (js/train.js)
}

// let go of everything (pause, lost focus)
export function touchReset() {
  if (!root) return;
  for (const p of ptr.values()) if (p.el) p.el.classList.remove('on');
  ptr.clear(); rel.clear(); fireRel = false; if (stick) endStick();
  G.mouse.left = false; if (G.axis) G.axis.x = G.axis.y = 0;
}

// fullscreen + landscape lock on start; both are refused on some browsers (iOS Safari) and that is fine
export function goFullscreen() {
  if (navigator.userActivation && !navigator.userActivation.isActive) return;   // ?autostart: no tap, no fullscreen
  const de = document.documentElement, rq = de.requestFullscreen || de.webkitRequestFullscreen;
  const lock = () => { try { const o = screen.orientation; if (o && o.lock) o.lock('landscape').catch(() => {}); } catch (e) { /* not supported */ } };
  try { const pr = rq && rq.call(de, { navigationUI: 'hide' }); if (pr && pr.then) pr.then(lock, () => {}); else lock(); } catch (e) { /* refused */ }
}
