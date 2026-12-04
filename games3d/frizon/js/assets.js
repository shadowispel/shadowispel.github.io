import { THREE } from './util.js';
import { GLTFLoader } from '../lib/jsm/loaders/GLTFLoader.js';
import { nightMats } from './env.js';
import { RC_IDS, buildRaceCar } from './racecars.js';

export const T = {};            // templates by model name
export const info = {};         // per model: wheel radius etc.
export const sirenMats = [];
const VEH = ['car_sedan', 'car_sport', 'car_muscle', 'car_suv', 'car_pickup', 'car_van', 'car_police', 'quad', 'motorcycle', 'helicopter', 'plane', 'plane_jet', 'plane_bizjet', 'plane_airliner', 'bicycle', 'motorboat', 'speedboat', 'jetski'];
const GUNS = ['gun_pistol', 'gun_smg', 'gun_shotgun', 'gun_rifle', 'gun_rocket', 'gun_sniper', 'grenade', 'bat', 'weapon_case', 'medkit', 'armor_vest', 'ammo_box'];
export const PROPS = ['tree_oak', 'tree_pine', 'palm', 'cactus', 'rock', 'bush', 'streetlight',
  'traffic_light', 'bench', 'trash_can', 'hydrant', 'bus_stop', 'mailbox', 'planter', 'street_tree', 'billboard', 'cone', 'dumpster', 'newsstand', 'parking_meter', 'stop_sign', 'fence', 'ac_unit', 'water_tank', 'antenna'];
const OPTIONAL = ['char_m_slim', 'char_m_avg', 'char_m_heavy', 'char_m_muscular', 'char_f_slim', 'char_f_avg', 'char_f_heavy'];   // new single-mesh characters; the game falls back to person_* without them
const RC = RC_IDS.map(id => 'rc_' + id);   // the Fjällracet cars: built at load time (js/racecars.js), not loaded from .glb files
const ALL = [...VEH, 'person_m', 'person_f', ...OPTIONAL, ...GUNS, ...PROPS];
export const rcTiming = { ms: 0 };

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
function named(mat, name) { mat.name = name; return mat; }
const part = (name, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.position.set(x, y, z); return m; };

