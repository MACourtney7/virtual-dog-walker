import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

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
