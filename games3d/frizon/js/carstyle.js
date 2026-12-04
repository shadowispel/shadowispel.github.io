// Car customizer ("Bil – färg och stil"), in the spirit of the character creator (js/creator.js): a full-screen panel with a
// live 3D preview of the car you drive and all choices on the right. Opened while driving a car, motorcycle or quad: L on the
// keyboard, LACK on a touch screen, or the button in the pause menu. Free. The game stands still while it is open.
// Klar puts the style on the car (js/carlook.js applyLook), remembers it as your latest design and, for a car you own, keeps it
// in the garage (js/economy.js). Avbryt / Esc throws the changes away. The preview is drawn by the game's own renderer into
// the transparent left part of the screen (no second WebGL context), in a small studio scene of its own, by day or by night.
import { THREE, clamp } from './util.js';
import { G } from './state.js';
import { T, info, makeVehMat, styUniforms, FIN, tintMat } from './assets.js';
import { canStyle, cleanStyle, cleanPlate, plainStyle, sameStyle, optionsOf, applyLook, updateLooks, loadLast, saveLast, neonMaterial, neonMesh, plateMeshes, drawPlate } from './carlook.js';
import { saveOwnedStyle } from './economy.js';
import { badText } from './online.js';
import { suspendAudio } from './audio.js';

const $ = id => document.getElementById(id);
const hex = c => '#' + (c >>> 0).toString(16).padStart(6, '0');
const rp = a => a[Math.random() * a.length | 0];
const PAINT = [0xb3202a, 0xe8412e, 0xff7a1a, 0xffc61a, 0x9ad11e, 0x1f7a4a, 0x14b8a6, 0x2aa7ff, 0x1f4fa8, 0x22267a, 0x6a2a8a, 0xff4fa3, 0xe8e8e6, 0x8a8f96, 0x3a3f46, 0x16171b, 0xc8a24a, 0x6b4426];
const RIMS = [0xd8dce2, 0x1a1a1c, 0xd4af37, 0xf2f2f2, 0xe02020, 0x1f6fff, 0x8c5a2b, 0x39ff14, 0xff4fa3, 0xff7a1a];
const STRIPES = [0xf2f2ee, 0x16171b, 0xb3202a, 0xffc61a, 0x1f4fa8, 0x1f7a4a, 0xff7a1a, 0x8a8f96, 0x6a2a8a];
const NEON = [0x00e5ff, 0xff2bd6, 0xff2020, 0x22ff44, 0x2a5cff, 0x9b30ff, 0xffe11a, 0xffffff, 0xff8a00];
const FINS = [[0, 'Standard'], [1, 'Blank'], [2, 'Matt'], [3, 'Metallic']], TINTS = [[0, 'Ingen'], [1, 'Lätt'], [2, 'Mörk'], [3, 'Svart']];

let built = false, open = false, from = '', v = null, cur = null, opts = null, hooks = {}, raf = 0, last = 0, yaw = 0.7, zoom = 0, zoomT = 0, night = false, spin = true, okPrev = null, hinted = false;
let root, view, body, ctrls = [], scene, cam, lights = [], bgDay, bgNight, disc, blob, car = null, U = null, matOff = null, matLit = null, glowOff = { value: 0.5 }, glowLit = { value: 5 }, nMat = null, nMesh = null, pTex = null, pMat = null, pMeshes = [];
const ptrs = new Map(), V2 = new THREE.Vector2(); let pinch = 0, dragged = 0;

