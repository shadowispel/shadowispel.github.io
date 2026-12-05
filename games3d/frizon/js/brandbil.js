// Brandbilen: a drivable fire engine with a water cannon on the roof, fires that can be put out and call-outs from the fire station
// (js/brandstation.js). Everything lives here; the rest of the game only knows that SPECS.brandbil exists (js/vehicles.js) and that
// mergeVehicle is exported (js/assets.js). js/main.js calls initBrandbil() once the vehicles and the player exist and updateBrandbil()
// every frame.
//  - The model is built at start in the layout of a car .glb (body, door_l, door_r, wheel_fl/fr/rl/rr, named materials) and merged like
//    every other vehicle, so damage, lamps and the car customizer just work. The cannon (yaw) and its barrel (pitch) are their own nodes.
//  - The engine replaces the fire van parked in the left bay. A long vehicle in a world of circles: extra collision probes at both ends.
//  - Water cannon: hold the right mouse button (the left one is the drive-by gun) or VATTEN on touch screens. The stream goes where the
//    camera looks (55 m at most, in an arc around the truck), knocks people over, shoves cars, topples light street furniture and cools
//    fires. It never hurts anyone by itself and never calls the police.
//  - Call-outs: drive the engine through the glowing ring in front of the shut gate; a fire starts at one of the hand-picked sites below.
//  - Both worlds: the island's station in Villastaden, Gnesta's at the real fire station (js/brandstation.js); each has its own sites.
import { THREE, clamp, angDiff } from './util.js';
import { G } from './state.js';
import { groundY } from './terrain.js';
import { T, info, mergeVehicle } from './assets.js';
import { Vehicle, removeVehicle } from './vehicles.js';
import { rayStatic, rayOBox, collidersNear, addCircle, addBox } from './collide.js';
import { breakProp, propMass } from './props.js';
import { camDir } from './player.js';
import { addMoney } from './economy.js';
import * as fx from './fx.js';
import { sfx } from './audio.js';
import { GN } from './gnesta_map.js';

const TYPE = 'brandbil', MODEL = 'firetruck';
const RANGE = 55, V0 = 24.5, GRAV = 9.8, YAWMAX = 2.4, PIV = [0, 3.18, 1.5];   // cannon reach (m), muzzle speed, the arc it can turn (rad either side of ahead), pivot in the model
// The call-out sites: checked in the running game (dry land, flat, next to a road, nothing built within 7 m). k: gras / bil / cont
const ISLAND_SITES = [
  { n: 'Gräsbrand i Villastaden', k: 'gras', x: -1238, z: 735 },
  { n: 'Bilbrand i Villastaden', k: 'bil', x: -1064, z: 497 },
  { n: 'Containerbrand i Villastaden', k: 'cont', x: -1262, z: 247 },
  { n: 'Gräsbrand vid Skogsbrynet', k: 'gras', x: -1677, z: 404 },
  { n: 'Bilbrand vid Grusvägen', k: 'bil', x: -1046, z: 959 },
  { n: 'Containerbrand i Hamnen', k: 'cont', x: -1572, z: 1736 },
  { n: 'Bilbrand söder om Staden', k: 'bil', x: -13, z: 930 },
  { n: 'Gräsbrand vid Gården', k: 'gras', x: 129, z: -197 },
  { n: 'Gräsbrand vid Sjön', k: 'gras', x: 465, z: 1284 },
  { n: 'Bilbrand vid Racerbanan', k: 'bil', x: 479, z: -312 },
  { n: 'Containerbrand i Strandbyn', k: 'cont', x: -64, z: 1986 },
];
// Gnesta: named after the places in the map data they lie beside, 330 m to 2.5 km from the station (checked the same way)
const GN_SITES = [
  { n: 'Containerbrand vid Granngården', k: 'cont', x: -3603, z: -1154 },
  { n: 'Gräsbrand vid Frösunda strandbar', k: 'gras', x: -3334, z: -1306 },
  { n: 'Gräsbrand vid Strandhagen', k: 'gras', x: -3453, z: -1417 },
  { n: 'Gräsbrand vid gamla vattentornet', k: 'gras', x: -2769, z: -663 },
  { n: 'Bilbrand vid Frejahallen', k: 'bil', x: -2829, z: -487 },
  { n: 'Gräsbrand vid förskolan Kristallen', k: 'gras', x: -4104, z: -966 },
  { n: 'Containerbrand vid Fjärrvärmeverket', k: 'cont', x: -4214, z: -1797 },
  { n: 'Bilbrand vid tennishallen', k: 'bil', x: -4164, z: -1858 },
  { n: 'Gräsbrand i Frustuna', k: 'gras', x: -3516, z: -2133 },
  { n: 'Bilbrand vid Stopp Köpcentrum', k: 'bil', x: -2206, z: -93 },
  { n: 'Containerbrand vid ishallen', k: 'cont', x: -2487, z: 430 },
  { n: 'Gräsbrand vid Lötbodal', k: 'gras', x: -3078, z: 1513 },
];
const SITES = GN ? GN_SITES : ISLAND_SITES;
export const BB_SITES = SITES;   // (read by the test probes)

