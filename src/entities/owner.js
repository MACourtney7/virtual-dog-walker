// Human Owner Player Avatar - Cruise-and-Helm Player Locomotion, Continuous Heading Steering, Ground Halo & Directional 2.5D Silhouette
import { resolveFieldCollision } from '../engine/sim_helpers.js';
import { MAX_LEASH_LENGTH, clampOwnerToLeash } from '../world/leash.js';
import { renderOwner } from '../render/human_renderer.js';

// Gait model constants
export const Gait = Object.freeze({
  STAND: 'STAND',
  STROLL: 'STROLL',
  WALK: 'WALK',
  JOG: 'JOG',
  WANDER: 'WANDER'
});

// NOTE: Gait.WANDER is intentionally excluded from GAIT_ORDER. GAIT_ORDER
// drives the manual click-to-cycle pace progression (STAND -> STROLL -> WALK
// -> JOG); WANDER is an autopilot-only gait.
const GAIT_ORDER = [Gait.STAND, Gait.STROLL, Gait.WALK, Gait.JOG];

const GAIT_SPEEDS = Object.freeze({
  [Gait.STAND]: 0,
  [Gait.STROLL]: 75,
  [Gait.WALK]: 100,
  [Gait.JOG]: 185,
  [Gait.WANDER]: 60
});

// Max turn rate (radians/sec) per gait
const GAIT_TURN_RATES = Object.freeze({
  [Gait.STAND]: Math.PI, // effectively free while standing
  [Gait.STROLL]: (180 * Math.PI) / 180,
  [Gait.WALK]: (115 * Math.PI) / 180,
  [Gait.JOG]: (65 * Math.PI) / 180
});

const STEP_OFF_TURN_RATE = (300 * Math.PI) / 180; // 300 deg/s
const STEP_OFF_ALIGN_TOLERANCE = (5 * Math.PI) / 180; // ~5 deg
const STEP_OFF_MAX_DURATION = 0.5; // seconds

// Player body hit-test radius (px)
const PLAYER_HIT_RADIUS = 26;

const JOG_DURATION = 2.0;
const JOG_COOLDOWN = 2.0;

// Wander mode (KeyW autopilot stroll) constants
export const WANDER_SPEED = Gait.WANDER;            // 60 px/s (20% slower than STROLL)
export const WANDER_MAX_TURN_RATE = Math.PI * 1.4;  // rad/s
export const WANDER_DRIFT_AMPLITUDE = 0;            // 0 rad (smooth path to warp, no weaving)
export const WANDER_DRIFT_FREQUENCY = 0.35;         // Hz
export const WANDER_LOOKAHEAD_PX = 120;

// Leash arm pose constants (exported for tests/tooling)
export const LEASH_ARM_SWING_SCALE = 0.15;
export const LEASH_ARM_BASE_REACH_PX = 14;
export const LEASH_ARM_MAX_REACH_PX = 30;
export const LEASH_ARM_TENSION_RAMP_PX = 140; // distance that maps to tension = 1
export const LEASH_ARM_SHOULDER_OFFSET_PX = 8;
export const LEASH_ARM_HAND_RADIUS_PX = 3.5;
export const LEASH_ARM_SIDE_EXTEND_PX = 6.5; // horizontal offset from shoulder (keeps hand outside torso)
export const LEASH_ARM_DROP_PX = 9.5;        // vertical drop below shoulder (matches 12px normal arm length)

/** @param {any} v */
function clamp01(v) {
  if (!isFinite(v)) return 0;
  return v < 0 ? 0 : (v > 1 ? 1 : v);
}

/**
 * @param {any} a
 * @param {any} b
 * @param {any} t
 */
function lerpNum(a, b, t) {
  return a + (b - a) * t;
}

// Wrapped shortest-arc delta from a to b
/**
 * @param {any} a
 * @param {any} b
 */
