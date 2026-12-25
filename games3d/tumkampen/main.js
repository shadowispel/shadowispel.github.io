import { THREE, info, V, rnd, clamp, lerp, ease, TAU, COL, NAME, G, initGfx, view, stage, render, mat, glow, mesh, group, rbox, ball, cyl, torus, lathe, tex, halo, hero, burst, confetti, pop, wood } from './gfx.js';
import { clouds, crowd } from './props.js';
import { sfx, MUSIC, audioOn } from './sound.js';
import { IN, LINUX } from './input.js';
import { GAMES } from './games1.js';
import './games2.js';
const $ = q => document.querySelector(q), ui = $('#ui'), now = () => performance.now(), SH = window.Spelhallen, ENDLESS = new Set(['sumo', 'orm', 'stapla', 'tunnel']);
const save = SH.store.get('tumkampen', null) || { best: {}, stars: {}, lvl: 1, len: 3, vib: true, seen: false }, keep = () => SH.store.set('tumkampen', save); IN.vib = save.vib !== false;
const LV = [['Lätt', .22], ['Lagom', .58], ['Svår', .95]], who = i => S.mode === 'bot' && i ? 'Bot' : NAME[i];
const S = { st: 'home', mode: 'duo', cup: null, g: null, def: null, back: null, speed: 1 }; let E = null, home = null;

// ---------- skärmar ----------
function show(html, back) { ui.innerHTML = html; S.back = back || null; const f = ui.querySelector('[data-f]') || ui.querySelector('button'); if (f) f.focus({ preventScroll: true }); IN.menu = true; document.body.classList.remove('play'); }
const on = (q, f) => ui.querySelectorAll(q).forEach(b => b.addEventListener('click', () => { audioOn(); sfx('ok'); f(b); }));
const totalStars = () => GAMES.reduce((a, g) => a + (save.stars[g.id] || 0), 0);
const cupSvg = '<svg viewBox="0 0 64 64"><path fill="#3a1c00" d="M18 6h28v5h11v8c0 9-6 14-13 15-2 5-5 8-9 9v7h9v8H20v-8h9v-7c-4-1-7-4-9-9C13 33 7 28 7 19v-8h11zm0 11h-5v2c0 4 2 7 6 8-1-3-1-6-1-10zm28 0c0 4 0 7-1 10 4-1 6-4 6-8v-2z"/></svg>', starSvg = c => `<svg viewBox="0 0 24 24" class="${c}"><path d="M12 1.8l3.1 6.5 7.1.9-5.2 4.9 1.3 7.1L12 17.7l-6.3 3.5 1.300-7.100L1.800 9.200l7.100-.9z"/></svg>`;

function toHome() {
  S.st = 'home'; S.cup = null; S.g = null; E = null; IN.humans = 2; IN.mode = {}; IN.P.forEach(p => p.bot = false); IN.reset(); G.slow = 1; $('#hud').hidden = $('#pause').hidden = true; buildHome(); MUSIC.rate(1); MUSIC.play({ bpm: 108, root: 48, seed: 5 });
  show(`<div class="scr"><div class="logo">TUM<span>KAMPEN</span></div><div class="sub">Tolv minispel. En pekplatta var. Bara en tumme kan vinna!</div>
  <div class="modes"><button class="m1" data-m="duo" data-f>2 spelare<small>Varsin platta mot varandra</small></button><button class="m2" data-m="bot">Mot bot<small>Lätt, lagom eller svår</small></button><button class="m3" data-m="solo">Själv<small>${totalStars()} av 36 stjärnor</small></button></div>
  <div class="foot"><button class="chip" id="bp"><span class="d"></span><span class="tt"></span></button><button class="chip" id="bv"></button><button class="chip" id="bm"></button><a class="chip btn" href="../../index.html">← Tillbaka till Spelhallen</a></div></div>`);
  on('[data-m]', b => { S.mode = b.dataset.m; if (LINUX && S.mode === 'duo' && !IN.hidOn() && !S.asked) padScreen(pick); else pick(); }); on('#bp', () => padScreen(toHome));
  const vb = () => { $('#bv').textContent = 'Vibration: ' + (IN.vib ? 'på' : 'av'); }, mb = () => { $('#bm').textContent = 'Ljud: ' + (SH.isMuted() ? 'av' : 'på'); }; vb(); mb(); on('#bv', () => { IN.vib = save.vib = !IN.vib; keep(); vb(); if (IN.vib) { IN.P.forEach((p, i) => IN.buzz(i, 1)); } }); on('#bm', () => { SH.toggleMute(); mb(); }); status();
}
function status() { const b = $('#bp'); if (!b) return; const s = IN.source(), t = { hid: 'Pekplattorna är anslutna', touch: 'Ni spelar på skärmen', pad: 'Handkontroll ansluten', kb: LINUX ? 'Anslut pekplattorna' : 'Styrning' }[s]; const x = b.querySelector('.tt'); if (x.textContent !== t) { x.textContent = t; b.querySelector('.d').className = 'd' + (s === 'kb' ? '' : ' ok'); } }

