// The two squads: Ember FC in red (the side you play) and Tide FC in blue.
// Each player carries a formation home, a role, a kit and a stamina tank;
// this file builds them, resets them for kickoff and paints them.

import { PITCH } from './pitch.js';

export const EMBER = {
  name: 'EMBER', short: 'EMB', shirt: '#e0342c', trim: '#ffffff', shorts: '#ffffff',
  keeper: '#f2c21b', keeperShorts: '#23262b', sock: '#d42a21', sockStripe: '#ffffff',
  skin: '#e8b08a',
};
export const TIDE = {
  name: 'TIDE', short: 'TID', shirt: '#2456d6', trim: '#bfe0ff', shorts: '#10243f',
  keeper: '#27c46b', keeperShorts: '#23262b', sock: '#7fb2ff', sockStripe: '#10243f',
  skin: '#c98a5e',
};

// Formation as fractions of the pitch from a team's own goal line:
// [role, shirt number, x, y]. Ember defends the left goal, Tide the right.
const SHAPE = [
  ['GK', 1, 0.035, 0.50],
  ['DF', 4, 0.20, 0.28],
  ['DF', 5, 0.20, 0.72],
  ['MF', 6, 0.42, 0.36],
  ['MF', 8, 0.42, 0.64],
  ['FW', 9, 0.64, 0.40],
  ['FW', 10, 0.64, 0.60],
];

const BASE_SPEED = { GK: 205, DF: 218, MF: 232, FW: 244 };

function makePlayer(team, kit, role, num, fx, fy, mirror) {
  const x = PITCH.x + (mirror ? 1 - fx : fx) * PITCH.w;
  const y = PITCH.y + fy * PITCH.h;
  return {
    team, kit, role, num,
    x, y, vx: 0, vy: 0,
    home: { x, y },
    face: { x: mirror ? -1 : 1, y: 0 },
    speed: BASE_SPEED[role],
    stamina: 1,
    kickCd: 0, // seconds until this player may strike the ball again
    tackleCd: 0,
    dive: 0, // keeper dive timer; while > 0 the keeper is committed sideways
    diveDir: 0,
    runPhase: 0, // run-cycle phase in cycles, advanced by distance travelled
    gait: 0, // 0 standing .. 1 full stride, smoothed from actual movement
    lastX: x, lastY: y,
  };
}

export function createTeams() {
  const ember = SHAPE.map(([role, num, fx, fy]) => makePlayer('ember', EMBER, role, num, fx, fy, false));
  const tide = SHAPE.map(([role, num, fx, fy]) => makePlayer('tide', TIDE, role, num, fx, fy, true));
  return { ember, tide, all: [...ember, ...tide] };
}

/** Send everyone back to their formation spot, fresh legs, facing the centre. */
export function resetPositions(teams) {
  for (const p of teams.all) {
    p.x = p.home.x;
    p.y = p.home.y;
    p.vx = 0;
    p.vy = 0;
    p.stamina = Math.min(1, p.stamina + 0.35);
    p.kickCd = 0;
    p.tackleCd = 0;
    p.dive = 0;
    p.face = { x: p.team === 'ember' ? 1 : -1, y: 0 };
  }
}

/** Sprinting drains the tank; everything else lets it refill. */
export function updateStamina(p, sprinting, dt) {
  if (sprinting) p.stamina = Math.max(0, p.stamina - dt / 3.4);
  else p.stamina = Math.min(1, p.stamina + dt / 6.5);
  return p.stamina > 0.04; // false when the tank is empty: no sprint left
}

/**
 * Paint one player as a little footballer, not a token: an ellipse shadow on
 * the grass, two socked legs working a run cycle driven by how far the player
 * actually travelled since the last frame, a shirt with a shorts band across
 * its trailing side and the player's number on the chest, a head, and a
 * facing tick on the shirt's rim. Keepers wear their own kit colours.
 */
