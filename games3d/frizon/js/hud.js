import { angDiff, clamp } from './util.js';
import { G } from './state.js';
import { mapCanvas, MAPPX, SIZE, HALF, CITY, AIRPORT, SUBURB, MOUNTAIN, DESERT, roads, rails } from './terrain.js';
import { WEAPONS, inv } from './weapons.js';
import { ICONS } from './wheel.js';
import { police } from './police.js';
import * as City from './city.js';
import * as Places from './places.js';
import { GN } from './gnesta_map.js';
import { GN_LABELS } from './gnesta.js';

const $ = id => document.getElementById(id);
let mini, mctx, big, bctx, msgT = 0, hurtA = 0, miniT = 0, mapOpen = false, lastStars = -1, lastTxt = {};
let mapZ = 1;   // zoom of the big map: 1 (the whole world), 2, 4 or 8 (centred on you)
let area = '', areaT = 0, areaShow = 0;
const set = (id, txt) => { if (lastTxt[id] !== txt) { lastTxt[id] = txt; $(id).textContent = txt; } };
export const LABELS = GN ? GN_LABELS : [['Staden', 0, CITY.z0 + 430], ['Flygplatsen', 1430, 700], ['Förorten', -1125, 500], ['Berget', MOUNTAIN.x, MOUNTAIN.z], ['Öknen', DESERT.x, DESERT.z], ['Stranden', 0, 2150], ['Skogen', 500, -1900]];

