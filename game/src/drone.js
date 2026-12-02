// The salvage drone: the ship the player flies. It drifts with inertia — thrust accelerates
// it, drag slows it — and it turns to face where it is going. The tractor beam reaches out
// from its nose toward the pointer; anything it catches is pulled in, not teleported.

import { DRONE, FIELD } from './config.js';

export function createDrone() {
  const drone = {
    x: FIELD.width / 2,
    y: FIELD.height / 2,
    vx: 0,
    vy: 0,
    angle: -Math.PI / 2,
    invulnerable: 0,
    /** The beam's aim in field coordinates; null when the pointer has never moved. */
    beamX: FIELD.width / 2,
    beamY: 0,
    beamOn: false,
    /** True on the frame the drone was hit, so the renderer can flash it. */
    justHit: false,
  };

  function reset() {
    drone.x = FIELD.width / 2;
    drone.y = FIELD.height / 2;
    drone.vx = 0;
    drone.vy = 0;
    drone.angle = -Math.PI / 2;
    drone.invulnerable = 0;
    drone.beamOn = false;
    drone.justHit = false;
  }

  /**
   * One fixed step. `steer` is { x, y } from input, `beam` is whether the tractor beam is
   * held, and `aim` is the beam's target in field coordinates (or null to keep the last aim).
   */
  function step(dt, steer, beam, aim) {
    drone.justHit = false;
    drone.vx += steer.x * DRONE.accel * dt;
    drone.vy += steer.y * DRONE.accel * dt;
    // The beam drags: hauling a core slows the drone, so beaming through a minefield is a choice.
    const cap = beam ? DRONE.maxSpeed * 0.75 : DRONE.maxSpeed;
    const speed = Math.hypot(drone.vx, drone.vy);
    if (speed > cap) {
      drone.vx = (drone.vx / speed) * cap;
      drone.vy = (drone.vy / speed) * cap;
    }
    // Drag is applied as a per-step multiplier, so the drone glides to a stop.
    drone.vx *= Math.pow(DRONE.drag, dt * 60);
    drone.vy *= Math.pow(DRONE.drag, dt * 60);
    drone.x += drone.vx * dt;
    drone.y += drone.vy * dt;
    // The field's walls are solid: bounce softly instead of stopping dead.
    if (drone.x < DRONE.radius) { drone.x = DRONE.radius; drone.vx = Math.abs(drone.vx) * 0.5; }
    if (drone.x > FIELD.width - DRONE.radius) { drone.x = FIELD.width - DRONE.radius; drone.vx = -Math.abs(drone.vx) * 0.5; }
    if (drone.y < DRONE.radius) { drone.y = DRONE.radius; drone.vy = Math.abs(drone.vy) * 0.5; }
    if (drone.y > FIELD.height - DRONE.radius) { drone.y = FIELD.height - DRONE.radius; drone.vy = -Math.abs(drone.vy) * 0.5; }
    // Face the direction of travel; hold the last heading while drifting slowly.
    const moving = Math.hypot(drone.vx, drone.vy);
    if (moving > 40) drone.angle = Math.atan2(drone.vy, drone.vx);
    if (aim !== null) {
      drone.beamX = aim.x;
      drone.beamY = aim.y;
    }
    drone.beamOn = beam;
    if (drone.invulnerable > 0) drone.invulnerable = Math.max(0, drone.invulnerable - dt);
  }

  /** Mark a mine hit: the drone flashes and cannot be hurt again for a while. */
  function hit() {
    drone.justHit = true;
    drone.invulnerable = DRONE.invulnerable;
    // Knock the drone away from the blast so a second mine cannot chain instantly.
    drone.vx *= -0.4;
    drone.vy *= -0.4;
  }

  return { drone, reset, step, hit };
}
