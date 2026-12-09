// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GameNetBridge } from '../../src/net/game_net_bridge.js';

let CompanionDog = null;
let companionDogImportError = null;
try {
  ({ CompanionDog } = await import('../../src/entities/companion_dog.js'));
} catch (err) {
  companionDogImportError = err;
}

const companionDogSkip = CompanionDog
  ? false
  : `CompanionDog not available (brief-01 not merged): ${companionDogImportError?.message ?? 'unknown'}`;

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

  it('updateRemotePeers propagates dog.emoteBubble and resets emoteTimer', () => {
    const h = createHarness();
    const dog = {
      emoteBubble: null,
      emoteTimer: 0,
      updateRemoteAnimation() {},
    };
    h.remotePeers.set('peer-emote', {
      meta: { name: 'Eve', dogName: 'Pip' },
      ownerInterpolator: {
        update() {
          return { x: 0, y: 0, vx: 0, vy: 0, angle: 0, gait: 'IDLE', isLeashed: false };
        },
      },
      dogInterpolator: {
        update() {
          return {
            x: 0,
            y: 0,
            vx: 0,
            vy: 0,
            angle: 0,
            state: 'IDLE',
            emoteBubble: 'heart',
          };
        },
      },
    });

    h.bridge.updateRemotePeers(0.016);
    const entry = h.remotePlayers.get('peer-emote');
    assert.ok(entry);
    // Replace the auto-created dog with our tracking mock.
    entry.dog = dog;

    h.bridge.updateRemotePeers(0.016);
    assert.equal(dog.emoteBubble, 'heart');
    assert.equal(dog.emoteTimer, 0.5);

    // Now feed a snapshot with emoteBubble = null; timer must not be reset to 0.5.
    h.remotePeers.get('peer-emote').dogInterpolator.update = () => ({
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      angle: 0,
      state: 'IDLE',
      emoteBubble: null,
    });
    dog.emoteTimer = 0.2; // simulate timer ticking down
    h.bridge.updateRemotePeers(0.016);
    assert.equal(dog.emoteBubble, null);
    assert.notEqual(dog.emoteTimer, 0.5);
  });

  it('updateRemotePeers propagates wagSpeed/hasStick/hasBall and preserves them on legacy snapshots', () => {
    const h = createHarness();
    const dog = {
      wagSpeed: 1,
      hasStick: false,
      hasBall: false,
      emoteBubble: null,
      emoteTimer: 0,
      updateRemoteAnimation() {},
    };
    h.remotePeers.set('peer-wag', {
      meta: { name: 'Frank', dogName: 'Rex' },
      ownerInterpolator: {
        update() {
          return { x: 0, y: 0, vx: 0, vy: 0, angle: 0, gait: 'IDLE', isLeashed: false };
        },
      },
      dogInterpolator: {
        update() {
          return {
            x: 0,
            y: 0,
            vx: 0,
            vy: 0,
            angle: 0,
            state: 'IDLE',
            wagSpeed: 3.1,
            hasStick: true,
            hasBall: true,
          };
        },
      },
    });

    h.bridge.updateRemotePeers(0.016);
    const entry = h.remotePlayers.get('peer-wag');
    assert.ok(entry);
    entry.dog = dog;

    h.bridge.updateRemotePeers(0.016);
    assert.equal(dog.wagSpeed, 3.1);
    assert.equal(dog.hasStick, true);
    assert.equal(dog.hasBall, true);

    // Legacy snapshot: only state + emoteBubble. Must not clobber wag/stick/ball.
    h.remotePeers.get('peer-wag').dogInterpolator.update = () => ({
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      angle: 0,
      state: 'IDLE',
      emoteBubble: null,
    });
    h.bridge.updateRemotePeers(0.016);
    assert.equal(dog.wagSpeed, 3.1);
    assert.equal(dog.hasStick, true);
    assert.equal(dog.hasBall, true);
  });

  it('CompanionDog.updateRemoteAnimation advances and prunes heart particles', { skip: companionDogSkip }, () => {
    const dog = new CompanionDog({ isRemote: true });
    dog.hearts = [{ x: 0, y: 0, vx: 0, vy: -10, life: 0.2, maxLife: 0.2, alpha: 1 }];

    dog.updateRemoteAnimation(0.1, 100, 200);
    const p = dog.hearts[0];
    assert.ok(p, 'heart particle should still exist after 0.1s');
    assert.ok(p.life < 0.2, 'heart lifetime should decrease');
    assert.ok(p.y < 0, 'heart should move upward (negative y velocity)');

    // Advance past expiration.
    dog.updateRemoteAnimation(0.2, 100, 200);
    assert.equal(dog.hearts.length, 0, 'expired heart should be pruned');
  });

  it('CompanionDog.updateRemoteAnimation advances bark wave', { skip: companionDogSkip }, () => {
    const dog = new CompanionDog({ isRemote: true });
    dog.isBarking = true;
    dog.barkWaveRadius = 0;
    dog.barkWaveAlpha = 1;

    dog.updateRemoteAnimation(0.05, 100, 200);
    assert.ok(dog.barkWaveRadius > 0, 'bark wave radius should grow');
    assert.ok(dog.barkWaveAlpha < 1, 'bark wave alpha should fade');
  });

  it('CompanionDog.updateRemoteAnimation expires emote bubble', { skip: companionDogSkip }, () => {
    const dog = new CompanionDog({ isRemote: true });
    dog.emoteBubble = 'heart';
    dog.emoteTimer = 0.5;

    dog.updateRemoteAnimation(0.6, 100, 200);
    assert.equal(dog.emoteTimer, 0);
    assert.equal(dog.emoteBubble, null);
  });
});
