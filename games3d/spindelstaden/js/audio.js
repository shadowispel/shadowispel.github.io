// Spindelstaden – audio.js
// Adaptive procedural score (orchestral-hybrid hero style), richer sound effects and cheap ambience.
// Everything is synthesised with the Web Audio API: no files, no network. Notes are scheduled ahead
// on the audio clock (lookahead scheduler), so no per-sample JavaScript runs.

export async function init(G) {
  const sfx = G.sfx;
  const THREE = G.THREE;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const MT = new Float32Array(128);
  for (let i = 0; i < 128; i++) MT[i] = 440 * Math.pow(2, (i - 69) / 12);
  const mtof = m => MT[clamp(m | 0, 0, 127)];

  const MUSIC_VOL = 0.35;          // after the bus compressor; sfx.master (0.7) comes after this
  const LOOKAHEAD = 0.15;          // seconds scheduled ahead
  const MAX_NOTES = 44, BUSY_NOTES = 30, MAX_SFX = 40;

  // ---------------------------------------------------------------- harmony & themes (key: D minor)
  // chord name -> [semitones above D, quality]
  const CH = { Dm: [0, 'm'], Bb: [8, 'M'], F: [3, 'M'], C: [10, 'M'], Gm: [5, 'm'], A: [7, 'M'], As: [7, 's'], Eb: [1, 'M'] };
  const IV = { m: [0, 3, 7], M: [0, 4, 7], s: [0, 5, 7] };
  function rootM(ch, lo) { let m = 50 + CH[ch][0]; while (m < lo) m += 12; while (m >= lo + 12) m -= 12; return m; }
  // chord tones folded into [lo, lo+12): gives natural close voicings with little movement between chords
  function tones(ch, lo) {
    const r = 50 + CH[ch][0];
    return IV[CH[ch][1]].map(i => { let m = r + i; while (m < lo) m += 12; while (m >= lo + 12) m -= 12; return m; }).sort((a, b) => a - b);
  }
  // melodies: per bar a list of [16th step, midi, length in 16ths]
  // Hero motif: two short pick-ups on the tonic, a leap up a fifth, then a stepwise answer.
  const MEL_A = [
    [[0, 62, 2], [2, 62, 1], [3, 69, 9], [12, 67, 2], [14, 69, 2]],
    [[0, 70, 6], [6, 69, 2], [8, 65, 6], [14, 67, 2]],
    [[0, 69, 3], [3, 72, 9], [12, 70, 2], [14, 69, 2]],
    [[0, 67, 8], [8, 64, 4], [12, 67, 4]],
    [[0, 62, 2], [2, 62, 1], [3, 69, 9], [12, 74, 2], [14, 72, 2]],
    [[0, 74, 6], [6, 72, 2], [8, 70, 4], [12, 74, 4]],
    [[0, 74, 4], [4, 77, 4], [8, 74, 4], [12, 70, 4]],
    [[0, 76, 8], [8, 73, 8]]                       // A major: the uplifting turn back home
  ];
  const MEL_A2 = MEL_A.slice(0, 4).concat([
    [[0, 74, 2], [2, 74, 1], [3, 81, 9], [12, 79, 2], [14, 77, 2]],
    [[0, 77, 6], [6, 74, 2], [8, 70, 8]],
    [[0, 70, 4], [4, 74, 4], [8, 79, 4], [12, 77, 4]],
    [[0, 76, 4], [4, 73, 4], [8, 69, 8]]
  ]);
  const MEL_B = [
    [[0, 77, 8], [8, 74, 4], [12, 77, 4]],
    [[0, 79, 8], [8, 76, 4], [12, 72, 4]],
    [[0, 74, 12], [12, 77, 2], [14, 76, 2]],
    [[0, 74, 8], [8, 69, 8]],
    [[0, 70, 4], [4, 74, 4], [8, 77, 8]],
    [[0, 79, 4], [4, 77, 4], [8, 76, 4], [12, 79, 4]],
    [[0, 81, 12], [12, 79, 2], [14, 77, 2]],
    [[0, 76, 8], [8, 73, 8]]
  ];
  const MEL_BR = [
    [[0, 67, 2], [2, 67, 1], [3, 74, 13]],
    [[0, 72, 8], [8, 70, 8]],
    [[0, 70, 2], [2, 70, 1], [3, 77, 13]],
    [[0, 74, 8], [8, 72, 8]],
    [[0, 70, 8], [8, 79, 8]],
    [[0, 77, 8], [8, 81, 8]],
    [[0, 74, 16]],
    [[0, 73, 16]]
  ];
  const MEL_C = [
    [[0, 62, 2], [2, 62, 1], [3, 69, 13]],
    [[0, 70, 3], [3, 69, 3], [6, 67, 2], [8, 69, 8]],
    [[0, 62, 2], [2, 62, 1], [3, 70, 13]],
    [[0, 72, 3], [3, 70, 3], [6, 69, 2], [8, 67, 8]],
    [[0, 74, 2], [2, 74, 1], [3, 81, 13]],
    [[0, 79, 3], [3, 77, 3], [6, 76, 2], [8, 77, 8]],
    [[0, 79, 8], [8, 75, 8]],
    [[0, 76, 8], [8, 73, 8]]
  ];
  const CH_A = ['Dm', 'Bb', 'F', 'C', 'Dm', 'Bb', 'Gm', 'A'];          // i–VI–III–VII, then iv–V
  const CH_C = ['Dm', 'Dm', 'Bb', 'C', 'Dm', 'Dm', 'Eb', 'A'];
  const SEC = {
    A: { ch: CH_A, mel: MEL_A },
    A2: { ch: CH_A, mel: MEL_A2 },
    B: { ch: ['Bb', 'C', 'Dm', 'Dm', 'Bb', 'C', 'F', 'A'], mel: MEL_B },
    BR: { ch: ['Gm', 'Gm', 'Bb', 'Bb', 'Eb', 'F', 'As', 'A'], mel: MEL_BR },
    C: { ch: CH_C, mel: MEL_C },
    C2: { ch: CH_C, mel: null },                   // breakdown: ostinato, stabs and drums only
    S: { ch: ['Dm', 'Dm', 'Bb', 'Bb', 'Gm', 'Gm', 'A', 'A'], mel: null }
  };

  // ---------------------------------------------------------------- rhythm patterns
  const BASS = {
    soft: [[0, 0, 16]],
    walk: [[0, 0, 6], [6, 0, 2], [8, 0, 6], [14, 12, 2]],
    drive: [[0, 0, 2], [2, 0, 2], [4, 12, 2], [6, 0, 2], [8, 0, 2], [10, 0, 2], [12, 12, 2], [14, 7, 2]],
    combat: [[0, 0, 3], [3, 0, 3], [6, 0, 2], [8, 0, 3], [11, 0, 3], [14, 12, 2]],
    stealth: [[0, 0, 4], [10, 0, 3]]
  };
  const OST8 = [0, 7, 12, 7];
  const ARP_SLOW = [0, 1, 2, 3, 1, 2, 3, 2], ARP_8 = [0, 2, 1, 3], ARP_16 = [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 3, 2, 1, 2];
  const STAB_A = [[0, 2], [3, 2], [6, 4]], STAB_B = [[0, 6], [10, 2], [12, 4]];
  const TOMS = [52, 48, 45, 41];
  const DOTS = '................';
  // 16 steps per bar: x = hit, o = soft hit, . = rest
  const DR = {
    light: { k: 'x.........x.....', s: '........o.......', h: '..o...o...o...o.' },
    drive: { k: 'x......x..x.....', s: '....x.......x...', h: 'x.o.x.o.x.o.x.o.', hh: '.o.o.o.o.o.o.o.o', tk: 'x.........x.....', tk2: '............x.o.' },
    combat: { k: 'x..x....x..x....', s: '....x.......x...', h: 'xoooxoooxoooxooo', tk: 'x..x..x...x.....', tk2: '............xoxx' },
    boss: { k: 'x..x..x.x..x..x.', s: '....x.......x..o', h: 'x.ox.ox.ox.ox.ox', tk: 'x.....x.x.x.....', tk2: '........xoxoxxxx' },
    stealth: { k: 'x..o............', s: DOTS, h: '......o.......o.' }
  };

  // ---------------------------------------------------------------- states
  // lv: layer -> [level at intensity 0, level at intensity 1]
  const ST = {
    menu: { bpm: 92, fam: 'soft', seq: ['A', 'A2', 'B', 'BR'], lead: 'piano', leadOct: 0, bass: 'soft', low: null, arp: 'slow', brass: null, drum: null, padCut: 1100, fills: false,
      lv: { pad: [.8, .8], choir: [.25, .25], low: [0, 0], bass: [.35, .35], arp: [.4, .4], brass: [0, 0], lead: [.8, .8], drums: [0, 0], taiko: [0, 0] } },
    calm: { bpm: 84, fam: 'soft', seq: ['A', 'B'], lead: 'piano', leadOct: 0, bass: 'soft', low: null, arp: 'slow', brass: null, drum: null, padCut: 1000, fills: false,
      lv: { pad: [.7, .7], choir: [.15, .15], low: [0, 0], bass: [.3, .3], arp: [.35, .35], brass: [0, 0], lead: [.6, .6], drums: [0, 0], taiko: [0, 0] } },
    explore: { bpm: 112, fam: 'hero', seq: ['A', 'A2', 'B', 'BR'], lead: 'strings', horns: true, leadOct: 0, bass: 'walk', low: 'eighths', arp: 'eighths', brass: 'swell', drum: 'light', padCut: 1500, fills: false,
      lv: { pad: [.65, .7], choir: [0, .3], low: [.3, .6], bass: [.55, .75], arp: [.45, .6], brass: [0, .5], lead: [.55, .75], drums: [.3, .65], taiko: [0, 0] } },
    swing: { bpm: 124, fam: 'hero', seq: ['A', 'B', 'A2', 'BR'], lead: 'strings', horns: true, leadOct: 0, bass: 'drive', low: 'gallop', arp: 'sixteenths', brass: 'hero', drum: 'drive', padCut: 2000, fills: true,
      lv: { pad: [.55, .65], choir: [.15, .55], low: [.5, .85], bass: [.65, .9], arp: [.35, .55], brass: [.35, .85], lead: [.65, .9], drums: [.55, 1], taiko: [0, .5] } },
    combat: { bpm: 138, fam: 'action', seq: ['C', 'C2', 'C', 'BR'], lead: 'brass', leadOct: -12, bass: 'combat', low: 'sixteenth', arp: 'sixteenths', brass: 'stabs', drum: 'combat', padCut: 1300, fills: true,
      lv: { pad: [.4, .5], choir: [.25, .55], low: [.75, .95], bass: [.75, .9], arp: [0, .25], brass: [.55, .9], lead: [.55, .85], drums: [.75, 1], taiko: [.65, 1] } },
    boss: { bpm: 132, fam: 'action', seq: ['C', 'B', 'C2', 'BR'], lead: 'brass', leadOct: -12, bass: 'combat', low: 'sixteenth', arp: 'sixteenths', brass: 'boss', drum: 'boss', padCut: 1600, fills: true,
      lv: { pad: [.6, .7], choir: [.65, .95], low: [.85, 1], bass: [.85, 1], arp: [.1, .3], brass: [.8, 1], lead: [.7, .9], drums: [.85, 1], taiko: [.85, 1] } },
    stealth: { bpm: 96, fam: 'stealth', seq: ['S'], lead: null, leadOct: 0, bass: 'stealth', low: 'pulse', arp: 'sparse', brass: null, drum: 'stealth', padCut: 600, fills: false,
      lv: { pad: [.5, .6], choir: [0, .15], low: [.3, .45], bass: [.45, .55], arp: [.3, .4], brass: [0, 0], lead: [0, 0], drums: [.3, .45], taiko: [0, 0] } }
  };
  const LAYERS = ['pad', 'choir', 'low', 'bass', 'arp', 'brass', 'lead', 'drums', 'taiko', 'fx'];
  const SEND = { pad: .45, choir: .55, low: .18, bass: 0, arp: .4, brass: .3, lead: .32, drums: .12, taiko: .22, fx: .5 };
  const BASE = { pad: .55, choir: .5, low: .55, bass: .7, arp: .45, brass: .6, lead: .6, drums: .5, taiko: .55, fx: .6 };

  // ---------------------------------------------------------------- runtime state
  let ctx = null, ready = false, failed = false, panOK = false;
  let noiseBuf = null, brownBuf = null;
  let musicOut, bus, duckS, duckX, conv, stingG, sfxBus, ambBus, vibG, padF;
  const L = {}, padO = [], choirO = [];
  let muted = false;
  try { muted = localStorage.getItem('spindel-music') === 'off'; } catch (e) { /* storage blocked */ }
  let cur = 'menu', pending = 'menu', manual = null, urgent = false;
  let intensity = 0.3, manualI = null, speed = 0, swingHold = 0, idleT = 0;
  let stepDur = 15 / 92, nextT = 0, step = 0, bar = 0, secIdx = 0, secName = 'A';
  let notes = 0, sfxV = 0;
  const cb = { root2: 38, root3: 50, arp: [62, 65, 69, 74], brass: [53, 57, 62], ch: 'Dm' };
  const lastSting = {}, lastS = {};
  let errLogged = false;
  const logErr = e => { if (!errLogged) { errLogged = true; console.warn('audio.js', e); } };

  // ---------------------------------------------------------------- node helpers
  function env(dest, t, a, vel) {
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + a); g.connect(dest); return g;
  }
  function mkOsc(type, f, t, end, dest, det) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; if (det) o.detune.value = det;
    o.connect(dest); o.start(t); o.stop(end); return o;
  }
  function mkFilt(type, f, q, dest) {
    const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(dest); return b;
  }
  function track(o) { notes++; o.onended = () => { notes--; }; }
  function loopSrc(buf, dest) {
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(dest);
    s.start(0, Math.random() * (buf.duration - 0.1)); return s;
  }
  // generated hall impulse: decaying noise that gets darker towards the tail
  function makeIR(sr) {
    // 1.3 s: short enough for the Quest's audio thread (a 2.2 s tail crackled)
    const len = Math.floor(sr * 1.3), ir = ctx.createBuffer(2, len, sr), pre = Math.floor(sr * 0.012);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c); let y = 0;
      for (let i = 0; i < len; i++) {
        const x = i / len;
        y += (0.85 - 0.7 * x) * ((Math.random() * 2 - 1) - y);
        d[i] = i < pre ? 0 : y * Math.pow(1 - x, 3);
      }
    }
    return ir;
  }

  // ---------------------------------------------------------------- instruments (dest = a layer or stinger bus)
  function piano(m, t, dur, vel, dest) {
    const f = mtof(m), end = t + dur + 1.5;
    const g = env(dest, t, 0.005, vel);
    g.gain.setTargetAtTime(vel * 0.3, t + 0.005, 0.35); g.gain.setTargetAtTime(0, t + dur, 0.3);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.5;
    lp.frequency.setValueAtTime(Math.min(12000, f * 9), t); lp.frequency.setTargetAtTime(f * 2.2, t, 0.5); lp.connect(g);
    track(mkOsc('triangle', f, t, end, lp, -3)); mkOsc('triangle', f, t, end, lp, 3);
    const h = ctx.createGain(); h.gain.value = 0.22; h.connect(lp); mkOsc('sine', f * 2, t, end, h, 0);
  }
  function strNote(m, t, dur, vel, dest, att = 0.08) {
    const f = mtof(m), end = t + dur + 0.9;
    const g = env(dest, t, att, vel); g.gain.setTargetAtTime(0, t + Math.max(dur, att), 0.18);
    const lp = mkFilt('lowpass', Math.min(9000, 1400 + f * 2.5), 0.6, g);
    const a = mkOsc('sawtooth', f, t, end, lp, -7), b = mkOsc('sawtooth', f, t, end, lp, 7);
    vibG.connect(a.detune); vibG.connect(b.detune);
    notes++;
    a.onended = () => { notes--; try { vibG.disconnect(a.detune); vibG.disconnect(b.detune); } catch (e) { /* already gone */ } };
  }
  function brassNote(m, t, dur, vel, dest, bright = 0.8, swell = false) {
    const f = mtof(m), end = t + dur + 0.7;
    const att = swell ? dur * 0.6 : 0.035;
    const g = env(dest, t, att, vel);
    if (!swell) g.gain.setTargetAtTime(vel * 0.7, t + att, 0.25);
    g.gain.setTargetAtTime(0, t + Math.max(dur, att), swell ? 0.25 : 0.1);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.1; lp.connect(g);
    const top = Math.min(9000, f * (2 + 6 * bright));
    lp.frequency.setValueAtTime(f * 1.1, t);
    if (swell) lp.frequency.linearRampToValueAtTime(top, t + dur * 0.7);
    else { lp.frequency.linearRampToValueAtTime(top, t + 0.05); lp.frequency.setTargetAtTime(top * 0.5, t + 0.05, 0.3); }
    track(mkOsc('sawtooth', f, t, end, lp, -6)); mkOsc('sawtooth', f, t, end, lp, 6);
  }
  function pluck(m, t, vel, dest, decay = 0.35) {
    const f = mtof(m), end = t + decay * 4 + 0.05;
    const g = env(dest, t, 0.003, vel); g.gain.setTargetAtTime(0, t + 0.003, decay);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(12000, f * 7), t); lp.frequency.setTargetAtTime(f * 1.5, t, decay * 0.6); lp.connect(g);
    track(mkOsc('triangle', f, t, end, lp, 0));
    const h = ctx.createGain(); h.gain.value = 0.18; h.connect(lp); mkOsc('square', f, t, end, h, 4);
  }
  function lowStr(m, t, dur, vel, dest, bright) {
    const f = mtof(m), end = t + dur + 0.3;
    const g = env(dest, t, 0.012, vel); g.gain.setTargetAtTime(0, t + dur * 0.7, 0.05);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.9;
    lp.frequency.setValueAtTime(f * (3 + 4 * bright), t); lp.frequency.setTargetAtTime(f * 2, t, 0.08); lp.connect(g);
    track(mkOsc('sawtooth', f, t, end, lp, -5)); mkOsc('sawtooth', f, t, end, lp, 5);
  }
  function bassNote(m, t, dur, vel, dest) {
    const f = mtof(m), end = t + dur + 0.35;
    const g = env(dest, t, 0.01, vel); g.gain.setTargetAtTime(0, t + dur, 0.06);
    track(mkOsc('sine', f, t, end, g, 0));
    const h = ctx.createGain(); h.gain.value = 0.35; h.connect(g);
    mkOsc('sawtooth', f, t, end, mkFilt('lowpass', Math.min(900, f * 4), 1.5, h), 0);
  }
  // filtered noise hit with exponential-ish decay (setTarget never needs a positive floor)
  function nz(dest, t, tau, type, f, vel, q = 0.7, len = 0) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(vel, t); g.gain.setTargetAtTime(0, t, tau);
    s.connect(b); b.connect(g); g.connect(dest); s.start(t, Math.random() * 1.5); s.stop(t + (len || tau * 6)); track(s);
    return b;
  }
  function pitchHit(dest, t, f0, f1, ramp, tau, vel, type = 'sine') {
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + ramp);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.003); g.gain.setTargetAtTime(0, t + 0.01, tau);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + tau * 6 + 0.05); track(o);
  }
  function kick(t, vel, dest) { pitchHit(dest, t, 150, 42, 0.13, 0.13, vel); nz(dest, t, 0.01, 'highpass', 3000, vel * 0.15); }
  function snare(t, vel, dest) {
    nz(dest, t, 0.07, 'bandpass', 1900, vel * 0.8, 0.6);
    nz(dest, t, 0.11, 'highpass', 5000, vel * 0.3);
    pitchHit(dest, t, 210, 150, 0.05, 0.05, vel * 0.45, 'triangle');
  }
  function hat(t, vel, dest, open) { nz(dest, t, open ? 0.12 : 0.025, 'highpass', 7800, vel, 0.7); }
  function tom(t, m, vel, dest) { const f = mtof(m); pitchHit(dest, t, f * 1.3, f * 0.75, 0.3, 0.18, vel); }
  function taiko(t, vel, dest, big) {
    pitchHit(dest, t, 95, 50, 0.35, big ? 0.45 : 0.28, vel);
    nz(dest, t, 0.06, 'lowpass', 500, vel * 0.6, 0.7);
    if (big) pitchHit(dest, t, 58, 40, 0.6, 0.6, vel * 0.6);
  }
  function crash(t, vel, dest) { nz(dest, t, 0.7, 'highpass', 4500, vel, 0.5, 3); nz(dest, t, 1.2, 'bandpass', 8000, vel * 0.4, 0.8, 4); }
  function boom(t, vel, dest) { pitchHit(dest, t, 65, 28, 1.4, 0.5, vel); nz(dest, t, 0.3, 'lowpass', 300, vel * 0.5, 0.7); }
  function riser(t, dur, vel, dest) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = 3;
    b.frequency.setValueAtTime(300, t); b.frequency.exponentialRampToValueAtTime(6000, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vel, t + dur); g.gain.setTargetAtTime(0, t + dur, 0.04);
    s.connect(b); b.connect(g); g.connect(dest); s.start(t, Math.random()); s.stop(t + dur + 0.3); track(s);
  }
  function chordBrass(t, dur, vel, swell) {
    const I = intensity, br = cb.brass;
    for (let i = 0; i < br.length; i++) brassNote(br[i], t, dur, vel, L.brass, 0.4 + 0.6 * I, swell);
    brassNote(cb.root3, t, dur, vel * 0.8, L.brass, 0.3 + 0.5 * I, swell);
  }

  // ---------------------------------------------------------------- the score
  function applyLevels(t, tau) {
    const lv = ST[cur].lv;
    for (let i = 0; i < LAYERS.length; i++) {
      const k = LAYERS[i], r = lv[k];
      const v = r ? (r[0] + (r[1] - r[0]) * intensity) * BASE[k] : (k === 'fx' ? BASE.fx : 0);
      L[k].gain.setTargetAtTime(v, t, tau);
    }
  }
  function maybeSwitch(t) {
    if (pending === cur) { urgent = false; return; }
    const oldFam = ST[cur].fam; cur = pending; urgent = false;
    const st = ST[cur]; stepDur = 15 / st.bpm;
    if (st.fam !== oldFam || step !== 0) { step = 0; bar = 0; secIdx = 0; secName = st.seq[0]; }
    const toAction = st.fam === 'action' && oldFam !== 'action';
    applyLevels(t, toAction ? 0.25 : 0.8);       // crossfade (fast when a fight breaks out)
    if (!muted && st.fills && st.fam !== oldFam) { boom(t, 0.5, L.fx); crash(t, 0.25, L.fx); taiko(t, 0.9, L.fx, true); }
  }
  function barStart(t) {
    const st = ST[cur], ch = SEC[secName].ch[bar];
    const tn = tones(ch, 62);
    cb.ch = ch; cb.root2 = rootM(ch, 38); cb.root3 = rootM(ch, 45); cb.arp = [tn[0], tn[1], tn[2], tn[0] + 12]; cb.brass = tones(ch, 53);
    // persistent pad + choir glide to the new chord (legato strings, no re-attack cost)
    const pt = tones(ch, 55), pv = [rootM(ch, 43), pt[0], pt[1], pt[2]];
    for (let i = 0; i < 8; i++) padO[i].frequency.setTargetAtTime(mtof(pv[i >> 1]), t, 0.05);
    for (let i = 0; i < 6; i++) choirO[i].frequency.setTargetAtTime(mtof(tn[i >> 1]), t, 0.08);
    const cut = st.padCut * (0.75 + 0.6 * intensity);
    padF.frequency.setTargetAtTime(cut * 1.4, t, 0.25); padF.frequency.setTargetAtTime(cut, t + 0.5, 0.9);   // bowed swell
    if (muted) return;
    if (st.fills) {
      if (bar === 7) riser(t, 16 * stepDur, 0.05 + 0.06 * intensity, L.fx);
      if (bar === 0 && secIdx > 0) { crash(t, 0.22, L.fx); boom(t, 0.35, L.fx); }
    } else if (st.fam === 'hero' && bar === 0 && secIdx > 0) crash(t, 0.08, L.drums);
  }
  function playStep(t) {
    if (notes > MAX_NOTES) return;
    const st = ST[cur], sec = SEC[secName], s = step, sd = stepDur, I = intensity, busy = notes > BUSY_NOTES;
    // layers that are (nearly) silent right now generate no notes at all: saves voices on the Quest
    const lv = st.lv, on = k => lv[k][0] + (lv[k][1] - lv[k][0]) * I > 0.03;
    // melody
    if (st.lead && sec.mel && on('lead')) {
      const bm = sec.mel[bar];
      for (let i = 0; i < bm.length; i++) {
        const n = bm[i]; if (n[0] !== s) continue;
        const dur = n[2] * sd, m = n[1] + st.leadOct, tt = t + Math.random() * 0.004;
        if (st.lead === 'piano') piano(m, tt, dur, 0.15, L.lead);
        else if (st.lead === 'strings') {
          strNote(m, tt, dur * 1.02, 0.1, L.lead);
          if (I > 0.65 && st.horns) brassNote(m - 12, tt, dur, 0.07, L.brass, 0.5);
        } else {
          brassNote(m, tt, dur, 0.1, L.lead, 0.55 + 0.45 * I);
          if (I > 0.7) strNote(m + 12, tt, dur, 0.05, L.lead);
        }
      }
    }
    // bass
    const bp = st.bass && BASS[st.bass];
    if (bp) for (let i = 0; i < bp.length; i++) { const n = bp[i]; if (n[0] === s) bassNote(cb.root2 + n[1], t, n[2] * sd * 0.9, 0.3, L.bass); }
    // low strings ostinato
    if (!busy && on('low')) switch (st.low) {
      case 'eighths': if ((s & 1) === 0) lowStr(cb.root3 + OST8[(s >> 1) & 3], t, sd * 1.6, (s & 3) === 0 ? 0.2 : 0.15, L.low, I); break;
      case 'gallop': if ((s & 3) !== 1) lowStr(cb.root3 + (s >= 8 && s < 12 ? 7 : 0), t, sd * 0.9, (s & 3) === 0 ? 0.22 : 0.15, L.low, I); break;
      case 'sixteenth': lowStr(cb.root3 + ((s & 7) === 2 || (s & 7) === 5 ? 12 : 0), t, sd * 0.8, (s & 3) === 0 ? 0.22 : 0.14, L.low, I); break;
      case 'pulse': if ((s & 3) === 0) lowStr(cb.root3, t, sd * 3, 0.14, L.low, 0.2); break;
    }
    // plucked arpeggio
    if (!busy && on('arp')) {
      const a = cb.arp;
      switch (st.arp) {
        case 'slow': if ((s & 1) === 0) pluck(a[ARP_SLOW[s >> 1]], t, 0.09, L.arp, 0.45); break;
        case 'eighths': if ((s & 1) === 0) pluck(a[ARP_8[(s >> 1) & 3]] + (bar & 1 ? 12 : 0), t, 0.08, L.arp, 0.3); break;
        case 'sixteenths': pluck(a[ARP_16[s]] + 12, t, (s & 3) === 0 ? 0.08 : 0.06, L.arp, 0.16); break;
        case 'sparse': if (s === 0 || s === 6 || s === 11) pluck(a[(s + bar) & 3] + 12, t, 0.06, L.arp, 0.6); break;
      }
    }
    // brass
    if (on('brass')) switch (st.brass) {
      case 'swell': if (s === 0 && (bar === 0 || bar === 4 || bar === 7)) chordBrass(t, 16 * sd, 0.07, true); break;
      case 'hero':
        if (s === 0) { if ((bar & 3) === 3) chordBrass(t, 16 * sd, 0.09, true); else chordBrass(t, 3 * sd, 0.09, false); }
        else if (s === 10 && (bar & 1)) chordBrass(t, 2 * sd, 0.08, false);
        break;
      case 'stabs': case 'boss': {
        if (st.brass === 'boss' && bar === 7) { if (s === 0) chordBrass(t, 16 * sd, 0.1, true); break; }
        const P = (bar & 1) ? STAB_B : STAB_A;
        for (let i = 0; i < P.length; i++) if (P[i][0] === s) chordBrass(t, P[i][1] * sd, 0.09, false);
        break;
      }
    }
    // drums
    const dp = st.drum && DR[st.drum];
    if (dp && on('drums')) {
      const last = bar === 7 && st.fills;
      let c = dp.k[s]; if (c !== '.') kick(t, c === 'x' ? 0.8 : 0.45, L.drums);
      if (last && s >= 12) tom(t, TOMS[s - 12], 0.5, L.drums);
      else if (!busy) {
        c = dp.h[s]; if (c === 'x' || (c === 'o' && I > 0.35)) hat(t, c === 'x' ? 0.12 : 0.06, L.drums, false);
        if (dp.hh && I > 0.6 && dp.hh[s] !== '.') hat(t, 0.045, L.drums, false);
      }
      c = dp.s[s]; if (c !== '.') snare(t, c === 'x' ? 0.42 : 0.18, L.drums);
      if (last && s >= 8 && s < 12) snare(t, 0.12 + (s - 8) * 0.06, L.drums);   // roll into the next section
      if (dp.tk && on('taiko')) {
        c = dp.tk[s]; if (c !== '.') taiko(t, 0.8, L.taiko, s === 0);
        c = dp.tk2[s]; if ((bar & 1) && c !== '.') taiko(t, c === 'x' ? 0.55 : 0.35, L.taiko, false);
      }
    }
  }
  function tick(t) {
    if (step === 0 || (urgent && (step & 3) === 0)) maybeSwitch(t);
    if (step === 0) barStart(t);
    if (!muted) playStep(t);
    if (++step >= 16) {
      step = 0;
      if (++bar >= 8) { bar = 0; secIdx++; const sq = ST[cur].seq; secName = sq[secIdx % sq.length]; }
    }
  }
  function pump() {
    if (!ready || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      if (nextT < now - 0.25) nextT = now + 0.05;     // fell behind (hidden tab): skip ahead instead of a burst
      let guard = 0;
      while (nextT < now + LOOKAHEAD && guard++ < 32) { tick(nextT); nextT += stepDur; }
    } catch (e) { logErr(e); }
  }
  // next 16th on the score grid (so stingers and accents land in time)
  function quant() {
    const now = ctx.currentTime + 0.03; let t = nextT;
    if (!(t > now)) return now;
    while (t - stepDur > now) t -= stepDur;
    return t;
  }
  function duck(g, depth, t, hold) {
    const p = g.gain; p.cancelScheduledValues(t); p.setTargetAtTime(depth, t, 0.04); p.setTargetAtTime(1, t + hold, 0.6);
  }

  // ---------------------------------------------------------------- stingers & musical accents
  function stinger(name) {
    if (!ready || muted) return false;
    const now = ctx.currentTime;
    if (lastSting[name] && now - lastSting[name] < 2) return true;
    lastSting[name] = now;
    const t = quant(), d = stingG;
    duck(duckS, 0.3, t, name === 'discover' ? 1.2 : 2.2);
    switch (name) {
      case 'victory': {      // D major fanfare (Picardy turn of the minor theme)
        [62, 66, 69].forEach((m, i) => brassNote(m, t + i * 0.13, 0.14, 0.15, d, 1));
        const T = t + 0.42;
        for (const m of [50, 62, 66, 69, 74]) brassNote(m, T, 1.5, m < 55 ? 0.13 : 0.11, d, 1);
        for (const m of [74, 78, 81]) strNote(m, T, 1.8, 0.06, d);
        taiko(T, 0.9, d, true); crash(T, 0.25, d); kick(T, 0.8, d);
        [74, 78, 81, 86, 90, 93].forEach((m, i) => pluck(m, T + 0.2 + i * 0.06, 0.05, d, 0.5));
        break;
      }
      case 'mission': {      // hit, then VI–VII–i swell
        for (const m of [38, 50, 57, 62, 65]) brassNote(m, t, 0.35, 0.12, d, 1);
        taiko(t, 1, d, true); boom(t, 0.7, d);
        const s1 = t + 0.55, s2 = s1 + 0.5, s3 = s2 + 0.5;
        for (const m of [58, 62, 65]) brassNote(m, s1, 0.5, 0.09, d, 0.7, true);
        for (const m of [60, 64, 67]) brassNote(m, s2, 0.5, 0.1, d, 0.8, true);
        for (let i = 0; i < 8; i++) snare(s1 + i * 0.125, 0.08 + i * 0.03, d);
        for (const m of [50, 62, 65, 69, 74]) brassNote(m, s3, 1.6, 0.11, d, 1);
        taiko(s3, 0.9, d, true); crash(s3, 0.25, d);
        break;
      }
      case 'fail': {
        for (const m of [50, 53, 57]) strNote(m, t, 1.0, 0.07, d, 0.2);
        for (const m of [46, 50, 53]) strNote(m, t + 0.9, 1.6, 0.07, d, 0.3);
        piano(74, t, 0.3, 0.11, d); piano(72, t + 0.3, 0.3, 0.1, d); piano(69, t + 0.6, 0.3, 0.1, d);
        piano(65, t + 0.9, 1.2, 0.09, d); piano(62, t + 0.9, 1.2, 0.07, d);
        taiko(t, 0.45, d, false);
        break;
      }
      case 'discover': {
        [65, 69, 72, 74, 77, 81, 84, 86].forEach((m, i) => pluck(m, t + i * 0.055, 0.07, d, 0.6));
        for (const m of [65, 69, 72, 76]) strNote(m, t + 0.1, 1.4, 0.045, d, 0.4);
        pluck(96, t + 0.5, 0.04, d, 1);
        break;
      }
      case 'levelup': {
        [62, 66, 69, 74, 78, 81].forEach((m, i) => pluck(m, t + i * 0.07, 0.08, d, 0.4));
        const T = t + 0.45;
        for (const m of [50, 62, 66, 69, 74]) brassNote(m, T, 1.2, 0.11, d, 1);
        crash(T, 0.22, d); taiko(T, 0.8, d, true);
        break;
      }
      default: return false;
    }
    return true;
  }
  function accent() {           // enemy down: a short in-key brass hit on the score grid
    if (!ready || muted) return;
    const t = quant(), r = cb.root3;
    brassNote(r, t, 0.25, 0.07, stingG, 1); brassNote(r + 7, t, 0.25, 0.06, stingG, 1); brassNote(r + 12, t, 0.25, 0.06, stingG, 1);
    taiko(t, 0.5, stingG, false);
  }
  function sparkle(pts) {       // trick: a few high plucks from the current chord
    if (!ready || muted) return;
    const t = quant(), a = cb.arp, n = pts > 400 ? 4 : 3;
    for (let i = 0; i < n; i++) pluck(a[(i + 1) & 3] + 24, t + i * stepDur, 0.045, stingG, 0.25);
  }

  // ---------------------------------------------------------------- sound effects
  const _cp = new THREE.Vector3(), _r = new THREE.Vector3(), _q = new THREE.Quaternion();
  function outAt(pos) {
    if (!pos || !ready) return sfxBus;
    const px = Array.isArray(pos) ? pos[0] : pos.x, py = Array.isArray(pos) ? pos[1] : pos.y, pz = Array.isArray(pos) ? pos[2] : pos.z;
    if (!isFinite(px) || !isFinite(py) || !isFinite(pz)) return sfxBus;
    G.camera.getWorldPosition(_cp); G.camera.getWorldQuaternion(_q);
    _r.set(1, 0, 0).applyQuaternion(_q);
    const dx = px - _cp.x, dy = py - _cp.y, dz = pz - _cp.z, dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    const g = ctx.createGain(); g.gain.value = clamp(6 / (6 + dist), 0.04, 1);
    if (panOK) {
      const p = ctx.createStereoPanner(); p.pan.value = clamp((dx * _r.x + dy * _r.y + dz * _r.z) / dist, -1, 1) * 0.8;
      g.connect(p); p.connect(sfxBus);
    } else g.connect(sfxBus);
    return g;
  }
  function sNoise(dest, t, dur, type, f0, f1, q, vol, attack = 0) {
    if (sfxV > MAX_SFX) return;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain(), v = Math.max(vol, 0.0002);
    if (attack > 0) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + attack); } else g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, attack + 0.01));
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
    sfxV++; s.onended = () => { sfxV--; };
  }
  function sTone(dest, t, dur, type, f0, f1, vol) {
    if (sfxV > MAX_SFX) return;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(Math.max(vol, 0.0002), t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
    sfxV++; o.onended = () => { sfxV--; };
  }
  // the same sound may arrive both as a direct call and as an event: play it once
  function gate(k, win = 0.06) {
    if (!ready) return false;
    const n = ctx.currentTime; if (lastS[k] !== undefined && n - lastS[k] < win) return false;
    lastS[k] = n; return true;
  }
  const audio = {
    at: pos => ready ? outAt(pos) : null,
    punch(strength = 0.6, pos) {
      if (!gate('punch')) return;
      const s = clamp(+strength || 0.6, 0, 1), t = ctx.currentTime, o = outAt(pos), pv = 0.9 + Math.random() * 0.2;
      sTone(o, t, 0.16, 'sine', 130 * pv, 42, 0.35 + 0.35 * s);                       // body thump
      sNoise(o, t, 0.12, 'lowpass', 1400, 250, 0.8, 0.3 + 0.2 * s);                   // flesh / cloth
      sNoise(o, t, 0.045 + 0.03 * s, 'bandpass', 2600 * pv, 1500, 1.4, 0.12 + 0.25 * s); // crack
      if (s > 0.7) sNoise(o, t + 0.01, 0.25, 'highpass', 3000, 6000, 0.7, 0.06 * s);  // sizzle on hard hits
      duck(duckX, 1 - 0.35 * s, t, 0.08);
    },
    impact(size = 0.5, pos) {
      if (!gate('impact', 0.05)) return;
      const s = clamp(+size || 0.5, 0, 1.5), m = Math.min(1, s), t = ctx.currentTime, o = outAt(pos);
      sTone(o, t, 0.3 + 0.5 * m, 'sine', 90, 28, 0.35 + 0.3 * m);
      sNoise(o, t, 0.25 + 0.4 * m, 'lowpass', 2200, 120, 0.7, 0.3 + 0.25 * m);
      const n = 2 + Math.round(2 * m);
      for (let i = 0; i < n; i++) sNoise(o, t + 0.04 + Math.random() * 0.25, 0.05, 'bandpass', 1500 + Math.random() * 2500, 800, 3, 0.05 + 0.04 * m);
      duck(duckX, 1 - 0.4 * m, t, 0.15);
    },
    enemyDown(pos) {
      if (!gate('down', 0.1)) return;
      const t = ctx.currentTime, o = outAt(pos);
      sTone(o, t, 0.5, 'sine', 70, 32, 0.45);
      sNoise(o, t, 0.35, 'lowpass', 900, 100, 0.8, 0.35);
      sTone(o, t + 0.18, 0.15, 'sine', 80, 40, 0.2);                                   // bounce
      sNoise(o, t + 0.18, 0.1, 'lowpass', 700, 150, 0.8, 0.12);
      accent();
    },
    dodge(pos) {
      if (!gate('dodge', 0.1) || sfxV > MAX_SFX) return;
      const t = ctx.currentTime, o = outAt(pos);
      const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = 1.5;
      b.frequency.setValueAtTime(500, t); b.frequency.exponentialRampToValueAtTime(2800, t + 0.12); b.frequency.exponentialRampToValueAtTime(700, t + 0.32);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.32, t + 0.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      s.connect(b); b.connect(g);
      if (panOK) {
        const p = ctx.createStereoPanner(); p.pan.setValueAtTime(-0.7, t); p.pan.linearRampToValueAtTime(0.7, t + 0.3);
        g.connect(p); p.connect(o);
      } else g.connect(o);
      s.start(t, Math.random()); s.stop(t + 0.4);
      sfxV++; s.onended = () => { sfxV--; };
    },
    spiderSense() {
      if (!gate('sense', 0.8)) return;
      const t = ctx.currentTime;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.08, t + 0.05); g.gain.setTargetAtTime(0, t + 0.45, 0.12);
      const trem = ctx.createGain(); trem.gain.value = 0.5; trem.connect(g); g.connect(sfxBus);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 22; const lg = ctx.createGain(); lg.gain.value = 0.5;
      lfo.connect(lg); lg.connect(trem.gain); lfo.start(t); lfo.stop(t + 1);
      for (const f of [2637, 2794, 3520, 4186]) {
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 1.02, t + 0.8);
        o.connect(trem); o.start(t); o.stop(t + 1);
      }
      sTone(sfxBus, t, 0.25, 'sine', 70, 55, 0.25);             // heartbeat underneath
      sTone(sfxBus, t + 0.22, 0.25, 'sine', 66, 50, 0.18);
      if (ready && !muted) duck(duckS, 0.55, t, 0.5);
    },
    pickup(pos) {
      if (!gate('pickup', 0.08)) return;
      const t = ctx.currentTime, o = outAt(pos);
      [1046, 1318, 1568, 2093].forEach((f, i) => sTone(o, t + i * 0.04, 0.25, 'triangle', f, f, 0.08));
      sNoise(o, t, 0.3, 'highpass', 6000, 9000, 0.7, 0.04);
    },
    ui() {
      if (!gate('ui', 0.04)) return;
      const t = ctx.currentTime;
      sTone(sfxBus, t, 0.05, 'sine', 1500, 1100, 0.07);
      sTone(sfxBus, t, 0.03, 'triangle', 2400, 2400, 0.03);
    }
  };

  // richer web sounds and orchestral win/fail: wrap the page's sfx (falls back to the originals until ready)
  const orig = { thwip: sfx.thwip, attach: sfx.attach, win: sfx.win, fail: sfx.fail };
  sfx.thwip = function () {
    if (!ready) return orig.thwip.call(sfx);
    const t = ctx.currentTime, p = 0.9 + Math.random() * 0.2;
    sNoise(sfxBus, t, 0.15, 'bandpass', 5200 * p, 1100, 2.2, 0.36);
    sNoise(sfxBus, t, 0.05, 'highpass', 6000, 9000, 0.7, 0.12);
    sTone(sfxBus, t, 0.08, 'triangle', 2100 * p, 650, 0.05);
    sTone(sfxBus, t, 0.06, 'sine', 240, 90, 0.08);
  };
  sfx.attach = function () {
    if (!ready) return orig.attach.call(sfx);
    const t = ctx.currentTime, p = 0.95 + Math.random() * 0.1;
    sTone(sfxBus, t, 0.14, 'sine', 160, 65, 0.32);
    sNoise(sfxBus, t, 0.03, 'bandpass', 1800, 900, 2, 0.12);
    sTone(sfxBus, t + 0.005, 0.3, 'triangle', 330 * p, 290 * p, 0.045);      // taut-line twang
  };
  sfx.win = function () { if (ready && !muted && stinger('victory')) return; return orig.win.call(sfx); };
  sfx.fail = function () { if (ready && !muted && stinger('fail')) return; return orig.fail.call(sfx); };

  // ---------------------------------------------------------------- ambience (a few long-running noise loops)
  let cityG, trafG, waveG, windG, windF;
  let trafT = 0, trafLvl = 0.5, coastT = 0, waterFrac = 0, gust = 0.3, gustTo = 0.3, gustT = 0, gullT = 4;
  const WOFF = [[0, 0], [70, 0], [-70, 0], [0, 70], [0, -70]];
  function setupAmbience() {
    ambBus = ctx.createGain(); ambBus.gain.value = 1; ambBus.connect(sfx.master);
    cityG = ctx.createGain(); cityG.gain.value = 0; cityG.connect(ambBus);
    loopSrc(brownBuf, mkFilt('lowpass', 240, 0.5, cityG));
    trafG = ctx.createGain(); trafG.gain.value = 0; trafG.connect(ambBus);
    loopSrc(noiseBuf, mkFilt('bandpass', 750, 0.5, trafG));
    waveG = ctx.createGain(); waveG.gain.value = 0; waveG.connect(ambBus);
    const waveMod = ctx.createGain(); waveMod.gain.value = 0.55; waveMod.connect(waveG);
    loopSrc(brownBuf, mkFilt('lowpass', 620, 0.5, waveMod));
    const surf = ctx.createGain(); surf.gain.value = 0.1; surf.connect(waveMod);
    loopSrc(noiseBuf, mkFilt('bandpass', 2600, 0.4, surf));
    for (const [f, a] of [[0.085, 0.32], [0.19, 0.13]]) {        // two slow LFOs = irregular swells
      const o = ctx.createOscillator(); o.frequency.value = f; const g = ctx.createGain(); g.gain.value = a;
      o.connect(g); g.connect(waveMod.gain); o.start();
    }
    windG = ctx.createGain(); windG.gain.value = 0; windG.connect(ambBus);
    windF = mkFilt('bandpass', 450, 0.9, windG);
    loopSrc(noiseBuf, windF);
  }
  function sampleWater(x, z) {
    if (!G.groundY) return 0;
    const W = G.W !== undefined ? G.W : -1; let n = 0;
    for (let i = 0; i < 5; i++) { const o = WOFF[i]; if (G.groundY(x + o[0], z + o[1]) <= W + 0.05) n++; }
    return n / 5;
  }
  function gull(vol) {
    const t = ctx.currentTime, n = 2 + (Math.random() * 3 | 0), base = 1300 + Math.random() * 500;
    const out = ctx.createGain(); out.gain.value = vol;
    if (panOK) { const p = ctx.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8; out.connect(p); p.connect(ambBus); } else out.connect(ambBus);
    const bp = mkFilt('bandpass', 2200, 1.2, out);
    let s = t;
    for (let i = 0; i < n; i++) {
      const d = 0.16 + Math.random() * 0.1;
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(base * 0.8, s); o.frequency.linearRampToValueAtTime(base * 1.25, s + d * 0.3); o.frequency.linearRampToValueAtTime(base * 0.7, s + d);
      const g = ctx.createGain(); g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(1, s + 0.02); g.gain.linearRampToValueAtTime(0, s + d);
      o.connect(g); g.connect(bp); o.start(s); o.stop(s + d + 0.02);
      s += d + 0.06 + Math.random() * 0.1;
    }
  }
  function ambience(dt) {
    const now = ctx.currentTime, p = G.pBody.position, x = p.x, y = p.y, z = p.z, k = G.playing ? 1 : 0.45;
    // city hum + passing traffic
    const dx = Math.max(-560 - x, 0, x + 60), dz = Math.max(Math.abs(z) - 360, 0);
    const city = clamp(1 - Math.sqrt(dx * dx + dz * dz) / 320, 0, 1) * clamp(1.2 - y / 220, 0.25, 1);
    trafT -= dt; if (trafT < 0) { trafLvl = 0.25 + Math.random() * 0.75; trafT = 1.2 + Math.random() * 3; }
    cityG.gain.setTargetAtTime(city * 0.09 * k, now, 0.8);
    trafG.gain.setTargetAtTime(city * 0.045 * trafLvl * k, now, 0.9);
    // waves near the harbour and any coast (water sampled around the player once a second)
    coastT -= dt; if (coastT < 0) { coastT = 1; waterFrac = sampleWater(x, z); }
    const harbor = clamp((-430 - z) / 80, 0, 1) * (x > -700 && x < 400 ? 1 : 0);
    const low = clamp(1 - (y - 4) / 90, 0, 1);
    const wave = Math.max(waterFrac, harbor) * low;
    waveG.gain.setTargetAtTime(wave * 0.15 * k, now, 1.0);
    // gusty wind high up
    gustT -= dt; if (gustT < 0) { gustTo = Math.random(); gustT = 1.5 + Math.random() * 3.5; }
    gust += (gustTo - gust) * Math.min(1, dt * 0.8);
    const hi = clamp((y - 100) / 150, 0, 1);
    windG.gain.setTargetAtTime(hi * (0.03 + 0.09 * gust) * k, now, 0.5);
    windF.frequency.setTargetAtTime(320 + 520 * gust + 200 * hi, now, 0.6);
    if (G.playing && wave > 0.35 && y < 70 && (harbor > 0.3 || waterFrac > 0.5)) {
      gullT -= dt; if (gullT < 0) { gullT = 5 + Math.random() * 11; gull(0.025 + 0.025 * wave); }
    }
  }

  // ---------------------------------------------------------------- state logic
  function computeState(dt) {
    if (!G.playing) return 'menu';
    if (manual) return manual;
    if (G.combat && G.combat.inCombat) return 'combat';
    const v = G.pBody.velocity, spd = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
    speed = spd;
    let webbed = false; const hl = G.handList;
    if (hl) for (let i = 0; i < hl.length; i++) { const w = hl[i].web; if (w && w.state === 'attached') webbed = true; }
    if (spd > 16 || (webbed && spd > 9)) swingHold = 5; else swingHold -= dt;
    if (spd < 1.5 && !webbed) idleT += dt; else idleT = 0;
    if (swingHold > 0) return 'swing';
    if (idleT > 35) return 'calm';
    return 'explore';
  }
  function autoIntensity() {
    switch (cur) {
      case 'swing': return 0.2 + 0.8 * clamp((speed - 9) / 30, 0, 1);
      case 'explore': return clamp((speed - 3) / 25, 0, 1) * 0.7;
      case 'combat': return 0.6 + 0.4 * clamp(speed / 20, 0, 1);
      case 'boss': return 0.9;
      default: return 0.3;
    }
  }
  function updateState(dt) {
    const want = computeState(dt);
    if (want !== pending) { pending = want; if (ST[want].fam !== ST[cur].fam) urgent = true; }
    const target = manualI != null ? manualI : autoIntensity();
    intensity += (target - intensity) * Math.min(1, dt * 0.7);
  }

  function setMuted(b) {
    muted = !!b;
    try { localStorage.setItem('spindel-music', muted ? 'off' : 'on'); } catch (e) { /* storage blocked */ }
    if (ready) { const t = ctx.currentTime; musicOut.gain.cancelScheduledValues(t); musicOut.gain.setTargetAtTime(muted ? 0 : MUSIC_VOL, t, 0.3); }
  }

  // ---------------------------------------------------------------- setup (lazy: sfx.ctx appears on the first gesture)
  function setup() {
    ctx = sfx.ctx; noiseBuf = sfx.noiseBuf;
    const sr = ctx.sampleRate;
    panOK = typeof ctx.createStereoPanner === 'function';
    brownBuf = ctx.createBuffer(1, sr * 4, sr);
    { const d = brownBuf.getChannelData(0); let last = 0; for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; } }
    // music chain: layers -> stinger duck -> sfx duck -> bus -> compressor -> makeup -> music volume -> sfx.master
    musicOut = ctx.createGain(); musicOut.gain.value = muted ? 0 : MUSIC_VOL; musicOut.connect(sfx.master);
    const makeup = ctx.createGain(); makeup.gain.value = 1.8; makeup.connect(musicOut);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.25;
    comp.connect(makeup);
    bus = ctx.createGain(); bus.connect(comp);
    duckX = ctx.createGain(); duckX.connect(bus);
    duckS = ctx.createGain(); duckS.connect(duckX);
    conv = ctx.createConvolver(); conv.buffer = makeIR(sr);
    const rev = ctx.createGain(); rev.gain.value = 0.8; conv.connect(rev); rev.connect(bus);
    for (const k of LAYERS) {
      const g = ctx.createGain(); g.gain.value = 0; g.connect(duckS);
      if (SEND[k]) { const s = ctx.createGain(); s.gain.value = SEND[k]; g.connect(s); s.connect(conv); }
      L[k] = g;
    }
    stingG = ctx.createGain(); stingG.gain.value = 0.9; stingG.connect(bus);
    { const s = ctx.createGain(); s.gain.value = 0.45; stingG.connect(s); s.connect(conv); }
    sfxBus = ctx.createGain(); sfxBus.gain.value = 1; sfxBus.connect(sfx.master);
    // shared vibrato for strings and choir
    const vib = ctx.createOscillator(); vib.frequency.value = 5.3; vibG = ctx.createGain(); vibG.gain.value = 9; vib.connect(vibG); vib.start();
    // warm string pad: 4 voices x 2 detuned saws -> one lowpass, breathing slowly
    padF = ctx.createBiquadFilter(); padF.type = 'lowpass'; padF.frequency.value = 900; padF.Q.value = 0.6; padF.connect(L.pad);
    const padIn = ctx.createGain(); padIn.gain.value = 0.045; padIn.connect(padF);
    for (let i = 0; i < 8; i++) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 146.8;
      o.detune.value = (i % 2 ? 7 : -7) + (Math.random() * 4 - 2); o.connect(padIn); o.start(); padO.push(o);
    }
    { const o = ctx.createOscillator(); o.frequency.value = 0.11; const g = ctx.createGain(); g.gain.value = 180; o.connect(g); g.connect(padF.frequency); o.start(); }
    // choir "aah": saws through three vowel formants
    const choirIn = ctx.createGain(); choirIn.gain.value = 0.3;
    const choirSum = ctx.createGain(); choirSum.connect(L.choir);
    for (const [f, q, a] of [[800, 7, 1], [1150, 8, 0.55], [2900, 10, 0.25]]) {
      const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q;
      const g = ctx.createGain(); g.gain.value = a; choirIn.connect(b); b.connect(g); g.connect(choirSum);
    }
    for (let i = 0; i < 6; i++) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 293.7;
      o.detune.value = (i % 2 ? 8 : -8); vibG.connect(o.detune); o.connect(choirIn); o.start(); choirO.push(o);
    }
    setupAmbience();
    // start the score in the right state right away
    cur = pending = computeState(0);
    stepDur = 15 / ST[cur].bpm; secName = ST[cur].seq[0]; step = bar = secIdx = 0;
    nextT = ctx.currentTime + 0.1;
    ready = true;
    applyLevels(ctx.currentTime, 0.8);
    setInterval(pump, 25);
  }

  // ---------------------------------------------------------------- public API
  G.music = {
    setState(s) { if (s == null || s === 'auto') manual = null; else if (ST[s]) manual = s; },
    setIntensity(v) { manualI = v == null ? null : clamp(+v || 0, 0, 1); },
    stinger,
    setMuted,
    get muted() { return muted; },
    get state() { return cur; },
    get intensity() { return intensity; }
  };
  G.audio = audio;

  // ---------------------------------------------------------------- events
  G.on('punch', d => audio.punch(d && d.strength != null ? d.strength : 0.6));
  G.on('kick', () => audio.punch(0.9));
  G.on('dodge', () => audio.dodge());
  G.on('enemyDown', () => audio.enemyDown());
  G.on('playerHit', d => audio.impact(clamp((d && d.damage ? d.damage : 10) / 25, 0.3, 1)));
  G.on('combatEnd', () => { if (manual === 'combat' || manual === 'boss') manual = null; });
  G.on('missionStart', () => stinger('mission'));
  G.on('missionEnd', d => { manual = null; stinger(d && d.success === false ? 'fail' : 'victory'); });
  G.on('trick', d => sparkle(d && d.pts ? d.pts : 100));

  // ---------------------------------------------------------------- per frame
  let prevM = false, ambAcc = 0, levelAcc = 0;
  G.onFrame(dt => {
    if (!ready) {
      if (failed || !sfx.ctx || !sfx.master || !sfx.noiseBuf) return;
      try { setup(); } catch (e) { failed = true; console.warn('audio.js: setup failed', e); }
      return;
    }
    try {
      // M toggles music (G.keys only records keys while playing on desktop)
      const m = !!(G.keys && G.keys.KeyM);
      if (m && !prevM) { setMuted(!muted); if (G.popup) G.popup(muted ? 'Musik av' : 'Musik på', 'M = musik av/på'); }
      prevM = m;
      const d = Math.min(dt || 0.016, 0.1);
      updateState(d);
      pump();
      levelAcc += d; if (levelAcc > 0.25) { levelAcc = 0; applyLevels(ctx.currentTime, 0.6); }
      ambAcc += d; if (ambAcc > 0.12) { ambience(ambAcc); ambAcc = 0; }
    } catch (e) { logErr(e); }
  });
}
