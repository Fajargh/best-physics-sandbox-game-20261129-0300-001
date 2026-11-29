// Tumbleworks world — game state, spawners, pre-built scenes and the three challenges.
// The world owns the bodies, the constraints, the particles, the score and the challenge
// rules. The physics engine (physics.js) owns how bodies move; this file owns what exists.

import { BODY, BOMB, FIELD, GRAVITY, MATERIAL, STEP } from './config.js';
import { explode, makeBox, makeCircle, makeRod, makeSpring, setStatic, stepWorld } from './physics.js';

/** Deterministic RNG (mulberry32) so a seed always builds the same scene. */
export function createRandom(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createWorld(random) {
  const world = {
    bodies: [],
    constraints: [],
    particles: [],
    flashes: [],
    gravity: { ...GRAVITY },
    wind: 0,
    timeScale: 1,
    paused: false,
    width: FIELD.width,
    height: FIELD.height,
    groundY: FIELD.groundY,
    score: 0,
    best: 0,
    sceneId: 'tower',
    challenge: { id: null, label: '', status: 'idle', detail: '' },
    knockCount: 0,
    knockTotal: 0,
    basketBall: null,
    bridgeBall: null,
    bridgeGoalX: 0,
    time: 0,
    shake: 0,
    random,
  };
  buildGround(world);
  loadScene(world, 'tower');
  return world;
}

/** The floor and the two side walls, as static bodies the player can build on. */
function buildGround(world) {
  const floor = makeBox(FIELD.width / 2, FIELD.groundY + 40, FIELD.width + 400, 80, {
    static: true, material: 'stone', color: '#3a2f28', edge: '#241c15', kind: 'ground',
  });
  const left = makeBox(-20, FIELD.height / 2, 40, FIELD.height * 2, { static: true, kind: 'wall', color: '#2a3040', edge: '#1a2130' });
  const right = makeBox(FIELD.width + 20, FIELD.height / 2, 40, FIELD.height * 2, { static: true, kind: 'wall', color: '#2a3040', edge: '#1a2130' });
  world.bodies.push(floor, left, right);
}

function materialBody(shape, x, y, size, materialName, extra = {}) {
  const material = MATERIAL[materialName];
  const common = {
    density: material.density,
    restitution: material.restitution,
    friction: material.friction,
    material: materialName,
    color: material.color,
    edge: material.edge,
    ...extra,
  };
  if (shape === 'circle') return makeCircle(x, y, size, common);
  return makeBox(x, y, size.width, size.height, { ...common, angle: extra.angle ?? 0 });
}

export function addBody(world, body) {
  if (world.bodies.length >= BODY.maxBodies + 3) return null;
  world.bodies.push(body);
  return body;
}

export function removeBody(world, body) {
  world.constraints = world.constraints.filter((c) => c.bodyA !== body && c.bodyB !== body);
  const index = world.bodies.indexOf(body);
  if (index !== -1) world.bodies.splice(index, 1);
  if (world.basketBall === body) world.basketBall = null;
  if (world.bridgeBall === body) world.bridgeBall = null;
  // A body that was resting on the removed one must wake up, or it would float asleep.
  for (const other of world.bodies) {
    other.sleeping = false;
    other.sleepTimer = 0;
  }
}

export function clearDynamic(world) {
  const keep = world.bodies.filter((b) => b.kind === 'ground' || b.kind === 'wall');
  world.bodies = keep;
  world.constraints = [];
  world.particles = [];
  world.flashes = [];
  world.basketBall = null;
  world.bridgeBall = null;
  world.challenge = { id: null, label: '', status: 'idle', detail: '' };
  world.knockCount = 0;
  world.knockTotal = 0;
}

/** Remove every dynamic body and rebuild the named scene from scratch. */
export function loadScene(world, sceneId) {
  clearDynamic(world);
  world.sceneId = sceneId;
  world.time = 0;
  if (sceneId === 'tower') buildTower(world);
  else if (sceneId === 'bridge') buildBridge(world);
  else if (sceneId === 'domino') buildDomino(world);
  else if (sceneId === 'catapult') buildCatapult(world);
  else if (sceneId === 'pendulum') buildPendulum(world);
  else if (sceneId === 'basket') buildBasket(world);
}

// ---- Spawners (toolbar tools) ----

export function spawnBall(world, x, y) {
  const material = world.random() < 0.5 ? 'rubber' : 'steel';
  return addBody(world, materialBody('circle', x, y, BODY.ballRadius, material, { kind: 'ball' }));
}

export function spawnBox(world, x, y) {
  const materials = ['wood', 'stone', 'glass'];
  const material = materials[Math.floor(world.random() * materials.length)];
  const size = BODY.boxSize * (0.8 + world.random() * 0.5);
  return addBody(world, materialBody('box', x, y, { width: size, height: size }, material, { kind: 'box', angle: (world.random() - 0.5) * 0.2 }));
}

export function spawnPlank(world, x, y) {
  return addBody(world, materialBody('box', x, y, { width: BODY.plankWidth, height: BODY.plankHeight }, 'wood', { kind: 'plank' }));
}

export function spawnWheel(world, x, y) {
  return addBody(world, materialBody('circle', x, y, BODY.wheelRadius, 'rubber', { kind: 'wheel', wheel: true, friction: 1.2 }));
}

/** A rope is a chain of small beads joined by rods, tied between two anchor points. */
export function spawnRope(world, bodyA, pointA, bodyB, pointB) {
  const ax = bodyA ? pointA.x : pointA.x;
  const ay = bodyA ? pointA.y : pointA.y;
  const bx = bodyB ? pointB.x : pointB.x;
  const by = bodyB ? pointB.y : pointB.y;
  const length = Math.hypot(bx - ax, by - ay);
  const beads = Math.max(2, Math.min(10, Math.round(length / 26)));
  let previous = null;
  let previousLocal = { x: 0, y: 0 };
  for (let i = 1; i < beads; i += 1) {
    const t = i / beads;
    const bead = addBody(world, makeCircle(ax + (bx - ax) * t, ay + (by - ay) * t, 6, {
      density: 0.4, restitution: 0.1, friction: 0.4, material: 'steel',
      color: '#d8c08a', edge: '#8a7440', kind: 'rope-bead',
    }));
    if (!bead) break;
    if (previous) {
      world.constraints.push(makeRod(previous, previousLocal, bead, { x: 0, y: 0 }));
    } else if (bodyA) {
      const local = { x: pointA.x - bodyA.x, y: pointA.y - bodyA.y };
      world.constraints.push(makeRod(bodyA, local, bead, { x: 0, y: 0 }));
    } else {
      world.constraints.push(makeRod(null, { x: ax, y: ay }, bead, { x: 0, y: 0 }));
    }
    previous = bead;
    previousLocal = { x: 0, y: 0 };
  }
  if (previous) {
    if (bodyB) {
      const local = { x: pointB.x - bodyB.x, y: pointB.y - bodyB.y };
      world.constraints.push(makeRod(previous, { x: 0, y: 0 }, bodyB, local));
    } else {
      world.constraints.push(makeRod(previous, { x: 0, y: 0 }, null, { x: bx, y: by }));
    }
  }
  return previous !== null;
}

export function spawnSpring(world, bodyA, pointA, bodyB, pointB) {
  const ax = pointA.x;
  const ay = pointA.y;
  const bx = pointB.x;
  const by = pointB.y;
  const localA = bodyA ? { x: ax - bodyA.x, y: ay - bodyA.y } : { x: ax, y: ay };
  const localB = bodyB ? { x: bx - bodyB.x, y: by - bodyB.y } : { x: bx, y: by };
  const rest = Math.hypot(bx - ax, by - ay) * 0.7;
  world.constraints.push(makeSpring(bodyA, localA, bodyB, localB, rest, 0.03));
  return true;
}

export function detonate(world, x, y) {
  const hit = explode(world.bodies, x, y, BOMB.radius, BOMB.impulse, BOMB.maxSpeed);
  world.flashes.push({ x, y, radius: BOMB.radius, life: 0.35, maxLife: 0.35 });
  world.shake = 10;
  for (let i = 0; i < 26; i += 1) {
    const angle = world.random() * Math.PI * 2;
    const speed = 120 + world.random() * 420;
    world.particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 120,
      life: 0.5 + world.random() * 0.5,
      maxLife: 1,
      size: 2 + world.random() * 4,
      color: ['#f2c94c', '#e5534b', '#ff9a3c', '#fff3c4'][Math.floor(world.random() * 4)],
    });
  }
  return hit.length;
}

