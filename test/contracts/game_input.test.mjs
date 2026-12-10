// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { GameInputController } from '../../src/input/game_input.js';

/**
 * Build a headless GameInputController with a fake game, camera, and owner.
 * @param {Partial<{ gait: string, isLeashed: boolean, wanderMode: boolean }>} [ownerOverrides]
 */
function makeHarness(ownerOverrides = {}) {
  const calls = {
    throwBallAt: [],
    petDog: 0,
    pickUpPoop: 0,
    disposePoopBag: 0,
    setGait: [],
    setTargetHeading: [],
    triggerBrakeLight: [],
  };

  const owner = {
    x: 100,
    y: 100,
    angle: 0,
    gait: 'STAND',
    isLeashed: false,
    wanderMode: false,
    ...ownerOverrides,
    setGait(g) {
      this.gait = g;
      calls.setGait.push(g);
    },
    setTargetHeading(h) {
      this.targetHeading = h;
      calls.setTargetHeading.push(h);
    },
    stepGait(delta) {
      calls.setGait.push(`step:${delta}`);
    },
    triggerBrakeLight(now) {
      calls.triggerBrakeLight.push(now);
    },
    isPointOnPlayer() {
      return false;
    },
    isPointOnRearBrakeArc() {
      return false;
    },
  };

  const camera = {
    screenToWorld(x, y) {
      return { x, y };
    },
    worldToScreen(x, y) {
      return { x, y };
    },
  };

  const game = {
    owner,
    camera,
    dog: null,
    activePoopPileNearPlayer: null,
    activeBinNearPlayer: null,
    hasPoopBag: false,
    clickFeedback: [],
    throwBallAt(x, y, dx, dy) {
      calls.throwBallAt.push({ x, y, dx, dy });
    },
    petDog() {
      calls.petDog += 1;
    },
    pickUpPoop() {
      calls.pickUpPoop += 1;
    },
    disposePoopBag() {
      calls.disposePoopBag += 1;
    },
  };

  let now = 1000;
  const timers = [];
  const controller = new GameInputController(game, {
    autoBind: false,
    canvas: null,
    keyTarget: null,
    document: null,
    now: () => now,
    setTimeout: (fn, ms) => {
      const handle = { fn, ms, cancelled: false };
      timers.push(handle);
      return handle;
    },
    clearTimeout: (handle) => {
      if (handle) handle.cancelled = true;
    },
  });

  return {
    controller,
    game,
    owner,
    calls,
    timers,
    advance(ms) {
      now += ms;
    },
    flushTimers() {
      for (const t of timers) {
        if (!t.cancelled) {
          t.cancelled = true;
          t.fn();
        }
      }
    },
  };
}

/**
 * Build a fake document whose activeElement is one of the chat inputs.
 * @param {string} activeId
 */
function makeDocumentWithActive(activeId) {
  const elements = {
    'chat-input': { id: 'chat-input' },
    'proximity-chat-input': { id: 'proximity-chat-input' },
  };
  const body = { id: 'body' };
  return {
    body,
    activeElement: activeId ? elements[activeId] || null : body,
    getElementById(id) {
      return elements[id] || null;
    },
  };
}

test('keyboard chat-focus guard ignores hotkeys when #chat-input is focused', () => {
  const h = makeHarness();
  h.controller._document = makeDocumentWithActive('chat-input');

  let toggled = 0;
  h.game.toggleLeash = () => {
    toggled += 1;
  };

  h.controller.handleKeyDown({ code: 'KeyQ', preventDefault() {} });
  assert.equal(toggled, 0, 'KeyQ must be ignored while chat input is focused');
});

test('keyboard chat-focus guard ignores hotkeys when #proximity-chat-input is focused', () => {
  const h = makeHarness();
  h.controller._document = makeDocumentWithActive('proximity-chat-input');

  let toggled = 0;
  h.game.toggleLeash = () => {
    toggled += 1;
  };

  h.controller.handleKeyDown({ code: 'KeyQ', preventDefault() {} });
  assert.equal(toggled, 0, 'KeyQ must be ignored while proximity chat input is focused');
});

