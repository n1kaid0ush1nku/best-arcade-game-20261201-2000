// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const DRONE = {
  radius: 18,
  accel: 2400,
  maxSpeed: 340,
  drag: 0.86,
  invulnerable: 2.0,
  /** How far the tractor beam reaches, in pixels. */
  beamRange: 260,
  /** The pull the beam applies to a caught core, in pixels per second squared. */
  beamPull: 1500,
  /** Half-angle of the beam cone, in radians. */
  beamHalfAngle: 0.55,
};

export const LIVES = 3;

/** A glowing salvage core: the thing you collect. */
export const CORE = {
  radius: 13,
  /** Drift speed of a free core, in pixels per second. */
  drift: 34,
  basePoints: 10,
  /** A gold core is rare and worth five times a plain one. */
  goldChance: 0.12,
  goldMultiplier: 5,
};

/** A drifting mine: touching one costs a life and breaks the combo. */
export const MINE = {
  radius: 20,
  drift: 46,
  /** Spikes drawn around the mine. */
  spikes: 8,
  /** How close a core must be to a mine at pickup for the danger bonus. */
  dangerRadius: 130,
  /** The danger bonus adds half the core's value again. */
  dangerBonus: 0.5,
};

/** Chained pickups inside this window raise the combo multiplier. */
export const COMBO = { window: 2.5, max: 5, stepSeconds: 2.5 };

/** Wave N (1-based) spawns this many cores and mines, then the next wave begins. */
export const WAVE = {
  cores: (wave) => 5 + wave * 2,
  mines: (wave) => 2 + wave,
  /** Extra drift speed per wave, in pixels per second. */
  driftPerWave: 9,
  /** Points for clearing a wave, times the wave number. */
  clearBonus: 100,
  max: 12,
};

/** How many drifting things can exist at once; the pools are allocated once, at boot. */
export const POOL_SIZE = 96;

export const PALETTE = {
  backdrop: '#05070f',
  field: '#0a0e1e',
  nebulaA: '#131a33',
  nebulaB: '#1a1230',
  grid: '#141c36',
  drone: '#5ef2d6',
  droneDark: '#1d8f7d',
  beam: '#8ff5e2',
  core: '#ffd94d',
  coreGold: '#ff9d2e',
  mine: '#ff4d5e',
  mineRing: '#ff8a5c',
  panel: '#10182e',
  panelEdge: '#2c3a5e',
  text: '#eef4ff',
  muted: '#93a1c4',
  danger: '#ff4d5e',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'starlight-salvage.best';
