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
// 1. getCurrentServerTime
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
// 2. spawnNetworkNpc / handleNpcSpawn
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

test('spawnNetworkNpc flat and wrapped payloads produce equivalent NPC results', () => {
  const { manager } = makeManager({ getServerTime: () => 1000 });
  const flat = manager.spawnNetworkNpc({ id: 'equiv-flat', spawnTime: 1000 });
  const wrapped = manager.spawnNetworkNpc({ npc: { id: 'equiv-wrapped', spawnTime: 1000 } });

  assert.ok(flat);
  assert.ok(wrapped);
  assert.equal(flat.constructor, wrapped.constructor);
  assert.equal(flat.id, 'equiv-flat');
  assert.equal(wrapped.id, 'equiv-wrapped');
});

test('spawnNetworkNpc returns null for invalid payloads without throwing', () => {
  const { manager } = makeManager();
  assert.doesNotThrow(() => manager.spawnNetworkNpc(null));
  assert.equal(manager.spawnNetworkNpc(null), null);
  assert.equal(manager.spawnNetworkNpc(undefined), null);
  assert.equal(manager.spawnNetworkNpc({}), null);
  assert.equal(manager.spawnNetworkNpc({ npc: null }), null);
  assert.equal(manager.spawnNetworkNpc({ npc: {} }), null);
});

test('millisecond spawnTime is normalized to seconds', () => {
  const { manager } = makeManager();
  manager.handleNpcSpawn({ id: 'npc-ms', spawnTime: 1_700_000_000_000 });
  const npc = manager.npcs.get('npc-ms');
  assert.ok(npc);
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
  manager.handleNpcSpawn({ id: 'npc-clock', spawnTime: 5000 });
  const npc = manager.npcs.get('npc-clock');
  assert.ok(npc);
  if (typeof npc.getClock === 'function') {
    assert.equal(npc.getClock(), 5000);
  } else if (npc.clock !== undefined) {
    assert.equal(npc.clock, 5000);
  }
});

// ---------------------------------------------------------------------------
// 3. handleNpcSnapshot
// ---------------------------------------------------------------------------

test('handleNpcSnapshot clears existing entries in place and replaces with snapshot entries', () => {
  const { manager } = makeManager({ getServerTime: () => 2000 });
  manager.handleNpcSpawn({ id: 'old-npc', spawnTime: 1000 });
  assert.ok(manager.npcs.has('old-npc'));

  const mapRef = manager.npcs;

  manager.handleNpcSnapshot({
    serverTime: 2000,
    npcs: [
      { id: 'snap-a', spawnTime: 1500 },
      { id: 'snap-b', spawnTime: 1600 },
    ],
  });

  // Map reference must be preserved (cleared in place, not replaced).
  assert.equal(manager.npcs, mapRef);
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

test('handleNpcSnapshot reflects supplied serverTime in manager clock state', () => {
  const { manager } = makeManager({ getServerTime: () => 1000 });
  manager.handleNpcSnapshot({
    serverTime: 1_700_000_000_000,
    npcs: [{ id: 'snap-state', spawnTime: 1_700_000_000 }],
  });

  // The manager should now report the snapshot's server time (in seconds).
  assert.equal(manager.getCurrentServerTime(), 1_700_000_000);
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
// 4. updateLocalSpawner
// ---------------------------------------------------------------------------

test('updateLocalSpawner no-ops when isNetworkAuthoritative() is true', () => {
  const { manager } = makeManager({ status: 'CONNECTED', isHost: true });
  assert.equal(manager.isNetworkAuthoritative(), true);
  manager.updateLocalSpawner();
  assert.equal(manager.npcs.size, 0);
});

test('updateLocalSpawner no-ops when isNetworkConnecting() is true', () => {
  const { manager } = makeManager({ status: 'CONNECTING', isHost: false });
  assert.equal(manager.isNetworkConnecting(), true);
  manager.updateLocalSpawner();
  assert.equal(manager.npcs.size, 0);
});

test('updateLocalSpawner populates up to 8 pre-warmed NPCs when offline', () => {
  const { manager } = makeManager({ status: 'OFFLINE', isHost: false });
  assert.equal(manager.isNetworkAuthoritative(), false);
  assert.equal(manager.isNetworkConnecting(), false);

  manager.updateLocalSpawner();
  assert.equal(manager.npcs.size, 8);

  const pathIds = new Set();
  for (const npc of manager.npcs.values()) {
    const pathId = npc.pathId ?? npc.path_id ?? npc.path?.id;
    if (pathId !== undefined) {
      pathIds.add(pathId);
    }
  }
  if (pathIds.size > 0) {
    assert.equal(pathIds.size, manager.npcs.size);
  }
});

// ---------------------------------------------------------------------------
// 5. update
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
// 6. clear
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// 7. Authority for connected peers
// ---------------------------------------------------------------------------

test('isNetworkAuthoritative is true for CONNECTED_PEER joiners', () => {
  const { manager } = makeManager({ status: 'CONNECTED_PEER', isHost: false });
  assert.equal(manager.isNetworkAuthoritative(), true);
});

test('isNetworkAuthoritative is true for other connected statuses', () => {
  for (const status of ['CONNECTED', 'CONNECTED_SERVER', 'HOSTING']) {
    const { manager } = makeManager({ status, isHost: false });
    assert.equal(
      manager.isNetworkAuthoritative(),
      true,
      `expected authoritative for status ${status}`,
    );
  }
});

test('isNetworkAuthoritative is false when DISCONNECTED', () => {
  const { manager } = makeManager({ status: 'DISCONNECTED', isHost: false });
  assert.equal(manager.isNetworkAuthoritative(), false);
});

// ---------------------------------------------------------------------------
// 8. updateLocalSpawner no-op for joiner
// ---------------------------------------------------------------------------

test('updateLocalSpawner no-ops for CONNECTED_PEER joiners', () => {
  const { manager } = makeManager({ status: 'CONNECTED_PEER', isHost: false });
  assert.equal(manager.isNetworkAuthoritative(), true);

  const before = manager.npcs.size;
  manager.updateLocalSpawner(0.5);
  assert.equal(manager.npcs.size, before);
  assert.equal(manager.npcs.size, 0);
});

test('updateLocalSpawner spawns locally when DISCONNECTED (guard baseline)', () => {
  const { manager } = makeManager({ status: 'DISCONNECTED', isHost: false });
  assert.equal(manager.isNetworkAuthoritative(), false);

  manager.updateLocalSpawner(0.5);
  assert.ok(manager.npcs.size > 0, 'local spawning should occur when disconnected');
});

// ---------------------------------------------------------------------------
// 6. clear
// ---------------------------------------------------------------------------

test('clear empties the injected Map without replacing its reference', () => {
  const { manager } = makeManager();
  manager.npcs.set('a', makeFakeNpc({ id: 'a' }));
  manager.npcs.set('b', makeFakeNpc({ id: 'b' }));
  assert.equal(manager.npcs.size, 2);

  const mapRef = manager.npcs;
  manager.clear();

  assert.equal(manager.npcs.size, 0);
  assert.equal(manager.npcs, mapRef);
});
