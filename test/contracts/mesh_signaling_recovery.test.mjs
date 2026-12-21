import test from 'node:test';
import assert from 'node:assert/strict';
import { NetStatus } from '../../src/net/network.js';
import { ZeroMeshNetworkManager } from '../../src/net/zero_mesh_network.js';

function makeFakeWasm({ openDropThrows = false } = {}) {
  class FakeWebRtcEngine {
    constructor() {
      this.opened = false;
      this.closed = false;
      this.outboundTx = null;
      this.outboundBinaryTx = null;
    }
    mark_open() { this.opened = true; }
    mark_closed() { this.closed = true; }
    set_outbound_tx(fn) { this.outboundTx = fn; }
    set_outbound_binary_tx(fn) { this.outboundBinaryTx = fn; }
    inject_incoming_text() {}
    inject_incoming_binary() {}
    create_offer() { return 'OFFER'; }
    accept_offer_and_create_answer() { return 'ANSWER'; }
    apply_answer() {}
    close() { this.closed = true; }
  }

  class FakeCryptoSession {
    static compute_hmac_hex() { return 'hmac-token'; }
    x25519_public_key_bytes() { return new Uint8Array(32); }
    ed25519_public_key_bytes() { return new Uint8Array(32); }
    seal_drop_sdp() { return JSON.stringify({ sealed: true }); }
    open_drop_sdp() {
      if (openDropThrows) throw new Error('bad sdp');
      return 'ANSWER';
    }
  }

  class FakeMeshTopology {
    constructor(peerId) {
      this._peerId = peerId;
      this._onState = null;
      this._onPeerJoined = null;
      this._onPeerLeft = null;
      this.registeredPeers = [];
      this.removedPeers = [];
      this.sentDirect = [];
      this.broadcasted = [];
    }
    local_peer_id() { return this._peerId; }
    set_local_peer_id(id) { this._peerId = id; }
    set_on_state(cb) { this._onState = cb; }
    set_on_peer_joined(cb) { this._onPeerJoined = cb; }
    set_on_peer_left(cb) { this._onPeerLeft = cb; }
    register_peer(peerId, pubKey, engine) { this.registeredPeers.push({ peerId, pubKey, engine }); }
    remove_peer(peerId) { this.removedPeers.push(peerId); }
    send_direct_state(target, topic, bytes) { this.sentDirect.push({ target, topic, bytes }); }
    broadcast_state(topic, bytes) { this.broadcasted.push({ topic, bytes }); }
  }

  return {
    WasmWebRtcEngine: FakeWebRtcEngine,
    WasmCryptoSession: FakeCryptoSession,
    WasmMeshTopology: FakeMeshTopology,
  };
}

function makeFakeBridge() {
  return {
    closed: false,
    async createOfferSdp() { return 'OFFER'; },
    async acceptOfferAndCreateAnswerSdp() { return 'ANSWER'; },
    async applyAnswerSdp() {},
    close() { this.closed = true; },
  };
}

function makeInvite(overrides = {}) {
  return {
    invite_uuid: 'invite-1',
    token: 'token-1',
    sdp_offer: { sdp: 'OFFER' },
    host_public_key: Array.from(new Uint8Array(32)),
    host_signing_key: Array.from(new Uint8Array(32)),
    host_peer_id: 'walker-host',
    assigned_peer_id: 'walker-joiner',
    ...overrides,
  };
}

function makeManager(opts = {}) {
  const wasmMod = opts.wasmMod || makeFakeWasm();
  const mgr = new ZeroMeshNetworkManager({ roomId: 'the-downs' });
  mgr.wasmMod = wasmMod;
  mgr.peerId = 'walker-joiner';
  mgr.cryptoSession = new wasmMod.WasmCryptoSession();
  mgr.gameMesh = new wasmMod.WasmMeshTopology('walker-joiner');
  mgr.proximityMesh = new wasmMod.WasmMeshTopology('prox-walker-joiner');
  mgr.hostSecret = 'a'.repeat(64);
  mgr._isAborted = false;
  mgr.isHost = false;
  mgr.status = NetStatus.CONNECTING;
  mgr._joinConnectTimeoutMs = 20;
  mgr._hostInviteMaxAgeMs = 1000;
  mgr._stagingInvite = false;
  mgr._stagedInviteAt = 0;
  mgr._joinRetryTimer = null;
  mgr._joinConnectTimeoutTimer = null;
  mgr._hostWsReconnectTimer = null;
  mgr._renegotiateTimer = null;
  mgr._hostHeartbeatInterval = null;
  mgr._stalenessInterval = null;
  mgr.pendingBridge = null;
  mgr.pendingEngine = null;
  mgr.hostWs = null;
  mgr._wireMeshCallbacks(mgr.gameMesh);
  Object.assign(mgr, opts.overrides || {});
  return mgr;
}