test('keyboard hotkeys fire when no chat input is focused', () => {
  const h = makeHarness();
  h.controller._document = makeDocumentWithActive('');

  let toggled = 0;
  h.game.toggleLeash = () => {
    toggled += 1;
  };

  h.controller.handleKeyDown({ code: 'KeyQ', preventDefault() {} });
  assert.equal(toggled, 1, 'KeyQ must toggle leash when no chat input is focused');
});

test('right-click (button 2) throws ball via throwBallAt toward clicked world coords', () => {
  const h = makeHarness();
  h.controller.handlePointerDown({
    button: 2,
    clientX: 150,
    clientY: 100,
    preventDefault() {},
  });

  assert.equal(h.calls.throwBallAt.length, 1);
  const call = h.calls.throwBallAt[0];
  assert.equal(call.x, 150);
  assert.equal(call.y, 100);
  assert.ok(Math.abs(call.dx - 1) < 1e-9, 'direction should point east');
  assert.ok(Math.abs(call.dy) < 1e-9, 'direction should have no y component');
});

test('right-click on owner falls back to facing angle', () => {
  const h = makeHarness();
  h.owner.angle = Math.PI / 2;
  h.controller.handlePointerDown({
    button: 2,
    clientX: 100,
    clientY: 100,
    preventDefault() {},
  });

  assert.equal(h.calls.throwBallAt.length, 1);
  const call = h.calls.throwBallAt[0];
  assert.ok(Math.abs(call.dx) < 1e-9);
  assert.ok(Math.abs(call.dy - 1) < 1e-9);
});

test('immediate hit-test supersedes a pending single tap', () => {
  const h = makeHarness();
  // Place the dog outside the owner's standing-avatar hit radius so the
  // click resolves as a dog hit (pet) rather than an avatar hit.
  h.game.dog = { x: 180, y: 100 };

  // First press: field tap (no immediate hit) -> schedules pending gesture.
  h.controller.handlePointerDown({
    button: 0,
    clientX: 500,
    clientY: 500,
    preventDefault() {},
  });
  assert.ok(h.controller._pendingGesture, 'pending gesture should be scheduled');
  const pendingTimer = h.controller._pendingGestureTimer;
  assert.ok(pendingTimer, 'pending timer should be set');

  // Second press within window: dog hit -> immediate pet, cancels pending.
  h.controller.handlePointerDown({
    button: 0,
    clientX: 180,
    clientY: 100,
    preventDefault() {},
  });

  assert.equal(h.calls.petDog, 1, 'dog should be petted immediately');
  assert.equal(h.controller._pendingGesture, null, 'pending gesture must be cleared');
  assert.equal(h.controller._pendingGestureTimer, null, 'pending timer must be cleared');
  assert.equal(pendingTimer.cancelled, true, 'pending timer must be cancelled');
  assert.equal(h.controller._lastClickTime, 0, 'double-click state must reset');
});

test('single click on field schedules a deferred gesture', () => {
  const h = makeHarness();
  h.controller.handlePointerDown({
    button: 0,
    clientX: 500,
    clientY: 500,
    preventDefault() {},
  });

  assert.ok(h.controller._pendingGesture, 'pending gesture should be scheduled');
  assert.equal(h.controller._pendingGesture.type, 'field');
  assert.equal(h.calls.setGait.length, 0, 'gait must not change until timer fires');

  h.flushTimers();
  assert.deepEqual(h.calls.setGait, ['STROLL'], 'STAND -> STROLL on single field tap');
});

test('double click within 280ms and 24px resolves immediately as double', () => {
  const h = makeHarness();
  h.owner.gait = 'STROLL';

  // First press: schedules pending.
  h.controller.handlePointerDown({
    button: 0,
    clientX: 500,
    clientY: 500,
    preventDefault() {},
  });
  assert.ok(h.controller._pendingGesture);

  // Second press within window and distance: double.
  h.advance(100);
  h.controller.handlePointerDown({
    button: 0,
    clientX: 510,
    clientY: 505,
    preventDefault() {},
  });

  assert.equal(h.controller._pendingGesture, null, 'pending must be cleared on double');
  assert.deepEqual(h.calls.setGait, ['WALK'], 'STROLL -> WALK on double field tap');
});

