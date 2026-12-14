// Hängvind – material, modeller (procedurella + GLB), HDRI och ljud.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Fyll i med nedladdade filer. Saknas en fil används den procedurella reserven.
const PH = 'assets/polyhaven-textures/', PK = 'assets/kenney-pirate-kit/', FK = 'assets/kenney-furniture-kit/', SK = 'assets/kenney-space-kit/', SND = 'assets/kenney-interface-sounds/';
const tex = (id, repeat = 1, tint) => ({ dir: PH, map: id + '_diff_1k.jpg', normal: id + '_nor_1k.jpg', rough: id + '_rough_1k.jpg', repeat, tint });
export const MANIFEST = {
  sky: 'assets/polyhaven-sky/belfast_sunset_puresky_2k.hdr',
  textures: { wood: tex('wood_planks', 1), rust: tex('rust_coarse_01', 1), stone: tex('brushed_concrete', 1), ground: tex('gravel_concrete', 120, 0xb0a090), metal: tex('metal_plate', 1), yellow: tex('metal_plate', 1, 0xf0c040), paint: tex('rust_coarse_01', 1, 0xff8060) },
  models: {
    crate: { url: PK + 'crate.glb' }, barrel: { url: PK + 'barrel.glb' },
    plank: { url: PK + 'platform-planks.glb' }, deck: { url: PK + 'platform.glb' },
    boat: { url: PK + 'boat-row-large.glb' }, dock: { url: PK + 'structure-platform-dock-small.glb' }, wreck: { url: PK + 'ship-wreck.glb' },
    table: { url: FK + 'table.obj' }, sofa: { url: FK + 'loungeSofa.obj' }, shelf: { url: FK + 'bookcaseOpen.obj' },
    box: { url: FK + 'cardboardBoxClosed.obj' }, bed: { url: FK + 'bedDouble.obj' },
    scaffold: { url: SK + 'metalStructure.obj' }, pipe: { url: SK + 'pipeStraight.obj' },
    mast: { url: PK + 'mast.glb' }, chest: { url: PK + 'chest.glb' }, cannon: { url: PK + 'cannon.glb' }, shipsmall: { url: PK + 'ship-small.glb' },
    tower: { url: PK + 'tower-complete-small.glb' }, rocksa: { url: PK + 'rocks-a.glb' }, structure: { url: PK + 'structure-platform.glb' },
    fridge: { url: FK + 'kitchenFridge.obj' }, washer: { url: FK + 'washerDryerStacked.obj' }, bookwide: { url: FK + 'bookcaseClosedWide.obj' },
    bench: { url: FK + 'bench.obj' }, chair: { url: FK + 'chair.obj' }, trash: { url: FK + 'trashcan.obj' }, desk: { url: FK + 'deskCorner.obj' },
    tableround: { url: FK + 'tableRound.obj' }, coatrack: { url: FK + 'coatRackStanding.obj' },
    rockstall: { url: SK + 'rocksTall.obj' }, barrelbig: { url: SK + 'barrelLarge.obj' }, frame: { url: SK + 'frameHigh.obj' },
    cross: { url: SK + 'metalStructureCross.obj' }, stairs: { url: SK + 'stairs.obj' }, pipecorner: { url: SK + 'pipeCorner.obj' },
    cannonmob: { url: PK + 'cannon-mobile.glb' }, paddle: { url: PK + 'tool-paddle.glb' }, bottle: { url: PK + 'bottle-large.glb' }, cratebottles: { url: PK + 'crate-bottles.glb' },
    fence: { url: PK + 'structure-fence.glb' }, rowboat: { url: PK + 'boat-row-small.glb' }, palm: { url: PK + 'palm-straight.glb' }, palmbend: { url: PK + 'palm-bend.glb' },
    palmbig: { url: PK + 'palm-detailed-bend.glb' }, sandrocks: { url: PK + 'rocks-sand-a.glb' }, flag: { url: PK + 'flag-high.glb' }, pirateship: { url: PK + 'ship-pirate-small.glb' },
    towerbase: { url: PK + 'tower-base.glb' }, castlewall: { url: PK + 'castle-wall.glb' }, platsmall: { url: PK + 'structure-platform-small.glb' },
    dryer: { url: FK + 'dryer.obj' }, stove: { url: FK + 'kitchenStove.obj' }, tvold: { url: FK + 'televisionVintage.obj' }, minifridge: { url: FK + 'kitchenFridgeSmall.obj' },
    radio: { url: FK + 'radio.obj' }, boxopen: { url: FK + 'cardboardBoxOpen.obj' }, lounge: { url: FK + 'loungeChair.obj' }, sofalong: { url: FK + 'loungeSofaLong.obj' },
    bunk: { url: FK + 'bedBunk.obj' }, cabinet: { url: FK + 'kitchenCabinet.obj' }, kbar: { url: FK + 'kitchenBar.obj' }, tv: { url: FK + 'televisionModern.obj' },
    lamp: { url: FK + 'lampRoundFloor.obj' }, plant: { url: FK + 'pottedPlant.obj' }, books: { url: FK + 'books.obj' }, bathtub: { url: FK + 'bathtub.obj' },
    toilet: { url: FK + 'toilet.obj' }, speaker: { url: FK + 'speaker.obj' }, laptop: { url: FK + 'laptop.obj' }, screen: { url: FK + 'computerScreen.obj' },
    stool: { url: FK + 'stoolBar.obj' }, fan: { url: FK + 'ceilingFan.obj' }, bear: { url: FK + 'bear.obj' }, rug: { url: FK + 'rugRound.obj' },
    pillow: { url: FK + 'pillow.obj' }, pillowlong: { url: FK + 'pillowLong.obj' },
    sbarrel: { url: SK + 'barrel.obj' }, framelow: { url: SK + 'frameLow.obj' }, structbottom: { url: SK + 'metalStructureBottom.obj' }, pipesplit: { url: SK + 'pipeSplit.obj' },
    piperamp: { url: SK + 'pipeRamp.obj' }, pipestand: { url: SK + 'pipeStand.obj' }, mfence: { url: SK + 'metalFence.obj' }, stairslong: { url: SK + 'stairsLong.obj' },
    console: { url: SK + 'consoleScreen.obj' }, oretall: { url: SK + 'rocksTallOre.obj' }, ore: { url: SK + 'rocksOre.obj' }, craft1: { url: SK + 'spaceCraft1.obj' },
    craft2: { url: SK + 'spaceCraft2.obj' }, craft4: { url: SK + 'spaceCraft4.obj' }, craft6: { url: SK + 'spaceCraft6.obj' }, station: { url: SK + 'station.obj' },
    dish: { url: SK + 'satelliteDishLarge.obj' }, astronaut: { url: SK + 'astronaut.obj' }, robot: { url: SK + 'robot.obj' }, alien: { url: SK + 'alien.obj' },
    meteorhalf: { url: SK + 'meteorHalf.obj' }, rocksmall: { url: SK + 'rocksSmall.obj' }, portal: { url: SK + 'portal.obj' },
    rock: { url: SK + 'meteorFull.obj' }, satellite: { url: SK + 'spaceCraft3.obj' }, panel: { url: SK + 'metalTileLarge.obj' },
  },
  sounds: {
    touch_wood_1: SND + 'drop_001.ogg', touch_wood_2: SND + 'drop_002.ogg', touch_soft_1: SND + 'drop_003.ogg', touch_stone_1: SND + 'drop_004.ogg',
    touch_metal_1: SND + 'scratch_002.ogg', touch_ice_1: SND + 'glass_002.ogg', grip: SND + 'select_002.ogg',
    checkpoint: SND + 'confirmation_001.ogg', finish: SND + 'confirmation_004.ogg', respawn: SND + 'error_004.ogg',
  },
};

