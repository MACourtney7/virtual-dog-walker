// DogStateStore: persistent hunger/needs state for the companion dog.
// ES module with a globalThis fallback for non-module consumers.
//
// Thin command/event/hydration wrapper over the Wasm `CareSimBuffer`
// (crates/dog_walker_core/src/care_sim.rs). Timer advancement and
// accept/reject logic are delegated to `step_care_buffer(dtMs)` when the
// Wasm core is available; otherwise an exact JS port of `care_sim.rs` runs.
// @ts-check

import { getWasmSim, getBufferView } from '../engine/wasm_sim_bridge.js';
import { WASM_CONSTANTS } from '../engine/wasm_constants.js';

/**
 * @typedef {import('../types/wasm_contracts').GeneratedWasmConstants} GeneratedWasmConstants
 */

/**
 * Persisted hunger need record.
 * @typedef {object} HungerNeedState
 * @property {number} lastFedAt Epoch ms of the last feed (or initial creation).
 * @property {number} lastCompletedAt Epoch ms mirror of `lastFedAt`.
 * @property {number} durationMs Hunger timer duration in ms.
 * @property {boolean} [isHungry] Derived hunger flag (never persisted).
 */

/**
 * Persisted grooming need record.
 * @typedef {object} GroomingNeedState
 * @property {number | null} lastGroomedAt Epoch ms of the last groom, or null.
 * @property {number} durationMs Grooming timer duration in ms.
 * @property {boolean} [needsGrooming] Derived grooming flag (never persisted).
 */

/**
 * Persisted tiredness need record.
 * @typedef {object} TirednessNeedState
 * @property {number | null} lastRestedAt Epoch ms of the last rest, or null.
 * @property {number} durationMs Tiredness timer duration in ms.
 * @property {boolean} [isTired] Derived tiredness flag (never persisted).
 */

/**
 * Persisted needs container.
 * @typedef {object} DogNeedsState
 * @property {HungerNeedState} hunger
 * @property {GroomingNeedState} grooming
 * @property {TirednessNeedState} tiredness
 */

/**
 * Persisted dog state shape (version 1).
 * @typedef {object} DogState
 * @property {1} version
 * @property {DogNeedsState} needs
 */

/**
 * Derived hunger snapshot.
 * @typedef {object} HungerSnapshot
 * @property {number} lastFedAt
 * @property {number} durationMs
 * @property {number} elapsedMs
 * @property {number} remainingMs
 * @property {number} hungryAt
 * @property {boolean} isHungry
 */

/**
 * Derived grooming snapshot.
 * @typedef {object} GroomingSnapshot
 * @property {number | null} lastGroomedAt
 * @property {number} durationMs
 * @property {number | null} elapsedMs
 * @property {number} remainingMs
 * @property {boolean} needsGrooming
 */

/**
 * Derived tiredness snapshot.
 * @typedef {object} TirednessSnapshot
 * @property {number | null} lastRestedAt
 * @property {number} durationMs
 * @property {number | null} elapsedMs
 * @property {number} remainingMs
 * @property {boolean} isTired
 */

/**
 * Combined derived needs snapshot.
 * @typedef {object} NeedsSnapshot
 * @property {HungerSnapshot} hunger
 * @property {GroomingSnapshot} grooming
 * @property {TirednessSnapshot} tiredness
 */

/**
 * Snapshot emitted to subscribers and returned by action methods.
 * @typedef {object} DogStateSnapshot
 * @property {1} version
 * @property {DogNeedsState & { hunger: HungerSnapshot }} needs
 */

/**
 * Result of issuing a care command.
 * @typedef {object} CareCommandResult
 * @property {DogStateSnapshot} snapshot
 * @property {number} events Event bitmask.
 */

/**
 * Minimal storage interface (subset of `Storage`).
 * @typedef {object} DogStateStorage
 * @property {(key: string) => (string | null)} getItem
 * @property {(key: string, value: string) => void} setItem
 */

/**
 * @callback DogStateListener
 * @param {DogStateSnapshot} snapshot
 * @returns {void}
 */

/**
 * @callback NowFn
 * @returns {number}
 */

/**
 * Options accepted by the {@link DogStateStore} constructor.
 * @typedef {object} DogStateStoreOptions
 * @property {DogStateStorage | null} [storage]
 * @property {NowFn} [now]
 * @property {string} [storageKey]
 * @property {number} [hungerDurationMs]
 */

/** @type {string} */
export const DOG_STATE_STORAGE_KEY = 'virtual_dog_walker.dog_state.v1';
/** @type {number} */
export const DEFAULT_HUNGER_DURATION_MS = 120000; // 2 minutes
/** @type {number} */
export const DEFAULT_GROOMING_DURATION_MS = 180000; // 3 minutes
/** @type {number} */
export const DEFAULT_TIREDNESS_DURATION_MS = 180000; // 3 minutes
/** @type {number} */
export const DEFAULT_HUNGRY_ANIMATION_INTERVAL_MS = 5000; // 5 seconds

// ---------------------------------------------------------------------------
// CareSimBuffer slot layout (mirror crates/dog_walker_core/src/care_sim.rs).
// ---------------------------------------------------------------------------

/** @type {number} */
export const CARE_BUFFER_SLOTS = WASM_CONSTANTS.world.CARE_SIM_BUFFER_LEN;
/** @type {number} */
export const CARE_SLOT_LAST_STEP_DT_MS = WASM_CONSTANTS.care.CARE_SLOT_LAST_STEP_DT_MS;
/** @type {number} */
export const CARE_SLOT_NOW_MS = WASM_CONSTANTS.care.CARE_SLOT_NOW_MS;
/** @type {number} */
export const CARE_SLOT_HUNGER_ELAPSED_MS = WASM_CONSTANTS.care.CARE_SLOT_HUNGER_ELAPSED_MS;
/** @type {number} */
export const CARE_SLOT_HUNGER_REMAINING_MS = WASM_CONSTANTS.care.CARE_SLOT_HUNGER_REMAINING_MS;
/** @type {number} */
export const CARE_SLOT_GROOMING_ELAPSED_MS = WASM_CONSTANTS.care.CARE_SLOT_GROOMING_ELAPSED_MS;
/** @type {number} */
export const CARE_SLOT_GROOMING_REMAINING_MS = WASM_CONSTANTS.care.CARE_SLOT_GROOMING_REMAINING_MS;
/** @type {number} */
export const CARE_SLOT_TIREDNESS_ELAPSED_MS = WASM_CONSTANTS.care.CARE_SLOT_TIREDNESS_ELAPSED_MS;
/** @type {number} */
export const CARE_SLOT_TIREDNESS_REMAINING_MS = WASM_CONSTANTS.care.CARE_SLOT_TIREDNESS_REMAINING_MS;
/** @type {number} */
export const CARE_SLOT_IS_HUNGRY = WASM_CONSTANTS.care.CARE_SLOT_IS_HUNGRY;
/** @type {number} */
export const CARE_SLOT_NEEDS_GROOMING = WASM_CONSTANTS.care.CARE_SLOT_NEEDS_GROOMING;
/** @type {number} */
export const CARE_SLOT_IS_TIRED = WASM_CONSTANTS.care.CARE_SLOT_IS_TIRED;
/** @type {number} */
export const CARE_SLOT_ACTION_FLAGS = WASM_CONSTANTS.care.CARE_SLOT_ACTION_FLAGS;
/** @type {number} */
export const CARE_SLOT_EVENT_BITMASK = WASM_CONSTANTS.care.CARE_SLOT_EVENT_BITMASK;
/** @type {number} */
export const CARE_SLOT_REJECTION_ANIM_TIMER_MS = WASM_CONSTANTS.care.CARE_SLOT_REJECTION_ANIM_TIMER_MS;
/** @type {number} */
export const CARE_SLOT_FEED_FLASH_TIMER_MS = WASM_CONSTANTS.care.CARE_SLOT_FEED_FLASH_TIMER_MS;
/** @type {number} */
export const CARE_SLOT_GROOM_FLASH_TIMER_MS = WASM_CONSTANTS.care.CARE_SLOT_GROOM_FLASH_TIMER_MS;
/** @type {number} */
export const CARE_SLOT_REST_FLASH_TIMER_MS = WASM_CONSTANTS.care.CARE_SLOT_REST_FLASH_TIMER_MS;
/** @type {number} */
export const CARE_SLOT_HUNGER_LAST_FED_MS = WASM_CONSTANTS.care.CARE_SLOT_HUNGER_LAST_FED_MS;
/** @type {number} */
export const CARE_SLOT_GROOMING_LAST_GROOMED_MS = WASM_CONSTANTS.care.CARE_SLOT_GROOMING_LAST_GROOMED_MS;
/** @type {number} */
export const CARE_SLOT_TIREDNESS_LAST_RESTED_MS = WASM_CONSTANTS.care.CARE_SLOT_TIREDNESS_LAST_RESTED_MS;
/** @type {number} */
export const CARE_SLOT_LAST_ACTION_ELAPSED_MS = WASM_CONSTANTS.care.CARE_SLOT_LAST_ACTION_ELAPSED_MS;
/** @type {number} */
export const CARE_SLOT_FEED_COUNT = WASM_CONSTANTS.care.CARE_SLOT_FEED_COUNT;
/** @type {number} */
export const CARE_SLOT_GROOM_COUNT = WASM_CONSTANTS.care.CARE_SLOT_GROOM_COUNT;
/** @type {number} */
export const CARE_SLOT_REST_COUNT = WASM_CONSTANTS.care.CARE_SLOT_REST_COUNT;
/** @type {number} */
export const CARE_SLOT_LAST_ACTION = WASM_CONSTANTS.care.CARE_SLOT_LAST_ACTION;
/** @type {number} */
export const CARE_SLOT_UI_TOAST_KIND = WASM_CONSTANTS.care.CARE_SLOT_UI_TOAST_KIND;
/** @type {number} */
export const CARE_SLOT_REJECTION_KIND = WASM_CONSTANTS.care.CARE_SLOT_REJECTION_KIND;
/** @type {number} */
export const CARE_SLOT_HUNGER_DURATION_MS = WASM_CONSTANTS.care.CARE_SLOT_HUNGER_DURATION_MS;
/** @type {number} */
export const CARE_SLOT_GROOMING_DURATION_MS = WASM_CONSTANTS.care.CARE_SLOT_GROOMING_DURATION_MS;
/** @type {number} */
export const CARE_SLOT_TIREDNESS_DURATION_MS = WASM_CONSTANTS.care.CARE_SLOT_TIREDNESS_DURATION_MS;

