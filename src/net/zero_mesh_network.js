// src/net/zero_mesh_network.js
// P2P State Replication, Random-Peer Matchmaking & Dual-Mesh Proximity Chat
// Built on zero_protocol and zero_mesh WebAssembly primitives.
// @ts-check

import { PacketType, Protocol } from './protocol.js';
import { EntityInterpolator, NetStatus } from './network.js';
import { MeshNpcCoordinator, TARGET_NPC_COUNT, MANIFEST } from './mesh_npc_coordinator.js';
import { getNpcPathsForZone } from '../world/npc_paths.js';
export {
  FALLBACK_MANIFEST,
  computePathLength,
  MANIFEST,
  WALKER_SPEED,
  JOGGER_SPEED,
  TARGET_NPC_COUNT,
} from './mesh_npc_coordinator.js';

/**
 * @typedef {import('../types/network').PeerId} PeerId
 * @typedef {import('../wasm/zero_mesh').WasmCryptoSession} WasmCryptoSession
 * @typedef {import('../wasm/zero_mesh').WasmMeshTopology} WasmMeshTopology
 * @typedef {import('../wasm/zero_mesh').WasmWebRtcEngine} WasmWebRtcEngine
 */

/**
 * @typedef {Window & {
 *   WORKER_HTTP_ORIGIN?: string;
 *   __ZERO_MESH_DEBUG?: boolean;
 *   __zeroMeshDebug?: Record<string, unknown>;
 * }} ZeroMeshWindow
 */

/**
 * @typedef {Object} LocalMeta
 * @property {string} name
 * @property {string} jacketColor
 * @property {string} coatName
 * @property {string} dogName
 * @property {boolean} [hasDog]
 * @property {string} [hairStyle]
 * @property {string} [hairColor]
 * @property {string} [pantsColor]
 * @property {string} [accessory]
 * @property {string} [skinTone]
 * @property {string} [collarColor]
 * @property {import('./protocol.js').Personality} [personality]
 */

/**
 * @typedef {Object} RemotePeerMeta
 * @property {string} name
 * @property {string} jacketColor
 * @property {string} coatName
 * @property {string} dogName
 * @property {boolean} hasDog
 * @property {string} [hairStyle]
 * @property {string} [hairColor]
 * @property {string} [pantsColor]
 * @property {string} accessory
 * @property {string} [skinTone]
 * @property {string} [collarColor]
 * @property {string} [dogCoat]
 * @property {string} [dogCoatName]
 * @property {import('./protocol.js').Personality | null} personality
 */

/**
 * @typedef {Record<string, unknown> & {
 *   type?: string, peerId?: string, senderId?: string, name?: string,
 *   jacketColor?: string, coatName?: string, dogCoatName?: string, dogName?: string,
 *   hasDog?: boolean, hairStyle?: string, hairColor?: string, pantsColor?: string,
 *   skinTone?: string, collarColor?: string,
 *   personality?: import('./protocol.js').Personality | null,
 *   extraMeta?: Record<string, unknown>, hostMeta?: Record<string, unknown>,
 *   hostId?: string, peers?: Array<Record<string, unknown>>,
 *   owner?: import('./network.js').InterpolatorSnapshot, dog?: import('./network.js').InterpolatorSnapshot,
 *   peerName?: string, text?: string, x?: number, y?: number,
 *   clusterPeers?: Array<string>, messageUuid?: string,
 *   npcs?: Array<Record<string, unknown>>, serverTime?: number,
 *   npc?: Record<string, unknown>, id?: string,
 *   dogId?: string, emote?: string, timestamp?: number,
 *   ownerX?: number, ownerY?: number, ownerVx?: number, ownerVy?: number,
 *   ownerAngle?: number, isMoving?: boolean, isLeashed?: boolean,
 *   dogX?: number, dogY?: number, dogVx?: number, dogVy?: number,
 *   dogAngle?: number, dogState?: string
 * } & Record<string, unknown>} WirePacket
 */

/**
 * @typedef {Object} RemotePeerData
 * @property {EntityInterpolator} ownerInterpolator
 * @property {EntityInterpolator} dogInterpolator
 * @property {RemotePeerMeta} meta
 * @property {number} [lastSeen]
 */

/**
 * @typedef {Object} NpcPathEntry
 * @property {string} id
 * @property {string} type
 * @property {number} lengthPx
 */

/**
 * @typedef {Object} ActiveNpc
 * @property {string} id
 * @property {string} pathId
 * @property {string} type
 * @property {string} npcType
 * @property {number} speed
 * @property {number} duration
 * @property {number} spawnTime
 * @property {number} seed
 */

/**
 * @typedef {Object} WebRtcBridge
 * @property {RTCPeerConnection} [pc]
 * @property {RTCDataChannel | null} [dc]
 * @property {() => Promise<string>} createOfferSdp
 * @property {(offerSdp: string) => Promise<string>} acceptOfferAndCreateAnswerSdp
 * @property {(answerSdp: string) => Promise<void>} applyAnswerSdp
 * @property {() => void} close
 */

/**
 * @typedef {Object} PendingProximityEngine
 * @property {WasmWebRtcEngine} engine
 * @property {WebRtcBridge} bridge
 */

/**
 * @typedef {Object} ProximityChatPayload
 * @property {PeerId} senderId
 * @property {string} name
 * @property {string} text
 * @property {string} [messageUuid]
 * @property {number} [x]
 * @property {number} [y]
 * @property {Array<PeerId>} [clusterPeers]
 */

/**
 * @typedef {Object} SimulationHub
 * @property {(roomId: string) => Array<PeerId>} getPeers
 * @property {(roomId: string, peerId: PeerId, manager: ZeroMeshNetworkManager) => void} register
 * @property {(roomId: string, senderId: PeerId, packet: Record<string, unknown>) => void} broadcast
 * @property {(roomId: string, targetPeerId: PeerId, senderId: PeerId, packet: Record<string, unknown>) => void} sendTo
 * @property {(roomId: string, senderId: PeerId, name: string, text: string, peers: Array<PeerId>) => void} broadcastProximityChat
 */

/**
 * @typedef {Object} ZeroMeshOptions
 * @property {string} [roomId]
 * @property {SimulationHub} [simulationHub]
 * @property {boolean} [debug]
 */

/**
 * @callback PeerJoinCallback
 * @param {PeerId} peerId
 * @param {RemotePeerMeta} meta
 * @returns {void}
 */

/**
 * @callback PeerLeaveCallback
 * @param {PeerId} peerId
 * @returns {void}
 */

/**
 * @callback BallThrownCallback
 * @param {Record<string, unknown>} packet
 * @returns {void}
 */

/**
 * @callback BallSyncCallback
 * @param {Record<string, unknown>} packet
 * @returns {void}
 */

/**
 * @callback BarkCallback
 * @param {PeerId} senderId
 * @returns {void}
 */

/**
 * @callback PetCallback
 * @param {PeerId} senderId
 * @returns {void}
 */

/**
 * @callback WhistleCallback
 * @param {PeerId} senderId
 * @returns {void}
 */

/**
 * @callback ChatMessageCallback
 * @param {PeerId} senderId
 * @param {string} text
 * @returns {void}
 */

/**
 * @callback EmoteCallback
 * @param {PeerId} senderId
 * @param {string} emote
 * @returns {void}
 */

/**
 * @callback StatusChangeCallback
 * @param {string} status
 * @returns {void}
 */

/**
 * @callback NpcSpawnCallback
 * @param {Record<string, unknown>} npc
 * @returns {void}
 */

/**
 * @callback NpcDespawnCallback
 * @param {string} id
 * @returns {void}
 */

/**
 * @callback NpcSnapshotCallback
 * @param {Array<Record<string, unknown>>} npcs
 * @param {number} serverTime
 * @returns {void}
 */

/**
 * @callback ProximityChatCallback
 * @param {ProximityChatPayload} payload
 * @returns {void}
 */

/**
 * @callback ProximityBurnMessageCallback
 * @param {string} messageUuid
 * @returns {void}
 */

/**
 * @callback ProximityBurnSessionCallback
 * @returns {void}
 */

/**
 * @callback GetLocalStateFn
 * @returns {{ owner: import('./protocol.js').OwnerSnapshot, dog: import('./protocol.js').DogSnapshot }|null}
 */

/**
 * @typedef {Object} NegotiationResult
 * @property {'host'|'joiner'|'waiting'|'empty'} role
 * @property {PeerId} assignedPeerId
 * @property {string|null} roomSecret
 * @property {Record<string, unknown>|null} invite
 */

/**
 * @typedef {Object} InvitePayload
 * @property {string} [invite_uuid]
 * @property {string} [token]
 * @property {string} [hmac_token]
 * @property {string|{sdp: string}} [sdp_offer]
 * @property {Array<number>} [host_public_key]
 * @property {Array<number>} [host_signing_key]
 * @property {PeerId} [host_peer_id]
 * @property {PeerId} [assigned_peer_id]
 * @property {boolean} [__takeover]
 * @property {string|null} [roomSecret]
 */

/**
 * @typedef {Object} TakeoverInvite
 * @property {true} __takeover
 * @property {string|null} roomSecret
 */

/** @type {Promise<typeof import('../wasm/zero_mesh') | null>|null} */
let wasmModulePromise = null;

/**
 * @returns {Promise<typeof import('../wasm/zero_mesh') | null>}
 */
async function loadWasmModule() {
  if (wasmModulePromise) return wasmModulePromise;
  wasmModulePromise = (async () => {
    try {
      if (typeof window !== 'undefined' && typeof window.RTCPeerConnection !== 'undefined') {
        const mod = await import('../wasm/zero_mesh.js');
        if (typeof mod.default === 'function') {
          await mod.default();
        }
        return mod;
      }
    } catch (e) {
      console.warn('[ZeroMesh] Live Wasm/WebRTC module unavailable; using simulation mode.', e);
    }
    return null;
  })();
  return wasmModulePromise;
}

