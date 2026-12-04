// @ts-check
/**
 * Contract-only schema for the stray debug trigger.
 *
 * This module is metadata only: it declares the shape of the stray debug
 * contract and exposes a frozen runtime schema object for contract tests.
 * It intentionally contains no gameplay, input, lifecycle, or debug-trigger
 * behavior.
 *
 * The full debug trigger expression is `window.__vdwDebug.triggerStray`.
 * The `triggerStrayPath` property below stores only the path suffix
 * (`__vdwDebug.triggerStray`), not the `window.` prefix.
 */

/**
 * @typedef {Object} WasmConstants
 * @property {number} dogStateStray The dog state id for the stray state.
 */

/**
 * @typedef {Object} StrayDebugContract
 * @property {number} dogStateStray Dog state id that represents the stray state.
 * @property {string} triggerStrayPath Path suffix of the debug trigger
 *   (`__vdwDebug.triggerStray`); the full expression is
 *   `window.__vdwDebug.triggerStray`.
 * @property {string} shortcut Keyboard shortcut that triggers the stray debug path.
 */

/** @type {StrayDebugContract} */
export const STRAY_DEBUG_CONTRACT = Object.freeze({
  dogStateStray: 8,
  triggerStrayPath: '__vdwDebug.triggerStray',
  shortcut: 'Shift+KeyS',
});
