// Character creator ("Karaktär"): body model, height / girth, ARK-style body proportions (js/rig.js BODY), skin, eyes,
// hair, beard, every piece of clothing and every accessory the chosen model has, with a live 3D preview.
// Opened from the start menu or the pause menu (K is the admin panel now). The preview is drawn by the game's own renderer
// (no second WebGL context) into the transparent left part of the screen, in a small studio scene of its own; the panel
// on the right covers the rest of the canvas. Klar saves the look (js/look.js, localStorage['frizon_look']) and, in the
// game, rebuilds the player in place (js/player.js setLook). Avbryt / Esc throws the changes away.
import { THREE, clamp } from './util.js';
import { G } from './state.js';
import { T } from './assets.js';
import { makePerson, freePerson, animate, reshape, BODY, bodyRange, PAL, CHARS } from './rig.js';
import { cleanLook, defaultLook, loadLook, saveLook, lookOpts, overlaysOf, HAIRS, HATS } from './look.js';
import { suspendAudio } from './audio.js';

const $ = id => document.getElementById(id);
const MODELS = [['char_m_slim', 'Man smal'], ['char_m_avg', 'Man normal'], ['char_m_heavy', 'Man kraftig'], ['char_m_muscular', 'Man muskulös'], ['char_f_slim', 'Kvinna smal'], ['char_f_avg', 'Kvinna normal'], ['char_f_heavy', 'Kvinna kraftig']];
const PROPS = [['head', 'Huvudstorlek'], ['shoulder', 'Axelbredd'], ['chest', 'Överkroppens bredd'], ['depth', 'Överkroppens djup (bröst och mage)'], ['torso', 'Överkroppens längd'], ['hip', 'Höftbredd'],
  ['arm', 'Armlängd'], ['uarm', 'Överarmar (tjocklek)'], ['farm', 'Underarmar och händer'], ['leg', 'Benlängd'], ['thigh', 'Lår (tjocklek)'], ['calf', 'Vader och fötter']];
const HAIR_N = { hair_buzz: 'Snaggat', hair_short: 'Kort', hair_curly: 'Lockigt', hair_long: 'Långt', hair_bun: 'Knut', hair_ponytail: 'Hästsvans' };
const hex = c => '#' + (c >>> 0).toString(16).padStart(6, '0');
const rr = (a, b) => a + Math.random() * (b - a), rp = a => a[Math.random() * a.length | 0];

let built = false, open = false, from = '', cur = null, P = null, hooks = {}, raf = 0, last = 0, t = 0, phase = 0, yaw = 0, zoom = 0, zoomT = 0, walk = false, prevPR = 0;
let root, view, body, scene, cam, ctrls = [];
const ptrs = new Map(), V2 = new THREE.Vector2(); let pinch = 0;

