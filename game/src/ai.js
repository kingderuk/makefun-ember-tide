// The brains: Tide FC press the carrier, mark runners and counter-attack;
// Ember's off-ball players hold a shape, support the move and make runs;
// both keepers track the ball, come off their line a step and dive at shots.
// Decisions are made here; ball.js carries out the passes and shots.

import { PITCH, centreY, leftGoalX, rightGoalX } from './pitch.js';
import { passBall, shootBall } from './ball.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Walk (or run) a player toward a point, easing off as they arrive. */
export function steer(p, tx, ty, dt, mul = 1, arrive = 30) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 3) { p.vx = 0; p.vy = 0; return; }
  const slow = clamp(d / arrive, 0.25, 1);
  const sp = p.speed * mul * slow;
  p.vx = (dx / d) * sp;
  p.vy = (dy / d) * sp;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.face = { x: dx / d, y: dy / d };
  p.x = clamp(p.x, PITCH.x + 8, PITCH.x + PITCH.w - 8);
  p.y = clamp(p.y, PITCH.y + 8, PITCH.y + PITCH.h - 8);
}

function nearest(players, target, exclude = null) {
  let best = null;
  let bd = Infinity;
  for (const p of players) {
    if (p === exclude || p.role === 'GK') continue;
    const d = dist(p, target);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

/** The teammate a carrier should feed: the most advanced one with a lane. */
function bestPassTarget(team, carrier) {
  let best = null;
  let bs = -Infinity;
  for (const p of team) {
    if (p === carrier || p.role === 'GK') continue;
    const forward = carrier.team === 'tide' ? -p.x : p.x; // Tide attack left, Ember right
    const lane = 240 - Math.min(240, dist(p, carrier)) * 0.4;
    const score = forward * 0.6 + lane + (p.role === 'FW' ? 60 : 0);
    if (score > bs) { bs = score; best = p; }
  }
  return best;
}

/** What an AI carrier does with the ball: dribble at the goal, feed a runner when pressed, shoot in range. */
function carrierPlay(state, carrier, dt) {
  const { ball } = state;
  const gx = carrier.team === 'tide' ? leftGoalX() : rightGoalX();
  const gy = centreY();
  const dGoal = Math.hypot(gx - carrier.x, gy - carrier.y);
  const foes = carrier.team === 'tide' ? state.teams.ember : state.teams.tide;
  const presser = nearest(foes, carrier);
  const pressed = presser && dist(presser, carrier) < 78;

  carrier.decide = (carrier.decide || 0) - dt;
  if (carrier.kickCd <= 0 && carrier.decide <= 0) {
    if (dGoal < 290) {
      // In range: aim at the far corner from the keeper.
      const keeper = foes[0];
      const aimY = clamp(gy + (carrier.y < keeper.y ? 52 : -52), gy - 62, gy + 62);
      shootBall(ball, carrier, gx, aimY, state.sfx);
      carrier.decide = 0.5;
      return;
    }
    if (pressed || Math.random() < 0.3) {
      const target = bestPassTarget(carrier.team === 'tide' ? state.teams.tide : state.teams.ember, carrier);
      if (target) {
        passBall(ball, carrier, target, state.sfx);
        carrier.decide = 0.6;
        return;
      }
    }
    carrier.decide = 0.25;
  }
  // Dribble: at the goal, veering away from the nearest presser.
  let ty = gy + Math.sin(state.time * 1.3 + carrier.home.y) * 60;
  if (presser && dist(presser, carrier) < 90) ty = carrier.y + (carrier.y < presser.y ? 70 : -70);
  steer(carrier, gx, clamp(ty, PITCH.y + 40, PITCH.y + PITCH.h - 40), dt, 0.98);
}

/** A team's shape point for a player: their home, slid toward the ball and toward the attack. */
function shapePoint(state, p, attackBias) {
  const { ball } = state;
  const pull = 0.22 + attackBias * 0.12;
  return {
    x: p.home.x + (ball.x - p.home.x) * pull,
    y: p.home.y + (ball.y - p.home.y) * 0.30,
  };
}

function teamWithoutBall(state, team, foes, dt) {
  const { ball } = state;
  const carrier = ball.owner;
  const presser = nearest(team, carrier || ball);
  const second = nearest(team, carrier || ball, presser);
  for (const p of team) {
    if (p.role === 'GK' || p === carrier) continue;
    if (ball.owner && ball.owner.team !== p.team) {
      if (p === presser) { steer(p, carrier.x, carrier.y, dt, 1.12); continue; }
      if (p === second) {
        // Mark the most advanced opponent: stay a step goal-side of them.
        const mark = nearest(foes, { x: p.team === 'tide' ? leftGoalX() : rightGoalX(), y: centreY() });
        if (mark) { steer(p, mark.x + (p.team === 'tide' ? -14 : 14), mark.y, dt, 1.0); continue; }
      }
      const s = shapePoint(state, p, -1);
      steer(p, s.x, s.y, dt, 0.92);
    } else if (!ball.owner) {
      if (p === presser) { steer(p, ball.x, ball.y, dt, 1.1); continue; }
      const s = shapePoint(state, p, 0);
      steer(p, s.x, s.y, dt, 0.9);
    }
  }
}

function teamWithBallSupport(state, team, dt) {
  const { ball } = state;
  for (const p of team) {
    if (p.role === 'GK' || p === ball.owner) continue;
    const s = shapePoint(state, p, 1);
    if (p.role === 'FW') {
      // The far forward makes a run toward the far post, ahead of the ball.
      const gx = p.team === 'tide' ? leftGoalX() : rightGoalX();
      steer(p, gx + (p.team === 'tide' ? 120 : -120), clamp(ball.y + (p.home.y < centreY() ? -70 : 70), PITCH.y + 30, PITCH.y + PITCH.h - 30), dt, 1.02);
    } else {
      steer(p, s.x, s.y, dt, 0.95);
    }
  }
}

/** Keepers: hold a line off the goal, track the ball's height, dive at shots, punt clearances long. */
function keeperPlay(state, keeper, dt) {
  const { ball } = state;
  const myGoalX = keeper.team === 'ember' ? leftGoalX() : rightGoalX();
  const outX = myGoalX + (keeper.team === 'ember' ? 26 : -26);
  if (ball.owner === keeper) {
    keeper.punt = (keeper.punt || 0) + dt;
    keeper.face = { x: keeper.team === 'ember' ? 1 : -1, y: 0 };
    if (keeper.punt > 0.7) {
      keeper.punt = 0;
      const mates = keeper.team === 'ember' ? state.teams.ember : state.teams.tide;
      const target = bestPassTarget(mates, keeper);
      if (target) passBall(ball, keeper, target, state.sfx);
    }
    return;
  }
  keeper.punt = 0;

  // A shot coming this way? Dive at where it will cross the line.
  const towardMe = keeper.team === 'ember' ? ball.vx < -60 : ball.vx > 60;
  const close = Math.abs(ball.x - myGoalX) < 210;
  if (!ball.owner && towardMe && close && ball.z < 60) {
    const t = Math.abs((ball.x - myGoalX) / ball.vx);
    const aimY = clamp(ball.y + ball.vy * t, centreY() - 84, centreY() + 84);
    keeper.dive = 0.42;
    keeper.diveDir = aimY > keeper.y ? 1 : -1;
    steer(keeper, outX, aimY, dt, 1.65, 8);
    return;
  }
  if (keeper.dive > 0) {
    keeper.dive -= dt;
    steer(keeper, outX, keeper.y + keeper.diveDir * 190 * dt, dt, 1.4, 8);
    return;
  }
  const trackY = clamp(ball.y, centreY() - 66, centreY() + 66);
  const stepOut = clamp(Math.abs(ball.x - myGoalX) / 26, 10, 44);
  steer(keeper, myGoalX + (keeper.team === 'ember' ? stepOut : -stepOut), trackY, dt, 1.05, 12);
}

/** Run every AI player for one step. The human's controlled Ember player is skipped. */
export function updateAI(state, dt) {
  const { teams, ball } = state;
  for (const gk of [teams.ember[0], teams.tide[0]]) keeperPlay(state, gk, dt);

  if (ball.owner && ball.owner.team === 'tide') carrierPlay(state, ball.owner, dt);
  if (ball.owner && ball.owner.team === 'ember' && ball.owner !== state.controlled) carrierPlay(state, ball.owner, dt);

  // Tide: press or support as a team.
  if (ball.owner && ball.owner.team === 'ember') teamWithoutBall(state, teams.tide, teams.ember, dt);
  else if (ball.owner && ball.owner.team === 'tide') teamWithBallSupport(state, teams.tide, dt);
  else teamWithoutBall(state, teams.tide, teams.ember, dt);

  // Ember's off-ball players (never the one the human drives).
  for (const p of teams.ember) {
    if (p.role === 'GK' || p === state.controlled || p === ball.owner) continue;
    if (ball.owner && ball.owner.team === 'tide') {
      const s = shapePoint(state, p, -1);
      steer(p, s.x, s.y, dt, 0.92);
    } else if (!ball.owner) {
      const presser = nearest(teams.ember, ball);
      if (p === presser && state.controlled !== presser) steer(p, ball.x, ball.y, dt, 1.05);
      else { const s = shapePoint(state, p, 0); steer(p, s.x, s.y, dt, 0.9); }
    } else {
      const s = shapePoint(state, p, 1);
      steer(p, s.x, s.y, dt, 0.95);
    }
  }
}
