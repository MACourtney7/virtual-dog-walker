import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import vm from 'node:vm';

const __dirname = dirname(fileURLToPath(import.meta.url));
const sourcePath = resolve(__dirname, '../../src/ui/home_sanctuary.js');
const source = readFileSync(sourcePath, 'utf8');

test('savedDogStates is declared as module state', () => {
  assert.match(
    source,
    /var\s+savedDogStates\s*=\s*Object\.create\(null\)/,
    'savedDogStates should be initialized with Object.create(null)'
  );
});

test('clampFieldCoord helper is defined', () => {
  assert.match(
    source,
    /function\s+clampFieldCoord\s*\(\s*val\s*,\s*maxVal\s*\)/,
    'clampFieldCoord helper should exist'
  );
  assert.match(
    source,
    /Math\.max\(\s*FIELD_PADDING\s*,\s*Math\.min\(\s*maxVal\s*-\s*FIELD_PADDING\s*,\s*val\s*\)\s*\)/,
    'clampFieldCoord should clamp within FIELD_PADDING bounds'
  );
});

test('unmount snapshots dog state before clearing dog', () => {
  const unmountIdx = source.indexOf('function unmount()');
  assert.ok(unmountIdx !== -1, 'unmount() should exist');

  const unmountBody = source.slice(unmountIdx, unmountIdx + 2000);
  const snapshotIdx = unmountBody.indexOf('savedDogStates[String(dog.id)]');
  const clearIdx = unmountBody.indexOf('dog = null;');

  assert.ok(snapshotIdx !== -1, 'unmount should snapshot into savedDogStates');
  assert.ok(clearIdx !== -1, 'unmount should clear dog');
  assert.ok(
    snapshotIdx < clearIdx,
    'snapshot must occur before dog = null in unmount()'
  );
});

test('mount restores saved state for the same dog id', () => {
  const mountIdx = source.indexOf('function mount(');
  assert.ok(mountIdx !== -1, 'mount() should exist');

  const mountBody = source.slice(mountIdx, mountIdx + 4000);
  assert.match(
    mountBody,
    /savedDogStates\[String\(dog\.id\)\]/,
    'mount should look up saved state by dog id'
  );
  assert.match(
    mountBody,
    /dog\.x\s*=\s*saved\.x/,
    'mount should restore saved x'
  );
  assert.match(
    mountBody,
    /dog\.y\s*=\s*saved\.y/,
    'mount should restore saved y'
  );
  assert.match(
    mountBody,
    /dog\.targetX\s*=\s*saved\.targetX/,
    'mount should restore saved targetX'
  );
  assert.match(
    mountBody,
    /dog\.targetY\s*=\s*saved\.targetY/,
    'mount should restore saved targetY'
  );
});

test('mount clamps restored coordinates after resizeCanvas', () => {
  const mountIdx = source.indexOf('function mount(');
  const mountBody = source.slice(mountIdx, mountIdx + 4000);

  const resizeIdx = mountBody.indexOf('resizeCanvas();');
  const clampIdx = mountBody.indexOf('clampFieldCoord(dog.x, fieldWidth)');

  assert.ok(resizeIdx !== -1, 'mount should call resizeCanvas()');
  assert.ok(clampIdx !== -1, 'mount should clamp restored coordinates');
  assert.ok(
    clampIdx > resizeIdx,
    'clamping must occur after resizeCanvas()'
  );
});

