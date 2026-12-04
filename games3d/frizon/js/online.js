// Flerspelarläge (bara på Spelhallen, games3d/<id>/): alla som spelar samtidigt hamnar automatiskt i samma publika rum via
// sajtens engine/net.js (WebRTC peer-to-peer, signalering via Nostr, ingen server). Delad närvaro: man ser och påverkar
// varandra (avatarer, fordonet man kör, skott, explosioner, träffar) och varandras polis. Fotgängare, trafik, efterlysning,
// pengar, upplockningar, parkerade fordon och rån är lokala för varje spelare och synkas inte.
// Rummet ligger kvar i engine-fasen 'lobby' för alltid (startGame anropas aldrig), så värden släpper in nya spelare när
// som helst; värden används bara för rosterordning/insläpp och för tiden på dygnet. Fullt rum → motorn tar nästa shard.
// Privata rum: samma snabbmatch, men med koden i lägessträngen (quickMatch('fri.K7M2Q') → motorrummet qm.fri.K7M2Q.1), så
// alla med koden hamnar i samma rum oavsett vem som kommer först – ingen värd behöver finnas (motorns createRoom/joinRoom används inte).
// Meddelanden: st (snabb, ~15 Hz: position, animation, vapen, fordon) · shot · boom · hit (till offret) · died · tod (värd) · wx (värd: vädret, js/weather.js)
// · pol (snabb, ~6,7 Hz: polisen man själv simulerar) · phit (träff på någon annans polis, till ägaren) · pdie (ägaren → skytten).
// Polisen: varje spelare simulerar sin egen (den jagar bara sin ägare); de andra ser kopior som interpoleras och är solida.
// Offret avgör alltid själv: träffar från skott/slag/explosioner kommer som 'hit' från skytten, påkörning av ett
// fjärrfordon avgörs lokalt av den som blir påkörd.
import { THREE, clamp, angDiff } from './util.js';
import { G } from './state.js';
import { SPECS, Vehicle, COLORS, seatMode as vSeat } from './vehicles.js';
import { makePerson, animate, setGun, setVest, setHelmet, freePerson, BODY, seatH, shoulderLift } from './rig.js';
import { cleanLook, lookOpts as personOpts } from './look.js';
import { COP, SWAT } from './npc.js';
import { police, lightBar } from './police.js';
import { startRagdoll, stepRagdoll, endRagdoll, blendFromRagdoll, resetRagdoll } from './ragdoll.js';
import { T, info, vehMat, vehLights } from './assets.js';
import { hideDeco, applyLook, netStyle, fromNet, forget, plainStyle } from './carlook.js';
import { WEAPONS, inv, equip } from './weapons.js';
import { camDir } from './player.js';
import { rayStatic, supportY } from './collide.js';
import { HALF } from './terrain.js';
import { GN, WORLD } from './gnesta_map.js';
import * as fx from './fx.js';
import { sfx } from './audio.js';

const NET_V = '9';                    // höj när meddelandeformatet ändras (olika versioner möts aldrig)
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

let wxSeen = false, aloneT = 0, healMs = 15000, liveSince = 0, mod = null, net = null, on = lsGet(LS_ON, '1') !== '0', failed = false, retryT = 0, lastSend = 0, lastStep = 0, todT = 0, todErr = 0, wasDead = false, lastHit = null, nidN = 0, hudTxt = '', idleTick = null, bgStop = null;
const remotes = new Map(), RL = [], parked = [], rockets = [], dmgBudget = new Map();
const stats = { sent: 0, bytes: 0, recv: 0, pbytes: 0, pmsgs: 0, ev: { shot: 0, boom: 0, hit: 0, died: 0, phit: 0, pdie: 0 } };
export const online = { remotes, parked, stats, get own() { return own; }, get net() { return net; }, step, connect, disconnect, get on() { return on; }, ridersIn: v => RL.some(r => r.rv === v && performance.now() - r.lastRecv < 3000), buildPerson: (r, meta) => buildPerson(r, meta), metaOk: m => !!V && lookSchema()(m) };   // (buildPerson, metaOk: tests / console)   // (ridersIn: another player rides along in our vehicle v – js/economy.js garage)

// ---------------- private rooms ----------------
// a code is 5 characters from the engine's alphabet (no 0/O, 1/I/L); the room is quickMatch(<map>.<code>), so a code only
// works on the same map. The current code lives in sessionStorage (a reload keeps the room, a new visit starts in the open
// room) and in the address (?rum=), so the address is a share link too; ?rum= in a link joins that room and turns Online on.
const CODE_A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', CODE_N = 5, SS_ROOM = 'frizon:rum';
const ssGet = k => { try { return sessionStorage.getItem(k); } catch (e) { return null; } };
const ssSet = (k, v) => { try { if (v) sessionStorage.setItem(k, v); else sessionStorage.removeItem(k); } catch (e) { /* privat läge */ } };
export const normCode = s => { const c = String(s || '').toUpperCase().replace(/[\s\-_.]/g, ''); return c.length === CODE_N && [...c].every(ch => CODE_A.includes(ch)) ? c : null; };
const newCode = () => { const a = new Uint32Array(CODE_N); crypto.getRandomValues(a); return Array.from(a, v => CODE_A[v % CODE_A.length]).join(''); };
const badCode = raw => /[O0I1L]/i.test(raw) ? 'Ogiltig kod – koderna har aldrig O, 0, I, 1 eller L' : 'Ogiltig kod – den ska vara 5 tecken, t.ex. K7M2Q';
const modeStr = () => (GN ? 'gnesta' : 'fri') + (priv ? '.' + priv : '');   // public: exactly 'fri' / 'gnesta' as always
const shareUrl = () => { const u = new URL(location.origin + location.pathname); u.searchParams.set('rum', priv); u.searchParams.set('world', WORLD); return u.href; };
function syncAddr() { try { const u = new URL(location.href); if (priv) u.searchParams.set('rum', priv); else u.searchParams.delete('rum'); if (u.href !== location.href) history.replaceState(history.state, '', u.href); } catch (e) { /* ignorera */ } }
let priv = '', urlBad = false;
if (SITE) {
  let q = null; try { q = new URLSearchParams(location.search).get('rum'); } catch (e) { /* ignorera */ }
  if (q != null && q !== '') { const c = normCode(q); if (c) { priv = c; on = true; lsSet(LS_ON, '1'); } else urlBad = true; }
  else priv = normCode(ssGet(SS_ROOM)) || '';
  ssSet(SS_ROOM, priv); syncAddr();
}
// change room ('' = the open room): remember it, and online drop everything from the old room and join the new one (turns Online on)
function setRoom(code) {
  code = code || ''; const same = code === priv; priv = code; urlBad = false; ssSet(SS_ROOM, priv); syncAddr();
  if (!G.mp) { updUI(); return; }   // the start menu: joined when the game starts
  if (same && on && net && net.status !== 'error' && net.status !== 'idle') { updUI(); return; }
  if (!on) { on = true; lsSet(LS_ON, '1'); }
  failed = false; retryT = 0; resetSync(); connect(); updUI();
  G.hud.msg(priv ? 'Privat rum ' + priv + ' – dela koden eller länken' : 'Tillbaka i det öppna rummet');
}
// forget everything that belongs to the room we leave: the others, their vehicles and police, riding along, pending hits, budgets
function resetSync() {
  if (ride && G.player) unboard(true, 'room');
  clearRemotes(); own.clear(); online.polSent = false; destIn.clear(); dmgBudget.clear(); polBudget.clear();
  if (G.weather) G.weather.netHost(); wxSeen = false;   // (our own weather schedule again)
  lastHit = null; todErr = 0; liveSince = 0; aloneT = 0; healMs = 15000; rideTgt = null;
}
online.room = () => priv; online.setRoom = c => setRoom(c ? normCode(c) || '' : '');   // (tests / console)

// ---------------- schemas ----------------
let V, isId;
function defineAll() {
  const N = V.nums, pos = N(3, -HALF - 1000, HALF + 1000);
  net.define('st', { schema: V.obj({ t: V.num(0, 1e12), p: N(9, -HALF - 1000, HALF + 1000), a: N(6, -1e4, 1e4), f: V.int(0, 4095), w: V.int(0, 63), h: V.int(0, 100),
    v: V.opt(V.obj({ k: V.str(20, /^[a-z0-9_]+$/), c: V.int(0, 0xffffff), i: V.int(0, 1e7), q: N(14, -HALF - 1000, HALF + 1000), d: V.int(0, 1), y: V.opt(V.nums(5, -1, 0xffffff)), l: V.opt(V.str(7, /^[A-Z0-9ÅÄÖ \-]*$/)) })), r: V.opt(V.obj({ o: isId, i: V.int(1, 1e7), s: V.int(1, 8) })) }), rate: 20, maxBytes: 800 });
  net.define('shot', { schema: V.obj({ w: V.int(0, 63), o: pos, e: pos }), rate: 20, maxBytes: 200 });
  net.define('boom', { schema: V.obj({ p: pos, r: V.num(1, 20), i: V.int(0, 1e7) }), rate: 8, maxBytes: 200 });
  net.define('hit', { schema: V.obj({ d: V.num(0, 200), k: V.opt(N(3, -40, 40)), v: V.num(0, 500), h: V.int(0, 4) }), rate: 20, maxBytes: 200 });
  net.define('died', { schema: V.obj({ b: V.opt(isId), h: V.int(0, 4) }), rate: 2, maxBytes: 200 });
  net.define('tod', { schema: V.num(0, 24), rate: 3, hostOnly: true });
  net.define('wx', { schema: V.obj({ t: V.int(0, 6), c: V.nums(8, 0, 1), p: V.num(0, 1), d: V.num(0, 600) }), rate: 3, hostOnly: true, maxBytes: 200 });   // the weather (js/weather.js netState)
  const tup = (lens, lo, hi) => x => Array.isArray(x) && lens.includes(x.length) && x.every(v => Number.isInteger(v) && v >= lo && v <= hi);
  net.define('pol', { schema: V.obj({ t: V.num(0, 1e12), o: N(3, -HALF - 1000, HALF + 1000), w: V.int(0, 5), p: V.arr(tup([1, 6], -1e7, 1e7), MAXP), v: V.arr(tup([1, 9], -1e7, 1e7), MAXV) }), rate: 10, maxBytes: 3600 });
  net.define('phit', { schema: V.obj({ e: V.int(1, 1e7), d: V.num(0, 500), h: V.int(0, 3), k: V.opt(N(4, -40, 40)) }), rate: 30, maxBytes: 200 });
  net.define('pdie', { schema: V.obj({ k: V.int(0, 3) }), rate: 6, maxBytes: 60 });
  net.onMsg('pol', onPol); net.onMsg('phit', onPhit); net.onMsg('pdie', onPdie);
  net.onMsg('st', onState); net.onMsg('shot', onShot); net.onMsg('boom', onBoom); net.onMsg('hit', onHit); net.onMsg('died', onDied);
  // destruction of the world (js/destruct.js, js/props.js): holes / collapses / destroyed structures and fallen props; dl = the whole list for a late joiner
  const P = HALF + 1000, rec = V.obj({ k: V.oneOf(['h', 'c', 'f', 's']), p: N(3, -P, P), n: N(2, -1.01, 1.01), w: V.num(0.5, 40), h: V.num(0.5, 120), d: V.num(0.3, 16), s: V.int(0, 2e9), t: V.num(-100, 3000) });
  net.define('dh', { schema: rec, rate: 6, maxBytes: 300 });
  net.define('dp', { schema: V.obj({ p: N(2, -P, P), v: N(2, -80, 80) }), rate: 30, maxBytes: 120 });
  net.define('dl', { schema: V.obj({ h: V.arr(rec, 40), p: V.arr(N(2, -P, P), 120) }), rate: 2, maxBytes: 12000 });
  net.onMsg('dh', (d, from) => applyDest(d, from)); net.onMsg('dl', (d, from) => { for (const r of d.h) applyDest(r, from, true); for (const q of d.p) applyProp(q, [0, 0]); });
  net.onMsg('dp', d => applyProp(d.p, d.v));
  net.on('peerjoin', p => { if (p && p.id) setTimeout(() => sendDestList(p.id), 1500 + Math.random() * 1500); });
  net.onMsg('tod', t => { if (!net.isHost) todErr = ((t - G.time + 36) % 24) - 12; });
  net.onMsg('wx', w => { if (!net.isHost && G.weather) { G.weather.netApply(w, !wxSeen); wxSeen = true; } });   // a late joiner snaps to it, then follows
}
// the look (js/look.js, edited in js/creator.js): model, 9 colours, sleeve, bottom, overlays, height, girth, body proportions (rig.js BODY order), cosmetic helmet
const lookSchema = () => V.obj({ m: V.str(24, /^[a-z_]*$/), c: V.nums(9, 0, 0xffffff), s: V.str(8, /^[a-z]*$/), b: V.str(10, /^[a-z]*$/), o: V.arr(V.str(24, /^[a-z_]+$/), 12), h: V.num(0.8, 1.2), w: V.num(0.8, 1.3),
  p: V.nums(BODY.length, 0.75, 1.35), g: V.int(0, 1) });