function padScreen(next) {
  S.asked = true; const can = !!navigator.hid;
  show(`<div class="scr dim"><div class="panel"><h1>Pekplattorna</h1><div class="pads"><div class="demo a" data-live="0"><div class="dp"><i></i></div>Vänster är röd</div><div class="demo b" data-live="1"><div class="dp"><i></i></div>Höger är blå</div></div>
  <p id="pm"></p><div class="row">${can ? '<button class="bt big" id="con" data-f>Anslut pekplattorna</button>' : ''}<button class="bt" id="nx">${can ? 'Fortsätt' : 'Okej'}</button></div><p class="s" id="ph"></p></div></div>`, next);
  const m = $('#pm'), h = $('#ph'); m.textContent = can ? 'Tryck på Anslut, välj kontrollen från Valve i rutan och tryck på Anslut igen. Känn sedan efter med tummarna!' : 'Den här webbläsaren kan inte läsa båda plattorna på en gång. Öppna spelet i Google Chrome för att spela med pekplattorna.';
  h.textContent = 'Funkar också: varsin halva av pekskärmen, varsin spak eller W A S D mot piltangenterna.';
  if (can) $('#con').addEventListener('click', async () => { audioOn(); try { const n = await IN.connect(); if (!n) { m.textContent = IN.err ? 'Kontrollen hittades, men webbläsaren fick inte öppna den.' : 'Ingen kontroll valdes.'; help(); } else { m.textContent = 'Lägg tummarna på plattorna …'; setTimeout(() => { if (!$('#pm')) return; if (IN.hidOn()) { m.textContent = 'Klart! Prova att dra med tummarna.'; sfx('goal'); IN.buzz(0, 1); IN.buzz(1, 1); $('#nx').textContent = 'Nu kör vi!'; $('#nx').focus(); } else { m.textContent = 'Kontrollen svarar inte än.'; help(); } }, 900); } } catch (e) { m.textContent = 'Det gick inte att ansluta här.'; help(); } });
  const help = () => { h.innerHTML = 'Är listan tom på Steam Deck? Öppna programmet Konsole, kör raden här under och starta om Chrome:<br><code>flatpak override --user --filesystem=/run/udev:ro com.google.Chrome</code><br>Annars går det bra att spela på varsin halva av skärmen.'; }; on('#nx', next);
}

function pick() {
  S.st = 'pick'; S.cup = null; S.g = null; E = null; IN.humans = 2; IN.mode = {}; IN.P.forEach(p => p.bot = false); IN.reset(); $('#hud').hidden = $('#pause').hidden = true; if (!home) { buildHome(); MUSIC.rate(1); MUSIC.play({ bpm: 108, root: 48, seed: 5 }); } const solo = S.mode === 'solo';
  const seg = (id, L, v) => `<div class="seg" id="${id}">${L.map(([t, x]) => `<button data-v="${x}" class="${x === v ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  show(`<div class="scr dim"><div class="top"><button class="chip" id="bk">← Tillbaka</button><h2>${{ duo: '2 spelare', bot: 'Mot bot', solo: `Själv: ${totalStars()} av 36 stjärnor` }[S.mode]}</h2>${S.mode === 'bot' ? seg('lv', LV.map((l, i) => [l[0], i]), save.lvl) : ''}${solo ? '' : seg('ln', [['Till 2', 2], ['Till 3', 3], ['Till 5', 5]], save.len)}</div>
  ${solo ? '' : `<button class="cupb" data-f>${cupSvg}<div><b>Turnering</b><span id="cl"></span></div></button>`}
  <div class="grid">${GAMES.map(g => `<button class="card" data-g="${g.id}" style="--c:${g.c};background-image:url(img/${g.id}.webp)"><span>${g.name}${solo ? `<small>${'★'.repeat(save.stars[g.id] || 0)}${'☆'.repeat(3 - (save.stars[g.id] || 0))}${save.best[g.id] ? ` &nbsp;Rekord: ${save.best[g.id]} ${g.soloUnit || ''}` : ''}</small>` : ''}</span></button>`).join('')}</div></div>`, toHome);
  const cl = () => { const e = $('#cl'); if (e) e.textContent = `Slumpade spel. Först till ${save.len} vinster får pokalen!`; }; cl(); on('#bk', toHome); on('[data-g]', b => begin(GAMES.find(g => g.id === b.dataset.g)));
  const sg = (id, k) => on(`#${id} button`, b => { save[k] = +b.dataset.v; keep(); ui.querySelectorAll(`#${id} button`).forEach(x => x.classList.toggle('on', x === b)); cl(); }); sg('lv', 'lvl'); sg('ln', 'len'); on('.cupb', () => { S.cup = { w: [0, 0], need: save.len, bag: [], n: 0 }; cupNext(); });
}
function cupNext() { const c = S.cup; if (!c.bag.length) c.bag = GAMES.map(g => g).sort(() => rnd() - .5); c.n++; begin(c.bag.pop()); }