export class ZeroMeshNetworkManager {
  /**
   * @param {ZeroMeshOptions} [options]
   */
  constructor(options = {}) {
    /** @type {string} */
    this.status = NetStatus.OFFLINE;
    /** @type {PeerId} */
    this.peerId = '';
    /** @type {string} */
    this.roomId = options.roomId || 'the-downs';
    this.isHost = false;
    this.isZeroMesh = true;

    /** @type {LocalMeta} */
    this.localMeta = {
      name: 'Park Walker',
      jacketColor: '#1e3a8a',
      coatName: 'Chocolate & Tan (Ziggy)',
      dogName: 'Ziggy',
      hairStyle: 'short',
      hairColor: '#4a3728',
      pantsColor: '#1e293b',
      skinTone: '#f3cbb1',
      collarColor: '#dc2626'
    };

    this.workerOrigin = (typeof window !== 'undefined' && /** @type {ZeroMeshWindow} */ (window).WORKER_HTTP_ORIGIN)
      ? /** @type {ZeroMeshWindow} */ (window).WORKER_HTTP_ORIGIN
      : 'https://network.zero-network.workers.dev';

    // Remote entity interpolators (peerId -> { ownerInterpolator, dogInterpolator, meta })
    /** @type {Map<PeerId, RemotePeerData>} */
    this.remotePeers = new Map();
    /** @type {Set<PeerId>} */
    this.meshPeerIds = new Set();
    /** @type {RTCIceServer[]|null} */
    this.iceServers = null;
    this.iceCachedAt = 0;
    /** @type {number | null} */
    this.iceGatheringTimeoutMs = null;

    // Topology and Crypto handles
    /** @type {typeof import('../wasm/zero_mesh') | null} */
    this.wasmMod = null;
    /** @type {WasmCryptoSession|null} */
    this.cryptoSession = null;
    /** @type {WasmMeshTopology|null} */
    this.gameMesh = null;
    /** @type {WasmMeshTopology|null} */
    this.proximityMesh = null;
    /** @type {Map<PeerId, PendingProximityEngine>} */
    this.pendingProximityEngines = new Map();
    /** @type {WasmCryptoSession|null} */
    this.proximityCrypto = null;
    /** @type {WebSocket|null} */
    this.hostWs = null;
    /** @type {string|null} */
    this.hostSecret = null;
    /** @type {WasmWebRtcEngine|null} */
    this.pendingEngine = null;
    /** @type {WebRtcBridge|null} */
    this.pendingBridge = null;
    /** @type {Map<PeerId, WebRtcBridge>} */
    this.activeBridges = new Map();
    /** @type {Map<PeerId, WebRtcBridge>} */
    this.activeProximityBridges = new Map();

    // Event hooks
    /** @type {PeerJoinCallback|null} */
    this.onPeerJoin = null;
    /** @type {PeerLeaveCallback|null} */
    this.onPeerLeave = null;
    /** @type {BallThrownCallback|null} */
    this.onBallThrown = null;
    /** @type {BallSyncCallback|null} */
    this.onBallSync = null;
    /** @type {((peerId: PeerId, packet: WirePacket) => void)|null} */
    this.onProfileUpdate = null;
    /** @type {((data: any) => void)|null} */
    this.onPoopDropped = null;
    /** @type {((data: any) => void)|null} */
    this.onPoopCleaned = null;
    /** @type {((data: any) => void)|null} */
    this.onStickPickup = null;
    /** @type {((data: any) => void)|null} */
    this.onStickDrop = null;
    /** @type {BarkCallback|null} */
    this.onBark = null;
    /** @type {PetCallback|null} */
    this.onPet = null;
    /** @type {WhistleCallback|null} */
    this.onWhistle = null;
    /** @type {ChatMessageCallback|null} */
    this.onChatMessage = null;
    /** @type {EmoteCallback|null} */
    this.onEmote = null;
    /** @type {StatusChangeCallback|null} */
    this.onStatusChange = null;
    /** @type {NpcSpawnCallback|null} */
    this.onNpcSpawn = null;
    /** @type {NpcDespawnCallback|null} */
    this.onNpcDespawn = null;
    /** @type {NpcSnapshotCallback|null} */
    this.onNpcSnapshot = null;
    /** @type {ProximityChatCallback|null} */
    this.onProximityChat = null;
    /** @type {ProximityBurnMessageCallback|null} */
    this.onProximityBurnMessage = null;
    /** @type {ProximityBurnSessionCallback|null} */
    this.onProximityBurnSession = null;

    this.serverClockOffset = 0;

    // Periodic state synchronization loop
    /** @type {ReturnType<typeof setInterval>|null} */
    this.syncInterval = null;
    /** @type {GetLocalStateFn|null} */
    this._getLocalStateFn = null;
    this.syncHz = 16; // 16 updates per second

    // NPC Coordination
    /** @type {Map<string, ActiveNpc>} */
    this.activeNpcs = new Map();
    this.targetNpcCount = TARGET_NPC_COUNT;
    /** @type {Array<NpcPathEntry>} */
    this.npcPaths = /** @type {any} */ (getNpcPathsForZone(this.roomId));
    // Re-entrancy guard for coordinator failover inside _removePeer.
    this._assumingNpcAuthority = false;

    // NPC lifecycle delegate (holds a reference to this.activeNpcs)
    this.npcCoordinator = new MeshNpcCoordinator({
      activeNpcs: this.activeNpcs,
      npcPaths: this.npcPaths,
      targetNpcCount: this.targetNpcCount,
      isCoordinator: () => this.isNpcCoordinator(),
      broadcast: (packet) => this.broadcast(packet),
      onNpcSpawn: () => this.onNpcSpawn,
      onNpcDespawn: () => this.onNpcDespawn,
      onNpcSnapshot: () => this.onNpcSnapshot,
    });

    // Proximity Cluster
    /** @type {Set<PeerId>} */
    this.activeClusterPeerIds = new Set();

    // In-memory simulation fallback channels (for testing)
    /** @type {SimulationHub|null} */
    this._simulationHub = options.simulationHub || null;

    // Two-phase lifecycle state (negotiate -> construct)
    /** @type {string} */
    this._phase = 'idle';
    this._matchRetries = 0;
    /** @type {string|null} */
    this._role = null;
    /** @type {string|null} */
    this._roomSecret = null;
    this._debug = Boolean(options.debug || (typeof window !== 'undefined' && /** @type {ZeroMeshWindow} */ (window).__ZERO_MESH_DEBUG));
    /** @type {Set<{timer: ReturnType<typeof setTimeout>|null, resolve: () => void, reject: (err: Error) => void, cancelled: boolean}>} */
    this._lifecycleTimers = new Set();
    this._isAborted = false;
    this._demoting = false;
    /** @type {string|null} */
    this._state = null;

    // Cancellation + host lease heartbeat
    /** @type {AbortController|null} */
    this._lifecycleAbortController = null;
    /** @type {ReturnType<typeof setInterval>|null} */
    this._hostHeartbeatInterval = null;
    this._hostHeartbeatMs = 3000;

    // Signaling recovery & watchdogs
    /** @type {boolean} */
    this._stagingInvite = false;
    /** @type {number} */
    this._stagedInviteAt = 0;
    /** @type {number} */
    this._hostInviteMaxAgeMs = 60_000;
    /** @type {number} */
    this._joinConnectTimeoutMs = 10_000;
    /** @type {ReturnType<typeof setTimeout>|null} */
    this._joinConnectTimeoutTimer = null;
    /** @type {ReturnType<typeof setTimeout>|null} */
    this._joinRetryTimer = null;
    /** @type {ReturnType<typeof setTimeout>|null} */
    this._hostWsReconnectTimer = null;
    /** @type {ReturnType<typeof setTimeout>|null} */
    this._renegotiateTimer = null;
  }

  /**
   * @param {string} phase
   * @param {unknown} [extra]
   * @returns {void}
   */
  _logPhase(phase, extra) {
    this._phase = phase;
    if (this._debug) {
      try {
        console.debug(`[ZeroMesh] phase=${phase}`, extra || '');
      } catch {}
    }
    if (typeof window !== 'undefined') {
      /** @type {ZeroMeshWindow} */ (window).__zeroMeshDebug = {
        phase,
        retries: this._matchRetries,
        role: this._role,
        roomSecret: this._roomSecret ? '<set>' : null,
        peerId: this.peerId
      };
    }
  }

  /**
   * @returns {string}
   */
  _doId() {
    return this.roomId;
  }

  /**
   * @param {number} ms
   * @param {AbortSignal|null} [signal]
   * @returns {Promise<void>}
   */
  _sleep(ms, signal) {
    return new Promise((resolve, reject) => {
      const entry = { timer: /** @type {ReturnType<typeof setTimeout>|null} */ (null), resolve, reject, cancelled: false };
      const cleanup = () => {
        this._lifecycleTimers.delete(entry);
        if (signal && typeof signal.removeEventListener === 'function') {
          try { signal.removeEventListener('abort', onAbort); } catch {}
        }
      };
      const onAbort = () => {
        if (entry.cancelled) return;
        entry.cancelled = true;
        if (entry.timer !== null && entry.timer !== undefined) {
          clearTimeout(entry.timer);
        }
        cleanup();
        const err = new Error('Aborted');
        err.name = 'AbortError';
        reject(err);
      };
      if (signal && signal.aborted) {
        onAbort();
        return;
      }
      if (signal && typeof signal.addEventListener === 'function') {
        try { signal.addEventListener('abort', onAbort); } catch {}
      }
      entry.timer = setTimeout(() => {
        if (entry.cancelled) return;
        entry.cancelled = true;
        cleanup();
        resolve();
      }, ms);
      this._lifecycleTimers.add(entry);
    });
  }

  /**
   * @returns {void}
   */
  _clearLifecycleTimers() {
    for (const entry of this._lifecycleTimers) {
      try {
        if (entry && entry.timer !== null && entry.timer !== undefined) {
          clearTimeout(entry.timer);
        }
        if (entry && typeof entry.resolve === 'function') {
          entry.cancelled = true;
          entry.resolve();
        }
      } catch {}
    }
    this._lifecycleTimers.clear();
  }

  /**
   * @returns {void}
   */
  _abortLifecycle() {
    this._isAborted = true;
    if (this._lifecycleAbortController) {
      try { this._lifecycleAbortController.abort(); } catch {}
      this._lifecycleAbortController = null;
    }
    this._clearLifecycleTimers();
    if (this._joinRetryTimer) {
      try { clearTimeout(this._joinRetryTimer); } catch {}
      this._joinRetryTimer = null;
    }
    this._clearJoinConnectTimer();
  }

  /**
   * @returns {void}
   */
  _clearJoinConnectTimer() {
    if (this._joinConnectTimeoutTimer) {
      try { clearTimeout(this._joinConnectTimeoutTimer); } catch {}
      this._joinConnectTimeoutTimer = null;
    }
  }

  /**
   * @param {string|null|undefined} hostSecretHex
   * @returns {void}
   */
  _scheduleJoinRetry(hostSecretHex) {
    if (this._isAborted || this.isHost || this.meshPeerIds.size > 0) return;
    if (this._joinRetryTimer) {
      try { clearTimeout(this._joinRetryTimer); } catch {}
      this._joinRetryTimer = null;
    }
    this._joinRetryTimer = setTimeout(() => {
      this._joinRetryTimer = null;
      if (!this._isAborted && !this.isHost && this.meshPeerIds.size === 0) {
        this._pollForInvite(hostSecretHex);
      }
    }, 1000 + Math.floor(Math.random() * 600));
  }

  /**
   * @param {PeerId} hostPeerId
   * @param {WebRtcBridge|null} bridge
   * @param {string|null|undefined} hostSecretHex
   * @returns {void}
   */
  _teardownPendingJoinAndRetry(hostPeerId, bridge, hostSecretHex) {
    this._clearJoinConnectTimer();
    if (bridge && typeof bridge.close === 'function') {
      try { bridge.close(); } catch {}
    }
    if (this.activeBridges && this.activeBridges.get(hostPeerId) === bridge) {
      this.activeBridges.delete(hostPeerId);
    }
    try { /** @type {any} */ (this.gameMesh)?.remove_peer?.(hostPeerId); } catch {}
    if (!this._isAborted && !this.isHost && this.meshPeerIds.size === 0) {
      this.setStatus(NetStatus.CONNECTING);
      this._scheduleJoinRetry(hostSecretHex);
    }
  }

  /**
   * @returns {void}
   */
  _startHostHeartbeat() {
    this._stopHostHeartbeat();
    if (typeof setInterval !== 'function') return;
    this._hostHeartbeatInterval = setInterval(() => {
      this._sendHostHeartbeat();
    }, this._hostHeartbeatMs);
  }

  /**
   * @returns {void}
   */
  _stopHostHeartbeat() {
    if (this._hostHeartbeatInterval !== null && this._hostHeartbeatInterval !== undefined) {
      try { clearInterval(this._hostHeartbeatInterval); } catch {}
      this._hostHeartbeatInterval = null;
    }
  }

  /**
   * Clears and nulls the host WebSocket reconnect timer and the joiner
   * renegotiation timer so they cannot fire against a torn-down lifecycle.
   * @returns {void}
   */
  _clearReconnectTimers() {
    if (this._hostWsReconnectTimer) {
      try { clearTimeout(this._hostWsReconnectTimer); } catch {}
      this._hostWsReconnectTimer = null;
    }
    if (this._renegotiateTimer) {
      try { clearTimeout(this._renegotiateTimer); } catch {}
      this._renegotiateTimer = null;
    }
    if (this._joinRetryTimer) {
      try { clearTimeout(this._joinRetryTimer); } catch {}
      this._joinRetryTimer = null;
    }
    this._clearJoinConnectTimer();
  }

  /**
   * @returns {Promise<void>}
   */
  async _sendHostHeartbeat() {
    if (!this.isHost || !this.peerId) return;
    const doId = this._doId();
    const signal = this._lifecycleAbortController ? this._lifecycleAbortController.signal : null;
    try {
      /** @type {RequestInit} */
      const fetchOpts = { headers: { 'X-Peer-Id': this.peerId || '' } };
      if (signal) fetchOpts.signal = signal;
      const resp = await fetch(`${this.workerOrigin}/match/${encodeURIComponent(doId)}`, fetchOpts);
      if (resp && resp.ok) {
        try {
          const body = await resp.json();
          if (body && typeof body.room_secret === 'string' && !this.hostSecret) {
            const normalized = this._normalizeSecretHex(body.room_secret);
            if (normalized) this.hostSecret = normalized;
          }
          // Host lease lost or superseded: demote immediately.
          if (body && body.status && body.status !== 'host') {
            console.warn('[ZeroMesh] Host lease lost or superseded. Demoting to joiner.');
            this.isHost = false;
            this._stopHostHeartbeat();
            if (this.hostWs) {
              try { this.hostWs.close(); } catch {}
              this.hostWs = null;
            }
            this._demoteToJoiner();
          } else if (body && body.status === 'host') {
            // Refresh a stale or missing staged invite so newcomers can still match.
            const wsOpen = Boolean(this.hostWs && this.hostWs.readyState === WebSocket.OPEN);
            const inviteMissing = !this.pendingEngine || this._stagedInviteAt === 0;
            const inviteStale = this._stagedInviteAt > 0 && (Date.now() - this._stagedInviteAt > this._hostInviteMaxAgeMs);
            if (wsOpen && !this._stagingInvite && (inviteMissing || inviteStale)) {
              this._stageNewInvite(this.hostSecret || body.room_secret || '');
            }
          }
        } catch {}
      }
    } catch (/** @type {any} */ err) {
      if (err && err.name === 'AbortError') return;
      if (this._debug) console.warn('[ZeroMesh] Host heartbeat error:', err);
    }
  }

  /**
   * @returns {Promise<void>}
   */
  async _demoteToJoiner() {
    if (this._demoting) return;
    this._demoting = true;
    try {
      // Cancel any in-flight sleeps / fetches from the previous lifecycle,
      // then reset the abort flag so the new lifecycle can proceed cleanly.
      this._abortLifecycle();
      this._isAborted = false;
      this._lifecycleAbortController = (typeof AbortController !== 'undefined')
        ? new AbortController()
        : null;
      const negotiation = await this._negotiateIdentity();
      const hostSecretHex = this.hostSecret;
      if (negotiation.role === 'joiner' || negotiation.role === 'waiting') {
        /** @type {InvitePayload | null} */
        let invite = negotiation.invite;
        if (!invite) {
          invite = await this._fetchInviteForJoiner();
        }
        if (invite && invite.__takeover) {
          await this._takeOverAsHost(invite.roomSecret || null, hostSecretHex);
        } else if (invite) {
          await this._joinWithInvite(invite, hostSecretHex);
        } else {
          this._pollForInvite(hostSecretHex);
        }
      }
    } catch (/** @type {any} */ err) {
      if (err && err.name === 'AbortError') {
        // Expected when a newer lifecycle superseded this demotion attempt.
        return;
      }
      console.warn('[ZeroMesh] Demotion re-negotiation failed:', err);
    } finally {
      this._demoting = false;
      // Ensure any lingering timers from this attempt are cleared so they
      // cannot fire against a subsequent lifecycle.
      this._clearLifecycleTimers();
    }
  }

