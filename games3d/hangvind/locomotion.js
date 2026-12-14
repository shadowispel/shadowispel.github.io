// Hängvind – arm-locomotion och sfärkollision mot OBB-lådor.
import * as THREE from 'three';

const V3 = THREE.Vector3;
const ONE = new V3(1, 1, 1);
const _l = new V3(), _c = new V3(), _p = new V3(), _d = new V3(), _n = new V3(), _n2 = new V3();
const _f = new V3(), _s = new V3(), _corr = new V3(), _head = new V3(), _fv = new V3(), _m = new THREE.Matrix4();

export const HAND_R = 0.055;
const HEAD_R = 0.16, FEET_R = 0.28;
const AIR_ACCEL = 16, AIR_MAX = 6.5, AIR_TURN = 2.5;
const G = 9.3, AIR_DRAG = 0.12, MAX_SPEED = 13, THROW = 1.15, SLIDE = 0.9, RELEASE_PULL = 0.02;

export class Collider {
  constructor(center, half, quat = new THREE.Quaternion(), opts = {}) {
    this.center = center.clone(); this.half = half.clone(); this.quat = quat.clone();
    this.inv = this.quat.clone().invert(); this.radius = this.half.length();
    this.grip = !!opts.grip; this.sound = opts.sound || 'wood';
    this.moving = false; this.stamp = 0;
    this.matrix = new THREE.Matrix4().compose(this.center, this.quat, ONE);
    this.delta = new THREE.Matrix4();
  }
  setPose(center, quat) {
    _m.copy(this.matrix).invert();
    this.center.copy(center); this.quat.copy(quat); this.inv.copy(quat).invert();
    this.matrix.compose(this.center, this.quat, ONE);
    this.delta.multiplyMatrices(this.matrix, _m);
  }
  // Avstånd från p till lådans yta (negativt inuti). Skriver utåtriktad normal till outN.
  distance(p, outN) {
    _l.copy(p).sub(this.center).applyQuaternion(this.inv);
    const h = this.half;
    const qx = Math.abs(_l.x) - h.x, qy = Math.abs(_l.y) - h.y, qz = Math.abs(_l.z) - h.z;
    if (qx <= 0 && qy <= 0 && qz <= 0) {
      outN.set(0, 0, 0);
      if (qx >= qy && qx >= qz) outN.x = Math.sign(_l.x) || 1;
      else if (qy >= qz) outN.y = Math.sign(_l.y) || 1;
      else outN.z = Math.sign(_l.z) || 1;
      outN.applyQuaternion(this.quat);
      return Math.max(qx, qy, qz);
    }
    _c.set(Math.max(-h.x, Math.min(h.x, _l.x)), Math.max(-h.y, Math.min(h.y, _l.y)), Math.max(-h.z, Math.min(h.z, _l.z)));
    outN.subVectors(_l, _c);
    const d = outN.length();
    outN.divideScalar(d || 1).applyQuaternion(this.quat);
    return d;
  }
  // Hur många axlar punkten ligger nära kanten på (>=2 = kant/hörn, tunna föremål räknas alltid).
  edgeCount(p, margin) {
    _l.copy(p).sub(this.center).applyQuaternion(this.inv);
    let c = 0;
    if (Math.abs(_l.x) > this.half.x - margin) c++;
    if (Math.abs(_l.y) > this.half.y - margin) c++;
    if (Math.abs(_l.z) > this.half.z - margin) c++;
    return c;
  }
}

// Enkel spatial hash i höjdled.
export class World {
  constructor(cell = 6) { this.cell = cell; this.buckets = new Map(); this.always = []; this.stamp = 0; }
  add(c, extra = 0) {
    const k0 = Math.floor((c.center.y - c.radius - extra) / this.cell);
    const k1 = Math.floor((c.center.y + c.radius + extra) / this.cell);
    if (k1 - k0 > 40) { this.always.push(c); return; }
    for (let k = k0; k <= k1; k++) {
      let b = this.buckets.get(k);
      if (!b) this.buckets.set(k, b = []);
      b.push(c);
    }
  }
  gather(p, range, out) {
    out.length = 0;
    const s = ++this.stamp;
    for (const c of this.always) out.push(c);
    const k0 = Math.floor((p.y - range) / this.cell), k1 = Math.floor((p.y + range) / this.cell);
    for (let k = k0; k <= k1; k++) {
      const b = this.buckets.get(k);
      if (!b) continue;
      for (const c of b) {
        if (c.stamp === s) continue;
        c.stamp = s;
        const dx = c.center.x - p.x, dz = c.center.z - p.z, rr = c.radius + range;
        if (dx * dx + dz * dz < rr * rr) out.push(c);
      }
    }
    return out;
  }
}

function makeHand() {
  return { pos: new V3(), target: new V3(), anchor: new V3(), normal: new V3(0, 1, 0), col: null,
    contact: false, gripping: false, pull: 0, prevGrip: false, init: false };
}

