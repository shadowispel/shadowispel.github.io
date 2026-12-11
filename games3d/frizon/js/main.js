import { THREE, lerp, clamp } from './util.js';
import { G, QUALITY } from './state.js';
import { generateTerrain, buildTerrainMeshes, buildMapCanvas } from './terrain.js';
import { buildEnv, updateEnv } from './env.js';
import { buildCity, scatterVegetation, buildVegetation, updateVegetation, spawns } from './city.js';
import { loadAssets, T, PROPS, vehGlow, vehGlowLit, carLights, updateLightPools } from './assets.js';
import { initFx, updateFx } from './fx.js';
import { initAudio, updateAudio, updateAmbience, setMuted, isMuted, suspendAudio } from './audio.js';
import { inRect, CITY } from './terrain.js';
import { updateVehicles, spawnParked } from './vehicles.js';
import { Player, updateCamera, setFP } from './player.js';
import { initHero, setHero, heroKind } from './hero.js';
import { initVR, vrInput, vrCamera, setVRCam, setGoggles, gogglesOn } from './vr.js';
import { initWeapons, updateWeapons, give, select, cycle, reload, equip, ORDER, inv, WEAPONS, loadLoadout } from './weapons.js';
import { updatePeds, updateTraffic } from './npc.js';
import { initPolice, updatePolice, sirenNear, buildStations } from './police.js';
import { hud } from './hud.js';
import { initWheel, openWheel, closeWheel, wheelMove } from './wheel.js';
import { setGun } from './rig.js';
import { loadPlaceAssets, buildPlaces, cleanVegetation, updatePlaces } from './places.js';
import { updateProps } from './props.js';
import { updateDebris } from './debris.js';
import { updateDestruct, warmDestruct } from './destruct.js';
import * as CityMod from './city.js';
import { touch, initTouch, touchUpdate, touchReset, goFullscreen, deviceMode, setDevice } from './touch.js';
import { initEconomy, updateEconomy } from './economy.js';
import { initInteriors, updateInteriors } from './interiors.js';
import { initOnline, nameField, roomField } from './online.js';
import { initVersion } from './version.js';
import { initAdmin } from './admin.js';
import { initCreator } from './creator.js';
import { initCarStyle, updateCarStyle } from './carstyle.js';
import { GN, gnTown, WORLD, setWorld } from './gnesta_map.js';
import { initTrains, updateTrains } from './train.js';
import { rcMix, rcHash } from './racecars.js';
import { buildFireStations, updateFireStations } from './brandstation.js';
import { initBrandbil, updateBrandbil } from './brandbil.js';

const $ = id => document.getElementById(id);
const canvas = $('c');
let quality = 'medium', qPicked = false, pausedAt = 0, locked = false, everLocked = false, last = 0, vegT = 0, fpsT = 0, fpsN = 0, resScale = 1, headlight, upT = 0;
const nextFrame = () => new Promise(r => { requestAnimationFrame(() => r()); setTimeout(r, 120); });
const setLoad = (p, t) => { $('loadbar').firstElementChild.style.width = Math.round(p * 100) + '%'; $('loadtxt').textContent = t; };

function pickQuality(q) { quality = q; document.querySelectorAll('[data-q]').forEach(x => x.classList.toggle('sel', x.dataset.q === q)); document.querySelector('p.q-ultra').classList.toggle('on', q === 'ultra'); }
// render resolution: on touch screens never the full device pixel ratio (a 3x phone would render 9x the pixels), and capped by a pixel budget for tablets
function calcPR() {
  if (quality === 'ultra') return devicePixelRatio || 1;   // every physical pixel, no cap and no pixel budget
  if (!touch.on) return quality === 'high' ? Math.min(devicePixelRatio, 1.5) : G.Q.pr;
  return Math.min(devicePixelRatio || 1, quality === 'high' ? 1.5 : quality === 'medium' ? 1.25 : 1, Math.sqrt(1.1e6 / (innerWidth * innerHeight)));
}

