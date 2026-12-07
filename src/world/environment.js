// @ts-check
// The Downs (The Downs & North Meadows, The Downs) - Dynamic Diurnal Sepia Lighting Pass & Weather Particle Overlays

/**
 * @typedef {import('../types/domain').Vec2} Vec2
 */

/**
 * @typedef {Object} AmbientColor
 * @property {number} r
 * @property {number} g
 * @property {number} b
 * @property {number} a
 * @property {string} string
 * @property {() => string} toString
 */

/**
 * @typedef {Object} ShadowParameters
 * @property {string} timeOfDay
 * @property {number} lengthFactor
 * @property {number} offsetX
 * @property {number} offsetY
 * @property {number} skewX
 * @property {string} color
 */

/**
 * @typedef {Object} LightSource
 * @property {string} [id]
 * @property {number} x
 * @property {number} y
 * @property {number} [radius]
 * @property {number} [glowRadius]
 * @property {number} [intensity]
 * @property {string} [color]
 */

/**
 * @typedef {Object} RenderableEntity
 * @property {number} x
 * @property {number} y
 * @property {number} [vx]
 * @property {number} [vy]
 * @property {number} [radius]
 * @property {number} [cutoutRadius]
 * @property {boolean} [isOwner]
 * @property {boolean} [isDog]
 * @property {boolean} [isLocal]
 * @property {boolean} [isJogger]
 * @property {string} [type]
 * @property {string} [id]
 */

/**
 * @typedef {Object} CameraLike
 * @property {number} [x]
 * @property {number} [y]
 * @property {number} [zoom]
 * @property {number} [viewportWidth]
 * @property {number} [viewportHeight]
 * @property {RenderableEntity|null} [target]
 * @property {(worldX: number, worldY: number) => Vec2} [worldToScreen]
 */

/**
 * @typedef {Object} FieldLike
 * @property {(() => LightSource[])} [getLightSources]
 * @property {LightSource[]} [streetlamps]
 * @property {RenderableEntity[]} [dynamicEntities]
 */

/**
 * @typedef {Object} RainParticle
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {number} len
 * @property {number} width
 * @property {number} alpha
 */

/**
 * @typedef {Object} DrizzleParticle
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {number} len
 * @property {number} alpha
 */

/**
 * @typedef {Object} MistSpeck
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {number} radius
 * @property {number} alpha
 * @property {number} phase
 */

/**
 * @typedef {Object} FogSheet
 * @property {number} x
 * @property {number} baseY
 * @property {number} y
 * @property {number} radiusX
 * @property {number} radiusY
 * @property {number} vx
 * @property {number} amp
 * @property {number} freq
 * @property {number} phase
 * @property {number} alpha
 */

/**
 * @typedef {Object} DustMote
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {number} radius
 * @property {number} alpha
 * @property {number} phase
 */

/**
 * @typedef {Object} Splash
 * @property {number} x
 * @property {number} y
 * @property {number} radius
 * @property {number} maxRadius
 * @property {number} life
 * @property {number} maxLife
 * @property {number} alpha
 */

/**
 * @typedef {String & { r: number, g: number, b: number, a: number, string: string }} AmbientTintString
 */

/**
 * @typedef {Object} EnvironmentOptions
 * @property {number|null} [timeOverride]
 * @property {string} [weather]
 * @property {number} [viewportWidth]
 * @property {number} [viewportHeight]
 */

export const TimeOfDay = Object.freeze({
  DAWN: 'DAWN',
  DAY: 'DAY',
  GOLDEN_HOUR: 'GOLDEN_HOUR',
  DUSK: 'DUSK',
  NIGHT: 'NIGHT'
});

export const WeatherType = Object.freeze({
  CLEAR: 'CLEAR',
  OVERCAST: 'OVERCAST',
  DRIZZLE: 'DRIZZLE',
  RAIN: 'RAIN',
  FOG: 'FOG'
});

/**
 * Calculates The Downs (Europe/London) local hour (float 0.0 - 24.0),
 * automatically respecting GMT (UTC+0) and BST (UTC+1).
 *
 * @returns {number}
 */
