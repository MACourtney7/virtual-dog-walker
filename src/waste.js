import { pointInScreenRect, worldRectToScreen } from './utils/coordinates.js';

const FALLBACK_POOP_BODY_SIZE = 16;
const FALLBACK_POOP_PROMPT_WIDTH = 28;
const FALLBACK_POOP_PROMPT_HEIGHT = 24;
const POOP_PROMPT_GAP = 4;

/**
 * @param {any} value
 * @param {any} fallback
 * @returns {any}
 */
function sizeOr(value, fallback) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * @param {any} value
 * @param {any} fallback
 * @returns {any}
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
 * Build the world-space interaction hitboxes for a poop.
 *
 * Both `prompt` and `body` are axis-aligned rectangles. The body is centred
 * on the poop position; the prompt floats just above it. Callers may provide
 * explicit `promptWidth` / `promptHeight` values to override the defaults.
 *
 * @param {{ x: number, y: number, radius?: number, width?: number, height?: number, promptWidth?: number, promptHeight?: number }} poop
 * @returns {{ prompt: { x: number, y: number, width: number, height: number }, body: { x: number, y: number, width: number, height: number } }}
 */
export function getPoopHitboxes(poop) {
  const source = poop || {};
  const centreX = coordinateOr(source.x, 0);
  const centreY = coordinateOr(source.y, 0);

  const radius = sizeOr(source.radius, null);
  const bodyWidth = sizeOr(
    source.width,
    radius !== null ? radius * 2 : FALLBACK_POOP_BODY_SIZE,
  );
  const bodyHeight = sizeOr(
    source.height,
    radius !== null ? radius * 2 : FALLBACK_POOP_BODY_SIZE,
  );

  const body = {
    x: centreX - bodyWidth / 2,
    y: centreY - bodyHeight / 2,
    width: bodyWidth,
    height: bodyHeight,
  };

  const promptWidth = sizeOr(source.promptWidth, FALLBACK_POOP_PROMPT_WIDTH);
  const promptHeight = sizeOr(source.promptHeight, FALLBACK_POOP_PROMPT_HEIGHT);

  const prompt = {
    x: body.x + (body.width - promptWidth) / 2,
    y: body.y - promptHeight - POOP_PROMPT_GAP,
    width: promptWidth,
    height: promptHeight,
  };

  return { prompt, body };
}

/**
 * Return true when a screen-space point intersects either the poop prompt or
 * the poop body hitbox.
 *
 * @param {{ x: number, y: number, radius?: number, width?: number, height?: number, promptWidth?: number, promptHeight?: number }} poop
 * @param {{ x: number, y: number }} screenPoint
 * @param {{ x?: number, y?: number, zoom?: number }} camera
 * @returns {boolean}
 */
export function hitTestPoop(poop, screenPoint, camera) {
  if (!screenPoint) {
    return false;
  }

  const hitboxes = getPoopHitboxes(poop);

  return (
    hitTestWorldRect(hitboxes.prompt, screenPoint, camera) ||
    hitTestWorldRect(hitboxes.body, screenPoint, camera)
  );
}