const V3 = THREE.Vector3;
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cyl = (r, h, seg = 12, x = 0, y = 0, z = 0) => new THREE.CylinderGeometry(r, r, h, seg).translate(x, y, z);

const MATS = {
  wood:   { color: 0x9a6a3c, roughness: 0.85 },
  dark:   { color: 0x5b3b22, roughness: 0.9 },
  rust:   { color: 0x8a5232, roughness: 0.7, metalness: 0.5 },
  paint:  { color: 0xc8553d, roughness: 0.6, metalness: 0.2 },
  stone:  { color: 0xb8b2a6, roughness: 0.9 },
  fabric: { color: 0x2f8f8a, roughness: 1 },
  metal:  { color: 0x9aa3ad, roughness: 0.35, metalness: 0.85 },
  yellow: { color: 0xe8b53a, roughness: 0.5, metalness: 0.3 },
  cloud:  { color: 0xffffff, roughness: 1, emissive: 0x8a96a8, emissiveIntensity: 0.35 },
  ice:    { color: 0xa6dcff, roughness: 0.12, metalness: 0.1, emissive: 0x2a6f9a, emissiveIntensity: 0.4 },
  solar:  { color: 0x1d2a6b, roughness: 0.25, metalness: 0.8, emissive: 0x0a1550, emissiveIntensity: 0.5 },
  rock:   { color: 0x6d6760, roughness: 0.95 },
  ground: { color: 0x7d6b55, roughness: 1 },
  accent: { color: 0x40f0e0, emissive: 0x40f0e0, emissiveIntensity: 2, roughness: 0.4 },
  balloon:{ color: 0xf07f4f, roughness: 0.55 },
};

