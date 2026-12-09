// @ts-check

import { Protocol, PacketType } from './protocol.js';
import { NPC_PATHS } from '../world/npc_paths.js';

export const WALKER_SPEED = 22;
export const JOGGER_SPEED = 48;
export const TARGET_NPC_COUNT = 5;

export const FALLBACK_MANIFEST = [
  { id: 'grand_avenue', type: 'walker', lengthPx: 1400 },
  { id: 'cliffside', type: 'jogger', lengthPx: 1200 },
  { id: 'north_meadow', type: 'walker', lengthPx: 1600 },
  { id: 'west_promenade', type: 'jogger', lengthPx: 1100 },
  { id: 'central_loop', type: 'walker', lengthPx: 1300 },
];

/**
 * Compute path length in pixels from waypoints if lengthPx is not precomputed.
 * @param {any} path
 * @returns {number}
 */
export function computePathLength(path) {
  if (typeof path?.lengthPx === 'number' && path.lengthPx > 0) {
    return path.lengthPx;
  }
  const waypoints = path?.waypoints;
  if (!Array.isArray(waypoints) || waypoints.length < 2) {
    return 1000;
  }
  let total = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    total += Math.hypot(waypoints[i + 1].x - waypoints[i].x, waypoints[i + 1].y - waypoints[i].y);
  }
  return total || 1000;
}

/**
 * Default path manifest. Prefers the canonical world NPC path pool so every
 * client resolves the same `pathId` values; falls back to the embedded
 * manifest only when the world pool is unavailable or empty.
 * @type {any[]}
 */
export const MANIFEST = (Array.isArray(NPC_PATHS) && NPC_PATHS.length > 0)
  ? /** @type {any[]} */ (NPC_PATHS)
  : FALLBACK_MANIFEST;

/**
 * Coordinates P2P NPC spawning, despawning, and replacement timers.
 */
export class MeshNpcCoordinator {
  /**
   * @param {Object} options
   * @param {Map<string, any>} options.activeNpcs
   * @param {any[]} [options.npcPaths]
   * @param {number} [options.targetNpcCount]
   * @param {() => boolean} options.isCoordinator
   * @param {(packet: any) => void} options.broadcast
   * @param {() => ((npc: any) => void) | null} [options.onNpcSpawn]
   * @param {() => ((id: string) => void) | null} [options.onNpcDespawn]
   * @param {() => ((npcs: any[], serverTime: number) => void) | null} [options.onNpcSnapshot]
   */
  constructor(options) {
    this.activeNpcs = options.activeNpcs;
    this.npcPaths = Array.isArray(options.npcPaths) && options.npcPaths.length > 0 ? options.npcPaths : MANIFEST;
    this.targetNpcCount = typeof options.targetNpcCount === 'number' ? options.targetNpcCount : TARGET_NPC_COUNT;
    this.isCoordinator = options.isCoordinator;
    this.broadcast = options.broadcast;
    this.getOnNpcSpawn = options.onNpcSpawn || (() => null);
    this.getOnNpcDespawn = options.onNpcDespawn || (() => null);
    this.getOnNpcSnapshot = options.onNpcSnapshot || (() => null);

    /** @type {Map<string, any>} */
    this.npcDespawnTimers = new Map();
    /** @type {Set<any>} */
    this.npcReplacementTimers = new Set();
  }

  /**
   * Update the active NPC path pool for the current zone.
   * @param {any[]} paths
   * @returns {void}
   */
  setNpcPaths(paths) {
    this.npcPaths = Array.isArray(paths) && paths.length > 0 ? paths : MANIFEST;
  }

  /**
   * Initialize pre-warmed NPC population when this peer is the coordinator.
   * @returns {void}
   */
  initSpawner() {
    if (!this.isCoordinator()) return;

    while (this.activeNpcs.size < this.targetNpcCount) {
      const i = this.activeNpcs.size;
      const prewarmFraction = (i + 0.2) / this.targetNpcCount;
      const spawned = this._spawnInternal(prewarmFraction, false);
      if (!spawned) break;
    }

    const onSnapshot = this.getOnNpcSnapshot();
    if (typeof onSnapshot === 'function') {
      onSnapshot(this.getSnapshot(), Date.now());
    }
  }

