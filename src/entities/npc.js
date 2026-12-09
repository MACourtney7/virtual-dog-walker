// Ambient Park NPC Entities (Walkers & Joggers) for The Downs
// Implements deterministic polyline traversal, finite lifecycle fading, italic nametags, and seeded speech timelines

import {
  mulberry32,
  NPC_SPEED,
  NPC_TAG_STYLE,
  npcIdentityFromSeed,
  pickPhrase,
  nextSpeechDelay
} from './npc_content.js';
import { getNpcPath } from '../world/npc_paths.js';
import { sampleNpcPath } from '../engine/sim_helpers.js';
import { renderParkNpc } from '../render/human_renderer.js';

export const NPCState = {
  WALKING: 'WALKING',
  RUNNING: 'RUNNING',
  PAUSED: 'PAUSED'
};

/** @param {any} t */
export function toSeconds(t) {
  const n = Number(t) || 0;
  return n > 1e10 ? n / 1000 : n;
}

export class ParkNPC {
  constructor(x = {}, y = 0, options = {}) {
    /** @type {any} */
    let opts = {};
    let isLegacy = false;
    let legacyX = 0;
    let legacyY = 0;

    if (typeof x === 'object' && x !== null) {
      opts = x;
    } else if (typeof x === 'number') {
      isLegacy = true;
      legacyX = x;
      legacyY = typeof y === 'number' ? y : 0;
      opts = (typeof options === 'object' && options !== null) ? options : {};
    } else {
      opts = {};
    }

    this.id = opts.id !== undefined && opts.id !== null ? String(opts.id) : ('npc-' + Math.floor(Math.random() * 1000000));
    const rawType = opts.type || (opts.isJogger ? 'jogger' : 'walker');
    this.type = (String(rawType).toLowerCase() === 'jogger') ? 'jogger' : 'walker';
    this.isJogger = this.type === 'jogger';
    this.seed = opts.seed !== undefined ? (Math.floor(Number(opts.seed)) || 0) : 0;
    this.spawnTime = toSeconds(opts.spawnTime !== undefined ? opts.spawnTime : 0);
    this.speed = opts.speed !== undefined
      ? Number(opts.speed)
      : (/** @type {Record<string, number>} */ (NPC_SPEED)[this.type] || NPC_SPEED.walker);
    this.radius = opts.radius !== undefined ? opts.radius : 14;

    // Appearance from seed & type
    const identity = npcIdentityFromSeed(this.seed, this.type);
    this.name = opts.name !== undefined ? opts.name : identity.name;
    this.skinTone = opts.skinTone !== undefined ? opts.skinTone : identity.skinTone;
    this.hairColor = opts.hairColor !== undefined ? opts.hairColor : identity.hairColor;
    this.hairStyle = opts.hairStyle !== undefined ? opts.hairStyle : identity.hairStyle;
    this.hatColor = opts.hatColor !== undefined ? opts.hatColor : identity.hatColor;
    this.jacketColor = opts.jacketColor !== undefined ? opts.jacketColor : identity.jacketColor;
    this.pantsColor = opts.pantsColor !== undefined ? opts.pantsColor : identity.pantsColor;
    this.shoeColor = opts.shoeColor !== undefined ? opts.shoeColor : identity.shoeColor;
    this.accessory = opts.accessory !== undefined ? opts.accessory : (identity.accessory || (['BACKPACK', 'SCARF', 'HOODIE', 'NONE'][this.seed % 4]));

    // Path & Waypoints
    const path = opts.path || (opts.pathId ? getNpcPath(opts.pathId) : null);
    this.path = path;
    this.pathId = opts.pathId || (path ? path.id : null);
    if (path && Array.isArray(path.waypoints) && path.waypoints.length > 0) {
      this.waypoints = path.waypoints;
    } else if (Array.isArray(opts.waypoints) && opts.waypoints.length > 0) {
      this.waypoints = opts.waypoints;
    } else if (isLegacy) {
      this.waypoints = [{ x: legacyX, y: legacyY }];
    } else {
      this.waypoints = [];
    }

    // Precompute segment lengths and total Euclidean length
    this.segmentLengths = [];
    this.totalLength = 0;
    if (this.waypoints.length >= 2) {
      for (let i = 0; i < this.waypoints.length - 1; i++) {
        const p1 = this.waypoints[i];
        const p2 = this.waypoints[i + 1];
        const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        this.segmentLengths.push(segLen);
        this.totalLength += segLen;
      }
    }

    // Flat [x0,y0,x1,y1,...] copy for the dog_walker_core path sampler
    this.flatWaypoints = new Float64Array(this.waypoints.length * 2);
    for (let i = 0; i < this.waypoints.length; i++) {
      this.flatWaypoints[2 * i] = this.waypoints[i].x;
      this.flatWaypoints[2 * i + 1] = this.waypoints[i].y;
    }

    // Precompute finish time
    this.finishTime = (this.totalLength > 0 && this.speed > 0)
      ? (this.spawnTime + this.totalLength / this.speed)
      : this.spawnTime;

    // Deterministic speech timeline
    this.speechTimeline = [];
    const speechRng = mulberry32(this.seed);
    let speechTime = this.spawnTime + nextSpeechDelay(speechRng);
    const maxSpeechTime = (this.totalLength > 0 && this.finishTime > this.spawnTime)
      ? (this.finishTime + 0.5)
      : (this.spawnTime + 120.0);
    while (speechTime < maxSpeechTime) {
      const phrase = pickPhrase(speechRng);
      this.speechTimeline.push({
        startTime: speechTime,
        endTime: speechTime + 4.0,
        phrase: phrase
      });
      speechTime += 4.0 + nextSpeechDelay(speechRng);
    }

    // Entity state
    if (this.waypoints.length > 0) {
      this.x = this.waypoints[0].x;
      this.y = this.waypoints[0].y;
    } else if (isLegacy) {
      this.x = legacyX;
      this.y = legacyY;
    } else {
      this.x = opts.x !== undefined ? opts.x : 0;
      this.y = opts.y !== undefined ? opts.y : 0;
    }
    this.vx = 0;
    this.vy = 0;
    this.angle = opts.angle !== undefined ? opts.angle : Math.PI / 2;
    this.depthY = this.y + 12;
    this.walkPhase = opts.walkPhase !== undefined ? opts.walkPhase : 0;
    this.opacity = 1.0;
    this.done = false;
    this.isFinishedState = false;
    /** @type {any} */
    this.speechBubble = null;
    /** @type {any} */
    this.currentSpeech = null;
    this.isNPC = true;

    // Legacy pause and avoidance compatibility
    this.pauseTimer = opts.pauseTimer || 0;
    this.waypointIndex = opts.waypointIndex || 0;
    this.state = opts.state || (this.pauseTimer > 0 ? NPCState.PAUSED : (this.isJogger ? NPCState.RUNNING : NPCState.WALKING));

    // Initialize clock positioning at spawnTime
    this.currentTime = this.spawnTime;
    this.setClock(this.spawnTime);
  }