export class Locomotion {
  constructor(rig, world) {
    this.rig = rig; this.world = world;
    this.vel = new V3(); this.hands = [makeHand(), makeHand()];
    this.cands = []; this.hist = []; this.events = [];
    this.grounded = false; this.groundCol = null; this.speed = 0;
    // VR: ingen kropp med ben. Kroppen sitter fast under huvudet och marken hamnar alltid så här långt under ögonen,
    // helt oberoende av ditt riktiga golv (som i gorilla-klätterspel). 0 = skrivbordsläget, där fötterna står på riggens golv.
    this.headBody = 0;
  }

  resolveSphere(p, r, outN) {
    let hit = null, best = -1;
    for (let it = 0; it < 3; it++) {
      let any = false;
      for (const c of this.cands) {
        const rr = c.radius + r;
        if (c.center.distanceToSquared(p) > rr * rr) continue;
        const d = c.distance(p, _n);
        if (d < r) {
          const pen = r - d;
          p.addScaledVector(_n, pen); any = true;
          if (pen > best) { best = pen; hit = c; outN.copy(_n); }
        }
      }
      if (!any) break;
    }
    return hit;
  }

  nearest(p, maxD, outN) {
    let best = maxD, hit = null;
    for (const c of this.cands) {
      const rr = c.radius + maxD;
      if (c.center.distanceToSquared(p) > rr * rr) continue;
      const d = c.distance(p, _n);
      if (d < best) { best = d; hit = c; outN.copy(_n); }
    }
    return hit;
  }

  canGrip(h) { return h.col && (h.col.grip || h.col.edgeCount(h.anchor, 0.12) >= 2); }

  release(h) { h.contact = false; h.gripping = false; h.col = null; h.pull = 0; }