test('presses beyond 280ms are treated as separate singles', () => {
  const h = makeHarness();

  h.controller.handlePointerDown({
    button: 0,
    clientX: 500,
    clientY: 500,
    preventDefault() {},
  });
  const firstTimer = h.controller._pendingGestureTimer;

  h.advance(300);
  h.controller.handlePointerDown({
    button: 0,
    clientX: 500,
    clientY: 500,
    preventDefault() {},
  });

  // First pending must have been flushed as a single before scheduling the new one.
  assert.equal(firstTimer.cancelled, true, 'first pending timer must be cancelled');
  assert.deepEqual(h.calls.setGait, ['STROLL'], 'first press resolves as single');
  assert.ok(h.controller._pendingGesture, 'second press schedules a new pending');
});

test('presses beyond 24px are treated as separate singles', () => {
  const h = makeHarness();

  h.controller.handlePointerDown({
    button: 0,
    clientX: 500,
    clientY: 500,
    preventDefault() {},
  });
  const firstTimer = h.controller._pendingGestureTimer;

  h.advance(50);
  h.controller.handlePointerDown({
    button: 0,
    clientX: 600,
    clientY: 500,
    preventDefault() {},
  });

  assert.equal(firstTimer.cancelled, true, 'first pending timer must be cancelled');
  assert.deepEqual(h.calls.setGait, ['STROLL'], 'first press resolves as single');
  assert.ok(h.controller._pendingGesture, 'second press schedules a new pending');
});

test('double click on moving avatar stops to STAND', () => {
  const h = makeHarness({ gait: 'WALK' });
  h.owner.isPointOnPlayer = () => true;

  h.controller.handlePointerDown({
    button: 0,
    clientX: 100,
    clientY: 100,
    preventDefault() {},
  });
  h.advance(100);
  h.controller.handlePointerDown({
    button: 0,
    clientX: 105,
    clientY: 100,
    preventDefault() {},
  });

  assert.deepEqual(h.calls.setGait, ['STAND'], 'double avatar click stops to STAND');
  assert.equal(h.calls.triggerBrakeLight.length, 1, 'brake light fires once');
});

test('single click on moving avatar steps down one gait level', () => {
  const h = makeHarness({ gait: 'WALK' });
  h.owner.isPointOnPlayer = () => true;

  h.controller.handlePointerDown({
    button: 0,
    clientX: 100,
    clientY: 100,
    preventDefault() {},
  });
  h.flushTimers();

  assert.deepEqual(h.calls.setGait, ['STROLL'], 'WALK -> STROLL on single avatar click');
});

test('standing avatar click is a no-op', () => {
  const h = makeHarness({ gait: 'STAND' });
  h.owner.isPointOnPlayer = () => true;

  h.controller.handlePointerDown({
    button: 0,
    clientX: 100,
    clientY: 100,
    preventDefault() {},
  });

  assert.equal(h.calls.setGait.length, 0, 'standing avatar click must not change gait');
  assert.equal(h.controller._pendingGesture, null, 'no pending gesture scheduled');
});

test('handleAudioInteraction unlocks audio and starts ambient breeze', () => {
  const h = makeHarness();

  const audioCalls = { unlockAudio: 0, startAmbientBreeze: 0 };
  const fakeSound = {
    unlockAudio() {
      audioCalls.unlockAudio += 1;
    },
    startAmbientBreeze() {
      audioCalls.startAmbientBreeze += 1;
    },
  };

  h.controller._sound = fakeSound;
  h.game.hasInteracted = false;

  h.controller.handleAudioInteraction();

  assert.equal(audioCalls.unlockAudio, 1, 'sound.unlockAudio() must be called');
  assert.equal(audioCalls.startAmbientBreeze, 1, 'sound.startAmbientBreeze() must be called');
  assert.equal(h.game.hasInteracted, true, 'game.hasInteracted must become true');
});
