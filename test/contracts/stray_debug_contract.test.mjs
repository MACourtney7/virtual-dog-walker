import { test } from "node:test";
import assert from "node:assert/strict";

test("STRAY_DEBUG_CONTRACT is frozen", async () => {
  const { STRAY_DEBUG_CONTRACT } = await import(
    "../../src/engine/stray_debug_contract.js"
  );
  assert.ok(
    Object.isFrozen(STRAY_DEBUG_CONTRACT),
    "STRAY_DEBUG_CONTRACT must be frozen",
  );
});

test("STRAY_DEBUG_CONTRACT exposes the expected stray state id", async () => {
  const { STRAY_DEBUG_CONTRACT } = await import(
    "../../src/engine/stray_debug_contract.js"
  );
  assert.equal(typeof STRAY_DEBUG_CONTRACT.dogStateStray, "number");
  assert.equal(STRAY_DEBUG_CONTRACT.dogStateStray, 8);
});

test("STRAY_DEBUG_CONTRACT exposes the expected trigger path", async () => {
  const { STRAY_DEBUG_CONTRACT } = await import(
    "../../src/engine/stray_debug_contract.js"
  );
  assert.equal(typeof STRAY_DEBUG_CONTRACT.triggerStrayPath, "string");
  assert.equal(
    STRAY_DEBUG_CONTRACT.triggerStrayPath,
    "__vdwDebug.triggerStray",
  );
});

test("STRAY_DEBUG_CONTRACT exposes the expected shortcut", async () => {
  const { STRAY_DEBUG_CONTRACT } = await import(
    "../../src/engine/stray_debug_contract.js"
  );
  assert.equal(typeof STRAY_DEBUG_CONTRACT.shortcut, "string");
  assert.equal(STRAY_DEBUG_CONTRACT.shortcut, "Shift+KeyS");
});