// ---------- ett minispel ----------
function begin(def) {
  home = null; S.def = def; const solo = S.mode === 'solo', bot = S.mode === 'bot'; IN.humans = S.mode === 'duo' ? 2 : 1; IN.P[0].bot = false; IN.P[1].bot = bot; IN.mode = def.mode; IN.reset(); G.slow = 1; S.over = null; S.speed = 1;
  const T = solo ? (ENDLESS.has(def.id) ? Infinity : def.soloTime || def.time) : def.time;
  E = S.E = { P: IN.P, solo, t: 0, left: T, T, score: [0, 0], def,
    add(i, n, pos) { E.score[i] = Math.max(0, E.score[i] + n); E.scored = true; hudN(i); if (pos && n) pop(pos.clone().add(V(0, .5, 0)), (n > 0 ? '+' : '') + n, i ? '#8fd4ff' : '#ff9a94', 1.35); if (!solo && def.target && E.score[i] >= def.target) E.end(i, 1.5); },
    miss(t) { note(t); }, flash(c) { const f = $('#flash'); f.style.transition = 'none'; f.style.background = c; f.style.opacity = .45; requestAnimationFrame(() => requestAnimationFrame(() => { f.style.transition = 'opacity .45s'; f.style.opacity = 0; })); },
    end(w, d = 1) { if (!S.over) S.over = { w, t: d }; } };
  S.g = def.make(E); E.def = def; S.g.step(.001); E.t = 0; S.cam0 = G.base.clone(); if (!def.nomusic) { MUSIC.rate(1); MUSIC.play({ ...def.music, calm: 1 }); } else MUSIC.play(null);
  $('#n0').textContent = solo ? '' : who(0); $('#n1').textContent = who(1); $('#hud .b').style.display = solo ? 'none' : ''; hudN(0); hudN(1); intro();
}
const hudN = i => { const b = $('#s' + i), v = String(E.score[i]) + (E.solo && E.def.soloUnit ? ' ' + E.def.soloUnit : ''); if (b.textContent !== v) { b.textContent = v; const p = b.parentNode; if (!(E.solo && ENDLESS.has(E.def.id) && E.def.soloUnit)) { p.classList.remove('bump'); void p.offsetWidth; p.classList.add('bump'); } } };
const label = i => { const s = IN.source(), one = IN.humans === 1; if (one) return { hid: 'Valfri pekplatta', touch: 'Dra på skärmen', pad: 'Valfri spak', kb: 'Musen eller W A S D' }[s]; return { hid: ['Vänster pekplatta', 'Höger pekplatta'], touch: ['Vänster halva av skärmen', 'Höger halva av skärmen'], pad: IN.pads().length > 1 ? ['Kontroll 1', 'Kontroll 2'] : ['Vänster spak', 'Höger spak'], kb: ['W A S D och mellanslag', 'Piltangenter och Enter'] }[s][i]; };
function intro() {
  S.st = 'intro'; const d = S.def, solo = E.solo, c = S.cup; $('#hud').hidden = true; $('#pause').hidden = false; S.rdy = [0, S.mode === 'duo' ? 0 : 1]; S.it = 0;
  const pd = i => `<div class="demo ${i ? 'b' : 'a'}" data-demo="${i}"><div class="dp"><i></i><u></u></div><span></span></div>`;
  show(`<div class="scr" style="justify-content:flex-end"><div class="panel intro">${pd(0)}<div class="tx">${c ? `<span class="chip">Turnering: ${c.w[0]} – ${c.w[1]}, först till ${c.need}</span>` : ''}<h1>${d.name}</h1><p>${solo ? d.solo : d.how}</p><button class="bt big" id="go" data-f>Kör!</button><p class="s">${S.mode === 'duo' ? 'Håll båda tummarna på plattorna för att starta' : 'Håll tummen på plattan för att starta'}</p></div>${solo ? '' : pd(1)}</div></div>`, leave);
  $('#go').addEventListener('click', () => { audioOn(); countdown(); }); if (S.mode === 'bot') ui.querySelector('[data-demo="1"]').classList.add('ok');
}
function introStep(dt) { S.it += dt; ui.querySelectorAll('[data-demo]').forEach(e => { const i = +e.dataset.demo, d = S.def.demo(S.it + i * .6), k = e.querySelector('i'); k.style.transform = `translate(${d.x * 3.4}rem,${-d.y * 3.4}rem)`; k.style.opacity = d.on === false ? .25 : 1; k.classList.toggle('p', !!d.btn); const p = IN.P[i]; if (!p.bot && S.it > .5) { S.rdy[i] = clamp(S.rdy[i] + ((p.on && p.src !== 'mouse') || (p.btn && p.src !== 'mouse') ? dt * 1.25 : -dt * 3), 0, 1); e.querySelector('u').style.height = S.rdy[i] * 100 + '%'; e.classList.toggle('ok', S.rdy[i] >= 1); } const l = p.bot ? 'Boten är redo' : label(i), s = e.querySelector('span'); if (s.textContent !== l) s.textContent = l; }); if (S.rdy[0] >= 1 && S.rdy[1] >= 1) countdown(); }
function big(t) { $('#big').innerHTML = `<span>${t}</span>`; } let noteT = 0; function note(t) { const n = $('#note'); n.textContent = t; n.classList.remove('on'); void n.offsetWidth; n.classList.add('on'); }
function countdown() { if (S.st !== 'intro') return; S.st = 'count'; ui.innerHTML = ''; IN.menu = false; S.back = null; document.body.classList.add('play'); $('#hud').hidden = false; S.ct = 2.7; S.cn = 4; hud(); }
function play() { S.st = 'play'; big('KÖR!'); sfx('go'); if (!S.def.nomusic) MUSIC.play(S.def.music); IN.reset(); S.tick = 0; }
function hud() { const t = $('#time'), l = E.left, v = l === Infinity ? '∞' : String(Math.ceil(Math.max(0, l))); if (t.textContent !== v) t.textContent = v; t.style.visibility = l === Infinity ? 'hidden' : ''; $('.mid').style.display = l === Infinity ? 'none' : ''; $('#bar i').style.transform = `scaleX(${l === Infinity ? 1 : clamp(l / E.T, 0, 1)})`; $('.mid').classList.toggle('hot', l < 10 && l > 0); hudN(0); if (!E.solo) hudN(1); }
function bots(dt) { if (S.mode !== 'bot' && !S.auto) return; for (const i of S.auto ? [0, 1] : [1]) if (IN.P[i].bot && i) { const p = IN.P[i], s = S.g.bot(p, dt, i, LV[save.lvl][1]) || { on: false, x: 0, y: 0 }; IN.feed(p, { btn: false, src: 'bot', ...s }, dt); if (s.flick !== undefined) p.flick = s.flick; } }
function playStep(dt) {
  const o = S.over; if (o) { o.t -= dt; dt *= .4; if (o.t <= 0) return finish(o.w); } else { E.t += dt; if (E.left !== Infinity) { const a = Math.ceil(E.left); E.left = E.T - E.t; if (E.left < 10 && Math.ceil(E.left) !== a && E.left > 0) { sfx('tick'); MUSIC.rate(1.14); } } if (E.left <= 0) { if (S.g.fin) S.g.fin(); const [a, b] = E.score; let w = a === b ? null : a > b ? 0 : 1; if (w === null && S.g.winner) w = S.g.winner(); E.end(E.solo ? 0 : w, .8); big('SLUT!'); sfx('go'); } }
  if (o) E.t += dt; bots(dt); S.g.step(dt); hud();
}
function finish(w) {
  S.st = 'res'; MUSIC.rate(1); const d = S.def, [a, b] = E.score; $('#hud').hidden = $('#pause').hidden = true; const c = S.cup;
  if (E.solo) { const v = a, st = d.stars.filter(x => v >= x).length, old = save.best[d.id] || 0, rec = v > old; if (rec) save.best[d.id] = v; if (st > (save.stars[d.id] || 0)) save.stars[d.id] = st; keep(); SH.submit('tumkampen', totalStars());
    show(`<div class="scr dim"><div class="panel res"><h1 style="color:#7440dd">${rec && old ? 'Nytt rekord!' : st === 3 ? 'Toppen!' : 'Bra kämpat!'}</h1><div class="stars">${[0, 1, 2].map(() => starSvg('')).join('')}</div><div class="pts"><b class="a">${v} ${d.soloUnit || d.unit}</b></div><p class="s">${st < 3 ? `Nästa stjärna vid ${d.stars[st]} ${d.soloUnit || d.unit}. ` : ''}Ditt rekord: ${save.best[d.id] || 0} ${d.soloUnit || d.unit}</p><div class="row"><button class="bt big" id="ag" data-f>Igen</button><button class="bt" id="mo">Fler spel</button></div></div></div>`, pick);
    for (let i = 0; i < st; i++) setTimeout(() => { const s = ui.querySelectorAll('.stars svg')[i]; if (s) { s.classList.add('on'); sfx('star', i); } }, 350 + i * 380); if (!st) sfx('lose'); else confetti(G.look.clone().add(V(0, 2, 2)), 80); on('#ag', () => begin(d)); on('#mo', pick); return; }
  const lost = S.mode === 'bot' && w === 1; if (w === null) sfx('ok'); else sfx(lost ? 'lose' : 'win'); if (w !== null && !lost) for (let i = 0; i < 3; i++) setTimeout(() => confetti(G.look.clone().add(V(rnd(-4, 4), 1.5, 2)), 70), i * 300);
  if (c && w !== null) c.w[w]++; const T = w === null ? 'Oavgjort!' : S.mode === 'bot' ? (w ? 'Boten vann!' : 'Du vann!') : NAME[w] + ' vann!', done = c && w !== null && c.w[w] >= c.need, dots = i => `<div>${Array.from({ length: c.need }, (_, k) => `<i class="${k < c.w[i] ? (i ? 'b' : 'a') : ''} ${i === w && k === c.w[i] - 1 ? 'new' : ''}"></i>`).join('')}</div>`;
  show(`<div class="scr dim"><div class="panel res"><h1 style="color:${w === null ? '#7440dd' : COL[w]}">${T}</h1><div class="pts"><b class="a">${a}</b>–<b class="b">${b}</b></div>${c ? `<div class="cup"><span>${who(0)}</span>${dots(0)}<span>${who(1)}</span>${dots(1)}</div>` : ''}<div class="row">${c ? `<button class="bt big" id="nx" data-f>${done ? 'Till prisutdelningen' : 'Nästa spel'}</button><button class="bt" id="mo">Avbryt turneringen</button>` : '<button class="bt big" id="ag" data-f>Revansch</button><button class="bt" id="mo">Fler spel</button>'}</div></div></div>`, pick);
  on('#ag', () => begin(d)); on('#nx', () => done ? podium(w) : cupNext()); on('#mo', pick);
}
const leave = () => pick();
function pause() { if (S.st !== 'play' && S.st !== 'count') return; S.was = S.st; S.st = 'pause'; const keepDef = S.def; show(`<div class="scr dim"><div class="panel"><h1>Paus</h1><div class="row"><button class="bt big" id="co" data-f>Fortsätt</button><button class="bt" id="re">Börja om</button><button class="bt" id="qu">Avsluta</button></div></div></div>`, resume); on('#co', resume); on('#re', () => begin(keepDef)); on('#qu', leave); }
function resume() { if (S.st !== 'pause') return; ui.innerHTML = ''; S.st = S.was; IN.menu = false; S.back = null; document.body.classList.add('play'); IN.nav = []; }
$('#pause').addEventListener('click', () => { if (S.st === 'intro') leave(); else pause(); }); document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

