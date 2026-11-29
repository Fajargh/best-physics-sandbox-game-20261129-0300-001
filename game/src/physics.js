// Tumbleworks physics — a small 2D rigid-body engine written from scratch. Circles and
// oriented boxes, SAT collision, impulse resolution with friction and restitution, rod and
// spring constraints, sleeping bodies, fixed-step integration. No library anywhere.
//
// A body is a plain object: { shape, x, y, angle, vx, vy, angVel, invMass, invInertia,
// width, height, radius, restitution, friction, density, static, sleeping, sleepTimer,
// material, color, edge, id, kind, pinned }. Static bodies have invMass 0 and never move.
// All angles are radians; positions are world pixels; time is seconds.

import { SOLVER_ITERATIONS } from './config.js';

let nextBodyId = 1;

export function makeBody(shape, opts) {
  const body = {
    shape,
    x: opts.x ?? 0,
    y: opts.y ?? 0,
    angle: opts.angle ?? 0,
    vx: opts.vx ?? 0,
    vy: opts.vy ?? 0,
    angVel: opts.angVel ?? 0,
    width: opts.width ?? 0,
    height: opts.height ?? 0,
    radius: opts.radius ?? 0,
    density: opts.density ?? 1,
    restitution: opts.restitution ?? 0.2,
    friction: opts.friction ?? 0.5,
    static: !!opts.static,
    pinned: !!opts.pinned,
    sleeping: false,
    sleepTimer: 0,
    material: opts.material ?? 'wood',
    color: opts.color ?? '#c98f4e',
    edge: opts.edge ?? '#8a5a28',
    id: nextBodyId,
    kind: opts.kind ?? 'body',
    target: !!opts.target,
    homeX: opts.x ?? 0,
    homeY: opts.y ?? 0,
    knocked: false,
    wheel: shape === 'circle' && !!opts.wheel,
  };
  nextBodyId += 1;
  if (body.static || body.pinned) {
    body.invMass = 0;
    body.invInertia = 0;
  } else if (shape === 'circle') {
    const mass = body.density * Math.PI * body.radius * body.radius / 1000;
    body.invMass = 1 / mass;
    body.invInertia = 1 / (0.5 * mass * body.radius * body.radius);
  } else {
    const mass = body.density * body.width * body.height / 1000;
    body.invMass = 1 / mass;
    body.invInertia = 1 / (mass * (body.width * body.width + body.height * body.height) / 12);
  }
  return body;
}

export function makeCircle(x, y, radius, opts = {}) {
  return makeBody('circle', { ...opts, x, y, radius });
}

export function makeBox(x, y, width, height, opts = {}) {
  return makeBody('box', { ...opts, x, y, width, height });
}

export function setStatic(body, value) {
  body.static = value;
  if (value) {
    body.invMass = 0;
    body.invInertia = 0;
    body.vx = 0;
    body.vy = 0;
    body.angVel = 0;
  } else if (body.shape === 'circle') {
    const mass = body.density * Math.PI * body.radius * body.radius / 1000;
    body.invMass = 1 / mass;
    body.invInertia = 1 / (0.5 * mass * body.radius * body.radius);
  } else {
    const mass = body.density * body.width * body.height / 1000;
    body.invMass = 1 / mass;
    body.invInertia = 1 / (mass * (body.width * body.width + body.height * body.height) / 12);
  }
}

function cross2(ax, ay, bx, by) {
  return ax * by - ay * bx;
}

/** Velocity of a point on a body (linear + rotational). */
function pointVelocity(body, px, py) {
  const rx = px - body.x;
  const ry = py - body.y;
  return { x: body.vx - body.angVel * ry, y: body.vy + body.angVel * rx };
}

/** Apply an impulse at a point; a strong impulse wakes a sleeping body, a small one (the
 * everyday push of a resting contact) does not, so a settled stack can stay asleep. */