// ---------------- the model ----------------
const named = (name, color, o = {}) => { const m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, ...o }); m.name = name; return m; };
const BOX = (x0, x1, y0, y1, z0, z1) => new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
function buildModel() {
  const M = { paint: named('paint', 0xaa3333, { roughness: 0.32, metalness: 0.55 }), glass: named('glass', 0x1a2630), trim: named('trim', 0x141518), chrome: named('chrome', 0xd8dce2, { roughness: 0.25, metalness: 0.9 }),
    alu: named('alu', 0xaeb3ba, { roughness: 0.35, metalness: 0.7 }), head: named('headlight', 0xf2f4fa, { roughness: 0.2 }), tail: named('taillight', 0x7a0a08, { roughness: 0.25 }),
    white: named('white', 0xf2f2ee, { roughness: 0.4 }), yellow: named('yellow', 0xf2c018, { roughness: 0.4 }), inside: named('interior', 0x3b3733, { roughness: 0.85, metalness: 0 }),
    tire: named('tire', 0x1a1a1c, { roughness: 0.9, metalness: 0 }), rim: named('rim', 0xd8dce2, { roughness: 0.25, metalness: 0.9 }) };
  const root = new THREE.Group(); root.name = MODEL;
  const node = name => { const g = new THREE.Group(); g.name = name; root.add(g); return g; };
  const put = (g, geo, m) => { const me = new THREE.Mesh(geo, m); me.name = m.name; g.add(me); return me; };
  const body = node('body'), b = (m, ...a) => put(body, BOX(...a), m);
  const W = 1.25, TOP = 2.95, ZB = -3.75, ZC = 1.75, ZF = 3.75;   // half width, roof, rear, cab back, front
  // chassis, lower skirts between the wheels (the wheels sit in arches below y 1.15), bumpers
  b(M.trim, -0.75, 0.75, 0.5, 1.15, ZB + 0.1, ZF - 0.05);
  for (const [z0, z1] of [[-1.45, ZC], [ZB, -2.85], [3.15, ZF]]) b(M.paint, -W, W, 0.62, 1.15, z0, z1);
  b(M.chrome, -W, W, 0.5, 0.82, ZF, ZF + 0.18); b(M.trim, -W + 0.05, W - 0.05, 0.45, 0.7, ZB - 0.22, ZB);
  for (const s of [1, -1]) b(M.trim, s * 0.8, s * 1.27, 1.12, 1.2, 1.75, 3.15), b(M.trim, s * 0.8, s * 1.27, 1.12, 1.2, -2.85, -1.45);   // mudguard lips
  // the cab: solid lower half, glass house on top (windscreen, doors with windows), roof with a sun visor
  b(M.paint, -1.2, 1.2, 1.15, 2.0, ZC, ZF);
  b(M.paint, -W, W, 2.85, TOP, ZC, 3.62); b(M.paint, -W, W, 2.0, 2.85, ZC, ZC + 0.1);
  for (const s of [1, -1]) { b(M.paint, s * 1.12, s * W, 2.0, 2.85, 3.45, 3.6); b(M.paint, s * 1.12, s * W, 2.0, 2.85, ZC, 2.0); b(M.paint, s * 1.2, s * 1.27, 1.15, 2.0, 3.35, ZF); }
  b(M.glass, -1.12, 1.12, 2.02, 2.84, 3.49, 3.53);
  b(M.trim, -0.7, 0.7, 1.22, 1.85, ZF, ZF + 0.02);                                   // grille
  for (let y = 1.3; y < 1.82; y += 0.1) b(M.chrome, -0.66, 0.66, y, y + 0.025, ZF + 0.02, ZF + 0.035);
  for (const s of [1, -1]) { b(M.head, s * 0.78, s * 1.12, 1.25, 1.45, ZF, ZF + 0.03); b(M.yellow, s * 0.82, s * 1.1, 1.52, 1.6, ZF, ZF + 0.03); }
  b(M.white, -1.2, 1.2, 1.88, 1.96, ZF, ZF + 0.02);                                  // a white band across the face
  // inside the cab (seen through the glass): dashboard, seat backs, headliner, steering wheel
  b(M.inside, -1.12, 1.12, 2.0, 2.2, 3.15, 3.48); b(M.inside, -1.12, 1.12, 2.8, 2.85, ZC + 0.1, 3.45);
  for (const x of [0.55, -0.55]) b(M.inside, x - 0.3, x + 0.3, 2.0, 2.65, ZC + 0.12, ZC + 0.3);
  put(body, new THREE.TorusGeometry(0.2, 0.025, 5, 14).rotateX(0.5).translate(0.55, 2.32, 3.0), M.trim);
  // the box body: red, a white and a yellow stripe, three aluminium roller shutters a side, rear shutter, ladder up the back
  b(M.paint, -W, W, 1.15, TOP, ZB, ZC - 0.05);
  for (const s of [1, -1]) {
    b(M.white, s * W, s * (W + 0.015), 1.2, 1.3, ZB + 0.02, ZC - 0.05); b(M.yellow, s * W, s * (W + 0.015), 1.3, 1.4, ZB + 0.02, ZC - 0.05);
    for (const [z0, z1] of [[-3.55, -2.05], [-1.95, -0.25], [-0.15, 1.55]]) {
      b(M.alu, s * W, s * (W + 0.02), 1.48, 2.8, z0, z1);
      for (let y = 1.56; y < 2.78; y += 0.13) b(M.trim, s * (W + 0.02), s * (W + 0.028), y, y + 0.02, z0 + 0.02, z1 - 0.02);
      b(M.chrome, s * (W + 0.02), s * (W + 0.04), 1.5, 1.56, (z0 + z1) / 2 - 0.15, (z0 + z1) / 2 + 0.15);   // handle
    }
  }
  b(M.alu, -0.95, 0.95, 1.45, 2.8, ZB - 0.02, ZB); for (let y = 1.53; y < 2.78; y += 0.13) b(M.trim, -0.93, 0.93, y, y + 0.02, ZB - 0.028, ZB - 0.02);
  for (const s of [1, -1]) { b(M.tail, s * 0.98, s * 1.2, 1.2, 1.5, ZB - 0.03, ZB); b(M.yellow, s * 0.98, s * 1.2, 1.55, 1.65, ZB - 0.03, ZB); }
  b(M.white, -W, W, 1.2, 1.3, ZB - 0.02, ZB - 0.005); b(M.yellow, -W, W, 1.3, 1.4, ZB - 0.02, ZB - 0.005);
  for (const x of [-1.15, -1.0]) b(M.chrome, x - 0.02, x + 0.02, 1.0, TOP + 0.05, ZB - 0.12, ZB - 0.08);
  for (let y = 1.2; y < TOP; y += 0.3) b(M.chrome, -1.15, -1.0, y, y + 0.03, ZB - 0.11, ZB - 0.09);
  // the roof: a ladder on rests, the cannon's platform
  for (const z of [-3.4, -1.0, 1.0]) b(M.trim, -0.6, 0.6, TOP, TOP + 0.05, z - 0.08, z + 0.08);
  for (const s of [1, -1]) b(M.chrome, s * 0.42, s * 0.5, TOP + 0.05, TOP + 0.13, -3.6, 1.15);
  for (let z = -3.45; z < 1.1; z += 0.32) b(M.chrome, -0.42, 0.42, TOP + 0.07, TOP + 0.11, z, z + 0.04);
  b(M.trim, -0.45, 0.45, TOP, TOP + 0.04, 1.2, 1.75);
  // the cannon: the turret turns (yaw), the barrel tilts (pitch); both pivot about PIV
  const cn = node('cannon'); cn.position.set(PIV[0], TOP, PIV[2]);
  put(cn, new THREE.CylinderGeometry(0.2, 0.24, 0.12, 14).translate(0, 0.06, 0), M.trim); put(cn, new THREE.CylinderGeometry(0.07, 0.09, 0.14, 10).translate(0, 0.16, 0), M.chrome);
  put(cn, BOX(-0.13, -0.09, 0.08, 0.3, -0.05, 0.05), M.paint); put(cn, BOX(0.09, 0.13, 0.08, 0.3, -0.05, 0.05), M.paint);
  const br = node('cannon_barrel'); br.position.set(PIV[0], PIV[1], PIV[2]);
  put(br, new THREE.SphereGeometry(0.1, 12, 8), M.chrome); put(br, new THREE.CylinderGeometry(0.055, 0.07, 0.8, 12).rotateX(Math.PI / 2).translate(0, 0, 0.42), M.chrome);
  put(br, new THREE.CylinderGeometry(0.045, 0.06, 0.16, 12).rotateX(Math.PI / 2).translate(0, 0, 0.88), M.trim);
  // doors: hinged at the front edge, lower panel with the stripes, window above
  for (const [name, s] of [['door_l', 1], ['door_r', -1]]) {
    const d = node(name); d.position.set(s * W, 2.0, 3.35);
    put(d, BOX(s * -0.07, s * 0.02, -0.8, 0, -1.35, 0), M.paint); put(d, BOX(s * 0.02, s * 0.035, -0.78, -0.7, -1.33, -0.02), M.white); put(d, BOX(s * 0.02, s * 0.035, -0.7, -0.62, -1.33, -0.02), M.yellow);
    put(d, BOX(s * -0.07, s * 0.02, 0.8, 0.85, -1.35, 0), M.paint); put(d, BOX(s * -0.07, s * 0.02, 0, 0.85, -1.35, -1.28), M.paint);
    put(d, BOX(s * -0.05, s * -0.02, 0, 0.8, -1.28, 0), M.glass); put(d, BOX(s * -0.07, s * 0.02, -0.5, -0.45, -0.5, -0.3), M.chrome);
  }
  // wheels: front axle under the cab, rear axle under the box
  const R = 0.52;
  for (const [name, s, z] of [['wheel_fl', 1, 2.45], ['wheel_fr', -1, 2.45], ['wheel_rl', 1, -2.15], ['wheel_rr', -1, -2.15]]) {
    const w = new THREE.Group(); w.name = name; w.position.set(s * 1.0, R, z); root.add(w);
    put(w, new THREE.CylinderGeometry(R, R, 0.4, 18).rotateZ(Math.PI / 2), M.tire); put(w, new THREE.CylinderGeometry(0.3, 0.3, 0.42, 12).rotateZ(Math.PI / 2), M.rim);
    put(w, new THREE.CylinderGeometry(0.1, 0.1, 0.44, 8).rotateZ(Math.PI / 2), M.chrome);
  }
  return root;
}
// T / info entry for the model, the way js/assets.js makes one for a .glb (merged into a few meshes, size, wheel radius)
function registerModel() {
  if (T[MODEL]) return;
  const t = buildModel(); t.updateMatrixWorld(true); t.traverse(o => { if (o.isMesh) o.castShadow = true; });
  mergeVehicle(t, MODEL); T[MODEL] = t;
  const box = new THREE.Box3().setFromObject(t), inf = info[MODEL] = {};
  inf.size = box.getSize(new THREE.Vector3()); inf.min = box.min.clone(); inf.max = box.max.clone();
  box.setFromObject(t.getObjectByName('wheel_fl')); inf.wheelR = (box.max.y - box.min.y) / 2;
}

