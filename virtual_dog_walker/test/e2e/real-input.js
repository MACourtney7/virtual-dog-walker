// @ts-check
/**
 * Real-input Playwright helpers for the virtual_dog_walker E2E suite.
 *
 * This module is test-only. It provides:
 *  - Camera-aware world -> canvas coordinate conversion.
 *  - Real pointer input via Playwright mouse APIs (no synthetic dispatchEvent).
 *  - Real keyboard input wrappers.
 *  - Bounded polling / wait helpers with actionable timeout errors.
 *
 * It intentionally contains no scenario-specific assertions and makes no
 * production changes.
 */

/** @typedef {{ x: number, y: number }} Point */
/** @typedef {{ x: number, y: number, zoom: number }} CameraState */
/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('@playwright/test').Locator} Locator */

/**
 * Default selector for the game canvas. Override via options if the app uses
 * a different element.
 * @type {string}
 */
export const DEFAULT_CANVAS_SELECTOR = 'canvas';

/**
 * Default polling interval (ms) for bounded waits.
 * @type {number}
 */
export const DEFAULT_POLL_INTERVAL = 50;

/**
 * Default timeout (ms) for bounded waits.
 * @type {number}
 */
export const DEFAULT_TIMEOUT = 5000;

/**
 * Read the current camera state from the page.
 *
 * The helper looks for a debug/test hook on `window` in the following order:
 *   1. `window.__gameDebug.getCamera()` returning `{ x, y, zoom }`.
 *   2. `window.__gameDebug.camera` object with `{ x, y, zoom }`.
 *   3. `window.__camera` object with `{ x, y, zoom }`.
 *
 * If none are present, an actionable error is thrown.
 *
 * @param {Page} page
 * @returns {Promise<CameraState>}
 */
export async function getCameraState(page) {
  const camera = await page.evaluate(() => {
    // @ts-expect-error - debug hooks are injected at runtime
    const dbg = window.__gameDebug;
    if (dbg && typeof dbg.getCamera === 'function') {
      return dbg.getCamera();
    }
    if (dbg && dbg.camera) {
      return dbg.camera;
    }
    // @ts-expect-error - debug hooks are injected at runtime
    if (window.__camera) {
      // @ts-expect-error - debug hooks are injected at runtime
      return window.__camera;
    }
    return null;
  });

  if (!camera || typeof camera.x !== 'number' || typeof camera.y !== 'number') {
    throw new Error(
      'real-input: unable to read camera state. Expected window.__gameDebug.getCamera(), ' +
        'window.__gameDebug.camera, or window.__camera to expose { x, y, zoom }.',
    );
  }

  return {
    x: camera.x,
    y: camera.y,
    zoom: typeof camera.zoom === 'number' ? camera.zoom : 1,
  };
}

/**
 * Read the canvas bounding rect and backing-store size.
 *
 * @param {Page} page
 * @param {string} [selector]
 * @returns {Promise<{
 *   rect: { x: number, y: number, width: number, height: number },
 *   backingWidth: number,
 *   backingHeight: number,
 *   cssWidth: number,
 *   cssHeight: number,
 * }>}
 */
export async function getCanvasGeometry(page, selector = DEFAULT_CANVAS_SELECTOR) {
  const locator = page.locator(selector).first();
  const count = await locator.count();
  if (count === 0) {
    throw new Error(
      `real-input: canvas not found for selector "${selector}". ` +
        'Ensure the game canvas is mounted before interacting.',
    );
  }

  const box = await locator.boundingBox();
  if (!box) {
    throw new Error(
      `real-input: canvas "${selector}" has no bounding box (is it visible?).`,
    );
  }

  const backing = await locator.evaluate((el) => {
    const canvas = /** @type {HTMLCanvasElement} */ (el);
    return {
      backingWidth: canvas.width,
      backingHeight: canvas.height,
      cssWidth: canvas.clientWidth,
      cssHeight: canvas.clientHeight,
    };
  });

  return {
    rect: { x: box.x, y: box.y, width: box.width, height: box.height },
    backingWidth: backing.backingWidth,
    backingHeight: backing.backingHeight,
    cssWidth: backing.cssWidth,
    cssHeight: backing.cssHeight,
  };
}