  // inp: { head: V3 (värld), hands: [{pos: V3 värld, grip, active}], move: V3, jump, fly }
  update(dt, inp) {
    dt = Math.min(dt, 1 / 30);
    const rig = this.rig.position;
    this.events.length = 0;
    _s.copy(rig);
    this.world.gather(inp.head, 3 + this.vel.length() * dt, this.cands);

    // Följ med rörliga ytor.
    for (const h of this.hands) if (h.contact && h.col && h.col.moving) h.anchor.applyMatrix4(h.col.delta);
    if (this.grounded && this.groundCol && this.groundCol.moving) {
      _p.set(inp.head.x, rig.y, inp.head.z);
      _d.copy(_p).applyMatrix4(this.groundCol.delta).sub(_p);
      rig.add(_d);
    }

    const contactBefore = this.hands[0].contact || this.hands[1].contact;
    if (!contactBefore) {
      if (inp.fly) this.vel.copy(inp.move);
      else {
        this.vel.y -= G * dt;
        if (this.grounded) {
          const k = 1 - Math.exp(-10 * dt);
          this.vel.x += (inp.move.x - this.vel.x) * k;
          this.vel.z += (inp.move.z - this.vel.z) * k;
          if (inp.jump) this.vel.y = inp.jumpSpeed || 4.2;
        } else {
          this.vel.multiplyScalar(Math.exp(-AIR_DRAG * dt));
          // Luftstyrning: accelerera mot önskad riktning (upp till AIR_MAX längs den), utan att bromsa högre fart.
          const mx = inp.move.x, mz = inp.move.z, ml = Math.hypot(mx, mz);
          if (ml > 0.01) {
            const wx = mx / ml, wz = mz / ml, along = this.vel.x * wx + this.vel.z * wz;
            const add = Math.min(AIR_ACCEL * dt, Math.max(0, AIR_MAX - along));
            this.vel.x += wx * add; this.vel.z += wz * add;
            // Styr om sidledsfart mot den nya riktningen (skarpare svängar i luften)
            const sx = this.vel.x - wx * (along + add), sz = this.vel.z - wz * (along + add), k = Math.exp(-AIR_TURN * dt);
            this.vel.x = wx * (along + add) + sx * k; this.vel.z = wz * (along + add) + sz * k;
          }
        }
        if (this.vel.length() > MAX_SPEED) this.vel.setLength(MAX_SPEED);
      }
      rig.addScaledVector(this.vel, dt);
    }

    // Händer
    _corr.set(0, 0, 0);
    let n = 0;
    for (let i = 0; i < 2; i++) {
      const h = this.hands[i], hi = inp.hands[i];
      if (!hi.active) { this.release(h); h.init = false; continue; }
      h.target.copy(hi.pos).add(rig).sub(_s);
      if (!h.init) { h.pos.copy(h.target); h.init = true; }
      const gripDown = hi.grip && !h.prevGrip;
      h.prevGrip = hi.grip;

      if (h.contact) {
        if (h.gripping) { if (!hi.grip) this.release(h); }
        else {
          _d.subVectors(h.target, h.anchor);
          h.pull = Math.max(0, h.pull + _d.dot(h.normal));
          if (h.pull > RELEASE_PULL) this.release(h);
          else if (gripDown && this.canGrip(h)) { h.gripping = true; this.events.push({ type: 'grip', hand: i, col: h.col }); }
          else if (h.normal.y < 0.5) h.anchor.y -= SLIDE * dt; // glid nedför väggar utan grepp
        }
        if (h.contact) { _corr.add(_d.subVectors(h.anchor, h.target)); n++; }
      }

      if (!h.contact) {
        // Svep från förra handpositionen så att snabba slag inte tunnlar igenom.
        const dist = h.pos.distanceTo(h.target);
        const steps = Math.min(16, Math.max(1, Math.ceil(dist / (HAND_R * 0.6))));
        for (let s = 1; s <= steps; s++) {
          _p.lerpVectors(h.pos, h.target, s / steps);
          const c = this.resolveSphere(_p, HAND_R, _n2);
          if (c) {
            h.contact = true; h.col = c; h.anchor.copy(_p); h.normal.copy(_n2); h.pull = 0;
            h.gripping = hi.grip && this.canGrip(h);
            this.events.push({ type: 'touch', hand: i, col: c, speed: dist / dt });
            _corr.add(_d.subVectors(h.anchor, h.target)); n++;
            break;
          }
        }
        if (!h.contact && gripDown) {
          const c = this.nearest(h.target, HAND_R + 0.08, _n2);
          if (c && (c.grip || c.edgeCount(h.target, 0.12) >= 2)) {
            h.contact = true; h.gripping = true; h.col = c; h.anchor.copy(h.target); h.normal.copy(_n2); h.pull = 0;
            this.events.push({ type: 'grip', hand: i, col: c }); n++;
          }
        }
      }
    }
    if (n > 0) rig.addScaledVector(_corr, 1 / n);

    // Huvud och fötter
    _head.copy(inp.head).add(rig).sub(_s);
    _p.copy(_head);
    if (this.resolveSphere(_p, HEAD_R, _n2)) { rig.add(_d.subVectors(_p, _head)); this.killInto(_n2); }
    const wasGrounded = this.grounded;
    this.grounded = false; this.groundCol = null;
    _head.copy(inp.head).add(rig).sub(_s);
    if (this.headBody > 0) _p.set(_head.x, _head.y - (this.headBody - FEET_R), _head.z);
    else _p.set(_head.x, Math.min(rig.y + FEET_R, _head.y - 0.1), _head.z);
    _f.copy(_p);
    const fc = this.resolveSphere(_p, FEET_R, _n2);
    if (fc) {
      rig.add(_d.subVectors(_p, _f));
      if (_n2.y > 0.6) { this.grounded = true; this.groundCol = fc; }
      this.killInto(_n2);
    }

    // Sträckgräns: kan kroppen inte följa handen (blockerad), släpp.
    for (let i = 0; i < 2; i++) {
      const h = this.hands[i];
      if (!h.contact) continue;
      _p.copy(inp.hands[i].pos).add(rig).sub(_s);
      if (_p.distanceTo(h.anchor) > 0.12) this.release(h);
    }
    // Kasthastighet från handrörelsen
    const contactNow = this.hands[0].contact || this.hands[1].contact;
    _fv.subVectors(rig, _s).divideScalar(dt);
    if (contactNow) {
      this.hist.push(_fv.clone());
      if (this.hist.length > 5) this.hist.shift();
      this.vel.copy(_fv);
    } else if (contactBefore) {
      if (this.hist.length) {
        this.vel.set(0, 0, 0);
        for (const v of this.hist) this.vel.add(v);
        this.vel.multiplyScalar(THROW / this.hist.length);
        if (this.vel.length() > MAX_SPEED) this.vel.setLength(MAX_SPEED);
      }
      this.hist.length = 0;
      this.events.push({ type: 'release', speed: this.vel.length() });
    }
    if (this.grounded && !wasGrounded && !contactNow) this.events.push({ type: 'land', col: this.groundCol });
    this.speed = contactNow ? Math.min(_fv.length(), MAX_SPEED) : this.vel.length();

    // Visuella handpositioner (går aldrig in i ytor)
    for (let i = 0; i < 2; i++) {
      const h = this.hands[i], hi = inp.hands[i];
      if (!h.init) continue;
      if (h.contact) h.pos.copy(h.anchor);
      else { h.pos.copy(hi.pos).add(rig).sub(_s); this.resolveSphere(h.pos, HAND_R, _n2); }
    }
  }

  killInto(nrm) {
    const vn = this.vel.dot(nrm);
    if (vn < 0) this.vel.addScaledVector(nrm, -vn);
  }

  // Flytta riggen så att huvudet hamnar över pos och tittar åt yaw.
  teleport(pos, yaw, headLocal) {
    this.rig.rotation.y = yaw;
    _d.set(headLocal.x, 0, headLocal.z).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
    this.rig.position.copy(pos).sub(_d);
    // VR: lägg huvudet på rätt höjd över platsen, oavsett hur högt ditt riktiga huvud sitter
    if (this.headBody > 0) this.rig.position.y = pos.y + this.headBody - headLocal.y;
    this.vel.set(0, 0, 0); this.hist.length = 0;
    for (const h of this.hands) { this.release(h); h.init = false; }
  }

  turn(angle, headWorld) {
    this.rig.position.sub(headWorld).applyAxisAngle(THREE.Object3D.DEFAULT_UP, angle).add(headWorld);
    this.rig.rotation.y += angle;
    for (const h of this.hands) if (!h.contact) h.init = false;
  }
}