// ---------- the studio ----------
function grad(a, b, c) { const k = document.createElement('canvas'); k.width = 4; k.height = 256; const x = k.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, a); g.addColorStop(0.62, b); g.addColorStop(1, c); x.fillStyle = g; x.fillRect(0, 0, 4, 256); const t = new THREE.CanvasTexture(k); t.colorSpace = THREE.SRGBColorSpace; return t; }
function studio() {
  if (scene) return;
  scene = new THREE.Scene(); bgDay = grad('#3a4552', '#59626c', '#2a3037'); bgNight = grad('#05070c', '#0d121b', '#040507');
  const hemi = new THREE.HemisphereLight(0xf2f4ff, 0x4a4540, 1.5), key = new THREE.DirectionalLight(0xfff4e6, 2.6), rim = new THREE.DirectionalLight(0xcfe0ff, 1.6), fill = new THREE.DirectionalLight(0xffffff, 0.7);
  key.position.set(-4, 7, 6); rim.position.set(5, 5, -6); fill.position.set(5, 2, 5); lights = [[hemi, 1.5], [key, 2.6], [rim, 1.6], [fill, 0.7]]; for (const [l] of lights) scene.add(l);
  disc = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshStandardMaterial({ color: 0x8b929a, roughness: 0.9 })); disc.rotation.x = -Math.PI / 2; disc.position.y = -0.004; scene.add(disc);
  const sc = document.createElement('canvas'); sc.width = sc.height = 64; const s = sc.getContext('2d'), rg = s.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, 'rgba(0,0,0,.6)'); rg.addColorStop(1, 'rgba(0,0,0,0)'); s.fillStyle = rg; s.fillRect(0, 0, 64, 64);
  blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false })); blob.rotation.x = -Math.PI / 2; blob.position.y = 0.002; scene.add(blob);
  cam = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
}
// the preview car: a copy of the model with materials of its own (changed live, never shared with the world)
function buildCar() {
  dropCar(); const model = v.spec.model, inf = info[model];
  U = styUniforms(cur.p, cur); matOff = makeVehMat({ ...U, glow: glowOff }, false); matLit = makeVehMat({ ...U, glow: glowLit }, true);
  car = T[model].clone(true);
  car.traverse(o => { if (!o.isMesh) return; if (o.userData.veh) o.material = matOff; else if (o.userData.glass) o.material = tintMat(cur.t); else if (/^siren/.test(o.material.name)) o.visible = false; });
  nMat = neonMaterial(0xffffff, true); nMesh = neonMesh(model, nMat); car.add(nMesh);
  pTex = new THREE.CanvasTexture(document.createElement('canvas')); pTex.colorSpace = THREE.SRGBColorSpace; pTex.anisotropy = 4; pTex.image.width = 256; pTex.image.height = 56;
  pMat = new THREE.MeshStandardMaterial({ map: pTex, roughness: 0.45, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  pMeshes = plateMeshes(model, pMat); for (const m of pMeshes) car.add(m);
  car.position.set(-(inf.min.x + inf.max.x) / 2, 0, -(inf.min.z + inf.max.z) / 2); const pivot = new THREE.Group(); pivot.add(car); scene.add(pivot); car.userData.pivot = pivot;
  const R = Math.hypot(inf.size.x, inf.size.z) * 0.62 + 0.6; disc.scale.set(R, R, 1); blob.scale.set(inf.size.x * 1.5, inf.size.z * 1.25, 1);
  plateText = null; refresh();
}
function dropCar() {
  if (!car) return; scene.remove(car.userData.pivot); matOff.dispose(); matLit.dispose(); nMat.dispose(); pMat.dispose(); pTex.dispose(); car = null;
}
let plateText = null;
function refresh() {   // cur -> the preview
  if (!car) return; const f = FIN[cur.f];
  U.paint.value.set(cur.p); U.stripe.value.set(cur.s >= 0 ? cur.s : 0xffffff); U.rim.value.set(cur.r >= 0 ? cur.r : 0xffffff);
  U.sty.value.set(cur.s >= 0 ? 1 : 0, cur.r >= 0 ? 1 : 0, f ? 1 : 0); U.fin.value.set(f ? f[0] : 0.32, f ? f[1] : 0.55);
  const gm = tintMat(cur.t), vm = night ? matLit : matOff;
  car.traverse(o => { if (!o.isMesh) return; if (o.userData.veh) o.material = vm; else if (o.userData.glass) o.material = gm; });
  nMesh.visible = cur.n >= 0; if (cur.n >= 0) nMat.color.set(cur.n); nMat.userData.k.value = night ? 1 : 0.45;
  for (const m of pMeshes) m.visible = !!cur.l; if (cur.l && cur.l !== plateText) { plateText = cur.l; drawPlate(pTex.image, cur.l); pTex.needsUpdate = true; }
  scene.background = night ? bgNight : bgDay; for (const [l, k] of lights) l.intensity = k * (night ? 0.12 : 1);
  disc.material.color.set(night ? 0x2a2d31 : 0x8b929a); scene.environment = G.scene ? G.scene.environment : null; scene.environmentIntensity = night ? 0.12 : 0.9;
}
function draw() {
  const r = G.renderer, q = view.getBoundingClientRect(); if (q.width < 4 || q.height < 4 || !car) return;
  const inf = info[v.spec.model], a = q.width / q.height, tn = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), L = Math.max(inf.size.z, inf.size.x * 1.4);
  const d = (L * 0.62 / tn / Math.min(1, a * 0.9) + inf.size.y * 0.5) * (1 - 0.42 * zoom), pit = 0.3, ty = inf.size.y * 0.42;
  cam.aspect = a; cam.position.set(Math.sin(yaw) * Math.cos(pit) * d, ty + Math.sin(pit) * d, Math.cos(yaw) * Math.cos(pit) * d); cam.lookAt(0, ty, 0); cam.updateProjectionMatrix();
  const sz = r.getSize(V2), x0 = q.left, y0 = sz.y - q.bottom;
  r.setScissorTest(true); r.setScissor(x0, y0, q.width, q.height); r.setViewport(x0, y0, q.width, q.height);
  r.render(scene, cam);
  r.setScissorTest(false); r.setViewport(0, 0, sz.x, sz.y);
}
function loop(now) {
  if (!open) return; raf = requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
  zoom += (zoomT - zoom) * Math.min(1, dt * 7); if (spin && !ptrs.size) yaw += dt * 0.35;
  draw();
}

// ---------- controls ----------
// every control: { el, sync() } - sync() reads cur
function row(parent, label) { const d = document.createElement('div'); d.className = 'ccrow'; if (label) { const p = document.createElement('p'); p.textContent = label; d.appendChild(p); } parent.appendChild(d); return d; }
function choice(parent, label, list, get, set, when) {
  const d = row(parent, label), o = document.createElement('div'); o.className = 'ccopts'; d.appendChild(o);
  for (const [val, txt] of list) { const b = document.createElement('button'); b.textContent = txt; b.dataset.v = val; b.onclick = () => { set(val); changed(); }; o.appendChild(b); }
  const c = { el: d, sync() { d.style.display = !when || when() ? '' : 'none'; for (const b of o.children) b.classList.toggle('sel', String(get()) === b.dataset.v); } };
  ctrls.push(c); return c;
}
// a colour: presets + a free picker; none = label of the "no colour" button (Original / Av), the value -1
function colour(parent, label, pal, key, none, when) {
  const d = row(parent, label), w = document.createElement('div'); w.className = 'ccsw'; d.appendChild(w);
  let nb = null; if (none) { nb = document.createElement('button'); nb.className = 'csnone'; nb.textContent = none; nb.onclick = () => { cur[key] = -1; changed(); }; w.appendChild(nb); }
  for (const c of pal) { const s = document.createElement('i'); s.style.background = hex(c); s.dataset.c = c; s.title = hex(c); s.onclick = () => { cur[key] = c; changed(); }; w.appendChild(s); }
  const pk = document.createElement('input'); pk.type = 'color'; pk.title = 'Valfri färg'; w.appendChild(pk);
  pk.addEventListener('input', () => { cur[key] = parseInt(pk.value.slice(1), 16); changed(); });
  const c = { el: d, sync() {
    d.style.display = !when || when() ? '' : 'none'; const x = cur[key]; if (x >= 0) pk.value = hex(x);
    for (const s of w.children) if (s.tagName === 'I') s.classList.toggle('sel', +s.dataset.c === x);
    pk.classList.toggle('sel', x >= 0 && !pal.includes(x)); if (nb) nb.classList.toggle('sel', x < 0);
  } };
  ctrls.push(c); return c;
}
function sec(title) { const s = document.createElement('div'); s.className = 'ccsec'; s.innerHTML = '<h3></h3>'; s.firstChild.textContent = title; body.appendChild(s); return s; }
function plateRow(parent) {
  const d = row(parent, 'Text på skylten (högst 7 tecken: A–Ö, 0–9, mellanslag)'), w = document.createElement('div'); w.className = 'ccopts csplate'; d.appendChild(w);
  w.innerHTML = '<input type="text" maxlength="7" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="ABC 123"><button>Slumpa</button><button>Vanlig skylt</button><span class="small"></span>';
  const [inp, rb, cb, m] = w.children;
  inp.addEventListener('input', () => { const t = cleanPlate(inp.value); if (badText(t)) { m.textContent = 'Den texten går inte'; return; } m.textContent = ''; cur.l = t; changed(true); });
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
  inp.addEventListener('keyup', e => e.stopPropagation());
  inp.addEventListener('blur', () => { inp.value = cur.l; });
  rb.onclick = () => { cur.l = randomPlate(); m.textContent = ''; changed(); }; cb.onclick = () => { cur.l = ''; m.textContent = ''; changed(); };
  const c = { el: d, sync(typing) { if (!typing) inp.value = cur.l; cb.classList.toggle('sel', !cur.l); } }; ctrls.push(c); return c;
}
const LET = 'ABCDEFGHJKLMNOPRSTUWXYZ';   // (Swedish plates skip I, Q, V, Å, Ä, Ö)
function randomPlate() { let s = ''; for (let i = 0; i < 3; i++) s += rp([...LET]); return s + ' ' + (Math.random() * 10 | 0) + (Math.random() * 10 | 0) + (Math.random() < 0.5 ? Math.random() * 10 | 0 : rp([...LET])); }

function build() {
  if (built) return; built = true;
  root = document.createElement('div'); root.id = 'cs';
  root.innerHTML = '<div id="csview"><p id="cshint">Dra för att vrida · scrolla eller nyp för att zooma</p><div id="cstools"><button id="csday" class="sel">Dag</button><button id="csnight">Natt</button><button id="csspin" class="sel">Snurra</button></div></div>'
    + '<div id="cspanel"><div id="cshead"><h2>Bil – färg och stil</h2><span class="small" id="csnote"></span></div><div id="csbody"></div>'
    + '<div id="csfoot"><button id="csrand">Slumpa</button><button id="csreset">Återställ</button><span></span><button id="cscancel">Avbryt</button><button id="csok" class="sel">Klar</button></div></div>';
  document.body.appendChild(root); view = $('csview'); body = $('csbody');
  const lb = document.createElement('button'); lb.id = 'cslast'; lb.textContent = 'Använd min senaste stil'; body.appendChild(lb);
  let s = sec('Lack');
  colour(s, 'Färg', PAINT, 'p');
  choice(s, 'Yta', FINS, () => cur.f, x => { cur.f = +x; });
  s = sec('Fälgar'); s.dataset.opt = 'rim';
  colour(s, 'Fälgarnas färg', RIMS, 'r', 'Original');
  s = sec('Racerränder'); s.dataset.opt = 'stripe';
  colour(s, 'Rändernas färg', STRIPES, 's', 'Original (vita)');
  s = sec('Rutor'); s.dataset.opt = 'tint';
  choice(s, 'Tonade rutor', TINTS, () => cur.t, x => { cur.t = +x; });
  s = sec('Neon under bilen'); s.dataset.opt = 'neon';
  colour(s, 'Färg på skenet (syns bäst på natten)', NEON, 'n', 'Av');
  s = sec('Nummerskylt'); s.dataset.opt = 'plate';
  plateRow(s);
  const pn = document.createElement('p'); pn.className = 'small'; pn.textContent = 'Gratis – ändra så ofta du vill. Andra spelare online ser din bil som du gjort den.'; body.appendChild(pn);
  $('csrand').onclick = randomize; $('csreset').onclick = () => { cur = plainStyle(v.color0 ?? v.color); changed(); };
  $('cslast').onclick = () => { const l = loadLast(); if (l) { cur = fit(l); changed(); } };
  $('cscancel').onclick = () => close(false); $('csok').onclick = () => close(true);
  $('csday').onclick = () => setNight(false); $('csnight').onclick = () => setNight(true);
  $('csspin').onclick = () => { spin = !spin; $('csspin').classList.toggle('sel', spin); };
  view.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; view.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); pinch = 0; });
  view.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x; p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 1) { yaw -= dx * 0.012; if (Math.abs(dx) > 1 && spin) { spin = false; $('csspin').classList.remove('sel'); } }
    else { const [a, b] = [...ptrs.values()], dd = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) zoomT = clamp(zoomT + (dd - pinch) * 0.006, 0, 1); pinch = dd; }
  });
  const up = e => { ptrs.delete(e.pointerId); pinch = 0; }; view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
  view.addEventListener('wheel', e => { e.preventDefault(); zoomT = clamp(zoomT - e.deltaY * 0.0015, 0, 1); }, { passive: false });
  const stop = e => e.stopPropagation();
  for (const ev of ['click', 'pointerdown', 'mousedown', 'touchstart', 'contextmenu', 'dblclick']) root.addEventListener(ev, stop);
  addEventListener('keydown', e => { if (open && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) close(false); } }, true);   // (capture: before the game's own Esc = pause)
}
function setNight(on) { night = on; $('csday').classList.toggle('sel', !on); $('csnight').classList.toggle('sel', on); refresh(); }
// a style made for another car, fitted to this one (no rims / stripes / tint / plate where the model has none)
function fit(st) { st = cleanStyle(st, v.color) || plainStyle(v.color); if (!opts.rim) st.r = -1; if (!opts.stripe) st.s = -1; if (!opts.tint) st.t = 0; if (!opts.plate) st.l = ''; return st; }
function changed(typing) { cur = fit(cur); refresh(); sync(typing); }
function sync(typing) {
  for (const c of ctrls) c.sync(typing);
  for (const s of body.querySelectorAll('[data-opt]')) s.style.display = opts[s.dataset.opt] ? '' : 'none';
  const l = loadLast(); $('cslast').style.display = l ? '' : 'none'; $('cslast').disabled = !!l && sameStyle(fit(l), cur);
}
function randomize() {
  const r = Math.random;
  cur = fit({ p: r() < 0.8 ? rp(PAINT) : new THREE.Color().setHSL(r(), 0.55 + r() * 0.4, 0.25 + r() * 0.4).getHex(), f: rp([0, 0, 1, 2, 3, 3]), r: r() < 0.45 ? -1 : rp(RIMS), s: r() < 0.5 ? -1 : rp(STRIPES), t: rp([0, 0, 1, 2, 3]), n: r() < 0.45 ? -1 : rp(NEON), l: cur.l });
  changed();
}

