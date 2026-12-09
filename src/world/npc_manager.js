// @ts-check

import { ParkNPC } from '../entities/npc.js';
import { getNpcPathsForZone } from './npc_paths.js';

/**
 * Minimal shape of an ambient NPC entity managed by this module (ParkNPC).
 * @typedef {Object} ManagedNpc
 * @property {string} id
 * @property {string} [pathId]
 * @property {(nowSec: number) => void} [setClock]
 * @property {(dt: number, nowSec: number, avoidanceEntities: any[]) => void} [update]
 * @property {(nowSec: number) => boolean} [isDone]
 */

/**
 * Minimal network client shape required by the manager.
 * @typedef {Object} NetLike
 * @property {string} [status]
 * @property {boolean} [isHost]
 * @property {string} [peerId]
 * @property {() => number} [getServerTime]
 */

/**
 * @typedef {Object} NpcManagerOptions
 * @property {NetLike | null} [net]
 * @property {Map<string, ManagedNpc> | null} [npcs]
 */

/** @type {any} */
const NpcCtor = ParkNPC;



/**
 * Owns the ambient park NPC lifecycle: network spawn/despawn/snapshot
 * handling, the solo/offline prewarm spawner, and per-frame updates.
 *
 * The manager never replaces the injected NPC map; it always mutates the
 * supplied map in place so external references stay valid.
 */
export class NpcManager {
  /**
   * @param {NpcManagerOptions} [options]
   */
  constructor(options = {}) {
    /** @type {NetLike | null} */
    this.net = options.net || null;
    // Preserve the injected map identity; only allocate when none was given.
    /** @type {Map<string, ManagedNpc>} */
    this.npcs = options.npcs || new Map();
    /** @type {string} */
    this.zoneId = 'the-downs';
  }

  /**
   * Current server time expressed in seconds.
   * Values greater than 1e10 are treated as milliseconds and converted.
   * @returns {number}
   */
  getCurrentServerTime() {
    const net = this.net;
    if (net && typeof net.getServerTime === 'function') {
      const t = net.getServerTime();
      return (typeof t === 'number' && t > 1e10) ? t / 1000 : t;
    }
    const now = Date.now();
    return now > 1e10 ? now / 1000 : now;
  }

  /**
   * @param {any} data
   * @returns {any} The spawned NPC or null when the payload is invalid.
   */
  handleNpcSpawn(data) {
    return this.spawnNetworkNpc(data);
  }

  /**
   * Spawn a networked NPC from a flat descriptor or a `{ npc }` wrapper.
   * @param {any} data
   * @returns {any} The spawned NPC or null when the payload is invalid.
   */
  spawnNetworkNpc(data) {
    const raw = (data && data.npc) ? data.npc : data;
    if (!data || (!data.id && (!raw || !raw.id))) return null;
    const id = (raw && raw.id) || (data && data.id);
    const rawSpawnTime = (raw && raw.spawnTime !== undefined) ? raw.spawnTime : (data && data.spawnTime);
    let spawnTimeSec;
    if (rawSpawnTime !== undefined && rawSpawnTime !== null && rawSpawnTime !== '') {
      const n = Number(rawSpawnTime);
      spawnTimeSec = n > 1e10 ? n / 1000 : n;
    } else {
      spawnTimeSec = this.getCurrentServerTime();
    }
    const npcType = (raw && (raw.type || raw.npcType)) || (data && (data.type || data.npcType)) || 'walker';
    const npc = new NpcCtor({
      id: id,
      pathId: (raw && raw.pathId) || (data && data.pathId),
      type: npcType,
      seed: typeof (raw && raw.seed) === 'number' ? raw.seed : (typeof (data && data.seed) === 'number' ? data.seed : 0),
      spawnTime: spawnTimeSec
    });
    const nowSec = this.getCurrentServerTime();
    if (typeof npc.setClock === 'function') {
      npc.setClock(nowSec);
    }
    this.npcs.set(id, npc);
    return npc;
  }

  /**
   * @param {any} id
   * @returns {void}
   */
  removeNpc(id) {
    if (this.npcs.has(id)) {
      this.npcs.delete(id);
    }
  }

  /**
   * Replace the ambient NPC population with an authoritative snapshot and
   * synchronise every spawned NPC to the normalised server time.
   * @param {any} snapshotNpcs
   * @param {any} serverTime
   * @returns {void}
   */
  handleNpcSnapshot(snapshotNpcs, serverTime) {
    this.npcs.clear();
    const effectiveNow = (serverTime !== undefined && serverTime !== null)
      ? (Number(serverTime) > 1e10 ? Number(serverTime) / 1000 : Number(serverTime))
      : this.getCurrentServerTime();
    if (Array.isArray(snapshotNpcs)) {
      for (const npcData of snapshotNpcs) {
        const npc = this.spawnNetworkNpc(npcData);
        if (npc && typeof effectiveNow === 'number' && !isNaN(effectiveNow) && typeof npc.setClock === 'function') {
          npc.setClock(effectiveNow);
        }
      }
    }
  }

