// Tiny synthesized sound engine (WebAudio) – no audio files needed.
let ctx = null, master, noiseBuf, eng = null, siren = null, rotor = null, muted = false;

export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
  master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // engine: two saws through a lowpass
  const g = ctx.createGain(); g.gain.value = 0; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
  const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(); o1.type = 'sawtooth'; o2.type = 'square'; o1.connect(f); o2.connect(f); f.connect(g); g.connect(master); o1.start(); o2.start();
  eng = { g, f, o1, o2 };
  // siren
  const sg = ctx.createGain(); sg.gain.value = 0; const so = ctx.createOscillator(); so.type = 'triangle'; const lfo = ctx.createOscillator(), lg = ctx.createGain();
  lfo.frequency.value = 0.7; lg.gain.value = 260; lfo.connect(lg); lg.connect(so.frequency); so.frequency.value = 880; so.connect(sg); sg.connect(master); so.start(); lfo.start();
  siren = { g: sg };
  // rotor / wind: looped noise with amplitude chop
  const rg = ctx.createGain(); rg.gain.value = 0; const rs = ctx.createBufferSource(); rs.buffer = noiseBuf; rs.loop = true; const rf = ctx.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 320;
  const chop = ctx.createGain(), cl = ctx.createOscillator(), cg = ctx.createGain(); cl.type = 'sawtooth'; cl.frequency.value = 13; cg.gain.value = 0.5; chop.gain.value = 0.5; cl.connect(cg); cg.connect(chop.gain);
  rs.connect(rf); rf.connect(chop); chop.connect(rg); rg.connect(master); rs.start(); cl.start();
  rotor = { g: rg, cl, cg, rf };
}
// ambience: city hum, birds by day, crickets by night
let ambT = 0;
export function updateAmbience(dt, o) {
  if (!ctx) return; ambT -= dt; if (ambT > 0) return;
  if (o.rain > 0.3 && o.city <= 0.3) { ambT = 1; return; }   // no birdsong or crickets in the rain
  if (o.city > 0.3) { ambT = 0.6 + Math.random() * 1.8; if (Math.random() < 0.5) noise(1.6, 180, 0.05 * o.city, 'lowpass'); else if (Math.random() < 0.25) sfx.horn(60 + Math.random() * 60); }
  else if (o.night > 0.5) { ambT = 0.25 + Math.random() * 0.5; for (let i = 0; i < 3; i++) setTimeout(() => tone(4200, 4100, 0.035, 0.02, 'sine'), i * 55); }
  else { ambT = 0.5 + Math.random() * 2.5; const f = 1800 + Math.random() * 2200, n = 1 + (Math.random() * 4 | 0); for (let i = 0; i < n; i++) setTimeout(() => tone(f, f * (0.75 + Math.random() * 0.6), 0.09, 0.035, 'sine'), i * 110); }
}
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.5; }
export const isMuted = () => muted;
export function suspendAudio(s) { if (ctx) s ? ctx.suspend() : ctx.resume(); }

function noise(dur, freq, vol, type = 'lowpass', q = 1) {
  if (!ctx || vol <= 0.005) return;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 0.7 + Math.random() * 0.6;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(), t = ctx.currentTime; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.5, dur + 0.05);
}
function tone(f0, f1, dur, vol, type = 'sine') {
  if (!ctx || vol <= 0.005) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime; o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}