// ---- Pre-built scenes ----

/** A pyramid tower of crates with three golden target blocks to knock down. Every upper
 * box sits exactly on one box below (spacing equals the box width), never bridging a
 * gap: a bridging box slowly wedges its two supports apart and the tower sheds rows.
 */
function buildTower(world) {
  const cx = FIELD.width / 2;
  const baseY = FIELD.groundY;
  const rows = [
    { count: 4, offset: -1.5 },
    { count: 3, offset: -1 },
    { count: 2, offset: -0.5 },
  ];
  for (let row = 0; row < rows.length; row += 1) {
    const { count, offset } = rows[row];
    const y = baseY - 27 - row * 55;
    for (let i = 0; i < count; i += 1) {
      const x = cx + (offset + i) * 54;
      const isTarget = (row === 1 && i === 0) || (row === 2 && i === 1);
      const material = isTarget ? 'target' : row % 2 === 0 ? 'wood' : 'stone';
      addBody(world, materialBody('box', x, y, { width: 54, height: 54 }, material, {
        kind: 'tower-block', target: isTarget,
      }));
    }
  }
  // The capstone sits directly on the left box of the top row, never bridging.
  addBody(world, materialBody('box', cx - 27, baseY - 27 - 3 * 55, { width: 54, height: 54 }, 'target', {
    kind: 'tower-block', target: true,
  }));
  world.challenge = { id: 'tower', label: 'Knock down all 3 golden targets', status: 'running', detail: '0 / 3 targets down' };
  world.knockTotal = 3;
  world.knockCount = 0;
}