// ---------------- state ----------------
let on = false, S = null, placed = false, placeWait = 0, scanT = 0, homeT = 0, lastV = null, spraying = false, hissT = 0, sirenOn = false, lastSite = -1;
const trucks = [];
let beaconOff, beaconA, beaconB, beaconGeo, ring = null, ringC = null, armed = true, mission = null, fire = null, oldFire = null, oldT = 0, hudEl = null, btnEl = null, btnHeld = false, lights = [];
const t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), nz = new THREE.Vector3(), impact = new THREE.Vector3(), sdir = new THREE.Vector3();
const poly = []; for (let i = 0; i < 80; i++) poly.push(new THREE.Vector3());
let polyN = 0, tHit = 0, hitVeh = null, streamOK = false;
const isTruck = v => v && v.type === TYPE;

export function initBrandbil(scene) {
  try { registerModel(); } catch (e) { console.error('brandbil: model', e); return; }
  if (!G.fireStations || !G.fireStations.length) return;
  S = G.fireStations[0]; on = true;
  beaconGeo = new THREE.BoxGeometry(0.34, 0.13, 0.2);
  const bm = k => new THREE.MeshStandardMaterial({ color: 0x1030a0, emissive: 0x2050ff, emissiveIntensity: k, roughness: 0.3 });
  beaconOff = bm(0.15); beaconA = bm(0.15); beaconB = bm(0.15);
  buildRing(scene); initWater(scene);
  for (let i = 0; i < 2; i++) { const l = new THREE.PointLight(0xff7a30, 0, 22, 1.4); scene.add(l); lights.push(l); }   // fire glow (a fixed pair: no shader rebuilds)
  hudEl = document.createElement('div'); hudEl.id = 'bbhud';
  hudEl.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);background:rgba(10,12,16,.62);color:#fff;font:700 17px system-ui,sans-serif;padding:7px 16px;border-radius:9px;text-align:center;display:none;z-index:6;pointer-events:none;line-height:1.35;white-space:nowrap';
  document.body.appendChild(hudEl);
  btnEl = document.createElement('div'); btnEl.textContent = 'VATTEN';
  btnEl.style.cssText = 'position:fixed;right:calc(var(--u,60px)*5.1);bottom:calc(var(--u,60px)*1.4);width:calc(var(--u,60px)*1.3);height:calc(var(--u,60px)*1.3);border-radius:50%;background:rgba(30,110,210,.6);border:2px solid rgba(255,255,255,.7);color:#fff;font:800 calc(var(--u,60px)*.22) system-ui,sans-serif;display:none;align-items:center;justify-content:center;z-index:30;user-select:none;-webkit-user-select:none;touch-action:none';
  const press = on => e => { e.preventDefault(); e.stopPropagation(); btnHeld = on; btnEl.style.background = on ? 'rgba(60,150,255,.85)' : 'rgba(30,110,210,.6)'; };
  btnEl.addEventListener('pointerdown', press(true)); btnEl.addEventListener('pointerup', press(false)); btnEl.addEventListener('pointercancel', press(false)); btnEl.addEventListener('pointerleave', press(false));
  btnEl.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  document.body.appendChild(btnEl);
  const prev = G.trainBlips; G.trainBlips = (ctx, tf, k, range) => { if (prev) prev(ctx, tf, k, range); blips(ctx, tf, k, range); };   // (js/hud.js draws this hook on the minimap and the big map)
}

// ---------------- per frame ----------------
export function updateBrandbil(dt) {
  if (!on) return;
  const p = G.player; if (!p) return;
  if (!placed) placeTruck();
  scanT -= dt; if (scanT <= 0) { scanT = 0.5; scanTrucks(); }
  const v = isTruck(p.vehicle) && !p.vehicle.destroyed ? p.vehicle : null;
  if (v !== lastV) { lastV = v; if (v) G.hud.msg(G.touch ? 'Brandbil: håll VATTEN för att spruta' : 'Brandbil: håll höger musknapp för att spruta'); }
  for (const t of trucks) truckFrame(t, dt, t === v);
  spraying = !!v && (G.mouse.right || btnHeld) && !p.dead && !G.wheelOpen;
  streamOK = false;
  if (v) { const a = aimAngles(v); turnCannon(v, a[0], a[1], dt); if (spraying) { traceStream(v); applyStream(v, dt); emitWater(v, dt); hissT -= dt; if (hissT <= 0) { hissT = 0.13; sfx.swish(); } } }
  updateWater(dt);
  updateMission(dt, v);
  updateRing(dt, v);
  if (fire) updateFire(fire, dt);
  if (oldFire) { updateFire(oldFire, dt); if (G.now > oldT) { clearFire(oldFire); oldFire = null; } }
  updateLights();
  const showBtn = !!v && G.touch; if (btnEl.style.display !== (showBtn ? 'flex' : 'none')) { btnEl.style.display = showBtn ? 'flex' : 'none'; if (!showBtn) btnHeld = false; }
  const sir = !!v && !!mission; if (sir) G.mpSirenNear = true; else if (sirenOn) G.mpSirenNear = false; sirenOn = sir;   // the police siren sound (js/police.js), offline only
  homeT -= dt; if (homeT <= 0) { homeT = 2; sendHome(); }
}

