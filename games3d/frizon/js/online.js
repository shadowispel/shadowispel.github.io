// Flerspelarläge (bara på Spelhallen, games3d/<id>/): alla som spelar samtidigt hamnar automatiskt i samma publika rum via
// sajtens engine/net.js (WebRTC peer-to-peer, signalering via Nostr, ingen server). Delad närvaro: man ser och påverkar
// varandra (avatarer, fordonet man kör, skott, explosioner, träffar). Fotgängare, trafik, polis, efterlysning, pengar,
// upplockningar, parkerade fordon och rån är lokala för varje spelare och synkas inte.
// Rummet ligger kvar i engine-fasen 'lobby' för alltid (startGame anropas aldrig), så värden släpper in nya spelare när
// som helst; värden används bara för rosterordning/insläpp och för tiden på dygnet. Fullt rum → motorn tar nästa shard.
// Meddelanden: st (snabb, ~15 Hz: position, animation, vapen, fordon) · shot · boom · hit (till offret) · died · tod (värd).
// Offret avgör alltid själv: träffar från skott/slag/explosioner kommer som 'hit' från skytten, påkörning av ett
// fjärrfordon avgörs lokalt av den som blir påkörd.
import { THREE, clamp, angDiff } from './util.js';
import { G } from './state.js';
import { SPECS, Vehicle, COLORS, seatMode as vSeat } from './vehicles.js';
import { makePerson, animate, setGun, setVest, freePerson } from './rig.js';
import { startRagdoll, stepRagdoll, endRagdoll, blendFromRagdoll, resetRagdoll } from './ragdoll.js';
import { T, info, vehMat } from './assets.js';
import { WEAPONS, inv } from './weapons.js';
import { camDir } from './player.js';
import { rayStatic } from './collide.js';
import { HALF } from './terrain.js';
import * as fx from './fx.js';
import { sfx } from './audio.js';

const NET_V = '1';                    // höj när meddelandeformatet ändras (olika versioner möts aldrig)
const SITE = /\/games3d\/[^/]+\/(index\.html)?$/.test(location.pathname);
const LS_ON = 'frizon:online', DELAY = 120, EXTRA = 250, SEND_MS = 66, NS = 10, HIDE = 400, TAG = 120;
const WK = Object.keys(WEAPONS), MODES = ['idle', 'walk', 'run', 'air', 'swim', 'chute', 'skydive', 'dead', 'getup', 'reach', 'sit', 'ride', 'quad', 'stagger', 'cycle'];
const F_VIS = 1, F_RAG = 2, F_RISE = 4, F_DEAD = 8, F_AIM = 16, F_CHUTE = 32, F_VEST = 64, F_GUN = 128, F_AWAY = 256, F_SWIM = 512;
const COLS = ['#ff5fd2', '#4fe3ff', '#ffa63d', '#9dff5c', '#c58bff', '#ff6b6b', '#5cffc8', '#ffe14d'];
const ENCLOSED = { car: 1, heli: 1, plane: 1 };
const VERB = ['sköt ner', 'slog ner', 'sprängde', 'körde över', 'dödade'];
const t0 = new THREE.Vector3(), t1 = new THREE.Vector3(), q0 = new THREE.Quaternion(), FWD = new THREE.Vector3(0, 0, 1);
const charred = new THREE.MeshStandardMaterial({ color: 0x151412, roughness: 1 });
const r2 = x => Math.round(x * 100) / 100, r3 = x => Math.round(x * 1000) / 1000, ease = t => t * t * (3 - 2 * t);
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* privat läge */ } };
const $ = id => document.getElementById(id);

let aloneT = 0, healMs = 15000, liveSince = 0, mod = null, net = null, on = lsGet(LS_ON, '1') !== '0', failed = false, retryT = 0, lastSend = 0, lastStep = 0, todT = 0, todErr = 0, wasDead = false, lastHit = null, nidN = 0, hudTxt = '', idleTick = null, bgStop = null;
const remotes = new Map(), RL = [], parked = [], rockets = [], dmgBudget = new Map();
const stats = { sent: 0, bytes: 0, recv: 0, ev: { shot: 0, boom: 0, hit: 0, died: 0 } };
export const online = { remotes, parked, stats, get net() { return net; }, step, connect, disconnect, get on() { return on; } };

// ---------------- schemas ----------------
let V, isId;
function defineAll() {
  const N = V.nums, pos = N(3, -HALF - 1000, HALF + 1000);
  net.define('st', { schema: V.obj({ t: V.num(0, 1e12), p: N(9, -HALF - 1000, HALF + 1000), a: N(6, -1e4, 1e4), f: V.int(0, 4095), w: V.int(0, 63), h: V.int(0, 100),
    v: V.opt(V.obj({ k: V.str(20, /^[a-z0-9_]+$/), c: V.int(0, 0xffffff), i: V.int(0, 1e7), q: N(14, -HALF - 1000, HALF + 1000), d: V.int(0, 1) })) }), rate: 20, maxBytes: 700 });
  net.define('shot', { schema: V.obj({ w: V.int(0, 63), o: pos, e: pos }), rate: 20, maxBytes: 200 });
  net.define('boom', { schema: V.obj({ p: pos, r: V.num(1, 20), i: V.int(0, 1e7) }), rate: 8, maxBytes: 200 });
  net.define('hit', { schema: V.obj({ d: V.num(0, 200), k: V.opt(N(3, -40, 40)), v: V.num(0, 500), h: V.int(0, 4) }), rate: 20, maxBytes: 200 });
  net.define('died', { schema: V.obj({ b: V.opt(isId), h: V.int(0, 4) }), rate: 2, maxBytes: 200 });
  net.define('tod', { schema: V.num(0, 24), rate: 3, hostOnly: true });
  net.onMsg('st', onState); net.onMsg('shot', onShot); net.onMsg('boom', onBoom); net.onMsg('hit', onHit); net.onMsg('died', onDied);
  net.onMsg('tod', t => { if (!net.isHost) todErr = ((t - G.time + 36) % 24) - 12; });
}
const lookSchema = () => V.obj({ m: V.str(24, /^[a-z_]*$/), c: V.nums(9, 0, 0xffffff), s: V.str(8, /^[a-z]*$/), b: V.str(10, /^[a-z]*$/), o: V.arr(V.str(24, /^[a-z_]+$/), 12), h: V.num(0.8, 1.2), w: V.num(0.8, 1.3) });
function myLook() {
  const L = G.player.person.look, n = x => clamp(Math.round(+x || 0), 0, 0xffffff);
  return { m: String(L.model || ''), c: [L.skin, L.hair, L.shirt, L.pants, L.shoes, L.acc, L.jacket, L.skirtCol, L.iris].map(n), s: L.sleeve || 'tee', b: L.bottom || 'trousers', o: (L.on || []).slice(0, 12), h: L.h || 1, w: L.w || 1 };
}
function lookOpts(m) {
  if (!m) return { sex: 'm' };
  const c = m.c; return { model: m.m, skin: c[0], hair: c[1], shirt: c[2], pants: c[3], shoes: c[4], acc: c[5], jacket: c[6], skirtCol: c[7], iris: c[8], sleeve: m.s, bottom: m.b, on: m.o, h: m.h, w: m.w };
}

