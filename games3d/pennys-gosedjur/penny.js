// Penny: skanningen av henne med ett mjukt "skelett" byggt i koden.
// Skanningen har inga ben eller leder, så varje punkt i modellen får vikter för arm, ben, huvud och överkropp,
// och flyttas sedan runt axlar, höfter och nacke. Det räcker för att gå, bära, krama, kasta och dansa.
window.PennyRig = (() => {
  const sm = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;

  function load(url, height, done, progress) {
    new THREE.GLTFLoader().load(url, gltf => {
      let mesh; gltf.scene.traverse(o => { if (o.isMesh) mesh = o; });
      const g = mesh.geometry, pos = g.attributes.position, n = pos.count;
      let ymax = 0; for (let i = 0; i < n; i++) ymax = Math.max(ymax, pos.getY(i));
      const S = height / ymax, base = new Float32Array(n * 3);
      // vrid så att hon tittar mot +z (i skanningen tittar hon mot -x)
      for (let i = 0; i < n; i++) { base[i * 3] = pos.getZ(i) * S; base[i * 3 + 1] = pos.getY(i) * S; base[i * 3 + 2] = -pos.getX(i) * S; }
      // kroppens mitt i sidled och djupled, mätt på bålen
      const xs = [], zs = []; for (let i = 0; i < n; i++) { const u = base[i * 3 + 1] / height; if (u > .5 && u < .72) { xs.push(base[i * 3]); zs.push(base[i * 3 + 2]); } }
      xs.sort((a, b) => a - b); zs.sort((a, b) => a - b);
      const cx = (xs[Math.floor(xs.length * .08)] + xs[Math.floor(xs.length * .92)]) / 2, cz = zs[zs.length >> 1];
      for (let i = 0; i < n; i++) { base[i * 3] -= cx; base[i * 3 + 2] -= cz; }
      const side = new Int8Array(n), wA = new Float32Array(n), wL = new Float32Array(n), wHd = new Float32Array(n), wUp = new Float32Array(n), wSd = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = base[i * 3], u = base[i * 3 + 1] / height, d = Math.abs(x) / height;
        side[i] = x < 0 ? -1 : 1;
                // armarna ligger tätt intill den stora tröjan i skanningen och går inte att skilja ut; de följer överkroppen
        wA[i] = 0;
        wL[i] = (1 - sm(u, .4, .47)) * (1 - wA[i]);
        wSd[i] = sm(d, 0, .022);
        wHd[i] = sm(u, .8, .855);
        wUp[i] = sm(u, .43, .56);
      }
      g.attributes.position.setUsage(THREE.DynamicDrawUsage);
      mesh.material = new THREE.MeshBasicMaterial({map: mesh.material.map, side: THREE.DoubleSide, color: new THREE.Color(1.55, 1.45, 1.4), toneMapped: false});
      mesh.frustumCulled = false; mesh.scale.set(1, 1, 1); mesh.position.set(0, 0, 0); mesh.rotation.set(0, 0, 0);
      const bob = new THREE.Group(); bob.add(mesh);
      const root = new THREE.Group(); root.add(bob);
      const P = g.attributes.position.array;
      const H = height, shY = .785 * H, shX = .112 * H, hipY = .44 * H, hipX = .045 * H, nkY = .825 * H;
      const v = new THREE.Vector3(), e = new THREE.Euler(), q = new THREE.Quaternion();
      // förberäknade rotationer per lem
      const rot = (ax, ay, az, order = 'XYZ') => { e.set(ax, ay, az, order); return new THREE.Matrix4().makeRotationFromEuler(e); };
      const pose0 = () => ({armL: {f: 0, s: .05, t: 0}, armR: {f: 0, s: .05, t: 0}, legL: {f: 0, s: 0}, legR: {f: 0, s: 0}, twist: 0, sway: 0, lean: 0, side: 0, head: {nod: 0, tilt: 0, turn: 0}, bounce: 0, squash: 0, spin: 0, knee: 0, shift: 0});
      const cur = pose0();
      const cl = (v, a, b) => Math.max(a, Math.min(b, v));
      function apply(p) {
        // armarna kan bara svänga lite, annars sträcks tröjan ut
        const aL = {f: cl(p.armL.f, -.55, .7), s: cl(p.armL.s, 0, .55), t: cl(p.armL.t, -.4, .4)}, aR = {f: cl(p.armR.f, -.55, .7), s: cl(p.armR.s, 0, .55), t: cl(p.armR.t, -.4, .4)};
        p = Object.assign({}, p, {armL: aL, armR: aR});
        const mAL = rot(-p.armL.f, p.armL.t, -p.armL.s, 'XZY'), mAR = rot(-p.armR.f, -p.armR.t, p.armR.s, 'XZY');
        const mLL = rot(-cl(p.legL.f, -.5, .55), 0, -cl(p.legL.s, 0, .12)), mLR = rot(-cl(p.legR.f, -.5, .55), 0, cl(p.legR.s, 0, .12));
        const mHd = rot(p.head.nod, p.head.turn, p.head.tilt, 'YXZ'), mUp = rot(p.lean, p.twist, p.side, 'YXZ');
        const tmp = new THREE.Vector3();
        for (let i = 0; i < n; i++) {
          let x = base[i * 3], y = base[i * 3 + 1], z = base[i * 3 + 2]; const s = side[i];
          // ben runt höften
          if (wL[i] > 0) { const k = wL[i] * wSd[i] + wL[i] * (1 - wSd[i]) * .5; tmp.set(x - s * hipX, y - hipY, z).applyMatrix4(s < 0 ? mLL : mLR); x = lerp(x, tmp.x + s * hipX, k); y = lerp(y, tmp.y + hipY, k); z = lerp(z, tmp.z, k);
            if (p.knee) { const kk = wL[i] * (1 - y / hipY); z += p.knee * kk * .12 * H * Math.max(0, 1 - y / (hipY * .55)); y -= p.knee * .04 * H * (1 - y / hipY); } }
          // armar runt axeln
          if (false) { tmp.set(x - s * shX, y - shY, z).applyMatrix4(s < 0 ? mAL : mAR); x = lerp(x, tmp.x + s * shX, wA[i]); y = lerp(y, tmp.y + shY, wA[i]); z = lerp(z, tmp.z, wA[i]); }
          // huvudet runt nacken
          if (wHd[i] > 0) { tmp.set(x, y - nkY, z).applyMatrix4(mHd); x = lerp(x, tmp.x, wHd[i]); y = lerp(y, tmp.y + nkY, wHd[i]); z = lerp(z, tmp.z, wHd[i]); }
          // överkroppen vrids och lutar runt höften
          if (wUp[i] > 0) { tmp.set(x, y - hipY, z).applyMatrix4(mUp); x = lerp(x, tmp.x, wUp[i]) + p.sway * wUp[i] * H * .06; y = lerp(y, tmp.y + hipY, wUp[i]); z = lerp(z, tmp.z, wUp[i]); }
          P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
        }
        g.attributes.position.needsUpdate = true;
        const sq = 1 + p.squash; bob.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
        bob.position.y = p.bounce * H; bob.position.x = p.shift * H; bob.rotation.y = p.spin;
      }
      // mjuk övergång mellan poser, så att danser och rörelser glider i varandra
      const blendInto = (t, k) => {
        const mix = (a, b) => { for (const key in b) { if (typeof b[key] === 'object') mix(a[key], b[key]); else a[key] = lerp(a[key], b[key], k); } };
        mix(cur, t);
      };
      const rig = {root, mesh, height: H, R: .17, pose0, cur, set(p, k = 1) { blendInto(p, k); apply(cur); }};
      apply(cur);
      done(rig);
    }, progress);
  }

  // ---------- Danser till startmenyn ----------
  // Varje dans ger en pose för tiden t (sekunder) och takten b (slag per sekund).
  const w = Math.sin, abs = Math.abs;
  const DANCES = [
    {name: 'Snurrdansen', bpm: 112, f(t, b, P) { const ph = t * b * Math.PI; P.spin = t * 2.4; P.bounce = abs(w(ph)) * .025; P.knee = .15 + abs(w(ph)) * .15; P.side = w(ph * .5) * .1; P.head.tilt = w(ph * .5) * .25; P.armL.s = P.armR.s = .5; P.armL.f = P.armR.f = .2 + w(ph) * .2; }},
    {name: 'Roboten', bpm: 104, f(t, b, P) { const k = Math.floor(t * b) % 4; P.twist = [0, .45, 0, -.45][k]; P.head.turn = [0, -.7, 0, .7][k]; P.head.nod = [0, 0, .2, 0][k]; P.armL.f = [.7, -.5, .7, .2][k]; P.armR.f = [-.5, .7, .2, .7][k]; P.knee = [.1, .3, .1, .3][k]; P.bounce = k % 2 ? -.015 : 0; P.side = [0, .06, 0, -.06][k]; }},
    {name: 'Diskodansen', bpm: 118, f(t, b, P) { const beat = t * b, ph = beat * Math.PI, up = Math.floor(beat) % 2 === 0; P.side = up ? .2 : -.12; P.sway = w(ph) * .8; P.head.tilt = up ? -.25 : .15; P.head.nod = -.1; P.armR.s = up ? .55 : .1; P.armR.f = up ? .7 : .1; P.legL.s = up ? .25 : .05; P.bounce = abs(w(ph)) * .015; P.knee = up ? 0 : .25; P.spin = Math.floor(beat / 8) % 2 ? .7 : -.4; }},
    {name: 'Hoppdansen', bpm: 126, f(t, b, P) { const ph = t * b * Math.PI, k = abs(w(ph)); P.bounce = k * .06; P.squash = k < .25 ? -.05 : k * .02; P.knee = k < .25 ? .45 : 0; P.legL.s = P.legR.s = k * .3; P.armL.s = P.armR.s = k * .55; P.head.nod = -k * .15; P.spin = Math.floor(t * b / 4) * Math.PI / 2; }},
    {name: 'Vågen', bpm: 96, f(t, b, P) { const ph = t * b * Math.PI; P.sway = w(ph * .5) * 1.2; P.side = w(ph * .5 + .8) * .2; P.lean = w(ph * .5 + 1.6) * .12; P.head.tilt = w(ph * .5 + 2.4) * .3; P.knee = .15 + abs(w(ph)) * .15; P.bounce = -abs(w(ph)) * .015; P.armL.s = .3 + w(ph * .5) * .25; P.armR.s = .3 - w(ph * .5) * .25; P.twist = w(ph * .25) * .3; }},
    {name: 'Kycklingdansen', bpm: 132, f(t, b, P) { const ph = t * b * Math.PI, fl = abs(w(ph * 2)); P.armL.s = P.armR.s = .1 + fl * .45; P.armL.f = P.armR.f = -.4; P.head.nod = w(ph) * .35; P.head.turn = w(ph * .5) * .3; P.lean = .22 + w(ph) * .1; P.knee = .4 + abs(w(ph)) * .2; P.bounce = -.03 + abs(w(ph)) * .03; P.spin = w(t * .5) * .9; }},
    {name: 'Twisten', bpm: 120, f(t, b, P) { const ph = t * b * Math.PI; P.twist = w(ph) * .75; P.spin = -w(ph) * .4; P.armL.f = .4 + w(ph) * .3; P.armR.f = .4 - w(ph) * .3; P.knee = .4 + w(ph * 2) * .15; P.bounce = -.03 + w(ph * 2) * .012; P.head.turn = -w(ph) * .35; P.lean = .08; }},
    {name: 'Stampdansen', bpm: 108, f(t, b, P) { const ph = t * b * Math.PI, c = abs(w(ph)), l = Math.floor(t * b) % 2; P.legL.f = l ? .55 * c : 0; P.legR.f = l ? 0 : .55 * c; P.knee = .1; P.bounce = c * .02; P.head.nod = (1 - c) * .2; P.side = (l ? -1 : 1) * c * .08; P.armL.f = l ? -.4 : .5; P.armR.f = l ? .5 : -.4; P.lean = -.04; }},
    {name: 'Glidsteget', bpm: 100, slide: true, f(t, b, P) { const ph = t * b * Math.PI; P.legL.f = w(ph) * .35; P.legR.f = -w(ph) * .35; P.knee = abs(w(ph)) * .2; P.armL.f = -w(ph) * .5; P.armR.f = w(ph) * .5; P.lean = -.06; P.head.nod = .1; P.bounce = abs(w(ph)) * .01; P.side = w(ph) * .05; }},
    {name: 'Sidosteget', bpm: 116, f(t, b, P) { const ph = t * b * Math.PI * .5; P.shift = w(ph) * .12; P.side = -w(ph) * .1; P.legL.s = abs(w(ph * 2)) * .2; P.legR.s = abs(w(ph * 2)) * .2; P.knee = .2; P.bounce = abs(w(ph * 2)) * .02; P.armL.s = P.armR.s = abs(w(ph * 2)) * .5; P.head.tilt = w(ph) * .2; P.twist = w(ph) * .2; }},
    {name: 'Pingvinen', bpm: 112, f(t, b, P) { const ph = t * b * Math.PI, s = w(ph); P.side = s * .12; P.sway = s * .35; P.legL.f = Math.max(0, s) * .25; P.legR.f = Math.max(0, -s) * .25; P.knee = .06; P.lean = -.05; P.head.tilt = -s * .3; P.bounce = abs(s) * .014; P.squash = -.02; P.spin = Math.floor(t * b / 8) % 2 ? .9 : -.9; }},
    {name: 'Tornadon', bpm: 132, f(t, b, P) { const ph = t * b * Math.PI; P.spin = t * 7.5; P.lean = .1 + w(ph) * .06; P.sway = w(t * 3) * .4; P.bounce = abs(w(ph * 2)) * .035; P.head.nod = -.2; P.head.tilt = w(t * 4) * .25; P.knee = .25 + abs(w(ph)) * .1; }},
    {name: 'Gummidansen', bpm: 120, f(t, b, P) { const ph = t * b * Math.PI, k = w(ph); P.squash = k * .07; P.bounce = Math.max(0, k) * .05; P.knee = Math.max(0, -k) * .5; P.head.nod = -k * .22; P.side = w(ph * .5) * .1; P.sway = w(ph * .5) * .5; P.head.tilt = w(ph * .5) * .3; }},
    {name: 'Rockdansen', bpm: 140, f(t, b, P) { const ph = t * b * Math.PI, k = abs(w(ph)); P.head.nod = k * .55 - .1; P.knee = .3 + k * .15; P.lean = .14; P.legL.s = P.legR.s = .12; P.bounce = -.03 + k * .02; P.twist = w(ph * .25) * .35; P.side = w(ph * .25) * .06; }},
    {name: 'Kängurun', bpm: 100, f(t, b, P) { const ph = t * b * Math.PI, k = abs(w(ph)); P.bounce = k * .13; P.squash = k < .2 ? -.08 : .03; P.knee = k < .3 ? .55 : .08; P.legL.f = P.legR.f = k * .4; P.lean = -k * .1; P.head.nod = -.2 * k; P.spin = Math.floor(t * b / 2) * .8; }},
    {name: 'Ormdansen', bpm: 92, f(t, b, P) { const ph = t * b * Math.PI * .5; P.sway = w(ph) * 1.4; P.side = w(ph + 1.2) * .22; P.lean = w(ph + 2.4) * .15; P.twist = w(ph + 3.6) * .35; P.head.tilt = w(ph + 4.8) * .4; P.head.turn = w(ph * .5) * .3; P.knee = .2 + abs(w(ph)) * .1; }},
    {name: 'Månpromenaden', bpm: 104, slide: true, f(t, b, P) { const ph = t * b * Math.PI; P.legL.f = -Math.max(0, w(ph)) * .35; P.legR.f = -Math.max(0, -w(ph)) * .35; P.knee = abs(w(ph)) * .28; P.lean = -.12; P.head.nod = .12; P.head.turn = w(ph * .25) * .4; P.bounce = abs(w(ph)) * .008; P.side = w(ph) * .04; }},
    {name: 'Zombiedansen', bpm: 84, f(t, b, P) { const ph = t * b * Math.PI, l = Math.floor(t * b) % 2; P.lean = .25; P.head.nod = .35 + w(ph) * .1; P.head.tilt = w(ph * .5) * .35; P.legL.f = l ? .4 : 0; P.legR.f = l ? 0 : .4; P.side = w(ph * .5) * .1; P.twist = w(ph * .5) * .2; P.knee = .05; P.bounce = abs(w(ph)) * .01; }},
    {name: 'Ballerinan', bpm: 90, f(t, b, P) { const ph = t * b * Math.PI; P.spin = t * 1.8; P.squash = .04; P.legL.f = .3 + .25 * abs(w(ph * .5)); P.knee = 0; P.lean = -.05; P.head.nod = -.15; P.head.tilt = .2 + w(ph * .5) * .1; P.bounce = .02 + abs(w(ph)) * .015; P.sway = w(ph * .5) * .3; }},
    {name: 'Sambadansen', bpm: 150, f(t, b, P) { const ph = t * b * Math.PI; P.shift = w(ph) * .1; P.side = w(ph) * .12; P.twist = w(ph * 2) * .3; P.bounce = abs(w(ph * 2)) * .02; P.knee = .25 + abs(w(ph)) * .1; P.legL.f = Math.max(0, w(ph)) * .3; P.legR.f = Math.max(0, -w(ph)) * .3; P.head.turn = w(ph) * .3; P.sway = w(ph) * .4; }},
    {name: 'Frysdansen', bpm: 120, f(t, b, P) { const beat = t * b, ph = beat * Math.PI, frozen = Math.floor(beat / 4) % 2, k = Math.floor(beat / 8) % 4;
      if (!frozen) { const a = abs(w(ph)); P.bounce = a * .06; P.knee = a < .3 ? .45 : .05; P.sway = w(ph) * .6; P.head.nod = -a * .2; P.spin = beat * .4; return; }
      P.spin = Math.floor(beat / 8) * .4; P.lean = [.2, -.1, .05, .15][k]; P.side = [.15, -.18, 0, .1][k]; P.head.tilt = [.4, -.4, .2, -.3][k]; P.head.nod = [-.2, .2, -.3, .3][k]; P.legL.f = [.5, 0, .3, 0][k]; P.legR.f = [0, .5, 0, .2][k]; P.knee = [.1, .2, .5, .3][k]; P.twist = [.4, -.4, .2, -.2][k]; }},
    {name: 'Galoppen', bpm: 138, f(t, b, P) { const ph = t * b * Math.PI; P.bounce = abs(w(ph)) * .05; P.legL.f = Math.max(0, w(ph)) * .45; P.legR.f = Math.max(0, w(ph + .8)) * .45; P.lean = .1; P.head.nod = w(ph) * .2; P.side = w(ph * .5) * .12; P.knee = .2; P.spin = Math.floor(t * b / 8) * Math.PI / 2 + w(ph * .5) * .3; }},
  ];
  function walk(P, walkT, speed) { const s = w(walkT), k = Math.min(1, speed); P.legL.f = s * .5 * k; P.legR.f = -s * .5 * k; P.armL.f = -s * .4 * k; P.armR.f = s * .4 * k; P.armL.s = .1; P.armR.s = .1; P.bounce = abs(w(walkT)) * .012 * k; P.twist = s * .08 * k; P.knee = abs(s) * .12 * k; P.lean = .05 * k; }
  return {load, DANCES, walk};
})();
