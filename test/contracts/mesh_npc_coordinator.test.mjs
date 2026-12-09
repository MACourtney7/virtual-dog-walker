import { test } from 'node:test';
import assert from 'node:assert/strict';

import '../../src/net/network.js';
import { MeshNpcCoordinator } from '../../src/net/mesh_npc_coordinator.js';
import { PacketType } from '../../src/net/protocol.js';
import { ZeroMeshNetworkManager } from '../../src/net/zero_mesh_network.js';
import { NPC_PATHS } from '../../src/world/npc_paths.js';

test('MeshNpcCoordinator spawns NPCs whose pathIds all exist in NPC_PATHS', () => {
  const validPathIds = new Set(NPC_PATHS.map((p) => p.id));
  assert.ok(validPathIds.size > 0, 'NPC_PATHS should not be empty');

  const net = {
    activeNpcs: new Map(),
    getServerTime: () => 1000,
    isCoordinator: () => true,
    broadcast: () => {},
  };
  const coordinator = new MeshNpcCoordinator(net);
  try {
    coordinator.initSpawner();

    const npcs = Array.from(net.activeNpcs.values());
    assert.ok(npcs.length > 0, 'MeshNpcCoordinator should spawn at least one NPC');

    for (const npc of npcs) {
      assert.ok(
        validPathIds.has(npc.pathId),
        `Spawned NPC ${npc.id} has pathId "${npc.pathId}" not found in NPC_PATHS`
      );
    }
  } finally {
    coordinator.stop();
  }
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
  try {
    net.remotePeers.set('peer-old-coord', { id: 'peer-old-coord' });
    net.isNpcCoordinator = () => true;
    net.activeNpcs.clear();

    let spawnerInitCount = 0;
    net.initNpcSpawner = () => {
      spawnerInitCount += 1;
    };

    net._removePeer('peer-old-coord');
    assert.equal(spawnerInitCount, 1);
  } finally {
    net.stop();
  }
});

test('ZeroMeshNetworkManager host remains NPC coordinator and sends NPC_SNAPSHOT on HELLO from lexicographically smaller peerId', () => {
  const net = new ZeroMeshNetworkManager();
  try {
    net.peerId = 'walker-host';
    net.isHost = true;
    net.activeNpcs.set('npc-1', { id: 'npc-1', pathId: NPC_PATHS[0].id, progress: 0 });

    const sent = [];
    net.sendTo = (targetId, packet) => {
      sent.push({ targetId, packet });
    };

    net.handlePacket('peer-joiner', {
      type: PacketType.HELLO,
      name: 'Joiner',
      dogName: 'Buddy',
    });

    assert.equal(net.isNpcCoordinator(), true);
    const snapshotMsg = sent.find((m) => m.targetId === 'peer-joiner' && m.packet?.type === 'NPC_SNAPSHOT');
    assert.ok(snapshotMsg, 'Host should send NPC_SNAPSHOT to peer-joiner on HELLO');
    assert.ok(Array.isArray(snapshotMsg.packet.npcs) && snapshotMsg.packet.npcs.length === 1);
  } finally {
    net.stop();
  }
});
