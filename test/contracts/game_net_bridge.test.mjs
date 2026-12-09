// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GameNetBridge } from '../../src/net/game_net_bridge.js';

function createHarness() {
  const toasts = [];
  const playerCounts = [];
  const purgedPeers = [];
  const proxUpdates = [];
  const remotePeers = new Map();
  const remotePlayers = new Map();

  const net = {
    peerId: 'local-peer',
    remotePeers,
    activeNpcs: new Map(),
    setLocalMeta() {},
    connect() {},
    startSyncLoop() {},
    onStatusChange: null,
    onPeerJoin: null,
    onPeerLeave: null,
    onBallThrown: null,
    onBark: null,
    onPet: null,
    onWhistle: null,
    onChatMessage: null,
    onEmote: null,
    onProfileUpdate: null,
    onProximityChat: null,
    onProximityBurnMessage: null,
    onProximityBurnSession: null,
    onNpcSpawn: null,
    onNpcDespawn: null,
    onNpcSnapshot: null,
  };

  const owner = {
    x: 100,
    y: 200,
    name: 'Alice',
    jacketColor: '#111111',
    hairStyle: 'short',
    hairColor: '#222222',
    pantsColor: '#333333',
    accessory: 'NONE',
    skinTone: '#f1c27d',
  };

  const dog = {
    coat: { name: 'Chocolate & Tan (Ziggy)' },
    collarColor: '#ff0000',
    personality: { curiosity: 0.5 },
  };

  const hud = {
    updateNetworkState() {},
    updatePlayerCount(count) {
      playerCounts.push(count);
    },
    showToast(msg) {
      toasts.push(msg);
    },
  };

  const proximityChat = {
    purgePeerMessages(peerId) {
      purgedPeers.push(peerId);
    },
    update(dt, o, rp) {
      proxUpdates.push({ dt, o, rpSize: rp.size });
    },
    getActivePeers() {
      return [];
    },
    addMessage() {},
    receiveMessage() {},
    burnMessage() {},
    clearMessages() {},
  };

  const bridge = new GameNetBridge({
    net,
    owner,
    dog,
    ball: { throw() {} },
    hud,
    proximityChat,
    remotePlayers,
    sound: { playBallBounce() {}, playWhistle() {} },
  });
  bridge.init();

  return {
    bridge,
    net,
    remotePlayers,
    remotePeers,
    toasts,
    playerCounts,
    purgedPeers,
    proxUpdates,
  };
}

describe('GameNetBridge', () => {
  it('onPeerJoin creates new remote entry and updates existing entry', () => {
    const h = createHarness();
    h.net.onPeerJoin('peer-1', { name: 'Bob', dogName: 'Rex', jacketColor: '#123456' });

    assert.equal(h.remotePlayers.size, 1);
    const entry = h.remotePlayers.get('peer-1');
    assert.equal(entry.owner.name, 'Bob');
    assert.equal(entry.dog.name, 'Rex');
    assert.equal(entry.hasDog, true);
    assert.deepEqual(h.playerCounts, [2]);

    // Update existing peer
    h.net.onPeerJoin('peer-1', { name: 'Bobby', dogName: 'Max' });
    assert.equal(h.remotePlayers.size, 1);
    assert.equal(entry.owner.name, 'Bobby');
    assert.equal(entry.dog.name, 'Max');
  });

  it('onPeerLeave removes peer, updates count, and purges proximity chat', () => {
    const h = createHarness();
    h.net.onPeerJoin('peer-2', { name: 'Carol', dogName: 'Luna' });
    assert.equal(h.remotePlayers.size, 1);

    h.net.onPeerLeave('peer-2');
    assert.equal(h.remotePlayers.size, 0);
    assert.deepEqual(h.purgedPeers, ['peer-2']);
    assert.equal(h.proxUpdates.length, 1);
    assert.equal(h.playerCounts[h.playerCounts.length - 1], 1);
  });

  it('applyRemoteDogPresence hides dog when hasDog is false or dogName is empty', () => {
    const h = createHarness();
    const entry = { dog: { name: 'Ziggy' }, hasDog: true };

    h.bridge.applyRemoteDogPresence(entry, { hasDog: false });
    assert.equal(entry.hasDog, false);
    assert.equal(entry.dog.name, '');

    h.bridge.applyRemoteDogPresence(entry, { dogName: 'Buddy' });
    assert.equal(entry.hasDog, true);
    assert.equal(entry.dog.name, 'Buddy');

    h.bridge.applyRemoteDogPresence(entry, { dogName: '' });
    assert.equal(entry.hasDog, false);
    assert.equal(entry.dog.name, '');
  });

  it('updateRemotePeers steps interpolators and updates remote entity positions', () => {
    const h = createHarness();
    let ownerAnimDt = 0;
    let dogAnimDt = 0;

    let ownerUpdateDt = 0;
    let dogUpdateDt = 0;
    h.remotePeers.set('peer-3', {
      meta: { name: 'Dave', dogName: 'Spot' },
      ownerInterpolator: {
        update(dt) {
          ownerUpdateDt = dt;
          return { x: 420, y: 310, vx: 30, vy: 0, angle: 0.5, gait: 'WALK', isLeashed: true };
        },
      },
      dogInterpolator: {
        update(dt) {
          dogUpdateDt = dt;
          return { x: 450, y: 330, vx: 20, vy: 0, angle: 0.4, state: 'FOLLOWING' };
        },
      },
    });

    h.bridge.updateRemotePeers(0.016);
    const entry = h.remotePlayers.get('peer-3');
    assert.ok(entry);
    entry.owner.updateRemoteAnimation = (dt) => { ownerAnimDt = dt; };
    entry.dog.updateRemoteAnimation = (dt) => { dogAnimDt = dt; };

    h.bridge.updateRemotePeers(0.016);
    assert.equal(entry.owner.x, 420);
    assert.equal(entry.owner.y, 310);
    assert.equal(entry.owner.isMoving, true);
    assert.equal(entry.dog.x, 450);
    assert.equal(entry.dog.y, 330);
    assert.equal(ownerAnimDt, 0.016);
    assert.equal(dogAnimDt, 0.016);
  });
});
