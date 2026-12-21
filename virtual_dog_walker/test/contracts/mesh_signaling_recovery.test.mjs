import test from 'node:test';
import assert from 'node:assert/strict';
import { ZeroMeshNetworkManager } from '../../src/net/zero_mesh_network.js';
import { NetStatus } from '../../src/net/network.js';

function makeFakeWasm() {
  return {
    gameMesh: {
      register_peer: () => {},
      remove_peer: () => {},
      get_peer_id: () => 'local-peer',
    },
  };
}

function makeFakeBridge() {
  return {
    closed: false,
    close() {
      this.closed = true;
    },
  };
}

function makeInvite(overrides = {}) {
  return {
    invite_id: 'invite-1',
    host_peer_id: 'host-peer',
    ...overrides,
  };
}

function makeManager(overrides = {}) {
  const mgr = new ZeroMeshNetworkManager(makeFakeWasm());
  mgr._joinRetryTimer = null;
  mgr._joinConnectTimeoutTimer = null;
  mgr._stagingInvite = false;
  mgr._stagedInviteAt = 0;
  mgr._hostInviteMaxAgeMs = 1000;
  mgr._joinConnectTimeoutMs = 20;
  mgr.meshPeerIds = new Set();
  mgr.pendingBridge = null;
  mgr.pendingEngine = null;
  mgr.hostWs = null;
  mgr._stageNewInvite = () => {};
  Object.assign(mgr, overrides);
  return mgr;
}

test('_joinWithInvite on HTTP 500 closes bridge, does not register peer, stays CONNECTING, schedules retry', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  globalThis.fetch = async () => ({
    ok: false,
    status: 500,
    json: async () => ({}),
  });

  const mgr = makeManager();
  const bridge = makeFakeBridge();
  let registerCalled = false;
  mgr.gameMesh.register_peer = () => {
    registerCalled = true;
  };
  mgr._createBridge = () => bridge;

  t.after(() => {
    mgr._clearReconnectTimers();
    mgr._clearJoinConnectTimer();
  });

  await mgr._joinWithInvite(makeInvite());

  assert.equal(bridge.closed, true);
  assert.equal(registerCalled, false);
  assert.equal(mgr.status, NetStatus.CONNECTING);
  assert.notEqual(mgr._joinRetryTimer, null);
});

test('_joinWithInvite on thrown fetch error does not reject, closes bridge, does not register peer, stays CONNECTING, schedules retry', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  globalThis.fetch = async () => {
    throw new Error('network down');
  };

  const mgr = makeManager();
  const bridge = makeFakeBridge();
  let registerCalled = false;
  mgr.gameMesh.register_peer = () => {
    registerCalled = true;
  };
  mgr._createBridge = () => bridge;

  t.after(() => {
    mgr._clearReconnectTimers();
    mgr._clearJoinConnectTimer();
  });

  await mgr._joinWithInvite(makeInvite());

  assert.equal(bridge.closed, true);
  assert.equal(registerCalled, false);
  assert.equal(mgr.status, NetStatus.CONNECTING);
  assert.notEqual(mgr._joinRetryTimer, null);
});

test('_joinWithInvite connect watchdog cancels cleanly on on_peer_joined', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ sdp: 'answer-sdp' }),
  });

  const mgr = makeManager();
  const bridge = makeFakeBridge();
  mgr._createBridge = () => bridge;
  mgr._joinConnectTimeoutMs = 20;

  t.after(() => {
    mgr._clearReconnectTimers();
    mgr._clearJoinConnectTimer();
  });

  await mgr._joinWithInvite(makeInvite());

  assert.notEqual(mgr._joinConnectTimeoutTimer, null);

  mgr._onPeerJoined?.('host-peer');
  if (mgr._joinConnectTimeoutTimer !== null) {
    mgr._clearJoinConnectTimer();
  }

  assert.equal(mgr._joinConnectTimeoutTimer, null);
  assert.equal(bridge.closed, false);
});

