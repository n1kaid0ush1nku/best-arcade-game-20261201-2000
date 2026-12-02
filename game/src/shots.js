// The screenshot scenes behind ?shot=start|play|wave|end. Each one plays the real rules
// forward from a fresh field for a fixed number of steps, steered by a simple autopilot
// (chase the nearest core, keep clear of mines), so the frame is what a short game really
// looks like and the same seed always gives the same frame.

import { DRONE, FIELD, STEP } from './config.js';
import { EVENT_OVER } from './debris.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 6;
const PLAY_SECONDS = 10;
const WAVE_SECONDS = 75;
const END_LIMIT_SECONDS = 600;

/** How far ahead, in pixels, the play pilot keeps clear of a mine. */
const AVOID_RADIUS = 170;
/** How strongly the play pilot is pushed away from a nearby mine. */
const AVOID_WEIGHT = 2.2;

/** The pilot's decision for one step: where to steer, whether to hold the beam, and where to aim it. */
function autopilot(field, drone, careful) {
  const state = field.state;
  // The nearest core is the target; the beam aims straight at it.
  let target = null;
  let nearest = Infinity;
  for (const core of state.cores) {
    if (!core.active) continue;
    const dx = core.x - drone.x;
    const dy = core.y - drone.y;
    const dist = dx * dx + dy * dy;
    if (dist < nearest) {
      nearest = dist;
      target = core;
    }
  }
  if (target === null) return { steer: { x: 0, y: 0 }, beam: false, aim: null };
  let sx = target.x - drone.x;
  let sy = target.y - drone.y;
  const length = Math.hypot(sx, sy) || 1;
  sx /= length;
  sy /= length;
  if (careful) {
    // Push away from any mine close enough to matter, hardest from the closest one.
    for (const mine of state.mines) {
      if (!mine.active) continue;
      const dx = drone.x - mine.x;
      const dy = drone.y - mine.y;
      const dist = Math.hypot(dx, dy);
      if (dist < AVOID_RADIUS && dist > 1) {
        const push = AVOID_WEIGHT * (1 - dist / AVOID_RADIUS);
        sx += (dx / dist) * push;
        sy += (dy / dist) * push;
      }
    }
    const steerLength = Math.hypot(sx, sy) || 1;
    sx /= steerLength;
    sy /= steerLength;
  }
  const beam = nearest < DRONE.beamRange * DRONE.beamRange;
  return { steer: { x: sx, y: sy }, beam, aim: { x: target.x, y: target.y } };
}

/**
 * Set `field` and `drone` to the named scene (start, play, wave or end; any other name is
 * start) and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, field, drone) {
  field.reset(3);
  drone.reset();
  if (name !== 'play' && name !== 'wave' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      drone.step(STEP, { x: 0, y: 0 }, false, null);
      field.step(STEP, false, true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const careful = name !== 'end';
  const limit = name === 'wave' ? WAVE_SECONDS : name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  let over = false;
  for (let index = 0; index < limit / STEP; index += 1) {
    const decision = autopilot(field, drone.drone, careful);
    drone.step(STEP, decision.steer, decision.beam, decision.aim);
    if (field.step(STEP, decision.beam, false) & EVENT_OVER) {
      over = true;
      break;
    }
    if (name === 'wave' && field.state.wave >= 3) break;
  }
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: field.state.score };
}