const DEVHINT = { auto: 'Auto: spelet känner av pekskärm eller mus själv', pc: 'Dator: mus och tangentbord, musen låses i spelet – välj det för DeX eller mus kopplad till telefonen', touch: 'Mobil: knappar och spak på skärmen' };
function syncChoices() {
  let h = G.hero; if (!h) { try { h = localStorage.getItem('frizon_hero') || 'none'; } catch (e) { h = 'none'; } }
  document.querySelectorAll('[data-hero]').forEach(x => x.classList.toggle('sel', x.dataset.hero === h));
  document.querySelectorAll('[data-view]').forEach(x => x.classList.toggle('sel', (x.dataset.view === 'fp') === !!G.fp));
  document.querySelectorAll('[data-goggles]').forEach(x => x.classList.toggle('sel', (x.dataset.goggles === 'on') === !!G.goggles));
  document.querySelectorAll('[data-vrcam]').forEach(x => x.classList.toggle('sel', (x.dataset.vrcam === 'body') === !!G.vrBodyCam));
}
function syncDevice() {
  const m = deviceMode(); document.querySelectorAll('[data-dev]').forEach(x => x.classList.toggle('sel', x.dataset.dev === m));
  const h = $('devhint'); if (h) h.textContent = DEVHINT[m];
  if (G.Q && G.renderer) { basePR = calcPR(); G.renderer.setPixelRatio(basePR * resScale); }   // touch screens render at a lower pixel ratio
}

async function boot() {
  initTouch({ setPaused, onEnable: () => { if (!G.started && !qPicked) pickQuality('low'); }, onChange: syncDevice, toggleView: () => setFP(!G.fp) });
  // superhero, view and VR (start and pause menus)
  document.querySelectorAll('[data-hero]').forEach(b => { b.addEventListener('click', e => { e.stopPropagation(); setHero(b.dataset.hero); syncChoices(); }); for (const t of ['pointerdown', 'mousedown', 'touchstart']) b.addEventListener(t, e => e.stopPropagation()); });
  document.querySelectorAll('[data-view]').forEach(b => { b.addEventListener('click', e => { e.stopPropagation(); setFP(b.dataset.view === 'fp'); }); for (const t of ['pointerdown', 'mousedown', 'touchstart']) b.addEventListener(t, e => e.stopPropagation()); });
  document.querySelectorAll('[data-vrcam]').forEach(b => { b.addEventListener('click', e => { e.stopPropagation(); setVRCam(b.dataset.vrcam === 'body'); syncChoices(); }); for (const t of ['pointerdown', 'mousedown', 'touchstart']) b.addEventListener(t, e => e.stopPropagation()); });
  document.querySelectorAll('[data-goggles]').forEach(b => { b.addEventListener('click', e => { e.stopPropagation(); setGoggles(b.dataset.goggles === 'on'); syncChoices(); }); for (const t of ['pointerdown', 'mousedown', 'touchstart']) b.addEventListener(t, e => e.stopPropagation()); });
  for (const b of document.querySelectorAll('[data-vr]')) for (const t of ['pointerdown', 'mousedown', 'touchstart']) b.addEventListener(t, e => e.stopPropagation());
  G.onView = syncChoices; syncChoices();
  initVR({ start, setPaused, cycle, reload, resize: onResize });   // phones and tablets default to the low preset
  // which device (start and pause menus): Auto, Dator (mouse + keyboard, locked pointer – a phone in DeX) or Mobil (touch controls)
  document.querySelectorAll('[data-dev]').forEach(b => { b.addEventListener('click', e => { e.stopPropagation(); setDevice(b.dataset.dev); }); for (const t of ['pointerdown', 'mousedown', 'touchstart']) b.addEventListener(t, e => e.stopPropagation()); });
  syncDevice();
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { setLoad(0, 'Din webbläsare stöder inte WebGL – prova Chrome, Edge, Firefox eller Safari.'); return; }
  G.renderer = renderer; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.setSize(innerWidth, innerHeight, false);
  G.scene = new THREE.Scene(); G.scene.background = new THREE.Color(0x0b1016);
  G.camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.4, 14000);
  setLoad(0.05, 'Laddar modeller…');
  await loadAssets(p => setLoad(0.05 + p * 0.55, 'Laddar modeller…'));
  try { await loadPlaceAssets(); } catch (e) { console.warn('place assets', e); }
  setLoad(0.65, 'Formar ön…'); await nextFrame();
  const t0 = performance.now(); generateTerrain(); G.timing = { terrain: performance.now() - t0 };
  setLoad(0.9, 'Klart!'); await nextFrame();
  $('loading').style.display = 'none'; $('startbox').style.display = 'block';
  document.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { qPicked = true; pickQuality(b.dataset.q); });
  // which world: the island (default) or Gnesta-läge; the world is built at load, so changing it loads the game again
  document.querySelectorAll('[data-w]').forEach(b => { b.classList.toggle('sel', b.dataset.w === WORLD); b.onclick = () => setWorld(b.dataset.w); });
  $('wcredit').style.display = GN ? '' : 'none';
  $('pworldb').textContent = GN ? 'Byt till ön (startar om spelet)' : 'Byt till Gnesta-läge (startar om spelet)';
  $('pworldb').addEventListener('click', e => { e.stopPropagation(); setWorld(GN ? 'island' : 'gnesta'); });
  for (const t of ['pointerdown', 'mousedown', 'touchstart']) $('pworldb').addEventListener(t, e => e.stopPropagation());
  try { nameField($('startbox'), $('start'), 'Namn:'); } catch (e) { console.warn('name field', e); }   // your name (js/online.js)
  roomField($('startbox'), $('start'));   // a private room code (js/online.js, only on the site)
  try { initVersion(); } catch (e) { console.warn('version', e); }   // build number in the menus + "a new version is out" (js/version.js)
  try { initCreator({ lockPointer, touchReset }); } catch (e) { console.error('creator', e); }   // the character creator (js/creator.js): start menu, pause menu, K
  $('start').onclick = start;
  // Published inside the Spelhallen site (games3d/frizon/): link back to the hub and report the best police escape as the record.
  if (/\/games3d\/[^/]+\/(index\.html)?$/.test(location.pathname)) {
    $('hubback').style.display = ''; document.title = 'Frizon – Spelhallen';
    const sc = document.createElement('script'); sc.src = '../../shared.js';
    sc.onload = () => { const b = window.Spelhallen && Spelhallen.best('frizon'); if (b > 0) $('hubbest').textContent = 'Bästa flykt: ' + Spelhallen.fmt(b) + ' p ·'; };
    document.head.appendChild(sc);
    G.onEscape = (stars, secs) => { if (window.Spelhallen) { const r = Spelhallen.submit('frizon', stars * 1000 + Math.min(999, secs)); if (r.isNew) setTimeout(() => hud.msg('Nytt rekord: ' + Spelhallen.fmt(r.best) + ' p'), 2600); } };
  }
  if (new URLSearchParams(location.search).has('autostart')) start();
}

