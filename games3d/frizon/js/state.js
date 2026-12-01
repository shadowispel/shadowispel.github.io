// Shared game state. Modules attach their stuff here to avoid circular imports.
export const G = {
  scene: null, camera: null, renderer: null,
  quality: 'medium', Q: null,
  time: 10, night: 0,          // hour of day, night factor 0..1
  paused: true, started: false, dt: 0, now: 0,
  keys: {}, mouse: { dx: 0, dy: 0, left: false, right: false },
  touch: false, axis: null,    // touch controls active; analogue stick { x, y } in -1..1 (null without touch)
  player: null,
  vehicles: [], peds: [], pickups: [],
  camYaw: 0, camPitch: 0.25,
  wanted: 0,
  // function hooks filled in by modules
  fx: null, audio: null, hud: null, police: null,
};

export const QUALITY = {
  low:    { pr: 0.75, shadow: 0,    veg: 520,  far: 1500, peds: 22, traffic: 12,  active: 260 },
  medium: { pr: 1.0,  shadow: 1024, veg: 800,  far: 2300, peds: 38, traffic: 20, active: 330 },
  high:   { pr: 1.5,  shadow: 2048, veg: 1300, far: 3400, peds: 55, traffic: 28, active: 420 },
  ultra:  { pr: 1.5,  shadow: 2048, veg: 1300, far: 3400, peds: 55, traffic: 28, active: 420 },   // touch only: the high preset rendered at the screen's full resolution
};