// ---------- the studio ----------
function studio() {
  if (scene) return;
  scene = new THREE.Scene();
  const c = document.createElement('canvas'); c.width = 4; c.height = 256; const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#3a4552'); gr.addColorStop(0.62, '#59626c'); gr.addColorStop(1, '#2a3037'); x.fillStyle = gr; x.fillRect(0, 0, 4, 256);
  const bg = new THREE.CanvasTexture(c); bg.colorSpace = THREE.SRGBColorSpace; scene.background = bg;
  scene.add(new THREE.HemisphereLight(0xf2f4ff, 0x4a4540, 1.6));
  const key = new THREE.DirectionalLight(0xfff4e6, 2.6); key.position.set(-2.2, 4, 3.5); scene.add(key);
  const rim = new THREE.DirectionalLight(0xcfe0ff, 1.6); rim.position.set(2.5, 3, -3); scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffffff, 0.7); fill.position.set(2.5, 1.2, 2.5); scene.add(fill);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.25, 48), new THREE.MeshStandardMaterial({ color: 0x8b929a, roughness: 0.95 })); disc.rotation.x = -Math.PI / 2; disc.position.y = -0.004; scene.add(disc);
  const sc = document.createElement('canvas'); sc.width = sc.height = 64; const s = sc.getContext('2d'), rg = s.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, 'rgba(0,0,0,.55)'); rg.addColorStop(1, 'rgba(0,0,0,0)'); s.fillStyle = rg; s.fillRect(0, 0, 64, 64);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false })); blob.rotation.x = -Math.PI / 2; blob.position.y = 0.002; scene.add(blob);
  cam = new THREE.PerspectiveCamera(30, 1, 0.05, 60);
}
// top of the head above the soles (without hair), from the template and the proportions
function topOf(R) {
  const t = R.tpl; if (t.top == null) { let m = 0; const p = t.aPos.array; for (let i = 0; i < t.slot.length; i++) if (!t.ov[i] && p[i * 3 + 1] > m) m = p[i * 3 + 1]; t.top = m; }
  const b = R.look.body; return (R.J[2].y + (t.top - t.joints[2].y) * (b ? b.head : 1)) * R.look.h;
}
function rebuild() {
  if (P) { scene.remove(P.group); freePerson(P); }
  P = makePerson(lookOpts(cur)); P.group.rotation.y = yaw; scene.add(P.group); animate(P, 0, walk ? { mode: 'walk', phase, time: t } : { mode: 'idle', time: t }, 0);
}
function draw() {
  const r = G.renderer, q = view.getBoundingClientRect(); if (q.width < 4 || q.height < 4 || !P) return;
  const top = topOf(P), a = q.width / q.height, tn = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), z = zoom * zoom * (3 - 2 * zoom);
  const dB = Math.max(top * 0.6 / tn, 0.55 / (tn * a)) + 0.3, yB = top * 0.5, hd = P.look.body ? P.look.body.head : 1, yF = top - 0.12 * P.look.h * hd, dF = 0.85 + 0.3 * hd * P.look.h;
  const d = dB + (dF - dB) * z, y = yB + (yF - yB) * z;
  cam.aspect = a; cam.position.set(0, y + 0.08 * (1 - z), d); cam.lookAt(0, y, 0); cam.updateProjectionMatrix();
  const sz = r.getSize(V2), x0 = q.left, y0 = sz.y - q.bottom;
  r.setScissorTest(true); r.setScissor(x0, y0, q.width, q.height); r.setViewport(x0, y0, q.width, q.height);
  r.render(scene, cam);
  r.setScissorTest(false); r.setViewport(0, 0, sz.x, sz.y);
}
function loop(now) {
  if (!open) return; raf = requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now; t += dt;
  zoom += (zoomT - zoom) * Math.min(1, dt * 7); if (walk) phase += dt * 7.2;
  animate(P, dt, walk ? { mode: 'walk', phase, time: t } : { mode: 'idle', time: t }); P.group.rotation.y = yaw;
  draw();
}

// ---------- controls ----------
// every control: { el, sync() } - sync() reads cur (after a model change, Slumpa, Återställ)
function row(parent, label) { const d = document.createElement('div'); d.className = 'ccrow'; if (label) { const p = document.createElement('p'); p.textContent = label; d.appendChild(p); } parent.appendChild(d); return d; }
function choice(parent, label, opts, get, set) {   // opts(): [[value, text], ...] for the current model
  const d = row(parent, label), o = document.createElement('div'); o.className = 'ccopts'; d.appendChild(o);
  const c = { el: d, sync() {
    const list = opts(); o.textContent = ''; d.style.display = list.length > 1 ? '' : 'none';
    for (const [v, txt] of list) { const b = document.createElement('button'); b.textContent = txt; b.classList.toggle('sel', get() === v); b.onclick = () => { set(v); changed(true); }; o.appendChild(b); }
  } };
  ctrls.push(c); return c;
}
function slider(parent, label, lo, hi, get, set, fmt) {
  const d = row(parent, null); d.classList.add('ccsl');
  d.innerHTML = '<p><span></span><b></b></p><input type="range">'; d.querySelector('span').textContent = label;
  const i = d.querySelector('input'), b = d.querySelector('b'); i.min = lo; i.max = hi; i.step = 0.01;
  i.addEventListener('input', () => { set(+i.value); changed(false); });
  i.addEventListener('dblclick', () => { set(1); changed(false); });   // double-click: back to 100 %
  const c = { el: d, sync() { i.value = get(); }, label() { b.textContent = fmt ? fmt(get()) : Math.round(get() * 100) + ' %'; } };
  ctrls.push(c); return c;
}
function colour(parent, label, pal, key, when) {
  const d = row(parent, label), w = document.createElement('div'); w.className = 'ccsw'; d.appendChild(w);
  for (const v of pal) { const s = document.createElement('i'); s.style.background = hex(v); s.dataset.c = v; s.title = hex(v); s.onclick = () => { cur[key] = v; changed(true); }; w.appendChild(s); }
  const pk = document.createElement('input'); pk.type = 'color'; pk.title = 'Valfri färg'; w.appendChild(pk);
  pk.addEventListener('input', () => { cur[key] = parseInt(pk.value.slice(1), 16); changed(true); });
  const c = { el: d, sync() {
    d.style.display = !when || when() ? '' : 'none'; pk.value = hex(cur[key]);
    for (const s of w.children) if (s.tagName === 'I') s.classList.toggle('sel', +s.dataset.c === cur[key]);
    pk.classList.toggle('sel', !pal.includes(cur[key]));
  } };
  ctrls.push(c); return c;
}
const has = n => overlaysOf(cur.model).includes(n), on = n => cur.on.includes(n);
const setOn = (n, v) => { cur.on = cur.on.filter(x => x !== n); if (v) cur.on.push(n); };
const toggle = (parent, label, n) => choice(parent, label, () => has(n) ? [[false, 'Nej'], [true, 'Ja']] : [], () => on(n), v => setOn(n, v));
function sec(title) { const s = document.createElement('div'); s.className = 'ccsec'; s.innerHTML = '<h3></h3>'; s.firstChild.textContent = title; body.appendChild(s); return s; }

