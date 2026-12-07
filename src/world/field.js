// @ts-check
// The Downs (The Downs & North Meadows, The Downs) - Top-Down Environment, Camera & Depth-Sorted Rendering Engine
import { ParticleSystem } from '../systems/particles.js';
import { getZoneConfig } from './zones.js';
import {
  initBiomeScenery,
  bakeBiomeGround,
  renderCoastalSurf,
  renderWarpSignpost,
  renderLandmark,
  DOWNS_KEEPOUT,
  isClearOfKeepouts
} from './zone_biomes.js';

/**
 * @typedef {import('../types/domain').Vec2} Vec2
 */

/**
 * @typedef {Object} Tree
 * @property {string} id
 * @property {number} x
 * @property {number} y
 * @property {number} radius
 * @property {string} type
 * @property {number} trunkRadius
 * @property {number} depthY
 * @property {number} [r]
 * @property {string} [variant]
 * @property {boolean} [isAncient]
 */

/**
 * @typedef {Object} Bench
 * @property {string} id
 * @property {number} x
 * @property {number} y
 * @property {number} w
 * @property {number} h
 * @property {number} angle
 * @property {number} depthY
 */

/**
 * @typedef {Object} Bin
 * @property {string} id
 * @property {number} x
 * @property {number} y
 * @property {number} radius
 * @property {number} depthY
 * @property {boolean} isBin
 */

/**
 * @typedef {Object} WaterTower
 * @property {string} id
 * @property {string} name
 * @property {number} x
 * @property {number} y
 * @property {number} radius
 * @property {number} depthY
 * @property {boolean} isLandmark
 */

/**
 * @typedef {Object} RockOutcrop
 * @property {string} id
 * @property {number} x
 * @property {number} y
 * @property {number} w
 * @property {number} h
 * @property {number} depthY
 * @property {number} [r]
 */

/**
 * @typedef {Object} Streetlamp
 * @property {string} id
 * @property {number} x
 * @property {number} y
 * @property {number} radius
 * @property {number} glowRadius
 * @property {number} intensity
 * @property {string} color
 * @property {number} depthY
 * @property {boolean} isLamp
 */

/**
 * @typedef {Object} WarpGate
 * @property {string} [id]
 * @property {string} [label]
 * @property {number} x
 * @property {number} y
 * @property {number} [radius]
 * @property {string} [targetZone]
 * @property {string} [targetZoneId]
 * @property {number} [targetX]
 * @property {number} [targetY]
 * @property {string} [icon]
 * @property {string} [facing]
 */

/**
 * @typedef {Object} Landmark
 * @property {string} id
 * @property {number} x
 * @property {number} y
 * @property {number} [depthY]
 * @property {number} [radius]
 */

/**
 * @typedef {Object} Wildflower
 * @property {number} x
 * @property {number} y
 * @property {string} type
 * @property {number} size
 */

/**
 * @typedef {Object} Boundary
 * @property {string} id
 * @property {number} x
 * @property {number} y
 * @property {number} w
 * @property {number} h
 * @property {string} type
 */

/**
 * @typedef {Object} AmbientParticle
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {number} swaySpeed
 * @property {number} swayAmp
 * @property {number} radius
 * @property {number} alpha
 */

/**
 * @typedef {Object} Leaf
 * @property {number} dx
 * @property {number} dy
 * @property {string} color
 * @property {number} w
 * @property {number} h
 * @property {number} angle
 */

/**
 * @typedef {Object} LeafCluster
 * @property {string} id
 * @property {number} x
 * @property {number} y
 * @property {number} radius
 * @property {string} treeType
 * @property {boolean} isScattered
 * @property {number} scatterTimer
 * @property {Leaf[]} leaves
 */

/**
 * @typedef {Object} Stick
 * @property {string} id
 * @property {number} x
 * @property {number} y
 * @property {number} length
 * @property {number} angle
 * @property {string} treeId
 * @property {boolean} isCarried
 * @property {Object|null} carrier
 */

/**
 * @typedef {Object} ScentTrail
 * @property {string} id
 * @property {number} x
 * @property {number} y
 * @property {string} type
 * @property {string|null} sourceId
 * @property {number} life
 * @property {number} maxLife
 */

/**
 * @typedef {Object} PoopPile
 * @property {string} [id]
 * @property {number} x
 * @property {number} y
 * @property {number} [depthY]
 * @property {boolean} [isCleaned]
 * @property {number} [dist]
 * @property {(dt: number) => void} [update]
 * @property {(ctx: CanvasRenderingContext2D) => void} [draw]
 */

/**
 * @typedef {Object} DynamicEntity
 * @property {number} x
 * @property {number} y
 * @property {number} [vx]
 * @property {number} [vy]
 * @property {number} [radius]
 * @property {number} [depthY]
 * @property {number} [angle]
 * @property {boolean} [isLocal]
 * @property {boolean} [isLeashed]
 * @property {(ctx: CanvasRenderingContext2D) => void} [draw]
 */

/**
 * @typedef {Object} RenderListItem
 * @property {string} type
 * @property {number} [y]
 * @property {number} [depthY]
 * @property {Tree|Bench|Bin|WaterTower|RockOutcrop|Streetlamp|WarpGate|Landmark|PoopPile|DynamicEntity} [data]
 */

/**
 * @typedef {Object} CollisionResult
 * @property {number} x
 * @property {number} y
 * @property {'warp'|'boundary'|'obstacle'|'none'} kind
 * @property {number} [deflectedHeading]
 */

/**
 * @typedef {Object} WorldObstacle
 * @property {'circle'|'rect'} kind
 * @property {number} x
 * @property {number} y
 * @property {number} [r]
 * @property {number} [hw]
 * @property {number} [hh]
 */

/**
 * @typedef {Object} Waypoint
 * @property {number} x
 * @property {number} y
 * @property {string} [id]
 * @property {boolean} [isBench]
 * @property {boolean} [isOverlook]
 */

/**
 * @typedef {Object} CameraLike
 * @property {number} x
 * @property {number} y
 * @property {number} [zoom]
 * @property {number} [viewportWidth]
 * @property {number} [viewportHeight]
 * @property {number} [width]
 * @property {number} [height]
 */

// Shortest-arc wrapped delta from a to b (radians)
/**
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
function angleDeltaLocal(a, b) {
  let delta = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

export class Camera {
  /**
   * @param {number} [viewportWidth]
   * @param {number} [viewportHeight]
   * @param {number} [worldWidth]
   * @param {number} [worldHeight]
   * @param {number} [zoom]
   */
  constructor(viewportWidth = 1280, viewportHeight = 720, worldWidth = 3200, worldHeight = 2400, zoom = 1.0) {
    if (worldWidth === 2600 && worldHeight === 1900) {
      worldWidth = 3200;
      worldHeight = 2400;
    }
    this.viewportWidth = viewportWidth;
    this.viewportHeight = viewportHeight;
    this.worldWidth = worldWidth;
    this.worldHeight = worldHeight;
    this.zoom = typeof zoom === 'number' && zoom > 0 ? zoom : 1.0;
    const viewWorldW = this.viewportWidth / this.zoom;
    const viewWorldH = this.viewportHeight / this.zoom;
    this.x = (this.worldWidth - viewWorldW) / 2;
    this.y = (this.worldHeight - viewWorldH) / 2;
    /** @type {DynamicEntity|null} */
    this.target = null;
    this.lerpSpeed = 0.08;
  }

  /**
   * @param {number} width
   * @param {number} height
   * @param {number|null} [zoom]
   * @returns {void}
   */
  resize(width, height, zoom = null) {
    this.viewportWidth = width;
    this.viewportHeight = height;
    if (typeof zoom === 'number' && zoom > 0) {
      this.zoom = zoom;
    }
  }

  /**
   * @param {DynamicEntity|null} target
   * @returns {void}
   */
  follow(target) {
    this.target = target;
  }

  /**
   * @param {number} dt
   * @returns {void}
   */
  update(dt) {
    if (!this.target) return;

    const viewWorldW = this.viewportWidth / this.zoom;
    const viewWorldH = this.viewportHeight / this.zoom;
    const targetCenterX = this.target.x - viewWorldW / 2;
    const targetCenterY = this.target.y - viewWorldH / 2;

    this.x += (targetCenterX - this.x) * (1 - Math.exp(-this.lerpSpeed * 60 * dt));
    this.y += (targetCenterY - this.y) * (1 - Math.exp(-this.lerpSpeed * 60 * dt));

    // Clamp camera within world bounds
    // Accounts for zoom (base clamping: Math.max(0, this.worldWidth - this.viewportWidth))
    const maxX = Math.max(0, this.worldWidth - viewWorldW); // Math.max(0, this.worldWidth - this.viewportWidth)
    // Accounts for zoom (base clamping: Math.max(0, this.worldHeight - this.viewportHeight))
    const maxY = Math.max(0, this.worldHeight - viewWorldH); // Math.max(0, this.worldHeight - this.viewportHeight)
    this.x = Math.max(0, Math.min(maxX, this.x));
    this.y = Math.max(0, Math.min(maxY, this.y));
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @returns {void}
   */
  apply(ctx) {
    ctx.save();
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-Math.round(this.x), -Math.round(this.y));
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @returns {void}
   */
  restore(ctx) {
    ctx.restore();
  }

  /**
   * @param {number} worldX
   * @param {number} worldY
   * @returns {Vec2}
   */
  worldToScreen(worldX, worldY) {
    return {
      x: (worldX - this.x) * this.zoom,
      y: (worldY - this.y) * this.zoom
    };
  }

  /**
   * @param {number} screenX
   * @param {number} screenY
   * @returns {Vec2}
   */
  screenToWorld(screenX, screenY) {
    const rawX = screenX / this.zoom + this.x;
    const rawY = screenY / this.zoom + this.y;
    return {
      x: Math.max(0, Math.min(this.worldWidth, rawX)),
      y: Math.max(0, Math.min(this.worldHeight, rawY))
    };
  }
}

export class Field {
  /**
   * @param {number} [width]
   * @param {number} [height]
   */
  constructor(width = 3200, height = 2400) {
    if (width === 2600 && height === 1900) {
      width = 3200;
      height = 2400;
    }
    this.width = width;
    this.height = height;

    // Zone / biome configuration
    this.zoneConfig = getZoneConfig('the-downs');
    this.zoneId = this.zoneConfig.id;
    /** @type {WarpGate[]} */
    this.warpGates = (this.zoneConfig.warpGates || []).map(g => ({ ...g }));

    // Rich procedural grass tones
    this.grassBase = '#3e6b2c';
    this.grassDark = '#335824';
    this.grassLight = '#4c8237';
    this.grassMown = '#447831';

    // Path colors: Cotswold gravel avenue and secondary woodland trails
    this.pathColor = '#c8b693';
    this.pathEdge = '#968160';
    this.pathDetail = '#ded3be';
    this.dirtPathColor = '#8c7353';
    this.dirtPathEdge = '#6f573c';

    // Static park scenery objects
    /** @type {Tree[]} */
    this.trees = [];
    /** @type {Bench[]} */
    this.benches = [];
    /** @type {Bin[]} */
    this.bins = [];
    /** @type {WaterTower|null} */
    this.waterTower = null;
    /** @type {Landmark[]} */
    this.landmarks = [];
    /** @type {RockOutcrop[]} */
    this.rockOutcrops = [];
    /** @type {Wildflower[]} */
    this.wildflowers = [];
    /** @type {Boundary[]} */
    this.boundaries = [];
    /** @type {AmbientParticle[]} */
    this.ambientParticles = [];
    /** @type {Streetlamp[]} */
    this.streetlamps = [];
    /** @type {PoopPile[]} */
    this.poopPiles = [];
    this.windTime = 0;
    /** @type {import('./environment.js').EnvironmentSystem|null} */
    this.environment = null;
    this.particleSystem = new ParticleSystem();
    /** @type {LeafCluster[]} */
    this.leafClusters = [];
    /** @type {Stick[]} */
    this.sticks = [];
    /** @type {ScentTrail[]} */
    this.scentTrails = [];

    this.initScenery();
    this.initParticles();

    this.bakedCanvas = this.createOffscreenCanvas(this.width, this.height);
    this.bakeGround();
  }

  /**
   * Switch the field to a different zone, re-initialising biome scenery and
   * re-baking the ground layer.
   *
   * @param {string} zoneId
   * @returns {void}
   */
  loadZone(zoneId) {
    this.zoneConfig = getZoneConfig(zoneId);
    this.zoneId = this.zoneConfig.id;
    this.warpGates = (this.zoneConfig.warpGates || []).map(g => ({ ...g }));
    initBiomeScenery(/** @type {import('./zone_biomes.js').BiomeField} */ (/** @type {unknown} */ (this)), this.zoneConfig.biome || 'parkland');
    this.bakeGround();
  }

  /**
   * Return the warp gate whose radius contains the given point, or null.
   *
   * @param {number} x
   * @param {number} y
   * @returns {WarpGate|null}
   */
  checkWarpGate(x, y) {
    if (!this.warpGates || this.warpGates.length === 0) return null;
    for (const gate of this.warpGates) {
      if (Math.hypot(x - gate.x, y - gate.y) <= (gate.radius || 48)) {
        return gate;
      }
    }
    return null;
  }