// ---------------- connection ----------------
export function initOnline() {
  if (!SITE || G.mp) return;
  G.mp = online;
  G.mpRay = mpRay; G.mpMelee = mpMelee; G.mpBlast = mpBlast; G.mpNear = mpNear; G.mpBlips = mpBlips;
  const prevFire = G.onGunfire; G.onGunfire = pos => { if (prevFire) prevFire(pos); onLocalFire(pos); };
  buildUI();
  idleTick = setInterval(idle, 250);
  addEventListener('pagehide', () => { if (net) net.leave(); });
  if (on) connect();
}
// the site's engine, resolved at run time from the page address (never bundled: the standalone builds do not have it)
async function loadMod() {
  if (!mod) try { mod = await import(new URL('../../engine/net.js', location.href).href); V = mod.V; isId = V.str(48, /^[A-Za-z0-9_-]+$/); } catch (e) { mod = null; }
  return mod;
}
async function connect() {
  if (!on) return;
  if (!(await loadMod())) { quietFail('Online går inte att nå – du spelar ensam'); return; }
  if (!on) return;
  if (!net) {
    try {
      net = mod.createNet({ game: 'frizon', version: NET_V, maxPlayers: 8, minPlayers: 1, metaSchema: lookSchema() });
      defineAll();
      net.on('peerleave', p => { const r = p && remotes.get(p.id); if (r) { G.hud.msg(r.name + ' lämnade'); removeRemote(r); } });
      net.on('status', s => { if (s === 'lobby' && !liveSince) liveSince = performance.now(); else if (s !== 'lobby' && s !== 'ingame') liveSince = 0; updUI(); });
      net.on('roster', syncRoster);
      net.on('host', e => { if (e && e.isHost) todErr = 0; });   // a new host keeps its own clock: no jump
      net.on('error', e => { if (e && e.soft) return; quietFail('Ingen onlineanslutning – du spelar ensam'); clearRemotes(); retryT = 90; });
      if (mod.backgroundTicker) bgStop = mod.backgroundTicker(() => idle(), 4);
    } catch (e) { console.warn('online', e); quietFail('Online går inte att starta – du spelar ensam'); return; }
  }
  try { net.setMeta(myLook()); } catch (e) { /* ignorera */ }
  try { await net.quickMatch('fri'); } catch (e) { console.warn('online', e); quietFail('Ingen onlineanslutning – du spelar ensam'); retryT = 90; }
  updUI();
}
function disconnect() { if (net) net.leave(); clearRemotes(); updUI(); }
function quietFail(t) { if (!failed) { failed = true; if (G.hud) G.hud.msg(t); } updUI(); }
const live = () => net && net.room && (net.status === 'lobby' || net.status === 'ingame');
const others = () => live() && net.order.length > 1 && net.order.includes(net.selfId);

// ---------------- UI: HUD line, pause menu, help ----------------
function buildUI() {
  const st = document.createElement('style');
  st.textContent = '#online{margin-top:4px;font-size:13px;font-weight:700;color:#8fd3ff;opacity:.9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#online:empty{display:none}'
    + '#mpbox{margin-top:14px;display:flex;flex-wrap:wrap;gap:8px;justify-content:center;align-items:center}#mpbox .small{flex-basis:100%;margin:0}'
    + 'html.touch #online{font-size:clamp(10px,2.9vmin,13px);margin-top:2px}';
  document.head.appendChild(st);
  const hl = document.createElement('div'); hl.id = 'online'; const ck = $('clock'); if (ck) ck.after(hl); else if ($('topright')) $('topright').appendChild(hl);
  const pan = document.querySelector('#pause .panel'), box = document.createElement('div'); box.id = 'mpbox';
  box.innerHTML = '<p class="small" id="mpname"></p><button id="mpon"></button><button id="mpnew">Nytt namn</button>';
  if (pan) pan.appendChild(box);
  const stop = e => e.stopPropagation();
  $('mpon').addEventListener('click', e => { stop(e); on = !on; lsSet(LS_ON, on ? '1' : '0'); failed = false; retryT = 0; if (on) connect(); else disconnect(); updUI(); });
  $('mpnew').addEventListener('click', async e => { stop(e); if (!(await loadMod())) return; const n = mod.randomName(); if (net) net.setName(n); else lsSet('spelhallen:net:name', n); updUI(); });
  for (const id of ['mpon', 'mpnew', 'mpbox']) $(id).addEventListener('pointerdown', stop);
  const help = $('help');
  if (help) { const p = document.createElement('p'); p.textContent = 'Online: du spelar automatiskt ihop med andra som är inne samtidigt (upp till 8) – ni ser, skjuter och kör på varandra. Trafik, polis och pengar är dina egna. Namn och Online på/av finns i pausmenyn.'; help.appendChild(p); }
  updUI();
}
function updUI() {
  const b = $('mpon'); if (!b) return;
  b.textContent = 'Online: ' + (on ? 'på' : 'av'); b.classList.toggle('sel', on);
  $('mpname').textContent = on ? 'Du heter ' + (net ? net.name : lsGet('spelhallen:net:name', '…')) + ' online' : 'Du spelar ensam';
  hudLine();
}
function hudLine() {
  let t = '';
  if (on && net) t = live() ? 'Online: ' + Math.max(1, net.order.length) + ' spelare' : net.status === 'searching' || net.status === 'connecting' ? 'Online: söker…' : net.status === 'error' ? 'Online: ej ansluten' : '';
  if (t !== hudTxt) { hudTxt = t; const e = $('online'); if (e) e.textContent = t; }
}