export function drawPlayer(ctx, p, isControlled) {
  // The run cycle is fed by real movement: distance travelled this frame,
  // with the velocity fields as a floor so a posed runner keeps striding.
  const sp = Math.hypot(p.vx, p.vy);
  const moved = Math.hypot(p.x - p.lastX, p.y - p.lastY);
  p.lastX = p.x; p.lastY = p.y;
  const adv = Math.max(moved, sp * 0.016);
  p.runPhase += adv / 62; // one full stride cycle per 62 px travelled
  const gaitTarget = Math.max(0, Math.min(1, Math.max(sp / 200, adv / 3.2)));
  p.gait += (gaitTarget - p.gait) * 0.3;
  const gait = p.gait;
  const bob = Math.sin(p.runPhase * Math.PI * 2) * 1.5 * gait;
  const by = p.y + bob; // the body rides a touch high mid-stride

  // Facing as a unit vector plus its perpendicular (for legs and the tick).
  const fl = Math.max(0.001, Math.hypot(p.face.x, p.face.y));
  const fx = p.face.x / fl;
  const fy = p.face.y / fl;
  const px = -fy;
  const py = fx;

  // Ground shadow: an ellipse that stays on the grass while the body bobs.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 10, 12, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (isControlled) {
    ctx.strokeStyle = '#ffd83d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffd83d';
    ctx.beginPath();
    ctx.moveTo(p.x - 6, p.y - 24);
    ctx.lineTo(p.x + 6, p.y - 24);
    ctx.lineTo(p.x, p.y - 16);
    ctx.closePath();
    ctx.fill();
  }

  // Legs: two socked limbs trailing behind the body, swinging against each
  // other with the run phase; they tuck in short when the player stands.
  const swing = Math.sin(p.runPhase * Math.PI * 2) * gait;
  const reach = 6 + 4 * gait;
  ctx.lineCap = 'round';
  for (const side of [1, -1]) {
    const s = side * swing;
    const hipX = p.x - fx * 3 + px * side * 3.6;
    const hipY = by - fy * 3 + py * side * 3.6;
    const footX = p.x - fx * (reach - s * 3.4) + px * side * (4.4 + s * 1.6);
    const footY = by - fy * (reach - s * 3.4) + py * side * (4.4 + s * 1.6);
    ctx.strokeStyle = p.kit.sock;
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(hipX, hipY);
    ctx.lineTo(footX, footY);
    ctx.stroke();
    // The sock stripe: a short contrasting band near the top of the leg.
    ctx.strokeStyle = p.kit.sockStripe;
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(hipX + (footX - hipX) * 0.16, hipY + (footY - hipY) * 0.16);
    ctx.lineTo(hipX + (footX - hipX) * 0.42, hipY + (footY - hipY) * 0.42);
    ctx.stroke();
  }

  // The shirt, with the shorts band clipped across its trailing side.
  const isKeeper = p.role === 'GK';
  const shirt = isKeeper ? p.kit.keeper : p.kit.shirt;
  ctx.fillStyle = shirt;
  ctx.beginPath();
  ctx.arc(p.x, by, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(p.x, by, 11, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(p.x, by);
  ctx.rotate(Math.atan2(fy, fx));
  ctx.fillStyle = isKeeper ? p.kit.keeperShorts : p.kit.shorts;
  ctx.fillRect(-11, -11, 8.5, 22); // trailing 40% of the shirt, in shorts colour
  ctx.restore();
  ctx.strokeStyle = p.kit.trim;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(p.x, by, 11, -0.5, Math.PI + 0.5);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(p.x, by, 11, 0, Math.PI * 2);
  ctx.stroke();

  // Head, riding at the shirt's rim on the facing side so the chest stays
  // clear for the number.
  ctx.fillStyle = p.kit.skin;
  ctx.beginPath();
  ctx.arc(p.x + fx * 7.5, by + fy * 7.5, 3.6, 0, Math.PI * 2);
  ctx.fill();

  // The shirt number on the chest.
  ctx.fillStyle = isKeeper ? '#20242c' : '#ffffff';
  ctx.font = `bold ${p.num >= 10 ? 10 : 11.5}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), p.x, by + 0.5);

  // Facing tick: a small wedge on the rim, pointing where the player looks.
  ctx.fillStyle = p.kit.trim;
  ctx.beginPath();
  ctx.moveTo(p.x + fx * 15.5, by + fy * 15.5);
  ctx.lineTo(p.x + fx * 9.5 + px * 3.6, by + fy * 9.5 + py * 3.6);
  ctx.lineTo(p.x + fx * 9.5 - px * 3.6, by + fy * 9.5 - py * 3.6);
  ctx.closePath();
  ctx.fill();
}