function applyImpulse(body, jx, jy, px, py) {
  if (body.invMass === 0) return;
  if (Math.abs(jx) > 30 || Math.abs(jy) > 30) {
    body.sleeping = false;
    body.sleepTimer = 0;
  }
  body.vx += jx * body.invMass;
  body.vy += jy * body.invMass;
  const rx = px - body.x;
  const ry = py - body.y;
  body.angVel += body.invInertia * cross2(rx, ry, jx, jy);
}

/**
 * Resolve one contact: a normal impulse (with restitution; otherwise the relative normal
 * velocity is driven to zero, so a resting stack comes to rest instead of keeping a
 * separating bias velocity) plus a small positional correction for penetration, and a
 * tangential friction impulse. Each direction uses its own effective mass at the contact
 * point — using the normal mass for friction overshoots and pumps energy into the stack.
 * `normal` points from A to B; `point` is the contact point.
 */
function resolveContact(a, b, point, normal, penetration, dt) {
  const invSum = a.invMass + b.invMass;
  if (invSum === 0) return;
  // Positional correction (split by inverse mass, with a little slop): it moves bodies
  // apart without adding velocity, so resting stacks settle instead of jittering.
  if (penetration > 0.5) {
    const correction = (penetration - 0.5) / invSum * 0.2;
    const cx = normal.x * correction;
    const cy = normal.y * correction;
    if (a.invMass > 0) { a.x -= cx * a.invMass; a.y -= cy * a.invMass; }
    if (b.invMass > 0) { b.x += cx * b.invMass; b.y += cy * b.invMass; }
  }

  const raX = point.x - a.x;
  const raY = point.y - a.y;
  const rbX = point.x - b.x;
  const rbY = point.y - b.y;
  const rnA = cross2(raX, raY, normal.x, normal.y);
  const rnB = cross2(rbX, rbY, normal.x, normal.y);
  const kn = invSum + a.invInertia * rnA * rnA + b.invInertia * rnB * rnB;
  const va = pointVelocity(a, point.x, point.y);
  const vb = pointVelocity(b, point.x, point.y);
  const velAlong = (vb.x - va.x) * normal.x + (vb.y - va.y) * normal.y;
  const restitution = Math.min(a.restitution, b.restitution);
  const target = velAlong < -60 ? -restitution * velAlong : 0;
  const jn = (target - velAlong) / kn;
  if (jn <= 0) return;
  // A real hit wakes sleeping bodies; the small impulses of a resting stack do not.
  if (jn > 30) {
    a.sleeping = false;
    b.sleeping = false;
    a.sleepTimer = 0;
    b.sleepTimer = 0;
  }
  const jx = normal.x * jn;
  const jy = normal.y * jn;
  applyImpulse(a, -jx, -jy, point.x, point.y);
  applyImpulse(b, jx, jy, point.x, point.y);

  // Friction: Coulomb, clamped to mu * |normal impulse|, with its own effective mass.
  const tx = -normal.y;
  const ty = normal.x;
  const va2 = pointVelocity(a, point.x, point.y);
  const vb2 = pointVelocity(b, point.x, point.y);
  const velTangent = (vb2.x - va2.x) * tx + (vb2.y - va2.y) * ty;
  const rtA = cross2(raX, raY, tx, ty);
  const rtB = cross2(rbX, rbY, tx, ty);
  const kt = invSum + a.invInertia * rtA * rtA + b.invInertia * rtB * rtB;
  const mu = Math.sqrt(a.friction * b.friction);
  let jt = -velTangent / kt;
  jt = Math.max(-mu * jn, Math.min(mu * jn, jt));
  applyImpulse(a, -tx * jt, -ty * jt, point.x, point.y);
  applyImpulse(b, tx * jt, ty * jt, point.x, point.y);
}

function collideCircleCircle(a, b, dt) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distSq = dx * dx + dy * dy;
  const radiusSum = a.radius + b.radius;
  if (distSq >= radiusSum * radiusSum) return;
  const dist = Math.sqrt(distSq) || 0.001;
  const nx = dx / dist;
  const ny = dy / dist;
  const point = { x: a.x + nx * a.radius, y: a.y + ny * a.radius };
  resolveContact(a, b, point, { x: nx, y: ny }, radiusSum - dist, dt);
}