  /**
   * Spawn a single NPC on an unused path.
   * @returns {any | null}
   */
  spawnNpc() {
    return this._spawnInternal(0, true);
  }

  /**
   * @param {number} prewarmFraction
   * @param {boolean} broadcastSpawn
   * @returns {any | null}
   */
  _spawnInternal(prewarmFraction, broadcastSpawn) {
    const usedPathIds = new Set();
    for (const npc of this.activeNpcs.values()) {
      if (npc.pathId) usedPathIds.add(npc.pathId);
    }

    const available = this.npcPaths.filter((p) => !usedPathIds.has(p.id));
    if (available.length === 0) return null;

    const path = available[Math.floor(Math.random() * available.length)];
    const type = path.type === 'jogger' ? 'jogger' : (path.type === 'walker' ? 'walker' : (Math.random() < 0.5 ? 'walker' : 'jogger'));
    const speed = type === 'jogger' ? JOGGER_SPEED : WALKER_SPEED;
    const pathLength = computePathLength(path);
    const lifetimeSec = pathLength / speed;
    const offsetSec = lifetimeSec * Math.max(0, Math.min(0.9, prewarmFraction));
    const remainingSec = Math.max(1, lifetimeSec - offsetSec);

    const nowSec = Date.now() / 1000;
    const spawnTime = nowSec - offsetSec;
    const seed = Math.floor(Math.random() * 0xFFFFFFFF);
    const id = `npc-${Math.random().toString(36).slice(2, 8)}-${Math.floor(nowSec)}`;

    const npc = { id, pathId: path.id, type, seed, spawnTime };
    this.activeNpcs.set(id, npc);

    const despawnTimer = setTimeout(() => {
      this.npcDespawnTimers.delete(id);
      this.despawnNpc(id);
    }, Math.round(remainingSec * 1000));
    this.npcDespawnTimers.set(id, despawnTimer);

    if (broadcastSpawn) {
      if (typeof Protocol.createNpcSpawn === 'function') {
        this.broadcast(Protocol.createNpcSpawn(id, path.id, type, seed, spawnTime));
      } else {
        this.broadcast({ type: PacketType.NPC_SPAWN || 'NPC_SPAWN', npc });
      }
      const onSpawn = this.getOnNpcSpawn();
      if (typeof onSpawn === 'function') {
        onSpawn(npc);
      }
    }

    return npc;
  }

  /**
   * Despawn an NPC by ID, broadcast NPC_DESPAWN, and schedule replacement if coordinator.
   * @param {string} id
   * @returns {void}
   */
  despawnNpc(id) {
    const existingTimer = this.npcDespawnTimers.get(id);
    if (existingTimer !== undefined) {
      clearTimeout(existingTimer);
      this.npcDespawnTimers.delete(id);
    }

    if (this.activeNpcs.has(id)) {
      this.activeNpcs.delete(id);
    }

    if (typeof Protocol.createNpcDespawn === 'function') {
      this.broadcast(Protocol.createNpcDespawn(id));
    } else {
      this.broadcast({ type: PacketType.NPC_DESPAWN || 'NPC_DESPAWN', id });
    }

    const onDespawn = this.getOnNpcDespawn();
    if (typeof onDespawn === 'function') {
      onDespawn(id);
    }

    if (this.isCoordinator()) {
      const replacementTimer = setTimeout(() => {
        this.npcReplacementTimers.delete(replacementTimer);
        if (this.isCoordinator() && this.activeNpcs.size < this.targetNpcCount) {
          this.spawnNpc();
        }
      }, 1500);
      this.npcReplacementTimers.add(replacementTimer);
    }
  }

  /**
   * Return serialized NPC_SNAPSHOT array.
   * @returns {any[]}
   */
  getSnapshot() {
    return Array.from(this.activeNpcs.values());
  }

  /**
   * Clear all pending timers and empty activeNpcs without replacing the Map instance.
   * @returns {void}
   */
  stop() {
    for (const timer of this.npcDespawnTimers.values()) {
      clearTimeout(timer);
    }
    this.npcDespawnTimers.clear();

    for (const timer of this.npcReplacementTimers.values()) {
      clearTimeout(timer);
    }
    this.npcReplacementTimers.clear();

    this.activeNpcs.clear();
  }
}

export default MeshNpcCoordinator;
