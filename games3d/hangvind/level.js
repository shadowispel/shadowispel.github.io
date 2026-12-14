// Hängvind – seedad bangenerering, zoner, checkpoints, instancing.
import * as THREE from 'three';
import { Collider, World } from './locomotion.js';

const V3 = THREE.Vector3;
export const TOP = 1600;
// Varje zon har föremål i fyra roller:
// flat = att stå/landa på, tall = torn att klättra upp för, bar = smala stänger att hänga i, small = små hopp-punkter.
// weights = vilka sektioner zonen gillar, landmark = ett jättestort föremål vid sidan av banan.
export const ZONES = [
  { name: 'Skrotgården', y0: 0, fog: 0xc9a98e, landmark: 'car',
    flat: ['scrap', 'car', 'structure', 'pallet', 'stove'], tall: ['container', 'tower', 'minifridge', 'dryer'], bar: ['beam', 'rod'],
    small: ['barrel', 'chest', 'crate', 'tire', 'tvold', 'radio', 'sbarrel', 'boxopen'],
    deco: ['scrap', 'car', 'tire', 'container', 'dryer', 'stove', 'tvold', 'rocksa', 'pallet'],
    weights: { steps: 3, zigzag: 2, tower: 1.5, jumps: 1, pole: 1, field: 2, ramps: 1.5 } },
  { name: 'Driftdäcket', y0: 170, fog: 0xc2b6b4, landmark: 'pirateship',
    flat: ['deck', 'dock', 'boat', 'structure', 'rowboat', 'platsmall'], tall: ['mast', 'tower', 'palm', 'palmbend', 'flag'], bar: ['plank', 'rod'],
    small: ['barrel', 'chest', 'cannon', 'cannonmob', 'cratebottles', 'bottle', 'sandrocks'],
    deco: ['wreck', 'pirateship', 'shipsmall', 'palmbig', 'rowboat', 'castlewall', 'towerbase'],
    weights: { steps: 1.5, jumps: 2, bars: 1.5, movers: 1.5, tower: 1, leap: 0.7, swings: 2, ramps: 1.5 } },
  { name: 'Vardagsrymden', y0: 380, fog: 0xb8b0c4, landmark: 'bear',
    flat: ['table', 'tableround', 'bed', 'sofa', 'desk', 'sofalong', 'rug', 'bathtub', 'kbar', 'lounge'],
    tall: ['shelf', 'bookwide', 'fridge', 'washer', 'bunk', 'lamp', 'plant', 'speaker'], bar: ['rod'],
    small: ['box', 'chair', 'trash', 'books', 'laptop', 'stool', 'toilet', 'tv', 'screen', 'pillow', 'boxopen', 'radio'],
    deco: ['sofa', 'bed', 'fridge', 'chair', 'coatrack', 'bear', 'fan', 'lamp', 'plant', 'tv', 'bathtub'],
    weights: { tower: 3, steps: 1, zigzag: 1.5, jumps: 1.5, bars: 1, ladder: 1.5, field: 1.5 } },
  { name: 'Ställningen', y0: 600, fog: 0xa8aebd, landmark: 'structbottom',
    flat: ['scaffold', 'stairs', 'stairslong', 'framelow', 'platsmall'], tall: ['frame', 'cross', 'pipestand', 'structbottom', 'piperamp'], bar: ['pipe', 'beam', 'mfence'],
    small: ['barrelbig', 'pipecorner', 'pipesplit', 'sbarrel', 'console'],
    deco: ['scaffold', 'cross', 'pipecorner', 'frame', 'piperamp', 'structbottom'],
    weights: { bars: 3, pole: 2, tower: 1.5, jumps: 1, zigzag: 1, ladder: 2.5, ramps: 2 } },
  { name: 'Molnfältet', y0: 840, fog: 0xd8d4d8, landmark: 'zeppelin',
    flat: ['cloud', 'pillowlong', 'kite'], tall: ['balloon'], bar: ['rod', 'kite'], small: ['balloon', 'cloud', 'pillow'],
    deco: ['cloud', 'balloon', 'kite', 'zeppelin'],
    weights: { movers: 3, leap: 2, jumps: 2, zigzag: 1, steps: 0.5, swings: 2.5, carousel: 2, field: 1.5 } },
  { name: 'Kristallspiran', y0: 1080, fog: 0x9cc0d8, landmark: 'cluster',
    flat: ['iceslab', 'icecube'], tall: ['crystal', 'shard', 'cluster', 'oretall'], bar: ['icebar'], small: ['crystal', 'icecube', 'cluster', 'icering', 'ore'],
    deco: ['crystal', 'cluster', 'shard', 'icering', 'ore'],
    weights: { tower: 2.5, zigzag: 2, pole: 1.5, bars: 1.5, jumps: 1, field: 2, ramps: 1.5, carousel: 1 } },
  { name: 'Omloppsskrot', y0: 1320, fog: 0x202848, landmark: 'portal',
    flat: ['panel', 'rock', 'meteorhalf', 'craft1', 'craft4'], tall: ['rockstall', 'satellite', 'station', 'dish', 'oretall'], bar: ['pipe', 'beam', 'mfence'],
    small: ['barrelbig', 'rock', 'rocksmall', 'astronaut', 'robot', 'alien', 'sbarrel', 'console'],
    deco: ['satellite', 'rock', 'craft2', 'craft6', 'station', 'dish', 'portal', 'meteorhalf'],
    weights: { movers: 2.5, leap: 2, bars: 2, jumps: 2, tower: 1, carousel: 2, field: 2, swings: 1.5 } },
];
// Storlek i meter (största mått) per föremål. Möblerna är jättestora – ett vardagsrum för jättar.
export const REAL = {
  crate: 1.7, barrel: 1.5, scrap: 2.6, chest: 1.3, cannon: 1.9, rocksa: 3.5, structure: 3.2, container: 6, tower: 7,
  deck: 3.6, dock: 3, boat: 3.6, plank: 3, mast: 7, shipsmall: 9, wreck: 10,
  table: 4.2, tableround: 3.6, bed: 4.6, sofa: 4.2, desk: 4.2, chair: 2.8, box: 2.2, trash: 2.2,
  shelf: 6, bookwide: 5.5, fridge: 6, washer: 6, coatrack: 6,
  scaffold: 3.4, stairs: 3.6, frame: 5, cross: 4.5, barrelbig: 2.4, pipecorner: 3.2,
  cloud: 4, balloon: 3.6, iceslab: 2.6, crystal: 5,
  panel: 4.2, rock: 3.4, rockstall: 6, satellite: 5.5, pad: 4.5, pole: 12,
  tire: 1.6, pallet: 1.7, car: 4, kite: 2.8, zeppelin: 9, icecube: 1.7, cluster: 3.5, icering: 3, shard: 4.5,
  cannonmob: 1.9, bottle: 1.2, cratebottles: 1.4, fence: 2.5, rowboat: 3, palm: 6, palmbend: 6, palmbig: 6, sandrocks: 3,
  flag: 4.5, pirateship: 10, towerbase: 3, castlewall: 4.5, platsmall: 2.6,
  dryer: 3.5, stove: 2.6, tvold: 1.6, minifridge: 4, radio: 1.3, boxopen: 2, lounge: 3.5, sofalong: 4.5, bunk: 6, cabinet: 3,
  kbar: 3.2, tv: 3.4, lamp: 6, plant: 5, books: 1.1, bathtub: 4.5, toilet: 2.4, speaker: 5, laptop: 2, screen: 2.4, stool: 2.6,
  fan: 4, bear: 4, rug: 4.5, pillow: 1.8, pillowlong: 3.6,
  sbarrel: 1.4, framelow: 4, structbottom: 4.5, pipesplit: 3.5, piperamp: 5, pipestand: 5, mfence: 3.5, stairslong: 5, console: 2.5,
  oretall: 5.5, ore: 3.5, craft1: 6, craft2: 6, craft4: 6, craft6: 6, station: 6, dish: 5.5, astronaut: 1.8, robot: 1.8, alien: 1.8,
  meteorhalf: 4, rocksmall: 3, portal: 7,
};
export const SECTION_NAMES = { steps: 'Trappan', zigzag: 'Sicksacken', tower: 'Tornet', jumps: 'Hoppen', bars: 'Stängerna',
  movers: 'Gungorna', leap: 'Språnget', pole: 'Masten', rest: 'Vilan', ramps: 'Ramperna', ladder: 'Stegen', field: 'Svärmen',
  carousel: 'Karusellen', swings: 'Pendlarna' };