function collideCircleBox(circle, box, dt) {
  const cos = Math.cos(-box.angle);
  const sin = Math.sin(-box.angle);
  const dx = circle.x - box.x;
  const dy = circle.y - box.y;
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;
  const hw = box.width / 2;
  const hh = box.height / 2;
  const cx = Math.max(-hw, Math.min(hw, lx));
  const cy = Math.max(-hh, Math.min(hh, ly));
  const localDx = lx - cx;
  const localDy = ly - cy;
  const distSq = localDx * localDx + localDy * localDy;
  if (distSq >= circle.radius * circle.radius) return;
  let nx;
  let ny;
  let penetration;
  if (distSq > 0.0001) {
    const dist = Math.sqrt(distSq);
    nx = localDx / dist;
    ny = localDy / dist;
    penetration = circle.radius - dist;
  } else {
    // Circle centre is inside the box: push out along the shallowest axis.
    const pushX = hw - Math.abs(lx);
    const pushY = hh - Math.abs(ly);
    if (pushX < pushY) {
      nx = lx >= 0 ? 1 : -1;
      ny = 0;
      penetration = pushX + circle.radius;
    } else {
      nx = 0;
      ny = ly >= 0 ? 1 : -1;
      penetration = pushY + circle.radius;
    }
  }
  // Rotate the local normal back into world space.
  const wnx = nx * Math.cos(box.angle) - ny * Math.sin(box.angle);
  const wny = nx * Math.sin(box.angle) + ny * Math.cos(box.angle);
  // Normal must point from the box to the circle.
  const toCircleX = circle.x - box.x;
  const toCircleY = circle.y - box.y;
  const flip = wnx * toCircleX + wny * toCircleY < 0 ? -1 : 1;
  // Contact point in world space: closest point on the box, recomputed cleanly.
  const ccx = box.x + cx * Math.cos(box.angle) - cy * Math.sin(box.angle);
  const ccy = box.y + cx * Math.sin(box.angle) + cy * Math.cos(box.angle);
  resolveContact(box, circle, { x: ccx, y: ccy }, { x: wnx * flip, y: wny * flip }, penetration, dt);
}

/** Box corners in world space, in order. */
function boxCorners(box) {
  const cos = Math.cos(box.angle);
  const sin = Math.sin(box.angle);
  const hw = box.width / 2;
  const hh = box.height / 2;
  const local = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  return local.map(([lx, ly]) => ({ x: box.x + lx * cos - ly * sin, y: box.y + lx * sin + ly * cos }));
}

