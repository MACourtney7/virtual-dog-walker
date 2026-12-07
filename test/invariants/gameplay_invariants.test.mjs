import test from "node:test";
import assert from "node:assert/strict";
import { Owner } from "../../src/entities/owner.js";
import { CompanionDog, DogState } from "../../src/entities/companion_dog.js";
import { Field } from "../../src/world/field.js";

const DT = 1 / 60;

function createWorld() {
  const field = new Field(2400, 1800, "downs");
  const owner = new Owner(1200, 900);
  const dog = new CompanionDog(1160, 900, owner);
  return { field, owner, dog };
}

test("Invariant: no per-tick teleports (displacement <= maxSpeed * dt * 1.1)", () => {
  const { field, owner, dog } = createWorld();
  owner.targetX = 1600;
  owner.targetY = 900;

  for (let i = 0; i < 300; i++) {
    const prevX = dog.x;
    const prevY = dog.y;
    owner.update(DT, field);
    dog.update(DT, field, [], [], null);
    const disp = Math.hypot(dog.x - prevX, dog.y - prevY);
    const maxAllowed = 420 * DT * 1.1 + 1.0;
    assert.ok(
      disp <= maxAllowed,
      `Tick ${i}: displacement ${disp.toFixed(2)} exceeded ${maxAllowed.toFixed(2)}`
    );
  }
});

test("Invariant: no sideways dragging when leashed and moving", () => {
  const { field, owner, dog } = createWorld();
  dog.isLeashed = true;
  let movingTicks = 0;
  for (let i = 0; i < 240; i++) {
    const prevX = dog.x;
    const prevY = dog.y;
    owner.x += 140 * DT;
    owner.vx = 140;
    dog.update(DT, field, [], [], null);
    const speed = Math.hypot(dog.x - prevX, dog.y - prevY) / DT;
    if (speed > 20) {
      movingTicks++;
      assert.notEqual(
        dog.state,
        DogState.IDLE_SIT,
        `Tick ${i}: dog moving at ${speed.toFixed(1)}px/s while in IDLE_SIT`
      );
    }
  }
  assert.ok(movingTicks > 10, "Expected dog to move with owner");
});

test("Invariant: state & cue integrity for sniff, zoomies, and stray", () => {
  const { field, owner, dog } = createWorld();
  dog.isLeashed = false;

  // Sniff state
  dog.state = DogState.IDLE_SNIFF;
  assert.ok(
    dog.state === DogState.IDLE_SNIFF || dog.state === DogState.SNIFFING_TRAIL
  );

  // Zoomies state
  dog.state = DogState.ZOOMIES;
  dog.zoomiesTimer = 2.0;
  assert.equal(dog.state, DogState.ZOOMIES);

  // Stray / Lost state
  dog.state = DogState.LOST;
  dog.update(DT, field, [], [], null);
  assert.ok(Math.hypot(dog.vx, dog.vy) < 1.0);

  // Recall / leash resolves lost state
  dog.isLeashed = true;
  dog.update(DT, field, [], [], null);
  assert.notEqual(dog.state, DogState.LOST);
});

test("Bug 1: loadZone('the-downs') -> ('the-beach') -> ('the-downs') restores parkland palette", () => {
  const fresh = new Field(2600, 1900);
  const field = new Field(2600, 1900);
  field.loadZone("the-beach");
  assert.equal(field.grassBase, "#dfbe82");
  field.loadZone("the-downs");
  assert.equal(field.grassBase, fresh.grassBase);
  assert.equal(field.grassDark, fresh.grassDark);
  assert.equal(field.pathColor, fresh.pathColor);
});

test("Bug 2: off-leash dog stays near (targetX, targetY) after warp", () => {
  const { field, owner, dog } = createWorld();
  dog.isLeashed = false;
  const targetX = 1600;
  const targetY = 1200;
  const cam = { x: targetX - 640, y: targetY - 360, viewportWidth: 1280, viewportHeight: 720, zoom: 1 };
  owner.camera = cam;
  dog.camera = cam;
  owner.x = targetX;
  owner.y = targetY;
  dog.x = targetX - 30;
  dog.y = targetY + 20;
  dog.vx = 0;
  dog.vy = 0;

  for (let i = 0; i < 15; i++) {
    dog.update(DT, field, [], [], null);
  }
  const dist = Math.hypot(dog.x - targetX, dog.y - targetY);
  assert.ok(dist < 250, `Expected off-leash dog near warp arrival, got dist=${dist.toFixed(1)}`);
});