function cleanupManager(mgr) {
  mgr._stopHostHeartbeat();
  mgr._clearReconnectTimers();
  mgr._clearJoinConnectTimer();
  mgr._stopStalenessSweep();
}

test('_joinWithInvite on HTTP 500 closes bridge, does not register peer, stays CONNECTING, schedules retry', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });

  globalThis.fetch = async () => ({ ok: false, status: 500, json: async () => ({}) });

  const mgr = makeManager();
  const bridge = makeFakeBridge();
  mgr._attachBrowserWebRtc = () => bridge;
  t.after(() => cleanupManager(mgr));

  await mgr._joinWithInvite(makeInvite(), mgr.hostSecret);

  assert.equal(bridge.closed, true);
  assert.equal(mgr.gameMesh.registeredPeers.length, 0);
  assert.equal(mgr.status, NetStatus.CONNECTING);
  assert.notEqual(mgr._joinRetryTimer, null);
});

test('_joinWithInvite on thrown fetch error does not reject, closes bridge, does not register peer, stays CONNECTING, schedules retry', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });

  globalThis.fetch = async () => { throw new Error('network down'); };

  const mgr = makeManager();
  const bridge = makeFakeBridge();
  mgr._attachBrowserWebRtc = () => bridge;
  t.after(() => cleanupManager(mgr));

  await mgr._joinWithInvite(makeInvite(), mgr.hostSecret);

  assert.equal(bridge.closed, true);
  assert.equal(mgr.gameMesh.registeredPeers.length, 0);
  assert.equal(mgr.status, NetStatus.CONNECTING);
  assert.notEqual(mgr._joinRetryTimer, null);
});

test('_joinWithInvite connect watchdog cancels cleanly on real on_peer_joined callback', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });

  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ sdp: 'answer-sdp' }) });

  const mgr = makeManager();
  const bridge = makeFakeBridge();
  mgr._attachBrowserWebRtc = () => bridge;
  t.after(() => cleanupManager(mgr));

  await mgr._joinWithInvite(makeInvite(), mgr.hostSecret);

  assert.notEqual(mgr._joinConnectTimeoutTimer, null);

  // Invoke the real on_peer_joined callback captured by _wireMeshCallbacks.
  assert.equal(typeof mgr.gameMesh._onPeerJoined, 'function');
  mgr.gameMesh._onPeerJoined('walker-host');

  assert.equal(mgr._joinConnectTimeoutTimer, null);
  assert.equal(bridge.closed, false);
});

test('_joinWithInvite connect watchdog fires on timeout when no peers joined', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });

  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ sdp: 'answer-sdp' }) });

  const mgr = makeManager();
  const bridge = makeFakeBridge();
  mgr._attachBrowserWebRtc = () => bridge;
  t.after(() => cleanupManager(mgr));

  await mgr._joinWithInvite(makeInvite(), mgr.hostSecret);

  await new Promise((resolve) => setTimeout(resolve, 60));

  assert.equal(bridge.closed, true);
  assert.ok(mgr.gameMesh.removedPeers.includes('walker-host'));
  assert.equal(mgr.status, NetStatus.CONNECTING);
  assert.notEqual(mgr._joinRetryTimer, null);
});

test('_sendHostHeartbeat calls _stageNewInvite when pendingEngine is null', async (t) => {
  const originalFetch = globalThis.fetch;
  const originalWebSocket = globalThis.WebSocket;
  t.after(() => {
    globalThis.fetch = originalFetch;
    globalThis.WebSocket = originalWebSocket;
  });

  globalThis.WebSocket = { OPEN: 1 };
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ status: 'host', room_secret: 'a'.repeat(64) }),
  });

  let staged = 0;
  const mgr = makeManager({
    overrides: {
      isHost: true,
      hostWs: { readyState: 1 },
      pendingEngine: null,
      _stageNewInvite: () => { staged += 1; },
    },
  });
  t.after(() => cleanupManager(mgr));

  await mgr._sendHostHeartbeat();

  assert.equal(staged, 1);
});