export function myLook() {
  const L = G.player.person.look, n = x => clamp(Math.round(+x || 0), 0, 0xffffff), r = x => Math.round(x * 100) / 100;
  return { m: String(L.model || ''), c: [L.skin, L.hair, L.shirt, L.pants, L.shoes, L.acc, L.jacket, L.skirtCol, L.iris].map(n), s: L.sleeve || 'tee', b: L.bottom || 'trousers', o: (L.on || []).slice(0, 12), h: r(clamp(L.h || 1, 0.8, 1.2)), w: r(clamp(L.w || 1, 0.8, 1.3)),
    p: BODY.map(k => r(clamp(L.body ? L.body[k] : 1, 0.75, 1.35))), g: L.helmet ? 1 : 0 };
}
// meta -> makePerson options; everything clamped again (js/look.js cleanLook) on top of the schema
export function lookOpts(m) {
  if (!m) return { sex: 'm' };
  const c = m.c, body = {}; BODY.forEach((k, i) => { body[k] = Array.isArray(m.p) ? m.p[i] : 1; });
  const L = { model: m.m, skin: c[0], hair: c[1], shirt: c[2], pants: c[3], shoes: c[4], acc: c[5], jacket: c[6], skirtCol: c[7], iris: c[8], sleeve: m.s, bottom: m.b, on: m.o, h: m.h, w: m.w, body, helmet: m.g === 1 };
  return L.model && /^char_/.test(L.model) ? personOpts(cleanLook(L)) : { ...L, model: undefined, body: null };   // (an unknown model: a random figure, as before)
}

// ---------------- connection ----------------
const destIn = new Map();   // per sender: recent holes (receiver-side cap on top of the engine's rate limit)
const recMsg = r => ({ k: r.k, p: [r2(r.x), r2(r.y), r2(r.z)], n: [r3(r.nx), r3(r.nz)], w: r2(r.w), h: r2(r.h), d: r2(r.d), s: r.s >>> 0, t: r2(r.top) });
function applyDest(d, from, bulk = false) {
  const now = performance.now(); let b = destIn.get(from); if (!b) destIn.set(from, b = { tok: 12, t: now });
  b.tok = Math.min(12, b.tok + (now - b.t) / 1000 * 0.5); b.t = now; if (!bulk) { if (b.tok < 1) return; b.tok--; }
  const nl = Math.hypot(d.n[0], d.n[1]); if (d.k !== 's' && (nl < 0.9 || nl > 1.1)) return;
  if (G.destruct) G.destruct.applyRemote({ k: d.k, x: d.p[0], y: d.p[1], z: d.p[2], nx: d.n[0] / (nl || 1), nz: d.n[1] / (nl || 1), w: d.w, h: d.h, d: d.d, s: d.s, c: d.k === 'c' ? 1 : 0, top: d.t });
}
function applyProp(p, v) { if (!G.collidersNear || !G.breakProp) return; for (const c of G.collidersNear(p[0], p[1], 0.3)) if (c.meta && !c.dead && Math.abs(c.x - p[0]) < 0.3 && Math.abs(c.z - p[1]) < 0.3) { G.breakPropRemote(c, v[0], v[1]); return; } }
function sendDestList(to) {
  if (!live() || !G.destruct) return;
  const h = G.destruct.records().slice(-40).map(recMsg), p = (G.brokenProps ? G.brokenProps() : []).slice(-120).map(b => [r2(b.c.x), r2(b.c.z)]);
  if (h.length || p.length) send('dl', { h, p }, to);
}
export function initOnline() {
  if (!SITE) { buildNameBox(); return; }   // off the site: no multiplayer, but the name can still be set (js/admin.js reads it)
  if (G.mp) return;
  G.mp = online;
  G.onDestruct = r => { if (others()) send('dh', recMsg(r)); };
  G.onPropBroken = (c, vx, vz) => { if (others()) send('dp', { p: [r2(c.x), r2(c.z)], v: [r2(clamp(vx, -80, 80)), r2(clamp(vz, -80, 80))] }); };
  G.onLookChange = () => { if (net) try { net.setMeta(myLook()); } catch (e) { /* ignorera */ } };   // a new look from the character creator (js/player.js setLook)
  G.mpRay = mpRay; G.mpMelee = mpMelee; G.mpBlast = mpBlast; G.mpNear = mpNear; G.mpBlips = mpBlips; G.mpBoard = board; G.mpUnboard = unboard;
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
// one connect at a time (two quickMatch calls racing could leave a room behind); a call meanwhile runs again afterwards, with the room of that moment
let cBusy = null, cAgain = false;
function connect() {
  if (cBusy) { cAgain = true; return cBusy; }
  return cBusy = (async () => { try { do { cAgain = false; await connect1(); } while (cAgain && on); } finally { cBusy = null; } })();
}
async function connect1() {
  if (!on) return;
  if (!(await loadMod())) { quietFail('Online går inte att nå – du spelar ensam'); return; }
  if (!on) return;
  if (!net) {
    try {
      net = mod.createNet({ game: 'frizon', version: NET_V + (GN ? 'g' : ''),   // the island and Gnesta never share a room
         maxPlayers: 8, minPlayers: 1, metaSchema: lookSchema() });
      defineAll();
      net.on('peerleave', p => { const r = p && remotes.get(p.id); if (r) { G.hud.msg(r.name + ' lämnade'); removeRemote(r); } });
      net.on('status', s => { if (s === 'lobby' && !liveSince) liveSince = performance.now(); else if (s !== 'lobby' && s !== 'ingame') liveSince = 0; updUI(); });
      net.on('roster', syncRoster);
      net.on('host', e => { if (e && e.isHost) { todErr = 0; if (G.weather) G.weather.netHost(); } });   // a new host keeps its own clock: no jump
      net.on('error', e => { if (e && e.soft) return; quietFail('Ingen onlineanslutning – du spelar ensam'); clearRemotes(); retryT = 90; });
      if (mod.backgroundTicker) bgStop = mod.backgroundTicker(() => idle(), 4);
    } catch (e) { console.warn('online', e); quietFail('Online går inte att starta – du spelar ensam'); return; }
  }
  try { net.setMeta(myLook()); } catch (e) { /* ignorera */ }
  try { await net.quickMatch(modeStr()); } catch (e) { console.warn('online', e); quietFail('Ingen onlineanslutning – du spelar ensam'); retryT = 90; }
  updUI();
}
function disconnect() { if (net) net.leave(); resetSync(); updUI(); }
function quietFail(t) { if (!failed) { failed = true; if (G.hud) G.hud.msg(t); } updUI(); }
const live = () => net && net.room && (net.status === 'lobby' || net.status === 'ingame');
const others = () => live() && net.order.length > 1 && net.order.includes(net.selfId);

// ---------------- the player's name: the site name (engine/net.js keeps it in localStorage) ----------------
const NAME_KEY = 'spelhallen:net:name';
// engine/net.js sanitizeName without the word filter, for when the engine is not loaded: letters, digits, space and _-.! only, max 16 characters, at least 2
const cleanName = s => String(s || '').normalize('NFC').replace(/[^\p{L}\p{N} _\-.!]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16).trim();
// text other players will see (a number plate): the site's word filter when the engine is loaded
export const badText = s => !!(s && mod && mod.isBadName && mod.isBadName(s));
export const curName = () => net ? net.name : lsGet(NAME_KEY, '');
// same path as "Nytt namn": net.setName online, otherwise cleaned (by the engine when it can be loaded) and stored; returns the name you got ('' = refused)
export async function saveName(raw) {
  const old = curName(); let n;
  if (net) n = net.setName(raw);
  else {
    if (SITE) await loadMod();
    if (mod) n = mod.sanitizeName(raw, old || null); else { n = cleanName(raw); if (n.length < 2) n = old || ''; }
    if (n) lsSet(NAME_KEY, n);
  }
  updUI(); if (G.adminRefresh) G.adminRefresh(); return n;
}
// a text field + Spara (Enter saves too); keys typed in it never reach the game, clicks never reach the pause screen behind it
export function nameField(parent, before, label) {
  const w = document.createElement('div'); w.className = 'nmrow';
  w.innerHTML = '<input type="text" maxlength="16" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="Ditt namn"><button>Spara</button><span class="small"></span>';
  const inp = w.children[0], b = w.children[1], m = w.children[2]; inp.value = curName() || '';
  if (label) { const l = document.createElement('span'); l.textContent = label; w.prepend(l); }
  const go = async () => {
    const want = inp.value.trim(), old = curName(); inp.blur(); const n = await saveName(want);
    inp.value = n || old || ''; m.textContent = !n ? 'Ogiltigt namn' : n === old && want !== old ? 'Ogiltigt namn – du heter fortfarande ' + n : n !== want ? 'Sparat som ' + n : 'Sparat';
  };
  b.addEventListener('click', go);
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); go(); } else if (e.key === 'Escape') { e.preventDefault(); inp.blur(); } });
  inp.addEventListener('keyup', e => e.stopPropagation());
  inp.addEventListener('focus', () => { m.textContent = ''; });
  for (const t of ['click', 'pointerdown', 'mousedown', 'touchstart']) w.addEventListener(t, e => e.stopPropagation());
  w.refresh = () => { if (document.activeElement !== inp) inp.value = curName() || ''; };
  nameRows.push(w); if (before) parent.insertBefore(w, before); else parent.appendChild(w); return w;
}
const nameRows = [];
function buildNameBox() {   // off the site: the pause menu only gets the name
  const st = document.createElement('style'); st.textContent = '#mpbox{margin-top:14px}#mpbox .small{margin:0 0 6px}'; document.head.appendChild(st);
  const pan = document.querySelector('#pause .panel'), box = document.createElement('div'); box.id = 'mpbox'; box.innerHTML = '<p class="small" id="mpname"></p>';
  if (pan) pan.appendChild(box); nameField(box); verInto(box); updUI();
}
const verInto = box => { const v = $('pver'); if (v) box.appendChild(v); };   // the build number (js/version.js) goes last in the online box

