// Tumbleworks — every tuning number and colour in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below depends on
// the screen size. All physics runs in world units (pixels, seconds, kilograms-ish).

export const FIELD = { width: 1280, height: 720, groundY: 648 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Solver iterations per step for collisions and constraints. */
export const SOLVER_ITERATIONS = 10;

export const GRAVITY = { x: 0, y: 980 };

/** Gravity presets cycled with the G key: Moon, Earth, Jupiter, Zero-G. */
export const GRAVITY_PRESETS = [
  { name: 'Moon', x: 0, y: 160 },
  { name: 'Earth', x: 0, y: 980 },
  { name: 'Jupiter', x: 0, y: 2200 },
  { name: 'Zero-G', x: 0, y: 0 },
];

export const BODY = {
  ballRadius: 22,
  ballDensity: 1.0,
  boxSize: 56,
  boxDensity: 1.0,
  plankWidth: 120,
  plankHeight: 14,
  wheelRadius: 30,
  maxBodies: 220,
  sleepSpeed: 8,
  sleepTime: 0.6,
  linearDamping: 0.001,
  angularDamping: 0.01,
};

export const BOMB = { radius: 190, impulse: 26000, maxSpeed: 900 };

export const MATERIAL = {
  wood: { color: '#c98f4e', edge: '#8a5a28', density: 0.8, restitution: 0.15, friction: 0.6 },
  steel: { color: '#9aa7b8', edge: '#5d6b7d', density: 2.2, restitution: 0.1, friction: 0.45 },
  rubber: { color: '#e5534b', edge: '#8f2b26', density: 0.9, restitution: 0.85, friction: 0.9 },
  stone: { color: '#7d8590', edge: '#4d545e', density: 1.8, restitution: 0.05, friction: 0.7 },
  target: { color: '#f2c94c', edge: '#a8871f', density: 1.0, restitution: 0.3, friction: 0.5 },
  glass: { color: '#7fd4e6', edge: '#3d8fa3', density: 0.6, restitution: 0.4, friction: 0.2 },
};

export const PALETTE = {
  backdrop: '#141a26',
  skyTop: '#1c2436',
  skyBottom: '#2b3a55',
  ground: '#3a2f28',
  groundTop: '#5d4a35',
  grid: 'rgba(255,255,255,0.045)',
  panel: '#202839',
  panelEdge: '#39445c',
  text: '#eef1f5',
  muted: '#9aa4b5',
  accent: '#f2c94c',
  danger: '#e5534b',
  good: '#5fd68a',
  toolbar: '#1a2130',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'tumbleworks.best';

/** Tool ids, in toolbar order. Keys 1-9 select them. */
export const TOOLS = [
  { id: 'ball', key: '1', label: 'Ball', hint: 'Click to drop a bouncy ball' },
  { id: 'box', key: '2', label: 'Box', hint: 'Click to drop a crate' },
  { id: 'plank', key: '3', label: 'Plank', hint: 'Click to drop a plank' },
  { id: 'wheel', key: '4', label: 'Wheel', hint: 'Click to drop a wheel' },
  { id: 'rope', key: '5', label: 'Rope', hint: 'Drag from one body to another to tie them' },
  { id: 'spring', key: '6', label: 'Spring', hint: 'Drag from one body to another to spring them' },
  { id: 'bomb', key: '7', label: 'Bomb', hint: 'Click to detonate an explosion' },
  { id: 'grab', key: '8', label: 'Grab', hint: 'Drag bodies around' },
  { id: 'erase', key: '9', label: 'Erase', hint: 'Click a body to remove it' },
];

export const SCENES = [
  { id: 'tower', label: 'Tower' },
  { id: 'bridge', label: 'Bridge' },
  { id: 'domino', label: 'Domino' },
  { id: 'catapult', label: 'Catapult' },
  { id: 'pendulum', label: 'Pendulum' },
  { id: 'basket', label: 'Basket' },
];