test('_sendHostHeartbeat calls _stageNewInvite when pendingEngine is non-null and _stagedInviteAt === 0', async (t) => {
  const originalFetch = globalThis.fetch;
  const originalWebSocket = globalThis.WebSocket;
  t.after(() => {
    globalThis.fetch = originalFetch;
    globalThis.WebSocket = originalWebSocket;
  });

  globalThis.WebSocket = { OPEN: 1 };
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ status: 'host', room_secret: 'a'.repeat(64) }),
  });

  let staged = 0;
  const mgr = makeManager({
    overrides: {
      isHost: true,
      hostWs: { readyState: 1 },
      pendingEngine: {},
      _stagedInviteAt: 0,
      _stageNewInvite: () => { staged += 1; },
    },
  });
  t.after(() => cleanupManager(mgr));

  await mgr._sendHostHeartbeat();

  assert.equal(staged, 1);
});

test('_sendHostHeartbeat calls _stageNewInvite when _stagedInviteAt is older than _hostInviteMaxAgeMs', async (t) => {
  const originalFetch = globalThis.fetch;
  const originalWebSocket = globalThis.WebSocket;
  t.after(() => {
    globalThis.fetch = originalFetch;
    globalThis.WebSocket = originalWebSocket;
  });

  globalThis.WebSocket = { OPEN: 1 };
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ status: 'host', room_secret: 'a'.repeat(64) }),
  });

  let staged = 0;
  const mgr = makeManager({
    overrides: {
      isHost: true,
      hostWs: { readyState: 1 },
      pendingEngine: {},
      _stagedInviteAt: Date.now() - 5000,
      _hostInviteMaxAgeMs: 1000,
      _stageNewInvite: () => { staged += 1; },
    },
  });
  t.after(() => cleanupManager(mgr));

  await mgr._sendHostHeartbeat();

  assert.equal(staged, 1);
});

test('_sendHostHeartbeat does not call _stageNewInvite when _stagingInvite is true', async (t) => {
  const originalFetch = globalThis.fetch;
  const originalWebSocket = globalThis.WebSocket;
  t.after(() => {
    globalThis.fetch = originalFetch;
    globalThis.WebSocket = originalWebSocket;
  });

  globalThis.WebSocket = { OPEN: 1 };
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ status: 'host', room_secret: 'a'.repeat(64) }),
  });

  let staged = 0;
  const mgr = makeManager({
    overrides: {
      isHost: true,
      hostWs: { readyState: 1 },
      pendingEngine: null,
      _stagingInvite: true,
      _stageNewInvite: () => { staged += 1; },
    },
  });
  t.after(() => cleanupManager(mgr));

  await mgr._sendHostHeartbeat();

  assert.equal(staged, 0);
});

test('_setupHostSocket message error recovery closes pendingBridge, nulls pendingBridge/pendingEngine, resets _stagedInviteAt, calls _stageNewInvite', async (t) => {
  const originalWebSocket = globalThis.WebSocket;
  t.after(() => { globalThis.WebSocket = originalWebSocket; });

  const OPEN = 1;
  const listeners = {};
  class FakeWebSocket {
    constructor() {
      this.readyState = OPEN;
      this.sent = [];
    }
    addEventListener(type, cb) {
      listeners[type] = cb;
    }
    send(data) { this.sent.push(data); }
    close() {}
  }
  FakeWebSocket.OPEN = OPEN;
  globalThis.WebSocket = FakeWebSocket;

  const wasmMod = makeFakeWasm({ openDropThrows: true });
  const bridge = makeFakeBridge();
  let staged = 0;
  const mgr = makeManager({
    wasmMod,
    overrides: {
      isHost: true,
      _stageNewInvite: () => { staged += 1; },
    },
  });
  t.after(() => cleanupManager(mgr));

  mgr._setupHostSocket(mgr.hostSecret);
  mgr.pendingEngine = new wasmMod.WasmWebRtcEngine();
  mgr.pendingBridge = bridge;
  mgr._stagedInviteAt = Date.now();

  assert.equal(typeof listeners.message, 'function');

  const dropPayload = {
    joiner_peer_id: 'walker-joiner',
    joiner_public_key: Array.from(new Uint8Array(32)),
    joiner_signing_key: Array.from(new Uint8Array(32)),
    sealed_sdp_answer: { sealed: true },
  };
  await listeners.message({ data: JSON.stringify(dropPayload) });

  assert.equal(bridge.closed, true);
  assert.equal(mgr.pendingBridge, null);
  assert.equal(mgr.pendingEngine, null);
  assert.equal(mgr._stagedInviteAt, 0);
  assert.equal(staged, 1);
});