// a room code field + Gå med (Enter joins too); like nameField, keys never reach the game and clicks never the pause screen
// start: the start menu (shows the chosen code, Öppet rum leaves it) · otherwise the pause menu (empty field for another code)
const roomRows = [];
function codeRow(parent, before, start) {
  const w = document.createElement('div'); w.className = 'nmrow rmrow';
  w.innerHTML = (start ? '<span>Privat rum:</span>' : '') + '<input type="text" maxlength="9" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="go" placeholder="Kod">'
    + '<button>Gå med</button>' + (start ? '<button class="rmpub" title="Tillbaka till det öppna rummet"><span class="lg">Öppet rum</span><span class="sm">✕</span></button>' : '') + '<span class="small"></span>';
  const inp = w.querySelector('input'), m = w.querySelector('.small'), pub = w.querySelector('.rmpub');
  const go = () => {
    const raw = inp.value.trim(); inp.blur(); if (!raw) { w.say('Skriv koden du har fått', true); return; }
    const c = normCode(raw); if (!c) { w.say(badCode(raw), true); return; }
    setRoom(c); if (!start) inp.value = ''; w.say(start ? '' : 'Går med i rum ' + c + '…');
  };
  w.querySelector('button').addEventListener('click', go);
  if (pub) pub.addEventListener('click', () => { setRoom(''); inp.value = ''; });
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); go(); } else if (e.key === 'Escape') { e.preventDefault(); inp.blur(); } });
  inp.addEventListener('keyup', e => e.stopPropagation());
  inp.addEventListener('focus', () => w.say(''));
  for (const t of ['click', 'pointerdown', 'mousedown', 'touchstart']) w.addEventListener(t, e => e.stopPropagation());
  let said = 0; w.say = (t, err) => { m.textContent = t; m.classList.toggle('err', !!err); said = t ? performance.now() : 0; };   // (err: also shown where the start menu hides its hint line)
  w.refresh = () => {
    if (start) {
      if (document.activeElement !== inp) inp.value = priv;
      pub.style.display = priv ? '' : 'none';
      if (!said && document.activeElement !== inp) m.classList.toggle('err', urlBad), m.textContent = urlBad ? 'Ogiltig rumskod i länken – du hamnar i det öppna rummet' : priv ? 'Du spelar i privat rum ' + priv + ' (bara med samma kod och karta)' : 'Har du fått en kod? Skriv den här – annars spelar du med alla';
    } else if (said && performance.now() - said > 6000) w.say('');
  };
  roomRows.push(w); if (before) parent.insertBefore(w, before); else parent.appendChild(w); w.refresh(); return w;
}
// the start menu's code field (only on the site); main.js puts it after the name
export function roomField(parent, before) { if (SITE) try { codeRow(parent, before, true); } catch (e) { console.warn('room field', e); } }
async function copyLink(m) {
  const u = shareUrl(); let ok = false;
  if (G.touch && navigator.share) try { await navigator.share({ title: 'FRIZON', text: 'Spela FRIZON med mig! Rumskod ' + priv, url: u }); m.textContent = ''; return; } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(u); ok = true; } catch (e) { /* no clipboard access */ }
  if (!ok) try { const t = document.createElement('textarea'); t.value = u; t.style.cssText = 'position:fixed;left:-9999px;opacity:0'; document.body.appendChild(t); t.select(); ok = document.execCommand('copy'); t.remove(); } catch (e) { /* ignorera */ }
  m.textContent = ok ? 'Länken är kopierad – skicka den till dina kompisar' : 'Kopiera länken: ' + u; m.classList.toggle('sel', !ok);
}

// ---------------- UI: HUD line, pause menu, help ----------------
function buildUI() {
  const st = document.createElement('style');
  st.textContent = '#online{margin-top:4px;font-size:13px;font-weight:700;color:#8fd3ff;opacity:.9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#online:empty{display:none}'
    + '#mpbox{margin-top:14px;display:flex;flex-wrap:wrap;gap:8px;justify-content:center;align-items:center}#mpbox .small{flex-basis:100%;margin:0}'
    + 'html.touch #online{font-size:clamp(10px,2.9vmin,13px);margin-top:2px;white-space:normal}';   // (phones: the room line may take two lines rather than lose its end)
  document.head.appendChild(st);
  const hl = document.createElement('div'); hl.id = 'online'; const ck = $('clock'); if (ck) ck.after(hl); else if ($('topright')) $('topright').appendChild(hl);
  const pan = document.querySelector('#pause .panel'), box = document.createElement('div'); box.id = 'mpbox';
  box.innerHTML = '<p class="small" id="mpname"></p><button id="mpon"></button><button id="mpnew">Nytt namn</button>';
  if (pan) pan.appendChild(box); nameField(box);
  const rb = document.createElement('div'); rb.id = 'mproomb';
  rb.innerHTML = '<p id="mproom"></p><button id="mpcreate">Skapa privat rum</button><button id="mpcopy">Kopiera länk</button><button id="mppub">Tillbaka till öppet rum</button><p class="small" id="mpcopym"></p>';
  box.appendChild(rb); codeRow(rb, null, false);
  const hint = document.createElement('p'); hint.className = 'small'; hint.id = 'mphint'; hint.textContent = 'Ett privat rum gäller bara på samma karta (ön eller Gnesta) – länken tar med kartan.'; rb.appendChild(hint);
  verInto(box);
  const stop = e => e.stopPropagation();
  for (const t of ['click', 'pointerdown', 'mousedown', 'touchstart']) rb.addEventListener(t, stop);
  $('mpcreate').addEventListener('click', () => { setRoom(newCode()); $('mpcopym').textContent = 'Dela koden ' + priv + ' eller länken med dina kompisar'; });
  $('mpcopy').addEventListener('click', () => copyLink($('mpcopym')));
  $('mppub').addEventListener('click', () => { setRoom(''); $('mpcopym').textContent = ''; });
  $('mpon').addEventListener('click', e => { stop(e); on = !on; lsSet(LS_ON, on ? '1' : '0'); failed = false; retryT = 0; if (on) connect(); else disconnect(); updUI(); });
  $('mpnew').addEventListener('click', async e => { stop(e); if (!(await loadMod())) return; const n = mod.randomName(); if (net) net.setName(n); else lsSet('spelhallen:net:name', n); updUI(); if (G.adminRefresh) G.adminRefresh(); });
  for (const id of ['mpon', 'mpnew', 'mpbox']) $(id).addEventListener('pointerdown', stop);
  const help = $('help');
  if (help) { const p = document.createElement('p'); p.textContent = 'Online: du spelar automatiskt ihop med andra som är inne samtidigt (upp till 8) – ni ser, skjuter och kör på varandra, och alla ser allas polis. Trafik, stjärnor och pengar är dina egna. Bara ni kompisar? Skapa ett privat rum i pausmenyn och skicka länken (en kod gäller bara på samma karta). Alla måste ha samma version – den står i pausmenyn. Namn, rum och Online på/av finns i pausmenyn.'; help.appendChild(p); }
  updUI();
}
function updUI() {
  for (const r of nameRows) r.refresh();
  const b = $('mpon'); if (b) { b.textContent = 'Online: ' + (on ? 'på' : 'av'); b.classList.toggle('sel', on); }
  const nm = $('mpname'); if (nm) nm.textContent = !SITE ? 'Ditt namn: ' + (curName() || '–') : on ? 'Du heter ' + (curName() || '…') + ' online' : 'Du spelar ensam · namn: ' + (curName() || '–');
  for (const r of roomRows) r.refresh();
  const rs = $('mproom');
  if (rs) {
    rs.textContent = priv ? 'Privat rum: ' + priv + (on ? '' : ' (Online är av)') : on ? 'Rum: öppet – alla spelare' : 'Rum: öppet (Online är av)'; rs.classList.toggle('priv', !!priv);
    $('mpcopy').style.display = $('mppub').style.display = priv ? '' : 'none';
    $('mpcreate').textContent = priv ? 'Nytt privat rum' : 'Skapa privat rum';
  }
  hudLine();
}
function hudLine() {
  let t = '';
  if (on && net) {
    const n = live() ? Math.max(1, net.order.length) : 0, L = priv ? 'Rum ' + priv + ': ' : 'Online: ';
    t = n ? L + (n > 1 ? n + ' spelare' : priv ? 'väntar på kompisar' : 'bara du just nu') : net.status === 'searching' || net.status === 'connecting' ? L + (priv ? 'ansluter…' : 'söker…') : net.status === 'error' ? 'Online: ej ansluten' : '';
  }
  if (t !== hudTxt) { hudTxt = t; const e = $('online'); if (e) e.textContent = t; }
}

