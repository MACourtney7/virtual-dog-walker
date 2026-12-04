import { test } from "node:test";
import assert from "node:assert/strict";

const { STRAY_DEBUG_CONTRACT } = await import(
  "../../src/engine/stray_debug_contract.js"
);

test("STRAY_DEBUG_CONTRACT is frozen", () => {
  assert.ok(
    Object.isFrozen(STRAY_DEBUG_CONTRACT),
    "STRAY_DEBUG_CONTRACT must be frozen",
  );
});

test("STRAY_DEBUG_CONTRACT exposes exactly the expected keys", () => {
  assert.deepEqual(Object.keys(STRAY_DEBUG_CONTRACT).sort(), [
    "dogStateStray",
    "shortcut",
    "triggerStrayPath",
  ]);
});

test("STRAY_DEBUG_CONTRACT exposes the expected stray state id", () => {
  assert.equal(typeof STRAY_DEBUG_CONTRACT.dogStateStray, "number");
  assert.equal(STRAY_DEBUG_CONTRACT.dogStateStray, 8);
});

test("STRAY_DEBUG_CONTRACT exposes the expected trigger path", () => {
  assert.equal(typeof STRAY_DEBUG_CONTRACT.triggerStrayPath, "string");
  assert.equal(
    STRAY_DEBUG_CONTRACT.triggerStrayPath,
    "__vdwDebug.triggerStray",
  );
});

test("STRAY_DEBUG_CONTRACT exposes the expected shortcut", () => {
  assert.equal(typeof STRAY_DEBUG_CONTRACT.shortcut, "string");
  assert.equal(STRAY_DEBUG_CONTRACT.shortcut, "Shift+KeyS");
});