  /** @param {any} now */
  setClock(now) {
    if (typeof now !== 'number' || isNaN(now)) return;
    const nowSec = toSeconds(now);
    this.currentTime = nowSec;
    const elapsed = Math.max(0, nowSec - this.spawnTime);
    const distance = this.speed * elapsed;

    if (this.totalLength === 0 || distance >= this.totalLength) {
      if (this.waypoints.length > 0) {
        const last = this.waypoints[this.waypoints.length - 1];
        this.x = last.x;
        this.y = last.y;
      }
      this.vx = 0;
      this.vy = 0;
      this.depthY = this.y + 12;
      this.isFinishedState = true;

      // Fade out over 0.5s after finishing path
      const timeSinceFinish = nowSec - this.finishTime;
      if (timeSinceFinish >= 0.5) {
        this.opacity = 0.0;
        this.done = true;
      } else if (timeSinceFinish > 0) {
        this.opacity = Math.max(0, 1.0 - timeSinceFinish / 0.5);
        this.done = false;
      } else {
        this.opacity = 1.0;
        this.done = false;
      }
    } else {
      // In-progress polyline sampling: dog_walker_core Wasm is the authority
      // (exact JS fallback lives in the bridge).
      const sample = sampleNpcPath(this.flatWaypoints, this.speed, distance);
      this.x = sample.x;
      this.y = sample.y;
      this.depthY = this.y + 12;
      if (sample.hasAngle) {
        this.angle = sample.angle;
      }
      this.vx = sample.vx;
      this.vy = sample.vy;
      if (elapsed > 0 && elapsed < 0.5) {
        this.opacity = 0.25 + 0.75 * (elapsed / 0.5);
      } else {
        this.opacity = 1.0;
      }
      this.done = false;
      this.isFinishedState = false;
    }

    const speech = this.getSpeech(nowSec);
    this.speechBubble = this.done ? null : speech;
    this.currentSpeech = this.speechBubble;
  }

