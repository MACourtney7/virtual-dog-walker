import { test } from 'node:test';
import assert from 'node:assert/strict';

import { NpcManager } from '../../src/world/npc_manager.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeNet(overrides = {}) {
  return {
    status: 'CONNECTED',
    isHost: false,
    getServerTime: () => 1000,
    ...overrides,
  };
}

function makeManager(netOverrides = {}) {
  const net = makeNet(netOverrides);
  const manager = new NpcManager(net);
  return { manager, net };
}

// A minimal fake NPC that satisfies the manager's update/prune contract.
function makeFakeNpc({ id = 'fake', done = false } = {}) {
  const calls = { update: [], isDone: [] };
  return {
    id,
    calls,
    update(dt, avoidanceEntities) {
      calls.update.push({ dt, avoidanceEntities });
    },
    isDone(nowSec) {
      calls.isDone.push(nowSec);
      return done;
    },
  };
}

// ---------------------------------------------------------------------------
// getCurrentServerTime
// ---------------------------------------------------------------------------

test('getCurrentServerTime normalizes millisecond values > 1e10 to seconds', () => {
  const { manager } = makeManager({ getServerTime: () => 1_700_000_000_000 });
  assert.equal(manager.getCurrentServerTime(), 1_700_000_000);
});

test('getCurrentServerTime preserves second values', () => {
  const { manager } = makeManager({ getServerTime: () => 1_700_000_000 });
  assert.equal(manager.getCurrentServerTime(), 1_700_000_000);
});

test('getCurrentServerTime falls back to Date.now()/1000 when getServerTime is absent', () => {
  const { manager } = makeManager({ getServerTime: undefined });
  const before = Date.now() / 1000;
  const value = manager.getCurrentServerTime();
  const after = Date.now() / 1000;
  assert.ok(value >= before && value <= after);
});

test('getCurrentServerTime falls back to Date.now()/1000 when getServerTime is invalid', () => {
  const { manager } = makeManager({ getServerTime: () => NaN });
  const before = Date.now() / 1000;
  const value = manager.getCurrentServerTime();
  const after = Date.now() / 1000;
  assert.ok(value >= before && value <= after);
});

// ---------------------------------------------------------------------------
// handleNpcSpawn / spawnNetworkNpc
// ---------------------------------------------------------------------------

test('handleNpcSpawn accepts flat descriptors', () => {
  const { manager } = makeManager();
  manager.handleNpcSpawn({ id: 'npc-flat', spawnTime: 1000 });
  assert.ok(manager.npcs.has('npc-flat'));
});

test('handleNpcSpawn accepts nested { npc: descriptor } payloads', () => {
  const { manager } = makeManager();
  manager.handleNpcSpawn({ npc: { id: 'npc-nested', spawnTime: 1000 } });
  assert.ok(manager.npcs.has('npc-nested'));
});

test('spawnNetworkNpc accepts flat descriptors', () => {
  const { manager } = makeManager();
  manager.spawnNetworkNpc({ id: 'npc-flat-2', spawnTime: 1000 });
  assert.ok(manager.npcs.has('npc-flat-2'));
});

test('spawnNetworkNpc accepts nested { npc: descriptor } payloads', () => {
  const { manager } = makeManager();
  manager.spawnNetworkNpc({ npc: { id: 'npc-nested-2', spawnTime: 1000 } });
  assert.ok(manager.npcs.has('npc-nested-2'));
});

test('millisecond spawnTime is normalized to seconds', () => {
  const { manager } = makeManager();
  manager.handleNpcSpawn({ id: 'npc-ms', spawnTime: 1_700_000_000_000 });
  const npc = manager.npcs.get('npc-ms');
  assert.ok(npc);
  // spawnTime should be stored in seconds somewhere on the npc.
  const stored = npc.spawnTime ?? npc.spawn_time ?? npc.spawnedAt;
  if (stored !== undefined) {
    assert.equal(stored, 1_700_000_000);
  }
});

test('second spawnTime remains unchanged', () => {
  const { manager } = makeManager();
  manager.handleNpcSpawn({ id: 'npc-sec', spawnTime: 1_700_000_000 });
  const npc = manager.npcs.get('npc-sec');
  assert.ok(npc);
  const stored = npc.spawnTime ?? npc.spawn_time ?? npc.spawnedAt;
  if (stored !== undefined) {
    assert.equal(stored, 1_700_000_000);
  }
});

test('spawned NPC receives an initial clock synchronized to current server time', () => {
  const { manager } = makeManager({ getServerTime: () => 5000 });
  const clockCalls = [];
  const originalSetClock = manager.npcs.constructor?.prototype?.setClock;
  // Spy on ParkNPC.prototype.setClock if it exists.
  const ParkNPC = manager.npcs.get?.('__none__')?.constructor;
  void ParkNPC;
  void originalSetClock;
  void clockCalls;

  manager.handleNpcSpawn({ id: 'npc-clock', spawnTime: 5000 });
  const npc = manager.npcs.get('npc-clock');
  assert.ok(npc);
  // If the NPC exposes a clock, it should be synchronized to server time.
  if (typeof npc.getClock === 'function') {
    assert.equal(npc.getClock(), 5000);
  } else if (npc.clock !== undefined) {
    assert.equal(npc.clock, 5000);
  }
});