// Command bitmask (written into CARE_SLOT_ACTION_FLAGS).
/** @type {number} */
export const CARE_CMD_FEED = WASM_CONSTANTS.care.CARE_CMD_FEED;
/** @type {number} */
export const CARE_CMD_GROOM = WASM_CONSTANTS.care.CARE_CMD_GROOM;
/** @type {number} */
export const CARE_CMD_REST = WASM_CONSTANTS.care.CARE_CMD_REST;
/** @type {number} */
export const CARE_CMD_RESET = WASM_CONSTANTS.care.CARE_CMD_RESET;

// Event bitmask (returned from step_care_buffer).
/** @type {number} */
export const CARE_EVENT_HUNGER_STARTED = WASM_CONSTANTS.care.CARE_EVENT_HUNGER_STARTED;
/** @type {number} */
export const CARE_EVENT_GROOMING_NEEDED = WASM_CONSTANTS.care.CARE_EVENT_GROOMING_NEEDED;
/** @type {number} */
export const CARE_EVENT_TIREDNESS_STARTED = WASM_CONSTANTS.care.CARE_EVENT_TIREDNESS_STARTED;
/** @type {number} */
export const CARE_EVENT_REJECTION_ANIM_FINISHED = WASM_CONSTANTS.care.CARE_EVENT_REJECTION_ANIM_FINISHED;
/** @type {number} */
export const CARE_EVENT_FEED_ACCEPTED = WASM_CONSTANTS.care.CARE_EVENT_FEED_ACCEPTED;
/** @type {number} */
export const CARE_EVENT_GROOM_ACCEPTED = WASM_CONSTANTS.care.CARE_EVENT_GROOM_ACCEPTED;
/** @type {number} */
export const CARE_EVENT_REST_ACCEPTED = WASM_CONSTANTS.care.CARE_EVENT_REST_ACCEPTED;
/** @type {number} */
export const CARE_EVENT_HUNGER_RESOLVED = WASM_CONSTANTS.care.CARE_EVENT_HUNGER_RESOLVED;
/** @type {number} */
export const CARE_EVENT_GROOMING_RESOLVED = WASM_CONSTANTS.care.CARE_EVENT_GROOMING_RESOLVED;
/** @type {number} */
export const CARE_EVENT_TIREDNESS_RESOLVED = WASM_CONSTANTS.care.CARE_EVENT_TIREDNESS_RESOLVED;
/** @type {number} */
export const CARE_EVENT_ACTION_REJECTED = WASM_CONSTANTS.care.CARE_EVENT_ACTION_REJECTED;
/** @type {number} */
export const CARE_EVENT_UI_FLASH = WASM_CONSTANTS.care.CARE_EVENT_UI_FLASH;
/** @type {number} */
export const CARE_EVENT_TOAST = WASM_CONSTANTS.care.CARE_EVENT_TOAST;
/** @type {number} */
export const CARE_EVENT_RESET = WASM_CONSTANTS.care.CARE_EVENT_RESET;

// Action kinds (CARE_SLOT_LAST_ACTION).
/** @type {number} */
export const CARE_ACTION_NONE = 0;
/** @type {number} */
export const CARE_ACTION_FEED = 1;
/** @type {number} */
export const CARE_ACTION_GROOM = 2;
/** @type {number} */
export const CARE_ACTION_REST = 3;
/** @type {number} */
export const CARE_ACTION_RESET = 4;

// Toast kinds (CARE_SLOT_UI_TOAST_KIND).
/** @type {number} */
export const CARE_TOAST_NONE = 0;
/** @type {number} */
export const CARE_TOAST_FED = 1;
/** @type {number} */
export const CARE_TOAST_GROOMED = 2;
/** @type {number} */
export const CARE_TOAST_RESTED = 3;
/** @type {number} */
export const CARE_TOAST_REJECTED_HUNGRY = 4;
/** @type {number} */
export const CARE_TOAST_REJECTED_GROOM = 5;
/** @type {number} */
export const CARE_TOAST_REJECTED_REST = 6;
/** @type {number} */
export const CARE_TOAST_RESET = 7;

// Rejection kinds (CARE_SLOT_REJECTION_KIND).
/** @type {number} */
export const CARE_REJECTION_NONE = 0;
/** @type {number} */
export const CARE_REJECTION_NOT_HUNGRY = 1;
/** @type {number} */
export const CARE_REJECTION_NOT_DIRTY = 2;
/** @type {number} */
export const CARE_REJECTION_NOT_TIRED = 3;

// Flash / rejection animation durations (ms).
// Largest gap (ms) advanced via the chunked loop; larger gaps are applied
// directly to elapsed slots to avoid spinning the loop billions of times.
/** @type {number} */
export const CARE_MAX_CHUNKED_ADVANCE_MS = 600000; // 10 minutes

/** @type {number} */
export const CARE_REJECTION_ANIM_MS = 500;
/** @type {number} */
export const CARE_FEED_FLASH_MS = 500;
/** @type {number} */
export const CARE_GROOM_FLASH_MS = 500;
/** @type {number} */
export const CARE_REST_FLASH_MS = 500;

/**
 * Clamps a raw dt value into the `[0, 1000]` ms range used by the Wasm step.
 * @param {unknown} raw
 * @returns {number}
 */
function careSanitizeDtMs(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1000, n));
}

/**
 * Adds two numbers, saturating to `Number.MAX_VALUE` on overflow.
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
function careSaturatingAdd(a, b) {
  const sum = a + b;
  return Number.isFinite(sum) ? sum : Number.MAX_VALUE;
}

/**
 * Reads a duration slot, falling back when the slot is not a positive finite number.
 * @param {Float32Array} buf
 * @param {number} index
 * @param {number} fallback
 * @returns {number}
 */
function careDurationSlot(buf, index, fallback) {
  const v = buf[index];
  return (Number.isFinite(v) && v > 0) ? v : fallback;
}

/**
 * Exact JS port of `step_care_buffer` (crates/dog_walker_core/src/care_sim.rs).
 * Mutates `buf` (Float32Array of CARE_BUFFER_SLOTS) and returns the event bitmask.
 * @param {Float32Array} buf
 * @param {number} dtMs
 * @returns {number} Event bitmask.
 */