// the engine takes the place of the fire van in the left bay (js/brandstation.js parks two vans there on its first frame)
function placeTruck() {
  const [x, z] = S.W(-7.1, 7.5); let best = null, bd = 3;
  for (const v of G.vehicles) if (v.fire && v.type === 'van') { const d = Math.hypot(v.pos.x - x, v.pos.z - z); if (d < bd) { bd = d; best = v; } }
  if (!best && ++placeWait < 90) return;   // (the vans come on the station's first frame; without them the bay is simply empty)
  placed = true;
  if (best) { best.home = null; removeVehicle(best); }
  const t = new Vehicle(TYPE, x, z, S.yaw); t.home = { type: TYPE, x, z, yaw: S.yaw }; G.vehicles.push(t); scanTrucks();
}
// an engine left far away comes back to its bay once nobody is near either place
function sendHome() {
  const p = G.player, h = S && S.W(-7.1, 7.5); if (!h) return;
  for (const t of trucks) {
    if (t.driver || t.destroyed || !t.home || Math.hypot(t.pos.x - h[0], t.pos.z - h[1]) < 25) continue;
    if (Math.hypot(t.pos.x - p.pos.x, t.pos.z - p.pos.z) < 350 || Math.hypot(h[0] - p.pos.x, h[1] - p.pos.z) < 350) continue;
    if (G.vehicles.some(o => o !== t && Math.hypot(o.pos.x - h[0], o.pos.z - h[1]) < 3)) continue;
    t.pos.set(h[0], groundY(h[0], h[1]), h[1]); t.vel.set(0, 0, 0); t.yaw = S.yaw; t.up.set(0, 1, 0); t.asleep = true; t.place();
  }
}
// every engine in the world (ours, an admin's, one that came back from the respawn queue) gets its blue lights
function scanTrucks() {
  for (let i = trucks.length - 1; i >= 0; i--) if (!G.vehicles.includes(trucks[i])) trucks.splice(i, 1);
  for (const v of G.vehicles) if (isTruck(v) && !trucks.includes(v)) {
    v.bb = { lamps: [], cannon: v.chassis.getObjectByName('cannon'), barrel: v.chassis.getObjectByName('cannon_barrel'), yaw: 0, pitch: 0.1 };
    if (v.bb.barrel) v.bb.barrel.rotation.order = 'YXZ';
    for (const [x, y, z, k] of [[0.9, 3.02, 3.4, 0], [-0.9, 3.02, 3.4, 1], [1.05, 3.02, -3.6, 1], [-1.05, 3.02, -3.6, 0], [0.45, 1.68, 3.78, 1], [-0.45, 1.68, 3.78, 0]]) {
      const m = new THREE.Mesh(beaconGeo, beaconOff); m.position.set(x, y, z); if (z > 3.7) m.scale.set(0.6, 0.6, 0.3); m.userData.k = k; v.chassis.add(m); v.bb.lamps.push(m);
    }
    trucks.push(v);
  }
}
const L1 = new THREE.Vector3();
function truckFrame(v, dt, mine) {
  const b = v.bb; if (!b || v.destroyed) return;
  const lit = !!v.driver;
  for (const m of b.lamps) m.material = !lit ? beaconOff : m.userData.k ? beaconB : beaconA;
  if (!mine) { b.yaw += clamp(-b.yaw, -dt, dt); b.pitch += clamp(0.1 - b.pitch, -dt, dt); poseCannon(v); }
  if (v.speed > 0.2 || v.driver) { ends(v); if (v.driver) { const L = v.len * 0.42; v.hitStatic(L, 1.15, dt); v.hitStatic(-L, 1.15, dt); } }
  if (lit) { const ph = (G.now * 2.6) % 1; beaconA.emissiveIntensity = ph < 0.5 ? 9 : 0.2; beaconB.emissiveIntensity = ph < 0.5 ? 0.2 : 9; }
}
function poseCannon(v) { const b = v.bb; if (b.cannon) b.cannon.rotation.y = b.yaw; if (b.barrel) { b.barrel.rotation.y = b.yaw; b.barrel.rotation.x = -b.pitch; } }

// The game treats every vehicle as one circle (js/vehicles.js); for a 7.5 m truck that leaves the nose and the tail as ghosts.
// Both ends get a circle of their own here: cars are shoved (by mass), people run over or pushed aside like by any car.
function ends(v) {
  const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), half = 2.6, rad = 1.3, sp = v.speed, byP = v.driver === 'player';
  for (const o of G.vehicles) {
    if (o === v || !o.active || Math.abs(o.pos.y - v.pos.y) > 2.6 || (v.asleep && o.asleep)) continue;
    const rx = o.pos.x - v.pos.x, rz = o.pos.z - v.pos.z; if (rx * rx + rz * rz > 100) continue;
    const t = clamp(rx * sy + rz * cy, -half, half); if (Math.abs(t) < 1.1) continue;   // (the middle is the game's own circle)
    const dx = o.pos.x - (v.pos.x + sy * t), dz = o.pos.z - (v.pos.z + cy * t), R = rad + o.spec.r * 0.75, d2 = dx * dx + dz * dz; if (d2 >= R * R) continue;
    const d = Math.sqrt(d2) || 0.01, nx = dx / d, nzz = dz / d, pen = R - d, ma = v.spec.mass, mb = o.spec.mass, tm = ma + mb;
    v.pos.x -= nx * pen * mb / tm; v.pos.z -= nzz * pen * mb / tm; o.pos.x += nx * pen * ma / tm; o.pos.z += nzz * pen * ma / tm; v.asleep = o.asleep = false;
    const vn = (o.vel.x - v.vel.x) * nx + (o.vel.z - v.vel.z) * nzz;
    if (vn < 0) {
      const jm = -1.3 * vn / (1 / ma + 1 / mb); v.vel.x -= nx * jm / ma; v.vel.z -= nzz * jm / ma; o.vel.x += nx * jm / mb; o.vel.z += nzz * jm / mb;
      if (-vn > 5) { o.damage((-vn - 5) * 1.6 * ma / tm * 2, byP); v.damage((-vn - 5) * 1.6 * mb / tm * 2); t1.set(o.pos.x - nx * 1.2, o.pos.y + 0.8, o.pos.z - nzz * 1.2); fx.sparks(t1, 8); sfx.crash(-vn / 18, G.camera.position.distanceTo(t1)); if (byP && G.onPlayerRam) G.onPlayerRam(o, -vn); }
    }
  }
  const hit = (pos, r) => { const rx = pos.x - v.pos.x, rz = pos.z - v.pos.z; if (rx * rx + rz * rz > 64) return null; const t = clamp(rx * sy + rz * cy, -half, half); if (Math.abs(t) < 0.9) return null;
    const dx = pos.x - (v.pos.x + sy * t), dz = pos.z - (v.pos.z + cy * t), R = rad + r, d = Math.hypot(dx, dz); return d < R ? [dx / (d || 1), dz / (d || 1), R - d] : null; };
  for (const n of G.peds) {
    if (n.rag || n.rise || Math.abs(n.pos.y - v.pos.y) > 2) continue; const h = hit(n.pos, 0.3); if (!h) continue;
    if (sp >= 2.5 && h[0] * v.vel.x + h[1] * v.vel.z > 0) n.fling(v.vel.x, v.vel.z, sp, byP); else if (!n.dead) { n.pos.x += h[0] * h[2]; n.pos.z += h[1] * h[2]; }
  }
  const p = G.player;
  if (!p.vehicle && !p.dead && !p.rag && Math.abs(p.pos.y - v.pos.y) < 2.2) { const h = hit(p.pos, 0.35); if (h) { p.pos.x += h[0] * h[2]; p.pos.z += h[1] * h[2]; if (sp > 5.5 && h[0] * v.vel.x + h[1] * v.vel.z > 0) { sfx.punch(); p.damage(Math.min(40, (sp - 5) * 2)); p.knock(v.vel.x * 0.9, 2.2 + sp * 0.15, v.vel.z * 0.9, -0.4); } } }
}

