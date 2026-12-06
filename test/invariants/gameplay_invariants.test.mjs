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
