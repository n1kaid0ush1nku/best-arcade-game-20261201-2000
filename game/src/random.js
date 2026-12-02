// A small seeded random number generator (mulberry32): the same seed gives the same game,
// which is what makes the screenshot scenes repeatable.

export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random angle in radians, from the same generator. */
export function randomAngle(random) {
  return random() * Math.PI * 2;
}

/** Pick one of `count` slots evenly spaced around a circle, jittered by the generator. */
export function ringAngle(random, index, count) {
  return (index / count) * Math.PI * 2 + (random() - 0.5) * 0.6;
}

/** A number in [min, max) from the same generator. */
export function randomRange(random, min, max) {
  return min + random() * (max - min);
}