// ---------------- the water cannon ----------------
// Where the stream should land: the point the camera looks at (the centre of the screen), at most RANGE away, inside the turret's arc.
// Returns [yaw relative to the truck, elevation] that throws the water there at the muzzle speed (the low arc).
function aimAngles(v) {
  const cam = G.camera.position, n = v.toWorld(PIV[0], PIV[1], PIV[2], t1);
  let d = rayStatic(cam.x, cam.y, cam.z, camDir.x, camDir.y, camDir.z, 90, 0.35);
  for (const w of G.vehicles) {   // the crosshair on a car or a person: aim at that, not at the ground behind it
    if (w === v || !w.active || w.pos.distanceToSquared(n) > 60 * 60) continue; const inf = info[w.spec.model]; if (!inf) continue;
    d = rayOBox(cam.x, cam.y, cam.z, camDir.x, camDir.y, camDir.z, w.pos.x, w.pos.z, Math.sin(w.yaw), Math.cos(w.yaw), inf.min.x, inf.max.x, w.pos.y + inf.min.y, w.pos.y + inf.max.y, inf.min.z, inf.max.z, d);
  }
  for (const q of G.peds) {
    if (q.dead || q.pos.distanceToSquared(n) > 60 * 60) continue; const ox = q.pos.x - cam.x, oz = q.pos.z - cam.z, hl = Math.hypot(camDir.x, camDir.z) || 1, along = (ox * camDir.x + oz * camDir.z) / (hl * hl);
    if (along <= 0 || along >= d) continue; const px = cam.x + camDir.x * along - q.pos.x, pz = cam.z + camDir.z * along - q.pos.z, py = cam.y + camDir.y * along - q.pos.y;
    if (px * px + pz * pz < 0.5 * 0.5 && py > 0 && py < 1.9) d = along;
  }
  t2.copy(cam).addScaledVector(camDir, d);
  let hx = t2.x - n.x, hz = t2.z - n.z, D = Math.hypot(hx, hz), H = t2.y - n.y;
  if (D < 2) { hx = camDir.x; hz = camDir.z; const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l; D = 2; H = -n.y + groundY(n.x + hx * 2, n.z + hz * 2); } else { hx /= D; hz /= D; }
  if (D > RANGE) { D = RANGE; H = groundY(n.x + hx * D, n.z + hz * D) - n.y; }
  const rel = clamp(angDiff(Math.atan2(hx, hz), v.yaw), -YAWMAX, YAWMAX), g = GRAV, V2 = V0 * V0, disc = V2 * V2 - g * (g * D * D + 2 * H * V2);
  const el = disc < 0 ? Math.PI / 4 : Math.atan((V2 - Math.sqrt(disc)) / (g * D));
  return [rel, clamp(el, -0.35, 1.0)];
}
function turnCannon(v, yaw, pitch, dt) { const b = v.bb; if (!b) return; b.yaw += clamp(angDiff(yaw, b.yaw), -dt * 2.6, dt * 2.6); b.pitch += clamp(pitch - b.pitch, -dt * 1.8, dt * 1.8); poseCannon(v); }
// the stream's path (a parabola sampled every 0.06 s), cut where it first meets a building, the ground, a prop or a vehicle
function traceStream(v) {
  const b = v.bb, wy = v.yaw + b.yaw, ce = Math.cos(b.pitch);
  sdir.set(Math.sin(wy) * ce, Math.sin(b.pitch), Math.cos(wy) * ce);
  v.toWorld(PIV[0], PIV[1], PIV[2], poly[0]).addScaledVector(sdir, 0.95);
  const o = poly[0], near = [];
  for (const w of G.vehicles) if (w !== v && w.active && !w.destroyed && w.pos.distanceToSquared(o) < 65 * 65) near.push(w);
  polyN = 1; hitVeh = null; tHit = 0; const DT = 0.06;
  for (let i = 1; i < poly.length; i++) {
    const t = i * DT, a = poly[i - 1], q = poly[i].set(o.x + sdir.x * V0 * t, o.y + sdir.y * V0 * t - 0.5 * GRAV * t * t, o.z + sdir.z * V0 * t);
    const dx = q.x - a.x, dy = q.y - a.y, dz = q.z - a.z, L = Math.hypot(dx, dy, dz), ux = dx / L, uy = dy / L, uz = dz / L;
    let h = rayStatic(a.x, a.y, a.z, ux, uy, uz, L, 0.3), hv = null;
    for (const w of near) { const inf = info[w.spec.model]; if (!inf) continue; const d = rayOBox(a.x, a.y, a.z, ux, uy, uz, w.pos.x, w.pos.z, Math.sin(w.yaw), Math.cos(w.yaw), inf.min.x, inf.max.x, w.pos.y + inf.min.y, w.pos.y + inf.max.y, inf.min.z, inf.max.z, h); if (d < h) { h = d; hv = w; } }
    polyN = i + 1;
    if (h < L) { q.set(a.x + ux * h, a.y + uy * h, a.z + uz * h); tHit = t - DT + DT * h / L; hitVeh = hv; break; }
    tHit = t;
  }
  impact.copy(poly[polyN - 1]); streamOK = true;
}
const LIGHT = { cone: 1, trash_can: 1, bench: 1, mailbox: 1, parking_meter: 1, ac_unit: 1, stop_sign: 1 };   // street furniture the water can topple
// what the water does: pushes people and cars, topples light props, cools fires and burning cars. Never damage, never a crime.
function applyStream(v, dt) {
  if (!streamOK) return;
  const P = impact, ux = sdir.x, uz = sdir.z, ul = Math.hypot(ux, uz) || 1, fx_ = ux / ul, fz_ = uz / ul;
  // people: in the splash or in the path of the jet
  for (const n of G.peds) {
    if (n.dead || n.pos.distanceToSquared(poly[0]) > 65 * 65) continue;
    let hit = Math.hypot(n.pos.x - P.x, n.pos.z - P.z) < 2.0 && Math.abs(n.pos.y + 0.9 - P.y) < 2.2;
    if (!hit) for (let i = 1; i < polyN; i++) { const q = poly[i]; if (Math.abs(q.x - n.pos.x) < 0.8 && Math.abs(q.z - n.pos.z) < 0.8 && q.y > n.pos.y - 0.2 && q.y < n.pos.y + 1.9) { hit = true; break; } }
    if (!hit) continue;
    n.wetT = (n.wetT || 0) + dt;
    if (n.wetT > 0.15 && G.now - (n.wetK || -9) > 0.35) { n.wetK = G.now; n.knock(fx_ * 5.5, 1.4, fz_ * 5.5, 0.4); }
  }
  // vehicles: the one the jet lands on, and any in the splash
  for (const w of G.vehicles) {
    if (w === v || !w.active) continue;
    const inSplash = w === hitVeh || (Math.hypot(w.pos.x - P.x, w.pos.z - P.z) < w.spec.r * 0.8 + 1 && P.y < w.pos.y + 3);
    if (!inSplash) continue;
    if (!w.destroyed && w.kind !== 'heli' && w.kind !== 'plane') {
      const sp = w.speed, k = sp < 6 ? 11 / w.spec.mass : 0; w.vel.x += fx_ * k * dt; w.vel.z += fz_ * k * dt; w.asleep = false;
    }
    w.wetT = (w.wetT || 0) + dt;
    if (w.wetT > 1.2) {   // a burning car stops burning (it still smokes), a wreck's flames go out
      if (!w.destroyed && w.fuse < 0 && w.hp < w.maxHp * 0.16) w.hp = w.maxHp * 0.17;
      if (w.destroyed && w.wreckT > 30) w.wreckT = 29.9;
    }
  }
  // light props in the splash
  for (const c of collidersNear(P.x, P.z, 1.6)) {
    if (c.dead || !c.meta || !LIGHT[c.meta.type] || propMass(c) > 0.7 || P.y > c.top + 1.5) continue;
    c.wetT = (c.wetT || 0) + dt; if (c.wetT > 0.35) breakProp(c, fx_ * 6, fz_ * 6, 5);
  }
  // fires
  for (const F of [fire, oldFire]) if (F) for (const h of F.hs) {
    if (h.out) continue;
    const d = Math.hypot(h.x - P.x, h.y - P.y, h.z - P.z); let k = d < h.r + 1.8 ? 1 - d / (h.r + 1.8) * 0.6 : 0;
    if (!k) for (let i = 1; i < polyN; i++) { const q = poly[i]; if (Math.hypot(q.x - h.x, q.y - (h.y + 0.6), q.z - h.z) < h.r) { k = 0.5; break; } }
    if (k) { h.heat -= 0.32 * k * dt; h.wetT = G.now; if (Math.random() < dt * 14) { t1.set(h.x, h.y + 0.6, h.z); fx.spawn(t1.x, t1.y, t1.z, (Math.random() - 0.5) * 1.5, 2 + Math.random() * 2, (Math.random() - 0.5) * 1.5, 1.4, 1.0, 2.2, 0.9, 0.92, 0.95, 0.5); } }
  }
}