// ---------------- remotes ----------------
// (sy, sl: the vehicle's style, js/carlook.js; vy is the vertical speed)
function newSnap() { return { t: 0, x: 0, y: 0, z: 0, yaw: 0, rx: 0, rz: 0, vx: 0, vy: 0, vz: 0, mode: 0, ph: 0, ap: 0, pu: 0, rl: 0, th: 0, f: 0, w: 0, hp: 100, hv: false, vk: '', vc: 0, vi: 0, vd: 0, sy: null, sl: '', ro: '', ri: 0, rs: 0, q: new Float32Array(14) }; }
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
  const old = r.R, R = r.R = makePerson(lookOpts(meta)), g = R.group; r.rag = null; r.rise = null; r.gunK = -2; r.vest = false;   // (gun and vest are put back by updateRemote)
  if (old) {   // the look changed mid-game (js/creator.js): the new figure takes the old one's place, seat and pose; a ragdoll starts over
    const og = old.group, p = og.parent && !old.rag ? og.parent : G.scene; p.add(g); g.position.copy(og.position); g.rotation.copy(og.rotation); g.visible = og.visible;
    if (p !== G.scene) { const v = r.veh ? r.veh.v : r.rv, m = v ? vSeat(v) : 'sit'; g.position.y += seatH(old, m) - seatH(R, m); } else if (old.rag) g.rotation.set(0, 0, 0);
    if (!old.rag) { for (let i = 0; i < R.bones.length; i++) R.bones[i].quaternion.copy(old.bones[i].quaternion); R.cur.set(old.cur); R.fresh = false; }
    if (og.parent) og.parent.remove(og); freePerson(old);
  } else G.scene.add(g);
}
function removeRemote(r) {
  const R = r.R; if (R) { if (R.group.parent) R.group.parent.remove(R.group); freePerson(R); }
  if (r.tag) { G.scene.remove(r.tag); r.tag.material.map.dispose(); r.tag.material.dispose(); }
  if (r.chute) G.scene.remove(r.chute);
  if (r.veh) dropVeh(r.veh);
  for (let i = parked.length - 1; i >= 0; i--) if (parked[i].owner === r.id) { dropVeh(parked[i]); parked.splice(i, 1); }
  clearPol(r);
  remotes.delete(r.id); const i = RL.indexOf(r); if (i >= 0) RL.splice(i, 1); dmgBudget.delete(r.id); polBudget.delete(r.id);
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
  s.f = d.f; s.w = d.w; s.hp = d.h; s.hv = false; s.sy = null; s.sl = ''; s.ro = d.r ? d.r.o : ''; s.ri = d.r ? d.r.i : 0; s.rs = d.r ? d.r.s : 0;
  if (d.v && Object.prototype.hasOwnProperty.call(SPECS, d.v.k) && info[SPECS[d.v.k].model]) { s.hv = true; s.vk = d.v.k; s.vc = d.v.c; s.vi = d.v.i; s.vd = d.v.d; s.sy = d.v.y ? Array.from(d.v.y) : null; s.sl = d.v.l || ''; s.q.set(d.v.q); const q = s.q, l = Math.hypot(q[3], q[4], q[5], q[6]); for (let i = 3; i < 7; i++) q[i] /= l; }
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
  if (d.k && !p.vehicle && !ride) { lastHit = lastHit || { id: from, how, t: G.now }; p.knock(d.k[0], d.k[1], d.k[2], 0.4); }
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
  if (type === 'st' || type === 'pol') net.sendFast(type, data, to); else net.send(type, data, to);
}
// the paint actually on the body (a helicopter bought without a colour gets a random livery that is not v.color)
const PAINTS = [0xe8e8e6, 0xb3202a, 0x1f4fa8, 0xe0a81c, 0x14151a, ...COLORS];
function paintOf(v) {
  let m = null; v.chassis.traverse(o => { if (!m && o.isMesh && o.userData.veh) m = o.material; });
  if (m && m.userData.paint !== undefined) return m.userData.paint;   // (lit or not: js/assets.js vehMat)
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
  let x, y, z, yaw = p.yaw, rx = 0, rz = 0, vd = null, rd = null;
  if (ride) { const w = ride.v; mode = vSeat(w); x = w.pos.x; y = w.pos.y; z = w.pos.z; yaw = w.yaw; rd = { o: ride.owner, i: ride.nid, s: ride.seat + 1 }; f &= ~F_AIM; }
  else if (v) {
    if (!v._mpId) v._mpId = ++nidN + Math.floor(Math.random() * 1e5) * 10;
    if (!v._mpPaint || G.now - v._mpPaintT > 2) { v._mpPaint = paintOf(v); v._mpPaintT = G.now; }
    const gq = v.group.quaternion; mode = vSeat(v);
    x = v.pos.x; y = v.pos.y; z = v.pos.z; yaw = v.yaw;
    vd = { k: v.type, c: v._mpPaint & 0xffffff, i: v._mpId % 1e7, q: [r2(x), r2(y), r2(z), r3(gq.x), r3(gq.y), r3(gq.z), r3(gq.w), r2(v.vel.x), r2(v.vel.y), r2(v.vel.z), r2(v.rotor || 0), r2(v.throttle || 0), r2(v.steer || 0), v.gear ? (v.gearOut ? 1 : 0) : 1], d: v.destroyed ? 1 : 0 };
    if (v.style) { const ns = netStyle(v.style); vd.y = ns.y; if (ns.l) vd.l = ns.l; }   // the car's style (js/carlook.js): finish, rims, stripes, tint, neon, plate
  } else if (p.rag) { x = p.pos.x; y = p.pos.y; z = p.pos.z; }
  else if (g.parent === G.scene) { x = g.position.x; y = g.position.y; z = g.position.z; yaw = g.rotation.y; rx = g.rotation.x; rz = g.rotation.z; }
  else { x = p.pos.x; y = p.pos.y; z = p.pos.z; }
  send('st', { t: Math.round(now), p: [r2(x), r2(y), r2(z), r3(yaw), r3(rx), r3(rz), r2(p.vel.x), r2(p.vel.y), r2(p.vel.z)], a: [MODES.indexOf(mode), r2(p.phase % 6283.18), r3(G.camPitch), r2(p.punchT || 0), r2(p.reloadP || 0), r2(p.throwT || 0)],
    f, w: Math.max(0, WK.indexOf(inv.cur)), h: clamp(Math.round(p.hp), 0, 100), v: vd, r: rd });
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
      const v = pv.v, air = v.kind === 'heli' || v.kind === 'plane', cy = v.pos.y + (air ? 1.6 : 0.8), rr = v.spec.r * (air ? 0.8 : 0.85); if (ride && v === ride.v) continue;   // (the one we ride in)
      const lx = v.pos.x - o.x, ly = cy - o.y, lz = v.pos.z - o.z, tc = lx * d.x + ly * d.y + lz * d.z; if (tc < 0) continue;
      const d2 = lx * lx + ly * ly + lz * lz - tc * tc; if (d2 > rr * rr) continue;
      const t = tc - Math.sqrt(rr * rr - d2); if (t > 0 && t < bt) { bt = t; hitVeh.veh = pv === r.veh ? r.vpr : deadVpr; best = hitVeh; }
    }
    if (r.pol) for (const e of r.pol.list) {   // their police
      if (!e.veh) {
        if (e.dead || !e.shown) continue; const p = e.pos, t = (p.x - o.x) * d.x + (p.y + 1 - o.y) * d.y + (p.z - o.z) * d.z;
        if (t > 0 && t < bt) { const qx = o.x + d.x * t, qy = o.y + d.y * t, qz = o.z + d.z * t; if (Math.hypot(qx - p.x, qz - p.z) < 0.42 && qy > p.y - 0.1 && qy < p.y + 1.9) { bt = t; hitPed.ped = e.proxy; hitPed.head = qy > p.y + 1.5; hitPed.leg = qy < p.y + 0.8; best = hitPed; } }
        continue;
      }
      const v = e.v; if (!v.inScene) continue; const air = v.kind === 'heli', cy = v.pos.y + (air ? 1.6 : 0.8), rr = v.spec.r * (air ? 0.8 : 0.85);
      const lx = v.pos.x - o.x, ly = cy - o.y, lz = v.pos.z - o.z, tc = lx * d.x + ly * d.y + lz * d.z; if (tc < 0) continue;
      const d2 = lx * lx + ly * ly + lz * lz - tc * tc; if (d2 > rr * rr) continue;
      const t = tc - Math.sqrt(rr * rr - d2); if (t > 0 && t < bt) { bt = t; hitVeh.veh = e.proxy; best = hitVeh; }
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
  for (const r of RL) if (r.pol) for (const e of r.pol.list) {   // their police officers
    if (e.veh || e.dead || e.ragOn || !e.shown) continue; const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z, dist = Math.hypot(dx, dz);
    if (dist < w.reach && Math.abs(e.pos.y - p.pos.y) < 1.5 && (dx * fx_ + dz * fz) / (dist || 1) > 0.3) { polHit(e, w.dmg, 1, fx_, fz, 0, 0); police.crime(3); return true; }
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
  let cop = false;
  for (const r of RL) if (r.pol) for (const e of r.pol.list) {   // their police: the same damage a local explosion does (js/weapons.js explodeAt)
    if (e.dead || e.wreck || e.dist > HIDE) continue; const dx = e.pos.x - p.x, dz = e.pos.z - p.z, l = Math.hypot(dx, dz) || 1, dist = e.pos.distanceTo(p);
    if (e.veh) { const R = radius + e.v.spec.r; if (dist > R) continue; const k = clamp(1 - dist / R, 0, 1); polHit(e, 420 * k, 2, dx / l * 9 * k / e.v.spec.mass, dz / l * 9 * k / e.v.spec.mass, 0, 0); cop = true; }
    else if (dist < radius && !(G.wallBetween && G.wallBetween(p, e.pos))) { const k = 1 - dist / radius; polHit(e, 220 * k, 2, dx, dz, 4 + 12 * k, 3 + 6 * k); cop = true; }
  }
  if (cop && byPlayer) police.crime(3);
}
function mpNear(q) {
  for (const r of RL) {
    if (exposed(r) && Math.hypot(r.pos.x - q.x, r.pos.z - q.z) < 0.8 && Math.abs(r.pos.y + 1 - q.y) < 1.2) return true;
    for (const pv of vehList(r)) if ((!ride || pv.v !== ride.v) && pv.v.pos.distanceTo(q) < pv.v.spec.r + 0.6) return true;
    if (r.pol) for (const e of r.pol.list) {
      if (e.veh) { if (e.v.inScene && e.v.pos.distanceTo(q) < e.v.spec.r + 0.6) return true; }
      else if (!e.dead && e.shown && Math.hypot(e.pos.x - q.x, e.pos.z - q.z) < 0.8 && Math.abs(e.pos.y + 1 - q.y) < 1.2) return true;
    }
  }
  return false;
}
function mpBlips(ctx, tf, s) {
  const blink = (G.now * 3 % 1) < 0.5;   // their police: the same blips as our own (js/hud.js)
  for (const r of RL) if (r.pol) for (const e of r.pol.list) {
    if (e.dead || e.wreck || !e.seen) continue; const [x, y] = tf(e.pos.x, e.pos.z);
    ctx.fillStyle = blink ? '#ff3030' : '#3060ff'; ctx.beginPath(); ctx.arc(x, y, (e.veh ? 4.2 : 3) * s, 0, 7); ctx.fill();
  }
  for (const r of RL) {
    if (!r.n) continue; const [x, y] = tf(r.pos.x, r.pos.z), rad = 6.5 * s;
    ctx.globalAlpha = r.away ? 0.55 : 1; ctx.fillStyle = r.col; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#111'; ctx.font = `900 ${9.5 * s}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText((r.name[0] || '?').toUpperCase(), x, y + 0.5);
  }
  ctx.globalAlpha = 1;
}

// ---------------- shared police ----------------
// Every player simulates their own police (it only ever chases its owner) and sends it ~6.7 times a second to the players near
// them: 'pol' = { t, o: origin [x,y,z] (m), w: wanted level, p: officers, v: vehicles }. Positions are decimetres relative to the
// origin, angles centiradians. An entity that has not changed since the last message is sent as just [id]; every 8th message
// is a full one (for whoever just came close). Officer [id, x, y, z, yaw, s]: s = anim 0-3 (idle/walk/run/stagger) | 4 aiming |
// 8 punching | 16 ragdoll | 32 dead | 128 fired | gun << 8 (0 none, 1 pistol, 2 smg, 3 rifle) | 1024 insatsstyrka.
// Vehicle [id, kind (0 car, 1 insatsbil, 2 heli), x, y, z, yaw, pitch, roll, s]: s = 1 crew seated | 2 wreck | 4 fired | rotor (0-7) << 3.
// The others draw interpolated copies (280 ms behind), solid, with blips; hits on them go to the owner as 'phit', who applies
// them to the real officer / vehicle (no stars for the owner) and answers a kill with 'pdie' (stars for the shooter).
const POL_MS = 150, PDELAY = 280, PNS = 5, PF = 7, MAXP = 28, MAXV = 12, PSEND = 700, PRANGE = 800, PKEY = 8;
const PKIND = ['police', 'swat', 'heli'], PGUN = [null, 'pistol', 'smg', 'rifle'], PMODE = ['idle', 'walk', 'run', 'stagger'], TAU = Math.PI * 2;
const own = new Map(), polTo = [], polBudget = new Map(), eul = new THREE.Euler();
let polT = 0, pidN = 0, polN = 0, polHitT = -99;
const panim = { mode: 'idle', phase: 0, time: 0, aim: false, aimPitch: 0, punch: 0, k: 0, fwd: false };
const nextPid = () => (pidN = pidN % 9999999 + 1);
function sendPolice() {
  own.clear(); polTo.length = 0;
  for (const r of RL) if (r.n && r.dist < PSEND) polTo.push(r.id);   // only to the players close enough to see it
  if (!polTo.length) return;
  const pp = G.player.pos, ox = Math.round(pp.x), oy = Math.round(pp.y), oz = Math.round(pp.z), key = polN++ % PKEY === 0, P = [], Vs = [];
  for (let pass = 0; pass < 2; pass++) for (const n of G.peds) {   // the living first, then the bodies
    if (!n.cop || n.removed || n.dead !== (pass === 1) || P.length >= MAXP) continue;
    const ax = Math.round(n.pos.x * 10), ay = Math.round(n.pos.y * 10), az = Math.round(n.pos.z * 10); if (Math.abs(ax - ox * 10) > PRANGE * 10 || Math.abs(az - oz * 10) > PRANGE * 10 || Math.abs(ay - oy * 10) > PRANGE * 10) continue;
    const id = n._pid || (n._pid = nextPid()), gun = n.person.gun ? (n.gun === 'rifle' ? 3 : n.gun === 'smg' ? 2 : 1) : 0, yaw = Math.round(((n.yaw % TAU) + TAU) % TAU * 100);
    const s = (n.stagT > 0 ? 3 : n.anim === 'run' ? 2 : n.anim === 'walk' ? 1 : 0) | (n.aiming ? 4 : 0) | (n.punchT > 0.5 ? 8 : 0) | (n.rag ? 16 : 0) | (n.dead ? 32 : 0) | gun << 8 | (n.swat ? 1024 : 0);
    own.set(id, n); const L = n._pl || (n._pl = new Int32Array(5)), shot = n._mpShot; n._mpShot = false;
    if (!key && !shot && L[0] === ax && L[1] === ay && L[2] === az && L[3] === yaw && L[4] === s) { P.push([id]); continue; }
    L[0] = ax; L[1] = ay; L[2] = az; L[3] = yaw; L[4] = s; P.push([id, ax - ox * 10, ay - oy * 10, az - oz * 10, yaw, s | (shot ? 128 : 0)]);
  }
  for (const v of G.vehicles) {
    if (!v.cop || v.stolen || v.station || v.driver === 'player' || Vs.length >= MAXV) continue;   // (the cars parked at the stations are the same for everyone)
    const k = v.type === 'swat' ? 1 : v.kind === 'heli' ? 2 : v.type === 'police' ? 0 : -1; if (k < 0) continue;
    const ax = Math.round(v.pos.x * 10), ay = Math.round(v.pos.y * 10), az = Math.round(v.pos.z * 10); if (Math.abs(ax - ox * 10) > PRANGE * 10 || Math.abs(az - oz * 10) > PRANGE * 10 || Math.abs(ay - oy * 10) > PRANGE * 10) continue;
    eul.setFromQuaternion(v.group.quaternion, 'YXZ');
    const id = v._pid || (v._pid = nextPid()), yaw = Math.round(((eul.y % TAU) + TAU) % TAU * 100), pi = Math.round(clamp(eul.x, -3.14, 3.14) * 100), ro = Math.round(clamp(eul.z, -3.14, 3.14) * 100);
    const s = (v.rider ? 1 : 0) | (v.destroyed ? 2 : 0) | Math.round(clamp(v.rotor || 0, 0, 1) * 7) << 3;
    own.set(id, v); const L = v._pl || (v._pl = new Int32Array(7)), shot = v._mpShot; v._mpShot = false;
    if (!key && !shot && L[0] === ax && L[1] === ay && L[2] === az && L[3] === yaw && L[4] === pi && L[5] === ro && L[6] === s) { Vs.push([id]); continue; }
    L[0] = ax; L[1] = ay; L[2] = az; L[3] = yaw; L[4] = pi; L[5] = ro; L[6] = s; Vs.push([id, k, ax - ox * 10, ay - oy * 10, az - oz * 10, yaw, pi, ro, s | (shot ? 4 : 0)]);
  }
  if (!P.length && !Vs.length && !key && !online.polSent) return;   // nothing to show (one empty message clears the copies)
  online.polSent = P.length + Vs.length > 0;
  const msg = { t: Math.round(performance.now()), o: [ox, oy, oz], w: G.wanted, p: P, v: Vs };
  if (online.debug) { stats.pbytes += JSON.stringify(msg).length + 20; stats.pmsgs++; }
  send('pol', msg, polTo.length >= net.order.length - 1 ? undefined : polTo.slice());
}
function newPol() { return { off: null, ts: new Float64Array(PNS), head: 0, n: 0, gen: 0, w: 0, last: 0, map: new Map(), list: [], np: 0, nv: 0 }; }
function onPol(d, from) {
  const r = getRemote(from); if (!r) return; const now = performance.now(), Q = r.pol || (r.pol = newPol());
  if (Q.n && d.t <= Q.ts[(Q.head + PNS - 1) % PNS]) { if (Q.ts[(Q.head + PNS - 1) % PNS] - d.t < 10000) return; Q.n = 0; Q.off = null; }   // (a clock far behind: start over)
  const smp = now - d.t; if (Q.off == null || smp < Q.off) Q.off = smp; else Q.off += (smp - Q.off) * 0.01;
  const slot = Q.head, prev = (slot + PNS - 1) % PNS; Q.head = (Q.head + 1) % PNS; Q.n = Math.min(PNS, Q.n + 1); Q.ts[slot] = d.t; Q.w = d.w; Q.gen++; Q.last = now;
  const o = d.o;
  for (const a of d.p) readEnt(Q, r, a, false, slot, prev, o);
  for (const a of d.v) readEnt(Q, r, a, true, slot, prev, o);
  for (let i = Q.list.length - 1; i >= 0; i--) if (Q.list[i].gen !== Q.gen) dropEnt(Q, i);   // not in the message: gone
}
function readEnt(Q, r, a, veh, slot, prev, o) {
  let e = Q.map.get(a[0]);
  if (e && e.veh !== veh) return;
  if (a.length === 1) {   // unchanged since the last message
    if (!e || e.gen === Q.gen) return; e.gen = Q.gen; e.has[slot] = e.has[prev];
    const B = e.buf; for (let i = 0; i < PF; i++) B[slot * PF + i] = B[prev * PF + i]; B[slot * PF + 6] = B[prev * PF + 6] & (veh ? ~4 : ~128); return;
  }
  const j = veh ? 2 : 1, x = o[0] + a[j] / 10, y = o[1] + a[j + 1] / 10, z = o[2] + a[j + 2] / 10, yaw = a[j + 3] / 100, pi = veh ? a[6] / 100 : 0, ro = veh ? a[7] / 100 : 0, s = veh ? a[8] : a[5];
  // impossible values: dropped
  if (Math.abs(a[j]) > PRANGE * 10 || Math.abs(a[j + 1]) > PRANGE * 10 || Math.abs(a[j + 2]) > PRANGE * 10 || yaw < 0 || yaw > 6.3 || Math.abs(pi) > 3.15 || Math.abs(ro) > 3.15 || s < 0 || s > (veh ? 63 : 2047) || (veh && (a[1] < 0 || a[1] > 2)) || ((s >> 8) & 3) > 3) return;
  if (!e) {
    if (veh ? Q.nv >= MAXV : Q.np >= MAXP) return;
    e = newEnt(r, a[0], veh, veh ? a[1] : (s & 1024 ? 1 : 0), x, y, z, yaw); Q.map.set(a[0], e); Q.list.push(e); if (veh) Q.nv++; else Q.np++;
  }
  if (e.gen === Q.gen) return; e.gen = Q.gen;
  const B = e.buf, k = slot * PF; B[k] = x; B[k + 1] = y; B[k + 2] = z; B[k + 3] = yaw; B[k + 4] = pi; B[k + 5] = ro; B[k + 6] = s; e.has[slot] = 1;
  if (veh ? s & 4 : s & 128) shotFx(r, e, x, y, z, yaw, s);
}
function newEnt(r, id, veh, kind, x, y, z, yaw) {
  const e = { id, veh, kind, owner: r, buf: new Float32Array(PNS * PF), has: new Uint8Array(PNS), gen: 0, pos: new THREE.Vector3(x, y, z), vel: new THREE.Vector3(), x, y, z, yaw, s: 0,
    R: null, v: null, rise: null, gunK: -1, phase: 0, punch: 0, pu0: false, shown: false, seen: false, dist: 1e9, dead: false, ragOn: false, wreck: false, burnt: false, spin: 0, fxT: 0, ramT: -9, proxy: null,
    pend: { d: 0, h: 0, kx: 0, kz: 0, f: 0, u: 0, k: false } };
  if (veh) {
    const v = e.v = new Vehicle(PKIND[kind], x, z, yaw, kind === 2 ? 0x14151a : undefined); v.pos.set(x, y, z); v.cop = true; v.driver = null; if (kind === 1) lightBar(v);
    e.proxy = { veh: true, cop: true, driver: null, kind: v.kind, damage: a => polHit(e, a, 0, 0, 0, 0, 0) };   // (a shot: js/police.js onVehicleShot gives the shooter the stars)
  } else {
    const R = e.R = makePerson(kind ? SWAT : COP); if (kind) { setVest(R, true); setHelmet(R, true); } R.group.position.set(x, y, z); R.group.visible = false; G.scene.add(R.group);
    e.proxy = { pos: e.pos, dead: false, cop: true, swat: !!kind, hurt: (d, byP, dx, dz, melee, force, up) => { polHit(e, d, melee ? 1 : 0, dx, dz, force || 0, up || 0); if (byP) police.crime(3); } };
  }
  return e;
}
function dropEnt(Q, i) {
  const e = Q.list[i]; Q.list.splice(i, 1); Q.map.delete(e.id); if (e.veh) Q.nv--; else Q.np--;
  if (e.v) { e.v.removeRider(); e.v.setScene(false); e.v.freeDents && e.v.freeDents(); }
  if (e.R) { if (e.R.group.parent) e.R.group.parent.remove(e.R.group); freePerson(e.R); }
}
function clearPol(r) { const Q = r.pol; if (!Q) return; while (Q.list.length) dropEnt(Q, Q.list.length - 1); r.pol = null; }
// a remote officer fires: tracer and sound towards the player they chase (their owner)
function shotFx(r, e, x, y, z, yaw, s) {
  if (Math.hypot(x - G.player.pos.x, z - G.player.pos.z) > HIDE) return;
  const heli = e.veh && e.kind === 2; t0.set(x + (e.veh ? 0 : Math.sin(yaw) * 0.7), y + (heli ? 1 : e.veh ? 1.3 : 1.4), z + (e.veh ? 0 : Math.cos(yaw) * 0.7));
  t1.set(r.pos.x + (Math.random() - 0.5) * 3, r.pos.y + 1.1 + Math.random(), r.pos.z + (Math.random() - 0.5) * 3);
  { const L = t0.distanceTo(t1); t1.sub(t0).multiplyScalar(1 / L); const t = rayStatic(t0.x, t0.y, t0.z, t1.x, t1.y, t1.z, L, 1.0); t1.multiplyScalar(t).add(t0); }   // (the tracer stops at a wall, like the shot on the owner's screen)
  fx.tracer(t0, t1); if (!e.veh) fx.flash(t0, 12, 0.04);
  sfx.shot(heli ? 'rifle' : e.veh ? 'pistol' : PGUN[(s >> 8) & 3] || 'pistol', G.camera.position.distanceTo(t0));
}
function updatePol(r, dt) {
  const Q = r.pol; if (!Q || !Q.n) return;
  const now = performance.now(); if (now - Q.last > 3000) { clearPol(r); return; }   // the owner stopped sending
  const rt = now - Q.off - PDELAY; let ia = -1, ib = -1;
  for (let i = 0; i < Q.n; i++) { const s = (Q.head + PNS - Q.n + i) % PNS; if (Q.ts[s] <= rt) ia = s; else { ib = s; break; } }
  for (const e of Q.list) poseEnt(r, Q, e, ia, ib, rt, dt);
}
function poseEnt(r, Q, e, ia, ib, rt, dt) {
  let a = ia >= 0 && e.has[ia] ? ia : -1, b = ib >= 0 && e.has[ib] ? ib : -1;
  if (a < 0 && b < 0) { for (let i = 0; i < Q.n; i++) { const s = (Q.head + PNS - 1 - i) % PNS; if (e.has[s]) { a = s; break; } } if (a < 0) return; }
  const B = e.buf, A0 = (a >= 0 ? a : b) * PF; let x = B[A0], y = B[A0 + 1], z = B[A0 + 2], yaw = B[A0 + 3], pi = B[A0 + 4], ro = B[A0 + 5]; const s = B[A0 + 6];
  if (a >= 0 && b >= 0) {
    const B0 = b * PF, span = Math.max(1, Q.ts[b] - Q.ts[a]), k = clamp((rt - Q.ts[a]) / span, 0, 1);
    e.vel.set((B[B0] - x) * 1000 / span, (B[B0 + 1] - y) * 1000 / span, (B[B0 + 2] - z) * 1000 / span);
    x += (B[B0] - x) * k; y += (B[B0 + 1] - y) * k; z += (B[B0 + 2] - z) * k; yaw += angDiff(B[B0 + 3], yaw) * k; pi += (B[B0 + 4] - pi) * k; ro += (B[B0 + 5] - ro) * k;
  } else e.vel.set(0, 0, 0);
  e.seen = true; const p = G.player.pos; e.dist = Math.hypot(x - p.x, z - p.z);
  if (e.veh) {
    const v = e.v; e.wreck = (s & 2) !== 0; e.pos.set(x, y, z); v.pos.set(x, y, z); v.vel.copy(e.vel); v.yaw = yaw;
    const inR = e.dist < Math.min(G.Q.far, 900); v.setScene(inR); e.shown = inR;
    if (Q.w > 0 && !e.wreck && e.dist < 400) { G.mpSiren = true; if (e.kind !== 2 && e.dist < 220) G.mpSirenNear = true; }
    if (!inR) return;
    v.group.position.copy(v.pos); v.group.rotation.set(pi, yaw, ro);
    const crew = (s & 1) !== 0 && e.kind !== 2 && !e.wreck; if (crew && !v.rider) v.addRider(e.kind === 1 ? SWAT : COP); else if (!crew && v.rider) v.removeRider();
    if (e.wreck) {
      if (!e.burnt) { e.burnt = true; v.destroyed = true; v.group.traverse(o => { if (o.isMesh && !o.isSkinnedMesh) o.material = charred; }); }
      e.fxT -= dt; if (e.fxT < 0 && e.dist < 300) { e.fxT = 0.15; t0.set(x, y + 1.2, z); fx.smoke(t0, 0.1, 1.1); }
      return;
    }
    const f = dt * 60; v.rotor = ((s >> 3) & 7) / 7;
    if (v.rotorMain) v.rotorMain.rotation.y += v.rotor * 0.9 * f;
    if (v.rotorTail) v.rotorTail.rotation.x += v.rotor * 1.3 * f;
    e.spin += (e.vel.x * Math.sin(yaw) + e.vel.z * Math.cos(yaw)) / (v.wheelR || 0.34) * dt;
    const W = v.wheels; for (let i = 0; i < W.length; i++) W[i].rotation.x = e.spin;
    return;
  }
  // an officer on foot
  const R = e.R, g = R.group, dead = (s & 32) !== 0, rag = dead || (s & 16) !== 0; e.dead = dead; e.proxy.dead = dead; e.ragOn = rag;
  const cp = G.camera.position, ex = x - cp.x, ez = z - cp.z, el = Math.hypot(ex, ez);
  const vis = e.dist < 150 && (el < 10 || (ex * camDir.x + ez * camDir.z) / el > 0.4 || Math.abs(camDir.y) > 0.6); g.visible = vis; e.shown = e.dist < 150; R.mesh.castShadow = el < 45;
  const gk = (s >> 8) & 3; if (gk !== e.gunK) { e.gunK = gk; setGun(R, gk ? 'gun_' + PGUN[gk] : null); }
  if (rag) {
    if (!R.rag) { g.position.set(x, y, z); g.rotation.set(0, yaw, 0); startRagdoll(R, e.vel.x, e.vel.y + 1, e.vel.z, { bias: 0.4 }); }
    if (e.dist < 170) stepRagdoll(R.rag, dt);
    const gr = R.rag; e.pos.set(gr.hips.x, gr.floorY, gr.hips.z);
    if (Math.hypot(gr.hips.x - x, gr.hips.z - z) > 6) resetRagdoll(R);   // drifted too far from the real body: start over
    return;
  }
  e.pos.set(x, y, z);
  if (R.rag) { if (Math.hypot(R.rag.hips.x - x, R.rag.hips.z - z) > 8) { resetRagdoll(R); e.rise = null; } else { t0.set(x, y, z); e.rise = { t: 0, snap: endRagdoll(R, t0, yaw) }; } }
  if (e.dist < 120 && vis) {
    if (e.rise) {
      const k = e.rise; k.t += dt; panim.mode = 'getup'; panim.k = ease(clamp((k.t - 0.3) / 0.55, 0, 1)); animate(R, dt, panim, 0); blendFromRagdoll(R, k.snap, ease(clamp(k.t / 0.42, 0, 1)));
      if (k.t >= 0.9) e.rise = null;
    } else {
      const m = s & 3, sp = Math.hypot(e.vel.x, e.vel.z);
      if (m === 3) e.phase -= dt * 11; else if (m) e.phase += dt * (m === 2 ? 4.4 + sp * 1.02 : 2.6 + sp * 1.35);
      if ((s & 8) && !e.pu0) e.punch = 1; e.pu0 = (s & 8) !== 0; e.punch = Math.max(0, e.punch - dt * 2.5);
      panim.mode = PMODE[m]; panim.phase = e.phase; panim.time = G.now; panim.aim = (s & 4) !== 0 && !!R.gun; panim.punch = e.punch; panim.k = 1; panim.fwd = false;
      panim.aimPitch = -Math.atan2(r.pos.y - y, Math.hypot(r.pos.x - x, r.pos.z - z) || 1);
      animate(R, dt, panim);
    }
  } else if (e.rise) e.rise = null;
  g.position.set(x, y, z); g.rotation.set(0, yaw, 0);
}
// our hits on someone else's police: collected per frame, sent reliably to the owner
function polHit(e, d, how, kx, kz, f, u) {
  if (!live() || e.dead || e.wreck) return; const P = e.pend; P.d += d; P.h = how; P.kx = kx; P.kz = kz; P.f = Math.max(P.f, f); P.u = Math.max(P.u, u); P.k = true; polHitT = G.now;
}
function flushPolHits() {
  for (const r of RL) if (r.pol) for (const e of r.pol.list) {
    const P = e.pend; if (!P.k) continue;
    send('phit', { e: e.id, d: r2(clamp(P.d, 0, 500)), h: P.h, k: [r2(clamp(P.kx, -40, 40)), r2(clamp(P.kz, -40, 40)), r2(clamp(P.f, -40, 40)), r2(clamp(P.u, -40, 40))] }, r.id);
    P.d = P.kx = P.kz = P.f = P.u = 0; P.k = false; P.h = 0;
  }
}
// someone hit one of our officers / police vehicles: check that they are about where we see them, limit the damage per second, apply it (no stars for us)
function onPhit(d, from) {
  stats.ev.phit++;
  const r = remotes.get(from), o = own.get(d.e); if (!r || !r.n || !o || G.player.dead) return;
  const how = d.h, lim = how === 1 ? 8 : how === 2 ? 60 : how === 3 ? 40 : 800, k = d.k;
  if (r.pos.distanceTo(o.pos) > lim + 25) return;
  const now = performance.now(); let b = polBudget.get(from); if (!b) polBudget.set(from, b = { tok: 600, t: now });
  b.tok = Math.min(600, b.tok + (now - b.t) / 1000 * 400); b.t = now;
  if (o.spec) {   // a vehicle
    if (o.destroyed || o.hp <= 0) return; const dmg = Math.min(d.d, 450, b.tok); b.tok -= dmg;
    o.damage(dmg, false); if (k) { o.vel.x += clamp(k[0], -12, 12); o.vel.z += clamp(k[1], -12, 12); o.wake(); }
    if (o.hp <= 0) send('pdie', { k: o.kind === 'heli' ? 3 : 2 }, from);
    return;
  }
  if (o.dead || o.removed) return;
  if (how === 3) { if (b.tok < 40) return; b.tok -= 40; o.fling(k ? k[0] : 0, k ? k[1] : 0, Math.min(d.d, 60), false); }   // run over (d = speed)
  else { const dmg = Math.min(d.d, 300, b.tok); b.tok -= dmg; o.hurt(dmg, false, k ? k[0] : 0, k ? k[1] : 0, how === 1, k ? k[2] : 0, k ? k[3] : 0); }
  if (o.dead) send('pdie', { k: o.swat ? 1 : 0 }, from);
}
// the owner says we killed one of their officers / wrecked a police vehicle: stars for us, as if it were our own police
function onPdie(d, from) {
  stats.ev.pdie++;
  if (!remotes.get(from) || G.now - polHitT > 6) return;
  if (d.k <= 1) police.kill({ cop: true, swat: d.k === 1 }); else police.wreck(d.k === 3);
  inv.kill = 0.35; inv.hit = 0.18;
}
// their officers and vehicles are solid; their cars knock us down; our vehicle hitting them is a hit sent to the owner
function polCollide() {
  const p = G.player, foot = !p.vehicle && !p.seq && !p.dead && !p.rag && !ride, pv = p.vehicle && p.vehicle.driver === 'player' ? p.vehicle : null;
  for (const r of RL) if (r.pol) for (const e of r.pol.list) {
    if (e.dist > 140) continue;
    if (!e.veh) {
      if (e.ragOn || !e.shown) continue;
      if (foot) {
        const dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z, d = Math.hypot(dx, dz);
        if (d < 0.62 && d > 0.001 && Math.abs(e.pos.y - p.pos.y) < 1.6) { const pen = 0.62 - d; p.pos.x += dx / d * pen; p.pos.z += dz / d * pen; p.person.group.position.x = p.pos.x; p.person.group.position.z = p.pos.z; }
      } else if (pv && G.now - e.ramT > 1 && pv.speed >= 2.5) {
        const dx = e.pos.x - pv.pos.x, dz = e.pos.z - pv.pos.z, R = pv.spec.r * 0.72 + 0.3;
        if (dx * dx + dz * dz < R * R && Math.abs(e.pos.y - pv.pos.y) < 2 && dx * pv.vel.x + dz * pv.vel.z > 0) { e.ramT = G.now; polHit(e, pv.speed, 3, pv.vel.x, pv.vel.z, 0, 0); police.crime(3); sfx.punch(); }
      }
      continue;
    }
    const b = e.v; if (!b.inScene) continue; const sp = Math.hypot(e.vel.x, e.vel.z), moving = !e.wreck;
    if (foot && Math.abs(b.pos.y - p.pos.y) < 2.2) {
      const dx = p.pos.x - b.pos.x, dz = p.pos.z - b.pos.z, R = b.spec.r * 0.7 + 0.35, d = Math.hypot(dx, dz);
      if (d < R && d > 0.01) {
        p.pos.x += dx / d * (R - d); p.pos.z += dz / d * (R - d); p.person.group.position.x = p.pos.x; p.person.group.position.z = p.pos.z;
        if (moving && sp > 5.5 && dx * b.vel.x + dz * b.vel.z > 0) { sfx.punch(); p.damage(Math.min(40, (sp - 5) * 2)); p.knock(b.vel.x * 0.9, 2.2 + sp * 0.15, b.vel.z * 0.9, -0.4); return; }
      }
    }
    for (const a of G.vehicles) {   // local vehicles bounce off it; ours also damages it (sent to the owner)
      if (!a.active || a.destroyed) continue;
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, R2 = (a.spec.r + b.spec.r) * 0.78, d2 = dx * dx + dz * dz;
      if (d2 >= R2 * R2 || Math.abs(a.pos.y - b.pos.y) > 2.6) continue;
      const d = Math.sqrt(d2) || 0.01, nx = dx / d, nz = dz / d, ma = a.spec.mass, mb = b.spec.mass, t = ma + mb;
      a.pos.x -= nx * (R2 - d); a.pos.z -= nz * (R2 - d); a.asleep = false;
      const vn = (b.vel.x * (moving ? 1 : 0) - a.vel.x) * nx + (b.vel.z * (moving ? 1 : 0) - a.vel.z) * nz;
      if (vn < 0) {
        const jm = -1.3 * vn / (1 / ma + 1 / mb); a.vel.x -= nx * jm / ma; a.vel.z -= nz * jm / ma; if (a.kind === 'plane') a.fs = a.speed;
        const imp = -vn;
        if (imp > 5) {
          a.damage((imp - 5) * 1.6 * mb / t * 2, false); a.dent(a.pos.x + nx * 9, a.pos.z + nz * 9, -nx, -nz, clamp((imp - 4) * 0.045 * mb / t, 0.05, 0.3)); t0.set(a.pos.x + nx * a.spec.r * 0.8, a.pos.y + 0.8, a.pos.z + nz * a.spec.r * 0.8); fx.sparks(t0, 10); sfx.crash(imp / 18, G.camera.position.distanceTo(a.pos));
          if (a === pv && G.now - e.ramT > 0.4) { e.ramT = G.now; polHit(e, (imp - 5) * 1.6 * ma / t * 2, 3, nx * jm / mb, nz * jm / mb, 0, 0); if (imp > 10) police.crime(3); }
        }
      }
    }
    if (moving && sp > 2.5) for (const n of G.peds) {   // local pedestrians get run over by their police cars too
      if (n.rag || n.rise || n.dead || Math.abs(n.pos.y - b.pos.y) > 2) continue;
      const dx = n.pos.x - b.pos.x, dz = n.pos.z - b.pos.z, R = b.spec.r * 0.72 + 0.3;
      if (dx * dx + dz * dz < R * R && dx * b.vel.x + dz * b.vel.z > 0) n.fling(b.vel.x, b.vel.z, sp, false);
    }
  }
}

// ---------------- riding along: passengers in another player's vehicle ----------------
// Press F next to a vehicle someone else drives (or left parked while still in the room) to take the first free passenger seat.
// The passenger's 'st' carries r = { o: owner, i: vehicle id, s: seat }; everyone (the driver too, in the real vehicle) seats
// the avatar in that vehicle. The passenger decides everything about their own body: crashes and wrecks throw them out here.
const NOSEATS = [], SEATS = new Map();
function seatsOf(v) {
  let L = SEATS.get(v.type); if (L) return L;
  const s = v.spec.seat, k = v.kind, t = v.type, x = s[0], y = s[1], z = s[2];
  L = t === 'bicycle' || t === 'jet' ? NOSEATS : k === 'bike' || k === 'quad' || t === 'jetski' ? [[0, y + 0.06, z - 0.5]] : k === 'boat' ? [[x ? -x : -0.45, y, z + 0.9]]
    : k === 'car' ? v.spec.pass || [[-x, y, z], [x, y, z - 0.95], [-x, y, z - 0.95]] : k === 'heli' ? [[-x, y, z], [x, y, z - 1.2], [-x, y, z - 1.2]]
    : t === 'plane' || t === 'stunt' ? [[-x, y, z]] : t === 'bizjet' || t === 'airliner' ? [[-x, y, z], [0.5, y, z - 3], [-0.5, y, z - 3], [0.5, y, z - 5]] : NOSEATS;
  SEATS.set(v.type, L); return L;
}
// the vehicle a rider says they sit in: ours (we drive it, or left it), or another player's (driven or parked)
function rideVeh(owner, nid) {
  if (!owner || !nid || !net) return null;
  if (owner === net.selfId) { const v = G.player.vehicle; if (v && v._mpId && v._mpId % 1e7 === nid) return v; for (const u of G.vehicles) if (u._mpId && u._mpId % 1e7 === nid && !u.destroyed) return u; return null; }
  const o = remotes.get(owner); if (!o) return null; if (o.veh && o.veh.nid === nid) return o.veh.v;
  for (const pv of parked) if (pv.owner === owner && pv.nid === nid) return pv.v; return null;
}
function takenMask(owner, nid) { let m = 0; for (const r of RL) { const c = r.cur; if (c.ro === owner && c.ri === nid && c.rs > 0 && performance.now() - r.lastRecv < 3000) m |= 1 << (c.rs - 1); } return m; }
let ride = null, rideTgt = null, rideHintKey = '';
const rideNear = { ride: true, driver: false, full: false, spec: { name: '' } }, vh = new Float32Array(24);
function rideTarget() {   // another player's vehicle we stand next to
  const p = G.player; if (ride || p.vehicle || p.seq || p.dead || p.down || !live()) return null;
  let best = null, bd = 2.6;
  for (const r of RL) for (const pv of vehList(r)) {
    const v = pv.v; if (v.destroyed || pv.burnt || !seatsOf(v).length || (p.swim && v.kind !== 'boat')) continue;
    let d = Math.hypot(v.pos.x - p.pos.x, v.pos.z - p.pos.z) - v.spec.r - (v.kind === 'boat' ? 1.6 : 0);
    if (v.spec.doorW) { d = 1e9; for (const s of [1, -1]) { v.doorPoint(s, t0); d = Math.min(d, Math.hypot(t0.x - p.pos.x, t0.z - p.pos.z) - 1.4); } }
    if (d < bd && Math.abs(v.pos.y - p.pos.y) < (v.kind === 'boat' ? 4.5 : 3)) { bd = d; best = pv; }
  }
  return best;
}
function freeSeat(pv, skip = -1) { const S = seatsOf(pv.v), m = takenMask(pv.owner, pv.nid); for (let i = 0; i < S.length; i++) if (i !== skip && !(m & (1 << i))) return i; return -1; }
function board() {
  const pv = rideTgt; if (!pv) return; const r = remotes.get(pv.owner); if (!r) return;
  const s = freeSeat(pv); if (s < 0) { G.hud.msg('Fullt'); return; }
  const p = G.player, P = p.person, g = P.group, v = pv.v; ride = { pv, v, owner: pv.owner, nid: pv.nid, seat: s, n: 0 }; G.mpRideV = v; vh.fill(0);
  p.speedNow = 0; p.swim = false; p.chute && p.dropChute(); setGun(P, null); seatRider(); sfx.door(); G.hud.msg('Du åker med ' + r.name);
}
function seatRider() {
  const P = G.player.person, g = P.group, v = ride.v, q = seatsOf(v)[ride.seat];
  if (g.parent !== v.chassis) v.chassis.add(g); g.position.set(q[0], q[1] + 0.1 - seatH(P, vSeat(v)), q[2]); g.rotation.set(0, 0, 0); P.fresh = true; g.visible = v.kind !== 'plane' || !!v.spec.showPilot;
}
// out of the seat, by the same rules as a driver bailing out (js/player.js leave: steps out slow, tumbles fast, free fall high up, swims from boats)
function unboard(force, why = 'F') {
  if (!ride) return; const p = G.player, v = ride.v; ride = null; online.rideOut = why; G.mpRideV = null; p.vehicle = v;
  v.onGround = v.pos.y - supportY(v.pos.x, v.pos.z, v.pos.y + 1) < 1.5;   // (a copy is never simulated here: high up = free fall and the parachute)
  p.leave(force); v.driver = null; equip();
}
function rideStep(dt) {
  rideTgt = rideTarget(); let key = '';
  if (rideTgt) { const r = remotes.get(rideTgt.owner), full = freeSeat(rideTgt) < 0; rideNear.full = full; rideNear.spec.name = r ? r.name : ''; key = (full ? 'F' : 'R') + rideNear.spec.name + (G.touch ? 1 : 0); if (key !== rideHintKey) G.mpRideHint = full ? 'Fullt' : (G.touch ? 'Åk med ' : 'F – åk med ') + rideNear.spec.name; }
  else if (ride) { key = 'U' + (G.touch ? 1 : 0); if (key !== rideHintKey) G.mpRideHint = G.touch ? 'Du åker med – KLIV UR' : 'Du åker med · F – kliv ur'; }
  else G.mpRideHint = '';
  rideHintKey = key; G.mpRideNear = rideTgt ? rideNear : null;
  if (!ride) return;
  const p = G.player, v = ride.v, pv = ride.pv, o = remotes.get(ride.owner);
  if (!o || !live() || (o.veh !== pv && !parked.includes(pv))) { unboard(true, 'gone'); return; }   // the driver left the room / the vehicle is gone: on the ground right here
  if (v.destroyed || pv.burnt) { unboard(true, 'wreck'); p.damage(v.kind === 'heli' || v.kind === 'plane' ? 300 : 85); return; }
  for (const r of RL) { const c = r.cur; if (c.ro === ride.owner && c.ri === ride.nid && c.rs === ride.seat + 1 && r.id < net.selfId) { const s = freeSeat(pv, ride.seat); if (s < 0) { G.hud.msg('Fullt'); unboard(true, 'full'); return; } ride.seat = s; seatRider(); } }   // two took the same seat at once: the lower id keeps it
  // a hard crash throws us out too (judged from the vehicle's motion over the last 0.2 s)
  const i = ride.n++ % 12; const ox = vh[i * 2], oz = vh[i * 2 + 1]; vh[i * 2] = v.vel.x; vh[i * 2 + 1] = v.vel.z;
  if (ride.n > 12) {
    const os = Math.hypot(ox, oz), dv = os > 1 ? (ox * (ox - v.vel.x) + oz * (oz - v.vel.z)) / os : 0, k = v.kind, lim = k === 'car' ? 20 : k === 'bike' || k === 'quad' || v.type === 'jetski' ? 9 : k === 'boat' ? 18 : 1e9;
    if (dv > lim) { online.rideOut = 'crash ' + dv.toFixed(1); ride = null; G.mpRideV = null; p.vehicle = v; p.thrown(v, ox, oz, dv, k === 'car'); v.driver = null; equip(); return; }
  }
  p.pos.copy(v.pos); p.vel.copy(v.vel); p.yaw = v.yaw; p.vy = 0; p.speedNow = 0; p.onGround = true; p.airT = 0;
  const P = p.person; if (P.group.visible) { anim.mode = vSeat(v); anim.crank = 0; anim.cyc = v.spec.cyc; anim.seat = v.spec.seat; anim.steer = 0; anim.recline = v.recline; anim.phase = 0; anim.aim = false; anim.punch = 0; anim.reload = 0; anim.throwing = 0; anim.time = G.now; animate(P, dt, anim, 10); }
}

// ---------------- remote vehicles ----------------
function makeVeh(r, s) {
  const v = new Vehicle(s.vk, s.q[0], s.q[2], 0, s.vc); v.pos.set(s.q[0], s.q[1], s.q[2]); v.driver = null; v.mpRemote = true; v.setScene(true);
  return { v, nid: s.vi, owner: r.id, type: s.vk, until: 0, spin: 0, burnt: false, sk: '|' + s.vc };
}
function dropVeh(pv) { const v = pv.v; v.setScene(false); v.freeDents && v.freeDents(); forget(v); }
function charVeh(pv) { if (pv.burnt) return; pv.burnt = true; pv.v.destroyed = true; hideDeco(pv.v); pv.v.group.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && !o.userData.deco) o.material = charred; }); }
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
  const sk = (c.sy ? c.sy.join(',') + ',' + c.sl : '') + '|' + c.vc;   // their car's style (or a new plain paint job): applied when it changes
  if (sk !== pv.sk && !pv.burnt) { pv.sk = sk; const st = c.sy ? fromNet(c.vc, c.sy, badText(c.sl) ? '' : c.sl) : null; if (st) applyLook(v, st); else if (v.style || c.vc !== v.color) { applyLook(v, plainStyle(c.vc)); v.style = null; forget(v); } }
}
function park(r) { const pv = r.veh; if (!pv) return; r.veh = null; if (pv.v.litOn) vehLights(pv.v, false); pv.until = G.now + 60; pv.v.vel.set(0, 0, 0); parked.push(pv); }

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
  if (others() && net.isHost) { todT -= dt; if (todT <= 0) { todT = 2; send('tod', r3(G.time)); if (G.weather) send('wx', G.weather.netState()); } }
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
  polT -= dt; if (polT <= 0) { polT = POL_MS / 1000; if (others()) sendPolice(); else own.clear(); }
  for (const r of RL) updateRemote(r, dt);
  G.mpSiren = G.mpSirenNear = false;
  for (const r of RL) updatePol(r, dt);
  rideStep(dt);
  for (let i = parked.length - 1; i >= 0; i--) { const pv = parked[i]; if (G.now > pv.until) { dropVeh(pv); parked.splice(i, 1); continue; } pv.v.setScene(pv.v.pos.distanceTo(p.pos) < G.Q.far); }
  for (let i = rockets.length - 1; i >= 0; i--) { const k = rockets[i]; k.t -= dt; k.m.position.addScaledVector(k.d, 80 * dt); if (k.t <= 0) { G.scene.remove(k.m); rockets.splice(i, 1); } else fx.spawn(k.m.position.x, k.m.position.y, k.m.position.z, 0, 0.3, 0, 0.7, 0.35, 0.9, 0.75, 0.75, 0.75, 0.5); }
  collide(dt); polCollide();
  flushHits(); flushPolHits();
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
  const RV = !r.veh && c.ro ? rideVeh(c.ro, c.ri) : null; r.rv = RV;   // a passenger: seated in that vehicle (ours, or another player's)
  r.inVeh = !!r.veh || !!RV; r.open = r.inVeh && !ENCLOSED[(r.veh ? r.veh.v : RV).kind];
  if (r.veh) { r.veh.v.setScene(r.dist < Math.max(HIDE, G.Q.far)); poseVeh(r.veh, c, dt); const k = r.veh.v.kind; if (k === 'car' || k === 'bike' || k === 'quad') vehLights(r.veh.v, !r.veh.burnt); }   // their lamps at night
  const far = r.dist > HIDE;
  r.shown = !far && (c.f & F_VIS) !== 0;
  // gear in hand / vest
  const gk = (c.f & F_GUN) && !r.inVeh ? c.w : -1;
  if (gk !== r.gunK) { r.gunK = gk; const w = WEAPONS[WK[gk]], m = w && (w.model && T[w.model] ? w.model : w.alt); setGun(R, gk >= 0 && m ? m : null, m && w.len && info[m] ? w.len / Math.max(0.05, info[m].size.z) : 1); }
  const vest = (c.f & F_VEST) !== 0; if (vest !== r.vest) { r.vest = vest; setVest(R, vest); }
  if (c.pu > r.punch0 + 0.5 && r.dist < 25) sfx.swish(); r.punch0 = c.pu;
  // chute
  if ((c.f & F_CHUTE) && !far) { if (!r.chute) { r.chute = chuteMesh(); r.chuteT = 0; G.scene.add(r.chute); } r.chuteT += dt; const sc = Math.min(1, 0.15 + r.chuteT * 1.8); r.chute.scale.set(sc, Math.min(1, 0.35 + r.chuteT * 1.4), sc); r.chute.position.set(c.x, c.y + shoulderLift(R), c.z); r.chute.rotation.set(0, c.yaw, c.rz, 'YXZ'); }
  else if (r.chute) { G.scene.remove(r.chute); r.chute = null; }
  g.visible = r.shown;
  if (RV) {
    const S = seatsOf(RV), q = S[clamp(c.rs - 1, 0, Math.max(0, S.length - 1))] || RV.spec.seat;
    if (R.rag) { resetRagdoll(R); R.rag = null; } r.rise = null;
    if (g.parent !== RV.chassis) { resetRagdoll(R); RV.chassis.add(g); R.fresh = true; }   // (resetRagdoll also puts the hips back if a get-up blend was cut short)
    g.position.set(q[0], q[1] + 0.1 - seatH(R, vSeat(RV)), q[2]); g.rotation.set(0, 0, 0);   // (this line used to sit inside the comment above, so a passenger was never put on the seat)
    g.visible = r.shown && RV.inScene && (RV.kind !== 'plane' || !!RV.spec.showPilot);
    r.pos.copy(RV.pos); r.vel.copy(RV.vel);
    if (!far) { anim.mode = vSeat(RV); anim.crank = 0; anim.cyc = RV.spec.cyc; anim.seat = RV.spec.seat; anim.steer = 0; anim.recline = RV.recline; anim.phase = 0; anim.aim = false; anim.punch = 0; anim.reload = 0; anim.throwing = 0; anim.time = G.now; animate(R, dt, anim, 10); }
  } else if (r.veh) {
    const v = r.veh.v, s = v.spec.seat;
    if (R.rag) { resetRagdoll(R); R.rag = null; } r.rise = null;
    if (g.parent !== v.chassis) { v.chassis.add(g); g.position.set(s[0], s[1] + 0.1 - seatH(R, vSeat(v)), s[2]); g.rotation.set(0, 0, 0); R.fresh = true; }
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
    if (r.inVeh) { const v = r.veh ? r.veh.v : r.rv, inf = info[v.spec.model]; tg.position.set(r.pos.x, r.pos.y + (inf ? inf.max.y : 2) + 0.8, r.pos.z); }
    else tg.position.set(r.pos.x, r.pos.y + (R.rag ? 1.2 : 2.25), r.pos.z);
    const h = Math.max(0.42, cd * 0.032); tg.scale.set(h * 4, h, 1);
  }
}
// Remote players and their vehicles are solid; a remote vehicle that runs into you on foot knocks you down (decided here, by the victim).
function collide(dt) {
  const p = G.player; if (!remotes.size) return;
  const foot = !p.vehicle && !p.seq && !p.dead && !p.rag && !ride;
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
