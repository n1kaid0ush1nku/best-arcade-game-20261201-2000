// Drawing only: the field's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. Everything is drawn in code — canvas shapes, glows and text — so the game loads
// no image at all. Text that holds a number is rebuilt only when the number changes, so a
// frame allocates nothing.

import { COMBO, CORE, DRONE, FIELD, FONT, LIVES, MINE, PALETTE } from './config.js';
import { KIND_CORE, KIND_MINE } from './debris.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, top: 150, line: 32, bottom: 76 };
const LIFE_SIZE = 22;
const LIFE_GAP = 10;
/** Stars painted behind the field, placed once from a fixed table so they never flicker. */
const STARS = [];
{
  let seed = 1234567;
  const next = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let index = 0; index < 110; index += 1) {
    STARS.push({ x: next() * FIELD.width, y: next() * FIELD.height, r: 0.6 + next() * 1.5, twinkle: next() * Math.PI * 2 });
  }
}

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scoreLabel = cachedLabel('SCORE ');
  const waveLabel = cachedLabel('WAVE ');
  const finalLabel = cachedLabel('FINAL SCORE ');
  const bestLabel = cachedLabel('BEST ');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${weight || ''}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  /** A hexagon path centred on (x, y), rotated by `angle`. */
  function hexagon(x, y, radius, angle) {
    context.beginPath();
    for (let side = 0; side < 6; side += 1) {
      const a = angle + (side / 6) * Math.PI * 2;
      const px = x + Math.cos(a) * radius;
      const py = y + Math.sin(a) * radius;
      if (side === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
  }

  function drawBackdrop(time) {
    context.fillStyle = PALETTE.field;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Two soft nebulae, drawn as large translucent radial gradients.
    const nebula = (x, y, radius, color) => {
      const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, color);
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      context.fillStyle = gradient;
      context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    };
    nebula(300, 180, 420, 'rgba(38,58,120,0.55)');
    nebula(1020, 540, 460, 'rgba(64,28,92,0.5)');
    nebula(900, 120, 300, 'rgba(16,64,72,0.4)');
    // The faint grid that gives the drift its sense of motion.
    context.strokeStyle = PALETTE.grid;
    context.lineWidth = 1;
    context.beginPath();
    for (let x = 0; x <= FIELD.width; x += 80) {
      context.moveTo(x, 0);
      context.lineTo(x, FIELD.height);
    }
    for (let y = 0; y <= FIELD.height; y += 80) {
      context.moveTo(0, y);
      context.lineTo(FIELD.width, y);
    }
    context.stroke();
    // Stars, twinkling slowly and out of phase.
    for (const star of STARS) {
      const alpha = 0.35 + 0.3 * Math.sin(time * 0.7 + star.twinkle);
      context.fillStyle = `rgba(220,232,255,${alpha.toFixed(3)})`;
      context.beginPath();
      context.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawBeam(drone, time) {
    if (!drone.beamOn) return;
    const aimAngle = Math.atan2(drone.beamY - drone.y, drone.beamX - drone.x);
    const reach = Math.min(DRONE.beamRange, Math.hypot(drone.beamX - drone.x, drone.beamY - drone.y));
    const spread = Math.tan(DRONE.beamHalfAngle) * reach;
    const nx = drone.x + Math.cos(aimAngle) * reach;
    const ny = drone.y + Math.sin(aimAngle) * reach;
    const px = -Math.sin(aimAngle);
    const py = Math.cos(aimAngle);
    context.save();
    context.globalAlpha = 0.16 + 0.05 * Math.sin(time * 9);
    context.fillStyle = PALETTE.beam;
    context.beginPath();
    context.moveTo(drone.x, drone.y);
    context.lineTo(nx + px * spread, ny + py * spread);
    context.lineTo(nx - px * spread, ny - py * spread);
    context.closePath();
    context.fill();
    context.globalAlpha = 0.5;
    context.strokeStyle = PALETTE.beam;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(drone.x, drone.y);
    context.lineTo(nx, ny);
    context.stroke();
    context.restore();
  }

  function drawCore(core, time) {
    const pulse = 1 + 0.14 * Math.sin(time * 4 + core.angle * 3);
    const radius = CORE.radius * pulse;
    const color = core.gold ? PALETTE.coreGold : PALETTE.core;
    context.save();
    context.shadowColor = color;
    context.shadowBlur = 18;
    hexagon(core.x, core.y, radius, core.angle);
    context.fillStyle = color;
    context.fill();
    context.shadowBlur = 0;
    hexagon(core.x, core.y, radius * 0.55, -core.angle);
    context.fillStyle = 'rgba(255,255,255,0.85)';
    context.fill();
    context.restore();
  }

  function drawMine(mine, time, drone) {
    const pulse = 1 + 0.1 * Math.sin(mine.pulse);
    const radius = MINE.radius * pulse;
    // When the drone closes in, the mine shows its danger radius: the ring inside which
    // a snatched core pays the +50% bonus, so the risk is visible before it is taken.
    if (drone !== null && Math.hypot(drone.x - mine.x, drone.y - mine.y) < 300) {
      context.save();
      context.strokeStyle = 'rgba(255,77,94,0.28)';
      context.setLineDash([6, 8]);
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(mine.x, mine.y, MINE.dangerRadius, 0, Math.PI * 2);
      context.stroke();
      context.restore();
    }
    // The warning ring: it breathes, so the eye lands on the nearest mine first.
    context.save();
    context.strokeStyle = PALETTE.mineRing;
    context.globalAlpha = 0.35 + 0.25 * Math.sin(mine.pulse);
    context.lineWidth = 2;
    context.beginPath();
    context.arc(mine.x, mine.y, radius + 12 + 4 * Math.sin(mine.pulse), 0, Math.PI * 2);
    context.stroke();
    context.restore();
    context.save();
    context.shadowColor = PALETTE.mine;
    context.shadowBlur = 16;
    context.fillStyle = PALETTE.mine;
    context.beginPath();
    context.arc(mine.x, mine.y, radius * 0.82, 0, Math.PI * 2);
    context.fill();
    context.shadowBlur = 0;
    // Spikes around the shell.
    context.strokeStyle = PALETTE.mine;
    context.lineWidth = 3;
    context.beginPath();
    for (let spike = 0; spike < MINE.spikes; spike += 1) {
      const a = (spike / MINE.spikes) * Math.PI * 2 + mine.pulse * 0.2;
      context.moveTo(mine.x + Math.cos(a) * radius * 0.7, mine.y + Math.sin(a) * radius * 0.7);
      context.lineTo(mine.x + Math.cos(a) * radius * 1.25, mine.y + Math.sin(a) * radius * 1.25);
    }
    context.stroke();
    context.fillStyle = '#ffd7da';
    context.beginPath();
    context.arc(mine.x - radius * 0.25, mine.y - radius * 0.25, radius * 0.22, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawDrone(drone, time) {
    // Blink while invulnerable after a hit: hidden on every other tenth of a second.
    if (drone.invulnerable > 0 && Math.floor(time * 10) % 2 === 0) return;
    context.save();
    context.translate(drone.x, drone.y);
    context.rotate(drone.angle);
    context.shadowColor = PALETTE.drone;
    context.shadowBlur = 18;
    // An angular salvage craft: a dart hull, two side pods and a bright cockpit.
    context.fillStyle = PALETTE.droneDark;
    context.beginPath();
    context.moveTo(24, 0);
    context.lineTo(-14, -16);
    context.lineTo(-20, -8);
    context.lineTo(-20, 8);
    context.lineTo(-14, 16);
    context.closePath();
    context.fill();
    context.shadowBlur = 0;
    context.fillStyle = PALETTE.drone;
    context.beginPath();
    context.moveTo(24, 0);
    context.lineTo(-8, -9);
    context.lineTo(-16, 0);
    context.lineTo(-8, 9);
    context.closePath();
    context.fill();
    context.fillStyle = '#eafffb';
    context.beginPath();
    context.arc(6, 0, 4.5, 0, Math.PI * 2);
    context.fill();
    // The engine flare flickers with speed.
    const speed = Math.hypot(drone.vx, drone.vy);
    if (speed > 60) {
      const flare = 8 + 6 * Math.sin(time * 22) + speed * 0.03;
      context.fillStyle = '#ffb347';
      context.beginPath();
      context.moveTo(-20, -5);
      context.lineTo(-20 - flare, 0);
      context.lineTo(-20, 5);
      context.closePath();
      context.fill();
    }
    context.restore();
    // The shield ring while invulnerable.
    if (drone.invulnerable > 0) {
      context.save();
      context.strokeStyle = 'rgba(94,242,214,0.6)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(drone.x, drone.y, DRONE.radius + 10, 0, Math.PI * 2);
      context.stroke();
      context.restore();
    }
  }

  function drawPopups(state) {
    context.textBaseline = 'alphabetic';
    for (const popup of state.popups) {
      if (!popup.active) continue;
      context.globalAlpha = Math.max(0, Math.min(1, popup.life));
      text(popup.text, popup.x, popup.y, 20, popup.color, 'center', '700');
    }
    context.globalAlpha = 1;
  }

  function drawField(state, time) {
    drawBackdrop(time);
    for (const core of state.cores) if (core.active) drawCore(core, time);
    for (const mine of state.mines) if (mine.active) drawMine(mine, time, state.drone);
    drawBeam(state.drone, time);
    drawDrone(state.drone, time);
    drawPopups(state);
  }

  function drawHud(state) {
    context.textBaseline = 'top';
    text(scoreLabel(state.score), 24, 18, 30, PALETTE.text, 'left', '700');
    text(waveLabel(state.wave), FIELD.width / 2, 18, 30, PALETTE.text, 'center', '700');
    // Lives: little drone diamonds in the top-right corner, dimmed as they are lost.
    const firstLife = FIELD.width - 24 - LIVES * (LIFE_SIZE + LIFE_GAP) + LIFE_GAP;
    text('LIVES', firstLife - 14, 22, 22, PALETTE.muted, 'right', '700');
    for (let life = 0; life < LIVES; life += 1) {
      const x = firstLife + life * (LIFE_SIZE + LIFE_GAP);
      const y = 22;
      context.fillStyle = life < state.lives ? PALETTE.drone : '#2a3350';
      context.beginPath();
      context.moveTo(x + LIFE_SIZE / 2, y);
      context.lineTo(x + LIFE_SIZE, y + LIFE_SIZE / 2);
      context.lineTo(x + LIFE_SIZE / 2, y + LIFE_SIZE);
      context.lineTo(x, y + LIFE_SIZE / 2);
      context.closePath();
      context.fill();
    }
    // The combo meter under the score: it drains as the chain window runs out.
    if (state.combo > 1) {
      const width = 150;
      const frac = Math.max(0, state.comboTimer / COMBO.window);
      context.fillStyle = '#1c2742';
      context.fillRect(24, 58, width, 10);
      context.fillStyle = PALETTE.core;
      context.fillRect(24, 58, width * frac, 10);
      text(`COMBO x${state.combo}${state.combo >= COMBO.max ? ' MAX' : ''}`, 24, 74, 18, PALETTE.core, 'left', '700');
    }
    // A hint line at the bottom while playing, small and out of the way.
    text('WASD / arrows to fly · hold mouse or Space to tractor cores · cores near mines pay +50% · M mutes', FIELD.width / 2, FIELD.height - 26, 15, PALETTE.muted, 'center');
  }

  function drawPanel(title, lines, prompt, accent) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(5,8,18,0.72)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 82, 52, accent || PALETTE.text, 'center', '800');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 21, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 38, 24, PALETTE.core, 'center', '700');
  }

  const TITLE_LINES = [
    'Fly the salvage drone through the drifting debris field.',
    'Hold mouse or Space to tractor glowing cores into your hull.',
    'Mines cost a life — but a core snatched beside one pays +50%.',
    'Chain pickups to raise your combo to x5. Clear every core to warp on.',
    'Move: WASD or arrow keys · Beam: mouse or Space · Pause: P',
    '',
  ];
  const PAUSED_LINES = ['The debris will wait for you.'];
  const OVER_LINES = ['', '', ''];

  /** Paint one frame: the field, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best, time) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawField(state, time);
    if (screen === SCREEN_TITLE) {
      TITLE_LINES[5] = bestLabel(best);
      drawPanel('STARLIGHT SALVAGE', TITLE_LINES, 'Press Space or click to launch');
      return;
    }
    drawHud(state);
    if (screen === SCREEN_PAUSED) drawPanel('Paused', PAUSED_LINES, 'Press P to resume');
    else if (screen === SCREEN_OVER) {
      OVER_LINES[0] = finalLabel(state.score);
      OVER_LINES[1] = bestLabel(best);
      OVER_LINES[2] = `Waves cleared: ${Math.max(0, state.wave - 1)}`;
      drawPanel('GAME OVER', OVER_LINES, 'Press Space or click to salvage again', PALETTE.danger);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