  /**
   * @param {Partial<LocalMeta>} [meta]
   * @returns {void}
   */
  setLocalMeta(meta = {}) {
    this.localMeta = { ...this.localMeta, ...meta };
    if (typeof meta.hasDog === 'boolean') {
      this.localMeta.hasDog = meta.hasDog;
    }
    if (typeof meta.dogName === 'string') {
      this.localMeta.dogName = meta.dogName;
    }
  }

  /**
   * @param {string} status
   * @returns {void}
   */
  setStatus(status) {
    if (this.status === status) return;
    this.status = status;
    if (typeof this.onStatusChange === 'function') {
      this.onStatusChange(status);
    }
  }

  /**
   * @param {PeerId} peerId
   * @param {Partial<RemotePeerMeta>} [meta]
   * @returns {RemotePeerData}
   */
  ensureRemotePeer(peerId, meta = {}) {
    let peerData = this.remotePeers.get(peerId);
    if (!peerData) {
      peerData = {
        ownerInterpolator: new EntityInterpolator(),
        dogInterpolator: new EntityInterpolator(),
        lastSeen: Date.now(),
        meta: {
          name: meta.name || 'Walker',
          jacketColor: meta.jacketColor || '#1e3a8a',
          coatName: meta.coatName || 'Chocolate & Tan (Ziggy)',
          dogName: (typeof meta.dogName === 'string') ? meta.dogName : 'Ziggy',
          hasDog: (typeof meta.hasDog === 'boolean')
            ? meta.hasDog
            : (Boolean(meta.dogName) || Boolean(meta.dogCoat || meta.coatName)),
          hairStyle: meta.hairStyle,
          hairColor: meta.hairColor,
          pantsColor: meta.pantsColor,
          accessory: meta.accessory || 'NONE',
          skinTone: meta.skinTone,
          collarColor: meta.collarColor,
          personality: meta.personality || null
        }
      };
      this.remotePeers.set(peerId, peerData);
    } else if (meta && (meta.name || meta.jacketColor || meta.coatName || meta.personality || typeof meta.hasDog === 'boolean' || typeof meta.dogName === 'string')) {
      if (meta.name) peerData.meta.name = meta.name;
      if (meta.jacketColor) peerData.meta.jacketColor = meta.jacketColor;
      if (meta.coatName) peerData.meta.coatName = meta.coatName;
      if (typeof meta.dogName === 'string') peerData.meta.dogName = meta.dogName;
      if (typeof meta.hasDog === 'boolean') peerData.meta.hasDog = meta.hasDog;
      if (meta.hairStyle) peerData.meta.hairStyle = meta.hairStyle;
      if (meta.hairColor) peerData.meta.hairColor = meta.hairColor;
      if (meta.pantsColor) peerData.meta.pantsColor = meta.pantsColor;
      if (meta.accessory !== undefined) peerData.meta.accessory = meta.accessory || 'NONE';
      if (meta.skinTone) peerData.meta.skinTone = meta.skinTone;
      if (meta.collarColor) peerData.meta.collarColor = meta.collarColor;
      if (meta.personality) peerData.meta.personality = meta.personality;
    }
    return peerData;
  }

  /**
   * @returns {Promise<Array<RTCIceServer>>}
   */
  async fetchIceServers() {
    const now = Date.now();
    if (this.iceServers && (now - this.iceCachedAt < 15 * 60 * 1000)) {
      return this.iceServers;
    }
    try {
      if (typeof fetch === 'function') {
        const resp = await fetch(`${this.workerOrigin}/ice`);
        if (resp.ok) {
          const data = await resp.json();
          const servers = data.iceServers || [{ urls: 'stun:stun.cloudflare.com:3478' }];
          this.iceServers = servers;
          this.iceCachedAt = now;
          return servers;
        }
      }
    } catch (e) {
      console.warn('[ZeroMesh] Failed to fetch /ice config, using fallback STUN:', e);
    }
    const fallbackServers = [{ urls: 'stun:stun.cloudflare.com:3478' }];
    this.iceServers = fallbackServers;
    this.iceCachedAt = now;
    return fallbackServers;
  }

  /**
   * @returns {PeerId}
   */
  generatePeerId() {
    return `walker-${Math.random().toString(36).substring(2, 9)}`;
  }

