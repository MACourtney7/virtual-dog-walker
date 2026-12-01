// Contract constants mirrored from the Rust core.
// These MUST stay in sync with the Rust contract values; the parity test
// in test/contracts/wasm_constants_parity.test.mjs enforces this.

export const DOG_BUF_PACK_PLAY_STATE = 92;
export const DOG_BUF_PACK_PLAY_TIMER = 93;
export const DOG_BUF_PACK_PLAY_PARTNER_ID = 94;

export const DOG_EVENT_PACK_PLAY_STARTED = 1 << 26;
export const DOG_EVENT_PACK_PLAY_BROKEN = 1 << 27;