export function stepCareBufferJs(buf, dtMs) {
  const dt = careSanitizeDtMs(dtMs);
  buf[CARE_SLOT_LAST_STEP_DT_MS] = dt;
  buf[CARE_SLOT_NOW_MS] = careSaturatingAdd(buf[CARE_SLOT_NOW_MS], dt);

  buf[CARE_SLOT_HUNGER_ELAPSED_MS] = careSaturatingAdd(buf[CARE_SLOT_HUNGER_ELAPSED_MS], dt);
  buf[CARE_SLOT_GROOMING_ELAPSED_MS] = careSaturatingAdd(buf[CARE_SLOT_GROOMING_ELAPSED_MS], dt);
  buf[CARE_SLOT_TIREDNESS_ELAPSED_MS] = careSaturatingAdd(buf[CARE_SLOT_TIREDNESS_ELAPSED_MS], dt);

  const hungerDuration = careDurationSlot(buf, CARE_SLOT_HUNGER_DURATION_MS, DEFAULT_HUNGER_DURATION_MS);
  const groomingDuration = careDurationSlot(buf, CARE_SLOT_GROOMING_DURATION_MS, DEFAULT_GROOMING_DURATION_MS);
  const tirednessDuration = careDurationSlot(buf, CARE_SLOT_TIREDNESS_DURATION_MS, DEFAULT_TIREDNESS_DURATION_MS);

  buf[CARE_SLOT_HUNGER_REMAINING_MS] = Math.max(0, hungerDuration - buf[CARE_SLOT_HUNGER_ELAPSED_MS]);
  buf[CARE_SLOT_GROOMING_REMAINING_MS] = Math.max(0, groomingDuration - buf[CARE_SLOT_GROOMING_ELAPSED_MS]);
  buf[CARE_SLOT_TIREDNESS_REMAINING_MS] = Math.max(0, tirednessDuration - buf[CARE_SLOT_TIREDNESS_ELAPSED_MS]);

  let events = 0;

  const wasHungry = buf[CARE_SLOT_IS_HUNGRY] > 0.5;
  const isHungry = buf[CARE_SLOT_HUNGER_REMAINING_MS] <= 0;
  buf[CARE_SLOT_IS_HUNGRY] = isHungry ? 1 : 0;
  if (!wasHungry && isHungry) events |= CARE_EVENT_HUNGER_STARTED;

  const wasGrooming = buf[CARE_SLOT_NEEDS_GROOMING] > 0.5;
  const needsGrooming = buf[CARE_SLOT_GROOMING_LAST_GROOMED_MS] < 0 ||
    buf[CARE_SLOT_GROOMING_ELAPSED_MS] >= groomingDuration;
  buf[CARE_SLOT_NEEDS_GROOMING] = needsGrooming ? 1 : 0;
  if (!wasGrooming && needsGrooming) events |= CARE_EVENT_GROOMING_NEEDED;

  const wasTired = buf[CARE_SLOT_IS_TIRED] > 0.5;
  const isTired = buf[CARE_SLOT_TIREDNESS_LAST_RESTED_MS] < 0 ||
    buf[CARE_SLOT_TIREDNESS_ELAPSED_MS] >= tirednessDuration;
  buf[CARE_SLOT_IS_TIRED] = isTired ? 1 : 0;
  if (!wasTired && isTired) events |= CARE_EVENT_TIREDNESS_STARTED;

  events |= careProcessActionsJs(buf);

  const rejectionBefore = buf[CARE_SLOT_REJECTION_ANIM_TIMER_MS];
  const rejectionAfter = Math.max(0, rejectionBefore - dt);
  buf[CARE_SLOT_REJECTION_ANIM_TIMER_MS] = rejectionAfter;
  if (rejectionBefore > 0 && rejectionAfter <= 0) events |= CARE_EVENT_REJECTION_ANIM_FINISHED;

  buf[CARE_SLOT_FEED_FLASH_TIMER_MS] = Math.max(0, buf[CARE_SLOT_FEED_FLASH_TIMER_MS] - dt);
  buf[CARE_SLOT_GROOM_FLASH_TIMER_MS] = Math.max(0, buf[CARE_SLOT_GROOM_FLASH_TIMER_MS] - dt);
  buf[CARE_SLOT_REST_FLASH_TIMER_MS] = Math.max(0, buf[CARE_SLOT_REST_FLASH_TIMER_MS] - dt);

  buf[CARE_SLOT_EVENT_BITMASK] = events;
  return events >>> 0;
}

/**
 * Applies pending care commands from `CARE_SLOT_ACTION_FLAGS` to `buf`.
 * @param {Float32Array} buf
 * @returns {number} Event bitmask.
 */
function careProcessActionsJs(buf) {
  const flags = (buf[CARE_SLOT_ACTION_FLAGS] >>> 0);
  if (flags === 0) return 0;

  let events = 0;

  if (flags & CARE_CMD_RESET) {
    buf[CARE_SLOT_HUNGER_ELAPSED_MS] = 0;
    buf[CARE_SLOT_GROOMING_ELAPSED_MS] = 0;
    buf[CARE_SLOT_TIREDNESS_ELAPSED_MS] = 0;
    buf[CARE_SLOT_IS_HUNGRY] = 0;
    buf[CARE_SLOT_NEEDS_GROOMING] = 1;
    buf[CARE_SLOT_IS_TIRED] = 1;
    buf[CARE_SLOT_HUNGER_LAST_FED_MS] = -1;
    buf[CARE_SLOT_GROOMING_LAST_GROOMED_MS] = -1;
    buf[CARE_SLOT_TIREDNESS_LAST_RESTED_MS] = -1;
    buf[CARE_SLOT_LAST_ACTION_ELAPSED_MS] = -1;
    buf[CARE_SLOT_REJECTION_ANIM_TIMER_MS] = 0;
    buf[CARE_SLOT_FEED_FLASH_TIMER_MS] = 0;
    buf[CARE_SLOT_GROOM_FLASH_TIMER_MS] = 0;
    buf[CARE_SLOT_REST_FLASH_TIMER_MS] = 0;
    buf[CARE_SLOT_FEED_COUNT] = 0;
    buf[CARE_SLOT_GROOM_COUNT] = 0;
    buf[CARE_SLOT_REST_COUNT] = 0;
    buf[CARE_SLOT_LAST_ACTION] = CARE_ACTION_RESET;
    buf[CARE_SLOT_UI_TOAST_KIND] = CARE_TOAST_RESET;
    buf[CARE_SLOT_ACTION_FLAGS] = 0;
    return CARE_EVENT_RESET | CARE_EVENT_TOAST;
  }

  const now = buf[CARE_SLOT_NOW_MS];

  if (flags & CARE_CMD_FEED) {
    if (buf[CARE_SLOT_IS_HUNGRY] > 0.5) {
      const hungerDuration = careDurationSlot(buf, CARE_SLOT_HUNGER_DURATION_MS, DEFAULT_HUNGER_DURATION_MS);
      buf[CARE_SLOT_HUNGER_ELAPSED_MS] = 0;
      buf[CARE_SLOT_HUNGER_REMAINING_MS] = hungerDuration;
      buf[CARE_SLOT_HUNGER_LAST_FED_MS] = now;
      buf[CARE_SLOT_IS_HUNGRY] = 0;
      buf[CARE_SLOT_FEED_COUNT] = buf[CARE_SLOT_FEED_COUNT] + 1;
      buf[CARE_SLOT_LAST_ACTION] = CARE_ACTION_FEED;
      buf[CARE_SLOT_LAST_ACTION_ELAPSED_MS] = now;
      buf[CARE_SLOT_FEED_FLASH_TIMER_MS] = CARE_FEED_FLASH_MS;
      buf[CARE_SLOT_UI_TOAST_KIND] = CARE_TOAST_FED;
      events |= CARE_EVENT_FEED_ACCEPTED | CARE_EVENT_HUNGER_RESOLVED | CARE_EVENT_UI_FLASH | CARE_EVENT_TOAST;
    } else {
      buf[CARE_SLOT_REJECTION_KIND] = CARE_REJECTION_NOT_HUNGRY;
      buf[CARE_SLOT_REJECTION_ANIM_TIMER_MS] = CARE_REJECTION_ANIM_MS;
      buf[CARE_SLOT_UI_TOAST_KIND] = CARE_TOAST_REJECTED_HUNGRY;
      events |= CARE_EVENT_ACTION_REJECTED | CARE_EVENT_TOAST;
    }
  }

  if (flags & CARE_CMD_GROOM) {
    if (buf[CARE_SLOT_NEEDS_GROOMING] > 0.5) {
      const groomingDuration = careDurationSlot(buf, CARE_SLOT_GROOMING_DURATION_MS, DEFAULT_GROOMING_DURATION_MS);
      buf[CARE_SLOT_GROOMING_ELAPSED_MS] = 0;
      buf[CARE_SLOT_GROOMING_REMAINING_MS] = groomingDuration;
      buf[CARE_SLOT_GROOMING_LAST_GROOMED_MS] = now;
      buf[CARE_SLOT_NEEDS_GROOMING] = 0;
      buf[CARE_SLOT_GROOM_COUNT] = buf[CARE_SLOT_GROOM_COUNT] + 1;
      buf[CARE_SLOT_LAST_ACTION] = CARE_ACTION_GROOM;
      buf[CARE_SLOT_LAST_ACTION_ELAPSED_MS] = now;
      buf[CARE_SLOT_GROOM_FLASH_TIMER_MS] = CARE_GROOM_FLASH_MS;
      buf[CARE_SLOT_UI_TOAST_KIND] = CARE_TOAST_GROOMED;
      events |= CARE_EVENT_GROOM_ACCEPTED | CARE_EVENT_GROOMING_RESOLVED | CARE_EVENT_UI_FLASH | CARE_EVENT_TOAST;
    } else {
      buf[CARE_SLOT_REJECTION_KIND] = CARE_REJECTION_NOT_DIRTY;
      buf[CARE_SLOT_REJECTION_ANIM_TIMER_MS] = CARE_REJECTION_ANIM_MS;
      buf[CARE_SLOT_UI_TOAST_KIND] = CARE_TOAST_REJECTED_GROOM;
      events |= CARE_EVENT_ACTION_REJECTED | CARE_EVENT_TOAST;
    }
  }

  if (flags & CARE_CMD_REST) {
    if (buf[CARE_SLOT_IS_TIRED] > 0.5) {
      const tirednessDuration = careDurationSlot(buf, CARE_SLOT_TIREDNESS_DURATION_MS, DEFAULT_TIREDNESS_DURATION_MS);
      buf[CARE_SLOT_TIREDNESS_ELAPSED_MS] = 0;
      buf[CARE_SLOT_TIREDNESS_REMAINING_MS] = tirednessDuration;
      buf[CARE_SLOT_TIREDNESS_LAST_RESTED_MS] = now;
      buf[CARE_SLOT_IS_TIRED] = 0;
      buf[CARE_SLOT_REST_COUNT] = buf[CARE_SLOT_REST_COUNT] + 1;
      buf[CARE_SLOT_LAST_ACTION] = CARE_ACTION_REST;
      buf[CARE_SLOT_LAST_ACTION_ELAPSED_MS] = now;
      buf[CARE_SLOT_REST_FLASH_TIMER_MS] = CARE_REST_FLASH_MS;
      buf[CARE_SLOT_UI_TOAST_KIND] = CARE_TOAST_RESTED;
      events |= CARE_EVENT_REST_ACCEPTED | CARE_EVENT_TIREDNESS_RESOLVED | CARE_EVENT_UI_FLASH | CARE_EVENT_TOAST;
    } else {
      buf[CARE_SLOT_REJECTION_KIND] = CARE_REJECTION_NOT_TIRED;
      buf[CARE_SLOT_REJECTION_ANIM_TIMER_MS] = CARE_REJECTION_ANIM_MS;
      buf[CARE_SLOT_UI_TOAST_KIND] = CARE_TOAST_REJECTED_REST;
      events |= CARE_EVENT_ACTION_REJECTED | CARE_EVENT_TOAST;
    }
  }

  buf[CARE_SLOT_ACTION_FLAGS] = 0;
  return events;
}

