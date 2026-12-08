// Keyboard control for the Ember player: WASD or the arrow keys to move,
// J / Z to pass, K / X to shoot, L or Shift to sprint, Enter to restart
// after full time. Keys are tracked as held-state plus a pressed-this-frame
// edge for the striking keys.

const held = new Set();
const pressed = new Set();

const MOVE_KEYS = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
};

export function initInput() {
  window.addEventListener('keydown', (e) => {
    if (MOVE_KEYS[e.code] || ['KeyJ', 'KeyK', 'KeyL', 'KeyZ', 'KeyX', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    held.add(e.code);
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());
}

/** The movement direction the player is asking for, as a unit-ish vector. */
export function moveVector() {
  let x = 0;
  let y = 0;
  for (const code of held) {
    const dir = MOVE_KEYS[code];
    if (dir === 'up') y -= 1;
    else if (dir === 'down') y += 1;
    else if (dir === 'left') x -= 1;
    else if (dir === 'right') x += 1;
  }
  if (x !== 0 && y !== 0) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
  return { x, y };
}

export const sprintHeld = () => held.has('KeyL') || held.has('ShiftLeft') || held.has('ShiftRight');
export const passPressed = () => pressed.has('KeyJ') || pressed.has('KeyZ');
export const shootPressed = () => pressed.has('KeyK') || pressed.has('KeyX');
export const restartPressed = () => pressed.has('Enter');

/** Clear the per-frame edge set; call once at the end of each frame. */
export function endFrame() {
  pressed.clear();
}
