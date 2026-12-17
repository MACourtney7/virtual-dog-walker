import test from 'node:test';
import assert from 'node:assert/strict';

// ---------------------------------------------------------------------------
// Minimal DOM / canvas stubs so home_sanctuary.js can mount in Node.
// ---------------------------------------------------------------------------

function createMockContext() {
  const noop = () => {};
  const ctx = {
    canvas: null,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    setTransform: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    fillText: noop,
    measureText: () => ({ width: 40 }),
    createRadialGradient: () => ({ addColorStop: noop })
  };
  return ctx;
}

function createMockCanvas(width, height) {
  const ctx = createMockContext();
  const canvas = {
    width: 0,
    height: 0,
    clientWidth: width,
    clientHeight: height,
    style: {},
    parentElement: {
      clientWidth: width,
      clientHeight: height
    },
    getContext: () => ctx,
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      right: width,
      bottom: height,
      width,
      height
    })
  };
  ctx.canvas = canvas;
  return canvas;
}

// Capture resize listeners registered on the global window.
const resizeListeners = [];
const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalRAF = globalThis.requestAnimationFrame;
const originalCAF = globalThis.cancelAnimationFrame;
const originalAddEventListener = globalThis.addEventListener;
const originalRemoveEventListener = globalThis.removeEventListener;

const mockCanvas = createMockCanvas(360, 288);

globalThis.window = globalThis;
globalThis.document = {
  body: { classList: { contains: () => false } },
  getElementById: (id) => (id === 'home-field-canvas' ? mockCanvas : null)
};
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};
globalThis.addEventListener = (type, fn) => {
  if (type === 'resize') resizeListeners.push(fn);
};
globalThis.removeEventListener = (type, fn) => {
  if (type === 'resize') {
    const idx = resizeListeners.indexOf(fn);
    if (idx !== -1) resizeListeners.splice(idx, 1);
  }
};

const { HomeSanctuary } = await import('../../src/ui/home_sanctuary.js');

function fireResize() {
  for (const fn of resizeListeners.slice()) fn();
}

test('sanctuary dog keeps its wander target across repeated resize events', () => {
  HomeSanctuary.mount(mockCanvas, { id: 'dog-1', name: 'Ziggy' });

  HomeSanctuary.__testHooks.setWanderTarget(120, 90);

  for (let i = 0; i < 10; i++) {
    fireResize();
  }

  const dog = HomeSanctuary.__testHooks.getDog();
  assert.ok(dog, 'dog should exist after mount');
  assert.equal(dog.targetX, 120, 'targetX must not be re-randomized on resize');
  assert.equal(dog.targetY, 90, 'targetY must not be re-randomized on resize');

  // Facing should stay stable across subsequent simulation ticks.
  HomeSanctuary.__testHooks.updateDog(16);
  const facingAfterFirst = dog.facing;
  HomeSanctuary.__testHooks.updateDog(16);
  HomeSanctuary.__testHooks.updateDog(16);
  assert.equal(dog.facing, facingAfterFirst, 'facing must stay stable across ticks');

  HomeSanctuary.unmount();
});

test('resize clamps out-of-bounds target but preserves valid target', () => {
  HomeSanctuary.mount(mockCanvas, { id: 'dog-1', name: 'Ziggy' });

  // Valid target remains intact when the parent shrinks slightly.
  HomeSanctuary.__testHooks.setWanderTarget(120, 90);
  mockCanvas.parentElement.clientWidth = 340;
  mockCanvas.parentElement.clientHeight = 288;
  fireResize();

  let dog = HomeSanctuary.__testHooks.getDog();
  assert.equal(dog.targetX, 120, 'valid targetX should be preserved');
  assert.equal(dog.targetY, 90, 'valid targetY should be preserved');

  // Out-of-bounds target gets clamped inside fieldWidth - FIELD_PADDING.
  HomeSanctuary.__testHooks.setWanderTarget(350, 90);
  fireResize();

  dog = HomeSanctuary.__testHooks.getDog();
  const { width } = HomeSanctuary.getFieldSize();
  assert.ok(dog.targetX <= width - 28, 'targetX should be clamped inside field bounds');
  assert.ok(dog.targetX >= 28, 'targetX should be clamped inside field bounds');
  assert.equal(dog.targetY, 90, 'in-bounds targetY should be preserved');

  HomeSanctuary.unmount();
});

// Restore globals after tests.
test.after(() => {
  globalThis.window = originalWindow;
  globalThis.document = originalDocument;
  globalThis.requestAnimationFrame = originalRAF;
  globalThis.cancelAnimationFrame = originalCAF;
  globalThis.addEventListener = originalAddEventListener;
  globalThis.removeEventListener = originalRemoveEventListener;
});