// the water itself: a stream of drops on the same parabola (they live exactly as long as it takes to reach the impact) and splashes
const WMAX = 1400, wPos = new Float32Array(WMAX * 3), wCol = new Float32Array(WMAX * 4), wSize = new Float32Array(WMAX), W = [];
for (let i = 0; i < WMAX; i++) W.push({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, s: 0, grow: 0, a: 0, splash: false });
let wCur = 0, wPts = null, emitAcc = 0;
function initWater(scene) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(wPos, 3)); g.setAttribute('pcol', new THREE.BufferAttribute(wCol, 4)); g.setAttribute('psize', new THREE.BufferAttribute(wSize, 1));
  wPts = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { scale: { value: 600 } },
    vertexShader: 'attribute vec4 pcol; attribute float psize; varying vec4 c; uniform float scale; void main(){ c = pcol; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = psize * scale / max(-mv.z, 0.1); }',
    fragmentShader: 'varying vec4 c; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0 || c.a < 0.01) discard; gl_FragColor = vec4(c.rgb, c.a * (1.0 - d * d)); }' }));
  wPts.frustumCulled = false; wPts.renderOrder = 5; wPts.userData.int = 1; scene.add(wPts);
}
function wSpawn(x, y, z, vx, vy, vz, life, s, grow, a, splash) {
  const i = wCur; wCur = (wCur + 1) % WMAX; const p = W[i];
  p.life = p.max = life; p.vx = vx; p.vy = vy; p.vz = vz; p.s = s; p.grow = grow; p.a = a; p.splash = splash;
  wPos[i * 3] = x; wPos[i * 3 + 1] = y; wPos[i * 3 + 2] = z; const k = 0.85 + Math.random() * 0.15; wCol[i * 4] = 0.78 * k; wCol[i * 4 + 1] = 0.88 * k; wCol[i * 4 + 2] = 0.98 * k; wCol[i * 4 + 3] = a; wSize[i] = s;
}
function emitWater(v, dt) {
  if (!streamOK) return;
  emitAcc += dt * 260; const o = poly[0];
  while (emitAcc > 1) {   // each drop starts somewhere within this frame's slice of the jet (a slow frame must not leave gaps)
    emitAcc -= 1; const j = 0.03, k = 1 + (Math.random() - 0.5) * 0.04, a = Math.random() * dt, vx = (sdir.x + (Math.random() - 0.5) * j) * V0 * k, vy = (sdir.y + (Math.random() - 0.5) * j) * V0 * k, vz = (sdir.z + (Math.random() - 0.5) * j) * V0 * k;
    wSpawn(o.x + vx * a, o.y + vy * a - 0.5 * GRAV * a * a, o.z + vz * a, vx, vy - GRAV * a, vz, Math.max(0.03, tHit * (0.97 + Math.random() * 0.05) - a), 0.24, 0.55, 0.7, false);
  }
  if (Math.random() < dt * 30) wSpawn(o.x, o.y, o.z, sdir.x * 3 + (Math.random() - 0.5), sdir.y * 3 + 0.5, sdir.z * 3 + (Math.random() - 0.5), 0.35, 0.3, 1.5, 0.35, true);   // mist at the nozzle
}
function updateWater(dt) {
  if (!wPts) return; let any = false;
  for (let i = 0; i < WMAX; i++) {
    const p = W[i]; if (p.life <= 0) continue; any = true; p.life -= dt;
    if (p.life <= 0) {
      wCol[i * 4 + 3] = 0; wSize[i] = 0;
      if (!p.splash && Math.random() < 0.55) { const x = wPos[i * 3], y = wPos[i * 3 + 1], z = wPos[i * 3 + 2]; for (let k = 0; k < 2; k++) wSpawn(x, y + 0.05, z, (Math.random() - 0.5) * 3.5, 1.2 + Math.random() * 2.8, (Math.random() - 0.5) * 3.5, 0.45 + Math.random() * 0.3, 0.22, 1.1, 0.6, true); }
      continue;
    }
    p.vy -= GRAV * dt; wPos[i * 3] += p.vx * dt; wPos[i * 3 + 1] += p.vy * dt; wPos[i * 3 + 2] += p.vz * dt;
    p.s += p.grow * dt; wSize[i] = p.s; wCol[i * 4 + 3] = p.splash ? p.a * Math.min(1, p.life / p.max * 1.8) : p.a;
  }
  wPts.visible = any;
  if (any) { const g = wPts.geometry.attributes; g.position.needsUpdate = g.pcol.needsUpdate = g.psize.needsUpdate = true; }
}