export const zoneIndex = y => { let i = 0; for (let k = 0; k < ZONES.length; k++) if (y >= ZONES[k].y0) i = k; return i; };

export function rng(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = x => Math.max(0, Math.min(1, x));
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const DEG = Math.PI / 180;
// Halva utsträckningen för en roterad plattform längs riktningen h (vinkel i xz-planet).
const extentAlong = (p, h) => {
  if (p.tx || p.tz) { const w = worldHalf(p); return Math.abs(w.x * Math.cos(h)) + Math.abs(w.z * Math.sin(h)); } // lutad: använd hela den lutade formen
  const a = p.dir - h; return Math.abs(p.half.x * Math.cos(a)) + Math.abs(p.half.z * Math.sin(a));
};
// Full rotation: först gir (dir), sedan lutning i föremålets egna axlar.
export const platQuat = (p, out = new THREE.Quaternion()) => out.setFromEuler(new THREE.Euler(p.tx || 0, -p.dir, p.tz || 0, 'YXZ'));
const _m4 = new THREE.Matrix4(), _q4 = new THREE.Quaternion();
// Halva höjden efter lutning (för att toppen ska hamna rätt).
const _wh = new V3();
// Halva storleken på den roterade lådan i världens axlar.
const worldHalf = p => {
  const e = _m4.makeRotationFromQuaternion(platQuat(p, _q4)).elements, h = p.half;
  return _wh.set(Math.abs(e[0]) * h.x + Math.abs(e[4]) * h.y + Math.abs(e[8]) * h.z,
    Math.abs(e[1]) * h.x + Math.abs(e[5]) * h.y + Math.abs(e[9]) * h.z,
    Math.abs(e[2]) * h.x + Math.abs(e[6]) * h.y + Math.abs(e[10]) * h.z);
};
const vHalf = p => (!p.tx && !p.tz) ? p.half.y : worldHalf(p).y;

export function generate(seed, kinds) {
  const R = rng(seed), rand = (a, b) => a + (b - a) * R(), pick = a => a[Math.floor(R() * a.length)];
  const plats = [], cps = [], sections = [];
  const MID_CP_GAP = 30; let lastCpTop = 0;
  const has = k => !!kinds[k];
  const role = (zi, r) => { const l = ZONES[zi][r].filter(has); return l.length ? l : ZONES[zi].flat.filter(has); };

  // Skapa en plattform. size = faktor på REAL, eller {L, T} för stänger (lång, tunn).
  let curD = 0; // svårighet för sektionen som byggs just nu
  const make = (kind, size, dir, raw = false) => {
    const s = kinds[kind].size;
    // Banans föremål är mindre än sin "riktiga" storlek, och ännu mindre när det är svårt.
    if (!size.L && !raw && kind !== 'pad') size *= 0.72 * lerp(1, 0.7, curD);
    let scale, longZ = false;
    if (size.L) {
      longZ = s.z > s.x;
      const long = longZ ? s.z : s.x, cross = longZ ? s.x : s.z;
      scale = longZ ? new V3(size.T / cross, size.T / s.y, size.L / long) : new V3(size.L / long, size.T / s.y, size.T / cross);
    } else {
      const u = (REAL[kind] || 2) * size / Math.max(s.x, s.y, s.z);
      scale = new V3(u, u, u);
    }
    const half = s.clone().multiply(scale).multiplyScalar(0.5);
    return { kind, scale, half, dir, longZ, tx: 0, tz: 0, pos: new V3(), top: 0, mover: null, path: true };
  };
  // Luta ett föremål slumpmässigt (grader).
  const tilt = (p, prob, maxDeg) => {
    if (R() > prob) return p;
    const a = rand(maxDeg * 0.35, maxDeg) * DEG, b = R() * Math.PI * 2;
    p.tx = Math.cos(b) * a; p.tz = Math.sin(b) * a;
    return p;
  };
  const setTop = (p, top) => { p.top = top; p.pos.y = top - vHalf(p); p.zone = zoneIndex(top); };

  const c = { x: 0, z: 0, top: 0, heading: 0, prev: { pos: new V3(), half: new V3(0.5, 0, 0.5), dir: 0, top: 0 } };
  let zone = 0;
  cps.push({ pos: new V3(0, 0, 0), zone: 0, dir: 0 });

  const radius = p => { if (p.tx || p.tz) { const w = worldHalf(p); return Math.max(w.x, w.z); } return Math.max(p.half.x, p.half.z); };
  // Rutnät över alla plattformar så att ny plattform kräver fri luft runt sig (inte bara mot de senaste).
  const GC = 10, grid = new Map(), gkey = (x, y, z) => x + ',' + y + ',' + z;
  const overlaps = (p, ignore) => {
    const gx = Math.floor(p.pos.x / GC), gy = Math.floor(p.pos.y / GC), gz = Math.floor(p.pos.z / GC);
    for (let x = gx - 1; x <= gx + 1; x++) for (let y = gy - 1; y <= gy + 1; y++) for (let z = gz - 1; z <= gz + 1; z++) {
      const cell = grid.get(gkey(x, y, z));
      if (!cell) continue;
      for (const q of cell) {
        if (q === c.prev || q === ignore) continue;
        const vy = Math.abs(q.pos.y - p.pos.y), hy = vHalf(q) + vHalf(p) + 2.4;
        if (vy > hy) continue;
        if (Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) < radius(q) + radius(p) + 1.0) return true;
      }
    }
    return false;
  };
  const push = p => {
    plats.push(p);
    const k = gkey(Math.floor(p.pos.x / GC), Math.floor(p.pos.y / GC), Math.floor(p.pos.z / GC));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(p);
    return p;
  };
  // Placera p längs riktningen h från förra plattformen med kantavståndet gap och höjdskillnaden dy.
  const place = (p, h, gap, dy, from = c.prev, raw = false) => {
    if (!raw) gap = gap * 1.3 + 0.35; // större luckor överallt
    for (let tries = 0; tries < 10; tries++) {
      const hh = h + (tries ? (tries % 2 ? 1 : -1) * Math.ceil(tries / 2) * 0.5 : 0);
      const dist = extentAlong(from, hh) + extentAlong(p, hh) + gap;
      setTop(p, from.top + dy);
      p.pos.x = from.pos.x + Math.cos(hh) * dist; p.pos.z = from.pos.z + Math.sin(hh) * dist;
      if (!overlaps(p) || tries === 9) { p.h = hh; break; }
    }
    push(p);
    c.prev = p; c.top = p.top; c.x = p.pos.x; c.z = p.pos.z;
    return p;
  };
  const MOVES = ['bob', 'slide', 'spin', 'orbit', 'swing'];
  const addMover = (p, d, force, type) => {
    if (!force && R() > lerp(0.0, 0.14, d)) return;
    type = type || (d > 0.65 && R() < 0.25 ? 'tumble' : pick(MOVES));
    p.mover = { type, amp: type === 'bob' ? rand(0.4, lerp(0.8, 1.4, d)) : type === 'swing' ? rand(0.25, lerp(0.4, 0.65, d)) : rand(0.7, lerp(1.2, 2.0, d)),
      w: rand(0.35, lerp(0.6, 0.9, d)) * (type === 'tumble' ? 0.6 : 1), phase: R() * 6.283,
      axis: (p.h ?? c.heading) + Math.PI / 2, spin: rand(0.15, 0.35) * (R() < 0.5 ? -1 : 1), L: rand(3, 5) };
  };
  const drift = a => { c.heading += rand(-a, a); };

  // ----- Sektioner -----
  const S = {
    // Lätt: breda ytor, små kliv. Vila mellan svåra partier.
    steps(zi, d) {
      const n = 4 + Math.floor(R() * 4);
      for (let i = 0; i < n; i++) {
        drift(0.35);
        const p = tilt(make(pick(role(zi, R() < 0.7 ? 'flat' : 'small')), rand(0.8, 1.1), c.heading + rand(-0.5, 0.5)), 0.3, lerp(10, 20, d));
        place(p, c.heading, rand(0.3, lerp(0.8, 1.4, d)), rand(0.4, lerp(0.9, 1.4, d)));
        addMover(p, d * 0.5);
      }
    },
    // Kast över luckor: stora avstånd, ibland nedåt.
    jumps(zi, d) {
      const n = 3 + Math.floor(R() * 3);
      for (let i = 0; i < n; i++) {
        drift(0.5);
        const p = tilt(make(pick(role(zi, 'flat')), rand(0.9, 1.3), c.heading + rand(-0.6, 0.6)), 0.35, lerp(10, 25, d));
        place(p, c.heading, rand(lerp(1.4, 2.2, d), lerp(2.0, 3.1, d)), rand(-0.7, lerp(0.4, 1.0, d)));
        addMover(p, d);
      }
    },
    // Tornet: höga föremål tätt intill varandra, klättra upp via kanterna. Några lutar.
    tower(zi, d) {
      const n = 2 + Math.floor(R() * 3), turn = (R() < 0.5 ? 1 : -1) * rand(0.7, 1.4);
      for (let i = 0; i < n; i++) {
        c.heading += turn;
        const p = tilt(make(pick(role(zi, 'tall')), rand(0.8, 1.2), c.heading + rand(-0.4, 0.4)), 0.5, lerp(6, 16, d));
        place(p, c.heading, rand(0.2, lerp(0.7, 1.3, d)), rand(lerp(0.9, 1.3, d), lerp(1.4, 2.0, d)));
      }
    },
    // Stängerna: tunna stänger i rad över huvudhöjd – häng och svinga dig hand över hand.
    bars(zi, d) {
      const n = 4 + Math.floor(R() * 4), kind = pick(role(zi, 'bar'));
      const space = rand(lerp(0.5, 0.9, d), lerp(0.9, 1.5, d)), wobble = R() < 0.5;
      let rise = 1.7;
      for (let i = 0; i < n; i++) {
        drift(0.12);
        const p = make(kind, { L: rand(2.4, 3.4), T: rand(0.14, 0.24) }, 0);
        p.dir = p.longZ ? c.heading : c.heading + Math.PI / 2; // långsidan tvärs mot färdriktningen
        if (wobble) { if (p.longZ) p.tx = rand(-25, 25) * DEG; else p.tz = rand(-25, 25) * DEG; } // sneda stänger
        place(p, c.heading, space, rise, c.prev, true);
        rise = rand(-0.1, lerp(0.15, 0.45, d));
        if (d > 0.6) addMover(p, d);
      }
      const land = make(pick(role(zi, 'flat')), rand(1, 1.3), c.heading);
      place(land, c.heading, rand(0.4, 1.0), rand(-1.6, -0.9));
    },
    // Sicksack: små hållpunkter som växlar höger/vänster, ofta snett.
    zigzag(zi, d) {
      const n = 5 + Math.floor(R() * 4), side = rand(0.6, 1.0);
      for (let i = 0; i < n; i++) {
        const h = c.heading + (i % 2 ? side : -side);
        const p = tilt(make(pick(role(zi, 'small')), rand(0.7, 1.0), rand(0, 6.28)), 0.55, lerp(15, 35, d));
        place(p, h, rand(lerp(0.5, 1.0, d), lerp(1.1, 2.0, d)), rand(0.5, lerp(1.0, 1.5, d)));
        addMover(p, d * 0.7);
      }
      drift(0.4);
    },
    // Gungorna: allt rör sig.
    movers(zi, d) {
      const n = 3 + Math.floor(R() * 3);
      for (let i = 0; i < n; i++) {
        drift(0.5);
        const p = make(pick(role(zi, R() < 0.6 ? 'flat' : 'small')), rand(0.8, 1.1), c.heading);
        place(p, c.heading, rand(lerp(0.8, 1.4, d), lerp(1.4, 2.2, d)), rand(0.2, lerp(0.8, 1.3, d)));
        addMover(p, d, true);
      }
    },
    // Språnget: ett stort kast nedåt till en bred landning.
    leap(zi, d) {
      drift(0.6);
      const p = make(pick(role(zi, 'flat')), rand(1.3, 1.6), c.heading);
      place(p, c.heading, rand(lerp(2.4, 3.0, d), lerp(3.0, 3.8, d)), rand(-2.2, -0.8));
    },
    // Ramperna: lutande plankor/ytor som pekar uppåt – brantare = halare.
    ramps(zi, d) {
      const n = 3 + Math.floor(R() * 4);
      for (let i = 0; i < n; i++) {
        drift(0.45);
        const kind = pick(role(zi, R() < 0.5 ? 'bar' : 'flat'));
        const p = R() < 0.5 && role(zi, 'bar').includes(kind) ? make(kind, { L: rand(3, 4.5), T: rand(0.5, 0.9) }, 0) : make(kind, rand(0.9, 1.2), 0);
        // Låt långsidan peka i färdriktningen och tippa upp framänden.
        const ang = rand(lerp(14, 22, d), lerp(24, 40, d)) * DEG;
        if (p.longZ) { p.dir = c.heading - Math.PI / 2; p.tx = -ang; } else { p.dir = c.heading; p.tz = ang; }
        place(p, c.heading, rand(0.3, lerp(0.8, 1.6, d)), rand(0.6, lerp(1.2, 1.8, d)));
        if (d > 0.7) addMover(p, d);
      }
    },
    // Stegen: stänger rakt ovanför varandra – klättra hand över hand. Ibland lutar stegen.
    ladder(zi, d) {
      drift(0.5);
      const kind = pick(role(zi, 'bar')), n = 6 + Math.floor(R() * 5), lean = R() < 0.5 ? rand(0.1, 0.35) : 0;
      const base = c.prev, dist = extentAlong(base, c.heading) + rand(0.3, 0.6);
      let x = base.pos.x + Math.cos(c.heading) * dist, z = base.pos.z + Math.sin(c.heading) * dist, top = base.top;
      for (let i = 0; i < n; i++) {
        const p = make(kind, { L: rand(1.6, 2.4), T: rand(0.12, 0.18) }, 0);
        p.dir = p.longZ ? c.heading : c.heading + Math.PI / 2;
        if (R() < 0.3) { if (p.longZ) p.tx = rand(-15, 15) * DEG; else p.tz = rand(-15, 15) * DEG; }
        top += rand(0.5, lerp(0.7, 0.95, d));
        x += Math.cos(c.heading) * lean * 0.8; z += Math.sin(c.heading) * lean * 0.8;
        setTop(p, top); p.pos.x = x; p.pos.z = z;
        push(p); c.prev = p;
      }
      c.top = top; c.x = x; c.z = z;
      const land = make(pick(role(zi, 'flat')), rand(1, 1.3), c.heading);
      place(land, c.heading, rand(0.2, 0.6), rand(-0.4, 0.3));
    },
    // Svärmen: ett moln av blandade föremål, flera vägar upp.
    field(zi, d) {
      const n = 6 + Math.floor(R() * 5), all = [...role(zi, 'small'), ...role(zi, 'flat')];
      for (let i = 0; i < n; i++) {
        const h = c.heading + rand(-1.5, 1.5);
        const p = tilt(make(pick(all), rand(0.6, 1.0), rand(0, 6.28)), 0.6, 35);
        const from = c.prev;
        place(p, h, rand(lerp(0.6, 1.0, d), lerp(1.2, 2.0, d)), rand(0.4, lerp(0.9, 1.3, d)), from);
        addMover(p, d * 0.6);
        // Sidospår/distraktorer
        if (R() < 0.7) {
          const q = tilt(make(pick(all), rand(0.5, 0.9), rand(0, 6.28)), 0.7, 40);
          const sa = h + (R() < 0.5 ? 1 : -1) * rand(1.3, 2.2), off = rand(3.5, 5.5);
          setTop(q, p.top + rand(-1.2, 1.2));
          q.pos.x = p.pos.x + Math.cos(sa) * off; q.pos.z = p.pos.z + Math.sin(sa) * off; q.path = false;
          if (!overlaps(q, p)) push(q);
        }
      }
      drift(0.5);
    },
    // Karusellen: plattformar som snurrar runt en mitt och stiger – hoppa på, åk runt, hoppa vidare.
    carousel(zi, d) {
      drift(0.5);
      const r = rand(3.2, 4.5), n = 4 + Math.floor(R() * 3), w = rand(0.25, lerp(0.35, 0.55, d)) * (R() < 0.5 ? 1 : -1);
      const base = c.prev, cd = extentAlong(base, c.heading) + r + 1.2;
      const cx = base.pos.x + Math.cos(c.heading) * cd, cz = base.pos.z + Math.sin(c.heading) * cd;
      let top = base.top;
      for (let i = 0; i < n; i++) {
        const a = c.heading + Math.PI + (i / n) * Math.PI * 2;
        const p = make(pick(role(zi, R() < 0.6 ? 'flat' : 'small')), rand(0.6, 0.85), rand(0, 6.28));
        top += rand(0.6, lerp(0.9, 1.2, d));
        setTop(p, top); p.pos.set(cx + Math.cos(a) * r, p.pos.y, cz + Math.sin(a) * r);
        p.mover = { type: 'orbit', r, w, a0: a, cx, cz, phase: 0 };
        push(p);
      }
      const hub = make(pick(role(zi, 'flat')), rand(0.8, 1.0), c.heading);
      setTop(hub, top + rand(0.6, 1.0)); hub.pos.x = cx; hub.pos.z = cz; push(hub);
      c.prev = hub; c.top = hub.top; c.x = cx; c.z = cz;
    },
    // Pendlarna: plattformar som svänger som gungor.
    swings(zi, d) {
      const n = 3 + Math.floor(R() * 3);
      for (let i = 0; i < n; i++) {
        drift(0.4);
        const p = make(pick(role(zi, R() < 0.6 ? 'flat' : 'small')), rand(0.7, 0.95), c.heading);
        place(p, c.heading, rand(lerp(1.0, 1.5, d), lerp(1.5, 2.3, d)), rand(0.2, lerp(0.7, 1.1, d)));
        addMover(p, d, true, 'swing');
        p.mover.axis = p.h; // svänger fram och tillbaka längs banan
      }
    },
    // Masten: en hög greppbar stång med små plattformar i spiral runt den.
    pole(zi, d) {
      drift(0.5);
      const H = rand(9, lerp(13, 18, d)), r = rand(1.5, 2.1);
      const base = c.prev, dist = extentAlong(base, c.heading) + r + rand(0.8, 1.6);
      const cx = base.pos.x + Math.cos(c.heading) * dist, cz = base.pos.z + Math.sin(c.heading) * dist;
      const pole = make('pole', { L: H, T: 0.35 }, 0);
      pole.scale.set(0.35 / kinds.pole.size.x, H / kinds.pole.size.y, 0.35 / kinds.pole.size.z);
      pole.half.set(0.175, H / 2, 0.175);
      pole.top = base.top + H - 1; pole.pos.set(cx, pole.top - H / 2, cz); pole.zone = zoneIndex(pole.top);
      push(pole);
      let a = Math.atan2(base.pos.z - cz, base.pos.x - cx) + 0.9, top = base.top;
      const step = (R() < 0.5 ? 1 : -1) * rand(1.0, 1.3), n = Math.floor((H - 2) / rand(lerp(1.0, 1.4, d), lerp(1.4, 1.9, d)));
      for (let i = 0; i < n; i++) {
        a += step; top += (H - 2) / n;
        const p = tilt(make(pick(role(zi, 'small')), rand(0.55, 0.8), a), 0.3, 20);
        setTop(p, top); p.pos.x = cx + Math.cos(a) * r; p.pos.z = cz + Math.sin(a) * r;
        push(p); c.prev = p;
      }
      c.heading = a + Math.PI / 2 * Math.sign(step); c.top = top;
    },
    rest(zi) {
      drift(0.8);
      const p = make(pick(role(zi, 'flat')), rand(1.4, 1.8), c.heading);
      place(p, c.heading, rand(0.6, 1.2), rand(0.3, 0.9));
      // Extra checkpoint på vilo-plattformar, minst MID_CP_GAP meter över förra (slumpar inget, så banan blir likadan)
      if (p.top - lastCpTop >= MID_CP_GAP) { cps.push({ pos: new V3(p.pos.x, p.top, p.pos.z), zone: zi, dir: c.heading, plat: p, mid: true }); lastCpTop = p.top; }
    },
  };
  const hard = new Set(['jumps', 'bars', 'leap', 'movers', 'pole', 'tower', 'ladder', 'carousel', 'swings', 'ramps']);
  const baseW = { steps: [3, 0.5], zigzag: [1.5, 1.5], tower: [1, 2], jumps: [1, 2], bars: [0.5, 2], movers: [0.3, 2], leap: [0.2, 1.4], pole: [0.6, 1.2],
    ramps: [0.8, 1.5], ladder: [0.5, 1.5], field: [1, 1.5], carousel: [0.3, 1.3], swings: [0.3, 1.5] };
  const choose = (zi, t, last) => {
    const w = ZONES[zi].weights; let sum = 0; const list = [];
    for (const [k, [a, b]] of Object.entries(baseW)) {
      if (k === last) continue;
      const x = lerp(a, b, t) * (w[k] || 0.35);
      list.push([k, x]); sum += x;
    }
    let r = R() * sum;
    for (const [k, x] of list) if ((r -= x) <= 0) return k;
    return 'steps';
  };
  // Landmärke: ett jättestort föremål vid sidan av banan i varje zon (går att klättra på).
  const landmark = zi => {
    const k = ZONES[zi].landmark;
    if (!has(k)) return;
    const p = make(k, rand(3, 4), R() * 6.28, true);
    const a = Math.atan2(c.z, c.x) + Math.PI + rand(-0.8, 0.8), r = rand(100, 115);
    setTop(p, ZONES[zi].y0 + rand(40, 90)); p.pos.x = Math.cos(a) * r; p.pos.z = Math.sin(a) * r; p.path = false;
    tilt(p, 0.6, 18); setTop(p, p.top);
    push(p);
  };

  let last = 'steps';
  landmark(0);
  S.steps(0, 0); sections.push({ type: 'steps', y: 0 });
  while (c.top < TOP) {
    const t = clamp01(c.top / TOP), zi = zoneIndex(c.top + 0.5);
    // Håll banan inom ~45 m från mitten utan att den blir en cirkel.
    const rad = Math.hypot(c.x, c.z);
    c.heading += rand(-1.1, 1.1);
    if (rad > 75) c.heading += angDiff(Math.atan2(-c.z, -c.x), c.heading) * 0.7;
    if (zi !== zone) {
      zone = zi;
      const p = make('pad', 1, c.heading);
      place(p, c.heading, rand(0.6, 1.2), rand(0.5, 1.0));
      cps.push({ pos: new V3(p.pos.x, p.top, p.pos.z), zone: zi, dir: c.heading, plat: p });
      lastCpTop = p.top;
      landmark(zi);
      continue;
    }
    // Svårighet: stiger med höjden men varierar mellan sektioner (lätt/svår blandat).
    const d = clamp01(t * 0.75 + rand(-0.15, 0.4));
    const type = choose(zi, t, last);
    sections.push({ type, y: c.top, d });
    curD = d;
    S[type](zi, d);
    if (hard.has(type) && R() < lerp(0.6, 0.35, t)) S.rest(zi);
    last = type;
  }
  c.heading += 0.4;
  const goal = place(make('pad', 1.3, c.heading), c.heading, 1, 1);
  return { plats, cps, sections, goal: { pos: new V3(goal.pos.x, goal.top, goal.pos.z) }, seed };
}