export const hud = {
  init() {
    mini = $('mini'); mctx = mini.getContext('2d'); big = $('bigmap'); bctx = big.getContext('2d');
    $('hud').style.display = 'block';
  },
  msg(t) { $('msg').textContent = t; $('msg').style.opacity = 1; msgT = 3; },
  hurt() { hurtA = Math.min(0.8, hurtA + 0.35); },
  death(on) { $('dead').style.display = on ? 'flex' : 'none'; },
  toggleMap() { mapOpen = !mapOpen; big.style.display = mapOpen ? 'block' : 'none'; if (mapOpen) drawBig(); },
  mapOpen() { return mapOpen; },
  zoomMap(d) { const z = clamp(d > 0 ? mapZ * 2 : mapZ / 2, 1, 8); if (z !== mapZ) { mapZ = z; if (mapOpen) drawBig(); } },
  helpOpen() { return $('help').style.display === 'block'; },
  toggleHelp() { const h = $('help'); h.style.display = h.style.display === 'block' ? 'none' : 'block'; },
  update(dt) {
    const p = G.player, v = p.vehicle;
    $('hpbar').style.width = Math.max(0, p.hp) + '%'; $('arbar').style.width = p.armor + '%';
    if (G.wanted !== lastStars) { lastStars = G.wanted; $('stars').innerHTML = '★'.repeat(G.wanted) + '<span>' + '★'.repeat(5 - G.wanted) + '</span>'; }
    $('stars').classList.toggle('blink', police.evading);
    const w = WEAPONS[inv.cur];
    set('wname', w.name); set('ammo', w.melee ? '' : w.thrown ? '×' + inv.ammo[inv.cur] : inv.reloadT > 0 ? 'laddar…' : inv.mag[inv.cur] + ' / ' + inv.ammo[inv.cur]);
    if (lastTxt.icon !== inv.cur) { lastTxt.icon = inv.cur; $('wiconp').setAttribute('d', ICONS[inv.cur] || ''); }
    if (v) {
      const air = v.kind === 'heli' || v.kind === 'plane';
      set('speed', Math.round(Math.hypot(v.vel.x, v.vel.y * (air ? 1 : 0), v.vel.z) * 3.6) + ' km/h' + (air ? '   ↑ ' + Math.round(Math.max(0, v.pos.y)) + ' m' : '') + (v.kind === 'plane' ? '   gas ' + Math.round(v.throttle * 100) + '%   ' + (v.vel.y >= 0 ? '+' : '') + Math.round(v.vel.y) + ' m/s   ' + v.gLoad.toFixed(1) + ' g' : ''));
      $('vhp').style.width = Math.max(0, v.hp / v.maxHp * 100) + '%'; $('vbar').style.display = 'block';
      const T = G.touch;
      set('hint', G.econHint ? G.econHint : v.kind === 'heli' ? (T ? 'Spaken fram/bak och sväng · ▲▼ höjd · ◀▶ sidled' : 'Mellanslag upp · C ner · W/S fram/bak · A/D sväng · Q/E sidled · F hoppa ur') : v.kind === 'plane' ? (v.warn ? '⚠ ' + v.warn : T ? 'Spaken: rolla · dra ner = nos upp · GAS +/−' : 'W/S gas · A/D rolla · Mellanslag/C nos upp/ner · Q/E roder') : v.kind === 'boat' ? (T ? 'Spaken styr · GAS · BACK' : 'W gas · S back · A/D styr · F kliv ur') : v.kind === 'cycle' ? (T ? 'Spaken styr · TRAMPA · BROMS' : 'W trampa · S/Mellanslag broms · A/D styr · F kliv av') : '');
    } else {
      set('speed', G.trainRide ? Math.round(G.trainRide.speed * 3.6) + ' km/h' : ''); $('vbar').style.display = 'none';   // (on board a train, js/train.js)
      const n = p.dead || p.down || G.mpRideV || G.trainRide ? null : p.nearestVehicle(), T = G.touch;
      set('hint', G.econHint ? G.econHint : G.trainHint ? G.trainHint : G.mugHint ? G.mugHint : G.mpRideV || (!n && G.mpRideHint) ? G.mpRideHint : n ? (T ? (n.driver ? 'Sno ' : 'Kör ') : 'F – ' + (n.driver ? 'sno ' : 'kör ')) + (n.spec.klass ? n.spec.name : n.spec.name.toLowerCase()) : p.swim ? 'Du simmar' : p.freefall ? (T ? 'Tryck FALLSKÄRM' : 'Mellanslag – fallskärm') : p.chute ? (T ? 'Spaken styr · fram fortare · bak bromsa' : 'A/D sväng · W fortare fram · S bromsa') : '');
    }
    set('mtxt', kr(G.money || 0));
    const hh = Math.floor(G.time), mm = Math.floor((G.time % 1) * 60); set('clock', String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0') + (G.weather ? '  ' + G.weather.icon() + (G.touch ? '' : ' ' + G.weather.name()) : ''));   // (the weather: js/weather.js)
    const showX = !p.dead && !p.seq && !G.trainRide && !inv.scoped && (G.heroHands && G.hero === 'web' || v && v.spec.arm || !w.melee && (!v || inv.cur === 'pistol' || inv.cur === 'smg') && v?.kind !== 'plane');
    const cr = $('cross'); if (lastTxt.cx !== showX) { lastTxt.cx = showX; cr.style.opacity = showX ? 0.92 : 0; }
    if (showX) { const gap = Math.round(3 + inv.spreadNow * innerHeight * 0.8 / Math.tan(G.camera.fov * Math.PI / 360) * 0.5); if (lastTxt.gap !== gap) { lastTxt.gap = gap; cr.style.setProperty('--g', gap + 'px'); } }
    const hm = inv.hit > 0 ? 1 : 0; if (lastTxt.hm !== hm) { lastTxt.hm = hm; $('hitm').style.opacity = hm; } if (hm) $('hitm').classList.toggle('kill', inv.kill > 0);
    if (lastTxt.sc !== inv.scoped) { lastTxt.sc = inv.scoped; $('scope').style.display = inv.scoped ? 'block' : 'none'; }
    if (msgT > 0) { msgT -= dt; if (msgT <= 0) $('msg').style.opacity = 0; }
    if (hurtA > 0 || lastTxt.hurt !== 0) { hurtA = Math.max(0, hurtA - dt * 0.9); const lo = p.hp < 30 && !p.dead ? 0.25 + Math.sin(G.now * 5) * 0.1 : 0; const a = Math.max(hurtA, lo); if (lastTxt.hurt !== a) { lastTxt.hurt = a; $('hurt').style.opacity = a; } }
    areaT -= dt; if (areaT <= 0) {
      areaT = 0.5; const a = (Places.placeAt && Places.placeAt(p.pos.x, p.pos.z)) || (City.districtAt && City.districtAt(p.pos.x, p.pos.z)) || '';
      if (a !== area) { area = a; if (a) { $('area').textContent = a; $('area').style.opacity = 1; areaShow = 4; } }
    }
    if (areaShow > 0) { areaShow -= dt; if (areaShow <= 0) $('area').style.opacity = 0; }
    miniT -= dt; if (miniT <= 0) { miniT = 0.05; drawMini(); if (mapOpen) drawBig(); }
  },
};

// 12 500 kr: spaces between the thousands
export const kr = n => (n < 0 ? '−' : '') + String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0kr';
function blips(ctx, tf, sizeK, range, placeRange = range) {
  const p = G.player, blink = (G.now * 3 % 1) < 0.5;
  if (G.places) for (const q of G.places) {   // shops (letter on a coloured square) and places to rob ($ on a red disc, faded while recently robbed)
    if (Math.hypot(q.x - p.pos.x, q.z - p.pos.z) > placeRange) continue; const [x, y] = tf(q.x, q.z), r = 6.5 * sizeK, T = q.T;
    ctx.globalAlpha = q.cool > G.now ? 0.35 : 1; ctx.fillStyle = T.css; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.2; ctx.beginPath();
    if (T.rob) ctx.arc(x, y, r, 0, 7); else if (ctx.roundRect) ctx.roundRect(x - r, y - r, r * 2, r * 2, 2.5 * sizeK); else ctx.rect(x - r, y - r, r * 2, r * 2);
    ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.font = `800 ${9.5 * sizeK}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(T.icon, x, y + 0.5);
  }
  ctx.globalAlpha = 1;
  if (G.stations) for (const q of G.stations) {   // police stations: a white star on a blue square
    if (Math.hypot(q.x - p.pos.x, q.z - p.pos.z) > placeRange) continue; const [x, y] = tf(q.x, q.z), r = 7 * sizeK;
    ctx.fillStyle = '#1f4fa8'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x - r, y - r, r * 2, r * 2, 2.5 * sizeK); else ctx.rect(x - r, y - r, r * 2, r * 2);
    ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.font = `900 ${10 * sizeK}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('★', x, y + 0.5);
  }
  for (const k of G.pickups) {
    if (k.t > 0 || Math.hypot(k.x - p.pos.x, k.z - p.pos.z) > range) continue; const [x, y] = tf(k.x, k.z);
    ctx.fillStyle = WEAPONS[k.kind] ? '#ffd040' : k.kind === 'health' ? '#ff4455' : '#44aaff'; ctx.beginPath(); ctx.arc(x, y, 2.6 * sizeK, 0, 7); ctx.fill();
  }
  for (const v of G.vehicles) {
    if (v.destroyed || v.driver === 'player' || v === G.myCar || Math.hypot(v.pos.x - p.pos.x, v.pos.z - p.pos.z) > range) continue;
    const [x, y] = tf(v.pos.x, v.pos.z), air = v.kind === 'heli' || v.kind === 'plane';
    if (v.cop && v.driver) { ctx.fillStyle = blink ? '#ff3030' : '#3060ff'; ctx.beginPath(); ctx.arc(x, y, 4.2 * sizeK, 0, 7); ctx.fill(); }
    else if (v.kind === 'boat') { const k = sizeK * (range < 1e4 ? 1 : 0.9); ctx.fillStyle = '#9fe6ff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y - 3.8 * k); ctx.lineTo(x + 2.8 * k, y + 2.8 * k); ctx.lineTo(x - 2.8 * k, y + 2.8 * k); ctx.closePath(); ctx.fill(); ctx.stroke(); }   // boats: also on the big map
    else if (air) { ctx.fillStyle = '#fff'; ctx.font = `bold ${11 * sizeK}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(v.kind === 'heli' ? 'H' : '✈', x, y); }
    else if (range < 1e4) { ctx.fillStyle = v.driver ? 'rgba(255,255,255,0.75)' : 'rgba(190,200,210,0.6)'; ctx.fillRect(x - 1.6, y - 1.6, 3.2, 3.2); }
  }
  const my = G.myCar;   // your summoned / bought vehicle (js/economy.js garage): a green disc, shown at any distance (the minimap pins it to the edge)
  if (my && !my.destroyed && my.driver !== 'player' && G.vehicles.includes(my)) {
    const [x, y] = tf(my.pos.x, my.pos.z), r = 6.5 * sizeK, air = my.kind === 'heli' || my.kind === 'plane';
    ctx.fillStyle = '#26c85a'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; if (air) { ctx.font = `800 ${9.5 * sizeK}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(my.kind === 'heli' ? 'H' : '✈', x, y + 0.5); } else ctx.fillRect(x - 3 * sizeK, y - 1.8 * sizeK, 6 * sizeK, 3.6 * sizeK);
  }
  for (const n of G.peds) if (n.cop && !n.dead) { const [x, y] = tf(n.pos.x, n.pos.z); ctx.fillStyle = blink ? '#ff3030' : '#3060ff'; ctx.beginPath(); ctx.arc(x, y, 3 * sizeK, 0, 7); ctx.fill(); }
  if (G.reports) for (const r of G.reports) { if (r.gone) continue; const [x, y] = tf(r.n.pos.x, r.n.pos.z); ctx.fillStyle = blink ? '#ffd23a' : '#ff8a1a'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x, y, 4.2 * sizeK, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#000'; ctx.font = `900 ${7 * sizeK}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', x, y + 0.5); }   // a mugging victim on the way to the police
  if (G.trainBlips) G.trainBlips(ctx, tf, sizeK, range);   // the trains (js/train.js)
  if (G.mpBlips) G.mpBlips(ctx, tf, sizeK);   // other online players (js/online.js)
}
function arrow(ctx, x, y, ang, s) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.beginPath(); ctx.moveTo(0, -8 * s); ctx.lineTo(5.5 * s, 6 * s); ctx.lineTo(0, 3 * s); ctx.lineTo(-5.5 * s, 6 * s); ctx.closePath();
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.fill(); ctx.stroke(); ctx.restore();
}
function drawMini() {
  if (!mapCanvas) return;
  const p = G.player, W = mini.width, c = W / 2, th = G.camYaw + Math.PI, cs = Math.cos(th), sn = Math.sin(th);
  const speed = p.vehicle ? p.vehicle.speed : 0, view = 300 + Math.min(500, speed * 9 + Math.max(0, p.pos.y - 60) * 2), z = W / view, k = z * SIZE / MAPPX;
  mctx.fillStyle = '#1e5a82'; mctx.fillRect(0, 0, W, W);
  mctx.save(); mctx.translate(c, c); mctx.rotate(th); mctx.scale(k, k); mctx.translate(-(p.pos.x + HALF) / SIZE * MAPPX, -(p.pos.z + HALF) / SIZE * MAPPX);
  mctx.imageSmoothingEnabled = true; mctx.drawImage(mapCanvas, 0, 0); mctx.restore();
  const tf = (wx, wz) => { const dx = (wx - p.pos.x) * z, dz = (wz - p.pos.z) * z; let x = dx * cs - dz * sn, y = dx * sn + dz * cs; const r = Math.hypot(x, y), m = c - 6; if (r > m) { x *= m / r; y *= m / r; } return [c + x, c + y]; };
  blips(mctx, tf, 1, view * 1.6, view * 0.56);
  arrow(mctx, c, c, -angDiff(p.yaw, G.camYaw), 1);
  // north marker
  const nx = c + (-sn) * -(c - 9), ny = c + cs * -(c - 9);
  mctx.fillStyle = '#fff'; mctx.font = 'bold 11px sans-serif'; mctx.textAlign = 'center'; mctx.textBaseline = 'middle'; mctx.fillText('N', nx, ny);
}
function drawBig() {
  if (!mapCanvas) return;
  const W = big.width, Z = mapZ, view = SIZE / Z, s = W / view, p = G.player, lim = HALF - view / 2;
  const ox = clamp(p.pos.x, -lim, lim) - view / 2, oz = clamp(p.pos.z, -lim, lim) - view / 2;   // zoomed in: centred on you, never past the edge of the world
  bctx.imageSmoothingEnabled = true; bctx.drawImage(mapCanvas, (ox + HALF) / SIZE * MAPPX, (oz + HALF) / SIZE * MAPPX, MAPPX / Z, MAPPX / Z, 0, 0, W, W);
  const tf = (wx, wz) => [(wx - ox) * s, (wz - oz) * s];
  if (Z > 1) {   // the map picture gets blurry when it is stretched: draw the roads (and the railway) again, sharp, at their real width
    const x1 = ox + view, z1 = oz + view; bctx.lineCap = bctx.lineJoin = 'round'; bctx.setLineDash([]);
    const line = (S, closed) => { const st = Math.max(1, Math.floor(2 / (s * (Math.hypot(S[1].x - S[0].x, S[1].z - S[0].z) || 1)))); bctx.beginPath(); for (let i = 0; i < S.length; i += st) { const q = S[i]; i ? bctx.lineTo((q.x - ox) * s, (q.z - oz) * s) : bctx.moveTo((q.x - ox) * s, (q.z - oz) * s); } const e = S[S.length - 1]; bctx.lineTo((e.x - ox) * s, (e.z - oz) * s); if (closed) bctx.closePath(); bctx.stroke(); };
    const seen = rd => { let b = rd.bb; if (!b) { b = rd.bb = [1e9, -1e9, 1e9, -1e9]; for (const q of rd.S) { if (q.x < b[0]) b[0] = q.x; if (q.x > b[1]) b[1] = q.x; if (q.z < b[2]) b[2] = q.z; if (q.z > b[3]) b[3] = q.z; } } return b[1] > ox - 20 && b[0] < x1 + 20 && b[3] > oz - 20 && b[2] < z1 + 20; };
    for (const pass of [1, 0]) for (const rd of roads) {
      if (!rd.S || rd.S.length < 2 || !seen(rd)) continue; const main = GN ? rd.kind < 2 : !rd.dirt; if (main !== !pass) continue;
      bctx.strokeStyle = rd.dirt ? '#8a6a45' : GN && rd.kind >= 2 ? '#dcdcd2' : '#fbfbf4'; bctx.lineWidth = Math.max(GN ? (rd.kind < 2 ? 2.2 : 1.2) : rd.dirt ? 1.4 : 2.4, (rd.width || 6) * s * 0.9); line(rd.S, rd.closed);
    }
    if (rails) { bctx.strokeStyle = '#2b2b2f'; bctx.lineWidth = Math.max(1.6, 3 * s); bctx.setLineDash([7, 5]); for (const R of rails) if (R.S && R.S.length > 1 && seen(R)) line(R.S, false); bctx.setLineDash([]); }
  }
  bctx.font = '600 15px system-ui, sans-serif'; bctx.textAlign = 'center'; bctx.textBaseline = 'middle'; bctx.lineWidth = 3;
  for (const [t, x, z] of LABELS) { const [a, b] = tf(x, z); if (a < -80 || a > W + 80 || b < -20 || b > W + 20) continue; bctx.strokeStyle = 'rgba(0,0,0,0.7)'; bctx.strokeText(t, a, b); bctx.fillStyle = '#fff'; bctx.fillText(t, a, b); }
  blips(bctx, tf, 1.2, 1e9);
  if (G.weather) { const t = G.weather.icon() + ' ' + G.weather.name(); bctx.font = '600 15px system-ui, sans-serif'; bctx.textAlign = 'left'; bctx.textBaseline = 'top'; bctx.lineWidth = 3; bctx.strokeStyle = 'rgba(0,0,0,0.75)'; bctx.strokeText(t, 10, 10); bctx.fillStyle = '#fff'; bctx.fillText(t, 10, 10); }   // the weather, top left
  const [x, y] = tf(p.pos.x, p.pos.z); arrow(bctx, x, y, Math.PI - p.yaw, 1.3);
  const txt = (Z > 1 ? '×' + Z + ' · ' : '') + (G.touch ? '+ / − zoomar' : 'scrolla eller + / − för att zooma');   // bottom right: the zoom and how to change it
  bctx.font = '600 13px system-ui, sans-serif'; bctx.textAlign = 'right'; bctx.textBaseline = 'alphabetic'; bctx.lineWidth = 3; bctx.strokeStyle = 'rgba(0,0,0,0.75)'; bctx.strokeText(txt, W - 10, W - 10); bctx.fillStyle = '#fff'; bctx.fillText(txt, W - 10, W - 10);
}