// ---------------- fires ----------------
let flameMat = null, coreMat = null, scorchMat = null, wreckMat = null, contMat = null, contMatD = null;
function flameMats() {
  if (flameMat) return;
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d');
  g.save(); g.translate(32, 92); g.scale(1, 2.2); const gr = g.createRadialGradient(0, 0, 0, 0, 0, 30);
  gr.addColorStop(0, 'rgba(255,250,225,1)'); gr.addColorStop(0.3, 'rgba(255,196,70,0.95)'); gr.addColorStop(0.62, 'rgba(255,96,16,0.55)'); gr.addColorStop(1, 'rgba(255,50,0,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 30, 0, 7); g.fill(); g.restore();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sm = (col, add) => new THREE.SpriteMaterial({ map: tex, color: col, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, transparent: true, depthWrite: false, fog: true });
  flameMat = sm(0xff7a22, false); coreMat = sm(0xffe0a0, true);   // (plain blending for the body of the flame: additive alone vanishes against a bright day)
  const sc = document.createElement('canvas'); sc.width = sc.height = 64; const q = sc.getContext('2d'), sg = q.createRadialGradient(32, 32, 0, 32, 32, 32); sg.addColorStop(0, 'rgba(12,10,8,0.85)'); sg.addColorStop(0.6, 'rgba(18,14,10,0.6)'); sg.addColorStop(1, 'rgba(30,24,16,0)'); q.fillStyle = sg; q.fillRect(0, 0, 64, 64);
  scorchMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  wreckMat = new THREE.MeshStandardMaterial({ color: 0x1b1916, roughness: 1 });
  contMat = new THREE.MeshStandardMaterial({ color: 0x8a2a1c, roughness: 0.8, metalness: 0.2 }); contMatD = new THREE.MeshStandardMaterial({ color: 0x3a1810, roughness: 0.9 });
}
function hotspot(F, x, y, z, r, size) {
  const h = { x, y, z, r, size, heat: 1, out: false, sp: [], ph: Math.random() * 10, smokeT: 0, wetT: -9 };
  for (let i = 0; i < 5; i++) { const s = new THREE.Sprite(i === 4 ? coreMat : flameMat); s.center.set(0.5, 0.12); s.userData.int = 1; s.userData.o = [(Math.random() - 0.5) * r * 0.8, (Math.random() - 0.5) * r * 0.8]; F.g.add(s); h.sp.push(s); }
  F.hs.push(h); return h;
}
function startFire(site) {
  flameMats();
  const F = { site, hs: [], g: new THREE.Group(), cols: [], spreadT: 9, k: site.k }; G.scene.add(F.g);
  const gy = groundY(site.x, site.z), yaw = Math.random() * Math.PI * 2;
  const decal = (x, z, r) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 18).rotateX(-Math.PI / 2), scorchMat); m.position.set(x, groundY(x, z) + 0.06, z); m.userData.int = m.userData.own = 1; F.g.add(m); };
  if (site.k === 'gras') {
    for (let i = 0; i < 4; i++) { const a = Math.random() * 6.28, d = i ? 2.5 + Math.random() * 3.5 : 0, x = site.x + Math.sin(a) * d, z = site.z + Math.cos(a) * d; hotspot(F, x, groundY(x, z), z, 1.6, 2.3); decal(x, z, 2.6); }
  } else if (site.k === 'bil') {
    const tpl = T.car_sedan; if (tpl) { const m = tpl.clone(true); m.traverse(o => { if (o.isMesh) { o.material = wreckMat; o.userData.int = 1; } }); m.position.set(site.x, gy - 0.12, site.z); m.rotation.set(0, yaw, 0.04); F.g.add(m); }
    F.cols.push(addCircle(site.x, site.z, 1.7, gy + 1.4));
    for (const lz of [1.3, -0.3]) hotspot(F, site.x + Math.sin(yaw) * lz, gy + 0.9, site.z + Math.cos(yaw) * lz, 1.5, 3.0);
    decal(site.x, site.z, 3.2);
  } else {   // a skip / container: open at the top, burning inside (axis aligned: its collider is a plain box)
    const along = Math.random() < 0.5, hx = along ? 3 : 1.25, hz = along ? 1.25 : 3, H = 2.5, x = site.x, z = site.z;
    const box = (x0, x1, y0, y1, z0, z1, m) => { const me = new THREE.Mesh(BOX(x0, x1, y0, y1, z0, z1), m); me.userData.int = me.userData.own = 1; me.castShadow = true; F.g.add(me); };
    box(x - hx, x + hx, gy, gy + 0.15, z - hz, z + hz, contMatD);
    box(x - hx, x + hx, gy, gy + H, z - hz, z - hz + 0.1, contMat); box(x - hx, x + hx, gy, gy + H, z + hz - 0.1, z + hz, contMat);
    box(x - hx, x - hx + 0.1, gy, gy + H, z - hz, z + hz, contMat); box(x + hx - 0.1, x + hx, gy, gy + H, z - hz, z + hz, contMat);
    for (let k = -2; k <= 2; k++) { const o = k * 0.55; if (along) { box(x + o * 2 - 0.05, x + o * 2 + 0.05, gy + 0.2, gy + H, z - hz - 0.05, z - hz, contMatD); box(x + o * 2 - 0.05, x + o * 2 + 0.05, gy + 0.2, gy + H, z + hz, z + hz + 0.05, contMatD); } else { box(x - hx - 0.05, x - hx, gy + 0.2, gy + H, z + o * 2 - 0.05, z + o * 2 + 0.05, contMatD); box(x + hx, x + hx + 0.05, gy + 0.2, gy + H, z + o * 2 - 0.05, z + o * 2 + 0.05, contMatD); } }
    F.cols.push(addBox(x - hx, z - hz, x + hx, z + hz, gy + H));
    for (const s of [-1, 1]) hotspot(F, x + (along ? s * 1.4 : 0), gy + H - 0.5, z + (along ? 0 : s * 1.4), 1.6, 3.2);
    decal(x, z, 4);
  }
  return F;
}
function updateFire(F, dt) {
  const cam = G.camera.position, near = Math.hypot(F.site.x - cam.x, F.site.z - cam.z) < 600, t = G.now;
  for (const h of F.hs) {
    if (h.out) continue;
    if (G.now - h.wetT > 1.5) h.heat = Math.min(1, h.heat + 0.045 * dt);   // left alone it flares up again
    if (h.heat <= 0) { h.out = true; for (const s of h.sp) s.visible = false; for (let i = 0; i < 10; i++) fx.spawn(h.x + (Math.random() - 0.5), h.y + 0.5, h.z + (Math.random() - 0.5), (Math.random() - 0.5) * 2, 2 + Math.random() * 2, (Math.random() - 0.5) * 2, 2, 1.2, 2, 0.88, 0.9, 0.92, 0.55); continue; }
    const k = 0.35 + 0.65 * h.heat;
    if (near) h.sp.forEach((s, i) => { const f = 0.85 + 0.2 * Math.sin(t * (9 + i * 2.3) + h.ph + i) + Math.random() * 0.08, hh = h.size * k * f * (i === 4 ? 0.55 : 1 - i * 0.13); s.scale.set(hh * (i === 4 ? 0.5 : 0.6), hh, 1); s.position.set(h.x + s.userData.o[0] * k, h.y - 0.1, h.z + s.userData.o[1] * k); s.visible = true; });
    h.smokeT -= dt; if (near && h.smokeT <= 0) { h.smokeT = 0.22 / k; t1.set(h.x, h.y + h.size * k * 0.9, h.z); fx.smoke(t1, 0.1, 1.2 + h.size * 0.3); if (Math.random() < 0.4 * h.heat) { t1.y = h.y + 0.4; fx.fire(t1); } }
  }
  // a grass fire creeps on: a new patch beside a hot one now and then
  if (F.k === 'gras' && F === fire) { F.spreadT -= dt; if (F.spreadT <= 0) { F.spreadT = 9 + Math.random() * 5; const src = F.hs.filter(h => !h.out && h.heat > 0.5); if (src.length && F.hs.filter(h => !h.out).length < 8) {
    const s = src[Math.random() * src.length | 0], a = Math.random() * 6.28, x = s.x + Math.sin(a) * 3.2, z = s.z + Math.cos(a) * 3.2, gy = groundY(x, z);
    if (gy > 0.6 && !F.hs.some(h => Math.hypot(h.x - x, h.z - z) < 2.2) && !collidersNear(x, z, 1.5).some(c => !c.dead && c.box)) { const h = hotspot(F, x, gy, z, 1.6, 2.3); h.heat = 0.6; const m = new THREE.Mesh(new THREE.CircleGeometry(2.6, 18).rotateX(-Math.PI / 2), scorchMat); m.position.set(x, gy + 0.06, z); m.userData.int = m.userData.own = 1; F.g.add(m); } } } }
}
function clearFire(F) {
  G.scene.remove(F.g); F.g.traverse(o => { if (o.userData.own && o.geometry) o.geometry.dispose(); });   // (the wreck shares the sedan's geometry: left alone)
  for (const c of F.cols) c.dead = true;
}
// the two fire lights go to the burning patches closest to the camera
function updateLights() {
  const cam = G.camera.position, list = [];
  for (const F of [fire, oldFire]) if (F) for (const h of F.hs) if (!h.out) list.push(h);
  list.sort((a, b) => Math.hypot(a.x - cam.x, a.z - cam.z) - Math.hypot(b.x - cam.x, b.z - cam.z));
  lights.forEach((l, i) => { const h = list[i]; if (!h || Math.hypot(h.x - cam.x, h.z - cam.z) > 250) { l.intensity = 0; return; } l.position.set(h.x, h.y + 2.6, h.z); l.intensity = (12 + 90 * (G.night || 0)) * (0.3 + 0.7 * h.heat) * (0.85 + Math.random() * 0.3); });
}