function build() {
  if (built) return; built = true;
  root = document.createElement('div'); root.id = 'cc';
  root.innerHTML = '<div id="ccview"><p id="cchint">Dra för att vrida · scrolla eller nyp för att zooma</p><div id="cctools"><button data-z="0">Hela kroppen</button><button data-z="1">Ansikte</button><button id="ccwalk">Gå</button></div></div>'
    + '<div id="ccpanel"><div id="cchead"><h2>Karaktär</h2><span class="small" id="ccnote"></span></div><div id="ccbody"></div>'
    + '<div id="ccfoot"><button id="ccrand">Slumpa</button><button id="ccreset">Återställ</button><span></span><button id="cccancel">Avbryt</button><button id="ccok" class="sel">Klar</button></div></div>';
  document.body.appendChild(root); view = $('ccview'); body = $('ccbody');
  // Kropp
  let s = sec('Kropp');
  choice(s, 'Kroppstyp', () => MODELS.filter(m => T[m[0]]), () => cur.model, v => { cur.model = v; });
  slider(s, 'Längd', 0.8, 1.2, () => cur.h, v => { cur.h = v; }, () => P ? Math.round(topOf(P) * 100) + ' cm' : '');
  slider(s, 'Bredd (kroppsbyggnad)', 0.8, 1.3, () => cur.w, v => { cur.w = v; });
  // Proportioner
  s = sec('Proportioner');
  for (const [k, n] of PROPS) { const r = bodyRange(k); slider(s, n, r[0], r[1], () => cur.body ? cur.body[k] : 1, v => { cur.body = { ...(cur.body || Object.fromEntries(BODY.map(q => [q, 1]))), [k]: v }; }); }
  const zb = document.createElement('button'); zb.className = 'ccsmall'; zb.textContent = 'Nollställ proportionerna'; zb.onclick = () => { cur.body = null; changed(false); }; s.appendChild(zb);
  const ph = document.createElement('p'); ph.className = 'small'; ph.textContent = 'Dubbelklicka på ett reglage för 100 %. Proportionerna ändrar bara utseendet – träffytan är densamma för alla.'; s.appendChild(ph);
  // Ansikte och hår
  s = sec('Ansikte och hår');
  colour(s, 'Hudfärg', PAL.SKIN, 'skin');
  colour(s, 'Ögonfärg', PAL.IRIS, 'iris');
  choice(s, 'Frisyr', () => [['', 'Ingen (flint)'], ...HAIRS.filter(has).map(n => [n, HAIR_N[n] || n])], () => cur.on.find(n => HAIRS.includes(n)) || '', v => { cur.on = cur.on.filter(n => !HAIRS.includes(n)); if (v) cur.on.push(v); });
  colour(s, 'Hårfärg', PAL.HAIR, 'hair');
  toggle(s, 'Skägg', 'beard');
  // Kläder
  s = sec('Kläder');
  choice(s, 'Överdel', () => [['tee', 'T-shirt'], ['long', 'Långärmat'], ['tank', 'Linne']], () => cur.sleeve, v => { cur.sleeve = v; });
  colour(s, 'Tröjans färg', PAL.SHIRT, 'shirt');
  toggle(s, 'Jacka', 'top_jacket');
  colour(s, 'Jackans färg', [...PAL.PANTS, ...PAL.SHIRT.slice(0, 9)], 'jacket', () => on('top_jacket'));
  choice(s, 'Underdel', () => [['trousers', 'Byxor'], ['shorts', 'Shorts'], ...(has('skirt') ? [['skirt', 'Kjol']] : [])], () => cur.bottom, v => { cur.bottom = v; });
  colour(s, 'Byxornas färg', PAL.PANTS, 'pants', () => cur.bottom !== 'skirt');
  colour(s, 'Kjolens färg', PAL.SHIRT, 'skirtCol', () => cur.bottom === 'skirt');
  colour(s, 'Skornas färg', PAL.SHOES, 'shoes');
  // Accessoarer
  s = sec('Accessoarer');
  choice(s, 'Huvudbonad', () => [['', 'Ingen'], ...(has('acc_cap') ? [['acc_cap', 'Keps']] : []), ...(has('acc_beanie') ? [['acc_beanie', 'Mössa']] : []), ['helmet', 'Hjälm']],
    () => cur.helmet ? 'helmet' : cur.on.find(n => HATS.includes(n)) || '', v => { cur.on = cur.on.filter(n => !HATS.includes(n)); cur.helmet = v === 'helmet'; if (v && v !== 'helmet') cur.on.push(v); });
  toggle(s, 'Glasögon', 'acc_glasses');
  toggle(s, 'Ryggsäck', 'acc_backpack');
  toggle(s, 'Väska', 'acc_bag');
  colour(s, 'Accessoarernas färg (keps, mössa, glasögon, ryggsäck, väska)', PAL.SHIRT, 'acc', () => cur.on.some(n => /^acc_/.test(n)));
  const hn = document.createElement('p'); hn.className = 'small'; hn.textContent = 'Hjälmen är bara utseende – den skyddar inte. Skyddsvästen syns när du har köpt skydd.'; s.appendChild(hn);
  // buttons, preview controls
  $('ccrand').onclick = randomize; $('ccreset').onclick = () => { cur = defaultLook(); changed(true); };
  $('cccancel').onclick = () => close(false); $('ccok').onclick = () => close(true);
  root.querySelectorAll('[data-z]').forEach(b => b.onclick = () => { zoomT = +b.dataset.z; });
  $('ccwalk').onclick = () => { walk = !walk; $('ccwalk').textContent = walk ? 'Stå' : 'Gå'; $('ccwalk').classList.toggle('sel', walk); };
  view.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; view.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); pinch = 0; });
  view.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x; p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 1) yaw += dx * 0.012;
    else { const [a, b] = [...ptrs.values()], dd = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) zoomT = clamp(zoomT + (dd - pinch) * 0.006, 0, 1); pinch = dd; }
  });
  const up = e => { ptrs.delete(e.pointerId); pinch = 0; }; view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
  view.addEventListener('wheel', e => { e.preventDefault(); zoomT = clamp(zoomT - e.deltaY * 0.0015, 0, 1); }, { passive: false });
  // nothing inside reaches the game or the menus behind it
  const stop = e => e.stopPropagation();
  for (const ev of ['click', 'pointerdown', 'mousedown', 'mouseup', 'touchstart', 'contextmenu', 'dblclick']) root.addEventListener(ev, stop);
  addEventListener('keydown', e => { if (open && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) close(false); } }, true);   // (capture: before the game's own Esc = pause)
}
function changed(full) {
  cur = cleanLook(cur);
  if (full || !P) rebuild(); else reshape(P, cur.h, cur.w, cur.body);
  sync(full);
}
function sync(full = true) {
  for (const c of ctrls) { if (full || c.label) c.sync(); if (c.label) c.label(); }   // (a slider drag only touches the sliders)
  $('ccnote').textContent = G.started && G.player && !G.player.lookSafe ? 'Byts in när du står på benen igen' : '';
}
function randomize() {
  const ms = MODELS.map(m => m[0]).filter(m => T[m]), model = rp(ms), ov = overlaysOf(model), f = /_f_/.test(model), on = [], r = Math.random;
  const hairs = HAIRS.filter(n => ov.includes(n)); if (r() < (f ? 0.97 : 0.88)) on.push(rp(hairs));
  const hats = HATS.filter(n => ov.includes(n)), hat = r() < 0.22 ? rp(hats) : null; if (hat) on.push(hat);
  if (!f && ov.includes('beard') && r() < 0.3) on.push('beard');
  for (const [n, p] of [['acc_glasses', 0.2], ['acc_backpack', 0.15], ['acc_bag', 0.12], ['top_jacket', 0.3]]) if (ov.includes(n) && r() < p) on.push(n);
  const skirt = f && ov.includes('skirt') && r() < 0.3, g = (a = 0.06) => 1 + (r() + r() + r() - 1.5) * a, bodyR = {};
  for (const k of BODY) { const q = bodyRange(k); bodyR[k] = Math.round(clamp(g(k === 'head' ? 0.08 : 0.12), q[0], q[1]) * 100) / 100; }
  cur = { model, skin: rp(PAL.SKIN), hair: rp(PAL.HAIR), shirt: rp(PAL.SHIRT), pants: rp(PAL.PANTS), shoes: rp(PAL.SHOES), acc: rp(PAL.SHIRT), jacket: r() < 0.5 ? rp(PAL.PANTS) : rp(PAL.SHIRT), skirtCol: rp(PAL.SHIRT), iris: rp(PAL.IRIS),
    sleeve: rp(['tee', 'tee', 'long', 'tank']), bottom: skirt ? 'skirt' : r() < 0.25 ? 'shorts' : 'trousers', on, h: Math.round(rr(0.93, 1.07) * 100) / 100, w: Math.round(rr(0.9, 1.15) * 100) / 100, body: bodyR, helmet: false };
  changed(true);
}