export function getDownsHour() {
  try {
    const now = new Date();
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hour12: false
    });
    const parts = formatter.formatToParts(now);
    let h = 0, m = 0, s = 0;
    for (const part of parts) {
      if (part.type === 'hour') h = parseInt(part.value, 10);
      if (part.type === 'minute') m = parseInt(part.value, 10);
      if (part.type === 'second') s = parseInt(part.value, 10);
    }
    h = h % 24;
    return h + m / 60 + s / 3600;
  } catch {
    const now = new Date();
    return now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
  }
}

export class EnvironmentSystem {
  /**
   * @param {EnvironmentOptions} [options]
   */
  constructor(options = {}) {
    /** @type {number|null} */
    this.timeOverride = options.timeOverride !== undefined ? options.timeOverride : null;
    /** @type {string} */
    this.currentWeather = options.weather || WeatherType.CLEAR;
    /** @type {number} */
    this.viewportWidth = options.viewportWidth || 1280;
    /** @type {number} */
    this.viewportHeight = options.viewportHeight || 720;
    /** @type {number} */
    this.animTime = 0;

    // Particle pools
    /** @type {RainParticle[]} */
    this.rainParticles = [];
    /** @type {DrizzleParticle[]} */
    this.drizzleParticles = [];
    /** @type {MistSpeck[]} */
    this.mistSpecks = [];
    /** @type {FogSheet[]} */
    this.fogSheets = [];
    /** @type {DustMote[]} */
    this.dustMotes = [];
    /** @type {Splash[]} */
    this.splashes = [];

    // Offscreen canvas cache for radial lighting compositing
    /** @type {OffscreenCanvas|HTMLCanvasElement|null} */
    this.offscreenCanvas = null;
    /** @type {CanvasRenderingContext2D|null} */
    this.offscreenCtx = null;

    this._initParticles();
  }

  // --- Time-of-Day Diurnal Engine ---

  /**
   * @param {number|null} hour
   * @returns {void}
   */
  setTimeOverride(hour) {
    if (typeof hour === 'number' && !isNaN(hour)) {
      this.timeOverride = ((hour % 24) + 24) % 24;
    } else {
      this.timeOverride = null;
    }
  }

  /**
   * @returns {void}
   */
  clearTimeOverride() {
    this.timeOverride = null;
  }

  /**
   * @returns {number}
   */
  getCurrentHour() {
    if (this.timeOverride !== null && this.timeOverride !== undefined) {
      return this.timeOverride;
    }
    return getDownsHour();
  }

  /**
   * @param {number|null} [hour]
   * @returns {string}
   */
  getTimeOfDay(hour = null) {
    const h = hour !== null && hour !== undefined
      ? ((hour % 24) + 24) % 24
      : this.getCurrentHour();

    if (h >= 5.0 && h < 7.0) {
      return TimeOfDay.DAWN;
    } else if (h >= 7.0 && h < 17.0) {
      return TimeOfDay.DAY;
    } else if (h >= 17.0 && h < 19.5) {
      return TimeOfDay.GOLDEN_HOUR;
    } else if (h >= 19.5 && h < 21.5) {
      return TimeOfDay.DUSK;
    } else {
      return TimeOfDay.NIGHT;
    }
  }

  /**
   * @param {number|null} [hour]
   * @returns {AmbientColor}
   */
  getAmbientColor(hour = null) {
    const tod = this.getTimeOfDay(hour);
    let r, g, b, a;
    switch (tod) {
      case TimeOfDay.DAWN:
        r = 180; g = 150; b = 190; a = 0.25;
        break;
      case TimeOfDay.DAY:
        r = 255; g = 250; b = 230; a = 0.04;
        break;
      case TimeOfDay.GOLDEN_HOUR:
        r = 180; g = 110; b = 35; a = 0.28;
        break;
      case TimeOfDay.DUSK:
        r = 30; g = 35; b = 60; a = 0.55;
        break;
      case TimeOfDay.NIGHT:
      default:
        r = 10; g = 16; b = 32; a = 0.82;
        break;
    }
    const string = `rgba(${r}, ${g}, ${b}, ${a})`;
    return {
      r,
      g,
      b,
      a,
      string,
      toString() {
        return string;
      }
    };
  }

  /**
   * @param {boolean} [asObject]
   * @returns {AmbientColor|AmbientTintString}
   */
  getAmbientTint(asObject = false) {
    const color = this.getAmbientColor();
    if (asObject) {
      return color;
    }
    const strObj = /** @type {AmbientTintString} */ (new String(color.string));
    strObj.r = color.r;
    strObj.g = color.g;
    strObj.b = color.b;
    strObj.a = color.a;
    strObj.string = color.string;
    return strObj;
  }