function projectOntoAxis(corners, ax, ay) {
  let min = Infinity;
  let max = -Infinity;
  for (const p of corners) {
    const d = p.x * ax + p.y * ay;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return { min, max };
}

function collideBoxBox(a, b, dt) {
  const ca = boxCorners(a);
  const cb = boxCorners(b);
  const cosA = Math.cos(a.angle);
  const sinA = Math.sin(a.angle);
  const cosB = Math.cos(b.angle);
  const sinB = Math.sin(b.angle);
  const axes = [
    { owner: 'A', local: 0, x: cosA, y: sinA },
    { owner: 'A', local: 1, x: -sinA, y: cosA },
    { owner: 'B', local: 0, x: cosB, y: sinB },
    { owner: 'B', local: 1, x: -sinB, y: cosB },
  ];
  let bestOverlap = Infinity;
  let bestAxis = null;
  for (const axis of axes) {
    const pa = projectOntoAxis(ca, axis.x, axis.y);
    const pb = projectOntoAxis(cb, axis.x, axis.y);
    const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
    if (overlap <= 0) return;
    if (overlap < bestOverlap) {
      bestOverlap = overlap;
      bestAxis = axis;
    }
  }
  // Normal points from A to B.
  let nx = bestAxis.x;
  let ny = bestAxis.y;
  if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  // Two-point contact manifold by reference-face clipping: the reference face is the
  // face of the box that owns the separating axis, facing the other box; the incident
  // face is the other box's most opposing face, clipped to the reference face's span.
  // One averaged point cannot balance torque when a box bridges two boxes below.
  const refBox = bestAxis.owner === 'A' ? a : b;
  const incBox = bestAxis.owner === 'A' ? b : a;
  const refFaceNormal = bestAxis.owner === 'A'
    ? { x: nx, y: ny }
    : { x: -nx, y: -ny };
  const refHalf = bestAxis.local === 0 ? refBox.width / 2 : refBox.height / 2;
  const refLen = bestAxis.local === 0 ? refBox.height / 2 : refBox.width / 2;
  const refCentre = {
    x: refBox.x + refFaceNormal.x * refHalf,
    y: refBox.y + refFaceNormal.y * refHalf,
  };
  const tangent = { x: -refFaceNormal.y, y: refFaceNormal.x };
  // The incident box's face whose outward normal most opposes the reference face.
  const incCos = Math.cos(incBox.angle);
  const incSin = Math.sin(incBox.angle);
  const incFaces = [
    { n: { x: incCos, y: incSin }, local: 0, sign: 1 },
    { n: { x: -incCos, y: -incSin }, local: 0, sign: -1 },
    { n: { x: -incSin, y: incCos }, local: 1, sign: 1 },
    { n: { x: incSin, y: -incCos }, local: 1, sign: -1 },
  ];
  let incFace = incFaces[0];
  let bestDot = Infinity;
  for (const face of incFaces) {
    const d = face.n.x * refFaceNormal.x + face.n.y * refFaceNormal.y;
    if (d < bestDot) {
      bestDot = d;
      incFace = face;
    }
  }
  const hw = incBox.width / 2;
  const hh = incBox.height / 2;
  const faceCorners = incFace.local === 0
    ? (incFace.sign > 0 ? [[hw, -hh], [hw, hh]] : [[-hw, -hh], [-hw, hh]])
    : (incFace.sign > 0 ? [[-hw, hh], [hw, hh]] : [[-hw, -hh], [hw, -hh]]);
  const toWorld = ([lx, ly]) => ({
    x: incBox.x + lx * incCos - ly * incSin,
    y: incBox.y + lx * incSin + ly * incCos,
  });
  const points = [];
  for (const corner of faceCorners) {
    const p = toWorld(corner);
    // Clip the incident point to the reference face's span.
    const s = (p.x - refCentre.x) * tangent.x + (p.y - refCentre.y) * tangent.y;
    if (s > refLen) {
      p.x -= tangent.x * (s - refLen);
      p.y -= tangent.y * (s - refLen);
    } else if (s < -refLen) {
      p.x -= tangent.x * (s + refLen);
      p.y -= tangent.y * (s + refLen);
    }
    const pen = (refCentre.x - p.x) * refFaceNormal.x + (refCentre.y - p.y) * refFaceNormal.y;
    if (pen > -0.5) points.push({ point: p, pen: Math.max(pen, 0) });
  }
  if (points.length === 0) {
    // Fallback: the averaged deepest point (keeps the pair from passing through).
    const deepest = (corners, dirX, dirY) => {
      let bestD = -Infinity;
      for (const p of corners) {
        const d = p.x * dirX + p.y * dirY;
        if (d > bestD) bestD = d;
      }
      let sx = 0;
      let sy = 0;
      let count = 0;
      for (const p of corners) {
        const d = p.x * dirX + p.y * dirY;
        if (d >= bestD - 1) {
          sx += p.x;
          sy += p.y;
          count += 1;
        }
      }
      return { x: sx / count, y: sy / count };
    };
    const pa = deepest(ca, nx, ny);
    const pb = deepest(cb, -nx, -ny);
    points.push({ point: { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 }, pen: bestOverlap });
  }
  for (const contact of points) {
    resolveContact(a, b, contact.point, { x: nx, y: ny }, contact.pen, dt);
  }
}

function collidePair(a, b, dt) {
  if (a.invMass === 0 && b.invMass === 0) return;
  if (a.sleeping && b.sleeping) return;
  if (a.shape === 'circle' && b.shape === 'circle') collideCircleCircle(a, b, dt);
  else if (a.shape === 'circle') collideCircleBox(a, b, dt);
  else if (b.shape === 'circle') collideCircleBox(b, a, dt);
  else collideBoxBox(a, b, dt);
}

// ---- Constraints ----

/**
 * A rod keeps two anchor points at a fixed distance. Each anchor is a body plus a local
 * offset, or a fixed world point (body null). Solved by direct position projection.
 */
export function makeRod(bodyA, localA, bodyB, localB) {
  const ax = bodyA ? bodyA.x + localA.x : localA.x;
  const ay = bodyA ? bodyA.y + localA.y : localA.y;
  const bx = bodyB ? bodyB.x + localB.x : localB.x;
  const by = bodyB ? bodyB.y + localB.y : localB.y;
  const dx = bx - ax;
  const dy = by - ay;
  return {
    type: 'rod',
    bodyA,
    localA,
    bodyB,
    localB,
    restLength: Math.hypot(dx, dy),
    stiffness: 1,
  };
}

/** A spring pulls two anchors toward their rest length with Hooke's law (a force, each step). */
export function makeSpring(bodyA, localA, bodyB, localB, restLength, stiffness) {
  return {
    type: 'spring',
    bodyA,
    localA,
    bodyB,
    localB,
    restLength,
    stiffness: stiffness ?? 0.02,
  };
}

function anchorWorld(constraint, which) {
  const body = which === 'A' ? constraint.bodyA : constraint.bodyB;
  const local = which === 'A' ? constraint.localA : constraint.localB;
  if (!body) return { x: local.x, y: local.y };
  const cos = Math.cos(body.angle);
  const sin = Math.sin(body.angle);
  return { x: body.x + local.x * cos - local.y * sin, y: body.y + local.x * sin + local.y * cos };
}

function solveRod(constraint) {
  const a = anchorWorld(constraint, 'A');
  const b = anchorWorld(constraint, 'B');
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  const dist = Math.hypot(dx, dy) || 0.001;
  const diff = (dist - constraint.restLength) / dist;
  dx *= diff;
  dy *= diff;
  const invA = constraint.bodyA ? constraint.bodyA.invMass : 0;
  const invB = constraint.bodyB ? constraint.bodyB.invMass : 0;
  const sum = invA + invB;
  if (sum === 0) return;
  const fa = invA / sum;
  const fb = invB / sum;
  if (constraint.bodyA) {
    constraint.bodyA.x += dx * fa;
    constraint.bodyA.y += dy * fa;
  }
  if (constraint.bodyB) {
    constraint.bodyB.x -= dx * fb;
    constraint.bodyB.y -= dy * fb;
  }
  // A rod also constrains velocity: the anchors must not move apart along the rod, or
  // gravity's radial velocity accumulates unseen and the body explodes on its next hit.
  if (dist < 1) return;
  const ux = (b.x - a.x) / dist;
  const uy = (b.y - a.y) / dist;
  const va = constraint.bodyA ? pointVelocity(constraint.bodyA, a.x, a.y) : { x: 0, y: 0 };
  const vb = constraint.bodyB ? pointVelocity(constraint.bodyB, b.x, b.y) : { x: 0, y: 0 };
  const rv = (vb.x - va.x) * ux + (vb.y - va.y) * uy;
  const rodK = (body, px, py) => {
    if (!body) return 0;
    const rx = px - body.x;
    const ry = py - body.y;
    const rn = cross2(rx, ry, ux, uy);
    return body.invMass + body.invInertia * rn * rn;
  };
  const k = rodK(constraint.bodyA, a.x, a.y) + rodK(constraint.bodyB, b.x, b.y);
  if (k === 0) return;
  const j = -rv / k;
  if (constraint.bodyA) applyImpulse(constraint.bodyA, -ux * j, -uy * j, a.x, a.y);
  if (constraint.bodyB) applyImpulse(constraint.bodyB, ux * j, uy * j, b.x, b.y);
}

function solveSpring(constraint, dt) {
  const a = anchorWorld(constraint, 'A');
  const b = anchorWorld(constraint, 'B');
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  const dist = Math.hypot(dx, dy) || 0.001;
  const stretch = dist - constraint.restLength;
  const k = constraint.stiffness * 9000;
  const fx = (dx / dist) * stretch * k;
  const fy = (dy / dist) * stretch * k;
  if (constraint.bodyA) applyImpulse(constraint.bodyA, fx * dt, fy * dt, a.x, a.y);
  if (constraint.bodyB) applyImpulse(constraint.bodyB, -fx * dt, -fy * dt, b.x, b.y);
}

/** A radial blast: every dynamic body inside the radius takes an impulse away from the centre. */
export function explode(bodies, x, y, radius, impulse, maxSpeed) {
  const hit = [];
  for (const body of bodies) {
    if (body.invMass === 0) continue;
    const dx = body.x - x;
    const dy = body.y - y;
    const dist = Math.hypot(dx, dy);
    if (dist > radius + (body.radius || 40)) continue;
    const falloff = 1 - Math.min(dist / radius, 1) * 0.7;
    const dirX = dist > 1 ? dx / dist : 0;
    const dirY = dist > 1 ? dy / dist - 0.35 : -1;
    const jx = dirX * impulse * falloff;
    const jy = dirY * impulse * falloff;
    applyImpulse(body, jx, jy, body.x, body.y);
    body.vx = Math.max(-maxSpeed, Math.min(maxSpeed, body.vx));
    body.vy = Math.max(-maxSpeed, Math.min(maxSpeed, body.vy));
    hit.push(body);
  }
  return hit;
}

// ---- The step ----

/**
 * Keep one point of a body inside the field box: push it back out of the wall and bounce
 * its velocity along the wall normal, with a little friction. The point is given by its
 * local offset from the body's centre (`radius` is the point's clearance: a circle's
 * radius, 0 for a box corner). The impulse divides by the effective mass at the point,
 * so a corner contact cancels that corner's velocity instead of only a third of it.
 */
function collideWallPoint(body, localX, localY, radius) {
  const world = collideWallPoint.world;
  const cos = Math.cos(body.angle);
  const sin = Math.sin(body.angle);
  const px = body.x + localX * cos - localY * sin;
  const py = body.y + localX * sin + localY * cos;
  const hits = [];
  if (py + radius > world.groundY) hits.push({ nx: 0, ny: -1, pen: py + radius - world.groundY });
  if (px - radius < 0) hits.push({ nx: 1, ny: 0, pen: radius - px });
  if (px + radius > world.width) hits.push({ nx: -1, ny: 0, pen: px + radius - world.width });
  if (py - radius < 0) hits.push({ nx: 0, ny: 1, pen: radius - py });
  for (const hit of hits) {
    body.x += hit.nx * hit.pen;
    body.y += hit.ny * hit.pen;
    const rx = px - body.x;
    const ry = py - body.y;
    const v = pointVelocity(body, px, py);
    const vn = v.x * hit.nx + v.y * hit.ny;
    if (vn < 0) {
      // Effective mass at the contact point (translation + rotation): the impulse that
      // cancels the normal velocity is -(1 + e) * vn / k, not vn itself.
      const rn = cross2(rx, ry, hit.nx, hit.ny);
      const k = body.invMass + body.invInertia * rn * rn;
      const bounce = vn < -60 ? body.restitution : 0;
      const j = -(1 + bounce) * vn / k;
      applyImpulse(body, hit.nx * j, hit.ny * j, px, py);
      // Wall friction, clamped to mu * |normal impulse|.
      const tx = -hit.ny;
      const ty = hit.nx;
      const v2 = pointVelocity(body, px, py);
      const vt = v2.x * tx + v2.y * ty;
      const rt = cross2(rx, ry, tx, ty);
      const kt = body.invMass + body.invInertia * rt * rt;
      let jt = -vt / kt;
      jt = Math.max(-body.friction * Math.abs(j), Math.min(body.friction * Math.abs(j), jt));
      applyImpulse(body, tx * jt, ty * jt, px, py);
    }
    // A hard wall hit wakes a sleeping body; resting on the floor does not.
    if (vn < -30 || hit.pen > 1) body.sleeping = false;
  }
}

/**
 * Advance `world` by dt seconds. `world` holds { bodies, constraints, gravity, wind,
 * groundY, width }. Bodies integrate, then collisions and constraints are solved in
 * iterations, then sleep is updated. Deterministic for the same inputs.
 */
export function stepWorld(world, dt) {
  collideWallPoint.world = world;
  const { bodies, constraints, gravity } = world;
  for (const body of bodies) {
    if (body.invMass === 0 || body.sleeping) continue;
    body.vy += gravity.y * dt;
    body.vx += (gravity.x + world.wind) * dt;
    body.vx *= 1 - 0.001;
    body.angVel *= 1 - 0.01;
    body.x += body.vx * dt;
    body.y += body.vy * dt;
    body.angle += body.angVel * dt;
  }
  // Walls and floor are solved inside the iteration loop, as contacts, so a box resting
  // on two ground corners converges like any other contact pair. Walls run before the
  // body pairs in each iteration, so a stack's support propagates upward in one pass
  // instead of one row per iteration.
  for (let iteration = 0; iteration < SOLVER_ITERATIONS; iteration += 1) {
    for (const body of bodies) {
      if (body.invMass === 0) continue;
      if (body.shape === 'circle') {
        collideWallPoint(body, 0, 0, body.radius);
      } else {
        const hw = body.width / 2;
        const hh = body.height / 2;
        collideWallPoint(body, -hw, hh, 0);
        collideWallPoint(body, hw, hh, 0);
        collideWallPoint(body, -hw, -hh, 0);
        collideWallPoint(body, hw, -hh, 0);
      }
    }
    for (let i = 0; i < bodies.length; i += 1) {
      for (let j = i + 1; j < bodies.length; j += 1) {
        collidePair(bodies[i], bodies[j], dt);
      }
    }
    for (const constraint of constraints) {
      if (constraint.type === 'rod') solveRod(constraint);
      else if (constraint.type === 'spring') solveSpring(constraint, dt);
    }
  }
  // Sleep: a body that barely moves for a while stops being simulated until touched.
  for (const body of bodies) {
    if (body.invMass === 0) continue;
    const speed = Math.hypot(body.vx, body.vy) + Math.abs(body.angVel) * 20;
    if (speed < 8) {
      body.sleepTimer += dt;
      if (body.sleepTimer > 0.6) {
        body.sleeping = true;
        body.vx = 0;
        body.vy = 0;
        body.angVel = 0;
      }
    } else {
      body.sleepTimer = 0;
      body.sleeping = false;
    }
  }
}

/** Point query: the topmost dynamic body whose shape contains (x, y), or null. */
export function bodyAt(bodies, x, y) {
  for (let i = bodies.length - 1; i >= 0; i -= 1) {
    const body = bodies[i];
    if (body.invMass === 0 && !body.pinned) {
      // Static scenery can still be grabbed for inspection, but prefer dynamic bodies.
    }
    if (body.shape === 'circle') {
      const dx = x - body.x;
      const dy = y - body.y;
      if (dx * dx + dy * dy <= body.radius * body.radius) return body;
    } else {
      const cos = Math.cos(-body.angle);
      const sin = Math.sin(-body.angle);
      const dx = x - body.x;
      const dy = y - body.y;
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;
      if (Math.abs(lx) <= body.width / 2 && Math.abs(ly) <= body.height / 2) return body;
    }
  }
  return null;
}

