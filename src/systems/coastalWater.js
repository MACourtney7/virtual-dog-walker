// @ts-check
// Coastal shallow-water interaction helper.
// Pure, testable, and guaranteed not to throw from the game loop.

/**
 * @typedef {Object} ShallowEntity
 * @property {number} [x]
 * @property {number} [y]
 * @property {number} [zoomiesLevel]
 */

/**
 * @typedef {Object} WaterSplashParticleSystem
 * @property {(x: number, y: number) => number} [emitWaterSplash]
 * @property {(particle: WaterSplashParticle) => unknown} [emit]
 */

/**
 * @typedef {Object} WaterSplashParticle
 * @property {number} x
 * @property {number} y
 * @property {string} color
 * @property {number} size
 * @property {number} life
 */

/**
 * @typedef {Object} CoastalShallowWaterOptions
 * @property {ShallowEntity} [owner]
 * @property {ShallowEntity} [dog]
 * @property {WaterSplashParticleSystem} [particleSystem]
 * @property {number} [dt]
 * @property {number} [randomValue]
 */

/**
 * @typedef {Object} CoastalShallowWaterResult
 * @property {boolean} emitted
 * @property {boolean} usedFallback
 * @property {boolean} zoomiesIncremented
 */

const SHALLOW_WATER_Y = 1820;
const SPLASH_PROBABILITY = 0.25;
const ZOOMIES_RATE = 12;
const ZOOMIES_MAX = 100;

/**
 * @param {ShallowEntity | null | undefined} entity
 * @returns {boolean}
 */
function isShallow(entity) {
  if (!entity) return false;
  return Number.isFinite(entity.y) && /** @type {number} */ (entity.y) > SHALLOW_WATER_Y;
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Apply coastal shallow-water splash + zoomies effects.
 *
 * Supports both an options object and positional arguments:
 *   applyCoastalShallowWaterInteraction({ owner, dog, particleSystem, dt, randomValue })
 *   applyCoastalShallowWaterInteraction(owner, dog, particleSystem, dt, randomValue)
 *
 * @param {CoastalShallowWaterOptions | ShallowEntity} [optionsOrOwner]
 * @param {ShallowEntity} [dogArg]
 * @param {WaterSplashParticleSystem} [particleSystemArg]
 * @param {number} [dtArg]
 * @param {number} [randomValueArg]
 * @returns {CoastalShallowWaterResult}
 */
export function applyCoastalShallowWaterInteraction(
  optionsOrOwner,
  dogArg,
  particleSystemArg,
  dtArg,
  randomValueArg,
) {
  /** @type {CoastalShallowWaterResult} */
  const result = {
    emitted: false,
    usedFallback: false,
    zoomiesIncremented: false,
  };

  // Top-level guard: throwing getters/proxies must never escape the helper.
  try {
    // Resolve arguments: options object vs positional.
    /** @type {WaterSplashParticleSystem | undefined} */
    let particleSystem;
    /** @type {ShallowEntity | undefined} */
    let owner;
    /** @type {ShallowEntity | undefined} */
    let dog;
    /** @type {number | undefined} */
    let dt;
    /** @type {number | undefined} */
    let randomValue;

    if (isPlainObject(optionsOrOwner) && (
      'owner' in optionsOrOwner ||
      'dog' in optionsOrOwner ||
      'particleSystem' in optionsOrOwner ||
      'dt' in optionsOrOwner ||
      'randomValue' in optionsOrOwner
    )) {
      const opts = /** @type {CoastalShallowWaterOptions} */ (optionsOrOwner);
      particleSystem = opts.particleSystem;
      owner = opts.owner;
      dog = opts.dog;
      dt = opts.dt;
      randomValue = opts.randomValue;
    } else {
      owner = /** @type {ShallowEntity | undefined} */ (optionsOrOwner);
      dog = dogArg;
      particleSystem = particleSystemArg;
      dt = dtArg;
      randomValue = randomValueArg;
    }

    if (randomValue === undefined) {
      randomValue = Math.random();
    }

    const ownerShallow = isShallow(owner);
    const dogShallow = isShallow(dog);

    if (!ownerShallow && !dogShallow) {
      return result;
    }

    // Choose splash coordinates: prefer dog when shallow.
    /** @type {number} */
    let px;
    /** @type {number} */
    let py;
    if (dogShallow && dog) {
      px = /** @type {number} */ (dog.x);
      py = /** @type {number} */ (dog.y);
    } else if (owner) {
      px = /** @type {number} */ (owner.x);
      py = /** @type {number} */ (owner.y);
    } else {
      return result;
    }

    // Attempt splash emission (never propagate errors).
    if (Number.isFinite(randomValue) && randomValue < SPLASH_PROBABILITY) {
      try {
        if (particleSystem && typeof particleSystem.emitWaterSplash === 'function') {
          const emittedCount = particleSystem.emitWaterSplash(px, py);
          if (typeof emittedCount === 'number' && emittedCount > 0) {
            result.emitted = true;
          }
        } else if (particleSystem && typeof particleSystem.emit === 'function') {
          const particle = particleSystem.emit({
            x: px,
            y: py,
            color: 'rgba(240, 253, 250, 0.7)',
            size: 3,
            life: 0.4,
          });
          if (particle) {
            result.emitted = true;
            result.usedFallback = true;
          }
        }
      } catch (_err) {
        void _err;
        // Swallow particle errors; gameplay must continue.
      }
    }

    // Independently update zoomies when dog is shallow.
    if (dogShallow && dog && typeof dog.zoomiesLevel === 'number' && Number.isFinite(dog.zoomiesLevel)) {
      const safeDt = Number.isFinite(dt) ? Math.max(0, /** @type {number} */ (dt)) : 0;
      dog.zoomiesLevel = Math.min(ZOOMIES_MAX, dog.zoomiesLevel + ZOOMIES_RATE * safeDt);
      result.zoomiesIncremented = true;
    }
  } catch (_err) {
    void _err;
    // Swallow any unexpected error (throwing getters, proxies, etc.).
  }

  return result;
}

export default applyCoastalShallowWaterInteraction;