// Simple stand-in if a .glb is missing, so the game never breaks.
function fallback(name) {
  const g = new THREE.Group(), paint = named(std(0xaa3333, { metalness: 0.5, roughness: 0.35 }), 'paint'), dark = named(std(0x18181a), 'tire');
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  if (name.startsWith('person')) {
    const skin = named(std(0xd9a47a), 'skin'), shirt = named(std(0x3366aa), 'shirt'), pants = named(std(0x333844), 'pants'), shoes = named(std(0x222222), 'shoes'), hair = named(std(0x2a1c12), 'hair');
    const cap = (r, len) => new THREE.CapsuleGeometry(r, Math.max(0.01, len - 2 * r), 4, 8).translate(0, -len / 2, 0);
    g.add(part('hips', new THREE.CapsuleGeometry(0.15, 0.1, 4, 8).rotateZ(Math.PI / 2), pants, 0, 0.95, 0));
    g.add(part('chest', new THREE.CapsuleGeometry(0.17, 0.3, 4, 8).translate(0, 0.25, 0), shirt, 0, 1.06, 0));
    g.add(part('head', new THREE.SphereGeometry(0.115, 12, 10).translate(0, 0.16, 0), skin, 0, 1.52, 0));
    g.add(part('head2', new THREE.SphereGeometry(0.12, 10, 6, 0, 6.3, 0, 1.3).translate(0, 0.17, -0.01), hair, 0, 1.52, 0)); g.children[g.children.length - 1].name = 'hair_cap';
    for (const s of [1, -1]) { const n = s > 0 ? '_l' : '_r';
      g.add(part('upperarm' + n, cap(0.05, 0.3), shirt, s * 0.215, 1.45, 0), part('forearm' + n, cap(0.042, 0.33), skin, s * 0.215, 1.16, 0));
      g.add(part('thigh' + n, cap(0.075, 0.46), pants, s * 0.095, 0.93, 0), part('shin' + n, cap(0.058, 0.48), pants, s * 0.095, 0.48, 0)); }
  } else if (name === 'grenade') g.add(part('body', new THREE.SphereGeometry(0.045, 10, 8), named(std(0x3c4a2c), 'grenade_green')));
  else if (name === 'bat') g.add(part('body', new THREE.CylinderGeometry(0.033, 0.018, 0.85, 8).rotateX(Math.PI / 2).translate(0, 0, 0.35), named(std(0x9a6a3a), 'wood')));
  else if (name === 'weapon_case') { const cm = named(std(0x2c3326), 'case'); g.add(part('body', B(1.05, 0.09, 0.38).translate(0, 0.045, 0), cm), part('lid', B(1.05, 0.05, 0.38).translate(0, 0.025, 0.19), cm, 0, 0.09, -0.19)); }
  else if (name === 'medkit') g.add(part('body', B(0.34, 0.24, 0.14).translate(0, 0.12, 0), named(std(0xf2f2f2), 'medkit_white')), part('cross', B(0.16, 0.05, 0.145).translate(0, 0.12, 0), named(std(0xd42020), 'medkit_red')), part('cross2', B(0.05, 0.16, 0.145).translate(0, 0.12, 0), named(std(0xd42020), 'medkit_red')));
  else if (name === 'armor_vest') g.add(part('body', B(0.42, 0.5, 0.2).translate(0, 0.3, 0), named(std(0x1c2740), 'vest')));
  else if (name === 'ammo_box') g.add(part('body', B(0.28, 0.18, 0.1).translate(0, 0.09, 0), named(std(0x3c4a2c), 'case')));
  else if (name.startsWith('gun')) g.add(part('body', B(0.05, 0.1, name === 'gun_pistol' ? 0.2 : 0.7).translate(0, 0.03, 0.25), named(std(0x222222), 'trim')));
  else if (PROPS.includes(name)) {
    const h = { tree_oak: 9, tree_pine: 12, palm: 9, cactus: 4, rock: 2, bush: 1.2, streetlight: 7, street_tree: 6, traffic_light: 6, billboard: 9, antenna: 8, water_tank: 3.5, bus_stop: 2.6, newsstand: 2.6 }[name] || 1.1;
    if (name === 'rock') g.add(part('body', new THREE.DodecahedronGeometry(1.2).translate(0, 0.7, 0), std(0x777777)));
    else if (name === 'streetlight') g.add(part('body', new THREE.CylinderGeometry(0.08, 0.1, h, 6).translate(0, h / 2, 0), std(0x444444)));
    else if (!/tree|palm|cactus|bush/.test(name)) g.add(part('body', new THREE.BoxGeometry(name === 'billboard' ? 8 : name === 'fence' ? 4 : 0.6, h, 0.6).translate(0, h / 2, 0), std(0x667077)));
    else g.add(part('body', new THREE.ConeGeometry(h * 0.28, h, 7).translate(0, h * 0.55, 0), std(name === 'cactus' ? 0x4f7f3a : 0x2f6a2a)));
  } else {
    const air = name === 'helicopter' || name.startsWith('plane'), bike = name === 'motorcycle' || name === 'bicycle';
    const L = air ? 8 : bike ? 2 : name === 'quad' ? 1.9 : 4.6, W = bike ? 0.4 : air ? 1.5 : name === 'quad' ? 1.1 : 1.85, Hh = air ? 1.8 : 1.1, r = 0.34;
    g.add(part('body', B(W, Hh, L).translate(0, r + Hh / 2, 0), paint));
    const wg = new THREE.CylinderGeometry(r, r, 0.24, 14).rotateZ(Math.PI / 2);
    if (bike) { g.add(part('wheel_f', wg, dark, 0, r, 0.75), part('wheel_r', wg, dark, 0, r, -0.75)); }
    else if (!air) for (const [n, x, z] of [['wheel_fl', 1, 1], ['wheel_fr', -1, 1], ['wheel_rl', 1, -1], ['wheel_rr', -1, -1]]) g.add(part(n, wg, dark, x * W / 2, r, z * L * 0.32));
    if (name === 'helicopter') g.add(part('rotor_main', B(11, 0.06, 0.3), dark, 0, 2.6, 0), part('rotor_tail', B(0.05, 1.6, 0.16), dark, 0.3, 1.8, -5));
    if (name === 'plane') g.add(part('body2', B(11, 0.15, 1.5), paint, 0, 2.3, 0.5), part('propeller', B(1.9, 0.14, 0.05), dark, 0, 1.3, 4.1));
  }
  return g;
}