  // --- Directional Sun/Moon Ground Shadow Engine ---

  /**
   * Calculates directional ground shadow parameters (length multiplier, offsets, skew, and color).
   * Shadows dramatically lengthen during GOLDEN_HOUR and DAWN, stay short at midday DAY,
   * and take on soft cool tones at NIGHT.
   *
   * @param {number|null} [hour]
   * @returns {ShadowParameters}
   */
  getShadowParameters(hour = null) {
    const tod = this.getTimeOfDay(hour);
    const h = hour !== null && hour !== undefined
      ? ((hour % 24) + 24) % 24
      : this.getCurrentHour();

    let lengthFactor = 1.0;
    let offsetX = 8;
    let offsetY = 6;
    let color = 'rgba(22, 42, 16, 0.35)';
    let skewX = 0.15;

    switch (tod) {
      case TimeOfDay.GOLDEN_HOUR: {
        // Golden Hour (17:00 - 19:30): low warm sun in West, shadows dramatically lengthen toward East/North-East
        const progress = Math.min(1.0, Math.max(0, (h - 17.0) / 2.5));
        lengthFactor = 2.4 + progress * 0.8; // Lengthens between 2.4x and 3.2x!
        offsetX = 20 + progress * 10;
        offsetY = 10 + progress * 6;
        skewX = 0.55 + progress * 0.2;
        color = 'rgba(42, 26, 14, 0.45)'; // Rich warm golden hour sepia shadow
        break;
      }
      case TimeOfDay.DAWN: {
        // Dawn (05:00 - 07:00): low morning sun in East, lengthened shadows toward West
        lengthFactor = 2.0;
        offsetX = -18;
        offsetY = 9;
        skewX = -0.45;
        color = 'rgba(28, 22, 38, 0.38)';
        break;
      }
      case TimeOfDay.DUSK: {
        lengthFactor = 1.6;
        offsetX = 14;
        offsetY = 9;
        skewX = 0.35;
        color = 'rgba(18, 24, 40, 0.44)';
        break;
      }
      case TimeOfDay.NIGHT: {
        // Soft silver-blue moonlight shadow
        lengthFactor = 1.25;
        offsetX = -10;
        offsetY = 8;
        skewX = -0.25;
        color = 'rgba(10, 16, 32, 0.48)';
        break;
      }
      case TimeOfDay.DAY:
      default: {
        lengthFactor = 1.0;
        offsetX = 8;
        offsetY = 6;
        skewX = 0.15;
        color = 'rgba(22, 42, 16, 0.35)';
        break;
      }
    }

    return {
      timeOfDay: tod,
      lengthFactor,
      offsetX,
      offsetY,
      skewX,
      color
    };
  }

  // --- Weather State Management ---

  /**
   * @param {string} weather
   * @returns {void}
   */
  setWeather(weather) {
    if (typeof weather === 'string') {
      this.currentWeather = weather.toUpperCase();
    }
  }

  /**
   * @returns {string}
   */
  getWeather() {
    return this.currentWeather;
  }

  /**
   * @param {number} width
   * @param {number} height
   * @returns {void}
   */
  resize(width, height) {
    if (width > 0 && height > 0) {
      this.viewportWidth = width;
      this.viewportHeight = height;
    }
  }

  // --- Offscreen Canvas Helper ---

