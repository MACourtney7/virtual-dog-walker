// @ts-check

/**
 * @typedef {import('../types/network').PeerId} PeerId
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
 * @property {boolean} [hasDog]
 * @property {string} [hairStyle]
 * @property {string} [hairColor]
 * @property {string} [pantsColor]
 * @property {string} [accessory]
 * @property {string} [skinTone]
 * @property {string} [collarColor]
 * @property {string} [dogCoat]
 * @property {string} [dogCoatName]
 * @property {import('./protocol.js').Personality | null} personality
 */

/**
 * @typedef {Object} RemotePeerData
 * @property {EntityInterpolator} ownerInterpolator
 * @property {EntityInterpolator} dogInterpolator
 * @property {RemotePeerMeta} meta
 */

/**
 * @typedef {Object} InterpolatorSnapshot
 * @property {number} x
 * @property {number} y
 * @property {number} [vx]
 * @property {number} [vy]
 * @property {number} angle
 * @property {boolean} [isMoving]
 * @property {boolean} [isLeashed]
 * @property {string} [state]
 * @property {string | null} [emoteBubble]
 */

/**
 * @typedef {{ id?: string; open?: boolean; destroyed?: boolean; disconnected?: boolean; on: (event: string, cb: (...args: unknown[]) => void) => void; connect: (id: string, opts?: Record<string, unknown>) => PeerJsConnection; reconnect?: () => void; destroy?: () => void }} PeerJsInstance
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
 *   owner?: InterpolatorSnapshot, dog?: InterpolatorSnapshot,
 *   peerName?: string, text?: string, x?: number, y?: number, z?: number,
 *   vx?: number, vy?: number, vz?: number, throwerId?: string,
 *   clusterPeers?: Array<string>, messageUuid?: string,
 *   npcs?: Array<Record<string, unknown>>, serverTime?: number,
 *   npc?: Record<string, unknown>, id?: string,
 *   sessionId?: string, initiatorId?: string, targetId?: string,
 *   initiatorName?: string, targetName?: string,
 *   emote?: string, timestamp?: number, dogId?: string
 * } & Record<string, unknown>} WirePacket
 */

/**
 * @typedef {{ peer: string; open?: boolean; on: (event: string, cb: (...args: unknown[]) => void) => void; send: (data: unknown) => void; close: () => void }} PeerJsConnection
 */

/**
 * @typedef {Window & { Peer?: new (...args: unknown[]) => PeerJsInstance }} PeerWindow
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
 * @param {Record<string, unknown>} packet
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
 * @param {Record<string, unknown>} packet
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
 * @param {string} [msg]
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
 * @param {Record<string, unknown>} [packet]
 * @returns {void}
 */

/**
 * @callback NpcSnapshotCallback
 * @param {Array<Record<string, unknown>>} npcs
 * @param {number} serverTime
 * @param {Record<string, unknown>} [packet]
 * @returns {void}
 */

/**
 * @callback GetLocalStateFn
 * @returns {{ owner: import('./protocol.js').OwnerSnapshot, dog: import('./protocol.js').DogSnapshot }|null}
 */

/**
 * @typedef {Object} NetworkAdapter
 * @property {string} [status]
 * @property {PeerId|null} [peerId]
 * @property {string|null} [roomId]
 * @property {boolean} [isHost]
 * @property {boolean} [isDedicatedServer]
 * @property {boolean} [isPartyKit]
 * @property {number} [serverClockOffset]
 * @property {LocalMeta} [localMeta]
 * @property {NpcSpawnCallback|null} [onNpcSpawn]
 * @property {NpcDespawnCallback|null} [onNpcDespawn]
 * @property {NpcSnapshotCallback|null} [onNpcSnapshot]
 * @property {(endpoint?: string, roomId?: string) => unknown} [connect]
 * @property {(roomId: string) => unknown} [joinRoom]
 * @property {(roomId: string) => Promise<void>} [switchRoom]
 * @property {() => void} [disconnect]
 * @property {() => void} [stop]
 * @property {(packet: WirePacket) => void} [broadcast]
 * @property {(peerId: PeerId, packet: WirePacket) => void} [sendTo]
 * @property {(serverTime: number) => void} [updateServerClock]
 * @property {() => number} [getServerTime]
 */
export const WSStatus = {
  DISCONNECTED: 'DISCONNECTED',
  CONNECTING: 'CONNECTING',
  CONNECTED: 'CONNECTED',
  ROOM_JOINED: 'ROOM_JOINED',
  RECONNECTING: 'RECONNECTING',
  ERROR: 'ERROR'
};
export { ZeroMeshNetworkManager as WebSocketNetworkManager };
import { ZeroMeshNetworkManager } from './zero_mesh_network.js';

export const NetStatus = {
  OFFLINE: 'OFFLINE',
  CONNECTING: 'CONNECTING',
  HOSTING: 'HOSTING',
  CONNECTED_PEER: 'CONNECTED_PEER',
  CONNECTED_SERVER: 'CONNECTED_SERVER',
  ERROR: 'ERROR'
};

export class EntityInterpolator {
  constructor() {
    /** @type {InterpolatorSnapshot|null} */
    this.target = null;
    /** @type {InterpolatorSnapshot|null} */
    this.current = null;
    this.lerpRate = 0.22;
  }

  /**
   * @param {InterpolatorSnapshot} snapshot
   * @returns {void}
   */
  setTarget(snapshot) {
    if (!this.current) {
      this.current = { ...snapshot };
    }
    for (const key of Object.keys(snapshot)) {
      if (key !== 'x' && key !== 'y' && key !== 'angle') {
        /** @type {any} */ (this.current)[key] = /** @type {any} */ (snapshot)[key];
      }
    }
    this.target = { ...snapshot };
  }

  /**
   * @param {number} dt
   * @returns {InterpolatorSnapshot|null}
   */
  update(dt) {
    if (!this.target || !this.current) return this.current;

    for (const key of Object.keys(this.target)) {
      if (key !== 'x' && key !== 'y' && key !== 'angle') {
        /** @type {any} */ (this.current)[key] = /** @type {any} */ (this.target)[key];
      }
    }

    const rate = 1 - Math.exp(-this.lerpRate * 60 * dt);
    this.current.x += (this.target.x - this.current.x) * rate;
    this.current.y += (this.target.y - this.current.y) * rate;
    this.current.vx = this.target.vx;
    this.current.vy = this.target.vy;

    // Angle shortest path interpolation
    let dAngle = this.target.angle - this.current.angle;
    while (dAngle > Math.PI) dAngle -= Math.PI * 2;
    while (dAngle < -Math.PI) dAngle += Math.PI * 2;
    this.current.angle += dAngle * rate;

    return this.current;
  }
}


export class NetworkManager extends ZeroMeshNetworkManager {
  constructor() {
    const urlParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
    super({ roomId: urlParams.get("room") || "the-downs" });
    this.isZeroMesh = true;
    this.isDedicatedServer = false;
    this.isPartyKit = false;
  }
}
