// Spindelstaden – combat.js
// Kråkorna (the Crows) and their leader Järnkråkan: free-flow street fighting in VR (fists, webs, throws) and on the
// desktop (R attack with auto-lunge, G dodge, X finisher, E yank). Enemies are ordinary entries in G.props, so the
// page's web system pulls, holds and throws them; this module adds AI, procedural animation, damage and the HUD.

export async function init(G) {
  const { THREE, CANNON, scene, world, camera, pBody, S, hands, handList, props, sfx } = G;
  const clamp = G.clamp, W = G.W;
  const MAX_ACTIVE = 9, MAX_TOKENS = 3;

  // hp, mass, visual scale, run speed, reach, damage, preferred distance, body radius, half height (centre → feet), score
  const TYPES = {
    thug:   { hp: 95,  mass: 80,  s: 1,    speed: 6.2, reach: 1.9, dmg: 9,  ring: 2.8, r: 0.36, pts: 100 },
    gunner: { hp: 70,  mass: 75,  s: 1,    speed: 5.4, reach: 30,  dmg: 8,  ring: 11,  r: 0.36, pts: 120 },
    brute:  { hp: 260, mass: 140, s: 1.3,  speed: 5.0, reach: 2.4, dmg: 17, ring: 3.4, r: 0.5,  pts: 250 },
    drone:  { hp: 40,  mass: 15,  s: 1,    speed: 7,   reach: 20,  dmg: 6,  ring: 6.5, r: 0.42, pts: 80 },
    boss:   { hp: 950, mass: 320, s: 1.55, speed: 5.2, reach: 3.0, dmg: 16, ring: 2.4, r: 0.62, pts: 3000 },
  };
  for (const k in TYPES) TYPES[k].hh = k === 'drone' ? 0.42 : 0.9 * TYPES[k].s;
  const WIND = { punch: 0.55, combo: 0.5, lunge: 0.6, toss: 0.7, slam: 0.8, charge: 0.8, shoot: 0.6, zap: 0.6, swipe: 0.6, volley: 0.75 };
  // enemies slide on their own (frictionless) material so the AI's steering isn't eaten by ground friction;
  // the update brakes them by hand whenever they are not steering (knocked down, stunned, cocooned)
  const enemyMat = new CANNON.Material('enemy');
  world.addContactMaterial(new CANNON.ContactMaterial(enemyMat, G.defMat, { friction: 0, restitution: 0 }));
  world.addContactMaterial(new CANNON.ContactMaterial(enemyMat, enemyMat, { friction: 0, restitution: 0.1 }));
  if (G.playerMat) world.addContactMaterial(new CANNON.ContactMaterial(enemyMat, G.playerMat, { friction: 0, restitution: 0 }));

  // ---------- scratch (no per-frame allocations) ----------
  const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _col = new THREE.Color();
  const camPos = new THREE.Vector3(), camQ = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _fwd = new THREE.Vector3();
  const _ra = new CANNON.Vec3(), _rb = new CANNON.Vec3(), _rr = new CANNON.RaycastResult();
  const RAY = { collisionFilterMask: 1, skipBackfaces: true };
  const _m4 = new THREE.Matrix4(), ZERO_M = new THREE.Matrix4().makeScale(0, 0, 0);
  let tgtX = 0, tgtZ = 0, pFeetY = 0, chestY = 0, headY = 0, frame = 0, tokens = 0, lastGrant = -9, uidN = 0;

  const WALL = { mass: 0 };   // stand-in "static body" for wall hits found by the speed-drop check
  const active = [], pools ={ thug: [], gunner: [], brute: [], drone: [], boss: [] }, byBody = new Map(), encounters = [];
  let inCombat = false, combatHold = 0, bossRef = null, firstFight = true;

  // ---------- sound: audio.js already reacts to punch/kick/dodge/enemyDown/playerHit events; fall back to sfx ----------
  const snd = {
    punch() { if (!G.audio && sfx.ctx) sfx.thud(); },
    down() { if (!G.audio && sfx.ctx) sfx.ding(); },
    dodge() { if (!G.audio && sfx.ctx) sfx.whoosh(); },
    impact(s) { if (G.audio && G.audio.impact) G.audio.impact(s); else if (sfx.ctx) sfx.thud(); },
    sense() { if (G.audio && G.audio.spiderSense) G.audio.spiderSense(); else if (sfx.ctx) sfx.tone(1500, 0.12, 'sine', 0.05, 2300); },
    shot() { if (sfx.ctx) sfx.tone(560, 0.16, 'sawtooth', 0.035, 180); },
  };
  function buzz(h, s, ms) { try { const a = h.source && h.source.gamepad && h.source.gamepad.hapticActuators; if (a && a[0]) a[0].pulse(s, ms); } catch (err) { /* no haptics */ } }
  const hinted = {};
  function hint(key, title, sub, color) { if (hinted[key]) return; hinted[key] = true; G.popup(title, sub, color || '#ffb054'); }

  // ---------- procedural models (vertex coloured, merged per moving part: ≤ 5–7 draw calls per enemy) ----------
  function paint(geo, color) {
    _col.set(color);
    const n = geo.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = _col.r; a[i * 3 + 1] = _col.g; a[i * 3 + 2] = _col.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return geo;
  }
  function xf(g, c, x, y, z, rx = 0, ry = 0, rz = 0) {
    if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz);
    g.translate(x, y, z); return paint(g, c);
  }
  const box = (sx, sy, sz, c, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => xf(new THREE.BoxGeometry(sx, sy, sz), c, x, y, z, rx, ry, rz);
  const sph = (r, c, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => { const g = new THREE.SphereGeometry(r, 8, 6); g.scale(sx, sy, sz); return xf(g, c, x, y, z); };
  const cone = (r, h, c, x, y, z, rx = 0, ry = 0, rz = 0) => xf(new THREE.ConeGeometry(r, h, 6), c, x, y, z, rx, ry, rz);
  const cyl = (r0, r1, h, c, x, y, z) => xf(new THREE.CylinderGeometry(r0, r1, h, 8), c, x, y, z);
  function merge(list) { const g = G.mergeGeometries(list); for (const x of list) x.dispose(); g.computeBoundingSphere(); return g; }

  // Figure units: feet at y 0, hips 0.95, facing -z. Torso pivots at the hips, arms at the shoulders, legs at the hips.
  function buildHuman(o) {
    const w = o.w || 1, bl = o.beakLen || 0.26;
    const t = o.civ ? [   // a civilian: bare head and hair instead of the crow mask
      box(0.44 * w, 0.62, 0.27 * w, o.jacket, 0, 0.33, 0),
      box(0.46 * w, 0.08, 0.28 * w, o.belt || '#3a3430', 0, 0.02, 0),
      box(0.12, 0.1, 0.12, o.skin, 0, 0.69, 0),
      sph(0.15, o.skin, 0, 0.86, 0, 0.95, 1.1, 1),
      sph(0.158, o.hair, 0, 0.92, 0.02, 1, 0.75, 1.05),
      box(0.04, 0.03, 0.02, '#20232a', -0.055, 0.88, -0.145), box(0.04, 0.03, 0.02, '#20232a', 0.055, 0.88, -0.145),
    ] : [
      box(0.46 * w, 0.62, 0.28 * w, o.jacket, 0, 0.33, 0),
      box(0.5 * w, 0.1, 0.3 * w, o.belt || '#4a3a2c', 0, 0.02, 0),
      box(0.36 * w, 0.14, 0.3 * w, o.trim, 0, 0.66, 0.01),
      box(0.13, 0.13, 0.03, o.badge || '#d8342a', 0, 0.42, -0.145 * w - 0.01, 0, 0, Math.PI / 4),   // crow badge
      sph(0.17, o.mask, 0, 0.86, 0, 1, 1.05, 1.05),                                                   // masked head
      cone(0.065, bl, o.beak, 0, 0.83, -0.15 - bl / 2, -Math.PI / 2),                                  // beak
      box(0.06, 0.035, 0.05, o.eye, -0.065, 0.9, -0.165), box(0.06, 0.035, 0.05, o.eye, 0.065, 0.9, -0.165),
      cone(0.05, 0.22, o.mask, 0, 1.03, 0.06, 0.7),                                                    // feather crest
      cone(0.04, 0.17, o.mask, 0.065, 0.99, 0.08, 0.9, 0, -0.35), cone(0.04, 0.17, o.mask, -0.065, 0.99, 0.08, 0.9, 0, 0.35),
    ];
    if (o.extraTorso) t.push(...o.extraTorso);
    const arm = side => {
      const a = [box(0.14 * w, 0.6, 0.14 * w, o.jacket, 0, -0.27, 0), box(0.12 * w, 0.12, 0.13 * w, o.glove || o.skin || '#22252c', 0, -0.62, 0)];
      if (side > 0 && o.armR) a.push(...o.armR());
      if (o.armBoth) a.push(...o.armBoth());
      return merge(a);
    };
    const res = {
      torso: merge(t), armL: arm(-1), armR: arm(1),
      leg: merge([box(0.17 * w, 0.88, 0.19 * w, o.pants, 0, -0.44, 0), box(0.19 * w, 0.1, 0.3, '#121317', 0, -0.9, -0.05)]),
      shoulderX: 0.31 * w, hipX: 0.12 * w, wingL: null, wingR: null
    };
    if (o.wings) { res.wingL = wingGeo(-1); res.wingR = wingGeo(1); }
    return res;
  }
  function wingGeo(sg) {   // mechanical wing: a strut with a fan of steel feather blades, built per side (no mirrored winding)
    const parts = [box(0.75, 0.08, 0.1, '#5a616c', sg * 0.37, 0, 0)];
    for (let i = 0; i < 6; i++) {
      const len = 0.85 + i * 0.12;
      parts.push(box(0.13, len, 0.04, i % 2 ? '#2a2e35' : '#3e4550', sg * (0.12 + i * 0.13), -len / 2 + 0.06, 0.02, 0, 0, sg * (0.2 + i * 0.13)));
    }
    parts.push(box(0.08, 0.08, 0.08, '#ff3b22', sg * 0.74, 0, -0.03));
    return merge(parts);
  }
  function buildDrone() {
    const parts = [
      sph(0.3, '#2a2e36', 0, 0, 0, 1, 0.75, 1.2),
      box(1.05, 0.06, 0.1, '#3d434d', 0, 0.06, 0, 0, Math.PI / 4, 0), box(1.05, 0.06, 0.1, '#3d434d', 0, 0.06, 0, 0, -Math.PI / 4, 0),
      cone(0.08, 0.3, '#e3a21a', 0, -0.02, -0.47, -Math.PI / 2),
      box(0.08, 0.045, 0.05, '#ff3a2a', -0.1, 0.08, -0.35), box(0.08, 0.045, 0.05, '#ff3a2a', 0.1, 0.08, -0.35),
      box(0.025, 0.2, 0.28, '#141518', 0, 0.16, 0.3),
    ];
    for (const [x, z] of [[0.37, 0.37], [-0.37, 0.37], [0.37, -0.37], [-0.37, -0.37]]) parts.push(cyl(0.2, 0.2, 0.025, '#a7b0bb', x, 0.12, z));
    return { body: merge(parts) };
  }
  const BUILD = {
    thug: () => buildHuman({ jacket: '#1d2028', trim: '#2c303b', pants: '#2d3d5a', mask: '#141518', beak: '#e3a21a', eye: '#fff0b0' }),
    gunner: () => buildHuman({ jacket: '#4b3b63', trim: '#2a2236', pants: '#26262c', mask: '#141518', beak: '#d8d0bc', eye: '#7ff0ff', badge: '#ff7a2a',
      extraTorso: [box(0.48, 0.3, 0.3, '#4b3b63', 0, -0.12, 0)],
      armR: () => [box(0.1, 0.42, 0.12, '#2a2c31', 0, -0.86, 0), box(0.075, 0.075, 0.075, '#ff7a2a', 0, -1.09, 0), box(0.05, 0.14, 0.16, '#3a3d44', 0, -0.74, 0.08)] }),
    brute: () => buildHuman({ w: 1.25, jacket: '#6e4024', trim: '#2e3138', pants: '#34302b', mask: '#5d636e', beak: '#8d949f', eye: '#ff4a3a', glove: '#2e3138',
      extraTorso: [box(0.3, 0.15, 0.4, '#5d636e', 0.42, 0.66, 0), box(0.3, 0.15, 0.4, '#5d636e', -0.42, 0.66, 0), box(0.09, 0.7, 0.4, '#2e3138', 0.08, 0.33, 0, 0, 0, 0.55)] }),
    boss: () => buildHuman({ w: 1.15, jacket: '#3a404b', trim: '#8a919c', pants: '#2a2e35', mask: '#23262c', beak: '#b9c0ca', eye: '#ff2a1a', badge: '#ff3b22', glove: '#5a616c', beakLen: 0.4, wings: true,
      extraTorso: [box(0.5, 0.34, 0.06, '#8a919c', 0, 0.4, -0.17), box(0.2, 0.2, 0.05, '#ff3b22', 0, 0.4, -0.205, 0, 0, Math.PI / 4),
        box(0.32, 0.16, 0.42, '#5a616c', 0.4, 0.66, 0), box(0.32, 0.16, 0.42, '#5a616c', -0.4, 0.66, 0), box(0.6, 0.14, 0.12, '#8a919c', 0, 0.6, 0.17)],
      armBoth: () => [0, 1, 2].map(i => cone(0.028, 0.16, '#d0d5dc', -0.045 + i * 0.045, -0.76, -0.04, Math.PI)) }),
    drone: buildDrone,
  };
  const geoCache = {};
  const geoFor = type => geoCache[type] || (geoCache[type] = BUILD[type]());
  const cocoonGeo = new THREE.SphereGeometry(0.44, 10, 8); cocoonGeo.scale(1, 2.25, 1);
  const cocoonMat = new THREE.MeshLambertMaterial({ color: '#eef2f7', flatShading: true });
  const barGeo = new THREE.PlaneGeometry(0.8, 0.08);
  const BAR_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const BAR_FS = `uniform float fill; uniform float white; varying vec2 vUv;
    void main(){
      float inner = step(0.12, vUv.y) * step(vUv.y, 0.88) * step(0.012, vUv.x) * step(vUv.x, 0.988);
      vec3 c = vUv.x < fill ? mix(vec3(0.93, 0.17, 0.14), vec3(0.93, 0.95, 1.0), white) : vec3(0.12, 0.13, 0.17);
      gl_FragColor = vec4(mix(vec3(0.02, 0.03, 0.05), c, inner), 0.92);
    }`;

  const T = { lean: 0, twist: 0, aL: 0, aR: 0, aLz: 0, aRz: 0, lL: 0, lR: 0, rx: 0, rz: 0, dy: 0, wing: 0, flap: 0 };
  const PK = Object.keys(T);

  function makeEnemy(type) {
    const d = TYPES[type], hh = d.hh, geo = geoFor(type);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    if (type === 'thug' || type === 'gunner') mat.color.setScalar(0.82 + Math.random() * 0.18);   // a little variety in the gang
    const mesh = new THREE.Group(), root = new THREE.Group(), fig = new THREE.Group();
    mesh.add(root); root.add(fig);
    let torso, armL = null, armR = null, legL = null, legR = null, wingL = null, wingR = null;
    if (type === 'drone') { torso = new THREE.Mesh(geo.body, mat); fig.add(torso); }
    else {
      fig.scale.setScalar(d.s); fig.position.y = -hh;
      torso = new THREE.Mesh(geo.torso, mat); torso.position.y = 0.95; fig.add(torso);
      armL = new THREE.Mesh(geo.armL, mat); armL.position.set(-geo.shoulderX, 0.58, 0); torso.add(armL);
      armR = new THREE.Mesh(geo.armR, mat); armR.position.set(geo.shoulderX, 0.58, 0); torso.add(armR);
      legL = new THREE.Mesh(geo.leg, mat); legL.position.set(-geo.hipX, 0.95, 0); fig.add(legL);
      legR = new THREE.Mesh(geo.leg, mat); legR.position.set(geo.hipX, 0.95, 0); fig.add(legR);
      if (geo.wingL) {
        wingL = new THREE.Mesh(geo.wingL, mat); wingL.position.set(-0.16, 0.55, 0.17); torso.add(wingL);
        wingR = new THREE.Mesh(geo.wingR, mat); wingR.position.set(0.16, 0.55, 0.17); torso.add(wingR);
      }
    }
    const cocoon = new THREE.Mesh(cocoonGeo, cocoonMat);
    cocoon.scale.setScalar(type === 'drone' ? 0.55 : d.s); cocoon.visible = false; root.add(cocoon);
    const barMat = new THREE.ShaderMaterial({ uniforms: { fill: { value: 1 }, white: { value: 0 } }, vertexShader: BAR_VS, fragmentShader: BAR_FS, transparent: true, depthWrite: false });
    const bar = new THREE.Mesh(barGeo, barMat); bar.renderOrder = 5; bar.visible = false; bar.frustumCulled = false;
    if (type === 'brute') bar.scale.x = 1.3;
    scene.add(bar);

    const body = new CANNON.Body({ mass: d.mass, material: enemyMat, linearDamping: 0.05, fixedRotation: true });
    if (type === 'drone') body.addShape(new CANNON.Sphere(d.r));
    else {
      body.addShape(new CANNON.Sphere(d.r), new CANNON.Vec3(0, -hh + d.r, 0));
      body.addShape(new CANNON.Sphere(d.r), new CANNON.Vec3(0, 0, 0));
      body.addShape(new CANNON.Sphere(d.r * 0.9), new CANNON.Vec3(0, hh - d.r * 0.9, 0));
    }
    body.collisionFilterGroup = 4; body.allowSleep = false;
    body.angularFactor.set(0, 0, 0);   // stays upright; tumbling is purely visual (root group)

    const e = {
      kind: 'enemy', isEnemy: true, type, def: d, mesh, body, mass: d.mass, radius: type === 'drone' ? 0.5 : hh * 0.75, buoy: 1.15,
      active: false, inWorld: false, noSleep: true, home: { p: new CANNON.Vec3(), q: new CANNON.Quaternion() },
      root, fig, torso, armL, armR, legL, legR, wingL, wingR, cocoon, mat, bar, barMat, hh, inUse: false, enc: null,
      ph: Math.random() * 10, uid: 0, pinPos: new CANNON.Vec3(),
      pose: { lean: 0, twist: 0, aL: 0, aR: 0, aLz: 0, aRz: 0, lL: 0, lR: 0, rx: 0, rz: 0, dy: 0, wing: 0, flap: 0 }
    };
    e.onWeb = () => webHit(e);
    e.onThrow = () => thrown(e);
    e.onFall = () => fellOut(e);
    body.addEventListener('collide', ev => {
      // only remember the hardest hit; it is handled in the update (never mutate bodies inside the step)
      const c = ev.contact; if (!c || !e.inUse) return;
      const imp = Math.abs(c.getImpactVelocityAlongNormal());
      if (imp <= e.impact) return;
      e.impact = imp; e.impBody = ev.body; e.impNy = c.bi === body ? -c.ni.y : c.ni.y;
    });
    byBody.set(body, e);
    resetEnemy(e);
    mesh.visible = false; scene.add(mesh); props.push(e);
    return e;
  }
  function resetEnemy(e) {
    const d = e.def;
    e.hp = e.maxHp = d.hp; e.state = 'idle'; e.st = 0; e.cd = 1 + Math.random(); e.think = Math.random() * 0.2;
    e.hasToken = false; e.atk = ''; e.windDur = 0.6; e.recDur = 0.5; e.stunDur = 1; e.hitDone = false; e.dodged = false;
    e.flash = 0; e.hitStop = 0; e.thrownT = 0; e.blockT = 0; e.spin = 0; e.tumble = 0; e.downSide = 1; e.hitSide = 1;
    e.webHits = 0; e.webT = -9; e.webbed = false; e.webDur = 0; e.webCD = 0; e.webDowned = false; e.pinned = false;
    e.hover = false; e.tethered = false; e.ctl = false; e.setVx = 0; e.setVy = 0; e.setVz = 0;
    e.impact = 0; e.impBody = null; e.impNy = 0; e.grounded = false; e.groundY = 0; e.waterT = 0; e.koT = 0; e.stillT = 0; e.lastHs = 0;
    e.sepX = 0; e.sepZ = 0; e.strafe = Math.random() < 0.5 ? -1 : 1; e.orbit = Math.random() * 6.28; e.runPh = 0; e.swing = 0;
    e.distH = 999; e.dirX = 0; e.dirZ = 1; e.dy = 0; e.phase = 1; e.locked = false; e.lockX = 0; e.lockY = 0; e.lockZ = 0; e.chX = 0; e.chZ = 0;
    e.yaw = 0;
    e.recoverOK = true; e.lastHitT = -9; e.grabT = 0; e.comboN = 0; e.burst = 0; e.tauntT = 2 + Math.random() * 4; e.taunting = 0;
    e.role = null; e.roleT = Math.random() * 2; e.roleX = 0; e.roleZ = 0; e.civ = null; e.carry = false; e.noticed = false;
    e.repos = 0; e.repX = 0; e.repZ = 0; e.sidestepT = 0; e.alarm = 0;
    for (let i = 0; i < PK.length; i++) e.pose[PK[i]] = 0;
    e.cocoon.visible = false; e.bar.visible = false; e.root.visible = true; e.root.rotation.set(0, 0, 0); e.root.position.set(0, 0, 0);
    e.mat.emissive.setRGB(0, 0, 0);
    e.body.velocity.set(0, 0, 0);
  }
  function getEnemy(type) {
    const pool = pools[type];
    for (let i = 0; i < pool.length; i++) if (!pool[i].inUse) return pool[i];
    const e = makeEnemy(type); pool.push(e); return e;
  }
  function spawnEnemy(type, x, fy, z, en) {
    const e = getEnemy(type);
    resetEnemy(e);
    e.inUse = true; e.enc = en; e.uid = uidN++;
    const y = type === 'drone' ? fy + 3.5 : fy + e.hh + 0.08;
    e.home.p.set(x, y, z);
    e.yaw = Math.random() * Math.PI * 2;
    G.activateProp(e, _v1.set(x, y, z), e.yaw, _v2.set(0, 0, 0));
    e.mesh.position.set(x, y, z); e.mesh.quaternion.setFromEuler(new THREE.Euler(0, e.yaw, 0));
    active.push(e); en.list.push(e);
    return e;
  }
  function despawn(e) {
    if (!e.inUse) return;
    e.hasToken = false;
    G.deactivateProp(e);
    e.inUse = false; e.bar.visible = false; e.cocoon.visible = false; e.pinned = false; e.hover = false;
    const i = active.indexOf(e); if (i >= 0) active.splice(i, 1);
    if (e.enc) { const j = e.enc.list.indexOf(e); if (j >= 0) e.enc.list.splice(j, 1); }
    e.enc = null;
    if (P.target === e) P.target = null;
    if (P.lunge === e) P.lunge = null;
  }
  function liveCount() { let n = 0; for (let i = 0; i < active.length; i++) if (active[i].state !== 'ko') n++; return n; }

  // ---------- player combat state ----------
  const P = {
    hp: 100, max: 100, focus: 0, inv: 0, lastHurt: -99, flash: 0, sense: 0, down: false, downT: 0,
    combo: 0, comboT: 0, comboScore: 0, chain: 0, lastAtk: -9, atkCD: 0, dodgeCD: 0, pcd: [0, 0],
    target: null, lunge: null, lungeT: 0, lungeMode: 'hit', focusFullShown: false, counterT: 0, counterOn: null
  };
  function addFocus(n) {
    const was = P.focus;
    P.focus = Math.min(100, P.focus + n);
    if (was < 100 && P.focus >= 100 && !P.focusFullShown) {
      P.focusFullShown = true;
      G.popup('Fokus fullt!', G.inXR ? 'Slå riktigt hårt för en avslutare' : 'Tryck X för en avslutare', '#cfe9ff');
    }
  }
  function registerHit(pts) {
    P.combo++; P.comboT = 2.6;
    const g = Math.round(pts * (1 + Math.min(P.combo, 50) * 0.04));
    S.score += g; P.comboScore += g;
  }
  function aggroEnc(en) { if (en && !en.aggro) en.aggro = true; }
  function setState(e, s) { e.state = s; e.st = 0; e.snapStag = false; if (s === 'stagger') e.stagDur = 0.4; }
  function releaseToken(e) { e.hasToken = false; }

  // ---------- danger sense (farokänsla) + hit flash overlay (head-locked, works on desktop and in VR) ----------
  const ovU = { sense: { value: 0 }, hit: { value: 0 }, dir: { value: new THREE.Vector2(0, -1) }, t: { value: 0 } };
  const overlay = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: ovU, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: BAR_VS,
    fragmentShader: `uniform float sense; uniform float hit; uniform vec2 dir; uniform float t; varying vec2 vUv;
      void main(){
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float edge = smoothstep(0.55, 1.2, r);
        float side = 0.3 + 0.7 * max(0.0, dot(p / max(r, 0.001), dir));
        float pulse = 0.65 + 0.35 * sin(t * 26.0);
        float a = edge * side * sense * pulse * 0.9 + hit * (0.12 + edge * 0.55);
        gl_FragColor = vec4(1.0, 0.1, 0.07, min(a, 0.9));
      }`
  }));
  overlay.position.set(0, 0, -0.2); overlay.renderOrder = 1002; overlay.frustumCulled = false; overlay.visible = false;
  camera.add(overlay);
  let lastSense = -9;
  function spiderSense(x, y, z) {
    // which screen edge glows: the threat's direction in camera space (behind you → the side, low)
    _v1.set(x - camPos.x, y - camPos.y, z - camPos.z).applyQuaternion(_qi.copy(camQ).invert());
    let sx = _v1.x, sy = _v1.y;
    if (_v1.z > 0) { sx *= 2; sy = Math.min(sy, 0) - _v1.z * 0.4; }
    const l = Math.hypot(sx, sy) || 1;
    ovU.dir.value.set(sx / l, sy / l);
    P.sense = 1;
    if (G.time - lastSense > 0.35) { lastSense = G.time; snd.sense(); }
  }

  // ---------- projectiles: instanced glowing orbs (2 draw calls for all of them) ----------
  const PN = 24;
  const PJ = { x: new Float32Array(PN), y: new Float32Array(PN), z: new Float32Array(PN), vx: new Float32Array(PN), vy: new Float32Array(PN), vz: new Float32Array(PN),
    life: new Float32Array(PN), dmg: new Float32Array(PN), hostile: new Uint8Array(PN), own: new Array(PN).fill(null) };
  const COL = { brick: new THREE.Color('#b8643a'), gun: new THREE.Color('#ff7a2a'), zap: new THREE.Color('#5fe8ff'), boss: new THREE.Color('#ff3022'), back: new THREE.Color('#d8f0ff') };
  const pjCore = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), PN);
  const pjHalo = new THREE.InstancedMesh(new THREE.SphereGeometry(0.32, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }), PN);
  for (const m of [pjCore, pjHalo]) {
    m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < PN; i++) { m.setMatrixAt(i, ZERO_M); m.setColorAt(i, COL.back); }
    scene.add(m);
  }
  let pjCount = 0;
  function fireProj(x, y, z, tx, ty, tz, speed, dmg, col, owner, hostile) {
    let i = -1; for (let k = 0; k < PN; k++) if (PJ.life[k] <= 0) { i = k; break; }
    if (i < 0) return;
    const dx = tx - x, dy = ty - y, dz = tz - z, l = Math.hypot(dx, dy, dz) || 1;
    PJ.x[i] = x; PJ.y[i] = y; PJ.z[i] = z;
    PJ.vx[i] = dx / l * speed; PJ.vy[i] = dy / l * speed; PJ.vz[i] = dz / l * speed;
    PJ.life[i] = 4; PJ.dmg[i] = dmg; PJ.hostile[i] = hostile ? 1 : 0; PJ.own[i] = owner;
    pjCore.setColorAt(i, col); pjHalo.setColorAt(i, col);
    pjCore.instanceColor.needsUpdate = true; pjHalo.instanceColor.needsUpdate = true;
    pjCount++;
  }
  function segDist(px, py, pz, ax, ay, az, bx, by, bz) {
    const abx = bx - ax, aby = by - ay, abz = bz - az, ab2 = abx * abx + aby * aby + abz * abz || 1;
    const t = clamp(((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / ab2, 0, 1);
    const dx = ax + abx * t - px, dy = ay + aby * t - py, dz = az + abz * t - pz;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  function deflect(i) {
    // a fast hand bats the orb back at whoever fired it
    const o = PJ.own[i];
    let tx, ty, tz;
    if (o && o.inUse && o.state !== 'ko') { tx = o.body.position.x; ty = o.body.position.y + 0.2; tz = o.body.position.z; }
    else { _fwd.set(0, 0, -1).applyQuaternion(camQ); tx = PJ.x[i] + _fwd.x * 20; ty = PJ.y[i] + _fwd.y * 20; tz = PJ.z[i] + _fwd.z * 20; }
    const dx = tx - PJ.x[i], dy = ty - PJ.y[i], dz = tz - PJ.z[i], l = Math.hypot(dx, dy, dz) || 1;
    PJ.vx[i] = dx / l * 24; PJ.vy[i] = dy / l * 24; PJ.vz[i] = dz / l * 24;
    PJ.hostile[i] = 0; PJ.dmg[i] = 30; PJ.life[i] = 3;
    pjCore.setColorAt(i, COL.back); pjHalo.setColorAt(i, COL.back);
    pjCore.instanceColor.needsUpdate = true; pjHalo.instanceColor.needsUpdate = true;
    addFocus(10); G.addTrick('Retur', 150);
  }
  function killProj(i) { PJ.life[i] = 0; pjCore.setMatrixAt(i, ZERO_M); pjHalo.setMatrixAt(i, ZERO_M); }
  function updateProjectiles(dt) {
    if (pjCount <= 0) return;
    let alive = 0;
    for (let i = 0; i < PN; i++) {
      if (PJ.life[i] <= 0) continue;
      PJ.life[i] -= dt;
      const vx = PJ.vx[i], vy = PJ.vy[i], vz = PJ.vz[i], sp = Math.hypot(vx, vy, vz) || 1;
      _v1.set(PJ.x[i], PJ.y[i], PJ.z[i]); _v2.set(vx / sp, vy / sp, vz / sp);
      let dead = PJ.life[i] <= 0;
      if (!dead && G.castStatic(_v1, _v2, sp * dt + 0.1)) { dead = true; G.particles(_v1, 6, PJ.hostile[i] ? '#ffb054' : '#d8f0ff', 3, 0.3); }
      const nx = PJ.x[i] += vx * dt, ny = PJ.y[i] += vy * dt, nz = PJ.z[i] += vz * dt;
      if (!dead) {
        if (PJ.hostile[i]) {
          if (segDist(nx, ny, nz, tgtX, pFeetY + 0.2, tgtZ, tgtX, headY, tgtZ) < 0.42) {
            dead = true;
            if (hitPlayer(PJ.dmg[i], vx / sp * 4, vz / sp * 4, 1.5)) G.particles(_v1.set(nx, ny, nz), 10, '#ffb054', 4, 0.3);
          } else if (G.inXR) {
            for (let k = 0; k < 2; k++) {
              const h = handList[k];
              if (h.vel.lengthSq() > 3.2 && Math.hypot(h.pos.x - nx, h.pos.y - ny, h.pos.z - nz) < 0.32) { deflect(i); buzz(h, 0.7, 60); break; }
            }
          }
        } else {
          for (let k = 0; k < active.length; k++) {
            const e = active[k]; if (e.state === 'ko') continue;
            const b = e.body.position;
            if (Math.abs(ny - b.y) < e.hh + 0.25 && Math.hypot(nx - b.x, nz - b.z) < e.def.r + 0.3) {
              hurt(e, PJ.dmg[i], vx / sp * 5, 3, vz / sp * 5, 'proj'); registerHit(20); dead = true; break;
            }
          }
        }
      }
      if (dead) { killProj(i); continue; }
      alive++;
      const s = 1 + 0.18 * Math.sin(G.time * 25 + i);
      _m4.makeScale(s, s, s); _m4.setPosition(nx, ny, nz);
      pjCore.setMatrixAt(i, _m4); pjHalo.setMatrixAt(i, _m4);
    }
    pjCount = alive;
    pjCore.instanceMatrix.needsUpdate = true; pjHalo.instanceMatrix.needsUpdate = true;
  }
  function clearProjectiles() { for (let i = 0; i < PN; i++) if (PJ.life[i] > 0) killProj(i); pjCount = 0; pjCore.instanceMatrix.needsUpdate = true; pjHalo.instanceMatrix.needsUpdate = true; }

  // ---------- small world effects ----------
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#ffb054', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  ring.visible = false; scene.add(ring);
  let ringT = 9;
  const beaconGeo = new THREE.CylinderGeometry(1.3, 1.3, 320, 12, 1, true); beaconGeo.translate(0, 160, 0);
  const beacon = new THREE.Mesh(beaconGeo, new THREE.MeshBasicMaterial({ color: '#ff3a2a', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }));
  beacon.visible = false; beacon.frustumCulled = false; scene.add(beacon);
  const marker = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.26, 4).rotateX(Math.PI),
    new THREE.MeshBasicMaterial({ color: '#ffb054', transparent: true, depthTest: false, depthWrite: false, fog: false }));
  marker.renderOrder = 6; marker.visible = false; scene.add(marker);

  // ---------- damage to enemies ----------
  function guarded(e) {
    if (e.webbed || e.blockT > 0) return e.blockT > 0 && !e.webbed;
    const s = e.state;
    // brutes always keep their guard up; thugs raise it now and then when they see the hit coming (a fresh exchange)
    if (e.type === 'brute') return s === 'idle' || s === 'chase' || s === 'windup' || s === 'attack' || s === 'recover';
    if (e.type === 'thug') return (s === 'chase' || s === 'recover') && G.time - e.lastHitT > 1.4 && Math.random() < 0.3;
    return false;
  }
  function hurt(e, dmg, kx, ky, kz, kind) {
    if (!e.inUse) return false;
    const b = e.body, boss = e.type === 'boss';
    e.ctl = false;
    if (e.state === 'ko') { b.velocity.x += kx; b.velocity.z += kz; if (ky > 0) b.velocity.y = Math.max(b.velocity.y, ky * 0.6); return false; }
    aggroEnc(e.enc);
    const melee = kind === 'punch' || kind === 'heavy';
    if (melee && guarded(e)) {
      if (kind === 'heavy') {   // a kick or a full-power swing smashes through the guard
        e.blockT = 0; e.lastHitT = G.time;
        G.particles(_v1.set(b.position.x, b.position.y + 0.4, b.position.z), 16, '#ffe27a', 5, 0.4);
        snd.impact(0.8); releaseToken(e); setState(e, 'stagger'); e.stagDur = 0.9;
        b.velocity.x += kx * 0.6; b.velocity.z += kz * 0.6;
        G.addTrick('Garden bruten', 150);
        e.hp -= dmg * 0.5; e.flash = 1;
        if (e.hp <= 0) knockOut(e, kind);
        return true;
      }
      e.blockT = 0.45; e.flash = 0.4;
      b.velocity.x += kx * 0.2; b.velocity.z += kz * 0.2;
      G.particles(_v1.set(b.position.x, b.position.y + 0.3, b.position.z), 8, '#e9edf4', 3, 0.3);
      snd.impact(0.3);
      G.fire('enemyBlock', { enemy: e });
      if (e.type === 'thug' && e.state !== 'windup' && Math.random() < 0.5 && e.cd > 0.3) e.cd = 0.25;   // and punishes the swing
      hint('block', 'Blockerar!', G.inXR ? 'Slå med full kraft för att bryta garden – eller nät och kast' : 'Var tredje slag är en spark som bryter garden – eller ryck med E', '#ffb054');
      return false;
    }
    e.lastHitT = G.time;
    if (boss) {
      if (melee) dmg *= e.state === 'stun' ? 1.4 : 0.5;
      else if (kind !== 'finisher') dmg *= 0.8;
      kx *= 0.12; kz *= 0.12; ky = 0;
    } else if (e.type === 'brute') { kx *= 0.6; kz *= 0.6; ky *= 0.8; }
    if (e.webbed) dmg *= 1.6;
    e.hp -= dmg; e.flash = 1; e.hitStop = 0.05; e.hitSide = Math.random() < 0.5 ? -1 : 1;
    G.fire('enemyHit', { enemy: e, damage: dmg });
    b.velocity.x += kx; b.velocity.z += kz;
    if (ky > 0) b.velocity.y = Math.max(b.velocity.y, ky); else if (ky < 0) b.velocity.y = ky;
    if (e.hp <= 0) { knockOut(e, kind); return true; }
    if (boss) return true;
    releaseToken(e);
    if (e.type === 'drone') { if (kind !== 'env') { setState(e, 'air'); e.thrownT = 1; e.spin = 6 * e.hitSide; } return true; }
    if (e.webbed) {
      if (e.hp <= e.maxHp * 0.3) { knockOut(e, 'web'); G.addTrick('Inspunnen', 150); }
      else if (ky > 4 || Math.hypot(kx, kz) > 7) { setState(e, 'air'); e.thrownT = 1.2; }
      return true;
    }
    const kh = Math.hypot(kx, kz);
    if (ky > 4 || ky < -4 || kh > 6.5 || e.state === 'air') {
      setState(e, 'air'); e.thrownT = kh > 6.5 ? 1.2 : 0.6;
      e.spin = ky > 4 ? 4 + Math.random() * 2 : 6;
    } else { setState(e, 'stagger'); e.stagDur = 0.4; }
    return true;
  }
  function knockOut(e, why) {
    if (e.state === 'ko') return;
    releaseToken(e); e.hp = 0; e.koT = 0; e.hover = false; e.bar.visible = false;
    e.pose.rx = Math.atan2(Math.sin(e.pose.rx), Math.cos(e.pose.rx));
    e.downSide = e.pose.rx < -0.3 ? -1 : 1;
    setState(e, 'ko');
    if (why === 'finisher' || why === 'web') { e.webbed = true; e.cocoon.visible = e.type !== 'drone' && e.type !== 'boss'; }
    const p = e.body.position, boss = e.type === 'boss';
    G.fire('enemyDown', { enemy: e });
    snd.down();
    registerHit(e.def.pts);
    G.particles(p, boss ? 80 : 18, e.type === 'drone' ? '#ffb054' : '#ffffff', boss ? 9 : 4, 0.6);
    if (why === 'water') G.addTrick('Plask', 150);
    if (boss) { G.popup('Järnkråkan besegrad!', 'Kråkorna har förlorat sin ledare', '#9fe39a'); G.music?.stinger?.('victory'); }
  }
  function pin(e) {   // webbed and slammed into a wall or the ground: stuck there for good
    e.webbed = true; e.cocoon.visible = true;
    knockOut(e, 'pin');
    e.pinned = true; e.pinPos.copy(e.body.position);
    for (const h of handList) if (h.web && h.web.prop === e) G.dropWeb(h, false);
    G.particles(e.body.position, 24, '#f3f6fb', 4, 0.3);
    G.addTrick('Fastnätad', 250);
  }
  function stun(e, dur) {
    releaseToken(e); setState(e, 'stun'); e.stunDur = dur; e.hover = false;
    G.particles(_v1.set(e.body.position.x, e.body.position.y + e.hh, e.body.position.z), 12, '#ffe27a', 3, 0.8);
  }
  function webHit(e) {
    if (!e.inUse || e.state === 'ko') return;
    aggroEnc(e.enc);
    if (G.time - e.webT > 4) e.webHits = 0;
    e.webHits++; e.webT = G.time; e.ctl = false;
    addFocus(4); registerHit(5);
    G.particles(e.body.position, 8, '#f3f6fb', 3, 0.3);
    if (e.type === 'drone') {   // a web clogs the rotors: it drops out of the sky
      e.webDowned = true; releaseToken(e); setState(e, 'air'); e.spin = 4; e.hp -= 8; e.flash = 1;
      if (e.hp <= 0) knockOut(e, 'web');
      return;
    }
    if (e.type === 'boss') {
      if (e.webHits >= 3 && e.webCD <= 0 && e.state !== 'stun') {
        e.webHits = 0; e.webCD = 10; stun(e, 2.2);
        G.popup('Inspunnen!', 'Järnkråkan sitter fast en stund – slå till!', '#cfe9ff');
      }
      return;
    }
    if (e.state === 'windup') { releaseToken(e); setState(e, 'stagger'); }   // a web in the face breaks the attack
    if (e.webHits >= (e.type === 'brute' ? 5 : 3) && !e.webbed) {
      e.webbed = true; e.webHits = 0; e.webDur = e.type === 'brute' ? 5 : 7; e.cocoon.visible = true;
      releaseToken(e); snd.impact(0.3);
      if (e.hp <= e.maxHp * 0.3) { knockOut(e, 'web'); G.addTrick('Inspunnen', 150); return; }
      if (e.state !== 'grabbed' && e.state !== 'air') setState(e, 'webbed');
    }
    // a crow on its feet and fighting fit plants its heels: the web only jerks him off balance, then snaps.
    // Only a stunned, staggered, floored, cocooned or badly hurt crow can be hauled up and thrown.
    if (!liftable(e)) e.snapWeb = 0.01;
  }
  function liftable(e) {
    if (e.webbed || e.state === 'ko') return true;
    const s = e.state, weak = e.hp <= e.maxHp * (e.type === 'brute' ? 0.25 : 0.4);
    if (s === 'stun' || s === 'down' || s === 'getup' || s === 'air') return true;
    if (e.type === 'brute') return weak && s === 'stagger';
    return weak || (s === 'stagger' && !e.snapStag);   // the jerk from a snapped web doesn't count as an opening
  }
  function snapWebs(e) {
    e.snapWeb = 0;
    let hit = false;
    for (let i = 0; i < 2; i++) { const w = handList[i].web; if (w && w.prop === e) { G.dropWeb(handList[i], false); hit = true; } }
    if (!hit) return;
    // jerked towards the hero and staggered – a perfect opening for fists
    const b = e.body, dx = tgtX - b.position.x, dz = tgtZ - b.position.z, d = Math.hypot(dx, dz) || 1, pull = e.type === 'brute' ? 2.5 : 5;
    b.velocity.x = dx / d * pull; b.velocity.z = dz / d * pull; b.velocity.y = Math.max(b.velocity.y, 1.5);
    releaseToken(e); setState(e, 'stagger'); e.stagDur = e.type === 'brute' ? 0.35 : 0.6; e.snapStag = true;
    G.particles(_v1.set(b.position.x, b.position.y + 0.3, b.position.z), 10, '#f3f6fb', 3, 0.3);
    hint('webSnap', 'Han står emot!', G.inXR ? 'Ryck till dig honom och slå – trötta eller omtöcknade fiender kan kastas' : 'Ryck till dig och slå – bara omtöcknade eller svaga fiender kan kastas', '#ffb054');
  }
  function thrown(e) {
    // cap the launch: a flick of the wrist shouldn't send a grown man into the next district
    const v = e.body.velocity, sp = v.length(), cap = e.type === 'brute' ? 11 : 15;
    if (sp > cap) v.scale(cap / sp, v);
    e.thrownT = 2.2; e.spin = (Math.random() < 0.5 ? -1 : 1) * (7 + Math.random() * 4); e.ctl = false;
    if (e.state !== 'ko') { releaseToken(e); setState(e, 'air'); }
    registerHit(15); addFocus(5);
  }
  function fellOut(e) {
    if (e.type === 'boss') { bossHome(e); return; }
    if (e.state !== 'ko') knockOut(e, 'water');
    despawn(e);
  }
  function bossHome(e) {
    const en = e.enc;
    const x = en ? en.x : e.home.p.x, z = en ? en.z : e.home.p.z, y = en ? en.y + e.hh + 1.5 : e.home.p.y + 1;
    e.body.position.set(x, y, z); e.body.velocity.set(0, 0, 0); e.waterT = 0;
    setState(e, 'chase');
  }
  function processImpact(e) {
    const imp = e.impact, o = e.impBody, ny = e.impNy;
    e.impact = 0; e.impBody = null;
    if (!o || o === pBody) return;
    const b = e.body, v = b.velocity;
    if (o.mass === 0) {   // static world
      const wall = Math.abs(ny) < 0.5;
      if (e.state === 'attack' && e.atk === 'charge' && wall && imp > 3) {
        stun(e, 2.6); snd.impact(0.8);
        hint('bruteWall', 'Rakt in i väggen!', 'Han är omtöcknad – slå till nu', '#ffb054');
        return;
      }
      if (e.thrownT <= 0 || e.state === 'ko') return;
      // throwing is a set-up, not a kill: a smash hurts and floors them, the fists finish the job
      if (wall && imp > 6) {
        if (e.webbed && e.type !== 'boss' && e.hp <= e.maxHp * 0.35) { pin(e); return; }
        hurt(e, Math.min(e.maxHp * 0.22, (imp - 4) * 2.5), 0, 0, 0, 'env'); e.recoverOK = false; G.addTrick('Väggsmäll', 200); snd.impact(0.8);
      } else if (ny > 0.5 && imp > 5 && e.webbed && e.type !== 'boss' && e.hp <= e.maxHp * 0.35) pin(e);
      else if (ny > 0.5 && imp > 9) { hurt(e, Math.min(e.maxHp * 0.12, (imp - 7) * 2), 0, 0, 0, 'env'); e.recoverOK = false; snd.impact(0.6); }
      return;
    }
    const other = byBody.get(o);
    if (other) {   // thrown (or swung) into another crow
      if (e.thrownT > 0 && imp > 5 && other.inUse && other.state !== 'ko') {
        hurt(other, Math.min(other.maxHp * 0.3, (imp - 3) * 3), v.x * 0.5, 4, v.z * 0.5, 'throw');
        if (other.state !== 'ko') other.thrownT = Math.max(other.thrownT, 1);
        if (e.state !== 'ko') { hurt(e, Math.min(e.maxHp * 0.15, (imp - 3) * 1.5), 0, 0, 0, 'env'); e.recoverOK = false; }
        G.addTrick('Kägelträff', 250); snd.impact(0.9);
      }
      return;
    }
    if (imp > 5 && o.velocity.lengthSquared() > 16) {   // a thrown crate / barrel / ball / car
      let p = null;
      for (let i = 0; i < props.length; i++) if (props[i].body === o) { p = props[i]; break; }
      if (p && !p.isEnemy) {
        const m = clamp(p.mass / 25, 0.3, 4), dmg = Math.min(e.maxHp * 0.35, (imp - 4) * 3 * m);
        hurt(e, dmg, o.velocity.x * 0.35, 2 + m, o.velocity.z * 0.35, 'throw');
        registerHit(15); addFocus(5);
        if (dmg > 20) G.addTrick('Fullträff', 150);
        snd.impact(Math.min(1, m * 0.4));
      }
    }
  }

  // ---------- damage to the player ----------
  function hitPlayer(dmg, kx, kz, ky) {
    if (P.down || P.inv > 0 || !G.playing) return false;
    P.hp = Math.max(0, P.hp - dmg); P.inv = 0.55; P.lastHurt = G.time; P.flash = 1;
    const v = pBody.velocity; v.x += kx; v.z += kz; v.y = Math.max(v.y, ky);
    P.combo = 0; P.comboScore = 0; P.comboT = 0; P.lunge = null;
    G.fire('playerHit', { damage: dmg, health: P.hp });
    if (!G.audio) snd.impact(0.7);
    buzz(handList[0], 0.8, 90); buzz(handList[1], 0.8, 90);
    if (P.hp <= 0) playerDown();
    return true;
  }
  function playerDown() {
    P.down = true; P.downT = 0; P.focus = 0; P.lunge = null;
    G.popup('Besegrad', 'Du vaknar vid närmaste startpunkt', '#ff7a7a');
    G.fire('playerDown', {});
    G.music?.stinger?.('fail');
  }
  function respawn() {
    const px = pBody.position.x, pz = pBody.position.z;
    let best = null, bd = Infinity;
    for (const r of G.regions || []) {
      if (!r || !r.spawn || !r.center) continue;
      const d = (r.center[0] - px) ** 2 + (r.center[1] - pz) ** 2;
      if (d < bd) { bd = d; best = r; }
    }
    if (best) G.teleport(best.spawn, best.yaw || 0); else G.teleport(G.acts[0].spawn, G.acts[0].yaw);
    P.hp = P.max; P.down = false; P.inv = 2; P.focusFullShown = false;
    for (const en of encounters) en.aggro = false;
    for (const e of active) if (e.state !== 'ko') { releaseToken(e); if (e.type !== 'drone') setState(e, 'idle'); }
    if (crime.enc) { removeEncounter(crime.enc); crime.enc = null; }
    clearProjectiles();
  }

  // ---------- player offence ----------
  function pickTarget(maxD) {
    _fwd.set(0, 0, -1).applyQuaternion(camQ);
    const ox = pBody.position.x, oy = pBody.position.y + 0.9, oz = pBody.position.z;
    let best = null, bs = Infinity;
    for (let i = 0; i < active.length; i++) {
      const e = active[i];
      if (e.state === 'ko' || e.pinned) continue;
      const p = e.body.position, vx = p.x - ox, vy = p.y - oy, vz = p.z - oz, d = Math.hypot(vx, vy, vz);
      if (d > maxD) continue;
      const c = (vx * _fwd.x + vy * _fwd.y + vz * _fwd.z) / (d || 1);
      if (c < 0.25 && d > 3) continue;
      let s = d * (1.7 - c);
      if (e === P.target) s *= 0.75;
      if (e.webbed) s *= 1.4;
      if (s < bs) { bs = s; best = e; }
    }
    return best;
  }
  function hitFx(e, s, x, y, z) {
    G.particles(_v1.set(x, y, z), 8 + Math.round(s * 10), '#ffe2a8', 3 + 4 * s, 0.4);
    snd.punch();
  }
  // slow motion: the page multiplies its frame time by G.timeScale; eased back to 1 in the update
  let slowT = 0, slowK = 1;
  function slowmo(k, dur) { if (G.inXR) k = Math.max(k, 0.55); if (k <= slowK || slowT <= 0) { slowK = k; slowT = dur; } }
  function counter(t) {   // after a perfect dodge: one devastating strike on the attacker
    P.counterT = 0; P.counterOn = null;
    const pb = pBody.position, b = t.body.position;
    let dx = b.x - pb.x, dz = b.z - pb.z; const dh = Math.hypot(dx, dz) || 1; dx /= dh; dz /= dh;
    const ok = hurt(t, t.type === 'boss' ? 45 : t.maxHp * 0.55, dx * 9, 6, dz * 9, 'counter');
    if (t.state !== 'ko' && t.type !== 'boss') { setState(t, 'air'); t.thrownT = 1.2; t.spin = 7; t.recoverOK = false; }
    G.particles(_v1.set(b.x, b.y + 0.3, b.z), 36, '#cfe9ff', 7, 0.5);
    snd.impact(1); slowmo(0.3, 0.45);
    G.fire('punch', { hand: 'right', target: t, strength: 1 });
    G.addTrick('Kontring', 300);
    if (ok) { addFocus(18); registerHit(40); }
  }
  function deskAttack() {
    if (P.atkCD > 0) return;
    P.atkCD = 0.2;
    if (P.counterT > 0 && P.counterOn && P.counterOn.inUse && P.counterOn.state !== 'ko' && distTo(P.counterOn) < 6) {
      const t = P.counterOn; P.target = t;
      if (distTo(t) > 2.2) { P.lunge = t; P.lungeT = 0.4; P.lungeMode = 'counter'; } else counter(t);
      return;
    }
    P.chain = G.time - P.lastAtk < 0.85 ? (P.chain + 1) % 4 : 0; P.lastAtk = G.time;
    const t = pickTarget(10);
    if (!t) {
      if (P.chain === 2) G.fire('kick', { target: null });
      else G.fire('punch', { hand: P.chain % 2 ? 'left' : 'right', target: null, strength: 0.4 });
      if (sfx.ctx && !G.audio) sfx.whoosh();
      return;
    }
    P.target = t;
    if (distTo(t) > 2.2) { P.lunge = t; P.lungeT = 0.45; P.lungeMode = 'hit'; }
    else deskStrike(t);
  }
  function distTo(e) { const b = e.body.position, p = pBody.position; return Math.hypot(b.x - p.x, (b.y - e.hh + 0.6) - p.y, b.z - p.z); }
  function deskStrike(t) {
    const pb = pBody.position, b = t.body.position;
    let dx = b.x - pb.x, dz = b.z - pb.z; const dh = Math.hypot(dx, dz) || 1; dx /= dh; dz /= dh;
    const c = P.chain, airMe = !S.grounded && !S.clinging;
    let dmg = 13, kh = 3.2, ky = 0, kick = false;
    if (t.state === 'air' && airMe) {   // air juggle: keep both of you up there
      dmg = 12; kh = 1; ky = 4; pBody.velocity.y = Math.max(pBody.velocity.y, 4.5);
      if (c === 3) { ky = -16; kh = 2; }
    } else if (c === 2) { dmg = 17; kh = 7; ky = 2; kick = true; }
    else if (c === 3) { dmg = 20; kh = 1.5; ky = 9.5; }
    const ok = hurt(t, dmg, dx * kh, ky, dz * kh, c >= 2 ? 'heavy' : 'punch');
    if (ok && c === 3 && t.state !== 'ko') slowmo(0.6, 0.12);
    hitFx(t, c >= 2 ? 1 : 0.5, b.x - dx * t.def.r, b.y + 0.2, b.z - dz * t.def.r);
    if (kick) G.fire('kick', { target: t });
    else G.fire('punch', { hand: c % 2 ? 'left' : 'right', target: t, strength: c === 3 ? 1 : 0.6 });
    if (ok) { addFocus(7); registerHit(10 + c * 3); }
  }
  function startFinisher(t) {
    if (distTo(t) > 2.4) { P.lunge = t; P.lungeT = 0.5; P.lungeMode = 'fin'; }
    else doFinisher(t);
  }
  function doFinisher(t) {
    P.focus = 0; P.focusFullShown = false;
    const pb = pBody.position, b = t.body.position;
    let dx = b.x - pb.x, dz = b.z - pb.z; const dh = Math.hypot(dx, dz) || 1; dx /= dh; dz /= dh;
    if (t.type === 'boss') { hurt(t, t.maxHp * 0.18, 0, 0, 0, 'finisher'); if (t.state !== 'ko') stun(t, 2); }
    else {
      knockOut(t, 'finisher');
      t.body.velocity.set(dx * 7, 6, dz * 7); t.thrownT = 1;
    }
    G.particles(_v1.set(b.x, b.y + 0.3, b.z), 50, '#ffffff', 8, 0.6);
    snd.impact(1); slowmo(0.2, 0.7);
    G.fire('finisher', { target: t });
    G.fire('punch', { hand: 'right', target: t, strength: 1 });
    G.addTrick('Avslutare', 500);
    buzz(handList[0], 1, 140); buzz(handList[1], 1, 140);
  }
  function updateLunge(dt) {
    const t = P.lunge; if (!t) return;
    P.lungeT -= dt;
    if (!t.inUse || (t.state === 'ko' && P.lungeMode !== 'fin') || P.down) { P.lunge = null; return; }
    const b = t.body.position, pb = pBody.position;
    const dx = b.x - pb.x, dy = (b.y - t.hh + 0.6) - pb.y, dz = b.z - pb.z, d = Math.hypot(dx, dy, dz) || 1;
    const reach = 1.4 + t.def.r;
    if (d < reach + 0.3 || P.lungeT <= 0) {
      P.lunge = null;
      pBody.velocity.set(dx / d * 2, dy > 0.5 ? 3 : Math.min(pBody.velocity.y, 1), dz / d * 2);
      if (d < reach + 1.6) { if (P.lungeMode === 'fin') doFinisher(t); else if (P.lungeMode === 'counter') counter(t); else deskStrike(t); }
      return;
    }
    const sp = P.lungeMode === 'hit' ? 18 : 26;
    pBody.velocity.set(dx / d * sp, dy / d * sp + (dy > 0 ? 1 : 0), dz / d * sp);
    P.inv = Math.max(P.inv, 0.08);   // zipping in shouldn't get you clipped by a stray swing
  }
  function dodge() {
    if (P.dodgeCD > 0 || P.down) return;
    P.dodgeCD = 0.5;
    // the most urgent threat: an attacker about to strike, else the nearest incoming orb
    let th = null, best = Infinity, perfect = false, ax = 0, az = 0;
    for (let i = 0; i < active.length; i++) {
      const e = active[i];
      if (e.state !== 'windup' && e.state !== 'attack' && e.state !== 'dive' && e.state !== 'fly') continue;
      const left = e.state === 'windup' ? e.windDur - e.st : 0;
      const s = left + e.distH * 0.05;
      if (s < best) { best = s; th = e; }
    }
    const px = pBody.position.x, pz = pBody.position.z;
    if (th) {
      ax = px - th.body.position.x; az = pz - th.body.position.z;
      perfect = (th.state === 'windup' && th.windDur - th.st < 0.32) || (th.state === 'attack' && th.atk === 'combo' && th.comboN === 2 && th.st > 0.45) ||
        (th.state === 'attack' && th.atk === 'lunge' && !th.hitDone) || (th.state === 'attack' && th.st < 0.15 && !th.hitDone) || th.state === 'dive' || (th.state === 'fly' && th.locked);
    } else {
      // dodge across an incoming orb's path ("away" = the way it travels)
      let pd = 25;
      for (let i = 0; i < PN; i++) {
        if (PJ.life[i] <= 0 || !PJ.hostile[i]) continue;
        const d = Math.hypot(PJ.x[i] - px, PJ.z[i] - pz);
        if (d < pd) { pd = d; ax = PJ.vx[i]; az = PJ.vz[i]; }
      }
      perfect = pd < 3.5;
    }
    if (ax === 0 && az === 0) { _fwd.set(0, 0, -1).applyQuaternion(camQ); ax = -_fwd.x; az = -_fwd.z; }
    const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
    // sideways out of the line of attack: the side you steer to, else away from the camera's left/right
    let sg;
    if (G.inXR) sg = handList[0].in.sx > 0.3 ? 1 : handList[0].in.sx < -0.3 ? -1 : (Math.random() < 0.5 ? -1 : 1);
    else sg = G.keys.KeyD ? 1 : G.keys.KeyA ? -1 : (Math.random() < 0.5 ? -1 : 1);
    _fwd.set(0, 0, -1).applyQuaternion(camQ);
    const rx = -_fwd.z, rz = _fwd.x, rl = Math.hypot(rx, rz) || 1;   // camera right on the ground
    let sx = -az, sz = ax;
    if ((sx * rx + sz * rz) / rl * sg < 0) { sx = -sx; sz = -sz; }
    const v = pBody.velocity;
    v.x = sx * 10.5 + ax * 4.5; v.z = sz * 10.5 + az * 4.5;
    v.y = S.grounded ? 4.2 : Math.max(v.y, 1.5);
    P.inv = 0.5;
    if (perfect) {
      if (th) {
        th.dodged = true;
        if (th.type !== 'drone' && th.type !== 'gunner') {
          P.counterT = 1.3; P.counterOn = th;
          hint('counter', 'Kontra!', G.inXR ? 'Slå direkt efter en perfekt undanmanöver' : 'Tryck R direkt efter en perfekt undanmanöver', '#cfe9ff');
        }
      }
      P.inv = 0.75; addFocus(22); slowmo(0.35, 0.35);
      G.addTrick('Perfekt undanmanöver', 150);
    } else addFocus(6);
    G.fire('dodge', {});
    snd.dodge();
  }
  function vrPunch(h, e, sp) {
    const s = clamp((sp - 2.5) / 4, 0, 1), v = h.vel, inv = 1 / sp;
    if (P.focus >= 100 && sp > 5) { doFinisher(e); buzz(h, 1, 120); return; }
    if (P.counterT > 0 && P.counterOn === e) { counter(e); buzz(h, 1, 100); return; }
    const up = v.y > 2 && v.y > 0.6 * sp, down = v.y < -2.5 && e.state === 'air';
    const kh = 2.5 + 5.5 * s;
    let kx = v.x * inv * kh, kz = v.z * inv * kh, ky = 0;
    if (up) { ky = 8 + 3 * s; kx *= 0.3; kz *= 0.3; }
    else if (down) ky = -12;
    else if (e.state === 'air') ky = 3.5;   // keep the juggle going
    const ok = hurt(e, 8 + 14 * s, kx, ky, kz, s > 0.75 || up ? 'heavy' : 'punch');
    hitFx(e, s, h.pos.x, h.pos.y, h.pos.z);
    buzz(h, 0.35 + 0.6 * s, 50 + 40 * s);
    G.fire('punch', { hand: h.side, target: e, strength: s });
    if (ok) { addFocus(6); registerHit(10 + Math.round(10 * s)); }
  }
  function vrInput(dt) {
    for (let i = 0; i < 2; i++) {
      const h = handList[i];
      P.pcd[i] -= dt;
      const sp = h.vel.length();
      if (sp < 2.5 || P.pcd[i] > 0) continue;
      const vx = h.vel.x, vy = h.vel.y, vz = h.vel.z;
      let best = null, bd = 0.38;
      for (let k = 0; k < active.length; k++) {
        const e = active[k];
        if (e.state === 'ko' || e.pinned) continue;
        const b = e.body.position, dx = h.pos.x - b.x, dz = h.pos.z - b.z;
        if (dx * dx + dz * dz > 4) continue;
        const drone = e.type === 'drone';
        const cy = clamp(h.pos.y, drone ? b.y : b.y - e.hh + 0.25, drone ? b.y : b.y + e.hh - 0.05), dy = h.pos.y - cy;
        // the fist must move towards the body (uppercuts excepted), so pulling back never counts
        if (vy < 2 && dx * vx + dy * vy + dz * vz > 0) continue;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) - e.def.r;
        if (d < bd) { bd = d; best = e; }
      }
      if (!best) continue;
      P.pcd[i] = 0.28;
      vrPunch(h, best, sp);
    }
    if (G.pressed(hands.right, 'b') && S.grounded) dodge();
  }
  let prevR = false, prevG = false, prevX = false, tgtT = 0;
  function deskInput(dt) {
    const k = G.keys, r = !!k.KeyR, g = !!k.KeyG, x = !!k.KeyX;
    if (r && !prevR) deskAttack();
    if (g && !prevG) dodge();
    if (x && !prevX) {
      const t = pickTarget(12);
      if (P.focus >= 100 && t) startFinisher(t);
      else if (P.focus < 100) hint('focusLow', 'Fokus inte full än', 'Slag, undanmanövrar och trick fyller mätaren', '#cfe9ff');
    }
    prevR = r; prevG = g; prevX = x;
    tgtT -= dt;
    if (tgtT <= 0) { tgtT = 0.1; const t = pickTarget(10); if (!P.lunge) P.target = t; }
  }

  // ---------- enemy AI ----------
  function steer(e, dt, vx, vz, rate) {   // blend the horizontal velocity, remember what we set (to spot yanks)
    const v = e.body.velocity, k = 1 - Math.exp(-rate * dt);
    v.x += (vx - v.x) * k; v.z += (vz - v.z) * k;
    e.setVx = v.x; e.setVy = v.y; e.setVz = v.z; e.ctl = true;
  }
  function steer3(e, dt, vx, vy, vz, rate) {
    const v = e.body.velocity, k = 1 - Math.exp(-rate * dt);
    v.x += (vx - v.x) * k; v.y += (vy - v.y) * k; v.z += (vz - v.z) * k;
    e.setVx = v.x; e.setVy = v.y; e.setVz = v.z; e.ctl = true;
  }
  function faceTo(e, dt, rate, x, z) {
    const ty = Math.atan2(-(x - e.body.position.x), -(z - e.body.position.z));
    let df = ty - e.yaw; df = Math.atan2(Math.sin(df), Math.cos(df));
    e.yaw += df * Math.min(1, rate * dt);
  }
  function probeGround(e) {
    const p = e.body.position;
    _ra.set(p.x, p.y, p.z); _rb.set(p.x, p.y - e.hh - 0.3, p.z); _rr.reset();
    world.raycastClosest(_ra, _rb, RAY, _rr);
    return _rr.hasHit;
  }
  function clearShot(e) {
    const p = e.body.position;
    _v1.set(p.x, p.y + 0.3, p.z);
    _v2.set(tgtX - p.x, chestY - _v1.y, tgtZ - p.z);
    const d = _v2.length(); if (d < 0.5) return true;
    _v2.divideScalar(d);
    return !G.castStatic(_v1, _v2, d - 0.5);
  }
  function reachOK(e, reach) { return e.distH < reach + (G.inXR ? 0 : 0.3) && e.dy > -1.2 && e.dy < e.hh * 2 + 0.3; }
  function dist3(e) { const b = e.body.position, p = pBody.position; return Math.hypot(p.x - b.x, p.y + 0.5 - b.y, p.z - b.z); }
  function startWindup(e, atk) {
    e.atk = atk; setState(e, 'windup');
    e.windDur = WIND[atk] * (e.type === 'boss' && e.phase === 3 ? 0.8 : 1) * (0.9 + Math.random() * 0.25);
    const ranged = atk === 'shoot' || atk === 'zap' || atk === 'toss';
    if (!e.hasToken && !ranged) { e.hasToken = true; tokens++; }
    lastGrant = G.time; e.dodged = false; e.hitDone = false;
    const p = e.body.position; spiderSense(p.x, p.y + 0.4, p.z);
  }
  function endAttack(e, rec) {
    releaseToken(e); e.recDur = rec; setState(e, 'recover');
    e.cd = e.type === 'gunner' ? 1.6 + Math.random() * 1.2 : e.type === 'drone' ? 1.8 + Math.random() * 1.2 : 0.7 + Math.random() * 1.1;
  }
  // lead the target a little: shots aimed at where a swinging hero will be
  function aimAt(sx, sy, sz, speed, out) {
    const v = pBody.velocity, d = Math.hypot(tgtX - sx, chestY - sy, tgtZ - sz), t = Math.min(0.9, d / speed) * 0.7;
    out.set(tgtX + v.x * t + (Math.random() - 0.5) * 0.6, chestY + v.y * t * 0.5, tgtZ + v.z * t + (Math.random() - 0.5) * 0.6);
    return out;
  }
  const _aim = new THREE.Vector3();
  function shootOnce(e, col, speed, dmg) {
    const m = muzzle(e, 0.7, 0.3, 0.35), mx = m.x, my = m.y, mz = m.z;
    aimAt(mx, my, mz, speed, _aim);
    fireProj(mx, my, mz, _aim.x, _aim.y, _aim.z, speed, dmg, col, e, true);
    snd.shot();
    G.particles(_v1.set(mx, my, mz), 4, '#ffd27a', 2, 0.15);
  }
  function muzzle(e, fwd, side, up) {   // a point on the enemy in its own frame (forward = -z after yaw)
    const p = e.body.position, sy = Math.sin(e.yaw), cy = Math.cos(e.yaw);
    _v1.set(p.x - sy * fwd + cy * side, p.y + up, p.z - cy * fwd - sy * side);
    return _v1;
  }
  function attackStart(e) {
    setState(e, 'attack'); e.hitDone = false;
    const a = e.atk;
    if (a === 'charge') { e.chX = e.dirX; e.chZ = e.dirZ; }
    else if (a === 'shoot') { e.burst = 3; e.burstT = 0; }
    else if (a === 'zap') { const m = muzzle(e, 0.45, 0, 0); aimAt(m.x, m.y, m.z, 19, _aim); fireProj(m.x, m.y, m.z, _aim.x, _aim.y, _aim.z, 19, e.def.dmg, COL.zap, e, true); snd.shot(); }
    else if (a === 'toss') {   // a brick (thugs) or a chunk of pavement (brutes) hurled at the hero
      const m = muzzle(e, 0.4, 0.35, 0.75), sp = e.type === 'brute' ? 17 : 20;
      aimAt(m.x, m.y, m.z, sp, _aim);
      fireProj(m.x, m.y, m.z, _aim.x, _aim.y, _aim.z, sp, e.type === 'brute' ? 14 : 8, COL.brick, e, true);
      if (sfx.ctx) sfx.whoosh();
    } else if (a === 'lunge') {   // a flying knee from a few metres out
      e.body.velocity.set(e.dirX * 10.5, 4.2, e.dirZ * 10.5); e.chX = e.dirX; e.chZ = e.dirZ;
    } else if (a === 'combo') e.comboN = 0;
  }
  function think(e, high) {
    let sx = 0, sz = 0; const p = e.body.position;
    for (let i = 0; i < active.length; i++) {
      const o = active[i]; if (o === e || o.state === 'ko') continue;
      const ox = p.x - o.body.position.x, oz = p.z - o.body.position.z, d2 = ox * ox + oz * oz;
      if (d2 < 4 && d2 > 1e-4) { const d = Math.sqrt(d2); sx += ox / d * (2 - d); sz += oz / d * (2 - d); }
    }
    e.sepX = sx; e.sepZ = sz;
    if (Math.random() < 0.12) e.strafe = -e.strafe;
    if (e.cd > 0 || P.down || e.tethered) return;
    const dist = e.distH, r = Math.random();
    // ranged attacks don't need a melee token, so the hero is always under some pressure
    if (e.type === 'gunner') { if (dist > 3 && dist < 34 && clearShot(e)) startWindup(e, 'shoot'); return; }
    if (e.type === 'drone') { if (dist < 24 && clearShot(e)) startWindup(e, 'zap'); return; }
    // out of reach (up on a lamp post, a wall, a roof edge): melee crows throw things instead
    if (((high && r < 0.3) || (dist > 11 && dist < 26 && r < 0.06)) && clearShot(e)) { startWindup(e, 'toss'); return; }
    if (tokens >= MAX_TOKENS || G.time - lastGrant < 0.3 || high) return;
    if (e.type === 'thug') {
      if (dist < 2.6) startWindup(e, r < 0.45 ? 'combo' : 'punch');
      else if (dist < 4.8) startWindup(e, r < 0.4 ? 'lunge' : 'punch');
      else if (dist < 7.5 && r < 0.3) startWindup(e, 'lunge');
    } else if (e.type === 'brute') {
      if (dist < 4) startWindup(e, 'slam');
      else if (dist > 5 && dist < 18 && r < 0.6) startWindup(e, 'charge');
    }
  }
  function landFromAir(e) {
    const w = Math.atan2(Math.sin(e.tumble), Math.cos(e.tumble));
    e.pose.rx = w; e.downSide = w < -0.3 ? -1 : 1; e.tumble = 0;
    const roll = e.recoverOK && e.hp > e.maxHp * 0.25 && Math.random() < (e.type === 'brute' ? 0.85 : 0.55);
    e.recoverOK = true;
    if (e.webbed) setState(e, 'webbed');
    else if (roll) { setState(e, 'land'); e.pose.rx = 0; G.particles(_v1.set(e.body.position.x, e.body.position.y - e.hh + 0.1, e.body.position.z), 8, '#cfc6b8', 2.5, 0.3); }   // lands on their feet, ready again
    else setState(e, 'down');
  }
  // what a crow does before it notices the hero: crime roles, else hanging around and talking
  function idleBehaviour(e, dt) {
    const p = e.body.position, role = e.role;
    e.roleT -= dt;
    if (role === 'menace' && e.civ && e.civ.state === 'cower') {   // looming over the victim, shoving now and then
      const c = e.civ, ox = Math.cos(e.uid * 2.1) * 1.25, oz = Math.sin(e.uid * 2.1) * 1.25;
      walkTo(e, dt, c.x + ox, c.z + oz, 2.4);
      faceTo(e, dt, 5, c.x, c.z);
      if (e.roleT <= 0) { e.roleT = 1.6 + Math.random() * 1.6; e.taunting = 0.45; c.flinch = 0.6; if (near(p, 45)) snd.punch(); }
      return;
    }
    if (role === 'bash' && e.enc && e.enc.target) {   // beating on the cash machine / the van's door
      const t = e.enc.target, ox = Math.cos(e.uid * 1.7) * 0.6;
      walkTo(e, dt, t.fx + ox, t.fz, 2.4);
      faceTo(e, dt, 6, t.x, t.z);
      if (e.roleT <= 0) {
        e.roleT = 0.7 + Math.random() * 0.4; e.taunting = 0.35;
        if (near(p, 60)) { G.particles(_v1.set(t.fx + (t.x - t.fx) * 0.6, p.y + 0.2, t.fz + (t.z - t.fz) * 0.6), 5, '#ffd27a', 3, 0.25); snd.impact(0.25); }
        t.hits = (t.hits || 0) + 1;
      }
      return;
    }
    if (role === 'carry' && e.enc && e.enc.target && e.enc.van) {   // hauling loot from the target to the getaway van
      const a = e.carry ? e.enc.van : e.enc.target, tx = a.fx, tz = a.fz;
      const dd = Math.hypot(tx - p.x, tz - p.z);
      walkTo(e, dt, tx, tz, e.carry ? 2.6 : 3.4);
      if (dd < 1.1) { e.carry = !e.carry; if (!e.carry) e.enc.loot = (e.enc.loot || 0) + 1; }
      return;
    }
    if (role === 'guard') {   // lookout: scans the street, gun raised
      steer(e, dt, 0, 0, 6);
      e.yaw += Math.sin(G.time * 0.6 + e.ph) * dt * 0.9;
      return;
    }
    // hanging around: amble between spots near home, gesturing while they talk
    if (e.roleT <= 0) {
      e.roleT = 3 + Math.random() * 4;
      const a = Math.random() * 6.283, r = Math.random() * 3;
      e.roleX = e.home.p.x + Math.cos(a) * r; e.roleZ = e.home.p.z + Math.sin(a) * r;
      if (Math.random() < 0.5) e.taunting = 0.9;
    }
    const dd = Math.hypot(e.roleX - p.x, e.roleZ - p.z);
    if (dd > 0.6) walkTo(e, dt, e.roleX, e.roleZ, 1.5);
    else { steer(e, dt, 0, 0, 6); if (e.enc) faceTo(e, dt, 1.5, e.enc.x, e.enc.z); }
  }
  function walkTo(e, dt, x, z, sp) {
    const p = e.body.position, dx = x - p.x, dz = z - p.z, dd = Math.hypot(dx, dz);
    if (dd < 0.25) { steer(e, dt, 0, 0, 8); return; }
    const k = Math.min(1, dd / 1.2) * sp;
    steer(e, dt, dx / dd * k + e.sepX, dz / dd * k + e.sepZ, 6);
    if (dd > 0.6) faceTo(e, dt, 6, x, z);
  }
  const near = (p, r) => (p.x - tgtX) ** 2 + (p.z - tgtZ) ** 2 < r * r;
  function notice(e) {   // first sight of the hero: a beat of surprise, then the fight
    e.noticed = true; e.role = null; e.carry = false;
    setState(e, 'alert'); e.alarm = 0.35 + Math.random() * 0.35;
  }
  function meleeHit(e, dmg, k, ky, reach) {
    if (e.dodged || !reachOK(e, reach)) return false;
    return hitPlayer(dmg, e.dirX * k, e.dirZ * k, ky);
  }
  function updateGround(e, dt) {
    const d = e.def, aggro = !!(e.enc && e.enc.aggro) && !P.down, melee = e.type !== 'gunner';
    switch (e.state) {
      case 'idle':
        idleBehaviour(e, dt);
        if (aggro) notice(e);
        break;
      case 'alert':   // "it's him!" – turn, point, then go
        steer(e, dt, 0, 0, 8); faceTo(e, dt, 9, tgtX, tgtZ);
        if (e.st > e.alarm) { setState(e, aggro ? 'chase' : 'idle'); e.cd = Math.random() * 0.6; }
        break;
      case 'land':   // rolled out of a throw and back on the feet
        steer(e, dt, 0, 0, 10); faceTo(e, dt, 8, tgtX, tgtZ);
        if (e.st > 0.4) setState(e, aggro ? 'chase' : 'idle');
        break;
      case 'chase': {
        if (!aggro) { setState(e, 'idle'); break; }
        const high = e.dy > 3.2 || e.dy < -3;
        let want = d.ring + (e.hasToken || !melee ? 0 : 1.6);
        if (high && melee) want = 3.5;
        // gunners keep their distance: back-pedal when the hero closes in, hop to a new angle now and then
        if (!melee) {
          e.repos -= dt;
          if (e.repos <= 0) { e.repos = 2.5 + Math.random() * 2.5; e.strafe = Math.random() < 0.5 ? -1 : 1; }
          if (e.distH < 6) want = 12;
        }
        const r = clamp((e.distH - want) * 1.1, -1, 1);
        const tg = e.distH < want + 4 ? e.strafe * (melee ? 0.75 : 0.9) : 0;
        const sp = d.speed * (e.tethered ? 0.3 : 1) * (e.distH > want + 5 ? 1 : 0.7);
        steer(e, dt, (e.dirX * r - e.dirZ * tg) * sp + e.sepX * 1.6, (e.dirZ * r + e.dirX * tg) * sp + e.sepZ * 1.6, 8);
        faceTo(e, dt, 8, tgtX, tgtZ);
        // waiting crows taunt: beckon, crack knuckles
        e.tauntT -= dt;
        if (e.tauntT <= 0) { e.tauntT = 4 + Math.random() * 5; if (melee && !e.hasToken && e.distH < 12) e.taunting = 1.1; }
        e.think -= dt;
        if (e.think <= 0) { e.think = 0.12 + Math.random() * 0.08; think(e, high); }
        break;
      }
      case 'windup': {
        const a = e.atk;
        if (a === 'punch' || a === 'slam' || a === 'combo') {   // step in while winding up – the red glow is the tell
          const want = a === 'slam' ? 1.9 : 1.3, r = clamp((e.distH - want) * 2, -0.5, 1);
          steer(e, dt, e.dirX * r * d.speed, e.dirZ * r * d.speed, 8); faceTo(e, dt, 7, tgtX, tgtZ);
        } else if (a === 'shoot' || a === 'toss') { steer(e, dt, -e.dirZ * e.strafe * 1.5, e.dirX * e.strafe * 1.5, 6); faceTo(e, dt, 8, tgtX, tgtZ); }
        else { steer(e, dt, 0, 0, 10); faceTo(e, dt, a === 'charge' ? 4 : 7, tgtX, tgtZ); }
        if (e.st >= e.windDur) attackStart(e);
        break;
      }
      case 'attack': {
        const a = e.atk;
        if (a === 'punch') {
          steer(e, dt, e.st < 0.15 ? e.dirX * 4 : 0, e.st < 0.15 ? e.dirZ * 4 : 0, 10);
          if (!e.hitDone && e.st > 0.08) { e.hitDone = true; meleeHit(e, d.dmg, 5, 2.5, d.reach); }
          if (e.st > 0.3) endAttack(e, e.dodged ? 1.4 : 0.45);
        } else if (a === 'combo') {   // jab, jab, haymaker – each one its own chance to dodge
          const times = [0.08, 0.36, 0.72], n = e.comboN;
          steer(e, dt, e.dirX * (e.distH > 1.2 ? 3 : 0), e.dirZ * (e.distH > 1.2 ? 3 : 0), 10); faceTo(e, dt, 8, tgtX, tgtZ);
          if (n < 3 && e.st > times[n]) {
            e.comboN++;
            if (n === 2 && !e.dodged) meleeHit(e, d.dmg * 1.4, 8, 4, d.reach + 0.2);
            else if (n < 2 && !e.dodged) meleeHit(e, d.dmg * 0.6, 2.5, 1.5, d.reach);
            if (n < 2 && e.dodged) { endAttack(e, 1.3); break; }   // a perfect dodge stops the flurry dead
            if (n === 1) { e.mat.emissive.setRGB(0.9, 0.15, 0.05); spiderSense(e.body.position.x, e.body.position.y + 0.4, e.body.position.z); }
          }
          if (e.st > 0.95) endAttack(e, e.dodged ? 1.4 : 0.7);
        } else if (a === 'lunge') {
          if (e.st < 0.45) steer(e, dt, e.chX * 10, e.chZ * 10, 4);
          if (!e.hitDone && !e.dodged && dist3(e) < 1.7) { e.hitDone = true; hitPlayer(d.dmg * 1.3, e.chX * 9, e.chZ * 9, 4.5); }
          if (e.st > 0.25 && e.grounded) endAttack(e, e.hitDone ? 0.5 : 0.9);
          else if (e.st > 1.5) endAttack(e, 0.6);
        } else if (a === 'slam') {
          steer(e, dt, 0, 0, 10);
          if (!e.hitDone && e.st > 0.12) {
            e.hitDone = true; snd.impact(0.6);
            G.particles(_v1.set(e.body.position.x + e.dirX, e.body.position.y - e.hh + 0.2, e.body.position.z + e.dirZ), 16, '#cfc6b8', 4, 0.3);
            meleeHit(e, d.dmg, 9, 5, d.reach + 0.3);
          }
          if (e.st > 0.5) endAttack(e, 0.8);
        } else if (a === 'charge') {
          steer(e, dt, e.chX * 12, e.chZ * 12, 6);
          if (!e.hitDone && !e.dodged && dist3(e) < 1.9) { e.hitDone = true; hitPlayer(20, e.chX * 12, e.chZ * 12, 6); }
          if (e.st > 1.3) { if (e.hitDone) endAttack(e, 0.8); else stun(e, 1.6); }
        } else if (a === 'shoot') {   // three-round burst, re-aimed each shot
          steer(e, dt, 0, 0, 10); faceTo(e, dt, 8, tgtX, tgtZ);
          e.burstT -= dt;
          if (e.burst > 0 && e.burstT <= 0) { e.burst--; e.burstT = 0.16; shootOnce(e, COL.gun, 24, d.dmg); }
          if (e.burst <= 0 && e.st > 0.6) endAttack(e, 0.5);
        } else { steer(e, dt, 0, 0, 10); if (e.st > 0.35) endAttack(e, 0.6); }
        break;
      }
      case 'recover':
        steer(e, dt, 0, 0, 8); faceTo(e, dt, 3, tgtX, tgtZ);
        if (e.st > e.recDur) { releaseToken(e); setState(e, aggro ? 'chase' : 'idle'); }
        break;
      case 'stagger': if (e.st > (e.stagDur || 0.4)) setState(e, 'chase'); break;
      case 'stun': if (e.st > e.stunDur) setState(e, 'chase'); break;
      case 'air': if (e.st > 0.2 && e.grounded && e.body.velocity.y < 1) landFromAir(e); break;
      case 'down': if (e.st > (e.type === 'brute' ? 1.3 : 1.0)) setState(e, 'getup'); break;
      case 'getup': if (e.st > 0.5) setState(e, aggro ? 'chase' : 'idle'); break;
      case 'webbed':
        if (e.grounded) { e.body.velocity.x *= 0.8; e.body.velocity.z *= 0.8; }
        e.webDur -= dt;
        if (e.webDur <= 0) {   // struggles free
          e.webbed = false; e.cocoon.visible = false; setState(e, 'stagger'); e.stagDur = 0.4;
          G.particles(e.body.position, 16, '#f3f6fb', 4, 0.5);
        }
        break;
    }
  }
  function updateDrone(e, dt) {
    const aggro = !!(e.enc && e.enc.aggro) && !P.down, s = e.state, p = e.body.position;
    e.hover = s === 'idle' || s === 'chase' || s === 'windup' || s === 'attack' || s === 'recover' || s === 'stagger' || s === 'getup';
    if (e.hover && !e.tethered) {
      let tx, ty, tz;
      if (aggro && s !== 'idle') {
        e.orbit += dt * 0.35 * e.strafe;
        tx = tgtX + Math.cos(e.orbit) * d6(e); tz = tgtZ + Math.sin(e.orbit) * d6(e);
        ty = pFeetY + 3.8 + Math.sin(G.time * 1.3 + e.ph) * 0.6;
      } else {
        tx = e.home.p.x + Math.cos(G.time * 0.4 + e.ph) * 3; tz = e.home.p.z + Math.sin(G.time * 0.4 + e.ph) * 3;
        ty = e.home.p.y + Math.sin(G.time + e.ph) * 0.4;
      }
      const k = s === 'windup' || s === 'attack' ? 0.4 : 1.4;
      steer3(e, dt, clamp((tx - p.x) * k + e.sepX, -7, 7), clamp((ty - p.y) * 1.5, -4, 4), clamp((tz - p.z) * k + e.sepZ, -7, 7), 4);
      if (aggro) faceTo(e, dt, 6, tgtX, tgtZ);
    }
    switch (s) {
      case 'idle': if (aggro) setState(e, 'chase'); break;
      case 'chase':
        if (!aggro) { setState(e, 'idle'); break; }
        e.think -= dt; if (e.think <= 0) { e.think = 0.2; think(e, false); }
        break;
      case 'windup': if (e.st >= e.windDur) attackStart(e); break;
      case 'attack': if (e.st > 0.3) endAttack(e, 0.6); break;
      case 'recover': if (e.st > e.recDur) { releaseToken(e); setState(e, aggro ? 'chase' : 'idle'); } break;
      case 'stagger': if (e.st > 0.35) setState(e, 'chase'); break;
      case 'air':
        if (!e.webDowned && e.hp > 0 && e.st > 0.8) setState(e, aggro ? 'chase' : 'idle');   // catches itself
        else if (e.st > 0.2 && e.grounded) { setState(e, 'down'); hurt(e, 12, 0, 0, 0, 'env'); }
        break;
      case 'down': if (e.st > 1.8) { setState(e, 'getup'); e.webDowned = false; e.body.velocity.y = 4; } break;
      case 'getup': if (e.st > 0.7) setState(e, aggro ? 'chase' : 'idle'); break;
    }
  }
  const d6 = e => 6.5 + (e.uid % 3) * 0.8;

  // ---------- Järnkråkan ----------
  function summon(e, types) {
    const p = e.body.position, en = e.enc; if (!en) return;
    for (let i = 0; i < types.length; i++) {
      if (liveCount() >= MAX_ACTIVE) { en.queue.push(types[i]); continue; }
      const a = Math.random() * Math.PI * 2, r = 5 + Math.random() * 3;
      let x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, fy = placeFeet(x, z, p.y - e.hh);
      if (fy === null) { x = p.x; z = p.z; fy = p.y - e.hh; }
      spawnEnemy(types[i], x, fy, z, en);
      G.particles(_v1.set(x, fy + 1, z), 14, '#ff5a3a', 4, 0.6);
    }
  }
  function shockwave(e) {
    const p = e.body.position, fy = p.y - e.hh;
    ring.position.set(p.x, fy + 0.15, p.z); ringT = 0; ring.visible = true; ring.scale.setScalar(0.5);
    G.particles(_v1.set(p.x, fy + 0.3, p.z), 40, '#cfc6b8', 9, 0.25);
    snd.impact(1);
    const dx = pBody.position.x - p.x, dz = pBody.position.z - p.z, d = Math.hypot(dx, dz) || 1, h = pFeetY - fy;
    if (d < 9 && h < 1.6 && h > -2) hitPlayer(14, dx / d * 10, dz / d * 10, 6);
  }
  function bossDecide(e, ph) {
    if (e.cd > 0 || P.down) return;
    const r = Math.random(), dist = e.distH, high = e.dy > 3;
    if (ph >= 2 && (high || dist > 9 || r < 0.3)) { setState(e, 'fly'); e.hitDone = false; e.dodged = false; e.locked = false; if (!e.hasToken) { e.hasToken = true; tokens++; } return; }
    if (high) { startWindup(e, 'volley'); return; }
    if (dist < 3.4) { startWindup(e, r < 0.65 ? 'swipe' : 'slam'); return; }
    if (ph === 3 && dist > 5 && r < 0.55) { startWindup(e, 'volley'); return; }
    if (dist < 8 && r < 0.4) startWindup(e, 'slam');
  }
  function updateBoss(e, dt) {
    const b = e.body, v = b.velocity, en = e.enc;
    const ph = e.hp > e.maxHp * 0.66 ? 1 : e.hp > e.maxHp * 0.33 ? 2 : 3;
    if (ph > e.phase) {
      e.phase = ph;
      summon(e, ph === 2 ? ['drone', 'drone'] : ['drone', 'thug']);
      G.popup('Järnkråkan', ph === 2 ? 'Han lyfter – och kallar på drönare!' : 'Sista striden – han ger allt!', '#ff5a4a');
      G.music?.setIntensity?.(ph === 2 ? 0.75 : 1);
    }
    const aggro = !!(en && en.aggro) && !P.down;
    e.hover = e.state === 'fly';
    switch (e.state) {
      case 'idle': steer(e, dt, 0, 0, 6); if (aggro) setState(e, 'chase'); break;
      case 'chase': {
        if (!aggro) { setState(e, 'idle'); break; }
        const sp = ph === 3 ? 5.6 : 4.6, r = clamp((e.distH - 2.4) * 1.2, -1, 1);
        steer(e, dt, e.dirX * r * sp, e.dirZ * r * sp, 6);
        faceTo(e, dt, 6, tgtX, tgtZ);
        e.think -= dt;
        if (e.think <= 0) { e.think = 0.2; bossDecide(e, ph); }
        break;
      }
      case 'windup': steer(e, dt, 0, 0, 8); faceTo(e, dt, e.atk === 'swipe' ? 4 : 2.5, tgtX, tgtZ); if (e.st >= e.windDur) {
        setState(e, 'attack'); e.hitDone = false;
        if (e.atk === 'swipe') { e.chX = e.dirX; e.chZ = e.dirZ; }
        else if (e.atk === 'slam') { v.y = 8.5; v.x = e.dirX * 4; v.z = e.dirZ * 4; setState(e, 'slamAir'); }
        else if (e.atk === 'volley') {
          const base = Math.atan2(e.dirZ, e.dirX), m = muzzle(e, 0.8, 0, 0.6);
          for (let i = -2; i <= 2; i++) { const a = base + i * 0.22; fireProj(m.x, m.y, m.z, m.x + Math.cos(a) * 10, chestY + (m.y - chestY) * 0, m.z + Math.sin(a) * 10, 14, 10, COL.boss, e, true); }
          snd.shot();
        }
      }
        break;
      case 'attack':
        if (e.atk === 'swipe') {
          steer(e, dt, e.st < 0.15 ? e.chX * 6 : 0, e.st < 0.15 ? e.chZ * 6 : 0, 10);
          if (!e.hitDone && e.st > 0.12) { e.hitDone = true; if (!e.dodged && reachOK(e, 3.2)) hitPlayer(15, e.dirX * 8, e.dirZ * 8, 4); }
          if (e.st > 0.45) endAttack(e, 0.6);
        } else { steer(e, dt, 0, 0, 8); if (e.st > 0.5) endAttack(e, 0.7); }
        break;
      case 'slamAir': if (e.st > 0.3 && e.grounded) { shockwave(e); endAttack(e, 0.8); } else if (e.st > 3) endAttack(e, 0.3); break;
      case 'fly': {
        // rise above the arena, hover near the player, lock on (danger sense) and dive
        const p = b.position, gy = Math.max(e.groundY, pFeetY);
        const tx = tgtX - e.dirX * 5, tz = tgtZ - e.dirZ * 5, ty = gy + 9 + e.hh;
        steer3(e, dt, clamp((tx - p.x) * 1.6, -10, 10), clamp((ty - p.y) * 2, -8, 10), clamp((tz - p.z) * 1.6, -10, 10), 5);
        faceTo(e, dt, 5, tgtX, tgtZ);
        if (e.st > 1.5 && !e.locked) { e.locked = true; spiderSense(p.x, p.y, p.z); }
        if (e.st < 2.1) { e.lockX = pBody.position.x; e.lockY = pFeetY; e.lockZ = pBody.position.z; }
        else { setState(e, 'dive'); e.dodged = false; }
        break;
      }
      case 'dive': {
        const p = b.position, dx = e.lockX - p.x, dy = e.lockY + e.hh - p.y, dz = e.lockZ - p.z, dl = Math.hypot(dx, dy, dz) || 1;
        steer3(e, dt, dx / dl * 24, dy / dl * 24, dz / dl * 24, 12);
        if (!e.hitDone && !e.dodged && dist3(e) < 2.3) { e.hitDone = true; hitPlayer(20, e.dirX * 12, e.dirZ * 12, 7); }
        if ((e.grounded && e.st > 0.15) || e.st > 1.6 || dl < 1.0) {
          shockwave(e); stun(e, 2.4);
          hint('bossStun', 'Järnkråkan är omtöcknad!', 'Slå till nu – rustningen är svag', '#ffb054');
        }
        break;
      }
      case 'stun': steer(e, dt, 0, 0, 4); if (e.st > e.stunDur) { setState(e, 'chase'); e.cd = 0.6; } break;
      case 'recover': steer(e, dt, 0, 0, 6); faceTo(e, dt, 2, tgtX, tgtZ); if (e.st > e.recDur) { releaseToken(e); setState(e, 'chase'); e.cd = ph === 1 ? 1.4 : ph === 2 ? 1.1 : 0.8; } break;
      case 'stagger': if (e.st > 0.3) setState(e, 'chase'); break;
      case 'air': if (e.st > 0.2 && e.grounded) stun(e, 1.2); break;
    }
  }

  // ---------- procedural animation ----------
  function resetT() { for (let i = 0; i < PK.length; i++) T[PK[i]] = 0; }
  function humanTargets(e, dt) {
    const s = e.state, t = G.time + e.ph, v = e.body.velocity, hs = Math.hypot(v.x, v.z), sc = e.def.s;
    resetT(); T.lean = 0.04; T.aL = T.aR = 0.12; T.aLz = T.aRz = 0.1; T.rz = Math.sin(t * 1.3) * 0.025;
    const guard = e.enc && e.enc.aggro;
    if (e.taunting > 0) e.taunting -= dt;
    const loco = e.grounded && hs > 0.6 && (s === 'idle' || s === 'chase' || s === 'recover' || s === 'windup' || (s === 'attack' && (e.atk === 'charge' || e.atk === 'combo')));
    e.swing = 0;
    if (loco) {
      const k = Math.min(1, hs / 5); e.runPh += hs * dt * 2.1 / sc;
      const sw = Math.sin(e.runPh);
      T.lL = sw * 0.9 * k; T.lR = -sw * 0.9 * k; T.dy = Math.abs(Math.cos(e.runPh)) * 0.07 * k * sc; T.lean = 0.06 + 0.14 * k; e.swing = sw * 0.6 * k;
    }
    switch (s) {
      case 'idle': case 'chase': case 'recover':
        if (guard) { T.aL = 0.75; T.aR = e.type === 'gunner' ? 0.45 : 0.65; T.aLz = T.aRz = -0.12; T.lean += 0.06; }
        else { T.aL += Math.sin(t * 1.7) * 0.05; T.aR += Math.sin(t * 1.7 + 1) * 0.05; T.dy += Math.sin(t * 1.7) * 0.01; }
        T.aL -= e.swing; T.aR += e.swing;
        if (e.wingL) T.wing = 0.15;
        if (s === 'idle') {
          const tk = e.taunting > 0;
          if (e.role === 'menace' || e.role === 'bash') {   // shoving the victim / hammering the machine
            T.aL = 0.7; T.aR = tk ? 1.7 : 0.5; T.twist = tk ? -0.45 : 0.2; T.lean = tk ? 0.3 : 0.1;
          } else if (e.role === 'carry') { T.aL = T.aR = e.carry ? 0.95 : T.aL; T.aLz = T.aRz = e.carry ? -0.25 : T.aLz; T.lean += e.carry ? -0.05 : 0; }
          else if (e.role === 'guard') { T.aR = e.type === 'gunner' ? 1.5 : 0.5; T.aL = e.type === 'gunner' ? 1.2 : 0.3; T.aLz = -0.3; }
          else if (tk) { T.aR = 0.8 + Math.sin(t * 7) * 0.35; T.aRz = 0.3 + Math.sin(t * 5) * 0.2; T.aL = 0.4 + Math.sin(t * 6 + 1) * 0.2; T.twist = Math.sin(t * 2) * 0.15; }
        } else if (e.taunting > 0 && s === 'chase') {   // beckoning: "come on, then"
          T.aR = 1.4 + Math.sin(t * 12) * 0.35; T.aRz = -0.2; T.aL = 0.5; T.aLz = 0.9; T.lean = -0.12; T.twist = 0.15;
        }
        break;
      case 'alert': T.aR = 1.55; T.aRz = -0.15; T.aL = 0.9; T.lean = -0.18; T.twist = 0.25; T.dy = -0.03; break;
      case 'land': { const k = 1 - Math.min(1, e.st / 0.4); T.dy = -0.3 * k * sc; T.lean = 0.5 * k; T.aLz = T.aRz = 0.9 * k; T.lL = 0.6 * k; T.lR = -0.3 * k; break; }
      case 'windup': {
        const k = Math.min(1, e.st / e.windDur), a = e.atk;
        if (a === 'punch' || a === 'combo') { T.aR = -1.1 * k; T.aL = 0.9; T.twist = 0.6 * k; T.lean = -0.1; T.dy -= 0.08 * k; }
        else if (a === 'lunge') { T.dy = -0.25 * k * sc; T.lean = 0.45 * k; T.aL = T.aR = -0.6 * k; T.lL = 0.5 * k; T.lR = -0.4 * k; }
        else if (a === 'toss') { T.aR = 2.9 * k; T.aRz = 0.3; T.aL = -0.4; T.twist = 0.7 * k; T.lean = -0.25 * k; }
        else if (a === 'slam') { T.aL = T.aR = 2.7 * k; T.aLz = T.aRz = 0.2; T.lean = -0.25 * k; }
        else if (a === 'charge') { T.lean = 0.55 * k; T.aL = T.aR = -0.5; T.dy = -0.18 * k * sc; T.lL = Math.sin(t * 22) * 0.3; T.rz = Math.sin(t * 22) * 0.04; }
        else if (a === 'shoot') { T.aR = 1.57; T.aL = 1.2; T.aLz = -0.35; T.twist = -0.2; }
        else if (a === 'swipe') { T.aR = -0.9 * k; T.aRz = 0.9 * k; T.twist = 0.7 * k; T.aL = 0.6; T.wing = 0.4 * k; }
        else if (a === 'volley') { T.aL = T.aR = 1.3; T.aLz = T.aRz = 0.6; T.wing = k; T.lean = -0.15; }
        break;
      }
      case 'attack': {
        const a = e.atk;
        if (a === 'punch') { T.aR = 1.75; T.aL = 0.3; T.twist = -0.5; T.lean = 0.3; T.lL = 0.4; T.lR = -0.3; }
        else if (a === 'combo') {
          const n = e.comboN, right = n !== 2 ? n % 2 === 1 : true;   // jab (left), cross (right), wind-up haymaker
          if (n >= 3 || (n === 2 && e.st > 0.72)) { T.aR = 1.9; T.aRz = -0.5; T.aL = 0.2; T.twist = -0.8; T.lean = 0.4; T.lL = 0.5; T.lR = -0.3; }
          else if (n === 2) { T.aR = -1.2; T.aL = 0.9; T.twist = 0.8; T.lean = -0.15; }
          else if (right) { T.aR = 1.7; T.aL = 0.6; T.twist = -0.4; T.lean = 0.25; }
          else { T.aL = 1.7; T.aR = 0.6; T.twist = 0.4; T.lean = 0.25; }
        } else if (a === 'lunge') { T.lL = -1.4; T.lR = 0.5; T.lean = 0.25; T.aL = T.aR = 1.2; T.aLz = T.aRz = 0.3; }
        else if (a === 'toss') { T.aR = 1.2; T.aRz = -0.2; T.twist = -0.6; T.lean = 0.35; T.aL = 0.2; }
        else if (a === 'slam') { T.aL = T.aR = 0.6; T.lean = 0.6; T.dy = -0.2 * sc; }
        else if (a === 'charge') { T.lean = 0.6; T.aL = T.aR = 1.0; }
        else if (a === 'shoot') { T.aR = 1.85; T.aL = 1.2; T.aLz = -0.35; }
        else if (a === 'swipe') { T.aR = 1.4; T.aRz = -0.4; T.twist = -0.6; T.lean = 0.3; T.wing = 0.3; }
        else { T.aL = T.aR = 1.3; T.aLz = T.aRz = 0.6; T.wing = 1; }
        break;
      }
      case 'slamAir': T.aL = T.aR = 2.7; T.aLz = T.aRz = 0.25; T.wing = 1; T.flap = Math.sin(t * 10) * 0.4; T.lL = T.lR = 0.5; break;
      case 'fly': T.wing = 1; T.flap = Math.sin(t * 9) * 0.55; T.lL = 0.25; T.lR = 0.15; T.aLz = T.aRz = 0.4; T.lean = 0.2; break;
      case 'dive': T.wing = 0.55; T.lean = 1.1; T.aL = T.aR = 2.4; T.lL = T.lR = -0.3; break;
      case 'stagger': { const k = 1 - Math.min(1, e.st / 0.4); T.lean = -0.5 * k; T.twist = e.hitSide * 0.4 * k; T.aLz = T.aRz = 0.7 * k; T.aL = T.aR = -0.2; T.dy = -0.05; break; }
      case 'stun': T.rz = Math.sin(t * 3) * 0.12; T.lean = 0.35 + Math.sin(t * 2.3) * 0.1; T.aL = T.aR = -0.05; T.aLz = T.aRz = 0.25; T.dy = -0.1 * sc; T.wing = 0.3; break;
      case 'air': e.tumble += e.spin * dt; T.rx = e.tumble; T.aLz = T.aRz = 1.3 + Math.sin(t * 14) * 0.3; T.lL = 0.5; T.lR = -0.4; T.lean = -0.2; break;
      case 'down': case 'ko':
        T.rx = 1.5708 * e.downSide; T.dy = -(e.hh - 0.22 * sc); T.aLz = T.aRz = 0.9; T.aL = 0.3; T.lL = 0.25; T.lR = -0.1; T.rz = 0;
        if (e.wingL) T.wing = 0.6;
        break;
      case 'getup': { const k = Math.min(1, e.st / 0.6); T.rx = 1.5708 * e.downSide * (1 - k); T.dy = -(e.hh - 0.22 * sc) * (1 - k); T.lean = 0.5 * (1 - k); T.aL = T.aR = 0.5; break; }
      case 'webbed': T.rz = Math.sin(t * 9) * 0.05; break;
      case 'grabbed': T.aLz = T.aRz = 1.1 + Math.sin(t * 16) * 0.4; T.aL = Math.sin(t * 11) * 0.5; T.aR = -T.aL; T.lL = Math.sin(t * 13) * 0.6; T.lR = -T.lL; T.lean = -0.25; break;
    }
    if (e.blockT > 0) { T.aL = T.aR = 1.5; T.aLz = T.aRz = -0.55; T.lean = 0.05; T.twist = 0; }
    if (e.webbed) { T.aL = T.aR = 0; T.aLz = T.aRz = 0.03; T.lL = T.lR = 0; T.twist = 0; if (e.pinned) { T.rx = 0; T.dy = 0; T.rz = 0; } }
  }
  function droneTargets(e, dt) {
    const s = e.state, v = e.body.velocity, t = G.time + e.ph;
    resetT();
    const sy = Math.sin(e.yaw), cy = Math.cos(e.yaw), vf = -v.x * sy - v.z * cy, vs = v.x * cy - v.z * sy;
    T.rx = -clamp(vf * 0.06, -0.5, 0.5); T.rz = Math.sin(t * 2.1) * 0.08 - clamp(vs * 0.05, -0.4, 0.4); T.dy = Math.sin(t * 3) * 0.06;
    if (s === 'windup') { T.rx = 0.25; T.rz = Math.sin(t * 40) * 0.05; }
    if (s === 'air') { e.tumble += e.spin * dt; T.rx = e.tumble; }
    if (s === 'down' || s === 'ko') { T.rx = 0.35; T.rz = 0.7; T.dy = -0.1; }
  }
  function applyPose(e) {
    const q = e.pose;
    e.root.rotation.set(q.rx, 0, q.rz); e.root.position.y = q.dy;
    if (e.type === 'drone') return;
    e.torso.rotation.set(q.lean, q.twist, 0);
    e.armL.rotation.set(q.aL, 0, -q.aLz); e.armR.rotation.set(q.aR, 0, q.aRz);
    e.legL.rotation.x = q.lL; e.legR.rotation.x = q.lR;
    if (e.wingL) {
      const f = q.wing, fl = q.flap;
      e.wingL.rotation.set(0, 1.3 * (1 - f), 0.3 * (1 - f) - fl);
      e.wingR.rotation.set(0, -1.3 * (1 - f), -0.3 * (1 - f) + fl);
    }
  }
  function animate(e, dt) {
    // emissive: white hit flash, pulsing red wind-up (the telegraph), cold flicker when stunned
    let er = e.flash * 0.85, eg = er, eb = er;
    if (e.state === 'windup' || (e.state === 'fly' && e.locked) || (e.state === 'attack' && e.atk === 'combo' && e.comboN === 2)) {
      const p = 0.5 + 0.5 * Math.sin(G.time * 30);
      er = Math.max(er, 0.85 * p); eg = Math.max(eg, 0.12 * p); eb = Math.max(eb, 0.05 * p);
    } else if (e.state === 'stun') { const p = 0.5 + 0.5 * Math.sin(G.time * 12); eb = Math.max(eb, 0.25 * p); eg = Math.max(eg, 0.18 * p); }
    e.mat.emissive.setRGB(er, eg, eb);
    if (e.hitStop > 0) return;   // a few frozen frames on impact sell the hit
    if (e.type === 'drone') droneTargets(e, dt); else humanTargets(e, dt);
    const q = e.pose, k = 1 - Math.exp(-14 * dt);
    for (let i = 0; i < PK.length; i++) { const n = PK[i]; q[n] += (T[n] - q[n]) * k; }
    if (e.state === 'air') q.rx = T.rx;
    applyPose(e);
  }
  function updateBar(e) {
    const show = e.type !== 'boss' && e.state !== 'ko' && e.distH < 24 && (e.hp < e.maxHp || (e.enc && e.enc.aggro));
    e.bar.visible = show;
    if (!show) return;
    const p = e.body.position;
    e.bar.position.set(p.x, p.y + (e.type === 'drone' ? 0.6 : e.hh + 0.38), p.z);
    e.bar.quaternion.copy(camQ);
    e.barMat.uniforms.fill.value = Math.max(0, e.hp / e.maxHp);
    e.barMat.uniforms.white.value = e.webbed ? 1 : 0;
  }

  // the frictionless material means sliding bodies are stopped by hand: on the ground, not steering, not mid-throw
  function brake(e, dt) {
    if (!e.grounded || e.hover || e.pinned || e.state === 'grabbed' || e.state === 'air') return;
    const v = e.body.velocity, k = Math.exp(-(e.state === 'ko' || e.state === 'down' ? 5 : 8) * dt);
    v.x *= k; v.z *= k;
  }
  function updateEnemy(e, dt) {
    const b = e.body, v = b.velocity, p = b.position;
    e.st += dt; e.cd -= dt; e.thrownT -= dt; e.blockT -= dt; e.webCD -= dt;
    if (e.hitStop > 0) e.hitStop -= dt;
    e.flash = Math.max(0, e.flash - dt * 5);
    const dx = tgtX - p.x, dz = tgtZ - p.z, dh = Math.hypot(dx, dz) || 0.001;
    e.distH = dh; e.dirX = dx / dh; e.dirZ = dz / dh; e.dy = pFeetY - (p.y - e.hh);
    e.root.visible = dh < 200;
    // far away and calm: only look in now and then
    if (dh > 120 && !(e.enc && e.enc.aggro) && ((frame + e.uid) & 7)) { e.bar.visible = false; return; }
    const st = e.state;
    // resting on a crate or car (no static floor under the probe) still counts as ground once it stays still a moment;
    // the apex of a flight passes |vy| < 0.15 in a few milliseconds, so it never qualifies
    e.stillT = Math.abs(v.y) < 0.15 ? e.stillT + dt : 0;
    if (st === 'air' || st === 'slamAir' || st === 'dive' || st === 'webbed' || ((frame + e.uid) % 3 === 0)) {
      e.grounded = probeGround(e) || (e.stillT > 0.25 && !e.hover && e.type !== 'drone');
      if (e.grounded) e.groundY = p.y - e.hh;
    }
    // something shoved it while the AI was steering (yank, web pull, a swinging hero) → it goes flying
    if (e.type !== 'boss' && e.state !== 'ko' && e.state !== 'air' && e.state !== 'grabbed' && !(e.state === 'attack' && e.atk === 'lunge') && !(e.snapWeb > 0) && !e.snapStag) {
      // ground crows never jump by themselves, so a fast upward velocity always means a yank
      let shoved = e.type !== 'drone' && v.y > 3.5 && e.st > 0.05;
      if (e.ctl) {
        const ddy = v.y - Math.max(e.setVy, 0), ddx = v.x - e.setVx, ddz = v.z - e.setVz;
        if (ddy > 3.5 || (ddx * ddx + ddz * ddz > 49 && ddx * e.setVx + ddz * e.setVz >= 0)) shoved = true;
      }
      if (shoved) {
        releaseToken(e); setState(e, 'air'); e.thrownT = 1.4; e.spin = 6; aggroEnc(e.enc);
        if (e.type === 'drone') e.webDowned = true;
      }
    }
    e.ctl = false;
    // collide events fire once per body pair, so a wall that belongs to the same compound static body as the floor
    // would go unnoticed: a sudden loss of horizontal speed while flying (or charging) counts as a wall hit too
    const hs = Math.hypot(v.x, v.z);
    if (e.impact === 0 && e.state !== 'ko' && e.state !== 'grabbed' && !e.tethered && (e.thrownT > 0 || (e.state === 'attack' && e.atk === 'charge')) && e.lastHs - hs > 6) {
      e.impact = e.lastHs - hs; e.impBody = WALL; e.impNy = 0;
    }
    e.lastHs = hs;
    if (e.impact > 0) { processImpact(e); if (!e.inUse) return; }
    // webs
    let teth = false, held = false;
    for (let i = 0; i < 2; i++) { const w = handList[i].web; if (w && w.state === 'attached' && w.prop === e) { teth = true; if (w.held) held = true; } }
    if (held && e.type === 'boss') {
      for (let i = 0; i < 2; i++) { const w = handList[i].web; if (w && w.prop === e) G.dropWeb(handList[i], false); }
      held = false; teth = false;
      hint('bossHeavy', 'För tung!', 'Järnkråkan går inte att lyfta – spinn in honom med tre nät', '#ffb054');
    }
    if (e.snapWeb > 0) { e.snapWeb -= dt; if (e.snapWeb <= 0) { snapWebs(e); teth = false; held = false; } }
    else if (held && !liftable(e) && e.state !== 'grabbed') { e.snapWeb = 0.05; }
    e.tethered = teth;
    if (held) {
      e.thrownT = Math.max(e.thrownT, 0.3);
      if (e.state !== 'grabbed' && e.state !== 'ko') { releaseToken(e); setState(e, 'grabbed'); e.hover = false; aggroEnc(e.enc); e.grabT = 0; }
      // nobody dangles forever: they wriggle out of the web (brutes almost at once, cocooned crows never)
      e.grabT += dt;
      const hold = e.webbed ? 99 : e.type === 'brute' ? 0.7 : e.type === 'drone' ? 99 : 2.2;
      if (e.state === 'grabbed' && e.grabT > hold) {
        for (let i = 0; i < 2; i++) { const w = handList[i].web; if (w && w.prop === e) G.dropWeb(handList[i], false); }
        G.particles(p, 14, '#f3f6fb', 4, 0.4);
        hint(e.type === 'brute' ? 'bruteBreak' : 'breakFree', e.type === 'brute' ? 'Han sliter sig!' : 'Han slet sig loss!', 'Kasta direkt – de hänger inte kvar länge', '#ffb054');
        held = false; e.recoverOK = true;
      }
    }
    if (!held && e.state === 'grabbed') { setState(e, 'air'); e.thrownT = Math.max(e.thrownT, 0.6); e.spin = 5; }
    // the sea
    if (p.y < W + 0.25) {
      e.waterT += dt;
      if (e.waterT > 1) {
        if (e.type === 'boss') bossHome(e);
        else if (e.state !== 'ko') { knockOut(e, 'water'); G.particles(p, 30, '#e6f6ff', 5, 1); }
      }
    } else e.waterT = 0;
    if (e.state === 'ko') {
      e.koT += dt;
      if (e.koT > (e.pinned ? 7 : 4.5) && !teth) { despawn(e); return; }
      e.hover = false; e.bar.visible = false;
      brake(e, dt);
      if (dh < 90) animate(e, dt);
      return;
    }
    if (e.type === 'boss') updateBoss(e, dt);
    else if (e.type === 'drone') updateDrone(e, dt);
    else updateGround(e, dt);
    if (!e.inUse) return;
    if (!e.ctl) brake(e, dt);
    b.quaternion.setFromEuler(0, e.yaw, 0);
    if (dh < 90) animate(e, dt);
    updateBar(e);
  }

  // pinned cocoons stay put; drones and the flying boss cancel gravity
  world.addEventListener('preStep', () => {
    for (let i = 0; i < active.length; i++) {
      const e = active[i], b = e.body;
      if (e.pinned) { b.position.copy(e.pinPos); b.velocity.set(0, 0, 0); b.force.y += b.mass * 9.82; }
      else if (e.hover && !e.tethered) b.force.y += b.mass * 9.82;
    }
  });

  // ---------- encounters ----------
  function placeFeet(x, z, refY) {
    const gy = G.groundY(x, z, refY + 3);
    return gy > W + 0.3 && Math.abs(gy - refY) < 1.6 ? gy : null;
  }
  function spawnAround(en, type, initial) {
    let x = en.x, z = en.z, fy = null;
    if (type !== 'boss') {
      for (let k = 0; k < 5 && fy === null; k++) {
        const a = Math.random() * Math.PI * 2, r = en.radius * (initial ? 0.25 + 0.5 * Math.random() : 0.8 + 0.4 * Math.random());
        x = en.x + Math.cos(a) * r; z = en.z + Math.sin(a) * r;
        fy = placeFeet(x, z, en.y);
      }
    }
    if (fy === null) { x = en.x + (Math.random() - 0.5) * 1.5; z = en.z + (Math.random() - 0.5) * 1.5; fy = en.y; }
    const e = spawnEnemy(type, x, fy, z, en);
    if (!initial) G.particles(_v1.set(x, fy + 1, z), 10, '#ff5a3a', 3, 0.6);
    return e;
  }
  function fillEncounter(en, initial) {
    while (en.queue.length && liveCount() < MAX_ACTIVE && active.length < 12) {
      spawnAround(en, en.queue.shift(), initial);
      if (!initial) break;   // reinforcements arrive one at a time
    }
  }
  function spawnEncounter(o = {}) {
    const en = {
      name: o.name || 'Kråkorna', x: +o.x || 0, z: +o.z || 0, y: 0, radius: o.radius != null ? +o.radius : 10,
      list: [], queue: [], aggro: !!o.aggro, cleared: false, removed: false, crime: false, spawnCD: 0, cbs: [],
      alive() { let n = this.queue.length; for (const e of this.list) if (e.state !== 'ko') n++; return n; },
      onCleared(fn) { if (this.cleared) { try { fn(this); } catch (err) { console.error(err); } } else this.cbs.push(fn); return this; },
      remove() { removeEncounter(this); }
    };
    en.y = o.y != null && Number.isFinite(+o.y) ? +o.y : G.groundY(en.x, en.z);
    let types = Array.isArray(o.types) && o.types.length ? o.types : ['thug'];
    types = types.map(t => (TYPES[t] ? t : 'thug'));
    const count = o.count != null ? Math.max(0, Math.floor(o.count)) : types.length > 1 ? types.length : types[0] === 'boss' ? 1 : 4;
    let boss = false;
    for (let i = 0; i < count; i++) {
      let t = types[i % types.length];
      if (t === 'boss') { if (boss) t = 'brute'; else { boss = true; en.queue.unshift(t); continue; } }   // never two bosses
      en.queue.push(t);
    }
    encounters.push(en);
    fillEncounter(en, true);
    return en;
  }
  function removeEncounter(en) {
    if (en.removed) return;
    en.removed = true;
    for (let i = en.list.length - 1; i >= 0; i--) despawn(en.list[i]);
    en.list.length = 0; en.queue.length = 0;
    const i = encounters.indexOf(en); if (i >= 0) encounters.splice(i, 1);
    if (crime.enc === en) { crime.enc = null; beacon.visible = false; }
    if (en.crime) cleanupCrimeScene(en);
  }
  function clearAll() {
    for (let i = encounters.length - 1; i >= 0; i--) removeEncounter(encounters[i]);
    for (let i = active.length - 1; i >= 0; i--) despawn(active[i]);
    clearProjectiles();
    crime.enc = null; beacon.visible = false;
  }
  function updateEncounters(dt) {
    for (let i = encounters.length - 1; i >= 0; i--) {
      const en = encounters[i];
      const dx = pBody.position.x - en.x, dz = pBody.position.z - en.z, d2 = dx * dx + dz * dz;
      if (!en.aggro && !P.down) { const r = en.radius + 22; if (d2 < r * r && Math.abs(pFeetY - en.y) < 40) en.aggro = true; }
      else if (en.aggro && d2 > 160 * 160) en.aggro = false;   // you left: they go back to loitering
      en.spawnCD -= dt;
      if (en.queue.length && en.spawnCD <= 0) { en.spawnCD = 0.8; fillEncounter(en, false); }
      if (!en.cleared && en.alive() === 0) {
        en.cleared = true;
        for (const fn of en.cbs) { try { fn(en); } catch (err) { console.error(err); } }
        en.cbs.length = 0;
      }
      if (en.cleared && en.list.length === 0 && encounters[i] === en) encounters.splice(i, 1);
    }
  }

  // ---------- free-roam street crimes: something is actually going on when you get there ----------
  const crime = { on: true, next: 25 + Math.random() * 20, enc: null };
  const pick = a => a[Math.floor(Math.random() * a.length)];

  // victims: plain animated figures (no physics) that cower, flinch and run once the hero shows up
  const SKIN = ['#f0d0b4', '#e2b08a', '#c48a62', '#9a6544', '#6e4630'], HAIR = ['#2b1d14', '#5a3a22', '#c99a4a', '#16171b', '#8b8f96', '#7a2a1a'];
  const JACK = ['#3f7fbf', '#c84a3a', '#5b8f4a', '#d8b23a', '#7a5aa8', '#e7e3da', '#2f8f8a', '#e07a9a'];
  const civs = [];
  function makeCiv() {
    const geo = buildHuman({ civ: true, jacket: pick(JACK), pants: pick(['#2d3d5a', '#3a3530', '#1d2028', '#6b5a45', '#4a4f5a']), skin: pick(SKIN), hair: pick(HAIR) });
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const mesh = new THREE.Group(), fig = new THREE.Group(); mesh.add(fig);
    const torso = new THREE.Mesh(geo.torso, mat); torso.position.y = 0.95; fig.add(torso);
    const armL = new THREE.Mesh(geo.armL, mat); armL.position.set(-geo.shoulderX, 0.58, 0); torso.add(armL);
    const armR = new THREE.Mesh(geo.armR, mat); armR.position.set(geo.shoulderX, 0.58, 0); torso.add(armR);
    const legL = new THREE.Mesh(geo.leg, mat); legL.position.set(-geo.hipX, 0.95, 0); fig.add(legL);
    const legR = new THREE.Mesh(geo.leg, mat); legR.position.set(geo.hipX, 0.95, 0); fig.add(legR);
    mesh.visible = false; scene.add(mesh);
    const c = { mesh, fig, torso, armL, armR, legL, legR, x: 0, y: 0, z: 0, yaw: 0, state: 'off', t: 0, flinch: 0, run: 0, gy: 0, inUse: false, fx: 0, fz: 0 };
    civs.push(c); return c;
  }
  function spawnCiv(x, y, z, faceX, faceZ) {
    let c = null; for (const k of civs) if (!k.inUse) { c = k; break; }
    if (!c) c = makeCiv();
    c.inUse = true; c.state = 'cower'; c.t = 0; c.flinch = 0; c.x = x; c.y = y; c.z = z; c.gy = y;
    c.yaw = Math.atan2(-(faceX - x), -(faceZ - z)); c.mesh.visible = true;
    return c;
  }
  function freeCiv(c) { c.inUse = false; c.state = 'off'; c.mesh.visible = false; }
  function updateCivs(dt) {
    for (const c of civs) {
      if (!c.inUse) continue;
      c.t += dt; c.flinch = Math.max(0, c.flinch - dt);
      const tor = c.torso, t = G.time * 1 + c.x;
      if (c.state === 'cower') {   // crouched, hands up, flinching at every shove
        const f = c.flinch > 0 ? Math.sin(c.flinch / 0.6 * Math.PI) : 0;
        c.fig.position.y = -0.22; tor.rotation.set(0.35 - f * 0.6, Math.sin(t * 3) * 0.05, 0);
        c.armL.rotation.set(2.5 + Math.sin(t * 9) * 0.08, 0, -0.35); c.armR.rotation.set(2.5 + Math.sin(t * 9 + 1) * 0.08, 0, 0.35);
        c.legL.rotation.x = 0.9; c.legR.rotation.x = 0.35;
      } else if (c.state === 'flee') {   // running for it, away from the fight
        const sp = 5.5; c.x += c.fx * sp * dt; c.z += c.fz * sp * dt; c.run += dt * 11;
        if ((frame & 7) === 0) { const g = G.groundY(c.x, c.z, c.gy + 2); if (g > W && Math.abs(g - c.gy) < 2.5) c.gy = g; else { c.fx = -c.fx; c.fz = -c.fz; } }
        c.y += (c.gy - c.y) * Math.min(1, dt * 10);
        c.yaw = Math.atan2(-c.fx, -c.fz);
        const s = Math.sin(c.run);
        c.fig.position.y = Math.abs(Math.cos(c.run)) * 0.06; tor.rotation.set(0.25, 0, 0);
        c.armL.rotation.set(-s * 1.1, 0, -0.1); c.armR.rotation.set(s * 1.1, 0, 0.1);
        c.legL.rotation.x = s * 1.0; c.legR.rotation.x = -s * 1.0;
        if (c.t > 7) { G.particles(_v1.set(c.x, c.y + 1, c.z), 6, '#ffffff', 1.5, 0.4); freeCiv(c); continue; }
      } else if (c.state === 'cheer') {   // safe: waving thanks at the hero
        c.fig.position.y = Math.abs(Math.sin(t * 6)) * 0.12; tor.rotation.set(-0.1, 0, 0);
        c.armL.rotation.set(2.9, 0, -0.4 - Math.sin(t * 10) * 0.3); c.armR.rotation.set(2.9, 0, 0.4 + Math.sin(t * 10) * 0.3);
        c.legL.rotation.x = 0; c.legR.rotation.x = 0;
        c.yaw += (Math.atan2(-(tgtX - c.x), -(tgtZ - c.z)) - c.yaw) * 0;   // keeps its heading set on entry
        if (c.t > 6) { freeCiv(c); continue; }
      }
      c.mesh.position.set(c.x, c.y, c.z); c.mesh.rotation.y = c.yaw;
    }
  }

  // scenery for the scenes: a cash machine and a getaway van (each with a static collider while in use)
  function sceneProp(build, hx, hy, hz) {
    const mesh = new THREE.Mesh(merge(build()), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    mesh.visible = false; scene.add(mesh);
    const body = new CANNON.Body({ mass: 0, material: G.defMat, shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)) });
    return { mesh, body, hy, x: 0, z: 0, fx: 0, fz: 0, inWorld: false, hits: 0 };
  }
  const atm = sceneProp(() => [
    box(0.9, 1.75, 0.7, '#5d6570', 0, 0.875, 0), box(0.8, 0.12, 0.72, '#1d6fd1', 0, 1.82, 0),
    box(0.62, 0.42, 0.04, '#7fd8ff', 0, 1.25, -0.36), box(0.5, 0.3, 0.08, '#2a2e35', 0, 0.85, -0.38, -0.4),
    box(0.4, 0.05, 0.04, '#111214', 0, 0.62, -0.36), box(0.92, 0.1, 0.72, '#3a4048', 0, 0.05, 0)
  ], 0.45, 0.9, 0.36);
  const van = sceneProp(() => {
    const p = [
      box(2.1, 1.75, 4.8, '#e8e8e2', 0, 1.3, 0), box(2.12, 0.12, 4.82, '#c33a2c', 0, 1.0, 0),
      box(1.9, 0.62, 0.06, '#1b2733', 0, 1.65, -2.41), box(0.06, 0.55, 0.9, '#1b2733', -1.06, 1.68, -1.75), box(0.06, 0.55, 0.9, '#1b2733', 1.06, 1.68, -1.75),
      box(2.0, 0.3, 0.1, '#2a2e35', 0, 0.55, -2.42), box(0.3, 0.14, 0.05, '#fff6c8', -0.7, 0.85, -2.42), box(0.3, 0.14, 0.05, '#fff6c8', 0.7, 0.85, -2.42),
      box(0.04, 1.2, 1.3, '#cfcfc8', 1.07, 1.2, 0.4), box(2.0, 0.3, 0.1, '#2a2e35', 0, 0.55, 2.42), box(0.3, 0.14, 0.05, '#ff3a2a', -0.75, 0.9, 2.42), box(0.3, 0.14, 0.05, '#ff3a2a', 0.75, 0.9, 2.42)
    ];
    for (const [x, z] of [[-0.95, -1.55], [0.95, -1.55], [-0.95, 1.6], [0.95, 1.6]]) { const g = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 12); g.rotateZ(Math.PI / 2); g.translate(x, 0.38, z); p.push(paint(g, '#17181b')); }
    return p;
  }, 1.05, 1.15, 2.4);
  function placeProp(o, x, y, z, yaw, frontDist, frontSide) {
    o.x = x; o.z = z; o.mesh.position.set(x, y, z); o.mesh.rotation.y = yaw; o.mesh.visible = true;
    o.body.position.set(x, y + o.hy, z); o.body.quaternion.setFromEuler(0, yaw, 0);
    if (!o.inWorld) { world.addBody(o.body); o.inWorld = true; }
    o.body.aabbNeedsUpdate = true; o.body.updateAABB();
    // where a crook stands to work on it: in front (-z local) or beside it (+x local, the van's side door)
    const s = Math.sin(yaw), c = Math.cos(yaw);
    o.fx = x - s * frontDist + c * frontSide; o.fz = z - c * frontDist - s * frontSide;
    o.hits = 0;
  }
  function hideProp(o) { o.mesh.visible = false; if (o.inWorld) { world.removeBody(o.body); o.inWorld = false; } }

  const SCENES = [
    { key: 'mugging', title: 'Rån pågår!', sub: 'Kråkorna rånar en förbipasserande' },
    { key: 'atm', title: 'Bankomat-kupp!', sub: 'Kråkorna spränger en bankomat' },
    { key: 'van', title: 'Överfall!', sub: 'En budbil kapas mitt på gatan' },
  ];
  const SHOUT = ['Det är Spindeln!', 'Spindeln! Ta honom!', 'Akta – Spindeln!', 'Han är här – sprid ut er!'];
  function startCrime() {
    const cands = [];
    for (const r of G.regions || []) for (const s of (r && r.spots) || []) {
      const d = Math.hypot(s[0] - pBody.position.x, s[2] - pBody.position.z);
      if (d > 45 && d < 350) cands.push([s, r, d]);
    }
    if (!cands.length) { crime.next = 20; return; }
    const [s, r, d] = cands[Math.floor(Math.random() * cands.length)];
    const fy = s[1] - 0.3, cx = s[0], cz = s[2];
    const sc = pick(SCENES), a = Math.random() * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    let roles, types;
    if (sc.key === 'mugging') {
      const roll = Math.random();
      types = roll < 0.5 ? ['thug', 'thug', 'thug', 'gunner'] : roll < 0.8 ? ['thug', 'thug', 'brute', 'gunner'] : ['thug', 'thug', 'thug', 'drone'];
      roles = ['menace', 'menace', null, 'guard'];
    } else {
      types = Math.random() < 0.5 ? ['thug', 'thug', 'thug', 'gunner', 'thug'] : ['brute', 'thug', 'thug', 'gunner', 'gunner'];
      roles = ['bash', 'bash', 'carry', 'guard', 'carry'];
    }
    const en = spawnEncounter({ x: cx, y: fy, z: cz, radius: 6, count: types.length, types, name: 'Brott' });
    en.crime = true; en.scene = sc.key; en.civs = []; en.loot = 0; en.timeLeft = 110; en.reinforced = false; en.noticed = false;
    crime.enc = en;
    // the set dressing
    const vx = cx - ca * 7, vz = cz - sa * 7, vgy = placeFeet(vx, vz, fy);
    if (sc.key !== 'mugging' && vgy !== null) { placeProp(van, vx, vgy, vz, Math.atan2(-sa, -ca) + Math.PI / 2, 0, 1.6); en.van = van; }
    if (sc.key === 'atm') {
      const ax = cx + ca * 2.2, az = cz + sa * 2.2, agy = placeFeet(ax, az, fy);
      if (agy !== null) { placeProp(atm, ax, agy, az, Math.atan2(ca, sa), 0.9, 0); en.target = atm; }
    } else if (sc.key === 'van' && en.van) en.target = { x: van.x, z: van.z, fx: van.fx, fz: van.fz, hits: 0 };
    // the victims
    const nv = sc.key === 'mugging' ? 1 + (Math.random() < 0.5 ? 1 : 0) : sc.key === 'van' ? 1 : 0;
    for (let i = 0; i < nv; i++) {
      const x = (en.van && sc.key === 'van' ? van.fx : cx) + (i - (nv - 1) / 2) * 1.1, z = (en.van && sc.key === 'van' ? van.fz : cz) + i * 0.4;
      const gy = placeFeet(x, z, fy);
      en.civs.push(spawnCiv(x, gy === null ? fy : gy, z, x + ca, z + sa));
    }
    // jobs for the crew
    en.list.forEach((e, i) => {
      let role = roles[i] || null;
      if ((role === 'bash' || role === 'carry') && !en.target) role = en.civs.length ? 'menace' : null;
      if (role === 'carry' && !en.van) role = 'bash';
      if (role === 'menace' && !en.civs.length) role = null;
      if (role === 'guard' && e.type === 'drone') role = null;
      e.role = role; e.civ = role === 'menace' ? en.civs[i % en.civs.length] : null;
      if (role === 'menace' && sc.key === 'van') e.civ = en.civs[0];
    });
    en.onCleared(() => {
      const saved = en.civs.length;
      for (const c of en.civs) if (c.inUse) { c.state = 'cheer'; c.t = 0; }
      const bonus = 1000 + saved * 250 - Math.min(5, en.loot) * 100;
      S.score += bonus;
      G.popup('Brottet stoppat!', `+${bonus} poäng${saved ? ' · ' + saved + (saved > 1 ? ' civila räddade' : ' civil räddad') : ''}${en.loot ? ' · ' + en.loot + ' påsar stulna' : ''}`, '#9fe39a');
      G.music?.stinger?.('victory');
      crime.cleanT = 7; crime.cleanEn = en;
    });
    G.popup(sc.title, `${Math.round(d)} m bort · ${r.name || 'staden'} · ${sc.sub}`, '#ff5a4a');
    if (sfx.ctx) sfx.ding();
  }
  function crimeNoticed(en) {
    en.noticed = true;
    G.popup(pick(SHOUT), en.civs.length ? 'De civila flyr – rädda dem!' : 'Stoppa dem innan de kommer undan', '#ff7a5a');
    for (const c of en.civs) if (c.inUse && c.state === 'cower') {   // run, away from the crooks and the hero
      const ax = c.x - en.x, az = c.z - en.z, al = Math.hypot(ax, az) || 1;
      let fx = ax / al + (c.x - tgtX) * 0.02, fz = az / al + (c.z - tgtZ) * 0.02; const fl = Math.hypot(fx, fz) || 1;
      if (al < 0.3) { const r = Math.random() * 6.28; fx = Math.cos(r); fz = Math.sin(r); } else { fx /= fl; fz /= fl; }
      c.state = 'flee'; c.t = 0; c.fx = fx; c.fz = fz;
    }
    for (const e of en.list) if (e.state === 'idle') notice(e);
  }
  function cleanupCrimeScene(en) {
    if (en.van === van || !en.van) hideProp(van);
    hideProp(atm);
    for (const c of en.civs || []) if (c.inUse && c.state !== 'cheer') freeCiv(c);
  }
  function crimeEscaped(en) {
    G.popup('De kom undan…', en.scene === 'atm' ? `Kråkorna försvann med ${en.loot} påsar pengar` : 'Du hann inte fram i tid', '#ff7a7a');
    G.music?.stinger?.('fail');
    removeEncounter(en); cleanupCrimeScene(en);
    crime.enc = null; beacon.visible = false;
  }
  function updateCrime(dt) {
    updateCivs(dt);
    if (crime.cleanT > 0) { crime.cleanT -= dt; if (crime.cleanT <= 0 && crime.cleanEn) { cleanupCrimeScene(crime.cleanEn); crime.cleanEn = null; } }
    const en = crime.enc;
    if (en) {
      const d = Math.hypot(en.x - pBody.position.x, en.z - pBody.position.z);
      beacon.visible = !en.cleared && d > 18;
      beacon.position.set(en.x, en.y, en.z);
      beacon.material.opacity = 0.26 + 0.12 * Math.sin(G.time * 4);
      if (en.cleared) { crime.enc = null; beacon.visible = false; return; }
      if (en.aggro && !en.noticed) crimeNoticed(en);
      if (!en.noticed) {
        en.timeLeft -= dt;
        if (en.timeLeft <= 0 || (en.scene === 'atm' && en.loot >= 8)) { crimeEscaped(en); return; }
      } else if (!en.reinforced && en.alive() === 1 && en.list.length && Math.random() < 0.5 * dt * 2) {
        // a second car of crows turns up
        en.reinforced = true;
        en.queue.push('thug', Math.random() < 0.5 ? 'gunner' : 'thug');
        G.popup('Förstärkning!', 'Fler kråkor på väg', '#ff9a5a');
      } else if (!en.reinforced && en.alive() <= 1) en.reinforced = true;
      if (d > 700) { removeEncounter(en); cleanupCrimeScene(en); crime.enc = null; beacon.visible = false; }
      return;
    }
    beacon.visible = false;
    if (!crime.on || P.down) return;
    const act = G.acts[G.actIdx];
    if (act && act.key !== 'free') return;
    crime.next -= dt;
    if (crime.next > 0) return;
    crime.next = 45 + Math.random() * 30;
    startCrime();
  }
  function crimeLabel(cr) {
    const sc = SCENES.find(s => s.key === cr.scene), m = Math.round(Math.hypot(cr.x - pBody.position.x, cr.z - pBody.position.z) / 5) * 5;
    const name = sc ? sc.title.replace('!', '') : 'Brott pågår';
    if (cr.noticed) return `${name} · ${cr.alive()} kvar`;
    const s = Math.max(0, Math.ceil(cr.timeLeft));
    return `${name} · ${m} m · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  G.on('activityStart', d => { if (crime.enc && d && d.key !== 'free') { removeEncounter(crime.enc); crime.enc = null; } });
  G.on('trick', () => { if (inCombat) addFocus(4); });

  // ---------- HUD: DOM on desktop ----------
  const css = document.createElement('style');
  css.textContent = `
    #cbHud { position: absolute; inset: 0; pointer-events: none; }
    #cbBars { position: absolute; left: 50%; bottom: calc(18px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); width: min(440px, calc(100vw - 32px)); display: grid; gap: 6px; transition: opacity .4s; }
    .cbRow { display: grid; grid-template-columns: 58px minmax(0, 1fr) auto; align-items: center; gap: 10px; font-family: var(--mono, monospace); font-size: 11px; letter-spacing: .14em; color: #e9edf4; text-shadow: 0 1px 0 rgba(0,0,0,.6); }
    .cbBar { height: 10px; background: rgba(10,17,32,.72); border: 1px solid rgba(233,237,244,.25); border-radius: 3px; overflow: hidden; }
    .cbBar i { display: block; height: 100%; width: 100%; background: #e3283c; transition: width .15s; }
    .cbBar.fo i { background: #7fd0ff; }
    .cbBar.fo.full i { background: #ffffff; box-shadow: 0 0 12px #7fd0ff; }
    #cbFin { font-size: 11px; color: #ffb054; visibility: hidden; white-space: nowrap; }
    #cbKeys { font-family: var(--mono, monospace); font-size: 11px; color: #9ba7be; text-align: center; letter-spacing: .06em; text-shadow: 0 1px 0 rgba(0,0,0,.6); }
    #cbCombo { position: absolute; right: max(16px, env(safe-area-inset-right, 0px)); top: 36%; text-align: right; color: #fff; text-shadow: 0 3px 0 rgba(0,0,0,.45); opacity: 0; transition: opacity .25s; }
    #cbN { font-family: var(--display, Impact, sans-serif); font-size: 48px; line-height: 1; }
    #cbPts { font-family: var(--mono, monospace); font-size: 14px; color: #ffb054; }
    #cbBoss { position: absolute; top: calc(92px + env(safe-area-inset-top, 0px)); left: 50%; transform: translateX(-50%); width: min(560px, calc(100vw - 32px)); display: none; text-align: center; }
    #cbBoss .cbName { font-family: var(--display, Impact, sans-serif); font-size: 22px; letter-spacing: .06em; color: #ff7a6a; text-shadow: 0 2px 0 rgba(0,0,0,.5); }
    #cbBoss .cbBar { height: 14px; }
    #cbBoss .cbBar i { background: #ff5a3a; }
    #cbCrime { position: absolute; top: calc(16px + env(safe-area-inset-top, 0px)); left: 50%; transform: translateX(-50%); font-family: var(--mono, monospace); font-size: 14px; color: #fff; background: rgba(160,20,24,.8); padding: 6px 12px; border-radius: 4px; display: none; white-space: nowrap; }
  `;
  document.head.appendChild(css);
  const hudBox = document.createElement('div'); hudBox.id = 'cbHud';
  hudBox.innerHTML = `
    <div id="cbCrime"></div>
    <div id="cbBoss"><div class="cbName">Järnkråkan</div><div class="cbBar"><i id="cbBossFill"></i></div></div>
    <div id="cbCombo"><div id="cbN">×0</div><div id="cbPts"></div></div>
    <div id="cbBars">
      <div class="cbRow"><span>HÄLSA</span><div class="cbBar"><i id="cbHp"></i></div><span></span></div>
      <div class="cbRow"><span>FOKUS</span><div class="cbBar fo" id="cbFoBar"><i id="cbFo"></i></div><b id="cbFin">X · AVSLUTARE</b></div>
      <div id="cbKeys">R slå · G undvik · E ryck · X avslutare</div>
    </div>`;
  const hudRoot = document.getElementById('hud');
  if (hudRoot) hudRoot.appendChild(hudBox);
  const $ = id => hudBox.querySelector('#' + id);
  const el = { crime: $('cbCrime'), boss: $('cbBoss'), bossFill: $('cbBossFill'), combo: $('cbCombo'), n: $('cbN'), pts: $('cbPts'), bars: $('cbBars'), hp: $('cbHp'), fo: $('cbFo'), foBar: $('cbFoBar'), fin: $('cbFin'), keys: $('cbKeys') };
  const last = { hp: -1, fo: -1, n: -1, pts: -1, boss: -2, crime: '', vis: '', comboVis: '', keys: '' };

  // ---------- HUD: small canvas panel low in the view in VR ----------
  const vp = G.makePanel(512, 176, 0.3, 0.103);
  vp.mesh.position.set(0, -0.3, -0.8); vp.mesh.rotation.x = -0.35; vp.mesh.visible = false;
  camera.add(vp.mesh);
  let vrKey = '';
  function vbar(g, x, y, w, h, f, col, label) {
    g.fillStyle = '#9ba7be'; g.font = '700 18px "JetBrains Mono", monospace'; g.fillText(label, x, y + h - 2);
    g.fillStyle = 'rgba(233,237,244,0.15)'; g.fillRect(x + 96, y, w, h);
    g.fillStyle = col; g.fillRect(x + 96, y, w * clamp(f, 0, 1), h);
  }
  function drawVR() {
    const boss = bossRef, cr = crime.enc && !crime.enc.cleared ? crime.enc : null;
    const vis = inCombat || P.hp < P.max - 0.5 || P.down || !!boss || !!cr || P.combo > 1;
    vp.mesh.visible = vis;
    if (!vis) return;
    const hp = Math.round(P.hp), fo = Math.round(P.focus), bh = boss ? Math.round(boss.hp / boss.maxHp * 100) : -1;
    const cl = cr ? crimeLabel(cr) : '', cd = cr ? 1 : -1;
    const key = hp + '|' + fo + '|' + P.combo + '|' + bh + '|' + cl;
    if (key === vrKey) return;
    vrKey = key;
    const g = vp.g; g.clearRect(0, 0, 512, 176);
    g.fillStyle = 'rgba(10,17,32,0.8)'; g.beginPath(); g.roundRect(0, 0, 512, 176, 18); g.fill();
    g.textAlign = 'left';
    vbar(g, 22, 20, 230, 20, hp / P.max, '#e3283c', 'HÄLSA');
    vbar(g, 22, 56, 230, 14, fo / 100, fo >= 100 ? '#ffffff' : '#7fd0ff', 'FOKUS');
    if (P.combo > 1) {
      g.textAlign = 'right'; g.fillStyle = '#ffffff'; g.font = '400 58px Anton, Impact, sans-serif'; g.fillText('×' + P.combo, 494, 64);
      g.fillStyle = '#ffb054'; g.font = '700 20px "JetBrains Mono", monospace'; g.fillText(P.comboScore + ' p', 494, 90); g.textAlign = 'left';
    }
    if (bh >= 0) {
      g.fillStyle = '#ff7a6a'; g.font = '400 30px Anton, Impact, sans-serif'; g.fillText('JÄRNKRÅKAN', 22, 128);
      g.fillStyle = 'rgba(233,237,244,0.15)'; g.fillRect(22, 138, 468, 18); g.fillStyle = '#ff5a3a'; g.fillRect(22, 138, 468 * bh / 100, 18);
    } else if (cd >= 0) {
      g.fillStyle = '#ff6a5a'; g.font = '700 26px "JetBrains Mono", monospace'; g.fillText(cl, 22, 140);
    } else if (fo >= 100) {
      g.fillStyle = '#cfe9ff'; g.font = '700 22px "JetBrains Mono", monospace'; g.fillText('Fokus fullt – slå hårt för avslutare', 22, 140);
    } else {
      g.fillStyle = '#9ba7be'; g.font = '700 20px "JetBrains Mono", monospace'; g.fillText('Slå · B undvik · 3 nät spinner in', 22, 140);
    }
    vp.tex.needsUpdate = true;
  }
  let hudT = 0;
  function updateHud(dt) {
    hudT -= dt; if (hudT > 0) return; hudT = 0.1;
    if (G.inXR) { drawVR(); return; }
    vp.mesh.visible = false;
    const boss = bossRef, cr = crime.enc && !crime.enc.cleared ? crime.enc : null;
    const hp = Math.round(P.hp / P.max * 100), fo = Math.round(P.focus);
    if (hp !== last.hp) { last.hp = hp; el.hp.style.width = hp + '%'; }
    if (fo !== last.fo) { last.fo = fo; el.fo.style.width = fo + '%'; el.foBar.classList.toggle('full', fo >= 100); el.fin.style.visibility = fo >= 100 ? 'visible' : 'hidden'; }
    const vis = inCombat || P.hp < P.max - 0.5 || P.down ? '1' : '0';
    if (vis !== last.vis) { last.vis = vis; el.bars.style.opacity = vis; }
    const keys = inCombat ? '' : 'none';
    if (keys !== last.keys) { last.keys = keys; el.keys.style.display = keys; }
    const cv = P.combo > 1 ? '1' : '0';
    if (cv !== last.comboVis) { last.comboVis = cv; el.combo.style.opacity = cv; }
    if (P.combo !== last.n) { last.n = P.combo; el.n.textContent = '×' + P.combo; }
    if (P.comboScore !== last.pts) { last.pts = P.comboScore; el.pts.textContent = P.comboScore.toLocaleString('sv-SE') + ' p'; }
    const bh = boss ? Math.max(0, Math.round(boss.hp / boss.maxHp * 100)) : -1;
    if (bh !== last.boss) { last.boss = bh; el.boss.style.display = bh >= 0 ? 'block' : 'none'; if (bh >= 0) el.bossFill.style.width = bh + '%'; }
    const ct = cr ? crimeLabel(cr) : '';
    if (ct !== last.crime) { last.crime = ct; el.crime.textContent = ct; el.crime.style.display = ct ? 'block' : 'none'; }
  }

  // ---------- main update ----------
  G.onUpdate(dt => {
    frame++;
    camera.getWorldPosition(camPos); camera.getWorldQuaternion(camQ);
    const xr = G.inXR;
    pFeetY = pBody.position.y - G.PR;
    tgtX = xr ? camPos.x : pBody.position.x; tgtZ = xr ? camPos.z : pBody.position.z;
    headY = xr ? camPos.y : pFeetY + 1.7;
    chestY = xr ? camPos.y - 0.35 : pFeetY + 1.25;

    // player
    const ts = G.timeScale || 1, rdt = dt / ts;   // real seconds, for slow motion bookkeeping
    if (slowT > 0) { slowT -= rdt; G.timeScale = slowK; }
    else if (ts < 1) { G.timeScale = Math.min(1, ts + rdt * 4); slowK = 1; }
    P.counterT -= rdt;
    P.inv -= dt; P.dodgeCD -= dt; P.atkCD -= dt; P.flash = Math.max(0, P.flash - dt * 2.5); P.sense = Math.max(0, P.sense - dt * 1.6);
    P.comboT -= dt; if (P.comboT <= 0 && P.combo) { P.combo = 0; P.comboScore = 0; }
    if (P.down) { P.downT += dt; pBody.velocity.x *= 0.9; pBody.velocity.z *= 0.9; if (P.downT > 2.2) respawn(); }
    else {
      if (!inCombat && G.time - P.lastHurt > 5 && P.hp < P.max) P.hp = Math.min(P.max, P.hp + 10 * dt);
      if (xr) vrInput(dt); else deskInput(dt);
      updateLunge(dt);
    }

    // enemies
    tokens = 0; bossRef = null;
    for (let i = 0; i < active.length; i++) {
      const e = active[i];
      if (e.hasToken) tokens++;
      if (e.type === 'boss' && e.state !== 'ko' && e.enc && e.enc.aggro && e.distH < 120) bossRef = e;
    }
    for (let i = active.length - 1; i >= 0; i--) { const e = active[i]; if (e) updateEnemy(e, dt); }
    updateProjectiles(dt);
    updateEncounters(dt);
    updateCrime(dt);

    // combat state (with a little hysteresis so the music doesn't flap)
    let fighting = false;
    for (let i = 0; i < active.length; i++) { const e = active[i]; if (e.state !== 'ko' && e.enc && e.enc.aggro && e.distH < 60) { fighting = true; break; } }
    if (fighting) combatHold = 3; else combatHold -= dt;
    const now = combatHold > 0 && !P.down;
    if (now !== inCombat) {
      inCombat = now;
      G.fire(now ? 'combatStart' : 'combatEnd', {});
      if (now) {
        if (bossRef) G.music?.setState?.('boss');
        if (firstFight) {
          firstFight = false;
          G.popup('Kråkorna!', xr ? 'Slå med nävarna · B undviker · tre nät spinner in' : 'R slå · G undvik · E ryck · X avslutare', '#ff5a4a');
        }
      }
    }

    // effects
    if (ring.visible) { ringT += dt; const k = ringT / 0.55; ring.scale.setScalar(0.5 + k * 9); ring.material.opacity = 0.85 * Math.max(0, 1 - k); if (k >= 1) ring.visible = false; }
    const tm = !xr && inCombat && P.target && P.target.inUse && P.target.state !== 'ko' ? P.target : null;
    marker.visible = !!tm;
    if (tm) { const p = tm.body.position; marker.position.set(p.x, p.y + (tm.type === 'drone' ? 0.8 : tm.hh + 0.65) + Math.sin(G.time * 6) * 0.06, p.z); marker.rotation.y += dt * 3; }
    ovU.sense.value = P.sense; ovU.hit.value = P.flash; ovU.t.value = G.time;
    overlay.visible = P.sense > 0.01 || P.flash > 0.01;
    if (overlay.visible) {
      if (xr) overlay.scale.set(0.26, 0.24, 1);
      else { const h = Math.tan(camera.fov * Math.PI / 360) * 0.2 * 1.05; overlay.scale.set(h * camera.aspect, h, 1); }
    }
    updateHud(dt);
  });
  // the head-locked panels must not linger in the menu
  G.onFrame(() => { if (!G.playing) { overlay.visible = false; vp.mesh.visible = false; } });

  // ---------- public API (see docs/MODULES.md) ----------
  G.combat = {
    spawnEncounter, clearAll, startCrime,
    get health() { return P.hp; }, set health(v) { P.hp = clamp(+v || 0, 0, P.max); },
    get maxHealth() { return P.max; }, set maxHealth(v) { P.max = Math.max(1, +v || 100); P.hp = Math.min(P.hp, P.max); },
    heal(n) { P.hp = Math.min(P.max, P.hp + (n == null ? P.max : +n || 0)); },
    setCrimes(on) { crime.on = !!on; if (!crime.on && crime.enc) { removeEncounter(crime.enc); crime.enc = null; } },
    get crimes() { return crime.on; },
    get inCombat() { return inCombat; },
    get focus() { return P.focus; },
    get enemies() { return active; },
    get encounters() { return encounters; },
    // damage from outside (armor.js repulsor): same rules as a hit here; kind e.g. 'blast' (not melee: no guard)
    hurt(e, dmg, kx = 0, ky = 0, kz = 0, kind = 'blast') {
      if (!e || !e.inUse || !e.body) return false;
      const ok = hurt(e, +dmg || 0, +kx || 0, +ky || 0, +kz || 0, String(kind));
      if (ok) { addFocus(4); registerHit(8); }
      return ok;
    },
  };
}
