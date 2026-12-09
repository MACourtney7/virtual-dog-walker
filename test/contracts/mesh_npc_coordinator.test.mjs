import { test } from 'node:test';
import assert from 'node:assert/strict';

import '../../src/net/network.js';
import { MeshNpcCoordinator } from '../../src/net/mesh_npc_coordinator.js';
import { PacketType } from '../../src/net/protocol.js';
import { ZeroMeshNetworkManager } from '../../src/net/zero_mesh_network.js';
import { NPC_PATHS, NPC_PATHS_BY_ZONE, getNpcPathsForZone, getNpcPath } from '../../src/world/npc_paths.js';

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

test('getNpcPathsForZone returns zone-specific paths and getNpcPath resolves across all three zones', () => {
  const beachPaths = getNpcPathsForZone('the-beach');
  const woodlandPaths = getNpcPathsForZone('the-woodland');
  const downsPaths = getNpcPathsForZone('the-downs');

  assert.ok(Array.isArray(beachPaths) && beachPaths.length > 0);
  assert.ok(Array.isArray(woodlandPaths) && woodlandPaths.length > 0);
  assert.deepEqual(downsPaths, NPC_PATHS);

  for (const [zoneId, paths] of Object.entries(NPC_PATHS_BY_ZONE)) {
    for (const p of paths) {
      const resolved = getNpcPath(p.id);
      assert.ok(resolved, `getNpcPath('${p.id}') failed for zone '${zoneId}'`);
      assert.equal(resolved.id, p.id);
    }
  }
});

test('all the-beach NPC waypoints have y < 1800 (out of the ocean)', () => {
  const beachPaths = getNpcPathsForZone('the-beach');
  for (const p of beachPaths) {
    for (const wp of p.waypoints) {
      assert.ok(
        wp.y < 1800,
        `Beach path '${p.id}' has waypoint y=${wp.y} >= 1800`
      );
    }
  }
});

test('ZeroMeshNetworkManager switches npcCoordinator.npcPaths to beach paths on switchRoom(the-beach)', async () => {
  const net = new ZeroMeshNetworkManager();
  try {
    net.connect = async (roomId) => {
      net.roomId = roomId;
      net.npcPaths = getNpcPathsForZone(roomId);
      net.npcCoordinator.setNpcPaths(net.npcPaths);
    };
    await net.switchRoom('the-beach');
    assert.deepEqual(net.npcCoordinator.npcPaths, getNpcPathsForZone('the-beach'));
  } finally {
    net.stop();
  }
});

test('ZeroMeshNetworkManager host with active NPCs sends NPC_SNAPSHOT to senderId on WELCOME', () => {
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
      type: PacketType.WELCOME,
      hostMeta: { name: 'Joiner' },
      peers: [],
    });

    const snapshotMsg = sent.find((m) => m.targetId === 'peer-joiner' && m.packet?.type === 'NPC_SNAPSHOT');
    assert.ok(snapshotMsg, 'Host should send NPC_SNAPSHOT to senderId on WELCOME');
    assert.ok(Array.isArray(snapshotMsg.packet.npcs) && snapshotMsg.packet.npcs.length === 1);
  } finally {
    net.stop();
  }
});

test('ZeroMeshNetworkManager._wireMeshCallbacks sends NPC_SNAPSHOT when on_peer_joined fires on host', () => {
  const net = new ZeroMeshNetworkManager();
  try {
    net.peerId = 'walker-host';
    net.isHost = true;
    net.activeNpcs.set('npc-1', { id: 'npc-1', pathId: NPC_PATHS[0].id, progress: 0 });

    const sent = [];
    net.sendTo = (targetId, packet) => {
      sent.push({ targetId, packet });
    };
    net.broadcast = () => {};

    let onPeerJoinedCb = null;
    const mockMesh = new Proxy(
      { set_on_peer_joined: (cb) => { onPeerJoinedCb = cb; } },
      { get: (target, prop) => (prop in target ? target[prop] : () => {}) }
    );

    net._wireMeshCallbacks(/** @type {any} */ (mockMesh));
    assert.equal(typeof onPeerJoinedCb, 'function');
    onPeerJoinedCb('peer-new');

    const snapshotMsg = sent.find((m) => m.targetId === 'peer-new' && m.packet?.type === 'NPC_SNAPSHOT');
    assert.ok(snapshotMsg, 'Host should send NPC_SNAPSHOT to peer-new when on_peer_joined fires');
    assert.ok(Array.isArray(snapshotMsg.packet.npcs) && snapshotMsg.packet.npcs.length === 1);
  } finally {
    net.stop();
  }
});
