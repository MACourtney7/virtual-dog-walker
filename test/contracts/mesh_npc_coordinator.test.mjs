import { test } from 'node:test';
import assert from 'node:assert/strict';

import '../../src/net/network.js';
import { MeshNpcCoordinator } from '../../src/net/mesh_npc_coordinator.js';
import { ZeroMeshNetworkManager } from '../../src/net/zero_mesh_network.js';
import { NPC_PATHS } from '../../src/world/npc_paths.js';

test('MeshNpcCoordinator spawns NPCs whose pathIds all exist in NPC_PATHS', () => {
  const validPathIds = new Set(NPC_PATHS.map((p) => p.id));
  assert.ok(validPathIds.size > 0, 'NPC_PATHS should not be empty');

  const net = {
    activeNpcs: new Map(),
    getServerTime: () => 1000,
    isCoordinator: () => true,
  };
  const coordinator = new MeshNpcCoordinator(net);
  const origSetInterval = globalThis.setInterval;
  globalThis.setInterval = () => /** @type {any} */ (0);
  try {
    coordinator.initSpawner();
  } finally {
    globalThis.setInterval = origSetInterval;
  }

  const npcs = Array.from(net.activeNpcs.values());
  assert.ok(npcs.length > 0, 'MeshNpcCoordinator should spawn at least one NPC');

  for (const npc of npcs) {
    assert.ok(
      validPathIds.has(npc.pathId),
      `Spawned NPC ${npc.id} has pathId "${npc.pathId}" not found in NPC_PATHS`
    );
  }
  coordinator.stopSpawner?.();
  if (coordinator._npcSpawnTimer) clearInterval(coordinator._npcSpawnTimer);
});

test('ZeroMeshNetworkManager.handlePacket(NPC_SNAPSHOT) updates serverClock before invoking onNpcSnapshot', () => {
  const net = new ZeroMeshNetworkManager();
  const callOrder = [];

  net.updateServerClock = (serverTime) => {
    callOrder.push(['updateServerClock', serverTime]);
  };
  net.onNpcSnapshot = (npcs, serverTime) => {
    callOrder.push(['onNpcSnapshot', npcs, serverTime]);
  };

  const payload = { npcs: [{ id: 'npc-1' }], serverTime: 42000 };
  net.handlePacket('peer-host', { type: 'NPC_SNAPSHOT', ...payload });

  assert.equal(callOrder.length, 2);
  assert.deepEqual(callOrder[0], ['updateServerClock', 42000]);
  assert.deepEqual(callOrder[1], ['onNpcSnapshot', [{ id: 'npc-1' }], 42000]);
});

test('ZeroMeshNetworkManager._removePeer triggers initNpcSpawner failover when becoming coordinator with 0 active NPCs', () => {
  const net = new ZeroMeshNetworkManager();
  net.remotePeers.set('peer-old-coord', { id: 'peer-old-coord' });
  net.isNpcCoordinator = () => true;
  net.activeNpcs.clear();

  let spawnerInitCount = 0;
  net.initNpcSpawner = () => {
    spawnerInitCount += 1;
  };

  net._removePeer('peer-old-coord');
  assert.equal(spawnerInitCount, 1);
});