const radiusXZ = v => Math.hypot(v.x, v.z);
const _cp = new V3(), _qa = new THREE.Quaternion(), _ax = new V3(), _pv = new V3();

export function buildLevel(scene, data, assets) {
  const world = new World(6);
  const ground = new Collider(new V3(0, -1000, 0), new V3(2000, 1000, 2000), undefined, { sound: 'stone' });
  world.always.push(ground);
  const root = new THREE.Group(); scene.add(root);

  const gm = new THREE.Mesh(new THREE.CircleGeometry(700, 64).rotateX(-Math.PI / 2), assets.mats.ground);
  gm.receiveShadow = true; root.add(gm);

  const CH = 100, chunks = new Map(), movers = [], TR = rng(data.seed + 3);
  // Rörliga föremål: en InstancedMesh per sort, matriserna uppdateras varje bildruta.
  const moverInst = new Map();
  const moverSlot = kind => {
    let mi = moverInst.get(kind);
    if (!mi) moverInst.set(kind, mi = { kind, n: 0, ims: [] });
    return mi.n++;
  };
  const addInst = (kind, deco, pos, q, scale) => {
    const ci = Math.floor(pos.y / CH), key = kind + '|' + ci + '|' + deco;
    let ch = chunks.get(key);
    if (!ch) chunks.set(key, ch = { kind, ci, deco, mats: [], cols: [] });
    ch.mats.push(new THREE.Matrix4().compose(pos, q, scale));
    ch.cols.push(new THREE.Color().setHSL(TR(), 0.25, 0.5).lerp(new THREE.Color(1, 1, 1), 0.82).multiplyScalar(0.85 + TR() * 0.25));
  };

  for (const p of data.plats) {
    const k = assets.kinds[p.kind];
    const q = platQuat(p);
    // En box per del av modellen (formföljande), i modellens lokala axlar.
    const cols = (k.boxes || [{ c: new V3(), h: k.size.clone().multiplyScalar(0.5) }]).map(b => {
      const local = b.c.clone().multiply(p.scale);
      const col = new Collider(local.clone().applyQuaternion(q).add(p.pos), b.h.clone().multiply(p.scale), q, { grip: k.grip, sound: k.sound });
      col.local = local;
      return col;
    });
    p.cols = cols;
    if (p.mover) {
      const obj = { kind: p.kind, slot: moverSlot(p.kind), scale: p.scale.clone(), visible: true };
      const m = p.mover;
      if (m.type === 'orbit' && m.cx === undefined) { m.r = m.amp; m.a0 = m.phase; m.cx = p.pos.x - Math.cos(m.phase) * m.r; m.cz = p.pos.z - Math.sin(m.phase) * m.r; }
      const extra = m.type === 'bob' ? m.amp : m.type === 'swing' || m.type === 'tumble' ? 5 : 0;
      for (const col of cols) { col.moving = true; world.add(col, extra); }
      let rope = null;
      if (m.type === 'swing') {
        rope = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new V3(), new V3()]), new THREE.LineBasicMaterial({ color: 0x3a2a1a }));
        rope.frustumCulled = false; root.add(rope);
      }
      movers.push({ m, obj, cols, rope, base: p.pos.clone(), q0: q.clone(), q: new THREE.Quaternion(), pos: new V3() });
      continue;
    }
    for (const col of cols) world.add(col);
    addInst(p.kind, false, p.pos, q, p.scale);
  }

  // Dekor långt ut: ger djup och känsla av höjd. Ingen kollision.
  const R = rng(data.seed + 7);
  ZONES.forEach((zn, zi) => {
    const y1 = zi + 1 < ZONES.length ? ZONES[zi + 1].y0 : 1700;
    for (let i = 0; i < 95; i++) {
      const dk = zn.deco.filter(k => assets.kinds[k]);
      const kind = dk[Math.floor(R() * dk.length)], s = assets.kinds[kind].size;
      const a = R() * Math.PI * 2, r = 90 + R() * 90;
      const pos = new V3(Math.cos(a) * r, zn.y0 + R() * (y1 - zn.y0), Math.sin(a) * r);
      const u = (REAL[kind] || 3) * (0.7 + R() * 1.6) / Math.max(s.x, s.y, s.z);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(R() * 6, R() * 6, R() * 6));
      addInst(kind, true, pos, q, new V3(u, u, u));
    }
  });
  // Skrothögar runt startpunkten
  for (let i = 0; i < 40; i++) {
    const kind = ['crate', 'barrel', 'scrap'][i % 3], s = assets.kinds[kind].size;
    const a = R() * Math.PI * 2, r = 12 + R() * 60, u = (1 + R() * 2.5) / Math.max(s.x, s.z);
    addInst(kind, true, new V3(Math.cos(a) * r, s.y * u * 0.4, Math.sin(a) * r),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(R() * 0.6, R() * 6, R() * 0.6)), new V3(u, u, u));
  }

  for (const mi of moverInst.values()) {
    for (const part of assets.kinds[mi.kind].parts) {
      const im = new THREE.InstancedMesh(part.geometry, part.material, mi.n);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true;
      mi.ims.push(im); root.add(im);
    }
  }
  const _mm = new THREE.Matrix4(), ZERO = new V3(0, 0, 0);
  const setMoverMatrix = (obj, pos, q, visible) => {
    _mm.compose(pos, q, visible ? obj.scale : ZERO);
    for (const im of moverInst.get(obj.kind).ims) im.setMatrixAt(obj.slot, _mm);
  };
  for (const mv of movers) setMoverMatrix(mv.obj, mv.base, mv.q0, true);

  const groups = [];
  for (const ch of chunks.values()) {
    const g = new THREE.Group();
    g.userData = { y: (ch.ci + 0.5) * CH, deco: ch.deco };
    for (const part of assets.kinds[ch.kind].parts) {
      const im = new THREE.InstancedMesh(part.geometry, part.material, ch.mats.length);
      ch.mats.forEach((m, j) => { im.setMatrixAt(j, m); im.setColorAt(j, ch.cols[j]); });
      im.castShadow = !ch.deco; im.receiveShadow = true;
      im.computeBoundingSphere();
      g.add(im);
    }
    root.add(g); groups.push(g);
  }

  // Checkpoints
  data.cps.forEach((cp, i) => {
    cp.obj = assets.beacon(0xffa040, i === 0 ? 0.8 : cp.mid ? 0.7 : 1);
    cp.obj.position.copy(cp.pos);
    root.add(cp.obj);
  });
  const goalObj = assets.beacon(0xffe070, 2);
  goalObj.position.copy(data.goal.pos); root.add(goalObj);

  return {
    world, checkpoints: data.cps, goal: data.goal, plats: data.plats, sections: data.sections,
    setActive(idx, hardcore) {
      data.cps.forEach((cp, i) => {
        cp.obj.visible = !hardcore;
        const c = i === idx ? 0x40f0e0 : i < idx ? 0x3a7a70 : 0xffa040;
        cp.obj.userData.ringMat.color.set(c); cp.obj.userData.beamMat.color.set(c);
      });
    },
    // cull = avstånd där dimman redan döljer allt – bara längre bort än så göms saker.
    update(t, py, cull = 250, px = 0, pz = 0) {
      for (const g of groups) {
        const dy = Math.abs(g.userData.y - py);
        g.visible = Math.max(0, dy - CH / 2 - 12) < cull; // närmaste punkten i blocket (+ marginal för stora föremål)
        const sh = !g.userData.deco && dy < CH * 0.6; // skuggor bara från blocket där spelaren är
        if (g.userData.sh !== sh) { g.userData.sh = sh; for (const im of g.children) im.castShadow = sh; }
      }
      for (const mi of moverInst.values()) mi.vis = 0;
      for (const mv of movers) {
        const dy = Math.abs(mv.base.y - py);
        const vis = Math.hypot(dy, mv.base.x - px, mv.base.z - pz) - 6 < cull;
        if (mv.rope) mv.rope.visible = vis;
        if (!vis) {
          if (mv.obj.visible) { setMoverMatrix(mv.obj, mv.base, mv.q0, false); mv.obj.visible = false; }
          for (const c of mv.cols) c.delta.identity();
          continue;
        }
        mv.obj.visible = true; moverInst.get(mv.obj.kind).vis++;
        const m = mv.m, s = Math.sin(t * m.w + m.phase);
        mv.pos.copy(mv.base); mv.q.copy(mv.q0);
        if (m.type === 'bob') mv.pos.y += m.amp * s;
        else if (m.type === 'slide') { mv.pos.x += Math.cos(m.axis) * m.amp * s; mv.pos.z += Math.sin(m.axis) * m.amp * s; }
        else if (m.type === 'spin') mv.q.premultiply(_qa.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, m.spin * t));
        else if (m.type === 'orbit') { const a = m.a0 + m.w * t; mv.pos.x = m.cx + Math.cos(a) * m.r; mv.pos.z = m.cz + Math.sin(a) * m.r; }
        else if (m.type === 'swing' || m.type === 'tumble') {
          // Pendel runt en punkt ovanför, eller långsam rullning runt en vågrät axel.
          _ax.set(-Math.sin(m.axis), 0, Math.cos(m.axis));
          const ang = m.type === 'swing' ? m.amp * s : m.w * t * 0.6;
          _qa.setFromAxisAngle(_ax, ang);
          if (m.type === 'swing') {
            _pv.set(mv.base.x, mv.base.y + m.L, mv.base.z);
            mv.pos.set(0, -m.L, 0).applyQuaternion(_qa).add(_pv);
            mv.rope.geometry.attributes.position.setXYZ(0, _pv.x, _pv.y, _pv.z);
            mv.rope.geometry.attributes.position.setXYZ(1, mv.pos.x, mv.pos.y + 0.2, mv.pos.z);
            mv.rope.geometry.attributes.position.needsUpdate = true;
          }
          mv.q.premultiply(_qa);
        }
        setMoverMatrix(mv.obj, mv.pos, mv.q, true);
        if (dy > 70) { for (const c of mv.cols) c.delta.identity(); continue; }
        for (const c of mv.cols) c.setPose(_cp.copy(c.local).applyQuaternion(mv.q).add(mv.pos), mv.q);
      }
      for (const mi of moverInst.values()) for (const im of mi.ims) { im.visible = mi.vis > 0; if (mi.vis) im.instanceMatrix.needsUpdate = true; }
      for (const cp of data.cps) cp.obj.userData.ring.rotation.y = t * 0.8;
      goalObj.userData.ring.rotation.y = t * 0.5;
    },
  };
}