// Procedurella former: [geometri, materialnamn]
const PROC = {
  pad: () => [[box(1, 0.3, 1), 'stone'], [box(1.04, 0.06, 1.04, 0, 0.1, 0), 'accent']],
  crate: () => [[box(1, 1, 1), 'wood'], [box(1.02, 0.12, 1.02, 0, 0.44, 0), 'dark'], [box(1.02, 0.12, 1.02, 0, -0.44, 0), 'dark']],
  barrel: () => [[cyl(0.45, 1.1, 14), 'rust'], [cyl(0.47, 0.08, 14, 0, 0.3), 'dark'], [cyl(0.47, 0.08, 14, 0, -0.3), 'dark']],
  scrap: () => [[box(1.8, 0.6, 1), 'rust'], [box(0.9, 0.45, 0.9, 0.2, 0.5, 0), 'paint'], [cyl(0.22, 0.2, 10, 0.6, -0.35, 0.5).rotateX(Math.PI / 2), 'dark']],
  deck: () => [[box(3, 0.25, 1.6), 'wood'], [box(3, 0.3, 0.08, 0, 0.27, 0.76), 'dark'], [box(3, 0.3, 0.08, 0, 0.27, -0.76), 'dark']],
  plank: () => [[box(2, 0.12, 0.4), 'wood']],
  table: () => [[box(1.6, 0.1, 1, 0, 0.7, 0), 'wood'], ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => [box(0.1, 0.7, 0.1, a * 0.7, 0.3, b * 0.4), 'dark'])],
  sofa: () => [[box(2, 0.45, 0.9), 'fabric'], [box(2, 0.5, 0.2, 0, 0.47, -0.35), 'fabric'], [box(0.2, 0.3, 0.9, -0.9, 0.35, 0), 'fabric'], [box(0.2, 0.3, 0.9, 0.9, 0.35, 0), 'fabric']],
  shelf: () => [[box(1.4, 0.06, 0.45, 0, 0.9, 0), 'wood'], [box(1.4, 0.06, 0.45, 0, 0.3, 0), 'wood'], [box(1.4, 0.06, 0.45, 0, -0.3, 0), 'wood'], [box(0.06, 1.8, 0.45, -0.7, 0, 0), 'dark'], [box(0.06, 1.8, 0.45, 0.7, 0, 0), 'dark']],
  scaffold: () => [[box(2, 0.08, 1.2, 0, 0.9, 0), 'wood'], ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => [cyl(0.04, 1.8, 8, a * 0.95, 0, b * 0.55), 'yellow']), [cyl(0.03, 2, 8, 0, 0.2, 0.55).rotateZ(Math.PI / 2), 'yellow']],
  pipe: () => [[cyl(0.25, 3, 14).rotateZ(Math.PI / 2), 'metal'], [cyl(0.3, 0.12, 14, 1.4).rotateZ(Math.PI / 2), 'rust'], [cyl(0.3, 0.12, 14, -1.4).rotateZ(Math.PI / 2), 'rust']],
  beam: () => [[box(3, 0.06, 0.4, 0, 0.17, 0), 'paint'], [box(3, 0.06, 0.4, 0, -0.17, 0), 'paint'], [box(3, 0.3, 0.06), 'paint']],
  cloud: () => [[new THREE.IcosahedronGeometry(1, 2).scale(1.6, 0.55, 1.1), 'cloud'], [new THREE.IcosahedronGeometry(0.8, 2).scale(1, 0.6, 1).translate(0.9, 0.25, 0.2), 'cloud'], [new THREE.IcosahedronGeometry(0.7, 2).scale(1, 0.6, 1).translate(-0.8, 0.2, -0.2), 'cloud']],
  balloon: () => [[new THREE.SphereGeometry(0.9, 16, 12).translate(0, 1.7, 0), 'balloon'], [box(0.8, 0.5, 0.8), 'wood'], ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => [cyl(0.015, 1.1, 4, a * 0.35, 0.75, b * 0.35), 'dark'])],
  iceslab: () => [[new THREE.CylinderGeometry(1, 0.85, 0.4, 6), 'ice'], [new THREE.ConeGeometry(0.85, 0.7, 6).rotateX(Math.PI).translate(0, -0.55, 0), 'ice']],
  crystal: () => [[new THREE.OctahedronGeometry(0.6).scale(1, 2.2, 1), 'ice'], [new THREE.OctahedronGeometry(0.35).scale(1, 2, 1).translate(0.5, -0.4, 0.2), 'ice']],
  panel: () => [[box(2.4, 0.06, 1.2), 'solar'], [box(2.5, 0.1, 0.08, 0, 0, 0.62), 'metal'], [box(2.5, 0.1, 0.08, 0, 0, -0.62), 'metal']],
  satellite: () => [[box(0.9, 0.9, 0.9), 'metal'], [box(1.6, 0.05, 0.8, 1.3, 0, 0), 'solar'], [box(1.6, 0.05, 0.8, -1.3, 0, 0), 'solar'], [cyl(0.05, 0.8, 6, 0, 0.8, 0), 'metal']],
  rock: () => [[new THREE.DodecahedronGeometry(0.9, 0).scale(1.3, 0.6, 1), 'rock']],
  container: () => [[box(2.4, 6, 2.4), 'rust'], ...[-2.2, -1.1, 0, 1.1, 2.2].map(y => [box(2.5, 0.12, 2.5, 0, y, 0), 'paint'])],
  rod: () => [[cyl(0.5, 4, 10).rotateZ(Math.PI / 2), 'dark']],
  icebar: () => [[new THREE.OctahedronGeometry(1).scale(2.2, 0.3, 0.3), 'ice']],
  pole: () => [[cyl(0.5, 1, 12), 'yellow']],
  tire: () => [[new THREE.TorusGeometry(0.6, 0.25, 8, 16).rotateX(Math.PI / 2), 'dark']],
  pallet: () => [...[-0.45, 0, 0.45].map(z => [box(1.2, 0.1, 0.25, 0, 0.12, z), 'wood']), ...[-0.5, 0, 0.5].map(x => [box(0.12, 0.14, 1.1, x, 0, 0), 'dark'])],
  car: () => [[box(3.6, 0.8, 1.7), 'paint'], [box(1.9, 0.6, 1.5, -0.2, 0.7, 0), 'metal'], ...[[-1.2, -0.8], [1.2, -0.8], [-1.2, 0.8], [1.2, 0.8]].map(([x, z]) => [cyl(0.35, 0.25, 12, x, -0.4, z).rotateX(Math.PI / 2), 'dark'])],
  kite: () => [[new THREE.OctahedronGeometry(1, 0).scale(1, 0.06, 1.4), 'balloon'], [cyl(0.04, 2.4, 6).rotateX(Math.PI / 2), 'dark'], [cyl(0.04, 2, 6).rotateZ(Math.PI / 2), 'dark']],
  zeppelin: () => [[new THREE.SphereGeometry(1, 20, 12).scale(4, 1.2, 1.2), 'balloon'], [box(1.6, 0.6, 0.8, 0, -1.4, 0), 'wood'], [box(0.8, 1.2, 0.08, -3.6, 0.3, 0), 'paint']],
  icecube: () => [[box(1, 1, 1), 'ice']],
  cluster: () => [0, 1, 2, 3, 4].map(i => [new THREE.OctahedronGeometry(0.4 + i * 0.08).scale(1, 2.4, 1).rotateZ((i - 2) * 0.35).rotateX((i % 2 - 0.5) * 0.5).translate((i - 2) * 0.35, 0.3 + (i % 3) * 0.15, (i % 2) * 0.3), 'ice']),
  icering: () => [[new THREE.TorusGeometry(1.2, 0.22, 8, 24), 'ice']],
  shard: () => [[new THREE.ConeGeometry(0.6, 4, 5), 'ice']],
};
const KIND_OPTS = {
  plank: { stretch: true, grip: true }, pipe: { stretch: true, grip: true, sound: 'metal' }, beam: { stretch: true, grip: true, sound: 'metal' },
  scaffold: { grip: true, sound: 'metal' }, deck: { grip: true }, panel: { grip: true, sound: 'metal' }, satellite: { sound: 'metal' },
  tire: { grip: true, sound: 'soft' }, pallet: { grip: true }, car: { sound: 'metal' }, kite: { grip: true, sound: 'soft' }, zeppelin: { sound: 'soft' },
  icecube: { sound: 'ice' }, cluster: { sound: 'ice' }, icering: { grip: true, sound: 'ice' }, shard: { grip: true, sound: 'ice' },
  paddle: { grip: true }, fence: { grip: true }, mfence: { grip: true, sound: 'metal' }, palm: { grip: true }, palmbend: { grip: true }, palmbig: { grip: true },
  lamp: { grip: true, sound: 'metal' }, flag: { grip: true }, pipestand: { grip: true, sound: 'metal' }, piperamp: { sound: 'metal' }, pipesplit: { grip: true, sound: 'metal' },
  pillow: { sound: 'soft' }, pillowlong: { sound: 'soft' }, bear: { sound: 'soft' }, rug: { sound: 'soft' }, lounge: { sound: 'soft' }, sofalong: { sound: 'soft' },
  station: { sound: 'metal' }, dish: { sound: 'metal' }, craft1: { sound: 'metal' }, craft2: { sound: 'metal' }, craft4: { sound: 'metal' }, craft6: { sound: 'metal' },
  ore: { sound: 'stone' }, oretall: { sound: 'stone' }, rocksmall: { sound: 'stone' }, meteorhalf: { sound: 'stone' }, sandrocks: { sound: 'stone' }, castlewall: { sound: 'stone' }, towerbase: { sound: 'stone' },
  container: { sound: 'metal' }, rod: { grip: true }, icebar: { grip: true, sound: 'ice' }, pole: { grip: true, sound: 'metal' },
  mast: { grip: true }, coatrack: { grip: true }, frame: { grip: true, sound: 'metal' }, cross: { grip: true, sound: 'metal' },
  stairs: { sound: 'metal' }, pipecorner: { grip: true, sound: 'metal' }, barrelbig: { sound: 'metal' }, cannon: { sound: 'metal' },
  rockstall: { sound: 'stone' }, rocksa: { sound: 'stone' }, tower: { sound: 'stone' }, fridge: { sound: 'metal' }, washer: { sound: 'metal' },
  boat: { grip: true }, dock: { grip: true }, wreck: { grip: true }, box: { sound: 'soft' }, bed: { sound: 'soft' },
  barrel: { sound: 'metal' }, scrap: { sound: 'metal' }, cloud: { sound: 'soft' }, balloon: { sound: 'soft' }, sofa: { sound: 'soft' },
  iceslab: { sound: 'ice' }, crystal: { sound: 'ice' }, rock: { sound: 'stone' }, pad: { sound: 'stone' },
};

