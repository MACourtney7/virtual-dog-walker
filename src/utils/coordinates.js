/**
 * Pure world-to-screen coordinate helpers.
 *
 * Camera contract (matching the rendering / pointer code):
 *   { x, y, zoom }
 *
 * `(x, y)` is the world-space position mapped to the screen origin and `zoom`
 * is a uniform scale. Missing values fall back to the identity transform so
 * partially initialised cameras stay safe and deterministic.
 */

const DEFAULT_ZOOM = 1;
const DEFAULT_ORIGIN = 0;

/**
 * @param {any} camera
 * @returns {number}
 */
function zoomOf(camera) {
  return camera && Number.isFinite(camera.zoom) ? camera.zoom : DEFAULT_ZOOM;
}

/**
 * @param {any} camera
 * @returns {number}
 */
function originXOf(camera) {
  return camera && Number.isFinite(camera.x) ? camera.x : DEFAULT_ORIGIN;
}

/**
 * @param {any} camera
 * @returns {number}
 */
function originYOf(camera) {
  return camera && Number.isFinite(camera.y) ? camera.y : DEFAULT_ORIGIN;
}

/**
 * @param {any} value
 * @returns {number}
 */
function coordinateOf(value) {
  return Number.isFinite(value) ? value : 0;
}

/**
 * Convert a single world-space point to screen space.
 *
 * @param {{ x: number, y: number }} point
 * @param {{ x?: number, y?: number, zoom?: number }} camera
 * @returns {{ x: number, y: number }}
 */
export function worldToScreen(point, camera) {
  const zoom = zoomOf(camera);
  const worldX = coordinateOf(point && point.x);
  const worldY = coordinateOf(point && point.y);

  return {
    x: (worldX - originXOf(camera)) * zoom,
    y: (worldY - originYOf(camera)) * zoom,
  };
}

/**
 * Convert a world-space axis-aligned rectangle to screen space.
 *
 * @param {{ x: number, y: number, width: number, height: number }} rect
 * @param {{ x?: number, y?: number, zoom?: number }} camera
 * @returns {{ x: number, y: number, width: number, height: number }}
 */
export function worldRectToScreen(rect, camera) {
  const zoom = zoomOf(camera);
  const origin = worldToScreen({ x: rect && rect.x, y: rect && rect.y }, camera);

  return {
    x: origin.x,
    y: origin.y,
    width: coordinateOf(rect && rect.width) * zoom,
    height: coordinateOf(rect && rect.height) * zoom,
  };
}

/**
 * Convert a world-space circle to screen space.
 *
 * @param {{ x: number, y: number, radius?: number, r?: number }} circle
 * @param {{ x?: number, y?: number, zoom?: number }} camera
 * @returns {{ x: number, y: number, radius: number }}
 */
export function worldCircleToScreen(circle, camera) {
  const zoom = zoomOf(camera);
  const centre = worldToScreen({ x: circle && circle.x, y: circle && circle.y }, camera);
  const radius = Number.isFinite(circle && circle.radius)
    ? /** @type {number} */ (circle.radius)
    : Number.isFinite(circle && circle.r)
      ? /** @type {number} */ (circle.r)
      : 0;

  return {
    x: centre.x,
    y: centre.y,
    radius: radius * zoom,
  };
}

/**
 * Inclusive point-in-rectangle test in screen space.
 *
 * @param {{ x: number, y: number }} point
 * @param {{ x: number, y: number, width: number, height: number }} rect
 * @returns {boolean}
 */
export function pointInScreenRect(point, rect) {
  if (!point || !rect) {
    return false;
  }

  const left = Math.min(rect.x, rect.x + rect.width);
  const right = Math.max(rect.x, rect.x + rect.width);
  const top = Math.min(rect.y, rect.y + rect.height);
  const bottom = Math.max(rect.y, rect.y + rect.height);

  return point.x >= left && point.x <= right && point.y >= top && point.y <= bottom;
}

/**
 * Inclusive point-in-circle test in screen space.
 *
 * @param {{ x: number, y: number }} point
 * @param {{ x: number, y: number, radius?: number, r?: number }} circle
 * @returns {boolean}
 */
export function pointInScreenCircle(point, circle) {
  if (!point || !circle) {
    return false;
  }

  const radius = Number.isFinite(circle.radius)
    ? /** @type {number} */ (circle.radius)
    : Number.isFinite(circle.r)
      ? /** @type {number} */ (circle.r)
      : 0;
  const dx = point.x - circle.x;
  const dy = point.y - circle.y;

  return dx * dx + dy * dy <= radius * radius;
}
