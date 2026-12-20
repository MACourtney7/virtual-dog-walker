// @ts-check
// Pure JS simulation helpers (formerly backed by dog_walker_core WASM).

/**
 * @typedef {Object} LeashBody
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 */

/**
 * @typedef {Object} FieldLike
 * @property {number} width
 * @property {number} height
 * @property {(x: number, y: number, radius: number) => { x: number, y: number }} resolveCircleCollision
 */

/**
 * @typedef {Object} CollidableEntity
 * @property {number} x
 * @property {number} y
 */

/**
 * @typedef {Object} EarSpring
 * @property {number} angle
 * @property {number} vel
 */

/**
 * @typedef {Object} ToyBall
 * @property {number} x
 * @property {number} y
 * @property {number} z
 * @property {number} vx
 * @property {number} vy
 * @property {number} vz
 * @property {number} gravity
 * @property {number} restitution
 * @property {number} friction
 */

/**
 * @param {LeashBody} dog
 * @param {LeashBody} owner
 * @param {number} maxLength
 * @param {number} stiffness
 * @param {number} damping
 * @param {number} dt
 * @returns {boolean}
 */
export function stepLeashConstraint(dog, owner, maxLength, stiffness, damping, dt) {
  const dx = dog.x - owner.x;
  const dy = dog.y - owner.y;
  const dist = Math.hypot(dx, dy);

  if (dist > maxLength && dist > 1e-6) {
    const excess = dist - maxLength;
    const nx = dx / dist;
    const ny = dy / dist;

    const springForce = excess * stiffness;
    dog.vx -= nx * springForce * dt;
    dog.vy -= ny * springForce * dt;

    const radialV = dog.vx * nx + dog.vy * ny;
    if (radialV > 0) {
      dog.vx -= nx * radialV * damping * dt;
      dog.vy -= ny * radialV * damping * dt;
    }

    if (excess > 40) {
      dog.x = owner.x + nx * (maxLength + 40);
      dog.y = owner.y + ny * (maxLength + 40);
    }
    return true;
  }
  return false;
}

/**
 * @param {CollidableEntity} entity
 * @param {number} radius
 * @param {FieldLike | null | undefined} field
 */
export function resolveFieldCollision(entity, radius, field) {
  if (field) {
    const resolved = field.resolveCircleCollision(entity.x, entity.y, radius);
    entity.x = resolved.x;
    entity.y = resolved.y;
  }
}

const MAX_EAR_STEP = 1 / 60;

/**
 * @param {EarSpring} leftEar
 * @param {EarSpring} rightEar
 * @param {number} targetLeft
 * @param {number} targetRight
 * @param {number} springK
 * @param {number} springDamp
 * @param {number} dt
 */
export function stepEarSpringsToTargets(leftEar, rightEar, targetLeft, targetRight, springK, springDamp, dt) {
  if (!(dt > 0)) return;

  let remaining = Math.min(dt, 0.1);
  while (remaining > 0) {
    const h = Math.min(remaining, MAX_EAR_STEP);

    const leftForce = -springK * (leftEar.angle - targetLeft) - springDamp * leftEar.vel;
    leftEar.vel += leftForce * h;
    leftEar.angle += leftEar.vel * h;

    const rightForce = -springK * (rightEar.angle - targetRight) - springDamp * rightEar.vel;
    rightEar.vel += rightForce * h;
    rightEar.angle += rightEar.vel * h;

    remaining -= h;
  }
}

/**
 * @param {ToyBall} ball
 * @param {number} dt
 * @param {FieldLike | null | undefined} field
 */
export function stepToyBall(ball, dt, field) {
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.vz -= ball.gravity * dt;
  ball.z += ball.vz * dt;

  if (ball.z <= 0) {
    ball.z = 0;
    if (Math.abs(ball.vz) > 40) {
      ball.vz = -ball.vz * ball.restitution;
      ball.vx *= 0.82;
      ball.vy *= 0.82;
    } else {
      ball.vz = 0;
      ball.vx *= Math.pow(ball.friction, dt * 60);
      ball.vy *= Math.pow(ball.friction, dt * 60);
    }
  }

  if (field) {
    const minX = 70;
    const maxX = field.width - 70;
    const minY = 70;
    const maxY = field.height - 70;
    if (ball.x < minX) { ball.x = minX; ball.vx = -ball.vx * 0.7; }
    if (ball.x > maxX) { ball.x = maxX; ball.vx = -ball.vx * 0.7; }
    if (ball.y < minY) { ball.y = minY; ball.vy = -ball.vy * 0.7; }
    if (ball.y > maxY) { ball.y = maxY; ball.vy = -ball.vy * 0.7; }
  }
}

