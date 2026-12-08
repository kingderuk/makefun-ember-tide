// The ball: rolling physics with friction, a height (z) so shots can rise
// and dip, and the two ways a player strikes it — the ground pass and the
// shot. Whoever holds it dribbles; main.js decides who that is. A ground
// pass also leaves a short-lived trail record (where it was struck from and
// who it is meant for) so the game can paint the pass lane while it travels.

import { PITCH, centreY, inMouth } from './pitch.js';

export const BALL_R = 7;
export const PASS_LANE_SECONDS = 0.95; // how long a pass lane stays painted

export function createBall() {
  return {
    x: PITCH.x + PITCH.w / 2, y: centreY(),
    vx: 0, vy: 0,
    z: 0, vz: 0, // height above the grass and its vertical speed
    owner: null, // the player dribbling it, or null when it runs free
    lastTouch: null,
    free: 0, // seconds since it last had an owner (tackles need a loose ball)
    passFrom: null, // {x, y} where the current ground pass was struck from
    passTarget: null, // the player the current ground pass is meant for
    passAge: 0, // seconds since that pass was struck; the lane fades with it
  };
}

export function resetBall(ball) {
  ball.x = PITCH.x + PITCH.w / 2;
  ball.y = centreY();
  ball.vx = 0; ball.vy = 0; ball.z = 0; ball.vz = 0;
  ball.owner = null;
  ball.lastTouch = null;
  ball.free = 0;
  ball.passFrom = null;
  ball.passTarget = null;
  ball.passAge = 0;
}

const FRICTION = 240; // px/s of speed shed per second on the ground
const AIR_DRAG = 26;