  /**
   * @param {number} width
   * @param {number} height
   * @returns {OffscreenCanvas|HTMLCanvasElement|null}
   */
  _getOffscreenCanvas(width, height) {
    if (typeof OffscreenCanvas !== 'undefined') {
      if (!this.offscreenCanvas || this.offscreenCanvas.width !== width || this.offscreenCanvas.height !== height) {
        this.offscreenCanvas = new OffscreenCanvas(width, height);
      }
      return this.offscreenCanvas;
    }
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      if (!this.offscreenCanvas) {
        this.offscreenCanvas = document.createElement('canvas');
      }
      if (this.offscreenCanvas.width !== width || this.offscreenCanvas.height !== height) {
        this.offscreenCanvas.width = width;
        this.offscreenCanvas.height = height;
      }
      return this.offscreenCanvas;
    }
    return null;
  }

  // --- Particle Initialization & Pools ---

  /**
   * @returns {void}
   */
  _initParticles() {
    const w = this.viewportWidth;
    const h = this.viewportHeight;

    // 1. Rain streaks (~220 particles, vy ~ 550-750, vx ~ -80 to -160)
    this.rainParticles = [];
    for (let i = 0; i < 220; i++) {
      this.rainParticles.push({
        x: Math.random() * (w + 200) - 50,
        y: Math.random() * (h + 100) - 50,
        vx: -80 - Math.random() * 80,
        vy: 550 + Math.random() * 200,
        len: 16 + Math.random() * 8,
        width: 1.2 + Math.random() * 0.6,
        alpha: 0.45 + Math.random() * 0.25
      });
    }

    // 2. Drizzle particles (~50 particles, drifting with wind slant)
    this.drizzleParticles = [];
    for (let i = 0; i < 50; i++) {
      this.drizzleParticles.push({
        x: Math.random() * (w + 100) - 30,
        y: Math.random() * (h + 60) - 30,
        vx: -30 - Math.random() * 35,
        vy: 260 + Math.random() * 110,
        len: 7 + Math.random() * 5,
        alpha: 0.35 + Math.random() * 0.2
      });
    }

    // 3. Transient mist specks (~25 specks)
    this.mistSpecks = [];
    for (let i = 0; i < 25; i++) {
      this.mistSpecks.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: -15 - Math.random() * 25,
        vy: 10 + Math.random() * 20,
        radius: 1.2 + Math.random() * 1.5,
        alpha: 0.12 + Math.random() * 0.18,
        phase: Math.random() * Math.PI * 2
      });
    }

    // 4. Fog clouds/sheets (7 translucent drifting sheets, alpha ~ 0.15 - 0.28)
    this.fogSheets = [];
    const fogRows = 7;
    for (let i = 0; i < fogRows; i++) {
      this.fogSheets.push({
        x: Math.random() * w,
        baseY: (i + 0.5) * (h / fogRows) + (Math.random() * 40 - 20),
        y: 0,
        radiusX: 200 + Math.random() * 160,
        radiusY: 75 + Math.random() * 55,
        vx: 20 + Math.random() * 25,
        amp: 18 + Math.random() * 16,
        freq: 0.4 + Math.random() * 0.4,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.15 + Math.random() * 0.13
      });
    }

    // 5. Golden hour dust motes (~25 glowing specks)
    this.dustMotes = [];
    for (let i = 0; i < 25; i++) {
      this.dustMotes.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: 6 + Math.random() * 12,
        vy: -6 - Math.random() * 10,
        radius: 1.0 + Math.random() * 1.5,
        alpha: 0.2 + Math.random() * 0.3,
        phase: Math.random() * Math.PI * 2
      });
    }
  }

  // --- Simulation Update Loop ---

  /**
   * @param {number} dt
   * @param {string|{ getWeather?: () => string, currentWeather?: string, type?: string }|null} [weatherState]
   * @returns {void}
   */
  update(dt, weatherState = null) {
    if (weatherState) {
      if (typeof weatherState === 'string') {
        this.currentWeather = weatherState.toUpperCase();
      } else if (typeof weatherState.getWeather === 'function') {
        this.currentWeather = weatherState.getWeather().toUpperCase();
      } else if (weatherState.currentWeather) {
        this.currentWeather = String(weatherState.currentWeather).toUpperCase();
      } else if (weatherState.type) {
        this.currentWeather = String(weatherState.type).toUpperCase();
      }
    }

    this.animTime += dt;
    const w = this.viewportWidth;
    const h = this.viewportHeight;

    // Update active weather particles
    if (this.currentWeather === WeatherType.RAIN) {
      this._updateRain(dt, w, h);
    } else if (this.currentWeather === WeatherType.DRIZZLE) {
      this._updateDrizzle(dt, w, h);
    } else if (this.currentWeather === WeatherType.FOG) {
      this._updateFog(dt, w, h);
    } else if (this.currentWeather === WeatherType.CLEAR) {
      if (this.getTimeOfDay() === TimeOfDay.GOLDEN_HOUR) {
        this._updateDustMotes(dt, w, h);
      }
    }

    // Update ground micro-splash ripple rings
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const s = this.splashes[i];
      s.life -= dt;
      s.radius += dt * 32;
      if (s.life <= 0) {
        this.splashes.splice(i, 1);
      }
    }
  }

  /**
   * @param {number} dt
   * @param {number} w
   * @param {number} h
   * @returns {void}
   */
  _updateRain(dt, w, h) {
    for (let i = 0; i < this.rainParticles.length; i++) {
      const p = this.rainParticles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // Wrap-around bounds and spawn ground splashes
      if (p.y > h || p.x < -60) {
        if (p.y >= h && Math.random() < 0.25 && this.splashes.length < 40) {
          this.splashes.push({
            x: Math.max(0, Math.min(w, p.x)),
            y: Math.min(h - 4, p.y - 2),
            radius: 1.5,
            maxRadius: 4.5 + Math.random() * 5.5,
            life: 0.18,
            maxLife: 0.18,
            alpha: 0.45
          });
        }
        p.y = -20 - Math.random() * 40;
        p.x = Math.random() * (w + 140) - 20;
        p.vx = -80 - Math.random() * 80;
        p.vy = 550 + Math.random() * 200;
      }
    }
  }

  /**
   * @param {number} dt
   * @param {number} w
   * @param {number} h
   * @returns {void}
   */
  _updateDrizzle(dt, w, h) {
    for (let i = 0; i < this.drizzleParticles.length; i++) {
      const p = this.drizzleParticles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.y > h || p.x < -40) {
        p.y = -15 - Math.random() * 25;
        p.x = Math.random() * (w + 80) - 10;
        p.vx = -30 - Math.random() * 35;
        p.vy = 260 + Math.random() * 110;
      }
    }

    for (let i = 0; i < this.mistSpecks.length; i++) {
      const m = this.mistSpecks[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt + Math.sin(this.animTime * 1.5 + m.phase) * 6 * dt;

      if (m.y > h + 10 || m.x < -20) {
        m.y = Math.random() * h;
        m.x = w + 10;
      }
    }
  }

  /**
   * @param {number} dt
   * @param {number} w
   * @param {number} _h
   * @returns {void}
   */
  _updateFog(dt, w, _h) {
    for (let i = 0; i < this.fogSheets.length; i++) {
      const s = this.fogSheets[i];
      s.x += s.vx * dt;
      s.y = s.baseY + Math.sin(this.animTime * s.freq + s.phase) * s.amp;

      if (s.x - s.radiusX > w) {
        s.x = -s.radiusX;
      }
    }
  }

  /**
   * @param {number} dt
   * @param {number} w
   * @param {number} h
   * @returns {void}
   */
  _updateDustMotes(dt, w, h) {
    for (let i = 0; i < this.dustMotes.length; i++) {
      const d = this.dustMotes[i];
      d.x += d.vx * dt + Math.sin(this.animTime + d.phase) * 8 * dt;
      d.y += d.vy * dt + Math.cos(this.animTime * 0.8 + d.phase) * 6 * dt;

      if (d.x > w + 20 || d.y < -20) {
        d.x = Math.random() * (w * 0.7);
        d.y = h + 10;
      }
    }
  }

  // --- Rendering Pass ---

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {CameraLike|null} camera
   * @param {FieldLike|LightSource[]|null} field
   * @param {number} [width]
   * @param {number} [height]
   * @param {RenderableEntity[]|RenderableEntity} [playerEntities]
   * @returns {void}
   */
  render(ctx, camera, field, width, height, playerEntities = []) {
    if (!ctx) return;
    const w = width || (ctx.canvas ? ctx.canvas.width : (camera ? (camera.viewportWidth || 0) : (this.viewportWidth || 0)));
    const h = height || (ctx.canvas ? ctx.canvas.height : (camera ? (camera.viewportHeight || 0) : (this.viewportHeight || 0)));
    this.resize(w, h);

    // Extract light sources from field
    /** @type {LightSource[]} */
    let lightSources = [];
    /** @type {FieldLike|null} */
    const fieldObj = (field && !Array.isArray(field)) ? field : null;
    if (Array.isArray(field)) {
      lightSources = field;
    } else if (fieldObj) {
      if (typeof fieldObj.getLightSources === 'function') {
        lightSources = fieldObj.getLightSources();
      } else if (Array.isArray(fieldObj.streetlamps)) {
        lightSources = fieldObj.streetlamps;
      }
    }

    // Extract player entities
    /** @type {RenderableEntity[]} */
    const players = [];
    if (camera && camera.target) {
      players.push(camera.target);
    }
    if (fieldObj && Array.isArray(fieldObj.dynamicEntities)) {
      for (const ent of fieldObj.dynamicEntities) {
        if (ent && (ent.isOwner || ent.isDog || ent.isLocal)) {
          players.push(ent);
        }
      }
    }
    if (Array.isArray(playerEntities)) {
      players.push(...playerEntities);
    } else if (playerEntities) {
      players.push(playerEntities);
    }

    // 1. Atmospheric lighting overlay & radial streetlamp cutouts
    this.renderLighting(ctx, camera, lightSources, w, h, players);

    // 2. Live weather particle overlays
    this.renderParticles(ctx, camera, w, h);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {CameraLike|null} camera
   * @param {LightSource[]} [lightSources]
   * @param {number} [width]
   * @param {number} [height]
   * @param {RenderableEntity[]|RenderableEntity} [playerEntities]
   * @returns {void}
   */
  renderLighting(ctx, camera, lightSources = [], width, height, playerEntities = []) {
    if (!ctx) return;
    const w = width || (ctx.canvas ? ctx.canvas.width : (camera ? (camera.viewportWidth || 0) : (this.viewportWidth || 0)));
    const h = height || (ctx.canvas ? ctx.canvas.height : (camera ? (camera.viewportHeight || 0) : (this.viewportHeight || 0)));
    this.resize(w, h);

    const tod = this.getTimeOfDay();

    // 1. Daytime: subtle warm sunlight wash
    if (tod === TimeOfDay.DAY) {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 250, 230, 0.04)';
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      return;
    }

    // 2. Golden Hour / Twilight: rich sepia-tinted amber gradient overlay
    if (tod === TimeOfDay.GOLDEN_HOUR) {
      ctx.save();
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(195, 115, 30, 0.32)');
      grad.addColorStop(0.5, 'rgba(195, 115, 30, 0.28)');
      grad.addColorStop(1, 'rgba(180, 100, 25, 0.24)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      return;
    }

    // 3. Dawn: soft cool lavender-rose ambient
    if (tod === TimeOfDay.DAWN) {
      ctx.save();
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(190, 160, 205, 0.26)');
      grad.addColorStop(1, 'rgba(215, 170, 185, 0.20)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      return;
    }

    // 4. Night & Dusk: deep ambient shadow with radial streetlamp illumination cutouts
    const isNight = tod === TimeOfDay.NIGHT;
    const ambientColor = isNight ? 'rgba(10, 16, 32, 0.82)' : 'rgba(30, 35, 60, 0.55)';

    const lights = Array.isArray(lightSources) ? lightSources : [];
    /** @type {RenderableEntity[]} */
    const players = [];
    if (camera && camera.target) players.push(camera.target);
    if (Array.isArray(playerEntities)) {
      players.push(...playerEntities);
    } else if (playerEntities) {
      players.push(playerEntities);
    }

    const offCanvas = this._getOffscreenCanvas(w, h);
    const offCtx = offCanvas && typeof offCanvas.getContext === 'function'
      ? /** @type {CanvasRenderingContext2D} */ (/** @type {unknown} */ (offCanvas.getContext('2d')))
      : null;

    if (offCtx) {
      offCtx.clearRect(0, 0, w, h);
      offCtx.fillStyle = ambientColor;
      offCtx.fillRect(0, 0, w, h);

      offCtx.save();
      offCtx.globalCompositeOperation = 'destination-out';

      // Soft radial cutouts for registered streetlamps & beacons
      for (const lamp of lights) {
        if (!lamp) continue;
        let sx = lamp.x;
        let sy = lamp.y;
        if (camera && typeof camera.worldToScreen === 'function') {
          const s = camera.worldToScreen(lamp.x, lamp.y);
          sx = s.x;
          sy = s.y;
        } else if (camera && camera.x !== undefined && camera.y !== undefined) {
          sx = lamp.x - camera.x;
          sy = lamp.y - camera.y;
        }

        const glowRadius = lamp.glowRadius || 120;
        if (sx < -glowRadius || sx > w + glowRadius || sy < -glowRadius || sy > h + glowRadius) {
          continue;
        }

        const intensity = typeof lamp.intensity === 'number' ? lamp.intensity : 0.9;
        const radial = offCtx.createRadialGradient(sx, sy, 0, sx, sy, glowRadius);
        radial.addColorStop(0, `rgba(255, 240, 180, ${intensity})`);
        radial.addColorStop(0.35, `rgba(255, 240, 180, ${intensity * 0.75})`);
        radial.addColorStop(0.7, `rgba(255, 240, 180, ${intensity * 0.35})`);
        radial.addColorStop(1, 'rgba(255, 240, 180, 0.0)');

        offCtx.fillStyle = radial;
        offCtx.beginPath();
        offCtx.arc(sx, sy, glowRadius, 0, Math.PI * 2);
        offCtx.fill();
      }

      // Soft halo cutout around player, dog, and ambient NPCs so actors remain visible in dark
      for (const p of players) {
        if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') continue;
        let px = p.x;
        let py = p.y;
        if (camera && typeof camera.worldToScreen === 'function') {
          const s = camera.worldToScreen(p.x, p.y);
          px = s.x;
          py = s.y;
        } else if (camera && camera.x !== undefined && camera.y !== undefined) {
          px = p.x - camera.x;
          py = p.y - camera.y;
        }

        const isNpc = Boolean(p.isJogger !== undefined || p.type === 'walker' || p.type === 'jogger' || (p.id && String(p.id).startsWith('npc')));
        const isPlayerOrDog = Boolean(p.isOwner || p.isDog || (camera && camera.target === p));
        const pRadius = p.cutoutRadius || (isNpc ? 60 : (isPlayerOrDog ? 75 : 60));
        if (px < -pRadius || px > w + pRadius || py < -pRadius || py > h + pRadius) {
          continue;
        }

        const pRadial = offCtx.createRadialGradient(px, py, 0, px, py, pRadius);
        pRadial.addColorStop(0, 'rgba(255, 240, 180, 0.65)');
        pRadial.addColorStop(0.5, 'rgba(255, 240, 180, 0.30)');
        pRadial.addColorStop(1, 'rgba(255, 240, 180, 0.0)');

        offCtx.fillStyle = pRadial;
        offCtx.beginPath();
        offCtx.arc(px, py, pRadius, 0, Math.PI * 2);
        offCtx.fill();
      }

      offCtx.restore();

      // Composite offscreen ambient mask onto scene
      ctx.drawImage(/** @type {CanvasImageSource} */ (offCanvas), 0, 0);

      // Render subtle warm incandescent glow core for active lamps in lighter blend mode
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const lamp of lights) {
        if (!lamp) continue;
        let sx = lamp.x;
        let sy = lamp.y;
        if (camera && typeof camera.worldToScreen === 'function') {
          const s = camera.worldToScreen(lamp.x, lamp.y);
          sx = s.x;
          sy = s.y;
        } else if (camera && camera.x !== undefined && camera.y !== undefined) {
          sx = lamp.x - camera.x;
          sy = lamp.y - camera.y;
        }

        const glowRadius = lamp.glowRadius || 120;
        if (sx < -glowRadius || sx > w + glowRadius || sy < -glowRadius || sy > h + glowRadius) {
          continue;
        }

        const warmGrad = ctx.createRadialGradient(sx, sy, 0, sx, sy, glowRadius);
        warmGrad.addColorStop(0, 'rgba(254, 240, 138, 0.28)');
        warmGrad.addColorStop(0.4, 'rgba(253, 224, 71, 0.12)');
        warmGrad.addColorStop(1, 'rgba(253, 224, 71, 0.0)');

        ctx.fillStyle = warmGrad;
        ctx.beginPath();
        ctx.arc(sx, sy, glowRadius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

    } else {
      // Fallback ambient rectangle
      ctx.save();
      ctx.fillStyle = ambientColor;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }

  // --- Weather Particles Rendering Pass ---

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {CameraLike|null} camera
   * @param {number} [width]
   * @param {number} [height]
   * @returns {void}
   */
  renderParticles(ctx, camera, width, height) {
    if (!ctx) return;
    const w = width || (ctx.canvas ? ctx.canvas.width : (camera ? (camera.viewportWidth || 0) : (this.viewportWidth || 0)));
    const h = height || (ctx.canvas ? ctx.canvas.height : (camera ? (camera.viewportHeight || 0) : (this.viewportHeight || 0)));
    this.resize(w, h);

    if (this.currentWeather === WeatherType.RAIN) {
      this._renderRain(ctx, w, h);
    } else if (this.currentWeather === WeatherType.DRIZZLE) {
      this._renderDrizzle(ctx, w, h);
    } else if (this.currentWeather === WeatherType.FOG) {
      this._renderFog(ctx, w, h);
    } else if (this.currentWeather === WeatherType.OVERCAST) {
      this._renderOvercast(ctx, w, h);
    } else if (this.currentWeather === WeatherType.CLEAR) {
      if (this.getTimeOfDay() === TimeOfDay.GOLDEN_HOUR) {
        this._renderDustMotes(ctx, w, h);
      }
    }
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} w
   * @param {number} h
   * @returns {void}
   */
  _renderRain(ctx, w, h) {
    ctx.save();

    // Rain streaks
    ctx.strokeStyle = 'rgba(205, 225, 255, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < this.rainParticles.length; i++) {
      const p = this.rainParticles[i];
      if (p.x < -30 || p.x > w + 30 || p.y < -30 || p.y > h + 30) continue;
      const norm = Math.hypot(p.vx, p.vy) || 1;
      const dx = (p.vx / norm) * p.len;
      const dy = (p.vy / norm) * p.len;
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - dx, p.y - dy);
    }
    ctx.stroke();

    // Ground micro-splash ripple rings
    ctx.lineWidth = 1.1;
    for (let i = 0; i < this.splashes.length; i++) {
      const s = this.splashes[i];
      // Guard against invalid/non-positive radii: ctx.ellipse throws an
      // IndexSizeError when passed a negative radius.
      if (!Number.isFinite(s.radius) || s.radius <= 0) continue;
      const progress = 1 - (s.life / s.maxLife);
      const alpha = Math.max(0, s.alpha * (1 - progress));
      ctx.strokeStyle = `rgba(215, 235, 255, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, s.radius, s.radius * 0.35, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} w
   * @param {number} h
   * @returns {void}
   */
  _renderDrizzle(ctx, w, h) {
    ctx.save();

    // Drizzle streaks
    ctx.strokeStyle = 'rgba(195, 215, 240, 0.42)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    for (let i = 0; i < this.drizzleParticles.length; i++) {
      const p = this.drizzleParticles[i];
      if (p.x < -20 || p.x > w + 20 || p.y < -20 || p.y > h + 20) continue;
      const norm = Math.hypot(p.vx, p.vy) || 1;
      const dx = (p.vx / norm) * p.len;
      const dy = (p.vy / norm) * p.len;
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - dx, p.y - dy);
    }
    ctx.stroke();

    // Transient mist specks
    ctx.fillStyle = 'rgba(220, 235, 250, 0.22)';
    for (let i = 0; i < this.mistSpecks.length; i++) {
      const m = this.mistSpecks[i];
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} w
   * @param {number} _h
   * @returns {void}
   */
  _renderFog(ctx, w, _h) {
    ctx.save();
    for (let i = 0; i < this.fogSheets.length; i++) {
      const s = this.fogSheets[i];
      if (s.x + s.radiusX < 0 || s.x - s.radiusX > w) continue;

      const grad = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.radiusX);
      grad.addColorStop(0, `rgba(235, 242, 250, ${s.alpha.toFixed(2)})`);
      grad.addColorStop(0.55, `rgba(225, 235, 245, ${(s.alpha * 0.6).toFixed(2)})`);
      grad.addColorStop(1, 'rgba(215, 225, 235, 0.0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, s.radiusX, s.radiusY, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} w
   * @param {number} h
   * @returns {void}
   */
  _renderOvercast(ctx, w, h) {
    ctx.save();
    ctx.fillStyle = 'rgba(60, 70, 80, 0.12)';
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} _w
   * @param {number} _h
   * @returns {void}
   */
  _renderDustMotes(ctx, _w, _h) {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 225, 140, 0.32)';
    for (let i = 0; i < this.dustMotes.length; i++) {
      const d = this.dustMotes[i];
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

export const environmentSystem = new EnvironmentSystem();
export default environmentSystem;