/**
 * Resolves the Rust-owned care buffer view (zero-copy over Wasm linear memory) when the Wasm
 * authority is available, else returns `fallbackBuf` (the local JS mirror).
 *
 * The generated binding exposes `care_buffer_ptr()` and `step_care_buffer(dt_ms)`; the buffer
 * itself lives in Wasm memory, so all reads/writes must go through this view.
 * @param {Float32Array} fallbackBuf
 * @returns {Float32Array}
 */
export function resolveCareBufferView(fallbackBuf) {
  try {
    const sim = getWasmSim();
    if (sim && typeof sim.care_buffer_ptr === 'function' &&
        typeof sim.step_care_buffer === 'function') {
      const ptr = sim.care_buffer_ptr();
      if (ptr) {
        return getBufferView(ptr, CARE_BUFFER_SLOTS);
      }
    }
  } catch {
    // Wasm unavailable: fall through to the local mirror.
  }
  return fallbackBuf;
}

/**
 * Steps a care buffer via the Wasm authority when available, else the exact JS port.
 * Returns the event bitmask.
 *
 * When Wasm is active the buffer is Rust-owned: `buf` is ignored and the generated
 * `step_care_buffer(dt_ms)` signature (single argument) is used.
 * @param {Float32Array} buf
 * @param {number} dtMs
 * @returns {number} Event bitmask.
 */
export function stepCareBuffer(buf, dtMs) {
  try {
    const sim = getWasmSim();
    if (sim && typeof sim.step_care_buffer === 'function') {
      return sim.step_care_buffer(dtMs) >>> 0;
    }
  } catch {
    // Wasm unavailable: fall through to the JS port.
  }
  return stepCareBufferJs(buf, dtMs);
}

/**
 * Creates a fresh persisted dog state anchored at `nowMs`.
 * @param {number} [nowMs]
 * @param {number} [hungerDurationMs]
 * @returns {DogState}
 */
export function createInitialDogState(nowMs = Date.now(), hungerDurationMs = DEFAULT_HUNGER_DURATION_MS) {
  return {
    version: 1,
    needs: {
      hunger: {
        lastFedAt: nowMs,
        lastCompletedAt: nowMs,
        durationMs: hungerDurationMs
      },
      grooming: {
        lastGroomedAt: null,
        durationMs: DEFAULT_GROOMING_DURATION_MS
      },
      tiredness: {
        lastRestedAt: null,
        durationMs: DEFAULT_TIREDNESS_DURATION_MS
      }
    }
  };
}

/**
 * Resolves the default storage backend, or null when unavailable.
 * @returns {DogStateStorage | null}
 */
function defaultStorage() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Access to localStorage can throw (e.g. security errors); fall through.
  }
  return null;
}

/**
 * @typedef {object} PersistedDogState
 * @property {number} version
 * @property {DogNeedsState} needs
 */

/**
 * Type guard for a persisted v1 dog state.
 * @param {unknown} state
 * @returns {state is DogState}
 */
function isValidState(state) {
  if (!(
    state &&
    typeof state === 'object'
  )) {
    return false;
  }
  const candidate = /** @type {PersistedDogState} */ (state);
  if (!(
    candidate.version === 1 &&
    candidate.needs &&
    typeof candidate.needs === 'object' &&
    candidate.needs.hunger &&
    typeof candidate.needs.hunger === 'object'
  )) {
    return false;
  }
  const hunger = candidate.needs.hunger;
  const hasLastFedAt = typeof hunger.lastFedAt === 'number' && Number.isFinite(hunger.lastFedAt);
  const hasLastCompletedAt = typeof hunger.lastCompletedAt === 'number' && Number.isFinite(hunger.lastCompletedAt);
  return hasLastFedAt || hasLastCompletedAt;
}

// Backfill grooming/tiredness needs on a hydrated state without touching
// existing needs.hunger. Preserves any custom top-level metadata keys.
/**
 * Backfills grooming/tiredness needs and mirrors hunger timestamps.
 * @param {DogState} state
 * @returns {DogState}
 */