/** Move the ball one step. Returns 'left-goal' / 'right-goal' when it crosses a line inside the mouth. */
export function updateBall(ball, dt) {
  if (ball.owner) {
    // Dribbled: carried just ahead of the owner's boots.
    const o = ball.owner;
    ball.x = o.x + o.face.x * 15;
    ball.y = o.y + o.face.y * 15;
    ball.vx = o.vx; ball.vy = o.vy;
    ball.z = 0; ball.vz = 0;
    ball.free = 0;
    ball.passFrom = null; // gathered: the pass lane's job is done
    ball.passTarget = null;
    ball.passAge = 0;
    return null;
  }
  ball.free += dt;
  if (ball.passTarget) {
    ball.passAge += dt;
    if (ball.passAge > PASS_LANE_SECONDS) { ball.passFrom = null; ball.passTarget = null; }
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  if (ball.z > 0 || ball.vz > 0) {
    ball.vz -= 1500 * dt;
    ball.z += ball.vz * dt;
    if (ball.z <= 0) { ball.z = 0; ball.vz = 0; }
  }
  const drag = ball.z > 0 ? AIR_DRAG : FRICTION;
  const sp = Math.hypot(ball.vx, ball.vy);
  if (sp > 0) {
    const ns = Math.max(0, sp - drag * dt);
    ball.vx = (ball.vx / sp) * ns;
    ball.vy = (ball.vy / sp) * ns;
  }

  // Goal lines: inside the mouth it is a goal; anywhere else it rebounds.
  if (ball.x < PITCH.x) {
    if (inMouth(ball.y) && ball.z < 46) return 'left-goal';
    ball.x = PITCH.x; ball.vx = Math.abs(ball.vx) * 0.45;
  }
  if (ball.x > PITCH.x + PITCH.w) {
    if (inMouth(ball.y) && ball.z < 46) return 'right-goal';
    ball.x = PITCH.x + PITCH.w; ball.vx = -Math.abs(ball.vx) * 0.45;
  }
  if (ball.y < PITCH.y) { ball.y = PITCH.y; ball.vy = Math.abs(ball.vy) * 0.45; }
  if (ball.y > PITCH.y + PITCH.h) { ball.y = PITCH.y + PITCH.h; ball.vy = -Math.abs(ball.vy) * 0.45; }
  return null;
}

/** A ground pass: struck toward where the receiver is running to. */
export function passBall(ball, from, to, sfx) {
  const lead = 0.32;
  const tx = to.x + to.vx * lead;
  const ty = to.y + to.vy * lead;
  const dx = tx - ball.x;
  const dy = ty - ball.y;
  const dist = Math.max(24, Math.hypot(dx, dy));
  const speed = Math.min(660, 260 + dist * 1.15);
  ball.owner = null;
  ball.vx = (dx / dist) * speed;
  ball.vy = (dy / dist) * speed;
  ball.z = 0; ball.vz = 0;
  ball.lastTouch = from;
  // Remember the pass so drawPassLane can paint its lane while it travels.
  ball.passFrom = { x: from.x, y: from.y };
  ball.passTarget = to;
  ball.passAge = 0;
  from.kickCd = 0.28;
  if (sfx) sfx.kick(0.5);
}

/** A shot at a goal point: pace by distance, and it leaves the ground. */
export function shootBall(ball, from, gx, gy, sfx) {
  const dx = gx - ball.x;
  const dy = gy - ball.y;
  const dist = Math.max(30, Math.hypot(dx, dy));
  const speed = Math.min(880, 430 + dist * 0.95);
  ball.owner = null;
  ball.vx = (dx / dist) * speed;
  ball.vy = (dy / dist) * speed;
  ball.vz = Math.min(430, 150 + dist * 0.42); // the rise: longer shots climb higher
  ball.z = 0.01;
  ball.lastTouch = from;
  ball.passFrom = null; // a shot is not a pass: no lane
  ball.passTarget = null;
  ball.passAge = 0;
  from.kickCd = 0.4;
  if (sfx) sfx.kick(1);
}

/**
 * Paint a travelling ground pass's lane: a fading dotted trail from where the
 * passer struck the ball to where the receiver is running to, and a soft
 * pulsing ring on that receiver in their kit colour. It lives exactly as
 * long as the pass record does (PASS_LANE_SECONDS, or until the ball is
 * gathered) and fades out over that span.
 */
export function drawPassLane(ctx, ball) {
  if (!ball.passTarget || !ball.passFrom || ball.owner) return;
  const to = ball.passTarget;
  const fade = Math.max(0, 1 - ball.passAge / PASS_LANE_SECONDS);
  if (fade <= 0) return;
  const tx = to.x + to.vx * 0.32; // the same lead passBall aims at
  const ty = to.y + to.vy * 0.32;

  ctx.save();
  ctx.strokeStyle = `rgba(255,255,255,${0.6 * fade})`;
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.setLineDash([0.1, 11]);
  ctx.beginPath();
  ctx.moveTo(ball.passFrom.x, ball.passFrom.y);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  ctx.setLineDash([]);

  // The target ring on the intended receiver: a soft fill, a kit-coloured
  // rim that breathes while the ball is on its way.
  const pulse = 17 + Math.sin(ball.passAge * 14) * 2.5;
  ctx.fillStyle = `rgba(255,255,255,${0.10 * fade})`;
  ctx.beginPath();
  ctx.arc(to.x, to.y, pulse + 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = to.kit.shirt;
  ctx.globalAlpha = 0.9 * fade;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(to.x, to.y, pulse, 0, Math.PI * 2);
  ctx.stroke();
  // A thin white halo outside the rim so the ring reads even on a shirt of
  // the same colour.
  ctx.strokeStyle = '#ffffff';
  ctx.globalAlpha = 0.55 * fade;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(to.x, to.y, pulse + 3.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** Paint the ball: its ground shadow first (which drifts away as it climbs), then the ball itself, bigger as it rises. */
export function drawBall(ctx, ball) {
  const lift = ball.z;
  ctx.fillStyle = `rgba(0,0,0,${Math.max(0.08, 0.3 - lift / 300)})`;
  ctx.beginPath();
  ctx.ellipse(ball.x, ball.y + 5, BALL_R * (1 - Math.min(0.35, lift / 260)), BALL_R * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();

  const r = BALL_R * (1 + lift / 130);
  const by = ball.y - lift * 0.55;
  ctx.fillStyle = '#f7f7f2';
  ctx.beginPath();
  ctx.arc(ball.x, by, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#20242c';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = '#20242c';
  ctx.beginPath(); ctx.arc(ball.x, by, r * 0.34, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.6;
    ctx.beginPath();
    ctx.arc(ball.x + Math.cos(a) * r * 0.72, by + Math.sin(a) * r * 0.72, r * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }
}