// ---------------- the call-out ring and the missions ----------------
function buildRing(scene) {   // (in front of the shut gate 1: the engine drives out of bays 2 and 3 without starting a call-out; S.ring moves it)
  const [x, z] = S.W(...(S.ring || [-13.5, -8])); ringC = { x, z, y: S.y, r: 3.6 };
  const g = new THREE.Group(); g.position.set(x, S.y, z);
  const fade = document.createElement('canvas'); fade.width = 4; fade.height = 64; const c = fade.getContext('2d'), gr = c.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, '#000'); gr.addColorStop(0.55, '#3a1004'); gr.addColorStop(1, '#ff5a1a'); c.fillStyle = gr; c.fillRect(0, 0, 4, 64);
  const ft = new THREE.CanvasTexture(fade); ft.colorSpace = THREE.SRGBColorSpace;   // (added on top of the scene: black at the top fades the wall out)
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 3.2, 40, 1, true).translate(0, 1.6, 0), new THREE.MeshBasicMaterial({ map: ft, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  const band = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.1, 6, 48).rotateX(Math.PI / 2).translate(0, 0.12, 0), new THREE.MeshBasicMaterial({ color: 0xff6a2a }));
  const floor = new THREE.Mesh(new THREE.RingGeometry(3.0, 3.6, 48).rotateX(-Math.PI / 2).translate(0, 0.05, 0), new THREE.MeshBasicMaterial({ color: 0xff5a20, transparent: true, opacity: 0.6, depthWrite: false }));
  for (const m of [wall, band, floor]) { m.userData.int = 1; g.add(m); }
  ring = { g, wall, band, floor }; scene.add(g);
}
function updateRing(dt, v) {
  const p = G.player, d = Math.hypot(p.pos.x - ringC.x, p.pos.z - ringC.z), active = !mission;
  ring.g.visible = active;
  if (active) { const k = 0.5 + 0.5 * Math.sin(G.now * 3); ring.wall.material.opacity = 0.6 + 0.4 * k; ring.band.scale.setScalar(1 + 0.03 * k); }
  if (d > ringC.r + 3) armed = true;
  if (active && armed && v && d < ringC.r && Math.abs(p.pos.y - ringC.y) < 3) { armed = false; startMission(v); }
  else if (active && armed && !v && d < ringC.r && !p.vehicle) { armed = false; G.hud.msg('Kör hit med brandbilen för att få ett larm'); }
}
function startMission(v) {
  let i; do { i = Math.random() * SITES.length | 0; } while (SITES.length > 1 && i === lastSite); lastSite = i;
  startMissionAt(i, v);
}
export function startMissionAt(i, v) {   // (also used by the test probes)
  if (mission) endMission('');
  const site = SITES[i], dist = Math.hypot(site.x - S.x, site.z - S.z), time = Math.round(60 + dist / 11);
  if (oldFire) { clearFire(oldFire); oldFire = null; }
  fire = startFire(site);
  mission = { site, i, t0: G.now, tEnd: G.now + time, dist, truck: v || G.player.vehicle };
  G.hud.msg('Larm! ' + site.n); sfx.chime(0); hudEl.style.display = 'block';
  return mission;
}
function endMission(why) {
  if (!mission) return; mission = null; hudEl.style.display = 'none';
  if (fire) { if (why === 'done') { oldFire = fire; oldT = G.now + 25; } else clearFire(fire); fire = null; }
  if (why && why !== 'done') G.hud.msg(why);
}
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
let hudTxt = '';
function updateMission(dt, v) {
  if (!mission) return;
  const p = G.player, m = mission, left = m.tEnd - G.now, burning = fire.hs.filter(h => !h.out).length;
  if (!burning) {
    const pay = Math.round((400 + m.dist * 0.6 + Math.max(0, left) * 3) / 50) * 50;
    addMoney(pay); sfx.pickup(); endMission('done'); G.hud.msg('Släckt! +' + pay + ' kr'); return;
  }
  if (p.dead) return endMission('Uppdraget avbröts');
  if (m.truck && (m.truck.destroyed || !G.vehicles.includes(m.truck))) return endMission('Brandbilen är förstörd. Uppdraget avbröts');
  if (left <= 0) return endMission('Tiden är ute. Branden spred sig');
  const d = Math.hypot(m.site.x - p.pos.x, m.site.z - p.pos.z);
  const txt = m.site.n + '<br><span style="color:' + (left < 20 ? '#ff5a4a' : '#ffd23a') + '">' + mmss(left) + '</span> · ' + (d > 60 ? Math.round(d) + ' m' : 'Här!') + ' · ' + burning + (burning === 1 ? ' härd kvar' : ' härdar kvar');
  if (txt !== hudTxt) { hudTxt = txt; hudEl.innerHTML = txt; }
}
// map and minimap: the fire (blinking, pinned to the minimap's edge when far) and the station
function blips(ctx, tf, k, range) {
  const p = G.player;
  if (S && Math.hypot(S.x - p.pos.x, S.z - p.pos.z) < range * 0.6) { const [x, y] = tf(S.x, S.z), r = 6.5 * k; ctx.fillStyle = '#c41e1e'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x - r, y - r, r * 2, r * 2, 2.5 * k); else ctx.rect(x - r, y - r, r * 2, r * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.font = `900 ${9.5 * k}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('B', x, y + 0.5); }
  if (!mission) return;
  const [x, y] = tf(mission.site.x, mission.site.z), blink = (G.now * 2.5 % 1) < 0.5, r = 7.5 * k;
  ctx.fillStyle = blink ? '#ff7a1a' : '#ffd23a'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#b01800'; ctx.beginPath(); ctx.moveTo(x, y - r * 0.7); ctx.quadraticCurveTo(x + r * 0.6, y, x, y + r * 0.6); ctx.quadraticCurveTo(x - r * 0.6, y, x, y - r * 0.7); ctx.fill();
}
// (test probes) a look inside
export const bbDebug = () => ({ on, placed, trucks: trucks.length, mission: mission && { n: mission.site.n, left: mission.tEnd - G.now }, fire: fire && fire.hs.map(h => +h.heat.toFixed(2)), oldFire: !!oldFire, armed, spraying, streamOK, impact: streamOK ? impact.toArray().map(n => +n.toFixed(2)) : null, tHit: +tHit.toFixed(2), ring: ringC, ringVisible: !!ring && ring.g.visible, sites: SITES.length });
export const bbFire = () => fire;
export const bbMission = () => mission;