function backfillNeeds(state) {
  if (!state || typeof state !== 'object') return state;
  if (!state.needs || typeof state.needs !== 'object') {
    state.needs = /** @type {DogNeedsState} */ ({
      hunger: {
        lastFedAt: this && typeof this._now === 'function' ? this._now() : Date.now(),
        lastCompletedAt: this && typeof this._now === 'function' ? this._now() : Date.now(),
        durationMs: DEFAULT_HUNGER_DURATION_MS
      },
      grooming: {
        lastGroomedAt: null,
        durationMs: DEFAULT_GROOMING_DURATION_MS
      },
      tiredness: {
        lastRestedAt: null,
        durationMs: DEFAULT_TIREDNESS_DURATION_MS
      }
    });
  }
  var needs = state.needs;

  if (!needs.grooming || typeof needs.grooming !== 'object') {
    needs.grooming = {
      lastGroomedAt: null,
      durationMs: DEFAULT_GROOMING_DURATION_MS
    };
  } else {
    if (needs.grooming.lastGroomedAt === undefined) {
      needs.grooming.lastGroomedAt = null;
    }
    if (typeof needs.grooming.durationMs !== 'number' ||
        !Number.isFinite(needs.grooming.durationMs) ||
        needs.grooming.durationMs <= 0) {
      needs.grooming.durationMs = DEFAULT_GROOMING_DURATION_MS;
    }
  }

  if (!needs.tiredness || typeof needs.tiredness !== 'object') {
    needs.tiredness = {
      lastRestedAt: null,
      durationMs: DEFAULT_TIREDNESS_DURATION_MS
    };
  } else {
    if (needs.tiredness.lastRestedAt === undefined) {
      needs.tiredness.lastRestedAt = null;
    }
    if (typeof needs.tiredness.durationMs !== 'number' ||
        !Number.isFinite(needs.tiredness.durationMs) ||
        needs.tiredness.durationMs <= 0) {
      needs.tiredness.durationMs = DEFAULT_TIREDNESS_DURATION_MS;
    }
  }

  // Mirror lastFedAt <-> lastCompletedAt so both fields are always present
  // and consistent, regardless of which one the persisted state carried.
  if (needs.hunger && typeof needs.hunger === 'object') {
    const hasLastFedAt = typeof needs.hunger.lastFedAt === 'number' &&
      Number.isFinite(needs.hunger.lastFedAt);
    const hasLastCompletedAt = typeof needs.hunger.lastCompletedAt === 'number' &&
      Number.isFinite(needs.hunger.lastCompletedAt);

    if (!hasLastFedAt && hasLastCompletedAt) {
      needs.hunger.lastFedAt = needs.hunger.lastCompletedAt;
    } else if (hasLastFedAt && !hasLastCompletedAt) {
      needs.hunger.lastCompletedAt = needs.hunger.lastFedAt;
    }
  }

  return state;
}

/**
 * Persistent hunger/grooming/tiredness store backed by the Wasm care buffer.
 */
export class DogStateStore {
  /**
   * @param {DogStateStoreOptions} [options]
   */
  constructor({
    storage = defaultStorage(),
    now = () => Date.now(),
    storageKey = DOG_STATE_STORAGE_KEY,
    hungerDurationMs = DEFAULT_HUNGER_DURATION_MS
  } = {}) {
    /** @type {DogStateStorage | null} */
    this._storage = storage;
    /** @type {NowFn} */
    this._now = typeof now === 'function' ? now : () => Date.now();
    /** @type {string} */
    this._storageKey = storageKey;
    /** @type {number} */
    this._hungerDurationMs = hungerDurationMs;
    /** @type {Set<DogStateListener>} */
    this._listeners = new Set();
    /** @type {DogState} */
    this._state = this._load();
    // Local JS mirror of the CareSimBuffer (32 floats), used when Wasm is unavailable.
    /** @type {Float32Array} */
    this._careBuf = new Float32Array(CARE_BUFFER_SLOTS);
    this._careBuf[CARE_SLOT_HUNGER_DURATION_MS] = this._hungerDurationMs;
    this._careBuf[CARE_SLOT_GROOMING_DURATION_MS] = DEFAULT_GROOMING_DURATION_MS;
    this._careBuf[CARE_SLOT_TIREDNESS_DURATION_MS] = DEFAULT_TIREDNESS_DURATION_MS;
    // JS f64 clock for the care buffer. `CARE_SLOT_NOW_MS` is f32 and cannot
    // represent `Date.now()` precisely, so `dt` is always derived from this.
    /** @type {number} */
    this._lastCareNowMs = this._now();
    // Set once the Rust-owned Wasm buffer has been seeded from `_state`.
    /** @type {boolean} */
    this._wasmCareHydrated = false;
    this._hydrateCareFromState(this._state);
  }

  // Returns the active care buffer: the Rust-owned zero-copy view when Wasm is available,
  // else the local JS mirror. Re-resolved on every access so memory growth is handled.
  /**
   * @returns {Float32Array}
   */
  _careView() {
    const view = resolveCareBufferView(this._careBuf);
    // The Wasm buffer starts zero-initialized; seed it from `_state` the first
    // time we switch to it so `CARE_SLOT_NOW_MS` is never left at 0.
    if (view !== this._careBuf && !this._wasmCareHydrated) {
      this._wasmCareHydrated = true;
      this._hydrateCareFromState(this._state);
    }
    return view;
  }

  // --- CareSimBuffer hydration / stepping ---------------------------------

  // Seeds the care buffer from the persisted state timestamps so the Wasm
  // authority continues from the same logical point.
  /**
   * @param {DogState} state
   * @returns {void}
   */
  _hydrateCareFromState(state) {
    const buf = this._careView();
    const nowMs = this._now();
    const needs = (state && state.needs) || {};
    const hunger = needs.hunger || {};
    const grooming = needs.grooming || {};
    const tiredness = needs.tiredness || {};

    const hungerDuration = Number.isFinite(hunger.durationMs) && hunger.durationMs > 0
      ? hunger.durationMs
      : this._hungerDurationMs;
    const groomingDuration = Number.isFinite(grooming.durationMs) && grooming.durationMs > 0
      ? grooming.durationMs
      : DEFAULT_GROOMING_DURATION_MS;
    const tirednessDuration = Number.isFinite(tiredness.durationMs) && tiredness.durationMs > 0
      ? tiredness.durationMs
      : DEFAULT_TIREDNESS_DURATION_MS;

    buf[CARE_SLOT_HUNGER_DURATION_MS] = hungerDuration;
    buf[CARE_SLOT_GROOMING_DURATION_MS] = groomingDuration;
    buf[CARE_SLOT_TIREDNESS_DURATION_MS] = tirednessDuration;

    const lastFedAt = Number.isFinite(hunger.lastFedAt)
      ? hunger.lastFedAt
      : (Number.isFinite(hunger.lastCompletedAt) ? hunger.lastCompletedAt : null);
    const lastGroomedAt = Number.isFinite(grooming.lastGroomedAt) ? grooming.lastGroomedAt : null;
    const lastRestedAt = Number.isFinite(tiredness.lastRestedAt) ? tiredness.lastRestedAt : null;

    buf[CARE_SLOT_HUNGER_LAST_FED_MS] = lastFedAt === null ? -1 : lastFedAt;
    buf[CARE_SLOT_GROOMING_LAST_GROOMED_MS] = lastGroomedAt === null ? -1 : lastGroomedAt;
    buf[CARE_SLOT_TIREDNESS_LAST_RESTED_MS] = lastRestedAt === null ? -1 : lastRestedAt;

    buf[CARE_SLOT_HUNGER_ELAPSED_MS] = lastFedAt === null ? 0 : Math.max(0, nowMs - lastFedAt);
    buf[CARE_SLOT_GROOMING_ELAPSED_MS] = lastGroomedAt === null ? 0 : Math.max(0, nowMs - lastGroomedAt);
    buf[CARE_SLOT_TIREDNESS_ELAPSED_MS] = lastRestedAt === null ? 0 : Math.max(0, nowMs - lastRestedAt);

    buf[CARE_SLOT_HUNGER_REMAINING_MS] = Math.max(0, hungerDuration - buf[CARE_SLOT_HUNGER_ELAPSED_MS]);
    buf[CARE_SLOT_GROOMING_REMAINING_MS] = Math.max(0, groomingDuration - buf[CARE_SLOT_GROOMING_ELAPSED_MS]);
    buf[CARE_SLOT_TIREDNESS_REMAINING_MS] = Math.max(0, tirednessDuration - buf[CARE_SLOT_TIREDNESS_ELAPSED_MS]);

    buf[CARE_SLOT_IS_HUNGRY] = buf[CARE_SLOT_HUNGER_REMAINING_MS] <= 0 ? 1 : 0;
    buf[CARE_SLOT_NEEDS_GROOMING] = (lastGroomedAt === null ||
      buf[CARE_SLOT_GROOMING_ELAPSED_MS] >= groomingDuration) ? 1 : 0;
    buf[CARE_SLOT_IS_TIRED] = (lastRestedAt === null ||
      buf[CARE_SLOT_TIREDNESS_ELAPSED_MS] >= tirednessDuration) ? 1 : 0;

    buf[CARE_SLOT_NOW_MS] = nowMs;
    buf[CARE_SLOT_ACTION_FLAGS] = 0;
    this._lastCareNowMs = nowMs;
  }