/**
 * Convert a world point to a viewport (page) coordinate.
 *
 * Transform convention (matches a standard centered camera):
 *   screen = (world - camera) * zoom + viewportCenter
 *
 * where `viewportCenter` is the center of the canvas in CSS pixels. This is
 * the convention used by the renderer; if the renderer changes, update this
 * function (and only this function) to keep the helper in sync.
 *
 * @param {Point} worldPoint
 * @param {CameraState} camera
 * @param {{ x: number, y: number, width: number, height: number }} rect
 * @returns {Point} viewport (page) coordinates
 */
export function worldToViewport(worldPoint, camera, rect) {
  const zoom = camera.zoom || 1;
  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;
  return {
    x: (worldPoint.x - camera.x) * zoom + centerX,
    y: (worldPoint.y - camera.y) * zoom + centerY,
  };
}

/**
 * Convert a world point to canvas-local coordinates (CSS pixels relative to
 * the canvas top-left).
 *
 * @param {Point} worldPoint
 * @param {CameraState} camera
 * @param {{ x: number, y: number, width: number, height: number }} rect
 * @returns {Point}
 */
export function worldToCanvas(worldPoint, camera, rect) {
  const viewport = worldToViewport(worldPoint, camera, rect);
  return {
    x: viewport.x - rect.x,
    y: viewport.y - rect.y,
  };
}

/**
 * Assert that a viewport point lies within the canvas bounds. Throws an
 * actionable error otherwise.
 *
 * @param {Point} viewportPoint
 * @param {{ x: number, y: number, width: number, height: number }} rect
 * @param {string} [context]
 */
export function assertPointInCanvas(viewportPoint, rect, context = 'point') {
  const { x, y } = viewportPoint;
  const withinX = x >= rect.x && x <= rect.x + rect.width;
  const withinY = y >= rect.y && y <= rect.y + rect.height;
  if (!withinX || !withinY) {
    throw new Error(
      `real-input: ${context} (${x.toFixed(2)}, ${y.toFixed(2)}) is outside the canvas ` +
        `bounds [x: ${rect.x}..${rect.x + rect.width}, y: ${rect.y}..${rect.y + rect.height}]. ` +
        'The world point is off-screen; adjust the camera or choose a visible target.',
    );
  }
}

/**
 * Compute the viewport coordinate for a world point, validating it is on-screen.
 *
 * @param {Page} page
 * @param {Point} worldPoint
 * @param {{ selector?: string }} [options]
 * @returns {Promise<Point>}
 */
export async function worldToScreen(page, worldPoint, options = {}) {
  const selector = options.selector ?? DEFAULT_CANVAS_SELECTOR;
  const [camera, geometry] = await Promise.all([
    getCameraState(page),
    getCanvasGeometry(page, selector),
  ]);
  const viewport = worldToViewport(worldPoint, camera, geometry.rect);
  assertPointInCanvas(viewport, geometry.rect, `world point (${worldPoint.x}, ${worldPoint.y})`);
  return viewport;
}

/**
 * Perform a real mouse click at a world point.
 *
 * Uses Playwright's real mouse APIs (`page.mouse.move/down/up`). The computed
 * point is validated to be inside the canvas before any interaction.
 *
 * @param {Page} page
 * @param {Point} worldPoint
 * @param {{
 *   selector?: string,
 *   button?: 'left' | 'right' | 'middle',
 *   clickCount?: number,
 *   delay?: number,
 * }} [options]
 * @returns {Promise<Point>} the viewport point that was clicked
 */
export async function clickWorld(page, worldPoint, options = {}) {
  const {
    selector = DEFAULT_CANVAS_SELECTOR,
    button = 'left',
    clickCount = 1,
    delay = 0,
  } = options;

  const viewport = await worldToScreen(page, worldPoint, { selector });

  await page.mouse.move(viewport.x, viewport.y);
  await page.mouse.down({ button });
  if (delay > 0) {
    await page.waitForTimeout(delay);
  }
  await page.mouse.up({ button });

  // Support multi-click without synthetic events.
  for (let i = 1; i < clickCount; i += 1) {
    await page.mouse.down({ button });
    await page.mouse.up({ button });
  }

  return viewport;
}

/**
 * Move the real mouse to a world point without clicking.
 *
 * @param {Page} page
 * @param {Point} worldPoint
 * @param {{ selector?: string }} [options]
 * @returns {Promise<Point>}
 */