async function start() {
  if (G.started) return; G.started = true;
  $('startbox').style.display = 'none'; $('loading').style.display = 'block'; setLoad(0.3, 'Bygger världen…');
  initAudio(); if (touch.on) goFullscreen(); else lockPointer();
  await nextFrame(); await nextFrame();
  const Q = G.Q = QUALITY[quality], r = G.renderer, scene = G.scene;
  G.quality = quality;
  basePR = calcPR(); r.setPixelRatio(basePR);
  if (Q.shadow) { r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; }
  const t1 = performance.now(); buildEnv(scene);
  // image based lighting from a tiny gradient scene (gives the car paint and glass something to reflect)
  const pm = new THREE.PMREMGenerator(r), es = new THREE.Scene();
  es.add(new THREE.Mesh(new THREE.SphereGeometry(50, 16, 8), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }', fragmentShader: 'varying vec3 d; void main(){ float y = normalize(d).y; vec3 c = mix(vec3(0.95,0.93,0.88), vec3(0.3,0.55,0.95), smoothstep(0.0,0.7,y)); if (y < 0.0) c = mix(vec3(0.95,0.93,0.88), vec3(0.25,0.24,0.22), smoothstep(0.0,-0.25,y)); gl_FragColor = vec4(c,1.0); }' })));
  scene.environment = pm.fromScene(es, 0.03).texture; pm.dispose();
  buildTerrainMeshes(scene); buildCity(scene); try { buildPlaces(scene); } catch (e) { console.error('buildPlaces failed', e); }
  scatterVegetation(); try { cleanVegetation(); } catch (e) { console.error('cleanVegetation failed', e); }
  try { buildStations(scene); } catch (e) { console.error('buildStations failed', e); }
  try { buildFireStations(scene); } catch (e) { console.error('buildFireStations failed', e); }   // the fire station (js/brandstation.js)
  const props = {}; for (const n of PROPS) props[n] = T[n];
  buildVegetation(scene, props); buildMapCanvas(); initFx(scene);
  G.timing.world = performance.now() - t1; setLoad(0.8, 'Parkerar bilar…'); await nextFrame();
  // some of the parked cars are Fjällracet cars (js/racecars.js): picked from the spot, so every player sees the same car there; more off-roaders out of town
  for (const s of spawns) s.type = rcMix(s.type, rcHash(s.x, s.z), !(GN ? gnTown(s.x, s.z) : inRect(s.x, s.z, CITY, 40)));
  const t2 = performance.now(); for (const s of spawns) spawnParked(s); G.timing.cars = performance.now() - t2;
  G.player = new Player(); G.hud = hud;
  initWeapons(); initPolice(); hud.init(); initWheel(); initEconomy({ lockPointer, touchReset, setPaused });
  try { initInteriors(); } catch (e) { console.error('initInteriors failed', e); }
  if (GN) try { initTrains(scene); } catch (e) { console.error('initTrains failed', e); }   // the commuter trains (js/train.js), Gnesta-läge only
  try { initBrandbil(scene); } catch (e) { console.error('initBrandbil failed', e); }   // the fire engine, its water cannon and the call-outs (js/brandbil.js)
  warmDestruct();   // (js/destruct.js: idle-time prep for breakable buildings)
  give('pistol', true); loadLoadout(); equip();
  try { initHero(scene); } catch (e) { console.error('hero', e); }   // superheroes (js/hero.js)
  G.onLeaveVehicle = () => equip();
  headlight = new THREE.SpotLight(0xfff0d0, 0, 90, 0.5, 0.6, 1.2); scene.add(headlight); scene.add(headlight.target);
  G.camYaw = Math.PI; scene.background = null;
  $('menu').style.display = 'none'; G.paused = false;
  hud.msg(GN ? 'Välkommen till Gnesta' : 'Välkommen till FRIZON'); if (!TEST) setTimeout(() => { if (!G.keys.used) hud.toggleHelp(); }, 600);
  try { initOnline(); } catch (e) { console.warn('online', e); }   // automatic drop-in multiplayer, only on the Spelhallen site (js/online.js)
  try { initAdmin({ lockPointer, touchReset }); } catch (e) { console.error('admin', e); }   // (js/admin.js: only for one name, behind a password)
  try { initCarStyle({ lockPointer, touchReset }); } catch (e) { console.error('carstyle', e); }   // the car customizer (js/carstyle.js): L, LACK, the pause menu
  last = performance.now(); G.renderer.setAnimationLoop(frame);   // (setAnimationLoop: the same loop drives a VR headset)
}
let basePR = 1, placesBroken = false;

function frame(t) {
  let dt = Math.min(0.05, (t - last) / 1000); last = t;
  if (G.paused || dt <= 0) return;
  step(dt * (G.timeScale || 1));
}
function step(dt) {
  G.now += dt; G.dt = dt; vrInput();   // (VR controllers -> keys, js/vr.js)
  const p = G.player;
  p.update(dt);
  updateVehicles(dt);
  if (p.vehicle) { p.pos.copy(p.vehicle.pos); p.vel.copy(p.vehicle.vel); }
  if (G.mp) G.mp.step(dt);
  updateTraffic(dt); updatePeds(dt); updatePolice(dt); updateWeapons(dt); updateEconomy(dt); updateInteriors(dt);
  if (CityMod.updateCity) CityMod.updateCity(dt);
  updateCarStyle(dt); updateProps(dt); updateDebris(dt); updateDestruct(dt); if (!placesBroken) try { updatePlaces(dt); } catch (e) { placesBroken = true; console.error('updatePlaces failed', e); }
  updateFireStations(dt); updateBrandbil(dt);   // (js/brandbil.js)
  if (GN) updateTrains(dt);
  if (G.vr) vrCamera(dt); else updateCamera(dt); if (G.heroFrame) try { G.heroFrame(dt); } catch (e) { console.error('hero', e); } updateEnv(dt, p.pos); updateFx(dt); updateLightPools(G.scene, G.camera.position, p.vehicle);   // (after everything that switches lamps: js/vehicles.js, js/online.js)
  vegT -= dt; if (vegT <= 0) { vegT = 0.4; updateVegetation(G.camera.position, G.Q.veg + Math.max(0, p.pos.y - 40) * 3); }
  G.scene.environmentIntensity = lerp(0.5, 0.08, G.night) * (G.envK || 1); vehGlow.value = lerp(0.5, 0, G.night); vehGlowLit.value = lerp(0.5, 5, carLights.k);
  // headlights for the vehicle you drive
  const v = p.vehicle;
  if (v && v.kind !== 'plane' && v.kind !== 'heli' && G.night > 0.05) {
    const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw); headlight.intensity = 380 * G.night;
    headlight.position.set(v.pos.x + sy * 1.5, v.pos.y + 1.1, v.pos.z + cy * 1.5); headlight.target.position.set(v.pos.x + sy * 30, v.pos.y - 1, v.pos.z + cy * 30);
  } else headlight.intensity = 0;
  hud.update(dt);
  if (touch.on && !G.vr) touchUpdate();
  const air = v && (v.kind === 'heli' || v.kind === 'plane');
  updateAudio({ engine: v && !air && v.kind !== 'cycle' ? clamp(Math.abs(v.fwdSpeed) / v.spec.max * 0.85 + Math.abs(v.input.t) * 0.15, 0, 1) : -1, bike: v && v.kind !== 'car', boat: v && v.kind === 'boat', siren: sirenNear,
    rotor: air ? (v.kind === 'heli' ? v.rotor : 0.3 + v.throttle * 0.7) : 0, prop: v && v.kind === 'plane', wind: v ? clamp(v.speed / 70, 0, 1) * 0.5 : 0 });
  updateAmbience(dt, { city: (GN ? gnTown(p.pos.x, p.pos.z) : inRect(p.pos.x, p.pos.z, CITY, 40)) && p.pos.y < 60 ? 1 : 0, night: G.night, rain: G.weather ? G.weather.rain : 0 });
  G.renderer.render(G.scene, G.vr && G.vrCam ? G.vrCam : G.camera);   // (VR: the headset camera on its rig, js/vr.js)
  // adaptive resolution keeps the frame rate healthy on weaker machines
  fpsT += dt; fpsN++;
  if (fpsT >= 2) {
    const fps = fpsN / fpsT; fpsT = 0; fpsN = 0; G.fps = fps;
    if (G.vr) { /* the headset sets the resolution */ }
    else if (quality === 'ultra') { /* full resolution was asked for: never scale it down */ }
    else if (fps < 40 && resScale > 0.55) { resScale = Math.max(0.55, resScale - 0.1); upT = 0; G.renderer.setPixelRatio(basePR * resScale); }
    else if (fps > 57 && resScale < 1) { upT++; if (upT >= 4) { upT = 0; resScale = Math.min(1, resScale + 0.05); G.renderer.setPixelRatio(basePR * resScale); } }
  }
}

