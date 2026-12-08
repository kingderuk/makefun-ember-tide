// Ember vs Tide — a two-minute 7-a-side derby. This file wires the others
// together: it owns the frame loop, drives the Ember player you control,
// settles who holds the ball (pickups, tackles, keeper parries), and hands
// goals and the clock to match.js. The ?shot= scenes at the bottom stage
// the screenshots through this same state; they change nothing else.

import { drawPitch, PITCH, centreY, leftGoalX, rightGoalX } from './pitch.js';
import { createTeams, resetPositions, drawPlayer, updateStamina } from './teams.js';
import { createBall, resetBall, updateBall, passBall, shootBall, drawBall, drawPassLane } from './ball.js';
import { createMatch, startKickoff, onGoal, updateMatch, drawHUD, drawOverlay, MATCH_SECONDS } from './match.js';
import { updateAI } from './ai.js';
import { initInput, moveVector, sprintHeld, passPressed, shootPressed, restartPressed, endFrame } from './input.js';
import { sfx } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');

const state = {
  teams: createTeams(),
  ball: createBall(),
  match: createMatch(),
  controlled: null,
  time: 0,
  sfx,
  frozen: false, // set by the ?shot= staging below: render and celebrate, but do not play
};
startKickoff(state, 'ember');

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function nearestOutfield(team, target) {
  let best = null;
  let bd = Infinity;
  for (const p of team) {
    if (p.role === 'GK') continue;
    const d = dist(p, target);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

/** The human's player: WASD/arrows to run, J to pass, K to shoot, L to sprint. */
function controlPlayer(dt) {
  const p = state.controlled;
  if (!p) return;
  const mv = moveVector();
  const sprinting = sprintHeld() && (mv.x !== 0 || mv.y !== 0);
  const canSprint = updateStamina(p, sprinting, dt);
  const carrying = state.ball.owner === p;
  const sp = p.speed * (sprinting && canSprint ? 1.38 : 1) * (carrying ? 0.94 : 1);
  if (mv.x !== 0 || mv.y !== 0) {
    p.vx = mv.x * sp;
    p.vy = mv.y * sp;
    p.x = clamp(p.x + p.vx * dt, PITCH.x + 8, PITCH.x + PITCH.w - 8);
    p.y = clamp(p.y + p.vy * dt, PITCH.y + 8, PITCH.y + PITCH.h - 8);
    p.face = { x: mv.x, y: mv.y };
  } else {
    p.vx = 0; p.vy = 0;
    if (carrying) {
      // Idle on the ball: face the goal you are attacking.
      p.face = { x: 1, y: 0 };
    }
  }

  if (!carrying || p.kickCd > 0) return;
  if (passPressed()) {
    const dir = mv.x !== 0 || mv.y !== 0 ? mv : p.face;
    let best = null;
    let bs = -Infinity;
    for (const mate of state.teams.ember) {
      if (mate === p || mate.role === 'GK') continue;
      const dx = mate.x - p.x;
      const dy = mate.y - p.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      const score = ((dx / d) * dir.x + (dy / d) * dir.y) * 1.6 - d / 900 + (mate.role === 'FW' ? 0.25 : 0);
      if (score > bs) { bs = score; best = mate; }
    }
    if (best) passBall(state.ball, p, best, sfx);
  } else if (shootPressed()) {
    const keeper = state.teams.tide[0];
    const aimY = clamp(keeper.y > centreY() ? centreY() - 56 : centreY() + 56, centreY() - 68, centreY() + 68);
    shootBall(state.ball, p, rightGoalX(), aimY, sfx);
  }
}

/** Keep the human on the Ember player who matters most right now. */
function autoSwitch() {
  const { ball, teams } = state;
  if (ball.owner && ball.owner.team === 'ember') {
    state.controlled = ball.owner;
    return;
  }
  const candidate = nearestOutfield(teams.ember, ball);
  if (!candidate) return;
  if (!state.controlled || state.controlled.role === 'GK' || dist(candidate, ball) + 42 < dist(state.controlled, ball)) {
    state.controlled = candidate;
  }
}

/** Pickups, tackles and keeper parries: how a free ball finds an owner, and how it is won back. */
function settleBall(dt) {
  const { ball, teams } = state;
  for (const p of teams.all) {
    p.kickCd = Math.max(0, p.kickCd - dt);
    p.tackleCd = Math.max(0, p.tackleCd - dt);
  }

  if (ball.owner) {
    // A shoulder-to-shoulder challenge: a defender tight on the carrier can poke it loose.
    const carrier = ball.owner;
    const foes = carrier.team === 'ember' ? teams.tide : teams.ember;
    for (const foe of foes) {
      if (foe.role === 'GK' || foe.tackleCd > 0) continue;
      if (dist(foe, carrier) < 16 && Math.random() < 0.55) {
        ball.owner = null;
        ball.vx = foe.face.x * 200 + (Math.random() - 0.5) * 60;
        ball.vy = foe.face.y * 200 + (Math.random() - 0.5) * 60;
        ball.z = 0; ball.vz = 0;
        foe.tackleCd = 0.8;
        carrier.kickCd = Math.max(carrier.kickCd, 0.3);
        sfx.knock();
        break;
      }
      if (dist(foe, carrier) < 16) foe.tackleCd = 0.35;
    }
    return;
  }

  if (ball.z >= 26) return; // sailing overhead: nobody can gather it
  const speed = Math.hypot(ball.vx, ball.vy);
  for (const p of teams.all) {
    const d = dist(p, ball);
    if (p.role === 'GK') {
      const myGoalX = p.team === 'ember' ? leftGoalX() : rightGoalX();
      const toward = p.team === 'ember' ? ball.vx < -40 : ball.vx > 40;
      if (d < 26 && toward) {
        if (speed < 210) {
          ball.owner = p; // gathered cleanly
          p.kickCd = 0.5;
        } else {
          // Parried: batted back out the way it came, up and away.
          ball.vx = -ball.vx * 0.36;
          ball.vy = ball.vy * 0.3 + (ball.y - p.y) * 7;
          ball.vz = 210;
          ball.z = Math.max(ball.z, 4);
          sfx.knock();
        }
        return;
      }
      continue;
    }
    if (d < 15 && speed < 430) {
      ball.owner = p;
      p.kickCd = Math.max(p.kickCd, 0.18);
      return;
    }
  }
}

function updatePlay(dt) {
  autoSwitch();
  controlPlayer(dt);
  updateAI(state, dt);
  settleBall(dt);
  const goal = updateBall(state.ball, dt);
  if (goal === 'right-goal') onGoal(state, 'ember');
  else if (goal === 'left-goal') onGoal(state, 'tide');
}

function draw() {
  drawPitch(ctx, state.time, state.match.excitement);
  drawPassLane(ctx, state.ball); // under the players, over the grass
  const ordered = [...state.teams.all].sort((a, b) => a.y - b.y);
  // The ball rides behind players level with it and in front of those above.
  let ballDrawn = false;
  for (const p of ordered) {
    if (!ballDrawn && p.y > state.ball.y) { drawBall(ctx, state.ball); ballDrawn = true; }
    drawPlayer(ctx, p, p === state.controlled);
  }
  if (!ballDrawn) drawBall(ctx, state.ball);
  drawHUD(ctx, state);
  drawOverlay(ctx, state);
}

let lastStatus = '';
function announce() {
  const text = `Ember ${state.match.score.ember}, Tide ${state.match.score.tide}, ${Math.ceil(state.match.timeLeft)} seconds left, phase ${state.match.phase}.`;
  if (text !== lastStatus) { lastStatus = text; status.textContent = text; }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  state.time += dt;
  if (state.frozen) {
    updateMatch(state, dt); // confetti and the crowd still move; the play is staged
  } else {
    if (state.match.phase === 'fulltime' && restartPressed()) {
      state.match = createMatch();
      startKickoff(state, 'ember');
    }
    updateMatch(state, dt);
    if (state.match.phase === 'play' || state.match.phase === 'kickoff') updatePlay(dt);
  }
  draw();
  announce();
  endFrame();
  requestAnimationFrame(frame);
}

// ---- screenshot staging: ?shot=kickoff|pass|shot|goal --------------------
// Each scene poses the real game state (positions, ball, clock, score) and
// freezes play, so the screenshots are renders of the game itself.
const shot = new URLSearchParams(location.search).get('shot');
if (shot) {
  const { teams, ball, match } = state;
  state.frozen = true;
  if (shot === 'kickoff') {
    resetPositions(teams);
    resetBall(ball);
    match.phase = 'play';
    match.timeLeft = MATCH_SECONDS;
    state.controlled = teams.ember[5];
  } else if (shot === 'pass') {
    resetPositions(teams);
    resetBall(ball);
    match.phase = 'play';
    match.timeLeft = 87;
    const passer = teams.ember[3];
    const receiver = teams.ember[4];
    const presser = teams.tide[3];
    // The passer has just released the ball, down a lane to the receiver;
    // the Tide presser is clearly behind him, beaten by the pass.
    passer.x = 430; passer.y = 398; passer.face = { x: 0.97, y: 0.23 };
    passer.stamina = 0.62;
    passer.vx = 150; passer.vy = 60; passer.runPhase = 0.3; // still striding after the strike
    receiver.x = 676; receiver.y = 490; receiver.face = { x: 0.9, y: -0.2 };
    receiver.vx = 190; receiver.vy = -60; receiver.runPhase = 0.55; // running onto it
    presser.x = 362; presser.y = 352; presser.face = { x: 0.84, y: 0.55 };
    presser.vx = 170; presser.vy = 110; presser.runPhase = 0.15;
    teams.tide[4].x = 792; teams.tide[4].y = 556; // the other midfielder, pulled off the lane
    // The ball rides mid-lane, and the pass record is set the way passBall
    // leaves it, so the dotted lane and the receiver's ring paint for real.
    ball.x = 568; ball.y = 431; ball.vx = 500; ball.vy = 127; ball.owner = null;
    ball.passFrom = { x: passer.x, y: passer.y };
    ball.passTarget = receiver;
    ball.passAge = 0.32;
    state.controlled = passer;
  } else if (shot === 'shot') {
    resetPositions(teams);
    resetBall(ball);
    match.phase = 'play';
    match.timeLeft = 41;
    const striker = state.teams.ember[5];
    striker.x = 872; striker.y = 452; striker.face = { x: 1, y: -0.2 };
    striker.stamina = 0.8;
    striker.vx = 200; striker.vy = -40; striker.runPhase = 0.4; // caught mid-stride, just after the strike
    const keeper = state.teams.tide[0];
    keeper.x = rightGoalX() - 20; keeper.y = centreY() - 56;
    keeper.dive = 0.4; keeper.diveDir = -1;
    ball.x = 998; ball.y = 424; ball.vx = 545; ball.vy = -66; ball.z = 80; ball.vz = 170; ball.owner = null;
    state.controlled = striker;
  } else if (shot === 'goal') {
    resetPositions(teams);
    resetBall(ball);
    match.timeLeft = 63;
    const scorerP = teams.ember[5];
    scorerP.x = 1064; scorerP.y = 318;
    scorerP.vx = 140; scorerP.vy = 30; scorerP.runPhase = 0.25; // wheeling away in celebration
    teams.ember[6].x = 986; teams.ember[6].y = 512;
    teams.ember[4].x = 900; teams.ember[4].y = 430;
    onGoal(state, 'ember');
    ball.x = rightGoalX() + 15; ball.y = centreY() - 8; ball.vx = 0; ball.vy = 0; ball.owner = null;
    state.controlled = scorerP;
  }
}

initInput();
window.__emberTide = state; // lets a test driver watch the clock and phases
requestAnimationFrame(frame);