  /**
   * @param {number} width
   * @param {number} height
   * @returns {OffscreenCanvas|HTMLCanvasElement|null}
   */
  createOffscreenCanvas(width, height) {
    if (typeof OffscreenCanvas !== 'undefined') {
      return new OffscreenCanvas(width, height);
    } else if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      return canvas;
    }
    return null;
  }

  /**
   * Exact obstacle list mirroring `resolveCircleCollision` (same order and geometry) for the
   * Rust/Wasm `set_world_obstacles` API. Entries with non-finite geometry are skipped, exactly
   * like the JS comparisons (`dist < NaN` is false).
   *
   * @returns {WorldObstacle[]}
   */
  getWorldObstacles() {
    /** @type {WorldObstacle[]} */
    const out = [];
    /** @param {...unknown} v */
    const fin = (...v) => v.every((n) => typeof n === 'number' && Number.isFinite(n));
    for (const t of (this.trees || [])) {
      if (fin(t.x, t.depthY, t.trunkRadius)) out.push({ kind: 'circle', x: t.x, y: t.depthY, r: t.trunkRadius });
    }
    for (const b of (this.benches || [])) {
      const isVertical = b.angle && Math.abs(Math.sin(b.angle)) > 0.7;
      const hw = (isVertical ? b.h : b.w) / 2;
      const hh = (isVertical ? b.w : b.h) / 2;
      if (fin(b.x, b.y, hw, hh)) out.push({ kind: 'rect', x: b.x, y: b.y, hw, hh });
    }
    for (const b of (this.bins || [])) {
      if (fin(b.x, b.y, b.radius)) out.push({ kind: 'circle', x: b.x, y: b.y, r: b.radius });
    }
    if (this.waterTower && fin(this.waterTower.x, this.waterTower.y, this.waterTower.radius)) {
      out.push({ kind: 'circle', x: this.waterTower.x, y: this.waterTower.y, r: this.waterTower.radius });
    }
    for (const r of (this.rockOutcrops || [])) {
      if (fin(r.x, r.depthY)) out.push({ kind: 'circle', x: r.x, y: r.depthY - 8, r: r.r || 24 });
    }
    for (const l of (this.landmarks || [])) {
      if (l && l.id !== 'water-tower' && fin(l.x, l.depthY || l.y, l.radius)) {
        out.push({ kind: 'circle', x: l.x, y: l.depthY || l.y, r: l.radius });
      }
    }
    return out;
  }

  /**
   * @returns {{x: number, y: number, r: number}[]}
   */
  getColliders() {
    /** @type {{x: number, y: number, r: number}[]} */
    const colliders = [];
    if (Array.isArray(this.trees)) {
      for (const t of this.trees) {
        colliders.push({ x: t.x, y: t.y, r: t.trunkRadius || (t.r ? t.r * 0.35 : 18) });
      }
    }
    if (this.waterTower) {
      colliders.push({ x: this.waterTower.x, y: this.waterTower.y, r: this.waterTower.radius || 42 });
    }
    if (Array.isArray(this.rockOutcrops)) {
      for (const r of this.rockOutcrops) {
        colliders.push({ x: r.x, y: r.y, r: r.r || 26 });
      }
    }
    if (Array.isArray(this.bins)) {
      for (const b of this.bins) {
        colliders.push({ x: b.x, y: b.y, r: b.radius || 12 });
      }
    }
    if (Array.isArray(this.benches)) {
      for (const b of this.benches) {
        colliders.push({ x: b.x, y: b.y, r: Math.max(b.w, b.h) / 2 || 20 });
      }
    }
    if (Array.isArray(this.landmarks)) {
      for (const l of this.landmarks) {
        if (l && l.id !== 'water-tower') {
          colliders.push({ x: l.x, y: l.y, r: l.radius || 32 });
        }
      }
    }
    return colliders;
  }

  /**
   * @returns {void}
   */
  bakeGround() {
    if (!this.bakedCanvas) return;
    const ctx = /** @type {CanvasRenderingContext2D} */ (/** @type {unknown} */ (this.bakedCanvas.getContext('2d')));
    if (!ctx) return;
    ctx.clearRect(0, 0, this.width, this.height);

    const biome = this.zoneConfig?.biome || 'parkland';
    if (biome !== 'parkland') {
      bakeBiomeGround(/** @type {import('./zone_biomes.js').BiomeField} */ (/** @type {unknown} */ (this)), ctx, biome);
      return;
    }

    // 1. Base turf fill
    ctx.fillStyle = this.grassBase;
    ctx.fillRect(0, 0, this.width, this.height);

    // 2. The Gorge Cliff Edge Backdrop (beyond West perimeter wall)
    const cliffGrad = ctx.createLinearGradient(0, 0, 80, 0);
    cliffGrad.addColorStop(0, '#1a2332');
    cliffGrad.addColorStop(0.5, '#2e3d4f');
    cliffGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = cliffGrad;
    ctx.fillRect(0, 0, 80, this.height);

    // 3. North Meadow Meadow Mown Stripes (x: 1800-3050, y: 200-850)
    ctx.save();
    const stripeAngle = -0.22;
    const mownLeft = 1750;
    const mownRight = 3050;
    const mownTop = 180;
    const mownBottom = 880;

    ctx.beginPath();
    ctx.rect(mownLeft, mownTop, mownRight - mownLeft, mownBottom - mownTop);
    ctx.clip();

    const stripeWidth = 44;
    for (let sx = mownLeft - 200; sx < mownRight + 200; sx += stripeWidth * 2) {
      ctx.fillStyle = 'rgba(76, 130, 55, 0.14)';
      ctx.beginPath();
      ctx.moveTo(sx, mownTop);
      ctx.lineTo(sx + Math.tan(stripeAngle) * (mownBottom - mownTop) + stripeWidth, mownTop);
      ctx.lineTo(sx + Math.tan(stripeAngle) * (mownBottom - mownTop), mownBottom);
      ctx.lineTo(sx - stripeWidth, mownBottom);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 4. Procedural Grass Variations & Subtle Blade Flecks
    ctx.save();
    const patchSize = 80;
    for (let x = 0; x <= this.width; x += patchSize) {
      for (let y = 0; y <= this.height; y += patchSize) {
        const hash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
        const noise = hash - Math.floor(hash);

        if (noise > 0.62) {
          ctx.fillStyle = this.grassLight;
          ctx.beginPath();
          ctx.ellipse(x + 40, y + 40, 26, 18, 0, 0, Math.PI * 2);
          ctx.fill();

          // Subtle grass blade flecks
          ctx.strokeStyle = '#5da347';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(x + 36, y + 44);
          ctx.lineTo(x + 34, y + 38);
          ctx.moveTo(x + 40, y + 45);
          ctx.lineTo(x + 42, y + 37);
          ctx.stroke();
        } else if (noise < 0.28) {
          // Soft wide low-opacity turf texture patch (eliminates dark orphaned ground shadow artifacts)
          ctx.fillStyle = 'rgba(52, 98, 42, 0.06)';
          ctx.beginPath();
          ctx.ellipse(x + 40, y + 40, 70, 38, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();

    // 5. Pathways & Avenues
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // A. Central Boulevard: Grand Avenue Avenue (Broad diagonal gravel avenue, width ~54px)
    // Southwest (400, 1900) to Northeast (2700, 500)
    // Soft grass edging
    ctx.strokeStyle = 'rgba(68, 115, 51, 0.45)';
    ctx.lineWidth = 64;
    ctx.beginPath();
    ctx.moveTo(400, 1900);
    ctx.bezierCurveTo(1150, 1450, 1950, 950, 2700, 500);
    ctx.stroke();

    // Cotswold gravel bed
    ctx.strokeStyle = this.pathColor;
    ctx.lineWidth = 54;
    ctx.beginPath();
    ctx.moveTo(400, 1900);
    ctx.bezierCurveTo(1150, 1450, 1950, 950, 2700, 500);
    ctx.stroke();

    // Fine inner gravel walking track
    ctx.strokeStyle = this.pathDetail;
    ctx.lineWidth = 36;
    ctx.beginPath();
    ctx.moveTo(400, 1900);
    ctx.bezierCurveTo(1150, 1450, 1950, 950, 2700, 500);
    ctx.stroke();

    // B. Water Tower Landmark Clearing Plaza (x: 2400, y: 450)
    ctx.fillStyle = 'rgba(72, 118, 55, 0.4)';
    ctx.beginPath();
    ctx.arc(2400, 450, 74, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = this.pathColor;
    ctx.beginPath();
    ctx.arc(2400, 450, 66, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = this.pathDetail;
    ctx.beginPath();
    ctx.arc(2400, 450, 54, 0, Math.PI * 2);
    ctx.fill();

    // Spur from Grand Avenue junction (2500, 620) to Water Tower (2400, 450)
    ctx.strokeStyle = this.pathColor;
    ctx.lineWidth = 38;
    ctx.beginPath();
    ctx.moveTo(2500, 620);
    ctx.lineTo(2400, 450);
    ctx.stroke();

    // C. Secondary Woodland Dirt Trails (width ~30px) linking to Grand Avenue
    // Trail 1: South woodland trail connecting to Grand Avenue SW entry (520, 1850)
    ctx.strokeStyle = this.dirtPathEdge;
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.moveTo(760, 2240);
    ctx.bezierCurveTo(680, 2080, 560, 1950, 520, 1850);
    ctx.stroke();

    ctx.strokeStyle = this.dirtPathColor;
    ctx.lineWidth = 28;
    ctx.beginPath();
    ctx.moveTo(760, 2240);
    ctx.bezierCurveTo(680, 2080, 560, 1950, 520, 1850);
    ctx.stroke();

    // Trail 2: South woodland trail winding through junction (1080, 1750) to Grand Avenue midpoint (1550, 1200)
    ctx.strokeStyle = this.dirtPathEdge;
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.moveTo(1350, 2200);
    ctx.bezierCurveTo(1240, 1980, 1120, 1820, 1080, 1750);
    ctx.bezierCurveTo(1040, 1620, 1380, 1400, 1550, 1200);
    ctx.stroke();

    ctx.strokeStyle = this.dirtPathColor;
    ctx.lineWidth = 28;
    ctx.beginPath();
    ctx.moveTo(1350, 2200);
    ctx.bezierCurveTo(1240, 1980, 1120, 1820, 1080, 1750);
    ctx.bezierCurveTo(1040, 1620, 1380, 1400, 1550, 1200);
    ctx.stroke();

    // Trail 3: Cross-meadow trail linking Grand Avenue midpoint (1550, 1200) to Cliffside lookout (280, 1200)
    ctx.strokeStyle = this.dirtPathEdge;
    ctx.lineWidth = 32;
    ctx.beginPath();
    ctx.moveTo(1550, 1200);
    ctx.bezierCurveTo(1150, 1220, 680, 1180, 280, 1200);
    ctx.stroke();

    ctx.strokeStyle = this.dirtPathColor;
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.moveTo(1550, 1200);
    ctx.bezierCurveTo(1150, 1220, 680, 1180, 280, 1200);
    ctx.stroke();

    // Trail 4: Cliffside panoramic cliff-top trail (north-south along x: 280)
    ctx.strokeStyle = this.pathColor;
    ctx.lineWidth = 30;
    ctx.beginPath();
    ctx.moveTo(280, 780);
    ctx.bezierCurveTo(260, 1050, 270, 1350, 320, 1550);
    ctx.stroke();

    // Trail 5: Trail branch to central meadow grove (1420, 820)
    ctx.strokeStyle = this.dirtPathColor;
    ctx.lineWidth = 24;
    ctx.beginPath();
    ctx.moveTo(1797, 984);
    ctx.bezierCurveTo(1620, 920, 1520, 850, 1420, 820);
    ctx.stroke();

    ctx.restore();

    // 6. Wildflowers
    ctx.save();
    for (const f of this.wildflowers) {
      if (f.type === 'buttercup') {
        ctx.fillStyle = '#f3c948';
      } else if (f.type === 'clover') {
        ctx.fillStyle = '#f8fafc';
      } else if (f.type === 'bluebell') {
        ctx.fillStyle = '#6b8be8';
      } else {
        ctx.fillStyle = '#e879a8';
      }
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * @returns {void}
   */
  initScenery() {
    // 1. Perimeter Boundary Walls
    // North, East, South: traditional stone boundary walls with corner pillars
    // West: dramatic "Cliffside" cliff edge perimeter wall with iron railings overlooking The Gorge
    const margin = 36;
    this.boundaries = [
      { id: 'wall-north', x: margin, y: margin, w: this.width - margin * 2, h: 20, type: 'stone' },
      { id: 'wall-south', x: margin, y: this.height - margin - 20, w: this.width - margin * 2, h: 20, type: 'stone' },
      { id: 'wall-west', x: margin, y: margin, w: 22, h: this.height - margin * 2, type: 'seawall' },
      { id: 'wall-east', x: this.width - margin - 20, y: margin, w: 20, h: this.height - margin * 2, type: 'stone' }
    ];

    // 2. North Meadow Water Tower Landmark Pavilion (x: 2400, y: 450, radius: 42)
    this.waterTower = {
      id: 'water-tower',
      name: 'North Meadow Water Tower',
      x: 2400,
      y: 450,
      radius: 42,
      depthY: 485,
      isLandmark: true
    };
    this.landmarks = this.waterTower ? [this.waterTower] : [];

    // 3. West Zone: Cliffside Rocky Limestone Outcrops (x: 100-500, y: 800-1600)
    this.rockOutcrops = [
      { id: 'rock-1', x: 160, y: 860, w: 56, h: 34, depthY: 876, r: 26 },
      { id: 'rock-2', x: 190, y: 1040, w: 62, h: 38, depthY: 1058, r: 28 },
      { id: 'rock-3', x: 175, y: 1260, w: 58, h: 36, depthY: 1276, r: 26 },
      { id: 'rock-4', x: 210, y: 1400, w: 66, h: 42, depthY: 1418, r: 30 },
      { id: 'rock-5', x: 185, y: 1560, w: 50, h: 32, depthY: 1574, r: 24 }
    ].filter(r => isClearOfKeepouts(r.x, r.y, DOWNS_KEEPOUT, 80));

    // 4. Public Dog-Waste Bins (Network of 8 bins at authentic Downs locations)
    const binDefinitions = [
      { id: 'bin-1', x: 280, y: 820 },
      { id: 'bin-2', x: 320, y: 1480 },
      { id: 'bin-3', x: 520, y: 1850 },
      { id: 'bin-4', x: 1550, y: 1200 },
      { id: 'bin-5', x: 2500, y: 620 },
      { id: 'bin-6', x: 2280, y: 480 },
      { id: 'bin-7', x: 1420, y: 820 },
      { id: 'bin-8', x: 1080, y: 1750 }
    ];

    this.bins = binDefinitions
      .filter(b => isClearOfKeepouts(b.x, b.y, DOWNS_KEEPOUT, 80))
      .map(b => ({
        id: b.id,
        x: b.x,
        y: b.y,
        radius: 12,
        depthY: b.y + 8,
        isBin: true
      }));

    // 5. Wooden Park Benches (including 3 panoramic teak benches along Cliffside)
    const benchPositions = [
      // Cliffside panoramic benches angled towards The Gorge overlook
      { id: 'bench-sw-1', x: 220, y: 920, angle: -Math.PI / 2 },
      { id: 'bench-sw-2', x: 240, y: 1200, angle: -Math.PI / 2 },
      { id: 'bench-sw-3', x: 260, y: 1480, angle: -Math.PI / 2 },

      // Grand Avenue avenue teak benches
      { id: 'bench-lm-1', x: 480, y: 1840, angle: -0.55 },
      { id: 'bench-lm-2', x: 1590, y: 1160, angle: -0.55 },
      { id: 'bench-lm-3', x: 2550, y: 580, angle: -0.55 },

      // Water Tower clearing benches
      { id: 'bench-wt-1', x: 2320, y: 520, angle: 0 },
      { id: 'bench-wt-2', x: 2480, y: 400, angle: Math.PI },

      // Central meadow grove & south woodland trail benches
      { id: 'bench-cg-1', x: 1380, y: 860, angle: 0 },
      { id: 'bench-sw-wood', x: 1120, y: 1780, angle: 0.3 },
      { id: 'bench-nm-1', x: 1950, y: 420, angle: 0 }
    ];

    this.benches = benchPositions
      .filter(b => isClearOfKeepouts(b.x, b.y, DOWNS_KEEPOUT, 80))
      .map((b, idx) => ({
        id: b.id || `bench-${idx}`,
        x: b.x,
        y: b.y,
        w: 64,
        h: 26,
        angle: b.angle || 0,
        depthY: b.y + 13
      }));

    // 6. Mature Tree Arboretum & Scenery Zones
    // A. Grand Avenue Avenue: SW (400, 1900) to NE (2700, 500) lined with sweet chestnut and lime trees
    // B. South Zone: The Downs woodland dense oak groves (600-1600, 1600-2200)
    // C. North Zone: North Meadow open grassland meadow fringe (1800-3000, 200-800)
    // D. West Zone: Cliffside verge
    // E. Central & East meadows: specimen oaks and chestnuts
    const treePositions = [
      // --- Grand Avenue Avenue Tree Rows (Chestnut & Lime) ---
      // Row 1 (North-West side of avenue)
      { x: 509, y: 1768, r: 62, type: 'chestnut' },
      { x: 693, y: 1656, r: 60, type: 'lime' },
      { x: 877, y: 1544, r: 64, type: 'chestnut' },
      { x: 1061, y: 1432, r: 62, type: 'lime' },
      { x: 1245, y: 1320, r: 66, type: 'chestnut' },
      { x: 1429, y: 1208, r: 64, type: 'lime' },
      { x: 1613, y: 1096, r: 65, type: 'chestnut' },
      { x: 1797, y: 984, r: 63, type: 'lime' },
      { x: 1981, y: 872, r: 66, type: 'chestnut' },
      { x: 2165, y: 760, r: 62, type: 'lime' },
      { x: 2349, y: 648, r: 64, type: 'chestnut' },
      { x: 2533, y: 536, r: 60, type: 'lime' },

      // Row 2 (South-East side of avenue)
      { x: 567, y: 1864, r: 64, type: 'lime' },
      { x: 751, y: 1752, r: 62, type: 'chestnut' },
      { x: 935, y: 1640, r: 65, type: 'lime' },
      { x: 1119, y: 1528, r: 64, type: 'chestnut' },
      { x: 1303, y: 1416, r: 66, type: 'lime' },
      { x: 1487, y: 1304, r: 62, type: 'chestnut' },
      { x: 1671, y: 1192, r: 65, type: 'lime' },
      { x: 1855, y: 1080, r: 63, type: 'chestnut' },
      { x: 2039, y: 968, r: 66, type: 'lime' },
      { x: 2223, y: 856, r: 64, type: 'chestnut' },
      { x: 2407, y: 744, r: 62, type: 'lime' },
      { x: 2591, y: 632, r: 60, type: 'chestnut' },

      // --- South Zone: The Downs Woodland Oak Groves (x: 600-1600, y: 1600-2200) ---
      { x: 680, y: 1720, r: 76, type: 'oak' },
      { x: 820, y: 1820, r: 80, type: 'oak' },
      { x: 740, y: 2020, r: 72, type: 'chestnut' },
      { x: 920, y: 1940, r: 82, type: 'oak' },
      { x: 1050, y: 2120, r: 78, type: 'oak' },
      { x: 1180, y: 1980, r: 76, type: 'chestnut' },
      { x: 1340, y: 2160, r: 84, type: 'oak' },
      { x: 1460, y: 2040, r: 76, type: 'oak' },
      { x: 1580, y: 1880, r: 72, type: 'chestnut' },
      { x: 890, y: 2200, r: 75, type: 'oak' },
      { x: 1140, y: 1720, r: 70, type: 'oak' },
      { x: 1280, y: 1840, r: 78, type: 'chestnut' },
      { x: 1440, y: 1700, r: 72, type: 'oak' },
      { x: 990, y: 1640, r: 74, type: 'oak' },
      { x: 640, y: 1880, r: 70, type: 'oak' },
      { x: 1220, y: 2260, r: 78, type: 'oak' },
      { x: 1520, y: 2200, r: 74, type: 'chestnut' },

      // --- North Zone: North Meadow Grasslands Fringe (x: 1800-3000, y: 200-800) ---
      { x: 1880, y: 320, r: 66, type: 'lime' },
      { x: 2150, y: 260, r: 70, type: 'chestnut' },
      { x: 2680, y: 310, r: 72, type: 'lime' },
      { x: 2980, y: 460, r: 74, type: 'oak' },
      { x: 2880, y: 740, r: 68, type: 'lime' },
      { x: 1980, y: 720, r: 66, type: 'oak' },

      // --- West Zone: Cliffside Verge (x: 100-500, y: 800-1600) ---
      { x: 420, y: 880, r: 62, type: 'oak' },
      { x: 440, y: 1120, r: 66, type: 'chestnut' },
      { x: 400, y: 1360, r: 64, type: 'oak' },
      { x: 460, y: 1540, r: 68, type: 'lime' },
      { x: 340, y: 680, r: 58, type: 'oak' },

      // --- Central & Open Meadow Specimen Trees ---
      { x: 620, y: 420, r: 74, type: 'oak' },
      { x: 920, y: 350, r: 70, type: 'chestnut' },
      { x: 1280, y: 320, r: 72, type: 'oak' },
      { x: 1580, y: 400, r: 68, type: 'lime' },
      { x: 780, y: 820, r: 76, type: 'oak' },
      { x: 1080, y: 760, r: 72, type: 'chestnut' },
      { x: 1360, y: 880, r: 78, type: 'oak' },
      { x: 1720, y: 1040, r: 70, type: 'lime' },
      { x: 2120, y: 1180, r: 68, type: 'chestnut' },
      { x: 2480, y: 1350, r: 74, type: 'oak' },
      { x: 2780, y: 1220, r: 72, type: 'chestnut' },
      { x: 2940, y: 1650, r: 76, type: 'oak' },
      { x: 2600, y: 1920, r: 70, type: 'lime' },
      { x: 2200, y: 2050, r: 74, type: 'chestnut' },
      { x: 1850, y: 2150, r: 72, type: 'oak' }
    ];

    this.trees = treePositions
      .filter(t => isClearOfKeepouts(t.x, t.y, DOWNS_KEEPOUT, 80))
      .map((t, idx) => ({
        id: `tree-${idx}`,
        x: t.x,
        y: t.y,
        radius: t.r,
        type: t.type,
        trunkRadius: Math.round(t.r * 0.28),
        depthY: t.y + 10
      }));

    // 7. Wildflower Patches across Meadows & Woodland Margins
    const flowerTypes = ['buttercup', 'clover', 'bluebell', 'rock_cress'];
    for (let i = 0; i < 110; i++) {
      const cx = 120 + Math.random() * (this.width - 240);
      const cy = 120 + Math.random() * (this.height - 240);
      const count = 5 + Math.floor(Math.random() * 8);
      const type = flowerTypes[i % flowerTypes.length];
      for (let j = 0; j < count; j++) {
        this.wildflowers.push({
          x: cx + (Math.random() - 0.5) * 65,
          y: cy + (Math.random() - 0.5) * 65,
          type: type,
          size: 2.2 + Math.random() * 2.2
        });
      }
    }

    // 8. Victorian Cast-Iron Streetlamps (Network of 12 streetlamps across The Downs)
    const lampPositions = [
      // Along Cotswold avenue path / Grand Avenue
      { id: 'streetlamp-1', x: 700, y: 520 },
      { id: 'streetlamp-2', x: 1100, y: 560 },
      { id: 'streetlamp-3', x: 1600, y: 600 },
      { id: 'streetlamp-4', x: 2100, y: 580 },
      // Near North Meadow Water Tower landmark
      { id: 'streetlamp-5', x: 2300, y: 480 },
      { id: 'streetlamp-6', x: 2520, y: 490 },
      // Along Cliffside path
      { id: 'streetlamp-7', x: 280, y: 950 },
      { id: 'streetlamp-8', x: 290, y: 1350 },
      // Central & south park intersections / avenue crossings
      { id: 'streetlamp-9', x: 1200, y: 1100 },
      { id: 'streetlamp-10', x: 1800, y: 1250 },
      { id: 'streetlamp-11', x: 800, y: 1500 },
      { id: 'streetlamp-12', x: 2200, y: 1600 }
    ];

    this.streetlamps = lampPositions.map(l => ({
      id: l.id,
      x: l.x,
      y: l.y,
      radius: 8,           // Base collision/interaction radius
      glowRadius: 120,     // Radius for radial light halo in lighting pass
      intensity: 0.9,      // Light intensity
      color: '#fef08a',    // Warm amber-yellow incandescent glow
      depthY: l.y + 8,     // y + 8 for accurate 2D Y-sorting
      isLamp: true
    }));

    // 9. Autumn Fallen Leaf Clusters around Chestnut & Oak Groves
    const leafColors = ['#b45309', '#c2410c', '#d97706', '#78350f', '#991b1b', '#ea580c', '#eab308'];
    this.leafClusters = [];
    for (const tree of this.trees) {
      if (tree.type === 'chestnut' || tree.type === 'oak') {
        const numClusters = 2 + Math.floor(Math.random() * 2);
        for (let c = 0; c < numClusters; c++) {
          const angle = Math.random() * Math.PI * 2;
          const dist = tree.radius * 0.45 + Math.random() * (tree.radius * 0.55);
          const cx = tree.x + Math.cos(angle) * dist;
          const cy = tree.depthY + Math.sin(angle) * (dist * 0.45);
          const leafCount = 10 + Math.floor(Math.random() * 8);
          const leaves = [];
          for (let l = 0; l < leafCount; l++) {
            leaves.push({
              dx: (Math.random() - 0.5) * 28,
              dy: (Math.random() - 0.5) * 18,
              color: leafColors[Math.floor(Math.random() * leafColors.length)],
              w: 4.0 + Math.random() * 3.5,
              h: 2.2 + Math.random() * 1.8,
              angle: Math.random() * Math.PI * 2
            });
          }
          this.leafClusters.push({
            id: `leaf-cluster-${tree.id}-${c}`,
            x: cx,
            y: cy,
            radius: 20,
            treeType: tree.type,
            isScattered: false,
            scatterTimer: 0,
            leaves: leaves
          });
        }
      }
    }

    // 10. Fallen Woodland Sticks around Oak & Chestnut Groves
    this.sticks = [];
    let stickIndex = 0;
    for (const tree of this.trees) {
      if (tree.type === 'oak' || tree.type === 'chestnut') {
        if (Math.random() < 0.45) {
          const angle = Math.random() * Math.PI * 2;
          const dist = tree.radius * 0.4 + Math.random() * (tree.radius * 0.5);
          this.sticks.push({
            id: `stick-${stickIndex++}`,
            x: tree.x + Math.cos(angle) * dist,
            y: tree.depthY + Math.sin(angle) * (dist * 0.5),
            length: 20 + Math.random() * 8,
            angle: Math.random() * Math.PI,
            treeId: tree.id,
            isCarried: false,
            carrier: null
          });
        }
      }
    }

    // 11. Initial Ambient Squirrel Scent Trails around Oak Groves
    this.initSquirrelTrails();
  }

  /**
   * @returns {void}
   */
  initParticles() {
    this.ambientParticles = [];
    // Floating dandelion seeds / pollen swaying in the Downs breeze
    for (let i = 0; i < 80; i++) {
      this.ambientParticles.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        vx: 16 + Math.random() * 26,
        vy: 4 + Math.random() * 14,
        swaySpeed: 1 + Math.random() * 2,
        swayAmp: 1.5 + Math.random() * 2.2,
        radius: 1.2 + Math.random() * 1.5,
        alpha: 0.35 + Math.random() * 0.45
      });
    }
  }

  /**
   * @param {PoopPile|null} poopPile
   * @returns {PoopPile|null}
   */
  addPoopPile(poopPile) {
    if (!poopPile) return null;
    if (!this.poopPiles) this.poopPiles = [];
    // Dedupe by non-null id or overlapping position (±6px) to guarantee a single pile per drop.
    const dup = this.poopPiles.find(p =>
      p && ((poopPile.id != null && p.id === poopPile.id) || Math.hypot(p.x - poopPile.x, p.y - poopPile.y) <= 6)
    );
    if (dup) return dup;
    this.poopPiles.push(poopPile);
    return poopPile;
  }

  /**
   * @param {string} id
   * @returns {void}
   */
  removePoopPile(id) {
    const idx = this.poopPiles.findIndex(p => p.id === id);
    if (idx !== -1) {
      this.poopPiles.splice(idx, 1);
    }
  }

  /**
   * @param {number} x
   * @param {number} y
   * @returns {(Bin & {dist: number})|null}
   */
  getNearestBin(x, y) {
    if (!this.bins || this.bins.length === 0) return null;
    let nearest = null;
    let minDist = Infinity;
    for (const bin of this.bins) {
      const dist = Math.hypot(bin.x - x, bin.y - y);
      if (dist < minDist) {
        minDist = dist;
        nearest = bin;
      }
    }
    return nearest ? { ...nearest, dist: minDist } : null;
  }

  /**
   * Pick up the poop pile at (x, y) and purge any overlapping ghost piles within 6px.
   * Returns the removed target pile, or null if none was within PICKUP_RADIUS.
   *
   * @param {number} x
   * @param {number} y
   * @returns {PoopPile|null}
   */
  pickupPoop(x, y) {
    const PICKUP_RADIUS = 38;
    if (!this.poopPiles || this.poopPiles.length === 0) return null;
    let target = null;
    let minDist = Infinity;
    for (const p of this.poopPiles) {
      if (!p) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d <= PICKUP_RADIUS && d < minDist) {
        minDist = d;
        target = p;
      }
    }
    if (!target) return null;
    // Purge ghosts (including target) within 6px of the target's coordinates
    this.poopPiles = this.poopPiles.filter(p =>
      p && p !== target && (target.id == null || p.id !== target.id) && Math.hypot(p.x - target.x, p.y - target.y) > 6
    );
    return target;
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {number} [maxRange]
   * @returns {PoopPile|null}
   */
  getNearestPoopPile(x, y, maxRange = Infinity) {
    if (!this.poopPiles || this.poopPiles.length === 0) return null;
    let nearest = null;
    let minDist = Infinity;
    for (const pile of this.poopPiles) {
      if (pile.isCleaned) continue;
      const dist = Math.hypot(pile.x - x, pile.y - y);
      if (dist < minDist && dist <= maxRange) {
        minDist = dist;
        nearest = pile;
      }
    }
    if (!nearest) return null;
    nearest.dist = minDist;
    return nearest;
  }

  // --- Scent Trails System for Dogs & Ambient Squirrels ---

  /**
   * @returns {void}
   */
  initSquirrelTrails() {
    this.scentTrails = [];
    const oakTrees = (this.trees || []).filter(t => t.type === 'oak');
    if (oakTrees.length >= 2) {
      for (let s = 0; s < 3; s++) {
        const startTree = oakTrees[s % oakTrees.length];
        const nextTree = oakTrees[(s + 1) % oakTrees.length];
        const steps = 6;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const curveX = (Math.random() - 0.5) * 40;
          const curveY = (Math.random() - 0.5) * 40;
          this.scentTrails.push({
            id: `squirrel-scent-${s}-${i}`,
            x: startTree.x + (nextTree.x - startTree.x) * t + curveX,
            y: startTree.depthY + (nextTree.depthY - startTree.depthY) * t + curveY,
            type: 'squirrel',
            sourceId: 'squirrel',
            life: 35.0 + Math.random() * 20.0,
            maxLife: 55.0
          });
        }
      }
    }
  }

  /**
   * @returns {void}
   */
  spawnSquirrelScentTrail() {
    const oakTrees = (this.trees || []).filter(t => t.type === 'oak');
    if (oakTrees.length >= 2) {
      const idx = Math.floor(Math.random() * (oakTrees.length - 1));
      const t1 = oakTrees[idx];
      const t2 = oakTrees[idx + 1];
      for (let i = 0; i < 5; i++) {
        const t = i / 4;
        this.addScent(
          t1.x + (t2.x - t1.x) * t + (Math.random() - 0.5) * 30,
          t1.depthY + (t2.depthY - t1.depthY) * t + (Math.random() - 0.5) * 30,
          'squirrel'
        );
      }
    }
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {string} [type]
   * @param {{ id?: string, name?: string } | null} [source]
   * @returns {void}
   */
  addScent(x, y, type = 'dog', source = null) {
    if (!Array.isArray(this.scentTrails)) this.scentTrails = [];
    if (this.scentTrails.length >= 100) {
      this.scentTrails.shift();
    }
    const maxLife = type === 'squirrel' ? 35.0 : 22.0;
    this.scentTrails.push({
      id: 'scent-' + Math.random().toString(36).substr(2, 9),
      x,
      y,
      type,
      sourceId: source ? (source.id || source.name || 'entity') : null,
      life: maxLife,
      maxLife
    });
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {number} [radius]
   * @returns {ScentTrail[]}
   */
  getNearbyScents(x, y, radius = 90) {
    if (!Array.isArray(this.scentTrails)) return [];
    return this.scentTrails.filter(s => s.life > 0 && Math.hypot(s.x - x, s.y - y) <= radius);
  }

  /**
   * @param {number} dt
   * @param {DynamicEntity[]} [dynamicEntities]
   * @returns {void}
   */
  update(dt, dynamicEntities = []) {
    this.windTime += dt;

    if (this.particleSystem && typeof this.particleSystem.update === 'function') {
      this.particleSystem.update(dt);
    }

    // Update poop piles and cull cleaned ones
    for (let i = this.poopPiles.length - 1; i >= 0; i--) {
      const pile = this.poopPiles[i];
      if (typeof pile.update === 'function') {
        pile.update(dt);
      }
      if (pile.isCleaned) {
        this.poopPiles.splice(i, 1);
      }
    }

    // Update ambient dandelion seeds
    for (const p of this.ambientParticles) {
      p.x += (p.vx + Math.sin(this.windTime * p.swaySpeed) * 8) * dt;
      p.y += (p.vy + Math.cos(this.windTime * p.swaySpeed * 0.5) * 4) * dt;

      // Wrap around world borders
      if (p.x > this.width) p.x = 0;
      if (p.y > this.height) p.y = 0;
      if (p.x < 0) p.x = this.width;
      if (p.y < 0) p.y = this.height;
    }

    // Update Scent Trails
    if (Array.isArray(this.scentTrails)) {
      for (let i = this.scentTrails.length - 1; i >= 0; i--) {
        const s = this.scentTrails[i];
        s.life -= dt;
        if (s.life <= 0) {
          this.scentTrails.splice(i, 1);
        }
      }
      if (this.scentTrails.length < 8 && Math.random() < 0.05) {
        this.spawnSquirrelScentTrail();
      }
    }

    // Update Leaf Clusters and trigger scattering when dogs or entities sprint through
    if (Array.isArray(this.leafClusters)) {
      for (const cluster of this.leafClusters) {
        if (cluster.isScattered) {
          cluster.scatterTimer -= dt;
          if (cluster.scatterTimer <= 0) {
            cluster.isScattered = false;
          }
        }
      }

      // Check dynamic entities for sprint impacts
      const entitiesToCheck = Array.isArray(dynamicEntities) ? dynamicEntities : [];
      for (const ent of entitiesToCheck) {
        if (!ent || typeof ent.x !== 'number' || typeof ent.y !== 'number') continue;
        const speed = Math.hypot(ent.vx || 0, ent.vy || 0);
        // Sprints (> 125 px/s) trigger leaf explosion
        if (speed > 125) {
          for (const cluster of this.leafClusters) {
            if (cluster.isScattered) continue;
            const dist = Math.hypot(ent.x - cluster.x, ent.y - cluster.y);
            if (dist < cluster.radius + (ent.radius || 14)) {
              cluster.isScattered = true;
              cluster.scatterTimer = 18.0;
              if (this.particleSystem && typeof this.particleSystem.emitFallenLeaves === 'function') {
                this.particleSystem.emitFallenLeaves(cluster.x, cluster.y, ent.vx || 0, ent.vy || 0, cluster.leaves);
              }
            }
          }
        }
      }
    }
  }

  // Check collision for circle entity (Owner, Companion Dog, Tennis Ball, etc.)
  /**
   * @param {number} x
   * @param {number} y
   * @param {number} radius
   * @returns {Vec2}
   */
  resolveCircleCollision(x, y, radius) {
    let nx = x;
    let ny = y;

    // 1. World Perimeter bounds clamping
    const minX = 56 + radius;
    const maxX = this.width - 56 - radius;
    const minY = 56 + radius;
    const maxY = this.height - 56 - radius;

    nx = Math.max(minX, Math.min(maxX, nx));
    ny = Math.max(minY, Math.min(maxY, ny));

    // 2. Tree trunk collisions
    for (const tree of this.trees) {
      const dx = nx - tree.x;
      const dy = ny - tree.depthY;
      const dist = Math.hypot(dx, dy);
      const minDist = radius + tree.trunkRadius;

      if (dist < minDist) {
        if (dist > 0.001) {
          const overlap = minDist - dist;
          nx += (dx / dist) * overlap;
          ny += (dy / dist) * overlap;
        } else {
          ny += minDist;
        }
      }
    }

    // 3. Wooden bench collisions (oriented AABB vs circle)
    for (const bench of this.benches) {
      const isVertical = bench.angle && Math.abs(Math.sin(bench.angle)) > 0.7;
      const halfW = (isVertical ? bench.h : bench.w) / 2;
      const halfH = (isVertical ? bench.w : bench.h) / 2;
      const closestX = Math.max(bench.x - halfW, Math.min(nx, bench.x + halfW));
      const closestY = Math.max(bench.y - halfH, Math.min(ny, bench.y + halfH));
      const dx = nx - closestX;
      const dy = ny - closestY;
      const dist = Math.hypot(dx, dy);

      if (dist < radius) {
        if (dist > 0.001) {
          const overlap = radius - dist;
          nx += (dx / dist) * overlap;
          ny += (dy / dist) * overlap;
        } else {
          ny += radius;
        }
      }
    }

    // 4. Public dog-waste bin collisions
    for (const bin of this.bins) {
      const dx = nx - bin.x;
      const dy = ny - bin.y;
      const dist = Math.hypot(dx, dy);
      const minDist = radius + bin.radius;

      if (dist < minDist) {
        if (dist > 0.001) {
          const overlap = minDist - dist;
          nx += (dx / dist) * overlap;
          ny += (dy / dist) * overlap;
        } else {
          ny += minDist;
        }
      }
    }

    // 5. Landmark collisions: Water Tower pavilion
    if (this.waterTower) {
      const dx = nx - this.waterTower.x;
      const dy = ny - this.waterTower.y;
      const dist = Math.hypot(dx, dy);
      const minDist = radius + this.waterTower.radius;

      if (dist < minDist) {
        if (dist > 0.001) {
          const overlap = minDist - dist;
          nx += (dx / dist) * overlap;
          ny += (dy / dist) * overlap;
        } else {
          ny += minDist;
        }
      }
    }

    // 6. Cliffside limestone rock outcrops
    for (const rock of this.rockOutcrops) {
      const dx = nx - rock.x;
      const dy = ny - (rock.depthY - 8);
      const dist = Math.hypot(dx, dy);
      const minDist = radius + (rock.r || 24);

      if (dist < minDist) {
        if (dist > 0.001) {
          const overlap = minDist - dist;
          nx += (dx / dist) * overlap;
          ny += (dy / dist) * overlap;
        } else {
          ny += minDist;
        }
      }
    }

    return { x: nx, y: ny };
  }

  /**
   * Resolve collisions and report the kind of resolution that occurred.
   * Returns { x, y, kind, deflectedHeading? } where kind is one of
   * 'warp' | 'boundary' | 'obstacle' | 'none'.
   *
   * @param {number} x
   * @param {number} y
   * @param {number} radius
   * @param {number|null} targetHeading
   * @returns {CollisionResult}
   */
  resolveCollisionWithResult(x, y, radius, targetHeading = null) {
    // 1. Warp gate check (highest priority)
    const gate = this.checkWarpGate(x, y);
    if (gate) {
      return { x, y, kind: 'warp' };
    }

    let nx = x;
    let ny = y;
    /** @type {'none'|'boundary'|'warp'|'obstacle'} */
    let kind = 'none';
    let deflectedHeading;

    // 2. World perimeter clamping
    const minX = 56 + radius;
    const maxX = this.width - 56 - radius;
    const minY = 56 + radius;
    const maxY = this.height - 56 - radius;

    const clampedX = Math.max(minX, Math.min(maxX, nx));
    const clampedY = Math.max(minY, Math.min(maxY, ny));
    if (clampedX !== nx || clampedY !== ny) {
      // Boundary anti-stuck: if the heading points back into the playable
      // area (dot(heading, inwardNormal) > 0), do not flag as boundary so
      // the owner is not forced to STAND while escaping the wall.
      let escaping = false;
      if (typeof targetHeading === 'number' && isFinite(targetHeading)) {
        const hx = Math.cos(targetHeading);
        const hy = Math.sin(targetHeading);
        // Inward normal components (pointing away from the wall into playable area)
        let nX = 0;
        let nY = 0;
        if (clampedX !== nx) {
          // Clamped on X axis: inward normal points toward world centre on X
          nX = nx < clampedX ? 1 : -1;
        }
        if (clampedY !== ny) {
          nY = ny < clampedY ? 1 : -1;
        }
        const dot = hx * nX + hy * nY;
        if (dot > 0) escaping = true;
      }
      if (!escaping) {
        kind = 'boundary';
      }
    }
    nx = clampedX;
    ny = clampedY;

    const hasHeading = typeof targetHeading === 'number' && isFinite(targetHeading);

    // Helper: push out of a circular obstacle and compute tangent deflection
    /**
     * @param {number} ox
     * @param {number} oy
     * @param {number} [orad]
     */
    const pushCircle = (ox, oy, orad = 0) => {
      const dx = nx - ox;
      const dy = ny - oy;
      const dist = Math.hypot(dx, dy);
      const minDist = radius + orad;
      if (dist < minDist) {
        let nrmX, nrmY;
        if (dist > 0.001) {
          const overlap = minDist - dist;
          nrmX = dx / dist;
          nrmY = dy / dist;
          nx += nrmX * overlap;
          ny += nrmY * overlap;
        } else {
          nrmX = 0;
          nrmY = 1;
          ny += minDist;
        }
        if (kind !== 'boundary') {
          kind = 'obstacle';
          if (hasHeading) {
            const baseAngle = Math.atan2(nrmY, nrmX);
            const t1 = baseAngle + Math.PI / 2;
            const t2 = baseAngle - Math.PI / 2;
            const d1 = Math.abs(angleDeltaLocal(targetHeading, t1));
            const d2 = Math.abs(angleDeltaLocal(targetHeading, t2));
            deflectedHeading = d1 <= d2 ? t1 : t2;
          }
        }
      }
    };

    // 3. Tree trunk collisions
    for (const tree of this.trees) {
      pushCircle(tree.x, tree.depthY, tree.trunkRadius);
    }

    // 4. Wooden bench collisions (oriented AABB vs circle)
    for (const bench of this.benches) {
      const isVertical = bench.angle && Math.abs(Math.sin(bench.angle)) > 0.7;
      const halfW = (isVertical ? bench.h : bench.w) / 2;
      const halfH = (isVertical ? bench.w : bench.h) / 2;
      const closestX = Math.max(bench.x - halfW, Math.min(nx, bench.x + halfW));
      const closestY = Math.max(bench.y - halfH, Math.min(ny, bench.y + halfH));
      const dx = nx - closestX;
      const dy = ny - closestY;
      const dist = Math.hypot(dx, dy);
      if (dist < radius) {
        let nrmX, nrmY;
        if (dist > 0.001) {
          const overlap = radius - dist;
          nrmX = dx / dist;
          nrmY = dy / dist;
          nx += nrmX * overlap;
          ny += nrmY * overlap;
        } else {
          nrmX = 0;
          nrmY = 1;
          ny += radius;
        }
        if (kind !== 'boundary') {
          kind = 'obstacle';
          if (hasHeading) {
            const baseAngle = Math.atan2(nrmY, nrmX);
            const t1 = baseAngle + Math.PI / 2;
            const t2 = baseAngle - Math.PI / 2;
            const d1 = Math.abs(angleDeltaLocal(targetHeading, t1));
            const d2 = Math.abs(angleDeltaLocal(targetHeading, t2));
            deflectedHeading = d1 <= d2 ? t1 : t2;
          }
        }
      }
    }

    // 5. Public dog-waste bin collisions
    for (const bin of this.bins) {
      pushCircle(bin.x, bin.y, bin.radius);
    }

    // 6. Water Tower landmark
    if (this.waterTower) {
      pushCircle(this.waterTower.x, this.waterTower.y, this.waterTower.radius);
    }

    // 7. Cliffside limestone rock outcrops
    for (const rock of this.rockOutcrops) {
      pushCircle(rock.x, rock.depthY - 8, rock.r || 24);
    }

    if (kind === 'boundary') {
      return { x: nx, y: ny, kind };
    }
    return { x: nx, y: ny, kind, deflectedHeading };
  }

  // Predefined waypoint route loops for ambient park NPCs
  /**
   * @param {string} [loopType]
   * @returns {Waypoint[]|{grand_avenue: Waypoint[], cliffside: Waypoint[], north_meadow: Waypoint[]}}
   */
  static getParkWaypoints(loopType = 'grand_avenue') {
    const grand_avenue = [
      { x: 420, y: 1880, id: 'lm-sw' },
      { x: 850, y: 1600 },
      { x: 1250, y: 1330 },
      { x: 1650, y: 1080 },
      { x: 2050, y: 830 },
      { x: 2450, y: 620 },
      { x: 2680, y: 520, id: 'lm-ne' },
      { x: 2550, y: 580, isBench: true },
      { x: 2200, y: 760 },
      { x: 1750, y: 1020 },
      { x: 1300, y: 1350 },
      { x: 750, y: 1700 },
      { x: 480, y: 1840, isBench: true }
    ];

    const cliffside = [
      { x: 280, y: 800 },
      { x: 220, y: 920, isBench: true, isOverlook: true },
      { x: 260, y: 1060 },
      { x: 240, y: 1200, isBench: true, isOverlook: true },
      { x: 270, y: 1360 },
      { x: 260, y: 1480, isBench: true, isOverlook: true },
      { x: 320, y: 1540 },
      { x: 420, y: 1380 },
      { x: 440, y: 1120 },
      { x: 380, y: 880 }
    ];

    const north_meadow = [
      { x: 1550, y: 1200 },
      { x: 1797, y: 984 },
      { x: 1420, y: 820, isOverlook: true },
      { x: 1720, y: 750 },
      { x: 2150, y: 550 },
      { x: 2400, y: 450, isOverlook: true },
      { x: 2320, y: 520, isBench: true },
      { x: 2120, y: 820 },
      { x: 1850, y: 1060 }
    ];

    if (loopType === 'all') {
      return {
        grand_avenue,
        cliffside,
        north_meadow
      };
    }

    if (loopType === 'cliffside') {
      return cliffside;
    }

    if (loopType === 'north_meadow') {
      return north_meadow;
    }

    return grand_avenue;
  }

  /**
   * @param {string} [loopType]
   * @returns {Waypoint[]|{grand_avenue: Waypoint[], cliffside: Waypoint[], north_meadow: Waypoint[]}}
   */
  getParkWaypoints(loopType = 'grand_avenue') {
    return Field.getParkWaypoints(loopType);
  }

  // Depth-Sorted (Y-sort) Render Pipeline
  /**
   * @param {number} viewLeft
   * @param {number} viewRight
   * @param {number} viewTop
   * @param {number} viewBottom
   * @param {DynamicEntity[]} [dynamicEntities]
   * @returns {RenderListItem[]}
   */
  getDepthSortedRenderList(viewLeft, viewRight, viewTop, viewBottom, dynamicEntities = []) {
    /** @type {RenderListItem[]} */
    const renderList = [];

    // Add trees
    for (const tree of this.trees) {
      if (
        tree.x + tree.radius > viewLeft &&
        tree.x - tree.radius < viewRight &&
        tree.y + tree.radius > viewTop &&
        tree.y - tree.radius < viewBottom
      ) {
        renderList.push({
          type: 'tree',
          y: tree.depthY,
          depthY: tree.depthY,
          data: tree
        });
      }
    }

    // Add benches
    for (const bench of this.benches) {
      if (
        bench.x + bench.w > viewLeft &&
        bench.x - bench.w < viewRight &&
        bench.y + bench.h > viewTop &&
        bench.y - bench.h < viewBottom
      ) {
        renderList.push({
          type: 'bench',
          y: bench.depthY,
          depthY: bench.depthY,
          data: bench
        });
      }
    }

    // Add dog-waste bins
    for (const bin of this.bins) {
      if (
        bin.x + bin.radius + 15 > viewLeft &&
        bin.x - bin.radius - 15 < viewRight &&
        bin.y + bin.radius + 25 > viewTop &&
        bin.y - bin.radius - 35 < viewBottom
      ) {
        renderList.push({
          type: 'bin',
          y: bin.depthY,
          depthY: bin.depthY,
          data: bin
        });
      }
    }

    // Add visible dog poop piles
    for (const p of this.poopPiles) {
      if (p.isCleaned) continue;
      if (
        p.x + 20 > viewLeft &&
        p.x - 20 < viewRight &&
        p.y + 20 > viewTop &&
        p.y - 20 < viewBottom
      ) {
        renderList.push({
          type: 'poop',
          y: p.depthY,
          depthY: p.depthY,
          data: p
        });
      }
    }

    // Add Water Tower landmark
    if (this.waterTower) {
      const wt = this.waterTower;
      if (
        wt.x + wt.radius + 40 > viewLeft &&
        wt.x - wt.radius - 40 < viewRight &&
        wt.y + wt.radius + 60 > viewTop &&
        wt.y - wt.radius - 60 < viewBottom
      ) {
        renderList.push({
          type: 'water_tower',
          y: wt.depthY,
          depthY: wt.depthY,
          data: wt
        });
      }
    }

    // Add rocky limestone outcrops
    for (const rock of this.rockOutcrops) {
      if (
        rock.x + rock.w > viewLeft &&
        rock.x - rock.w < viewRight &&
        rock.y + rock.h > viewTop &&
        rock.y - rock.h < viewBottom
      ) {
        renderList.push({
          type: 'rock',
          y: rock.depthY,
          depthY: rock.depthY,
          data: rock
        });
      }
    }

    // Add Victorian streetlamps
    for (const lamp of this.streetlamps) {
      if (
        lamp.x + 30 > viewLeft &&
        lamp.x - 30 < viewRight &&
        lamp.y + 20 > viewTop &&
        lamp.y - 70 < viewBottom
      ) {
        renderList.push({
          type: 'streetlamp',
          y: lamp.depthY,
          data: lamp
        });
      }
    }

    // Add warp gates
    for (const gate of (this.warpGates || [])) {
      renderList.push({ type: 'warp_gate', data: gate, depthY: gate.y + 14, y: gate.y });
    }

    // Add non-water-tower landmarks
    for (const l of (this.landmarks || [])) {
      if (l && l.id !== 'water-tower') {
        renderList.push({ type: 'landmark', data: l, depthY: l.depthY || l.y, y: l.y });
      }
    }

    // Add dynamic entities (Owner, Companion Dogs, Tennis Balls, etc.)
    for (const ent of dynamicEntities) {
      if (!ent) continue;
      let ey = ent.depthY !== undefined ? ent.depthY : ent.y;

      // If the owner is on-leash and facing towards the camera (South),
      // give the owner depth priority so their arm/hand renders over the dog's back
      if (ent.isLocal && ent.isLeashed && Math.sin(ent.angle || 0) > 0.1) {
        ey += 48; // Push depth in front of the leading dog
      }

      renderList.push({
        type: 'entity',
        y: ey,
        depthY: ey,
        data: ent
      });
    }

    // Sort ascending by base Y / depthY coordinate (back to front)
    renderList.sort((a, b) => (a.depthY !== undefined ? a.depthY : (a.y || 0)) - (b.depthY !== undefined ? b.depthY : (b.y || 0)));

    return renderList;
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {RenderListItem} item
   * @returns {void}
   */
  drawSceneryItem(ctx, item) {
    if (!item) return;
    if (item.type === 'tree') {
      this.renderTree(ctx, /** @type {Tree} */ (item.data));
    } else if (item.type === 'bench') {
      this.renderBench(ctx, /** @type {Bench} */ (item.data));
    } else if (item.type === 'bin') {
      this.renderBin(ctx, /** @type {Bin} */ (item.data));
    } else if (item.type === 'poop') {
      const poop = /** @type {PoopPile} */ (item.data);
      if (typeof poop.draw === 'function') {
        poop.draw(ctx);
      }
    } else if (item.type === 'water_tower') {
      this.renderWaterTower(ctx, /** @type {WaterTower} */ (item.data));
    } else if (item.type === 'rock') {
      this.renderRock(ctx, /** @type {RockOutcrop} */ (item.data));
    } else if (item.type === 'streetlamp') {
      this.renderStreetlamp(ctx, /** @type {Streetlamp} */ (item.data));
    } else if (item.type === 'warp_gate') {
      renderWarpSignpost(/** @type {import('./zone_biomes.js').BiomeField} */ (/** @type {unknown} */ (this)), ctx, /** @type {import('./zones.js').ZoneWarpGate} */ (item.data));
    } else if (item.type === 'landmark') {
      renderLandmark(/** @type {import('./zone_biomes.js').BiomeField} */ (/** @type {unknown} */ (this)), ctx, /** @type {import('./zones.js').ZoneLandmark} */ (/** @type {unknown} */ (item.data)));
    } else if (item.type === 'entity') {
      const ent = /** @type {DynamicEntity} */ (item.data);
      if (typeof ent.draw === 'function') {
        ent.draw(ctx);
      }
    }
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {Camera} camera
   * @param {DynamicEntity[]} [dynamicEntities]
   * @returns {void}
   */
  render(ctx, camera, dynamicEntities = []) {
    const zoom = (camera && typeof camera.zoom === 'number' && camera.zoom > 0) ? camera.zoom : 1.0;
    const viewLeft = camera.x;
    const viewTop = camera.y;
    const viewRight = camera.x + camera.viewportWidth / zoom;
    const viewBottom = camera.y + camera.viewportHeight / zoom;

    // 1. Procedural/Baked Background Turf & Pathways
    this.renderGround(ctx, camera);

    // 1a. Coastal surf animation along the tide line
    if (this.zoneConfig?.biome === 'coastal') {
      renderCoastalSurf(/** @type {import('./zone_biomes.js').BiomeField} */ (/** @type {unknown} */ (this)), ctx);
    }

    // 1b. Ground Layers: Scent Trails, Woodland Sticks & Autumn Leaf Clusters
    this.renderScentTrails(ctx, viewLeft, viewTop, viewRight, viewBottom);
    this.renderWoodlandSticks(ctx, viewLeft, viewTop, viewRight, viewBottom);
    this.renderLeafClusters(ctx, viewLeft, viewTop, viewRight, viewBottom);

    // 2. Gather Scenery and Dynamic Entities for Depth-Sorted Pass
    const renderList = this.getDepthSortedRenderList(viewLeft, viewRight, viewTop, viewBottom, dynamicEntities);

    // 3. Render all sorted items
    for (const item of renderList) {
      this.drawSceneryItem(ctx, item);
    }

    // 4. Overpass Tree Canopies (Subtle transparent foliage sun glints)
    this.renderCanopyHighlights(ctx, viewLeft, viewTop, viewRight, viewBottom);

    // 5. Ambient Dandelion / Pollen Particles
    this.renderParticles(ctx, viewLeft, viewTop, viewRight, viewBottom);

    // 6. Perimeter Boundary Walls
    this.renderPerimeterWalls(ctx);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {CameraLike|number} cameraOrLeft
   * @param {number} [top]
   * @param {number} [right]
   * @param {number} [bottom]
   * @returns {void}
   */
  renderGround(ctx, cameraOrLeft, top, right, bottom) {
    let left = 0;
    let topPos = 0;
    let rightPos = this.width;
    let bottomPos = this.height;

    if (cameraOrLeft && typeof cameraOrLeft === 'object') {
      left = cameraOrLeft.x !== undefined ? cameraOrLeft.x : 0;
      topPos = cameraOrLeft.y !== undefined ? cameraOrLeft.y : 0;
      const zoom = (typeof cameraOrLeft.zoom === 'number' && cameraOrLeft.zoom > 0) ? cameraOrLeft.zoom : 1.0;
      const w = (cameraOrLeft.viewportWidth !== undefined ? cameraOrLeft.viewportWidth : (cameraOrLeft.width || 0)) / zoom;
      const h = (cameraOrLeft.viewportHeight !== undefined ? cameraOrLeft.viewportHeight : (cameraOrLeft.height || 0)) / zoom;
      rightPos = left + w;
      bottomPos = topPos + h;
    } else {
      if (cameraOrLeft !== undefined) left = cameraOrLeft;
      if (top !== undefined) topPos = top;
      if (right !== undefined) rightPos = right;
      if (bottom !== undefined) bottomPos = bottom;
    }

    if (this.bakedCanvas) {
      const sx = Math.max(0, Math.min(this.width, Math.floor(left)));
      const sy = Math.max(0, Math.min(this.height, Math.floor(topPos)));
      const sw = Math.max(0, Math.min(this.width - sx, Math.ceil(rightPos - sx)));
      const sh = Math.max(0, Math.min(this.height - sy, Math.ceil(bottomPos - sy)));

      if (sw > 0 && sh > 0) {
        ctx.drawImage(this.bakedCanvas, sx, sy, sw, sh, sx, sy, sw, sh);
      }
      return;
    }

    // Fallback when canvas is unavailable in headless tests
    this.renderProceduralGround(ctx, left, topPos, rightPos, bottomPos);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} left
   * @param {number} top
   * @param {number} right
   * @param {number} bottom
   * @returns {void}
   */
  renderProceduralGround(ctx, left, top, right, bottom) {
    if (!ctx) return;
    // 1. Fill base turf
    ctx.fillStyle = this.grassBase;
    ctx.fillRect(left, top, right - left, bottom - top);

    // 2. The Gorge Cliff Edge Backdrop (beyond West perimeter wall)
    if (left < 100) {
      const cliffGrad = ctx.createLinearGradient(0, top, 80, top);
      cliffGrad.addColorStop(0, '#1a2332');
      cliffGrad.addColorStop(0.5, '#2e3d4f');
      cliffGrad.addColorStop(1, 'transparent');
      ctx.fillStyle = cliffGrad;
      ctx.fillRect(0, top, 80, bottom - top);
    }

    // 3. North Meadow Meadow Mown Stripes (x: 1800-3050, y: 200-850)
    ctx.save();
    const stripeAngle = -0.22;
    const mownLeft = Math.max(left, 1750);
    const mownRight = Math.min(right, 3050);
    const mownTop = Math.max(top, 180);
    const mownBottom = Math.min(bottom, 880);

    if (mownRight > mownLeft && mownBottom > mownTop) {
      ctx.beginPath();
      ctx.rect(mownLeft, mownTop, mownRight - mownLeft, mownBottom - mownTop);
      ctx.clip();

      const stripeWidth = 44;
      for (let sx = mownLeft - 200; sx < mownRight + 200; sx += stripeWidth * 2) {
        ctx.fillStyle = 'rgba(76, 130, 55, 0.14)';
        ctx.beginPath();
        ctx.moveTo(sx, mownTop);
        ctx.lineTo(sx + Math.tan(stripeAngle) * (mownBottom - mownTop) + stripeWidth, mownTop);
        ctx.lineTo(sx + Math.tan(stripeAngle) * (mownBottom - mownTop), mownBottom);
        ctx.lineTo(sx - stripeWidth, mownBottom);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();

    // 4. Rich Procedural Grass Variations & Subtle Blade Flecks
    ctx.save();
    const patchSize = 80;
    const startX = Math.floor(left / patchSize) * patchSize;
    const startY = Math.floor(top / patchSize) * patchSize;

    for (let x = startX; x <= right; x += patchSize) {
      for (let y = startY; y <= bottom; y += patchSize) {
        const hash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
        const noise = hash - Math.floor(hash);

        if (noise > 0.62) {
          ctx.fillStyle = this.grassLight;
          ctx.beginPath();
          ctx.ellipse(x + 40, y + 40, 26, 18, 0, 0, Math.PI * 2);
          ctx.fill();

          // Subtle grass blade flecks
          ctx.strokeStyle = '#5da347';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(x + 36, y + 44);
          ctx.lineTo(x + 34, y + 38);
          ctx.moveTo(x + 40, y + 45);
          ctx.lineTo(x + 42, y + 37);
          ctx.stroke();
        } else if (noise < 0.28) {
          // Soft wide low-opacity turf texture patch (eliminates dark orphaned ground shadow artifacts)
          ctx.fillStyle = 'rgba(52, 98, 42, 0.06)';
          ctx.beginPath();
          ctx.ellipse(x + 40, y + 40, 70, 38, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();

    // 5. Pathways & Avenues
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // A. Central Boulevard: Grand Avenue Avenue (Broad diagonal gravel avenue, width ~54px)
    // Southwest (400, 1900) to Northeast (2700, 500)
    // Soft grass edging
    ctx.strokeStyle = 'rgba(68, 115, 51, 0.45)';
    ctx.lineWidth = 64;
    ctx.beginPath();
    ctx.moveTo(400, 1900);
    ctx.bezierCurveTo(1150, 1450, 1950, 950, 2700, 500);
    ctx.stroke();

    // Cotswold gravel bed
    ctx.strokeStyle = this.pathColor;
    ctx.lineWidth = 54;
    ctx.beginPath();
    ctx.moveTo(400, 1900);
    ctx.bezierCurveTo(1150, 1450, 1950, 950, 2700, 500);
    ctx.stroke();

    // Fine inner gravel walking track
    ctx.strokeStyle = this.pathDetail;
    ctx.lineWidth = 36;
    ctx.beginPath();
    ctx.moveTo(400, 1900);
    ctx.bezierCurveTo(1150, 1450, 1950, 950, 2700, 500);
    ctx.stroke();

    // B. Water Tower Landmark Clearing Plaza (x: 2400, y: 450)
    ctx.fillStyle = 'rgba(72, 118, 55, 0.4)';
    ctx.beginPath();
    ctx.arc(2400, 450, 74, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = this.pathColor;
    ctx.beginPath();
    ctx.arc(2400, 450, 66, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = this.pathDetail;
    ctx.beginPath();
    ctx.arc(2400, 450, 54, 0, Math.PI * 2);
    ctx.fill();

    // Spur from Grand Avenue junction (2500, 620) to Water Tower (2400, 450)
    ctx.strokeStyle = this.pathColor;
    ctx.lineWidth = 38;
    ctx.beginPath();
    ctx.moveTo(2500, 620);
    ctx.lineTo(2400, 450);
    ctx.stroke();

    // C. Secondary Woodland Dirt Trails (width ~30px) linking to Grand Avenue
    // Trail 1: South woodland trail connecting to Grand Avenue SW entry (520, 1850)
    ctx.strokeStyle = this.dirtPathEdge;
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.moveTo(760, 2240);
    ctx.bezierCurveTo(680, 2080, 560, 1950, 520, 1850);
    ctx.stroke();

    ctx.strokeStyle = this.dirtPathColor;
    ctx.lineWidth = 28;
    ctx.beginPath();
    ctx.moveTo(760, 2240);
    ctx.bezierCurveTo(680, 2080, 560, 1950, 520, 1850);
    ctx.stroke();

    // Trail 2: South woodland trail winding through junction (1080, 1750) to Grand Avenue midpoint (1550, 1200)
    ctx.strokeStyle = this.dirtPathEdge;
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.moveTo(1350, 2200);
    ctx.bezierCurveTo(1240, 1980, 1120, 1820, 1080, 1750);
    ctx.bezierCurveTo(1040, 1620, 1380, 1400, 1550, 1200);
    ctx.stroke();

    ctx.strokeStyle = this.dirtPathColor;
    ctx.lineWidth = 28;
    ctx.beginPath();
    ctx.moveTo(1350, 2200);
    ctx.bezierCurveTo(1240, 1980, 1120, 1820, 1080, 1750);
    ctx.bezierCurveTo(1040, 1620, 1380, 1400, 1550, 1200);
    ctx.stroke();

    // Trail 3: Cross-meadow trail linking Grand Avenue midpoint (1550, 1200) to Cliffside lookout (280, 1200)
    ctx.strokeStyle = this.dirtPathEdge;
    ctx.lineWidth = 32;
    ctx.beginPath();
    ctx.moveTo(1550, 1200);
    ctx.bezierCurveTo(1150, 1220, 680, 1180, 280, 1200);
    ctx.stroke();

    ctx.strokeStyle = this.dirtPathColor;
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.moveTo(1550, 1200);
    ctx.bezierCurveTo(1150, 1220, 680, 1180, 280, 1200);
    ctx.stroke();

    // Trail 4: Cliffside panoramic cliff-top trail (north-south along x: 280)
    ctx.strokeStyle = this.pathColor;
    ctx.lineWidth = 30;
    ctx.beginPath();
    ctx.moveTo(280, 780);
    ctx.bezierCurveTo(260, 1050, 270, 1350, 320, 1550);
    ctx.stroke();

    // Trail 5: Trail branch to central meadow grove (1420, 820)
    ctx.strokeStyle = this.dirtPathColor;
    ctx.lineWidth = 24;
    ctx.beginPath();
    ctx.moveTo(1797, 984);
    ctx.bezierCurveTo(1620, 920, 1520, 850, 1420, 820);
    ctx.stroke();

    ctx.restore();

    // 6. Render Wildflowers
    ctx.save();
    for (const f of this.wildflowers) {
      if (f.x >= left && f.x <= right && f.y >= top && f.y <= bottom) {
        if (f.type === 'buttercup') {
          ctx.fillStyle = '#f3c948';
        } else if (f.type === 'clover') {
          ctx.fillStyle = '#f8fafc';
        } else if (f.type === 'bluebell') {
          ctx.fillStyle = '#6b8be8';
        } else {
          ctx.fillStyle = '#e879a8';
        }
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Render mature tree with layered leafy canopies, distinct species hues, wind-rippled sway, and soft directional ground shadows
  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {Tree} tree
   * @returns {void}
   */
  renderTree(ctx, tree) {
    ctx.save();

    // 1. Soft Directional Ground Shadow (lengthens during GOLDEN_HOUR and adjusts by time of day)
    const shadow = (this.environment && typeof this.environment.getShadowParameters === 'function')
      ? this.environment.getShadowParameters()
      : { offsetX: 8, offsetY: 6, lengthFactor: 1.0, color: 'rgba(22, 42, 16, 0.35)', skewX: 0.15 };

    ctx.fillStyle = shadow.color;
    ctx.beginPath();
    ctx.ellipse(
      tree.x + shadow.offsetX,
      tree.depthY + shadow.offsetY,
      tree.radius * 0.92 * shadow.lengthFactor,
      tree.radius * 0.44,
      shadow.skewX || 0.15,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // 2. Trunk with textured bark details
    ctx.fillStyle = '#3a2114';
    ctx.beginPath();
    ctx.ellipse(tree.x, tree.depthY, tree.trunkRadius, tree.trunkRadius * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#4e2d1c';
    ctx.fillRect(tree.x - tree.trunkRadius * 0.75, tree.y - 12, tree.trunkRadius * 1.5, tree.depthY - (tree.y - 12));

    // Vertical bark ridges
    ctx.fillStyle = '#2d180c';
    ctx.fillRect(tree.x - 2, tree.y, 4, tree.depthY - tree.y);

    // 3. Species-Specific Canopy Hues
    let baseColor = '#25481d';
    let midColor = '#34652a';
    let lightColor = '#478239';

    if (tree.type === 'chestnut') {
      baseColor = '#2e4a1a';
      midColor = '#426b26';
      lightColor = '#598c36';
    } else if (tree.type === 'lime') {
      baseColor = '#2f581e';
      midColor = '#467b2d';
      lightColor = '#63a03f';
    } else if (tree.type === 'oak') {
      baseColor = '#1f3c18';
      midColor = '#2f5724';
      lightColor = '#487c37';
    }

    // Wind-rippled canopy sway: offsetting tree foliage puffs by Math.sin(this.windTime + tree.x)
    const windOffset = Math.sin(this.windTime + tree.x);
    const windSwayX = windOffset * (tree.radius * 0.08);
    const windSwayY = Math.cos(this.windTime * 0.8 + tree.y * 0.02) * (tree.radius * 0.03);

    // Base dark canopy
    ctx.fillStyle = baseColor;
    ctx.beginPath();
    ctx.arc(tree.x + windSwayX * 0.5, tree.y + windSwayY * 0.5, tree.radius, 0, Math.PI * 2);
    ctx.fill();

    // Mid puff foliage clusters with individualized wind-rippled sway
    ctx.fillStyle = midColor;
    const puffs = [
      { dx: -tree.radius * 0.45, dy: -tree.radius * 0.22, r: tree.radius * 0.55 },
      { dx: tree.radius * 0.42, dy: -tree.radius * 0.26, r: tree.radius * 0.52 },
      { dx: 0, dy: -tree.radius * 0.42, r: tree.radius * 0.5 },
      { dx: -tree.radius * 0.28, dy: tree.radius * 0.24, r: tree.radius * 0.46 },
      { dx: tree.radius * 0.32, dy: tree.radius * 0.22, r: tree.radius * 0.48 }
    ];
    for (let idx = 0; idx < puffs.length; idx++) {
      const p = puffs[idx];
      const puffWindX = Math.sin(this.windTime + tree.x + idx * 1.3) * (tree.radius * 0.08);
      const puffWindY = Math.cos(this.windTime * 0.9 + tree.y + idx * 1.1) * (tree.radius * 0.035);
      ctx.beginPath();
      ctx.arc(tree.x + p.dx + puffWindX, tree.y + p.dy + puffWindY, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Top sunlight highlights
    ctx.fillStyle = lightColor;
    ctx.beginPath();
    ctx.arc(tree.x - tree.radius * 0.18 + windSwayX * 0.7, tree.y - tree.radius * 0.28 + windSwayY * 0.7, tree.radius * 0.44, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // Render wooden park bench with orientation support
  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {Bench} bench
   * @returns {void}
   */
  renderBench(ctx, bench) {
    ctx.save();
    ctx.translate(bench.x, bench.y);
    if (bench.angle) {
      ctx.rotate(bench.angle);
    }

    // Drop shadow
    ctx.fillStyle = 'rgba(22, 42, 16, 0.3)';
    ctx.beginPath();
    ctx.ellipse(0, 12, bench.w / 2 + 4, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    const halfW = bench.w / 2;
    const halfH = bench.h / 2;

    // Cast iron frame legs
    ctx.fillStyle = '#2d3748';
    ctx.fillRect(-halfW + 6, -halfH + 4, 6, bench.h);
    ctx.fillRect(halfW - 12, -halfH + 4, 6, bench.h);

    // Warm teak wood slats
    ctx.fillStyle = '#8f562b';
    ctx.fillRect(-halfW, -halfH + 4, bench.w, 7);
    ctx.fillStyle = '#a66735';
    ctx.fillRect(-halfW, -halfH + 13, bench.w, 8);

    // Subtle slat divider lines
    ctx.strokeStyle = '#5a3418';
    ctx.lineWidth = 1;
    ctx.strokeRect(-halfW, -halfH + 4, bench.w, 7);
    ctx.strokeRect(-halfW, -halfH + 13, bench.w, 8);

    ctx.restore();
  }

  // Render authentic public dog-waste bin (dark green cylinder, red canister band, white paw decal)
  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {Bin} bin
   * @returns {void}
   */
  renderBin(ctx, bin) {
    ctx.save();

    // 1. Soft Drop Shadow
    ctx.fillStyle = 'rgba(20, 35, 15, 0.38)';
    ctx.beginPath();
    ctx.ellipse(bin.x, bin.depthY, bin.radius * 1.15, bin.radius * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Mounting bracket post
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(bin.x - 2, bin.depthY - 26, 4, 26);

    // 3. Dark Green Cylinder Body (#1b4332)
    const bodyW = bin.radius * 2;
    const bodyTop = bin.depthY - 24;

    ctx.fillStyle = '#1b4332';
    // Rounded bottom curve of cylinder
    ctx.beginPath();
    ctx.ellipse(bin.x, bin.depthY - 4, bin.radius, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Main cylinder body
    ctx.fillRect(bin.x - bin.radius, bodyTop, bodyW, 20);

    // Cylindrical subtle highlight / shade
    const grad = ctx.createLinearGradient(bin.x - bin.radius, bodyTop, bin.x + bin.radius, bodyTop);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.25)');
    grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.16)');
    grad.addColorStop(0.7, 'rgba(0, 0, 0, 0.08)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.35)');
    ctx.fillStyle = grad;
    ctx.fillRect(bin.x - bin.radius, bodyTop, bodyW, 20);

    // 4. Red Canister Band (#b91c1c)
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(bin.x - bin.radius, bin.depthY - 17, bodyW, 7);

    // 5. White Paw / Dog Decal on red band
    ctx.fillStyle = '#ffffff';
    // Main paw pad
    ctx.beginPath();
    ctx.ellipse(bin.x, bin.depthY - 13.5, 2.4, 1.8, 0, 0, Math.PI * 2);
    ctx.fill();
    // 3 small toe pads
    ctx.beginPath();
    ctx.arc(bin.x - 2.5, bin.depthY - 16, 0.9, 0, Math.PI * 2);
    ctx.arc(bin.x, bin.depthY - 16.5, 0.9, 0, Math.PI * 2);
    ctx.arc(bin.x + 2.5, bin.depthY - 16, 0.9, 0, Math.PI * 2);
    ctx.fill();

    // 6. Top Hood / Lid
    ctx.fillStyle = '#143124';
    ctx.beginPath();
    ctx.ellipse(bin.x, bodyTop, bin.radius, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // 7. Dark Top Slot
    ctx.fillStyle = '#09130e';
    ctx.beginPath();
    ctx.ellipse(bin.x, bodyTop - 1, bin.radius * 0.65, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // Render Victorian Stone Water Tower landmark pavilion
  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {WaterTower} wt
   * @returns {void}
   */
  renderWaterTower(ctx, wt) {
    ctx.save();

    // 1. Soft Ground Shadow
    ctx.fillStyle = 'rgba(20, 35, 15, 0.35)';
    ctx.beginPath();
    ctx.ellipse(wt.x + 12, wt.depthY + 6, wt.radius * 1.3, wt.radius * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Base Stone Plinth & Flagstone Terrace
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.ellipse(wt.x, wt.depthY, wt.radius * 1.15, wt.radius * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3. Victorian Masonry Stone Cylinder Tower
    const towerH = 58;
    const towerTop = wt.depthY - towerH;

    const stoneGrad = ctx.createLinearGradient(wt.x - wt.radius, towerTop, wt.x + wt.radius, towerTop);
    stoneGrad.addColorStop(0, '#475569');
    stoneGrad.addColorStop(0.35, '#94a3b8');
    stoneGrad.addColorStop(0.7, '#64748b');
    stoneGrad.addColorStop(1, '#334155');

    ctx.fillStyle = stoneGrad;
    ctx.fillRect(wt.x - wt.radius, towerTop, wt.radius * 2, towerH);

    // Stone base curve
    ctx.beginPath();
    ctx.ellipse(wt.x, wt.depthY, wt.radius, wt.radius * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();

    // 4. Arched Victorian Windows
    const windowY = wt.depthY - 32;
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.ellipse(wt.x - 18, windowY, 5, 9, 0, 0, Math.PI * 2);
    ctx.ellipse(wt.x + 18, windowY, 5, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Window lintels
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(wt.x - 18, windowY - 4, 6, Math.PI, 0);
    ctx.arc(wt.x + 18, windowY - 4, 6, Math.PI, 0);
    ctx.stroke();

    // 5. Decorative Stone Corbel Ring & Cornice
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(wt.x - wt.radius - 4, towerTop - 4, (wt.radius + 4) * 2, 6);

    ctx.fillStyle = '#334155';
    // Corbel brackets
    for (let bx = wt.x - wt.radius; bx <= wt.x + wt.radius; bx += 10) {
      ctx.fillRect(bx, towerTop + 2, 4, 5);
    }

    // 6. Conical Slate / Patina Roof Ring with Decorative Finial
    const roofH = 34;
    const roofTop = towerTop - roofH;

    const roofGrad = ctx.createLinearGradient(wt.x - wt.radius, roofTop, wt.x + wt.radius, towerTop);
    roofGrad.addColorStop(0, '#2e4a42');
    roofGrad.addColorStop(0.4, '#477a6e');
    roofGrad.addColorStop(1, '#1b302a');

    ctx.fillStyle = roofGrad;
    ctx.beginPath();
    ctx.moveTo(wt.x, roofTop);
    ctx.lineTo(wt.x - wt.radius - 6, towerTop);
    ctx.lineTo(wt.x + wt.radius + 6, towerTop);
    ctx.closePath();
    ctx.fill();

    // Decorative roof ring
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(wt.x, towerTop - 12, wt.radius * 0.6, 5, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Decorative brass finial sphere
    ctx.fillStyle = '#d4af37';
    ctx.beginPath();
    ctx.arc(wt.x, roofTop - 3, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // Render rocky limestone outcrop along Cliffside overlook
  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {RockOutcrop} rock
   * @returns {void}
   */
  renderRock(ctx, rock) {
    ctx.save();

    // Ground shadow
    ctx.fillStyle = 'rgba(20, 35, 15, 0.35)';
    ctx.beginPath();
    ctx.ellipse(rock.x, rock.depthY, rock.w / 2 + 4, rock.h / 2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Weathered The Downs limestone crag
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.moveTo(rock.x - rock.w / 2, rock.depthY - 4);
    ctx.lineTo(rock.x - rock.w * 0.3, rock.depthY - rock.h);
    ctx.lineTo(rock.x + rock.w * 0.2, rock.depthY - rock.h + 2);
    ctx.lineTo(rock.x + rock.w / 2, rock.depthY - 6);
    ctx.lineTo(rock.x + rock.w * 0.3, rock.depthY + 4);
    ctx.closePath();
    ctx.fill();

    // Sunlight facet
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.moveTo(rock.x - rock.w * 0.3, rock.depthY - rock.h);
    ctx.lineTo(rock.x + rock.w * 0.1, rock.depthY - rock.h + 2);
    ctx.lineTo(rock.x, rock.depthY - rock.h * 0.4);
    ctx.lineTo(rock.x - rock.w * 0.35, rock.depthY - rock.h * 0.3);
    ctx.closePath();
    ctx.fill();

    // Moss / Lichen spots
    ctx.fillStyle = '#556b3e';
    ctx.beginPath();
    ctx.arc(rock.x - 8, rock.depthY - 12, 3.5, 0, Math.PI * 2);
    ctx.arc(rock.x + 10, rock.depthY - 10, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // Render authentic Victorian cast-iron park streetlamp
  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {Streetlamp} lamp
   * @returns {void}
   */
  renderStreetlamp(ctx, lamp) {
    ctx.save();

    // 1. Elliptical base ground shadow (rgba(0, 0, 0, 0.25))
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.ellipse(lamp.x + 3, lamp.depthY, 12, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Cast-iron post: flared base and decorative plinth (#1e293b / #262626)
    ctx.fillStyle = '#1e293b';
    // Flared tiered base
    ctx.beginPath();
    ctx.moveTo(lamp.x - 7, lamp.depthY);
    ctx.lineTo(lamp.x - 5, lamp.depthY - 5);
    ctx.lineTo(lamp.x - 3, lamp.depthY - 10);
    ctx.lineTo(lamp.x + 3, lamp.depthY - 10);
    ctx.lineTo(lamp.x + 5, lamp.depthY - 5);
    ctx.lineTo(lamp.x + 7, lamp.depthY);
    ctx.closePath();
    ctx.fill();

    // Base collar ring
    ctx.fillStyle = '#262626';
    ctx.fillRect(lamp.x - 4, lamp.depthY - 12, 8, 2.5);

    // Tapered vertical shaft (from y - 12 up to lantern base y - 44)
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(lamp.x - 2.5, lamp.depthY - 12);
    ctx.lineTo(lamp.x - 2, lamp.depthY - 44);
    ctx.lineTo(lamp.x + 2, lamp.depthY - 44);
    ctx.lineTo(lamp.x + 2.5, lamp.depthY - 12);
    ctx.closePath();
    ctx.fill();

    // Shaft middle decorative ring
    ctx.fillStyle = '#262626';
    ctx.fillRect(lamp.x - 3.5, lamp.depthY - 28, 7, 2);

    // 3. Decorative ladder bar crossarm (Victorian lamplighter ladder rest)
    ctx.fillStyle = '#262626';
    ctx.fillRect(lamp.x - 9, lamp.depthY - 40, 18, 2);
    // Ladder bar end finial knobs
    ctx.beginPath();
    ctx.arc(lamp.x - 9, lamp.depthY - 39, 1.5, 0, Math.PI * 2);
    ctx.arc(lamp.x + 9, lamp.depthY - 39, 1.5, 0, Math.PI * 2);
    ctx.fill();

    // 4. Lantern cradle / base bracket
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(lamp.x - 4, lamp.depthY - 44);
    ctx.lineTo(lamp.x - 6.5, lamp.depthY - 47);
    ctx.lineTo(lamp.x + 6.5, lamp.depthY - 47);
    ctx.lineTo(lamp.x + 4, lamp.depthY - 44);
    ctx.closePath();
    ctx.fill();

    // 5. Four-pane glass lantern casing with black iron framing
    const lanternBottomY = lamp.depthY - 47;
    const lanternTopY = lamp.depthY - 58;
    const lanternHalfWBottom = 6;
    const lanternHalfWTop = 7.5;

    // Glass chamber fill (subtle warm glow background)
    ctx.fillStyle = 'rgba(254, 240, 138, 0.45)';
    ctx.beginPath();
    ctx.moveTo(lamp.x - lanternHalfWBottom, lanternBottomY);
    ctx.lineTo(lamp.x - lanternHalfWTop, lanternTopY);
    ctx.lineTo(lamp.x + lanternHalfWTop, lanternTopY);
    ctx.lineTo(lamp.x + lanternHalfWBottom, lanternBottomY);
    ctx.closePath();
    ctx.fill();

    // 6. Warm luminous lantern glow core inside glass chamber
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(lamp.x, (lanternBottomY + lanternTopY) / 2, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(lamp.x, (lanternBottomY + lanternTopY) / 2, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Lantern glass panes black iron frame & vertical divider
    ctx.strokeStyle = '#262626';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(lamp.x - lanternHalfWBottom, lanternBottomY);
    ctx.lineTo(lamp.x - lanternHalfWTop, lanternTopY);
    ctx.lineTo(lamp.x + lanternHalfWTop, lanternTopY);
    ctx.lineTo(lamp.x + lanternHalfWBottom, lanternBottomY);
    ctx.closePath();
    ctx.stroke();

    // Center vertical pane strut
    ctx.beginPath();
    ctx.moveTo(lamp.x, lanternBottomY);
    ctx.lineTo(lamp.x, lanternTopY);
    ctx.stroke();

    // 7. Victorian Lantern Cap / Hood and pointed top finial
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(lamp.x - lanternHalfWTop - 1.5, lanternTopY);
    ctx.lineTo(lamp.x, lanternTopY - 5);
    ctx.lineTo(lamp.x + lanternHalfWTop + 1.5, lanternTopY);
    ctx.closePath();
    ctx.fill();

    // Pointed top finial spire
    ctx.strokeStyle = '#262626';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(lamp.x, lanternTopY - 5);
    ctx.lineTo(lamp.x, lanternTopY - 9);
    ctx.stroke();

    ctx.fillStyle = '#d4af37';
    ctx.beginPath();
    ctx.arc(lamp.x, lanternTopY - 7, 1.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // Provider method returning all active illumination emitters for environment lighting pass
  /**
   * @returns {{id: string, x: number, y: number, radius: number, glowRadius: number, intensity: number, color: string}[]}
   */
  getLightSources() {
    /** @type {{id: string, x: number, y: number, radius: number, glowRadius: number, intensity: number, color: string}[]} */
    const sources = [];

    // 1. All registered streetlamps
    if (this.streetlamps && Array.isArray(this.streetlamps)) {
      for (const lamp of this.streetlamps) {
        sources.push({
          id: lamp.id,
          x: lamp.x,
          y: lamp.y,
          radius: lamp.radius,
          glowRadius: lamp.glowRadius,
          intensity: lamp.intensity,
          color: lamp.color
        });
      }
    }

    // 2. Landmark beacon for North Meadow Water Tower
    if (this.waterTower) {
      sources.push({
        id: 'water-tower-beacon',
        x: this.waterTower.x,
        y: this.waterTower.y - 20,
        radius: 36,
        glowRadius: 150,
        intensity: 0.85,
        color: '#fef3c7'
      });
    }

    return sources;
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} left
   * @param {number} top
   * @param {number} right
   * @param {number} bottom
   * @returns {void}
   */
  renderCanopyHighlights(ctx, left, top, right, bottom) {
    // Subtle golden hour sun-glint across the top leaves
    ctx.save();
    ctx.fillStyle = 'rgba(243, 201, 72, 0.09)';
    for (const tree of this.trees) {
      if (tree.x > left - 100 && tree.x < right + 100 && tree.y > top - 100 && tree.y < bottom + 100) {
        ctx.beginPath();
        ctx.arc(tree.x - tree.radius * 0.3, tree.y - tree.radius * 0.3, tree.radius * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} left
   * @param {number} top
   * @param {number} right
   * @param {number} bottom
   * @returns {void}
   */
  renderLeafClusters(ctx, left, top, right, bottom) {
    if (!Array.isArray(this.leafClusters)) return;
    ctx.save();
    for (const cluster of this.leafClusters) {
      if (cluster.isScattered) continue;
      if (
        cluster.x + cluster.radius < left ||
        cluster.x - cluster.radius > right ||
        cluster.y + cluster.radius < top ||
        cluster.y - cluster.radius > bottom
      ) {
        continue;
      }
      for (const leaf of cluster.leaves) {
        ctx.save();
        ctx.translate(cluster.x + leaf.dx, cluster.y + leaf.dy);
        ctx.rotate(leaf.angle);
        ctx.fillStyle = leaf.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, leaf.w, leaf.h, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} left
   * @param {number} top
   * @param {number} right
   * @param {number} bottom
   * @returns {void}
   */
  renderWoodlandSticks(ctx, left, top, right, bottom) {
    if (!Array.isArray(this.sticks)) return;
    ctx.save();
    for (const stick of this.sticks) {
      if (stick.isCarried) continue;
      if (stick.x < left - 30 || stick.x > right + 30 || stick.y < top - 30 || stick.y > bottom + 30) continue;

      ctx.save();
      ctx.translate(stick.x, stick.y);
      ctx.rotate(stick.angle);

      // Soft ground stick shadow
      ctx.fillStyle = 'rgba(20, 35, 15, 0.28)';
      ctx.fillRect(-stick.length / 2, 2, stick.length, 2);

      // Fallen woodland stick twig body
      ctx.strokeStyle = '#54361e';
      ctx.lineWidth = 3.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-stick.length / 2, 0);
      ctx.lineTo(stick.length / 2, 0);
      ctx.stroke();

      // Small secondary twig fork
      ctx.strokeStyle = '#6c4728';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-stick.length * 0.15, 0);
      ctx.lineTo(-stick.length * 0.05, -5.0);
      ctx.stroke();

      // Tiny green bud on fork
      ctx.fillStyle = '#65a30d';
      ctx.beginPath();
      ctx.arc(-stick.length * 0.05, -5.0, 1.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
    ctx.restore();
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} left
   * @param {number} top
   * @param {number} right
   * @param {number} bottom
   * @returns {void}
   */
  renderScentTrails(ctx, left, top, right, bottom) {
    if (!Array.isArray(this.scentTrails)) return;
    ctx.save();
    for (const scent of this.scentTrails) {
      if (scent.x < left - 20 || scent.x > right + 20 || scent.y < top - 20 || scent.y > bottom + 20) continue;
      const alpha = Math.max(0, Math.min(0.65, (scent.life / (scent.maxLife || 22)) * 0.65));
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = scent.type === 'squirrel' ? 'rgba(245, 158, 11, 0.7)' : 'rgba(56, 189, 248, 0.7)';
      ctx.fillStyle = scent.type === 'squirrel' ? '#f59e0b' : '#38bdf8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(scent.x, scent.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(scent.x, scent.y, 5.0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} left
   * @param {number} top
   * @param {number} right
   * @param {number} bottom
   * @returns {void}
   */
  renderParticles(ctx, left, top, right, bottom) {
    ctx.save();
    ctx.fillStyle = '#f8fafc';
    for (const p of this.ambientParticles) {
      if (p.x >= left && p.x <= right && p.y >= top && p.y <= bottom) {
        ctx.globalAlpha = p.alpha;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Render active dynamic particle system (autumn leaves, gallop dust, sniffing rings)
    if (this.particleSystem && typeof this.particleSystem.draw === 'function') {
      this.particleSystem.draw(ctx);
    }
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @returns {void}
   */
  renderPerimeterWalls(ctx) {
    ctx.save();

    for (const b of this.boundaries) {
      if (b.type === 'seawall') {
        // West: Dramatic "Cliffside" cliff edge perimeter wall with iron railings overlooking The Gorge
        // 1. Heavy stone parapet base
        ctx.fillStyle = '#475569';
        ctx.fillRect(b.x, b.y, b.w, b.h);

        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2;
        ctx.strokeRect(b.x, b.y, b.w, b.h);

        // Stone cap slab
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(b.x + b.w - 6, b.y, 6, b.h);

        // 2. Iron railings overlooking the The Gorge
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 2;

        // Horizontal iron top rail
        ctx.beginPath();
        ctx.moveTo(b.x + 8, b.y);
        ctx.lineTo(b.x + 8, b.y + b.h);
        ctx.stroke();

        // Vertical railing pickets every 12px
        for (let ry = b.y + 6; ry < b.y + b.h - 6; ry += 12) {
          ctx.beginPath();
          ctx.moveTo(b.x + 2, ry);
          ctx.lineTo(b.x + 14, ry);
          ctx.stroke();

          // Spearhead finial
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.arc(b.x + 8, ry, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Traditional Pennant stone boundary wall (North, East, South)
        ctx.fillStyle = '#4a5568';
        ctx.fillRect(b.x, b.y, b.w, b.h);

        ctx.strokeStyle = '#2d3748';
        ctx.lineWidth = 3;
        ctx.strokeRect(b.x, b.y, b.w, b.h);

        // Stone cap texture highlights
        ctx.fillStyle = '#718096';
        if (b.w > b.h) {
          ctx.fillRect(b.x + 2, b.y + 2, b.w - 4, 3);
        } else {
          ctx.fillRect(b.x + 2, b.y + 2, 3, b.h - 4);
        }
      }
    }

    // Four corner stone pillars
    const margin = 36;
    const corners = [
      { x: margin - 6, y: margin - 6 },
      { x: this.width - margin - 14, y: margin - 6 },
      { x: margin - 6, y: this.height - margin - 14 },
      { x: this.width - margin - 14, y: this.height - margin - 14 }
    ];

    ctx.fillStyle = '#2d3748';
    for (const c of corners) {
      ctx.fillRect(c.x, c.y, 24, 24);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(c.x + 4, c.y + 4, 16, 16);
      ctx.fillStyle = '#2d3748';
    }

    ctx.restore();
  }
}
