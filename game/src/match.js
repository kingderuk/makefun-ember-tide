// The match itself: the two-minute clock, the score, and the states a game
// moves through — kickoff, open play, the goal celebration and full time —
// plus everything drawn over the pitch: the scoreboard HUD, the stamina
// meter, the GOAL banner, the confetti and the full-time screen.

import { PITCH, centreX, centreY } from './pitch.js';
import { resetPositions } from './teams.js';
import { resetBall } from './ball.js';

export const MATCH_SECONDS = 120;

const CONFETTI_COLOURS = ['#e0342c', '#2456d6', '#ffd83d', '#ffffff', '#57b26a', '#ff8ac2'];

export function createMatch() {
  return {
    score: { ember: 0, tide: 0 },
    timeLeft: MATCH_SECONDS,
    phase: 'kickoff', // kickoff | play | goal | fulltime
    phaseT: 1.2,
    scorer: null, // 'ember' | 'tide' — who scored last, for the banner
    confetti: [],
    excitement: 0, // 0..1, how hard the crowd is bouncing
    whistleDone: false,
  };
}

/** Reset for a kickoff: everyone home, ball at the centre with the team that conceded. */
export function startKickoff(state, kickingTeam) {
  const { match, teams, ball } = state;
  resetPositions(teams);
  resetBall(ball);
  const side = kickingTeam === 'ember' ? teams.ember : teams.tide;
  const taker = side[5]; // a forward takes the kickoff
  taker.x = centreX() + (kickingTeam === 'ember' ? -16 : 16);
  taker.y = centreY();
  taker.face = { x: kickingTeam === 'ember' ? 1 : -1, y: 0 };
  ball.owner = taker;
  ball.lastTouch = taker;
  match.phase = 'kickoff';
  match.phaseT = 1.15;
  match.whistleDone = false;
  state.controlled = teams.ember[3];
}

/** A goal has gone in: update the score and start the celebration. */
export function onGoal(state, side) {
  const { match } = state;
  match.score[side] += 1;
  match.scorer = side;
  match.phase = 'goal';
  match.phaseT = 3.2;
  match.excitement = 1;
  for (let i = 0; i < 150; i++) {
    match.confetti.push({
      x: PITCH.x + Math.random() * PITCH.w,
      y: PITCH.y - 20 - Math.random() * 160,
      vx: (Math.random() - 0.5) * 60,
      vy: 60 + Math.random() * 130,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 9,
      w: 5 + Math.random() * 5,
      c: CONFETTI_COLOURS[(Math.random() * CONFETTI_COLOURS.length) | 0],
      life: 3.4,
    });
  }
  state.sfx.cheer();
}

/** Advance the clock and the phase machine. Play itself lives in main.js. */
export function updateMatch(state, dt) {
  const { match } = state;
  match.excitement = Math.max(0, match.excitement - dt / 3.2);
  for (const bit of match.confetti) {
    bit.x += bit.vx * dt;
    bit.y += bit.vy * dt;
    bit.vy += 130 * dt;
    bit.rot += bit.vr * dt;
    bit.life -= dt;
  }
  match.confetti = match.confetti.filter((b) => b.life > 0 && b.y < PITCH.y + PITCH.h + 30);

  if (match.phase === 'kickoff') {
    match.phaseT -= dt;
    if (match.phaseT <= 0) {
      match.phase = 'play';
      if (!match.whistleDone) { state.sfx.whistle(false); match.whistleDone = true; }
    }
  } else if (match.phase === 'play') {
    match.timeLeft -= dt;
    if (match.timeLeft <= 0) {
      match.timeLeft = 0;
      match.phase = 'fulltime';
      state.sfx.whistle(true);
    }
  } else if (match.phase === 'goal') {
    match.phaseT -= dt;
    if (match.phaseT <= 0) {
      // The team that conceded kicks off again.
      startKickoff(state, match.scorer === 'ember' ? 'tide' : 'ember');
    }
  }
}