// ---------- open / close ----------
// src: 'menu' (start menu), 'pause' (pause menu: back to it on close), 'game' (back to the game: ?test, the console)
export function openCreator(src = 'game') {
  if (open || !G.renderer || !CHARS.some(m => T[m])) return; build(); studio();
  open = true; G.ccOpen = true; from = src;
  if (G.started) {
    G.paused = true; suspendAudio(true); if (hooks.touchReset) hooks.touchReset(); G.keys = {}; G.mouse.left = G.mouse.right = false;
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
  } else { prevPR = G.renderer.getPixelRatio(); G.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); }   // (the start menu: the game has not picked its resolution yet)
  cur = G.started && G.player && !(G.hero && G.hero !== 'none') ? cleanLook(G.player.pendingLook || G.player.person.look) : loadLook();   // (as a superhero the suit is not your look: edit the saved one)
  yaw = 0; zoom = zoomT = 0; walk = false; phase = 0; $('ccwalk').textContent = 'Gå'; $('ccwalk').classList.remove('sel');
  rebuild(); sync(true);
  document.body.classList.add('ccopen'); root.classList.add('on'); body.scrollTop = 0;
  last = performance.now(); raf = requestAnimationFrame(loop);
}
export function closeCreator(apply) { close(apply); }
function close(apply) {
  if (!open) return; open = false; G.ccOpen = false; cancelAnimationFrame(raf); ptrs.clear();
  if (document.activeElement && root.contains(document.activeElement)) document.activeElement.blur();
  if (apply) {
    saveLook(cur);
    if (G.heroReapply && G.heroReapply()) { /* js/hero.js keeps the suit on (built on the new look) */ } else if (G.started && G.player && !G.player.setLook(cur) && G.hud) G.hud.msg('Ditt nya utseende byts in när du står på benen igen');
  }
  root.classList.remove('on'); document.body.classList.remove('ccopen');
  if (P) { scene.remove(P.group); freePerson(P); P = null; }
  if (!G.started) { if (prevPR) G.renderer.setPixelRatio(prevPR); return; }
  try { G.renderer.render(G.scene, G.camera); } catch (e) { /* the next frame draws it */ }   // the paused game picture again (the preview drew over the canvas)
  if (from !== 'pause' || $('pause').style.display !== 'flex') {   // back to the game (?test, where there is no pause menu)
    G.paused = false; suspendAudio(false); G.keys = {}; G.mouse.left = G.mouse.right = false;
    if (!G.touch && hooks.lockPointer) hooks.lockPointer();
  }
}

export function initCreator(h) {
  hooks = h || {};
  const wire = (id, src) => { const b = $(id); if (!b) return; b.addEventListener('click', e => { e.stopPropagation(); openCreator(src); }); for (const ev of ['pointerdown', 'mousedown', 'touchstart']) b.addEventListener(ev, e => e.stopPropagation()); };
  wire('ccmenu', 'menu'); wire('pcharb', 'pause');
  // keyboard: the open creator has it (Esc = Avbryt, see build)
  G.ccKey = e => {
    if (open) { if (e.code !== 'Escape' && !/^(Arrow|Tab|Home|End|Page)/.test(e.code)) e.preventDefault(); return true; }
    return false;
  };
  G.creator = { open: openCreator, close: closeCreator, get look() { return cur; }, set look(v) { cur = cleanLook(v); if (open) { rebuild(); sync(true); } }, get preview() { return P; }, get isOpen() { return open; }, ctrls: () => ctrls, draw: () => draw() };   // (tests / console)
}