  /**
   * @returns {Uint8Array}
   */
  generateSecret() {
    const arr = new Uint8Array(32);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(arr);
    } else {
      for (let i = 0; i < 32; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    return arr;
  }

  /**
   * @param {Uint8Array|Array<number>} bytes
   * @returns {string}
   */
  bytesToHex(bytes) {
    return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  /**
   * Convert a 64-character hex string to a 32-byte Uint8Array.
   * Returns null on invalid input so callers can fail fast.
   * @param {string} hex
   * @returns {Uint8Array|null}
   */
  hexToBytes(hex) {
    if (!hex || typeof hex !== 'string') return null;
    const clean = hex.trim();
    if (!/^[0-9a-fA-F]{64}$/.test(clean)) return null;
    const bytes = new Uint8Array(32);
    for (let i = 0; i < 32; i++) {
      bytes[i] = parseInt(clean.substring(i * 2, i * 2 + 2), 16);
    }
    return bytes;
  }

  /**
   * Normalize a secret (hex string or byte array) to a lowercase hex string.
   * Returns null when the input is empty/invalid.
   * @param {string|Uint8Array|Array<number>|{length: number}|null|undefined} secret
   * @returns {string|null}
   */
  _normalizeSecretHex(secret) {
    if (secret === null || secret === undefined) return null;
    if (typeof secret === 'string') {
      const trimmed = secret.trim();
      if (!trimmed) return null;
      // Already hex? Validate and normalize casing.
      if (/^[0-9a-fA-F]+$/.test(trimmed) && trimmed.length % 2 === 0) {
        return trimmed.toLowerCase();
      }
      // Non-hex string: encode its UTF-8 bytes as hex.
      try {
        const enc = new TextEncoder().encode(trimmed);
        return this.bytesToHex(enc);
      } catch {
        return null;
      }
    }
    if (secret instanceof Uint8Array) {
      return this.bytesToHex(secret);
    }
    if (Array.isArray(secret)) {
      return this.bytesToHex(Uint8Array.from(secret));
    }
    if (typeof secret === 'object' && typeof secret.length === 'number') {
      try {
        return this.bytesToHex(Uint8Array.from(secret));
      } catch {
        return null;
      }
    }
    return null;
  }

  /**
   * @param {string} [roomId]
   * @returns {Promise<void>}
   */
  async connect(roomId) {
    if (roomId) this.roomId = roomId;
    this.npcPaths = /** @type {any} */ (getNpcPathsForZone(this.roomId));
    this.npcCoordinator.setNpcPaths(this.npcPaths);
    this._isAborted = false;
    this.setStatus(NetStatus.CONNECTING);
    if (!this.peerId) {
      this.peerId = this.generatePeerId();
    }

    this.wasmMod = await loadWasmModule();
    await this.fetchIceServers();

    if (this.wasmMod && typeof window !== 'undefined' && window.RTCPeerConnection) {
      await this._connectLiveMesh();
    } else {
      await this._connectSimulatedMesh();
    }
  }

  /**
   * @returns {Promise<NegotiationResult>}
   */
  async _negotiateIdentity() {
    const doId = this._doId();
    const backoff = [100, 200, 400, 800, 1600, 2500];
    const outerDeadline = Date.now() + 10000;
    this._matchRetries = 0;
    this._logPhase('negotiate', { doId });

    if (!this._lifecycleAbortController) {
      this._lifecycleAbortController = (typeof AbortController !== 'undefined')
        ? new AbortController()
        : null;
    }
    const signal = this._lifecycleAbortController ? this._lifecycleAbortController.signal : null;

    let sawWaiting = false;
    /** @type {string|null} */
    let lastWaitingSecret = null;

    for (let i = 0; i <= backoff.length; i++) {
      if (signal && signal.aborted) {
        const err = new Error('Aborted');
        err.name = 'AbortError';
        throw err;
      }

      /** @type {Record<string, unknown>|null} */
      let body = null;
      try {
        /** @type {RequestInit} */
        const fetchOpts = { headers: { 'X-Peer-Id': this.peerId || '' } };
        if (signal) fetchOpts.signal = signal;
        const matchUrl = new URL(`${this.workerOrigin}/match/${encodeURIComponent(doId)}`);
        matchUrl.searchParams.set('peer_id', this.peerId || '');
        // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
        const resp = await fetch(matchUrl.toString(), fetchOpts);
        if (resp.status === 404 || resp.status === 401) {
          // Terminal: the room/endpoint does not exist or we are unauthorized.
          // Do not retry; surface a terminal failure state.
          /** @type {Error & { status?: number }} */
          const terminalErr = new Error(`[ZeroMesh] /match terminal status ${resp.status}`);
          terminalErr.name = 'TerminalMatchError';
          terminalErr.status = resp.status;
          this._state = 'error';
          this._logPhase('error', { status: resp.status });
          if (typeof NetStatus !== 'undefined' && NetStatus && NetStatus.ERROR !== undefined && typeof this.setStatus === 'function') {
            this.setStatus(NetStatus.ERROR);
          }
          throw terminalErr;
        }
        if (!resp.ok) throw new Error(`match ${resp.status}`);
        // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
        body = await resp.json();
      } catch (/** @type {any} */ err) {
        if (err && err.name === 'AbortError') throw err;
        if (err && err.name === 'TerminalMatchError') throw err;
        if (this._debug) console.warn('[ZeroMesh] /match error:', err);
        body = null;
      }

      if (body) {
        // Retain room_secret from ANY response status.
        if (typeof body.room_secret === 'string') {
          const normalized = this._normalizeSecretHex(body.room_secret);
          if (normalized) {
            this.hostSecret = normalized;
            this._roomSecret = normalized;
          }
        }

        if (body.status === 'joiner' || body.status === 'host') {
          const role = body.status;
          this._role = role;
          this._logPhase('negotiate', { role, retries: this._matchRetries });
          return {
            role,
            assignedPeerId: typeof body.assigned_peer_id === 'string' ? body.assigned_peer_id : (this.peerId || ''),
            roomSecret: typeof body.room_secret === 'string' ? body.room_secret : (this._roomSecret ?? null),
            invite: (body.invite && typeof body.invite === 'object') ? /** @type {InvitePayload} */ (body.invite) : null
          };
        }
        if (body.status === 'waiting') {
          sawWaiting = true;
          if (typeof body.room_secret === 'string') lastWaitingSecret = body.room_secret;
          this._logPhase('waiting', { retries: this._matchRetries });
        }
      }

      if (Date.now() >= outerDeadline) break;
      if (i < backoff.length) {
        this._matchRetries++;
        try {
          // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
          await this._sleep(backoff[i], signal);
        } catch (/** @type {any} */ err) {
          if (err && err.name === 'AbortError') throw err;
          throw err;
        }
      }
    }

    // If the DO ever reported an active host (waiting), do NOT self-promote.
    if (sawWaiting) {
      this._role = 'waiting';
      this._logPhase('negotiate', { role: 'waiting', retries: this._matchRetries });
      return {
        role: 'waiting',
        assignedPeerId: this.peerId || '',
        roomSecret: lastWaitingSecret ?? this._roomSecret ?? null,
        invite: null
      };
    }

    this._role = 'empty';
    this._logPhase('negotiate', { role: 'empty', retries: this._matchRetries });
    return { role: 'empty', assignedPeerId: this.peerId || '', roomSecret: this._roomSecret ?? null, invite: null };
  }

  /**
   * @param {PeerId} assignedPeerId
   * @param {string|null} roomSecret
   * @returns {void}
   */
  _constructMesh(assignedPeerId, roomSecret) {
    this.peerId = assignedPeerId;
    // Normalize hostSecret to a lowercase hex string so downstream consumers
    // (WebSocket query params, HMAC, Authorization headers) never double-encode.
    const normalizedRoomSecret = this._normalizeSecretHex(roomSecret || null);
    if (normalizedRoomSecret) {
      this.hostSecret = normalizedRoomSecret;
    } else if (!this.hostSecret) {
      this.hostSecret = this.bytesToHex(this.generateSecret());
    } else {
      // Ensure any pre-existing hostSecret is also normalized.
      const existing = this._normalizeSecretHex(this.hostSecret);
      if (existing) this.hostSecret = existing;
    }

    const wasmMod = this.wasmMod;
    if (!wasmMod) {
      throw new Error('[ZeroMesh] Wasm module not loaded.');
    }

    const privKey = this.generateSecret();
    // Fail-fast: never silently fall back to a fresh session, which would
    // produce a scalar mismatch between the crypto session and the mesh.
    if (typeof wasmMod.WasmCryptoSession.from_private_key !== 'function') {
      throw new Error('[ZeroMesh] WasmCryptoSession.from_private_key is unavailable; cannot construct crypto session.');
    }
    try {
      this.cryptoSession = wasmMod.WasmCryptoSession.from_private_key(privKey);
    } catch (/** @type {any} */ err) {
      throw new Error(`[ZeroMesh] Failed to construct crypto session from private key: ${err && err.message ? err.message : err}`);
    }
    if (!this.cryptoSession) {
      throw new Error('[ZeroMesh] Crypto session construction returned null/undefined.');
    }
    const gameMesh = new wasmMod.WasmMeshTopology(assignedPeerId, privKey);
    this.gameMesh = gameMesh;
    const proximityMesh = new wasmMod.WasmMeshTopology(`prox-${assignedPeerId}`, this.generateSecret());
    this.proximityMesh = proximityMesh;

    // Pre-handshake invariant: mesh identity must agree with this.peerId.
    if (typeof gameMesh.local_peer_id === 'function') {
      const meshId = String(gameMesh.local_peer_id());
      if (meshId !== this.peerId) {
        throw new Error(`[ZeroMesh] Identity invariant violated: gameMesh.local_peer_id()=${meshId} !== peerId=${this.peerId}`);
      }
    }

    this._logPhase('construct', { peerId: this.peerId, hasRoomSecret: Boolean(roomSecret) });
  }

  /**
   * @returns {Promise<void>}
   */
  async _connectLiveMesh() {
    try {
      // Phase 1: negotiate identity via /match with retry/backoff.
      const negotiation = await this._negotiateIdentity();
      const role = negotiation.role;
      const roomSecret = negotiation.roomSecret;

      // Phase 2: construct mesh with final peerId + room_secret.
      // Fatal crypto/topology errors must fail fast and loud — never fall back
      // to the simulated mesh, which would silently mask key/scalar mismatches.
      try {
        this._constructMesh(negotiation.assignedPeerId, roomSecret);
      } catch (/** @type {any} */ cryptoErr) {
        console.error('[ZeroMesh] Fatal cryptographic initialization error:', cryptoErr);
        this._state = 'error';
        this._logPhase('error', { error: String(cryptoErr && cryptoErr.message || cryptoErr) });
        this.setStatus(NetStatus.OFFLINE);
        throw cryptoErr;
      }
      // hostSecret is normalized to a hex string inside _constructMesh.
      const hostSecretHex = this.hostSecret;

      if (this.proximityMesh) this.proximityMesh.set_on_message((/** @type {any} */ senderPeerId, /** @type {any} */ plaintext) => {
        const cleanSenderId = String(senderPeerId).replace(/^prox-/, '');
        const rawText = typeof plaintext === 'string' ? plaintext : String(plaintext);
        let text = rawText;
        /** @type {string | undefined} */
        let messageUuid;
        try {
          const packet = rawText.trim().startsWith('{') ? JSON.parse(rawText) : null;
          if (packet && packet.type === 'PROXIMITY_BURN_MSG') {
            if (typeof this.onProximityBurnMessage === 'function' && typeof packet.messageUuid === 'string') {
              this.onProximityBurnMessage(packet.messageUuid);
            }
            return;
          } else if (packet && packet.type === 'PROXIMITY_BURN_ALL') {
            if (typeof this.onProximityBurnSession === 'function') {
              this.onProximityBurnSession();
            }
            return;
          } else if (packet && packet.type === 'PROXIMITY_CHAT' && typeof packet.text === 'string') {
            text = packet.text;
            if (typeof packet.messageUuid === 'string') {
              messageUuid = packet.messageUuid;
            }
          }
        } catch {
          // Plaintext chat
        }
        const peerObj = this.remotePeers.get(cleanSenderId);
        const senderName = (peerObj && peerObj.meta && peerObj.meta.name) ? peerObj.meta.name : 'Walker';
        if (typeof this.onProximityChat === 'function') {
          /** @type {ProximityChatPayload} */
          const payload = {
            senderId: cleanSenderId,
            name: senderName,
            text
          };
          if (messageUuid) payload.messageUuid = messageUuid;
          this.onProximityChat(payload);
        }
      });
      this.pendingProximityEngines = new Map();
      if (!this.wasmMod) throw new Error('[ZeroMesh] Wasm module not loaded.');
      this.proximityCrypto = new this.wasmMod.WasmCryptoSession();

      if (this.gameMesh) {
        this._wireMeshCallbacks(this.gameMesh);
      }

      if (role === 'joiner') {
        // Joiner flow: Accept offer, generate SDP answer, seal drop payload, and POST /drop.
        // If /match did not return an inline invite, fetch one from the invite endpoint.
        /** @type {InvitePayload | null} */
        let invite = negotiation.invite;
        if (!invite) {
          invite = await this._fetchInviteForJoiner();
        }
        if (!invite) {
          throw new Error('[ZeroMesh] Joiner role but no invite available');
        }
        if (invite.__takeover) {
          await this._takeOverAsHost(invite.roomSecret || null, hostSecretHex);
        } else {
          await this._joinWithInvite(invite, hostSecretHex);
        }
      } else if (role === 'host' || role === 'empty') {
        // Seed host flow (role === 'host' or 'empty' after retry budget exhausted)
        this._logPhase('host', { peerId: this.peerId });
        this.setStatus(NetStatus.HOSTING);
        this.isHost = true;
        this._setupHostSocket(hostSecretHex || '');
        this._startHostHeartbeat();
        this.initNpcSpawner();
      } else if (role === 'waiting') {
        // A valid host exists in the DO; remain a joiner and poll for an invite.
        this._logPhase('waiting', { peerId: this.peerId });
        this.setStatus(NetStatus.CONNECTING);
        this.isHost = false;
        const invite = await this._fetchInviteForJoiner();
        if (invite && invite.__takeover) {
          await this._takeOverAsHost(invite.roomSecret || null, hostSecretHex);
        } else if (invite) {
          // Re-enter joiner flow with the fetched invite.
          await this._joinWithInvite(invite, hostSecretHex);
        } else {
          // No invite yet; keep polling in the background without self-promoting.
          this._pollForInvite(hostSecretHex);
        }
      } else {
        throw new Error(`[ZeroMesh] Unhandled negotiation role: ${role}`);
      }
    } catch (/** @type {any} */ err) {
      const aborted = err && (
        err.name === 'AbortError' ||
        this._isAborted ||
        (this._lifecycleAbortController && this._lifecycleAbortController.signal && this._lifecycleAbortController.signal.aborted)
      );
      if (aborted) {
        console.log('[ZeroMesh] Lifecycle aborted. Skipping simulation fallback.');
        this._logPhase('aborted', { error: String(err && err.message || err) });
        return;
      }
      // Fatal crypto/topology errors must never be masked by simulation fallback.
      if (this._state === 'error') {
        console.error('[ZeroMesh] Fatal initialization error; refusing simulation fallback:', err);
        this._logPhase('error', { error: String(err && err.message || err) });
        throw err;
      }
      console.error('[ZeroMesh] Live connection failed, falling back to simulated mesh:', err);
      this._logPhase('fallback', { error: String(err && err.message || err) });
      await this._connectSimulatedMesh();
    }
  }

  /**
   * @returns {Promise<InvitePayload|null>}
   */
  async _fetchInviteForJoiner() {
    const doId = this._doId();
    const backoff = [100, 200, 400, 800, 1600];
    const deadline = Date.now() + 8000;
    const signal = this._lifecycleAbortController ? this._lifecycleAbortController.signal : null;
    for (let i = 0; i <= backoff.length; i++) {
      if (signal && signal.aborted) return null;
      try {
        /** @type {Record<string, string>} */
        const headers = { 'X-Peer-Id': this.peerId || '' };
        if (this.hostSecret) {
          headers['X-Host-Secret'] = this.hostSecret;
        }
        /** @type {RequestInit} */
        const fetchOpts = { headers };
        if (signal) fetchOpts.signal = signal;
        // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
        const resp = await fetch(`${this.workerOrigin}/invite/${encodeURIComponent(doId)}`, fetchOpts);
        if (resp.ok) {
          /** @type {Record<string, unknown>} */
          // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
          const body = await resp.json();
          if (body && body.status === 'host') {
            // Previous host lease expired and this client was elected as host.
            // Signal takeover to the caller via a sentinel object.
            /** @type {InvitePayload} */
            const takeoverInvite = {
              __takeover: true,
              roomSecret: typeof body.room_secret === 'string' ? body.room_secret : null
            };
            return takeoverInvite;
          }
          if (body && body.invite && typeof body.invite === 'object') {
            return /** @type {InvitePayload} */ (body.invite);
          }
          if (body && typeof body.invite_uuid === 'string') {
            return /** @type {InvitePayload} */ (body);
          }
        }
      } catch (/** @type {any} */ err) {
        if (err && err.name === 'AbortError') return null;
        if (this._debug) console.warn('[ZeroMesh] /invite error:', err);
      }
      if (Date.now() >= deadline) break;
      if (i < backoff.length) {
        this._matchRetries++;
        try {
          // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
          await this._sleep(backoff[i], signal);
        } catch (/** @type {any} */ err) {
          if (err && err.name === 'AbortError') return null;
          throw err;
        }
      }
    }
    return null;
  }

  /**
   * @param {string|null|undefined} hostSecretHex
   * @returns {Promise<void>}
   */
  async _pollForInvite(hostSecretHex) {
    const signal = this._lifecycleAbortController ? this._lifecycleAbortController.signal : null;
    while (!(signal && signal.aborted) && !this.isHost) {
      try {
        // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
        await this._sleep(2000, signal);
      } catch (/** @type {any} */ err) {
        if (err && err.name === 'AbortError') return;
        return;
      }
      if (signal && signal.aborted) return;
      // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
      const invite = await this._fetchInviteForJoiner();
      if (invite && invite.__takeover) {
        // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
        await this._takeOverAsHost(invite.roomSecret || null, hostSecretHex);
        return;
      }
      if (invite) {
        try {
          // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
          await this._joinWithInvite(invite, hostSecretHex);
        } catch (e) {
          console.warn('[ZeroMesh] Join with polled invite failed:', e);
        }
        return;
      }
    }
  }

  /**
   * @param {string|null|undefined} roomSecret
   * @param {string|null|undefined} hostSecretHex
   * @returns {Promise<void>}
   */
  async _takeOverAsHost(roomSecret, hostSecretHex) {
    console.log('[ZeroMesh] Previous host expired. Taking over as Host.');
    const normalized = this._normalizeSecretHex(roomSecret || null) || this._normalizeSecretHex(hostSecretHex || null);
    if (normalized) {
      this.hostSecret = normalized;
      this._roomSecret = normalized;
    }
    this.isHost = true;
    this._role = 'host';
    this._logPhase('host', { peerId: this.peerId, takeover: true });
    this.setStatus(NetStatus.HOSTING);
    this._clearJoinConnectTimer();
    if (this._joinRetryTimer) {
      try { clearTimeout(this._joinRetryTimer); } catch {}
      this._joinRetryTimer = null;
    }
    this._setupHostSocket(this.hostSecret || '');
    this._startHostHeartbeat();
    this.initNpcSpawner();
  }

  /**
   * @param {InvitePayload} invite
   * @param {string|null|undefined} hostSecretHex
   * @returns {Promise<void>}
   */
  async _joinWithInvite(invite, hostSecretHex) {
    if (!invite) throw new Error('[ZeroMesh] Missing invite');
    const wasmMod = this.wasmMod;
    if (!wasmMod) throw new Error('[ZeroMesh] Wasm module not loaded');
    if (typeof invite.assigned_peer_id === 'string' && invite.assigned_peer_id !== this.peerId) {
      const assignedPeerId = invite.assigned_peer_id;
      if (this.gameMesh && typeof this.gameMesh.set_local_peer_id === 'function') {
        this.gameMesh.set_local_peer_id(assignedPeerId);
      }
      if (this.proximityMesh && typeof this.proximityMesh.set_local_peer_id === 'function') {
        try { this.proximityMesh.set_local_peer_id(`prox-${assignedPeerId}`); } catch {}
      }
      this.peerId = assignedPeerId;
    }
    this._logPhase('joiner', { peerId: this.peerId });

    const offerSdpStr = (typeof invite.sdp_offer === 'object' && invite.sdp_offer !== null)
      ? (typeof invite.sdp_offer.sdp === 'string' ? invite.sdp_offer.sdp : '')
      : (typeof invite.sdp_offer === 'string' ? invite.sdp_offer : '');

    const hostPeerId = typeof invite.host_peer_id === 'string' ? invite.host_peer_id : 'host';
    const engine = new wasmMod.WasmWebRtcEngine();
    /** @type {WebRtcBridge|null} */
    let bridge = null;
    bridge = this._attachBrowserWebRtc(engine, false, this.iceServers, () => {
      if (!this.meshPeerIds.has(hostPeerId) && this.meshPeerIds.size === 0 && !this.isHost && !this._isAborted) {
        this._teardownPendingJoinAndRetry(hostPeerId, bridge, hostSecretHex);
      }
    });
    // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
    const answerSdp = await bridge.acceptOfferAndCreateAnswerSdp(offerSdpStr);

    const hostPubX = new Uint8Array(Array.isArray(invite.host_public_key) ? invite.host_public_key : []);
    const hostPubEd = Array.isArray(invite.host_signing_key) ? new Uint8Array(invite.host_signing_key) : null;
    if (!this.cryptoSession) {
      throw new Error('[ZeroMesh] Missing crypto session for joiner');
    }
    const sealedSdpJson = this.cryptoSession.seal_drop_sdp(
      hostPeerId,
      hostPubX,
      hostPubEd,
      answerSdp
    );

    const myPeerId = this.peerId || '';
    const dropPayload = {
      invite_uuid: invite.invite_uuid,
      token: invite.token,
      sdp_answer: { sdp: 'SEALED' },
      joiner_public_key: Array.from(this.cryptoSession.x25519_public_key_bytes()),
      joiner_peer_id: myPeerId,
      joiner_signing_key: Array.from(this.cryptoSession.ed25519_public_key_bytes()),
      sealed_sdp_answer: JSON.parse(sealedSdpJson),
      signature: null
    };

    const dropUrl = `${this.workerOrigin}/drop/${encodeURIComponent(this.roomId)}/${encodeURIComponent(invite.invite_uuid || '')}`;
    /** @type {Response|null} */
    let dropResp = null;
    try {
      // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
      dropResp = await fetch(dropUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + (invite.token || invite.hmac_token)
        },
        body: JSON.stringify(dropPayload)
      });
    } catch (/** @type {any} */ dropErr) {
      if (this._debug) console.warn('[ZeroMesh] /drop network error:', dropErr);
      dropResp = null;
    }

    if (!dropResp || !dropResp.ok) {
      // Signaling failed: tear down the half-open bridge and retry later.
      // Do NOT throw, so _connectLiveMesh does not fall back to simulated mesh.
      if (bridge && typeof bridge.close === 'function') {
        try { bridge.close(); } catch {}
      }
      if (!this._isAborted && !this.isHost && this.meshPeerIds.size === 0) {
        this.setStatus(NetStatus.CONNECTING);
        this._scheduleJoinRetry(hostSecretHex);
      }
      return;
    }

    if (this.gameMesh) {
      this.gameMesh.register_peer(hostPeerId, hostPubX, engine);
    }
    if (this.activeBridges) {
      this.activeBridges.set(hostPeerId, bridge);
    }
    this.setStatus(NetStatus.CONNECTED_PEER);
    // Joiners must NOT open a host socket; doing so collides with the real
    // host's WebSocket lease and can trigger spurious demotions.
    this.isHost = false;

    // Watchdog: if the peer never completes the handshake, tear down and retry.
    this._clearJoinConnectTimer();
    this._joinConnectTimeoutTimer = setTimeout(() => {
      this._joinConnectTimeoutTimer = null;
      if (!this.meshPeerIds.has(hostPeerId) && this.meshPeerIds.size === 0 && !this.isHost && !this._isAborted) {
        this._teardownPendingJoinAndRetry(hostPeerId, bridge, hostSecretHex);
      }
    }, this._joinConnectTimeoutMs);
  }