// Slå ihop delar per material och centrera kring bounding boxens mitt.
function buildParts(list) {
  const bbox = new THREE.Box3();
  for (const [g] of list) { g.computeBoundingBox(); bbox.union(g.boundingBox); }
  const c = bbox.getCenter(new V3()), size = bbox.getSize(new V3());
  const byMat = new Map();
  for (const [g, m] of list) {
    let geo = g.index ? g.toNonIndexed() : g;
    geo.translate(-c.x, -c.y, -c.z);
    if (!byMat.has(m)) byMat.set(m, []);
    byMat.get(m).push(geo);
  }
  const parts = [];
  for (const [mat, geos] of byMat) {
    const names = Object.keys(geos[0].attributes).filter(a => geos.every(g => g.attributes[a]));
    for (const g of geos) for (const a of Object.keys(g.attributes)) if (!names.includes(a)) g.deleteAttribute(a);
    for (const g of geos) g.morphAttributes = {};
    let merged = geos.length > 1 ? mergeGeometries(geos) : geos[0];
    if (!merged) merged = geos[0];
    merged.computeBoundingSphere();
    parts.push({ geometry: merged, material: mat });
  }
  return { parts, size };
}

// Formföljande kollision: voxla modellens trianglar, fyll det inneslutna, slå ihop till få boxar.
export function computeBoxes(parts, size, maxBoxes = 24) {
  for (const N of [12, 10, 8, 6, 4]) {
    const cs = Math.max(size.x, size.y, size.z) / N;
    const nx = Math.max(1, Math.ceil(size.x / cs - 0.15)), ny = Math.max(1, Math.ceil(size.y / cs - 0.15)), nz = Math.max(1, Math.ceil(size.z / cs - 0.15));
    const sx = size.x / nx, sy = size.y / ny, sz = size.z / nz;
    const id = (i, j, k) => i + nx * (j + ny * k);
    const grid = new Uint8Array(nx * ny * nz);
    const mark = (x, y, z) => {
      const i = Math.min(nx - 1, Math.max(0, Math.floor((x + size.x / 2) / sx)));
      const j = Math.min(ny - 1, Math.max(0, Math.floor((y + size.y / 2) / sy)));
      const k = Math.min(nz - 1, Math.max(0, Math.floor((z + size.z / 2) / sz)));
      grid[id(i, j, k)] = 1;
    };
    const step = Math.min(sx, sy, sz) * 0.45;
    for (const { geometry } of parts) {
      const a = geometry.attributes.position.array;
      for (let t = 0; t + 8 < a.length; t += 9) {
        const ax = a[t], ay = a[t + 1], az = a[t + 2], bx = a[t + 3] - ax, by = a[t + 4] - ay, bz = a[t + 5] - az, cx = a[t + 6] - ax, cy = a[t + 7] - ay, cz = a[t + 8] - az;
        const n = Math.min(60, Math.max(1, Math.ceil(Math.max(Math.hypot(bx, by, bz), Math.hypot(cx, cy, cz), Math.hypot(cx - bx, cy - by, cz - bz)) / step)));
        for (let u = 0; u <= n; u++) for (let v = 0; u + v <= n; v++) mark(ax + (bx * u + cx * v) / n, ay + (by * u + cy * v) / n, az + (bz * u + cz * v) / n);
      }
    }
    // Fyll insidan: allt som inte nås utifrån räknas som massivt.
    const out = new Uint8Array(grid.length), stack = [];
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if ((i === 0 || j === 0 || k === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1) && !grid[id(i, j, k)]) { out[id(i, j, k)] = 1; stack.push(i, j, k); }
    }
    while (stack.length) {
      const k = stack.pop(), j = stack.pop(), i = stack.pop();
      for (const [di, dj, dk] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const a2 = i + di, b2 = j + dj, c2 = k + dk;
        if (a2 < 0 || b2 < 0 || c2 < 0 || a2 >= nx || b2 >= ny || c2 >= nz) continue;
        const q = id(a2, b2, c2);
        if (!grid[q] && !out[q]) { out[q] = 1; stack.push(a2, b2, c2); }
      }
    }
    const solid = q => !out[q];
    // Girig sammanslagning till boxar
    const used = new Uint8Array(grid.length), boxes = [];
    const free = (i, j, k) => solid(id(i, j, k)) && !used[id(i, j, k)];
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (!free(i, j, k)) continue;
      let i2 = i; while (i2 + 1 < nx && free(i2 + 1, j, k)) i2++;
      let j2 = j; grow: while (j2 + 1 < ny) { for (let x = i; x <= i2; x++) if (!free(x, j2 + 1, k)) break grow; j2++; }
      let k2 = k; growz: while (k2 + 1 < nz) { for (let y = j; y <= j2; y++) for (let x = i; x <= i2; x++) if (!free(x, y, k2 + 1)) break growz; k2++; }
      for (let z = k; z <= k2; z++) for (let y = j; y <= j2; y++) for (let x = i; x <= i2; x++) used[id(x, y, z)] = 1;
      boxes.push({
        c: new V3((i + i2 + 1) / 2 * sx - size.x / 2, (j + j2 + 1) / 2 * sy - size.y / 2, (k + k2 + 1) / 2 * sz - size.z / 2),
        h: new V3((i2 - i + 1) * sx / 2, (j2 - j + 1) * sy / 2, (k2 - k + 1) * sz / 2),
      });
    }
    if (boxes.length <= maxBoxes || N === 4) return boxes;
  }
}