// ---------- input ----------
function lockPointer() { try { const pr = canvas.requestPointerLock(); if (pr && pr.catch) pr.catch(() => {}); } catch (e) { /* runs without lock: hold a mouse button to look */ } }
const TEST = new URLSearchParams(location.search).has('test');
function setPaused(on) { if ((on && G.vr) || (TEST && on) || G.shopOpen || G.adminOpen || G.ccOpen || G.csOpen) return; if (!G.started || $('menu').style.display !== 'none') return; G.paused = on; $('pause').style.display = on ? 'flex' : 'none'; suspendAudio(on); if (on) { pausedAt = performance.now(); if (G.onPause) G.onPause(); touchReset(); G.keys = {}; G.mouse.left = G.mouse.right = false; } else last = performance.now(); }
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  if (locked) { everLocked = true; setPaused(false); } else if (everLocked && !touch.on && !G.shopOpen && !G.adminOpen && !G.ccOpen && !G.csOpen) setPaused(true);
});
$('pause').addEventListener('click', () => { if (touch.on) { if (performance.now() - pausedAt > 400) setPaused(false); return; } lockPointer(); setTimeout(() => { if (!locked) setPaused(false); }, 300); });
canvas.addEventListener('click', () => { if (G.started && !touch.on && !locked && !G.paused) lockPointer(); });
addEventListener('keydown', e => {
  if (!G.started) return;
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;   // typing in a text field (name, admin password): no game keys
  if (G.ccKey && G.ccKey(e)) return;   // the character creator (js/creator.js) has the keyboard while open (it opens from the start / pause menu)
  if (G.csKey && G.csKey(e)) return;   // the car customizer (js/carstyle.js) has the keyboard while open; L opens it while driving
  if (G.adminKey && G.adminKey(e)) return;   // the admin panel (js/admin.js) has the keyboard while open; K opens it
  if (G.shopOpen) { e.preventDefault(); if (!e.repeat && (e.code === 'Escape' || e.code === 'KeyE')) G.closeShop(); return; }   // the shop menu (js/economy.js) has the keyboard
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) || (e.code.startsWith('Key') && !e.metaKey && !e.ctrlKey)) e.preventDefault();
  if (e.code === 'Escape' && !locked) { setPaused(!G.paused); return; }
  if (G.paused || e.repeat) return;
  G.keys[e.code] = true; G.keys.used = true;
  if (hud.helpOpen() && e.code !== 'KeyH') hud.toggleHelp();
  if (e.code === 'Tab') { openWheel(); return; }
  if (e.code.startsWith('Digit')) { const k = ORDER[+e.code.slice(5) - 1]; if (k) select(k); }
  else if (e.code === 'KeyR') reload();
  else if (e.code === 'KeyM') hud.toggleMap();
  else if (hud.mapOpen() && (e.key === '+' || e.key === '-' || e.code === 'NumpadAdd' || e.code === 'NumpadSubtract')) hud.zoomMap(e.key === '+' || e.code === 'NumpadAdd' ? 1 : -1);
  else if (e.code === 'KeyH') hud.toggleHelp();
  else if (e.code === 'KeyN') { setMuted(!isMuted()); hud.msg(isMuted() ? 'Ljud av' : 'Ljud på'); }
  else if (e.code === 'KeyV') setFP(!G.fp);
  else if (e.code === 'KeyT') { G.time = (G.time + 3) % 24; hud.msg('Tiden går…'); }
});
addEventListener('keyup', e => { G.keys[e.code] = false; if (e.code === 'Tab') closeWheel(true); });
addEventListener('blur', () => { closeWheel(false); touchReset(); G.keys = {}; G.mouse.left = G.mouse.right = false; });
addEventListener('mousemove', e => { if (G.paused) return; if (G.wheelOpen) { wheelMove(e.movementX || 0, e.movementY || 0); return; } if (locked || e.buttons) { G.mouse.dx += e.movementX || 0; G.mouse.dy += e.movementY || 0; } });
addEventListener('mousedown', e => { if (G.started && hud.helpOpen()) { hud.toggleHelp(); return; } if (G.paused || !G.started || e.target !== canvas) return; if (e.button === 0) G.mouse.left = true; if (e.button === 2) G.mouse.right = true; });
addEventListener('mouseup', e => { if (e.button === 0) G.mouse.left = false; if (e.button === 2) G.mouse.right = false; });
addEventListener('contextmenu', e => e.preventDefault());
let mapWheel = 0, mapWheelT = 0;   // with the big map open the scroll wheel zooms it (a trackpad sends a stream of small steps: one zoom step per 80 units, at most every 0.12 s)
addEventListener('wheel', e => { if (G.paused || !G.started) return; if (!hud.mapOpen()) { cycle(e.deltaY > 0 ? 1 : -1); return; } mapWheel += e.deltaY; const t = performance.now(); if (Math.abs(mapWheel) >= 80 && t - mapWheelT > 120) { hud.zoomMap(mapWheel < 0 ? 1 : -1); mapWheel = 0; mapWheelT = t; } }, { passive: true });
addEventListener('resize', onResize);
function onResize() {
  if (!G.renderer || G.vr) return; G.renderer.setSize(innerWidth, innerHeight, false); G.camera.aspect = innerWidth / innerHeight; G.camera.updateProjectionMatrix();
  if (touch.on && G.Q) { basePR = calcPR(); G.renderer.setPixelRatio(basePR * resScale); if (innerHeight > innerWidth) setPaused(true); }   // turned to portrait: the "Vrid telefonen" overlay covers the game
}
// pause menu extras for touch (no N / T keys there)
$('pmute').addEventListener('click', e => { e.stopPropagation(); setMuted(!isMuted()); $('pmute').textContent = isMuted() ? 'Ljud på' : 'Ljud av'; });
$('ptime').addEventListener('click', e => { e.stopPropagation(); G.time = (G.time + 3) % 24; hud.msg('Tiden går…'); });
document.addEventListener('visibilitychange', () => { if (document.hidden && G.started && !G.paused && !G.vr) setPaused(true); });

G.step = step; window.G = G;   // handy for debugging in the console
boot();