function clockText(match) {
  const s = Math.max(0, Math.ceil(match.timeLeft));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** The scoreboard band across the top: kits, score, clock, stamina. */
export function drawHUD(ctx, state) {
  const { match, teams } = state;
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, 1280, 88);
  ctx.fillStyle = '#ffd83d';
  ctx.fillRect(0, 86, 1280, 2);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Ember chip and score.
  ctx.fillStyle = '#e0342c';
  roundRect(ctx, 196, 18, 104, 52, 8); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText('EMBER', 248, 45);
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText(String(match.score.ember), 348, 45);
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillStyle = '#8fa3c8';
  ctx.fillText('—', 392, 45);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText(String(match.score.tide), 436, 45);
  // Tide chip.
  ctx.fillStyle = '#2456d6';
  roundRect(ctx, 480, 18, 104, 52, 8); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText('TIDE', 532, 45);

  // The clock.
  ctx.fillStyle = '#16233c';
  roundRect(ctx, 612, 14, 150, 60, 10); ctx.fill();
  ctx.strokeStyle = '#3a4f7d';
  ctx.lineWidth = 2;
  roundRect(ctx, 612, 14, 150, 60, 10); ctx.stroke();
  ctx.fillStyle = match.timeLeft <= 10 && match.phase === 'play' ? '#ff6b5e' : '#ffffff';
  ctx.font = 'bold 38px ui-monospace, monospace';
  ctx.fillText(clockText(match), 687, 45);

  // Stamina of the player you are driving.
  const stam = state.controlled ? state.controlled.stamina : 1;
  ctx.fillStyle = '#8fa3c8';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('STAMINA', 1006, 28);
  ctx.fillStyle = '#26314a';
  roundRect(ctx, 1006, 38, 238, 18, 6); ctx.fill();
  ctx.fillStyle = stam > 0.35 ? '#57d977' : '#ff6b5e';
  if (stam > 0.01) { roundRect(ctx, 1006, 38, 238 * stam, 18, 6); ctx.fill(); }
  ctx.fillStyle = '#8fa3c8';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText(state.controlled ? `You are the ${state.controlled.role} in red` : '', 1006, 70);

  // Control hints along the bottom.
  ctx.fillStyle = 'rgba(7,11,20,0.88)';
  ctx.fillRect(0, 768, 1280, 32);
  ctx.fillStyle = '#aebedd';
  ctx.font = '15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('WASD / ARROWS  move      J  pass      K  shoot      L / SHIFT  sprint', 640, 785);
  ctx.textAlign = 'left';
}

/** Banners and end screens, drawn over the play: kickoff ribbon, GOAL, full time, and the confetti. */
export function drawOverlay(ctx, state) {
  const { match } = state;
  // Confetti falls over everything while the crowd celebrates.
  for (const bit of match.confetti) {
    ctx.save();
    ctx.translate(bit.x, bit.y);
    ctx.rotate(bit.rot);
    ctx.globalAlpha = Math.min(1, bit.life);
    ctx.fillStyle = bit.c;
    ctx.fillRect(-bit.w / 2, -bit.w / 4, bit.w, bit.w / 2);
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (match.phase === 'kickoff') {
    ctx.fillStyle = 'rgba(7,11,20,0.72)';
    roundRect(ctx, 490, 356, 300, 64, 12); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText(match.score.ember + match.score.tide === 0 ? 'KICK OFF' : 'RESTART', 640, 389);
  } else if (match.phase === 'goal') {
    const flash = 0.82 + Math.sin(state.time * 10) * 0.18;
    ctx.save();
    ctx.translate(640, 330);
    ctx.scale(flash, flash);
    ctx.font = 'bold 118px system-ui, sans-serif';
    ctx.lineWidth = 12;
    ctx.strokeStyle = 'rgba(7,11,20,0.85)';
    ctx.strokeText('GOAL!', 0, 0);
    ctx.fillStyle = match.scorer === 'ember' ? '#ff5a4d' : '#6ea8ff';
    ctx.fillText('GOAL!', 0, 0);
    ctx.restore();
    ctx.fillStyle = 'rgba(7,11,20,0.78)';
    roundRect(ctx, 440, 396, 400, 58, 12); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(`${match.scorer === 'ember' ? 'EMBER' : 'TIDE'} SCORE  ·  ${match.score.ember} — ${match.score.tide}`, 640, 426);
  } else if (match.phase === 'fulltime') {
    ctx.fillStyle = 'rgba(5,8,16,0.80)';
    ctx.fillRect(0, 88, 1280, 712);
    ctx.fillStyle = '#ffd83d';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText('FULL TIME', 640, 268);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText(`EMBER ${match.score.ember} — ${match.score.tide} TIDE`, 640, 348);
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillStyle = match.score.ember > match.score.tide ? '#ff8a7a' : match.score.tide > match.score.ember ? '#9db9ff' : '#e6e2d8';
    const verdict = match.score.ember > match.score.tide
      ? 'Ember take the derby!'
      : match.score.tide > match.score.ember
        ? 'Tide take the derby.'
        : 'Honours even — a draw.';
    ctx.fillText(verdict, 640, 420);
    if (Math.sin(state.time * 3.2) > -0.25) {
      ctx.fillStyle = '#aebedd';
      ctx.font = '20px system-ui, sans-serif';
      ctx.fillText('Press ENTER to play again', 640, 486);
    }
  }
  ctx.textAlign = 'left';
}