// Ersätt enfärgade material med färg per vertex + ett delat material => en del per föremål = färre draw calls.
function vcify(list, vcMat) {
  for (const e of list) {
    const [g, m] = e;
    if (m.map || (m.emissive && m.emissive.getHex() !== 0) || m.metalness > 0.4 || m.transparent) continue;
    const n = g.attributes.position.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = m.color.r; arr[i * 3 + 1] = m.color.g; arr[i * 3 + 2] = m.color.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    e[1] = vcMat;
  }
  return list;
}

export class Assets {
  constructor(renderer) {
    this.renderer = renderer;
    this.vcMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.05 });
    this.mats = {}; this.kinds = {}; this.soundData = {}; this.env = null; this.sky = null;
    const draco = new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
    const ktx2 = new KTX2Loader().setTranscoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/basis/').detectSupport(renderer);
    this.gltf = new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx2);
    this.tex = new THREE.TextureLoader();
  }

  async load(progress = () => {}) {
    const maxAniso = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    const loadTex = (url, srgb, rep) => new Promise(res => this.tex.load(url, t => {
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = maxAniso; res(t);
    }, undefined, () => res(null)));
    progress('Material…');
    await Promise.all(Object.entries(MATS).map(async ([name, p]) => {
      const m = new THREE.MeshStandardMaterial(p);
      const t = MANIFEST.textures[name];
      if (t) {
        const rep = t.repeat || 1;
        const [map, nrm, rough] = await Promise.all([
          t.map ? loadTex(t.dir + t.map, true, rep) : null,
          t.normal ? loadTex(t.dir + t.normal, false, rep) : null,
          t.rough ? loadTex(t.dir + t.rough, false, rep) : null]);
        if (map) { m.map = map; m.color.set(t.tint || 0xffffff); }
        if (nrm) m.normalMap = nrm;
        if (rough) { m.roughnessMap = rough; m.roughness = 1; }
      }
      this.mats[name] = m;
    }));
    for (const [k, fn] of Object.entries(PROC)) {
      const { parts, size } = buildParts(vcify(fn().map(([g, m]) => [g, this.mats[m]]), this.vcMat));
      this.kinds[k] = { parts, size, boxes: computeBoxes(parts, size), ...(KIND_OPTS[k] || {}) };
    }
    progress('Modeller…');
    const conv = new Map(); // Phong (OBJ/MTL) -> Standard, delas mellan modeller
    const toStd = m => {
      if (m.isMeshStandardMaterial) return m;
      const key = m.color.getHexString() + (m.map ? m.map.uuid : '');
      if (!conv.has(key)) conv.set(key, new THREE.MeshStandardMaterial({ color: m.color, map: m.map || null, roughness: 0.75, metalness: 0.05 }));
      return conv.get(key);
    };
    const loadModel = async url => {
      if (!url.endsWith('.obj')) return (await this.gltf.loadAsync(url)).scene;
      const mtl = await new MTLLoader().loadAsync(url.replace(/\.obj$/, '.mtl'));
      mtl.preload();
      return new OBJLoader().setMaterials(mtl).loadAsync(url);
    };
    await Promise.all(Object.entries(MANIFEST.models).map(([k, def]) => loadModel(def.url).then(root => {
      root.updateMatrixWorld(true);
      const list = [];
      root.traverse(o => {
        if (!o.isMesh) return;
        const g = o.geometry;
        if (Array.isArray(o.material) && g.groups.length > 1) {
          // OBJ med flera material: dela upp per grupp
          for (const gr of g.groups) {
            const sub = g.index ? g.toNonIndexed() : g.clone();
            const part = new THREE.BufferGeometry();
            for (const [a, attr] of Object.entries(sub.attributes)) {
              part.setAttribute(a, new THREE.BufferAttribute(attr.array.slice(gr.start * attr.itemSize, (gr.start + gr.count) * attr.itemSize), attr.itemSize));
            }
            list.push([part.applyMatrix4(o.matrixWorld), toStd(o.material[gr.materialIndex])]);
          }
          return;
        }
        const mat = toStd(Array.isArray(o.material) ? o.material[0] : o.material);
        list.push([g.clone().applyMatrix4(o.matrixWorld), mat]);
      });
      const built = buildParts(vcify(list, this.vcMat));
      this.kinds[k] = { ...(KIND_OPTS[k] || {}), ...built, boxes: computeBoxes(built.parts, built.size), ...def, glb: true };
    }).catch(e => console.warn('Modell saknas, använder reserv:', k, e.message))));
    progress('Ljud…');
    await Promise.all(Object.entries(MANIFEST.sounds).map(([k, url]) =>
      fetch(url).then(r => r.ok ? r.arrayBuffer() : null).then(b => { if (b) this.soundData[k] = b; }).catch(() => {})));
    if (MANIFEST.sky) {
      progress('Himmel…');
      try {
        const hdr = await new RGBELoader().loadAsync(MANIFEST.sky);
        hdr.mapping = THREE.EquirectangularReflectionMapping;
        const pm = new THREE.PMREMGenerator(this.renderer);
        this.env = pm.fromEquirectangular(hdr).texture;
        this.sky = hdr; pm.dispose();
      } catch (e) { console.warn('HDRI saknas', e); }
    }
  }

  // Fristående objekt (för rörliga plattformar).
  instance(kind) {
    const g = new THREE.Group();
    for (const p of this.kinds[kind].parts) {
      const m = new THREE.Mesh(p.geometry, p.material);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
    return g;
  }

  beacon(color = 0xffa040, scale = 1) {
    const g = new THREE.Group();
    const beamMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35 * scale, 0.6 * scale, 60, 12, 1, true).translate(0, 30, 0), beamMat);
    const ringMat = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.1 * scale, 0.05 * scale, 8, 48), ringMat);
    ring.position.y = 1.3 * scale;
    g.add(beam, ring);
    g.userData = { ring, beamMat, ringMat };
    return g;
  }
}
