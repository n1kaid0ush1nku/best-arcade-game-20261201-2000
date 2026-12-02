// Boot and the one loop: input is read every frame, the field advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the debris pattern. ?shot=start|play|wave|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady for a
// screenshot.
import { BEST_KEY, LIVES, STEP } from './config.js';
import { createRandom } from './random.js';
import { createDrone } from './drone.js';
import { createDebrisField, EVENT_DANGER, EVENT_GOLD, EVENT_HIT, EVENT_OVER, EVENT_PICKUP, EVENT_WAVE } from './debris.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const drone = createDrone();
const field = createDebrisField(createRandom(seed), drone);
const renderer = createRenderer(canvas);
const audio = createAudio();

/** The one state object the renderer reads: the field's state plus the drone inside it. */
function viewState() {
  const state = field.state;
  state.drone = drone.drone;
  return state;
}

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, field, drone);
  let painted = 0;
  function paint() {
    renderer.draw(viewState(), scene.screen, scene.best, 12);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let time = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    audio.ensure();
    audio.start();
    drone.reset();
    field.reset(LIVES);
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce(`Playing. ${LIVES} lives. Tractor the glowing cores, dodge the mines.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    audio.setBeam(false);
    audio.gameOver();
    if (field.state.score > best) {
      best = field.state.score;
      saveBest(best);
    }
    announce(`Game over. Final score ${field.state.score}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const nowMuted = audio.toggleMute();
      announce(nowMuted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM) {
      audio.ensure();
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startGame();
      else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    }
    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.setBeam(false);
      announce('Paused.');
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  /** Convert the pointer's canvas position into field coordinates for the beam's aim. */
  function pointerAim() {
    const pointer = input.pointer();
    if (pointer === null) return null;
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / 1280, rect.height / 720);
    const offsetX = (rect.width - 1280 * scale) / 2;
    const offsetY = (rect.height - 720 * scale) / 2;
    return { x: (pointer.x - offsetX) / scale, y: (pointer.y - offsetY) / scale };
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      drone.step(STEP, { x: 0, y: 0 }, false, null);
      field.step(STEP, false, true);
      return;
    }
    const beam = input.beamHeld();
    drone.step(STEP, input.steer(), beam, pointerAim());
    const events = field.step(STEP, beam, false);
    audio.setBeam(beam && screen === SCREEN_PLAY);
    if (events & EVENT_PICKUP) audio.pickup(field.state.combo, Boolean(events & EVENT_GOLD));
    if (events & EVENT_DANGER) audio.danger();
    if (events & EVENT_HIT) {
      audio.explosion();
      announce(field.state.lives === 1 ? 'Hull hit. 1 life left.' : `Hull hit. ${field.state.lives} lives left.`);
    }
    if (events & EVENT_WAVE) {
      audio.waveClear();
      announce(`Wave ${field.state.wave} cleared.`);
    }
    if (events & EVENT_OVER) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const delta = Math.min((now - last) / 1000, MAX_FRAME);
    accumulator += delta;
    last = now;
    time += delta;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(viewState(), screen, best, time);
  }

  // Leaving the tab pauses a running game rather than letting mines drift unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.setBeam(false);
      announce('Paused.');
    }
  });

  announce('Starlight Salvage. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