// ---------- startscenen: tummarna står på varsin pekplatta ----------
function buildHome() {
  stage({ top: '#5a3fd6', mid: '#ff9fb6', bot: '#ffcf9f', sun: .15, sunDir: [2, 2, -9], sunCol: '#ffe2b0', key: '#fff0dd', keyI: 2.3, keyPos: [-6, 13, 9], hemi: .6, bloom: .22, area: 13, rim: '#8fc6ff' }); view(V(0, 7, 17.4), V(0, .55, 0), 40); const cl = clouds(12, -6, 14, 50, '#ffe1dc', 2.6), cl2 = clouds(7, 9, 34, 60, '#ffd3d8', 3.4), D = group([0, -1.1, .6]); D.rotation.x = .1;
  const body = mat('#28243c', { r: .34, cc: .7 }), dk = mat('#15121f', { r: .4, cc: .4 }); mesh(rbox(18.4, 1.15, 7.2, .55, 6), body, [0, 0, 0], { to: D }); for (const s of [-1, 1]) mesh(rbox(4.4, 1.5, 7.7, .72, 6), body, [s * 7.2, -.06, 0], { to: D });
  const scr = tex(512, 320, (c, w, h) => { const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#ff4d55'); g.addColorStop(.48, '#8b3fd0'); g.addColorStop(1, '#2b9dff'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.globalAlpha = .16; c.fillStyle = '#fff'; for (let i = 0; i < 12; i++) { c.save(); c.translate(w / 2, h / 2); c.rotate(i / 12 * TAU); c.beginPath(); c.moveTo(0, 0); c.lineTo(500, -60); c.lineTo(500, 60); c.fill(); c.restore(); } c.globalAlpha = 1; c.font = '900 150px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 26; c.strokeStyle = '#17122e'; c.lineJoin = 'round'; c.strokeText('VS', w / 2, h / 2 + 6); c.fillStyle = '#ffd23f'; c.fillText('VS', w / 2, h / 2 + 6); });
  mesh(rbox(9.7, .1, 6.1, .05), dk, [0, .57, 0], { to: D }); mesh(new THREE.PlaneGeometry(9, 5.5), mat('#fff', { map: scr, emissiveMap: scr, e: '#fff', ei: .75, r: .12, cc: 1 }), [0, .63, 0], { to: D, rot: [-Math.PI / 2, 0, 0], cast: false });
  const PA = [0, 1].map(i => { const s = i ? 1 : -1, g = group([s * 7.05, .72, .75], D); mesh(rbox(3.3, .14, 3.3, .07), dk, [0, 0, 0], { to: g }); const e = mat('#1d1830', { r: .3, cc: 1, e: COL[i], ei: .25 }); mesh(rbox(3.05, .12, 3.05, .06), e, [0, .04, 0], { to: g }); for (const q of [-1, 1]) { mesh(rbox(3.1, .05, .06, .02), glow(COL[i], 2), [0, .11, q * 1.55], { to: g, cast: false }); mesh(rbox(.06, .05, 3.1, .02), glow(COL[i], 2), [q * 1.55, .11, 0], { to: g, cast: false }); } mesh(cyl(.62, .68, .3, 32), dk, [s * -.1, .05, -2.75], { to: g }); mesh(lathe([[0, .5], [.42, .52], [.5, .42], [.4, .32], [.22, .1]], 32), body, [s * -.1, .1, -2.75], { to: g }); const h = hero(i, g); h.scale.setScalar(1.3); h.position.y = .1; h.rotation.y = -s * .62; return { g, e, h, s, x: 0, z: 0, j: rnd(1, 3), y: 0, v: 0 }; });
  home = { step(dt) { const t = now() / 1000; cl(dt); cl2(dt); D.position.y = -1.1 + Math.sin(t * .8) * .12; D.rotation.z = Math.sin(t * .55) * .012; PA.forEach((a, i) => { const p = IN.P[i], o = p.on && p.src !== 'mouse'; a.x = lerp(a.x, o ? p.x * .95 : 0, ease(dt, 14)); a.z = lerp(a.z, o ? -p.y * .95 : 0, ease(dt, 14)); a.j -= dt; if ((p.click || a.j < 0) && a.y <= 0) { a.v = 6.5; a.j = rnd(1.6, 4); a.h.hop(-4); } a.y += a.v * dt; a.v -= 18 * dt; if (a.y < 0) { if (a.v < -3) a.h.hop(-5); a.y = 0; a.v = 0; } a.h.position.set(a.x, .1 + a.y, a.z); a.e.emissiveIntensity = lerp(a.e.emissiveIntensity, o ? 1 : .25, ease(dt, 10)); a.h.anim(dt, { lx: i ? -.8 : .8, run: o ? Math.min(1, Math.hypot(p.dx, p.dy) * 14) : 0, cheer: a.y > .2 ? 1 : 0 }); }); } };
}
function podium(w) {
  S.st = 'podium'; S.g = null; E = null; stage({ top: '#20104f', mid: '#a3408f', bot: '#ff9f6b', stars: .6, key: '#ffe9c4', keyI: 3, keyPos: [-4, 13, 10], hemi: .7, bloom: .6, area: 11 }); view(V(0, 4.3, 14.6), V(0, 2.75, 0), 40); MUSIC.play({ bpm: 126, root: 48, seed: 9 });
  mesh(cyl(9, 9.6, 1, 64), mat('#5a2f8a', { r: .25, cc: 1 }), [0, -1.5, -1]); mesh(torus(9, .08, 90), glow('#ffd23f', 2.2), [0, -1, -1], { rot: [Math.PI / 2, 0, 0], cast: false }); const gold = mat('#ffcf3f', { r: .16, m: .85, cc: 1, e: '#7a4300', ei: .25 }), pd = (x, h, n, c) => { mesh(rbox(2.7, h, 2.4, .16), mat(c, { r: .3, cc: 1 }), [x, -1 + h / 2, 0]); mesh(new THREE.PlaneGeometry(1.1, 1.1), mat('#fff', { transparent: true, map: tex(128, 128, c => { c.fillStyle = '#fff'; c.font = '900 110px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(n, 64, 70); }) }), [x, -1 + h * .55, 1.215], { cast: false }); };
  pd(-1.5, 2.3, 1, '#ff9d2e'); pd(1.7, 1.2, 2, '#7a6fb0'); const A = hero(w), B = hero(1 - w); A.scale.setScalar(1.35); B.scale.setScalar(1.15); A.position.set(-1.5, 1.3, 0); B.position.set(1.7, .2, 0); const cup = group([-1.5, 4.6, .3]); mesh(lathe([[0, 0], [.42, .02], [.42, .14], [.12, .24], [.1, .5], [.3, .66], [.55, 1], [.62, 1.45], [.56, 1.45], [.48, 1.02], [0, .75]], 40), gold, [0, 0, 0], { to: cup }); for (const s of [-1, 1]) mesh(torus(.25, .055, 24), gold, [s * .66, 1.12, 0], { to: cup, sc: [.8, 1, 1] }); halo('#ffd76a', 4.5, .5, cup).position.y = .9;
  const cr = []; for (let i = 0; i < 30; i++) cr.push([-13 + i * .9, -1 - (i % 2) * .3, -5 - (i % 2) * 1.4, 1, 0]); const cw = crowd(cr); let ct = 0, t = 0; S.scene = { step(dt) { t += dt; ct -= dt; if (ct < 0) { ct = .7; confetti(V(rnd(-5, 5), 5.5, 1), 45); } const hop = Math.abs(Math.sin(t * 4)) * .5; A.position.y = 1.3 + hop; A.anim(dt, { cheer: 1 }); cup.position.y = 4.25 + hop; cup.rotation.y += dt * 1.4; B.anim(dt, { sad: Math.sin(t) < .3, lx: -1, ly: .5 }); cw(t, 1); } }; sfx('win');
  const n = S.mode === 'bot' ? (w ? 'Boten tog pokalen!' : 'Du tog pokalen!') : NAME[w] + ' tog pokalen!'; show(`<div class="scr res"><h1 style="font-size:5.2rem;font-weight:900;color:${COL[w]};-webkit-text-stroke:.13em #fff;paint-order:stroke fill;text-align:center">${n}</h1><div class="row" style="margin-top:auto"><button class="bt big" id="ag" data-f>Ny turnering</button><button class="bt" id="mo">Fler spel</button></div></div>`, pick); on('#ag', () => { S.cup = { w: [0, 0], need: save.len, bag: [], n: 0 }; cupNext(); }); on('#mo', pick);
}

// ---------- menystyrning utan mus ----------
let lastNav = -1e9, lastClick = -1e9; addEventListener('click', e => { if (e.isTrusted) { if (now() - lastNav < 400) { e.stopPropagation(); e.preventDefault(); return; } lastClick = now(); audioOn(); } }, true); addEventListener('pointerdown', () => audioOn(), true); addEventListener('keydown', () => audioOn(), true);
addEventListener('pointermove', e => { if (e.movementX || e.movementY) document.body.classList.remove('nav'); });
function navStep() {
  const N = IN.nav; IN.nav = []; for (const n of N) {
    if (n[0] === 'back') { if (S.st === 'play' || S.st === 'count') pause(); else if (S.back) { sfx('tick'); S.back(); } return; } if (!IN.menu) continue;
    const L = [...ui.querySelectorAll('button,a.btn')].filter(b => b.offsetParent), a = document.activeElement; if (!L.length) return; if (S.st === 'intro' && (n[0] === 'x' || IN.source() !== 'kb')) continue; document.body.classList.add('nav');
    if (n[0] === 'ok') { if (now() - lastClick < 400) return; const b = L.includes(a) ? a : L[0]; audioOn(); lastNav = now(); b.click(); return; }
    if (!L.includes(a)) { L[0].focus(); continue; } const r = a.getBoundingClientRect(), cx = r.x + r.width / 2, cy = r.y + r.height / 2; let best = 1e9, to = null; for (const b of L) { if (b === a) continue; const q = b.getBoundingClientRect(), dx = Math.max(q.left - cx, 0, cx - q.right), X = n[1] ? q.x + q.width / 2 - cx : dx * Math.sign(q.x + q.width / 2 - cx), Y = -(q.y + q.height / 2 - cy), al = X * n[1] + Y * n[2], ac = Math.abs(n[1] ? Y : X); if (al < 8) continue; const d = al + ac * 2.4; if (d < best) { best = d; to = b; } } if (to) { to.focus({ preventScroll: true }); sfx('tick'); }
  }
}
// ---------- plattorna i hörnen ----------
const PD = [$('#p0'), $('#p1')]; function padsUI() {
  const pl = S.st === 'play' || S.st === 'count', touch = IN.source() === 'touch', R = innerHeight * .15 - innerHeight * .035; PD.forEach((e, i) => { const p = IN.P[i], vis = pl && (i === 0 || S.mode !== 'solo') && !(touch && IN.humans === 1 && i && !p.bot); e.classList.toggle('show', vis); e.classList.toggle('small', !touch || p.bot); e.classList.toggle('on', p.on); e.classList.toggle('press', p.btn); if (vis) e.firstChild.style.transform = `translate(${p.x * R}px,${-p.y * R}px)`; });
  ui.querySelectorAll('[data-live]').forEach(e => { const p = IN.P[+e.dataset.live], k = e.querySelector('i'); k.style.transform = `translate(${p.x * 3.4}rem,${-p.y * 3.4}rem)`; k.style.opacity = p.on ? 1 : .25; k.classList.toggle('p', p.btn); });
}

// ---------- hjärtat ----------
let T0 = now(); function frame(t, forced) {
  const ms = Math.min(200, t - T0); T0 = t; const dt = clamp(ms / 1000, .001, .034); tickAll(dt, ms); if (!forced) requestAnimationFrame(frame);
}
function tickAll(dt, ms) {
  IN.poll(dt); navStep(); const st = S.st; if (home) home.step(dt); if (st === 'intro') introStep(dt); else if (st === 'count') { S.ct -= dt; const n = Math.ceil(S.ct / .9); if (n !== S.cn) { S.cn = n; if (n > 0) { big(n); sfx('count'); } else play(); } } else if (st === 'play') playStep(dt); else if (st === 'podium') S.scene.step(dt); if (st === 'home') status();
  if (st === 'intro' && S.cam0) { const a = Math.sin(S.it * .35) * .16; G.base.copy(S.cam0).sub(G.look).applyAxisAngle(V(0, 1, 0), S.def.id === 'tunnel' ? 0 : a).add(G.look); } else if (st === 'count' && S.cam0) G.base.lerp(S.cam0, ease(dt, 6)); else if (st === 'play' && S.cam0 && S.tick === 0) { G.base.copy(S.cam0); S.tick = 1; }
  padsUI(); MUSIC.mute(); MUSIC.tick(); if (!S.dry) render(st === 'pause' ? 0 : dt * (S.over && st === 'play' ? .5 : 1), ms);
}
IN.init(); initGfx($('#c')); toHome(); requestAnimationFrame(t => { T0 = t; frame(t); setTimeout(() => $('#load').classList.add('off'), 120); });
if (LINUX && !save.seen) { save.seen = true; keep(); setTimeout(() => { if (S.st === 'home' && !IN.hidOn()) padScreen(toHome); }, 900); }
window.TK = { S, IN, G, GAMES, save, begin, pick, toHome, podium, countdown, play, tickAll, finish, info, get E() { return E; } }; // för felsökning
