// Pointer priority resolver for in-world canvas gestures (vdw-core4-03).
//
// This module is intentionally pure and dependency-free so it can be imported
// directly by unit tests: the caller captures every candidate at pointer-down
// time and `resolvePointerAction()` returns exactly one action.
//
// Priority (highest first):
//   1. PICKUP_POOP
//   2. DEPOSIT_TRASH   (only when hasPoopBag === true)
//   3. OWNER_INTERACT
//   4. PET_DOG
//   5. MOVE            (fallback)

/**
 * Canonical pointer action identifiers.
 * @readonly
 * @enum {string}
 */
export const PointerAction = Object.freeze({
  PICKUP_POOP: 'PICKUP_POOP',
  DEPOSIT_TRASH: 'DEPOSIT_TRASH',
  OWNER_INTERACT: 'OWNER_INTERACT',
  PET_DOG: 'PET_DOG',
  MOVE: 'MOVE'
});

/**
 * Resolver priority ladder, highest priority first.
 * @readonly
 * @type {readonly string[]}
 */
export const POINTER_ACTION_PRIORITY = Object.freeze([
  PointerAction.PICKUP_POOP,
  PointerAction.DEPOSIT_TRASH,
  PointerAction.OWNER_INTERACT,
  PointerAction.PET_DOG,
  PointerAction.MOVE
]);

// --- Interaction contract constants --------------------------------------
// World-space range gates measured from the owner position (these mirror the
// frame-level interaction prompts).
export const POOP_PICKUP_RADIUS = 38;
export const TRASH_DEPOSIT_RADIUS = 42;
// Screen-space dog petting hit distance (px).
export const PET_DISTANCE = 48;
// Screen-space body hit radii for actionable world objects (px).
export const POOP_HIT_RADIUS_PX = 40;
export const TRASH_HIT_RADIUS_PX = 44;

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Shared hit-test: return the closest item whose projected screen position is
 * within `hitRadiusPx` of the pointer AND whose world position is inside the
 * `rangeWorld` gate around the owner.
 *
 * The projected screen position is the SAME coordinate strategy used to draw
 * the interaction prompts, so the first click and the visible prompt agree.
 *
 * @param {{
 *   pointerX: number,
 *   pointerY: number,
 *   items: any,
 *   ownerX: number,
 *   ownerY: number,
 *   project?: (x: number, y: number) => ({ x: number, y: number } | null),
 *   rangeWorld: number,
 *   hitRadiusPx: number
 * }} input
 * @returns {any | null}
 */
function hitTestClosest({ pointerX, pointerY, items, ownerX, ownerY, project, rangeWorld, hitRadiusPx }) {
  if (!Array.isArray(items)) return null;
  if (!isFiniteNumber(pointerX) || !isFiniteNumber(pointerY)) return null;
  if (!isFiniteNumber(ownerX) || !isFiniteNumber(ownerY)) return null;

  let best = null;
  let bestScreenDistance = Infinity;

  for (const item of items) {
    if (!item || !isFiniteNumber(item.x) || !isFiniteNumber(item.y)) continue;

    // Range gate shared with the frame-level interaction prompts.
    const ownerDistance = Math.hypot(item.x - ownerX, item.y - ownerY);
    if (!(ownerDistance < rangeWorld)) continue;

    const screen = typeof project === 'function' ? project(item.x, item.y) : { x: item.x, y: item.y };
    if (!screen || !isFiniteNumber(screen.x) || !isFiniteNumber(screen.y)) continue;

    const screenDistance = Math.hypot(pointerX - screen.x, pointerY - screen.y);
    if (!(screenDistance <= hitRadiusPx)) continue;

    if (screenDistance < bestScreenDistance) {
      best = item;
      bestScreenDistance = screenDistance;
    }
  }

  return best;
}

/**
 * Hit-test a poop pile for pickup: the pile must be inside the pickup range of
 * the owner and the pointer must land on its projected body hitbox.
 *
 * @param {{
 *   pointerX?: number,
 *   pointerY?: number,
 *   poopPiles?: any,
 *   ownerX?: number,
 *   ownerY?: number,
 *   project?: (x: number, y: number) => ({ x: number, y: number } | null),
 *   pickupRadius?: number,
 *   hitRadiusPx?: number
 * }} [input]
 * @returns {any | null}
 */
export function hitTestPoop({
  pointerX,
  pointerY,
  poopPiles,
  ownerX,
  ownerY,
  project,
  pickupRadius = POOP_PICKUP_RADIUS,
  hitRadiusPx = POOP_HIT_RADIUS_PX
} = {}) {
  return hitTestClosest({
    pointerX: /** @type {number} */ (pointerX),
    pointerY: /** @type {number} */ (pointerY),
    items: poopPiles,
    ownerX: /** @type {number} */ (ownerX),
    ownerY: /** @type {number} */ (ownerY),
    project,
    rangeWorld: pickupRadius,
    hitRadiusPx
  });
}

/**
 * Hit-test a trash bin for deposit: the bin must be inside the deposit range
 * of the owner and the pointer must land on its projected body hitbox.
 *
 * @param {{
 *   pointerX?: number,
 *   pointerY?: number,
 *   bins?: any,
 *   ownerX?: number,
 *   ownerY?: number,
 *   project?: (x: number, y: number) => ({ x: number, y: number } | null),
 *   depositRadius?: number,
 *   hitRadiusPx?: number
 * }} [input]
 * @returns {any | null}
 */
export function hitTestTrashBin({
  pointerX,
  pointerY,
  bins,
  ownerX,
  ownerY,
  project,
  depositRadius = TRASH_DEPOSIT_RADIUS,
  hitRadiusPx = TRASH_HIT_RADIUS_PX
} = {}) {
  return hitTestClosest({
    pointerX: /** @type {number} */ (pointerX),
    pointerY: /** @type {number} */ (pointerY),
    items: bins,
    ownerX: /** @type {number} */ (ownerX),
    ownerY: /** @type {number} */ (ownerY),
    project,
    rangeWorld: depositRadius,
    hitRadiusPx
  });
}

/**
 * Resolve the single highest-priority pointer action for a captured press.
 *
 * Exactly one action is returned per press:
 *   PICKUP_POOP > DEPOSIT_TRASH (hasPoopBag only) > OWNER_INTERACT > PET_DOG > MOVE
 *
 * `candidate` is the selected payload (the clicked pile/bin/owner/dog, or the
 * movement fallback payload for MOVE).
 *
 * @param {{
 *   poopCandidate?: any,
 *   trashCandidate?: any,
 *   hasPoopBag?: boolean,
 *   ownerCandidate?: any,
 *   dogCandidate?: any,
 *   fallback?: any
 * }} [input]
 * @returns {{ action: string, candidate: any }}
 */
export function resolvePointerAction({
  poopCandidate = null,
  trashCandidate = null,
  hasPoopBag = false,
  ownerCandidate = null,
  dogCandidate = null,
  fallback = null
} = {}) {
  if (poopCandidate) {
    return { action: PointerAction.PICKUP_POOP, candidate: poopCandidate };
  }
  if (trashCandidate && hasPoopBag === true) {
    return { action: PointerAction.DEPOSIT_TRASH, candidate: trashCandidate };
  }
  if (ownerCandidate) {
    return { action: PointerAction.OWNER_INTERACT, candidate: ownerCandidate };
  }
  if (dogCandidate) {
    return { action: PointerAction.PET_DOG, candidate: dogCandidate };
  }
  return { action: PointerAction.MOVE, candidate: fallback };
}