// ---------------- remotes ----------------
function newSnap() { return { t: 0, x: 0, y: 0, z: 0, yaw: 0, rx: 0, rz: 0, vx: 0, vy: 0, vz: 0, mode: 0, ph: 0, ap: 0, pu: 0, rl: 0, th: 0, f: 0, w: 0, hp: 100, hv: false, vk: '', vc: 0, vi: 0, vd: 0, q: new Float32Array(14) }; }
function makeTag(r) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; r.tagCv = c;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  r.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })); r.tag.renderOrder = 5; G.scene.add(r.tag); drawTag(r);
}
function drawTag(r) {
  const c = r.tagCv, x = c.getContext('2d'), txt = r.name + (r.away ? ' (borta)' : ''); x.clearRect(0, 0, 256, 64);
  x.font = '700 30px system-ui, sans-serif'; const w = Math.min(248, x.measureText(txt).width + 44), x0 = 128 - w / 2;
  x.fillStyle = 'rgba(8,12,18,.62)'; x.beginPath(); if (x.roundRect) x.roundRect(x0, 8, w, 48, 14); else x.rect(x0, 8, w, 48); x.fill();
  x.fillStyle = r.col; x.beginPath(); x.arc(x0 + 20, 32, 8, 0, 7); x.fill();
  x.fillStyle = r.away ? '#bbb' : '#fff'; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(txt, x0 + 34, 33, w - 40);
  r.tag.material.map.needsUpdate = true; r.tagKey = txt;
}
function getRemote(id) {
  let r = remotes.get(id); if (r) return r;
  const pl = net.player(id); if (!pl) return null;
  let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  r = { id, name: pl.name || 'Spelare', col: COLS[Math.abs(h) % COLS.length], snaps: Array.from({ length: NS }, newSnap), n: 0, head: 0, off: null, cur: newSnap(), lastRecv: 0, away: false,
    R: null, lookKey: '', gunK: -2, vest: false, rag: null, rise: null, chute: null, veh: null, pos: new THREE.Vector3(), vel: new THREE.Vector3(), shown: false, inVeh: false, open: false, dead: false, down: false, punch0: 0, dist: 0,
    pend: { d: 0, kx: 0, ky: 0, kz: 0, k: false, v: 0, h: 0 } };
  r.pr = { pos: r.pos, dead: false, swat: false, hurt: (d, byP, dx, dz, melee) => addHit(r, d, melee ? 1 : 0, null) };
  r.vpr = { veh: true, driver: null, cop: false, damage: a => { if (r.veh) { r.pend.v += a; r.pend.h = r.pend.h || 0; } } };
  remotes.set(id, r); RL.push(r); buildPerson(r, pl.meta); makeTag(r);
  if (liveSince && performance.now() - liveSince > 5000) G.hud.msg(r.name + ' anslöt');   // (the players already here when we join are not announced one by one)
  return r;
}
function buildPerson(r, meta) {
  const key = meta ? JSON.stringify(meta) : ''; if (r.R && key === r.lookKey) return; r.lookKey = key;
  if (r.R) { if (r.R.group.parent) r.R.group.parent.remove(r.R.group); freePerson(r.R); }
  r.R = makePerson(lookOpts(meta)); r.rag = null; r.rise = null; r.gunK = -2; r.vest = false; G.scene.add(r.R.group);
}
function removeRemote(r) {
  const R = r.R; if (R) { if (R.group.parent) R.group.parent.remove(R.group); freePerson(R); }
  if (r.tag) { G.scene.remove(r.tag); r.tag.material.map.dispose(); r.tag.material.dispose(); }
  if (r.chute) G.scene.remove(r.chute);
  if (r.veh) dropVeh(r.veh);
  for (let i = parked.length - 1; i >= 0; i--) if (parked[i].owner === r.id) { dropVeh(parked[i]); parked.splice(i, 1); }
  remotes.delete(r.id); const i = RL.indexOf(r); if (i >= 0) RL.splice(i, 1); dmgBudget.delete(r.id);
}
function clearRemotes() { while (RL.length) removeRemote(RL[RL.length - 1]); }
function syncRoster() {
  if (!net) return;
  for (const r of RL) {
    const pl = net.player(r.id); if (!pl) continue;
    if (pl.name && pl.name !== r.name && !/^Ansluter/.test(pl.name)) { r.name = pl.name; drawTag(r); }
    if (pl.meta) buildPerson(r, pl.meta);
  }
  for (const r of RL.slice()) if (!net.order.includes(r.id) && performance.now() - r.lastRecv > 4000) removeRemote(r);
  hudLine();
}

// ---------------- receiving ----------------
function onState(d, from) {
  const r = getRemote(from); if (!r) return;
  const p = d.p, now = performance.now();
  for (let i = 6; i < 9; i++) if (Math.abs(p[i]) > 400) return;   // absurd speed
  if (d.v) { const q = d.v.q, l = Math.hypot(q[3], q[4], q[5], q[6]); if (l < 0.5 || l > 1.5 || Math.abs(q[7]) > 400 || Math.abs(q[8]) > 400 || Math.abs(q[9]) > 400) return; }
  const last = r.n ? r.snaps[(r.head + NS - 1) % NS] : null;
  if (last && d.t <= last.t) return;
  const smp = now - d.t; if (r.off == null || smp < r.off) r.off = smp; else r.off += (smp - r.off) * 0.01;
  if (last && Math.hypot(p[0] - last.x, p[2] - last.z) > Math.max(60, Math.hypot(p[6], p[8]) * 0.6 + 30)) r.n = 0;   // teleport (respawn): no interpolation across it
  const s = r.snaps[r.head]; r.head = (r.head + 1) % NS; r.n = Math.min(NS, r.n + 1);
  s.t = d.t; s.x = p[0]; s.y = p[1]; s.z = p[2]; s.yaw = p[3]; s.rx = clamp(p[4], -2, 2); s.rz = clamp(p[5], -2, 2); s.vx = p[6]; s.vy = p[7]; s.vz = p[8];
  const a = d.a; s.mode = clamp(a[0] | 0, 0, MODES.length - 1); s.ph = a[1]; s.ap = clamp(a[2], -1.5, 1.5); s.pu = clamp(a[3], 0, 1); s.rl = clamp(a[4], 0, 1); s.th = clamp(a[5], 0, 1);
  s.f = d.f; s.w = d.w; s.hp = d.h; s.hv = false;
  if (d.v && Object.prototype.hasOwnProperty.call(SPECS, d.v.k) && info[SPECS[d.v.k].model]) { s.hv = true; s.vk = d.v.k; s.vc = d.v.c; s.vi = d.v.i; s.vd = d.v.d; s.q.set(d.v.q); const q = s.q, l = Math.hypot(q[3], q[4], q[5], q[6]); for (let i = 3; i < 7; i++) q[i] /= l; }
  r.lastRecv = now; stats.recv++;
}
function sample(r) {
  const c = r.cur, n = r.n; if (!n) return false;
  const rt = performance.now() - r.off - DELAY, S = r.snaps, H = r.head;
  let a = S[(H + NS - n) % NS], b = null;
  for (let i = 1; i < n; i++) { const s = S[(H + NS - n + i) % NS]; if (s.t > rt) { b = s; break; } a = s; }
  copySnap(c, a);
  if (b && rt > a.t) {
    const k = (rt - a.t) / Math.max(1, b.t - a.t);
    c.x += (b.x - a.x) * k; c.y += (b.y - a.y) * k; c.z += (b.z - a.z) * k; c.yaw = a.yaw + angDiff(b.yaw, a.yaw) * k; c.rx += (b.rx - a.rx) * k; c.rz += (b.rz - a.rz) * k;
    c.vx += (b.vx - a.vx) * k; c.vy += (b.vy - a.vy) * k; c.vz += (b.vz - a.vz) * k; if (Math.abs(b.ph - a.ph) < 12) c.ph += (b.ph - a.ph) * k; c.ap += (b.ap - a.ap) * k;
    if (a.hv && b.hv && a.vi === b.vi) {
      const q = c.q, A = a.q, B = b.q; for (let i = 0; i < 3; i++) q[i] = A[i] + (B[i] - A[i]) * k;
      q0.set(A[3], A[4], A[5], A[6]).slerp(t0q.set(B[3], B[4], B[5], B[6]), k); q[3] = q0.x; q[4] = q0.y; q[5] = q0.z; q[6] = q0.w;
      for (let i = 7; i < 14; i++) q[i] = A[i] + (B[i] - A[i]) * k;
    }
  } else if (!b && rt > a.t) {   // short extrapolation past the newest snapshot
    const e = Math.min(EXTRA, rt - a.t) / 1000; c.x += c.vx * e; c.y += c.vy * e; c.z += c.vz * e;
    if (c.hv) { c.q[0] += c.q[7] * e; c.q[1] += c.q[8] * e; c.q[2] += c.q[9] * e; }
  }
  return true;
}
const t0q = new THREE.Quaternion();
function copySnap(c, s) { for (const k in s) if (k !== 'q') c[k] = s[k]; c.q.set(s.q); }