// ---------- open / close ----------
export function canOpen() {
  const p = G.player, w = p && p.vehicle;
  return !!w && !p.seq && !p.dead && !p.down && !G.mpRideV && !G.trainRide && w.driver === 'player' && canStyle(w);
}
// src: 'game' (L / LACK while driving: back to the game), 'pause' (the pause menu: back to it)
export function openCarStyle(src = 'game') {
  if (open || !G.renderer || !G.started) return false;
  if (!canOpen()) { if (G.hud) G.hud.msg(G.player && G.player.vehicle ? 'Det här fordonet går inte att lacka om' : 'Sätt dig i en bil först'); return false; }
  build(); studio(); v = G.player.vehicle; opts = optionsOf(v);
  open = true; G.csOpen = true; from = src;
  G.paused = true; suspendAudio(true); if (hooks.touchReset) hooks.touchReset(); G.keys = {}; G.mouse.left = G.mouse.right = false;
  if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
  cur = fit(v.style || plainStyle(v.color)); night = (G.night || 0) > 0.5; yaw = 0.7; zoom = zoomT = 0; spin = true; $('csspin').classList.add('sel');
  $('csnote').textContent = v.spec.name + (v.owned ? ' · din – sparas i garaget' : '');
  buildCar(); setNight(night); sync();
  document.body.classList.add('csopen'); root.classList.add('on'); body.scrollTop = 0;
  last = performance.now(); raf = requestAnimationFrame(loop); return true;
}
function close(apply) {
  if (!open) return; open = false; G.csOpen = false; cancelAnimationFrame(raf); ptrs.clear();
  if (document.activeElement && root.contains(document.activeElement)) document.activeElement.blur();
  if (apply && v && !v.destroyed) {
    if (badText(cur.l)) cur.l = '';
    applyLook(v, cur); v.npc = false;   // (a styled traffic car stays in the world like a parked one)
    saveLast(v.style); saveOwnedStyle(v, v.style);
    if (G.hud) G.hud.msg(v.spec.name + ' har fått ny stil');
  }
  root.classList.remove('on'); document.body.classList.remove('csopen'); dropCar(); v = null;
  try { G.renderer.render(G.scene, G.camera); } catch (e) { /* the next frame draws it */ }   // the paused game picture again (the preview drew over the canvas)
  if (from !== 'pause' || $('pause').style.display !== 'flex') {   // back to the game (L / LACK, or ?test where there is no pause menu)
    G.paused = false; suspendAudio(false); G.keys = {}; G.mouse.left = G.mouse.right = false;
    if (!G.touch && hooks.lockPointer) hooks.lockPointer();
  }
}
export function closeCarStyle(apply) { close(apply); }