function angleDelta(a, b) {
  let delta = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

export class Owner {
  constructor(x = 1200, y = 900, name = 'Walker', isLocal = true) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.speed = 190; // px/s
    this.facing = 'S';
    this.angle = Math.PI / 2; // Facing downward (South)

    this.name = name;
    this.isLocal = isLocal;
    this.radius = 16;
    this.depthY = this.y + 12;

    // Customization tokens
    this.hairStyle = 'SHORT'; // Supported: 'SHORT', 'WAVY', 'PONYTAIL', 'BEANIE'
    this.hairColor = '#451a03'; // Chestnut brown
    this.skinTone = '#fed7aa'; // Warm light peach
    this.jacketColor = '#1e3a8a'; // Deep blue
    this.pantsColor = '#334155'; // Slate dark trousers
    this.shoeColor = '#0f172a';
    this.accessory = 'BACKPACK'; // Supported: 'BACKPACK', 'SCARF', 'HOODIE', 'NONE'

    // State & Animations
    this.isMoving = false;
    this.walkPhase = 0;
    this.isPetting = false;
    this.petTimer = 0;
    this.isBending = false;
    this.bendTimer = 0;
    this.isLeashed = true;
    this.leashHandSide = 'left';

    // Chat / Emote bubble
    /** @type {any} */
    this.chatText = null;
    this.chatTimer = 0;
    /** @type {any} */
    this.emote = null;
    this.emoteTimer = 0;

    // Input state
    this.keys = {
      up: false,
      down: false,
      left: false,
      right: false
    };

    // Gait & heading state
    /** @type {any} */
    this.dog = null;
    /** @type {string} */
    this.gait = Gait.STAND;
    this.targetHeading = this.angle;
    this.jogTimer = 0;
    this.jogCooldown = 0;
    this.stepOffTimer = 0;
    this.stepOffActive = false;

    // Leash arm pose state (updated each frame while leashed)
    this.leashArmExtensionPx = LEASH_ARM_BASE_REACH_PX;
    this.leashArmTension = 0;
    this.leashDistance = 0;

    // Wander mode (KeyW autopilot stroll) state
    this.wanderMode = false;
    this.wanderPhase = 0;
    this.wanderBaseHeading = this.angle;
    this.wanderTargetHeading = this.angle;
    // Zone id the owner most recently arrived from (used to avoid immediately
    // re-targeting the warp gate we just came through).
    /** @type {string | null} */
    this.lastArrivedFromZoneId = null;

    // Brake-light feedback pulse (rear brake sector flash)
    this.brakeLightFeedback = {
      active: false,
      startedAt: 0,
      durationMs: 250,
      peakFillAlpha: 0.6,
      peakStrokeAlpha: 0.9,
      color: '#ef4444'
    };

    // Gait-change event hook (wired by main.js to spawn speed badges).
    // Signature: (prevGait, nextGait) => void
    /** @type {((prev: string, next: string) => void) | null} */
    this.onGaitChange = null;
  }

  triggerBrakeLight(now = (typeof performance !== 'undefined' ? performance.now() : Date.now())) {
    this.brakeLightFeedback.active = true;
    this.brakeLightFeedback.startedAt = now;
  }

  // Normalized leash tension in [0, 1]. Derived from leash distance and the
  // dog's pulling state. Falls back gracefully when no dog reference exists.
  getLeashTension() {
    const dog = this.dog || null;
    let dist = this.leashDistance;
    if ((!dist || !isFinite(dist)) && dog) {
      dist = Math.hypot(/** @type {any} */ (dog).x - this.x, /** @type {any} */ (dog).y - this.y);
    }
    if (!dist || !isFinite(dist)) dist = 0;
    let tension = clamp01(dist / LEASH_ARM_TENSION_RAMP_PX);
    if (dog && /** @type {any} */ (dog).isPullingLeash) {
      tension = Math.max(tension, 0.85);
    }
    return tension;
  }

  // Compute the leash hand position in owner-local space.
  // Local frame: +x = forward (heading), +y = screen-right of heading.
  // This is the SINGLE SOURCE OF TRUTH for both rendering and the anchor.
  computeLeashHandLocal() {
    const sideSign = this.leashHandSide === 'left' ? -1 : 1;
    const tension = this.getLeashTension();

    const shoulderX = 0;
    const shoulderY = sideSign * LEASH_ARM_SHOULDER_OFFSET_PX;

    // Keep the visual arm reach natural so the arm never telescopes 30px down
    // past the owner's feet.
    const reach = Math.min(
      20,
      lerpNum(LEASH_ARM_BASE_REACH_PX, LEASH_ARM_MAX_REACH_PX, tension)
    );

    // Reduced stride oscillation on the holding arm only.
    // NOTE: armAngle is in RADIANS, so the swing must be an angular amplitude
    // (not a pixel displacement). 0.35 rad * LEASH_ARM_SWING_SCALE (0.15)
    // yields ~0.0525 rad (~3 deg) of gentle, stabilized leash-hand vibration.
    const swingAngle = this.isMoving ? 0.35 : 0;
    const swing = Math.sin(this.walkPhase) * swingAngle * LEASH_ARM_SWING_SCALE * sideSign;

    const dog = this.dog;
    const hasDog = Boolean(
      dog && typeof dog.x === 'number' && typeof dog.y === 'number'
    );

    // Transform the dog vector into owner-local coordinates.
    // +x = forward (heading), +y = screen-right of heading.
    let dogLocalX = 0;
    let dogLocalY = 0;
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    if (hasDog) {
      const dxW = dog.x - this.x;
      const dyW = dog.y - (this.y - 3);
      dogLocalX = dxW * c + dyW * s;  // +forward, -behind
      dogLocalY = -dxW * s + dyW * c; // -left, +right
    }

    // A needy/pooping dog anchors the owner (hold-up), so the arm may tuck to
    // the hip. During normal movement the dog is kept ahead of the shoulder
    // line, so a 90°+ turn must never snap the arm behind the back.
    const dogAnchoring = Boolean(
      dog && (dog.isPooping || dog.isHungry || dog.needsGrooming || dog.isTired)
    );
    if (hasDog && (dogLocalX < -2 || (dogAnchoring && (dogLocalX < 18 || (dogLocalY * sideSign) < 0)))) {
      // "tucked_hip": the dog lags behind the forward heel slot OR has crossed
      // to the opposite lateral side of the owner's heading. Compute the hand
      // directly in the 2.5D screen space of the leash-holding shoulder so it
      // always hangs compactly at the owner's hip across all 360° angles.
      const shoulderSpan = 10.5;
      const shScreenX = -sideSign * s * shoulderSpan;
      const shScreenY = -7 + (sideSign * c * 0.36 * shoulderSpan);

      // Always extend the arm OUTSIDE the torso silhouette so the sleeve is
      // never hidden inside the blue jacket rectangle (|x| <= 10.5).
      const baseSign = (c < -0.25)
        ? 1
        : ((c > 0.25 && s < 0.25) || s < -0.15 ? -1 : 1);
      const outSign = sideSign === -1 ? baseSign : -baseSign;
      // Always clear the torso silhouette (10.5px half-width) across all
      // headings, even when the shoulder projects near the body centre
      // (e.g. walking due East/West where |shScreenX| < 5).
      const handWorldX = outSign * Math.max(
        11.5,
        Math.abs(shScreenX) + LEASH_ARM_SIDE_EXTEND_PX
      );
      const handWorldY = shScreenY + LEASH_ARM_DROP_PX;

      // Back-project (handWorldX, handWorldY) into owner-local (x, y).
      const x = handWorldX * c + handWorldY * s;
      const y = -handWorldX * s + handWorldY * c;

      return {
        x,
        y,
        shoulderX,
        shoulderY,
        armAngle: Math.atan2(y - shoulderY, x - shoulderX),
        reach: Math.hypot(x - shoulderX, y - shoulderY),
        tension,
        pose: 'straight_behind',
        hasElbowBend: false,
        elbowBendScreenX: 0,
        elbowBendScreenY: 0,
        elbowLocalX: (shoulderX + x) * 0.5,
        elbowLocalY: (shoulderY + y) * 0.5
      };
    }

    // "forward_heel": standard forward-flank pose on the leash-hand side.
    // Used when there is no dog reference or the dog is beside/ahead.
    const armAngle = sideSign * (0.08 + 0.10 * (1 - tension)) + swing;
    const x = shoulderX + Math.cos(armAngle) * reach;
    const y = shoulderY + Math.sin(armAngle) * reach;
    return {
      x,
      y,
      shoulderX,
      shoulderY,
      armAngle,
      reach,
      tension,
      pose: 'forward_heel',
      hasElbowBend: false,
      elbowBendScreenX: 0,
      elbowBendScreenY: 0,
      elbowLocalX: (shoulderX + x) * 0.5,
      elbowLocalY: (shoulderY + y) * 0.5
    };
  }

  getLeashHandAnchor(preferredSide = this.leashHandSide || 'left') {
    const side = preferredSide === 'left' ? 'left' : 'right';
    this.leashHandSide = side;

    const local = this.computeLeashHandLocal();
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    // Match the rendered grip hand exactly: draw() places the torso at
    // `this.y - 3 + kneelDrop` and the leash arm hand at torso-relative
    // coordinates, so the anchor must include the same -3 vertical offset.
    const torsoYOffset = -3;
    return {
      x: this.x + local.x * c - local.y * s,
      y: this.y + torsoYOffset + local.x * s + local.y * c
    };
  }

  // --- Gait API ---

  getCurrentSpeed() {
    return /** @type {Record<string, number>} */ (GAIT_SPEEDS)[this.gait] || 0;
  }

  /** @param {any} radians */
  setTargetHeading(radians) {
    if (typeof radians !== 'number' || !isFinite(radians)) return;
    // Heading-only update. Gait transitions are the caller's responsibility
    // (e.g. main.js explicitly promotes STAND -> STROLL on a field press).
    this.targetHeading = radians;
    // Turn-on-the-spot: while STAND, snap the facing angle immediately.
    if (this.gait === Gait.STAND) {
      this.angle = radians;
    }
  }

  /** @param {any} nextGait */
  setGait(nextGait, _options = {}) {
    // WANDER is a valid autopilot gait even though it is not part of the
    // manual GAIT_ORDER cycle.
    if (nextGait !== Gait.WANDER && !GAIT_ORDER.includes(nextGait)) return;
    if (nextGait === this.gait) return;

    const prevGait = this.gait;

    // Clamp upward transitions into JOG while cooldown is active
    if (nextGait === Gait.JOG && this.jogCooldown > 0) {
      nextGait = Gait.WALK;
    }

    // If the clamp collapsed the transition back to the current gait, bail.
    if (nextGait === this.gait) return;

    // Leaving JOG starts cooldown
    if (this.gait === Gait.JOG && nextGait !== Gait.JOG) {
      this.jogCooldown = JOG_COOLDOWN;
      this.jogTimer = 0;
    }

    // Entering JOG starts timer
    if (nextGait === Gait.JOG) {
      this.jogTimer = JOG_DURATION;
    }

    // Leaving STAND begins step-off alignment window
    if (this.gait === Gait.STAND && nextGait !== Gait.STAND) {
      this.stepOffActive = true;
      this.stepOffTimer = STEP_OFF_MAX_DURATION;
    }

    this.gait = nextGait;

    // Keep the legacy `speed` field in sync with the active gait speed.
    if (nextGait === Gait.WANDER) {
      this.speed = GAIT_SPEEDS[Gait.WANDER];
    }

    // Keep targetHeading synced to current angle when stopping
    if (nextGait === Gait.STAND) {
      this.targetHeading = this.angle;
      this.stepOffActive = false;
      this.stepOffTimer = 0;
    }

    // Keep isMoving and velocity in sync immediately so no stale motion
    // survives a gait change (e.g. boundary collision forcing STAND).
    this.isMoving = this.gait !== Gait.STAND;
    if (!this.isMoving) {
      this.vx = 0;
      this.vy = 0;
    }

    // Fire the gait-change hook at the transition source so downstream
    // consumers (e.g. speed badges) never rely on fragile frame polling.
    if (typeof this.onGaitChange === 'function') {
      this.onGaitChange(prevGait, this.gait);
    }
  }

  /** @param {any} delta */
  stepGait(delta) {
    const dir = delta > 0 ? 1 : (delta < 0 ? -1 : 0);
    if (dir === 0) return;
    const idx = this.gait === Gait.WANDER
      ? 1
      : GAIT_ORDER.indexOf(/** @type {any} */ (this.gait));
    const nextIdx = Math.max(0, Math.min(GAIT_ORDER.length - 1, idx + dir));
    if (nextIdx === idx) return;
    this.setGait(GAIT_ORDER[nextIdx]);
  }

  // --- Wander mode (autopilot stroll) ---

  getWanderSpeed() {
    return GAIT_SPEEDS[WANDER_SPEED] || 0;
  }

  // Resolve the list of warp gates available in the current world.
  /** @param {any} world */
  _getWarpGates(world) {
    if (!world) return [];
    if (Array.isArray(world.warpGates)) return world.warpGates;
    if (world.zoneConfig && Array.isArray(world.zoneConfig.warpGates)) {
      return world.zoneConfig.warpGates;
    }
    return [];
  }

  // Pick the next warp gate to journey toward. Prefers gates whose
  // targetZoneId differs from the zone we most recently arrived from so the
  // owner journeys through all locations one after another.
  /** @param {any} world */
  _pickWanderWarpGate(world) {
    const gates = this._getWarpGates(world);
    if (!gates.length) return null;

    /** @param {any} g */
    const candidates = gates.filter((/** @type {any} */ g) =>
      g && g.targetZoneId && g.targetZoneId !== this.lastArrivedFromZoneId
    );
    const pool = candidates.length ? candidates : gates;

    // Prefer the closest candidate so the journey feels natural.
    let best = null;
    let bestDistSq = Infinity;
    for (const g of pool) {
      if (!g || typeof g.x !== 'number' || typeof g.y !== 'number') continue;
      const dx = g.x - this.x;
      const dy = g.y - this.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = g;
      }
    }
    return best;
  }

  // Probe a point ahead of the owner for world-boundary or obstacle blockage.
  // Returns true when the probe point is blocked.
  /**
   * @param {any} px
   * @param {any} py
   * @param {any} world
   */
  _isWanderProbeBlocked(px, py, world) {
    if (!world) return false;

    const selfRadius = (this.radius || 16);
    const clearancePad = 10;

    // World bounds check (respect owner radius + small margin)
    const w = (typeof world.width === 'number') ? world.width : null;
    const h = (typeof world.height === 'number') ? world.height : null;
    if (w !== null && h !== null) {
      const margin = selfRadius + 16;
      if (px < margin || py < margin || px > w - margin || py > h - margin) {
        return true;
      }
    }

    // Real Field getWorldObstacles() check (circles & rects)
    if (typeof world.getWorldObstacles === 'function') {
      const worldObs = world.getWorldObstacles();
      if (Array.isArray(worldObs)) {
        for (const o of worldObs) {
          if (!o || typeof o.x !== 'number' || typeof o.y !== 'number') continue;
          if (o.kind === 'rect' || o.type === 'rect' || o.shape === 'rect') {
            const baseHw = typeof o.hw === 'number' ? o.hw : (typeof o.w === 'number' ? o.w / 2 : 20);
            const baseHh = typeof o.hh === 'number' ? o.hh : (typeof o.h === 'number' ? o.h / 2 : 15);
            const hw = baseHw + selfRadius + clearancePad;
            const hh = baseHh + selfRadius + clearancePad;
            if (Math.abs(px - o.x) < hw && Math.abs(py - o.y) < hh) return true;
          } else {
            const baseR = typeof o.r === 'number' ? o.r : (typeof o.radius === 'number' ? o.radius : 20);
            const reach = baseR + selfRadius + clearancePad;
            const dx = px - o.x;
            const dy = py - o.y;
            if (dx * dx + dy * dy < reach * reach) return true;
          }
        }
      }
    }

    // Direct Field scenery arrays check (trees, benches, bins, waterTower, rockOutcrops, landmarks)
    if (Array.isArray(world.trees)) {
      for (const t of world.trees) {
        if (!t || typeof t.x !== 'number') continue;
        const ty = (typeof t.depthY === 'number') ? t.depthY : t.y;
        if (typeof ty !== 'number') continue;
        const tr = (typeof t.trunkRadius === 'number') ? t.trunkRadius : ((typeof t.radius === 'number') ? t.radius * 0.28 : 18);
        const reach = tr + selfRadius + clearancePad;
        const dx = px - t.x;
        const dy = py - ty;
        if (dx * dx + dy * dy < reach * reach) return true;
      }
    }
    if (Array.isArray(world.benches)) {
      for (const b of world.benches) {
        if (!b || typeof b.x !== 'number' || typeof b.y !== 'number') continue;
        const isVertical = b.angle && Math.abs(Math.sin(b.angle)) > 0.7;
        const hw = ((isVertical ? b.h : b.w) || 64) / 2 + selfRadius + clearancePad;
        const hh = ((isVertical ? b.w : b.h) || 26) / 2 + selfRadius + clearancePad;
        if (Math.abs(px - b.x) < hw && Math.abs(py - b.y) < hh) return true;
      }
    }
    if (Array.isArray(world.bins)) {
      for (const b of world.bins) {
        if (!b || typeof b.x !== 'number' || typeof b.y !== 'number') continue;
        const reach = (typeof b.radius === 'number' ? b.radius : (typeof b.r === 'number' ? b.r : 12)) + selfRadius + clearancePad;
        const dx = px - b.x;
        const dy = py - b.y;
        if (dx * dx + dy * dy < reach * reach) return true;
      }
    }
    if (world.waterTower && typeof world.waterTower.x === 'number' && typeof world.waterTower.y === 'number') {
      const reach = (typeof world.waterTower.radius === 'number' ? world.waterTower.radius : (typeof world.waterTower.r === 'number' ? world.waterTower.r : 42)) + selfRadius + clearancePad;
      const dx = px - world.waterTower.x;
      const dy = py - world.waterTower.y;
      if (dx * dx + dy * dy < reach * reach) return true;
    }
    if (Array.isArray(world.rockOutcrops)) {
      for (const r of world.rockOutcrops) {
        if (!r || typeof r.x !== 'number') continue;
        const ry = (typeof r.depthY === 'number') ? (r.depthY - 8) : r.y;
        if (typeof ry !== 'number') continue;
        const reach = (typeof r.r === 'number' ? r.r : (typeof r.radius === 'number' ? r.radius : 24)) + selfRadius + clearancePad;
        const dx = px - r.x;
        const dy = py - ry;
        if (dx * dx + dy * dy < reach * reach) return true;
      }
    }
    if (Array.isArray(world.landmarks)) {
      for (const l of world.landmarks) {
        if (!l || typeof l.x !== 'number') continue;
        const ly = (typeof l.depthY === 'number') ? l.depthY : l.y;
        if (typeof ly !== 'number') continue;
        const reach = (typeof l.radius === 'number' ? l.radius : (typeof l.r === 'number' ? l.r : 32)) + selfRadius + clearancePad;
        const dx = px - l.x;
        const dy = py - ly;
        if (dx * dx + dy * dy < reach * reach) return true;
      }
    }

    // Obstacle colliders check (world.getColliders() and/or world.colliders)
    const collidersList = [];
    if (typeof world.getColliders === 'function') {
      const gc = world.getColliders();
      if (Array.isArray(gc)) collidersList.push(...gc);
    }
    if (Array.isArray(world.colliders)) {
      collidersList.push(...world.colliders);
    }
    for (const c of collidersList) {
      if (!c) continue;
      const cx = (typeof c.x === 'number') ? c.x : null;
      const cy = (typeof c.y === 'number') ? c.y : null;
      if (cx === null || cy === null) continue;
      const cr = (typeof c.radius === 'number') ? c.radius : (typeof c.r === 'number' ? c.r : 0);
      const reach = cr + selfRadius + clearancePad;
      const dx = px - cx;
      const dy = py - cy;
      if (dx * dx + dy * dy < reach * reach) return true;
    }

    // World obstacles (rectangular) check
    const obstacles = Array.isArray(world.obstacles) ? world.obstacles : null;
    if (obstacles) {
      for (const o of obstacles) {
        if (!o) continue;
        const ox = (typeof o.x === 'number') ? o.x : null;
        const oy = (typeof o.y === 'number') ? o.y : null;
        if (ox === null || oy === null) continue;
        const ow = (typeof o.w === 'number') ? o.w : (typeof o.width === 'number' ? o.width : 0);
        const oh = (typeof o.h === 'number') ? o.h : (typeof o.height === 'number' ? o.height : 0);
        const pad = (this.radius || 16);
        if (px > ox - pad && px < ox + ow + pad && py > oy - pad && py < oy + oh + pad) {
          return true;
        }
      }
    }

    return false;
  }

  // Multi-sample corridor check: probes several points along a ray from the
  // owner's current position in the given heading. Returns true if any sample
  // is blocked.
  /** @param {any} heading */
  _isWanderRayBlocked(heading, maxDist = WANDER_LOOKAHEAD_PX, world = null, sampleCount = 4) {
    let resolvedWorld = world;
    let resolvedDist = maxDist;
    if (typeof maxDist === 'object' && maxDist !== null) {
      resolvedWorld = maxDist;
      resolvedDist = (typeof world === 'number') ? world : WANDER_LOOKAHEAD_PX;
    }
    if (!resolvedWorld) return false;
    const cosH = Math.cos(heading);
    const sinH = Math.sin(heading);
    const count = (typeof sampleCount === 'number' && sampleCount > 0) ? Math.floor(sampleCount) : 4;
    for (let i = 1; i <= count; i++) {
      const dist = resolvedDist * (i / count);
      if (this._isWanderProbeBlocked(this.x + cosH * dist, this.y + sinH * dist, resolvedWorld)) {
        return true;
      }
    }
    return false;
  }

  // Per-frame autopilot stepper. Advances a smooth meandering heading at
  // Gait.STROLL speed, steering away from obstacles and world boundaries.
  /**
   * @param {any} dt
   * @param {any} world
   */
  updateWander(dt, world) {
    if (!this.wanderMode) return;

    // Advance drift phase
    this.wanderPhase += WANDER_DRIFT_FREQUENCY * Math.PI * 2 * dt;

    const probeDist = WANDER_LOOKAHEAD_PX;

    // Warp-journey steering: bias the base heading toward the next warp gate.
    const gate = this._pickWanderWarpGate(world);
    if (gate) {
      const gateAngle = Math.atan2(gate.y - this.y, gate.x - this.x);
      if (!this._isWanderRayBlocked(gateAngle, probeDist, world)) {
        // Direct corridor to the gate is clear: smoothly rotate toward it.
        const gateDelta = angleDelta(this.wanderBaseHeading, gateAngle);
        const gateTurn = Math.min(Math.abs(gateDelta), 1.8 * dt);
        this.wanderBaseHeading += Math.sign(gateDelta) * gateTurn;
      }
      // Else: keep the current base heading steady until clear of the
      // obstacle so we do not pull back into the tree.
    }

    // Base target heading (no sinusoidal weaving).
    let targetHeading = this.wanderBaseHeading;

    // Multi-sample corridor check: if the base heading is blocked, search a
    // fan of candidate offsets and pick the unblocked one closest to the
    // owner's current heading (prevents left/right oscillation).
    if (this._isWanderRayBlocked(targetHeading, probeDist, world)) {
      const offsets = [
        Math.PI / 12, -Math.PI / 12,
        Math.PI / 6, -Math.PI / 6,
        Math.PI / 4, -Math.PI / 4,
        Math.PI / 3, -Math.PI / 3,
        Math.PI / 2, -Math.PI / 2,
        (2 * Math.PI) / 3, -(2 * Math.PI) / 3
      ];
      let chosen = null;
      let bestAngularDist = Infinity;
      for (const off of offsets) {
        const testHeading = targetHeading + off;
        if (!this._isWanderRayBlocked(testHeading, probeDist, world)) {
          const angDist = Math.abs(angleDelta(this.angle, testHeading));
          if (angDist < bestAngularDist) {
            bestAngularDist = angDist;
            chosen = testHeading;
          }
        }
      }
      if (chosen !== null) {
        targetHeading = chosen;
        // Steer the base heading toward the chosen tangent at the max turn
        // rate so we do not re-target the obstacle every frame.
        const baseDelta = angleDelta(this.wanderBaseHeading, chosen);
        this.wanderBaseHeading += Math.sign(baseDelta) *
          Math.min(Math.abs(baseDelta), WANDER_MAX_TURN_RATE * dt);
      } else {
        // Fully boxed in: reverse the base heading to escape.
        this.wanderBaseHeading += Math.PI;
        targetHeading = this.wanderBaseHeading;
      }
    }

    this.wanderTargetHeading = targetHeading;

    // Clamp heading change to the wander max turn rate.
    const maxStep = WANDER_MAX_TURN_RATE * dt;
    const delta = angleDelta(this.angle, targetHeading);
    if (Math.abs(delta) <= maxStep) {
      this.angle = targetHeading;
    } else {
      this.angle += Math.sign(delta) * maxStep;
    }
    this.angle = ((this.angle + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (this.angle < -Math.PI) this.angle += Math.PI * 2;

    // Keep targetHeading synced so external readers see the wander intent.
    this.targetHeading = this.angle;

    // Force WANDER gait while wandering. Route through setGait so that
    // leaving JOG starts the normal JOG_COOLDOWN, isMoving is synced, and
    // onGaitChange fires for downstream consumers (e.g. speed badges).
    if (this.gait !== Gait.WANDER) {
      this.setGait(Gait.WANDER);
    }
    this.stepOffActive = false;
    this.stepOffTimer = 0;
  }

  // --- Heading integration ---

  /** @param {any} dt */
  _updateHeading(dt) {
    if (this.gait === Gait.STAND) {
      this.angle = this.targetHeading;
      return;
    }

    const delta = angleDelta(this.angle, this.targetHeading);
    const absDelta = Math.abs(delta);

    // Determine max turn rate
    let maxRate = /** @type {Record<string, number>} */ (GAIT_TURN_RATES)[this.gait] || GAIT_TURN_RATES[Gait.WALK];
    // The 300 deg/s step-off rate applies strictly to the STAND -> STROLL transition.
    if (this.stepOffActive && this.gait === Gait.STROLL) {
      if (absDelta <= STEP_OFF_ALIGN_TOLERANCE || this.stepOffTimer <= 0) {
        this.stepOffActive = false;
        this.stepOffTimer = 0;
      } else {
        maxRate = STEP_OFF_TURN_RATE;
      }
    } else if (this.stepOffActive) {
      // Any other gait cancels the step-off window
      this.stepOffActive = false;
      this.stepOffTimer = 0;
    }

    const maxStep = maxRate * dt;
    if (absDelta <= maxStep) {
      this.angle = this.targetHeading;
    } else {
      this.angle += Math.sign(delta) * maxStep;
    }

    // Normalize angle to [-PI, PI]
    this.angle = ((this.angle + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (this.angle < -Math.PI) this.angle += Math.PI * 2;
  }

  // --- Rear brake arc helper ---

  /**
   * @param {any} worldX
   * @param {any} worldY
   */
  isPointOnRearBrakeArc(worldX, worldY) {
    if (this.gait === Gait.STAND) return false;

    // Match the rendered ground halo ellipse geometry (see drawGroundHalo)
    const centerX = this.x;
    const centerY = this.y + 12;
    const Rx = 22;
    const Ry = 12.1;

    const dx = worldX - centerX;
    const dy = worldY - centerY;

    // Normalized elliptical distance
    const normDist = Math.hypot(dx / Rx, dy / Ry);
    if (normDist < 0.7 || normDist > 3.5) return false;

    // Normalized angle in ellipse space
    const normAngle = Math.atan2(dy / Ry, dx / Rx);
    const rearHeading = this.angle + Math.PI;
    const delta = Math.abs(angleDelta(rearHeading, normAngle));

    const halfSpan = (110 * Math.PI) / 180 / 2; // ~55 deg each side
    return delta <= halfSpan;
  }

  /**
   * @param {any} worldX
   * @param {any} worldY
   */
  isPointOnPlayer(worldX, worldY) {
    const dx = worldX - this.x;
    const dy = worldY - this.y;
    return (dx * dx + dy * dy) < (PLAYER_HIT_RADIUS * PLAYER_HIT_RADIUS);
  }

  /** @param {any} text */
  setChat(text, duration = 4.0) {
    this.chatText = text;
    this.chatTimer = duration;
  }

  /** @param {any} emote */
  setEmote(emote, duration = 3.0) {
    this.emote = emote;
    this.emoteTimer = duration;
  }

  triggerPet(duration = 0.8) {
    this.isPetting = true;
    this.petTimer = duration;
  }

  triggerPickup(duration = 0.8) {
    this.isBending = true;
    this.bendTimer = duration;
  }

  /**
   * Advances walkPhase for a remote owner based on frame displacement or synced velocity.
   * @param {number} dt
   * @param {number} [prevX]
   * @param {number} [prevY]
   * @returns {void}
   */
  updateRemoteAnimation(dt, prevX = this.x, prevY = this.y) {
    if (dt <= 0) return;
    const dispSpeed = Math.hypot(this.x - prevX, this.y - prevY) / dt;
    const velSpeed = Math.hypot(this.vx || 0, this.vy || 0);
    const speed = Math.max(dispSpeed, this.isMoving ? velSpeed : 0);
    if (speed > 2) {
      const cadence = 4.0 + (speed / 265) * 8.0;
      this.walkPhase += dt * cadence;
    }
    if (this.emoteTimer > 0) {
      this.emoteTimer = Math.max(0, this.emoteTimer - dt);
      if (this.emoteTimer === 0) {
        this.emote = null;
        /** @type {any} */ (this).emoteBubble = null;
      }
    }
    if (this.chatTimer > 0) {
      this.chatTimer = Math.max(0, this.chatTimer - dt);
      if (this.chatTimer === 0) {
        this.chatText = null;
      }
    }
    this.depthY = this.y + 12;
  }

  /**
   * @param {any} dt
   * @param {any} field
   */
  update(dt, field) {
    // Remote peers are driven authoritatively by the network interpolator.
    // Only the local owner integrates movement, gait, turning and collisions.
    if (!this.isLocal) {
      this.depthY = this.y + 12;
      return;
    }

    // 0. Leash state: while the dog is pooping on-leash the owner may still
    //    walk inside the MAX_LEASH_LENGTH radius. The owner is only stopped
    //    once the leash goes taut at the limit (handled after integration).
    const leashDog = this.dog || null;
    const leashActive = Boolean(leashDog && leashDog.isOnLeash);

    // 1. Gait persists autonomously until changed via setGait / stepGait.
    //    (Legacy directional key handling removed in movement redesign.)

    // 2. Advance gait timers
    // Decrement cooldown BEFORE the JOG expiry check so a cooldown that is
    // freshly initialised this tick is not decremented on the same tick.
    if (this.jogCooldown > 0) {
      this.jogCooldown = Math.max(0, this.jogCooldown - dt);
    }
    if (this.jogTimer > 0) {
      this.jogTimer -= dt;
      if (this.jogTimer <= 0) {
        this.jogTimer = 0;
        if (this.gait === Gait.JOG) {
          // Expire JOG -> WALK and start cooldown (do not decrement this tick)
          this.setGait(Gait.WALK);
          this.jogCooldown = JOG_COOLDOWN;
        }
      }
    }
    if (this.stepOffActive) {
      this.stepOffTimer = Math.max(0, this.stepOffTimer - dt);
    }

    // 3. Wander mode overrides normal heading integration.
    if (this.wanderMode) {
      this.updateWander(dt, field);
    } else {
      this._updateHeading(dt);
    }

    // 4. Compute velocity from gait speed and current angle
    const speed = this.getCurrentSpeed();
    if (speed > 0) {
      this.vx = Math.cos(this.angle) * speed;
      this.vy = Math.sin(this.angle) * speed;
      this.isMoving = true;
    } else {
      this.vx = 0;
      this.vy = 0;
      this.isMoving = false;
    }

    // Record the pre-integration position so the walk stride cadence can be
    // scaled by the ACTUAL ground displacement (held back by the leash).
    const prevX = this.x;
    const prevY = this.y;

    // Step-off alignment gate: hold position until facing target heading.
    if (this.stepOffActive) {
      const alignErr = Math.abs(angleDelta(this.angle, this.targetHeading));
      if (alignErr > STEP_OFF_ALIGN_TOLERANCE) {
        this.vx = 0;
        this.vy = 0;
      } else {
        this.stepOffActive = false;
      }
    }
    // Keep isMoving boolean in sync with gait for Protocol.createSyncState & rendering
    this.isMoving = this.gait !== Gait.STAND;

    // Apply movement
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // Resolve world obstacle & boundary collisions with result contract
    if (field && typeof field.resolveCollisionWithResult === 'function') {
      const res = field.resolveCollisionWithResult(this.x, this.y, this.radius, this.targetHeading);
      if (res) {
        this.x = res.x;
        this.y = res.y;
        if (res.kind === 'boundary') {
          this.setGait(Gait.STAND);
        } else if (res.kind === 'obstacle' && res.deflectedHeading !== undefined) {
          this.setTargetHeading(res.deflectedHeading);
        }
      }
    } else if (field) {
      resolveFieldCollision(this, this.radius, field);
    }

    // Re-sync motion flags after collision resolution so a boundary stop
    // never leaves stale velocity or isMoving state behind.
    this.isMoving = this.gait !== Gait.STAND;
    if (!this.isMoving) {
      this.vx = 0;
      this.vy = 0;
    }

    // Leash tether: clamp the owner within MAX_LEASH_LENGTH of the dog while
    // on-leash. Off-leash movement bypasses the clamp entirely.
    if (leashActive) {
      const dist = Math.hypot(this.x - leashDog.x, this.y - leashDog.y);
      const clamped = clampOwnerToLeash(
        { x: this.x, y: this.y },
        { x: leashDog.x, y: leashDog.y },
        MAX_LEASH_LENGTH
      );
      if (clamped) {
        this.x = clamped.x;
        this.y = clamped.y;
      }
      // On-leash pooping: once the owner hits the taut leash limit while the
      // dog is pooping, force the owner to stop walking.
      if (leashDog.isPooping && dist >= MAX_LEASH_LENGTH - 1e-3) {
        this.setGait(Gait.STAND);
        this.vx = 0;
        this.vy = 0;
        this.isMoving = false;
      }
    }

    // Advance the walk stride cadence using the ACTUAL ground displacement so
    // the owner's legs walk slowly when held back by a slow dog and stop
    // pumping when stopped at the leash limit.
    const actualDist = Math.hypot(this.x - prevX, this.y - prevY);
    const actualSpeed = dt > 0 ? actualDist / dt : 0;
    if (actualSpeed > 2) {
      const cadence = 4.0 + (actualSpeed / 265) * 8.0;
      this.walkPhase += dt * cadence;
    }

    // Update leash arm pose state (tension + extension) each frame.
    if (this.isLeashed) {
      const dog = /** @type {any} */ (this.dog) || null;
      this.leashDistance = dog ? Math.hypot(dog.x - this.x, dog.y - this.y) : 0;
      this.leashArmTension = this.getLeashTension();
      this.leashArmExtensionPx = lerpNum(
        LEASH_ARM_BASE_REACH_PX,
        LEASH_ARM_MAX_REACH_PX,
        this.leashArmTension
      );
    } else {
      this.leashArmTension = 0;
      this.leashArmExtensionPx = LEASH_ARM_BASE_REACH_PX;
    }

    this.depthY = this.y + 12;

    // Update timers
    if (this.petTimer > 0) {
      this.petTimer -= dt;
      if (this.petTimer <= 0) this.isPetting = false;
    }

    if (this.bendTimer > 0) {
      this.bendTimer -= dt;
      if (this.bendTimer <= 0) this.isBending = false;
    }

    if (this.chatTimer > 0) {
      this.chatTimer -= dt;
      if (this.chatTimer <= 0) this.chatText = null;
    }

    if (this.emoteTimer > 0) {
      this.emoteTimer -= dt;
      if (this.emoteTimer <= 0) this.emote = null;
    }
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

  // Directional 2.5D axes derived from the owner's facing angle.
  // +x = forward (heading), +y = screen-right of heading. The transverse
  // (shoulder/hip) axis is perpendicular to the heading with vertical
  // foreshortening so the silhouette reads as a 2.5D body.
  /** @param {any} angle */
  computeDirectionalAxes(angle = this.angle) {
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    return {
      cosA,
      sinA,
      // Perpendicular (transverse) axis with 2.5D vertical foreshortening.
      perpX: -sinA,
      perpY: cosA * 0.36
    };
  }

  /** @param {any} ctx */
  draw(ctx) {
    // Expose the directional axes to the renderer so the shoulder/hip
    // rotation math lives on the entity (single source of truth).
    const axes = this.computeDirectionalAxes(this.angle);
    return renderOwner(this, ctx, axes);
  }
}

// Static exports for test/tooling access
Owner.GAIT_SPEEDS = GAIT_SPEEDS;
Owner.PLAYER_HIT_RADIUS = PLAYER_HIT_RADIUS;
Owner.STEP_OFF_ALIGN_TOLERANCE = STEP_OFF_ALIGN_TOLERANCE;
Owner.LEASH_ARM_SWING_SCALE = LEASH_ARM_SWING_SCALE;
Owner.LEASH_ARM_BASE_REACH_PX = LEASH_ARM_BASE_REACH_PX;
Owner.LEASH_ARM_MAX_REACH_PX = LEASH_ARM_MAX_REACH_PX;
Owner.LEASH_ARM_TENSION_RAMP_PX = LEASH_ARM_TENSION_RAMP_PX;
Owner.LEASH_ARM_SHOULDER_OFFSET_PX = LEASH_ARM_SHOULDER_OFFSET_PX;
Owner.LEASH_ARM_HAND_RADIUS_PX = LEASH_ARM_HAND_RADIUS_PX;
Owner.LEASH_ARM_SIDE_EXTEND_PX = LEASH_ARM_SIDE_EXTEND_PX;
Owner.LEASH_ARM_DROP_PX = LEASH_ARM_DROP_PX;
Owner.WANDER_SPEED = WANDER_SPEED;
Owner.WANDER_MAX_TURN_RATE = WANDER_MAX_TURN_RATE;
Owner.WANDER_DRIFT_AMPLITUDE = WANDER_DRIFT_AMPLITUDE;
Owner.WANDER_DRIFT_FREQUENCY = WANDER_DRIFT_FREQUENCY;
Owner.WANDER_LOOKAHEAD_PX = WANDER_LOOKAHEAD_PX;
