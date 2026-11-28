/**
 * Fjällracet – AI-förare: följer racinglinjen, bromsar inför kurvor, kör om, använder nitro.
 */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class AIDriver {
  /** opts: { skill (0.9–1), aggr (0–1), pace (svårighetsfaktor), rng } */
  constructor(car, track, opts) {
    this.car = car; this.tr = track;
    this.skill = opts.skill; this.aggr = opts.aggr; this.pace = opts.pace; this.rng = opts.rng || Math.random;
    this.offset = 0; this.offTarget = 0; this.bias = (this.rng() - 0.5) * 1.6;
    this.stuck = 0; this.reverseT = 0; this.nitroT = 0; this.wobble = this.rng() * 10;
    this.mistakeT = 0;
    // genvägar: vissa förare tar dem oftare
    this.brChance = 0.2 + (opts.aggr || 0.5) * 0.45; this.brPlan = {};
    // drift: vissa förare driftar gärna, andra nästan aldrig
    const dr = this.rng();
    this.driftLike = dr < 0.15 ? 0.15 : clamp(0.5 + dr * 0.5 + ((opts.aggr || 0.5) - 0.5) * 0.4, 0, 1);
    this.handT = 0; this.driftCorner = -999;
  }

  /** Genväg att sikta på just nu (eller null). Beslutet tas en gång per varv och genväg. */
  _branch(tp) {
    const car = this.car, brs = this.tr.branches;
    if (car.br) return car.br;
    if (!brs || !brs.length) return null;
    for (const b of brs) {
      const ahead = b.a - tp.s;
      if (ahead > 110 || tp.s > b.zA1) continue;
      const key = b.id + ':' + (car.lapsDone || 0);
      if (this.brPlan[key] == null) this.brPlan[key] = this.rng() < this.brChance;
      if (this.brPlan[key]) return b;
    }
    return null;
  }

  think(dt, cars, time) {
    const car = this.car, tr = this.tr, tp = car.tp, ctl = car.ctl;
    const N = tr.N, v = car.vf;
    const i = tp.i;
    // mål-punkt längs linjen
    const look = 7 + Math.abs(v) * 0.4;
    const j = (i + Math.round(look / tr.ds)) % N;
    // undanmanöver/omkörning
    this.offTarget *= Math.exp(-dt * 0.6);
    let blockedSpeed = Infinity;
    for (const o of cars) {
      if (o === car || o.finished) continue;
      let gap = o.progress - car.progress;
      if (gap < -tr.L / 2) gap += tr.L; else if (gap > tr.L / 2) gap -= tr.L;
      if (gap <= 0 || gap > 22) continue;
      const lat = o.tp.d - (tp.d);
      if (Math.abs(lat) < 2.7) {
        // välj sida med mest plats
        const roomL = tr.half + o.tp.d, roomR = tr.half - o.tp.d;
        const dir = roomR > roomL ? 1 : -1;
        const want = o.tp.d + dir * 3.3 - tr.lineO[j] - this.bias;
        this.offTarget = clamp(want, -tr.half, tr.half);
        if (gap < 9 && o.vf < v) blockedSpeed = Math.min(blockedSpeed, o.vf + (this.aggr > 0.7 ? 4 : 1.2));
      }
    }
    this.offset += (this.offTarget - this.offset) * Math.min(1, dt * 1.8);
    const lim = tr.half - 1.3;
    const o = clamp(tr.lineO[j] * (0.75 + 0.25 * this.skill) + this.bias * 0.6 + this.offset + Math.sin(time * 0.3 + this.wobble) * 0.4, -lim, lim);
    const P = tr.P, R = tr.R;
    let tx = P[j * 3] + R[j * 3] * o - car.pos.x;
    let tz = P[j * 3 + 2] + R[j * 3 + 2] * o - car.pos.z;
    const br = this._branch(tp);
    let brV = Infinity;
    if (br) {
      // följ genvägens mittlinje (lite sidoförskjutning för omkörning)
      const k = car.br ? car.bp.i : br.hintFor(tp.s);
      const kj = Math.min(br.N - 1, k + Math.round(look / br.ds));
      const ob = clamp(this.offset * 0.4, -(br.half - 1.4), br.half - 1.4);
      tx = br.P[kj * 3] + br.R[kj * 3] * ob - car.pos.x; tz = br.P[kj * 3 + 2] + br.R[kj * 3 + 2] * ob - car.pos.z;
      brV = br.lineV[Math.min(br.N - 1, k + 2)];
      for (let q = 3; q <= 10; q++) brV = Math.min(brV, br.lineV[Math.min(br.N - 1, k + q)] + q * 0.3);
    }
    const lx = tx * car.Rt.x + tz * car.Rt.z, lz = tx * car.F.x + tz * car.F.z;
    const ang = Math.atan2(lx, Math.max(0.1, lz));
    let steer = clamp(ang * 2.3 - car.yawRate * 0.12, -1, 1);

    // målfart
    const gripR = Math.sqrt(car.spec.grip / 14.5) * (car.spec.iceBonus && tr.grip < 0.8 ? 1.06 : 1);
    let lv = tr.lineV[(i + 2) % N]; for (let k = 3; k <= 8; k++) lv = Math.min(lv, tr.lineV[(i + k) % N] + k * 0.25);
    if (car.br) lv = brV; else lv = Math.min(lv, brV);
    // personlig fart: skill 0.92–1.0 ger ca 6 % skillnad, så fältet sprids ut i stället för att köra i ett tåg
    let vt = lv * Math.min(1.02, this.pace * (car.rubber || 1)) * (tr.def.aiPace || 1) * (1 - (1 - this.skill) * 0.75) * gripR;
    vt = Math.min(vt, car.spec.top * 1.1, blockedSpeed);
    if (this.mistakeT > 0) { this.mistakeT -= dt; vt *= 0.8; }
    else if (this.rng() < dt * 0.006 * (1.2 - this.skill) * 10) this.mistakeT = 0.8 + this.rng();
    let thr = 0, brk = 0;
    if (v < vt - 0.6) thr = 1; else if (v < vt + 0.8) thr = 0.35;
    if (v > vt + 1.4) brk = clamp((v - vt) / 7, 0.25, 1);

    // nitro på raksträckor
    if (this.nitroT > 0) this.nitroT -= dt;
    else if (car.nitro > 0.35 && v > 22 && tr.lineV[(i + 45) % N] > v + 10 && tr.lineV[(i + 20) % N] > v + 6 && this.rng() < dt * (0.4 + this.aggr * 0.6)) this.nitroT = 1.2 + this.rng() * 1.2;

    // fast? backa loss
    if (this.reverseT > 0) {
      this.reverseT -= dt;
      ctl.throttle = 0; ctl.brake = 1; ctl.steer = -steer; ctl.hand = false; ctl.nitro = false;
      return;
    }
    if (Math.abs(v) < 1.5 && thr > 0 && car.raceActive) { this.stuck += dt; if (this.stuck > 1.4) { this.stuck = 0; this.reverseT = 1.1; } }
    else this.stuck = Math.max(0, this.stuck - dt);

    // ---------- drift i skarpa kurvor ----------
    let hand = false;
    if (!car.br && car.grounded && this.mistakeT <= 0) {
      if (!car.drift) {
        // kurva strax framför: skarp, kräver inbromsning och bilen styr redan in i den
        let ka = 0;
        for (let q = 4; q <= 16; q += 3) { const kk = tr.k[(i + Math.round(q * Math.max(1, v / 20) / tr.ds)) % N]; if (Math.abs(kk) > Math.abs(ka)) ka = kk; }
        const dirK = -Math.sign(ka);
        if (Math.abs(ka) > 1 / 110 && v > 15 && v > vt - 4 && (steer * dirK > 0.12 || Math.abs(steer) > 0.3) && Math.abs(i - this.driftCorner) > 45 / tr.ds) {
          this.driftCorner = i;
          if (this.rng() < this.driftLike) this.handT = 0.18 + this.rng() * 0.14;
        }
      } else {
        // håll en lagom vinkel: styr in måttligt, räta upp när kurvan tar slut eller vinkeln blir för stor
        const kNow = Math.abs(tr.k[(i + Math.round(12 / tr.ds)) % N]);
        const dd = car.driftDir;
        if (kNow < 1 / 160 || Math.abs(car.slip) > 0.5 || v < 12) steer = 0;
        else steer = dd * clamp(steer * dd, 0.05, 0.42);
        thr = Math.max(thr, 0.6);
        if (v > vt + 3) brk = Math.max(brk, 0.3);
      }
      if (this.handT > 0) { this.handT -= dt; hand = true; }
    } else this.handT = 0;

    ctl.throttle = thr; ctl.brake = brk; ctl.steer = steer; ctl.hand = hand; ctl.nitro = this.nitroT > 0 && !car.drift;
  }
}