function onShot(d, from) {
  stats.ev.shot++;
  const r = remotes.get(from); if (!r || r.dist > HIDE) return;
  const k = WK[d.w] || 'pistol', o = t0.fromArray(d.o), e = t1.fromArray(d.e), dist = G.camera.position.distanceTo(o);
  if (o.distanceTo(r.pos) > 30 || o.distanceTo(e) > 800) return;
  if (k === 'rocket') {
    for (let i = 0; i < 6; i++) fx.spawn(o.x, o.y, o.z, (Math.random() - 0.5) * 2, Math.random(), (Math.random() - 0.5) * 2, 0.8, 0.5, 1.5, 0.7, 0.7, 0.7, 0.5);
    rocketFly(o, e);
  } else { fx.tracer(o, e); fx.spawn(o.x, o.y, o.z, 0, 0, 0, 0.045, k === 'shotgun' || k === 'sniper' ? 0.6 : 0.36, 0, 1, 0.85, 0.45, 1); fx.flash(o, k === 'pistol' || k === 'smg' ? 18 : 34, 0.05); }
  sfx.shot(k, dist);
}
function onBoom(d, from) {
  stats.ev.boom++;
  const r = remotes.get(from), p = t0.fromArray(d.p); if (!r || p.distanceTo(G.player.pos) > 1500) return;
  fx.boom(p, d.r); sfx.boom(G.camera.position.distanceTo(p));
  if (d.i) for (const pv of r.veh && r.veh.nid === d.i ? [r.veh] : parked) if (pv.nid === d.i && pv.owner === r.id) charVeh(pv);
}
function onHit(d, from) {
  stats.ev.hit++;
  const p = G.player, r = remotes.get(from); if (!p || !r || p.dead) return;
  const how = d.h, lim = how === 1 ? 8 : how === 2 ? 60 : 800;   // the shooter must be about where we see them
  if (r.pos.distanceTo(p.pos) > lim + 25) return;
  const now = performance.now(); let b = dmgBudget.get(from); if (!b) dmgBudget.set(from, b = { tok: 400, vt: 900, t: now });   // damage per second a player can do to us
  const el = (now - b.t) / 1000; b.tok = Math.min(400, b.tok + el * 300); b.vt = Math.min(900, b.vt + el * 600); b.t = now;
  const dmg = Math.min(d.d, 200, b.tok), vd = Math.min(d.v, 450, b.vt); b.tok -= dmg; b.vt -= vd;
  if (vd > 0 && p.vehicle && !p.vehicle.destroyed) { lastHit = { id: from, how, t: G.now }; p.vehicle.damage(vd, false); }
  if (dmg > 0) { lastHit = { id: from, how, t: G.now }; p.damage(dmg); }
  if (d.k && !p.vehicle) { lastHit = lastHit || { id: from, how, t: G.now }; p.knock(d.k[0], d.k[1], d.k[2], 0.4); }
}
function onDied(d, from) {
  stats.ev.died++;
  const r = remotes.get(from); if (!r) return;
  if (d.b && net && d.b === net.selfId) G.hud.msg('Du ' + VERB[d.h] + ' ' + r.name);
}

