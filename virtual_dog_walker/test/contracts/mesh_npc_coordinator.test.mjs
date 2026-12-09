import { test } from 'node:test';
import assert from 'node:assert/strict';

import { MeshNpcCoordinator } from '../../src/world/mesh_npc_coordinator.js';
import { NPC_PATHS } from '../../src/world/npc_paths.js';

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

function makeCoordinator(netOverrides = {}) {
  const net = makeNet(netOverrides);
  const coordinator = new MeshNpcCoordinator(net);
  return { coordinator, net };
}

// Collect every NPC the coordinator currently tracks, regardless of the
// internal container shape (Map, array, or object keyed by id).
function collectNpcs(coordinator) {
  const candidates = [
    coordinator.npcs,
    coordinator._npcs,
    coordinator.spawnedNpcs,
    coordinator.activeNpcs,
  ];
  for (const container of candidates) {
    if (!container) continue;
    if (typeof container.values === 'function') {
      return Array.from(container.values());
    }
    if (Array.isArray(container)) {
      return container.slice();
    }
    if (typeof container === 'object') {
      return Object.values(container);
    }
  }
  return [];
}

// ---------------------------------------------------------------------------
// NPC_PATHS sanity
// ---------------------------------------------------------------------------

test('NPC_PATHS is non-empty so path-validity assertions are meaningful', () => {
  assert.ok(NPC_PATHS, 'NPC_PATHS should be exported');
  const ids = Object.keys(NPC_PATHS);
  assert.ok(ids.length > 0, 'NPC_PATHS must contain at least one path');
});

// ---------------------------------------------------------------------------
// Spawned NPCs reference valid NPC_PATHS entries
// ---------------------------------------------------------------------------

test('every NPC spawned through the coordinator has a pathId present in NPC_PATHS', () => {
  const { coordinator } = makeCoordinator({ status: 'OFFLINE', isHost: false });

  // Drive the coordinator so it spawns at least one NPC. Try the documented
  // entry points in order; whichever exists will be exercised.
  if (typeof coordinator.updateLocalSpawner === 'function') {
    coordinator.updateLocalSpawner(0.5);
  }
  if (typeof coordinator.update === 'function') {
    coordinator.update(0.5, []);
  }
  if (typeof coordinator.spawnNpc === 'function') {
    coordinator.spawnNpc();
  }

  const npcs = collectNpcs(coordinator);
  assert.ok(npcs.length > 0, 'coordinator should have spawned at least one NPC');

  const validIds = new Set(Object.keys(NPC_PATHS));
  for (const npc of npcs) {
    const pathId = npc.pathId ?? npc.path_id ?? npc.path?.id;
    assert.ok(
      pathId !== undefined,
      `spawned NPC ${npc.id ?? '<unknown>'} is missing a pathId`,
    );
    assert.ok(
      validIds.has(pathId),
      `spawned NPC ${npc.id ?? '<unknown>'} references unknown pathId "${pathId}"`,
    );
  }
});
