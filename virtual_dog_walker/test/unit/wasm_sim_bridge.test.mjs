import { test } from "node:test";
import assert from "node:assert/strict";

import {
  WASM_CONSTANTS,
  initWasmSimSync,
  getDogBufferView,
  stepCompanionDogWasm,
} from "../../src/engine/wasm_sim_bridge.js";

const dog = WASM_CONSTANTS.dog;

test("wasm exports stray constants as non-zero", () => {
  assert.ok(WASM_CONSTANTS, "WASM_CONSTANTS must be exported");
  assert.ok(
    dog.DOG_EVENT_STRAY_TRIGGERED > 0,
    "DOG_EVENT_STRAY_TRIGGERED must be non-zero"
  );
  assert.ok(
    dog.DOG_EVENT_STRAY_RESOLVED > 0,
    "DOG_EVENT_STRAY_RESOLVED must be non-zero"
  );
  assert.ok(dog.DOG_STATE_STRAY > 0, "DOG_STATE_STRAY must be non-zero");
  assert.notEqual(
    dog.DOG_EVENT_STRAY_TRIGGERED,
    dog.DOG_EVENT_STRAY_RESOLVED,
    "stray trigger and resolve events must be distinct"
  );
});

test("wasm stepCompanionDogWasm emits DOG_EVENT_STRAY_TRIGGERED for off-leash stray", () => {
  initWasmSimSync();
  const buf = getDogBufferView();

  // Off-leash, high curiosity, dog far from owner, saturated stray timer.
  buf[dog.DOG_BUF_IS_ON_LEASH] = 0;
  buf[dog.DOG_BUF_CURIOSITY] = 1.0;
  buf[dog.DOG_BUF_ENERGY] = 0.5;
  buf[dog.DOG_BUF_STUBBORNNESS] = 0.5;
  buf[dog.DOG_BUF_LOYALTY] = 0.5;
  buf[dog.DOG_BUF_OWNER_X] = 0;
  buf[dog.DOG_BUF_OWNER_Y] = 0;
  buf[dog.DOG_BUF_DOG_X] = 200;
  buf[dog.DOG_BUF_DOG_Y] = 0;
  buf[dog.DOG_BUF_STRAY_CHECK_TIMER] = 10.0;
  buf[dog.DOG_BUF_NOW_SEC] = 10.0;

  const fakeDog = {
    x: 200,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    state: "ROAMING",
    isOnLeash: false,
    nowSec: 10.0,
    owner: { x: 0, y: 0 },
    personality: { curiosity: 5, energy: 3, stubbornness: 3, loyalty: 3 },
  };

  const events = stepCompanionDogWasm(fakeDog, 0.1, null, [], null, []);
  assert.ok(
    (events & dog.DOG_EVENT_STRAY_TRIGGERED) !== 0,
    "off-leash stray setup must emit DOG_EVENT_STRAY_TRIGGERED"
  );
});
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  WASM_CONSTANTS,
  initWasmSimSync,
  getDogBufferView,
  stepDogBuffer,
} from "../../src/engine/wasm_sim_bridge.js";

const dog = WASM_CONSTANTS.dog;

test("wasm exports stray constants as non-zero", () => {
  assert.ok(WASM_CONSTANTS, "WASM_CONSTANTS must be exported");
  assert.ok(
    dog.DOG_EVENT_STRAY_TRIGGERED > 0,
    "DOG_EVENT_STRAY_TRIGGERED must be non-zero"
  );
  assert.ok(
    dog.DOG_EVENT_STRAY_RESOLVED > 0,
    "DOG_EVENT_STRAY_RESOLVED must be non-zero"
  );
  assert.ok(dog.DOG_STATE_STRAY > 0, "DOG_STATE_STRAY must be non-zero");
  assert.notEqual(
    dog.DOG_EVENT_STRAY_TRIGGERED,
    dog.DOG_EVENT_STRAY_RESOLVED,
    "stray trigger and resolve events must be distinct"
  );
});

test("stepDogBuffer emits DOG_EVENT_STRAY_TRIGGERED for off-leash stray", () => {
  initWasmSimSync();
  const buf = getDogBufferView();

  // Off-leash, high curiosity, dog far from owner, saturated stray timer.
  buf[dog.DOG_BUF_IS_ON_LEASH] = 0;
  buf[dog.DOG_BUF_CURIOSITY] = 1.0;
  buf[dog.DOG_BUF_ENERGY] = 0.5;
  buf[dog.DOG_BUF_STUBBORNNESS] = 0.5;
  buf[dog.DOG_BUF_LOYALTY] = 0.5;
  buf[dog.DOG_BUF_OWNER_X] = 0;
  buf[dog.DOG_BUF_OWNER_Y] = 0;
  buf[dog.DOG_BUF_DOG_X] = 200;
  buf[dog.DOG_BUF_DOG_Y] = 0;
  buf[dog.DOG_BUF_STRAY_CHECK_TIMER] = 10.0;
  buf[dog.DOG_BUF_NOW_SEC] = 10.0;

  const events = stepDogBuffer(0.1);
  assert.ok(
    (events & dog.DOG_EVENT_STRAY_TRIGGERED) !== 0,
    "off-leash stray setup must emit DOG_EVENT_STRAY_TRIGGERED"
  );
});
