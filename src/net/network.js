// Universal Multiplayer Network Engine (Supporting Dedicated WebSocket Server & In-Browser PeerJS)
// @ts-check

import { PacketType, Protocol } from './protocol.js';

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

// PeerJS-based P2P Network Implementation
export class PeerNetworkManager {
  constructor() {
    /** @type {string} */
    this.status = NetStatus.OFFLINE;
    /** @type {PeerJsInstance | null} */
    this.peer = null;
    /** @type {PeerId|null} */
    this.peerId = null;
    /** @type {string|null} */
    this.roomId = null;
    this.isHost = false;
    this.isDedicatedServer = false;

    /** @type {LocalMeta} */
    this.localMeta = {
      name: 'Park Walker',
      jacketColor: '#1e3a8a',
      coatName: 'Chocolate & Tan (Ziggy)',
      dogName: 'Ziggy'
    };

    /** @type {Map<PeerId, PeerJsConnection>} */
    this.connections = new Map();
    /** @type {PeerJsConnection | null} */
    this.hostConnection = null;
    /** @type {Map<PeerId, RemotePeerData>} */
    this.remotePeers = new Map();

    /** @type {PeerJoinCallback|null} */
    this.onPeerJoin = null;
    /** @type {PeerLeaveCallback|null} */
    this.onPeerLeave = null;
    /** @type {BallThrownCallback|null} */
    this.onBallThrown = null;
    /** @type {BallSyncCallback|null} */
    this.onBallSync = null;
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

    this.serverClockOffset = 0;

    /** @type {ReturnType<typeof setInterval>|null} */
    this.syncInterval = null;
    this.syncHz = 16;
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

  /**
   * @param {string} newStatus
   * @param {string} [msg]
   * @returns {void}
   */
  setStatus(newStatus, msg = '') {
    this.status = newStatus;
    if (this.onStatusChange) {
      this.onStatusChange(newStatus, msg);
    }
  }

  /**
   * @returns {Promise<*>}
   */
  async ensurePeerJS() {
    if (/** @type {PeerWindow} */ (window).Peer) return /** @type {PeerWindow} */ (window).Peer;

    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
      script.async = true;
      script.addEventListener('load', () => {
        if (/** @type {PeerWindow} */ (window).Peer) resolve(/** @type {PeerWindow} */ (window).Peer);
        else reject(new Error('PeerJS failed to load'));
      });
      script.addEventListener('error', () => reject(new Error('Network error loading PeerJS CDN')));
      document.head.appendChild(script);
    });
  }

  /**
   * @returns {string}
   */
  generateRoomId() {
    const num = Math.floor(1000 + Math.random() * 9000);
    return `clifton-${num}`;
  }

  /**
   * @returns {string}
   */
  getShareUrl() {
    if (!this.roomId) return window.location.href;
    const url = new URL(window.location.href);
    url.searchParams.set('room', this.roomId);
    url.searchParams.set('p2p', '1');
    return url.toString();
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
        meta: {
          name: meta.name || 'Player',
          jacketColor: meta.jacketColor || '#14532d',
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
   * @param {string|null} [customRoomId]
   * @returns {Promise<void>}
   */
  async hostRoom(customRoomId = null) {
    try {
      this.setStatus(NetStatus.CONNECTING, 'Initializing PeerJS host...');
      await this.ensurePeerJS();

      this.roomId = customRoomId || this.generateRoomId();
      this.isHost = true;

      const PeerCtor = /** @type {NonNullable<PeerWindow['Peer']>} */ (/** @type {PeerWindow} */ (window).Peer);
      const peer = new PeerCtor(this.roomId, { debug: 1 });
      this.peer = peer;

      peer.on('open', (/** @type {unknown} */ id) => {
        this.peerId = /** @type {string} */ (id);
        this.setStatus(NetStatus.HOSTING, `Field hosted! Room: ${this.roomId}`);
      });

      peer.on('connection', (/** @type {unknown} */ conn) => {
        this.handleIncomingConnection(/** @type {PeerJsConnection} */ (conn));
      });

      peer.on('error', (/** @type {unknown} */ err) => {
        console.warn('PeerJS Host Error:', err);
        const errObj = /** @type {{ type?: string; message?: string }} */ (err);
        if (errObj.type === 'unavailable-id') {
          this.hostRoom(this.generateRoomId());
        } else {
          this.setStatus(NetStatus.ERROR, errObj.message);
        }
      });
    } catch (e) {
      console.error('Failed to host room:', e);
      this.setStatus(NetStatus.ERROR, 'Could not host room');
    }
  }

  /**
   * @param {string} roomId
   * @returns {Promise<void>}
   */
  async joinRoom(roomId) {
    try {
      this.setStatus(NetStatus.CONNECTING, `Connecting to field: ${roomId}...`);
      await this.ensurePeerJS();

      this.roomId = roomId;
      this.isHost = false;

      const PeerCtor = /** @type {NonNullable<PeerWindow['Peer']>} */ (/** @type {PeerWindow} */ (window).Peer);
      const peer = new PeerCtor({ debug: 1 });
      this.peer = peer;

      peer.on('open', (/** @type {unknown} */ id) => {
        this.peerId = /** @type {string} */ (id);
        const conn = peer.connect(roomId, { reliable: true });
        this.hostConnection = conn;

        conn.on('open', () => {
          this.setStatus(NetStatus.CONNECTED_PEER, `Joined field: ${roomId}`);
          conn.send(Protocol.createHello(
            this.peerId || '',
            this.localMeta.name,
            this.localMeta.jacketColor,
            this.localMeta.coatName,
            this.localMeta
          ));
        });

        conn.on('data', (/** @type {unknown} */ data) => {
          this.handlePacket(conn.peer, /** @type {WirePacket} */ (data));
        });

        conn.on('close', () => {
          this.setStatus(NetStatus.OFFLINE, 'Host closed connection');
          this.remotePeers.delete(roomId);
          if (this.onPeerLeave) this.onPeerLeave(roomId);
        });

        conn.on('error', (/** @type {unknown} */ err) => {
          console.warn('Connection error:', err);
          this.setStatus(NetStatus.ERROR, 'Connection failed');
        });
      });

      peer.on('error', (/** @type {unknown} */ err) => {
        console.warn('PeerJS Client Error:', err);
        const errObj = /** @type {{ type?: string; message?: string }} */ (err);
        this.setStatus(NetStatus.ERROR, errObj.message);
      });
    } catch (e) {
      console.error('Failed to join room:', e);
      this.setStatus(NetStatus.ERROR, 'Could not join room');
    }
  }

  /**
   * @param {PeerJsConnection} conn
   * @returns {void}
   */
  handleIncomingConnection(conn) {
    conn.on('open', () => {
      this.connections.set(conn.peer, conn);
    });

    conn.on('data', (/** @type {unknown} */ data) => {
      this.handlePacket(conn.peer, /** @type {WirePacket} */ (data));
    });

    conn.on('close', () => {
      this.connections.delete(conn.peer);
      this.remotePeers.delete(conn.peer);
      if (this.onPeerLeave) {
        this.onPeerLeave(conn.peer);
      }
      this.broadcast({ type: PacketType.PEER_LEFT, peerId: conn.peer });
    });
  }

  /**
   * @param {PeerId} senderId
   * @param {WirePacket} packet
   * @returns {void}
   */
  handlePacket(senderId, packet) {
    if (!packet || !packet.type) return;

    switch (packet.type) {
      case PacketType.HELLO: {
        const extraMeta = /** @type {Partial<RemotePeerMeta> | undefined} */ (packet.extraMeta);
        const meta = {
          name: typeof packet.name === 'string' ? packet.name : 'Visitor',
          jacketColor: typeof packet.jacketColor === 'string' ? packet.jacketColor : '#14532d',
          coatName: typeof packet.dogCoatName === 'string' ? packet.dogCoatName : 'Chocolate & Tan (Ziggy)',
          dogName: (typeof packet.dogName === 'string')
            ? packet.dogName
            : ((extraMeta && typeof extraMeta.dogName === 'string') ? extraMeta.dogName : 'Ziggy'),
          hasDog: (typeof packet.hasDog === 'boolean')
            ? packet.hasDog
            : ((typeof packet.dogName === 'string' && packet.dogName.length > 0) || typeof packet.dogCoatName === 'string'),
          hairStyle: typeof packet.hairStyle === 'string' ? packet.hairStyle : undefined,
          hairColor: typeof packet.hairColor === 'string' ? packet.hairColor : undefined,
          pantsColor: typeof packet.pantsColor === 'string' ? packet.pantsColor : undefined,
          skinTone: typeof packet.skinTone === 'string' ? packet.skinTone : undefined,
          collarColor: typeof packet.collarColor === 'string' ? packet.collarColor : undefined,
          personality: packet.personality || null
        };
        this.ensureRemotePeer(senderId, meta);
        if (this.onPeerJoin) this.onPeerJoin(senderId, meta);

        if (this.isHost) {
          const conn = this.connections.get(senderId);
          if (conn && conn.open) {
            const peersList = [];
            for (const [id, d] of this.remotePeers) {
              if (id !== senderId) peersList.push({ id, ...d.meta });
            }
            conn.send(Protocol.createWelcome(this.peerId || '', this.localMeta, peersList));
          }
          for (const [id, c] of this.connections) {
            if (id !== senderId && c.open) c.send(packet);
          }
        }
        break;
      }

      case PacketType.WELCOME: {
        const hostId = typeof packet.hostId === 'string' ? packet.hostId : senderId;
        const rawHostMeta = /** @type {Partial<RemotePeerMeta> | undefined} */ (packet.hostMeta);
        const hostMeta = rawHostMeta ? {
          name: typeof rawHostMeta.name === 'string' ? rawHostMeta.name : 'Host Walker',
          jacketColor: typeof rawHostMeta.jacketColor === 'string' ? rawHostMeta.jacketColor : '#1e3a8a',
          coatName: typeof rawHostMeta.coatName === 'string'
            ? rawHostMeta.coatName
            : (typeof rawHostMeta.dogCoatName === 'string' ? rawHostMeta.dogCoatName : 'Chocolate & Tan (Ziggy)'),
          dogName: (typeof rawHostMeta.dogName === 'string') ? rawHostMeta.dogName : 'Ziggy',
          hasDog: (typeof rawHostMeta.hasDog === 'boolean')
            ? rawHostMeta.hasDog
            : ((typeof rawHostMeta.dogName === 'string' && rawHostMeta.dogName.length > 0) || typeof rawHostMeta.dogCoatName === 'string' || typeof rawHostMeta.coatName === 'string'),
          hairStyle: typeof rawHostMeta.hairStyle === 'string' ? rawHostMeta.hairStyle : undefined,
          hairColor: typeof rawHostMeta.hairColor === 'string' ? rawHostMeta.hairColor : undefined,
          pantsColor: typeof rawHostMeta.pantsColor === 'string' ? rawHostMeta.pantsColor : undefined,
          skinTone: typeof rawHostMeta.skinTone === 'string' ? rawHostMeta.skinTone : undefined,
          collarColor: typeof rawHostMeta.collarColor === 'string' ? rawHostMeta.collarColor : undefined,
          personality: rawHostMeta.personality || null
        } : {
          name: 'Host Walker',
          jacketColor: '#1e3a8a',
          coatName: 'Chocolate & Tan (Ziggy)',
          dogName: 'Ziggy',
          personality: null
        };
        this.ensureRemotePeer(hostId, hostMeta);
        if (this.onPeerJoin) this.onPeerJoin(hostId, hostMeta);

        if (Array.isArray(packet.peers)) {
          for (const p of packet.peers) {
            const peerId = typeof p.id === 'string' ? p.id : '';
            if (peerId && peerId !== this.peerId) {
              const meta = {
                name: typeof p.name === 'string' ? p.name : 'Player',
                jacketColor: typeof p.jacketColor === 'string' ? p.jacketColor : '#14532d',
                coatName: typeof p.coatName === 'string'
                  ? p.coatName
                  : (typeof p.dogCoatName === 'string' ? p.dogCoatName : 'Chocolate & Tan (Ziggy)'),
                dogName: (typeof p.dogName === 'string') ? p.dogName : 'Ziggy',
                hasDog: (typeof p.hasDog === 'boolean')
                  ? p.hasDog
                  : ((typeof p.dogName === 'string' && p.dogName.length > 0) || typeof p.dogCoatName === 'string' || typeof p.coatName === 'string'),
                hairStyle: typeof p.hairStyle === 'string' ? p.hairStyle : undefined,
                hairColor: typeof p.hairColor === 'string' ? p.hairColor : undefined,
                pantsColor: typeof p.pantsColor === 'string' ? p.pantsColor : undefined,
                skinTone: typeof p.skinTone === 'string' ? p.skinTone : undefined,
                collarColor: typeof p.collarColor === 'string' ? p.collarColor : undefined,
                personality: /** @type {import('./protocol.js').Personality | null} */ (p.personality || null)
              };
              this.ensureRemotePeer(peerId, meta);
              if (this.onPeerJoin) this.onPeerJoin(peerId, meta);
            }
          }
        }
        break;
      }

      case PacketType.SYNC_STATE: {
        let peerData = this.remotePeers.get(senderId);
        if (!peerData) {
          peerData = this.ensureRemotePeer(senderId, { name: 'Player' });
          if (this.onPeerJoin) this.onPeerJoin(senderId, peerData.meta);
        }

        if (packet.owner) peerData.ownerInterpolator.setTarget(/** @type {InterpolatorSnapshot} */ (packet.owner));
        if (packet.dog) peerData.dogInterpolator.setTarget(/** @type {InterpolatorSnapshot} */ (packet.dog));

        if (this.isHost) {
          for (const [id, c] of this.connections) {
            if (id !== senderId && c.open) c.send(packet);
          }
        }
        break;
      }

      case PacketType.BALL_THROWN: {
        if (this.onBallThrown) this.onBallThrown(packet);
        if (this.isHost) this.relayToOthers(senderId, packet);
        break;
      }

      case PacketType.BALL_SYNC: {
        if (this.onBallSync) this.onBallSync(packet);
        break;
      }

      case PacketType.BARK: {
        if (this.onBark) this.onBark(senderId, packet);
        if (this.isHost) this.relayToOthers(senderId, packet);
        break;
      }

      case PacketType.PET: {
        if (this.onPet) this.onPet(senderId);
        if (this.isHost) this.relayToOthers(senderId, packet);
        break;
      }

      case PacketType.CHAT_MESSAGE: {
        if (this.onChatMessage) this.onChatMessage(senderId, typeof packet.text === 'string' ? packet.text : '');
        if (this.isHost) this.relayToOthers(senderId, packet);
        break;
      }

      case PacketType.EMOTE: {
        if (this.onEmote) this.onEmote(senderId, typeof packet.emote === 'string' ? packet.emote : '');
        if (this.isHost) this.relayToOthers(senderId, packet);
        break;
      }

      case PacketType.WHISTLE: {
        if (this.onWhistle) this.onWhistle(senderId, packet);
        if (this.isHost) this.relayToOthers(senderId, packet);
        break;
      }

      case PacketType.PEER_LEFT: {
        const leftId = typeof packet.peerId === 'string' ? packet.peerId : senderId;
        this.remotePeers.delete(leftId);
        if (this.onPeerLeave) this.onPeerLeave(leftId);
        break;
      }

      case PacketType.NPC_SPAWN: {
        if (typeof packet.serverTime === 'number') {
          this.updateServerClock(packet.serverTime);
        } else if (typeof packet.timestamp === 'number') {
          this.updateServerClock(packet.timestamp);
        }
        if (this.onNpcSpawn) this.onNpcSpawn(packet.npc || packet);
        if (this.isHost) this.relayToOthers(senderId, packet);
        break;
      }

      case PacketType.NPC_DESPAWN: {
        if (typeof packet.serverTime === 'number') {
          this.updateServerClock(packet.serverTime);
        } else if (typeof packet.timestamp === 'number') {
          this.updateServerClock(packet.timestamp);
        }
        if (this.onNpcDespawn) this.onNpcDespawn(typeof packet.id === 'string' ? packet.id : '', packet);
        if (this.isHost) this.relayToOthers(senderId, packet);
        break;
      }

      case PacketType.NPC_SNAPSHOT: {
        if (typeof packet.serverTime === 'number') {
          this.updateServerClock(packet.serverTime);
        } else if (typeof packet.timestamp === 'number') {
          this.updateServerClock(packet.timestamp);
        }
        if (this.onNpcSnapshot) this.onNpcSnapshot(packet.npcs || [], packet.serverTime || this.getServerTime(), packet);
        break;
      }
    }
  }

  /**
   * @param {PeerId} excludePeerId
   * @param {WirePacket} packet
   * @returns {void}
   */
  relayToOthers(excludePeerId, packet) {
    if (!this.isHost) return;
    for (const [id, c] of this.connections) {
      if (id !== excludePeerId && c.open) {
        c.send(packet);
      }
    }
  }

  /**
   * @param {WirePacket} packet
   * @returns {void}
   */
  broadcast(packet) {
    if (this.isHost) {
      for (const conn of this.connections.values()) {
        if (conn.open) conn.send(packet);
      }
    } else if (this.hostConnection && this.hostConnection.open) {
      this.hostConnection.send(packet);
    }
  }

  /**
   * @param {GetLocalStateFn} getLocalStateFn
   * @returns {void}
   */
  startSyncLoop(getLocalStateFn) {
    if (this.syncInterval) clearInterval(this.syncInterval);

    this.syncInterval = setInterval(() => {
      if (this.status !== NetStatus.HOSTING && this.status !== NetStatus.CONNECTED_PEER) return;

      const state = getLocalStateFn();
      if (!state || !state.owner || !state.dog) return;

      const packet = Protocol.createSyncState(this.peerId || '', state.owner, state.dog);
      this.broadcast(packet);
    }, 1000 / this.syncHz);
  }

  /**
   * @returns {void}
   */
  stop() {
    if (this.syncInterval) clearInterval(this.syncInterval);
    if (this.peer && this.peer.destroy) this.peer.destroy();
    this.connections.clear();
    this.remotePeers.clear();
    this.setStatus(NetStatus.OFFLINE);
  }
}

// Universal Network Manager Factory & Polymorphic Wrapper
export class NetworkManager {
  constructor() {
    /** @type {NetworkAdapter|undefined} */
    this.adapter = undefined;
    this._serverClockOffset = 0;
    /** @type {boolean} */
    this.isDedicatedServer = false;
    /** @type {boolean} */
    this.isPartyKit = false;
    /** @type {boolean} */
    this.isZeroMesh = false;
    /** @type {string|undefined} */
    this.wsEndpoint = undefined;
    /** @type {NpcSpawnCallback|null} */
    this._onNpcSpawn = null;
    /** @type {NpcDespawnCallback|null} */
    this._onNpcDespawn = null;
    /** @type {NpcSnapshotCallback|null} */
    this._onNpcSnapshot = null;

    const urlParams = new URLSearchParams(window.location.search);
    const serverParam = urlParams.get('server');
    const partyParam = urlParams.get('party') || urlParams.get('partykit');
    const zeroMeshParam = urlParams.get('zeromesh');
    const isP2P = urlParams.get('p2p') === '1';

    // Auto-detect whether to use ZeroMesh (P2P + DeadDrop on Cloudflare Pages), PartyKit Edge, Dedicated WebSocket Server, or PeerJS P2P
    const isPagesHost = window.location.hostname.includes('pages.dev') ||
                        window.location.hostname.includes('zero-network') ||
                        zeroMeshParam === '1';
    const isPartyHost = window.location.hostname.includes('partykit.dev') ||
                        window.location.port === '1999' ||
                        Boolean(partyParam);

    if (isPagesHost || zeroMeshParam === '1') {
      // 1. ZeroMesh P2P + Dead-Drop Matchmaking Mode (Cloudflare Pages default)
      this.adapter = /** @type {NetworkAdapter} */ (/** @type {unknown} */ (new ZeroMeshNetworkManager({
        roomId: urlParams.get('room') || 'clifton-commons'
      })));
      this.isDedicatedServer = false;
      this.isPartyKit = false;
      this.isZeroMesh = true;
    } else if (!isP2P && (partyParam || isPartyHost)) {
      // 2. PartyKit Global Edge Mode
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const targetHost = partyParam && partyParam !== '1' ? partyParam : window.location.host;
      this.wsEndpoint = `${proto}//${targetHost}`;
      this.adapter = /** @type {NetworkAdapter} */ (/** @type {unknown} */ (new ZeroMeshNetworkManager()));
      this.isDedicatedServer = true;
      this.isPartyKit = true;
      this.adapter.isPartyKit = true;
    } else if (!isP2P && serverParam) {
      // 3. Local/Dedicated Python Microserver Mode
      let clean = serverParam.trim();
      if (clean.startsWith('http://')) clean = clean.replace('http://', 'ws://');
      else if (clean.startsWith('https://')) clean = clean.replace('https://', 'wss://');
      else if (!clean.startsWith('ws://') && !clean.startsWith('wss://')) clean = `wss://${clean}`;

      if (!clean.endsWith('/ws')) clean = clean.replace(/\/+$/, '') + '/ws';
      this.adapter = /** @type {NetworkAdapter} */ (/** @type {unknown} */ (new ZeroMeshNetworkManager()));
      this.isDedicatedServer = true;
      this.isPartyKit = false;
      this.wsEndpoint = clean;
    } else {
      // 4. PeerJS P2P Fallback Mode
      this.adapter = /** @type {NetworkAdapter} */ (/** @type {unknown} */ (new PeerNetworkManager()));
      this.isDedicatedServer = false;
      this.isPartyKit = false;
    }

    // Proxy properties & methods
    return new Proxy(this, {
      get: (target, prop) => {
        if (prop in target) return /** @type {Record<string|symbol, unknown>} */ (target)[prop];
        if (!target.adapter) return undefined;
        const val = /** @type {Record<string|symbol, unknown>} */ (target.adapter)[prop];
        if (typeof val === 'function') return val.bind(target.adapter);
        return val;
      },
      set: (target, prop, value) => {
        if (prop in target) {
          /** @type {Record<string|symbol, unknown>} */ (target)[prop] = value;
          return true;
        }
        if (target.adapter) {
          /** @type {Record<string|symbol, unknown>} */ (target.adapter)[prop] = value;
        }
        return true;
      }
    });
  }

  /**
   * @returns {void}
   */
  autoConnect() {
    const urlParams = new URLSearchParams(window.location.search);
    const targetRoom = urlParams.get('room') || (this.isZeroMesh ? 'clifton-commons' : 'the-commons');

    const adapter = this.adapter;
    if (!adapter) return;

    if (this.isZeroMesh) {
      if (typeof adapter.connect === 'function') adapter.connect(targetRoom);
    } else if (this.isDedicatedServer && this.wsEndpoint) {
      if (typeof adapter.connect === 'function') adapter.connect(this.wsEndpoint, targetRoom);
    } else if (urlParams.get('room')) {
      if (typeof adapter.joinRoom === 'function') adapter.joinRoom(targetRoom);
    }
  }

  /**
   * @returns {number}
   */
  get serverClockOffset() {
    return this.adapter ? (this.adapter.serverClockOffset ?? 0) : (this._serverClockOffset || 0);
  }

  /**
   * @param {number} val
   */
  set serverClockOffset(val) {
    this._serverClockOffset = val;
    if (this.adapter) {
      this.adapter.serverClockOffset = val;
    }
  }

  /**
   * @returns {NpcSpawnCallback|null}
   */
  get onNpcSpawn() {
    return this.adapter ? (this.adapter.onNpcSpawn ?? null) : this._onNpcSpawn;
  }

  /**
   * @param {NpcSpawnCallback|null} val
   */
  set onNpcSpawn(val) {
    this._onNpcSpawn = val;
    if (this.adapter) {
      this.adapter.onNpcSpawn = val;
    }
  }

  /**
   * @returns {NpcDespawnCallback|null}
   */
  get onNpcDespawn() {
    return this.adapter ? (this.adapter.onNpcDespawn ?? null) : this._onNpcDespawn;
  }

  /**
   * @param {NpcDespawnCallback|null} val
   */
  set onNpcDespawn(val) {
    this._onNpcDespawn = val;
    if (this.adapter) {
      this.adapter.onNpcDespawn = val;
    }
  }

  /**
   * @returns {NpcSnapshotCallback|null}
   */
  get onNpcSnapshot() {
    return this.adapter ? (this.adapter.onNpcSnapshot ?? null) : this._onNpcSnapshot;
  }

  /**
   * @param {NpcSnapshotCallback|null} val
   */
  set onNpcSnapshot(val) {
    this._onNpcSnapshot = val;
    if (this.adapter) {
      this.adapter.onNpcSnapshot = val;
    }
  }

  /**
   * @param {string} newRoomId
   * @returns {Promise<void>}
   */
  async switchRoom(newRoomId) {
    if (!newRoomId || newRoomId === this.roomId) return;
    /** @type {string} */
    this.roomId = newRoomId;
    if (this.adapter && typeof this.adapter.switchRoom === 'function') {
      return await this.adapter.switchRoom(newRoomId);
    }
    if (this.adapter && typeof this.adapter.disconnect === 'function') {
      this.adapter.disconnect();
    } else if (this.adapter && typeof this.adapter.stop === 'function') {
      this.adapter.stop();
    }
    this.roomId = newRoomId;
    if (this.adapter && typeof this.adapter.connect === 'function') {
      await this.adapter.connect(newRoomId);
    }
  }

  /**
   * @param {number} serverTime
   * @returns {void}
   */
  updateServerClock(serverTime) {
    if (this.adapter && typeof this.adapter.updateServerClock === 'function') {
      return this.adapter.updateServerClock(serverTime);
    }
    if (typeof serverTime === 'number' && !isNaN(serverTime)) {
      this.serverClockOffset = serverTime - Date.now();
    }
  }

  /**
   * @returns {number}
   */
  getServerTime() {
    if (this.adapter && typeof this.adapter.getServerTime === 'function') {
      return this.adapter.getServerTime();
    }
    return Date.now() + (this.serverClockOffset || 0);
  }
}