export async function loadAssets(onProgress) {
  const loader = new GLTFLoader(); let done = 0;
  await Promise.all(ALL.map(name => new Promise(res => {
    const ok = g => { T[name] = g.scene; fin(); }, bad = () => { if (OPTIONAL.includes(name)) T[name] = null; else { console.warn('missing model', name); T[name] = fallback(name); } fin(); };
    const emb = window.FRIZON_ASSETS;   // single-file build (frizon.html): models are embedded as ArrayBuffers
    if (emb) { const buf = emb['models/' + name + '.glb']; if (buf) loader.parse(buf, '', ok, bad); else bad(); }
    else loader.load('models/' + name + '.glb', ok, undefined, bad);
    function fin() { done++; onProgress && onProgress(done / (ALL.length + RC.length)); res(); }
  })));
  // build the Fjällracet cars one per frame so the loading screen keeps moving (rcTiming: build time in ms, total and slowest car)
  const tw = performance.now();
  for (const name of RC) {
    const t0 = performance.now();
    try { T[name] = buildRaceCar(name.slice(3)); } catch (e) { console.error('race car', name, e); T[name] = fallback(name); }
    const dt = performance.now() - t0; rcTiming.ms += dt; rcTiming.max = Math.max(rcTiming.max || 0, dt); done++; onProgress && onProgress(done / (ALL.length + RC.length));
    await new Promise(r => { requestAnimationFrame(() => r()); setTimeout(r, 20); });
  }
  rcTiming.wall = performance.now() - tw;
  const box = new THREE.Box3(), seen = new Set();
  for (const name of [...ALL, ...RC]) {
    const t = T[name]; if (!t) continue; t.updateMatrixWorld(true);
    t.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; const m = o.material; if (seen.has(m)) return; seen.add(m);
      if (m.name === 'glass') { m.transparent = true; m.opacity = Math.min(m.opacity, 0.6); m.depthWrite = false; m.roughness = 0.08; m.metalness = 0.6; }
      if (m.name === 'paint') { m.metalness = 0.55; m.roughness = 0.32; }
      if (m.name === 'chrome' || m.name === 'rim') { m.metalness = 0.9; m.roughness = 0.25; }
      if (m.name === 'headlight') { m.emissive.set(0xfff1c8); nightMats.push({ m, k: 4, min: 0.25 }); }
      if (m.name === 'taillight') { m.emissive.set(0xff1808); nightMats.push({ m, k: 3, min: 0.3 }); }
      if (m.name === 'lamp') { m.emissive.set(0xffd9a0); nightMats.push({ m, k: 5, min: 0 }); }
      if (m.name === 'siren_red' || m.name === 'siren_blue') { m.emissive.set(m.name === 'siren_red' ? 0xff0000 : 0x0030ff); m.emissiveIntensity = 0.2; sirenMats.push(m); }
    });
    if (VEH.includes(name) || RC.includes(name)) mergeVehicle(t);
    const inf = info[name] = {};
    box.setFromObject(t); inf.size = box.getSize(new THREE.Vector3()); inf.min = box.min.clone(); inf.max = box.max.clone();
    const w = t.getObjectByName('wheel_fl') || t.getObjectByName('wheel_f');
    if (w) { box.setFromObject(w); inf.wheelR = (box.max.y - box.min.y) / 2; }
  }
}