  // Advances the care buffer to `nowMs` and returns the accumulated events.
  /**
   * @param {number} nowMs
   * @returns {number} Event bitmask.
   */
  _advanceCare(nowMs) {
    const buf = this._careView();
    const target = Number.isFinite(nowMs) ? nowMs : this._now();
    // `dt` is derived from the JS f64 clock, never from the f32 `CARE_SLOT_NOW_MS`.
    const last = Number.isFinite(this._lastCareNowMs) ? this._lastCareNowMs : target;
    let dt = target - last;
    if (!Number.isFinite(dt)) dt = 0;
    this._lastCareNowMs = target;
    if (dt < 0) {
      // Clock rollback: re-derive elapsed from the last-action timestamps so
      // elapsed clamps to zero (legacy `Math.max(0, nowMs - lastFedAt)`).
      this._rehydrateElapsedForRollback(target);
      return 0;
    }
    if (dt === 0) {
      return stepCareBuffer(buf, 0) >>> 0;
    }
    // Large gaps (e.g. tab was backgrounded / offline for hours) must not spin
    // the chunked loop billions of times. Advance elapsed timers directly and
    // let a single zero-dt step recompute flags/events.
    if (dt > CARE_MAX_CHUNKED_ADVANCE_MS) {
      this._advanceElapsedDirect(dt);
      return stepCareBuffer(buf, 0) >>> 0;
    }
    // Step in <=1000ms chunks so the Wasm clamp never truncates elapsed time.
    let events = 0;
    let remaining = dt;
    while (remaining > 0) {
      const chunk = Math.min(1000, remaining);
      events |= stepCareBuffer(buf, chunk);
      remaining -= chunk;
    }
    return events >>> 0;
  }

  // Adds `dt` ms directly to the elapsed slots (and recomputes remaining/flags)
  // without looping. Used for large offline gaps.
  /**
   * @param {number} dt
   * @returns {void}
   */
  _advanceElapsedDirect(dt) {
    const buf = this._careView();
    const hungerDuration = careDurationSlot(buf, CARE_SLOT_HUNGER_DURATION_MS, this._hungerDurationMs);
    const groomingDuration = careDurationSlot(buf, CARE_SLOT_GROOMING_DURATION_MS, DEFAULT_GROOMING_DURATION_MS);
    const tirednessDuration = careDurationSlot(buf, CARE_SLOT_TIREDNESS_DURATION_MS, DEFAULT_TIREDNESS_DURATION_MS);

    buf[CARE_SLOT_HUNGER_ELAPSED_MS] = careSaturatingAdd(buf[CARE_SLOT_HUNGER_ELAPSED_MS], dt);
    buf[CARE_SLOT_GROOMING_ELAPSED_MS] = careSaturatingAdd(buf[CARE_SLOT_GROOMING_ELAPSED_MS], dt);
    buf[CARE_SLOT_TIREDNESS_ELAPSED_MS] = careSaturatingAdd(buf[CARE_SLOT_TIREDNESS_ELAPSED_MS], dt);

    buf[CARE_SLOT_HUNGER_REMAINING_MS] = Math.max(0, hungerDuration - buf[CARE_SLOT_HUNGER_ELAPSED_MS]);
    buf[CARE_SLOT_GROOMING_REMAINING_MS] = Math.max(0, groomingDuration - buf[CARE_SLOT_GROOMING_ELAPSED_MS]);
    buf[CARE_SLOT_TIREDNESS_REMAINING_MS] = Math.max(0, tirednessDuration - buf[CARE_SLOT_TIREDNESS_ELAPSED_MS]);

    buf[CARE_SLOT_IS_HUNGRY] = buf[CARE_SLOT_HUNGER_REMAINING_MS] <= 0 ? 1 : 0;
    buf[CARE_SLOT_NEEDS_GROOMING] = (buf[CARE_SLOT_GROOMING_LAST_GROOMED_MS] < 0 ||
      buf[CARE_SLOT_GROOMING_ELAPSED_MS] >= groomingDuration) ? 1 : 0;
    buf[CARE_SLOT_IS_TIRED] = (buf[CARE_SLOT_TIREDNESS_LAST_RESTED_MS] < 0 ||
      buf[CARE_SLOT_TIREDNESS_ELAPSED_MS] >= tirednessDuration) ? 1 : 0;

    buf[CARE_SLOT_NOW_MS] = careSaturatingAdd(buf[CARE_SLOT_NOW_MS], dt);
  }

  // Recomputes elapsed/remaining/need flags from the last-action timestamps
  // relative to `targetMs`. Used when the clock rolls backwards.
  /**
   * @param {number} targetMs
   * @returns {void}
   */
  _rehydrateElapsedForRollback(targetMs) {
    const buf = this._careView();
    const hungerDuration = careDurationSlot(buf, CARE_SLOT_HUNGER_DURATION_MS, this._hungerDurationMs);
    const groomingDuration = careDurationSlot(buf, CARE_SLOT_GROOMING_DURATION_MS, DEFAULT_GROOMING_DURATION_MS);
    const tirednessDuration = careDurationSlot(buf, CARE_SLOT_TIREDNESS_DURATION_MS, DEFAULT_TIREDNESS_DURATION_MS);

    const lastFed = buf[CARE_SLOT_HUNGER_LAST_FED_MS];
    const lastGroomed = buf[CARE_SLOT_GROOMING_LAST_GROOMED_MS];
    const lastRested = buf[CARE_SLOT_TIREDNESS_LAST_RESTED_MS];

    buf[CARE_SLOT_HUNGER_ELAPSED_MS] = lastFed < 0 ? 0 : Math.max(0, targetMs - lastFed);
    buf[CARE_SLOT_GROOMING_ELAPSED_MS] = lastGroomed < 0 ? 0 : Math.max(0, targetMs - lastGroomed);
    buf[CARE_SLOT_TIREDNESS_ELAPSED_MS] = lastRested < 0 ? 0 : Math.max(0, targetMs - lastRested);

    buf[CARE_SLOT_HUNGER_REMAINING_MS] = Math.max(0, hungerDuration - buf[CARE_SLOT_HUNGER_ELAPSED_MS]);
    buf[CARE_SLOT_GROOMING_REMAINING_MS] = Math.max(0, groomingDuration - buf[CARE_SLOT_GROOMING_ELAPSED_MS]);
    buf[CARE_SLOT_TIREDNESS_REMAINING_MS] = Math.max(0, tirednessDuration - buf[CARE_SLOT_TIREDNESS_ELAPSED_MS]);

    buf[CARE_SLOT_IS_HUNGRY] = buf[CARE_SLOT_HUNGER_REMAINING_MS] <= 0 ? 1 : 0;
    buf[CARE_SLOT_NEEDS_GROOMING] = (lastGroomed < 0 ||
      buf[CARE_SLOT_GROOMING_ELAPSED_MS] >= groomingDuration) ? 1 : 0;
    buf[CARE_SLOT_IS_TIRED] = (lastRested < 0 ||
      buf[CARE_SLOT_TIREDNESS_ELAPSED_MS] >= tirednessDuration) ? 1 : 0;

    buf[CARE_SLOT_NOW_MS] = targetMs;
    this._lastCareNowMs = targetMs;
  }

  // Writes the care buffer's timestamps back into the persisted state shape.
  /**
   * @returns {void}
   */
  _syncStateFromCare() {
    const buf = this._careView();
    const existingNeeds = (this._state && this._state.needs) || {};
    const existingHunger = existingNeeds.hunger || {};
    const existingGrooming = existingNeeds.grooming || {};
    const existingTiredness = existingNeeds.tiredness || {};

    const lastFed = buf[CARE_SLOT_HUNGER_LAST_FED_MS];
    const lastGroomed = buf[CARE_SLOT_GROOMING_LAST_GROOMED_MS];
    const lastRested = buf[CARE_SLOT_TIREDNESS_LAST_RESTED_MS];
    // A reset buffer holds -1 sentinels; persist the current clock instead so
    // the stored state stays valid for `isValidState` on reload.
    const nowMs = this._now();
    const fedAt = lastFed < 0 ? nowMs : lastFed;

    this._state = {
      ...this._state,
      version: 1,
      needs: {
        ...existingNeeds,
        hunger: {
          ...existingHunger,
          lastFedAt: fedAt,
          lastCompletedAt: fedAt,
          durationMs: buf[CARE_SLOT_HUNGER_DURATION_MS]
        },
        grooming: {
          ...existingGrooming,
          lastGroomedAt: lastGroomed < 0 ? null : lastGroomed,
          durationMs: buf[CARE_SLOT_GROOMING_DURATION_MS]
        },
        tiredness: {
          ...existingTiredness,
          lastRestedAt: lastRested < 0 ? null : lastRested,
          durationMs: buf[CARE_SLOT_TIREDNESS_DURATION_MS]
        }
      }
    };
  }