test('_joinWithInvite real _attachBrowserWebRtc onPreOpenFailure tears down and retries', async (t) => {
  const originalFetch = globalThis.fetch;
  const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
  const originalWindow = globalThis.window;
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (hadWindow) {
      globalThis.window = originalWindow;
    } else {
      delete globalThis.window;
    }
  });

  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ sdp: 'answer-sdp' }) });

  let capturedPc = null;
  class FakeRTCPeerConnection {
    constructor() {
      this.iceConnectionState = 'new';
      this.iceGatheringState = 'complete';
      this.localDescription = { sdp: 'ANSWER' };
      this.ondatachannel = null;
      this.oniceconnectionstatechange = null;
      this.closed = false;
      capturedPc = this;
    }
    async createAnswer() { return { type: 'answer', sdp: 'ANSWER' }; }
    async setRemoteDescription() {}
    async setLocalDescription() {}
    close() { this.closed = true; }
  }
  globalThis.window = { RTCPeerConnection: FakeRTCPeerConnection };

  const mgr = makeManager();
  t.after(() => cleanupManager(mgr));

  await mgr._joinWithInvite(makeInvite(), mgr.hostSecret);

  assert.ok(capturedPc, 'expected FakeRTCPeerConnection to be constructed');
  assert.equal(typeof capturedPc.oniceconnectionstatechange, 'function');

  // Simulate ICE failure before any peer joins.
  capturedPc.iceConnectionState = 'failed';
  capturedPc.oniceconnectionstatechange();

  assert.equal(capturedPc.closed, true);
  assert.ok(mgr.gameMesh.removedPeers.includes('walker-host'));
  assert.equal(mgr.activeBridges.has('walker-host'), false);
  assert.equal(mgr.status, NetStatus.CONNECTING);
  assert.notEqual(mgr._joinRetryTimer, null);
});

test('_setupHostSocket message error does not clobber in-flight _stageNewInvite', async (t) => {
  const originalWebSocket = globalThis.WebSocket;
  t.after(() => { globalThis.WebSocket = originalWebSocket; });

  const OPEN = 1;
  const listeners = {};
  class FakeWebSocket {
    constructor() {
      this.readyState = OPEN;
      this.sent = [];
    }
    addEventListener(type, cb) {
      listeners[type] = cb;
    }
    send(data) { this.sent.push(data); }
    close() {}
  }
  FakeWebSocket.OPEN = OPEN;
  globalThis.WebSocket = FakeWebSocket;

  const wasmMod = makeFakeWasm({ openDropThrows: true });
  const bridge = makeFakeBridge();
  let staged = 0;
  const mgr = makeManager({
    wasmMod,
    overrides: {
      isHost: true,
      _stagingInvite: true,
      _stageNewInvite: () => { staged += 1; },
    },
  });
  t.after(() => cleanupManager(mgr));

  mgr._setupHostSocket(mgr.hostSecret);
  mgr.pendingEngine = new wasmMod.WasmWebRtcEngine();
  mgr.pendingBridge = bridge;
  mgr._stagedInviteAt = Date.now();

  assert.equal(typeof listeners.message, 'function');

  const dropPayload = {
    joiner_peer_id: 'walker-joiner',
    joiner_public_key: Array.from(new Uint8Array(32)),
    joiner_signing_key: Array.from(new Uint8Array(32)),
    sealed_sdp_answer: { sealed: true },
  };
  await listeners.message({ data: JSON.stringify(dropPayload) });

  assert.equal(bridge.closed, false);
  assert.equal(mgr.pendingBridge, bridge);
  assert.notEqual(mgr.pendingEngine, null);
  assert.equal(staged, 0);
});
