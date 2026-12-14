// Hängvind – checkpoint-animation i 3D (syns i VR): chockvågor, ljuspelare, gnistfontän, skylt som poppar upp och en färgblixt.
import * as THREE from 'three';

const V3 = THREE.Vector3;
const CYAN = new THREE.Color(0x40f0e0), ORANGE = new THREE.Color(0xffa040), WHITE = new THREE.Color(0xffffff), GOLD = new THREE.Color(0xffe070);
const easeOutBack = x => 1 + 2.7 * Math.pow(x - 1, 3) + 1.7 * Math.pow(x - 1, 2);
const easeOut = x => 1 - Math.pow(1 - x, 3);
const clamp01 = x => Math.max(0, Math.min(1, x));

function dotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function bannerTexture(num, total, zone, final) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 400;
  const g = c.getContext('2d');
  // glödande bakgrundsplatta
  g.fillStyle = 'rgba(10,16,32,0.72)'; g.beginPath(); g.roundRect(40, 40, 944, 320, 60); g.fill();
  g.lineWidth = 10; g.strokeStyle = '#40f0e0'; g.shadowColor = '#40f0e0'; g.shadowBlur = 40; g.stroke(); g.shadowBlur = 0;
  // stor rubrik med gradient och glöd
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const title = final ? 'TOPPEN!' : 'CHECKPOINT!';
  let fs = 150; g.font = `900 ${fs}px system-ui, sans-serif`;
  while (g.measureText(title).width > 840 && fs > 60) { fs -= 4; g.font = `900 ${fs}px system-ui, sans-serif`; }
  const gr = g.createLinearGradient(0, 70, 0, 230); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.5, '#9ffcf2'); gr.addColorStop(1, '#40f0e0');
  g.shadowColor = '#40f0e0'; g.shadowBlur = 50; g.fillStyle = gr;
  g.fillText(title, 512, 165);
  g.shadowBlur = 0;
  // underrad
  const sub = final ? zone : `${num} / ${total}  ·  ${zone}`;
  let fs2 = 62; g.font = `800 ${fs2}px system-ui, sans-serif`;
  while (g.measureText(sub).width > 860 && fs2 > 30) { fs2 -= 2; g.font = `800 ${fs2}px system-ui, sans-serif`; }
  g.fillStyle = '#ffd08a'; g.fillText(sub, 512, 295);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export class CheckpointFX {
  constructor(scene) {
    this.scene = scene; this.active = []; this.dot = dotTexture();
    this.ringGeo = new THREE.RingGeometry(0.92, 1, 96);
    this.beamGeo = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, 0.5, 0);
    // färgblixt runt huvudet (inifrån-sfär)
    this.flash = new THREE.Mesh(new THREE.SphereGeometry(0.35, 24, 16), new THREE.MeshBasicMaterial({
      color: CYAN, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.flash.renderOrder = 999; this.flash.visible = false; this.flashT = 1;
    this.flashPeak = 0.3;
  }

  // pos = checkpointens mitt (plattformens ovansida), head = huvudets världsposition, fwd = blickriktning
  play(pos, head, fwd, num, total, zone, final = false) {
    const fx = { t: 0, life: 3.2, parts: [] };
    const add = (o, upd) => { this.scene.add(o); fx.parts.push({ o, upd }); };

    // 1) Chockvågor längs marken
    for (let k = 0; k < 4; k++) {
      const mat = new THREE.MeshBasicMaterial({ color: k % 2 ? ORANGE : CYAN, transparent: true, opacity: 0, side: THREE.DoubleSide,
        depthWrite: false, blending: THREE.NormalBlending, fog: false, toneMapped: false });
      const m = new THREE.Mesh(this.ringGeo, mat);
      m.rotation.x = -Math.PI / 2; m.position.copy(pos).y += 0.08 + k * 0.02;
      const delay = k * 0.14;
      add(m, t => {
        const u = clamp01((t - delay) / 1.3);
        m.visible = u > 0 && u < 1;
        const s = 0.8 + easeOut(u) * (16 + k * 4);
        m.scale.set(s, s, s);
        mat.opacity = (1 - u) * 0.95;
      });
    }
    // 2) Sex ljuspelare som skjuter upp i en ring RUNT spelaren (aldrig på en, så att bilden inte blir vit)
    const ringR = 4.2, a0 = Math.atan2(fwd.z, fwd.x);
    for (let k = 0; k < 6; k++) {
      const a = a0 + Math.PI / 6 + k * Math.PI / 3, delay = k * 0.06;
      const px = head.x + Math.cos(a) * ringR, pz = head.z + Math.sin(a) * ringR;
      const glowMat = new THREE.MeshBasicMaterial({ color: k % 2 ? ORANGE : (final ? GOLD : CYAN), transparent: true, opacity: 0, side: THREE.DoubleSide,
        depthWrite: false, blending: THREE.NormalBlending, fog: false, toneMapped: false });
      const glow = new THREE.Mesh(this.beamGeo, glowMat); glow.position.set(px, pos.y, pz);
      add(glow, t => {
        const u = t - delay, up = easeOut(clamp01(u / 0.3)), fade = 1 - clamp01((u - 0.6) / 1.4);
        glow.visible = u > 0;
        const w = 0.28 + 0.08 * Math.sin(u * 25) * fade;
        glow.scale.set(w, 0.1 + up * 90, w); glowMat.opacity = 0.6 * fade;
      });
      const coreMat = glowMat.clone(); coreMat.color = new THREE.Color(k % 2 ? 0xffe0b0 : 0xc8fff8);
      const core = new THREE.Mesh(this.beamGeo, coreMat); core.position.set(px, pos.y, pz);
      add(core, t => {
        const u = t - delay, up = easeOut(clamp01(u / 0.25)), fade = 1 - clamp01((u - 0.4) / 1.1);
        core.visible = u > 0; core.scale.set(0.08, 0.1 + up * 90, 0.08); coreMat.opacity = fade;
      });
    }

    // 3) Gnistfontän som virvlar uppåt runt spelaren
    const N = 220, geo = new THREE.BufferGeometry(), P = new Float32Array(N * 3), C = new Float32Array(N * 3), vel = [], ang = [];
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2, r = 1.3 + Math.random() * 1.5;
      P[i * 3] = pos.x + Math.cos(a) * r; P[i * 3 + 1] = pos.y + Math.random() * 0.4; P[i * 3 + 2] = pos.z + Math.sin(a) * r;
      ang.push([a, r, 1.5 + Math.random() * 2.5]);
      vel.push(3 + Math.random() * 9);
      const col = [CYAN, ORANGE, WHITE, final ? GOLD : CYAN][i % 4];
      C[i * 3] = col.r; C[i * 3 + 1] = col.g; C[i * 3 + 2] = col.b;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
    const pmat = new THREE.PointsMaterial({ size: 0.22, map: this.dot, vertexColors: true, transparent: true, depthWrite: false,
      blending: THREE.NormalBlending, fog: false, toneMapped: false, sizeAttenuation: true });
    const pts = new THREE.Points(geo, pmat); pts.frustumCulled = false;
    add(pts, (t, dt) => {
      for (let i = 0; i < N; i++) {
        const [a0, r0, spin] = ang[i], a = a0 + t * spin, r = r0 + t * 1.4;
        P[i * 3] = pos.x + Math.cos(a) * r; P[i * 3 + 2] = pos.z + Math.sin(a) * r;
        P[i * 3 + 1] += vel[i] * dt; vel[i] *= Math.exp(-0.9 * dt);
      }
      geo.attributes.position.needsUpdate = true;
      pmat.opacity = 1 - clamp01((t - 1.2) / 1.6);
      pmat.size = 0.22 + Math.sin(t * 30) * 0.04;
    });

    // 4) Skylt som poppar upp framför dig, står kvar och flyger sedan uppåt
    const btex = bannerTexture(num, total, zone, final);
    const bmat = new THREE.MeshBasicMaterial({ map: btex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false });
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.586), bmat); banner.renderOrder = 998;
    const f = new V3(fwd.x, 0, fwd.z); if (f.lengthSq() < 1e-4) f.set(0, 0, -1); f.normalize();
    const base = head.clone().addScaledVector(f, 2.0); base.y = head.y + 0.15;
    const look = head.clone(); look.y = base.y;
    add(banner, t => {
      const pop = easeOutBack(clamp01(t / 0.45)), out = clamp01((t - 1.9) / 0.8);
      const s = Math.max(0.001, pop * (1 + 0.04 * Math.sin(t * 9)) * (1 + out * 0.3));
      banner.scale.set(s, s, s);
      banner.position.copy(base); banner.position.y += out * out * 1.6;
      banner.lookAt(look);
      bmat.opacity = clamp01(t / 0.15) * (1 - out);
    });

    // 5) Färgblixt
    this.flash.material.color.copy(final ? GOLD : CYAN); this.flashT = 0;
    if (!this.flash.parent) this.scene.add(this.flash);

    fx.dispose = () => {
      for (const p of fx.parts) { this.scene.remove(p.o); if (p.o.material) p.o.material.dispose(); if (p.o.geometry && p.o.geometry !== this.ringGeo && p.o.geometry !== this.beamGeo) p.o.geometry.dispose(); }
      btex.dispose();
    };
    this.active.push(fx);
  }

  update(dt, head) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const fx = this.active[i]; fx.t += dt;
      for (const p of fx.parts) p.upd(fx.t, dt);
      if (fx.t > fx.life) { fx.dispose(); this.active.splice(i, 1); }
    }
    if (this.flashT < 1) {
      this.flashT += dt / 0.45;
      this.flash.visible = this.flashT < 1;
      this.flash.position.copy(head);
      this.flash.material.opacity = this.flashPeak * Math.pow(1 - clamp01(this.flashT), 2);
    }
  }
}