/**
 * @param {number[] | Float64Array} flat
 * @param {number} speed
 * @param {number} distance
 * @returns {{ x: number, y: number, vx: number, vy: number, angle: number, hasAngle: boolean }}
 */
export function sampleNpcPath(flat, speed, distance) {
  const n = Math.floor(flat.length / 2);
  const segLens = [];
  for (let i = 0; i < n - 1; i++) {
    segLens.push(Math.hypot(flat[2 * i + 2] - flat[2 * i], flat[2 * i + 3] - flat[2 * i + 1]));
  }
  let accumulated = 0;
  let interpolated = false;
  let x = flat[0];
  let y = flat[1];
  let dx = 0;
  let dy = 0;
  let segLen = 0;
  let activeIndex = -1;
  let activeRemaining = 0;

  for (let i = 0; i < segLens.length; i++) {
    segLen = segLens[i];
    if (accumulated + segLen >= distance) {
      const remaining = distance - accumulated;
      const segT = segLen > 0.000001 ? (remaining / segLen) : 0;
      dx = flat[2 * i + 2] - flat[2 * i];
      dy = flat[2 * i + 3] - flat[2 * i + 1];
      x = flat[2 * i] + dx * segT;
      y = flat[2 * i + 1] + dy * segT;
      interpolated = true;
      activeIndex = i;
      activeRemaining = remaining;
      break;
    }
    accumulated += segLen;
  }

  if (!interpolated && n >= 2) {
    const lastIdx = n - 2;
    dx = flat[2 * lastIdx + 2] - flat[2 * lastIdx];
    dy = flat[2 * lastIdx + 3] - flat[2 * lastIdx + 1];
    segLen = segLens[lastIdx] || 0;
    x = flat[2 * lastIdx + 2];
    y = flat[2 * lastIdx + 3];
    activeIndex = lastIdx;
    activeRemaining = segLen;
  }

  let angle = 0;
  let hasAngle = false;
  if (Math.hypot(dx, dy) > 0.000001) {
    const segAngle = Math.atan2(dy, dx);
    const distToNext = segLen - activeRemaining;
    if (activeIndex >= 0 && activeIndex + 1 < segLens.length && distToNext < 25.0) {
      const nextAngle = Math.atan2(
        flat[2 * activeIndex + 5] - flat[2 * activeIndex + 3],
        flat[2 * activeIndex + 4] - flat[2 * activeIndex + 2]
      );
      let angleDiff = nextAngle - segAngle;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      const blendFactor = Math.max(0, Math.min(0.5, (1.0 - distToNext / 25.0) * 0.5));
      angle = segAngle + angleDiff * blendFactor;
    } else {
      angle = segAngle;
    }
    hasAngle = true;
  }
  return {
    x,
    y,
    vx: segLen > 0.000001 ? (dx / segLen) * speed : 0,
    vy: segLen > 0.000001 ? (dy / segLen) * speed : 0,
    angle,
    hasAngle
  };
}

/**
 * Pure helper computing the next camera zoom from a wheel event.
 * @param {number} currentZoom
 * @param {number} deltaY
 * @param {number} deltaMode
 * @param {boolean} ctrlKey
 * @returns {number}
 */
export function computeWheelZoom(currentZoom, deltaY, deltaMode, ctrlKey) {
  const normalizedDelta = deltaMode === 1 ? deltaY * 16 : (deltaMode === 2 ? deltaY * 100 : deltaY);
  const sensitivity = ctrlKey ? 0.01 : 0.0015;
  const base = (typeof currentZoom === 'number' && currentZoom > 0) ? currentZoom : 1.0;
  return Math.max(0.5, Math.min(2.0, base * Math.exp(-normalizedDelta * sensitivity)));
}
