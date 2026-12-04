import { pointInScreenRect, worldRectToScreen } from './utils/coordinates.js';

const FALLBACK_TRASH_BIN_WIDTH = 40;
const FALLBACK_TRASH_BIN_HEIGHT = 48;
const FALLBACK_TRASH_BIN_PROMPT_WIDTH = 32;
const FALLBACK_TRASH_BIN_PROMPT_HEIGHT = 24;
const TRASH_BIN_PROMPT_GAP = 4;

/**
 * @param {any} value
 * @param {number} fallback
 * @returns {number}
 */
function sizeOr(value, fallback) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * @param {any} value
 * @param {number} fallback
 * @returns {number}
 */
function coordinateOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * @param {any} hitbox
 * @param {any} screenPoint
 * @param {any} camera
 * @returns {boolean}
 */
function hitTestWorldRect(hitbox, screenPoint, camera) {
  return pointInScreenRect(screenPoint, worldRectToScreen(hitbox, camera));
}

/**
 * Build the world-space interaction hitboxes for a trash bin.
 *
 * Both `prompt` and `body` are axis-aligned rectangles. The body uses the
 * bin's own world-space `x` / `y` / `width` / `height`; the prompt floats
 * just above it. Callers may provide explicit `promptWidth` / `promptHeight`
 * values to override the defaults.
 *
 * @param {{ x: number, y: number, width?: number, height?: number, promptWidth?: number, promptHeight?: number }} bin
 * @returns {{ prompt: { x: number, y: number, width: number, height: number }, body: { x: number, y: number, width: number, height: number } }}
 */
export function getTrashBinHitboxes(bin) {
  const source = bin || {};

  const body = {
    x: coordinateOr(source.x, 0),
    y: coordinateOr(source.y, 0),
    width: sizeOr(source.width, FALLBACK_TRASH_BIN_WIDTH),
    height: sizeOr(source.height, FALLBACK_TRASH_BIN_HEIGHT),
  };

  const promptWidth = sizeOr(source.promptWidth, FALLBACK_TRASH_BIN_PROMPT_WIDTH);
  const promptHeight = sizeOr(source.promptHeight, FALLBACK_TRASH_BIN_PROMPT_HEIGHT);

  const prompt = {
    x: body.x + (body.width - promptWidth) / 2,
    y: body.y - promptHeight - TRASH_BIN_PROMPT_GAP,
    width: promptWidth,
    height: promptHeight,
  };

  return { prompt, body };
}

/**
 * Return true when a screen-space point intersects either the trash bin
 * prompt or the trash bin body hitbox.
 *
 * @param {{ x: number, y: number, width?: number, height?: number, promptWidth?: number, promptHeight?: number }} bin
 * @param {{ x: number, y: number }} screenPoint
 * @param {{ x?: number, y?: number, zoom?: number }} camera
 * @returns {boolean}
 */
export function hitTestTrashBin(bin, screenPoint, camera) {
  if (!screenPoint) {
    return false;
  }

  const hitboxes = getTrashBinHitboxes(bin);

  return (
    hitTestWorldRect(hitboxes.prompt, screenPoint, camera) ||
    hitTestWorldRect(hitboxes.body, screenPoint, camera)
  );
}