  /**
   * @param {WasmWebRtcEngine} wasmEngine
   * @param {boolean} isOfferer
   * @param {Array<RTCIceServer>|null} iceServers
   * @param {(() => void)|null} [onPreOpenFailure]
   * @returns {WebRtcBridge}
   */
  _attachBrowserWebRtc(wasmEngine, isOfferer, iceServers, onPreOpenFailure) {
    const hasBrowserRtc = typeof window !== 'undefined' && typeof window.RTCPeerConnection === 'function';

    if (!hasBrowserRtc) {
      // Headless / test fallback: delegate directly to the Wasm engine.
      return {
        async createOfferSdp() {
          return String(wasmEngine.create_offer());
        },
        async acceptOfferAndCreateAnswerSdp(offerSdp) {
          return String(wasmEngine.accept_offer_and_create_answer(offerSdp));
        },
        async applyAnswerSdp(answerSdp) {
          await wasmEngine.apply_answer(answerSdp);
        },
        close() {
          try { wasmEngine.close(); } catch {}
        }
      };
    }

    /** @type {RTCPeerConnection} */
    const pc = new window.RTCPeerConnection({
      iceServers: iceServers || this.iceServers || [{ urls: 'stun:stun.cloudflare.com:3478' }]
    });

    /** @type {ReturnType<typeof setTimeout> | null} */
    let iceDisconnectTimer = null;
    const clearIceDisconnectTimer = () => {
      if (iceDisconnectTimer) {
        clearTimeout(iceDisconnectTimer);
        iceDisconnectTimer = null;
      }
    };

    pc.oniceconnectionstatechange = () => {
      const state = pc.iceConnectionState;
      if (state === 'connected' || state === 'completed') {
        clearIceDisconnectTimer();
      } else if (state === 'disconnected') {
        if (!iceDisconnectTimer) {
          iceDisconnectTimer = setTimeout(() => {
            iceDisconnectTimer = null;
            try { wasmEngine.mark_closed(); } catch {}
          }, 5000);
        }
      } else if (state === 'failed' || state === 'closed') {
        clearIceDisconnectTimer();
        try { wasmEngine.mark_closed(); } catch {}
        if (typeof onPreOpenFailure === 'function') {
          try { onPreOpenFailure(); } catch {}
        }
      }
    };

    /** @type {RTCDataChannel | null} */
    let dc = null;
    // Per-DataChannel outbound FIFO queue. Messages produced while the channel
    // is still 'connecting' are buffered here and flushed on 'open' so that
    // initial mesh frames (HELLO, NPC snapshot, etc.) are never dropped.
    /** @type {Array<string|Uint8Array|ArrayBuffer>} */
    const pending = [];
    /**
     * @param {string|Uint8Array|ArrayBuffer|ArrayBufferView} msg
     * @returns {string|Uint8Array|ArrayBuffer}
     */
    const cloneMessage = (msg) => {
      if (typeof msg === 'string') return msg;
      if (msg instanceof Uint8Array) return msg.slice();
      if (msg instanceof ArrayBuffer) return msg.slice(0);
      if (ArrayBuffer.isView(msg)) return new Uint8Array(msg.buffer.slice(msg.byteOffset, msg.byteOffset + msg.byteLength));
      return /** @type {string|Uint8Array|ArrayBuffer} */ (msg);
    };
    /**
     * @param {string|Uint8Array|ArrayBuffer|ArrayBufferView} data
     * @returns {void}
     */
    const sendOrQueue = (data) => {
      if (!dc) {
        pending.push(cloneMessage(data));
        return;
      }
      if (dc.readyState === 'open') {
        try {
          if (typeof data === 'string') {
            dc.send(data);
          } else if (data instanceof ArrayBuffer) {
            dc.send(data);
          } else if (ArrayBuffer.isView(data)) {
            dc.send(data);
          }
        } catch (err) {
          // No future flush trigger exists for an open channel, so do not
          // enqueue; surface the failure instead.
          console.error('[MeshRTC] Outbound send error on open DataChannel:', err);
        }
      } else {
        pending.push(cloneMessage(data));
      }
    };

    // Hook outbound tx callbacks immediately at engine creation so any frames
    // the Wasm engine emits before the DataChannel exists are buffered (not dropped).
    try {
      wasmEngine.set_outbound_tx((/** @type {string} */ text) => {
        sendOrQueue(text);
      });
    } catch {}
    try {
      if (typeof wasmEngine.set_outbound_binary_tx === 'function') {
        wasmEngine.set_outbound_binary_tx((/** @type {Uint8Array} */ bytes) => {
          sendOrQueue(bytes);
        });
      }
    } catch {}

    /**
     * @param {RTCDataChannel} channel
     * @returns {void}
     */
    const wireDataChannel = (channel) => {
      dc = channel;
      try { channel.binaryType = 'arraybuffer'; } catch {}

      let opened = false;
      channel.addEventListener('open', () => {
        // Flush buffered outbound messages in FIFO order first.
        while (pending.length > 0) {
          const msg = pending.shift();
          if (msg === undefined) continue;
          try {
            if (typeof msg === 'string') {
              channel.send(msg);
            } else if (msg instanceof ArrayBuffer) {
              channel.send(msg);
            } else if (ArrayBuffer.isView(msg)) {
              channel.send(msg);
            }
          } catch (e) {
            const kind = typeof msg === 'string' ? 'text' : 'binary';
            const size = typeof msg === 'string'
              ? msg.length
              : (msg && typeof msg.byteLength === 'number' ? msg.byteLength : 'unknown');
            console.warn(
              `[ZeroMesh] Failed flushing queued DataChannel message (kind=${kind}, size=${size}):`,
              e
            );
          }
        }
        if (!opened) {
          opened = true;
          try { wasmEngine.mark_open(); } catch {}
        }
      });
      channel.addEventListener('close', () => {
        pending.length = 0;
        try { wasmEngine.mark_closed(); } catch {}
      });
      channel.addEventListener('error', () => {
        pending.length = 0;
      });
      channel.addEventListener('message', (/** @type {MessageEvent} */ ev) => {
        if (typeof ev.data === 'string') {
          try { wasmEngine.inject_incoming_text(ev.data); } catch {}
        } else if (ev.data instanceof ArrayBuffer) {
          try { wasmEngine.inject_incoming_binary(new Uint8Array(ev.data)); } catch {}
        }
      });
    };

    if (isOfferer === true) {
      const channel = pc.createDataChannel('zero-mesh', { ordered: true });
      wireDataChannel(channel);
    } else {
      pc.ondatachannel = (/** @type {RTCDataChannelEvent} */ ev) => {
        wireDataChannel(ev.channel);
      };
    }

    const waitForIceGathering = () => /** @type {Promise<void>} */ (new Promise((resolve) => {
      if (pc.iceGatheringState === 'complete') {
        resolve();
        return;
      }
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        try { pc.removeEventListener('icegatheringstatechange', onChange); } catch {}
        resolve();
      };
      const onChange = () => {
        if (pc.iceGatheringState === 'complete') finish();
      };
      try { pc.addEventListener('icegatheringstatechange', onChange); } catch {}
      const timeoutMs = (this.iceGatheringTimeoutMs && this.iceGatheringTimeoutMs > 0) ? this.iceGatheringTimeoutMs : 2500;
      setTimeout(finish, timeoutMs);
    }));