const paintCache = new Map();
function recolor(root, matName, color) {
  root.traverse(o => {
    if (!o.isMesh || o.material.name !== matName) return;
    const k = o.material.uuid + color; let m = paintCache.get(k);
    if (!m) { m = o.material.clone(); m.color.set(color); paintCache.set(k, m); }
    o.material = m;
  });
}
// ---- vehicle draw-call reduction ----
// Every part (body, each door, each wheel...) is merged into ONE opaque mesh (+ one glass mesh) that carries
// per-vertex colour, paint mask, roughness, metalness and glow, so a car costs ~10 draw calls instead of 30-40.
export const vehGlow = { value: 1 };
const vehMats = new Map();
let glassMat = null;
export function vehMat(color) {
  let m = vehMats.get(color); if (m) return m;
  m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }); m.name = 'veh';
  const pc = { value: new THREE.Color(color) };
  m.onBeforeCompile = sh => {
    sh.uniforms.paintColor = pc; sh.uniforms.uGlow = vehGlow;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 vinfo; varying vec4 vInfo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvInfo = vinfo;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 paintColor; uniform float uGlow; varying vec4 vInfo;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, paintColor, vInfo.x);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vInfo.y;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vInfo.z;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vInfo.w * uGlow;');
  };
  m.customProgramCacheKey = () => 'veh';
  vehMats.set(color, m); return m;
}
const GLOW = { headlight: [1, 0.93, 0.75], taillight: [1, 0.06, 0.03] };
function mergeVehicle(t) {
  const inv = new THREE.Matrix4(), mm = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = new THREE.Vector3();
  for (const node of [...t.children]) {
    const B = { op: { p: [], n: [], c: [], f: [], i: [] }, gl: { p: [], n: [], c: [], f: [], i: [] } }, drop = [];
    inv.copy(node.matrixWorld).invert();
    node.traverse(m => {
      if (!m.isMesh) return; const mat = m.material, nmn = mat.name;
      if (nmn === 'siren_red' || nmn === 'siren_blue') return;   // these flash, keep them separate
      const b = nmn === 'glass' ? B.gl : B.op, g = m.geometry, P = g.attributes.position, N = g.attributes.normal, base = b.p.length / 3, gw = GLOW[nmn];
      mm.multiplyMatrices(inv, m.matrixWorld); nm.getNormalMatrix(mm);
      const col = gw || [mat.color.r, mat.color.g, mat.color.b];
      for (let k = 0; k < P.count; k++) {
        v.fromBufferAttribute(P, k).applyMatrix4(mm); b.p.push(v.x, v.y, v.z);
        if (N) { v.fromBufferAttribute(N, k).applyMatrix3(nm).normalize(); b.n.push(v.x, v.y, v.z); } else b.n.push(0, 1, 0);
        b.c.push(col[0], col[1], col[2]); b.f.push(nmn === 'paint' ? 1 : 0, mat.roughness, mat.metalness, gw ? 1 : 0);
      }
      if (g.index) for (let k = 0; k < g.index.count; k++) b.i.push(base + g.index.getX(k)); else for (let k = 0; k < P.count; k++) b.i.push(base + k);
      drop.push(m);
    });
    const geo = b => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); g.setAttribute('vinfo', new THREE.Float32BufferAttribute(b.f, 4)); g.setIndex(b.i); g.computeBoundingSphere(); g.computeBoundingBox(); return g; };
    for (const m of drop) if (m !== node && m.parent) m.parent.remove(m);
    for (const c of [...node.children]) if (!c.isMesh && !c.children.length) node.remove(c);   // emptied groups
    const add = (b, mat, flag) => {
      if (!b.p.length) return;
      if (node.isMesh && flag === 'veh') { node.geometry = geo(b); node.material = mat; node.userData.veh = true; return; }
      const me = new THREE.Mesh(geo(b), mat); me.castShadow = flag === 'veh'; me.userData[flag] = true; node.add(me);
    };
    if (node.isMesh && !B.op.p.length) { node.geometry = new THREE.BufferGeometry(); }
    add(B.op, vehMat(0xaa3333), 'veh');
    if (!glassMat) glassMat = new THREE.MeshStandardMaterial({ color: 0x1a2630, transparent: true, opacity: 0.55, depthWrite: false, roughness: 0.08, metalness: 0.6 });
    add(B.gl, glassMat, 'glass');
  }
}

export function makeVehicleMesh(model, color) {
  const g = T[model].clone(true);
  if (color != null) { const m = vehMat(color); g.traverse(o => { if (o.isMesh && o.userData.veh) o.material = m; }); }
  const wheels = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr', 'wheel_f', 'wheel_r'].map(n => g.getObjectByName(n)).filter(Boolean);
  // everything except the wheels goes into a "chassis" group so the body can lean / pitch on its suspension
  const chassis = new THREE.Group(); chassis.name = 'chassis';
  for (const c of [...g.children]) if (!wheels.includes(c)) chassis.add(c);
  g.add(chassis);
  return { group: g, chassis, wheels, doors: [g.getObjectByName('door_l'), g.getObjectByName('door_r')], rotorMain: g.getObjectByName('rotor_main'), rotorTail: g.getObjectByName('rotor_tail'), prop: g.getObjectByName('propeller') };
}