  // Issues a care command, advances to `nowMs`, persists, and notifies.
  //
  // The public action methods keep their legacy unconditional semantics: the
  // timestamp is always written (feed/groom/rest never reject). The care
  // buffer is then re-derived so timers/flags stay consistent, and the Wasm
  // step is still used to advance timers and emit events.
  /**
   * @param {number} cmd
   * @param {number} nowMs
   * @returns {CareCommandResult}
   */
  _issueCommand(cmd, nowMs) {
    const target = Number.isFinite(nowMs) ? nowMs : this._now();
    // Re-hydrate from `_state` so direct mutations (e.g. custom durationMs or
    // extra metadata written by hosts/tests) are reflected in the care buffer.
    this._hydrateCareFromState(this._state);
    // Advance to the command time first so the action sees current needs.
    this._advanceCare(target);
    const buf = this._careView();

    if (cmd === CARE_CMD_RESET) {
      buf[CARE_SLOT_ACTION_FLAGS] = (buf[CARE_SLOT_ACTION_FLAGS] >>> 0) | CARE_CMD_RESET;
      const events = stepCareBuffer(buf, 0);
      // Reset leaves -1 sentinels; anchor the hunger timestamp at the reset
      // time so the emitted snapshot reports `target` and the persisted state
      // stays valid for `isValidState` on reload.
      buf[CARE_SLOT_HUNGER_LAST_FED_MS] = target;
      buf[CARE_SLOT_HUNGER_ELAPSED_MS] = 0;
      buf[CARE_SLOT_HUNGER_REMAINING_MS] = careDurationSlot(
        buf, CARE_SLOT_HUNGER_DURATION_MS, this._hungerDurationMs
      );
      buf[CARE_SLOT_IS_HUNGRY] = 0;
      this._syncStateFromCare();
      this._persist(this._state);
      const snapshot = this.getSnapshot(target);
      this._notify(snapshot);
      return { snapshot, events: events >>> 0 };
    }

    // Unconditional legacy semantics: write the timestamp, reset the timer.
    if (cmd === CARE_CMD_FEED) {
      const hungerDuration = careDurationSlot(buf, CARE_SLOT_HUNGER_DURATION_MS, this._hungerDurationMs);
      buf[CARE_SLOT_HUNGER_LAST_FED_MS] = target;
      buf[CARE_SLOT_HUNGER_ELAPSED_MS] = 0;
      buf[CARE_SLOT_HUNGER_REMAINING_MS] = hungerDuration;
      buf[CARE_SLOT_IS_HUNGRY] = 0;
      buf[CARE_SLOT_LAST_ACTION] = CARE_ACTION_FEED;
      buf[CARE_SLOT_LAST_ACTION_ELAPSED_MS] = target;
      buf[CARE_SLOT_FEED_COUNT] = buf[CARE_SLOT_FEED_COUNT] + 1;
      buf[CARE_SLOT_FEED_FLASH_TIMER_MS] = CARE_FEED_FLASH_MS;
      buf[CARE_SLOT_UI_TOAST_KIND] = CARE_TOAST_FED;
    } else if (cmd === CARE_CMD_GROOM) {
      const groomingDuration = careDurationSlot(buf, CARE_SLOT_GROOMING_DURATION_MS, DEFAULT_GROOMING_DURATION_MS);
      buf[CARE_SLOT_GROOMING_LAST_GROOMED_MS] = target;
      buf[CARE_SLOT_GROOMING_ELAPSED_MS] = 0;
      buf[CARE_SLOT_GROOMING_REMAINING_MS] = groomingDuration;
      buf[CARE_SLOT_NEEDS_GROOMING] = 0;
      buf[CARE_SLOT_LAST_ACTION] = CARE_ACTION_GROOM;
      buf[CARE_SLOT_LAST_ACTION_ELAPSED_MS] = target;
      buf[CARE_SLOT_GROOM_COUNT] = buf[CARE_SLOT_GROOM_COUNT] + 1;
      buf[CARE_SLOT_GROOM_FLASH_TIMER_MS] = CARE_GROOM_FLASH_MS;
      buf[CARE_SLOT_UI_TOAST_KIND] = CARE_TOAST_GROOMED;
    } else if (cmd === CARE_CMD_REST) {
      const tirednessDuration = careDurationSlot(buf, CARE_SLOT_TIREDNESS_DURATION_MS, DEFAULT_TIREDNESS_DURATION_MS);
      buf[CARE_SLOT_TIREDNESS_LAST_RESTED_MS] = target;
      buf[CARE_SLOT_TIREDNESS_ELAPSED_MS] = 0;
      buf[CARE_SLOT_TIREDNESS_REMAINING_MS] = tirednessDuration;
      buf[CARE_SLOT_IS_TIRED] = 0;
      buf[CARE_SLOT_LAST_ACTION] = CARE_ACTION_REST;
      buf[CARE_SLOT_LAST_ACTION_ELAPSED_MS] = target;
      buf[CARE_SLOT_REST_COUNT] = buf[CARE_SLOT_REST_COUNT] + 1;
      buf[CARE_SLOT_REST_FLASH_TIMER_MS] = CARE_REST_FLASH_MS;
      buf[CARE_SLOT_UI_TOAST_KIND] = CARE_TOAST_RESTED;
    }

    // Advance timers by zero so the Wasm authority recomputes flags/events.
    const events = stepCareBuffer(buf, 0);
    this._syncStateFromCare();
    this._persist(this._state);
    const snapshot = this.getSnapshot(target);
    this._notify(snapshot);
    return { snapshot, events: events >>> 0 };
  }

