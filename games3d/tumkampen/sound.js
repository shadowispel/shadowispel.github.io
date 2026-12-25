// Allt ljud görs i farten – inga ljudfiler.
let ac = null, out, mus, sfxBus, noiseBuf, rev; const muted = () => window.Spelhallen && window.Spelhallen.isMuted();
const f = n => 440 * 2 ** ((n - 69) / 12);
function on() {
  if (!ac) {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ac = new C();
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.connect(ac.destination);
    out = ac.createGain(); out.gain.value = .8; out.connect(comp); mus = ac.createGain(); mus.gain.value = .34; mus.connect(out); sfxBus = ac.createGain(); sfxBus.gain.value = .75; sfxBus.connect(out);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ir = ac.createBuffer(2, ac.sampleRate * 1.6, ac.sampleRate); for (let c = 0; c < 2; c++) { const q = ir.getChannelData(c); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * (1 - i / q.length) ** 3; }
    rev = ac.createConvolver(); rev.buffer = ir; const rg = ac.createGain(); rg.gain.value = .22; rev.connect(rg); rg.connect(out);
  }
  if (ac.state === 'suspended') ac.resume(); return ac;
}
function tone(o) {
  if (!ac || ac.state !== 'running' || muted()) return; const t = (o.at ?? ac.currentTime) + (o.d || 0), n = ac.createOscillator(), g = ac.createGain(), L = o.l || .15, v = o.v ?? .2;
  n.type = o.w || 'sine'; n.frequency.setValueAtTime(o.f, t); if (o.to) n.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + (o.tl || L));
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + (o.a || .005)); g.gain.exponentialRampToValueAtTime(.0001, t + L); let e = n;
  if (o.lp) { const q = ac.createBiquadFilter(); q.type = 'lowpass'; q.Q.value = o.q || 1; q.frequency.setValueAtTime(o.lp, t); if (o.lpt) q.frequency.exponentialRampToValueAtTime(o.lpt, t + L); n.connect(q); e = q; }
  e.connect(g); g.connect(o.b || sfxBus); if (o.r) g.connect(rev); n.start(t); n.stop(t + L + .03);
}
function noise(o) {
  if (!ac || ac.state !== 'running' || muted()) return; const t = (o.at ?? ac.currentTime) + (o.d || 0), n = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain(), L = o.l || .2;
  n.buffer = noiseBuf; n.loop = true; q.type = o.t || 'lowpass'; q.Q.value = o.q || .8; q.frequency.setValueAtTime(o.f || 1200, t); if (o.to) q.frequency.exponentialRampToValueAtTime(o.to, t + L);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(o.v || .2, t + (o.a || .004)); g.gain.exponentialRampToValueAtTime(.0001, t + L); n.connect(q); q.connect(g); g.connect(o.b || sfxBus); if (o.r) g.connect(rev); n.start(t, Math.random() * .5); n.stop(t + L + .03);
}
const S = {
  tick: () => tone({ f: 900, l: .05, v: .1, w: 'triangle' }), ok: () => { tone({ f: 620, to: 930, l: .1, v: .16, w: 'triangle' }); tone({ f: 1240, l: .12, v: .07, d: .05 }); },
  count: () => { tone({ f: 440, l: .22, v: .28, w: 'triangle', r: 1 }); tone({ f: 220, l: .2, v: .2 }); }, go: () => { [523, 784, 1047].forEach(x => tone({ f: x, l: .5, v: .16, w: 'triangle', r: 1 })); noise({ f: 6000, t: 'highpass', l: .3, v: .08 }); },
  knock: k => { tone({ f: 300 + 500 * k, to: 160, l: .09, v: .12 + .2 * k, w: 'triangle' }); noise({ f: 3000, l: .04, v: .12 + .12 * k }); }, wall: () => tone({ f: 220, to: 130, l: .08, v: .12, w: 'triangle' }),
  coin: n => { const b = 1 + (n || 0) * .06; tone({ f: 988 * b, l: .07, v: .13, w: 'triangle' }); tone({ f: 1480 * b, l: .22, v: .13, w: 'triangle', d: .06, r: 1 }); }, good: n => tone({ f: 523 * 2 ** (((n || 0) % 12) / 12), l: .25, v: .17, w: 'triangle', r: 1 }),
  bad: () => { tone({ f: 220, to: 90, l: .3, v: .2, w: 'sawtooth', lp: 900 }); }, goal: () => { [392, 523, 659, 784].forEach((x, i) => tone({ f: x, l: .35, v: .15, w: 'sawtooth', lp: 2400, d: i * .07, r: 1 })); noise({ f: 5000, to: 800, l: .7, v: .12, r: 1 }); },
  boom: () => { noise({ f: 900, to: 90, l: .7, v: .5, r: 1 }); tone({ f: 130, to: 32, l: .6, v: .5 }); }, pop: () => { noise({ f: 2600, l: .07, v: .3 }); tone({ f: 500, to: 1100, l: .07, v: .16 }); },
  slice: () => { noise({ f: 7000, to: 1800, t: 'bandpass', q: 1.5, l: .16, v: .3 }); noise({ f: 700, l: .12, v: .22, d: .03 }); }, swish: () => noise({ f: 2400, to: 5200, t: 'bandpass', q: 1.2, l: .13, v: .07 }),
  splash: () => { noise({ f: 1600, to: 300, l: .6, v: .3, r: 1 }); tone({ f: 200, to: 420, l: .16, v: .1, d: .08 }); }, thud: () => { tone({ f: 140, to: 55, l: .18, v: .4 }); noise({ f: 700, l: .08, v: .2 }); }, dash: () => noise({ f: 700, to: 3400, t: 'bandpass', q: 1, l: .22, v: .2 }),
  bow: () => { tone({ f: 180, to: 330, l: .16, v: .2, w: 'triangle' }); noise({ f: 3500, t: 'bandpass', q: 1, l: .12, v: .14 }); }, blub: () => tone({ f: 260, to: 620, l: .13, v: .14 }), zap: () => { tone({ f: 1500, to: 120, l: .3, v: .14, w: 'sawtooth', lp: 3000 }); noise({ f: 5000, l: .22, v: .16 }); },
  creak: () => tone({ f: 95, to: 82, l: .12, v: .1, w: 'sawtooth', lp: 500 }), paint: () => noise({ f: 900, to: 400, l: .07, v: .05 }), win: () => { [523, 659, 784, 1047, 1319, 1568].forEach((x, i) => { tone({ f: x, l: .5, v: .14, w: 'triangle', d: i * .09, r: 1 }); tone({ f: x / 2, l: .4, v: .08, w: 'sawtooth', lp: 1500, d: i * .09 }); }); }, lose: () => [440, 392, 330, 262].forEach((x, i) => tone({ f: x, l: .35, v: .13, w: 'triangle', d: i * .15, r: 1 })), star: i => tone({ f: [784, 988, 1319][i || 0], l: .5, v: .2, w: 'triangle', r: 1 })
};
const last = {};
export function sfx(n, a) { if (!ac) return; const t = performance.now(); if (t - (last[n] || 0) < 28) return; last[n] = t; try { S[n](a); } catch (e) { } }
// trummor och toner som musiken (och rytmspelet) använder
export const D = {
  kick: (at, v = 1) => tone({ f: 150, to: 42, l: .22, v: .7 * v, at, b: mus, tl: .1 }), snare: (at, v = 1) => { noise({ f: 1800, t: 'highpass', l: .14, v: .32 * v, at, b: mus }); tone({ f: 210, to: 150, l: .1, v: .22 * v, at, b: mus }); }, hat: (at, v = 1) => noise({ f: 8500, t: 'highpass', l: .045, v: .13 * v, at, b: mus }),
  bass: (n, at, l = .2) => tone({ f: f(n), l, v: .42, w: 'sawtooth', lp: 900, lpt: 180, q: 4, at, b: mus }), pluck: (n, at, v = 1) => tone({ f: f(n), l: .28, v: .17 * v, w: 'triangle', at, b: mus, r: 1 }), lead: (n, at, v = 1) => tone({ f: f(n), l: .2, v: .13 * v, w: 'square', lp: 2600, at, b: mus, r: 1 }), pad: (n, at, l) => tone({ f: f(n), l, a: l * .3, v: .055, w: 'sawtooth', lp: 1100, at, b: mus, r: 1 })
};
const MAJ = [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]], MIN = [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]];
export const MUSIC = {
  o: null, step: 0, next: 0, k: 1,
  play(o) { this.o = o ? { bpm: 112, root: 48, min: 0, ...o } : null; this.step = 0; this.next = 0; this.seed = o ? (o.seed || o.bpm || 1) : 1; },
  rate(k) { this.k = k; },
  tick() { // schemalägg lite i förväg
    if (!this.o || !ac || ac.state !== 'running') return; const t = ac.currentTime; if (this.next < t) this.next = t + .06;
    while (this.next < t + .18) { this.note(this.step++, this.next); this.next += 60 / (this.o.bpm * this.k) / 4; }
  },
  note(i, at) {
    const o = this.o, bar = i >> 4, s = i & 15, ch = (o.min ? MIN : MAJ)[bar % 4], r = o.root, h = n => { const x = Math.sin(n * 91.7 + this.seed * 13.1) * 9341.3; return x - Math.floor(x); };
    if (!o.calm) { if (s % 8 === 0 || (s === 10 && bar % 2)) D.kick(at); if (s % 8 === 4) D.snare(at, .8); if (s % 2 === 0) D.hat(at, s % 4 === 2 ? 1 : .55); else if (h(i % 32) > .75) D.hat(at, .4); }
    if (s % 4 === 0 || h(s + (bar % 2) * 16) > .72) D.bass(r - 12 + ch[0] + (h(s * 3) > .8 ? 12 : 0), at, o.calm ? .5 : .19);
    if (s === 0) ch.forEach(n => D.pad(r + 12 + n, at, 60 / o.bpm * 4));
    if (h(s * 7 + (bar % 4 < 2 ? 0 : 50)) > (o.calm ? .72 : .5)) D.pluck(r + 24 + ch[Math.floor(h(s * 5 + bar % 4) * 3)] + (h(s * 11) > .7 ? 12 : 0), at, .9); if (bar % 8 > 3 && s % 4 === 2 && !o.calm) D.lead(r + 24 + ch[(s >> 2) % 3], at, .7);
  },
  mute() { if (out) out.gain.value += ((muted() ? 0 : .8) - out.gain.value) * .3; }
};
export const audioOn = on;
