/* @ts-self-types="./dog_walker_core.d.ts" */

export class WasmWorldSim {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmWorldSimFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmworldsim_free(ptr, 0);
    }
    /**
     * Length of the ball simulation buffer in f32 slots.
     * @returns {number}
     */
    ball_buffer_len() {
        const ret = wasm.wasmworldsim_ball_buffer_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Pointer to the persistent zeroed ball simulation buffer.
     * @returns {number}
     */
    ball_buffer_ptr() {
        const ret = wasm.wasmworldsim_ball_buffer_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Ball event bitmask from the last ball step.
     * @returns {number}
     */
    ball_event_bitmask() {
        const ret = wasm.wasmworldsim_ball_event_bitmask(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Length of the care simulation buffer in f32 slots.
     * @returns {number}
     */
    care_buffer_len() {
        const ret = wasm.wasmworldsim_care_buffer_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Pointer to the persistent zeroed care simulation buffer.
     * @returns {number}
     */
    care_buffer_ptr() {
        const ret = wasm.wasmworldsim_care_buffer_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Care event bitmask from the last care step.
     * @returns {number}
     */
    care_event_bitmask() {
        const ret = wasm.wasmworldsim_care_event_bitmask(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Length of the dog simulation buffer in f32 slots.
     * @returns {number}
     */
    dog_buffer_len() {
        const ret = wasm.wasmworldsim_dog_buffer_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Pointer to the persistent zeroed dog simulation buffer (128 f32 slots).
     * @returns {number}
     */
    dog_buffer_ptr() {
        const ret = wasm.wasmworldsim_dog_buffer_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Dog event bitmask from the last dog step (combined utility-AI and
     * leash-needs events).
     * @returns {number}
     */
    dog_event_bitmask() {
        const ret = wasm.wasmworldsim_dog_event_bitmask(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @param {number} world_width
     * @param {number} world_height
     */
    constructor(world_width, world_height) {
        const ret = wasm.wasmworldsim_new(world_width, world_height);
        this.__wbg_ptr = ret;
        WasmWorldSimFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * Length of each NPC simulation buffer in f32 slots.
     * @returns {number}
     */
    npc_buffer_len() {
        const ret = wasm.wasmworldsim_npc_buffer_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Pointer to the persistent zeroed NPC simulation buffer for `slot`.
     * Returns null when `slot` is out of range.
     * @param {number} slot
     * @returns {number}
     */
    npc_buffer_ptr(slot) {
        const ret = wasm.wasmworldsim_npc_buffer_ptr(this.__wbg_ptr, slot);
        return ret >>> 0;
    }
    /**
     * NPC event bitmask for `slot`, or `0` when `slot` is out of range.
     * @param {number} slot
     * @returns {number}
     */
    npc_event_bitmask(slot) {
        const ret = wasm.wasmworldsim_npc_event_bitmask(this.__wbg_ptr, slot);
        return ret >>> 0;
    }
    /**
     * Length of the owner simulation buffer in f32 slots.
     * @returns {number}
     */
    owner_buffer_len() {
        const ret = wasm.wasmworldsim_owner_buffer_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Pointer to the persistent zeroed owner simulation buffer.
     * @returns {number}
     */
    owner_buffer_ptr() {
        const ret = wasm.wasmworldsim_owner_buffer_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Owner event bitmask from the last owner step.
     * @returns {number}
     */
    owner_event_bitmask() {
        const ret = wasm.wasmworldsim_owner_event_bitmask(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @param {number} x
     * @param {number} y
     * @param {number} radius
     * @returns {Float64Array}
     */
    resolve_collision(x, y, radius) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16) >>> 0;
            wasm.wasmworldsim_resolve_collision(retptr, this.__wbg_ptr, x, y, radius);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var v1 = getArrayF64FromWasm0(r0, r1).slice();
            wasm.__wbindgen_export(r0, r1 * 8, 8);
            return v1;
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * Exact port of `Field.resolveCircleCollision` (56px perimeter, trees/benches/bins/tower/rocks).
     * @param {number} x
     * @param {number} y
     * @param {number} radius
     * @returns {Float64Array}
     */
    resolve_field_collision(x, y, radius) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16) >>> 0;
            wasm.wasmworldsim_resolve_field_collision(retptr, this.__wbg_ptr, x, y, radius);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var v1 = getArrayF64FromWasm0(r0, r1).slice();
            wasm.__wbindgen_export(r0, r1 * 8, 8);
            return v1;
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * @param {Float64Array | number[]} waypoints_flat
     * @param {number} speed
     * @param {number} spawn_time
     * @param {number} now
     * @returns {Float64Array}
     */
    sample_npc(waypoints_flat, speed, spawn_time, now) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16) >>> 0;
            const val2 = +speed;
            const val3 = +spawn_time;
            const val4 = +now;
            const ptr0 = passArrayF64ToWasm0(waypoints_flat, wasm.__wbindgen_export2);
            const len0 = WASM_VECTOR_LEN;
            wasm.wasmworldsim_sample_npc(retptr, this.__wbg_ptr, ptr0, len0, val2, val3, val4);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var v5 = getArrayF64FromWasm0(r0, r1).slice();
            wasm.__wbindgen_export(r0, r1 * 8, 8);
            return v5;
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * Exact in-progress NPC path sample (see `npc_sim::sample_path_exact`).
     * Returns [x, y, vx, vy, angle, hasAngle(0/1)].
     * @param {Float64Array | number[]} waypoints_flat
     * @param {number} speed
     * @param {number} distance
     * @returns {Float64Array}
     */
    sample_npc_path(waypoints_flat, speed, distance) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16) >>> 0;
            const val2 = +speed;
            const val3 = +distance;
            const ptr0 = passArrayF64ToWasm0(waypoints_flat, wasm.__wbindgen_export2);
            const len0 = WASM_VECTOR_LEN;
            wasm.wasmworldsim_sample_npc_path(retptr, this.__wbg_ptr, ptr0, len0, val2, val3);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var v4 = getArrayF64FromWasm0(r0, r1).slice();
            wasm.__wbindgen_export(r0, r1 * 8, 8);
            return v4;
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * @param {string} colliders_json
     */
    set_colliders(colliders_json) {
        const ptr0 = passStringToWasm0(colliders_json, wasm.__wbindgen_export2, wasm.__wbindgen_export3);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmworldsim_set_colliders(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * Register an NPC path for `slot`. Copies up to 32 `(x, y)` pairs from
     * `flat_xy` (interleaved x, y) and stores the phrase count. Out-of-range
     * slots are ignored without mutating state.
     * @param {number} slot
     * @param {Float32Array | number[]} flat_xy
     * @param {number} phrase_count
     */
    set_npc_path(slot, flat_xy, phrase_count) {
        const val2 = +slot;
        const val3 = +phrase_count;
        const ptr0 = passArrayF32ToWasm0(flat_xy, wasm.__wbindgen_export2);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmworldsim_set_npc_path(this.__wbg_ptr, val2, ptr0, len0, val3);
    }
    /**
     * Replace the owner warp gate list from a packed `f32` array.
     *
     * The array is a sequence of 5-float groups `[id, target_zone_id, x, y,
     * radius]`. `id` and `target_zone_id` must be finite integers in
     * `0..=65535`; `x` and `y` must be finite; `radius` must be finite and
     * `> 0.0`. Invalid input (bad length, non-finite values, out-of-range
     * ids, non-positive radius) or more than `MAX_OWNER_WARP_GATES` gates
     * clears the list and returns `0`. On success returns the number of
     * gates stored.
     * @param {Float32Array | number[]} packed
     * @returns {number}
     */
    set_owner_warp_gates(packed) {
        const ptr0 = passArrayF32ToWasm0(packed, wasm.__wbindgen_export2);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmworldsim_set_owner_warp_gates(this.__wbg_ptr, ptr0, len0);
        return ret >>> 0;
    }
    /**
     * Replace the exact field obstacle set (JSON array of
     * `{"kind":"circle","x","y","r"}` / `{"kind":"rect","x","y","hw","hh"}`), in the same order as
     * `Field.resolveCircleCollision` applies them.
     * @param {string} obstacles_json
     * @returns {boolean}
     */
    set_world_obstacles(obstacles_json) {
        const ptr0 = passStringToWasm0(obstacles_json, wasm.__wbindgen_export2, wasm.__wbindgen_export3);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmworldsim_set_world_obstacles(this.__wbg_ptr, ptr0, len0);
        return ret !== 0;
    }
    /**
     * Advance every domain buffer in the locked order: care, owner, ball,
     * NPC slots `0..MAX_PARK_NPCS`, dog utility AI, dog leash needs.
     *
     * Returns a summary bitset:
     * - bit 0: owner event
     * - bit 1: care event
     * - bit 2: ball event
     * - bit 3: any NPC event
     * - bit 4: dog event (utility AI or leash needs)
     * - bits 5..63: zero
     * @param {number} dt_s
     * @returns {bigint}
     */
    step_all_buffers(dt_s) {
        const ret = wasm.wasmworldsim_step_all_buffers(this.__wbg_ptr, dt_s);
        return BigInt.asUintN(64, ret);
    }
    /**
     * @param {number} dt
     * @returns {Float64Array}
     */
    step_ball(dt) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16) >>> 0;
            wasm.wasmworldsim_step_ball(retptr, this.__wbg_ptr, dt);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var v1 = getArrayF64FromWasm0(r0, r1).slice();
            wasm.__wbindgen_export(r0, r1 * 8, 8);
            return v1;
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * Advance the ball buffer by one tick. Returns the ball event bitmask.
     * @param {number} dt_s
     * @returns {number}
     */
    step_ball_buffer(dt_s) {
        const ret = wasm.wasmworldsim_step_ball_buffer(this.__wbg_ptr, dt_s);
        return ret >>> 0;
    }
    /**
     * Advance the care buffer by one tick. Returns the care event bitmask.
     * @param {number} dt_ms
     * @returns {number}
     */
    step_care_buffer(dt_ms) {
        const ret = wasm.wasmworldsim_step_care_buffer(this.__wbg_ptr, dt_ms);
        return ret >>> 0;
    }
    /**
     * Advance the persistent dog simulation buffer by one tick.
     *
     * Orchestrates need resolution, leash slot, utility AI, movement
     * integration, and leash/owner constraints. The buffer is mutated in
     * place; this path never returns a `Vec<f64>`.
     */
    step_dog_buffer() {
        wasm.wasmworldsim_step_dog_buffer(this.__wbg_ptr);
    }
    /**
     * Advance the dog leash/needs pipeline by one tick. Returns the leash
     * event bitmask.
     * @param {number} dt_s
     * @returns {number}
     */
    step_dog_leash_needs(dt_s) {
        const ret = wasm.wasmworldsim_step_dog_leash_needs(this.__wbg_ptr, dt_s);
        return ret >>> 0;
    }
    /**
     * Advance the dog utility AI by one tick. Returns the dog event bitmask.
     * @param {number} dt_s
     * @returns {number}
     */
    step_dog_utility_ai(dt_s) {
        const ret = wasm.wasmworldsim_step_dog_utility_ai(this.__wbg_ptr, dt_s);
        return ret >>> 0;
    }
    /**
     * Ear spring integration towards JS-computed targets. Returns [lAngle, lVel, rAngle, rVel].
     * @param {number} left_angle
     * @param {number} left_v
     * @param {number} right_angle
     * @param {number} right_v
     * @param {number} target_left
     * @param {number} target_right
     * @param {number} spring_k
     * @param {number} spring_damp
     * @param {number} dt
     * @returns {Float64Array}
     */
    step_ear_targets(left_angle, left_v, right_angle, right_v, target_left, target_right, spring_k, spring_damp, dt) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16) >>> 0;
            wasm.wasmworldsim_step_ear_targets(retptr, this.__wbg_ptr, left_angle, left_v, right_angle, right_v, target_left, target_right, spring_k, spring_damp, dt);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var v1 = getArrayF64FromWasm0(r0, r1).slice();
            wasm.__wbindgen_export(r0, r1 * 8, 8);
            return v1;
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * @param {number} left_angle
     * @param {number} left_v
     * @param {number} right_angle
     * @param {number} right_v
     * @param {number} dog_vx
     * @param {number} dog_vy
     * @param {number} dog_angle
     * @param {number} dt
     * @returns {Float64Array}
     */
    step_ears(left_angle, left_v, right_angle, right_v, dog_vx, dog_vy, dog_angle, dt) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16) >>> 0;
            wasm.wasmworldsim_step_ears(retptr, this.__wbg_ptr, left_angle, left_v, right_angle, right_v, dog_vx, dog_vy, dog_angle, dt);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var v1 = getArrayF64FromWasm0(r0, r1).slice();
            wasm.__wbindgen_export(r0, r1 * 8, 8);
            return v1;
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * @param {number} dog_x
     * @param {number} dog_y
     * @param {number} dog_vx
     * @param {number} dog_vy
     * @param {number} owner_x
     * @param {number} owner_y
     * @param {number} max_length
     * @param {number} stiffness
     * @param {number} damping
     * @param {number} dt
     * @returns {Float64Array}
     */
    step_leash(dog_x, dog_y, dog_vx, dog_vy, owner_x, owner_y, max_length, stiffness, damping, dt) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16) >>> 0;
            wasm.wasmworldsim_step_leash(retptr, this.__wbg_ptr, dog_x, dog_y, dog_vx, dog_vy, owner_x, owner_y, max_length, stiffness, damping, dt);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var v1 = getArrayF64FromWasm0(r0, r1).slice();
            wasm.__wbindgen_export(r0, r1 * 8, 8);
            return v1;
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * Advance the NPC buffer for `slot` by one tick. Returns the NPC event
     * bitmask, or `0` when `slot` is out of range.
     * @param {number} slot
     * @param {number} dt_s
     * @returns {number}
     */
    step_npc_buffer(slot, dt_s) {
        const ret = wasm.wasmworldsim_step_npc_buffer(this.__wbg_ptr, slot, dt_s);
        return ret >>> 0;
    }
    /**
     * Advance the owner buffer by one tick. Returns the owner event bitmask.
     * @param {number} dt_s
     * @returns {number}
     */
    step_owner_buffer(dt_s) {
        const ret = wasm.wasmworldsim_step_owner_buffer(this.__wbg_ptr, dt_s);
        return ret >>> 0;
    }
    /**
     * Stateless TennisBall step (matches `toy.js`). `state` = [x, y, z, vx, vy, vz].
     * Returns [x, y, z, vx, vy, vz]. Independent of the single internal `ball`.
     * @param {number} x
     * @param {number} y
     * @param {number} z
     * @param {number} vx
     * @param {number} vy
     * @param {number} vz
     * @param {number} dt
     * @param {number} world_w
     * @param {number} world_h
     * @returns {Float64Array}
     */
    step_toy_ball(x, y, z, vx, vy, vz, dt, world_w, world_h) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16) >>> 0;
            wasm.wasmworldsim_step_toy_ball(retptr, this.__wbg_ptr, x, y, z, vx, vy, vz, dt, world_w, world_h);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var v1 = getArrayF64FromWasm0(r0, r1).slice();
            wasm.__wbindgen_export(r0, r1 * 8, 8);
            return v1;
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * @param {number} start_x
     * @param {number} start_y
     * @param {number} target_x
     * @param {number} target_y
     * @param {number} power
     */
    throw_ball(start_x, start_y, target_x, target_y, power) {
        wasm.wasmworldsim_throw_ball(this.__wbg_ptr, start_x, start_y, target_x, target_y, power);
    }
}
if (Symbol.dispose) WasmWorldSim.prototype[Symbol.dispose] = WasmWorldSim.prototype.free;
function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbg___wbindgen_throw_4c88d8bf264fd984: function(arg0, arg1) {
            throw new Error(getStringFromWasm0(arg0, arg1));
        },
        __wbindgen_init_externref_table: function() {
            const table = wasm.__wbindgen_externrefs;
            table.set(0, undefined);
            table.set(1024, undefined);
            table.set(1025, null);
            table.set(1026, true);
            table.set(1027, false);
        },
    };
    return {
        __proto__: null,
        "./dog_walker_core_bg.js": import0,
    };
}

const WasmWorldSimFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmworldsim_free(ptr, 1));

function getArrayF64FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getFloat64ArrayMemory0().subarray(ptr / 8, ptr / 8 + len);
}

let cachedDataViewMemory0 = null;
function getDataViewMemory0() {
    if (cachedDataViewMemory0 === null || cachedDataViewMemory0.buffer.detached === true || (cachedDataViewMemory0.buffer.detached === undefined && cachedDataViewMemory0.buffer !== wasm.memory.buffer)) {
        cachedDataViewMemory0 = new DataView(wasm.memory.buffer);
    }
    return cachedDataViewMemory0;
}

let cachedFloat32ArrayMemory0 = null;
function getFloat32ArrayMemory0() {
    if (cachedFloat32ArrayMemory0 === null || cachedFloat32ArrayMemory0.byteLength === 0) {
        cachedFloat32ArrayMemory0 = new Float32Array(wasm.memory.buffer);
    }
    return cachedFloat32ArrayMemory0;
}

let cachedFloat64ArrayMemory0 = null;
function getFloat64ArrayMemory0() {
    if (cachedFloat64ArrayMemory0 === null || cachedFloat64ArrayMemory0.byteLength === 0) {
        cachedFloat64ArrayMemory0 = new Float64Array(wasm.memory.buffer);
    }
    return cachedFloat64ArrayMemory0;
}

function getStringFromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return decodeText(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

function passArrayF32ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 4, 4) >>> 0;
    getFloat32ArrayMemory0().set(arg, ptr / 4);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passArrayF64ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 8, 8) >>> 0;
    getFloat64ArrayMemory0().set(arg, ptr / 8);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passStringToWasm0(arg, malloc, realloc) {
    if (realloc === undefined) {
        const buf = cachedTextEncoder.encode(arg);
        const ptr = malloc(buf.length, 1) >>> 0;
        getUint8ArrayMemory0().subarray(ptr, ptr + buf.length).set(buf);
        WASM_VECTOR_LEN = buf.length;
        return ptr;
    }

    let len = arg.length;
    let ptr = malloc(len, 1) >>> 0;

    const mem = getUint8ArrayMemory0();

    let offset = 0;

    for (; offset < len; offset++) {
        const code = arg.charCodeAt(offset);
        if (code > 0x7F) break;
        mem[ptr + offset] = code;
    }
    if (offset !== len) {
        if (offset !== 0) {
            arg = arg.slice(offset);
        }
        ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
        const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
        const ret = cachedTextEncoder.encodeInto(arg, view);

        offset += ret.written;
        ptr = realloc(ptr, len, offset, 1) >>> 0;
    }

    WASM_VECTOR_LEN = offset;
    return ptr;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
cachedTextDecoder.decode();
const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(bytes) {
    numBytesDecoded += bytes.length;
    if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
        cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
        cachedTextDecoder.decode();
        numBytesDecoded = bytes.length;
    }
    return cachedTextDecoder.decode(bytes);
}

const cachedTextEncoder = new TextEncoder();

if (!('encodeInto' in cachedTextEncoder)) {
    cachedTextEncoder.encodeInto = function (arg, view) {
        const buf = cachedTextEncoder.encode(arg);
        view.set(buf);
        return {
            read: arg.length,
            written: buf.length
        };
    };
}

let WASM_VECTOR_LEN = 0;

let wasmModule, wasmInstance, wasm;
function __wbg_finalize_init(instance, module) {
    wasmInstance = instance;
    wasm = instance.exports;
    wasmModule = module;
    cachedDataViewMemory0 = null;
    cachedFloat32ArrayMemory0 = null;
    cachedFloat64ArrayMemory0 = null;
    cachedUint8ArrayMemory0 = null;
    wasm.__wbindgen_start();
    return wasm;
}

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (!module.ok) {
            throw new Error(`failed to fetch Wasm: ${module.status} ${module.statusText} fetching '${module.url}'`);
        }

        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = expectedResponseType(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else { throw e; }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }

    function expectedResponseType(type) {
        switch (type) {
            case 'basic': case 'cors': case 'default': return true;
        }
        return false;
    }
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (module !== undefined) {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

let __wbg_init_promise;
async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;
    if (__wbg_init_promise === undefined) {
        __wbg_init_promise = __wbg_init_once(module_or_path);
        __wbg_init_promise.catch(() => { __wbg_init_promise = undefined; });
    }
    return __wbg_init_promise;
}

async function __wbg_init_once(module_or_path) {

    if (module_or_path !== undefined) {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (module_or_path === undefined) {
        module_or_path = new URL('dog_walker_core_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync, __wbg_init as default };