  /**
   * @returns {boolean}
   */
  isNetworkConnecting() {
    if (!this.net) return false;
    return this.net.status === 'CONNECTING' || this.net.status === 'RECONNECTING';
  }

  /**
   * @returns {boolean}
   */
  isNetworkAuthoritative() {
    if (!this.net) return false;
    // Any connected peer (host or joiner) receives authoritative NPC state
    // from the coordinator; joiners must never run the local spawner.
    return this.net.status === 'CONNECTED'
      || this.net.status === 'CONNECTED_SERVER'
      || this.net.status === 'HOSTING'
      || this.net.status === 'CONNECTED_PEER';
  }

  /**
   * Spawn a single solo/offline NPC, optionally prewarmed along its path.
   * @param {number} [prewarmFraction] 0..1 fraction of path length to skip.
   * @returns {any} The spawned NPC or null when no path is available.
   */
  spawnLocalNpc(prewarmFraction = 0.0) {
    const usedPathIds = new Set();
    for (const npc of this.npcs.values()) {
      if (npc && npc.pathId) usedPathIds.add(npc.pathId);
    }
    const pool = getNpcPathsForZone(this.zoneId);
    const available = pool.filter((/** @type {any} */ p) => !usedPathIds.has(p.id));
    const candidates = available.length > 0 ? available : pool;
    if (!candidates || candidates.length === 0) return null;
    const path = candidates[Math.floor(Math.random() * candidates.length)];

    /** @type {string} */
    let type;
    if (path.type === 'walker') type = 'walker';
    else if (path.type === 'jogger') type = 'jogger';
    else type = Math.random() < 0.5 ? 'walker' : 'jogger';

    const speed = type === 'jogger' ? 48 : 22;
    let pathLength = /** @type {any} */ (path).lengthPx;
    if (!pathLength && Array.isArray(path.waypoints) && path.waypoints.length > 1) {
      pathLength = 0;
      for (let i = 0; i < path.waypoints.length - 1; i++) {
        pathLength += Math.hypot(
          path.waypoints[i + 1].x - path.waypoints[i].x,
          path.waypoints[i + 1].y - path.waypoints[i].y
        );
      }
    }
    pathLength = pathLength || 1000;
    const lifetimeSec = pathLength / speed;
    const offsetSec = lifetimeSec * Math.max(0, Math.min(0.9, prewarmFraction));

    const nowSec = this.getCurrentServerTime();
    const spawnTimeSec = nowSec - offsetSec;
    const seed = Math.floor(Math.random() * 0xFFFFFFFF);
    const id = `npc-solo-${Math.random().toString(36).slice(2, 8)}-${Math.floor(nowSec)}`;

    const npc = new NpcCtor({
      id,
      pathId: path.id,
      type,
      seed,
      spawnTime: spawnTimeSec
    });
    if (typeof npc.setClock === 'function') {
      npc.setClock(nowSec);
    }
    this.npcs.set(id, npc);
    return npc;
  }

  /**
   * Keep the offline NPC population topped up to 8 with staggered prewarm.
   * No-ops while the network is authoritative or still connecting.
   * @param {any} _dt
   * @returns {void}
   */
  updateLocalSpawner(_dt) {
    if (this.isNetworkAuthoritative()) return;
    if (this.isNetworkConnecting()) return;
    const targetCount = 8;
    while (this.npcs.size < targetCount) {
      const i = this.npcs.size;
      const prewarmFraction = (i + 0.2) / targetCount;
      const spawned = this.spawnLocalNpc(prewarmFraction);
      if (!spawned) break;
    }
  }

  /**
   * Advance all ambient NPCs, prune finished ones, and drive the spawner.
   * @param {number} dt
   * @param {any[]} [avoidanceEntities]
   * @returns {void}
   */
  update(dt, avoidanceEntities) {
    const nowSec = this.getCurrentServerTime();
    const entities = Array.isArray(avoidanceEntities) ? avoidanceEntities : [];

    for (const [id, npc] of this.npcs) {
      if (npc && typeof npc.update === 'function') {
        npc.update(dt, nowSec, entities);
      }
      if (npc && typeof npc.isDone === 'function' && npc.isDone(nowSec)) {
        this.npcs.delete(id);
      }
    }

    this.updateLocalSpawner(dt);
  }

  /**
   * Remove all ambient NPCs while preserving the injected map identity.
   * @returns {void}
   */
  /**
   * Set the active zone for local NPC spawning.
   * @param {string} zoneId
   * @returns {void}
   */
  setZone(zoneId) {
    this.zoneId = zoneId || 'the-downs';
  }

  clear() {
    this.npcs.clear();
  }
}

export default NpcManager;