/** Two cliffs with a gap: planks to bridge, then roll the steel weight across. */
function buildBridge(world) {
  const gapLeft = 470;
  const gapRight = 810;
  const top = FIELD.groundY - 130;
  addBody(world, makeBox(gapLeft - 110, top + 65, 260, 130, { static: true, material: 'stone', color: '#4d545e', edge: '#2e333b', kind: 'cliff' }));
  addBody(world, makeBox(gapRight + 110, top + 65, 260, 130, { static: true, material: 'stone', color: '#4d545e', edge: '#2e333b', kind: 'cliff' }));
  // Starter planks lying stacked on the right of the left cliff, ready to be dragged
  // across the gap; the steel weight rests on the left of the cliff, out of their way.
  addBody(world, materialBody('box', gapLeft - 50, top - 7, { width: 120, height: 14 }, 'wood', { kind: 'plank' }));
  addBody(world, materialBody('box', gapLeft - 50, top - 21, { width: 120, height: 14 }, 'wood', { kind: 'plank' }));
  addBody(world, materialBody('box', gapLeft - 50, top - 35, { width: 120, height: 14 }, 'wood', { kind: 'plank' }));
  // The steel weight, parked on the left cliff.
  const weight = addBody(world, materialBody('circle', gapLeft - 190, top - 34, 34, 'steel', { kind: 'bridge-weight' }));
  world.bridgeBall = weight;
  world.bridgeGoalX = gapRight + 60;
  world.challenge = { id: 'bridge', label: 'Bridge the gap, then roll the steel weight across', status: 'running', detail: 'Weight has not crossed yet' };
}