const att = d => Math.max(0, 1 - d / 160) ** 2;   // distance attenuation
export const sfx = {
  shot(kind, dist = 0) { const v = att(dist); if (kind === 'sniper') { noise(0.5, 1800, 1.0 * v); tone(130, 40, 0.35, 0.7 * v); noise(1.2, 300, 0.25 * v); } else if (kind === 'smg') { noise(0.07, 3800, 0.42 * v); tone(380, 120, 0.05, 0.28 * v); } else if (kind === 'shotgun') { noise(0.28, 1400, 0.9 * v); tone(160, 50, 0.2, 0.5 * v); } else if (kind === 'rifle') { noise(0.14, 2600, 0.6 * v); tone(220, 70, 0.1, 0.4 * v); } else if (kind === 'rocket') { noise(0.6, 900, 0.6 * v, 'bandpass'); } else { noise(0.1, 3200, 0.5 * v); tone(300, 90, 0.08, 0.35 * v); } },
  boom(dist = 0) { const v = Math.max(0, 1 - dist / 500); noise(1.3, 380, 1.4 * v); tone(90, 28, 0.9, 0.9 * v); },
  rumble(power = 1, dist = 0) { const v = Math.min(1, power) * Math.max(0, 1 - dist / 700); noise(2.6, 170, 1.3 * v); tone(55, 24, 2.2, 0.9 * v); noise(1.2, 900, 0.35 * v); },
  crash(power, dist = 0) { const v = Math.min(1, power) * att(dist); noise(0.25, 900, 0.8 * v); tone(120, 50, 0.15, 0.4 * v, 'square'); },
  punch() { noise(0.08, 500, 0.6); tone(140, 60, 0.08, 0.5); },
  pickup() { tone(660, 1320, 0.18, 0.3, 'triangle'); },
  door() { noise(0.07, 700, 0.4); },
  hurt() { tone(220, 110, 0.15, 0.25, 'sawtooth'); },
  step(run) { noise(0.05, run ? 900 : 650, run ? 0.16 : 0.09, 'bandpass', 1.5); },
  horn(dist = 0) { const v = att(dist); tone(415, 410, 0.45, 0.22 * v, 'square'); tone(520, 515, 0.45, 0.18 * v, 'square'); },
  hit() { noise(0.05, 320, 0.5); tone(180, 90, 0.06, 0.3); },
  ping(dist = 0) { const v = att(dist); tone(2400 + Math.random() * 1800, 1500, 0.09, 0.12 * v, 'triangle'); noise(0.04, 5000, 0.2 * v, 'highpass'); },
  thud(dist = 0) { noise(0.06, 700, 0.25 * att(dist)); },
  magOut() { noise(0.05, 1800, 0.25, 'bandpass', 3); tone(500, 300, 0.04, 0.1, 'square'); },
  magIn() { noise(0.06, 1200, 0.3, 'bandpass', 3); tone(260, 420, 0.05, 0.14, 'square'); },
  rack() { noise(0.07, 2600, 0.3, 'bandpass', 2); setTimeout(() => noise(0.07, 2000, 0.34, 'bandpass', 2), 110); },
  shell() { tone(700, 500, 0.04, 0.1, 'square'); noise(0.04, 1500, 0.2, 'bandpass', 3); },
  dry() { tone(1200, 900, 0.02, 0.12, 'square'); },
  casing() { setTimeout(() => tone(5200 + Math.random() * 1500, 4000, 0.05, 0.03, 'sine'), 380 + Math.random() * 200); },
  swish() { noise(0.16, 1400, 0.22, 'bandpass', 1.2); },
  wheel() { tone(520, 620, 0.03, 0.06, 'sine'); },
  click() { tone(900, 700, 0.03, 0.15, 'square'); },
  star() { tone(520, 780, 0.12, 0.25, 'square'); },
  // the train (js/train.js): two-tone horn heard far away, station chime, rail joints
  trainHorn(dist = 0) { const v = Math.max(0, 1 - dist / 900) ** 1.5; tone(392, 390, 0.75, 0.2 * v, 'sawtooth'); tone(311, 309, 0.75, 0.12 * v, 'square'); setTimeout(() => { tone(330, 328, 1.0, 0.2 * v, 'sawtooth'); tone(262, 260, 1.0, 0.12 * v, 'square'); }, 650); },
  chime(dist = 0) { const v = Math.max(0, 1 - dist / 200); [784, 659, 523].forEach((f, i) => setTimeout(() => tone(f, f, 0.6, 0.12 * v, 'sine'), i * 380)); },
  clack(vol = 0.4) { noise(0.05, 1300, vol * 0.5, 'bandpass', 2); setTimeout(() => noise(0.05, 1100, vol * 0.45, 'bandpass', 2), 95); },
};
// thunder (js/weather.js, already delayed by the distance): a crack when close, then a long low rumble
function longNoise(dur, freq, vol, delay = 0) {
  if (!ctx || vol <= 0.005) return;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.playbackRate.value = 0.5 + Math.random() * 0.3;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq; const g = ctx.createGain(), t = ctx.currentTime + delay;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.12 + delay * 0.5); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  f.frequency.setValueAtTime(freq * 1.6, t); f.frequency.exponentialRampToValueAtTime(freq * 0.6, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.1);
}
sfx.thunder = (dist = 1000) => {
  const v = Math.max(0.18, Math.min(1, 1.25 - dist / 2600));
  if (dist < 700) { noise(0.25, 2600, 0.55 * v, 'bandpass', 0.8); tone(90, 40, 0.4, 0.4 * v, 'sawtooth'); }
  longNoise(2.8 + dist / 900, dist < 700 ? 320 : 190, 0.9 * v, 0.05); longNoise(2 + dist / 1200, 110, 0.7 * v, 0.4 + Math.random() * 0.4);
};
// rain and wind loops (js/weather.js, every frame): muffled inside a room
let wxA = null;
export function weatherAudio(rain, wind, inside) {
  if (!ctx) return;
  if (!wxA) {
    const mk = (type, freq, q) => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(master); s.start(); return { f, g }; };
    wxA = { r: mk('lowpass', 5000, 0.4), w: mk('lowpass', 360, 1.4) };
  }
  if (!wxA.on && rain < 0.01 && wind < 0.01) return; wxA.on = rain >= 0.01 || wind >= 0.01;
  const t = ctx.currentTime;
  wxA.r.g.gain.setTargetAtTime(Math.min(1, rain * 1.2) * (inside ? 0.05 : 0.16), t, 0.4); wxA.r.f.frequency.setTargetAtTime(inside ? 700 : 5000, t, 0.3);
  wxA.w.g.gain.setTargetAtTime(Math.min(1, wind) ** 2 * (inside ? 0.03 : 0.14), t, 0.6); wxA.w.f.frequency.setTargetAtTime(260 + 180 * Math.sin(t * 0.37) + 90 * Math.sin(t * 1.13), t, 0.5);
}
// rolling rumble of a train nearby (or the one you ride): a looped noise, louder and brighter with speed
let rail = null;
export function railSound(vol, speed) {
  if (!ctx) return;
  if (!rail) { const g = ctx.createGain(); g.gain.value = 0; const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 200; s.connect(f); f.connect(g); g.connect(master); s.start(); rail = { g, f }; }
  const t = ctx.currentTime; rail.g.gain.setTargetAtTime(vol * 0.55, t, 0.25); rail.f.frequency.setTargetAtTime(140 + speed * 9, t, 0.25);
}
// continuous sounds; call every frame
export function updateAudio(o) {
  if (!ctx) return; const t = ctx.currentTime;
  const ev = o.engine;   // 0..1 or -1 (off)
  eng.g.gain.setTargetAtTime(ev < 0 ? 0 : 0.07 + ev * 0.07, t, 0.08);
  if (ev >= 0) { const f = o.boat ? 58 + ev * 150 : (o.bike ? 70 : 48) + ev * (o.bike ? 190 : 130); eng.o1.frequency.setTargetAtTime(f, t, 0.05); eng.o2.frequency.setTargetAtTime(f * (o.boat ? 1.5 : 0.5), t, 0.05); eng.f.frequency.setTargetAtTime((o.boat ? 650 : 350) + ev * (o.boat ? 2400 : 1400), t, 0.05); }   // outboard: higher, raspier buzz
  siren.g.gain.setTargetAtTime(o.siren * 0.07, t, 0.2);
  rotor.g.gain.setTargetAtTime(o.rotor * 0.5 + o.wind * 0.25, t, 0.15);
  rotor.cg.gain.setTargetAtTime(o.rotor > 0.01 ? 0.5 : 0, t, 0.1); rotor.cl.frequency.setTargetAtTime(o.prop ? 38 : 13, t, 0.1); rotor.rf.frequency.setTargetAtTime(o.rotor > 0.01 ? 320 : 700, t, 0.1);
}