  /**
   * @param {any} dt
   * @param {any} now
   * @param {any[]} [_avoidanceEntities]
   */
  update(dt, now, _avoidanceEntities = []) {
    // avoidanceEntities, minSep legacy references
    // isBench, isOverlook, pauseTimer legacy references
    this.depthY = this.y + 12;
    if (typeof now === 'number') {
      const nowSec = toSeconds(now);
      this.currentTime = nowSec;
      this.setClock(nowSec);
    } else {
      this.currentTime = (this.currentTime !== undefined ? this.currentTime + dt : this.spawnTime + dt);
      this.setClock(this.currentTime);
    }

    if (this.speed > 0 && !this.isFinished(this.currentTime)) {
      this.walkPhase += dt * (this.isJogger ? 9.8 : 6.2);
    }
  }

  /** @param {any} now */
  isFinished(now) {
    if (typeof now === 'number') {
      const nowSec = toSeconds(now);
      if (nowSec >= this.finishTime) return true;
      if (this.totalLength > 0) {
        const elapsed = Math.max(0, nowSec - this.spawnTime);
        return (this.speed * elapsed) >= this.totalLength;
      }
      return false;
    }
    return this.isFinishedState;
  }

  /** @param {any} now */
  isDone(now) {
    if (this.done) return true;
    if (typeof now === 'number') {
      const nowSec = toSeconds(now);
      return nowSec >= this.finishTime + 0.5;
    }
    return false;
  }

  /** @param {any} now */
  getSpeech(now) {
    if (typeof now !== 'number') return null;
    const nowSec = toSeconds(now);
    if (!Array.isArray(this.speechTimeline)) return null;
    for (let i = 0; i < this.speechTimeline.length; i++) {
      const ev = this.speechTimeline[i];
      if (ev.startTime <= nowSec && nowSec < ev.endTime) {
        return ev.phrase;
      }
    }
    return null;
  }

  /**
   * @param {any} color
   * @param {any} percent
   */
  getShadedColor(color, percent) {
    if (!color || typeof color !== 'string' || !color.startsWith('#')) return color;
    const num = parseInt(color.replace('#', ''), 16);
    const amt = Math.round(255 * percent);
    const R = Math.max(0, Math.min(255, (num >> 16) + amt));
    const G = Math.max(0, Math.min(255, ((num >> 8) & 0x00ff) + amt));
    const B = Math.max(0, Math.min(255, (num & 0x0000ff) + amt));
    return '#' + (0x1000000 + R * 0x10000 + G * 0x100 + B).toString(16).slice(1);
  }

  /** @param {any} ctx */
  draw(ctx) {
    if (this.done || this.opacity <= 0) {
      return;
    }
    // Nametag styling is owned by the renderer; NPC_TAG_STYLE is the shared source of truth.
    ctx.font = NPC_TAG_STYLE.font;
    ctx.fillStyle = NPC_TAG_STYLE.background;
    return renderParkNpc(this, ctx);
  }
}

export class WalkerNPC extends ParkNPC {
  // Legacy default speed: 85
  /**
   * @param {any} x
   * @param {any} y
   */
  constructor(x, y, options = {}) {
    if (typeof x === 'object' && x !== null) {
      const opts = { type: 'walker', ...x };
      if (opts.speed === undefined) {
        opts.speed = NPC_SPEED.walker;
      }
      super(opts);
    } else {
      super(x, y, { speed: 85, type: 'walker', isJogger: false, ...options });
    }
  }
}

export class JoggerNPC extends ParkNPC {
  // Legacy default speed: 260
  /**
   * @param {any} x
   * @param {any} y
   */
  constructor(x, y, options = {}) {
    if (typeof x === 'object' && x !== null) {
      const opts = { type: 'jogger', ...x };
      if (opts.speed === undefined) {
        opts.speed = NPC_SPEED.jogger;
      }
      super(opts);
    } else {
      super(x, y, { speed: 260, type: 'jogger', isJogger: true, ...options });
    }
  }
}
