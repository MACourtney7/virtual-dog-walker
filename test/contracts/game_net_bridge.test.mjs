// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GameNetBridge } from '../../src/net/game_net_bridge.js';
import { Protocol, PacketType } from '../../src/net/protocol.js';
import '../../src/net/network.js';
import { NetStatus } from '../../src/net/network.js';
import { ZeroMeshNetworkManager } from '../../src/net/zero_mesh_network.js';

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

  it('onBallSync applies updates on host peers, clears carrier on remote carry, and honors explicit inOwnerPossession', () => {
    const net = {
      peerId: 'host-1',
      isHost: true,
      setLocalMeta: () => {},
      onBallSync: null,
    };
    const ball = {
      x: 0, y: 0, z: 0,
      vx: 0, vy: 0, vz: 0,
      isThrown: false,
      isCarried: false,
      inOwnerPossession: true,
      carrier: { x: 0, y: 0, angle: 0 },
    };
    const bridge = new GameNetBridge({ net, owner: { x: 0, y: 0 }, dog: { x: 0, y: 0 }, ball });
    bridge.init();

    assert.equal(typeof net.onBallSync, 'function');

    // Remote pickup: isCarried true, inOwnerPossession false -> carrier cleared so ball despawns.
    net.onBallSync({
      x: 50, y: 60, z: 8,
      vx: 0, vy: 0, vz: 0,
      isThrown: false, isCarried: true, inOwnerPossession: false,
    });
    assert.equal(ball.isCarried, true);
    assert.equal(ball.inOwnerPossession, false);
    assert.equal(ball.carrier, null);

    // Explicit inOwnerPossession true -> ball returns to owner possession.
    net.onBallSync({
      x: 10, y: 20, z: 0,
      vx: 0, vy: 0, vz: 0,
      isThrown: false, isCarried: false, inOwnerPossession: true,
    });
    assert.equal(ball.inOwnerPossession, true);
    assert.equal(ball.isCarried, false);
    assert.equal(ball.carrier, null);
  });

  it('TennisBall.draw skips drawing when carried without a carrier or in owner possession', async () => {
    const { TennisBall } = await import('../../src/entities/toy.js');
    let drawCalls = 0;
    const ctx = {
      save() { drawCalls++; },
      restore() {},
      beginPath() {},
      ellipse() {},
      arc() {},
      fill() {},
      stroke() {},
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
    };

    const ball = new TennisBall(100, 100);
    ball.inOwnerPossession = true;
    ball.draw(ctx);
    assert.equal(drawCalls, 0, 'should not draw when in owner possession');

    ball.inOwnerPossession = false;
    ball.isCarried = true;
    ball.carrier = null;
    ball.draw(ctx);
    assert.equal(drawCalls, 0, 'should not draw when carried without a carrier');

    ball.isCarried = true;
    ball.carrier = { x: 100, y: 100, angle: 0 };
    ball.draw(ctx);
    assert.equal(drawCalls, 1, 'should draw when carried by a local carrier');
  });

  it('Protocol.createBallSync includes inOwnerPossession', () => {
    const pkt = Protocol.createBallSync({
      x: 1, y: 2, z: 3,
      vx: 4, vy: 5, vz: 6,
      isThrown: false,
      isCarried: false,
      inOwnerPossession: true,
    });
    assert.equal(pkt.inOwnerPossession, true);

    const pkt2 = Protocol.createBallSync({
      x: 1, y: 2, z: 3,
      vx: 4, vy: 5, vz: 6,
      isThrown: true,
      isCarried: false,
    });
    assert.equal(pkt2.inOwnerPossession, false);
  });

  it('onBallSync ignores stale in-flight packets while the local dog carries the ball', () => {
    const net = {
      peerId: 'host-1',
      isHost: true,
      setLocalMeta: () => {},
      onBallSync: null,
    };
    const localDog = { x: 200, y: 300, angle: 0 };
    const ball = {
      x: 200, y: 300, z: 0,
      vx: 0, vy: 0, vz: 0,
      isThrown: false,
      isCarried: true,
      inOwnerPossession: false,
      carrier: localDog,
    };
    const bridge = new GameNetBridge({ net, owner: { x: 0, y: 0 }, dog: localDog, ball });
    bridge.init();

    // Stale in-flight packet from a remote peer must not clobber the local carry.
    net.onBallSync({
      x: 50, y: 60, z: 8,
      vx: 100, vy: 0, vz: 0,
      isThrown: true, isCarried: false, inOwnerPossession: false,
    });
    assert.equal(ball.isCarried, true);
    assert.equal(ball.isThrown, false);
    assert.equal(ball.carrier, localDog);
    assert.equal(ball.x, 200);
    assert.equal(ball.y, 300);

    // A return-to-owner packet is still accepted and clears the carrier.
    net.onBallSync({
      x: 10, y: 20, z: 0,
      vx: 0, vy: 0, vz: 0,
      isThrown: false, isCarried: false, inOwnerPossession: true,
    });
    assert.equal(ball.inOwnerPossession, true);
    assert.equal(ball.isCarried, false);
    assert.equal(ball.carrier, null);
  });

  it('onBallSync updates ball position/velocity/flags for non-host peers', () => {
    const net = {
      peerId: 'joiner-1',
      isHost: false,
      setLocalMeta: () => {},
      onBallSync: null,
    };
    const ball = {
      x: 0, y: 0, z: 0,
      vx: 0, vy: 0, vz: 0,
      isThrown: false,
      isCarried: false,
      inOwnerPossession: true,
    };
    const bridge = new GameNetBridge({ net, owner: { x: 0, y: 0 }, dog: { x: 0, y: 0 }, ball });
    bridge.init();

    assert.equal(typeof net.onBallSync, 'function');
    net.onBallSync({
      x: 120, y: 240, z: 15,
      vx: 30, vy: -10, vz: 5,
      isThrown: true, isCarried: false,
    });

    assert.equal(ball.x, 120);
    assert.equal(ball.y, 240);
    assert.equal(ball.z, 15);
    assert.equal(ball.vx, 30);
    assert.equal(ball.vy, -10);
    assert.equal(ball.vz, 5);
    assert.equal(ball.isThrown, true);
    assert.equal(ball.isCarried, false);
    assert.equal(ball.inOwnerPossession, false);
  });

  it('HELLO and WELCOME preserve accessory on remote peer metadata', () => {
    const net = new ZeroMeshNetworkManager();
    try {
      net.peerId = 'host-1';
      net.sendTo = () => {};

      net.handlePacket('peer-a', {
        type: PacketType.HELLO,
        name: 'Alice',
        accessory: 'SUNGLASSES',
      });
      assert.equal(net.remotePeers.get('peer-a')?.meta.accessory, 'SUNGLASSES');

      net.handlePacket('peer-host', {
        type: PacketType.WELCOME,
        hostMeta: { name: 'Host', accessory: 'BERET' },
        peers: [{ id: 'peer-b', name: 'Bob', accessory: 'SCARF' }],
      });
      assert.equal(net.remotePeers.get('peer-host')?.meta.accessory, 'BERET');
      assert.equal(net.remotePeers.get('peer-b')?.meta.accessory, 'SCARF');
    } finally {
      net.stop();
    }
  });

  it('Protocol.createSyncState() includes owner.gait when present and GameNetBridge.updateRemotePeers() applies it', () => {
    const pkt = Protocol.createSyncState(
      'peer-1',
      { x: 10, y: 20, vx: 1, vy: 2, angle: 0.5, isMoving: true, isLeashed: false, gait: 'JOG' },
      { x: 12, y: 22, vx: 0, vy: 0, angle: 0, state: 'IDLE' }
    );
    assert.equal(pkt.owner.gait, 'JOG');

    const bridge = new GameNetBridge({ net: { peerId: 'local', setLocalMeta: () => {} }, owner: { x: 0, y: 0 }, dog: { x: 0, y: 0 } });
    bridge.remotePlayers = new Map();
    bridge.remotePlayers.set('peer-1', {
      owner: { x: 0, y: 0, vx: 0, vy: 0, angle: 0, isMoving: false, gait: 'WALK', updateRemoteAnimation: () => {} },
      dog: { x: 0, y: 0, vx: 0, vy: 0, angle: 0, state: 'IDLE', updateRemoteAnimation: () => {} },
    });
    bridge.net = {
      peerId: 'local',
      remotePeers: new Map([
        ['peer-1', {
          ownerInterpolator: { update: () => ({ x: 10, y: 20, vx: 1, vy: 2, angle: 0.5, isMoving: true, gait: 'JOG' }) },
          dogInterpolator: { update: () => ({ x: 12, y: 22, vx: 0, vy: 0, angle: 0, state: 'IDLE', emoteBubble: null }) },
        }],
      ]),
    };

    bridge.updateRemotePeers(0.016);
    assert.equal(bridge.remotePlayers.get('peer-1').owner.gait, 'JOG');
  });

  it('handlePacket(profile_update) invokes onProfileUpdate and hides the remote dog', () => {
    const net = new ZeroMeshNetworkManager();
    try {
      const bridge = new GameNetBridge({ net, owner: { x: 0, y: 0 }, dog: { x: 0, y: 0 } });
      bridge.remotePlayers = new Map();
      const remoteEntry = {
        owner: { x: 0, y: 0 },
        dog: { hidden: false, isHidden: false, name: 'Ziggy' },
      };
      bridge.remotePlayers.set('peer-1', remoteEntry);

      let calledWith = null;
      net.onProfileUpdate = (senderId, packet) => {
        calledWith = { senderId, packet };
        const entry = bridge.remotePlayers.get(senderId);
        if (entry) {
          bridge.applyRemoteDogPresence(entry, {
            dogName: packet.dogName,
            hasDog: packet.hasDog,
          });
        }
      };

      net.handlePacket('peer-1', { type: 'profile_update', dogName: '', hasDog: false });

      assert.ok(calledWith);
      assert.equal(calledWith.senderId, 'peer-1');
      assert.equal(net.remotePeers.get('peer-1')?.meta.hasDog, false);
      assert.equal(remoteEntry.dog.name, '');
    } finally {
      net.stop();
    }
  });

  it('switchRoom restarts sync loop and continues broadcasting SYNC_STATE packets', async () => {
    const net = new ZeroMeshNetworkManager();
    try {
      net.peerId = 'host-1';
      net.status = NetStatus.HOSTING;

      const broadcasted = [];
      net.broadcast = (packet) => {
        broadcasted.push(packet);
      };

      const getStateFn = () => ({
        owner: { x: 10, y: 20, vx: 0, vy: 0, angle: 0, isMoving: false, isLeashed: false },
        dog: { x: 12, y: 22, vx: 0, vy: 0, angle: 0, state: 'IDLE' },
      });

      net.startSyncLoop(getStateFn);
      assert.ok(net.syncInterval !== null);

      net.connect = async (roomId) => {
        net.roomId = roomId;
        net.status = NetStatus.HOSTING;
      };

      await net.switchRoom('the-woodland');
      assert.ok(net.syncInterval !== null, 'syncInterval should be restarted after switchRoom');

      await new Promise((resolve) => setTimeout(resolve, 90));
      assert.ok(
        broadcasted.some((p) => p && p.type === PacketType.SYNC_STATE),
        'SYNC_STATE packets should continue to be broadcast after switchRoom'
      );
    } finally {
      net.stop();
    }
  });

  it('Protocol builders and validators support POOP_DROPPED, POOP_CLEANED, STICK_PICKUP, and STICK_DROP', () => {
    const poopDrop = Protocol.createPoopDropped('peer-1', 'poop-1', 100.24, 200.76);
    assert.equal(poopDrop.type, PacketType.POOP_DROPPED);
    assert.equal(Protocol.validatePoopDropped(poopDrop), true);
    assert.equal(Protocol.validatePoopDropped({ type: PacketType.POOP_DROPPED, id: '' }), false);

    const poopClean = Protocol.createPoopCleaned('peer-1', 'poop-1');
    assert.equal(poopClean.type, PacketType.POOP_CLEANED);
    assert.equal(Protocol.validatePoopCleaned(poopClean), true);
    assert.equal(Protocol.validatePoopCleaned({ type: PacketType.POOP_CLEANED }), false);

    const stickUp = Protocol.createStickPickup('peer-1', 'stick-1');
    assert.equal(stickUp.type, PacketType.STICK_PICKUP);
    assert.equal(Protocol.validateStickPickup(stickUp), true);
    assert.equal(Protocol.validateStickPickup({ type: PacketType.STICK_PICKUP, id: '' }), false);

    const stickDown = Protocol.createStickDrop('peer-1', 'stick-1', 300, 400);
    assert.equal(stickDown.type, PacketType.STICK_DROP);
    assert.equal(Protocol.validateStickDrop(stickDown), true);
    assert.equal(Protocol.validateStickDrop({ type: PacketType.STICK_DROP, id: 'stick-1' }), false);
  });

  it('ZeroMeshNetworkManager routes POOP_* and STICK_* packets to GameNetBridge field state', () => {
    const net = new ZeroMeshNetworkManager();
    try {
      const stick = { id: 'stick-1', x: 50, y: 60, isCarried: false, carrier: null };
      const field = {
        poopPiles: [],
        sticks: [stick],
        addPoopPile(pile) { this.poopPiles.push(pile); },
        removePoopPile(id) { this.poopPiles = this.poopPiles.filter((p) => p.id !== id); },
      };
      const bridge = new GameNetBridge({ net, owner: { x: 0, y: 0 }, dog: { x: 0, y: 0 }, field });
      bridge.remotePlayers = new Map([
        ['peer-1', { owner: { x: 0, y: 0 }, dog: { x: 10, y: 10 } }],
      ]);
      bridge.init();

      net.handlePacket('peer-1', Protocol.createPoopDropped('peer-1', 'poop-99', 150, 250));
      assert.equal(field.poopPiles.length, 1);
      assert.equal(field.poopPiles[0].id, 'poop-99');

      net.handlePacket('peer-1', Protocol.createPoopCleaned('peer-1', 'poop-99'));
      assert.equal(field.poopPiles.length, 0);

      net.handlePacket('peer-1', Protocol.createStickPickup('peer-1', 'stick-1'));
      assert.equal(stick.isCarried, true);
      assert.ok(stick.carrier !== null);

      net.handlePacket('peer-1', Protocol.createStickDrop('peer-1', 'stick-1', 333, 444));
      assert.equal(stick.isCarried, false);
      assert.equal(stick.carrier, null);
      assert.equal(stick.x, 333);
      assert.equal(stick.y, 444);
    } finally {
      net.stop();
    }
  });
});