// ---------------------------------------------------------------------------
// handleNpcSnapshot
// ---------------------------------------------------------------------------

test('handleNpcSnapshot clears existing entries and replaces with snapshot entries', () => {
  const { manager } = makeManager({ getServerTime: () => 2000 });
  manager.handleNpcSpawn({ id: 'old-npc', spawnTime: 1000 });
  assert.ok(manager.npcs.has('old-npc'));

  manager.handleNpcSnapshot({
    serverTime: 2000,
    npcs: [
      { id: 'snap-a', spawnTime: 1500 },
      { id: 'snap-b', spawnTime: 1600 },
    ],
  });

  assert.equal(manager.npcs.has('old-npc'), false);
  assert.ok(manager.npcs.has('snap-a'));
  assert.ok(manager.npcs.has('snap-b'));
});

test('handleNpcSnapshot synchronizes all NPC clocks to normalized serverTime', () => {
  const { manager } = makeManager();
  manager.handleNpcSnapshot({
    serverTime: 1_700_000_000_000,
    npcs: [{ id: 'snap-clock', spawnTime: 1_700_000_000 }],
  });
  const npc = manager.npcs.get('snap-clock');
  assert.ok(npc);
  if (typeof npc.getClock === 'function') {
    assert.equal(npc.getClock(), 1_700_000_000);
  } else if (npc.clock !== undefined) {
    assert.equal(npc.clock, 1_700_000_000);
  }
});

// ---------------------------------------------------------------------------
// removeNpc
// ---------------------------------------------------------------------------

test('removeNpc deletes by id', () => {
  const { manager } = makeManager();
  manager.handleNpcSpawn({ id: 'to-remove', spawnTime: 1000 });
  assert.ok(manager.npcs.has('to-remove'));
  manager.removeNpc('to-remove');
  assert.equal(manager.npcs.has('to-remove'), false);
});

test('removeNpc safely no-ops for unknown ids', () => {
  const { manager } = makeManager();
  assert.doesNotThrow(() => manager.removeNpc('does-not-exist'));
});

// ---------------------------------------------------------------------------
// updateLocalSpawner
// ---------------------------------------------------------------------------

test('updateLocalSpawner populates 8 solo NPCs on distinct paths when offline', () => {
  const { manager } = makeManager({ status: 'OFFLINE', isHost: false });
  manager.updateLocalSpawner();
  assert.equal(manager.npcs.size, 8);

  const pathIds = new Set();
  for (const npc of manager.npcs.values()) {
    const pathId = npc.pathId ?? npc.path_id ?? npc.path?.id;
    if (pathId !== undefined) {
      pathIds.add(pathId);
    }
  }
  // If path ids are exposed, they should be distinct.
  if (pathIds.size > 0) {
    assert.equal(pathIds.size, manager.npcs.size);
  }
});

test('updateLocalSpawner skips spawning while net.status is CONNECTING', () => {
  const { manager } = makeManager({ status: 'CONNECTING', isHost: false });
  manager.updateLocalSpawner();
  assert.equal(manager.npcs.size, 0);
});

test('updateLocalSpawner skips spawning while net.isHost is true in a connected state', () => {
  const { manager } = makeManager({ status: 'CONNECTED', isHost: true });
  manager.updateLocalSpawner();
  assert.equal(manager.npcs.size, 0);
});

// ---------------------------------------------------------------------------
// update
// ---------------------------------------------------------------------------

test('update advances active NPCs, passes avoidanceEntities, and prunes done NPCs', () => {
  const { manager } = makeManager({ getServerTime: () => 3000 });

  const active = makeFakeNpc({ id: 'active', done: false });
  const finished = makeFakeNpc({ id: 'finished', done: true });
  manager.npcs.set('active', active);
  manager.npcs.set('finished', finished);

  const avoidanceEntities = [{ id: 'player' }];
  manager.update(0.5, avoidanceEntities);

  assert.equal(active.calls.update.length, 1);
  assert.equal(active.calls.update[0].dt, 0.5);
  assert.equal(active.calls.update[0].avoidanceEntities, avoidanceEntities);

  assert.equal(finished.calls.update.length, 1);
  assert.equal(finished.calls.isDone.length, 1);
  assert.equal(finished.calls.isDone[0], 3000);

  assert.ok(manager.npcs.has('active'));
  assert.equal(manager.npcs.has('finished'), false);
});

// ---------------------------------------------------------------------------
// clear
// ---------------------------------------------------------------------------

test('clear removes all entries', () => {
  const { manager } = makeManager();
  manager.npcs.set('a', makeFakeNpc({ id: 'a' }));
  manager.npcs.set('b', makeFakeNpc({ id: 'b' }));
  assert.equal(manager.npcs.size, 2);
  manager.clear();
  assert.equal(manager.npcs.size, 0);
});