// ---------------- local events → network ----------------
function onLocalFire(pos) {
  if (online.inBlast) { online.inBlast = false; return; }
  if (!others()) return;
  const p = G.player, k = inv.cur, w = WEAPONS[k]; if (!w || w.melee || w.thrown) return;
  const cam = G.camera.position, far = rayStatic(cam.x, cam.y, cam.z, camDir.x, camDir.y, camDir.z, 700, 1.5);
  t1.copy(cam).addScaledVector(camDir, Math.max(cam.distanceTo(p.pos) + 2, far)).sub(pos).normalize();
  const len = k === 'rocket' ? 80 : rayStatic(pos.x, pos.y, pos.z, t1.x, t1.y, t1.z, w.range || 110, 1.0);
  t1.multiplyScalar(len).add(pos);
  send('shot', { w: WK.indexOf(k), o: [r2(pos.x), r2(pos.y), r2(pos.z)], e: [r2(t1.x), r2(t1.y), r2(t1.z)] });
}
function addHit(r, d, how, k) {
  if (r.dead || !live()) return;
  const P = r.pend; P.d += d; P.h = how; if (k) { P.k = true; P.kx += k[0]; P.ky += k[1]; P.kz += k[2]; }
}
function flushHits() {
  for (const r of RL) {
    const P = r.pend; if (!P.d && !P.v && !P.k) continue;
    send('hit', { d: r2(Math.min(200, P.d)), k: P.k ? [r2(clamp(P.kx, -40, 40)), r2(clamp(P.ky, -40, 40)), r2(clamp(P.kz, -40, 40))] : null, v: r2(Math.min(500, P.v)), h: P.h }, r.id);
    P.d = P.v = P.kx = P.ky = P.kz = 0; P.k = false; P.h = 0;
  }
}
function send(type, data, to) {
  if (!live()) return; stats.sent++; if (online.debug) stats.bytes += JSON.stringify(data).length + 12 + type.length;   // (byte count only when measuring)
  if (type === 'st') net.sendFast(type, data, to); else net.send(type, data, to);
}
// the paint actually on the body (a helicopter bought without a colour gets a random livery that is not v.color)
const PAINTS = [0xe8e8e6, 0xb3202a, 0x1f4fa8, 0xe0a81c, 0x14151a, ...COLORS];
function paintOf(v) {
  let m = null; v.chassis.traverse(o => { if (!m && o.isMesh && o.userData.veh) m = o.material; });
  if (!m || v.color == null || vehMat(v.color) === m) return v.color ?? 0xffffff;
  for (const c of PAINTS) if (vehMat(c) === m) return c;
  return v.color;
}
function sendState(away) {
  const p = G.player, P = p.person, g = P.group, v = p.vehicle, now = performance.now();
  lastSend = now;
  let f = (g.visible || (G.scoped && !v) ? F_VIS : 0) | (p.rag ? F_RAG : 0) | (p.rise ? F_RISE : 0) | (p.dead ? F_DEAD : 0) | (p.chute ? F_CHUTE : 0) | (p.armor > 0 ? F_VEST : 0) | (P.gun ? F_GUN : 0) | (away ? F_AWAY : 0) | (p.swim ? F_SWIM : 0);
  const aim = (G.mouse.right || p.aimT > 0) && !p.swim && !p.chute && !p.freefall && !(p.reloadP > 0); if (aim) f |= F_AIM;
  const sp = p.speedNow, seq = p.seq;
  let mode = p.dead && !p.rag ? 'dead' : seq ? (seq.phase === 'walk' ? 'run' : 'idle') : p.swim ? 'swim' : p.chute ? 'chute' : p.freefall ? 'skydive' : p.airT > 0.12 ? 'air' : sp > 0.5 ? (sp > 5.6 ? 'run' : 'walk') : 'idle';
  let x, y, z, yaw = p.yaw, rx = 0, rz = 0, vd = null;
  if (v) {
    if (!v._mpId) v._mpId = ++nidN + Math.floor(Math.random() * 1e5) * 10;
    if (!v._mpPaint || G.now - v._mpPaintT > 2) { v._mpPaint = paintOf(v); v._mpPaintT = G.now; }
    const gq = v.group.quaternion; mode = vSeat(v);
    x = v.pos.x; y = v.pos.y; z = v.pos.z; yaw = v.yaw;
    vd = { k: v.type, c: v._mpPaint & 0xffffff, i: v._mpId % 1e7, q: [r2(x), r2(y), r2(z), r3(gq.x), r3(gq.y), r3(gq.z), r3(gq.w), r2(v.vel.x), r2(v.vel.y), r2(v.vel.z), r2(v.rotor || 0), r2(v.throttle || 0), r2(v.steer || 0), v.gear ? (v.gearOut ? 1 : 0) : 1], d: v.destroyed ? 1 : 0 };
  } else if (p.rag) { x = p.pos.x; y = p.pos.y; z = p.pos.z; }
  else if (g.parent === G.scene) { x = g.position.x; y = g.position.y; z = g.position.z; yaw = g.rotation.y; rx = g.rotation.x; rz = g.rotation.z; }
  else { x = p.pos.x; y = p.pos.y; z = p.pos.z; }
  send('st', { t: Math.round(now), p: [r2(x), r2(y), r2(z), r3(yaw), r3(rx), r3(rz), r2(p.vel.x), r2(p.vel.y), r2(p.vel.z)], a: [MODES.indexOf(mode), r2(p.phase % 6283.18), r3(G.camPitch), r2(p.punchT || 0), r2(p.reloadP || 0), r2(p.throwT || 0)],
    f, w: Math.max(0, WK.indexOf(inv.cur)), h: clamp(Math.round(p.hp), 0, 100), v: vd });
}
function idle() {   // the game is paused or the tab hidden: keep the others informed (marked as away)
  // self-heal: after a long freeze (sleeping laptop) the engine may have split us off into a room of our own while the
  // transport still sees the others (their flood of queued messages got us to ignore them) - rejoin from scratch
  const now = performance.now();
  if (on && live() && net.order.length <= 1 && net.room.peers && net.room.peers.size > 0) { if (!aloneT) aloneT = now; else if (now - aloneT > healMs) { aloneT = 0; healMs = Math.min(300000, healMs * 2); connect(); } } else aloneT = 0;
  if (others()) healMs = 15000;
  if (!G.player || !others()) { hudLine(); return; }
  if (now - lastStep > 400 && now - lastSend > 240) sendState(true);
  hudLine();
}

