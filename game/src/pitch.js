// The pitch: geometry, painted markings, goals with nets, and the crowd that
// fills the frame around the grass. Everything else in the game measures
// positions against the constants exported here.

export const PITCH = { x: 110, y: 128, w: 1060, h: 596 };
export const GOAL_MOUTH = 156; // the gap between the posts, in pixels
export const GOAL_DEPTH = 30; // how far the net box reaches behind the line

export const centreX = () => PITCH.x + PITCH.w / 2;
export const centreY = () => PITCH.y + PITCH.h / 2;
export const leftGoalX = () => PITCH.x;
export const rightGoalX = () => PITCH.x + PITCH.w;

/** Is the ball's y inside the goal mouth? */
export function inMouth(y) {
  const c = centreY();
  return Math.abs(y - c) < GOAL_MOUTH / 2;
}

// The crowd: a fixed grid of heads in the margins around the pitch, each with
// its own colour and bounce phase, drawn once into a list so every frame is
// cheap. During a goal celebration the whole stand jumps.
const CROWD_COLOURS = ['#d94f3d', '#3d7bd9', '#e8c84a', '#e6e2d8', '#57b26a', '#c96fb0', '#7a4fd0', '#e8873a'];
const crowd = [];
{
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const add = (x, y) => crowd.push({ x, y, r: 3.4 + rnd() * 1.6, c: CROWD_COLOURS[(rnd() * CROWD_COLOURS.length) | 0], ph: rnd() * Math.PI * 2 });
  for (let x = 14; x < 1270; x += 13) { add(x, 100 + (rnd() * 8 - 4)); add(x, 114 + (rnd() * 8 - 4)); }
  for (let x = 14; x < 1270; x += 13) { add(x, 742 + (rnd() * 8 - 4)); add(x, 758 + (rnd() * 8 - 4)); }
  for (let y = 140; y < 730; y += 13) { add(16 + (rnd() * 8 - 4), y); add(32 + (rnd() * 8 - 4), y); add(1248 + (rnd() * 8 - 4), y); add(1264 + (rnd() * 8 - 4), y); }
}

function drawCrowd(ctx, time, excitement) {
  for (const fan of crowd) {
    const jump = excitement > 0 ? Math.abs(Math.sin(time * 9 + fan.ph)) * 7 * excitement : Math.sin(time * 1.6 + fan.ph) * 0.7;
    ctx.fillStyle = fan.c;
    ctx.beginPath();
    ctx.arc(fan.x, fan.y - jump, fan.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawGoal(ctx, x, dir) {
  // dir = -1 for the left goal (net extends to smaller x), +1 for the right.
  const c = centreY();
  const top = c - GOAL_MOUTH / 2;
  const nx = dir < 0 ? x - GOAL_DEPTH : x;
  ctx.fillStyle = 'rgba(240,244,248,0.20)';
  ctx.fillRect(nx, top, GOAL_DEPTH, GOAL_MOUTH);
  ctx.strokeStyle = 'rgba(240,244,248,0.55)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const gx = nx + (GOAL_DEPTH / 4) * i;
    ctx.beginPath(); ctx.moveTo(gx, top); ctx.lineTo(gx, top + GOAL_MOUTH); ctx.stroke();
  }
  for (let i = 0; i <= 6; i++) {
    const gy = top + (GOAL_MOUTH / 6) * i;
    ctx.beginPath(); ctx.moveTo(nx, gy); ctx.lineTo(nx + GOAL_DEPTH, gy); ctx.stroke();
  }
  ctx.strokeStyle = '#f5f7fa';
  ctx.lineWidth = 3;
  ctx.strokeRect(nx, top, GOAL_DEPTH, GOAL_MOUTH);
  // The posts themselves, chunky and bright.
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(x, top, 5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x, top + GOAL_MOUTH, 5, 0, Math.PI * 2); ctx.fill();
}

/** Paint the whole stadium: stands, grass stripes, markings and both goals. */
export function drawPitch(ctx, time, excitement) {
  ctx.fillStyle = '#0a1220';
  ctx.fillRect(0, 88, 1280, 712);
  drawCrowd(ctx, time, excitement);

  // Mowed stripes, alternating down the length of the pitch.
  const stripeW = PITCH.w / 10;
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2f9e4f' : '#279544';
    ctx.fillRect(PITCH.x + i * stripeW, PITCH.y, stripeW + 1, PITCH.h);
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 3;
  ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);

  const cx = centreX();
  const cy = centreY();
  // Halfway line and centre circle.
  ctx.beginPath(); ctx.moveTo(cx, PITCH.y); ctx.lineTo(cx, PITCH.y + PITCH.h); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 72, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();

  // Boxes, six-yard boxes, penalty spots and corner arcs at both ends.
  for (const dir of [-1, 1]) {
    const gx = dir < 0 ? PITCH.x : PITCH.x + PITCH.w;
    const inward = (d) => (dir < 0 ? gx + d : gx - d);
    ctx.strokeRect(Math.min(gx, inward(128)), cy - 152, 128, 304);
    ctx.strokeRect(Math.min(gx, inward(48)), cy - 84, 48, 168);
    ctx.beginPath(); ctx.arc(inward(92), cy, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.arc(inward(92), cy, 58, dir < 0 ? -0.93 : Math.PI - 0.93 + 0, dir < 0 ? 0.93 : Math.PI + 0.93);
    ctx.stroke();
  }
  ctx.lineWidth = 3;
  for (const [qx, qy, a0] of [[PITCH.x, PITCH.y, 0], [PITCH.x + PITCH.w, PITCH.y, Math.PI / 2], [PITCH.x + PITCH.w, PITCH.y + PITCH.h, Math.PI], [PITCH.x, PITCH.y + PITCH.h, -Math.PI / 2]]) {
    ctx.beginPath(); ctx.arc(qx, qy, 14, a0, a0 + Math.PI / 2); ctx.stroke();
  }

  drawGoal(ctx, PITCH.x, -1);
  drawGoal(ctx, PITCH.x + PITCH.w, 1);
}