test('appearance is still applied from active slot on remount', () => {
  const mountIdx = source.indexOf('function mount(');
  const mountBody = source.slice(mountIdx, mountIdx + 4000);

  // Appearance resolution happens before the saved-state restore branch.
  const appearanceIdx = mountBody.indexOf('resolveAppearance(activeDogSlot)');
  const restoreIdx = mountBody.indexOf('savedDogStates[String(dog.id)]');

  assert.ok(appearanceIdx !== -1, 'mount should resolve appearance from slot');
  assert.ok(restoreIdx !== -1, 'mount should restore saved state');
  assert.ok(
    appearanceIdx < restoreIdx,
    'appearance must be resolved before restoring saved motion state'
  );

  // The saved snapshot must not carry appearance fields.
  const snapshotMatch = source.match(
    /savedDogStates\[String\(dog\.id\)\]\s*=\s*\{([\s\S]*?)\};/
  );
  assert.ok(snapshotMatch, 'snapshot object literal should exist');
  const snapshotBody = snapshotMatch[1];
  assert.doesNotMatch(snapshotBody, /\bname\s*:/, 'snapshot must not store name');
  assert.doesNotMatch(snapshotBody, /\bcoat\s*:/, 'snapshot must not store coat');
  assert.doesNotMatch(snapshotBody, /\bcollar\s*:/, 'snapshot must not store collar');
});

test('mount clamps restored state even on degenerate fields', () => {
  const mountIdx = source.indexOf('function mount(');
  const mountBody = source.slice(mountIdx, mountIdx + 4000);

  // The clamp block must not be gated behind a usable-field-size guard, so
  // clampFieldCoord's degenerate-dimension fallback stays reachable.
  const clampBlockMatch = mountBody.match(
    /if\s*\(\s*dog\s*&&\s*dog\.id\s*&&\s*savedDogStates\[String\(dog\.id\)\]\s*\)\s*\{[\s\S]*?clampFieldCoord\(dog\.x,\s*fieldWidth\)[\s\S]*?\}/
  );
  assert.ok(
    clampBlockMatch,
    'mount should clamp restored state without an outer field-size guard'
  );
  assert.doesNotMatch(
    clampBlockMatch[0],
    /fieldWidth\s*>\s*FIELD_PADDING\s*\*\s*2/,
    'restore clamp must not be guarded by fieldWidth > FIELD_PADDING * 2'
  );
  assert.doesNotMatch(
    clampBlockMatch[0],
    /fieldHeight\s*>\s*FIELD_PADDING\s*\*\s*2/,
    'restore clamp must not be guarded by fieldHeight > FIELD_PADDING * 2'
  );
});

test('unmount guards snapshot write on usable field size', () => {
  const unmountIdx = source.indexOf('function unmount()');
  assert.ok(unmountIdx !== -1, 'unmount() should exist');

  const unmountBody = source.slice(unmountIdx, unmountIdx + 2000);
  assert.match(
    unmountBody,
    /if\s*\(\s*dog\s*&&\s*dog\.id\s*&&\s*fieldWidth\s*>\s*FIELD_PADDING\s*\*\s*2\s*&&\s*fieldHeight\s*>\s*FIELD_PADDING\s*\*\s*2\s*\)\s*\{/,
    'unmount should only snapshot when the field has usable dimensions'
  );
});

test('fresh mount centers dog after resizeCanvas', () => {
  const mountIdx = source.indexOf('function mount(');
  assert.ok(mountIdx !== -1, 'mount() should exist');

  const mountBody = source.slice(mountIdx, mountIdx + 4000);

  const resizeIdx = mountBody.indexOf('resizeCanvas();');
  assert.ok(resizeIdx !== -1, 'mount should call resizeCanvas()');

  const centerXIdx = mountBody.indexOf('dog.x = fieldWidth / 2;');
  const centerYIdx = mountBody.indexOf('dog.y = fieldHeight / 2;');
  const pickIdx = mountBody.indexOf('pickWanderTarget();', centerYIdx);

  assert.ok(centerXIdx !== -1, 'fresh mount should center dog.x');
  assert.ok(centerYIdx !== -1, 'fresh mount should center dog.y');
  assert.ok(pickIdx !== -1, 'fresh mount should pick a wander target');
  assert.ok(
    centerXIdx > resizeIdx,
    'centering must occur after resizeCanvas()'
  );
  assert.ok(
    centerYIdx > resizeIdx,
    'centering must occur after resizeCanvas()'
  );
  assert.ok(
    pickIdx > centerYIdx,
    'pickWanderTarget() must be called after centering'
  );
});

test('resizeCanvas clamps dog.targetX and dog.targetY', () => {
  const resizeIdx = source.indexOf('function resizeCanvas()');
  assert.ok(resizeIdx !== -1, 'resizeCanvas() should exist');

  const resizeBody = source.slice(resizeIdx, resizeIdx + 3000);
  assert.match(
    resizeBody,
    /dog\.targetX\s*=\s*clamp\(\s*dog\.targetX\s*,\s*FIELD_PADDING\s*,\s*maxX\s*\)/,
    'resizeCanvas should clamp dog.targetX into bounds'
  );
  assert.match(
    resizeBody,
    /dog\.targetY\s*=\s*clamp\(\s*dog\.targetY\s*,\s*FIELD_PADDING\s*,\s*maxY\s*\)/,
    'resizeCanvas should clamp dog.targetY into bounds'
  );
});

// ---------------------------------------------------------------------------
// Behavioral check: load home_sanctuary.js in a minimal vm sandbox and verify
// fresh-mount centering plus state preservation across unmount()/mount().
// ---------------------------------------------------------------------------

function createMockContext2D() {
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
    measureText: () => ({ width: 10 }),
    createRadialGradient: () => ({ addColorStop: noop })
  };
  return ctx;
}

