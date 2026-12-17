import test from 'node:test';
import assert from 'node:assert/strict';
import { Camera } from '../../src/world/field.js';

/**
 * Step the camera until it converges on its target (or a max iteration cap).
 * @param {Camera} camera
 * @param {number} [steps]
 */
function settle(camera, steps = 400) {
  for (let i = 0; i < steps; i++) {
    camera.update(1 / 60);
  }
}

test('default focusScreenX is null and centers target at viewportWidth / 2', () => {
  const camera = new Camera(1280, 720, 3200, 2400, 1.0);
  assert.equal(camera.focusScreenX, null);

  const target = { x: 1600, y: 1200 };
  camera.follow(target);
  settle(camera);

  const screen = camera.worldToScreen(target.x, target.y);
  assert.ok(Math.abs(screen.x - camera.viewportWidth / 2) < 1, `expected centered X, got ${screen.x}`);
});

test('setFocusScreenX(291) frames target near screen X 291 without mutating viewport or zoom', () => {
  const camera = new Camera(1280, 720, 3200, 2400, 1.0);
  const target = { x: 1600, y: 1200 };
  camera.follow(target);

  const vw = camera.viewportWidth;
  const vh = camera.viewportHeight;
  const zoom = camera.zoom;

  camera.setFocusScreenX(291);
  assert.equal(camera.focusScreenX, 291);
  settle(camera);

  const screen = camera.worldToScreen(target.x, target.y);
  assert.ok(Math.abs(screen.x - 291) < 1, `expected focus X ~291, got ${screen.x}`);

  assert.equal(camera.viewportWidth, vw);
  assert.equal(camera.viewportHeight, vh);
  assert.equal(camera.zoom, zoom);
});

test('setFocusScreenX(null) restores centering and invalid values fall back to null', () => {
  const camera = new Camera(1280, 720, 3200, 2400, 1.0);
  const target = { x: 1600, y: 1200 };
  camera.follow(target);

  camera.setFocusScreenX(291);
  settle(camera);
  assert.ok(Math.abs(camera.worldToScreen(target.x, target.y).x - 291) < 1);

  camera.setFocusScreenX(null);
  assert.equal(camera.focusScreenX, null);
  settle(camera);
  assert.ok(Math.abs(camera.worldToScreen(target.x, target.y).x - camera.viewportWidth / 2) < 1);

  camera.setFocusScreenX(NaN);
  assert.equal(camera.focusScreenX, null);

  camera.setFocusScreenX(undefined);
  assert.equal(camera.focusScreenX, null);
});

test('focusScreenX changes glide gradually (ease-in) on open and close', () => {
  const camera = new Camera(1280, 720, 3200, 2400, 1.0);
  const target = { x: 1600, y: 1200 };
  camera.follow(target);
  settle(camera);

  const centerX = camera.x;
  camera.setFocusScreenX(291);
  settle(camera);
  const focusX = camera.x;
  const fullShift = Math.abs(focusX - centerX);
  assert.ok(fullShift > 1, `expected a meaningful shift, got ${fullShift}`);

  // Reset to center and verify gradual ease-in on open
  camera.setFocusScreenX(null);
  settle(camera);
  assert.ok(Math.abs(camera.x - centerX) < 1, `expected recentered, got ${camera.x}`);

  camera.setFocusScreenX(291);
  for (let i = 0; i < 10; i++) {
    camera.update(1 / 60);
  }
  const openProgress = Math.abs(camera.x - centerX);
  assert.ok(
    openProgress < fullShift * 0.25,
    `expected gradual ease-in on open (<25% of ${fullShift}), got ${openProgress}`
  );

  // Settle at focus, then verify gradual ease-in on close
  settle(camera);
  assert.ok(Math.abs(camera.x - focusX) < 1, `expected settled at focus, got ${camera.x}`);

  camera.setFocusScreenX(null);
  for (let i = 0; i < 10; i++) {
    camera.update(1 / 60);
  }
  const closeProgress = Math.abs(focusX - camera.x);
  assert.ok(
    closeProgress < fullShift * 0.25,
    `expected gradual ease-in on close (<25% of ${fullShift}), got ${closeProgress}`
  );

  // Full settle still converges cleanly
  settle(camera);
  assert.ok(Math.abs(camera.x - centerX) < 1, `expected converged to center, got ${camera.x}`);
});

test('world boundary clamping still holds with custom focusScreenX', () => {
  const camera = new Camera(1280, 720, 3200, 2400, 1.0);
  // Target near the left edge of the world
  const target = { x: 100, y: 1200 };
  camera.follow(target);
  camera.setFocusScreenX(291);
  settle(camera);

  assert.ok(camera.x >= 0, `camera.x should be clamped >= 0, got ${camera.x}`);
  const maxX = Math.max(0, camera.worldWidth - camera.viewportWidth / camera.zoom);
  assert.ok(camera.x <= maxX, `camera.x should be clamped <= ${maxX}, got ${camera.x}`);

  // Target near the right edge of the world
  const targetRight = { x: 3100, y: 1200 };
  camera.follow(targetRight);
  settle(camera);

  assert.ok(camera.x >= 0, `camera.x should be clamped >= 0, got ${camera.x}`);
  assert.ok(camera.x <= maxX, `camera.x should be clamped <= ${maxX}, got ${camera.x}`);
});
