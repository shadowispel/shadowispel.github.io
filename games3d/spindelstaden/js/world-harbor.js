// Hamnen – the north harbour district (x -620..320, z -1180..-470) and its arch bridge to the city's north edge.
// Container terminal with ship-to-shore cranes, a docked cargo ship, warehouses, an office tower, a tank farm,
// a floating dry dock with a ship being built, and a breakwater out to a lighthouse islet.
// Everything static is merged per material (a handful of draw calls); small parts go into LOD chunks.
export async function init(G) {
  const T = G.THREE, CN = G.CANNON, W = G.W, R = G.R, rnd = G.rand;
  const P = (x, y, z) => new T.Vector3(x, y, z);

  // ---------- textures ----------
  // Container atlas: 8 rows (one container side each). Long side u 0..0.75, door end u 0.75..1.
  // A stack of n containers is ONE box whose v spans n rows, so every container in it gets its own colour.
  const CONT = [['#c8432f', 'NORDLAST'], ['#2f6fb0', 'SJÖFRAKT'], ['#e0a526', 'HAVSKATT'], ['#3f8f5a', 'VÅGLAST'],
    ['#8a8f96', 'KRONOLINJEN'], ['#e2e0d8', 'POLARIS'], ['#6a3fa0', 'MÅSEN FRAKT'], ['#d96b2b', 'ÖSTERSJÖ']];
  const contTex = G.canvasTex(1024, 1024, (g) => {
    CONT.forEach(([col, name], r) => {
      const y = r * 128;
      g.fillStyle = col; g.fillRect(0, y, 1024, 128);
      for (let x = 0; x < 768; x += 12) {
        g.fillStyle = 'rgba(0,0,0,0.17)'; g.fillRect(x, y, 4, 128);
        g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(x + 6, y, 3, 128);
      }
      // door end: two doors with locking bars
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(766, y, 6, 128); g.fillRect(893, y + 6, 4, 116);
      for (let x = 776; x < 1024; x += 20) { g.fillStyle = 'rgba(0,0,0,0.1)'; g.fillRect(x, y, 6, 128); }
      for (const bx of [808, 850, 936, 978]) { g.fillStyle = 'rgba(25,25,25,0.65)'; g.fillRect(bx, y + 8, 5, 112); }
      // logo + stencil code
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '400 70px Anton, Impact, "Arial Black", sans-serif';
      g.fillStyle = col === '#e2e0d8' ? '#24365e' : '#ffffff';
      g.fillText(name, 384, y + 66, 620);
      g.font = '700 15px monospace'; g.textAlign = 'left';
      g.fillText(name.slice(0, 4).replace(/[ÅÄÖ]/g, 'X') + 'U ' + (100000 + Math.floor(rnd() * 899999)), 24, y + 24);
      // grime streaks
      for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(70,45,25,${0.05 + rnd() * 0.08})`; g.fillRect(rnd() * 1000, y + 60 + rnd() * 30, 3 + rnd() * 6, 40); }
      // dark seams so stacked containers read as separate boxes
      g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, y, 1024, 5); g.fillRect(0, y + 123, 1024, 5);
    });
  });
  const groundTex = G.canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#bcb7ad'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { const v = 150 + Math.random() * 60; g.fillStyle = `rgba(${v},${v - 4},${v - 10},0.5)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    for (let i = 0; i < 9; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 20 + Math.random() * 50;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(45,40,34,0.22)'); gr.addColorStop(1, 'rgba(45,40,34,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.fillStyle = 'rgba(70,64,56,0.55)';
    for (let k = 0; k < 4; k++) { g.fillRect(k * 128, 0, 3, h); g.fillRect(0, k * 128, w, 3); }
  });
  const metalTex = G.canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) {
      g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(x, 0, 5, h);
      g.fillStyle = 'rgba(255,255,255,0.28)'; g.fillRect(x + 8, 0, 3, h);
    }
    for (let k = 0; k < 10; k++) { g.fillStyle = 'rgba(90,60,30,0.08)'; g.fillRect(Math.random() * w, Math.random() * h, 3, 30 + Math.random() * 60); }
  });
  const lit = []; for (let i = 0; i < 64; i++) lit.push(rnd() < 0.38 ? R(0.55, 1) : 0);
  const winTex = G.canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const x = c * 64, y = r * 64;
      g.fillStyle = '#c2c2c2'; g.fillRect(x, y + 56, 64, 8);
      g.fillStyle = lit[r * 8 + c] ? '#f2cf96' : '#2c3a52'; g.fillRect(x + 6, y + 8, 52, 42);
      g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(x + 6, y + 8, 52, 8);
    }
  });
  const winEmis = G.canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const L = lit[r * 8 + c]; if (!L) continue;
      g.fillStyle = `rgba(255,${190 + Math.floor(L * 40)},120,${L})`; g.fillRect(c * 64 + 6, r * 64 + 8, 52, 42);
    }
  });
  const SIGNS = [['HAMNEN', '#0f2a4a', '#ffd36a'], ['NORDLAST', '#b8322a', '#ffffff'], ['SJÖFRAKT', '#1f5a9a', '#ffffff'],
    ['POLSTJÄRNAN · NORDHAMN', '#14243a', '#f2f2f2'], ['NORDHAMNS VARV', '#22262e', '#ffcc33'], ['HAVSKATT LAGER', '#3a2a22', '#ffe2b0'],
    ['FISKHALLEN', '#1d3b40', '#7dffe0'], ['OLJEHAMNEN', '#2a2a2a', '#ff9a3a']];
  const signTex = G.canvasTex(1024, 1024, (g) => {
    SIGNS.forEach(([txt, bg, fg], r) => {
      const y = r * 128;
      g.fillStyle = bg; g.fillRect(0, y, 1024, 128);
      g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(9, y + 9, 1006, 110);
      g.font = '400 84px Anton, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.shadowColor = fg; g.shadowBlur = 16; g.fillStyle = fg; g.fillText(txt, 512, y + 67, 960);
      g.shadowBlur = 0;
    });
  }, false);

  // ---------- materials ----------
  const M = {
    paint: new T.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    ground: new T.MeshLambertMaterial({ map: groundTex, vertexColors: true }),
    metal: new T.MeshLambertMaterial({ map: metalTex, vertexColors: true }),
    win: new T.MeshLambertMaterial({ map: winTex, emissiveMap: winEmis, emissive: 0xffffff, emissiveIntensity: 0.9, vertexColors: true }),
    cont: new T.MeshLambertMaterial({ map: contTex }),
    lamp: new T.MeshBasicMaterial({ vertexColors: true }),
    sign: new T.MeshBasicMaterial({ map: signTex }),
    blink: new T.MeshBasicMaterial({ color: 0xff2a1a })
  };

  // ---------- builders (same idea as the page's lBox/lCyl/lRod, plus vertex colours) ----------
  const LISTS = { paint: [], ground: [], metal: [], win: [], cont: [], lamp: [], sign: [], blink: [] };
  const SMALL = {};   // 200 m cells of small painted parts, drawn only up close
  const _c = new T.Color(), _q = new T.Quaternion(), _e = new T.Euler(), _up = new T.Vector3(0, 1, 0);
  let body = null;    // current compound static body (one per area)

  function colorize(g, col) {
    _c.set(col);
    const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i += 3) { a[i] = _c.r; a[i + 1] = _c.g; a[i + 2] = _c.b; }
    g.setAttribute('color', new T.BufferAttribute(a, 3));
    return g;
  }
  // world-space box mapping so tiled textures keep their scale on any size of part
  function worldUV(g, s, swap) {
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
      let u, v;
      if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); }
      else if (ax >= az) { u = p.getZ(i); v = p.getY(i); }
      else { u = p.getX(i); v = p.getY(i); }
      if (swap) uv.setXY(i, v * s, u * s); else uv.setXY(i, u * s, v * s);
    }
  }
  // 4 m window cells on walls; roofs sample a plain frame pixel
  function winUV(g) {
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
      if (ay > ax && ay > az) uv.setXY(i, 0.003, 0.003);
      else uv.setXY(i, (ax >= az ? p.getZ(i) : p.getX(i)) / 32, p.getY(i) / 32);
    }
  }
  // sm: true = force LOD detail, false = never, 'rot' = rotate tiled texture (metal); default: by size
  function add(mat, col, g, sm) {
    colorize(g, col);
    if (mat === 'ground') worldUV(g, 1 / 16);
    else if (mat === 'metal') worldUV(g, 1 / 8, sm === 'rot');
    else if (mat === 'win') winUV(g);
    g.computeBoundingSphere();
    const bs = g.boundingSphere;
    if (mat === 'paint' && (sm === true || (sm !== false && bs.radius < 2.5))) {
      const k = Math.floor(bs.center.x / 200) + ',' + Math.floor(bs.center.z / 200);
      (SMALL[k] ||= []).push(g);
    } else LISTS[mat].push(g);
    return g;
  }
  // rot: yaw number or [x, y, z] euler
  function box(mat, col, x, y, z, sx, sy, sz, rot = 0, solid = true, sm) {
    const g = new T.BoxGeometry(sx, sy, sz);
    const q = rot ? _q.setFromEuler(Array.isArray(rot) ? _e.set(rot[0], rot[1], rot[2]) : _e.set(0, rot, 0)) : null;
    if (q) g.applyQuaternion(q);
    g.translate(x, y, z);
    add(mat, col, g, sm);
    if (solid) G.addPart(body, G.boxShape(sx, sy, sz), x, y, z, q);
  }
  function cyl(mat, col, x, y, z, rt, rb, h, seg = 12, solid = true, sm) {
    const g = new T.CylinderGeometry(rt, rb, h, seg); g.translate(x, y, z); add(mat, col, g, sm);
    if (solid) G.addPart(body, new CN.Cylinder(Math.max(rt, 0.05), Math.max(rb, 0.05), h, Math.min(seg, 12)), x, y, z);
  }
  function rod(mat, col, a, b, r, solid = true, sm, seg = 6) {
    const d = new T.Vector3().subVectors(b, a), len = d.length();
    if (len < 0.01) return;
    const g = new T.CylinderGeometry(r, r, len, seg);
    g.applyQuaternion(_q.setFromUnitVectors(_up, d.divideScalar(len)));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); add(mat, col, g, sm);
    if (solid) G.addRod(body, a, b, r);
  }
  function rock(col, x, y, z, r, sx = 1, sy = 1, sz = 1, solid = true) {
    const g = new T.IcosahedronGeometry(r, 0);
    g.deleteAttribute('uv'); g.setAttribute('uv', new T.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.setIndex([...Array(g.attributes.position.count).keys()]);   // non-indexed → indexed so it merges with boxes
    const yaw = R(0, Math.PI * 2);
    g.scale(sx, sy, sz); g.rotateY(yaw); g.translate(x, y, z); add('paint', col, g, false);
    if (solid) G.addPart(body, G.boxShape(r * sx * 1.5, r * sy * 1.5, r * sz * 1.5), x, y, z, _q.setFromEuler(_e.set(0, yaw, 0)));
  }
  function bulb(x, y, z, s = 0.5, col = '#ffe2b0') { const g = new T.BoxGeometry(s, s * 0.6, s); g.translate(x, y, z); add('lamp', col, g); }
  function blink(x, y, z, s = 1) { const g = new T.BoxGeometry(s, s, s); g.translate(x, y, z); colorize(g, '#ffffff'); LISTS.blink.push(g); }
  // sign plane showing atlas row `row`; yaw 0 faces +z
  function sign(row, x, y, z, w, h, yaw) {
    const g = new T.PlaneGeometry(w, h), uv = g.attributes.uv;
    const v0 = 1 - (row + 1) / 8;
    for (let i = 0; i < uv.count; i++) uv.setY(i, v0 + 0.004 + uv.getY(i) * (0.125 - 0.008));
    if (yaw) g.rotateY(yaw);
    g.translate(x, y, z); add('sign', '#ffffff', g, false);
  }
  // container stack: n high, 12.2 m long, along x (or z)
  function cont(x, y0, z, n, alongZ, row, solid = true) {
    const len = 12.2, h = n * 2.6, g = new T.BoxGeometry(len, h, 2.44), uv = g.attributes.uv;
    const v1 = 1 - (row % 8) / 8, v0 = v1 - n / 8;
    for (let f = 0; f < 6; f++) {
      let u0 = 0.004, u1 = 0.746, a = v0, b = v1;
      if (f < 2) { u0 = 0.754; u1 = 0.996; }                                // door ends
      else if (f < 4) { u0 = 0.06; u1 = 0.7; a = v1 - 0.02; b = v1 - 0.006; }  // roof: plain corrugation
      for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), a + uv.getY(i) * (b - a)); }
    }
    if (alongZ) g.rotateY(Math.PI / 2);
    g.translate(x, y0 + h / 2, z);
    add('cont', '#ffffff', g, false);
    if (solid) G.addPart(body, alongZ ? G.boxShape(2.44, h, len) : G.boxShape(len, h, 2.44), x, y0 + h / 2, z);
  }

  const CONC = '#d9d2c6', QWALL = '#77706a', KERB = '#e8b52f', STEEL = '#5a616c', DARK = '#2a2d35', TEAL = '#2f8f83';

  // ---------- quays (top y 2) ----------
  body = G.staticGroup();
  function plat(x0, x1, z0, z1, top = 2) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
    box('ground', CONC, cx, top - 3.5, cz, w, 7, d, 0, false);
    G.addPart(body, G.boxShape(w, top + 30, d), cx, (top - 30) / 2, cz);   // down to the sea floor: no swimming under
    // darker quay wall facing, just proud of the slab
    box('ground', QWALL, cx, top - 3.7, z0 - 0.15, w + 0.6, 6.2, 0.3, 0, false);
    box('ground', QWALL, cx, top - 3.7, z1 + 0.15, w + 0.6, 6.2, 0.3, 0, false);
    box('ground', QWALL, x0 - 0.15, top - 3.7, cz, 0.3, 6.2, d, 0, false);
    box('ground', QWALL, x1 + 0.15, top - 3.7, cz, 0.3, 6.2, d, 0, false);
  }
  function kerb(x0, z0, x1, z1) {
    const len = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(-(z1 - z0), x1 - x0);
    box('paint', KERB, (x0 + x1) / 2, 2.15, (z0 + z1) / 2, len, 0.3, 0.5, yaw, true, false);
  }
  plat(-600, 40, -720, -480);     // main terminal
  plat(-600, -430, -900, -720);   // tank farm
  plat(-60, 40, -800, -720);      // east arm
  kerb(-600, -480.25, -289, -480.25); kerb(-271, -480.25, -136, -480.25); kerb(-124, -480.25, 40, -480.25);
  kerb(39.75, -800, 39.75, -480);
  kerb(-430, -719.75, -233, -719.75); kerb(-227, -719.75, -60, -719.75);
  kerb(-60, -799.75, 40, -799.75); kerb(-59.75, -800, -59.75, -720);
  kerb(-599.75, -900, -599.75, -480); kerb(-600, -899.75, -430, -899.75); kerb(-430.25, -900, -430.25, -720);
  // painted lanes in the yard and along the apron
  for (let j = 0; j < 4; j++) box('paint', '#ece6d4', -196, 2.02, -700 + j * 27.6 + 21.6, 310, 0.04, 0.3, 0, false, true);
  box('paint', '#e8b52f', -190, 2.02, -548, 340, 0.04, 0.3, 0, false, true);
  // crane rails along the berth
  for (const rx of [10, 34]) box('paint', '#3a3d44', rx, 2.06, -640, 0.5, 0.12, 320, 0, false, true);
  // bollards and fenders along the berth
  for (let z = -790; z <= -486; z += 16) {
    cyl('paint', DARK, 38.4, 2.5, z, 0.35, 0.45, 1, 8, true, true);
    cyl('paint', '#141414', 41.0, 0.4, z + 8, 0.7, 0.7, 2.8, 8, true, true);
  }
  // rail track along the apron with container wagons
  for (const rz of [-571.7, -570.3]) box('paint', '#4a4e58', -210, 2.08, rz, 420, 0.16, 0.2, 0, false, true);
  [-268, -252, -236, -220].forEach((x, k) => {
    box('paint', '#5a3a2a', x, 2.9, -571, 14.4, 0.8, 2.8);
    for (const o of [-5, 5]) box('paint', DARK, x + o, 2.35, -571, 2.4, 0.5, 2.2, 0, false);
    cont(x, 3.3, -571, 1, false, (k * 3 + 1) % 8);
  });
  // high-mast floodlights: tall poles in open ground make good anchors
  function mast(x, z) {
    cyl('paint', '#8d929c', x, 18, z, 0.35, 0.7, 32, 8);
    box('paint', DARK, x, 34.6, z, 4.6, 1, 4.6);
    box('lamp', '#fff2cc', x, 34.0, z, 4.2, 0.25, 4.2, 0, false);
    blink(x, 35.6, z, 0.6);
  }
  mast(-380, -520); mast(-200, -520); mast(-60, -520); mast(-500, -580); mast(-400, -650); mast(-45, -735); mast(-445, -760);
  // trucks waiting with containers
  function truck(x, z, yaw, col, row) {
    const c = Math.cos(yaw), s = -Math.sin(yaw), lx = Math.sin(yaw), lz = Math.cos(yaw);
    box('paint', col, x + c * 8.6, 3.7, z + s * 8.6, 2.6, 3, 2.5, yaw);
    box('paint', '#22324a', x + c * 9.92, 4.3, z + s * 9.92, 0.1, 1.2, 2.2, yaw, false);
    box('paint', DARK, x, 2.9, z, 14, 0.6, 2.4, yaw);
    for (const o of [-5, 0, 8.6]) for (const sd of [-1, 1]) box('paint', '#141414', x + c * o + lx * sd * 1.1, 2.5, z + s * o + lz * sd * 1.1, 1, 1, 0.4, yaw, false);
    cont(x, 3.2, z, 1, Math.abs(Math.sin(yaw)) > 0.5, row);
  }
  truck(-320, -588, 0, '#2f6fe0', 2); truck(-200, -586, Math.PI, '#e3283c', 6); truck(-110, -590, 0, '#ececec', 0); truck(-380, -640, Math.PI / 2, '#ffcc33', 3);
  // loose containers near the cranes
  cont(-6, 2, -500, 2, false, 3); cont(-6, 2, -503, 1, false, 5); cont(-22, 2, -508, 1, true, 1); cont(8, 2, -495, 3, false, 6);
  // fishing jetty with a fish kiosk
  box('paint', '#7d5b3f', -130, 1.7, -454, 8, 0.6, 52);
  for (let z = -478; z >= -430; z -= 8) for (const x of [-133.6, -126.4]) cyl('paint', '#4f3826', x, -1, z, 0.3, 0.3, 6.4, 6, true, true);
  for (const x of [-133.8, -126.2]) rod('paint', '#4f3826', P(x, 3, -479), P(x, 3, -429), 0.06, false, true);
  rod('paint', DARK, P(-130, 2, -429.5), P(-130, 7, -429.5), 0.1, true, true); bulb(-130, 7.2, -429.5, 0.5);
  box('paint', '#e8e4dc', -150, 4.5, -492, 10, 5, 6);
  box('paint', '#c8432f', -150, 7.25, -492, 11, 0.5, 7);
  box('paint', '#2f8fb0', -150, 5.4, -488.4, 9, 0.15, 1.6, [0.35, 0, 0], false, true);
  sign(6, -150, 6.2, -488.94, 7, 0.875, 0);
  for (let k = 0; k < 4; k++) box('paint', '#5d8fb0', -156 + k * 1.3, 2.3, -487.5, 1, 0.6, 0.7, 0, false, true);

  // ---------- link bridge: arch bridge from the city's north edge (z -338) to the quay (z -480) ----------
  body = G.staticGroup();
  const BX = -280;
  const deckY = z => z > -380 ? Math.max(0, 6 * (-338 - z) / 42) : z > -462 ? 6 : 6 - 4 * (-462 - z) / 18;
  function bridgeSeg(z0, y0, z1, y1) {
    const run = z0 - z1, rise = y1 - y0, a = Math.atan2(rise, run), len = Math.hypot(run, rise) + 0.3;
    const ny = Math.cos(a), nz = Math.sin(a), mz = (z0 + z1) / 2, my = (y0 + y1) / 2;
    box('ground', '#6a6764', BX, my - ny * 0.6, mz - nz * 0.6, 14, 1.2, len, [a, 0, 0]);
    for (const s of [-1, 1]) box('paint', TEAL, BX + s * 6.6, my + ny * 0.55, mz + nz * 0.55, 0.4, 1.1, len, [a, 0, 0]);
  }
  bridgeSeg(-338, 0, -380, 6); bridgeSeg(-380, 6, -462, 6); bridgeSeg(-462, 6, -480, 2);
  box('paint', '#e8b92f', BX, 6.03, -421, 0.3, 0.05, 82, 0, false, true);
  for (const [z, top] of [[-366, 2.8], [-380, 4.8], [-421, 4.8], [-462, 4.8]]) for (const s of [-1, 1]) {
    box('paint', '#bdb6aa', BX + s * 5, (top - 6) / 2, z, 2.5, top + 6, 2.5);
  }
  const ZC = -421, HALF = 41, AH = 24;
  const archY = z => 6 + AH * (1 - ((z - ZC) / HALF) ** 2);
  for (const s of [-1, 1]) {
    const x = BX + s * 7;
    let prev = P(x, 6, ZC + HALF);
    for (let k = 1; k <= 10; k++) {
      const z = ZC + HALF - k * 8.2, cur = P(x, archY(z), z);
      rod('paint', TEAL, prev, cur, 0.7, true, false, 8); prev = cur;
    }
    for (let k = 1; k < 10; k++) { const z = ZC + HALF - k * 8.2; rod('paint', '#d9d2c6', P(x, 6.2, z), P(x, archY(z) - 0.6, z), 0.15, true, false); }
  }
  for (const z of [ZC - 16.4, ZC, ZC + 16.4]) rod('paint', TEAL, P(BX - 7, archY(z), z), P(BX + 7, archY(z), z), 0.4, true, false);
  rod('paint', TEAL, P(BX - 7, archY(ZC - 16.4), ZC - 16.4), P(BX + 7, archY(ZC), ZC), 0.25, true, false);
  rod('paint', TEAL, P(BX + 7, archY(ZC + 16.4), ZC + 16.4), P(BX - 7, archY(ZC), ZC), 0.25, true, false);
  for (let z = -345; z >= -476; z -= 13) for (const s of [-1, 1]) {
    const y = deckY(z);
    rod('paint', DARK, P(BX + s * 6.1, y, z), P(BX + s * 6.1, y + 6, z), 0.12, true, true);
    bulb(BX + s * 5.8, y + 6.1, z, 0.55);
  }

  // ---------- container yard: 5 x 4 blocks of 4 bays x 6 rows ----------
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) {
    body = G.staticGroup();
    const bx0 = -350 + i * 64, z0 = -700 + j * 27.6, base = 1 + Math.floor(rnd() * 3), tall = rnd() < 0.3 ? 2 : 0;
    for (let b = 0; b < 4; b++) for (let r = 0; r < 6; r++) {
      let n = base + tall + Math.floor(rnd() * 3) - 1;
      if (rnd() < 0.07) n = 0;
      n = Math.max(0, Math.min(5, n));
      if (n) cont(bx0 + 6.4 + b * 12.8, 2, z0 + 1.3 + r * 2.6, n, false, Math.floor(rnd() * 8));
    }
  }
  // rubber-tyred gantries straddling a few blocks
  body = G.staticGroup();
  function rtg(xr, z0) {
    const zA = z0 - 3.5, zB = z0 + 19.1, col = '#e8b52f', top = 24;
    for (const z of [zA, zB]) {
      for (const s of [-1, 1]) {
        box('paint', col, xr + s * 6, 2 + (top - 2) / 2, z, 1.3, top - 2, 1.3);
        box('paint', '#1d1f24', xr + s * 6, 2.8, z, 1.4, 1.6, 2.4);
      }
      box('paint', col, xr, top, z, 13.6, 1.8, 1.4);
      box('paint', col, xr, 4.6, z, 12, 1, 1.2);
      rod('paint', col, P(xr - 6, 5.2, z), P(xr + 6, top - 1, z), 0.25);
    }
    for (const s of [-1, 1]) box('paint', col, xr + s * 6, top + 1.4, (zA + zB) / 2, 1.4, 1.2, zB - zA + 1.4);
    box('paint', '#3a3f48', xr, top + 2.6, z0 + 7.8, 13, 1.4, 4);
    box('win', '#e8e4dc', xr + 4.5, top - 2.2, zA + 1.6, 2.6, 2.6, 2.6);
    blink(xr, top + 3.6, z0 + 7.8, 0.6);
  }
  rtg(-273.2, -672.4); rtg(-132.4, -700); rtg(-183.6, -617.2);

  // ---------- ship-to-shore gantry cranes ----------
  function stsCrane(zc, col, logo, raised, load) {
    body = G.staticGroup();
    const xl = 10, xw = 34, H = 50, Y = 53, B0 = -18, HG = 36, OUT = 76, AX = HG - 2, AY = 80;
    for (const lx of [xl, xw]) for (const s of [-1, 1]) {
      box('paint', col, lx, 2 + H / 2, zc + s * 8, 2.2, H, 2.2);
      box('paint', DARK, lx, 2.9, zc + s * 8, 2.6, 1.8, 6);
    }
    for (const s of [-1, 1]) {
      const z = zc + s * 8;
      box('paint', col, (xl + xw) / 2, H + 1, z, xw - xl + 2.2, 2.4, 2.2);
      box('paint', col, (xl + xw) / 2, 16, z, xw - xl, 1.2, 1.2);
      rod('paint', col, P(xl, 16, z), P(xw, H, z), 0.4);
      rod('paint', col, P(xw, 16, z), P(xl, H, z), 0.4);
      box('paint', STEEL, xl - 1.9, 20 + s * 8 + 8, zc - 8, 1.6, 0.2, 2.6, 0, true, true);   // stair landings
    }
    for (const lx of [xl, xw]) box('paint', col, lx, H + 1, zc, 2.2, 2.4, 18.2);
    // boom: two box girders with a walkway on top; the outreach is hinged at HG and may be raised
    const seg = (x0, x1) => {
      for (const dz of [-3.5, 3.5]) box('paint', col, (x0 + x1) / 2, Y, zc + dz, x1 - x0, 3, 1.6);
      box('paint', STEEL, (x0 + x1) / 2, Y + 1.7, zc, x1 - x0, 0.4, 8.6);
    };
    seg(B0, HG);
    let tipX = HG + OUT, tipY = Y;
    if (!raised) {
      seg(HG, HG + OUT);
      for (const dz of [-4.2, 4.2]) rod('paint', '#e8e4dc', P(B0, Y + 2.9, zc + dz), P(HG + OUT, Y + 2.9, zc + dz), 0.06, false, false, 4);
    } else {
      const a = 1.25, cx = HG + Math.cos(a) * OUT / 2, cy = Y + Math.sin(a) * OUT / 2;
      for (const dz of [-3.5, 3.5]) box('paint', col, cx, cy, zc + dz, OUT, 3, 1.6, [0, 0, a]);
      box('paint', STEEL, cx - Math.sin(a) * 1.7, cy + Math.cos(a) * 1.7, zc, OUT, 0.4, 8.6, [0, 0, a]);
      tipX = HG + Math.cos(a) * OUT; tipY = Y + Math.sin(a) * OUT;
    }
    // A-frame apex with fore- and backstays
    for (const dz of [-1, 1]) {
      const ap = P(AX, AY, zc + dz * 2.5);
      rod('paint', col, P(xl + 2, Y + 1.5, zc + dz * 3.5), ap, 0.6);
      rod('paint', col, P(HG, Y + 1.5, zc + dz * 3.5), ap, 0.6);
      rod('paint', '#3a3d44', ap, P(tipX, tipY + 1.5, zc + dz * 3.5), 0.22);
      rod('paint', '#3a3d44', ap, P(B0 + 1, Y + 1.5, zc + dz * 3.5), 0.22);
      if (!raised) rod('paint', '#3a3d44', ap, P(HG + OUT * 0.5, Y + 1.5, zc + dz * 3.5), 0.18);
    }
    box('paint', col, AX, AY + 0.6, zc, 2.4, 2, 7.4);
    blink(AX, AY + 2.1, zc); blink(tipX, tipY + 2.2, zc);
    // machinery house with the operator's logo
    box('paint', '#ece8e0', -7, Y + 1.9 + 3.25, zc, 12, 6.5, 10);
    sign(logo, -7, Y + 5.15, zc + 5.06, 10, 1.25, 0); sign(logo, -7, Y + 5.15, zc - 5.06, 10, 1.25, Math.PI);
    const lx = raised ? 10 : HG + 30;
    sign(logo, lx, Y, zc + 4.32, 24, 3, 0); sign(logo, lx, Y, zc - 4.32, 24, 3, Math.PI);
    if (!raised) {
      box('paint', '#3a3f48', 74, Y - 2.4, zc, 7, 1.8, 9);
      box('win', '#e8e4dc', 76, Y - 5, zc + 2.2, 4, 3.2, 3.6);
      if (load) {
        for (const s of [-1, 1]) rod('paint', '#3a3d44', P(74, Y - 3.3, zc + s * 1.2), P(74, 34.4, zc + s * 3), 0.08);
        box('paint', '#e8b52f', 74, 34, zc, 2.8, 0.8, 12.6);
        cont(74, 31, zc, 1, true, 2);
      }
    }
  }
  stsCrane(-548, '#d8452f', 1, false, false);
  stsCrane(-606, '#2f7fd0', 2, false, false);
  stsCrane(-664, '#d8452f', 1, false, true);
  stsCrane(-770, '#e8b52f', 2, true, false);

  // ---------- cargo ship "Polstjärnan" at the berth ----------
  body = G.staticGroup();
  const XC = 64, ZB = -716, ZS = -530, DECK = 10, ZM = (ZB + ZS) / 2, LEN = ZS - ZB;
  box('paint', '#1f3550', XC, 2.8, ZM, 30, 13.6, LEN, 0, false);
  box('paint', '#a8322a', XC, -1, ZM, 30.3, 2.4, LEN + 0.3, 0, false);       // boot-top at the waterline
  box('paint', '#e8e4dc', XC, 8.6, ZM, 30.25, 0.5, LEN + 0.25, 0, false);    // sheer stripe
  box('paint', '#6b6f68', XC, 9.8, ZM, 29.4, 0.4, LEN, 0, false);
  G.addPart(body, G.boxShape(30, 40, LEN), XC, DECK - 20, ZM);
  for (const s of [-1, 1]) box('paint', '#1f3550', XC + s * 14.75, 10.7, ZM, 0.5, 1.4, LEN);
  // bow: two raked side plates meeting at the stem, stepped forecastle deck between them
  for (const s of [-1, 1]) {
    const dx = -s * 13.5, dz = -36, L = Math.hypot(dx, dz), yaw = Math.atan2(-dz, dx);
    const mx = XC + s * 15 + dx / 2, mz = ZB + dz / 2;
    box('paint', '#1f3550', mx, 4.5, mz, L, 17, 1, yaw);
    box('paint', '#a8322a', mx, -1, mz, L, 2.4, 1.3, yaw, false);
    box('paint', '#e8e4dc', mx, 8.6, mz, L, 0.5, 1.25, yaw, false);
  }
  const hwBow = z => 15 - 13.5 * (ZB - z) / 36;
  for (let k = 0; k < 6; k++) {
    const za = ZB - k * 6, zb = za - 6, w = 2 * hwBow(zb) - 0.6;
    box('paint', '#1f3550', XC, 6.3, (za + zb) / 2, w, 12.6, 6);
    box('paint', '#6b6f68', XC, 12.8, (za + zb) / 2, w, 0.4, 6);
  }
  box('paint', '#1f3550', XC, 11.5, ZB + 0.3, 29.4, 3, 0.6);
  rod('paint', '#e8e4dc', P(XC, 13, ZB - 14), P(XC, 22, ZB - 14), 0.25); blink(XC, 22.6, ZB - 14, 0.6);
  sign(3, XC, 6, ZS + 0.06, 24, 3, 0);
  sign(2, XC + 15.17, 4.5, -640, 48, 6, Math.PI / 2); sign(2, XC - 15.17, 4.5, -640, 48, 6, -Math.PI / 2);
  // superstructure at the stern
  box('win', '#f2efe8', XC, 22, -552, 26, 24, 28);
  box('win', '#f2efe8', XC, 36.2, -556, 34, 4.4, 10);
  box('paint', '#f2efe8', XC, 38.6, -556, 35, 0.4, 11);
  rod('paint', '#e8e4dc', P(XC, 38.8, -553), P(XC, 50, -553), 0.25);
  box('paint', '#e8e4dc', XC, 47, -553, 7, 0.3, 0.3, 0, false); blink(XC, 50.6, -553, 0.7);
  box('paint', '#c8432f', XC, 40, -543, 9, 12, 7);
  box('paint', '#e8e4dc', XC, 41, -543, 9.1, 1.2, 7.1, 0, false);
  box('paint', '#1d1f24', XC, 45.5, -543, 9.2, 1.4, 7.2, 0, false);
  for (const s of [-1, 1]) box('paint', '#f08a24', XC + s * 14.2, 24, -552, 2.4, 2.4, 8);
  // deck cargo: 10 bays across 11 rows (containers along z); bay 3 is open where the crane works
  for (let bay = 0; bay < 10; bay++) {
    const zc = ZB + 7.7 + bay * 13.4;
    box('paint', '#4f6f58', XC, DECK + 0.4, zc, 28, 0.8, 12.8);
    if (bay === 3) continue;
    for (let c = 0; c < 11; c++) {
      const mid = 1 - Math.abs(c - 5) / 6;
      const n = Math.max(1, Math.min(6, Math.round(2 + mid * 3 + R(-1.2, 1.2))));
      cont(XC - 12.5 + c * 2.5, DECK + 0.8, zc, n, true, Math.floor(rnd() * 8));
    }
  }
  // mooring lines to the quay bollards
  for (const [zs, zq] of [[-536, -550], [-548, -566], [-700, -694], [-710, -726]]) rod('paint', '#d9cfae', P(49.2, 11.2, zs), P(38.4, 2.9, zq), 0.12);
  // tugboat off the bow
  const TX = 70, TZ = -772;
  box('paint', '#c8432f', TX, 0.2, TZ, 9, 3.6, 18);
  box('paint', '#c8432f', TX, 0.2, TZ - 9, 6.36, 3.6, 6.36, Math.PI / 4);
  box('paint', '#1d1f24', TX, 1.6, TZ, 9.5, 0.8, 18.5, 0, false);
  box('paint', '#f0ece4', TX, 3.5, TZ - 1, 6, 3, 8);
  box('win', '#f0ece4', TX, 6.2, TZ - 2.5, 5, 2.4, 4.5);
  box('paint', '#1d1f24', TX, 6, TZ + 2.6, 2, 3, 2.4);
  rod('paint', '#e8e4dc', P(TX, 7.4, TZ - 2.5), P(TX, 11, TZ - 2.5), 0.12, true, true); bulb(TX, 11.2, TZ - 2.5, 0.4, '#ffffff');
  for (const s of [-1, 1]) cyl('paint', '#141414', TX + s * 2.4, 1.2, TZ - 12.2, 0.6, 0.6, 1.6, 8, false, true);

  // ---------- warehouses with sawtooth roofs, harbour office tower ----------
  body = G.staticGroup();
  function warehouse(x0, x1, z0, z1, H, col, signRow, doorZ) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0, t = 0.6, PH = H + 4.6, yb = 2;
    box('metal', col, cx, yb + PH / 2, z0 + t / 2, w, PH, t);
    box('metal', col, cx, yb + PH / 2, z1 - t / 2, w, PH, t);
    box('metal', col, x0 + t / 2, yb + PH / 2, cz, t, PH, d - 2 * t);
    box('metal', col, x1 - t / 2, yb + PH / 2, cz, t, PH, d - 2 * t);
    G.addPart(body, G.boxShape(w - 2 * t, H, d - 2 * t), cx, yb + H / 2, cz);
    box('paint', '#e8e4dc', cx, yb + PH + 0.15, z0 + t / 2, w + 0.2, 0.3, t + 0.2, 0, false);
    box('paint', '#e8e4dc', cx, yb + PH + 0.15, z1 - t / 2, w + 0.2, 0.3, t + 0.2, 0, false);
    box('paint', '#e8e4dc', x0 + t / 2, yb + PH + 0.15, cz, t + 0.2, 0.3, d, 0, false);
    box('paint', '#e8e4dc', x1 - t / 2, yb + PH + 0.15, cz, t + 0.2, 0.3, d, 0, false);
    // sawtooth: sloped metal panels with north-light glazing, hidden behind the parapet from the street
    const n = Math.max(2, Math.round((w - 2 * t) / 10)), tw = (w - 2 * t) / n, a = Math.atan2(4, tw), L = Math.hypot(4, tw), dd = d - 2 * t;
    for (let k = 0; k < n; k++) {
      const xa = x0 + t + k * tw;
      box('metal', '#7c848e', xa + tw / 2, yb + H + 2, cz, L, 0.4, dd, [0, 0, a], true, 'rot');
      box('win', '#d6e6f2', xa + tw - 0.2, yb + H + 2, cz, 0.3, 4, dd, 0, false);
    }
    const fz = doorZ > 0 ? z1 + 0.15 : z0 - 0.15;
    for (let x = x0 + 12; x < x1 - 8; x += 16) {
      box('metal', '#4a4f58', x, yb + 3.6, fz, 7, 7.2, 0.3, 0, false, 'rot');
      box('paint', '#e8b52f', x, yb + 7.5, fz + doorZ * 0.2, 7.6, 0.4, 0.4, 0, false, true);
      bulb(x, yb + 8.2, fz + doorZ * 0.4, 0.5);
    }
    sign(signRow, cx, yb + H + 0.6, doorZ > 0 ? z1 + 0.06 : z0 - 0.06, 24, 3, doorZ > 0 ? 0 : Math.PI);
  }
  warehouse(-590, -510, -560, -500, 12, '#b5523b', 5, 1);
  warehouse(-590, -510, -690, -600, 14, '#3f6f8f', 1, 1);
  warehouse(-490, -420, -700, -640, 11, '#c9b48a', 2, 1);
  // Hamnkontoret: 80 m office tower with the HAMNEN sign on the roof
  const OX = -470, OZ = -530;
  box('paint', '#c9c2b6', OX, 6, OZ, 34, 8, 34);
  box('win', '#8fb3c9', OX, 40, OZ, 24, 60, 24);
  box('win', '#8fb3c9', OX, 75, OZ, 18, 10, 18);
  box('paint', '#4a4e58', OX, 80.3, OZ, 19, 0.6, 19);
  for (let y = 22; y <= 70; y += 12) box('paint', '#ece8e0', OX, y, OZ, 24.4, 0.5, 24.4, 0, false);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box('paint', '#ece8e0', OX + sx * 12, 40, OZ + sz * 12, 0.9, 60, 0.9, 0, false);
  box('win', '#5f8fae', OX, 4.5, OZ + 17.1, 10, 5, 0.3, 0, false);   // lobby glazing
  for (const sx of [-1, 1]) rod('paint', STEEL, P(OX + sx * 7, 80.6, OZ), P(OX + sx * 7, 85.8, OZ), 0.25);
  box('paint', DARK, OX, 84.4, OZ, 18.4, 2.6, 0.3);
  sign(0, OX, 84.4, OZ + 0.17, 18, 2.25, 0); sign(0, OX, 84.4, OZ - 0.17, 18, 2.25, Math.PI);
  rod('paint', '#d9d2c6', P(OX - 4, 80.6, OZ + 4), P(OX - 4, 98, OZ + 4), 0.3); blink(OX - 4, 98.6, OZ + 4, 0.8);
  box('paint', '#8d929c', OX + 5, 81.8, OZ + 5, 4, 2.4, 3);

  // ---------- tank farm (Oljehamnen) ----------
  body = G.staticGroup();
  const TANKS = [[-575, -865, 18], [-541, -865, 22], [-507, -865, 16], [-473, -865, 20], [-575, -815, 20], [-541, -815, 16], [-507, -815, 22], [-473, -815, 18]];
  TANKS.forEach(([x, z, h], k) => {
    cyl('paint', '#e9e6df', x, 2 + h / 2, z, 13, 13, h, 24);
    cyl('paint', '#cfcac0', x, 2 + h + 0.8, z, 1.6, 13.2, 1.6, 24);
    cyl('paint', k % 2 ? '#2f7fd0' : '#e07a2c', x, 2 + h - 2.2, z, 13.08, 13.08, 1.3, 24, false);
    box('paint', '#8d929c', x + 13.2, 2 + h / 2, z, 0.3, h, 0.9, 0, false, true);
    for (let i = 0; i < 12; i++) {
      const a0 = i / 12 * Math.PI * 2, a1 = (i + 1) / 12 * Math.PI * 2, y = 2 + h + 1.1;
      rod('paint', '#e8b52f', P(x + Math.cos(a0) * 12.6, y, z + Math.sin(a0) * 12.6), P(x + Math.cos(a1) * 12.6, y, z + Math.sin(a1) * 12.6), 0.06, false, true, 4);
    }
  });
  for (let k = 0; k < 7; k++) if (k % 4 !== 3) {
    const [x1, z, h1] = TANKS[k], [x2, , h2] = TANKS[k + 1];
    const a0 = P(x1 + 12.4, 2 + h1 + 0.2, z), a1 = P(x2 - 12.4, 2 + h2 + 0.2, z);
    const len = a0.distanceTo(a1), ang = Math.atan2(a1.y - a0.y, a1.x - a0.x);
    box('paint', STEEL, (a0.x + a1.x) / 2, (a0.y + a1.y) / 2, z, len, 0.3, 1.8, [0, 0, ang]);
    for (const s of [-1, 1]) rod('paint', '#e8b52f', P(a0.x, a0.y + 1.1, z + s * 0.9), P(a1.x, a1.y + 1.1, z + s * 0.9), 0.05, false, true, 4);
  }
  sign(7, -541, 10, -801.9, 8, 1, 0); sign(7, -473, 11, -801.9, 8, 1, 0);
  // bund walls around the tanks
  box('paint', '#bdb6aa', -523, 2.7, -884, 142, 1.4, 0.6);
  box('paint', '#bdb6aa', -562, 2.7, -796, 64, 1.4, 0.6);
  box('paint', '#bdb6aa', -484, 2.7, -796, 64, 1.4, 0.6);
  box('paint', '#bdb6aa', -594, 2.7, -840, 0.6, 1.4, 88);
  box('paint', '#bdb6aa', -452, 2.7, -840, 0.6, 1.4, 88);
  // pipe rack
  for (let x = -590; x <= -440; x += 10) {
    for (const s of [-1, 1]) box('paint', '#8d929c', x, 5.5, -785 + s * 1.5, 0.4, 7, 0.4, 0, true, true);
    box('paint', '#8d929c', x, 9, -785, 0.4, 0.4, 3.4, 0, false, true);
  }
  for (const [dz, r, col] of [[-0.9, 0.5, '#c9c2b6'], [0, 0.4, '#e8b52f'], [0.9, 0.5, '#8a8f96']]) rod('paint', col, P(-592, 9.2 + r, -785 + dz), P(-438, 9.2 + r, -785 + dz), r, true, false, 8);
  box('metal', '#8a8f96', -560, 5, -760, 14, 6, 10);
  box('paint', '#4a4e58', -560, 8.2, -760, 15, 0.4, 11);
  sign(7, -560, 6.2, -754.94, 8, 1, 0);

  // ---------- floating dry dock (Torrdockan) with a ship under construction ----------
  body = G.staticGroup();
  const DX = -230;
  box('paint', '#5d636b', DX, -0.5, -820, 80, 5, 160, 0, false);
  G.addPart(body, G.boxShape(80, 32, 160), DX, -14, -820);
  for (const s of [-1, 1]) {
    box('paint', '#41627e', DX + s * 36, 10, -820, 8, 16, 160);
    box('paint', '#e8b52f', DX + s * 36, 18.15, -820, 8.2, 0.3, 160.2);
    for (const ez of [-899.6, -740.4]) bulb(DX + s * 36, 18.5, ez, 0.6);
  }
  sign(4, DX - 40.06, 12, -820, 40, 5, -Math.PI / 2); sign(4, DX + 40.06, 12, -820, 40, 5, Math.PI / 2);
  for (let z = -878; z <= -772; z += 5) box('paint', '#6b4a30', DX, 2.6, z, 3, 1.2, 1.6, 0, false);
  const HY0 = 3.2, HY1 = 18;
  box('paint', '#8c3b2c', DX, (HY0 + HY1) / 2, -805, 24, HY1 - HY0, 70);
  for (const [z, y, w, h, s] of [[-790, 9, 14, 6, 1], [-820, 12, 10, 5, -1], [-805, 6, 18, 3, -1], [-828, 7, 8, 4, 1]]) box('paint', '#8d929c', DX + s * 12.06, y, z, 0.12, h, w, 0, false);
  box('paint', '#6b6f68', DX, HY1 + 0.2, -805, 24.2, 0.4, 70.2);
  box('paint', '#bdb6aa', DX, HY1 + 5.4, -780, 16, 10, 12);
  box('paint', DARK, DX, HY1 + 6, -786.06, 14, 1.2, 0.1, 0, false);
  // bare frames forward, tapering to the stem
  const hw = z => 2.5 + 9.5 * Math.sqrt(Math.max(0, (z + 880) / 40));
  let pz = -840, pw = 12;
  for (let z = -842; z >= -878; z -= 4) {
    const w = hw(z);
    for (const s of [-1, 1]) {
      rod('paint', '#8c3b2c', P(DX + s * w, HY0 + 0.3, z), P(DX + s * w, HY1, z), 0.28, true, false);
      for (const y of [HY0 + 7, HY1]) rod('paint', '#8c3b2c', P(DX + s * pw, y, pz), P(DX + s * w, y, z), 0.2, true, false, 4);
    }
    rod('paint', '#8c3b2c', P(DX - w, HY0 + 0.3, z), P(DX + w, HY0 + 0.3, z), 0.28, true, false);
    pz = z; pw = w;
  }
  box('paint', '#8c3b2c', DX, HY0 + 0.3, -860, 2, 0.6, 40);
  rod('paint', '#8c3b2c', P(DX, HY0, -880), P(DX, HY1 + 1, -884), 0.5, true, false);
  // scaffolding along the plated hull
  for (const s of [-1, 1]) {
    const xs = DX + s * 13.4;
    for (let y = 5; y <= 17; y += 3) box('paint', '#c9a46a', xs, y, -806, 1.4, 0.1, 66, 0, true, false);
    for (let z = -839; z <= -773; z += 4) for (const o of [-0.6, 0.6]) rod('paint', '#9aa0a8', P(xs + o, 2, z), P(xs + o, 18, z), 0.06, false, true, 4);
    for (let z = -839; z < -775; z += 8) rod('paint', '#9aa0a8', P(xs + s * 0.6, 2, z), P(xs + s * 0.6, 17, z + 4), 0.05, false, true, 4);
  }
  // wall cranes; the west one lifts a hull block
  function jibCrane(x, z, dir) {
    const col = '#e8b52f', y0 = 18.3;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box('paint', col, x + sx * 2.6, y0 + 5, z + sz * 2.6, 0.6, 10, 0.6, 0, true, false);
    box('paint', col, x, y0 + 10.4, z, 7, 0.8, 7);
    box('paint', '#ece8e0', x, y0 + 13, z, 5, 4.4, 6);
    const a = 0.6, L = 36, cx = x + dir * Math.cos(a) * L / 2, cy = y0 + 13 + Math.sin(a) * L / 2;
    box('paint', col, cx, cy, z, L, 1.4, 1.4, [0, 0, dir * a]);
    const tx = x + dir * Math.cos(a) * L, ty = y0 + 13 + Math.sin(a) * L;
    blink(tx, ty + 1, z, 0.6);
    return [tx, ty];
  }
  {
    const [tx, ty] = jibCrane(DX - 36, -800, 1);
    rod('paint', '#3a3d44', P(tx, ty, -800), P(tx, 30, -800), 0.08);
    box('paint', '#9aa0a8', tx, 28.5, -800, 7, 3, 6);
    const [ux, uy] = jibCrane(DX + 36, -850, -1);
    rod('paint', '#3a3d44', P(ux, uy, -850), P(ux, 27, -850), 0.08);
    box('paint', '#8c3b2c', ux, 26.6, -850, 8, 0.4, 6);
  }
  box('paint', STEEL, DX, 1.8, -730, 4, 0.4, 21);
  for (const s of [-1, 1]) rod('paint', '#e8b52f', P(DX + s * 1.9, 3, -720), P(DX + s * 1.9, 3, -740), 0.05, false, true, 4);

  // ---------- breakwater, islet and lighthouse ----------
  body = G.staticGroup();
  const A = [20, -790], B = [222, -1084];
  const bdx = B[0] - A[0], bdz = B[1] - A[1], BL = Math.hypot(bdx, bdz), byaw = Math.atan2(-bdz, bdx);
  const bpx = -bdz / BL, bpz = bdx / BL, bmx = (A[0] + B[0]) / 2, bmz = (A[1] + B[1]) / 2;
  box('ground', '#a39c90', bmx, -0.4, bmz, BL, 5.2, 9, byaw, false);
  G.addPart(body, G.boxShape(BL, 32.2, 9), bmx, -13.9, bmz, _q.setFromEuler(_e.set(0, byaw, 0)));
  box('ground', '#8f897f', bmx + bpx * 3.8, 2.8, bmz + bpz * 3.8, BL - 8, 1.2, 0.8, byaw);
  const ROCKS = ['#7d7a74', '#6c6964', '#8a857c'];
  for (let k = 0; k < 44; k++) for (const s of [-1, 1]) {
    const t = (k + R(0.1, 0.9)) / 44; if (t < 0.07) continue;
    const off = s * R(5.2, 7.5);
    rock(ROCKS[k % 3], A[0] + bdx * t + bpx * off, R(-1.6, 0.6), A[1] + bdz * t + bpz * off, R(1.6, 2.8), R(0.9, 1.4), R(0.6, 1), R(0.9, 1.4));
  }
  for (let k = 1; k < 11; k++) {
    const t = k / 11, x = A[0] + bdx * t - bpx * 3.6, z = A[1] + bdz * t - bpz * 3.6;
    rod('paint', DARK, P(x, 2.2, z), P(x, 7, z), 0.1, true, true); bulb(x, 7.2, z, 0.5);
  }
  const IX = 235, IZ = -1100, LX = 238, LZ = -1103;
  cyl('paint', '#6f6a62', IX, 1.5, IZ, 20, 26, 7, 9);
  cyl('paint', '#6f8f4a', IX - 2, 5.1, IZ + 1, 15, 16, 0.2, 9);
  for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2 + R(-0.15, 0.15), rr = R(19, 25);
    rock(ROCKS[k % 3], IX + Math.cos(a) * rr, R(0, 2.5), IZ + Math.sin(a) * rr, R(3.5, 6.5), R(1, 1.4), R(0.6, 0.9), R(1, 1.4));
  }
  // red and white tower, gallery, lantern room
  cyl('paint', '#d9d2c6', LX, 6.2, LZ, 6, 6.5, 2, 12);
  for (let k = 0; k < 5; k++) {
    const rb = 4.6 - 1.6 * k / 5, rt = 4.6 - 1.6 * (k + 1) / 5;
    cyl('paint', k % 2 ? '#c8322a' : '#f0ece4', LX, 7.2 + 8 * k + 4, LZ, rt, rb, 8, 16);
  }
  cyl('paint', DARK, LX, 47.5, LZ, 4.6, 4.6, 1, 16);
  for (let i = 0; i < 16; i++) {
    const a0 = i / 16 * Math.PI * 2, a1 = (i + 1) / 16 * Math.PI * 2;
    rod('paint', DARK, P(LX + Math.cos(a0) * 4.4, 49.1, LZ + Math.sin(a0) * 4.4), P(LX + Math.cos(a1) * 4.4, 49.1, LZ + Math.sin(a1) * 4.4), 0.06, true, true, 4);
    if (i % 2 === 0) rod('paint', DARK, P(LX + Math.cos(a0) * 4.4, 48, LZ + Math.sin(a0) * 4.4), P(LX + Math.cos(a0) * 4.4, 49.1, LZ + Math.sin(a0) * 4.4), 0.05, false, true, 4);
  }
  cyl('lamp', '#fff1c4', LX, 50.2, LZ, 2.4, 2.4, 4.4, 12);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; rod('paint', DARK, P(LX + Math.cos(a) * 2.45, 48, LZ + Math.sin(a) * 2.45), P(LX + Math.cos(a) * 2.45, 52.4, LZ + Math.sin(a) * 2.45), 0.08, false, true, 4); }
  cyl('paint', '#c8322a', LX, 53.9, LZ, 0.3, 3.2, 3, 12);
  rod('paint', DARK, P(LX, 55.4, LZ), P(LX, 58, LZ), 0.08, false, true, 4);
  box('paint', '#3a2a22', LX, 8.7, LZ + 4.45, 1.4, 2.4, 0.3, 0, false, true);
  for (const y of [18, 28, 38]) box('paint', '#22324a', LX, y, LZ + 4.6 - (y - 7) / 40 * 1.6 + 0.05, 0.8, 1.2, 0.2, 0, false, true);
  // keeper's cottage
  box('paint', '#f0ece4', LX - 12, 7.7, LZ + 6, 8, 5, 6);
  for (const s of [-1, 1]) box('paint', '#c8322a', LX - 12, 10.95, LZ + 6 + s * 1.6, 9, 0.3, 3.9, [s * 0.5, 0, 0]);
  box('paint', '#22324a', LX - 12, 7.9, LZ + 9.04, 1.4, 1.2, 0.1, 0, false, true);
  // rotating light beams: two additive cones fading out with distance (vertex colours)
  const beamGeos = [];
  for (const s of [1, -1]) {
    const g = new T.ConeGeometry(9, 130, 16, 1, true);
    g.translate(0, -65, 0); g.rotateZ(s * (Math.PI / 2 - 0.05));
    const p = g.attributes.position, cols = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const f = Math.pow(Math.max(0, 1 - Math.hypot(p.getX(i), p.getY(i), p.getZ(i)) / 130), 1.4);
      cols[i * 3] = f; cols[i * 3 + 1] = 0.85 * f; cols[i * 3 + 2] = 0.55 * f;
    }
    g.setAttribute('color', new T.BufferAttribute(cols, 3));
    beamGeos.push(g);
  }
  const beam = new T.Mesh(G.mergeGeometries(beamGeos), new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }));
  beam.position.set(LX, 50.2, LZ); beam.renderOrder = 5;
  G.scene.add(beam);

  // ---------- bobbing boats and channel buoys (instanced, animated) ----------
  const bparts = [];
  const pb = (sx, sy, sz, x, y, z, col, yaw = 0) => { const g = new T.BoxGeometry(sx, sy, sz); if (yaw) g.rotateY(yaw); g.translate(x, y, z); bparts.push(colorize(g, col)); };
  pb(6, 1.4, 2.6, 0, 0, 0, '#f4f1ea');
  pb(1.84, 1.4, 1.84, 3, 0, 0, '#f4f1ea', Math.PI / 4);
  pb(6.05, 0.35, 2.65, 0, -0.45, 0, '#b8322a');
  pb(2.2, 1.6, 2, -0.8, 1.5, 0, '#e8e4dc');
  pb(2.4, 0.2, 2.2, -0.8, 2.4, 0, '#2a2d35');
  pb(0.1, 0.9, 1.6, 0.31, 1.7, 0, '#22324a');
  { const m = new T.CylinderGeometry(0.07, 0.07, 4, 5); m.translate(0.8, 2.7, 0); bparts.push(colorize(m, '#dddddd')); }
  const uparts = [];
  { const a = new T.CylinderGeometry(0.8, 0.9, 1.6, 10); uparts.push(colorize(a, '#ffffff'));
    const b = new T.CylinderGeometry(0.05, 0.6, 1.6, 8); b.translate(0, 1.6, 0); uparts.push(colorize(b, '#ffffff'));
    const c = new T.BoxGeometry(0.35, 0.35, 0.35); c.translate(0, 2.55, 0); uparts.push(colorize(c, '#fff4d0')); }
  const bobMat = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const BOATS = [[-139, -440, Math.PI / 2], [-139, -453, Math.PI / 2 + 0.1], [-139, -466, Math.PI / 2], [-121, -444, -Math.PI / 2], [-121, -458, -Math.PI / 2 + 0.08], [-121, -471, -Math.PI / 2], [175, -1075, 0.6], [40, -870, 2.4]];
  const BUOYS = []; for (const z of [-560, -660, -760, -860]) { BUOYS.push([110, z, 0]); BUOYS.push([160, z, 1]); }
  const boats = new T.InstancedMesh(G.mergeGeometries(bparts), bobMat, BOATS.length);
  const buoys = new T.InstancedMesh(G.mergeGeometries(uparts), bobMat, BUOYS.length);
  const TINT = ['#ffffff', '#ffd9c9', '#cde3ff', '#d9f5d0'];
  BOATS.forEach((b, i) => boats.setColorAt(i, _c.set(TINT[i % 4])));
  BUOYS.forEach((b, i) => buoys.setColorAt(i, _c.set(b[2] ? '#d8322a' : '#2fa35a')));
  boats.instanceMatrix.setUsage(T.DynamicDrawUsage); buoys.instanceMatrix.setUsage(T.DynamicDrawUsage);
  G.scene.add(boats, buoys);
  body = G.staticGroup();
  for (const [x, z, yaw] of BOATS) G.addPart(body, G.boxShape(7, 2.2, 2.6), x, W + 0.4, z, _q.setFromEuler(_e.set(0, yaw, 0)));
  for (const [x, z] of BUOYS) G.addPart(body, new CN.Cylinder(0.9, 0.9, 2.6, 8), x, W + 0.5, z);
  const _m4 = new T.Matrix4(), _bp = new T.Vector3(), _bs = new T.Vector3(1, 1, 1), _bq = new T.Quaternion(), _be = new T.Euler();
  function bob(t) {
    for (let i = 0; i < BOATS.length; i++) {
      const [x, z, yaw] = BOATS[i], ph = i * 1.7;
      _bp.set(x, W + 0.25 + Math.sin(t * 1.3 + ph) * 0.15, z);
      _bq.setFromEuler(_be.set(Math.sin(t * 1.1 + ph) * 0.06, yaw, Math.sin(t * 0.9 + ph) * 0.04));
      boats.setMatrixAt(i, _m4.compose(_bp, _bq, _bs));
    }
    for (let i = 0; i < BUOYS.length; i++) {
      const [x, z] = BUOYS[i], ph = i * 2.3;
      _bp.set(x, W - 0.2 + Math.sin(t * 1.6 + ph) * 0.2, z);
      _bq.setFromEuler(_be.set(Math.sin(t * 1.2 + ph) * 0.1, 0, Math.sin(t * 1.4 + ph) * 0.1));
      buoys.setMatrixAt(i, _m4.compose(_bp, _bq, _bs));
    }
    boats.instanceMatrix.needsUpdate = true; buoys.instanceMatrix.needsUpdate = true;
  }
  bob(0);
  boats.computeBoundingSphere(); buoys.computeBoundingSphere();

  // ---------- merge everything into a few meshes ----------
  function build(list, mat, far) {
    if (!list.length) return null;
    const g = G.mergeGeometries(list);
    if (!g) { console.warn('harbor: merge failed'); return null; }
    const m = new T.Mesh(g, mat); G.scene.add(m);
    if (far) G.lod(m, far); else G.aimTargets.push(m);
    return m;
  }
  for (const k of ['paint', 'ground', 'metal', 'win', 'cont', 'sign', 'lamp', 'blink']) build(LISTS[k], M[k]);
  for (const list of Object.values(SMALL)) build(list, M.paint, 230);

  // ---------- animation: lighthouse beam, aircraft warning lights, boats ----------
  let blinkOn = null;
  G.onFrame((dt) => {
    const t = G.time;
    beam.rotation.y += dt * 0.55;
    const on = (t % 1.5) < 0.35;
    if (on !== blinkOn) { blinkOn = on; M.blink.color.setHex(on ? 0xff2a1a : 0x3a0c08); }
    const pp = G.player.position, dx = pp.x + 150, dz = pp.z + 800;
    const near = dx * dx + dz * dz < 900 * 900;
    boats.visible = buoys.visible = near;
    if (near) bob(t);
  });

  // ---------- throwable props on the quays ----------
  for (const [x, y, z] of [[-255, 2.65, -505], [-253.6, 2.65, -505.2], [-254.3, 3.9, -505.1], [-40, 2.65, -600], [-150, 2.65, -502], [-470, 2.65, -580]]) G.addProp('crate', x, y, z, { yaw: R(-0.3, 0.3) });
  for (const [x, z] of [[-245, -512], [-244, -513.3], [-520, -760], [-518.8, -761], [-130, -432]]) G.addProp('barrel', x, 2.6, z);

  // ---------- region and landmarks ----------
  G.addRegion({
    key: 'harbor', name: 'Hamnen', center: [-160, -790], radius: 480,
    spawn: [-280, 2.1, -500], yaw: G.yawTo(1, -1),
    spots: [[-300, 2.3, -520], [-230, 2.3, -535], [-160, 2.3, -520], [-90, 2.3, -545], [-395, 2.3, -600], [-400, 2.3, -690],
      [-5, 2.3, -640], [-20, 2.3, -770], [-520, 2.3, -750], [-545, 2.3, -580],
      [-464, 80.9, -537], [20, 55.2, -606], [241.8, 48.3, -1103], [-266, 18.6, -860]]
  });
  for (const lm of [
    { name: 'Hamnen', sub: 'Kranar, containrar och fartyg', x: -250, z: -540, r: 90 },
    { name: 'Hamnbron', sub: 'Bågbron till hamnen', x: -280, z: -420, r: 35 },
    { name: 'Containerterminalen', sub: 'Svinga mellan travarna', x: -190, z: -640, r: 70 },
    { name: 'Portalkranarna', sub: '80 meter höga ankarpunkter', x: 22, z: -610, r: 55 },
    { name: 'Lastfartyget Polstjärnan', sub: 'Landa på däckslasten', x: 64, z: -620, r: 50 },
    { name: 'Hamnkontoret', sub: 'Utsikt över hela hamnen', x: OX, z: OZ, r: 40 },
    { name: 'Oljehamnen', sub: 'Cisterner och gångbroar', x: -525, z: -830, r: 60 },
    { name: 'Torrdockan', sub: 'Ett fartyg under byggnad', x: DX, z: -820, r: 60 },
    { name: 'Vågbrytaren', sub: 'Ut mot fyren', x: 126, z: -942, r: 35 },
    { name: 'Fyren', sub: 'Klättra upp till ljuset', x: LX, z: LZ, r: 45 }
  ]) G.addLandmark(lm);
}