function createMockCanvas(width, height) {
  const ctx = createMockContext2D();
  const canvas = {
    width,
    height,
    clientWidth: width,
    clientHeight: height,
    style: {},
    parentElement: { clientWidth: width, clientHeight: height },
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

function loadSanctuary() {
  const sandbox = {
    console,
    Math,
    Date,
    performance: { now: () => Date.now() },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    devicePixelRatio: 1,
    document: {
      body: { classList: { contains: () => false } },
      getElementById: () => null
    },
    localStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {}
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: sourcePath });
  return sandbox;
}

test('behavioral: fresh mount centers dog and unmount/mount preserves moved state', () => {
  const sandbox = loadSanctuary();
  const sanctuary = sandbox.HomeSanctuary;
  assert.ok(sanctuary, 'HomeSanctuary should be exposed on the sandbox global');

  const canvas = createMockCanvas(400, 300);
  const slot = { id: 'dog-1', name: 'Ziggy' };

  // 1. Fresh mount centers the dog near the field center.
  sanctuary.mount(canvas, slot);
  const freshDog = sanctuary.getDog();
  assert.ok(freshDog, 'dog should exist after mount');
  assert.ok(
    Math.abs(freshDog.x - 200) <= 1,
    `fresh mount should center dog.x near 200, got ${freshDog.x}`
  );
  assert.ok(
    Math.abs(freshDog.y - 150) <= 1,
    `fresh mount should center dog.y near 150, got ${freshDog.y}`
  );

  // 2. Move the dog away from center, then unmount and remount for the same id.
  freshDog.x = 80;
  freshDog.y = 90;
  freshDog.targetX = 80;
  freshDog.targetY = 90;

  sanctuary.unmount();
  assert.equal(sanctuary.getDog(), null, 'dog should be cleared after unmount');

  sanctuary.mount(canvas, slot);
  const restoredDog = sanctuary.getDog();
  assert.ok(restoredDog, 'dog should exist after remount');
  assert.equal(restoredDog.id, 'dog-1', 'remount should keep the same dog id');
  assert.ok(
    Math.abs(restoredDog.x - 80) <= 1,
    `remount should restore saved dog.x near 80, got ${restoredDog.x}`
  );
  assert.ok(
    Math.abs(restoredDog.y - 90) <= 1,
    `remount should restore saved dog.y near 90, got ${restoredDog.y}`
  );

  sanctuary.unmount();
});