    return {
      pc,
      get dc() { return dc; },
      async createOfferSdp() {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await waitForIceGathering();
        return (pc.localDescription ? pc.localDescription.sdp : offer.sdp) || '';
      },
      async acceptOfferAndCreateAnswerSdp(offerSdp) {
        await pc.setRemoteDescription({ type: 'offer', sdp: offerSdp });
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await waitForIceGathering();
        return (pc.localDescription ? pc.localDescription.sdp : answer.sdp) || '';
      },
      async applyAnswerSdp(answerSdp) {
        await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });
        try {
          await wasmEngine.apply_answer(answerSdp);
        } catch (e) {
          console.warn('[ZeroMesh] apply_answer error:', e);
        }
      },
      close() {
        try { if (dc) dc.close(); } catch {}
        try { pc.close(); } catch {}
        try { wasmEngine.mark_closed(); } catch {}
      }
    };
  }

  /**
   * @param {string|null|undefined} secretHex
   * @returns {Promise<void>}
   */
  async _stageNewInvite(secretHex) {
    if (this._stagingInvite) return;
    const wasmMod = this.wasmMod;
    const hostSecret = this.hostSecret;
    if (!wasmMod || !hostSecret) return;
    const cryptoSession = this.cryptoSession;
    if (!cryptoSession) return;
    this._stagingInvite = true;
    try {
      // Tear down any previous pending offer before creating a new one.
      if (this.pendingBridge && typeof this.pendingBridge.close === 'function') {
        try { this.pendingBridge.close(); } catch {}
      }
      this.pendingBridge = null;
      this.pendingEngine = null;
      this._stagedInviteAt = 0;

      const pendingEngine = new wasmMod.WasmWebRtcEngine();
      this.pendingEngine = pendingEngine;
      const bridge = this._attachBrowserWebRtc(pendingEngine, true, this.iceServers);
      this.pendingBridge = bridge;
      // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
      const sdpOffer = await bridge.createOfferSdp();
      const myPeerId = this.peerId || '';
      const inviteUuid = `inv-${myPeerId}-${Date.now().toString(36)}`;

      const secretBytes = this.hexToBytes(hostSecret);
      if (!secretBytes) {
        console.error('[ZeroMesh] Invalid hostSecret for invite staging:', hostSecret);
        if (this.pendingBridge && typeof this.pendingBridge.close === 'function') {
          try { this.pendingBridge.close(); } catch {}
        }
        this.pendingBridge = null;
        this.pendingEngine = null;
        this._stagedInviteAt = 0;
        return;
      }
      const token = wasmMod.WasmCryptoSession.compute_hmac_hex(secretBytes, inviteUuid);
      const invite = {
        do_id: this.roomId,
        invite_uuid: inviteUuid,
        token: token,
        sdp_offer: { sdp: sdpOffer },
        host_public_key: Array.from(cryptoSession.x25519_public_key_bytes()),
        guest_private_key: null,
        host_peer_id: myPeerId,
        assigned_peer_id: 'peer-' + Math.random().toString(36).substring(2, 8),
        host_signing_key: Array.from(cryptoSession.ed25519_public_key_bytes())
      };

      let staged = false;
      if (this.hostWs && this.hostWs.readyState === WebSocket.OPEN) {
        this.hostWs.send(JSON.stringify({ invite }));
        this._stagedInviteAt = Date.now();
        staged = true;
      } else {
        // Fallback POST staging
        const stageResp = await fetch(`${this.workerOrigin}/stage/${encodeURIComponent(this.roomId)}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${secretHex}`
          },
          body: JSON.stringify({ invite })
        });
        if (stageResp && stageResp.ok) {
          this._stagedInviteAt = Date.now();
          staged = true;
        }
      }
      if (!staged) {
        // Staging did not succeed: tear down the half-staged engine so no
        // orphaned pending offer lingers and the heartbeat can retry.
        if (this.pendingBridge && typeof this.pendingBridge.close === 'function') {
          try { this.pendingBridge.close(); } catch {}
        }
        this.pendingBridge = null;
        this.pendingEngine = null;
        this._stagedInviteAt = 0;
      }
    } catch (e) {
      console.warn('[ZeroMesh] Failed staging new invite:', e);
      if (this.pendingBridge && typeof this.pendingBridge.close === 'function') {
        try { this.pendingBridge.close(); } catch {}
      }
      this.pendingBridge = null;
      this.pendingEngine = null;
      this._stagedInviteAt = 0;
    } finally {
      this._stagingInvite = false;
    }
  }

  /**
   * @param {string|null|undefined} secretHex
   * @returns {void}
   */
  _setupHostSocket(secretHex) {
    if (typeof WebSocket === 'undefined') return;
    try {
      // Browser WebSockets cannot send custom HTTP headers (e.g. X-Peer-Id),
      // so pass peer_id via the query string for host authentication.
      const wsUrl = this.workerOrigin.replace(/^http/, 'ws')
        + `/host/${encodeURIComponent(this.roomId)}`
        + `?secret=${encodeURIComponent(secretHex || '')}`
        + `&peer_id=${encodeURIComponent(this.peerId || '')}`;
      this.hostWs = new WebSocket(wsUrl);

      this.hostWs.addEventListener('close', () => {
        if (this.isHost && !this._isAborted) {
          if (this._hostWsReconnectTimer) clearTimeout(this._hostWsReconnectTimer);
          this._hostWsReconnectTimer = setTimeout(() => {
            this._hostWsReconnectTimer = null;
            if (this.isHost && !this._isAborted) {
              this._setupHostSocket(secretHex);
            }
          }, 1500);
        }
      });

      this.hostWs.addEventListener('open', async () => {
        // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
        await this._stageNewInvite(secretHex);
      });

      this.hostWs.addEventListener('message', async (/** @type {MessageEvent} */ event) => {
        try {
          const drop = JSON.parse(event.data);
          const pendingEngine = this.pendingEngine;
          if (drop && drop.sealed_sdp_answer && pendingEngine && this.cryptoSession) {
            const joinerPubX = new Uint8Array(drop.joiner_public_key || []);
            const joinerPubEd = drop.joiner_signing_key ? new Uint8Array(drop.joiner_signing_key) : null;
            const answerSdp = this.cryptoSession.open_drop_sdp(
              drop.joiner_peer_id,
              joinerPubX,
              joinerPubEd,
              JSON.stringify(drop.sealed_sdp_answer)
            );
            if (this.pendingBridge) {
              // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
              await this.pendingBridge.applyAnswerSdp(answerSdp);
              if (this.activeBridges) {
                this.activeBridges.set(drop.joiner_peer_id, this.pendingBridge);
              }
            } else {
              // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
              await pendingEngine.apply_answer(answerSdp);
            }
            if (this.gameMesh) {
              this.gameMesh.register_peer(drop.joiner_peer_id, joinerPubX, pendingEngine);
            }
            this.pendingEngine = null;
            this.pendingBridge = null;
            this._stagedInviteAt = 0;

            // Greet newly connected joiner immediately before awaiting next invite ICE gathering
            const myPeerId = this.peerId || '';
            this.sendTo(drop.joiner_peer_id, Protocol.createHello(
              myPeerId,
              this.localMeta.name,
              this.localMeta.jacketColor,
              this.localMeta.coatName,
              this.localMeta
            ));

            // Replenish slot in dead drop pool for the next joiner
            // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
            await this._stageNewInvite(secretHex);
          }
        } catch (err) {
          console.warn('[ZeroMesh] Error processing incoming drop on host WS:', err);
          if (this.pendingBridge && typeof this.pendingBridge.close === 'function') {
            try { this.pendingBridge.close(); } catch {}
          }
          this.pendingBridge = null;
          this.pendingEngine = null;
          this._stagedInviteAt = 0;
          if (this.isHost && !this._isAborted) {
            // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
            await this._stageNewInvite(secretHex);
          }
        }
      });
    } catch (e) {
      console.warn('[ZeroMesh] Host socket connection warning:', e);
    }
  }

  /**
   * @param {WasmMeshTopology} mesh
   * @returns {void}
   */
  _wireMeshCallbacks(mesh) {
    if (!mesh) return;

    mesh.set_on_state((/** @type {PeerId} */ originPeerId, /** @type {string} */ topic, /** @type {Uint8Array} */ payloadBytes) => {
      if (topic === 'game_packet') {
        try {
          const str = new TextDecoder().decode(payloadBytes);
          const packet = /** @type {WirePacket} */ (JSON.parse(str));
          this.handlePacket(originPeerId, packet);
        } catch (e) {
          console.warn('[ZeroMesh] Error parsing state packet:', e);
        }
      } else if (topic === 'proximity_invite') {
        this._handleProximityInvite(originPeerId, payloadBytes);
      } else if (topic === 'proximity_drop') {
        this._handleProximityDrop(originPeerId, payloadBytes);
      }
    });

    mesh.set_on_peer_joined((/** @type {PeerId} */ peerId) => {
      this.meshPeerIds.add(peerId);
      this._clearJoinConnectTimer();
      if (this._joinRetryTimer) {
        try { clearTimeout(this._joinRetryTimer); } catch {}
        this._joinRetryTimer = null;
      }
      this._sendNpcSnapshotTo(peerId);
      const myPeerId = this.peerId || '';
      this.broadcast(Protocol.createHello(
        myPeerId,
        this.localMeta.name,
        this.localMeta.jacketColor,
        this.localMeta.coatName,
        this.localMeta
      ));
    });

    mesh.set_on_peer_left((/** @type {PeerId} */ peerId) => {
      this._removePeer(peerId);
    });
    this._startStalenessSweep();
  }

  /**
   * Idempotently tears down a departed peer and notifies the game layer.
   * @param {PeerId} peerId
   * @returns {void}
   */
  _removePeer(peerId) {
    if (!peerId) return;
    if (!this.remotePeers.has(peerId) && !this.meshPeerIds.has(peerId)) return;

    this.meshPeerIds.delete(peerId);
    this.remotePeers.delete(peerId);

    const bridge = this.activeBridges?.get?.(peerId);
    if (bridge && typeof bridge.close === 'function') {
      try { bridge.close(); } catch { /* ignore */ }
    }
    this.activeBridges?.delete?.(peerId);

    const proxBridge = this.activeProximityBridges?.get?.(peerId);
    if (proxBridge && typeof proxBridge.close === 'function') {
      try { proxBridge.close(); } catch { /* ignore */ }
    }
    this.activeProximityBridges?.delete?.(peerId);

    const pendingProx = this.pendingProximityEngines?.get?.(peerId);
    if (pendingProx) {
      if (pendingProx.bridge && typeof pendingProx.bridge.close === 'function') {
        try { pendingProx.bridge.close(); } catch { /* ignore */ }
      }
      this.pendingProximityEngines.delete(peerId);
    }

    try { /** @type {any} */ (this.gameMesh)?.remove_peer?.(peerId); } catch { /* ignore */ }
    try { /** @type {any} */ (this.proximityMesh)?.remove_peer?.(peerId); } catch { /* ignore */ }

    if (typeof this.onPeerLeave === 'function') {
      this.onPeerLeave(peerId);
    }

    // Coordinator failover: if this peer is now the elected NPC coordinator but
    // holds no NPCs (e.g. the previous coordinator departed), assume spawning
    // authority exactly once. The re-entrancy guard prevents recursive
    // invocation when _removePeer is triggered for peers that were never
    // coordinators.
    if (!this._assumingNpcAuthority && this.isNpcCoordinator() && this.activeNpcs.size === 0) {
      this._assumingNpcAuthority = true;
      try {
        this.initNpcSpawner();
      } catch (e) {
        console.warn('[ZeroMesh] Failed to assume NPC spawning authority:', e);
      } finally {
        this._assumingNpcAuthority = false;
      }
    }

    if (!this.isHost && this.meshPeerIds.size === 0 && !this._isAborted) {
      if (this._renegotiateTimer) clearTimeout(this._renegotiateTimer);
      const jitterMs = 400 + Math.floor(Math.random() * 600);
      this._renegotiateTimer = setTimeout(() => {
        this._renegotiateTimer = null;
        if (!this._isAborted && !this.isHost && this.meshPeerIds.size === 0) {
          this._connectLiveMesh().catch(() => {});
        }
      }, jitterMs);
    }
  }

  /**
   * @returns {void}
   */
  _startStalenessSweep() {
    this._stopStalenessSweep();
    this._stalenessInterval = setInterval(() => {
      const now = Date.now();
      for (const [peerId, peerData] of this.remotePeers.entries()) {
        if (peerData && typeof peerData.lastSeen === 'number' && now - peerData.lastSeen > 6000) {
          this._removePeer(peerId);
        }
      }
    }, 2000);
  }

  /**
   * @returns {void}
   */
  _stopStalenessSweep() {
    if (this._stalenessInterval) {
      clearInterval(this._stalenessInterval);
      this._stalenessInterval = null;
    }
  }

  /**
   * @returns {Promise<void>}
   */
  async _connectSimulatedMesh() {
    this.setStatus(NetStatus.CONNECTING);
    if (this._simulationHub) {
      const roomPeers = this._simulationHub.getPeers(this.roomId);
      if (roomPeers.length === 0) {
        this.isHost = true;
        this.setStatus(NetStatus.HOSTING);
        this.initNpcSpawner();
      } else {
        this.isHost = false;
        this.setStatus(NetStatus.CONNECTED_PEER);
      }
      const myPeerId = this.peerId || '';
      this._simulationHub.register(this.roomId, myPeerId, this);
    } else {
      this.isHost = true;
      this.setStatus(NetStatus.HOSTING);
      this.initNpcSpawner();
    }
  }

  /**
   * @returns {boolean}
   */
  isNpcCoordinator() {
    return Boolean(this.isHost);
  }

  /**
   * Send the current authoritative NPC snapshot to a newly joined peer.
   * @param {PeerId} peerId
   * @returns {void}
   */
  _sendNpcSnapshotTo(peerId) {
    if (this.isNpcCoordinator() && this.activeNpcs.size > 0) {
      this.sendTo(peerId, {
        type: 'NPC_SNAPSHOT',
        npcs: this.npcCoordinator.getSnapshot(),
        serverTime: Date.now()
      });
    }
  }

  /**
   * @returns {void}
   */
  initNpcSpawner() {
    this.npcCoordinator.initSpawner();
    // Seed host must populate its own game layer locally: emit the snapshot
    // to onNpcSnapshot so the local game spawns the pre-warmed NPCs.
    if (typeof this.onNpcSnapshot === 'function' && this.activeNpcs.size > 0) {
      const snapshot = this.npcCoordinator.getSnapshot();
      this.onNpcSnapshot(snapshot, Date.now());
    }
  }

  /**
   * @returns {ActiveNpc|null}
   */
  spawnNpc() {
    return this.npcCoordinator.spawnNpc();
  }

  /**
   * @param {string} id
   * @returns {void}
   */
  despawnNpc(id) {
    return this.npcCoordinator.despawnNpc(id);
  }

  /**
   * @returns {void}
   */
  stopNpcSpawner() {
    return this.npcCoordinator.stop();
  }

  /**
   * @param {WirePacket} packet
   * @returns {void}
   */
  broadcast(packet) {
    if (!packet) return;
    if (!packet.senderId) packet.senderId = this.peerId ?? undefined;
    if (this.gameMesh && typeof this.gameMesh.broadcast_state === 'function') {
      try {
        const json = typeof packet === 'string' ? packet : JSON.stringify(packet);
        const bytes = new TextEncoder().encode(json);
        this.gameMesh.broadcast_state('game_packet', bytes, 3);
      } catch (e) {
        console.warn('[ZeroMesh] Failed broadcast_state:', e);
      }
    }
    if (this._simulationHub) {
      const myPeerId = this.peerId || '';
      this._simulationHub.broadcast(this.roomId, myPeerId, packet);
    }
  }

  /**
   * @param {PeerId} targetPeerId
   * @param {WirePacket} packet
   * @returns {void}
   */
  sendTo(targetPeerId, packet) {
    if (!packet) return;
    if (!packet.senderId) packet.senderId = this.peerId ?? undefined;
    if (this.gameMesh && typeof this.gameMesh.send_direct_state === 'function') {
      try {
        const json = typeof packet === 'string' ? packet : JSON.stringify(packet);
        const bytes = new TextEncoder().encode(json);
        this.gameMesh.send_direct_state(targetPeerId, 'game_packet', bytes);
      } catch (e) {
        console.warn('[ZeroMesh] Failed send_direct_state:', e);
      }
    }
    if (this._simulationHub) {
      const myPeerId = this.peerId || '';
      this._simulationHub.sendTo(this.roomId, targetPeerId, myPeerId, packet);
    }
  }

  /**
   * @param {GetLocalStateFn} getLocalStateFn
   * @returns {void}
   */
  startSyncLoop(getLocalStateFn) {
    if (this.syncInterval) clearInterval(this.syncInterval);
    this._getLocalStateFn = getLocalStateFn;

    this.syncInterval = setInterval(() => {
      if (this.status !== NetStatus.HOSTING && this.status !== NetStatus.CONNECTED_PEER) return;

      const state = getLocalStateFn();
      if (!state || !state.owner || !state.dog) return;

      const myPeerId = this.peerId || '';
      const packet = Protocol.createSyncState(myPeerId, state.owner, state.dog);
      this.broadcast(packet);
    }, 1000 / this.syncHz);
  }

  /**
   * @returns {void}
   */
  stop() {
    if (this.syncInterval) clearInterval(this.syncInterval);
    this.syncInterval = null;
    this._getLocalStateFn = null;
    this.isHost = false;
    this._abortLifecycle();
    this._stopStalenessSweep();
    this._stopHostHeartbeat();
    this._clearReconnectTimers();
    this.stopNpcSpawner();
    if (this.hostWs) {
      try { this.hostWs.close(); } catch {}
      this.hostWs = null;
    }
    if (this.activeBridges) {
      for (const [_id, bridge] of this.activeBridges.entries()) {
        try { if (bridge && typeof bridge.close === 'function') bridge.close(); } catch {}
      }
      this.activeBridges.clear();
    }
    if (this.activeProximityBridges) {
      for (const [_id, bridge] of this.activeProximityBridges.entries()) {
        try { if (bridge && typeof bridge.close === 'function') bridge.close(); } catch {}
      }
      this.activeProximityBridges.clear();
    }
    if (this.pendingBridge && typeof this.pendingBridge.close === 'function') {
      try { this.pendingBridge.close(); } catch {}
      this.pendingBridge = null;
    }
    if (this.pendingProximityEngines) {
      for (const [_id, pending] of this.pendingProximityEngines.entries()) {
        if (pending && pending.bridge && typeof pending.bridge.close === 'function') {
          try { pending.bridge.close(); } catch {}
        }
      }
      this.pendingProximityEngines.clear();
    }
    this.remotePeers.clear();
    this.meshPeerIds.clear();
    this.cryptoSession = null;
    this.gameMesh = null;
    this.proximityMesh = null;
    this.hostSecret = null;
    this._role = null;
    this._roomSecret = null;
    this._matchRetries = 0;
    this._logPhase('idle');
    this.setStatus(NetStatus.OFFLINE);
  }

  /**
   * @param {PeerId} senderId
   * @param {WirePacket} packet
   * @returns {void}
   */
  handlePacket(senderId, packet) {
    if (!packet || typeof packet !== 'object') {
      try { packet = /** @type {WirePacket} */ (JSON.parse(String(packet))); } catch { return; }
    }
    if (senderId === this.peerId) return;

    switch (packet.type) {
      case PacketType.HELLO: {
        this.meshPeerIds.add(senderId);
        const extraMeta = (packet.extraMeta && typeof packet.extraMeta === 'object') ? packet.extraMeta : null;
        const extraDogName = (extraMeta && typeof extraMeta.dogName === 'string') ? extraMeta.dogName : null;
        /** @type {Partial<RemotePeerMeta>} */
        const meta = {
          name: packet.name || 'Walker',
          jacketColor: packet.jacketColor || '#1e3a8a',
          coatName: packet.dogCoatName || packet.coatName || 'Chocolate & Tan (Ziggy)',
          dogName: (typeof packet.dogName === 'string')
            ? packet.dogName
            : (extraDogName || 'Ziggy'),
          hasDog: (typeof packet.hasDog === 'boolean')
            ? packet.hasDog
            : ((typeof packet.dogName === 'string' && packet.dogName.length > 0) || Boolean(packet.dogCoatName)),
          hairStyle: packet.hairStyle,
          hairColor: packet.hairColor,
          pantsColor: packet.pantsColor,
          accessory: typeof packet.accessory === 'string' ? packet.accessory : 'NONE',
          skinTone: packet.skinTone,
          collarColor: packet.collarColor,
          personality: packet.personality || null
        };
        const peerData = this.ensureRemotePeer(senderId, meta);

        if (typeof this.onPeerJoin === 'function') {
          this.onPeerJoin(senderId, peerData.meta);
        }

        // Welcome back with localMeta and existing peer list
        const peersList = Array.from(this.remotePeers.entries())
          .filter(([id]) => id !== senderId)
          .map(([id, p]) => ({
            id,
            name: p.meta.name,
            jacketColor: p.meta.jacketColor,
            coatName: p.meta.coatName,
            accessory: p.meta.accessory
          }));

        this.sendTo(senderId, /** @type {WirePacket} */ (/** @type {unknown} */ (Protocol.createWelcome(
          this.peerId,
          this.localMeta,
          peersList
        ))));

        // If coordinator, send NPC snapshot
        this._sendNpcSnapshotTo(senderId);
        break;
      }

      case PacketType.WELCOME: {
        this.meshPeerIds.add(senderId);
        if (packet.hostMeta && typeof packet.hostMeta === 'object') {
          const hostMeta = /** @type {Partial<RemotePeerMeta>} */ (packet.hostMeta);
          const hostPeerData = this.ensureRemotePeer(senderId, hostMeta);
          if (typeof this.onPeerJoin === 'function') {
            this.onPeerJoin(senderId, hostPeerData.meta);
          }
        }
        if (Array.isArray(packet.peers)) {
          for (const p of packet.peers) {
            const peerId = typeof p === 'string' ? p : (typeof p?.id === 'string' ? p.id : null);
            /** @type {Partial<RemotePeerMeta>} */
            const meta = (typeof p === 'object' && p !== null) ? {
              name: typeof p.name === 'string' ? p.name : undefined,
              jacketColor: typeof p.jacketColor === 'string' ? p.jacketColor : undefined,
              coatName: typeof p.coatName === 'string' ? p.coatName : (typeof p.dogCoatName === 'string' ? p.dogCoatName : undefined),
              dogName: (typeof p.dogName === 'string') ? p.dogName : 'Ziggy',
              hasDog: (typeof p.hasDog === 'boolean')
                ? p.hasDog
                : ((typeof p.dogName === 'string' && p.dogName.length > 0) || Boolean(p.dogCoatName || p.coatName)),
              hairStyle: typeof p.hairStyle === 'string' ? p.hairStyle : undefined,
              hairColor: typeof p.hairColor === 'string' ? p.hairColor : undefined,
              pantsColor: typeof p.pantsColor === 'string' ? p.pantsColor : undefined,
              accessory: typeof p.accessory === 'string' ? p.accessory : undefined,
              skinTone: typeof p.skinTone === 'string' ? p.skinTone : undefined,
              collarColor: typeof p.collarColor === 'string' ? p.collarColor : undefined,
              personality: (p.personality && typeof p.personality === 'object') ? /** @type {import('./protocol.js').Personality} */ (p.personality) : null
            } : {};
            if (peerId && peerId !== this.peerId) {
              this.meshPeerIds.add(peerId);
              const peerData = this.ensureRemotePeer(peerId, meta);
              if (typeof this.onPeerJoin === 'function') {
                this.onPeerJoin(peerId, peerData.meta);
              }
            }
          }
        }
        this._sendNpcSnapshotTo(senderId);
        break;
      }

      case PacketType.SYNC_STATE: {
        let peerData = this.remotePeers.get(senderId);
        if (!peerData) {
          peerData = this.ensureRemotePeer(senderId, { name: 'Player' });
          if (typeof this.onPeerJoin === 'function') {
            this.onPeerJoin(senderId, peerData.meta);
          }
        }
        peerData.lastSeen = Date.now();

        /** @type {import('./network.js').InterpolatorSnapshot} */
        const ownerSnap = packet.owner || {
          x: Number(packet.ownerX) || 0,
          y: Number(packet.ownerY) || 0,
          vx: Number(packet.ownerVx) || 0,
          vy: Number(packet.ownerVy) || 0,
          angle: Number(packet.ownerAngle) || 0,
          isMoving: Boolean(packet.isMoving),
          isLeashed: Boolean(packet.isLeashed)
        };

        /** @type {import('./network.js').InterpolatorSnapshot} */
        const dogSnap = packet.dog || {
          x: Number(packet.dogX) || 0,
          y: Number(packet.dogY) || 0,
          vx: Number(packet.dogVx) || 0,
          vy: Number(packet.dogVy) || 0,
          angle: Number(packet.dogAngle) || 0,
          state: typeof packet.dogState === 'string' ? packet.dogState : 'FOLLOWING',
          emoteBubble: typeof packet.dogEmoteBubble === 'string' ? packet.dogEmoteBubble : null
        };

        if (peerData.ownerInterpolator) {
          peerData.ownerInterpolator.setTarget(/** @type {import('./network.js').InterpolatorSnapshot} */ (ownerSnap));
        }
        if (peerData.dogInterpolator) {
          peerData.dogInterpolator.setTarget(/** @type {import('./network.js').InterpolatorSnapshot} */ (dogSnap));
        }
        break;
      }

      case PacketType.PEER_LEFT: {
        const leavingId = typeof packet.peerId === 'string' ? packet.peerId : senderId;
        this._removePeer(leavingId);
        break;
      }

      case PacketType.BALL_THROWN: {
        if (typeof this.onBallThrown === 'function') {
          this.onBallThrown(packet);
        }
        break;
      }

      case PacketType.BALL_SYNC: {
        if (typeof this.onBallSync === 'function') {
          this.onBallSync(packet);
        }
        break;
      }

      case 'profile_update': {
        /** @type {Partial<RemotePeerMeta>} */
        const metaUpdate = {};
        if (typeof packet.dogName === 'string') metaUpdate.dogName = packet.dogName;
        if (typeof packet.hasDog === 'boolean') metaUpdate.hasDog = packet.hasDog;
        this.ensureRemotePeer(senderId, metaUpdate);
        if (typeof this.onProfileUpdate === 'function') {
          this.onProfileUpdate(senderId, packet);
        }
        break;
      }

      case PacketType.POOP_DROPPED: {
        if (typeof this.onPoopDropped === 'function') {
          this.onPoopDropped(packet);
        }
        break;
      }

      case PacketType.POOP_CLEANED: {
        if (typeof this.onPoopCleaned === 'function') {
          this.onPoopCleaned(packet);
        }
        break;
      }

      case PacketType.STICK_PICKUP: {
        if (typeof this.onStickPickup === 'function') {
          this.onStickPickup(packet);
        }
        break;
      }

      case PacketType.STICK_DROP: {
        if (typeof this.onStickDrop === 'function') {
          this.onStickDrop(packet);
        }
        break;
      }

      case PacketType.BARK: {
        if (typeof this.onBark === 'function') {
          this.onBark(typeof packet.dogId === 'string' ? packet.dogId : senderId);
        }
        break;
      }

      case PacketType.PET: {
        if (typeof this.onPet === 'function') {
          this.onPet(typeof packet.dogId === 'string' ? packet.dogId : senderId);
        }
        break;
      }

      case PacketType.WHISTLE: {
        if (typeof this.onWhistle === 'function') {
          this.onWhistle(senderId);
        }
        break;
      }

      case PacketType.EMOTE: {
        if (typeof this.onEmote === 'function') {
          this.onEmote(senderId, typeof packet.emote === 'string' ? packet.emote : '');
        }
        break;
      }

      case PacketType.CHAT_MESSAGE: {
        if (typeof this.onChatMessage === 'function') {
          this.onChatMessage(senderId, typeof packet.text === 'string' ? packet.text : '');
        }
        break;
      }

      case PacketType.PROXIMITY_CHAT:
      case 'PROXIMITY_CHAT': {
        if (typeof this.onProximityChat === 'function') {
          /** @type {ProximityChatPayload} */
          const payload = {
            senderId: packet.senderId || senderId,
            name: typeof packet.name === 'string' ? packet.name : 'Walker',
            text: typeof packet.text === 'string' ? packet.text : ''
          };
          if (typeof packet.messageUuid === 'string') payload.messageUuid = packet.messageUuid;
          if (typeof packet.x === 'number') payload.x = packet.x;
          if (typeof packet.y === 'number') payload.y = packet.y;
          if (Array.isArray(packet.clusterPeers)) {
            payload.clusterPeers = packet.clusterPeers.filter((/** @type {unknown} */ id) => typeof id === 'string');
          }
          this.onProximityChat(payload);
        }
        break;
      }

      case 'PROXIMITY_BURN_MSG':
      case PacketType.PROXIMITY_BURN_MSG: {
        if (typeof this.onProximityBurnMessage === 'function' && typeof packet.messageUuid === 'string') {
          this.onProximityBurnMessage(packet.messageUuid);
        }
        break;
      }

      case 'PROXIMITY_BURN_ALL':
      case PacketType.PROXIMITY_BURN_ALL: {
        if (typeof this.onProximityBurnSession === 'function') {
          this.onProximityBurnSession();
        }
        break;
      }

      case 'NPC_SNAPSHOT': {
        const npcs = Array.isArray(packet.npcs) ? packet.npcs : [];
        const serverTime = typeof packet.serverTime === 'number' ? packet.serverTime : Date.now();
        // Advance the local clock to the authoritative server time *before*
        // handing the snapshot to the game layer so NPC interpolation is
        // anchored to the same timeline.
        this.updateServerClock(serverTime);
        if (typeof this.onNpcSnapshot === 'function') {
          this.onNpcSnapshot(npcs, serverTime);
        }
        break;
      }

      case 'NPC_SPAWN': {
        if (typeof this.onNpcSpawn === 'function') {
          const npc = (packet.npc && typeof packet.npc === 'object') ? packet.npc : packet;
          this.onNpcSpawn(npc);
        }
        break;
      }

      case 'NPC_DESPAWN': {
        if (typeof this.onNpcDespawn === 'function' && typeof packet.id === 'string') {
          this.onNpcDespawn(packet.id);
        }
        break;
      }

      default:
        break;
    }
  }

  // Dual-Mesh Proximity Chat
  /**
   * @param {Array<PeerId>} clusterPeerIds
   * @returns {Promise<void>}
   */
  async syncProximityCluster(clusterPeerIds) {
    if (!this.wasmMod) return;
    const nextSet = new Set(clusterPeerIds || []);
    const joined = [...nextSet].filter(id => !this.activeClusterPeerIds.has(id));
    const left = [...this.activeClusterPeerIds].filter(id => !nextSet.has(id));
    this.activeClusterPeerIds = nextSet;

    // For joining peers: send proximity offer if deterministic initiator (localId < remoteId)
    for (const remoteId of joined) {
      if ((this.peerId || '') < remoteId) {
        const wasmMod = this.wasmMod;
        const proximityMesh = this.proximityMesh;
        if (wasmMod && proximityMesh && typeof window !== 'undefined' && window.RTCPeerConnection) {
          try {
            const engine = new this.wasmMod.WasmWebRtcEngine();
            const bridge = this._attachBrowserWebRtc(engine, true, this.iceServers);
            if (this.pendingProximityEngines) {
              this.pendingProximityEngines.set(remoteId, { engine, bridge });
            }
            // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
            const sdpOffer = await bridge.createOfferSdp();
            const myPeerId = this.peerId || '';
            const inviteBytes = new TextEncoder().encode(JSON.stringify({
              initiator: myPeerId,
              sdpOffer,
              pubKey: Array.from(proximityMesh.local_public_key()),
              timestamp: Date.now()
            }));
            if (this.gameMesh && typeof this.gameMesh.send_direct_state === 'function') {
              this.gameMesh.send_direct_state(remoteId, 'proximity_invite', inviteBytes);
            }
          } catch (e) {
            console.warn('[ZeroMesh] Live proximity offer error:', e);
          }
        } else {
          const myPeerId = this.peerId || '';
          const inviteBytes = new TextEncoder().encode(JSON.stringify({
            initiator: myPeerId,
            timestamp: Date.now()
          }));
          if (this.gameMesh && typeof this.gameMesh.send_direct_state === 'function') {
            this.gameMesh.send_direct_state(remoteId, 'proximity_invite', inviteBytes);
          }
        }
      }
    }

    // For departing peers: tear down proximity link
    for (const remoteId of left) {
      if (this.pendingProximityEngines && this.pendingProximityEngines.has(remoteId)) {
        const pending = this.pendingProximityEngines.get(remoteId);
        if (pending && pending.bridge && typeof pending.bridge.close === 'function') {
          try { pending.bridge.close(); } catch {}
        }
        this.pendingProximityEngines.delete(remoteId);
      }
      if (this.activeProximityBridges && this.activeProximityBridges.has(remoteId)) {
        const activeBridge = this.activeProximityBridges.get(remoteId);
        if (activeBridge) {
          try { activeBridge.close(); } catch {}
        }
        this.activeProximityBridges.delete(remoteId);
      }
      if (this.proximityMesh && typeof this.proximityMesh.remove_peer === 'function') {
        try { this.proximityMesh.remove_peer(remoteId); } catch {}
      }
    }
  }

  /**
   * @param {PeerId} originPeerId
   * @param {Uint8Array|string} payloadBytes
   * @returns {Promise<void>}
   */
  async _handleProximityInvite(originPeerId, payloadBytes) {
    /** @type {Record<string, unknown>} */
    let payload = {};
    try {
      const decoded = typeof payloadBytes === 'string' ? payloadBytes : new TextDecoder().decode(payloadBytes);
      payload = JSON.parse(decoded);
    } catch (e) {
      console.warn('[ZeroMesh] Failed decoding proximity invite:', e);
    }

    const wasmMod = this.wasmMod;
    const proximityMesh = this.proximityMesh;
    if (typeof payload.sdpOffer === 'string' && wasmMod && proximityMesh) {
      try {
        const engine = new wasmMod.WasmWebRtcEngine();
        const bridge = this._attachBrowserWebRtc(engine, false, this.iceServers);
        // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
        const answerSdp = await bridge.acceptOfferAndCreateAnswerSdp(payload.sdpOffer);
        const pubKeyBytes = Array.isArray(payload.pubKey) ? new Uint8Array(payload.pubKey) : new Uint8Array(32);
        proximityMesh.register_peer(originPeerId, pubKeyBytes, engine);
        if (this.activeProximityBridges) {
          this.activeProximityBridges.set(originPeerId, bridge);
        }
        const myPeerId = this.peerId || '';
        const dropBytes = new TextEncoder().encode(JSON.stringify({
          responder: myPeerId,
          sdpAnswer: answerSdp,
          pubKey: Array.from(proximityMesh.local_public_key()),
          timestamp: Date.now()
        }));
        if (this.gameMesh && typeof this.gameMesh.send_direct_state === 'function') {
          this.gameMesh.send_direct_state(originPeerId, 'proximity_drop', dropBytes);
        }
        return;
      } catch (e) {
        console.warn('[ZeroMesh] Error answering proximity invite:', e);
      }
    }

    const myPeerId = this.peerId || '';
    const dropBytes = new TextEncoder().encode(JSON.stringify({
      responder: myPeerId,
      timestamp: Date.now()
    }));
    if (this.gameMesh && typeof this.gameMesh.send_direct_state === 'function') {
      this.gameMesh.send_direct_state(originPeerId, 'proximity_drop', dropBytes);
    }
  }

  /**
   * @param {PeerId} originPeerId
   * @param {Uint8Array|string} payloadBytes
   * @returns {Promise<void>}
   */
  async _handleProximityDrop(originPeerId, payloadBytes) {
    /** @type {Record<string, unknown>} */
    let payload = {};
    try {
      const decoded = typeof payloadBytes === 'string' ? payloadBytes : new TextDecoder().decode(payloadBytes);
      payload = JSON.parse(decoded);
    } catch (e) {
      console.warn('[ZeroMesh] Failed decoding proximity drop:', e);
    }

    if (typeof payload.sdpAnswer === 'string' && this.pendingProximityEngines && this.pendingProximityEngines.has(originPeerId)) {
      try {
        const pending = this.pendingProximityEngines.get(originPeerId);
        const engine = /** @type {WasmWebRtcEngine | null | undefined} */ (pending && pending.engine ? pending.engine : pending);
        const bridge = pending && pending.bridge ? pending.bridge : null;
        if (bridge) {
          // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
          await bridge.applyAnswerSdp(payload.sdpAnswer);
          if (this.activeProximityBridges) {
            this.activeProximityBridges.set(originPeerId, bridge);
          }
        } else if (engine && typeof engine.apply_answer === 'function') {
          // eslint-disable-next-line no-await-in-loop -- sequential handshake; ordering is protocol-critical
          await engine.apply_answer(payload.sdpAnswer);
        }
        if (this.proximityMesh && engine) {
          const pubKeyBytes = Array.isArray(payload.pubKey) ? new Uint8Array(payload.pubKey) : new Uint8Array(32);
          this.proximityMesh.register_peer(originPeerId, pubKeyBytes, engine);
        }
      } catch (e) {
        console.warn('[ZeroMesh] Failed applying proximity answer:', e);
      } finally {
        this.pendingProximityEngines.delete(originPeerId);
      }
    }
  }

  /**
   * @param {string} text
   * @param {Array<PeerId>} peers
   * @returns {void}
   */
  /**
   * @param {string} text
   * @param {string[]} peers
   * @param {string|null} [messageUuid]
   * @returns {void}
   */
  sendProximityChat(text, peers, messageUuid = null) {
    if (!text) return;
    let _sentLive = false;
    if (this.proximityMesh && typeof this.proximityMesh.peer_count === 'function' && this.proximityMesh.peer_count() > 0) {
      try {
        const payload = messageUuid ? JSON.stringify({ type: 'PROXIMITY_CHAT', messageUuid, text }) : text;
        this.proximityMesh.broadcast_chat(payload);
        _sentLive = true;
      } catch (e) {
        console.warn('[ZeroMesh] Proximity broadcast_chat failed:', e);
      }
    }

    if (!_sentLive) {
      if (this.gameMesh && typeof this.gameMesh.send_direct_state === 'function' && Array.isArray(peers) && peers.length > 0) {
        const chatPacket = Protocol.createProximityChat(this.peerId, this.localMeta.name, text, 0, 0, peers, messageUuid);
        const bytes = new TextEncoder().encode(JSON.stringify(chatPacket));
        for (const peerId of peers) {
          try {
            this.gameMesh.send_direct_state(peerId, 'game_packet', bytes);
          } catch (e) {
            console.warn(`[ZeroMesh] Failed sending direct proximity chat packet to ${peerId}:`, e);
          }
        }
      }
    }

    // Simulation / local fallback
    if (this._simulationHub) {
      const myPeerId = this.peerId || '';
      this._simulationHub.broadcastProximityChat(this.roomId, myPeerId, this.localMeta.name, text, peers);
    }
  }

  /**
   * @param {string} messageUuid
   * @returns {void}
   */
  burnProximityMessage(messageUuid) {
    if (!messageUuid) return;
    const myPeerId = this.peerId || '';
    const packet = {
      type: 'PROXIMITY_BURN_MSG',
      messageUuid,
      senderId: myPeerId
    };
    const jsonStr = JSON.stringify(packet);
    const bytes = new TextEncoder().encode(jsonStr);

    let _sentLive = false;
    if (this.proximityMesh && typeof this.proximityMesh.peer_count === 'function' && this.proximityMesh.peer_count() > 0) {
      try {
        if (typeof this.proximityMesh.broadcast_chat === 'function') {
          this.proximityMesh.broadcast_chat(jsonStr);
          _sentLive = true;
        }
      } catch (e) {
        console.warn('[ZeroMesh] Proximity burn message broadcast failed:', e);
      }
    }

    if (!_sentLive && this.gameMesh && typeof this.gameMesh.send_direct_state === 'function') {
      const targets = this.meshPeerIds && this.meshPeerIds.size > 0
        ? Array.from(this.meshPeerIds)
        : Array.from(this.remotePeers.keys());
      for (const peerId of targets) {
        try {
          this.gameMesh.send_direct_state(peerId, 'game_packet', bytes);
        } catch (e) {
          console.warn(`[ZeroMesh] Failed sending direct burn packet to ${peerId}:`, e);
        }
      }
    }
  }

  /**
   * @returns {void}
   */
  burnProximitySession() {
    const myPeerId = this.peerId || '';
    const packet = {
      type: 'PROXIMITY_BURN_ALL',
      senderId: myPeerId
    };
    const jsonStr = JSON.stringify(packet);
    const bytes = new TextEncoder().encode(jsonStr);

    let _sentLive = false;
    if (this.proximityMesh && typeof this.proximityMesh.peer_count === 'function' && this.proximityMesh.peer_count() > 0) {
      try {
        if (typeof this.proximityMesh.broadcast_chat === 'function') {
          this.proximityMesh.broadcast_chat(jsonStr);
          _sentLive = true;
        }
      } catch (e) {
        console.warn('[ZeroMesh] Proximity burn session broadcast failed:', e);
      }
    }

    if (this.gameMesh && typeof this.gameMesh.send_direct_state === 'function') {
      const targets = this.meshPeerIds && this.meshPeerIds.size > 0
        ? Array.from(this.meshPeerIds)
        : Array.from(this.remotePeers.keys());
      for (const peerId of targets) {
        try {
          this.gameMesh.send_direct_state(peerId, 'game_packet', bytes);
        } catch (e) {
          console.warn(`[ZeroMesh] Failed sending direct burn session packet to ${peerId}:`, e);
        }
      }
    }
  }

  /**
   * @returns {void}
   */
  broadcastLeave() {
    const myPeerId = this.peerId || '';
    const packet = {
      type: PacketType.PEER_LEFT,
      peerId: myPeerId,
      senderId: myPeerId
    };
    this.broadcast(packet);
  }

  /**
   * @param {string} newRoomId
   * @returns {Promise<void>}
   */
  async switchRoom(newRoomId) {
    if (!newRoomId || newRoomId === this.roomId) return;
    const savedGetLocalStateFn = this._getLocalStateFn;

    // 1. Broadcast peer departure to current room peers
    try {
      this.broadcastLeave();
    } catch {}

    // 2. Tear down current room network channels & bridges
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
      this.syncInterval = null;
    /** @type {GetLocalStateFn|null} */
    this._getLocalStateFn = null;
    }
    this._abortLifecycle();
    this._stopStalenessSweep();
    this._stopHostHeartbeat();
    this._clearReconnectTimers();
    this.stopNpcSpawner();

    if (this.hostWs) {
      try { this.hostWs.close(); } catch {}
      this.hostWs = null;
    }
    if (this.activeBridges) {
      for (const [_id, bridge] of this.activeBridges.entries()) {
        try { if (bridge && typeof bridge.close === 'function') bridge.close(); } catch {}
      }
      this.activeBridges.clear();
    }
    if (this.activeProximityBridges) {
      for (const [_id, bridge] of this.activeProximityBridges.entries()) {
        try { if (bridge && typeof bridge.close === 'function') bridge.close(); } catch {}
      }
      this.activeProximityBridges.clear();
    }
    if (this.pendingBridge && typeof this.pendingBridge.close === 'function') {
      try { this.pendingBridge.close(); } catch {}
      this.pendingBridge = null;
    }
    if (this.pendingProximityEngines) {
      for (const [_id, pending] of this.pendingProximityEngines.entries()) {
        if (pending && pending.bridge && typeof pending.bridge.close === 'function') {
          try { pending.bridge.close(); } catch {}
        }
      }
      this.pendingProximityEngines.clear();
    }

    // 3. Reset peer tracking collections
    this.remotePeers.clear();
    this.meshPeerIds.clear();
    this.activeNpcs.clear();
    this.activeClusterPeerIds.clear();
    this.isHost = false;
    this.cryptoSession = null;
    this.gameMesh = null;
    this.proximityMesh = null;
    this.hostSecret = null;
    this._role = null;
    this._roomSecret = null;
    this._matchRetries = 0;

    // 4. Update roomId and connect to new room
    this.roomId = newRoomId;
    this.npcPaths = /** @type {any} */ (getNpcPathsForZone(newRoomId));
    this.npcCoordinator.setNpcPaths(this.npcPaths);
    const result = await this.connect(newRoomId);
    if (savedGetLocalStateFn) {
      this.startSyncLoop(savedGetLocalStateFn);
    }
    return result;
  }

  /**
   * @param {number} serverTime
   * @returns {void}
   */
  updateServerClock(serverTime) {
    if (typeof serverTime === 'number' && !isNaN(serverTime)) {
      this.serverClockOffset = serverTime - Date.now();
    }
  }

  /**
   * @returns {number}
   */
  getServerTime() {
    return Date.now() + (this.serverClockOffset || 0);
  }
}