// ---------------- weapons hooks (called from js/weapons.js) ----------------
const hitPed = { ped: null, head: false, leg: false, t: 0 }, hitVeh = { veh: null, t: 0 };
function exposed(r) { return !r.dead && r.shown && r.dist < HIDE && (!r.inVeh || r.open); }
function mpRay(o, d, maxT) {
  let best = null, bt = maxT;
  for (const r of RL) {
    if (exposed(r)) {
      const p = r.pos, t = (p.x - o.x) * d.x + (p.y + 1 - o.y) * d.y + (p.z - o.z) * d.z;
      if (t > 0 && t < bt) { const qx = o.x + d.x * t, qy = o.y + d.y * t, qz = o.z + d.z * t; if (Math.hypot(qx - p.x, qz - p.z) < 0.42 && qy > p.y - 0.1 && qy < p.y + 1.9) { bt = t; hitPed.ped = r.pr; hitPed.head = qy > p.y + 1.5; hitPed.leg = qy < p.y + 0.8; best = hitPed; } }
    }
    for (const pv of vehList(r)) {
      const v = pv.v, air = v.kind === 'heli' || v.kind === 'plane', cy = v.pos.y + (air ? 1.6 : 0.8), rr = v.spec.r * (air ? 0.8 : 0.85);
      const lx = v.pos.x - o.x, ly = cy - o.y, lz = v.pos.z - o.z, tc = lx * d.x + ly * d.y + lz * d.z; if (tc < 0) continue;
      const d2 = lx * lx + ly * ly + lz * lz - tc * tc; if (d2 > rr * rr) continue;
      const t = tc - Math.sqrt(rr * rr - d2); if (t > 0 && t < bt) { bt = t; hitVeh.veh = pv === r.veh ? r.vpr : deadVpr; best = hitVeh; }
    }
  }
  if (best) best.t = bt; return best;
}
const deadVpr = { veh: true, driver: null, cop: false, damage() {} };
const vlist = [];
function vehList(r) { vlist.length = 0; if (r.veh && r.veh.v.inScene) vlist.push(r.veh); for (const pv of parked) if (pv.owner === r.id && pv.v.inScene) vlist.push(pv); return vlist; }
function mpMelee(p, w, fx_, fz) {
  for (const r of RL) {
    if (!exposed(r) || r.inVeh || r.down) continue; const dx = r.pos.x - p.pos.x, dz = r.pos.z - p.pos.z, dist = Math.hypot(dx, dz);
    if (dist < w.reach && Math.abs(r.pos.y - p.pos.y) < 1.5 && (dx * fx_ + dz * fz) / (dist || 1) > 0.3) { addHit(r, w.dmg, 1, w.dmg >= 30 ? [fx_ * 3.5, 1, fz * 3.5] : null); return true; }
  }
  return false;
}
function mpBlast(p, radius, byPlayer, src) {
  const pl = G.player, mine = src && (src === pl.vehicle || src._mpId);
  online.inBlast = true;   // the G.onGunfire call at the end of explodeAt is not a shot
  if (others() && (byPlayer || mine)) send('boom', { p: [r2(p.x), r2(p.y), r2(p.z)], r: clamp(radius, 1, 20), i: mine && src._mpId ? src._mpId % 1e7 : 0 });
  if (!byPlayer && !mine) return;
  for (const r of RL) {
    if (r.dead || r.dist > HIDE) continue;
    const dist = r.pos.distanceTo(p);
    if (r.inVeh && r.veh) { const v = r.veh.v, dv = v.pos.distanceTo(p); if (dv < radius + v.spec.r) { r.pend.v += 420 * clamp(1 - dv / (radius + v.spec.r), 0, 1); r.pend.h = 2; } }
    if (dist >= radius || (G.wallBetween && G.wallBetween(p, r.pos))) continue;
    const k = 1 - dist / radius, dx = r.pos.x - p.x, dz = r.pos.z - p.z, l = Math.hypot(dx, dz) || 1;
    addHit(r, 120 * k * (r.inVeh ? 0.35 : 1), 2, !r.inVeh && k > 0.12 ? [dx / l * (3 + 11 * k), 3 + 5 * k, dz / l * (3 + 11 * k)] : null);
  }
}
function mpNear(q) {
  for (const r of RL) {
    if (exposed(r) && Math.hypot(r.pos.x - q.x, r.pos.z - q.z) < 0.8 && Math.abs(r.pos.y + 1 - q.y) < 1.2) return true;
    for (const pv of vehList(r)) if (pv.v.pos.distanceTo(q) < pv.v.spec.r + 0.6) return true;
  }
  return false;
}
function mpBlips(ctx, tf, s) {
  for (const r of RL) {
    if (!r.n) continue; const [x, y] = tf(r.pos.x, r.pos.z), rad = 6.5 * s;
    ctx.globalAlpha = r.away ? 0.55 : 1; ctx.fillStyle = r.col; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#111'; ctx.font = `900 ${9.5 * s}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText((r.name[0] || '?').toUpperCase(), x, y + 0.5);
  }
  ctx.globalAlpha = 1;
}

// ---------------- remote vehicles ----------------
function makeVeh(r, s) {
  const v = new Vehicle(s.vk, s.q[0], s.q[2], 0, s.vc); v.pos.set(s.q[0], s.q[1], s.q[2]); v.driver = null; v.setScene(true);
  return { v, nid: s.vi, owner: r.id, type: s.vk, until: 0, spin: 0, burnt: false };
}
function dropVeh(pv) { const v = pv.v; v.setScene(false); v.freeDents && v.freeDents(); }
function charVeh(pv) { if (pv.burnt) return; pv.burnt = true; pv.v.destroyed = true; pv.v.group.traverse(o => { if (o.isMesh) o.material = charred; }); }
function poseVeh(pv, c, dt) {
  const v = pv.v, q = c.q; v.pos.set(q[0], q[1], q[2]); v.vel.set(q[7], q[8], q[9]);
  v.group.position.copy(v.pos); v.group.quaternion.set(q[3], q[4], q[5], q[6]);
  t0.copy(FWD).applyQuaternion(v.group.quaternion); v.yaw = Math.atan2(t0.x, t0.z);
  v.rotor = q[10]; v.throttle = q[11]; v.steer = q[12]; if (v.gear) v.gear.visible = q[13] > 0.5;
  const f = dt * 60;
  if (v.rotorMain) v.rotorMain.rotation.y += v.rotor * 0.9 * f;
  if (v.rotorTail) v.rotorTail.rotation.x += v.rotor * 1.3 * f;
  if (v.prop) v.prop.rotation.z += (v.throttle * 1.1 + 0.25) * f;
  pv.spin += (v.vel.x * Math.sin(v.yaw) + v.vel.z * Math.cos(v.yaw)) / (v.wheelR || 0.34) * dt;
  const W = v.wheels; for (let i = 0; i < W.length; i++) { W[i].rotation.x = pv.spin; if (i < 2 && (W.length === 4 || i === 0)) W[i].rotation.y = v.steer * 0.45; }
  if (c.vd && !pv.burnt) charVeh(pv);
}
function park(r) { const pv = r.veh; if (!pv) return; r.veh = null; pv.until = G.now + 60; pv.v.vel.set(0, 0, 0); parked.push(pv); }

// ---------------- per frame ----------------
const seatMode = k => k === 'bike' ? 'ride' : k === 'quad' ? 'quad' : 'sit';
let chuteGeo = null, chuteMat = null;
function chuteMesh() {
  if (!chuteGeo) { chuteGeo = new THREE.SphereGeometry(3.4, 12, 5, 0, Math.PI * 2, 0, Math.PI * 0.45); chuteGeo.scale(1, 0.62, 1); chuteMat = new THREE.MeshStandardMaterial({ color: 0xe2532b, side: THREE.DoubleSide, roughness: 0.9 }); }
  const g = new THREE.Group(), m = new THREE.Mesh(chuteGeo, chuteMat); m.position.y = 5.97; g.add(m); return g;
}
const anim = { mode: 'idle', phase: 0, time: 0, aim: false, aimPitch: 0, punch: 0, reload: 0, throwing: 0, steer: 0, recline: 0, k: 0 };