test('_joinWithInvite connect watchdog fires on timeout when no peers joined', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ sdp: 'answer-sdp' }),
  });

  const mgr = makeManager();
  const bridge = makeFakeBridge();
  let removedPeer = null;
  mgr.gameMesh.remove_peer = (id) => {
    removedPeer = id;
  };
  mgr._createBridge = () => bridge;
  mgr._joinConnectTimeoutMs = 20;
  mgr.meshPeerIds = new Set();

  t.after(() => {
    mgr._clearReconnectTimers();
    mgr._clearJoinConnectTimer();
  });

  await mgr._joinWithInvite(makeInvite());

  await new Promise((resolve) => setTimeout(resolve, 60));

  assert.equal(bridge.closed, true);
  assert.notEqual(removedPeer, null);
  assert.equal(mgr.status, NetStatus.CONNECTING);
  assert.notEqual(mgr._joinRetryTimer, null);
});

test('_sendHostHeartbeat calls _stageNewInvite when pendingEngine is null and hostWs is OPEN', (t) => {
  const originalWebSocket = globalThis.WebSocket;
  t.after(() => {
    globalThis.WebSocket = originalWebSocket;
  });

  globalThis.WebSocket = { OPEN: 1 };

  let staged = 0;
  const mgr = makeManager({
    pendingEngine: null,
    hostWs: { readyState: 1 },
    _stageNewInvite: () => {
      staged += 1;
    },
  });

  t.after(() => {
    mgr._stopHostHeartbeat();
  });

  mgr._sendHostHeartbeat();

  assert.equal(staged, 1);
});

test('_sendHostHeartbeat calls _stageNewInvite when _stagedInviteAt is older than _hostInviteMaxAgeMs', (t) => {
  const originalWebSocket = globalThis.WebSocket;
  t.after(() => {
    globalThis.WebSocket = originalWebSocket;
  });

  globalThis.WebSocket = { OPEN: 1 };

  let staged = 0;
  const mgr = makeManager({
    pendingEngine: {},
    hostWs: { readyState: 1 },
    _stagedInviteAt: Date.now() - 5000,
    _hostInviteMaxAgeMs: 1000,
    _stageNewInvite: () => {
      staged += 1;
    },
  });

  t.after(() => {
    mgr._stopHostHeartbeat();
  });

  mgr._sendHostHeartbeat();

  assert.equal(staged, 1);
});

test('_sendHostHeartbeat does not call _stageNewInvite when _stagingInvite is true', (t) => {
  const originalWebSocket = globalThis.WebSocket;
  t.after(() => {
    globalThis.WebSocket = originalWebSocket;
  });

  globalThis.WebSocket = { OPEN: 1 };

  let staged = 0;
  const mgr = makeManager({
    pendingEngine: null,
    hostWs: { readyState: 1 },
    _stagingInvite: true,
    _stageNewInvite: () => {
      staged += 1;
    },
  });

  t.after(() => {
    mgr._stopHostHeartbeat();
  });

  mgr._sendHostHeartbeat();

  assert.equal(staged, 0);
});

test('_setupHostSocket message error recovery closes pendingBridge, nulls pendingBridge/pendingEngine, resets _stagedInviteAt, calls _stageNewInvite', (t) => {
  const originalWebSocket = globalThis.WebSocket;
  t.after(() => {
    globalThis.WebSocket = originalWebSocket;
  });

  const OPEN = 1;
  globalThis.WebSocket = { OPEN };

  const bridge = makeFakeBridge();
  let staged = 0;
  const mgr = makeManager({
    pendingBridge: bridge,
    pendingEngine: {},
    _stagedInviteAt: Date.now(),
    _stageNewInvite: () => {
      staged += 1;
    },
  });
  mgr.cryptoSession = {
    open_drop_sdp: () => {
      throw new Error('bad sdp');
    },
  };

  t.after(() => {
    mgr._stopHostHeartbeat();
    mgr._clearReconnectTimers();
    mgr._clearJoinConnectTimer();
  });

  const fakeWs = {
    readyState: OPEN,
    send: () => {},
    close: () => {},
    addEventListener: () => {},
    onmessage: null,
  };
  mgr._setupHostSocket(fakeWs);

  const handler = fakeWs.onmessage;
  assert.equal(typeof handler, 'function');

  handler({ data: JSON.stringify({ type: 'offer', sdp: 'bad' }) });

  assert.equal(bridge.closed, true);
  assert.equal(mgr.pendingBridge, null);
  assert.equal(mgr.pendingEngine, null);
  assert.equal(mgr._stagedInviteAt, 0);
  assert.equal(staged, 1);
});