/** A run of dominoes with a pusher ball on a ramp. */
function buildDomino(world) {
  const startX = 180;
  const dominoW = 16;
  const dominoH = 84;
  for (let i = 0; i < 16; i += 1) {
    const x = startX + i * 52;
    const y = FIELD.groundY - dominoH / 2;
    const color = i % 4 === 0 ? '#e5534b' : i % 4 === 1 ? '#4fc3f7' : i % 4 === 2 ? '#f2c94c' : '#5fd68a';
    addBody(world, makeBox(x, y, dominoW, dominoH, {
      density: 0.7, restitution: 0.1, friction: 0.4, material: 'wood',
      color, edge: '#20242e', kind: 'domino',
    }));
  }
  // A ramp sloping down to the right and a heavy ball that rolls down into the first domino.
  addBody(world, makeBox(90, FIELD.groundY - 120, 150, 14, { static: true, angle: 0.5, material: 'stone', color: '#4d545e', edge: '#2e333b', kind: 'ramp' }));
  addBody(world, materialBody('circle', 60, FIELD.groundY - 220, 26, 'steel', { kind: 'ball' }));
  world.challenge = { id: 'domino', label: 'Topple all 16 dominoes', status: 'running', detail: '0 / 16 down' };
  world.knockTotal = 16;
  world.knockCount = 0;
}

/** A seesaw catapult: drop weight on one end, launch the ball on the other. */
function buildCatapult(world) {
  const pivotX = FIELD.width / 2;
  const pivotY = FIELD.groundY - 60;
  const pivot = makeBox(pivotX, pivotY, 26, 26, { static: true, material: 'stone', color: '#4d545e', edge: '#2e333b', kind: 'pivot' });
  addBody(world, pivot);
  const arm = materialBody('box', pivotX, pivotY - 20, { width: 320, height: 16 }, 'wood', { kind: 'catapult-arm', angle: 0.12 });
  addBody(world, arm);
  // Pin the arm to the pivot so it pivots instead of falling.
  world.constraints.push(makeRod(pivot, { x: 0, y: 0 }, arm, { x: 0, y: 0 }));
  // The ball rides the arm's high (right) end; the stone drops on the low (left) end.
  const ball = materialBody('circle', pivotX + 130, pivotY - 55, 20, 'rubber', { kind: 'ball' });
  addBody(world, ball);
  // A heavy stone block parked high above the arm's low end, ready to drop.
  addBody(world, materialBody('box', pivotX - 140, pivotY - 340, { width: 64, height: 64 }, 'stone', { kind: 'box' }));
  world.challenge = { id: 'catapult', label: 'Launch the ball over the far wall', status: 'running', detail: 'Drop the stone on the arm' };
}

/** A pendulum: a heavy ball on a rod, swinging over a stack of crates. */
function buildPendulum(world) {
  const anchorX = FIELD.width / 2;
  const anchorY = 120;
  const anchor = makeBox(anchorX, anchorY, 30, 30, { static: true, material: 'stone', color: '#4d545e', edge: '#2e333b', kind: 'anchor' });
  addBody(world, anchor);
  const ball = materialBody('circle', anchorX + 200, anchorY + 260, 34, 'steel', { kind: 'pendulum-ball' });
  addBody(world, ball);
  world.constraints.push(makeRod(anchor, { x: 0, y: 0 }, ball, { x: 0, y: 0 }));
  // A stack of crates under the swing path, waiting to be smashed.
  const baseY = FIELD.groundY;
  for (let row = 0; row < 3; row += 1) {
    for (let i = 0; i < 3 - row; i += 1) {
      addBody(world, materialBody('box', anchorX + 130 + (i - (2 - row) / 2) * 56, baseY - 27 - row * 55, { width: 54, height: 54 }, row === 2 ? 'target' : 'wood', {
        kind: 'tower-block', target: row === 2,
      }));
    }
  }
  world.challenge = { id: 'pendulum', label: 'Smash the golden block with the pendulum', status: 'running', detail: 'Swing the ball into the stack' };
  world.knockTotal = 1;
  world.knockCount = 0;
}

/** A basket (two walls and a floor) with a ball to drop in from a platform. */
function buildBasket(world) {
  const bx = 880;
  const by = FIELD.groundY;
  addBody(world, makeBox(bx, by - 7, 150, 14, { static: true, material: 'stone', color: '#4d545e', edge: '#2e333b', kind: 'basket-floor' }));
  addBody(world, makeBox(bx - 78, by - 55, 14, 110, { static: true, material: 'stone', color: '#4d545e', edge: '#2e333b', kind: 'basket-wall' }));
  addBody(world, makeBox(bx + 78, by - 55, 14, 110, { static: true, material: 'stone', color: '#4d545e', edge: '#2e333b', kind: 'basket-wall' }));
  // A platform on the left with the ball on it.
  addBody(world, makeBox(300, by - 190, 220, 14, { static: true, material: 'wood', color: '#8a5a28', edge: '#5d3c18', kind: 'platform' }));
  const ball = materialBody('circle', 300, by - 230, 22, 'rubber', { kind: 'basket-ball' });
  addBody(world, ball);
  world.basketBall = ball;
  world.challenge = { id: 'basket', label: 'Get the ball into the basket', status: 'running', detail: 'Push the ball off the platform' };
}

