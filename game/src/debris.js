// The debris field: glowing salvage cores to collect, drifting mines to dodge, and the
// waves that escalate them. It owns the score, the combo multiplier, the lives and the
// wave number, and reports what happened as bit flags so the caller can react (sounds,
// announcements) without this file knowing about screens or audio.

import { COMBO, CORE, DRONE, FIELD, MINE, POOL_SIZE, WAVE } from './config.js';
import { randomAngle, randomRange, ringAngle } from './random.js';

export const KIND_CORE = 0;
export const KIND_MINE = 1;

export const EVENT_PICKUP = 1;
export const EVENT_GOLD = 2;
export const EVENT_DANGER = 4;
export const EVENT_HIT = 8;
export const EVENT_WAVE = 16;
export const EVENT_OVER = 32;

function distanceSquared(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function createDebrisField(random, drone) {
  const ship = drone.drone;
  const cores = [];
  const mines = [];
  for (let index = 0; index < POOL_SIZE; index += 1) {
    cores.push({ active: false, gold: false, x: 0, y: 0, vx: 0, vy: 0, spin: 0, angle: 0, caught: false });
    mines.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, pulse: 0 });
  }
  // Floating "+120" texts the renderer draws; they are game state, not decoration.
  const popups = [];
  for (let index = 0; index < 24; index += 1) {
    popups.push({ active: false, x: 0, y: 0, text: '', life: 0, color: '#ffffff' });
  }
  const state = {
    cores,
    mines,
    popups,
    score: 0,
    lives: 3,
    wave: 1,
    combo: 1,
    comboTimer: 0,
    coresLeft: 0,
    elapsed: 0,
    waveClearAt: -1,
  };

  function reset(lives) {
    for (const core of cores) core.active = false;
    for (const mine of mines) mine.active = false;
    for (const popup of popups) popup.active = false;
    state.score = 0;
    state.lives = lives;
    state.wave = 1;
    state.combo = 1;
    state.comboTimer = 0;
    state.elapsed = 0;
    state.waveClearAt = -1;
    spawnWave(1);
  }

  function freeCore() {
    for (let index = 0; index < cores.length; index += 1) if (!cores[index].active) return cores[index];
    return null;
  }

  function freeMine() {
    for (let index = 0; index < mines.length; index += 1) if (!mines[index].active) return mines[index];
    return null;
  }

  function freePopup() {
    for (let index = 0; index < popups.length; index += 1) if (!popups[index].active) return popups[index];
    return popups[0];
  }

  function addPopup(x, y, text, color) {
    const popup = freePopup();
    popup.active = true;
    // Keep popups below the HUD strip so a score popup never covers SCORE or LIVES.
    popup.x = Math.min(FIELD.width - 60, Math.max(60, x));
    popup.y = Math.max(76, y);
    popup.text = text;
    popup.life = 1.1;
    popup.color = color;
  }

  /** A spot away from the drone and away from other mines, so nothing spawns on the player. */
  function spawnSpot(minDistanceFromDrone) {
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const x = 50 + random() * (FIELD.width - 100);
      const y = 90 + random() * (FIELD.height - 140);
      if (distanceSquared(x, y, ship.x, ship.y) < minDistanceFromDrone * minDistanceFromDrone) continue;
      let crowded = false;
      for (const mine of mines) {
        if (mine.active && distanceSquared(x, y, mine.x, mine.y) < 90 * 90) { crowded = true; break; }
      }
      if (!crowded) return { x, y };
    }
    return { x: 60 + random() * (FIELD.width - 120), y: 100 + random() * (FIELD.height - 160) };
  }

  function driftSpeed(base, wave) {
    return base + WAVE.driftPerWave * (wave - 1);
  }

  function spawnCore(wave, index, count) {
    const core = freeCore();
    if (core === null) return;
    const spot = spawnSpot(150);
    const angle = ringAngle(random, index, count);
    const speed = randomRange(random, driftSpeed(CORE.drift, wave) * 0.6, driftSpeed(CORE.drift, wave) * 1.4);
    core.active = true;
    core.gold = random() < CORE.goldChance;
    core.x = spot.x;
    core.y = spot.y;
    core.vx = Math.cos(angle) * speed;
    core.vy = Math.sin(angle) * speed;
    core.spin = (random() - 0.5) * 2.4;
    core.angle = random() * Math.PI * 2;
    core.caught = false;
  }

  function spawnMine(wave) {
    const mine = freeMine();
    if (mine === null) return;
    const spot = spawnSpot(220);
    const angle = randomAngle(random);
    const speed = randomRange(random, driftSpeed(MINE.drift, wave) * 0.7, driftSpeed(MINE.drift, wave) * 1.3);
    mine.active = true;
    mine.x = spot.x;
    mine.y = spot.y;
    mine.vx = Math.cos(angle) * speed;
    mine.vy = Math.sin(angle) * speed;
    mine.pulse = random() * Math.PI * 2;
  }

  /** Lay out one wave: its cores in a loose ring, its mines scattered between them. */
  function spawnWave(wave) {
    const coreCount = WAVE.cores(wave);
    const mineCount = WAVE.mines(wave);
    for (let index = 0; index < coreCount; index += 1) spawnCore(wave, index, coreCount);
    for (let index = 0; index < mineCount; index += 1) spawnMine(wave);
    state.coresLeft = coreCount;
  }

  function nearestMineDistance(x, y) {
    let nearest = Infinity;
    for (const mine of mines) {
      if (!mine.active) continue;
      const d = Math.sqrt(distanceSquared(x, y, mine.x, mine.y));
      if (d < nearest) nearest = d;
    }
    return nearest;
  }

  function collectCore(core) {
    core.active = false;
    state.coresLeft -= 1;
    // The combo grows by one chained pickup, up to its cap, and the timer restarts.
    state.combo = Math.min(COMBO.max, state.combo + (state.comboTimer > 0 ? 1 : 0));
    state.comboTimer = COMBO.window;
    let points = CORE.basePoints * state.combo;
    if (core.gold) points *= CORE.goldMultiplier;
    let events = EVENT_PICKUP;
    if (core.gold) events |= EVENT_GOLD;
    // Risk pays: a core snatched close to a mine is worth half again as much.
    if (nearestMineDistance(core.x, core.y) < MINE.dangerRadius) {
      points = Math.round(points * (1 + MINE.dangerBonus));
      events |= EVENT_DANGER;
    }
    state.score += points;
    addPopup(core.x, core.y - 18, `+${points}`, core.gold ? '#ff9d2e' : '#ffd94d');
    return events;
  }

  function bounceOffWalls(entity, radius) {
    if (entity.x < radius) { entity.x = radius; entity.vx = Math.abs(entity.vx); }
    if (entity.x > FIELD.width - radius) { entity.x = FIELD.width - radius; entity.vx = -Math.abs(entity.vx); }
    if (entity.y < radius) { entity.y = radius; entity.vy = Math.abs(entity.vy); }
    if (entity.y > FIELD.height - radius) { entity.y = FIELD.height - radius; entity.vy = -Math.abs(entity.vy); }
  }

  /**
   * One fixed step. `beam` is whether the tractor beam is held; the beam pulls a core that
   * lies inside its cone toward the drone. With `harmless` set (the title screen's backdrop)
   * things drift but nothing scores and nothing hurts. Returns EVENT_* bit flags.
   */
  function step(dt, beam, harmless) {
    let events = 0;
    state.elapsed += dt;
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.combo = 1;
    }
    for (const popup of popups) {
      if (!popup.active) continue;
      popup.life -= dt;
      popup.y -= 34 * dt;
      if (popup.life <= 0) popup.active = false;
    }

    // The beam: a cone from the drone toward its aim. A core inside it is pulled in hard;
    // a core outside it is untouched, so aiming matters.
    if (beam && !harmless) {
      const aimAngle = Math.atan2(ship.beamY - ship.y, ship.beamX - ship.x);
      for (const core of cores) {
        if (!core.active) continue;
        const dx = core.x - ship.x;
        const dy = core.y - ship.y;
        const dist = Math.hypot(dx, dy);
        if (dist > DRONE.beamRange || dist < 1) continue;
        let angleDiff = Math.atan2(dy, dx) - aimAngle;
        while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
        while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
        if (Math.abs(angleDiff) > DRONE.beamHalfAngle) continue;
        core.caught = true;
        const pull = DRONE.beamPull * (1 - dist / (DRONE.beamRange * 1.4));
        core.vx += (-dx / dist) * pull * dt;
        core.vy += (-dy / dist) * pull * dt;
      }
    }

    for (const core of cores) {
      if (!core.active) continue;
      core.x += core.vx * dt;
      core.y += core.vy * dt;
      core.angle += core.spin * dt;
      // A caught core sheds its drift so the beam, not momentum, decides where it goes.
      if (core.caught) {
        core.vx *= Math.pow(0.92, dt * 60);
        core.vy *= Math.pow(0.92, dt * 60);
        core.caught = false;
      }
      bounceOffWalls(core, CORE.radius);
      if (harmless) continue;
      const touch = CORE.radius + DRONE.radius;
      if (distanceSquared(core.x, core.y, ship.x, ship.y) < touch * touch) {
        events |= collectCore(core);
      }
    }

    for (const mine of mines) {
      if (!mine.active) continue;
      mine.x += mine.vx * dt;
      mine.y += mine.vy * dt;
      mine.pulse += dt * 3;
      bounceOffWalls(mine, MINE.radius);
      if (harmless || ship.invulnerable > 0) continue;
      const touch = MINE.radius + DRONE.radius - 6;
      if (distanceSquared(mine.x, mine.y, ship.x, ship.y) < touch * touch) {
        mine.active = false;
        state.lives -= 1;
        state.combo = 1;
        state.comboTimer = 0;
        drone.hit();
        addPopup(ship.x, ship.y - 30, 'HULL HIT', '#ff4d5e');
        events |= EVENT_HIT;
        if (state.lives <= 0) {
          events |= EVENT_OVER;
          return events;
        }
      }
    }

    // A wave is cleared the moment its last core is collected: bonus, then the next wave.
    if (!harmless && state.coresLeft <= 0 && state.waveClearAt < 0) {
      const bonus = WAVE.clearBonus * state.wave;
      state.score += bonus;
      addPopup(FIELD.width / 2, FIELD.height / 2 - 60, `WAVE ${state.wave} CLEAR  +${bonus}`, '#5ef2d6');
      state.waveClearAt = state.elapsed;
      events |= EVENT_WAVE;
    }
    if (state.waveClearAt >= 0 && state.elapsed - state.waveClearAt > 1.4) {
      state.wave = Math.min(WAVE.max, state.wave + 1);
      state.waveClearAt = -1;
      spawnWave(state.wave);
    }
    return events;
  }

  return { state, reset, step };
}
