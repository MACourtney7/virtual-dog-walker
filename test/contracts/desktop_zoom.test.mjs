import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

import { computeWheelZoom } from '../../src/engine/sim_helpers.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const mainSrc = readFileSync(resolve(__dirname, '../../src/main.js'), 'utf8');

test('computeWheelZoom: scroll up zooms in, scroll down zooms out', () => {
  const zoomIn = computeWheelZoom(1.0, -100, 0, false);
  const zoomOut = computeWheelZoom(1.0, 100, 0, false);
  assert.ok(zoomIn > 1.0, `expected zoom in > 1.0, got ${zoomIn}`);
  assert.ok(zoomOut < 1.0, `expected zoom out < 1.0, got ${zoomOut}`);
});

test('computeWheelZoom: clamps strictly to [0.5, 2.0]', () => {
  const maxZoom = computeWheelZoom(1.0, -100000, 0, false);
  const minZoom = computeWheelZoom(1.0, 100000, 0, false);
  assert.equal(maxZoom, 2.0);
  assert.equal(minZoom, 0.5);
});

test('computeWheelZoom: trackpad pinch (ctrlKey) has higher sensitivity than wheel', () => {
  const wheel = computeWheelZoom(1.0, -50, 0, false);
  const pinch = computeWheelZoom(1.0, -50, 0, true);
  assert.ok(pinch > wheel, `expected pinch (${pinch}) > wheel (${wheel})`);
});

test('computeWheelZoom: deltaMode normalization matches pixel-equivalent inputs', () => {
  const lineMode = computeWheelZoom(1.0, -3, 1, false);
  const pixelEquivalent = computeWheelZoom(1.0, -48, 0, false);
  assert.ok(Math.abs(lineMode - pixelEquivalent) < 1e-9, `line mode ${lineMode} should match pixel ${pixelEquivalent}`);

  const pageMode = computeWheelZoom(1.0, -1, 2, false);
  const pagePixelEquivalent = computeWheelZoom(1.0, -100, 0, false);
  assert.ok(Math.abs(pageMode - pagePixelEquivalent) < 1e-9, `page mode ${pageMode} should match pixel ${pagePixelEquivalent}`);
});

test('main.js wires passive:false wheel, gesturestart, gesturechange listeners on canvas', () => {
  assert.match(mainSrc, /addEventListener\('wheel'/, 'wheel listener should be registered');
  assert.match(mainSrc, /addEventListener\('gesturestart'/, 'gesturestart listener should be registered');
  assert.match(mainSrc, /addEventListener\('gesturechange'/, 'gesturechange listener should be registered');
  assert.match(mainSrc, /vdw-setup-active/, 'should guard with vdw-setup-active');
  assert.match(mainSrc, /e\.preventDefault\(\)/, 'should call preventDefault()');
  assert.match(mainSrc, /this\._hasPinchZoomed = true/, 'should set _hasPinchZoomed = true');
  assert.match(mainSrc, /\{ passive: false \}/, 'listeners should use passive: false');
});

test('main.js captures trackpad pinch globally on document', () => {
  assert.match(mainSrc, /document\.addEventListener\('wheel'/, 'document wheel listener should be registered');
  assert.match(mainSrc, /document\.addEventListener\('gesturestart'/, 'document gesturestart listener should be registered');
  assert.match(mainSrc, /document\.addEventListener\('gesturechange'/, 'document gesturechange listener should be registered');
  assert.match(mainSrc, /_docPinchZoomBound/, 'should guard document pinch listeners with _docPinchZoomBound');
  assert.match(mainSrc, /if \(!e \|\| !e\.ctrlKey\) return;/, 'document wheel handler should only handle ctrlKey pinch');
  assert.match(mainSrc, /Number\.isFinite\(e\.deltaY\)/, 'should guard deltaY with Number.isFinite');
});

test('main.js canvas wheel listener skips ctrlKey so pinch zooms once via document', () => {
  assert.match(mainSrc, /if \(e\.ctrlKey\) return;/, 'canvas wheel listener should skip ctrlKey pinch events');
});