// ---- Challenges and the step ----

/** A target counts as knocked down once it has moved well away from where it started. */
function updateKnockdowns(world) {
  if (world.challenge.id !== 'tower' && world.challenge.id !== 'domino' && world.challenge.id !== 'pendulum') return;
  let count = 0;
  for (const body of world.bodies) {
    if (!body.target && world.challenge.id !== 'domino') continue;
    if (world.challenge.id === 'domino' && body.kind !== 'domino') continue;
    if (body.knocked) { count += 1; continue; }
    const moved = Math.hypot(body.x - body.homeX, body.y - body.homeY);
    const tipped = Math.abs(body.angle) > 0.6;
    if (moved > 70 || tipped) {
      body.knocked = true;
      count += 1;
      world.score += 25;
    }
  }
  world.knockCount = count;
  if (world.knockTotal > 0) {
    const label = world.challenge.id === 'domino' ? 'dominoes' : 'targets';
    world.challenge.detail = `${count} / ${world.knockTotal} ${label} down`;
    if (count >= world.knockTotal && world.challenge.status === 'running') {
      world.challenge.status = 'won';
      world.score += 100;
      world.challenge.detail = 'Challenge complete! +100';
    }
  }
}

function updateChallenge(world) {
  if (world.challenge.id === 'basket' && world.basketBall && world.challenge.status === 'running') {
    const ball = world.basketBall;
    const inBasket = ball.x > 810 && ball.x < 950 && ball.y > FIELD.groundY - 120 && ball.y < FIELD.groundY;
    const slow = Math.hypot(ball.vx, ball.vy) < 60;
    if (inBasket && slow) {
      world.challenge.status = 'won';
      world.score += 150;
      world.challenge.detail = 'Ball in the basket! +150';
    } else if (ball.y > FIELD.groundY - 30 && !inBasket) {
      world.challenge.detail = 'Missed — press R to reset the scene';
    }
  }
  if (world.challenge.id === 'bridge' && world.bridgeBall && world.challenge.status === 'running') {
    const ball = world.bridgeBall;
    if (ball.x > world.bridgeGoalX && ball.y < FIELD.groundY - 40) {
      world.challenge.status = 'won';
      world.score += 150;
      world.challenge.detail = 'The weight crossed! +150';
    } else if (ball.y > FIELD.groundY - 50 && ball.x < 470) {
      world.challenge.detail = 'The weight fell — rebuild the bridge (R to reset)';
    }
  }
  if (world.challenge.id === 'catapult' && world.challenge.status === 'running') {
    for (const body of world.bodies) {
      if (body.kind === 'ball' && body.x > 1050) {
        world.challenge.status = 'won';
        world.score += 150;
        world.challenge.detail = 'Launched over the wall! +150';
        break;
      }
    }
  }
  updateKnockdowns(world);
}

/** Advance the world one fixed step, then update particles, flashes and challenges. */
export function step(world, dt) {
  if (world.paused) return;
  const scaled = dt * world.timeScale;
  stepWorld(world, scaled);
  world.time += scaled;
  if (world.shake > 0) world.shake = Math.max(0, world.shake - scaled * 40);
  for (const flash of world.flashes) flash.life -= scaled;
  world.flashes = world.flashes.filter((f) => f.life > 0);
  for (const p of world.particles) {
    p.vy += 500 * scaled;
    p.x += p.vx * scaled;
    p.y += p.vy * scaled;
    p.life -= scaled;
  }
  world.particles = world.particles.filter((p) => p.life > 0 && p.y < FIELD.height + 20);
  updateChallenge(world);
}

export { FIELD, STEP };