export async function moveToWorld(page, worldPoint, options = {}) {
  const selector = options.selector ?? DEFAULT_CANVAS_SELECTOR;
  const viewport = await worldToScreen(page, worldPoint, { selector });
  await page.mouse.move(viewport.x, viewport.y);
  return viewport;
}

/**
 * Press a key using Playwright's real keyboard API.
 *
 * Supports combos like `Shift+KeyS` and single keys like `KeyQ`.
 *
 * @param {Page} page
 * @param {string} key
 * @returns {Promise<void>}
 */
export async function pressKey(page, key) {
  await page.keyboard.press(key);
}

/**
 * Hold a key down using Playwright's real keyboard API.
 *
 * @param {Page} page
 * @param {string} key
 * @returns {Promise<void>}
 */
export async function keyDown(page, key) {
  await page.keyboard.down(key);
}

/**
 * Release a key using Playwright's real keyboard API.
 *
 * @param {Page} page
 * @param {string} key
 * @returns {Promise<void>}
 */
export async function keyUp(page, key) {
  await page.keyboard.up(key);
}

/**
 * Hold a key for a bounded duration, then release it.
 *
 * @param {Page} page
 * @param {string} key
 * @param {number} durationMs
 * @returns {Promise<void>}
 */
export async function holdKey(page, key, durationMs) {
  await page.keyboard.down(key);
  try {
    await page.waitForTimeout(durationMs);
  } finally {
    await page.keyboard.up(key);
  }
}

/**
 * Read debug/test state from the page.
 *
 * Looks for `window.__gameDebug.getState()` first, then `window.__gameState`.
 *
 * @param {Page} page
 * @returns {Promise<unknown>}
 */
export async function readState(page) {
  return page.evaluate(() => {
    // @ts-expect-error - debug hooks are injected at runtime
    const dbg = window.__gameDebug;
    if (dbg && typeof dbg.getState === 'function') {
      return dbg.getState();
    }
    // @ts-expect-error - debug hooks are injected at runtime
    if (window.__gameState) {
      // @ts-expect-error - debug hooks are injected at runtime
      return window.__gameState;
    }
    return null;
  });
}

/**
 * Wait for a predicate over the debug state to become truthy, with bounded
 * timeout and polling. Uses `page.waitForFunction` for bounded polling.
 *
 * @template T
 * @param {Page} page
 * @param {(state: T) => boolean} predicate - must be serializable to run in-page
 * @param {{
 *   timeout?: number,
 *   polling?: number,
 *   description?: string,
 * }} [options]
 * @returns {Promise<T>} the state that satisfied the predicate
 */
export async function waitForState(page, predicate, options = {}) {
  const {
    timeout = DEFAULT_TIMEOUT,
    polling = DEFAULT_POLL_INTERVAL,
    description = 'state predicate',
  } = options;

  const predicateSource = predicate.toString();

  try {
    await page.waitForFunction(
      ({ source }) => {
        // eslint-disable-next-line no-new-func
        const fn = new Function(`return (${source});`)();
        // @ts-expect-error - debug hooks are injected at runtime
        const dbg = window.__gameDebug;
        const state =
          dbg && typeof dbg.getState === 'function'
            ? dbg.getState()
            : // @ts-expect-error - debug hooks are injected at runtime
              window.__gameState;
        try {
          return Boolean(fn(state));
        } catch {
          return false;
        }
      },
      { source: predicateSource },
      { timeout, polling },
    );
  } catch (err) {
    let observed;
    try {
      observed = await readState(page);
    } catch {
      observed = '<unavailable>';
    }
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(
      `real-input: timed out after ${timeout}ms waiting for ${description}. ` +
        `Observed state: ${safeStringify(observed)}. Underlying: ${message}`,
    );
  }

  return /** @type {T} */ (await readState(page));
}

/**
 * Wait for a predicate over the debug state to become falsy (i.e. wait until
 * it is no longer true), with bounded timeout and polling.
 *
 * @template T
 * @param {Page} page
 * @param {(state: T) => boolean} predicate
 * @param {{ timeout?: number, polling?: number, description?: string }} [options]
 * @returns {Promise<T>}
 */
export async function waitForStateToClear(page, predicate, options = {}) {
  const description = options.description ?? 'state predicate to clear';
  return waitForState(page, (state) => !predicate(state), {
    ...options,
    description,
  });
}

/**
 * Safely stringify a value for error messages.
 *
 * @param {unknown} value
 * @returns {string}
 */
function safeStringify(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
