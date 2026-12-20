import test from 'node:test';
import assert from 'node:assert/strict';
import { stepEarSpringsToTargets } from '../../src/engine/sim_helpers.js';

test('converges smoothly at low FPS (dt = 0.1)', () => {
  const leftEar = { angle: 0.5, vel: 0 };
  const rightEar = { angle: 0.5, vel: 0 };
  const springK = 180;
  const springDamp = 14;

  for (let i = 0; i < 30; i++) {
    stepEarSpringsToTargets(leftEar, rightEar, 0, 0, springK, springDamp, 0.1);
    assert.ok(Math.abs(leftEar.angle) <= 0.6, `angle exceeded 0.6 at frame ${i}: ${leftEar.angle}`);
    assert.ok(Math.abs(rightEar.angle) <= 0.6, `angle exceeded 0.6 at frame ${i}: ${rightEar.angle}`);
  }

  assert.ok(Math.abs(leftEar.angle) < 0.05, `leftEar.angle did not converge: ${leftEar.angle}`);
  assert.ok(Math.abs(leftEar.vel) < 0.5, `leftEar.vel did not converge: ${leftEar.vel}`);
  assert.ok(Math.abs(rightEar.angle) < 0.05, `rightEar.angle did not converge: ${rightEar.angle}`);
  assert.ok(Math.abs(rightEar.vel) < 0.5, `rightEar.vel did not converge: ${rightEar.vel}`);
});

test('dt <= 0 leaves state unchanged', () => {
  for (const dt of [0, -0.016]) {
    const leftEar = { angle: 0.5, vel: 0.25 };
    const rightEar = { angle: -0.3, vel: -0.1 };
    stepEarSpringsToTargets(leftEar, rightEar, 0, 0, 180, 14, dt);
    assert.equal(leftEar.angle, 0.5);
    assert.equal(leftEar.vel, 0.25);
    assert.equal(rightEar.angle, -0.3);
    assert.equal(rightEar.vel, -0.1);
  }
});

test('single frame at dt = 1/60 matches exact Euler step', () => {
  const dt = 1 / 60;
  const springK = 180;
  const springDamp = 14;
  const leftEar = { angle: 0.5, vel: 0 };
  const rightEar = { angle: 0.5, vel: 0 };

  const expectedLeftForce = -springK * (0.5 - 0) - springDamp * 0;
  const expectedLeftVel = 0 + expectedLeftForce * dt;
  const expectedLeftAngle = 0.5 + expectedLeftVel * dt;

  stepEarSpringsToTargets(leftEar, rightEar, 0, 0, springK, springDamp, dt);

  assert.ok(Math.abs(leftEar.vel - expectedLeftVel) < 1e-12);
  assert.ok(Math.abs(leftEar.angle - expectedLeftAngle) < 1e-12);
});

test('left and right ears step independently to distinct targets', () => {
  const leftEar = { angle: 0, vel: 0 };
  const rightEar = { angle: 0, vel: 0 };

  stepEarSpringsToTargets(leftEar, rightEar, 1, -1, 180, 14, 1 / 60);

  assert.ok(leftEar.angle > 0, `leftEar should move toward +1, got ${leftEar.angle}`);
  assert.ok(rightEar.angle < 0, `rightEar should move toward -1, got ${rightEar.angle}`);
  assert.ok(Math.abs(leftEar.angle + rightEar.angle) < 1e-12, 'ears should be symmetric');
});

test('clamps dt > 0.1 and Infinity to 0.1s', () => {
  const springK = 180;
  const springDamp = 14;

  const step = (dt) => {
    const leftEar = { angle: 0.5, vel: 0 };
    const rightEar = { angle: 0.5, vel: 0 };
    stepEarSpringsToTargets(leftEar, rightEar, 0, 0, springK, springDamp, dt);
    return { leftEar, rightEar };
  };

  const baseline = step(0.1);
  const large = step(5);
  const infinite = step(Infinity);

  for (const [label, result] of [['dt = 5', large], ['dt = Infinity', infinite]]) {
    assert.equal(result.leftEar.angle, baseline.leftEar.angle, `${label} leftEar.angle should match dt = 0.1`);
    assert.equal(result.leftEar.vel, baseline.leftEar.vel, `${label} leftEar.vel should match dt = 0.1`);
    assert.equal(result.rightEar.angle, baseline.rightEar.angle, `${label} rightEar.angle should match dt = 0.1`);
    assert.equal(result.rightEar.vel, baseline.rightEar.vel, `${label} rightEar.vel should match dt = 0.1`);
  }
});