function step(dt) {
  if (!G.player) return;
  lastStep = performance.now();
  const p = G.player;
  // time of day follows the host's clock
  if (others() && net.isHost) { todT -= dt; if (todT <= 0) { todT = 2; send('tod', r3(G.time)); } }
  if (todErr && Math.abs(todErr) > 1e-4) { const k = Math.min(1, dt * 0.6); G.time = (G.time + todErr * k + 24) % 24; todErr -= todErr * k; } else todErr = 0;
  // kills: tell everyone who did it (the killer shows the message)
  if (p.dead && !wasDead) {
    const by = lastHit && G.now - lastHit.t < 8 ? lastHit : null; const r = by && remotes.get(by.id);
    send('died', { b: r ? r.id : null, h: by ? by.how : 4 }); if (r) G.hud.msg(r.name + ' ' + VERB[by.how] + ' dig');
    lastHit = null;
  }
  wasDead = p.dead;
  if (retryT > 0 && on) { retryT -= dt; if (retryT <= 0 && net && net.status === 'error') connect(); }
  if (others() && performance.now() - lastSend >= SEND_MS) sendState(false);
  for (const r of RL) updateRemote(r, dt);
  for (let i = parked.length - 1; i >= 0; i--) { const pv = parked[i]; if (G.now > pv.until) { dropVeh(pv); parked.splice(i, 1); continue; } pv.v.setScene(pv.v.pos.distanceTo(p.pos) < G.Q.far); }
  for (let i = rockets.length - 1; i >= 0; i--) { const k = rockets[i]; k.t -= dt; k.m.position.addScaledVector(k.d, 80 * dt); if (k.t <= 0) { G.scene.remove(k.m); rockets.splice(i, 1); } else fx.spawn(k.m.position.x, k.m.position.y, k.m.position.z, 0, 0.3, 0, 0.7, 0.35, 0.9, 0.75, 0.75, 0.75, 0.5); }
  collide(dt);
  flushHits();
  hudLine();
}
function updateRemote(r, dt) {
  if (!sample(r)) return;
  const c = r.cur, R = r.R, g = R.group, p = G.player, now = performance.now();
  const away = (c.f & F_AWAY) !== 0 || now - r.lastRecv > 2000; if (away !== r.away) { r.away = away; drawTag(r); }
  r.dead = (c.f & F_DEAD) !== 0; r.pr.dead = r.dead; r.down = (c.f & (F_RAG | F_RISE)) !== 0;
  r.dist = Math.hypot(c.x - p.pos.x, c.z - p.pos.z);
  // vehicle
  const want = c.hv ? c.vi : 0;
  if (r.veh && r.veh.nid !== want) park(r);
  if (want && !r.veh) { const i = parked.findIndex(pv => pv.owner === r.id && pv.nid === want && pv.type === c.vk); if (i >= 0) { r.veh = parked[i]; parked.splice(i, 1); } else r.veh = makeVeh(r, c); }
  r.inVeh = !!r.veh; r.open = r.inVeh && !ENCLOSED[r.veh.v.kind];
  if (r.veh) { r.veh.v.setScene(r.dist < Math.max(HIDE, G.Q.far)); poseVeh(r.veh, c, dt); }
  const far = r.dist > HIDE;
  r.shown = !far && (c.f & F_VIS) !== 0;
  // gear in hand / vest
  const gk = (c.f & F_GUN) && !r.inVeh ? c.w : -1;
  if (gk !== r.gunK) { r.gunK = gk; const w = WEAPONS[WK[gk]], m = w && (w.model && T[w.model] ? w.model : w.alt); setGun(R, gk >= 0 && m ? m : null, m && w.len && info[m] ? w.len / Math.max(0.05, info[m].size.z) : 1); }
  const vest = (c.f & F_VEST) !== 0; if (vest !== r.vest) { r.vest = vest; setVest(R, vest); }
  if (c.pu > r.punch0 + 0.5 && r.dist < 25) sfx.swish(); r.punch0 = c.pu;
  // chute
  if ((c.f & F_CHUTE) && !far) { if (!r.chute) { r.chute = chuteMesh(); r.chuteT = 0; G.scene.add(r.chute); } r.chuteT += dt; const sc = Math.min(1, 0.15 + r.chuteT * 1.8); r.chute.scale.set(sc, Math.min(1, 0.35 + r.chuteT * 1.4), sc); r.chute.position.set(c.x, c.y, c.z); r.chute.rotation.set(0, c.yaw, c.rz, 'YXZ'); }
  else if (r.chute) { G.scene.remove(r.chute); r.chute = null; }
  g.visible = r.shown;
  if (r.veh) {
    const v = r.veh.v, s = v.spec.seat;
    if (R.rag) { resetRagdoll(R); R.rag = null; } r.rise = null;
    if (g.parent !== v.chassis) { v.chassis.add(g); g.position.set(s[0], s[1] + 0.1 - R.hipsH, s[2]); g.rotation.set(0, 0, 0); R.fresh = true; }
    r.pos.set(c.q[0], c.q[1], c.q[2]); r.vel.set(c.q[7], c.q[8], c.q[9]);
    if (!far) { anim.mode = vSeat(v); anim.crank = v.crank; anim.cyc = v.spec.cyc; anim.seat = v.spec.seat; anim.steer = c.q[12]; anim.recline = v.recline; anim.phase = 0; anim.aim = false; anim.punch = 0; anim.reload = 0; anim.throwing = 0; anim.time = G.now; animate(R, dt, anim, 10); }
  } else {
    if (g.parent !== G.scene) { G.scene.add(g); R.fresh = true; }
    r.vel.set(c.vx, c.vy, c.vz);
    if (c.f & F_RAG) {
      if (!R.rag) { g.position.set(c.x, c.y, c.z); g.rotation.set(0, c.yaw, 0); r.rag = startRagdoll(R, c.vx, c.vy + 1, c.vz, { bias: 0.4 }); }
      if (!far) stepRagdoll(R.rag, dt);
      const gr = R.rag; r.pos.set(gr.hips.x, gr.floorY, gr.hips.z);
      if (Math.hypot(gr.hips.x - c.x, gr.hips.z - c.z) > 6) { resetRagdoll(R); r.rag = null; }   // drifted too far from the real body: start over
    } else {
      r.pos.set(c.x, c.f & F_SWIM ? c.y - 0.75 : c.y, c.z);   // (a swimmer's body is drawn 0.75 m above the water line)
      if (R.rag) { if (Math.hypot(R.rag.hips.x - c.x, R.rag.hips.z - c.z) > 8) { resetRagdoll(R); r.rise = null; } else { t0.set(c.x, c.y, c.z); r.rise = { t: 0, snap: endRagdoll(R, t0, c.yaw) }; } r.rag = null; }
      if (!far) {
        if (r.rise) {
          const k = r.rise; k.t += dt; anim.mode = 'getup'; anim.k = ease(clamp((k.t - 0.3) / 0.55, 0, 1)); animate(R, dt, anim, 0); blendFromRagdoll(R, k.snap, ease(clamp(k.t / 0.42, 0, 1)));
          if (k.t >= 0.9) r.rise = null; g.rotation.set(0, c.yaw, 0);
        } else {
          anim.mode = MODES[c.mode]; anim.phase = c.ph; anim.time = G.now; anim.aim = (c.f & F_AIM) !== 0 && !!R.gun; anim.aimPitch = c.ap; anim.punch = c.pu; anim.reload = c.rl; anim.throwing = c.th; anim.steer = 0; anim.recline = 0;
          animate(R, dt, anim); g.rotation.set(c.rx, c.yaw, c.rz, 'YXZ');
        }
      }
      g.position.set(c.x, c.y, c.z);
    }
  }
  // name tag
  const tg = r.tag, cd = G.camera.position.distanceTo(r.pos);
  tg.visible = !far && cd < TAG && (r.shown || r.inVeh);
  if (tg.visible) {
    if (r.inVeh) { const v = r.veh.v, inf = info[v.spec.model]; tg.position.set(r.pos.x, r.pos.y + (inf ? inf.max.y : 2) + 0.8, r.pos.z); }
    else tg.position.set(r.pos.x, r.pos.y + (R.rag ? 1.2 : 2.25), r.pos.z);
    const h = Math.max(0.42, cd * 0.032); tg.scale.set(h * 4, h, 1);
  }
}
// Remote players and their vehicles are solid; a remote vehicle that runs into you on foot knocks you down (decided here, by the victim).
function collide(dt) {
  const p = G.player; if (!remotes.size) return;
  const foot = !p.vehicle && !p.seq && !p.dead && !p.rag;
  for (const r of RL) {
    if (!r.n || r.dist > 300) continue;
    if (foot && !r.inVeh && r.shown && !r.dead && !r.down) {   // people: circle push (all of it on our side)
      const dx = p.pos.x - r.pos.x, dz = p.pos.z - r.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.62 && d > 0.001 && Math.abs(r.pos.y - p.pos.y) < 1.6) { const pen = 0.62 - d; p.pos.x += dx / d * pen; p.pos.z += dz / d * pen; p.person.group.position.x = p.pos.x; p.person.group.position.z = p.pos.z; }
    }
    for (const pv of vehList(r)) {
      const b = pv.v, moving = pv === r.veh, sp = moving ? Math.hypot(b.vel.x, b.vel.z) : 0;
      if (foot && Math.abs(b.pos.y - p.pos.y) < 2.2) {
        const dx = p.pos.x - b.pos.x, dz = p.pos.z - b.pos.z, R = b.spec.r * 0.7 + 0.35, d = Math.hypot(dx, dz);
        if (d < R && d > 0.01) {
          p.pos.x += dx / d * (R - d); p.pos.z += dz / d * (R - d); p.person.group.position.x = p.pos.x; p.person.group.position.z = p.pos.z;
          if (sp > 5.5 && dx * b.vel.x + dz * b.vel.z > 0) { sfx.punch(); lastHit = { id: r.id, how: 3, t: G.now }; p.damage(Math.min(40, (sp - 5) * 2)); p.knock(b.vel.x * 0.9, 2.2 + sp * 0.15, b.vel.z * 0.9, -0.4); return; }
        }
      }
      for (const a of G.vehicles) {   // local vehicles bounce off it (the remote one does not move here: its owner simulates it)
        if (!a.active || a.destroyed) continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, R2 = (a.spec.r + b.spec.r) * 0.78, d2 = dx * dx + dz * dz;
        if (d2 >= R2 * R2 || Math.abs(a.pos.y - b.pos.y) > 2.6) continue;
        const d = Math.sqrt(d2) || 0.01, nx = dx / d, nz = dz / d, ma = a.spec.mass, mb = b.spec.mass, t = ma + mb;
        a.pos.x -= nx * (R2 - d); a.pos.z -= nz * (R2 - d); a.asleep = false;
        const vn = (b.vel.x * (moving ? 1 : 0) - a.vel.x) * nx + (b.vel.z * (moving ? 1 : 0) - a.vel.z) * nz;
        if (vn < 0) {
          const jm = -1.3 * vn / (1 / ma + 1 / mb); a.vel.x -= nx * jm / ma; a.vel.z -= nz * jm / ma; if (a.kind === 'plane') a.fs = a.speed;
          const imp = -vn;
          if (imp > 5) { a.damage((imp - 5) * 1.6 * mb / t * 2, false); a.dent(a.pos.x + nx * 9, a.pos.z + nz * 9, -nx, -nz, clamp((imp - 4) * 0.045 * mb / t, 0.05, 0.3)); t0.set(a.pos.x + nx * a.spec.r * 0.8, a.pos.y + 0.8, a.pos.z + nz * a.spec.r * 0.8); fx.sparks(t0, 10); sfx.crash(imp / 18, G.camera.position.distanceTo(a.pos)); }
        }
      }
      if (moving && sp > 2.5) for (const n of G.peds) {   // local pedestrians get run over by remote cars too
        if (n.rag || n.rise || n.dead || Math.abs(n.pos.y - b.pos.y) > 2) continue;
        const dx = n.pos.x - b.pos.x, dz = n.pos.z - b.pos.z, R = b.spec.r * 0.72 + 0.3;
        if (dx * dx + dz * dz < R * R && dx * b.vel.x + dz * b.vel.z > 0) n.fling(b.vel.x, b.vel.z, sp, false);
      }
    }
  }
}
let rkGeo = null, rkMat = null;
function rocketFly(o, e) {
  if (!rkGeo) { rkGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.6, 6).rotateX(Math.PI / 2); rkMat = new THREE.MeshStandardMaterial({ color: 0x556655, emissive: 0xff7722, emissiveIntensity: 0.6 }); }
  if (rockets.length > 6) return;
  const m = new THREE.Mesh(rkGeo, rkMat); m.position.copy(o); m.lookAt(e); G.scene.add(m);
  rockets.push({ m, d: e.clone().sub(o).normalize(), t: Math.min(4, o.distanceTo(e) / 80) });
}