  /**
   * @returns {DogState}
   */
  _load() {
    let raw = null;
    try {
      if (this._storage && typeof this._storage.getItem === 'function') {
        raw = this._storage.getItem(this._storageKey);
      }
    } catch {
      raw = null;
    }

    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (isValidState(parsed)) {
          const durationMs = parsed.needs.hunger.durationMs;
          if (typeof durationMs !== 'number' ||
              !Number.isFinite(durationMs) ||
              durationMs <= 0) {
            // Invalid duration: reset to a clean initial state and persist it.
            const initial = createInitialDogState(this._now(), this._hungerDurationMs);
            this._persist(initial);
            return initial;
          }
          // Strip any stale persisted derived boolean mirrors: they must
          // always be derived from timestamps/durationMs, never trusted
          // from storage.
          if (parsed.needs.hunger &&
              Object.prototype.hasOwnProperty.call(parsed.needs.hunger, 'isHungry')) {
            delete parsed.needs.hunger.isHungry;
          }
          if (parsed.needs.grooming &&
              Object.prototype.hasOwnProperty.call(parsed.needs.grooming, 'needsGrooming')) {
            delete parsed.needs.grooming.needsGrooming;
          }
          if (parsed.needs.tiredness &&
              Object.prototype.hasOwnProperty.call(parsed.needs.tiredness, 'isTired')) {
            delete parsed.needs.tiredness.isTired;
          }
          return backfillNeeds(parsed);
        }
      } catch {
        // Corrupt JSON: fall through to reset.
      }
    }

    const initial = createInitialDogState(this._now(), this._hungerDurationMs);
    this._persist(initial);
    return initial;
  }

  /**
   * @param {DogState} state
   * @returns {void}
   */
  _persist(state) {
    try {
      if (this._storage && typeof this._storage.setItem === 'function') {
        this._storage.setItem(this._storageKey, JSON.stringify(state));
      }
    } catch {
      // Quota / security errors must not crash the store.
    }
  }

  /**
   * @param {DogStateSnapshot} snapshot
   * @returns {void}
   */
  _notify(snapshot) {
    for (const listener of Array.from(this._listeners)) {
      try {
        listener(snapshot);
      } catch {
        // Listener errors must not break other listeners.
      }
    }
  }

  /**
   * @param {number} [nowMs]
   * @returns {HungerSnapshot}
   */
  getHunger(nowMs = this._now()) {
    this._advanceCare(nowMs);
    const buf = this._careView();
    const lastFedRaw = buf[CARE_SLOT_HUNGER_LAST_FED_MS];
    const lastFedAt = lastFedRaw < 0 ? 0 : lastFedRaw;
    const durationMs = buf[CARE_SLOT_HUNGER_DURATION_MS];
    const elapsedMs = Math.max(0, buf[CARE_SLOT_HUNGER_ELAPSED_MS]);
    const remainingMs = Math.max(0, buf[CARE_SLOT_HUNGER_REMAINING_MS]);
    const hungryAt = lastFedAt + durationMs;
    const isHungry = buf[CARE_SLOT_IS_HUNGRY] > 0.5;
    return { lastFedAt, durationMs, elapsedMs, remainingMs, hungryAt, isHungry };
  }

  /**
   * @param {number} [_nowMs]
   * @returns {DogStateSnapshot}
   */
  getSnapshot(_nowMs = this._now()) {
    // Read the care buffer directly (no re-advance) so a snapshot taken right
    // after an action reflects the timestamp just written.
    const buf = this._careView();
    const lastFedRaw = buf[CARE_SLOT_HUNGER_LAST_FED_MS];
    const lastFedAt = lastFedRaw < 0 ? 0 : lastFedRaw;
    const durationMs = buf[CARE_SLOT_HUNGER_DURATION_MS];
    const elapsedMs = Math.max(0, buf[CARE_SLOT_HUNGER_ELAPSED_MS]);
    const remainingMs = Math.max(0, buf[CARE_SLOT_HUNGER_REMAINING_MS]);
    const hunger = {
      lastFedAt,
      durationMs,
      elapsedMs,
      remainingMs,
      hungryAt: lastFedAt + durationMs,
      isHungry: buf[CARE_SLOT_IS_HUNGRY] > 0.5
    };
    return {
      version: 1,
      needs: {
        ...this._state.needs,
        hunger: {
          ...this._state.needs.hunger,
          ...hunger
        }
      }
    };
  }

  /**
   * @param {number} [nowMs]
   * @returns {boolean} True when the dog is hungry.
   */
  isHungry(nowMs = this._now()) {
    return this.getHunger(nowMs).isHungry;
  }

  // Read-only selector: true when the dog is hungry.
  /**
   * @param {number} [nowMs]
   * @returns {boolean} True when the dog is hungry.
   */
  selectIsHungry(nowMs = this._now()) {
    return this.getHunger(nowMs).isHungry;
  }

  /**
   * @param {number} [nowMs]
   * @returns {GroomingSnapshot}
   */
  getGrooming(nowMs = this._now()) {
    this._advanceCare(nowMs);
    const buf = this._careView();
    const lastRaw = buf[CARE_SLOT_GROOMING_LAST_GROOMED_MS];
    const lastGroomedAt = lastRaw < 0 ? null : lastRaw;
    const durationMs = buf[CARE_SLOT_GROOMING_DURATION_MS];
    const needsGrooming = buf[CARE_SLOT_NEEDS_GROOMING] > 0.5;
    const elapsedMs = lastGroomedAt === null ? null : Math.max(0, buf[CARE_SLOT_GROOMING_ELAPSED_MS]);
    const remainingMs = lastGroomedAt === null ? 0 : Math.max(0, buf[CARE_SLOT_GROOMING_REMAINING_MS]);
    return { lastGroomedAt, durationMs, elapsedMs, remainingMs, needsGrooming };
  }

  /**
   * @param {number} [nowMs]
   * @returns {boolean} True when the dog needs grooming.
   */
  needsGrooming(nowMs = this._now()) {
    return this.getGrooming(nowMs).needsGrooming;
  }

  // Read-only selector: true when the dog needs grooming.
  /**
   * @param {number} [nowMs]
   * @returns {boolean} True when the dog needs grooming.
   */
  selectNeedsGrooming(nowMs = this._now()) {
    return this.getGrooming(nowMs).needsGrooming;
  }

  /**
   * @param {number} [nowMs]
   * @returns {TirednessSnapshot}
   */
  getTiredness(nowMs = this._now()) {
    this._advanceCare(nowMs);
    const buf = this._careView();
    const lastRaw = buf[CARE_SLOT_TIREDNESS_LAST_RESTED_MS];
    const lastRestedAt = lastRaw < 0 ? null : lastRaw;
    const durationMs = buf[CARE_SLOT_TIREDNESS_DURATION_MS];
    const isTired = buf[CARE_SLOT_IS_TIRED] > 0.5;
    const elapsedMs = lastRestedAt === null ? null : Math.max(0, buf[CARE_SLOT_TIREDNESS_ELAPSED_MS]);
    const remainingMs = lastRestedAt === null ? 0 : Math.max(0, buf[CARE_SLOT_TIREDNESS_REMAINING_MS]);
    return { lastRestedAt, durationMs, elapsedMs, remainingMs, isTired };
  }

  /**
   * @param {number} [nowMs]
   * @returns {boolean} True when the dog is tired.
   */
  isTired(nowMs = this._now()) {
    return this.getTiredness(nowMs).isTired;
  }

  // Read-only selector: true when the dog is tired.
  /**
   * @param {number} [nowMs]
   * @returns {boolean} True when the dog is tired.
   */
  selectIsTired(nowMs = this._now()) {
    return this.getTiredness(nowMs).isTired;
  }

  // Snapshot of all needs with derived flags. Never persisted.
  /**
   * @param {number} [nowMs]
   * @returns {NeedsSnapshot}
   */
  getNeeds(nowMs = this._now()) {
    return {
      hunger: this.getHunger(nowMs),
      grooming: this.getGrooming(nowMs),
      tiredness: this.getTiredness(nowMs)
    };
  }

  /**
   * @param {number} [nowMs]
   * @returns {DogStateSnapshot}
   */
  feed(nowMs = this._now()) {
    return this._issueCommand(CARE_CMD_FEED, nowMs).snapshot;
  }

  /**
   * @param {number} [nowMs]
   * @returns {DogStateSnapshot}
   */
  groom(nowMs = this._now()) {
    return this._issueCommand(CARE_CMD_GROOM, nowMs).snapshot;
  }

  /**
   * @param {number} [nowMs]
   * @returns {DogStateSnapshot}
   */
  rest(nowMs = this._now()) {
    return this._issueCommand(CARE_CMD_REST, nowMs).snapshot;
  }

  /**
   * @param {number} [nowMs]
   * @returns {DogStateSnapshot}
   */
  reset(nowMs = this._now()) {
    return this._issueCommand(CARE_CMD_RESET, nowMs).snapshot;
  }

  // --- Care buffer accessors (for hosts that need events / raw slots) ------

  /**
   * Returns a copy of the current 32-slot care buffer.
   * @returns {Float32Array}
   */
  getCareBuffer() {
    return new Float32Array(this._careView());
  }

  /**
   * Returns the last event bitmask produced by a care step.
   * @returns {number}
   */
  getLastCareEvents() {
    return this._careView()[CARE_SLOT_EVENT_BITMASK] >>> 0;
  }

  /**
   * Returns the current UI toast kind (see CARE_TOAST_*).
   * @returns {number}
   */
  getToastKind() {
    return this._careView()[CARE_SLOT_UI_TOAST_KIND] | 0;
  }

  /**
   * Returns the current rejection kind (see CARE_REJECTION_*).
   * @returns {number}
   */
  getRejectionKind() {
    return this._careView()[CARE_SLOT_REJECTION_KIND] | 0;
  }

  /**
   * Subscribes to state snapshots.
   * @param {DogStateListener} listener
   * @returns {() => void} Unsubscribe function.
   */
  subscribe(listener) {
    if (typeof listener !== 'function') {
      return () => {};
    }
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }
}

if (typeof globalThis !== 'undefined') {
  const g = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (globalThis));
  g.DogStateStore = DogStateStore;
  g.createInitialDogState = createInitialDogState;
  g.DOG_STATE_STORAGE_KEY = DOG_STATE_STORAGE_KEY;
  g.DEFAULT_HUNGER_DURATION_MS = DEFAULT_HUNGER_DURATION_MS;
  g.DEFAULT_GROOMING_DURATION_MS = DEFAULT_GROOMING_DURATION_MS;
  g.DEFAULT_TIREDNESS_DURATION_MS = DEFAULT_TIREDNESS_DURATION_MS;
  g.DEFAULT_HUNGRY_ANIMATION_INTERVAL_MS = DEFAULT_HUNGRY_ANIMATION_INTERVAL_MS;
  g.CARE_BUFFER_SLOTS = CARE_BUFFER_SLOTS;
  g.CARE_MAX_CHUNKED_ADVANCE_MS = CARE_MAX_CHUNKED_ADVANCE_MS;
  g.CARE_CMD_FEED = CARE_CMD_FEED;
  g.CARE_CMD_GROOM = CARE_CMD_GROOM;
  g.CARE_CMD_REST = CARE_CMD_REST;
  g.CARE_CMD_RESET = CARE_CMD_RESET;
  g.stepCareBuffer = stepCareBuffer;
  g.stepCareBufferJs = stepCareBufferJs;
  g.resolveCareBufferView = resolveCareBufferView;
}