// ---------- per step (js/main.js): looks in the world, the pause button, the touch button, a first hint ----------
export function updateCarStyle(dt) {
  updateLooks(dt);
  const ok = canOpen(); G.carStyleOk = ok;
  if (ok !== okPrev) { okPrev = ok; const b = $('pcarb'); if (b) { b.disabled = !ok; b.title = ok ? '' : 'Sätt dig i en bil, en motorcykel eller en fyrhjuling först'; } const n = $('pcarn'); if (n) n.style.display = ok ? 'none' : ''; }
  if (ok && !hinted && G.hud) { hinted = true; G.hud.msg(G.touch ? 'LACK – ändra bilens färg och stil' : 'L – ändra bilens färg och stil'); }
}
// owned cars in the world look like their garage entry (after the admin panel restored the garage)
function syncOwned() {
  const L = G.garage ? G.garage.list : []; for (const w of G.vehicles) { if (!w.owned) continue; const e = L.find(q => q.t === w.type); if (!e) continue; if (e.s) applyLook(w, { ...e.s, p: e.c }); else if (w.style || w.color !== e.c) { applyLook(w, plainStyle(e.c)); w.style = null; } }
}

export function initCarStyle(h) {
  hooks = h || {};
  const b = $('pcarb'); if (b) { b.addEventListener('click', e => { e.stopPropagation(); openCarStyle('pause'); }); for (const ev of ['pointerdown', 'mousedown', 'touchstart']) b.addEventListener(ev, e => e.stopPropagation()); }
  // keyboard: L opens it while driving; the open panel has the keyboard (Esc = Avbryt, see build)
  G.csKey = e => {
    if (open) { if (e.code !== 'Escape' && !/^(Arrow|Tab|Home|End|Page)/.test(e.code)) e.preventDefault(); return true; }
    if (e.code === 'KeyL' && !e.repeat && !G.paused && !G.shopOpen && !G.adminOpen && !G.ccOpen && !e.metaKey && !e.ctrlKey) { e.preventDefault(); openCarStyle('game'); return true; }
    return false;
  };
  G.openCarStyle = openCarStyle; G.carStyleSync = syncOwned;
  G.carStyle = { open: openCarStyle, close: closeCarStyle, get style() { return cur; }, set style(s) { cur = fit(s); if (open) changed(); }, get isOpen() { return open; }, get car() { return car; }, setNight, draw: () => draw(), canOpen };   // (tests / console)
}
