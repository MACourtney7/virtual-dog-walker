//! Dog utility AI: utility scoring, steering composition, and micro-expression
//! integration.
//!
//! Public APIs are allocation free. All mutable state lives in the fixed-size
//! [`DogSimBuffer`] slot array (see `dog_contract`).

use crate::collision::WorldObstacle;
use crate::dog_contract::*;
use crate::dog_leash_needs::compute_leash_slot;
use crate::math::Mulberry32;

// ---------------------------------------------------------------------------
// Utility identifiers
// ---------------------------------------------------------------------------

pub const UTIL_HEEL_FOLLOW: u32 = 0;
pub const UTIL_FETCH_BALL: u32 = 1;
pub const UTIL_RECALL: u32 = 2;
pub const UTIL_ROAM_EXPLORE: u32 = 3;
pub const UTIL_SCOUT_AHEAD: u32 = 4;
pub const UTIL_LAG_AND_SNIFF: u32 = 5;
pub const UTIL_CHECK_IN: u32 = 6;
pub const UTIL_SOCIAL_GREET: u32 = 7;
pub const UTIL_PACK_PLAY: u32 = 8;
pub const UTIL_ZOOMIES: u32 = 9;
pub const UTIL_AMBIENT_REST: u32 = 10;
pub const UTIL_BARK_IMPULSE: u32 = 11;

const UTIL_COUNT: usize = 12;

// ---------------------------------------------------------------------------
// Owner spacing + scout lock constants (brief-03)
// ---------------------------------------------------------------------------

/// Radius (px) of the owner separation berth applied to heel-follow and
/// check-in utilities so the dog never crowds the owner's exact position.
pub const OWNER_BERTH_RADIUS_PX: f32 = 42.0;

/// Distance (px) at which an off-leash check-in is considered complete.
pub const CHECK_IN_COMPLETE_DISTANCE_PX: f32 = 48.0;

/// Duration (s) of the SNIFF_ROAM pause entered after a completed check-in.
pub const CHECK_IN_SNIFF_ROAM_DURATION_S: f32 = 0.75;

/// Distance (px) around the left-flank leash slot treated as "settled": no
/// catch-up boost is applied while the dog is inside this slop.
pub const HEEL_SLOT_SLOP_PX: f32 = 2.0;

/// Catch-up speed gain (px/s per px of slot error) applied on top of the
/// owner's walking speed while heeling on-leash.
pub const HEEL_CATCH_UP_GAIN_PER_PX: f32 = 4.0;

/// Maximum catch-up speed (px/s) added on top of the owner's walking speed.
pub const HEEL_CATCH_UP_MAX: f32 = 160.0;

// ---------------------------------------------------------------------------
// Screen perimeter + camera bounds constants (brief-01)
// ---------------------------------------------------------------------------

/// Activation margin (px) from each camera edge where perimeter repulsion
/// begins to push the dog back inward. Kept close to `CAMERA_BOUNDS_PAD_PX`
/// (32px) so off-leash dogs are repelled right before the hard edge without
/// interfering with normal roaming.
pub const SCREEN_PERIMETER_MARGIN_PX: f32 = 24.0;

/// Weight applied to the inward perimeter repulsion force.
pub const SCREEN_PERIMETER_WEIGHT: f32 = 1.0;

/// Padding (px) kept between the dog and the camera edges by the hard clamp.
pub const CAMERA_BOUNDS_PAD_PX: f32 = 32.0;

// ---------------------------------------------------------------------------
// Off-leash stray / run-off lifecycle constants (brief-01)
// ---------------------------------------------------------------------------

/// Window (s) over which unattended off-leash time ramps roam pressure to its
/// full value.
pub const UNATTENDED_PRESSURE_WINDOW_SECS: f32 = 10.0;

/// Roam pressure at or above which an off-leash dog may run off.
pub const STRAY_PRESSURE_THRESHOLD: f32 = 0.5;

/// Minimum curiosity required for an off-leash dog to run off.
pub const STRAY_CURIOSITY_MIN: f32 = 0.5;

/// Owner distance (px) beyond which an off-leash dog is softly tethered back
/// toward the owner.
pub const OFF_LEASH_SOFT_TETHER_RADIUS: f32 = 160.0;

/// Scale applied to the off-leash soft tether pull force.
pub const OFF_LEASH_SOFT_TETHER_FORCE_SCALE: f32 = 0.35;

/// Owner distance (px) beyond which an unattended off-leash dog is considered
/// to have run off.
pub const STRAY_TRIGGER_DISTANCE_PX: f32 = 120.0;

/// Owner distance (px) below which a straying dog is considered recovered.
pub const STRAY_RESOLVE_DISTANCE_PX: f32 = 80.0;

/// Owner distance (px) within which the unattended stray timer is reset.
pub const STRAY_ATTENDED_DISTANCE_PX: f32 = 40.0;

/// Extra roam drift (px) added at full stray pressure so unattended dogs can
/// wander beyond the base 120px orbit.
pub const STRAY_ROAM_DRIFT_PX: f32 = 60.0;

// ---------------------------------------------------------------------------
// Social proximity + sniff variety constants (brief-02)
// ---------------------------------------------------------------------------

/// Peer distance (px) within which an eligible off-leash dog receives a
/// social-proximity boost to `score_social_greet` / `score_pack_play`.
pub const SOCIAL_PEER_PROXIMITY_PX: f32 = 220.0;

/// Maximum additive social-proximity bonus applied at zero peer distance.
/// Tapers linearly to zero at [`SOCIAL_PEER_PROXIMITY_PX`].
pub const SOCIAL_PEER_BONUS_MAX: f32 = 0.45;

/// Period (s) of the deterministic off-leash sniff opportunity wave.
pub const SNIFF_OPPORTUNITY_PERIOD_S: f32 = 9.0;

/// Phase offset (rad) of the sniff opportunity wave so it does not align with
/// the existing scout/sniff waves.
pub const SNIFF_OPPORTUNITY_PHASE: f32 = 0.7;

/// Additive sniff-opportunity bonus applied at the wave peak. Sized so an
/// eligible off-leash dog periodically outranks `score_roam_explore` without
/// permanently dominating it. Kept modest so roam/explore (155 px/s) still
/// wins most of the time, preserving multi-state behavioral variety.
pub const SNIFF_OPPORTUNITY_BONUS: f32 = 0.30;

// ---------------------------------------------------------------------------
// Buffer aliases (contract indices live in `dog_contract`)
// ---------------------------------------------------------------------------

const DOG_BUF_POS_X: usize = DOG_BUF_DOG_X;
const DOG_BUF_POS_Y: usize = DOG_BUF_DOG_Y;
const DOG_BUF_VEL_X: usize = DOG_BUF_DOG_VX;
const DOG_BUF_VEL_Y: usize = DOG_BUF_DOG_VY;


const DOG_BUF_TRAIT_CURIOSITY: usize = DOG_BUF_CURIOSITY;
const DOG_BUF_TRAIT_ENERGY: usize = DOG_BUF_ENERGY;
const DOG_BUF_TRAIT_STUBBORNNESS: usize = DOG_BUF_STUBBORNNESS;
const DOG_BUF_TRAIT_LOYALTY: usize = DOG_BUF_LOYALTY;

// ---------------------------------------------------------------------------
// Input / output types
// ---------------------------------------------------------------------------

pub struct UtilityInput<'a> {
    pub buffer: &'a DogSimBuffer,
    pub combo: DiscreteCombo,
    pub traits: PersonalityTraits,
    pub obstacles: &'a [WorldObstacle],
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct UtilityOutput {
    pub active_utility_id: u32,
    pub active_utility_score: f32,
    pub steer_x: f32,
    pub steer_y: f32,
    pub desired_speed: f32,
    pub desired_gait: GaitModeId,
    pub roam_submode: RoamSubModeId,
    pub zoomie_path: ZoomiePathId,
    pub ear_target_left: f32,
    pub ear_target_right: f32,
    pub tail_wag_speed: f32,
    pub tail_angle: f32,
    pub nose_twitch: f32,
    pub events: u32,
}

// ---------------------------------------------------------------------------
// Small numeric helpers
// ---------------------------------------------------------------------------

#[inline]
fn unit(value: f32) -> f32 {
    if value.is_finite() {
        value.clamp(0.0, 1.0)
    } else {
        0.0
    }
}

#[inline]
fn finite_or(value: f32, fallback: f32) -> f32 {
    if value.is_finite() {
        value
    } else {
        fallback
    }
}

#[inline]
fn magnitude(x: f32, y: f32) -> f32 {
    let m = (x * x + y * y).sqrt();
    if m.is_finite() {
        m
    } else {
        0.0
    }
}

#[inline]
fn speed_of(buffer: &DogSimBuffer) -> f32 {
    let vx = finite_or(buffer.slots[DOG_BUF_VEL_X], 0.0);
    let vy = finite_or(buffer.slots[DOG_BUF_VEL_Y], 0.0);
    magnitude(vx, vy)
}

fn gait_from_speed(speed: f32) -> GaitModeId {
    if speed < 5.0 {
        GaitModeId::Idle
    } else if speed < 90.0 {
        GaitModeId::Walk
    } else if speed < 170.0 {
        GaitModeId::Trot
    } else {
        GaitModeId::Gallop
    }
}

#[inline]
fn gait_index(gait: GaitModeId) -> f32 {
    gait as u32 as f32
}

#[inline]
fn roam_index(submode: RoamSubModeId) -> f32 {
    submode as u32 as f32
}

#[inline]
fn zoomie_index(path: ZoomiePathId) -> f32 {
    path as u32 as f32
}

/// Camera "openness" proxy derived from the visible camera rect.
fn camera_open_space(input: &UtilityInput<'_>) -> f32 {
    let b = &input.buffer.slots;
    if finite_or(b[DOG_BUF_CAM_ACTIVE], 0.0) <= 0.5 {
        return 0.5;
    }
    let left = finite_or(b[DOG_BUF_CAM_LEFT], 0.0);
    let top = finite_or(b[DOG_BUF_CAM_TOP], 0.0);
    let right = finite_or(b[DOG_BUF_CAM_RIGHT], 0.0);
    let bottom = finite_or(b[DOG_BUF_CAM_BOTTOM], 0.0);
    if !(right > left) || !(bottom > top) {
        return 0.0;
    }
    let area = (right - left) * (bottom - top);
    if !area.is_finite() || area <= 0.0 {
        return 0.0;
    }
    unit((area / (1920.0 * 1080.0)).sqrt())
}

fn ball_active(buffer: &DogSimBuffer) -> bool {
    finite_or(buffer.slots[DOG_BUF_BALL_ACTIVE], 0.0) > 0.5
}

fn peer_count(buffer: &DogSimBuffer) -> usize {
    let n = finite_or(buffer.slots[DOG_BUF_PEER_COUNT], 0.0);
    if n <= 0.0 {
        0
    } else {
        (n as usize).min(4)
    }
}

fn npc_count(buffer: &DogSimBuffer) -> usize {
    let n = finite_or(buffer.slots[DOG_BUF_NPC_COUNT], 0.0);
    if n <= 0.0 {
        0
    } else {
        (n as usize).min(4)
    }
}

fn scent_count(buffer: &DogSimBuffer) -> usize {
    let n = finite_or(buffer.slots[DOG_BUF_SCENT_COUNT], 0.0);
    if n <= 0.0 {
        0
    } else {
        (n as usize).min(4)
    }
}

fn slot_xy(buffer: &DogSimBuffer, base_x: usize, base_y: usize, i: usize) -> (f32, f32) {
    (
        finite_or(buffer.slots[base_x + 2 * i], 0.0),
        finite_or(buffer.slots[base_y + 2 * i], 0.0),
    )
}

fn nearest_peer_distance(buffer: &DogSimBuffer, px: f32, py: f32) -> Option<f32> {
    let mut best: Option<f32> = None;
    for i in 0..peer_count(buffer) {
        let (x, y) = slot_xy(buffer, DOG_BUF_PEER0_X, DOG_BUF_PEER0_Y, i);
        let d = magnitude(px - x, py - y);
        best = Some(best.map_or(d, |value| value.min(d)));
    }
    best
}

fn nearest_npc_distance(buffer: &DogSimBuffer, px: f32, py: f32) -> Option<f32> {
    let mut best: Option<f32> = None;
    for i in 0..npc_count(buffer) {
        let (x, y) = slot_xy(buffer, DOG_BUF_NPC0_X, DOG_BUF_NPC0_Y, i);
        let d = magnitude(px - x, py - y);
        best = Some(best.map_or(d, |value| value.min(d)));
    }
    best
}

fn nearest_scent_distance(buffer: &DogSimBuffer, px: f32, py: f32) -> Option<f32> {
    let mut best: Option<f32> = None;
    for i in 0..scent_count(buffer) {
        let (x, y) = slot_xy(buffer, DOG_BUF_SCENT0_X, DOG_BUF_SCENT0_Y, i);
        let d = magnitude(px - x, py - y);
        best = Some(best.map_or(d, |value| value.min(d)));
    }
    best
}

fn nearest_company_distance(buffer: &DogSimBuffer, px: f32, py: f32) -> Option<f32> {
    match (
        nearest_peer_distance(buffer, px, py),
        nearest_npc_distance(buffer, px, py),
    ) {
        (Some(a), Some(b)) => Some(a.min(b)),
        (Some(a), None) => Some(a),
        (None, Some(b)) => Some(b),
        (None, None) => None,
    }
}

/// Additive social-proximity bonus for an eligible off-leash dog.
///
/// Returns `0.0` when the dog is on-leash, pooping, fetching, or stray, or
/// when no peer dog lies within [`SOCIAL_PEER_PROXIMITY_PX`]. Otherwise the
/// bonus tapers linearly from [`SOCIAL_PEER_BONUS_MAX`] at zero distance to
/// `0.0` at the proximity radius. Uses squared-distance comparison and
/// excludes self (the dog's own position is the reference point, so a peer
/// coincident with the dog is still a distinct slot).
fn social_peer_bonus(input: &UtilityInput<'_>, px: f32, py: f32) -> f32 {
    if input.combo.is_on_leash || input.combo.is_pooping {
        return 0.0;
    }
    // Exclude Stray and Fetch states.
    let state = slot_state(input.buffer, DOG_BUF_DOG_STATE_ID);
    if state == DogStateId::Stray as u32 || state == DogStateId::Fetch as u32 {
        return 0.0;
    }
    let radius_sq = SOCIAL_PEER_PROXIMITY_PX * SOCIAL_PEER_PROXIMITY_PX;
    let mut best_sq = f32::INFINITY;
    for i in 0..peer_count(input.buffer) {
        let (x, y) = slot_xy(input.buffer, DOG_BUF_PEER0_X, DOG_BUF_PEER0_Y, i);
        let dx = x - px;
        let dy = y - py;
        let dist_sq = dx * dx + dy * dy;
        if dist_sq.is_finite() && dist_sq < best_sq {
            best_sq = dist_sq;
        }
    }
    if !best_sq.is_finite() || best_sq >= radius_sq {
        return 0.0;
    }
    let dist = best_sq.sqrt();
    let taper = 1.0 - dist / SOCIAL_PEER_PROXIMITY_PX;
    unit(SOCIAL_PEER_BONUS_MAX * taper)
}

#[inline]
fn dog_position(buffer: &DogSimBuffer) -> (f32, f32) {
    (
        finite_or(buffer.slots[DOG_BUF_POS_X], 0.0),
        finite_or(buffer.slots[DOG_BUF_POS_Y], 0.0),
    )
}

/// Unified recall detection used by scoring, steering, and the stray timer.
///
/// A recall is active when the caller flags it, the whistle-recall command slot
/// is set, or the recall/heel latch timer is still running.
#[inline]
fn is_recall_active_raw(buffer: &DogSimBuffer, combo: DiscreteCombo) -> bool {
    combo.is_recalled
        || slot_flag(buffer, DOG_BUF_CMD_WHISTLE_RECALL)
        || finite_or(buffer.slots[DOG_BUF_RECALL_HEEL_TIMER], 0.0) > 0.0
}

#[inline]
fn is_recall_active(input: &UtilityInput<'_>) -> bool {
    is_recall_active_raw(input.buffer, input.combo)
}

/// Roam pressure in `[0.0, 1.0]` derived from curiosity and accumulated
/// unattended off-leash time. Reaches `curiosity` at
/// [`UNATTENDED_PRESSURE_WINDOW_SECS`] and is at least `0.5 * curiosity`.
#[inline]
fn roam_pressure(curiosity: f32, unattended_secs: f32) -> f32 {
    let unattended_norm = (unattended_secs / UNATTENDED_PRESSURE_WINDOW_SECS).clamp(0.0, 1.0);
    unit(curiosity * (0.5 + 0.5 * unattended_norm))
}

/// Read the persisted roam/zoomies RNG seed as a numeric `f32`-backed `u32`.
///
/// The global RNG slot keeps numeric `f32` semantics (no raw bit patterns), so
/// non-finite values sanitize to `0` instead of corrupting downstream state.
#[inline]
fn rng_read(buffer: &DogSimBuffer) -> u32 {
    let value = buffer.slots[DOG_BUF_RNG_SEED];
    if value.is_finite() && value >= 0.0 {
        value as u32
    } else {
        0
    }
}

/// Write the roam/zoomies RNG state back as a numeric `f32`.
#[inline]
fn rng_write(buffer: &mut DogSimBuffer, value: u32) {
    buffer.slots[DOG_BUF_RNG_SEED] = value as f32;
}

// ---------------------------------------------------------------------------
// Poop lifecycle (deterministic LCG + squat timer)
// ---------------------------------------------------------------------------

/// Locked poop interval bounds (seconds).
const POOP_INTERVAL_MIN_S: f32 = 150.0;
const POOP_INTERVAL_MAX_S: f32 = 240.0;
/// Locked squat duration (seconds).
const POOP_SQUAT_DURATION_S: f32 = 1.5;

/// 24-bit mask keeps the deterministic poop hash state exactly representable
/// as a finite `f32` (no NaN bit patterns, no precision loss).
const POOP_LCG_MASK: u32 = 0x00FF_FFFF;

/// Advance the deterministic poop hash with wrapping `u32` arithmetic.
///
/// The poop lifecycle is fully self-contained: it never reads or mutates the
/// shared roam/zoomies RNG seed, so the two generators cannot corrupt each
/// other and no NaN bit patterns can leak into the simulation.
#[inline]
fn lcg_next(seed: u32) -> u32 {
    seed.wrapping_mul(1_664_525)
        .wrapping_add(1_013_904_223)
        & POOP_LCG_MASK
}

/// Map a 24-bit hash seed to a next-poop time in the half-open interval
/// `[150.0, 240.0)`, normalised with `f64` for full 24-bit range fidelity.
#[inline]
fn poop_time_from_seed(seed: u32) -> f32 {
    let unit = (seed & POOP_LCG_MASK) as f64 / (POOP_LCG_MASK as f64 + 1.0);
    let interval =
        POOP_INTERVAL_MIN_S as f64 + unit * (POOP_INTERVAL_MAX_S - POOP_INTERVAL_MIN_S) as f64;
    // Guard against an `f32` round-up onto the exclusive upper bound.
    (interval.min(POOP_INTERVAL_MAX_S as f64 - 1e-3)) as f32
}

/// Derive the next deterministic poop hash from the current next-poop time.
///
/// The poop lifecycle is isolated from the shared roam/zoomies RNG seed: the
/// hash state is derived from the (finite) current `DOG_BUF_NEXT_POOP_TIME`
/// value itself, so no extra slot is needed and no NaN bit patterns can leak.
fn advance_poop_seed(buffer: &mut DogSimBuffer) -> u32 {
    let current = buffer.slots[DOG_BUF_NEXT_POOP_TIME];
    // Fold the finite current time into a 24-bit hash seed. A non-finite or
    // unset value falls back to a fixed non-zero seed so the sequence still
    // advances deterministically.
    let base = if current.is_finite() && current > 0.0 {
        (current.to_bits() ^ (current.to_bits() >> 13)) & POOP_LCG_MASK
    } else {
        0x00AB_CDEF
    };
    lcg_next(base)
}

/// Ensure `DOG_BUF_NEXT_POOP_TIME` holds a valid value in `[150.0, 240.0]`.
fn ensure_next_poop_time(buffer: &mut DogSimBuffer) {
    let current = buffer.slots[DOG_BUF_NEXT_POOP_TIME];
    let valid = current.is_finite()
        && current >= POOP_INTERVAL_MIN_S
        && current <= POOP_INTERVAL_MAX_S;
    if !valid {
        let seed = advance_poop_seed(buffer);
        buffer.slots[DOG_BUF_NEXT_POOP_TIME] = poop_time_from_seed(seed);
    }
}

/// Advance the poop lifecycle by one tick. Returns `DOG_EVENT_POOP_DROPPED` when
/// the squat completes this tick, otherwise `0`.
fn advance_poop_lifecycle(buffer: &mut DogSimBuffer, dt: f32) -> u32 {
    let dt = if dt.is_finite() {
        dt.clamp(0.0, 0.1)
    } else {
        0.0
    };

    ensure_next_poop_time(buffer);

    // The poop timer advances every frame with the authoritative dt, including
    // while the dog is squatting.
    let timer = finite_or(buffer.slots[DOG_BUF_POOP_TIMER], 0.0) + dt;
    buffer.slots[DOG_BUF_POOP_TIMER] = timer;

    let in_poop = slot_state(buffer, DOG_BUF_DOG_STATE_ID) == DogStateId::Poop as u32;

    if in_poop {
        let squat = finite_or(buffer.slots[DOG_BUF_POOP_SQUAT_DURATION], 0.0) - dt;
        if squat <= 0.0 {
            buffer.slots[DOG_BUF_POOP_SQUAT_DURATION] = 0.0;
            buffer.slots[DOG_BUF_POOP_TIMER] = 0.0;
            let seed = advance_poop_seed(buffer);
            buffer.slots[DOG_BUF_NEXT_POOP_TIME] = poop_time_from_seed(seed);
            buffer.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Idle as u32 as f32;
            return DOG_EVENT_POOP_DROPPED;
        }
        buffer.slots[DOG_BUF_POOP_SQUAT_DURATION] = squat;
        return 0;
    }

    // Not pooping: enter Poop once the accumulated timer crosses the threshold.
    let next = finite_or(buffer.slots[DOG_BUF_NEXT_POOP_TIME], POOP_INTERVAL_MIN_S);
    if timer >= next {
        buffer.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Poop as u32 as f32;
        buffer.slots[DOG_BUF_POOP_SQUAT_DURATION] = POOP_SQUAT_DURATION_S;
    }
    0
}

// ---------------------------------------------------------------------------
// Utility scores (each clamped to [0.0, 1.0] and finite)
// ---------------------------------------------------------------------------

pub fn score_heel_follow(input: &UtilityInput<'_>) -> f32 {
    let loyalty = unit(input.traits.loyalty);
    let stubbornness = unit(input.traits.stubbornness);
    // On-leash heel-following must reliably outrank competing utilities
    // (social greet, ambient rest, lag-and-sniff, check-in, pack play) while
    // preserving monotonic ordering in `loyalty`.
    if input.combo.is_on_leash && !input.combo.is_pooping {
        return unit(0.82 + 0.15 * loyalty - 0.05 * stubbornness);
    }
    if input.combo.is_pooping {
        return 0.0;
    }
    // Off-leash heel-following must not outrank roaming/scouting/zoomies, so
    // it is scored low and ignores proximity entirely.
    unit(0.10 + 0.20 * loyalty - 0.10 * stubbornness)
}

pub fn score_fetch_ball(input: &UtilityInput<'_>) -> f32 {
    if !ball_active(input.buffer)
        || input.combo.is_on_leash
        || input.combo.is_pooping
        || input.combo.has_need
    {
        return 0.0;
    }
    let curiosity = unit(input.traits.curiosity);
    let energy = unit(input.traits.energy);
    let _ = (curiosity, energy);
    0.95
}

pub fn score_recall(input: &UtilityInput<'_>) -> f32 {
    if input.combo.is_on_leash || input.combo.is_pooping {
        return 0.0;
    }
    // Unified recall detection: honors `combo.is_recalled`, the whistle-recall
    // command slot, and the recall/heel latch timer.
    if !is_recall_active(input) {
        return 0.0;
    }
    // Recall must reliably outrank roaming/scouting so the dog stays in
    // UTIL_RECALL until it actually arrives at the owner.
    1.0
}

pub fn score_roam_explore(input: &UtilityInput<'_>) -> f32 {
    if input.combo.is_on_leash {
        return 0.0;
    }
    let curiosity = unit(input.traits.curiosity);
    let base = 0.20 + 0.45 * curiosity + 0.35 * camera_open_space(input);
    if !input.combo.is_on_leash && !is_recall_active(input) {
        let pressure = roam_pressure(
            curiosity,
            finite_or(input.buffer.slots[DOG_BUF_STRAY_CHECK_TIMER], 0.0),
        );
        unit(base * (1.0 + pressure))
    } else {
        unit(base)
    }
}

pub fn score_scout_ahead(input: &UtilityInput<'_>) -> f32 {
    if input.combo.is_on_leash {
        return 0.0;
    }
    let energy = unit(input.traits.energy);
    let (px, py) = dog_position(input.buffer);
    let ox = finite_or(input.buffer.slots[DOG_BUF_OWNER_X], px);
    let oy = finite_or(input.buffer.slots[DOG_BUF_OWNER_Y], py);
    let heading = finite_or(input.buffer.slots[DOG_BUF_OWNER_HEADING], 0.0);
    let forward = (px - ox) * heading.cos() + (py - oy) * heading.sin();
    let forward_norm = unit(forward / 160.0);
    let now = finite_or(input.buffer.slots[DOG_BUF_NOW_SEC], 0.0);
    // Off-leash dogs periodically scout ahead of the owner. Gated on
    // `now > 0.0` so `now == 0.0` unit tests remain unchanged.
    let scout_wave = if !input.combo.is_on_leash && !input.combo.is_pooping && now > 0.0 {
        if (now * 0.23 + 2.4).sin() > 0.55 {
            0.42 * (0.4 + 0.6 * energy)
        } else {
            0.0
        }
    } else {
        0.0
    };
    let base = 0.15 + 0.40 * energy + 0.35 * forward_norm + scout_wave;
    if !input.combo.is_on_leash && !is_recall_active(input) {
        let curiosity = unit(input.traits.curiosity);
        let pressure = roam_pressure(
            curiosity,
            finite_or(input.buffer.slots[DOG_BUF_STRAY_CHECK_TIMER], 0.0),
        );
        unit(base * (1.0 + pressure))
    } else {
        unit(base)
    }
}

pub fn score_lag_and_sniff(input: &UtilityInput<'_>) -> f32 {
    let curiosity = unit(input.traits.curiosity);
    let energy = unit(input.traits.energy);
    let (px, py) = dog_position(input.buffer);
    let proximity = nearest_scent_distance(input.buffer, px, py)
        .map(|d| unit(1.0 - d / 200.0))
        .unwrap_or(0.0);
    let now = finite_or(input.buffer.slots[DOG_BUF_NOW_SEC], 0.0);
    // Off-leash dogs periodically stop/slow to sniff patches of grass. Gated on
    // `now > 0.0` so `now == 0.0` unit tests remain unchanged.
    let sniff_wave = if !input.combo.is_on_leash && !input.combo.is_pooping && now > 0.0 {
        if (now * 0.31 + 1.1).sin() > 0.55 {
            0.45 * (0.4 + 0.6 * curiosity)
        } else {
            0.0
        }
    } else {
        0.0
    };
    // Deterministic periodic sniff opportunity: a slow sine wave over the
    // simulation clock that periodically lifts sniff above roam/explore so the
    // dog enters the existing sniff path. Gated off-leash and not pooping so
    // higher-priority behavior is preserved; the wave is bounded so sniff does
    // not permanently dominate roam.
    let sniff_opportunity = if !input.combo.is_on_leash && !input.combo.is_pooping && now > 0.0 {
        let wave = (now * core::f32::consts::TAU / SNIFF_OPPORTUNITY_PERIOD_S
            + SNIFF_OPPORTUNITY_PHASE)
            .sin();
        if wave > 0.0 {
            SNIFF_OPPORTUNITY_BONUS * wave
        } else {
            0.0
        }
    } else {
        0.0
    };
    unit(0.10 + 0.45 * curiosity + 0.30 * proximity - 0.15 * energy + sniff_wave + sniff_opportunity)
}

pub fn score_check_in(input: &UtilityInput<'_>) -> f32 {
    let loyalty = unit(input.traits.loyalty);
    let stubbornness = unit(input.traits.stubbornness);
    let (px, py) = dog_position(input.buffer);
    let ox = finite_or(input.buffer.slots[DOG_BUF_OWNER_X], px);
    let oy = finite_or(input.buffer.slots[DOG_BUF_OWNER_Y], py);
    let distance_norm = unit(magnitude(px - ox, py - oy) / 240.0);
    unit(0.15 + 0.50 * loyalty + 0.25 * distance_norm - 0.25 * stubbornness)
}

pub fn score_social_greet(input: &UtilityInput<'_>) -> f32 {
    let loyalty = unit(input.traits.loyalty);
    let stubbornness = unit(input.traits.stubbornness);
    let (px, py) = dog_position(input.buffer);
    let proximity = nearest_company_distance(input.buffer, px, py)
        .map(|d| unit(1.0 - d / 160.0))
        .unwrap_or(0.0);
    let peer_bonus = social_peer_bonus(input, px, py);
    unit(0.10 + 0.40 * loyalty + 0.40 * proximity - 0.20 * stubbornness + peer_bonus)
}

pub fn score_pack_play(input: &UtilityInput<'_>) -> f32 {
    let energy = unit(input.traits.energy);
    let peer_ratio = peer_count(input.buffer) as f32 / 4.0;
    let (px, py) = dog_position(input.buffer);
    let peer_bonus = social_peer_bonus(input, px, py);
    unit(0.10 + 0.45 * energy + 0.35 * peer_ratio + peer_bonus)
}

pub fn score_zoomies(input: &UtilityInput<'_>) -> f32 {
    if input.combo.is_on_leash || input.combo.is_pooping || input.combo.has_need {
        return 0.0;
    }
    // A triggered or in-progress zoomies burst always runs.
    if finite_or(input.buffer.slots[DOG_BUF_CMD_TRIGGER_ZOOMIES], 0.0) > 0.5
        || finite_or(input.buffer.slots[DOG_BUF_ZOOMIES_TIMER], 0.0) > 0.0
    {
        return 1.0;
    }
    if finite_or(input.buffer.slots[DOG_BUF_ZOOMIES_COOLDOWN], 0.0) > 0.0 {
        return 0.0;
    }
    let energy = unit(input.traits.energy);
    let now = finite_or(input.buffer.slots[DOG_BUF_NOW_SEC], 0.0);
    // Periodic burst wave during live gameplay. Gated on `now > 0.0` so
    // `now == 0.0` unit tests remain unchanged.
    let burst = if now > 0.0 && (now * 0.25).sin() > 0.88 && energy >= 0.35 {
        0.35
    } else {
        0.0
    };
    unit(0.15 + 0.65 * energy + 0.20 * camera_open_space(input) + burst)
}

pub fn score_ambient_rest(input: &UtilityInput<'_>) -> f32 {
    let energy = unit(input.traits.energy);
    let idle = unit(finite_or(input.buffer.slots[DOG_BUF_IDLE_REST_TIMER], 0.0) / 4.0);
    unit(0.25 + 0.45 * (1.0 - energy) + 0.30 * idle)
}

pub fn score_bark_impulse(input: &UtilityInput<'_>) -> f32 {
    // Cooldown is authoritative: a bark command cannot bypass it.
    let cooldown = finite_or(input.buffer.slots[DOG_BUF_SOCIAL_COOLDOWN], 0.0);
    if cooldown > 0.0 {
        return 0.0;
    }
    let stubbornness = unit(input.traits.stubbornness);
    let (px, py) = dog_position(input.buffer);
    let mut nearest = nearest_company_distance(input.buffer, px, py);
    if ball_active(input.buffer) {
        let bx = finite_or(input.buffer.slots[DOG_BUF_BALL_X], px);
        let by = finite_or(input.buffer.slots[DOG_BUF_BALL_Y], py);
        let ball_d = magnitude(px - bx, py - by);
        nearest = Some(nearest.map_or(ball_d, |value| value.min(ball_d)));
    }
    let proximity = nearest.map(|d| unit(1.0 - d / 160.0)).unwrap_or(0.0);
    unit(0.05 + 0.45 * stubbornness + 0.40 * proximity)
}

fn score_all(input: &UtilityInput<'_>) -> [f32; UTIL_COUNT] {
    [
        score_heel_follow(input),
        score_fetch_ball(input),
        score_recall(input),
        score_roam_explore(input),
        score_scout_ahead(input),
        score_lag_and_sniff(input),
        score_check_in(input),
        score_social_greet(input),
        score_pack_play(input),
        score_zoomies(input),
        score_ambient_rest(input),
        score_bark_impulse(input),
    ]
}

// ---------------------------------------------------------------------------
// Utility orchestration
// ---------------------------------------------------------------------------

fn pick_best(scores: &[f32; UTIL_COUNT], current: Option<u32>) -> (u32, f32) {
    let mut best_id: u32 = 0;
    let mut best_effective = f32::NEG_INFINITY;

    for index in 0..UTIL_COUNT {
        let base = unit(scores[index]);
        let effective = if current == Some(index as u32) {
            base + 0.12
        } else {
            base
        };
        // Strictly greater so ties break towards the lower utility id.
        if effective > best_effective {
            best_effective = effective;
            best_id = index as u32;
        }
    }

    (best_id, unit(scores[best_id as usize]))
}

fn active_utility_from_buffer(buffer: &DogSimBuffer) -> Option<u32> {
    let raw = finite_or(buffer.slots[DOG_BUF_ACTIVE_UTILITY_ID], -1.0);
    if raw >= 0.0 && raw <= 11.0 && (raw - raw.round()).abs() < 1e-4 {
        Some(raw.round() as u32)
    } else {
        None
    }
}

pub fn select_best_utility(input: &UtilityInput<'_>) -> (u32, f32) {
    // Explicit player commands take priority over roam hysteresis.
    if score_recall(input) >= 0.99 {
        return (UTIL_RECALL, 1.0);
    }
    if score_fetch_ball(input) >= 0.94 {
        return (UTIL_FETCH_BALL, 0.95);
    }
    let scores = score_all(input);
    let current = active_utility_from_buffer(input.buffer);
    pick_best(&scores, current)
}

// ---------------------------------------------------------------------------
// Steering
// ---------------------------------------------------------------------------

fn target_for(active: u32, input: &UtilityInput<'_>) -> (f32, f32) {
    let b = &input.buffer.slots;
    let px = finite_or(b[DOG_BUF_POS_X], 0.0);
    let py = finite_or(b[DOG_BUF_POS_Y], 0.0);
    let ox = finite_or(b[DOG_BUF_OWNER_X], px);
    let oy = finite_or(b[DOG_BUF_OWNER_Y], py);
    let now = finite_or(b[DOG_BUF_NOW_SEC], 0.0);

    match active {
        UTIL_HEEL_FOLLOW => {
            // On-leash heel targets the owner's anatomical left-flank slot.
            // Compute that slot directly from the live owner slots so this path
            // never depends on the `write_leash_slot` ordering relative to
            // `step_utility_ai`: the slot must always be fresh when evaluated.
            if input.combo.is_on_leash {
                let slot = compute_leash_slot(
                    ox,
                    oy,
                    finite_or(b[DOG_BUF_OWNER_VX], 0.0),
                    finite_or(b[DOG_BUF_OWNER_VY], 0.0),
                    finite_or(b[DOG_BUF_OWNER_HEADING], 0.0),
                    finite_or(b[DOG_BUF_OWNER_HALF_WIDTH], 0.0),
                    finite_or(b[DOG_BUF_PREFERRED_SIDE_SIGN], 0.0),
                );
                if slot.target_x.is_finite() && slot.target_y.is_finite() {
                    return (slot.target_x, slot.target_y);
                }
                // Defensive fallback: if the direct computation ever produced a
                // non-finite target, fall back to the owner position rather than
                // a stale persisted slot.
                return (ox, oy);
            }
            // Off-leash heel: stand off on the owner berth ring instead of
            // targeting the owner's exact position.
            owner_standoff_target(px, py, ox, oy)
        }
        UTIL_RECALL => (ox, oy),
        UTIL_CHECK_IN => {
            // Check-in targets a stand-off point on the owner berth ring so the
            // dog settles beside the owner rather than on top of them.
            owner_standoff_target(px, py, ox, oy)
        }
        UTIL_FETCH_BALL => {
            // Always steer toward the ball slots. `wasm_sim_bridge.js` already
            // writes ball coordinates while chasing and owner coordinates while
            // carrying, so no `has_ball` branch is needed here.
            (
                finite_or(b[DOG_BUF_BALL_X], ox),
                finite_or(b[DOG_BUF_BALL_Y], oy),
            )
        }
        UTIL_ROAM_EXPLORE => {
            let wx = b[DOG_BUF_ROAM_WAYPOINT_X];
            let wy = b[DOG_BUF_ROAM_WAYPOINT_Y];
            // Never use a stale off-leash waypoint while on-leash.
            if !input.combo.is_on_leash
                && wx.is_finite()
                && wy.is_finite()
                && (wx != 0.0 || wy != 0.0)
            {
                (wx, wy)
            } else {
                // Unattended off-leash dogs drift further from the owner as
                // roam pressure builds, so they can wander past the 120px
                // trigger distance and run off.
                let curiosity = unit(input.traits.curiosity);
                let pressure = roam_pressure(
                    curiosity,
                    finite_or(input.buffer.slots[DOG_BUF_STRAY_CHECK_TIMER], 0.0),
                );
                // Stray drift only applies off-leash and while not recalling so
                // leashed/recalled 120px behavior is completely unchanged.
                let drift = if !input.combo.is_on_leash && !is_recall_active(input) {
                    STRAY_ROAM_DRIFT_PX * pressure
                } else {
                    0.0
                };
                let radius = STRAY_TRIGGER_DISTANCE_PX + drift;
                (
                    ox + (now * 0.7).sin() * radius,
                    oy + (now * 0.9).cos() * radius,
                )
            }
        }
        UTIL_SCOUT_AHEAD => {
            // Use the locked scout heading (captured on entry) rather than the
            // live owner heading so the scout target does not swing as the
            // owner turns. Falls back to the live owner heading when the lock
            // is not valid.
            let lock_valid = finite_or(b[DOG_BUF_SCOUT_LOCK_VALID], 0.0) > 0.5;
            let heading = if lock_valid {
                finite_or(b[DOG_BUF_SCOUT_LOCK_HEADING], 0.0)
            } else {
                finite_or(b[DOG_BUF_OWNER_HEADING], 0.0)
            };
            (
                ox + heading.cos() * 130.0 + (now * 0.6).sin() * 40.0,
                oy + heading.sin() * 130.0 + (now * 0.6).cos() * 40.0,
            )
        }
        UTIL_LAG_AND_SNIFF => {
            let wx = b[DOG_BUF_ROAM_WAYPOINT_X];
            let wy = b[DOG_BUF_ROAM_WAYPOINT_Y];
            // Never use a stale off-leash waypoint while on-leash.
            if !input.combo.is_on_leash
                && wx.is_finite()
                && wy.is_finite()
                && (wx != 0.0 || wy != 0.0)
            {
                (wx, wy)
            } else {
                (
                    ox + (now * 0.15).sin() * 90.0,
                    oy + (now * 0.15).cos() * 90.0,
                )
            }
        }
        UTIL_SOCIAL_GREET | UTIL_PACK_PLAY => {
            // Only the runtime-selected peer (`DOG_BUF_PEER_ID`/`_X`/`_Y`) is
            // authoritative. There is no Peer 0 / NPC fallback: when no valid
            // finite runtime peer exists the dog simply holds its position.
            if let Some(peer) = runtime_peer(input.buffer, px, py) {
                (peer.x, peer.y)
            } else {
                (px, py)
            }
        }
        UTIL_ZOOMIES => (
            ox + (now * 1.3).sin() * 80.0,
            oy + (now * 1.3).cos() * 80.0,
        ),
        UTIL_AMBIENT_REST | UTIL_BARK_IMPULSE => (px, py),
        _ => (ox, oy),
    }
}

/// Compute a stand-off target on the owner berth ring for the given dog
/// position. The target always lies `OWNER_BERTH_RADIUS_PX` from the owner
/// along the owner->dog radial direction, so the dog settles beside the owner
/// instead of on the owner's slot.
fn owner_standoff_target(px: f32, py: f32, ox: f32, oy: f32) -> (f32, f32) {
    if !ox.is_finite() || !oy.is_finite() {
        return (ox, oy);
    }
    let dx = px - ox;
    let dy = py - oy;
    let distance = magnitude(dx, dy);
    if distance <= 1e-4 {
        // Dog exactly on the owner: stand off along +x deterministically.
        return (ox + OWNER_BERTH_RADIUS_PX, oy);
    }
    let ux = dx / distance;
    let uy = dy / distance;
    (
        ox + ux * OWNER_BERTH_RADIUS_PX,
        oy + uy * OWNER_BERTH_RADIUS_PX,
    )
}

fn arrive_force(input: &UtilityInput<'_>, active: u32, px: f32, py: f32) -> (f32, f32) {
    let (tx, ty) = target_for(active, input);
    let dx = tx - px;
    let dy = ty - py;
    let distance = magnitude(dx, dy);
    if distance > 1e-4 {
        let scale = (distance / 24.0).clamp(0.0, 1.0);
        (dx / distance * scale, dy / distance * scale)
    } else {
        (0.0, 0.0)
    }
}

fn obstacle_center_radius(obstacle: &WorldObstacle) -> (f32, f32, f32) {
    match obstacle {
        WorldObstacle::Circle { x, y, r } => (*x as f32, *y as f32, *r as f32),
        WorldObstacle::Rect { x, y, hw, hh } => {
            let hw = *hw as f32;
            let hh = *hh as f32;
            (*x as f32, *y as f32, (hw * hw + hh * hh).sqrt())
        }
    }
}

fn obstacle_skirt_force(input: &UtilityInput<'_>, px: f32, py: f32) -> (f32, f32) {
    let mut fx = 0.0;
    let mut fy = 0.0;

    for obstacle in input.obstacles {
        let (ox, oy, radius) = obstacle_center_radius(obstacle);
        let limit = radius + 32.0;
        let dx = px - ox;
        let dy = py - oy;
        let distance = magnitude(dx, dy);
        if limit > 0.0 && distance > 1e-4 && distance < limit {
            let strength = 1.0 - distance / limit;
            fx += dx / distance * strength;
            fy += dy / distance * strength;
        }
    }

    (fx, fy)
}

fn screen_perimeter_force(input: &UtilityInput<'_>, px: f32, py: f32) -> (f32, f32) {
    // On-leash dogs follow the owner/leash. Camera lag while walking must never
    // push an on-leash dog backward, so perimeter repulsion is disabled.
    if input.combo.is_on_leash {
        return (0.0, 0.0);
    }
    let b = &input.buffer.slots;
    if finite_or(b[DOG_BUF_CAM_ACTIVE], 0.0) <= 0.5 {
        return (0.0, 0.0);
    }

    let left = finite_or(b[DOG_BUF_CAM_LEFT], 0.0);
    let top = finite_or(b[DOG_BUF_CAM_TOP], 0.0);
    let right = finite_or(b[DOG_BUF_CAM_RIGHT], 0.0);
    let bottom = finite_or(b[DOG_BUF_CAM_BOTTOM], 0.0);

    if !(right > left) || !(bottom > top) {
        return (0.0, 0.0);
    }

    let margin = SCREEN_PERIMETER_MARGIN_PX;
    let mut fx = 0.0;
    let mut fy = 0.0;

    // Inward force components for each edge. Each term is zero at the
    // activation margin and grows to `1.0` at the edge itself.
    if px < left + margin {
        fx += ((left + margin - px) / margin).clamp(0.0, 1.0);
    }
    if px > right - margin {
        fx -= ((px - (right - margin)) / margin).clamp(0.0, 1.0);
    }
    if py < top + margin {
        fy += ((top + margin - py) / margin).clamp(0.0, 1.0);
    }
    if py > bottom - margin {
        fy -= ((py - (bottom - margin)) / margin).clamp(0.0, 1.0);
    }

    fx *= SCREEN_PERIMETER_WEIGHT;
    fy *= SCREEN_PERIMETER_WEIGHT;

    // Sanitize and clamp the returned vector magnitude to 1.0.
    if !fx.is_finite() {
        fx = 0.0;
    }
    if !fy.is_finite() {
        fy = 0.0;
    }
    let mag = magnitude(fx, fy);
    if mag > 1.0 {
        (fx / mag, fy / mag)
    } else {
        (fx, fy)
    }
}

/// Hard clamp the dog position (and outward velocity) inside the active camera
/// bounds.
///
/// Skips when the camera is inactive (`cam_active <= 0.5`) or the dog is in the
/// `Stray` state. Uses `pad = CAMERA_BOUNDS_PAD_PX.max(24.0)`. When an axis
/// interval is inverted (degenerate bounds) that axis is clamped to the camera
/// center. Outward velocity components on clamped axes are zeroed. Returns
/// `true` when any position or velocity field was modified.
#[allow(clippy::too_many_arguments)]
pub fn apply_camera_bounds_clamp(
    position: &mut (f32, f32),
    velocity: &mut (f32, f32),
    state: DogStateId,
    cam_active: f32,
    cam_left: f32,
    cam_right: f32,
    cam_top: f32,
    cam_bottom: f32,
) -> bool {
    if !cam_active.is_finite() || cam_active <= 0.5 {
        return false;
    }
    if state == DogStateId::Stray {
        return false;
    }
    if !cam_left.is_finite()
        || !cam_right.is_finite()
        || !cam_top.is_finite()
        || !cam_bottom.is_finite()
    {
        return false;
    }

    let pad = CAMERA_BOUNDS_PAD_PX.max(24.0);
    let mut modified = false;

    // --- X axis ---
    let min_x = cam_left + pad;
    let max_x = cam_right - pad;
    if min_x <= max_x {
        let x = finite_or(position.0, min_x);
        let clamped = x.clamp(min_x, max_x);
        if clamped != x {
            position.0 = clamped;
            modified = true;
        }
        // Zero outward velocity on the clamped axis.
        if clamped <= min_x && velocity.0 < 0.0 {
            velocity.0 = 0.0;
            modified = true;
        } else if clamped >= max_x && velocity.0 > 0.0 {
            velocity.0 = 0.0;
            modified = true;
        }
    } else {
        // Inverted interval: clamp to the camera center.
        let center = (cam_left + cam_right) * 0.5;
        if position.0 != center {
            position.0 = center;
            modified = true;
        }
        if velocity.0 != 0.0 {
            velocity.0 = 0.0;
            modified = true;
        }
    }

    // --- Y axis ---
    let min_y = cam_top + pad;
    let max_y = cam_bottom - pad;
    if min_y <= max_y {
        let y = finite_or(position.1, min_y);
        let clamped = y.clamp(min_y, max_y);
        if clamped != y {
            position.1 = clamped;
            modified = true;
        }
        if clamped <= min_y && velocity.1 < 0.0 {
            velocity.1 = 0.0;
            modified = true;
        } else if clamped >= max_y && velocity.1 > 0.0 {
            velocity.1 = 0.0;
            modified = true;
        }
    } else {
        let center = (cam_top + cam_bottom) * 0.5;
        if position.1 != center {
            position.1 = center;
            modified = true;
        }
        if velocity.1 != 0.0 {
            velocity.1 = 0.0;
            modified = true;
        }
    }

    modified
}

/// Owner separation berth force for heel-follow and check-in utilities.
///
/// Pushes the dog away from the owner whenever it is inside
/// [`OWNER_BERTH_RADIUS_PX`], so the dog settles on a stand-off ring instead of
/// crowding the owner's exact position. Returns `(0.0, 0.0)` when the owner
/// geometry is unavailable (no owner slots populated) or the utility is not
/// owner-spacing aware.
fn owner_berth_force(
    input: &UtilityInput<'_>,
    active_utility_id: u32,
    px: f32,
    py: f32,
) -> (f32, f32) {
    if active_utility_id != UTIL_HEEL_FOLLOW && active_utility_id != UTIL_CHECK_IN {
        return (0.0, 0.0);
    }

    // The leash slot already encodes the owner's left-flank stand-off. While
    // on-leash the berth must never fight that slot by pushing the dog away
    // from its left-flank target.
    if input.combo.is_on_leash {
        return (0.0, 0.0);
    }

    let b = &input.buffer.slots;
    let ox = b[DOG_BUF_OWNER_X];
    let oy = b[DOG_BUF_OWNER_Y];
    // Owner geometry unavailable: skip berth logic without panicking.
    if !ox.is_finite() || !oy.is_finite() {
        return (0.0, 0.0);
    }

    let dx = px - ox;
    let dy = py - oy;
    let distance = magnitude(dx, dy);
    if distance >= OWNER_BERTH_RADIUS_PX {
        return (0.0, 0.0);
    }

    // Exactly on the owner: pick a deterministic outward direction so the dog
    // is pushed off the owner instead of dividing by zero.
    if distance <= 1e-4 {
        return (1.0, 0.0);
    }

    let strength = ((OWNER_BERTH_RADIUS_PX - distance) / OWNER_BERTH_RADIUS_PX).clamp(0.0, 1.0);
    (dx / distance * strength, dy / distance * strength)
}

fn soft_tether_force(input: &UtilityInput<'_>, px: f32, py: f32) -> (f32, f32) {
    let ox = finite_or(input.buffer.slots[DOG_BUF_OWNER_X], px);
    let oy = finite_or(input.buffer.slots[DOG_BUF_OWNER_Y], py);
    let dx = ox - px;
    let dy = oy - py;
    let distance = magnitude(dx, dy);

    if input.combo.is_on_leash {
        if distance > 39.0 && distance > 1e-4 {
            let strength = ((distance - 39.0) / (52.5 - 39.0)).clamp(0.0, 1.0);
            return (dx / distance * strength, dy / distance * strength);
        }
        return (0.0, 0.0);
    }

    // Off-leash soft tether: gently pull the dog back toward the owner once it
    // strays beyond the soft tether radius. Suppressed while recalling.
    if is_recall_active(input) || distance <= OFF_LEASH_SOFT_TETHER_RADIUS {
        return (0.0, 0.0);
    }
    if distance > 1e-4 {
        // Reuse the leash ramp shape (saturates at 1.0 beyond 52.5px) and scale
        // it by the off-leash force scale so the pull stays weak.
        let existing_strength = ((distance - 39.0) / (52.5 - 39.0)).clamp(0.0, 1.0);
        let strength = existing_strength * OFF_LEASH_SOFT_TETHER_FORCE_SCALE;
        return (dx / distance * strength, dy / distance * strength);
    }

    (0.0, 0.0)
}

fn npc_berth_force(input: &UtilityInput<'_>, px: f32, py: f32) -> (f32, f32) {
    let mut fx = 0.0;
    let mut fy = 0.0;
    for i in 0..npc_count(input.buffer) {
        let (nx, ny) = slot_xy(input.buffer, DOG_BUF_NPC0_X, DOG_BUF_NPC0_Y, i);
        let dx = px - nx;
        let dy = py - ny;
        let distance = magnitude(dx, dy);
        if distance > 1e-4 && distance < 30.0 {
            let strength = (30.0 - distance) / 30.0 * 1.2;
            fx += dx / distance * strength;
            fy += dy / distance * strength;
        }
    }
    (fx, fy)
}

fn social_circle_force(
    input: &UtilityInput<'_>,
    active_utility_id: u32,
    px: f32,
    py: f32,
) -> (f32, f32) {
    if active_utility_id != UTIL_SOCIAL_GREET && active_utility_id != UTIL_PACK_PLAY {
        return (0.0, 0.0);
    }

    let mut nearest: Option<(f32, f32, f32)> = None;
    for i in 0..peer_count(input.buffer) {
        let (ox, oy) = slot_xy(input.buffer, DOG_BUF_PEER0_X, DOG_BUF_PEER0_Y, i);
        let dx = ox - px;
        let dy = oy - py;
        let distance = magnitude(dx, dy);
        if nearest.map_or(true, |(_, _, d)| distance < d) {
            nearest = Some((dx, dy, distance));
        }
    }

    if let Some((dx, dy, distance)) = nearest {
        if distance > 1e-4 {
            let ux = dx / distance;
            let uy = dy / distance;
            return (-uy, ux);
        }
    }

    (0.0, 0.0)
}

fn zoomies_parametric_step(input: &UtilityInput<'_>, active_utility_id: u32) -> (f32, f32) {
    if active_utility_id != UTIL_ZOOMIES {
        return (0.0, 0.0);
    }

    let b = &input.buffer.slots;
    let path = finite_or(b[DOG_BUF_ZOOMIE_PATH_ID], 0.0).round() as i32;
    let px = finite_or(b[DOG_BUF_POS_X], 0.0);
    let py = finite_or(b[DOG_BUF_POS_Y], 0.0);
    let phase = finite_or(b[DOG_BUF_ZOOMIES_PHASE], 0.0);

    let cx_default = finite_or(b[DOG_BUF_OWNER_X], px);
    let cy_default = finite_or(b[DOG_BUF_OWNER_Y], py);

    // A zeroed center slot means "unset": fall back to the owner position
    // rather than orbiting the world origin.
    let center_x = finite_or(b[DOG_BUF_ZOOMIES_CENTER_X], cx_default);
    let center_y = finite_or(b[DOG_BUF_ZOOMIES_CENTER_Y], cy_default);
    let (cx, cy) = if center_x == 0.0 && center_y == 0.0 {
        (cx_default, cy_default)
    } else {
        (center_x, center_y)
    };

    let (tx, ty) = match path {
        p if p == ZoomiePathId::FigureEight as u32 as i32 => {
            let a = (phase * core::f32::consts::TAU).sin() * 110.0;
            let c = (phase * core::f32::consts::TAU * 2.0).sin() * 55.0;
            (cx + a, cy + c)
        }
        p if p == ZoomiePathId::OrbitOwner as u32 as i32 => {
            let raw_radius = finite_or(b[DOG_BUF_ZOOMIES_ORBIT_RADIUS], 95.0);
            let radius = if raw_radius <= 1.0 { 95.0 } else { raw_radius };
            let angle = finite_or(b[DOG_BUF_ZOOMIES_ORBIT_ANGLE], 0.0);
            let dir = if finite_or(b[DOG_BUF_ZOOMIES_ORBIT_DIR], 1.0) >= 0.0 {
                1.0
            } else {
                -1.0
            };
            (
                cx + (angle * dir).cos() * radius,
                cy + (angle * dir).sin() * radius,
            )
        }
        p if p == ZoomiePathId::Shuttle as u32 as i32 => {
            let ax = finite_or(b[DOG_BUF_ZOOMIES_SHUTTLE_AX], cx_default);
            let ay = finite_or(b[DOG_BUF_ZOOMIES_SHUTTLE_AY], cy_default);
            let bx = finite_or(b[DOG_BUF_ZOOMIES_SHUTTLE_BX], cx_default);
            let by = finite_or(b[DOG_BUF_ZOOMIES_SHUTTLE_BY], cy_default);
            let t = 0.5 + 0.5 * (phase * core::f32::consts::TAU).sin();
            (ax + (bx - ax) * t, ay + (by - ay) * t)
        }
        _ => return (0.0, 0.0),
    };

    let dx = tx - px;
    let dy = ty - py;
    let distance = magnitude(dx, dy);
    if distance > 1e-4 {
        let scale = (distance / 28.0).clamp(0.0, 1.0);
        (dx / distance * scale, dy / distance * scale)
    } else {
        (0.0, 0.0)
    }
}

/// Convert the pack-play orbit velocity (px/s) into a normalized steering
/// force used by [`compute_steering`]. Bridges the velocity-based social orbit
/// to the shared steering pipeline.
fn pack_orbit_force(input: &UtilityInput<'_>, px: f32, py: f32) -> (f32, f32) {
    let peer = match runtime_peer(input.buffer, px, py) {
        Some(p) => p,
        None => return (0.0, 0.0),
    };
    let current_angle = finite_or(input.buffer.slots[DOG_BUF_DOG_ANGLE], 0.0);
    let (vx, vy) = pack_orbit_velocity(px, py, peer.x, peer.y, current_angle);
    let scale = 1.0 / 155.0;
    let fx = vx * scale;
    let fy = vy * scale;
    (
        if fx.is_finite() { fx } else { 0.0 },
        if fy.is_finite() { fy } else { 0.0 },
    )
}

pub fn compute_steering(input: &UtilityInput<'_>, active_utility_id: u32) -> (f32, f32) {
    let b = &input.buffer.slots;
    let px = finite_or(b[DOG_BUF_POS_X], 0.0);
    let py = finite_or(b[DOG_BUF_POS_Y], 0.0);

    // Every steering utility relies on `arrive_force` alone so velocity tapers
    // smoothly to zero at the target. Adding a unit-magnitude `seek_force` on
    // top prevented deceleration and caused 180-degree overshoot jitter.
    // Zoomies are driven purely by the parametric path below.
    let (ax, ay) = if active_utility_id == UTIL_ZOOMIES || active_utility_id == UTIL_PACK_PLAY {
        (0.0, 0.0)
    } else {
        arrive_force(input, active_utility_id, px, py)
    };
    let (ox, oy) = obstacle_skirt_force(input, px, py);
    let (mx, my) = screen_perimeter_force(input, px, py);
    let (tx, ty) = soft_tether_force(input, px, py);
    let (nx, ny) = npc_berth_force(input, px, py);
    // Pack-play is velocity-driven: return the orbit force directly (already
    // bounded by `pack_orbit_velocity`) so the unit-length normalization below
    // cannot inflate the tangential speed around the peer.
    if active_utility_id == UTIL_PACK_PLAY {
        return pack_orbit_force(input, px, py);
    }

    let (cx, cy) = social_circle_force(input, active_utility_id, px, py);
    let (zx, zy) = zoomies_parametric_step(input, active_utility_id);
    let (bx, by) = owner_berth_force(input, active_utility_id, px, py);

    let fx = ax + ox + mx + tx + nx + cx + zx + bx;
    let fy = ay + oy + my + ty + ny + cy + zy + by;
    let mag = magnitude(fx, fy);

    if mag <= 1e-6 {
        (0.0, 0.0)
    } else if mag > 1.0 {
        (fx / mag, fy / mag)
    } else {
        (fx, fy)
    }
}

// ---------------------------------------------------------------------------
// Sub-mode selection
// ---------------------------------------------------------------------------

pub fn select_roam_submode(input: &UtilityInput<'_>, active_utility_id: u32) -> RoamSubModeId {
    select_roam_submode_internal(input, active_utility_id).0
}

fn select_roam_submode_internal(
    input: &UtilityInput<'_>,
    active_utility_id: u32,
) -> (RoamSubModeId, bool) {
    match active_utility_id {
        UTIL_SCOUT_AHEAD => return (RoamSubModeId::ScoutAhead, false),
        UTIL_LAG_AND_SNIFF => return (RoamSubModeId::LagAndSniff, false),
        UTIL_CHECK_IN => return (RoamSubModeId::CheckIn, false),
        UTIL_ROAM_EXPLORE => {}
        _ => return (RoamSubModeId::Baseline, false),
    }

    let b = &input.buffer.slots;

    if finite_or(b[DOG_BUF_ROAM_LOOKBACK_TIMER], 0.0) > 0.0 {
        return (RoamSubModeId::LookBack, false);
    }
    if finite_or(b[DOG_BUF_ROAM_MICROPAUSE_TIMER], 0.0) > 0.0 {
        return (RoamSubModeId::MicroPause, false);
    }
    if finite_or(b[DOG_BUF_CATCH_UP_TIMER], 0.0) > 0.0 {
        return (RoamSubModeId::CatchUp, false);
    }

    let curiosity = unit(input.traits.curiosity);
    let energy = unit(input.traits.energy);

    if curiosity >= 0.66 {
        return (RoamSubModeId::Explore, false);
    }
    if energy >= 0.66 {
        return (RoamSubModeId::CatchUp, false);
    }

    // Micro-pause jitter uses the shared RNG seed. Signal the caller so the
    // advanced seed can be written back into the buffer.
    let seed = b[DOG_BUF_RNG_SEED].to_bits();
    let mut rng = Mulberry32::new(seed);
    let roll = rng.next_f64();
    if roll < 0.25 {
        return (RoamSubModeId::MicroPause, true);
    }

    let baseline = finite_or(b[DOG_BUF_ROAM_BASELINE_TIMER], 0.0);
    let submode_timer = finite_or(b[DOG_BUF_ROAM_SUBMODE_TIMER], 0.0);
    if baseline > 0.0 || submode_timer > 0.0 {
        return (RoamSubModeId::Baseline, true);
    }

    if curiosity >= 0.33 {
        return (RoamSubModeId::LookBack, true);
    }

    (RoamSubModeId::Baseline, true)
}

fn zoomie_path_for(active_utility_id: u32, input: &UtilityInput<'_>) -> ZoomiePathId {
    if active_utility_id != UTIL_ZOOMIES {
        return ZoomiePathId::None;
    }
    let energy = unit(input.traits.energy);
    let space = camera_open_space(input);
    if energy >= 0.7 && space >= 0.5 {
        ZoomiePathId::FigureEight
    } else if space >= 0.5 {
        ZoomiePathId::OrbitOwner
    } else {
        ZoomiePathId::Shuttle
    }
}

pub fn select_zoomie_path(input: &UtilityInput<'_>) -> ZoomiePathId {
    // Contract: only the stored active utility id is authoritative here. We do
    // not fall back to `select_best_utility`, so a non-zoomie (or invalid)
    // stored id always yields `ZoomiePathId::None`.
    let active = match active_utility_from_buffer(input.buffer) {
        Some(id) if id == UTIL_ZOOMIES => UTIL_ZOOMIES,
        _ => u32::MAX,
    };
    zoomie_path_for(active, input)
}

// ---------------------------------------------------------------------------
// Micro-expression integration
// ---------------------------------------------------------------------------

fn step_ear_spring(
    buffer: &mut DogSimBuffer,
    angle_index: usize,
    velocity_index: usize,
    target: f32,
    dt: f32,
) -> f32 {
    let angle = finite_or(buffer.slots[angle_index], 0.0);
    let velocity = finite_or(buffer.slots[velocity_index], 0.0);

    let mut next_velocity = velocity + (target - angle) * 8.0 * dt - velocity * 5.0 * dt;
    if !next_velocity.is_finite() {
        next_velocity = 0.0;
    }

    let mut next_angle = angle + next_velocity * dt;
    if !next_angle.is_finite() {
        next_angle = 0.0;
    }
    next_angle = next_angle.clamp(-0.5, 0.5);

    buffer.slots[velocity_index] = next_velocity;
    buffer.slots[angle_index] = next_angle;
    next_angle
}

pub fn integrate_micro_expressions(
    buffer: &mut DogSimBuffer,
    input: &UtilityInput<'_>,
    dt: f32,
) -> u32 {
    let dt = if dt.is_finite() {
        dt.clamp(0.0, 0.1)
    } else {
        0.0
    };

    let curiosity = unit(input.traits.curiosity as f32);
    let energy = unit(input.traits.energy as f32);
    let stubbornness = unit(input.traits.stubbornness as f32);
    let loyalty = unit(input.traits.loyalty as f32);

    // Ear targets ---------------------------------------------------------
    let target_raw = 0.15 + 0.35 * curiosity + 0.20 * energy + 0.10 * loyalty;
    let ear_target = if target_raw.is_finite() {
        target_raw.clamp(0.0, 0.5)
    } else {
        0.0
    };

    let _left = step_ear_spring(
        buffer,
        DOG_BUF_LEFT_EAR_ANGLE,
        DOG_BUF_LEFT_EAR_VEL,
        ear_target,
        dt,
    );
    let _right = step_ear_spring(
        buffer,
        DOG_BUF_RIGHT_EAR_ANGLE,
        DOG_BUF_RIGHT_EAR_VEL,
        ear_target,
        dt,
    );

    // Gait + phase --------------------------------------------------------
    let speed = speed_of(buffer);
    let gait = gait_from_speed(speed);

    let previous_phase = finite_or(buffer.slots[DOG_BUF_GAIT_PHASE], 0.0).rem_euclid(1.0);
    let mut next_phase = previous_phase + speed / 95.0 * dt;
    let wrapped = next_phase >= 1.0;
    next_phase %= 1.0;
    if !next_phase.is_finite() {
        next_phase = 0.0;
    }

    // Tail ----------------------------------------------------------------
    let tail_wag_raw = 2.0 + 8.0 * energy + 3.0 * curiosity - 2.0 * stubbornness;
    let tail_wag_speed = if tail_wag_raw.is_finite() {
        tail_wag_raw.clamp(0.0, 12.0)
    } else {
        0.0
    };

    let tail_angle_raw = 0.35 * next_phase.sin() + 0.15 * (2.0 * next_phase).sin();
    let tail_angle = if tail_angle_raw.is_finite() {
        tail_angle_raw.clamp(-0.6, 0.6)
    } else {
        0.0
    };

    // Nose ----------------------------------------------------------------
    let now = finite_or(buffer.slots[DOG_BUF_NOW_SEC], 0.0);
    let nose_base = unit(0.1 + 0.5 * curiosity + 0.2 * energy);
    let nose_oscillator = 0.5 + 0.5 * (now * 4.0).sin();
    let nose_twitch = unit(nose_base * nose_oscillator);

    // Events --------------------------------------------------------------
    let active = active_utility_from_buffer(buffer).unwrap_or(u32::MAX);

    let (px, py) = dog_position(buffer);
    let (ox, oy) = (
        finite_or(buffer.slots[DOG_BUF_OWNER_X], px),
        finite_or(buffer.slots[DOG_BUF_OWNER_Y], py),
    );
    let owner_distance = magnitude(px - ox, py - oy);

    let nearest_scent_dist = nearest_scent_distance(buffer, px, py).unwrap_or(f32::INFINITY);

    // Cooldown is authoritative: a bark command cannot bypass it.
    let bark_ready = finite_or(buffer.slots[DOG_BUF_SOCIAL_COOLDOWN], 0.0) <= 0.0;

    let mut events = 0u32;

    if score_bark_impulse(input) > 0.85 && bark_ready {
        events |= DOG_EVENT_BARK_TRIGGERED;
    }
    if wrapped && matches!(gait, GaitModeId::Gallop) {
        events |= DOG_EVENT_GALLOP_PUFF;
    }
    // `DOG_BUF_SCENT0..3` slots represent both scents and sticks. The nose
    // twitch max is exactly 0.8 (0.1 + 0.5*1.0 + 0.2*1.0), so use `>=` to keep
    // this event reachable at full curiosity/energy.
    if nose_twitch >= 0.8 && nearest_scent_dist <= 16.0 {
        events |= DOG_EVENT_SCENT_DEPOSITED;
    }
    if score_recall(input) > 0.7 && score_ambient_rest(input) > 0.5 {
        events |= DOG_EVENT_WHINE_AUDIO;
    }
    if energy < 0.25 && matches!(gait, GaitModeId::Trot | GaitModeId::Gallop) {
        events |= DOG_EVENT_PANT_AUDIO;
    }
    if nose_twitch > 0.6 && nearest_scent_dist <= 24.0 {
        events |= DOG_EVENT_SNIFF_AUDIO;
    }

    if ball_active(buffer) {
        let bx = finite_or(buffer.slots[DOG_BUF_BALL_X], px);
        let by = finite_or(buffer.slots[DOG_BUF_BALL_Y], py);
        if magnitude(px - bx, py - by) <= 8.0 {
            events |= DOG_EVENT_BALL_GRABBED;
        }
        if active == UTIL_FETCH_BALL && owner_distance <= 16.0 {
            events |= DOG_EVENT_BALL_HANDOFF;
        }
    }

    if nearest_scent_dist <= 8.0 && curiosity > 0.4 {
        events |= DOG_EVENT_STICK_PICKED_UP;
    }

    let state_id = finite_or(buffer.slots[DOG_BUF_DOG_STATE_ID], -1.0);
    // DogStateId::Stray (8) is the core representation of JS DogState.LOST; no
    // separate LOST variant exists.
    let is_stray = (state_id - DogStateId::Stray as u32 as f32).abs() < 1e-4;

    // Off-leash run-off: roam pressure ramps with unattended time and
    // curiosity. A dog that has wandered past the trigger distance runs off
    // once pressure crosses the threshold. Never re-emit while already stray.
    let stray_timer = finite_or(buffer.slots[DOG_BUF_STRAY_CHECK_TIMER], 0.0);
    let pressure = roam_pressure(curiosity, stray_timer);
    // Stray triggers purely on owner distance: a dog that has wandered past
    // the trigger distance runs off regardless of whether it is still inside
    // the visible camera rect.
    if !input.combo.is_on_leash
        && !input.combo.is_pooping
        && !is_recall_active(input)
        && !is_stray
        && owner_distance > STRAY_TRIGGER_DISTANCE_PX
        && curiosity >= STRAY_CURIOSITY_MIN
        && pressure >= STRAY_PRESSURE_THRESHOLD
    {
        events |= DOG_EVENT_STRAY_TRIGGERED;
        buffer.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Stray as u32 as f32;
    }

    // Resolution requires either an active leash (leashing the dog always
    // brings it back under control) or an active recall while within the
    // resolve distance.
    let leash_resolves = input.combo.is_on_leash;
    let recall_resolves =
        is_recall_active(input) && owner_distance < STRAY_RESOLVE_DISTANCE_PX;
    if is_stray && (leash_resolves || recall_resolves) {
        events |= DOG_EVENT_STRAY_RESOLVED;
        // `DogStateId::Follow` does not exist in the contract; `Heel` is the
        // closest "following the owner" state and is what the JS bridge maps
        // to `DogState.FOLLOW`.
        buffer.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Heel as u32 as f32;
        buffer.slots[DOG_BUF_STRAY_CHECK_TIMER] = 0.0;
        // Keep the recall latch alive after resolution so recall remains
        // active until the dog is leashed or the latch naturally expires.
        // This prevents an immediate stray re-trigger while the owner is
        // still recalling the dog.
    }

    if score_social_greet(input) > 0.8 {
        events |= DOG_EVENT_HEARTS_SPAWNED;
    }

    // Persist outputs -----------------------------------------------------
    buffer.slots[DOG_BUF_GAIT_MODE_ID] = gait_index(gait);
    buffer.slots[DOG_BUF_GAIT_PHASE] = next_phase;
    buffer.slots[DOG_BUF_WAG_SPEED] = tail_wag_speed;
    buffer.slots[DOG_BUF_TAIL_ANGLE] = tail_angle;
    buffer.slots[DOG_BUF_NOSE_TWITCH] = nose_twitch;
    write_event_bitmask(buffer, events);

    events
}

// ---------------------------------------------------------------------------
// Top level step
// ---------------------------------------------------------------------------

/// Base target speed for an active utility prior to score/trait scaling.
pub(crate) fn base_desired_speed(active_utility_id: u32) -> f32 {
    match active_utility_id {
        UTIL_ZOOMIES | UTIL_FETCH_BALL => 290.0,
        UTIL_HEEL_FOLLOW | UTIL_RECALL => 220.0,
        UTIL_ROAM_EXPLORE | UTIL_SCOUT_AHEAD | UTIL_PACK_PLAY | UTIL_SOCIAL_GREET => 155.0,
        UTIL_CHECK_IN => 150.0,
        UTIL_LAG_AND_SNIFF => 75.0,
        UTIL_AMBIENT_REST | UTIL_BARK_IMPULSE => 0.0,
        _ => 0.0,
    }
}

/// Clamp a roam waypoint inside the padded camera bounds when the camera is
/// active. Returns the (possibly clamped) waypoint.
///
/// Waypoints must live inside the same padded rect the hard camera clamp
/// enforces, otherwise the post-integration clamp would move the dog away from
/// its waypoint before the arrival check can fire.
fn clamp_waypoint_to_camera(buffer: &DogSimBuffer, wx: f32, wy: f32) -> (f32, f32) {
    let cam_active = finite_or(buffer.slots[DOG_BUF_CAM_ACTIVE], 0.0);
    if cam_active <= 0.5 {
        return (wx, wy);
    }
    let cam_left = buffer.slots[DOG_BUF_CAM_LEFT];
    let cam_right = buffer.slots[DOG_BUF_CAM_RIGHT];
    let cam_top = buffer.slots[DOG_BUF_CAM_TOP];
    let cam_bottom = buffer.slots[DOG_BUF_CAM_BOTTOM];
    // Match `apply_camera_bounds_clamp`: a non-finite bound disables clamping
    // entirely, so the waypoint passes through unchanged.
    if !cam_left.is_finite()
        || !cam_right.is_finite()
        || !cam_top.is_finite()
        || !cam_bottom.is_finite()
    {
        return (wx, wy);
    }
    let pad = CAMERA_BOUNDS_PAD_PX.max(24.0);
    let min_x = cam_left + pad;
    let max_x = cam_right - pad;
    let min_y = cam_top + pad;
    let max_y = cam_bottom - pad;
    // Degenerate/inverted intervals clamp to the camera center, matching
    // `apply_camera_bounds_clamp`.
    let cx = if min_x <= max_x {
        finite_or(wx, min_x).clamp(min_x, max_x)
    } else {
        (cam_left + cam_right) * 0.5
    };
    let cy = if min_y <= max_y {
        finite_or(wy, min_y).clamp(min_y, max_y)
    } else {
        (cam_top + cam_bottom) * 0.5
    };
    (cx, cy)
}

/// Advance persistent off-leash roam waypoints and sniff micro-pauses.
///
/// Returns `true` when the dog is currently in a sniff/look-around pause, in
/// which case the caller should zero the desired speed.
fn advance_roam_waypoints(
    buffer: &mut DogSimBuffer,
    active_utility_id: u32,
    combo: DiscreteCombo,
    dt: f32,
) -> bool {
    if combo.is_on_leash || combo.is_pooping {
        return false;
    }
    if !matches!(active_utility_id, UTIL_ROAM_EXPLORE | UTIL_LAG_AND_SNIFF) {
        return false;
    }
    let now = finite_or(buffer.slots[DOG_BUF_NOW_SEC], 0.0);
    if now <= 0.0 {
        return false;
    }

    let dt = if dt.is_finite() {
        dt.clamp(0.0, 0.1)
    } else {
        0.0
    };

    // Tick the pause and wander timers.
    let pause = (finite_or(buffer.slots[DOG_BUF_ROAM_MICROPAUSE_TIMER], 0.0) - dt).max(0.0);
    buffer.slots[DOG_BUF_ROAM_MICROPAUSE_TIMER] = pause;
    let wtimer = (finite_or(buffer.slots[DOG_BUF_WANDER_TIMER], 0.0) - dt).max(0.0);
    buffer.slots[DOG_BUF_WANDER_TIMER] = wtimer;

    let px = finite_or(buffer.slots[DOG_BUF_POS_X], 0.0);
    let py = finite_or(buffer.slots[DOG_BUF_POS_Y], 0.0);
    let ox = finite_or(buffer.slots[DOG_BUF_OWNER_X], px);
    let oy = finite_or(buffer.slots[DOG_BUF_OWNER_Y], py);

    let wx = finite_or(buffer.slots[DOG_BUF_ROAM_WAYPOINT_X], 0.0);
    let wy = finite_or(buffer.slots[DOG_BUF_ROAM_WAYPOINT_Y], 0.0);
    let waypoint_valid = wx != 0.0 || wy != 0.0;

    // Always keep an existing valid waypoint inside the padded camera bounds,
    // not only when a fresh waypoint is generated. Otherwise a stale
    // out-of-bounds waypoint would be unreachable after the hard clamp.
    if waypoint_valid && finite_or(buffer.slots[DOG_BUF_CAM_ACTIVE], 0.0) > 0.5 {
        let (cx, cy) = clamp_waypoint_to_camera(buffer, wx, wy);
        if cx != wx || cy != wy {
            buffer.slots[DOG_BUF_ROAM_WAYPOINT_X] = cx;
            buffer.slots[DOG_BUF_ROAM_WAYPOINT_Y] = cy;
        }
    }
    let wx = finite_or(buffer.slots[DOG_BUF_ROAM_WAYPOINT_X], 0.0);
    let wy = finite_or(buffer.slots[DOG_BUF_ROAM_WAYPOINT_Y], 0.0);

    // Arrived at the current waypoint: start a natural sniff/look-around pause.
    // Require `wtimer > 0.0` so that once the pause expires (and `wtimer` was
    // zeroed on entry) the arrival branch cannot re-trigger, letting
    // `needs_new` pick a fresh waypoint and resume roaming.
    if waypoint_valid && wtimer > 0.0 && pause <= 0.0 && magnitude(px - wx, py - wy) < 22.0 {
        let seed = rng_read(buffer);
        let mut rng = Mulberry32::new(seed);
        let pause_len = 1.4 + (rng.next_f64() as f32) * 1.6;
        let advanced = (rng.next_f64() * (u32::MAX as f64)) as u32;
        rng_write(buffer, advanced);
        buffer.slots[DOG_BUF_ROAM_MICROPAUSE_TIMER] = pause_len;
        buffer.slots[DOG_BUF_WANDER_TIMER] = 0.0;
        return true;
    }

    // Pick a fresh waypoint when idle, stale, or too far from the owner.
    let needs_new = pause <= 0.0
        && (!waypoint_valid || wtimer <= 0.0 || magnitude(wx - ox, wy - oy) > 380.0);
    if needs_new {
        let seed = rng_read(buffer);
        let mut rng = Mulberry32::new(seed);
        let angle = (rng.next_f64() as f32) * core::f32::consts::TAU;
        // Base roam distance plus stray drift so unattended dogs can wander
        // past the 120px stray trigger distance.
        let curiosity = unit(buffer.slots[DOG_BUF_TRAIT_CURIOSITY]);
        let pressure = roam_pressure(
            curiosity,
            finite_or(buffer.slots[DOG_BUF_STRAY_CHECK_TIMER], 0.0),
        );
        // Stray drift only applies off-leash and while not recalling so
        // leashed/recalled 120px behavior is completely unchanged.
        let recall_active = is_recall_active_raw(buffer, combo);
        let drift = if !combo.is_on_leash && !recall_active {
            STRAY_ROAM_DRIFT_PX * pressure
        } else {
            0.0
        };
        let distance = 65.0 + (rng.next_f64() as f32) * 165.0 + drift;
        let heading = finite_or(buffer.slots[DOG_BUF_OWNER_HEADING], 0.0);
        let owner_moving = finite_or(buffer.slots[DOG_BUF_OWNER_IS_MOVING], 0.0) > 0.5;
        let bias = if owner_moving { 45.0 } else { 0.0 };
        let nx = ox + angle.cos() * distance + heading.cos() * bias;
        let ny = oy + angle.sin() * distance + heading.sin() * bias;
        let wander_len = 4.0 + (rng.next_f64() as f32) * 4.0;
        let advanced = (rng.next_f64() * (u32::MAX as f64)) as u32;
        rng_write(buffer, advanced);
        // Keep the waypoint inside the padded camera bounds so the hard clamp
        // at the end of `step_utility_ai` cannot move the dog off its waypoint
        // before the arrival check fires.
        let (cx, cy) = clamp_waypoint_to_camera(buffer, nx, ny);
        buffer.slots[DOG_BUF_ROAM_WAYPOINT_X] = cx;
        buffer.slots[DOG_BUF_ROAM_WAYPOINT_Y] = cy;
        buffer.slots[DOG_BUF_WANDER_TIMER] = wander_len;
    }

    buffer.slots[DOG_BUF_ROAM_MICROPAUSE_TIMER] > 0.0
}

/// Maintain the scout heading lock across utility transitions.
///
/// - Entering `UTIL_SCOUT_AHEAD` with an invalid lock captures the current
///   owner heading and marks the lock valid.
/// - Leaving `UTIL_SCOUT_AHEAD` clears the lock so re-entry captures fresh.
fn update_scout_lock(buffer: &mut DogSimBuffer, active_utility_id: u32) {
    let lock_valid = finite_or(buffer.slots[DOG_BUF_SCOUT_LOCK_VALID], 0.0) > 0.5;
    if active_utility_id == UTIL_SCOUT_AHEAD {
        if !lock_valid {
            let heading = finite_or(buffer.slots[DOG_BUF_OWNER_HEADING], 0.0);
            buffer.slots[DOG_BUF_SCOUT_LOCK_HEADING] = heading;
        }
        buffer.slots[DOG_BUF_SCOUT_LOCK_VALID] = 1.0;
    } else {
        // Leaving scout always clears the lock explicitly.
        buffer.slots[DOG_BUF_SCOUT_LOCK_VALID] = 0.0;
    }
}

/// Complete an off-leash check-in when the dog is within
/// [`CHECK_IN_COMPLETE_DISTANCE_PX`] of the owner.
///
/// On completion the check-in utility state is cleared and the dog enters a
/// short SNIFF_ROAM pause for [`CHECK_IN_SNIFF_ROAM_DURATION_S`] using the
/// existing roam micro-pause timer. Returns `true` when a completion occurred
/// this tick. Owner geometry being unavailable is a silent no-op.
fn complete_check_in_if_arrived(
    buffer: &mut DogSimBuffer,
    active_utility_id: u32,
    combo: DiscreteCombo,
) -> bool {
    if active_utility_id != UTIL_CHECK_IN || combo.is_on_leash || combo.is_pooping {
        return false;
    }
    let ox = buffer.slots[DOG_BUF_OWNER_X];
    let oy = buffer.slots[DOG_BUF_OWNER_Y];
    if !ox.is_finite() || !oy.is_finite() {
        return false;
    }
    let px = finite_or(buffer.slots[DOG_BUF_POS_X], 0.0);
    let py = finite_or(buffer.slots[DOG_BUF_POS_Y], 0.0);
    if magnitude(px - ox, py - oy) > CHECK_IN_COMPLETE_DISTANCE_PX {
        return false;
    }

    // Clear the check-in utility state and enter a short SNIFF_ROAM pause.
    buffer.slots[DOG_BUF_ACTIVE_UTILITY_ID] = UTIL_LAG_AND_SNIFF as f32;
    buffer.slots[DOG_BUF_ROAM_SUBMODE_ID] = RoamSubModeId::MicroPause as u32 as f32;
    buffer.slots[DOG_BUF_ROAM_MICROPAUSE_TIMER] = CHECK_IN_SNIFF_ROAM_DURATION_S;
    buffer.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Sniff as u32 as f32;
    buffer.slots[DOG_BUF_DOG_VX] = 0.0;
    buffer.slots[DOG_BUF_DOG_VY] = 0.0;
    true
}

pub fn step_utility_ai(
    buffer: &mut DogSimBuffer,
    obstacles: &[WorldObstacle],
    combo: DiscreteCombo,
    dt: f32,
) -> UtilityOutput {
    // A stack snapshot keeps the immutable input view separate from the mutable
    // buffer used by the micro-expression integrator.
    let snapshot = DogSimBuffer {
        slots: buffer.slots,
    };

    let traits = PersonalityTraits {
        curiosity: unit(snapshot.slots[DOG_BUF_TRAIT_CURIOSITY] as f32),
        energy: unit(snapshot.slots[DOG_BUF_TRAIT_ENERGY] as f32),
        stubbornness: unit(snapshot.slots[DOG_BUF_TRAIT_STUBBORNNESS] as f32),
        loyalty: unit(snapshot.slots[DOG_BUF_TRAIT_LOYALTY] as f32),
    };

    let input = UtilityInput {
        buffer: &snapshot,
        combo,
        traits,
        obstacles,
    };

    // Tick down the zoomies cooldown so bursts can recur.
    let dt_clamped = if dt.is_finite() {
        dt.clamp(0.0, 0.1)
    } else {
        0.0
    };

    // Whistle-recall latch: keep the dog in UTIL_RECALL until it arrives at
    // the owner (or the leash/poop state invalidates the recall).
    //
    // The latch must NEVER be started automatically just because the dog is
    // stray: only an explicit whistle / `is_recalled` / an already-running
    // latch may keep it alive.
    let whistle_active = finite_or(buffer.slots[DOG_BUF_CMD_WHISTLE_RECALL], 0.0) > 0.5;
    let latch_before = finite_or(buffer.slots[DOG_BUF_RECALL_HEEL_TIMER], 0.0);
    let recall_already_active = latch_before > 0.0 || whistle_active || combo.is_recalled;

    if whistle_active && !combo.is_on_leash && !combo.is_pooping {
        buffer.slots[DOG_BUF_RECALL_HEEL_TIMER] = 6.0;
    } else if combo.is_on_leash || combo.is_pooping {
        buffer.slots[DOG_BUF_RECALL_HEEL_TIMER] = 0.0;
    } else if latch_before > 0.0 {
        let px = finite_or(buffer.slots[DOG_BUF_POS_X], 0.0);
        let py = finite_or(buffer.slots[DOG_BUF_POS_Y], 0.0);
        let ox = finite_or(buffer.slots[DOG_BUF_OWNER_X], px);
        let oy = finite_or(buffer.slots[DOG_BUF_OWNER_Y], py);
        let owner_distance = magnitude(px - ox, py - oy);
        let is_stray = slot_state(buffer, DOG_BUF_DOG_STATE_ID) == DogStateId::Stray as u32;
        if is_stray {
            // While stray and recall is active, keep the latch alive even when
            // the dog is already within the resolve distance. The latch is
            // cleared inside `integrate_micro_expressions()` only AFTER
            // `DOG_EVENT_STRAY_RESOLVED` is emitted, so the resolve check there
            // still observes an active recall.
            if recall_already_active {
                buffer.slots[DOG_BUF_RECALL_HEEL_TIMER] = (latch_before - dt_clamped).max(0.5);
            } else {
                buffer.slots[DOG_BUF_RECALL_HEEL_TIMER] = 0.0;
            }
        } else if owner_distance < 85.0 {
            buffer.slots[DOG_BUF_RECALL_HEEL_TIMER] = 0.0;
        } else {
            buffer.slots[DOG_BUF_RECALL_HEEL_TIMER] = (latch_before - dt_clamped).max(0.0);
        }
    }

    // Off-leash stray timer: accumulate unattended off-leash time so default
    // dogs can eventually run off. Reset when leashed, recalled, interacting
    // with the ball (fetch), or within `STRAY_ATTENDED_DISTANCE_PX` (40px) of
    // the owner. The timer is intentionally NOT reset merely because the dog is
    // in the `Stray` state: it only clears on `DOG_EVENT_STRAY_RESOLVED` (or
    // one of the reset conditions above).
    {
        // Use the unified recall detection so native callers setting the held
        // `combo.is_recalled` state flag (or the whistle slot / recall latch)
        // also reset the stray timer.
        let recall_active = is_recall_active_raw(buffer, combo);
        let px = finite_or(buffer.slots[DOG_BUF_POS_X], 0.0);
        let py = finite_or(buffer.slots[DOG_BUF_POS_Y], 0.0);
        let ox = finite_or(buffer.slots[DOG_BUF_OWNER_X], px);
        let oy = finite_or(buffer.slots[DOG_BUF_OWNER_Y], py);
        let owner_distance = magnitude(px - ox, py - oy);
        let attended = owner_distance <= STRAY_ATTENDED_DISTANCE_PX;
        // Ball/fetch interaction counts as owner interaction and resets the
        // unattended stray timer alongside leash, recall, and close proximity.
        let ball_interaction = combo.has_ball || ball_active(buffer);
        if combo.is_on_leash || combo.is_pooping || recall_active || attended || ball_interaction {
            buffer.slots[DOG_BUF_STRAY_CHECK_TIMER] = 0.0;
        } else {
            let timer = finite_or(buffer.slots[DOG_BUF_STRAY_CHECK_TIMER], 0.0);
            buffer.slots[DOG_BUF_STRAY_CHECK_TIMER] = (timer + dt_clamped).max(0.0);
        }
    }

    // Stray resolution runs before any steering is computed: a stray dog that
    // is reunited with the owner by proximity or leash attachment returns to
    // the Heel state and emits STRAY_RESOLVED exactly once for the transition.
    let mut resolution_events = 0u32;
    {
        let is_stray = slot_state(buffer, DOG_BUF_DOG_STATE_ID) == DogStateId::Stray as u32;
        if is_stray {
            let px = finite_or(buffer.slots[DOG_BUF_POS_X], 0.0);
            let py = finite_or(buffer.slots[DOG_BUF_POS_Y], 0.0);
            let ox = finite_or(buffer.slots[DOG_BUF_OWNER_X], px);
            let oy = finite_or(buffer.slots[DOG_BUF_OWNER_Y], py);
            let owner_distance = magnitude(px - ox, py - oy);
            if owner_distance < STRAY_RESOLVE_DISTANCE_PX || combo.is_on_leash {
                buffer.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Heel as u32 as f32;
                buffer.slots[DOG_BUF_STRAY_CHECK_TIMER] = 0.0;
                resolution_events |= DOG_EVENT_STRAY_RESOLVED;
            }
        }
    }

    // A stray dog without an active recall holds position: every steer/speed
    // value written below is discarded so roam/zoomies steering cannot drag
    // the dog around while it is lost.
    let stray_standstill = slot_state(buffer, DOG_BUF_DOG_STATE_ID) == DogStateId::Stray as u32
        && !is_recall_active_raw(buffer, combo);

    let (active_utility_id, active_utility_score) = select_best_utility(&input);

    // Maintain the scout heading lock across utility transitions. This must run
    // before steering so the scout target uses the freshly captured heading on
    // the entry tick.
    update_scout_lock(buffer, active_utility_id);

    // Complete an off-leash check-in when the dog has arrived at the owner.
    // Completion rewrites the active utility to a SNIFF_ROAM pause, so the
    // steering/submode below must observe the post-completion utility.
    let check_in_completed = complete_check_in_if_arrived(buffer, active_utility_id, combo);
    let active_utility_id = if check_in_completed {
        UTIL_LAG_AND_SNIFF
    } else {
        active_utility_id
    };

    // Re-snapshot so steering sees the post-completion buffer state (e.g. the
    // cleared check-in utility and the SNIFF_ROAM micro-pause timer).
    let snapshot = if check_in_completed {
        DogSimBuffer {
            slots: buffer.slots,
        }
    } else {
        snapshot
    };
    let input = UtilityInput {
        buffer: &snapshot,
        combo,
        traits,
        obstacles,
    };

    let (mut steer_x, mut steer_y) = compute_steering(&input, active_utility_id);

    // Stray stand-still takes precedence over roam/zoomies steering.
    if stray_standstill {
        steer_x = 0.0;
        steer_y = 0.0;
    }

    // Clamp the facing angle toward the steering direction to the global max
    // turn rate. Skipped while pooping so the squat pose keeps its heading.
    if !combo.is_pooping && magnitude(steer_x, steer_y) > 1e-4 {
        let current_angle = finite_or(buffer.slots[DOG_BUF_DOG_ANGLE], 0.0);
        let target_angle = steer_y.atan2(steer_x);
        let max_delta = MAX_DOG_TURN_RATE * dt_clamped;
        buffer.slots[DOG_BUF_DOG_ANGLE] =
            rotate_toward(current_angle, target_angle, max_delta);
    }

    let (roam_submode, rng_used) = select_roam_submode_internal(&input, active_utility_id);
    let zoomie_path = zoomie_path_for(active_utility_id, &input);
    buffer.slots[DOG_BUF_ZOOMIES_COOLDOWN] =
        (finite_or(buffer.slots[DOG_BUF_ZOOMIES_COOLDOWN], 0.0) - dt_clamped).max(0.0);

    // Advance the zoomies parametric path so the dog actually moves along the
    // figure-8 / orbit / shuttle trajectory instead of stalling at a fixed
    // phase. Zoomies run in distinct playful bursts rather than non-stop.
    if active_utility_id == UTIL_ZOOMIES {
        let timer = finite_or(buffer.slots[DOG_BUF_ZOOMIES_TIMER], 0.0);
        if timer <= 0.0 {
            buffer.slots[DOG_BUF_ZOOMIES_TIMER] = 4.5;
            // Refresh the burst center every time a new burst starts so the
            // dog orbits the owner's current position instead of a stale one.
            buffer.slots[DOG_BUF_ZOOMIES_CENTER_X] =
                finite_or(buffer.slots[DOG_BUF_OWNER_X], 0.0);
            buffer.slots[DOG_BUF_ZOOMIES_CENTER_Y] =
                finite_or(buffer.slots[DOG_BUF_OWNER_Y], 0.0);
        } else {
            let next_timer = (timer - dt_clamped).max(0.0);
            buffer.slots[DOG_BUF_ZOOMIES_TIMER] = next_timer;
            if next_timer <= 0.0 {
                buffer.slots[DOG_BUF_ZOOMIES_COOLDOWN] = 16.0;
            }
        }
        buffer.slots[DOG_BUF_ZOOMIES_PHASE] =
            (finite_or(buffer.slots[DOG_BUF_ZOOMIES_PHASE], 0.0) + dt_clamped * 0.45)
                .rem_euclid(1.0);
        buffer.slots[DOG_BUF_ZOOMIES_ORBIT_ANGLE] =
            (finite_or(buffer.slots[DOG_BUF_ZOOMIES_ORBIT_ANGLE], 0.0) + dt_clamped * 3.2)
                .rem_euclid(core::f32::consts::TAU);
    }

    buffer.slots[DOG_BUF_ACTIVE_UTILITY_ID] = active_utility_id as f32;
    buffer.slots[DOG_BUF_ACTIVE_UTILITY_SCORE] = active_utility_score;
    buffer.slots[DOG_BUF_ROAM_SUBMODE_ID] = roam_index(roam_submode);
    buffer.slots[DOG_BUF_ZOOMIE_PATH_ID] = zoomie_index(zoomie_path);

    if rng_used {
        let old_seed = rng_read(buffer);
        let mut rng = Mulberry32::new(old_seed);
        let advanced = (rng.next_f64() * (u32::MAX as f64)) as u32;
        rng_write(buffer, advanced);
    }

    let mut events = integrate_micro_expressions(buffer, &input, dt);
    if resolution_events != 0 {
        events |= resolution_events;
        write_event_bitmask(buffer, events);
    }

    // Poop lifecycle authority: ticks the timer, enters Poop, runs the squat,
    // and emits DOG_EVENT_POOP_DROPPED exactly once on completion.
    let poop_events = advance_poop_lifecycle(buffer, dt);
    if poop_events != 0 {
        events |= poop_events;
        write_event_bitmask(buffer, events);
    }

    let energy = unit(input.traits.energy);
    let stubbornness = unit(input.traits.stubbornness);
    let trait_scale = (0.85 + 0.25 * energy) * (1.0 - 0.10 * stubbornness);
    let score_scale = 0.75 + 0.25 * unit(active_utility_score);
    let base_speed = base_desired_speed(active_utility_id);
    let mut desired_speed = (base_speed * score_scale * trait_scale).clamp(0.0, 340.0);

    // Unmet care needs (hungry / grooming / tired) slow the dog down so the
    // owner is incentivised to resolve them. Applied to every utility so the
    // reduction is observable regardless of the active behavior.
    if combo.has_need {
        desired_speed *= 0.5;
    }

    // On-leash heel 2D velocity feed-forward: match the owner's walking
    // velocity and add a bounded catch-up vector toward the live left-flank
    // leash slot. When settled at the slot the resulting velocity equals the
    // owner's velocity exactly; when behind it catches up cleanly without
    // overshooting.
    if combo.is_on_leash && active_utility_id == UTIL_HEEL_FOLLOW {
        let owner_vx = finite_or(input.buffer.slots[DOG_BUF_OWNER_VX], 0.0);
        let owner_vy = finite_or(input.buffer.slots[DOG_BUF_OWNER_VY], 0.0);
        let owner_speed = magnitude(owner_vx, owner_vy);
        let slot = compute_leash_slot(
            finite_or(input.buffer.slots[DOG_BUF_OWNER_X], 0.0),
            finite_or(input.buffer.slots[DOG_BUF_OWNER_Y], 0.0),
            owner_vx,
            owner_vy,
            finite_or(input.buffer.slots[DOG_BUF_OWNER_HEADING], 0.0),
            finite_or(input.buffer.slots[DOG_BUF_OWNER_HALF_WIDTH], 0.0),
            finite_or(input.buffer.slots[DOG_BUF_PREFERRED_SIDE_SIGN], 0.0),
        );
        let px = finite_or(input.buffer.slots[DOG_BUF_POS_X], 0.0);
        let py = finite_or(input.buffer.slots[DOG_BUF_POS_Y], 0.0);
        let err_x = slot.target_x - px;
        let err_y = slot.target_y - py;
        let err_dist = magnitude(err_x, err_y);

        // Bounded catch-up vector toward the slot. Inside the slot slop the
        // dog is considered settled and only the owner feed-forward applies.
        let gain = HEEL_CATCH_UP_GAIN_PER_PX;
        let (mut catchup_x, mut catchup_y) = if err_dist <= HEEL_SLOT_SLOP_PX {
            (0.0, 0.0)
        } else {
            (err_x * gain, err_y * gain)
        };
        let catchup_mag = magnitude(catchup_x, catchup_y);
        if catchup_mag > HEEL_CATCH_UP_MAX && catchup_mag > 1e-4 {
            let scale = HEEL_CATCH_UP_MAX / catchup_mag;
            catchup_x *= scale;
            catchup_y *= scale;
        }

        // Combine with the owner velocity.
        let mut vx = owner_vx + catchup_x;
        let mut vy = owner_vy + catchup_y;
        let max_heel_speed = (owner_speed + HEEL_CATCH_UP_MAX).max(base_speed);
        let v_mag = magnitude(vx, vy);
        if v_mag > max_heel_speed && v_mag > 1e-4 {
            let scale = max_heel_speed / v_mag;
            vx *= scale;
            vy *= scale;
        }

        let final_mag = magnitude(vx, vy);
        if final_mag > 1e-4 {
            steer_x = vx / final_mag;
            steer_y = vy / final_mag;
            desired_speed = final_mag.clamp(0.0, 340.0);
        } else {
            steer_x = 0.0;
            steer_y = 0.0;
            desired_speed = 0.0;
        }
    }

    // A sniff/look-around pause stops the dog calmly instead of orbiting.
    if advance_roam_waypoints(buffer, active_utility_id, combo, dt) {
        desired_speed = 0.0;
    }

    // Stray stand-still is authoritative over every steering/waypoint write.
    if stray_standstill {
        steer_x = 0.0;
        steer_y = 0.0;
        desired_speed = 0.0;
    }

    let ear_target_raw = 0.15
        + 0.35 * unit(input.traits.curiosity as f32)
        + 0.20 * unit(input.traits.energy as f32)
        + 0.10 * unit(input.traits.loyalty as f32);
    let ear_target = if ear_target_raw.is_finite() {
        ear_target_raw.clamp(0.0, 0.5)
    } else {
        0.0
    };

    // Hard camera bounds clamp: keep the dog inside the active camera rect
    // after position integration, force application, and roam waypoint
    // advancement. Skipped for Stray and inactive cameras. Runs last so the
    // clamp is authoritative over every earlier position/velocity write.
    {
        let raw_pos_x = buffer.slots[DOG_BUF_POS_X];
        let raw_pos_y = buffer.slots[DOG_BUF_POS_Y];
        let raw_vel_x = buffer.slots[DOG_BUF_VEL_X];
        let raw_vel_y = buffer.slots[DOG_BUF_VEL_Y];
        let had_non_finite = !raw_pos_x.is_finite()
            || !raw_pos_y.is_finite()
            || !raw_vel_x.is_finite()
            || !raw_vel_y.is_finite();

        let mut position = (finite_or(raw_pos_x, 0.0), finite_or(raw_pos_y, 0.0));
        let mut velocity = (finite_or(raw_vel_x, 0.0), finite_or(raw_vel_y, 0.0));
        let is_stray = slot_state(buffer, DOG_BUF_DOG_STATE_ID) == DogStateId::Stray as u32;
        let state_id = if is_stray {
            DogStateId::Stray
        } else {
            DogStateId::Idle
        };
        // Pass raw camera bounds (no NaN pre-defaulting) so non-finite bounds
        // safely skip clamping instead of clamping to `(0, 0)`.
        let cam_active = buffer.slots[DOG_BUF_CAM_ACTIVE];
        let cam_left = buffer.slots[DOG_BUF_CAM_LEFT];
        let cam_right = buffer.slots[DOG_BUF_CAM_RIGHT];
        let cam_top = buffer.slots[DOG_BUF_CAM_TOP];
        let cam_bottom = buffer.slots[DOG_BUF_CAM_BOTTOM];
        // On-leash dogs follow the owner/leash and recalling dogs must reach
        // the owner, so the hard camera clamp is skipped for both. The clamp is
        // also skipped when the owner is outside the camera rect: this happens
        // transiently right after a zone warp before the camera snaps to the
        // new zone, and clamping then would trap the dog at the old bounds.
        // Non-finite sanitization is still committed so bad values never
        // persist in the buffer.
        let owner_outside_camera = {
            let ox = buffer.slots[DOG_BUF_OWNER_X];
            let oy = buffer.slots[DOG_BUF_OWNER_Y];
            cam_active.is_finite()
                && cam_active > 0.5
                && cam_left.is_finite()
                && cam_right.is_finite()
                && cam_top.is_finite()
                && cam_bottom.is_finite()
                && ox.is_finite()
                && oy.is_finite()
                && (ox < cam_left || ox > cam_right || oy < cam_top || oy > cam_bottom)
        };
        let skip_clamp =
            combo.is_on_leash || active_utility_id == UTIL_RECALL || owner_outside_camera;
        let modified = if skip_clamp {
            false
        } else {
            apply_camera_bounds_clamp(
                &mut position,
                &mut velocity,
                state_id,
                cam_active,
                cam_left,
                cam_right,
                cam_top,
                cam_bottom,
            )
        };
        // Commit sanitized finite values even when the clamp made no changes,
        // so non-finite inputs never persist in the buffer.
        if modified || had_non_finite {
            buffer.slots[DOG_BUF_POS_X] = position.0;
            buffer.slots[DOG_BUF_POS_Y] = position.1;
            buffer.slots[DOG_BUF_VEL_X] = velocity.0;
            buffer.slots[DOG_BUF_VEL_Y] = velocity.1;
        }

        // The clamp only mutates `(position, velocity)` in the buffer. Steering
        // and desired speed are intentionally left untouched: zeroing them here
        // froze zoomies, stalled multi-state variety, and flipped social
        // steering 180 degrees at the boundary.
    }

    let desired_gait = gait_from_speed(desired_speed);

    UtilityOutput {
        active_utility_id,
        active_utility_score,
        steer_x,
        steer_y,
        desired_speed,
        desired_gait,
        roam_submode,
        zoomie_path,
        ear_target_left: ear_target,
        ear_target_right: ear_target,
        tail_wag_speed: finite_or(buffer.slots[DOG_BUF_WAG_SPEED], 0.0),
        tail_angle: finite_or(buffer.slots[DOG_BUF_TAIL_ANGLE], 0.0),
        nose_twitch: finite_or(buffer.slots[DOG_BUF_NOSE_TWITCH], 0.0),
        events,
    }
}

// ---------------------------------------------------------------------------
// Command authority / state machine (unification-049)
// ---------------------------------------------------------------------------

pub const WHISTLE_COOLDOWN_S: f32 = 8.0;
pub const SOCIAL_COOLDOWN_S: f32 = 3.0;
pub const PRAISE_COOLDOWN_S: f32 = 2.0;
pub const PET_TIMER_S: f32 = 1.0;
pub const PRAISE_TIMER_S: f32 = 1.0;
pub const BARK_TIMER_S: f32 = 0.6;
pub const ZOOMIES_TIMER_S: f32 = 3.0;
pub const SUNNY_ROLL_DURATION_S: f32 = 2.0;
pub const SUNNY_ROLL_COOLDOWN_S: f32 = 5.0;
pub const PACK_PLAY_START_DISTANCE_PX: f32 = 40.0;
pub const PACK_PLAY_BREAK_DISTANCE_PX: f32 = 48.0;
pub const PACK_PLAY_DURATION_S: f32 = 8.0;
pub const PACK_PLAY_BREAK_TIME_S: f32 = 0.5;
pub const RECALL_ARRIVE_DISTANCE_PX: f32 = 24.0;

/// Duration of the PlayBow phase before transitioning into PackPlay (seconds).
pub const PACK_PLAY_BOW_DURATION_S: f32 = 0.6;
/// Maximum distance to the peer before active pack play breaks (px).
pub const PACK_PLAY_MAX_PEER_DISTANCE_PX: f32 = 180.0;
/// Minimum separation from the peer while playing (px).
pub const PACK_PLAY_PEER_SEPARATION_PX: f32 = 32.0;
/// Target orbit radius around the peer (px).
pub const PACK_PLAY_ORBIT_RADIUS_PX: f32 = 42.0;
/// Maximum tangential speed while orbiting the peer (px/s).
pub const PACK_PLAY_TANGENTIAL_SPEED_MAX: f32 = 60.0;
/// Maximum per-second turn rate applied to all dog angle updates (rad/s).
pub const MAX_DOG_TURN_RATE: f32 = 8.0;

/// Fetch timeout (seconds) before the fetch transition is abandoned.
pub const FETCH_TIMER_S: f32 = 10.0;

// Command bits ordered from highest to lowest priority.
pub const DOG_CMD_CLEAR_PENDING: u32 = 1 << 0;
pub const DOG_CMD_WHISTLE_RECALL: u32 = 1 << 1;
pub const DOG_CMD_PET: u32 = 1 << 2;
pub const DOG_CMD_PRAISE: u32 = 1 << 3;
pub const DOG_CMD_BARK: u32 = 1 << 4;
pub const DOG_CMD_ZOOMIES: u32 = 1 << 5;
pub const DOG_CMD_FETCH_BALL: u32 = 1 << 6;
pub const DOG_CMD_PACK_PLAY_START: u32 = 1 << 7;
pub const DOG_CMD_PACK_PLAY_BREAK: u32 = 1 << 8;

// Command input slots (stable contract inputs). Pack-play start/break bits are
// carried in the packed `DOG_BUF_COMMAND_FLAGS` slot (62), not aliased to 63.
pub const DOG_BUF_CMD_CLEAR_PENDING: usize = DOG_BUF_RESERVED_INPUT_0;

// Transition-state model (unification-049). Recall and fetch cannot coexist.
#[repr(u32)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TransitionStateId {
    Idle = 0,
    ToOwner = 1,
    ToBall = 2,
}

#[repr(u32)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SunnyRollStateId {
    None = 0,
    Rolling = 1,
    Finished = 2,
}

#[repr(u32)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PackPlayStateId {
    None = 0,
    PlayBow = 1,
    PackPlay = 2,
}

#[derive(Clone, Copy, Debug)]
pub struct DogAiContext<'a> {
    pub owner_x: f32,
    pub owner_y: f32,
    pub ball_available: bool,
    pub ball_held_by_dog: bool,
    pub sunny_zone_contains_dog: bool,
    pub pack_partner_available: bool,
    pub pack_partner_id: f32,
    pub pack_partner_x: f32,
    pub pack_partner_y: f32,
    pub care_is_hungry: bool,
    pub care_needs_grooming: bool,
    pub care_is_tired: bool,
    pub obstacles: &'a [WorldObstacle],
}

fn slot_value(buf: &DogSimBuffer, index: usize) -> f32 {
    finite_or(buf.slots[index], 0.0)
}

fn slot_flag(buf: &DogSimBuffer, index: usize) -> bool {
    buf.slots[index].is_finite() && buf.slots[index] > 0.5
}

fn slot_state(buf: &DogSimBuffer, index: usize) -> u32 {
    let raw = slot_value(buf, index);
    if raw <= 0.0 {
        0
    } else {
        raw.round() as u32
    }
}

fn decrement_slot(buf: &mut DogSimBuffer, index: usize, dt: f32) {
    let current = finite_or(buf.slots[index], 0.0);
    buf.slots[index] = (current - dt).max(0.0);
}

fn increment_accept_count(buf: &mut DogSimBuffer) {
    let current = finite_or(buf.slots[DOG_BUF_COMMAND_ACCEPT_COUNT], 0.0);
    buf.slots[DOG_BUF_COMMAND_ACCEPT_COUNT] = current + 1.0;
}

fn increment_reject_count(buf: &mut DogSimBuffer) {
    let current = finite_or(buf.slots[DOG_BUF_COMMAND_REJECT_COUNT], 0.0);
    buf.slots[DOG_BUF_COMMAND_REJECT_COUNT] = current + 1.0;
}

fn distance_between(ax: f32, ay: f32, bx: f32, by: f32) -> f32 {
    let dx = finite_or(ax, 0.0) - finite_or(bx, 0.0);
    let dy = finite_or(ay, 0.0) - finite_or(by, 0.0);
    let d = (dx * dx + dy * dy).sqrt();
    if d.is_finite() {
        d
    } else {
        0.0
    }
}

// ---------------------------------------------------------------------------
// Peer resolution + angle steering helpers (pack social / anti-spin orbit)
// ---------------------------------------------------------------------------

#[derive(Clone, Copy, Debug)]
struct RuntimePeer {
    id: f32,
    x: f32,
    y: f32,
    distance: f32,
}

/// Resolve the nearest runtime peer from the `DOG_BUF_PEER0..3` slot array.
///
/// Reads `DOG_BUF_PEER_COUNT` (clamped to `0..=4`) and picks the nearest peer
/// whose `(x, y)` slots are finite. The returned id is `(i + 1)` so pack play
/// can track the exact runtime-selected partner. Returns `None` when no peers
/// are present or none have finite positions.
fn runtime_peer(buf: &DogSimBuffer, px: f32, py: f32) -> Option<RuntimePeer> {
    let peer_count = (finite_or(buf.slots[DOG_BUF_PEER_COUNT], 0.0) as usize).min(4);
    if peer_count == 0 {
        return None;
    }
    let mut best: Option<RuntimePeer> = None;
    for i in 0..peer_count {
        let x = buf.slots[DOG_BUF_PEER0_X + i * 2];
        let y = buf.slots[DOG_BUF_PEER0_Y + i * 2];
        if !x.is_finite() || !y.is_finite() {
            continue;
        }
        let distance = distance_between(px, py, x, y);
        if best.map_or(true, |b| distance < b.distance) {
            best = Some(RuntimePeer {
                id: (i + 1) as f32,
                x,
                y,
                distance,
            });
        }
    }
    best
}

/// Shortest-arc signed delta from `from` to `to`, wrapped into `(-PI, PI]`.
fn wrapped_angle_delta(from: f32, to: f32) -> f32 {
    let two_pi = core::f32::consts::TAU;
    let mut d = to - from;
    if !d.is_finite() {
        return 0.0;
    }
    d %= two_pi;
    if d > core::f32::consts::PI {
        d -= two_pi;
    } else if d < -core::f32::consts::PI {
        d += two_pi;
    }
    if d.is_finite() {
        d
    } else {
        0.0
    }
}

/// Rotate `current` toward `target` by at most `max_delta` radians along the
/// shortest arc. Non-finite inputs degrade gracefully (never produces NaN).
fn rotate_toward(current: f32, target: f32, max_delta: f32) -> f32 {
    if !current.is_finite() {
        return if target.is_finite() { target } else { 0.0 };
    }
    if !target.is_finite() {
        return current;
    }
    if !max_delta.is_finite() || max_delta <= 0.0 {
        return current;
    }
    let delta = wrapped_angle_delta(current, target);
    let step = delta.clamp(-max_delta, max_delta);
    let next = current + step;
    if next.is_finite() {
        next
    } else {
        current
    }
}


fn collect_command_flags(buf: &DogSimBuffer) -> u32 {
    let mut flags = 0;
    if slot_flag(buf, DOG_BUF_CMD_WHISTLE_RECALL) {
        flags |= DOG_CMD_WHISTLE_RECALL;
    }
    if slot_flag(buf, DOG_BUF_CMD_PET) {
        flags |= DOG_CMD_PET;
    }
    if slot_flag(buf, DOG_BUF_CMD_PRAISE) {
        flags |= DOG_CMD_PRAISE;
    }
    if slot_flag(buf, DOG_BUF_CMD_BARK) {
        flags |= DOG_CMD_BARK;
    }
    if slot_flag(buf, DOG_BUF_CMD_TRIGGER_ZOOMIES) {
        flags |= DOG_CMD_ZOOMIES;
    }
    if slot_flag(buf, DOG_BUF_CMD_FETCH_BALL) {
        flags |= DOG_CMD_FETCH_BALL;
    }
    let packed = slot_value(buf, DOG_BUF_COMMAND_FLAGS);
    if packed > 0.0 {
        flags |= (packed.round() as u32) & 0x1FF;
    }
    flags
}

fn clear_command_flags(buf: &mut DogSimBuffer) {
    for index in [
        DOG_BUF_CMD_WHISTLE_RECALL,
        DOG_BUF_CMD_PET,
        DOG_BUF_CMD_PRAISE,
        DOG_BUF_CMD_BARK,
        DOG_BUF_CMD_TRIGGER_ZOOMIES,
        DOG_BUF_CMD_FETCH_BALL,
        DOG_BUF_COMMAND_FLAGS,
    ] {
        buf.slots[index] = 0.0;
    }
}

fn select_command(flags: u32) -> u32 {
    for bit in [
        DOG_CMD_CLEAR_PENDING,
        DOG_CMD_WHISTLE_RECALL,
        DOG_CMD_PET,
        DOG_CMD_PRAISE,
        DOG_CMD_BARK,
        DOG_CMD_ZOOMIES,
        DOG_CMD_FETCH_BALL,
        DOG_CMD_PACK_PLAY_START,
        DOG_CMD_PACK_PLAY_BREAK,
    ] {
        if flags & bit != 0 {
            return bit;
        }
    }
    0
}

fn finish_recall(buf: &mut DogSimBuffer, events: &mut u32) {
    buf.slots[DOG_BUF_TRANSITION_STATE] = TransitionStateId::Idle as u32 as f32;
    buf.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Idle as u32 as f32;
    buf.slots[DOG_BUF_DOG_VX] = 0.0;
    buf.slots[DOG_BUF_DOG_VY] = 0.0;
    *events |= DOG_EVENT_RECALL_ARRIVED;
}

fn advance_recall(buf: &mut DogSimBuffer, ctx: &DogAiContext<'_>, dt: f32, events: &mut u32) {
    if slot_state(buf, DOG_BUF_TRANSITION_STATE) != TransitionStateId::ToOwner as u32 {
        return;
    }
    let dog_x = slot_value(buf, DOG_BUF_DOG_X);
    let dog_y = slot_value(buf, DOG_BUF_DOG_Y);
    let dx = ctx.owner_x - dog_x;
    let dy = ctx.owner_y - dog_y;
    let dist = (dx * dx + dy * dy).sqrt();
    if !dist.is_finite() {
        return;
    }
    // Arrival is checked even while rolling so the recall can complete.
    if dist <= RECALL_ARRIVE_DISTANCE_PX {
        finish_recall(buf, events);
        return;
    }
    // Suppress movement while the dog is rolling in a sunny zone.
    if slot_state(buf, DOG_BUF_SUNNY_ROLL_STATE) == SunnyRollStateId::Rolling as u32 {
        return;
    }
    let speed = base_desired_speed(UTIL_RECALL);
    let step = (speed * dt).min(dist);
    let nx = dog_x + dx / dist * step;
    let ny = dog_y + dy / dist * step;
    buf.slots[DOG_BUF_DOG_X] = nx;
    buf.slots[DOG_BUF_DOG_Y] = ny;
    buf.slots[DOG_BUF_DOG_VX] = dx / dist * speed;
    buf.slots[DOG_BUF_DOG_VY] = dy / dist * speed;
    if distance_between(nx, ny, ctx.owner_x, ctx.owner_y) <= RECALL_ARRIVE_DISTANCE_PX {
        finish_recall(buf, events);
    }
}

fn advance_fetch(buf: &mut DogSimBuffer, ctx: &DogAiContext<'_>, events: &mut u32) {
    if slot_state(buf, DOG_BUF_TRANSITION_STATE) != TransitionStateId::ToBall as u32 {
        return;
    }
    if ctx.ball_held_by_dog {
        buf.slots[DOG_BUF_IS_BALL_HELD] = 1.0;
        buf.slots[DOG_BUF_TRANSITION_STATE] = TransitionStateId::Idle as u32 as f32;
        buf.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Idle as u32 as f32;
        *events |= DOG_EVENT_FETCH_COMPLETED;
    }
}

fn advance_sunny_roll(
    buf: &mut DogSimBuffer,
    ctx: &DogAiContext<'_>,
    events: &mut u32,
    events_hi: &mut u64,
) {
    let sunny = ctx.sunny_zone_contains_dog;
    let mut state = slot_state(buf, DOG_BUF_SUNNY_ROLL_STATE);
    let timer = slot_value(buf, DOG_BUF_SUNNY_ROLL_TIMER);

    if state == SunnyRollStateId::Rolling as u32 {
        if timer <= 0.0 {
            state = SunnyRollStateId::Finished as u32;
            buf.slots[DOG_BUF_SUNNY_ROLL_TIMER] = SUNNY_ROLL_COOLDOWN_S;
            *events |= DOG_EVENT_SUNNY_ROLL_FINISHED;
        }
    } else if state == SunnyRollStateId::Finished as u32 && timer <= 0.0 {
        state = SunnyRollStateId::None as u32;
    }

    // Entry detection also runs in the same step as cooldown expiry.
    if state == SunnyRollStateId::None as u32 {
        let was_sunny = (slot_value(buf, DOG_BUF_STATE_FLAGS) as u32) & 1 != 0;
        let pack_state = slot_state(buf, DOG_BUF_PACK_PLAY_STATE);
        let pack_active = pack_state == PackPlayStateId::PlayBow as u32
            || pack_state == PackPlayStateId::PackPlay as u32;
        let cooldown_ready = slot_value(buf, DOG_BUF_SUNNY_ROLL_TIMER) <= 0.0;
        if !was_sunny && sunny && !pack_active && cooldown_ready {
            state = SunnyRollStateId::Rolling as u32;
            buf.slots[DOG_BUF_SUNNY_ROLL_TIMER] = SUNNY_ROLL_DURATION_S;
            *events |= DOG_EVENT_SUNNY_ROLL_STARTED;
            *events_hi |= DOG_EVENT_SUNNY_ZONE_ENTERED;
        }
    }

    buf.slots[DOG_BUF_SUNNY_ROLL_STATE] = state as f32;
    let mut flags = slot_value(buf, DOG_BUF_STATE_FLAGS) as u32;
    if sunny {
        flags |= 1;
    } else {
        flags &= !1;
    }
    buf.slots[DOG_BUF_STATE_FLAGS] = flags as f32;
}

/// Clears pack-play state, zeroes its timer/partner/velocity, and emits
/// `DOG_EVENT_PACK_PLAY_BROKEN` exactly once when a play state was active.
/// When `exit_social` is set the dog state is reset to Idle (unless a
/// higher-priority state already owns it).
fn break_pack_play(buf: &mut DogSimBuffer, exit_social: bool, events: &mut u32) {
    let state = slot_state(buf, DOG_BUF_PACK_PLAY_STATE);
    let was_active = state == PackPlayStateId::PlayBow as u32
        || state == PackPlayStateId::PackPlay as u32;
    if !was_active {
        return;
    }
    buf.slots[DOG_BUF_PACK_PLAY_STATE] = PackPlayStateId::None as u32 as f32;
    buf.slots[DOG_BUF_PACK_PLAY_TIMER] = 0.0;
    buf.slots[DOG_BUF_PACK_PLAY_PARTNER_ID] = 0.0;
    // Only zero velocity on an actual social break/exit. When yielding to a
    // higher-priority state (Recall/Fetch/Poop/Stray) the owning state keeps
    // its own velocity.
    if exit_social {
        buf.slots[DOG_BUF_DOG_VX] = 0.0;
        buf.slots[DOG_BUF_DOG_VY] = 0.0;
        let dog_state = slot_state(buf, DOG_BUF_DOG_STATE_ID);
        if dog_state == DogStateId::PlayBow as u32 || dog_state == DogStateId::PackPlay as u32 {
            buf.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Idle as u32 as f32;
        }
    }
    *events |= DOG_EVENT_PACK_PLAY_BROKEN;
}

/// Orbit velocity (px/s) for the pack-play ring around a peer.
///
/// The radial term corrects toward the ~42px ring and the minimum-separation
/// berth term pushes the dog out of the 32px zone. The tangential term makes
/// the dog circle the peer without spinning in place.
fn pack_orbit_velocity(
    px: f32,
    py: f32,
    peer_x: f32,
    peer_y: f32,
    current_angle: f32,
) -> (f32, f32) {
    let rx = px - peer_x;
    let ry = py - peer_y;
    let dist = magnitude(rx, ry);
    let (ux, uy) = if dist > 1e-4 {
        (rx / dist, ry / dist)
    } else {
        let c = current_angle.cos();
        let s = current_angle.sin();
        if c.is_finite() && s.is_finite() {
            (c, s)
        } else {
            (1.0, 0.0)
        }
    };

    let radial_error = dist - PACK_PLAY_ORBIT_RADIUS_PX;
    let mut outward_speed = if radial_error.abs() < 0.5 {
        0.0
    } else {
        (-radial_error * 4.0).clamp(-80.0, 80.0)
    };
    if dist < PACK_PLAY_PEER_SEPARATION_PX {
        let push =
            ((PACK_PLAY_PEER_SEPARATION_PX - dist) / PACK_PLAY_PEER_SEPARATION_PX).clamp(0.0, 1.0);
        outward_speed = outward_speed.max(push * 160.0);
    }

    let taper = (radial_error.abs() / 6.0).clamp(0.0, 1.0);
    let tangential_speed = (PACK_PLAY_TANGENTIAL_SPEED_MAX * taper)
        .clamp(0.0, PACK_PLAY_TANGENTIAL_SPEED_MAX);

    let tan_x = -uy;
    let tan_y = ux;
    let vx = ux * outward_speed + tan_x * tangential_speed;
    let vy = uy * outward_speed + tan_y * tangential_speed;
    (
        if vx.is_finite() { vx } else { 0.0 },
        if vy.is_finite() { vy } else { 0.0 },
    )
}

/// Progress the PlayBow -> PackPlay social state machine. Orbit movement is
/// driven through velocity/steering; no direct position writes happen here so
/// world collision and boundary handling in the orchestration layer is kept.
fn advance_pack_social(
    buf: &mut DogSimBuffer,
    dt_raw: f32,
    started_this_step: bool,
    events: &mut u32,
) {
    let state = slot_state(buf, DOG_BUF_PACK_PLAY_STATE);
    if state != PackPlayStateId::PlayBow as u32 && state != PackPlayStateId::PackPlay as u32 {
        return;
    }
    if !dt_raw.is_finite() || dt_raw <= 0.0 {
        return;
    }
    let px = slot_value(buf, DOG_BUF_DOG_X);
    let py = slot_value(buf, DOG_BUF_DOG_Y);

    // Higher-priority states interrupt play without clobbering that state.
    let dog_state = slot_state(buf, DOG_BUF_DOG_STATE_ID);
    let high_priority = dog_state == DogStateId::Recall as u32
        || dog_state == DogStateId::Fetch as u32
        || dog_state == DogStateId::Poop as u32
        || dog_state == DogStateId::Stray as u32;
    if high_priority {
        break_pack_play(buf, false, events);
        return;
    }

    // Resolve the runtime-selected partner only. If it is unavailable, has
    // changed identity, or its position is invalid, the play is broken and no
    // substitute peer is chosen.
    let stored_id = slot_value(buf, DOG_BUF_PACK_PLAY_PARTNER_ID);
    let peer = match runtime_peer(buf, px, py) {
        Some(p) if p.id == stored_id => p,
        _ => {
            break_pack_play(buf, true, events);
            return;
        }
    };
    if peer.distance > PACK_PLAY_MAX_PEER_DISTANCE_PX {
        break_pack_play(buf, true, events);
        return;
    }

    let current_angle = slot_value(buf, DOG_BUF_DOG_ANGLE);
    let max_turn = MAX_DOG_TURN_RATE * dt_raw;

    // Keep the partner id in sync with the resolved peer.
    buf.slots[DOG_BUF_PACK_PLAY_PARTNER_ID] = peer.id;

    if state == PackPlayStateId::PlayBow as u32 {
        // Face the peer, pause movement, count down the bow timer.
        let dx = peer.x - px;
        let dy = peer.y - py;
        let dist = magnitude(dx, dy);
        let next_angle = if dist > 1e-4 {
            rotate_toward(current_angle, dy.atan2(dx), max_turn)
        } else {
            current_angle
        };
        buf.slots[DOG_BUF_DOG_ANGLE] = next_angle;
        buf.slots[DOG_BUF_DOG_VX] = 0.0;
        buf.slots[DOG_BUF_DOG_VY] = 0.0;
        buf.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::PlayBow as u32 as f32;

        if !started_this_step {
            let timer = slot_value(buf, DOG_BUF_PACK_PLAY_TIMER) - dt_raw;
            if timer <= 0.0 {
                buf.slots[DOG_BUF_PACK_PLAY_TIMER] = 0.0;
                buf.slots[DOG_BUF_PACK_PLAY_STATE] = PackPlayStateId::PackPlay as u32 as f32;
                buf.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::PackPlay as u32 as f32;
                *events |= DOG_EVENT_PACK_PLAY_STARTED;
            } else {
                buf.slots[DOG_BUF_PACK_PLAY_TIMER] = timer;
            }
        }
        return;
    }

    // --- PackPlay: anti-spinning orbit driven by velocity only. ---
    // Position is intentionally NOT written here: the orchestration layer
    // integrates velocity so collision/boundary handling is preserved.
    buf.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::PackPlay as u32 as f32;
    let (vx, vy) = pack_orbit_velocity(px, py, peer.x, peer.y, current_angle);
    buf.slots[DOG_BUF_DOG_VX] = vx;
    buf.slots[DOG_BUF_DOG_VY] = vy;

    // Face the movement direction with the global turn-rate clamp.
    let speed = magnitude(vx, vy);
    let next_angle = if speed > 1e-4 {
        rotate_toward(current_angle, vy.atan2(vx), max_turn)
    } else {
        current_angle
    };
    buf.slots[DOG_BUF_DOG_ANGLE] = next_angle;
}

fn advance_needs(buf: &mut DogSimBuffer, ctx: &DogAiContext<'_>, events: &mut u32) {
    // Compare against the buffer's own need flags directly (no shadow bits in
    // `DOG_BUF_STATE_FLAGS`, which is reserved for the sunny-zone flag).
    let was_hungry = slot_flag(buf, DOG_BUF_IS_HUNGRY);
    let was_grooming = slot_flag(buf, DOG_BUF_NEEDS_GROOMING);
    let was_tired = slot_flag(buf, DOG_BUF_IS_TIRED);

    if ctx.care_is_hungry && !was_hungry {
        *events |= DOG_EVENT_NEED_HUNGRY;
    }
    if ctx.care_needs_grooming && !was_grooming {
        *events |= DOG_EVENT_NEED_GROOMING;
    }
    if ctx.care_is_tired && !was_tired {
        *events |= DOG_EVENT_NEED_TIRED;
    }

    // Hydrate the buffer's need flags from the context.
    buf.slots[DOG_BUF_IS_HUNGRY] = if ctx.care_is_hungry { 1.0 } else { 0.0 };
    buf.slots[DOG_BUF_NEEDS_GROOMING] = if ctx.care_needs_grooming { 1.0 } else { 0.0 };
    buf.slots[DOG_BUF_IS_TIRED] = if ctx.care_is_tired { 1.0 } else { 0.0 };
}

/// Advance the command-authority state machine by one tick.
///
/// Commands are processed exactly once in the locked priority order. Invalid
/// `dt_s` values are rejected before any timer is advanced. All state is stored
/// in the fixed-size shared buffer; this path is allocation free.
pub fn step_dog_utility_ai(buf: &mut DogSimBuffer, ctx: &DogAiContext<'_>, dt_s: f32) -> u32 {
    if !dt_s.is_finite() || dt_s <= 0.0 {
        write_event_mask64(buf, DOG_EVENT_COMMAND_REJECTED as u64);
        return DOG_EVENT_COMMAND_REJECTED;
    }

    for index in [
        DOG_BUF_SOCIAL_COOLDOWN,
        DOG_BUF_WHISTLE_COOLDOWN,
        DOG_BUF_PET_TIMER,
        DOG_BUF_PRAISE_TIMER,
        DOG_BUF_BARK_TIMER,
        DOG_BUF_ZOOMIES_TIMER,
        DOG_BUF_SUNNY_ROLL_TIMER,
        DOG_BUF_FETCH_TIMER,
    ] {
        decrement_slot(buf, index, dt_s);
    }

    let mut events = 0u32;
    let mut events_hi = 0u64;
    // Tracks whether PACK_PLAY_START was accepted this step so the PlayBow
    // timer is not decremented on the very frame it is initialised.
    let mut pack_started_this_step = false;
    let flags = collect_command_flags(buf);
    if flags != 0 {
        let selected = select_command(flags);
        clear_command_flags(buf);

        // Any additional lower-priority command bits in the same step are
        // rejected: only the highest-priority command is processed.
        let extra = flags & !selected;
        if extra != 0 {
            increment_reject_count(buf);
            events |= DOG_EVENT_COMMAND_REJECTED;
        }

        match selected {
            DOG_CMD_CLEAR_PENDING => {
                // Only clears pending command flags; no state mutation.
            }
            DOG_CMD_WHISTLE_RECALL => {
                if slot_value(buf, DOG_BUF_SOCIAL_COOLDOWN) > 0.0 {
                    increment_reject_count(buf);
                    events |= DOG_EVENT_COMMAND_REJECTED;
                    events_hi |= DOG_EVENT_SOCIAL_COOLDOWN_REJECT;
                } else {
                    increment_accept_count(buf);
                    buf.slots[DOG_BUF_TRANSITION_STATE] =
                        TransitionStateId::ToOwner as u32 as f32;
                    buf.slots[DOG_BUF_SOCIAL_COOLDOWN] = SOCIAL_COOLDOWN_S;
                    buf.slots[DOG_BUF_WHISTLE_COOLDOWN] = WHISTLE_COOLDOWN_S;
                    buf.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Recall as u32 as f32;
                    events |= DOG_EVENT_WHISTLE_RECALL_STARTED;
                    // Emitted on every accepted whistle.
                    events |= DOG_EVENT_TRANSITION_STATE_CHANGED;
                }
            }
            DOG_CMD_PET => {
                if slot_value(buf, DOG_BUF_SOCIAL_COOLDOWN) > 0.0 {
                    increment_reject_count(buf);
                    events |= DOG_EVENT_COMMAND_REJECTED;
                    events_hi |= DOG_EVENT_SOCIAL_COOLDOWN_REJECT;
                } else {
                    increment_accept_count(buf);
                    buf.slots[DOG_BUF_PET_TIMER] = PET_TIMER_S;
                    buf.slots[DOG_BUF_SOCIAL_COOLDOWN] = SOCIAL_COOLDOWN_S;
                    events |= DOG_EVENT_PET_ACCEPTED;
                }
            }
            DOG_CMD_PRAISE => {
                if slot_value(buf, DOG_BUF_SOCIAL_COOLDOWN) > 0.0 {
                    increment_reject_count(buf);
                    events |= DOG_EVENT_COMMAND_REJECTED;
                    events_hi |= DOG_EVENT_SOCIAL_COOLDOWN_REJECT;
                } else {
                    increment_accept_count(buf);
                    buf.slots[DOG_BUF_PRAISE_TIMER] = PRAISE_TIMER_S;
                    buf.slots[DOG_BUF_SOCIAL_COOLDOWN] = PRAISE_COOLDOWN_S;
                    events |= DOG_EVENT_PRAISE_ACCEPTED;
                }
            }
            DOG_CMD_BARK => {
                increment_accept_count(buf);
                buf.slots[DOG_BUF_BARK_TIMER] = BARK_TIMER_S;
                buf.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Bark as u32 as f32;
                events |= DOG_EVENT_BARK;
            }
            DOG_CMD_ZOOMIES => {
                increment_accept_count(buf);
                buf.slots[DOG_BUF_ZOOMIES_TIMER] = ZOOMIES_TIMER_S;
                buf.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Zoomies as u32 as f32;
                events |= DOG_EVENT_ZOOMIES_STARTED;
            }
            DOG_CMD_FETCH_BALL => {
                let already_held = ctx.ball_held_by_dog || slot_flag(buf, DOG_BUF_IS_BALL_HELD);
                if !ctx.ball_available || already_held {
                    increment_reject_count(buf);
                    events |= DOG_EVENT_COMMAND_REJECTED;
                } else {
                    increment_accept_count(buf);
                    buf.slots[DOG_BUF_TRANSITION_STATE] =
                        TransitionStateId::ToBall as u32 as f32;
                    buf.slots[DOG_BUF_FETCH_TIMER] = FETCH_TIMER_S;
                    buf.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Fetch as u32 as f32;
                    events |= DOG_EVENT_FETCH_STARTED;
                }
            }
            DOG_CMD_PACK_PLAY_START => {
                // Rising edge only: a repeated start while play is already
                // active is ignored (no counters, no duplicate events).
                let current_pack_state = slot_state(buf, DOG_BUF_PACK_PLAY_STATE);
                let already_active =
                    current_pack_state == PackPlayStateId::PlayBow as u32
                        || current_pack_state == PackPlayStateId::PackPlay as u32;
                let px = slot_value(buf, DOG_BUF_DOG_X);
                let py = slot_value(buf, DOG_BUF_DOG_Y);
                let peer = runtime_peer(buf, px, py);
                let sunny_rolling =
                    slot_state(buf, DOG_BUF_SUNNY_ROLL_STATE) == SunnyRollStateId::Rolling as u32;
                let fetch_active =
                    slot_state(buf, DOG_BUF_TRANSITION_STATE) == TransitionStateId::ToBall as u32;
                // Only reject when no valid finite runtime peer is available.
                // Distance is not a start gate; the play loop breaks later if
                // the peer drifts beyond `PACK_PLAY_MAX_PEER_DISTANCE_PX`.
                let peer_valid = peer.is_some();
                if already_active || !peer_valid || sunny_rolling || fetch_active {
                    // Invalid / redundant start: ignored.
                } else {
                    let p = peer.unwrap();
                    increment_accept_count(buf);
                    buf.slots[DOG_BUF_PACK_PLAY_STATE] =
                        PackPlayStateId::PlayBow as u32 as f32;
                    buf.slots[DOG_BUF_PACK_PLAY_TIMER] = PACK_PLAY_BOW_DURATION_S;
                    buf.slots[DOG_BUF_PACK_PLAY_PARTNER_ID] = p.id;
                    buf.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::PlayBow as u32 as f32;
                    pack_started_this_step = true;
                }
            }
            DOG_CMD_PACK_PLAY_BREAK => {
                let pack_state = slot_state(buf, DOG_BUF_PACK_PLAY_STATE);
                let active = pack_state == PackPlayStateId::PlayBow as u32
                    || pack_state == PackPlayStateId::PackPlay as u32;
                if active {
                    increment_accept_count(buf);
                    // Exits the social state and emits PACK_PLAY_BROKEN once.
                    break_pack_play(buf, true, &mut events);
                }
                // When not active: silent no-op (no counters, no events).
            }
            _ => {}
        }
    }

    advance_recall(buf, ctx, dt_s, &mut events);
    advance_fetch(buf, ctx, &mut events);
    advance_sunny_roll(buf, ctx, &mut events, &mut events_hi);
    advance_pack_social(buf, dt_s, pack_started_this_step, &mut events);
    advance_needs(buf, ctx, &mut events);

    write_event_mask64(buf, events as u64 | events_hi);
    events
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    fn blank_buffer() -> DogSimBuffer {
        DogSimBuffer {
            slots: [0.0; DOG_SIM_BUFFER_LEN],
        }
    }

    fn snapshot(buffer: &DogSimBuffer) -> DogSimBuffer {
        DogSimBuffer {
            slots: buffer.slots,
        }
    }

    fn base_traits() -> PersonalityTraits {
        PersonalityTraits {
            curiosity: 0.5,
            energy: 0.5,
            stubbornness: 0.5,
            loyalty: 0.5,
        }
    }

    fn blank_combo() -> DiscreteCombo {
        DiscreteCombo {
            is_on_leash: false,
            is_pooping: false,
            has_need: false,
            has_ball: false,
            is_recalled: false,
        }
    }

    #[test]
    fn all_scores_are_unit_and_finite() {
        let buffer = blank_buffer();
        let obstacles: [WorldObstacle; 0] = [];
        let input = UtilityInput {
            buffer: &buffer,
            combo: blank_combo(),
            traits: base_traits(),
            obstacles: &obstacles,
        };

        let scores = [
            score_heel_follow(&input),
            score_fetch_ball(&input),
            score_recall(&input),
            score_roam_explore(&input),
            score_scout_ahead(&input),
            score_lag_and_sniff(&input),
            score_check_in(&input),
            score_social_greet(&input),
            score_pack_play(&input),
            score_zoomies(&input),
            score_ambient_rest(&input),
            score_bark_impulse(&input),
        ];

        for (index, score) in scores.iter().enumerate() {
            assert!(score.is_finite(), "score {} was not finite", index);
            assert!(
                *score >= 0.0 && *score <= 1.0,
                "score {} out of range: {}",
                index,
                score
            );
        }
    }

    #[test]
    fn fetch_requires_free_paws_and_live_ball() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_BALL_ACTIVE] = 1.0;

        {
            let mut combo = blank_combo();
            combo.has_ball = true;
            combo.is_on_leash = true;
            let input = UtilityInput {
                buffer: &buffer,
                combo,
                traits: base_traits(),
                obstacles: &obstacles,
            };
            assert_eq!(score_fetch_ball(&input), 0.0);
        }

        // combo.has_ball alone is insufficient when BALL_ACTIVE is low.
        buffer.slots[DOG_BUF_BALL_ACTIVE] = 0.0;
        {
            let mut combo = blank_combo();
            combo.has_ball = true;
            let input = UtilityInput {
                buffer: &buffer,
                combo,
                traits: base_traits(),
                obstacles: &obstacles,
            };
            assert_eq!(score_fetch_ball(&input), 0.0);        }

        buffer.slots[DOG_BUF_BALL_ACTIVE] = 1.0;
        let mut combo = blank_combo();
        combo.has_ball = true;
        let input = UtilityInput {
            buffer: &buffer,
            combo,
            traits: base_traits(),
            obstacles: &obstacles,
        };
        assert!(score_fetch_ball(&input) > 0.0);
    }

    #[test]
    fn recall_requires_whistle_and_favours_loyalty() {
        let mut buffer = blank_buffer();
        let obstacles: [WorldObstacle; 0] = [];

        {
            let input = UtilityInput {
                buffer: &buffer,
                combo: blank_combo(),
                traits: base_traits(),
                obstacles: &obstacles,
            };
            assert_eq!(score_recall(&input), 0.0);
        }

        buffer.slots[DOG_BUF_CMD_WHISTLE_RECALL] = 1.0;
        let input = UtilityInput {
            buffer: &buffer,
            combo: blank_combo(),
            traits: PersonalityTraits {
                loyalty: 1.0,
                stubbornness: 0.0,
                ..base_traits()
            },
            obstacles: &obstacles,
        };
        assert!(score_recall(&input) > 0.5);
    }

    #[test]
    fn leash_and_cooldown_block_free_roaming_utilities() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();

        {
            let mut combo = blank_combo();
            combo.is_on_leash = true;
            let input = UtilityInput {
                buffer: &buffer,
                combo,
                traits: base_traits(),
                obstacles: &obstacles,
            };
            assert_eq!(score_roam_explore(&input), 0.0);
            assert_eq!(score_zoomies(&input), 0.0);
        }

        buffer.slots[DOG_BUF_ZOOMIES_COOLDOWN] = 2.0;
        let input = UtilityInput {
            buffer: &buffer,
            combo: blank_combo(),
            traits: base_traits(),
            obstacles: &obstacles,
        };
        assert_eq!(score_zoomies(&input), 0.0);
    }

    #[test]
    fn hysteresis_keeps_current_on_marginal_win() {
        let mut scores = [0.0f32; UTIL_COUNT];
        scores[UTIL_HEEL_FOLLOW as usize] = 0.60;
        scores[UTIL_FETCH_BALL as usize] = 0.65;

        let (best, _) = pick_best(&scores, Some(UTIL_HEEL_FOLLOW));
        assert_eq!(best, UTIL_HEEL_FOLLOW);

        scores[UTIL_FETCH_BALL as usize] = 0.73;
        let (best, _) = pick_best(&scores, Some(UTIL_HEEL_FOLLOW));
        assert_eq!(best, UTIL_FETCH_BALL);
    }

    #[test]
    fn steering_is_bounded_with_dense_obstacles() {
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_POS_X] = 100.0;
        buffer.slots[DOG_BUF_POS_Y] = 100.0;
        buffer.slots[DOG_BUF_OWNER_X] = 100.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 100.0;

        let obstacles = [
            WorldObstacle::Circle {
                x: 100.0,
                y: 100.0,
                r: 16.0,
            },
            WorldObstacle::Circle {
                x: 110.0,
                y: 100.0,
                r: 20.0,
            },
            WorldObstacle::Rect {
                x: 100.0,
                y: 115.0,
                hw: 12.0,
                hh: 8.0,
            },
            WorldObstacle::Circle {
                x: 90.0,
                y: 105.0,
                r: 30.0,
            },
        ];

        let input = UtilityInput {
            buffer: &buffer,
            combo: blank_combo(),
            traits: base_traits(),
            obstacles: &obstacles,
        };

        let (sx, sy) = compute_steering(&input, UTIL_HEEL_FOLLOW);
        assert!(sx.is_finite() && sy.is_finite());
        assert!(magnitude(sx, sy) <= 1.0 + 1e-5);
    }

    #[test]
    fn obstacle_force_points_away_and_decays_with_distance() {
        let buffer = blank_buffer();
        let obstacles_near = [WorldObstacle::Circle {
            x: 110.0,
            y: 100.0,
            r: 20.0,
        }];
        let obstacles_far = [WorldObstacle::Circle {
            x: 140.0,
            y: 100.0,
            r: 20.0,
        }];
        let obstacles_outside = [WorldObstacle::Circle {
            x: 200.0,
            y: 100.0,
            r: 20.0,
        }];

        let input_near = UtilityInput {
            buffer: &buffer,
            combo: blank_combo(),
            traits: base_traits(),
            obstacles: &obstacles_near,
        };
        let (nx, ny) = obstacle_skirt_force(&input_near, 100.0, 100.0);
        assert!(nx < 0.0);
        assert!(ny.abs() < 1e-4);

        let input_far = UtilityInput {
            buffer: &buffer,
            combo: blank_combo(),
            traits: base_traits(),
            obstacles: &obstacles_far,
        };
        let (fx, fy) = obstacle_skirt_force(&input_far, 100.0, 100.0);
        assert!(magnitude(fx, fy) < magnitude(nx, ny));

        let input_outside = UtilityInput {
            buffer: &buffer,
            combo: blank_combo(),
            traits: base_traits(),
            obstacles: &obstacles_outside,
        };
        let (ox, oy) = obstacle_skirt_force(&input_outside, 100.0, 100.0);
        assert!(magnitude(ox, oy) < 1e-6);
    }

    #[test]
    fn gallop_puff_is_emitted_on_phase_wrap() {
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_DOG_VX] = 200.0;
        buffer.slots[DOG_BUF_GAIT_PHASE] = 0.99;
        buffer.slots[DOG_BUF_ACTIVE_UTILITY_ID] = UTIL_ZOOMIES as f32;

        let obstacles: [WorldObstacle; 0] = [];
        let snap = snapshot(&buffer);
        let input = UtilityInput {
            buffer: &snap,
            combo: blank_combo(),
            traits: PersonalityTraits {
                energy: 1.0,
                ..base_traits()
            },
            obstacles: &obstacles,
        };

        let events = integrate_micro_expressions(&mut buffer, &input, 0.1);
        assert_ne!(events & DOG_EVENT_GALLOP_PUFF, 0);
        assert_eq!(read_event_bitmask(&buffer), events);
        assert_eq!(buffer.slots[DOG_BUF_GAIT_MODE_ID], 3.0);
    }

    #[test]
    fn micro_expression_outputs_are_clamped() {
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_LEFT_EAR_ANGLE] = 9.0;
        buffer.slots[DOG_BUF_LEFT_EAR_VEL] = 3.0;
        buffer.slots[DOG_BUF_RIGHT_EAR_ANGLE] = -9.0;
        buffer.slots[DOG_BUF_RIGHT_EAR_VEL] = -3.0;
        buffer.slots[DOG_BUF_GAIT_PHASE] = 0.5;

        let obstacles: [WorldObstacle; 0] = [];
        let snap = snapshot(&buffer);
        let input = UtilityInput {
            buffer: &snap,
            combo: blank_combo(),
            traits: PersonalityTraits {
                curiosity: 1.0,
                energy: 1.0,
                stubbornness: 1.0,
                loyalty: 1.0,
            },
            obstacles: &obstacles,
        };

        integrate_micro_expressions(&mut buffer, &input, 0.1);

        let left = buffer.slots[DOG_BUF_LEFT_EAR_ANGLE];
        let right = buffer.slots[DOG_BUF_RIGHT_EAR_ANGLE];
        assert!(left >= -0.5 && left <= 0.5);
        assert!(right >= -0.5 && right <= 0.5);

        let wag = buffer.slots[DOG_BUF_WAG_SPEED];
        assert!(wag >= 0.0 && wag <= 12.0);

        let tail = buffer.slots[DOG_BUF_TAIL_ANGLE];
        assert!(tail >= -0.6 && tail <= 0.6);

        let nose = buffer.slots[DOG_BUF_NOSE_TWITCH];
        assert!(nose >= 0.0 && nose <= 1.0);
    }

    #[test]
    fn step_writes_contract_outputs() {
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = 0.8;
        buffer.slots[DOG_BUF_TRAIT_ENERGY] = 0.9;
        buffer.slots[DOG_BUF_TRAIT_STUBBORNNESS] = 0.2;
        buffer.slots[DOG_BUF_TRAIT_LOYALTY] = 0.6;

        let obstacles: [WorldObstacle; 0] = [];
        let output = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);

        assert_eq!(
            buffer.slots[DOG_BUF_ACTIVE_UTILITY_ID] as u32,
            output.active_utility_id
        );
        assert!(output.active_utility_score.is_finite());
        assert_eq!(output.events, read_event_bitmask(&buffer));
        assert!(output.steer_x.is_finite() && output.steer_y.is_finite());
        assert!(magnitude(output.steer_x, output.steer_y) <= 1.0 + 1e-5);
    }

    #[test]
    fn scores_react_to_modulation() {
        let obstacles: [WorldObstacle; 0] = [];
        let buffer = blank_buffer();

        let low = PersonalityTraits {
            loyalty: 0.1,
            stubbornness: 0.9,
            ..base_traits()
        };
        let high = PersonalityTraits {
            loyalty: 0.9,
            stubbornness: 0.1,
            ..base_traits()
        };
        let combo = blank_combo();

        let low_input = UtilityInput {
            buffer: &buffer,
            combo,
            traits: low,
            obstacles: &obstacles,
        };
        let high_input = UtilityInput {
            buffer: &buffer,
            combo,
            traits: high,
            obstacles: &obstacles,
        };

        assert!(score_heel_follow(&high_input) > score_heel_follow(&low_input));
        assert!(score_check_in(&high_input) > score_check_in(&low_input));
    }

    #[test]
    fn camera_open_space_modulates_roam_and_zoomies() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut big = blank_buffer();
        big.slots[DOG_BUF_CAM_ACTIVE] = 1.0;
        big.slots[DOG_BUF_CAM_LEFT] = 0.0;
        big.slots[DOG_BUF_CAM_TOP] = 0.0;
        big.slots[DOG_BUF_CAM_RIGHT] = 1920.0;
        big.slots[DOG_BUF_CAM_BOTTOM] = 1080.0;

        let mut tiny = blank_buffer();
        tiny.slots[DOG_BUF_CAM_ACTIVE] = 1.0;
        tiny.slots[DOG_BUF_CAM_RIGHT] = 10.0;
        tiny.slots[DOG_BUF_CAM_BOTTOM] = 10.0;

        let traits = base_traits();
        let combo = blank_combo();
        let big_input = UtilityInput {
            buffer: &big,
            combo,
            traits,
            obstacles: &obstacles,
        };
        let tiny_input = UtilityInput {
            buffer: &tiny,
            combo,
            traits,
            obstacles: &obstacles,
        };

        assert!(score_roam_explore(&big_input) > score_roam_explore(&tiny_input));
        assert!(score_zoomies(&big_input) > score_zoomies(&tiny_input));
    }

    #[test]
    fn scores_read_multiple_peers_npcs_and_scents() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_PEER_COUNT] = 2.0;
        buffer.slots[DOG_BUF_PEER0_X] = 100.0;
        buffer.slots[DOG_BUF_PEER0_Y] = 100.0;
        buffer.slots[DOG_BUF_PEER1_X] = 20.0;
        buffer.slots[DOG_BUF_PEER1_Y] = 20.0;

        buffer.slots[DOG_BUF_NPC_COUNT] = 1.0;
        buffer.slots[DOG_BUF_NPC0_X] = 30.0;
        buffer.slots[DOG_BUF_NPC0_Y] = 30.0;

        buffer.slots[DOG_BUF_SCENT_COUNT] = 2.0;
        buffer.slots[DOG_BUF_SCENT0_X] = 10.0;
        buffer.slots[DOG_BUF_SCENT0_Y] = 0.0;
        buffer.slots[DOG_BUF_SCENT1_X] = 5.0;
        buffer.slots[DOG_BUF_SCENT1_Y] = 0.0;

        let traits = base_traits();
        let combo = blank_combo();
        let input = UtilityInput {
            buffer: &buffer,
            combo,
            traits,
            obstacles: &obstacles,
        };

        assert!(score_social_greet(&input) > 0.1);
        assert!(score_pack_play(&input) > 0.2);
        assert!(score_lag_and_sniff(&input) > 0.2);
    }

    #[test]
    fn pick_best_returns_raw_pre_hysteresis_score() {
        let mut scores = [0.0f32; UTIL_COUNT];
        scores[UTIL_HEEL_FOLLOW as usize] = 0.95;
        scores[UTIL_FETCH_BALL as usize] = 1.0;

        let (best, raw) = pick_best(&scores, Some(UTIL_HEEL_FOLLOW));
        assert_eq!(best, UTIL_HEEL_FOLLOW);
        assert!((raw - 0.95).abs() < 1e-6);
    }

    #[test]
    fn active_utility_id_validation_rejects_fractional_and_out_of_range() {
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_ACTIVE_UTILITY_ID] = -0.5;
        assert_eq!(active_utility_from_buffer(&buffer), None);
        buffer.slots[DOG_BUF_ACTIVE_UTILITY_ID] = 11.9;
        assert_eq!(active_utility_from_buffer(&buffer), None);
        buffer.slots[DOG_BUF_ACTIVE_UTILITY_ID] = 5.0;
        assert_eq!(active_utility_from_buffer(&buffer), Some(5));
    }

    #[test]
    fn arrive_force_scales_with_distance() {
        let obstacles: [WorldObstacle; 0] = [];
        let traits = base_traits();
        let combo = blank_combo();

        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_DOG_X] = 100.0;
        buffer.slots[DOG_BUF_DOG_Y] = 100.0;
        buffer.slots[DOG_BUF_OWNER_X] = 112.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 100.0;

        let (ax, ay) = {
            let input = UtilityInput {
                buffer: &buffer,
                combo,
                traits,
                obstacles: &obstacles,
            };
            // Recall targets the owner directly, so the arrival force scales
            // with the dog->owner distance.
            arrive_force(&input, UTIL_RECALL, 100.0, 100.0)
        };
        assert!(ax > 0.0);
        assert!(ay.abs() < 1e-4);
        assert!(magnitude(ax, ay) <= 1.0);

        buffer.slots[DOG_BUF_OWNER_X] = 300.0;
        let (ax2, ay2) = {
            let input = UtilityInput {
                buffer: &buffer,
                combo,
                traits,
                obstacles: &obstacles,
            };
            arrive_force(&input, UTIL_RECALL, 100.0, 100.0)
        };
        assert!(magnitude(ax2, ay2) >= magnitude(ax, ay) - 1e-4);
    }

    #[test]
    fn soft_tether_pulls_only_when_leashed_and_far() {
        let obstacles: [WorldObstacle; 0] = [];
        let traits = base_traits();

        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_OWNER_X] = 100.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 0.0;

        // Off-leash within the soft tether radius: no force.
        {
            let combo = blank_combo();
            let input = UtilityInput {
                buffer: &buffer,
                combo,
                traits,
                obstacles: &obstacles,
            };
            assert_eq!(soft_tether_force(&input, 0.0, 0.0), (0.0, 0.0));
        }

        // Off-leash beyond the soft tether radius: weak pull toward owner with
        // an exact magnitude of `OFF_LEASH_SOFT_TETHER_FORCE_SCALE` (0.35).
        {
            let combo = blank_combo();
            let input = UtilityInput {
                buffer: &buffer,
                combo,
                traits,
                obstacles: &obstacles,
            };
            // Owner at (100, 0), dog at (-100, 0): distance = 200px.
            let (ox, oy) = soft_tether_force(&input, -100.0, 0.0);
            assert!(ox > 0.0, "off-leash soft tether must pull toward owner");
            assert!(oy.abs() < 1e-4);
            let mag = magnitude(ox, oy);
            assert!(
                (OFF_LEASH_SOFT_TETHER_FORCE_SCALE - mag).abs() < 1e-4,
                "off-leash soft tether magnitude must be exactly {}, got {}",
                OFF_LEASH_SOFT_TETHER_FORCE_SCALE,
                mag
            );
        }

        // Off-leash while recalling: no soft tether.
        {
            let mut combo = blank_combo();
            combo.is_recalled = true;
            let input = UtilityInput {
                buffer: &buffer,
                combo,
                traits,
                obstacles: &obstacles,
            };
            assert_eq!(soft_tether_force(&input, -100.0, 0.0), (0.0, 0.0));
        }

        let mut combo = blank_combo();
        combo.is_on_leash = true;
        let input = UtilityInput {
            buffer: &buffer,
            combo,
            traits,
            obstacles: &obstacles,
        };
        let (tx, _ty) = soft_tether_force(&input, 0.0, 0.0);
        assert!(tx > 0.0);
    }

    #[test]
    fn social_force_only_for_social_utilities() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_PEER_COUNT] = 1.0;
        buffer.slots[DOG_BUF_PEER0_X] = 40.0;
        buffer.slots[DOG_BUF_PEER0_Y] = 0.0;

        let traits = base_traits();
        let combo = blank_combo();
        let input = UtilityInput {
            buffer: &buffer,
            combo,
            traits,
            obstacles: &obstacles,
        };

        assert_eq!(
            social_circle_force(&input, UTIL_HEEL_FOLLOW, 0.0, 0.0),
            (0.0, 0.0)
        );
        let (cx, cy) = social_circle_force(&input, UTIL_SOCIAL_GREET, 0.0, 0.0);
        assert!(magnitude(cx, cy) > 0.0);
    }

    #[test]
    fn zoomie_path_selection_respects_active_and_traits() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_ACTIVE_UTILITY_ID] = UTIL_HEEL_FOLLOW as f32;

        let traits = base_traits();
        let combo = blank_combo();

        {
            let input = UtilityInput {
                buffer: &buffer,
                combo,
                traits,
                obstacles: &obstacles,
            };
            assert_eq!(select_zoomie_path(&input), ZoomiePathId::None);
        }

        buffer.slots[DOG_BUF_ACTIVE_UTILITY_ID] = UTIL_ZOOMIES as f32;
        buffer.slots[DOG_BUF_CAM_ACTIVE] = 1.0;
        buffer.slots[DOG_BUF_CAM_LEFT] = 0.0;
        buffer.slots[DOG_BUF_CAM_TOP] = 0.0;
        buffer.slots[DOG_BUF_CAM_RIGHT] = 1920.0;
        buffer.slots[DOG_BUF_CAM_BOTTOM] = 1080.0;

        {
            let high = PersonalityTraits {
                energy: 1.0,
                ..base_traits()
            };
            let input = UtilityInput {
                buffer: &buffer,
                combo,
                traits: high,
                obstacles: &obstacles,
            };
            assert_eq!(select_zoomie_path(&input), ZoomiePathId::FigureEight);
        }

        {
            let low = PersonalityTraits {
                energy: 0.1,
                ..base_traits()
            };
            let input = UtilityInput {
                buffer: &buffer,
                combo,
                traits: low,
                obstacles: &obstacles,
            };
            assert_eq!(select_zoomie_path(&input), ZoomiePathId::OrbitOwner);
        }
    }

    #[test]
    fn base_desired_speed_mapping() {
        assert_eq!(base_desired_speed(UTIL_ZOOMIES), 290.0);
        assert_eq!(base_desired_speed(UTIL_FETCH_BALL), 290.0);
        assert_eq!(base_desired_speed(UTIL_HEEL_FOLLOW), 220.0);
        assert_eq!(base_desired_speed(UTIL_RECALL), 220.0);
        assert_eq!(base_desired_speed(UTIL_ROAM_EXPLORE), 155.0);
        assert_eq!(base_desired_speed(UTIL_SCOUT_AHEAD), 155.0);
        assert_eq!(base_desired_speed(UTIL_PACK_PLAY), 155.0);
        assert_eq!(base_desired_speed(UTIL_SOCIAL_GREET), 155.0);
        assert_eq!(base_desired_speed(UTIL_CHECK_IN), 150.0);
        assert_eq!(base_desired_speed(UTIL_LAG_AND_SNIFF), 75.0);
        assert_eq!(base_desired_speed(UTIL_AMBIENT_REST), 0.0);
        assert_eq!(base_desired_speed(UTIL_BARK_IMPULSE), 0.0);
    }

    #[test]
    fn zoomies_trigger_command_selects_zoomies_and_starts_timer() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_CMD_TRIGGER_ZOOMIES] = 1.0;

        let output = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);

        assert_eq!(output.active_utility_id, UTIL_ZOOMIES);
        assert!(buffer.slots[DOG_BUF_ZOOMIES_TIMER] > 0.0);
    }

    #[test]
    fn step_derives_desired_gait_from_desired_speed() {
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = 1.0;
        buffer.slots[DOG_BUF_TRAIT_ENERGY] = 1.0;
        buffer.slots[DOG_BUF_TRAIT_LOYALTY] = 0.0;
        buffer.slots[DOG_BUF_TRAIT_STUBBORNNESS] = 0.0;

        let obstacles: [WorldObstacle; 0] = [];
        let output = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);

        assert_eq!(output.desired_gait, gait_from_speed(output.desired_speed));
        assert!(output.desired_speed >= 0.0 && output.desired_speed <= 340.0 + 1e-4);
    }

    #[test]
    fn bark_event_fires_when_impulse_is_high() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_TRAIT_STUBBORNNESS] = 1.0;
        buffer.slots[DOG_BUF_BALL_ACTIVE] = 1.0;
        buffer.slots[DOG_BUF_BALL_X] = 0.0;
        buffer.slots[DOG_BUF_BALL_Y] = 0.0;
        buffer.slots[DOG_BUF_CMD_BARK] = 1.0;
        buffer.slots[DOG_BUF_ACTIVE_UTILITY_ID] = UTIL_BARK_IMPULSE as f32;

        let snap = snapshot(&buffer);
        let traits = PersonalityTraits {
            stubbornness: 1.0,
            ..base_traits()
        };
        let input = UtilityInput {
            buffer: &snap,
            combo: blank_combo(),
            traits,
            obstacles: &obstacles,
        };
        let events = integrate_micro_expressions(&mut buffer, &input, 0.016);
        assert_ne!(events & DOG_EVENT_BARK_TRIGGERED, 0);
    }

    #[test]
    fn bark_event_blocked_by_cooldown_even_with_command() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_TRAIT_STUBBORNNESS] = 1.0;
        buffer.slots[DOG_BUF_BALL_ACTIVE] = 1.0;
        buffer.slots[DOG_BUF_BALL_X] = 0.0;
        buffer.slots[DOG_BUF_BALL_Y] = 0.0;
        buffer.slots[DOG_BUF_CMD_BARK] = 1.0;
        buffer.slots[DOG_BUF_SOCIAL_COOLDOWN] = 1.0;
        buffer.slots[DOG_BUF_ACTIVE_UTILITY_ID] = UTIL_BARK_IMPULSE as f32;

        let snap = snapshot(&buffer);
        let traits = PersonalityTraits {
            stubbornness: 1.0,
            ..base_traits()
        };
        let input = UtilityInput {
            buffer: &snap,
            combo: blank_combo(),
            traits,
            obstacles: &obstacles,
        };

        assert_eq!(score_bark_impulse(&input), 0.0);
        let events = integrate_micro_expressions(&mut buffer, &input, 0.016);
        assert_eq!(events & DOG_EVENT_BARK_TRIGGERED, 0);
    }

    #[test]
    fn select_zoomie_path_ignores_best_utility_fallback() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        // Stored id is non-zoomie even though traits would make zoomies win.
        buffer.slots[DOG_BUF_ACTIVE_UTILITY_ID] = UTIL_HEEL_FOLLOW as f32;
        buffer.slots[DOG_BUF_TRAIT_ENERGY] = 1.0;
        buffer.slots[DOG_BUF_CAM_ACTIVE] = 1.0;
        buffer.slots[DOG_BUF_CAM_LEFT] = 0.0;
        buffer.slots[DOG_BUF_CAM_TOP] = 0.0;
        buffer.slots[DOG_BUF_CAM_RIGHT] = 1920.0;
        buffer.slots[DOG_BUF_CAM_BOTTOM] = 1080.0;

        let traits = PersonalityTraits {
            energy: 1.0,
            ..base_traits()
        };
        let input = UtilityInput {
            buffer: &buffer,
            combo: blank_combo(),
            traits,
            obstacles: &obstacles,
        };

        let (best, _) = select_best_utility(&input);
        assert_eq!(best, UTIL_ZOOMIES);
        assert_eq!(select_zoomie_path(&input), ZoomiePathId::None);

        // Invalid stored id also yields None.
        buffer.slots[DOG_BUF_ACTIVE_UTILITY_ID] = -1.0;
        let input = UtilityInput {
            buffer: &buffer,
            combo: blank_combo(),
            traits,
            obstacles: &obstacles,
        };
        assert_eq!(select_zoomie_path(&input), ZoomiePathId::None);
    }

    #[test]
    fn scent_deposited_fires_at_max_nose_twitch() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_SCENT_COUNT] = 1.0;
        buffer.slots[DOG_BUF_SCENT0_X] = 10.0;
        buffer.slots[DOG_BUF_SCENT0_Y] = 0.0;
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = 1.0;
        buffer.slots[DOG_BUF_TRAIT_ENERGY] = 1.0;
        // Pick a `now` where the nose oscillator is at its peak (sin == 1).
        buffer.slots[DOG_BUF_NOW_SEC] = core::f32::consts::FRAC_PI_2 / 4.0;

        let snap = snapshot(&buffer);
        let traits = PersonalityTraits {
            curiosity: 1.0,
            energy: 1.0,
            ..base_traits()
        };
        let input = UtilityInput {
            buffer: &snap,
            combo: blank_combo(),
            traits,
            obstacles: &obstacles,
        };
        let events = integrate_micro_expressions(&mut buffer, &input, 0.016);
        assert!(buffer.slots[DOG_BUF_NOSE_TWITCH] >= 0.8);
        assert_ne!(events & DOG_EVENT_SCENT_DEPOSITED, 0);
    }

    #[test]
    fn scent_events_require_proximity() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_SCENT_COUNT] = 1.0;
        buffer.slots[DOG_BUF_SCENT0_X] = 4.0;
        buffer.slots[DOG_BUF_SCENT0_Y] = 0.0;
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = 1.0;

        let snap = snapshot(&buffer);
        let traits = PersonalityTraits {
            curiosity: 1.0,
            ..base_traits()
        };
        let input = UtilityInput {
            buffer: &snap,
            combo: blank_combo(),
            traits,
            obstacles: &obstacles,
        };
        let events = integrate_micro_expressions(&mut buffer, &input, 0.016);
        assert_ne!(events & DOG_EVENT_STICK_PICKED_UP, 0);
    }

    #[test]
    fn pant_event_requires_low_energy_and_fast_gait() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_DOG_VX] = 200.0;

        let snap = snapshot(&buffer);
        let traits = PersonalityTraits {
            energy: 0.1,
            ..base_traits()
        };
        let input = UtilityInput {
            buffer: &snap,
            combo: blank_combo(),
            traits,
            obstacles: &obstacles,
        };
        let events = integrate_micro_expressions(&mut buffer, &input, 0.016);
        assert_ne!(events & DOG_EVENT_PANT_AUDIO, 0);
    }

    #[test]
    fn ball_events_require_proximity_and_fetch_state() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_BALL_ACTIVE] = 1.0;
        buffer.slots[DOG_BUF_BALL_X] = 2.0;
        buffer.slots[DOG_BUF_BALL_Y] = 0.0;
        buffer.slots[DOG_BUF_OWNER_X] = 0.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 0.0;
        buffer.slots[DOG_BUF_ACTIVE_UTILITY_ID] = UTIL_FETCH_BALL as f32;

        let snap = snapshot(&buffer);
        let traits = base_traits();
        let input = UtilityInput {
            buffer: &snap,
            combo: blank_combo(),
            traits,
            obstacles: &obstacles,
        };
        let events = integrate_micro_expressions(&mut buffer, &input, 0.016);
        assert_ne!(events & DOG_EVENT_BALL_GRABBED, 0);
        assert_ne!(events & DOG_EVENT_BALL_HANDOFF, 0);
    }

    #[test]
    fn stray_events_follow_owner_distance_and_state() {
        let obstacles: [WorldObstacle; 0] = [];
        let traits = PersonalityTraits {
            curiosity: 1.0,
            ..base_traits()
        };

        {
            let mut buffer = blank_buffer();
            buffer.slots[DOG_BUF_OWNER_X] = 200.0;
            buffer.slots[DOG_BUF_OWNER_Y] = 0.0;
            let snap = snapshot(&buffer);
            let input = UtilityInput {
                buffer: &snap,
                combo: blank_combo(),
                traits,
                obstacles: &obstacles,
            };
            let events = integrate_micro_expressions(&mut buffer, &input, 0.016);
            assert_ne!(events & DOG_EVENT_STRAY_TRIGGERED, 0);
        }

        {
            let mut buffer = blank_buffer();
            buffer.slots[DOG_BUF_OWNER_X] = 10.0;
            buffer.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Stray as u32 as f32;
            let snap = snapshot(&buffer);
            let mut combo = blank_combo();
            combo.is_recalled = true;
            let input = UtilityInput {
                buffer: &snap,
                combo,
                traits,
                obstacles: &obstacles,
            };
            let events = integrate_micro_expressions(&mut buffer, &input, 0.016);
            assert_ne!(events & DOG_EVENT_STRAY_RESOLVED, 0);
        }
    }

    #[test]
    fn whine_and_hearts_events_follow_scores() {
        let obstacles: [WorldObstacle; 0] = [];

        {
            let mut buffer = blank_buffer();
            buffer.slots[DOG_BUF_CMD_WHISTLE_RECALL] = 1.0;
            buffer.slots[DOG_BUF_IDLE_REST_TIMER] = 4.0;
            let snap = snapshot(&buffer);
            let traits = PersonalityTraits {
                loyalty: 1.0,
                stubbornness: 0.0,
                energy: 0.0,
                ..base_traits()
            };
            let input = UtilityInput {
                buffer: &snap,
                combo: blank_combo(),
                traits,
                obstacles: &obstacles,
            };
            let events = integrate_micro_expressions(&mut buffer, &input, 0.016);
            assert_ne!(events & DOG_EVENT_WHINE_AUDIO, 0);
        }

        {
            let mut buffer = blank_buffer();
            buffer.slots[DOG_BUF_PEER_COUNT] = 1.0;
            buffer.slots[DOG_BUF_PEER0_X] = 0.0;
            buffer.slots[DOG_BUF_PEER0_Y] = 0.0;
            let snap = snapshot(&buffer);
            let traits = PersonalityTraits {
                loyalty: 1.0,
                stubbornness: 0.0,
                ..base_traits()
            };
            let input = UtilityInput {
                buffer: &snap,
                combo: blank_combo(),
                traits,
                obstacles: &obstacles,
            };
            let events = integrate_micro_expressions(&mut buffer, &input, 0.016);
            assert_ne!(events & DOG_EVENT_HEARTS_SPAWNED, 0);
        }
    }

    #[test]
    fn rng_seed_written_back_when_roam_uses_jitter() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = 0.3;
        buffer.slots[DOG_BUF_TRAIT_ENERGY] = 0.3;
        buffer.slots[DOG_BUF_TRAIT_STUBBORNNESS] = 0.5;
        buffer.slots[DOG_BUF_TRAIT_LOYALTY] = 0.0;
        buffer.slots[DOG_BUF_TARGET_SLOT_X] = 10000.0;
        buffer.slots[DOG_BUF_TARGET_SLOT_Y] = 10000.0;
        buffer.slots[DOG_BUF_CAM_ACTIVE] = 1.0;
        buffer.slots[DOG_BUF_CAM_LEFT] = 0.0;
        buffer.slots[DOG_BUF_CAM_TOP] = 0.0;
        buffer.slots[DOG_BUF_CAM_RIGHT] = 1920.0;
        buffer.slots[DOG_BUF_CAM_BOTTOM] = 1080.0;
        buffer.slots[DOG_BUF_RNG_SEED] = 12345.0;

        let before = buffer.slots[DOG_BUF_RNG_SEED];
        let output = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);

        assert_eq!(output.active_utility_id, UTIL_ROAM_EXPLORE);
        assert_ne!(buffer.slots[DOG_BUF_RNG_SEED], before);
    }

    #[test]
    fn off_leash_heel_score_yields_to_roam_explore() {
        let obstacles: [WorldObstacle; 0] = [];
        let buffer = blank_buffer();
        let traits = PersonalityTraits {
            curiosity: 0.5,
            energy: 0.5,
            stubbornness: 0.25,
            loyalty: 0.75,
        };
        let input = UtilityInput {
            buffer: &buffer,
            combo: blank_combo(),
            traits,
            obstacles: &obstacles,
        };

        let heel = score_heel_follow(&input);
        let roam = score_roam_explore(&input);

        assert!(
            heel < roam,
            "off-leash heel ({}) must yield to roam ({})",
            heel,
            roam
        );
        let expected = unit(0.10 + 0.20 * 0.75 - 0.10 * 0.25);
        assert!((heel - expected).abs() < 1e-6, "heel = {}, expected {}", heel, expected);
        assert!((heel - 0.225).abs() < 1e-6);
    }

    #[test]
    fn non_finite_inputs_are_sanitized() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_DOG_X] = f32::NAN;
        buffer.slots[DOG_BUF_DOG_Y] = f32::INFINITY;
        buffer.slots[DOG_BUF_OWNER_X] = f32::NEG_INFINITY;
        buffer.slots[DOG_BUF_ACTIVE_UTILITY_ID] = f32::NAN;
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = f32::NAN;

        let traits = PersonalityTraits {
            curiosity: f32::NAN,
            ..base_traits()
        };
        let input = UtilityInput {
            buffer: &buffer,
            combo: blank_combo(),
            traits,
            obstacles: &obstacles,
        };

        let (best, score) = select_best_utility(&input);
        assert!(best < UTIL_COUNT as u32);
        assert!(score.is_finite());

        let (sx, sy) = compute_steering(&input, best);
        assert!(sx.is_finite() && sy.is_finite());

        let mut buffer2 = blank_buffer();
        let _ = step_utility_ai(&mut buffer2, &obstacles, blank_combo(), f32::NAN);
    }

    fn ai_context<'a>(obstacles: &'a [WorldObstacle]) -> DogAiContext<'a> {
        DogAiContext {
            owner_x: 0.0,
            owner_y: 0.0,
            ball_available: false,
            ball_held_by_dog: false,
            sunny_zone_contains_dog: false,
            pack_partner_available: false,
            pack_partner_id: 0.0,
            pack_partner_x: 0.0,
            pack_partner_y: 0.0,
            care_is_hungry: false,
            care_needs_grooming: false,
            care_is_tired: false,
            obstacles,
        }
    }

    fn ai_buffer() -> DogSimBuffer {
        blank_buffer()
    }

    fn set_flag(buf: &mut DogSimBuffer, index: usize) {
        buf.slots[index] = 1.0;
    }

    fn set_command(buf: &mut DogSimBuffer, bit: u32) {
        let current = buf.slots[DOG_BUF_COMMAND_FLAGS] as u32;
        buf.slots[DOG_BUF_COMMAND_FLAGS] = (current | bit) as f32;
    }

    #[test]
    fn command_constants_match_locked_values() {
        assert_eq!(WHISTLE_COOLDOWN_S, 8.0);
        assert_eq!(SOCIAL_COOLDOWN_S, 3.0);
        assert_eq!(PRAISE_COOLDOWN_S, 2.0);
        assert_eq!(PET_TIMER_S, 1.0);
        assert_eq!(PRAISE_TIMER_S, 1.0);
        assert_eq!(BARK_TIMER_S, 0.6);
        assert_eq!(ZOOMIES_TIMER_S, 3.0);
        assert_eq!(SUNNY_ROLL_DURATION_S, 2.0);
        assert_eq!(SUNNY_ROLL_COOLDOWN_S, 5.0);
        assert_eq!(PACK_PLAY_START_DISTANCE_PX, 40.0);
        assert_eq!(PACK_PLAY_BREAK_DISTANCE_PX, 48.0);
        assert_eq!(PACK_PLAY_DURATION_S, 8.0);
        assert_eq!(PACK_PLAY_BREAK_TIME_S, 0.5);
        assert_eq!(RECALL_ARRIVE_DISTANCE_PX, 24.0);
        assert_eq!(FETCH_TIMER_S, 10.0);
    }

    #[test]
    fn event_constants_are_distinct_powers_of_two() {
        let events = [
            DOG_EVENT_WHISTLE_RECALL_STARTED,
            DOG_EVENT_TRANSITION_STATE_CHANGED,
            DOG_EVENT_PET_ACCEPTED,
            DOG_EVENT_PRAISE_ACCEPTED,
            DOG_EVENT_BARK,
            DOG_EVENT_ZOOMIES_STARTED,
            DOG_EVENT_FETCH_STARTED,
            DOG_EVENT_RECALL_ARRIVED,
            DOG_EVENT_FETCH_COMPLETED,
            DOG_EVENT_SUNNY_ROLL_STARTED,
            DOG_EVENT_SUNNY_ROLL_FINISHED,
            DOG_EVENT_PACK_PLAY_STARTED,
            DOG_EVENT_PACK_PLAY_BROKEN,
            DOG_EVENT_NEED_HUNGRY,
            DOG_EVENT_NEED_GROOMING,
            DOG_EVENT_COMMAND_REJECTED,
            DOG_EVENT_NEED_TIRED,
        ];
        for (index, event) in events.iter().enumerate() {
            assert_eq!(event.count_ones(), 1);
            for other in events.iter().skip(index + 1) {
                assert_ne!(event, other);
            }
        }
    }

    #[test]
    fn state_machine_events_distinct_from_legacy_and_leash() {
        let state_events = [
            DOG_EVENT_WHISTLE_RECALL_STARTED,
            DOG_EVENT_TRANSITION_STATE_CHANGED,
            DOG_EVENT_PET_ACCEPTED,
            DOG_EVENT_PRAISE_ACCEPTED,
            DOG_EVENT_BARK,
            DOG_EVENT_ZOOMIES_STARTED,
            DOG_EVENT_FETCH_STARTED,
            DOG_EVENT_RECALL_ARRIVED,
            DOG_EVENT_FETCH_COMPLETED,
            DOG_EVENT_SUNNY_ROLL_STARTED,
            DOG_EVENT_SUNNY_ROLL_FINISHED,
            DOG_EVENT_PACK_PLAY_STARTED,
            DOG_EVENT_PACK_PLAY_BROKEN,
            DOG_EVENT_NEED_HUNGRY,
            DOG_EVENT_NEED_GROOMING,
            DOG_EVENT_COMMAND_REJECTED,
            DOG_EVENT_NEED_TIRED,
        ];
        let legacy = [
            DOG_EVENT_HEARTS_SPAWNED,
            DOG_EVENT_LEASH_TAUT,
            DOG_EVENT_LEASH_SLACK,
        ];
        for event in state_events.iter() {
            for other in legacy.iter() {
                assert_ne!(event, other);
            }
        }
    }

    #[test]
    fn invalid_dt_rejects_without_advancing_timers() {
        let obstacles: [WorldObstacle; 0] = [];
        let ctx = ai_context(&obstacles);
        let mut buf = ai_buffer();
        buf.slots[DOG_BUF_SOCIAL_COOLDOWN] = 1.0;
        buf.slots[DOG_BUF_PET_TIMER] = 0.5;

        for bad_dt in [f32::NAN, 0.0, -1.0] {
            let events = step_dog_utility_ai(&mut buf, &ctx, bad_dt);
            assert_ne!(events & DOG_EVENT_COMMAND_REJECTED, 0);
            assert_eq!(buf.slots[DOG_BUF_SOCIAL_COOLDOWN], 1.0);
            assert_eq!(buf.slots[DOG_BUF_PET_TIMER], 0.5);
        }
    }

    #[test]
    fn clear_pending_only_clears_flags() {
        let obstacles: [WorldObstacle; 0] = [];
        let ctx = ai_context(&obstacles);
        let mut buf = ai_buffer();
        set_command(&mut buf, DOG_CMD_CLEAR_PENDING);
        set_command(&mut buf, DOG_CMD_WHISTLE_RECALL);

        let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);

        assert_eq!(events & DOG_EVENT_WHISTLE_RECALL_STARTED, 0);
        assert_eq!(buf.slots[DOG_BUF_TRANSITION_STATE], 0.0);
        assert_eq!(buf.slots[DOG_BUF_COMMAND_FLAGS], 0.0);
    }

    #[test]
    fn whistle_beats_pet_and_sets_cooldowns() {
        let obstacles: [WorldObstacle; 0] = [];
        let ctx = ai_context(&obstacles);
        let mut buf = ai_buffer();
        buf.slots[DOG_BUF_DOG_X] = 100.0;
        buf.slots[DOG_BUF_DOG_Y] = 100.0;
        set_flag(&mut buf, DOG_BUF_CMD_WHISTLE_RECALL);
        set_flag(&mut buf, DOG_BUF_CMD_PET);

        let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);

        assert_ne!(events & DOG_EVENT_WHISTLE_RECALL_STARTED, 0);
        assert_ne!(events & DOG_EVENT_TRANSITION_STATE_CHANGED, 0);
        assert_eq!(
            buf.slots[DOG_BUF_TRANSITION_STATE],
            TransitionStateId::ToOwner as u32 as f32
        );
        assert_eq!(buf.slots[DOG_BUF_SOCIAL_COOLDOWN], SOCIAL_COOLDOWN_S);
        assert_eq!(buf.slots[DOG_BUF_WHISTLE_COOLDOWN], WHISTLE_COOLDOWN_S);
        assert_eq!(buf.slots[DOG_BUF_PET_TIMER], 0.0);
    }

    #[test]
    fn social_cooldown_rejects_whistle_pet_and_praise() {
        let obstacles: [WorldObstacle; 0] = [];
        let ctx = ai_context(&obstacles);
        for command in [
            DOG_BUF_CMD_WHISTLE_RECALL,
            DOG_BUF_CMD_PET,
            DOG_BUF_CMD_PRAISE,
        ] {
            let mut buf = ai_buffer();
            buf.slots[DOG_BUF_SOCIAL_COOLDOWN] = 1.0;
            set_flag(&mut buf, command);
            let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);
            assert_ne!(events & DOG_EVENT_COMMAND_REJECTED, 0);
        }
    }

    #[test]
    fn pet_praise_bark_and_zoomies_events() {
        let obstacles: [WorldObstacle; 0] = [];
        let ctx = ai_context(&obstacles);

        let mut buf = ai_buffer();
        set_flag(&mut buf, DOG_BUF_CMD_PET);
        let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);
        assert_ne!(events & DOG_EVENT_PET_ACCEPTED, 0);
        assert_eq!(buf.slots[DOG_BUF_PET_TIMER], PET_TIMER_S);

        let mut buf = ai_buffer();
        set_flag(&mut buf, DOG_BUF_CMD_PRAISE);
        let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);
        assert_ne!(events & DOG_EVENT_PRAISE_ACCEPTED, 0);
        assert_eq!(buf.slots[DOG_BUF_PRAISE_TIMER], PRAISE_TIMER_S);
        assert_eq!(buf.slots[DOG_BUF_SOCIAL_COOLDOWN], PRAISE_COOLDOWN_S);

        let mut buf = ai_buffer();
        set_flag(&mut buf, DOG_BUF_CMD_BARK);
        let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);
        assert_ne!(events & DOG_EVENT_BARK, 0);
        assert_eq!(buf.slots[DOG_BUF_BARK_TIMER], BARK_TIMER_S);

        let mut buf = ai_buffer();
        set_flag(&mut buf, DOG_BUF_CMD_TRIGGER_ZOOMIES);
        let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);
        assert_ne!(events & DOG_EVENT_ZOOMIES_STARTED, 0);
        assert_eq!(buf.slots[DOG_BUF_ZOOMIES_TIMER], ZOOMIES_TIMER_S);
    }

    #[test]
    fn fetch_sets_timer_and_completes_when_held() {
        let obstacles: [WorldObstacle; 0] = [];

        let mut buf = ai_buffer();
        let ctx = ai_context(&obstacles);
        set_flag(&mut buf, DOG_BUF_CMD_FETCH_BALL);
        let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);
        assert_ne!(events & DOG_EVENT_COMMAND_REJECTED, 0);

        let mut buf = ai_buffer();
        let mut ctx = ai_context(&obstacles);
        ctx.ball_available = true;
        set_flag(&mut buf, DOG_BUF_CMD_FETCH_BALL);
        let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);
        assert_ne!(events & DOG_EVENT_FETCH_STARTED, 0);
        assert_eq!(
            buf.slots[DOG_BUF_TRANSITION_STATE],
            TransitionStateId::ToBall as u32 as f32
        );
        assert_eq!(buf.slots[DOG_BUF_FETCH_TIMER], FETCH_TIMER_S);

        ctx.ball_held_by_dog = true;
        let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);
        assert_ne!(events & DOG_EVENT_FETCH_COMPLETED, 0);
        assert_eq!(buf.slots[DOG_BUF_IS_BALL_HELD], 1.0);
        assert_eq!(
            buf.slots[DOG_BUF_TRANSITION_STATE],
            TransitionStateId::Idle as u32 as f32
        );
    }

    #[test]
    fn recall_arrives_within_threshold() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buf = ai_buffer();
        let mut ctx = ai_context(&obstacles);
        ctx.owner_x = 20.0;
        ctx.owner_y = 0.0;
        set_flag(&mut buf, DOG_BUF_CMD_WHISTLE_RECALL);

        let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);

        assert_ne!(events & DOG_EVENT_WHISTLE_RECALL_STARTED, 0);
        assert_ne!(events & DOG_EVENT_RECALL_ARRIVED, 0);
        assert_eq!(
            buf.slots[DOG_BUF_TRANSITION_STATE],
            TransitionStateId::Idle as u32 as f32
        );
        assert_eq!(
            buf.slots[DOG_BUF_DOG_STATE_ID],
            DogStateId::Idle as u32 as f32
        );
    }

    #[test]
    fn recall_suppressed_while_sunny_rolling() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buf = ai_buffer();
        buf.slots[DOG_BUF_DOG_X] = 100.0;
        buf.slots[DOG_BUF_DOG_Y] = 0.0;
        buf.slots[DOG_BUF_SUNNY_ROLL_STATE] = SunnyRollStateId::Rolling as u32 as f32;
        buf.slots[DOG_BUF_SUNNY_ROLL_TIMER] = 1.0;
        buf.slots[DOG_BUF_TRANSITION_STATE] = TransitionStateId::ToOwner as u32 as f32;
        let ctx = ai_context(&obstacles);

        let _ = step_dog_utility_ai(&mut buf, &ctx, 0.016);
        assert_eq!(buf.slots[DOG_BUF_DOG_X], 100.0);
    }

    #[test]
    fn sunny_roll_progression_and_reentry() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buf = ai_buffer();
        let mut ctx = ai_context(&obstacles);
        ctx.sunny_zone_contains_dog = true;

        let events = step_dog_utility_ai(&mut buf, &ctx, 0.1);
        assert_ne!(events & DOG_EVENT_SUNNY_ROLL_STARTED, 0);
        assert_eq!(
            buf.slots[DOG_BUF_SUNNY_ROLL_STATE],
            SunnyRollStateId::Rolling as u32 as f32
        );

        let events = step_dog_utility_ai(&mut buf, &ctx, SUNNY_ROLL_DURATION_S);
        assert_ne!(events & DOG_EVENT_SUNNY_ROLL_FINISHED, 0);
        assert_eq!(
            buf.slots[DOG_BUF_SUNNY_ROLL_STATE],
            SunnyRollStateId::Finished as u32 as f32
        );

        let _ = step_dog_utility_ai(&mut buf, &ctx, SUNNY_ROLL_COOLDOWN_S);
        assert_eq!(
            buf.slots[DOG_BUF_SUNNY_ROLL_STATE],
            SunnyRollStateId::None as u32 as f32
        );

        ctx.sunny_zone_contains_dog = false;
        let _ = step_dog_utility_ai(&mut buf, &ctx, 0.1);
        ctx.sunny_zone_contains_dog = true;
        let events = step_dog_utility_ai(&mut buf, &ctx, 0.1);
        assert_ne!(events & DOG_EVENT_SUNNY_ROLL_STARTED, 0);
    }

    #[test]
    fn pack_play_start_bows_then_plays_and_breaks() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buf = ai_buffer();
        let ctx = ai_context(&obstacles);
        buf.slots[DOG_BUF_PEER_COUNT] = 1.0;
        buf.slots[DOG_BUF_PEER0_X] = 30.0;
        buf.slots[DOG_BUF_PEER0_Y] = 0.0;
        set_command(&mut buf, DOG_CMD_PACK_PLAY_START);

        // Start enters PlayBow, sets timer to 0.6, copies the nearest peer id,
        // and does NOT emit STARTED yet.
        let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);
        assert_eq!(
            buf.slots[DOG_BUF_DOG_STATE_ID],
            DogStateId::PlayBow as u32 as f32
        );
        assert_eq!(
            buf.slots[DOG_BUF_PACK_PLAY_STATE],
            PackPlayStateId::PlayBow as u32 as f32
        );
        assert!(
            (buf.slots[DOG_BUF_PACK_PLAY_TIMER] - PACK_PLAY_BOW_DURATION_S).abs() < 1e-6
        );
        assert_eq!(buf.slots[DOG_BUF_PACK_PLAY_PARTNER_ID], 1.0);
        assert_eq!(events & DOG_EVENT_PACK_PLAY_STARTED, 0);

        // PlayBow holds position (no movement toward the peer).
        let before_x = buf.slots[DOG_BUF_DOG_X];
        let before_y = buf.slots[DOG_BUF_DOG_Y];
        let _ = step_dog_utility_ai(&mut buf, &ctx, 0.1);
        assert_eq!(buf.slots[DOG_BUF_DOG_X], before_x);
        assert_eq!(buf.slots[DOG_BUF_DOG_Y], before_y);

        // After the bow duration, transitions to PackPlay once and emits STARTED.
        let events = step_dog_utility_ai(&mut buf, &ctx, PACK_PLAY_BOW_DURATION_S);
        assert_ne!(events & DOG_EVENT_PACK_PLAY_STARTED, 0);
        assert_eq!(
            buf.slots[DOG_BUF_PACK_PLAY_STATE],
            PackPlayStateId::PackPlay as u32 as f32
        );
        assert_eq!(
            buf.slots[DOG_BUF_DOG_STATE_ID],
            DogStateId::PackPlay as u32 as f32
        );

        // Break exits social state and emits BROKEN exactly once.
        set_command(&mut buf, DOG_CMD_PACK_PLAY_BREAK);
        let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);
        assert_ne!(events & DOG_EVENT_PACK_PLAY_BROKEN, 0);
        assert_eq!(
            buf.slots[DOG_BUF_PACK_PLAY_STATE],
            PackPlayStateId::None as u32 as f32
        );
        assert_eq!(
            buf.slots[DOG_BUF_DOG_STATE_ID],
            DogStateId::Idle as u32 as f32
        );

        // A subsequent frame must not re-emit BROKEN.
        let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);
        assert_eq!(events & DOG_EVENT_PACK_PLAY_BROKEN, 0);
    }

    #[test]
    fn pack_play_start_ignored_without_valid_peer() {
        let obstacles: [WorldObstacle; 0] = [];

        // No peers available: start is ignored silently.
        let mut buf = ai_buffer();
        let ctx = ai_context(&obstacles);
        set_command(&mut buf, DOG_CMD_PACK_PLAY_START);
        let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);
        assert_eq!(events & DOG_EVENT_COMMAND_REJECTED, 0);
        assert_eq!(events & DOG_EVENT_PACK_PLAY_STARTED, 0);
        assert_eq!(
            buf.slots[DOG_BUF_PACK_PLAY_STATE],
            PackPlayStateId::None as u32 as f32
        );

        // Peer too far away: start is ignored.
        let mut buf = ai_buffer();
        buf.slots[DOG_BUF_PEER_COUNT] = 1.0;
        buf.slots[DOG_BUF_PEER0_X] = 500.0;
        buf.slots[DOG_BUF_PEER0_Y] = 0.0;
        set_command(&mut buf, DOG_CMD_PACK_PLAY_START);
        let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);
        assert_eq!(events & DOG_EVENT_COMMAND_REJECTED, 0);
        assert_eq!(
            buf.slots[DOG_BUF_PACK_PLAY_STATE],
            PackPlayStateId::None as u32 as f32
        );
    }

    #[test]
    fn pack_play_breaks_once_when_peer_unavailable() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buf = ai_buffer();
        let ctx = ai_context(&obstacles);
        buf.slots[DOG_BUF_PACK_PLAY_STATE] = PackPlayStateId::PackPlay as u32 as f32;
        buf.slots[DOG_BUF_PACK_PLAY_PARTNER_ID] = 0.0;
        buf.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::PackPlay as u32 as f32;
        // No peer slots populated.

        let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);
        assert_ne!(events & DOG_EVENT_PACK_PLAY_BROKEN, 0);
        assert_eq!(
            buf.slots[DOG_BUF_PACK_PLAY_STATE],
            PackPlayStateId::None as u32 as f32
        );

        // Exactly once.
        let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);
        assert_eq!(events & DOG_EVENT_PACK_PLAY_BROKEN, 0);
    }

    #[test]
    fn pack_play_orbit_holds_radius_and_clamps_turn() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buf = ai_buffer();
        let ctx = ai_context(&obstacles);
        buf.slots[DOG_BUF_PEER_COUNT] = 1.0;
        buf.slots[DOG_BUF_PEER0_X] = 0.0;
        buf.slots[DOG_BUF_PEER0_Y] = 0.0;
        buf.slots[DOG_BUF_PACK_PLAY_STATE] = PackPlayStateId::PackPlay as u32 as f32;
        buf.slots[DOG_BUF_PACK_PLAY_PARTNER_ID] = 1.0;
        buf.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::PackPlay as u32 as f32;
        // Start just inside the orbit ring; integration is driven by the
        // velocities produced by the (steering-based) pack logic.
        buf.slots[DOG_BUF_DOG_X] = 40.0;
        buf.slots[DOG_BUF_DOG_Y] = 0.0;

        let dt = 0.016;
        let mut prev_angle = buf.slots[DOG_BUF_DOG_ANGLE];
        for _ in 0..600 {
            let _ = step_dog_utility_ai(&mut buf, &ctx, dt);
            let vx = buf.slots[DOG_BUF_DOG_VX];
            let vy = buf.slots[DOG_BUF_DOG_VY];
            buf.slots[DOG_BUF_DOG_X] += vx * dt;
            buf.slots[DOG_BUF_DOG_Y] += vy * dt;
            let dx = buf.slots[DOG_BUF_DOG_X] - buf.slots[DOG_BUF_PEER0_X];
            let dy = buf.slots[DOG_BUF_DOG_Y] - buf.slots[DOG_BUF_PEER0_Y];
            let sep = (dx * dx + dy * dy).sqrt();
            assert!(sep >= PACK_PLAY_PEER_SEPARATION_PX - 2.0, "sep {} too small", sep);
            let angle = buf.slots[DOG_BUF_DOG_ANGLE];
            assert!(angle.is_finite());
            let delta = (angle - prev_angle).abs();
            assert!(
                delta <= MAX_DOG_TURN_RATE * dt + 1e-3,
                "angle delta {} exceeds clamp",
                delta
            );
            prev_angle = angle;
        }
        let dx = buf.slots[DOG_BUF_DOG_X] - buf.slots[DOG_BUF_PEER0_X];
        let dy = buf.slots[DOG_BUF_DOG_Y] - buf.slots[DOG_BUF_PEER0_Y];
        let sep = (dx * dx + dy * dy).sqrt();
        assert!((sep - PACK_PLAY_ORBIT_RADIUS_PX).abs() <= 6.0, "final radius {}", sep);
    }

    #[test]
    fn pack_play_exact_radius_keeps_angle() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buf = ai_buffer();
        let ctx = ai_context(&obstacles);
        let start_angle = 1.2345_f32;
        // Dog at (10,0), peer at (-32,0): exact 42px separation.
        buf.slots[DOG_BUF_DOG_X] = 10.0;
        buf.slots[DOG_BUF_DOG_Y] = 0.0;
        buf.slots[DOG_BUF_DOG_ANGLE] = start_angle;
        buf.slots[DOG_BUF_PEER_COUNT] = 1.0;
        buf.slots[DOG_BUF_PEER0_X] = -32.0;
        buf.slots[DOG_BUF_PEER0_Y] = 0.0;
        buf.slots[DOG_BUF_PACK_PLAY_STATE] = PackPlayStateId::PackPlay as u32 as f32;
        buf.slots[DOG_BUF_PACK_PLAY_PARTNER_ID] = 1.0;
        buf.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::PackPlay as u32 as f32;

        let _ = step_dog_utility_ai(&mut buf, &ctx, 0.016);
        assert!(buf.slots[DOG_BUF_DOG_ANGLE].is_finite());
        assert!((buf.slots[DOG_BUF_DOG_ANGLE] - start_angle).abs() < 1e-6);
    }

    #[test]
    fn pack_play_break_when_inactive_does_nothing() {
        let obstacles: [WorldObstacle; 0] = [];
        let ctx = ai_context(&obstacles);
        let mut buf = ai_buffer();
        set_command(&mut buf, DOG_CMD_PACK_PLAY_BREAK);

        let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);

        assert_eq!(events & DOG_EVENT_PACK_PLAY_STARTED, 0);
        assert_eq!(
            buf.slots[DOG_BUF_PACK_PLAY_STATE],
            PackPlayStateId::None as u32 as f32
        );
    }

    #[test]
    fn need_flags_are_hydrated_from_context() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buf = ai_buffer();
        let mut ctx = ai_context(&obstacles);
        ctx.care_is_hungry = true;
        ctx.care_needs_grooming = true;
        ctx.care_is_tired = true;

        let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);

        assert_eq!(buf.slots[DOG_BUF_IS_HUNGRY], 1.0);
        assert_eq!(buf.slots[DOG_BUF_NEEDS_GROOMING], 1.0);
        assert_eq!(buf.slots[DOG_BUF_IS_TIRED], 1.0);
        assert_ne!(events & DOG_EVENT_NEED_HUNGRY, 0);
        assert_ne!(events & DOG_EVENT_NEED_GROOMING, 0);
        assert_ne!(events & DOG_EVENT_NEED_TIRED, 0);
    }

    #[test]
    fn command_flags_are_cleared_after_processing() {
        let obstacles: [WorldObstacle; 0] = [];
        let ctx = ai_context(&obstacles);
        let mut buf = ai_buffer();
        let flags = [
            DOG_BUF_CMD_WHISTLE_RECALL,
            DOG_BUF_CMD_PET,
            DOG_BUF_CMD_PRAISE,
            DOG_BUF_CMD_BARK,
            DOG_BUF_CMD_TRIGGER_ZOOMIES,
            DOG_BUF_CMD_FETCH_BALL,
        ];
        for index in flags {
            buf.slots[index] = 1.0;
        }
        set_command(&mut buf, DOG_CMD_CLEAR_PENDING);

        let _ = step_dog_utility_ai(&mut buf, &ctx, 0.016);

        for index in flags {
            assert_eq!(buf.slots[index], 0.0);
        }
        assert_eq!(buf.slots[DOG_BUF_COMMAND_FLAGS], 0.0);
    }

    #[test]
    fn command_counters_track_accept_and_reject() {
        let obstacles: [WorldObstacle; 0] = [];
        let ctx = ai_context(&obstacles);

        let mut buf = ai_buffer();
        set_flag(&mut buf, DOG_BUF_CMD_BARK);
        let _ = step_dog_utility_ai(&mut buf, &ctx, 0.016);
        assert_eq!(buf.slots[DOG_BUF_COMMAND_ACCEPT_COUNT], 1.0);
        assert_eq!(buf.slots[DOG_BUF_COMMAND_REJECT_COUNT], 0.0);

        let mut buf = ai_buffer();
        buf.slots[DOG_BUF_SOCIAL_COOLDOWN] = 1.0;
        set_flag(&mut buf, DOG_BUF_CMD_PET);
        let _ = step_dog_utility_ai(&mut buf, &ctx, 0.016);
        assert_eq!(buf.slots[DOG_BUF_COMMAND_ACCEPT_COUNT], 0.0);
        assert_eq!(buf.slots[DOG_BUF_COMMAND_REJECT_COUNT], 1.0);
    }

    #[test]
    fn additional_lower_priority_commands_are_rejected() {
        let obstacles: [WorldObstacle; 0] = [];
        let ctx = ai_context(&obstacles);
        let mut buf = ai_buffer();
        // BARK (bit 4) outranks ZOOMIES (bit 5); the zoomies bit is rejected.
        set_flag(&mut buf, DOG_BUF_CMD_BARK);
        set_flag(&mut buf, DOG_BUF_CMD_TRIGGER_ZOOMIES);

        let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);

        assert_ne!(events & DOG_EVENT_BARK, 0);
        assert_ne!(events & DOG_EVENT_COMMAND_REJECTED, 0);
        assert_eq!(buf.slots[DOG_BUF_COMMAND_ACCEPT_COUNT], 1.0);
        assert_eq!(buf.slots[DOG_BUF_COMMAND_REJECT_COUNT], 1.0);
    }

    #[test]
    fn social_cooldown_reject_event_emitted() {
        let obstacles: [WorldObstacle; 0] = [];
        let ctx = ai_context(&obstacles);
        for command in [
            DOG_BUF_CMD_WHISTLE_RECALL,
            DOG_BUF_CMD_PET,
            DOG_BUF_CMD_PRAISE,
        ] {
            let mut buf = ai_buffer();
            buf.slots[DOG_BUF_SOCIAL_COOLDOWN] = 1.0;
            set_flag(&mut buf, command);
            let _ = step_dog_utility_ai(&mut buf, &ctx, 0.016);
            assert_ne!(
                read_event_mask64(&buf) & DOG_EVENT_SOCIAL_COOLDOWN_REJECT,
                0,
                "social cooldown reject event missing for command slot {}",
                command
            );
        }
    }

    #[test]
    fn sunny_zone_entered_event_emitted() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buf = ai_buffer();
        let mut ctx = ai_context(&obstacles);
        ctx.sunny_zone_contains_dog = true;

        let _ = step_dog_utility_ai(&mut buf, &ctx, 0.1);

        assert_ne!(read_event_mask64(&buf) & DOG_EVENT_SUNNY_ZONE_ENTERED, 0);
    }

    #[test]
    fn pack_play_break_inactive_is_silent() {
        let obstacles: [WorldObstacle; 0] = [];
        let ctx = ai_context(&obstacles);
        let mut buf = ai_buffer();
        set_command(&mut buf, DOG_CMD_PACK_PLAY_BREAK);

        let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);

        assert_eq!(events & DOG_EVENT_COMMAND_REJECTED, 0);
        assert_eq!(events & DOG_EVENT_PACK_PLAY_BROKEN, 0);
        assert_eq!(buf.slots[DOG_BUF_COMMAND_ACCEPT_COUNT], 0.0);
        assert_eq!(buf.slots[DOG_BUF_COMMAND_REJECT_COUNT], 0.0);
        assert_eq!(
            buf.slots[DOG_BUF_PACK_PLAY_STATE],
            PackPlayStateId::None as u32 as f32
        );
    }

    #[test]
    fn invalid_dt_returns_exact_command_rejected() {
        let obstacles: [WorldObstacle; 0] = [];
        let ctx = ai_context(&obstacles);
        let mut buf = ai_buffer();
        buf.slots[DOG_BUF_EVENT_BITMASK] = 7.0;

        let events = step_dog_utility_ai(&mut buf, &ctx, f32::NAN);

        assert_eq!(events, DOG_EVENT_COMMAND_REJECTED);
        assert_eq!(read_event_bitmask(&buf), DOG_EVENT_COMMAND_REJECTED);
    }

    #[test]
    fn zoomies_burst_expires_into_cooldown() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_CMD_TRIGGER_ZOOMIES] = 1.0;

        // `dt = 0.0625` (1/16) is exact in f32 AND within the `[0.0, 0.1]`
        // sanitization clamp, so the timer arithmetic below is free of
        // IEEE-754 drift.
        let dt = 0.0625f32;

        let output = step_utility_ai(&mut buffer, &obstacles, blank_combo(), dt);
        assert_eq!(output.active_utility_id, UTIL_ZOOMIES);
        assert!((buffer.slots[DOG_BUF_ZOOMIES_TIMER] - 4.5).abs() < 1e-6);

        // Clear the trigger so the burst runs purely on its timer.
        buffer.slots[DOG_BUF_CMD_TRIGGER_ZOOMIES] = 0.0;

        // 4.4375s elapsed: the 4.5s burst timer must not have expired yet.
        for _ in 0..71 {
            let _ = step_utility_ai(&mut buffer, &obstacles, blank_combo(), dt);
        }
        assert!((buffer.slots[DOG_BUF_ZOOMIES_TIMER] - 0.0625).abs() < 1e-6);

        // 4.50s elapsed: the burst expires and the exact 16.0s cooldown starts.
        let _ = step_utility_ai(&mut buffer, &obstacles, blank_combo(), dt);
        assert_eq!(buffer.slots[DOG_BUF_ZOOMIES_TIMER], 0.0);
        assert!((buffer.slots[DOG_BUF_ZOOMIES_COOLDOWN] - 16.0).abs() < 1e-6);

        let input = UtilityInput {
            buffer: &buffer,
            combo: blank_combo(),
            traits: base_traits(),
            obstacles: &obstacles,
        };
        assert_eq!(score_zoomies(&input), 0.0);
    }

    #[test]
    fn off_leash_waves_boost_only_when_now_positive_and_off_leash() {
        let obstacles: [WorldObstacle; 0] = [];
        let traits = base_traits();

        // Find a `now` where both wave conditions are at their peak.
        let mut peak_now = 0.0f32;
        let mut found = false;
        let mut t = 0.01f32;
        while t < 200.0 {
            let sniff_peak = (t * 0.31 + 1.1).sin() > 0.55;
            let scout_peak = (t * 0.23 + 2.4).sin() > 0.55;
            if sniff_peak && scout_peak {
                peak_now = t;
                found = true;
                break;
            }
            t += 0.01;
        }
        assert!(found, "could not find a peak wave time");

        let baseline_buffer = blank_buffer();
        let mut peak_buffer = blank_buffer();
        peak_buffer.slots[DOG_BUF_NOW_SEC] = peak_now;

        let baseline_input = UtilityInput {
            buffer: &baseline_buffer,
            combo: blank_combo(),
            traits,
            obstacles: &obstacles,
        };
        let peak_input = UtilityInput {
            buffer: &peak_buffer,
            combo: blank_combo(),
            traits,
            obstacles: &obstacles,
        };

        assert!(score_lag_and_sniff(&peak_input) > score_lag_and_sniff(&baseline_input));
        assert!(score_scout_ahead(&peak_input) > score_scout_ahead(&baseline_input));

        // Leashed: the wave boost must not apply.
        let mut leashed_combo = blank_combo();
        leashed_combo.is_on_leash = true;
        let leashed_baseline = UtilityInput {
            buffer: &baseline_buffer,
            combo: leashed_combo,
            traits,
            obstacles: &obstacles,
        };
        let leashed_peak = UtilityInput {
            buffer: &peak_buffer,
            combo: leashed_combo,
            traits,
            obstacles: &obstacles,
        };
        assert_eq!(
            score_lag_and_sniff(&leashed_peak),
            score_lag_and_sniff(&leashed_baseline)
        );
        assert_eq!(
            score_scout_ahead(&leashed_peak),
            score_scout_ahead(&leashed_baseline)
        );

        // Pooping: the wave boost must not apply.
        let mut pooping_combo = blank_combo();
        pooping_combo.is_pooping = true;
        let pooping_baseline = UtilityInput {
            buffer: &baseline_buffer,
            combo: pooping_combo,
            traits,
            obstacles: &obstacles,
        };
        let pooping_peak = UtilityInput {
            buffer: &peak_buffer,
            combo: pooping_combo,
            traits,
            obstacles: &obstacles,
        };
        assert_eq!(
            score_lag_and_sniff(&pooping_peak),
            score_lag_and_sniff(&pooping_baseline)
        );
        assert_eq!(
            score_scout_ahead(&pooping_peak),
            score_scout_ahead(&pooping_baseline)
        );
    }

    #[test]
    fn zoomies_parametric_step_damps_near_target() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_ACTIVE_UTILITY_ID] = UTIL_ZOOMIES as f32;
        buffer.slots[DOG_BUF_ZOOMIE_PATH_ID] = ZoomiePathId::OrbitOwner as u32 as f32;
        buffer.slots[DOG_BUF_ZOOMIES_CENTER_X] = 100.0;
        buffer.slots[DOG_BUF_ZOOMIES_CENTER_Y] = 100.0;
        buffer.slots[DOG_BUF_ZOOMIES_ORBIT_RADIUS] = 95.0;
        buffer.slots[DOG_BUF_ZOOMIES_ORBIT_ANGLE] = 0.0;
        buffer.slots[DOG_BUF_ZOOMIES_ORBIT_DIR] = 1.0;
        // Place the dog just short of the orbit target (center + radius on +x).
        buffer.slots[DOG_BUF_POS_X] = 100.0 + 95.0 - 5.0;
        buffer.slots[DOG_BUF_POS_Y] = 100.0;

        let input = UtilityInput {
            buffer: &buffer,
            combo: blank_combo(),
            traits: base_traits(),
            obstacles: &obstacles,
        };

        let (sx, sy) = zoomies_parametric_step(&input, UTIL_ZOOMIES);
        assert!(
            magnitude(sx, sy) < 0.5,
            "near-target zoomie step must be damped, got {}",
            magnitude(sx, sy)
        );
    }

    #[test]
    fn poop_next_time_initialized_when_invalid() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_NEXT_POOP_TIME] = f32::NAN;
        buffer.slots[DOG_BUF_RNG_SEED] = 12345.0;

        let _ = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);

        let next = buffer.slots[DOG_BUF_NEXT_POOP_TIME];
        assert!(next.is_finite());
        assert!(next >= 150.0 && next <= 240.0, "next poop time out of range: {}", next);
    }

    #[test]
    fn poop_lifecycle_enters_squats_and_drops_once() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_RNG_SEED] = 1.0;
        buffer.slots[DOG_BUF_NEXT_POOP_TIME] = 150.0;
        buffer.slots[DOG_BUF_POOP_TIMER] = 149.99;

        // Threshold crossing enters Poop and sets the squat duration.
        let _ = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);
        assert_eq!(
            buffer.slots[DOG_BUF_DOG_STATE_ID] as u32,
            DogStateId::Poop as u32
        );
        assert!((buffer.slots[DOG_BUF_POOP_SQUAT_DURATION] - 1.5).abs() < 1e-6);

        // Run the squat to completion; the drop event fires exactly once.
        let mut drop_count = 0;
        for _ in 0..200 {
            let out = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.1);
            if out.events & DOG_EVENT_POOP_DROPPED != 0 {
                drop_count += 1;
            }
            if buffer.slots[DOG_BUF_DOG_STATE_ID] as u32 != DogStateId::Poop as u32 {
                break;
            }
        }
        assert_eq!(drop_count, 1, "poop drop must fire exactly once");
        assert_eq!(buffer.slots[DOG_BUF_POOP_TIMER], 0.0);
        let next = buffer.slots[DOG_BUF_NEXT_POOP_TIME];
        assert!(next >= 150.0 && next <= 240.0, "next poop time out of range: {}", next);

        // Subsequent frames must not re-emit the drop event.
        for _ in 0..10 {
            let out = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);
            assert_eq!(out.events & DOG_EVENT_POOP_DROPPED, 0);
        }
    }

    #[test]
    fn screen_perimeter_force_pushes_inward_near_edges() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_CAM_ACTIVE] = 1.0;
        buffer.slots[DOG_BUF_CAM_LEFT] = 0.0;
        buffer.slots[DOG_BUF_CAM_TOP] = 0.0;
        buffer.slots[DOG_BUF_CAM_RIGHT] = 1000.0;
        buffer.slots[DOG_BUF_CAM_BOTTOM] = 1000.0;

        let input = UtilityInput {
            buffer: &buffer,
            combo: blank_combo(),
            traits: base_traits(),
            obstacles: &obstacles,
        };

        // Near the left edge: inward (+x) force.
        let (lx, _ly) = screen_perimeter_force(&input, 10.0, 500.0);
        assert!(lx > 0.0, "left edge must push inward (+x), got {}", lx);

        // Near the right edge: inward (-x) force.
        let (rx, _ry) = screen_perimeter_force(&input, 990.0, 500.0);
        assert!(rx < 0.0, "right edge must push inward (-x), got {}", rx);

        // Near the top edge: inward (+y) force.
        let (_tx, ty) = screen_perimeter_force(&input, 500.0, 10.0);
        assert!(ty > 0.0, "top edge must push inward (+y), got {}", ty);

        // Near the bottom edge: inward (-y) force.
        let (_bx, by) = screen_perimeter_force(&input, 500.0, 990.0);
        assert!(by < 0.0, "bottom edge must push inward (-y), got {}", by);

        // At the activation margin: zero force.
        let margin = SCREEN_PERIMETER_MARGIN_PX;
        let (mx, my) = screen_perimeter_force(&input, margin, margin);
        assert!(magnitude(mx, my) < 1e-6, "margin must be zero force");

        // Center: zero force.
        let (cx, cy) = screen_perimeter_force(&input, 500.0, 500.0);
        assert!(magnitude(cx, cy) < 1e-6);

        // Magnitude is clamped to 1.0 even in a corner.
        let (kx, ky) = screen_perimeter_force(&input, 0.0, 0.0);
        assert!(magnitude(kx, ky) <= 1.0 + 1e-5);
        assert!(kx.is_finite() && ky.is_finite());
    }

    #[test]
    fn camera_bounds_clamp_is_idempotent_and_handles_degenerate() {
        // Normal bounds: dog outside is clamped inside.
        let mut pos = (2000.0, -50.0);
        let mut vel = (100.0, -100.0);
        let modified = apply_camera_bounds_clamp(
            &mut pos,
            &mut vel,
            DogStateId::Idle,
            1.0,
            0.0,
            1000.0,
            0.0,
            1000.0,
        );
        assert!(modified);
        let pad = CAMERA_BOUNDS_PAD_PX.max(24.0);
        assert!(pos.0 <= 1000.0 - pad + 1e-4);
        assert!(pos.1 >= pad - 1e-4);
        // Outward velocity zeroed on clamped axes.
        assert_eq!(vel.0, 0.0);
        assert_eq!(vel.1, 0.0);

        // Idempotent: second call makes no further changes.
        let pos2 = pos;
        let vel2 = vel;
        let modified2 = apply_camera_bounds_clamp(
            &mut pos,
            &mut vel,
            DogStateId::Idle,
            1.0,
            0.0,
            1000.0,
            0.0,
            1000.0,
        );
        assert!(!modified2);
        assert_eq!(pos, pos2);
        assert_eq!(vel, vel2);

        // Inverted bounds: clamp to camera center without panic.
        let mut pos = (500.0, 500.0);
        let mut vel = (10.0, 10.0);
        let modified = apply_camera_bounds_clamp(
            &mut pos,
            &mut vel,
            DogStateId::Idle,
            1.0,
            1000.0,
            0.0,
            1000.0,
            0.0,
        );
        assert!(modified);
        assert!((pos.0 - 500.0).abs() < 1e-4);
        assert!((pos.1 - 500.0).abs() < 1e-4);
        assert_eq!(vel.0, 0.0);
        assert_eq!(vel.1, 0.0);
    }

    #[test]
    fn camera_bounds_clamp_skips_stray_and_inactive() {
        let mut pos = (2000.0, 2000.0);
        let mut vel = (100.0, 100.0);

        // Stray state: skipped.
        let modified = apply_camera_bounds_clamp(
            &mut pos,
            &mut vel,
            DogStateId::Stray,
            1.0,
            0.0,
            1000.0,
            0.0,
            1000.0,
        );
        assert!(!modified);
        assert_eq!(pos, (2000.0, 2000.0));

        // Inactive camera: skipped.
        let modified = apply_camera_bounds_clamp(
            &mut pos,
            &mut vel,
            DogStateId::Idle,
            0.0,
            0.0,
            1000.0,
            0.0,
            1000.0,
        );
        assert!(!modified);
        assert_eq!(pos, (2000.0, 2000.0));
    }

    #[test]
    fn owner_berth_force_applies_to_heel_and_check_in() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_OWNER_X] = 100.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 100.0;

        let input = UtilityInput {
            buffer: &buffer,
            combo: blank_combo(),
            traits: base_traits(),
            obstacles: &obstacles,
        };

        // Dog inside the berth: force pushes away from the owner. The dog is to
        // the owner's +x side, so the push is positive along x.
        let (bx, by) = owner_berth_force(&input, UTIL_HEEL_FOLLOW, 110.0, 100.0);
        assert!(bx > 0.0, "berth force must push away from owner, got {}", bx);
        assert!(by.abs() < 1e-4);

        let (cx, _cy) = owner_berth_force(&input, UTIL_CHECK_IN, 110.0, 100.0);
        assert!(cx > 0.0);

        // Outside the berth: no force.
        let (ox, oy) = owner_berth_force(&input, UTIL_HEEL_FOLLOW, 200.0, 100.0);
        assert_eq!((ox, oy), (0.0, 0.0));

        // Non-owner-spacing utilities never apply the berth.
        let (nx, ny) = owner_berth_force(&input, UTIL_ROAM_EXPLORE, 110.0, 100.0);
        assert_eq!((nx, ny), (0.0, 0.0));
    }

    #[test]
    fn owner_berth_force_skips_when_on_leash() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_OWNER_X] = 100.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 100.0;

        let mut combo = blank_combo();
        combo.is_on_leash = true;
        let input = UtilityInput {
            buffer: &buffer,
            combo,
            traits: base_traits(),
            obstacles: &obstacles,
        };

        // Dog well inside the berth, but on-leash: no berth force.
        assert_eq!(
            owner_berth_force(&input, UTIL_HEEL_FOLLOW, 110.0, 100.0),
            (0.0, 0.0)
        );
        assert_eq!(
            owner_berth_force(&input, UTIL_CHECK_IN, 110.0, 100.0),
            (0.0, 0.0)
        );
    }

    #[test]
    fn owner_berth_force_skips_when_owner_unavailable() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_OWNER_X] = f32::NAN;
        buffer.slots[DOG_BUF_OWNER_Y] = f32::NAN;

        let input = UtilityInput {
            buffer: &buffer,
            combo: blank_combo(),
            traits: base_traits(),
            obstacles: &obstacles,
        };

        assert_eq!(
            owner_berth_force(&input, UTIL_HEEL_FOLLOW, 10.0, 10.0),
            (0.0, 0.0)
        );
        assert_eq!(
            owner_berth_force(&input, UTIL_CHECK_IN, 10.0, 10.0),
            (0.0, 0.0)
        );
    }

    #[test]
    fn owner_standoff_target_projects_onto_berth_ring() {
        // Dog inside the berth: target is projected onto the ring.
        let (tx, ty) = owner_standoff_target(110.0, 100.0, 100.0, 100.0);
        let dist = magnitude(tx - 100.0, ty - 100.0);
        assert!((dist - OWNER_BERTH_RADIUS_PX).abs() < 1e-3);

        // Dog outside the berth: target is still projected onto the ring and
        // never collapses to the owner's own position.
        let (ox, oy) = owner_standoff_target(200.0, 100.0, 100.0, 100.0);
        let odist = magnitude(ox - 100.0, oy - 100.0);
        assert!((odist - OWNER_BERTH_RADIUS_PX).abs() < 1e-3);
        assert!((ox - 100.0).abs() > 1e-3);

        // Dog exactly on the owner: deterministic +x stand-off.
        let (ex, ey) = owner_standoff_target(100.0, 100.0, 100.0, 100.0);
        assert!((ex - (100.0 + OWNER_BERTH_RADIUS_PX)).abs() < 1e-3);
        assert!((ey - 100.0).abs() < 1e-3);
    }

    #[test]
    fn check_in_completes_and_enters_sniff_roam() {
        let _obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_OWNER_X] = 100.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 100.0;
        buffer.slots[DOG_BUF_POS_X] = 130.0;
        buffer.slots[DOG_BUF_POS_Y] = 100.0;

        let completed = complete_check_in_if_arrived(&mut buffer, UTIL_CHECK_IN, blank_combo());
        assert!(completed);
        assert_eq!(
            buffer.slots[DOG_BUF_ACTIVE_UTILITY_ID] as u32,
            UTIL_LAG_AND_SNIFF
        );
        assert_eq!(
            buffer.slots[DOG_BUF_ROAM_SUBMODE_ID] as u32,
            RoamSubModeId::MicroPause as u32
        );
        assert!(
            (buffer.slots[DOG_BUF_ROAM_MICROPAUSE_TIMER] - CHECK_IN_SNIFF_ROAM_DURATION_S).abs()
                < 1e-6
        );
        assert_eq!(
            buffer.slots[DOG_BUF_DOG_STATE_ID] as u32,
            DogStateId::Sniff as u32
        );
    }

    #[test]
    fn check_in_does_not_complete_when_far() {
        let _obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_OWNER_X] = 100.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 100.0;
        buffer.slots[DOG_BUF_POS_X] = 200.0;
        buffer.slots[DOG_BUF_POS_Y] = 100.0;

        let completed = complete_check_in_if_arrived(&mut buffer, UTIL_CHECK_IN, blank_combo());
        assert!(!completed);
        assert_eq!(
            buffer.slots[DOG_BUF_ACTIVE_UTILITY_ID] as u32,
            0,
            "utility must be untouched when check-in is not complete"
        );
    }

    #[test]
    fn check_in_skips_when_owner_unavailable() {
        let _obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_OWNER_X] = f32::NAN;
        buffer.slots[DOG_BUF_OWNER_Y] = f32::NAN;

        let completed = complete_check_in_if_arrived(&mut buffer, UTIL_CHECK_IN, blank_combo());
        assert!(!completed);
    }

    #[test]
    fn scout_lock_captures_heading_on_entry_and_clears_on_exit() {
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_OWNER_HEADING] = 1.0;

        // Entering scout with an invalid lock captures the owner heading.
        update_scout_lock(&mut buffer, UTIL_SCOUT_AHEAD);
        assert_eq!(buffer.slots[DOG_BUF_SCOUT_LOCK_VALID], 1.0);
        assert!((buffer.slots[DOG_BUF_SCOUT_LOCK_HEADING] - 1.0).abs() < 1e-6);

        // Owner heading changes while scouting: lock must not change.
        buffer.slots[DOG_BUF_OWNER_HEADING] = 2.5;
        update_scout_lock(&mut buffer, UTIL_SCOUT_AHEAD);
        assert!((buffer.slots[DOG_BUF_SCOUT_LOCK_HEADING] - 1.0).abs() < 1e-6);

        // Leaving scout clears the lock.
        update_scout_lock(&mut buffer, UTIL_ROAM_EXPLORE);
        assert_eq!(buffer.slots[DOG_BUF_SCOUT_LOCK_VALID], 0.0);

        // Re-entry captures a fresh heading.
        update_scout_lock(&mut buffer, UTIL_SCOUT_AHEAD);
        assert_eq!(buffer.slots[DOG_BUF_SCOUT_LOCK_VALID], 1.0);
        assert!((buffer.slots[DOG_BUF_SCOUT_LOCK_HEADING] - 2.5).abs() < 1e-6);
    }

    #[test]
    fn scout_target_uses_locked_heading_not_live_owner_heading() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_OWNER_X] = 100.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 100.0;
        buffer.slots[DOG_BUF_OWNER_HEADING] = 0.0;
        buffer.slots[DOG_BUF_SCOUT_LOCK_HEADING] = 0.0;
        buffer.slots[DOG_BUF_SCOUT_LOCK_VALID] = 1.0;
        buffer.slots[DOG_BUF_NOW_SEC] = 0.0;

        let input = UtilityInput {
            buffer: &buffer,
            combo: blank_combo(),
            traits: base_traits(),
            obstacles: &obstacles,
        };
        let (tx1, ty1) = target_for(UTIL_SCOUT_AHEAD, &input);

        // Live owner heading changes; the locked heading keeps the target stable.
        buffer.slots[DOG_BUF_OWNER_HEADING] = core::f32::consts::PI;
        let input = UtilityInput {
            buffer: &buffer,
            combo: blank_combo(),
            traits: base_traits(),
            obstacles: &obstacles,
        };
        let (tx2, ty2) = target_for(UTIL_SCOUT_AHEAD, &input);

        assert!((tx1 - tx2).abs() < 1e-4);
        assert!((ty1 - ty2).abs() < 1e-4);
    }

    #[test]
    fn on_leash_heel_target_ignores_stale_target_slot() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_IS_ON_LEASH] = 1.0;
        buffer.slots[DOG_BUF_OWNER_X] = 100.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 200.0;
        buffer.slots[DOG_BUF_OWNER_HEADING] = 0.0;
        buffer.slots[DOG_BUF_OWNER_HALF_WIDTH] = 10.5;
        buffer.slots[DOG_BUF_PREFERRED_SIDE_SIGN] = -1.0;
        buffer.slots[DOG_BUF_OWNER_VX] = 0.0;
        buffer.slots[DOG_BUF_OWNER_VY] = 0.0;
        buffer.slots[DOG_BUF_POS_X] = 100.0;
        buffer.slots[DOG_BUF_POS_Y] = 200.0;
        // Stale persisted target slot values that must be ignored.
        buffer.slots[DOG_BUF_TARGET_SLOT_X] = 9999.0;
        buffer.slots[DOG_BUF_TARGET_SLOT_Y] = -9999.0;

        let mut combo = blank_combo();
        combo.is_on_leash = true;
        let input = UtilityInput {
            buffer: &buffer,
            combo,
            traits: base_traits(),
            obstacles: &obstacles,
        };

        let (tx, ty) = target_for(UTIL_HEEL_FOLLOW, &input);

        let slot = crate::dog_leash_needs::compute_leash_slot(
            100.0, 200.0, 0.0, 0.0, 0.0, 10.5, -1.0,
        );
        assert!(
            (tx - slot.target_x).abs() < 1e-4,
            "target x must match live left-flank slot ({}), got {}",
            slot.target_x,
            tx
        );
        assert!(
            (ty - slot.target_y).abs() < 1e-4,
            "target y must match live left-flank slot ({}), got {}",
            slot.target_y,
            ty
        );
        assert!(
            (tx - 9999.0).abs() > 1.0 && (ty - (-9999.0)).abs() > 1.0,
            "target must not use stale target slot values"
        );
    }

    #[test]
    fn off_leash_heel_keeps_dog_outside_berth() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_OWNER_X] = 100.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 100.0;
        buffer.slots[DOG_BUF_POS_X] = 105.0;
        buffer.slots[DOG_BUF_POS_Y] = 100.0;

        let input = UtilityInput {
            buffer: &buffer,
            combo: blank_combo(),
            traits: base_traits(),
            obstacles: &obstacles,
        };
        let (sx, sy) = compute_steering(&input, UTIL_HEEL_FOLLOW);
        // The dog is on the owner's +x side, so the stand-off + berth forces
        // push it further along +x (away from the owner).
        assert!(sx > 0.0, "heel steering must push away from owner, got {}", sx);
        assert!(magnitude(sx, sy) <= 1.0 + 1e-5);
    }

    #[test]
    fn off_leash_roam_uses_persistent_waypoint_and_pauses_on_arrival() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = 0.3;
        buffer.slots[DOG_BUF_TRAIT_ENERGY] = 0.3;
        buffer.slots[DOG_BUF_TRAIT_STUBBORNNESS] = 0.5;
        buffer.slots[DOG_BUF_TRAIT_LOYALTY] = 0.0;
        buffer.slots[DOG_BUF_TARGET_SLOT_X] = 10000.0;
        buffer.slots[DOG_BUF_TARGET_SLOT_Y] = 10000.0;
        buffer.slots[DOG_BUF_CAM_ACTIVE] = 1.0;
        buffer.slots[DOG_BUF_CAM_LEFT] = 0.0;
        buffer.slots[DOG_BUF_CAM_TOP] = 0.0;
        buffer.slots[DOG_BUF_CAM_RIGHT] = 1920.0;
        buffer.slots[DOG_BUF_CAM_BOTTOM] = 1080.0;
        buffer.slots[DOG_BUF_RNG_SEED] = 12345.0;
        buffer.slots[DOG_BUF_NOW_SEC] = 10.0;

        let output = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);
        assert_eq!(output.active_utility_id, UTIL_ROAM_EXPLORE);

        let wx = buffer.slots[DOG_BUF_ROAM_WAYPOINT_X];
        let wy = buffer.slots[DOG_BUF_ROAM_WAYPOINT_Y];
        assert!(wx != 0.0 || wy != 0.0, "waypoint must be populated");

        // The waypoint must persist across subsequent steps (no per-frame orbit).
        let _ = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);
        assert_eq!(buffer.slots[DOG_BUF_ROAM_WAYPOINT_X], wx);
        assert_eq!(buffer.slots[DOG_BUF_ROAM_WAYPOINT_Y], wy);

        // Placing the dog at the waypoint triggers a sniff pause and stops it.
        buffer.slots[DOG_BUF_POS_X] = wx;
        buffer.slots[DOG_BUF_POS_Y] = wy;
        let output = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);
        assert!(
            buffer.slots[DOG_BUF_ROAM_MICROPAUSE_TIMER] > 0.0,
            "arrival must start a sniff micro-pause"
        );
        assert_eq!(output.desired_speed, 0.0);

        // Step past the pause timer: the pause must expire, a fresh waypoint
        // must be generated, and the dog must resume roaming (no infinite
        // arrival-pause loop).
        let mut resumed = None;
        for _ in 0..40 {
            let out = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.1);
            if buffer.slots[DOG_BUF_ROAM_MICROPAUSE_TIMER] == 0.0 {
                resumed = Some(out);
                break;
            }
        }
        let resumed = resumed.expect("micro-pause must expire");
        assert_eq!(buffer.slots[DOG_BUF_ROAM_MICROPAUSE_TIMER], 0.0);
        let nx = buffer.slots[DOG_BUF_ROAM_WAYPOINT_X];
        let ny = buffer.slots[DOG_BUF_ROAM_WAYPOINT_Y];
        assert!(
            nx != wx || ny != wy,
            "a fresh waypoint must be generated after the pause"
        );
        assert!(
            buffer.slots[DOG_BUF_WANDER_TIMER] > 0.0,
            "wander timer must be reset for the new waypoint"
        );
        assert!(
            resumed.desired_speed > 0.0,
            "dog must resume roaming after the pause expires"
        );
    }

    #[test]
    fn default_curiosity_off_leash_dog_runs_off_and_enters_stray() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        // Default normalized curiosity (0.5) must still be able to run off.
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = 0.5;
        buffer.slots[DOG_BUF_TRAIT_ENERGY] = 0.5;
        buffer.slots[DOG_BUF_TRAIT_STUBBORNNESS] = 0.5;
        buffer.slots[DOG_BUF_TRAIT_LOYALTY] = 0.5;
        buffer.slots[DOG_BUF_OWNER_X] = 0.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 0.0;
        // Dog already beyond the trigger distance.
        buffer.slots[DOG_BUF_POS_X] = 200.0;
        buffer.slots[DOG_BUF_POS_Y] = 0.0;
        buffer.slots[DOG_BUF_NOW_SEC] = 10.0;

        // Accumulate unattended time past the pressure window (10.0s).
        let dt = 0.1f32;
        let mut triggered = false;
        for _ in 0..200 {
            let out = step_utility_ai(&mut buffer, &obstacles, blank_combo(), dt);
            if out.events & DOG_EVENT_STRAY_TRIGGERED != 0 {
                triggered = true;
                break;
            }
        }
        assert!(triggered, "default-curiosity dog must run off");
        assert_eq!(
            buffer.slots[DOG_BUF_DOG_STATE_ID] as u32,
            DogStateId::Stray as u32
        );
    }

    #[test]
    fn stray_resolves_when_owner_returns_within_range() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Stray as u32 as f32;
        buffer.slots[DOG_BUF_STRAY_CHECK_TIMER] = 5.0;
        buffer.slots[DOG_BUF_OWNER_X] = 0.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 0.0;
        // Dog within the resolve distance.
        buffer.slots[DOG_BUF_POS_X] = 50.0;
        buffer.slots[DOG_BUF_POS_Y] = 0.0;

        // Resolution requires an active recall.
        let mut combo = blank_combo();
        combo.is_recalled = true;
        let out = step_utility_ai(&mut buffer, &obstacles, combo, 0.016);

        assert_ne!(out.events & DOG_EVENT_STRAY_RESOLVED, 0);
        assert_ne!(
            buffer.slots[DOG_BUF_DOG_STATE_ID] as u32,
            DogStateId::Stray as u32
        );
        assert_eq!(buffer.slots[DOG_BUF_STRAY_CHECK_TIMER], 0.0);
    }

    #[test]
    fn default_curiosity_dog_autonomously_runs_off_then_resolves() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        // Default curiosity is the normalized value 0.5 (NOT 3.0, which would
        // clamp to 1.0). This must still autonomously run off.
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = 0.5;
        buffer.slots[DOG_BUF_TRAIT_ENERGY] = 0.5;
        buffer.slots[DOG_BUF_TRAIT_STUBBORNNESS] = 0.5;
        buffer.slots[DOG_BUF_TRAIT_LOYALTY] = 0.5;
        buffer.slots[DOG_BUF_OWNER_X] = 0.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 0.0;
        // Start near the owner.
        buffer.slots[DOG_BUF_POS_X] = 0.0;
        buffer.slots[DOG_BUF_POS_Y] = 0.0;
        buffer.slots[DOG_BUF_NOW_SEC] = 10.0;
        buffer.slots[DOG_BUF_RNG_SEED] = 12345.0;

        let dt = 0.1f32;
        let mut triggered_count = 0u32;
        let mut max_distance = 0.0f32;
        let mut triggered = false;

        // Step until the dog autonomously wanders past 120px and triggers.
        // `step_utility_ai` only computes steering + desired speed; the caller
        // integrates position from velocity, so do that here.
        for _ in 0..4000 {
            let out = step_utility_ai(&mut buffer, &obstacles, blank_combo(), dt);
            if out.events & DOG_EVENT_STRAY_TRIGGERED != 0 {
                triggered_count += 1;
                triggered = true;
            }
            // Integrate position from the steering output.
            let vx = out.steer_x * out.desired_speed;
            let vy = out.steer_y * out.desired_speed;
            buffer.slots[DOG_BUF_POS_X] += vx * dt;
            buffer.slots[DOG_BUF_POS_Y] += vy * dt;
            buffer.slots[DOG_BUF_VEL_X] = vx;
            buffer.slots[DOG_BUF_VEL_Y] = vy;
            let px = buffer.slots[DOG_BUF_POS_X];
            let py = buffer.slots[DOG_BUF_POS_Y];
            let d = magnitude(px, py);
            if d > max_distance {
                max_distance = d;
            }
            if triggered {
                break;
            }
        }

        assert!(
            triggered,
            "default-curiosity dog must autonomously run off (max distance {})",
            max_distance
        );
        assert!(
            max_distance > STRAY_TRIGGER_DISTANCE_PX,
            "dog must wander past {}px, got {}",
            STRAY_TRIGGER_DISTANCE_PX,
            max_distance
        );
        assert_eq!(triggered_count, 1, "stray trigger must fire exactly once");
        assert_eq!(
            buffer.slots[DOG_BUF_DOG_STATE_ID] as u32,
            DogStateId::Stray as u32
        );

        // Activate recall WITHOUT teleporting the dog. Recall steering must
        // walk the dog back within the resolve distance and emit
        // DOG_EVENT_STRAY_RESOLVED exactly once.
        let mut recall_combo = blank_combo();
        recall_combo.is_recalled = true;
        buffer.slots[DOG_BUF_CMD_WHISTLE_RECALL] = 1.0;

        let mut resolved_count = 0u32;
        let mut resolved = false;
        for _ in 0..4000 {
            let out = step_utility_ai(&mut buffer, &obstacles, recall_combo, dt);
            if out.events & DOG_EVENT_STRAY_RESOLVED != 0 {
                resolved_count += 1;
                resolved = true;
            }
            // Integrate position from the steering output (no teleporting).
            let vx = out.steer_x * out.desired_speed;
            let vy = out.steer_y * out.desired_speed;
            buffer.slots[DOG_BUF_POS_X] += vx * dt;
            buffer.slots[DOG_BUF_POS_Y] += vy * dt;
            buffer.slots[DOG_BUF_VEL_X] = vx;
            buffer.slots[DOG_BUF_VEL_Y] = vy;
            if resolved {
                break;
            }
        }

        assert!(
            resolved,
            "recall must bring the stray dog back and resolve it"
        );
        assert_eq!(
            resolved_count, 1,
            "stray resolve must fire exactly once"
        );
        let px = buffer.slots[DOG_BUF_POS_X];
        let py = buffer.slots[DOG_BUF_POS_Y];
        assert!(
            magnitude(px, py) < STRAY_RESOLVE_DISTANCE_PX,
            "dog must be within resolve distance, got {}",
            magnitude(px, py)
        );
        assert_eq!(
            buffer.slots[DOG_BUF_DOG_STATE_ID] as u32,
            DogStateId::Heel as u32
        );
        assert_eq!(buffer.slots[DOG_BUF_STRAY_CHECK_TIMER], 0.0);
    }

    #[test]
    fn pooping_dog_never_triggers_stray_and_preserves_poop_state() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = 1.0;
        buffer.slots[DOG_BUF_OWNER_X] = 0.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 0.0;
        // Dog far beyond the 120px trigger distance.
        buffer.slots[DOG_BUF_POS_X] = 500.0;
        buffer.slots[DOG_BUF_POS_Y] = 0.0;
        buffer.slots[DOG_BUF_NOW_SEC] = 10.0;
        // Already in the Poop state with a saturated stray timer and a live
        // squat duration so the poop lifecycle does not complete mid-loop.
        buffer.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Poop as u32 as f32;
        buffer.slots[DOG_BUF_POOP_SQUAT_DURATION] = 1000.0;
        buffer.slots[DOG_BUF_STRAY_CHECK_TIMER] = 10.0;

        let mut combo = blank_combo();
        combo.is_pooping = true;
        let dt = 0.1f32;
        for _ in 0..200 {
            let out = step_utility_ai(&mut buffer, &obstacles, combo, dt);
            assert_eq!(
                out.events & DOG_EVENT_STRAY_TRIGGERED,
                0,
                "pooping dog must never emit STRAY_TRIGGERED"
            );
            assert_eq!(
                buffer.slots[DOG_BUF_DOG_STATE_ID] as u32,
                DogStateId::Poop as u32,
                "pooping dog must preserve the Poop state"
            );
            assert_eq!(
                buffer.slots[DOG_BUF_STRAY_CHECK_TIMER], 0.0,
                "stray timer must be reset while pooping"
            );
        }
    }

    #[test]
    fn leashed_dog_never_triggers_stray() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = 1.0;
        buffer.slots[DOG_BUF_OWNER_X] = 0.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 0.0;
        buffer.slots[DOG_BUF_POS_X] = 500.0;
        buffer.slots[DOG_BUF_POS_Y] = 0.0;
        buffer.slots[DOG_BUF_NOW_SEC] = 10.0;

        let mut combo = blank_combo();
        combo.is_on_leash = true;
        let dt = 0.1f32;
        for _ in 0..200 {
            let out = step_utility_ai(&mut buffer, &obstacles, combo, dt);
            assert_eq!(out.events & DOG_EVENT_STRAY_TRIGGERED, 0);
        }
        assert_ne!(
            buffer.slots[DOG_BUF_DOG_STATE_ID] as u32,
            DogStateId::Stray as u32
        );
    }

    #[test]
    fn higher_curiosity_triggers_stray_sooner() {
        let obstacles: [WorldObstacle; 0] = [];
        let dt = 0.1f32;

        let frames_for = |curiosity: f32| -> u32 {
            let mut buffer = blank_buffer();
            buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = curiosity;
            buffer.slots[DOG_BUF_OWNER_X] = 0.0;
            buffer.slots[DOG_BUF_OWNER_Y] = 0.0;
            buffer.slots[DOG_BUF_POS_X] = 200.0;
            buffer.slots[DOG_BUF_POS_Y] = 0.0;
            buffer.slots[DOG_BUF_NOW_SEC] = 10.0;
            for frame in 0..400 {
                let out = step_utility_ai(&mut buffer, &obstacles, blank_combo(), dt);
                if out.events & DOG_EVENT_STRAY_TRIGGERED != 0 {
                    return frame;
                }
            }
            u32::MAX
        };

        let low = frames_for(0.5);
        let high = frames_for(0.75);
        assert!(low != u32::MAX, "curiosity 0.5 must eventually trigger");
        assert!(high != u32::MAX, "curiosity 0.75 must eventually trigger");
        assert!(
            high < low,
            "higher curiosity must trigger sooner (high={}, low={})",
            high,
            low
        );
    }

    #[test]
    fn stray_trigger_does_not_repeat_after_entry() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = 1.0;
        buffer.slots[DOG_BUF_OWNER_X] = 0.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 0.0;
        buffer.slots[DOG_BUF_POS_X] = 200.0;
        buffer.slots[DOG_BUF_POS_Y] = 0.0;
        buffer.slots[DOG_BUF_NOW_SEC] = 10.0;

        let dt = 0.1f32;
        let mut trigger_count = 0u32;
        for _ in 0..200 {
            let out = step_utility_ai(&mut buffer, &obstacles, blank_combo(), dt);
            if out.events & DOG_EVENT_STRAY_TRIGGERED != 0 {
                trigger_count += 1;
            }
        }
        assert_eq!(trigger_count, 1, "stray trigger must fire exactly once");
        assert_eq!(
            buffer.slots[DOG_BUF_DOG_STATE_ID] as u32,
            DogStateId::Stray as u32
        );
    }

    #[test]
    fn stray_dog_without_recall_does_not_auto_recall() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = 1.0;
        buffer.slots[DOG_BUF_OWNER_X] = 0.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 0.0;
        // Dog far from the owner (> 120px) and already stray.
        buffer.slots[DOG_BUF_POS_X] = 200.0;
        buffer.slots[DOG_BUF_POS_Y] = 0.0;
        buffer.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Stray as u32 as f32;
        buffer.slots[DOG_BUF_STRAY_CHECK_TIMER] = 5.0;
        buffer.slots[DOG_BUF_NOW_SEC] = 10.0;
        // No whistle, no latch, no recall input.
        buffer.slots[DOG_BUF_RECALL_HEEL_TIMER] = 0.0;
        buffer.slots[DOG_BUF_CMD_WHISTLE_RECALL] = 0.0;

        let dt = 0.1f32;
        for _ in 0..200 {
            let out = step_utility_ai(&mut buffer, &obstacles, blank_combo(), dt);
            assert_eq!(
                out.events & DOG_EVENT_STRAY_RESOLVED,
                0,
                "stray dog must not auto-resolve without recall"
            );
            assert_eq!(
                buffer.slots[DOG_BUF_DOG_STATE_ID] as u32,
                DogStateId::Stray as u32,
                "stray dog must remain stray without recall"
            );
            assert_eq!(
                buffer.slots[DOG_BUF_RECALL_HEEL_TIMER], 0.0,
                "recall latch must not start automatically while stray"
            );
        }
    }

    #[test]
    fn leashing_a_stray_dog_resolves_stray() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = 1.0;
        buffer.slots[DOG_BUF_OWNER_X] = 0.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 0.0;
        // Dog far from the owner and already stray.
        buffer.slots[DOG_BUF_POS_X] = 200.0;
        buffer.slots[DOG_BUF_POS_Y] = 0.0;
        buffer.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Stray as u32 as f32;
        buffer.slots[DOG_BUF_STRAY_CHECK_TIMER] = 5.0;
        buffer.slots[DOG_BUF_NOW_SEC] = 10.0;

        let mut combo = blank_combo();
        combo.is_on_leash = true;
        let out = step_utility_ai(&mut buffer, &obstacles, combo, 0.016);

        assert_ne!(
            out.events & DOG_EVENT_STRAY_RESOLVED,
            0,
            "leashing a stray dog must emit STRAY_RESOLVED"
        );
        assert_ne!(
            buffer.slots[DOG_BUF_DOG_STATE_ID] as u32,
            DogStateId::Stray as u32,
            "leashing a stray dog must clear the Stray state"
        );
        assert_eq!(buffer.slots[DOG_BUF_STRAY_CHECK_TIMER], 0.0);
    }

    #[test]
    fn stray_without_recall_holds_position() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = 1.0;
        buffer.slots[DOG_BUF_TRAIT_ENERGY] = 1.0;
        buffer.slots[DOG_BUF_OWNER_X] = 0.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 0.0;
        // Dog far beyond the resolve distance.
        buffer.slots[DOG_BUF_POS_X] = 300.0;
        buffer.slots[DOG_BUF_POS_Y] = 0.0;
        buffer.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Stray as u32 as f32;
        buffer.slots[DOG_BUF_STRAY_CHECK_TIMER] = 10.0;
        buffer.slots[DOG_BUF_NOW_SEC] = 10.0;

        let out = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);

        assert_eq!(out.desired_speed, 0.0);
        assert_eq!(out.steer_x, 0.0);
        assert_eq!(out.steer_y, 0.0);
        assert_eq!(
            buffer.slots[DOG_BUF_DOG_STATE_ID] as u32,
            DogStateId::Stray as u32
        );
        assert_eq!(out.events & DOG_EVENT_STRAY_RESOLVED, 0);
    }

    #[test]
    fn stray_resolves_on_proximity_without_recall() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_OWNER_X] = 0.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 0.0;
        // Dog within the strict `< STRAY_RESOLVE_DISTANCE_PX` circle.
        buffer.slots[DOG_BUF_POS_X] = 50.0;
        buffer.slots[DOG_BUF_POS_Y] = 0.0;
        buffer.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Stray as u32 as f32;
        buffer.slots[DOG_BUF_STRAY_CHECK_TIMER] = 5.0;
        buffer.slots[DOG_BUF_NOW_SEC] = 10.0;

        let out = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);

        assert_ne!(out.events & DOG_EVENT_STRAY_RESOLVED, 0);
        assert_eq!(
            buffer.slots[DOG_BUF_DOG_STATE_ID] as u32,
            DogStateId::Heel as u32
        );
        assert_eq!(buffer.slots[DOG_BUF_STRAY_CHECK_TIMER], 0.0);

        // Resolution must not repeat on the following tick.
        let out = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);
        assert_eq!(out.events & DOG_EVENT_STRAY_RESOLVED, 0);
    }

    #[test]
    fn stray_events_and_state_are_exported_and_non_zero() {
        assert_ne!(DOG_EVENT_STRAY_TRIGGERED, 0);
        assert_ne!(DOG_EVENT_STRAY_RESOLVED, 0);
        assert_ne!(DOG_EVENT_STRAY_TRIGGERED, DOG_EVENT_STRAY_RESOLVED);
        assert_eq!(DogStateId::Stray as u32, 8);
    }

    #[test]
    fn insufficient_pressure_does_not_trigger_stray() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        // Curiosity 0.5 with only 5.0s unattended time yields pressure
        // 0.5 * (0.5 + 0.5 * 0.5) = 0.375 < STRAY_PRESSURE_THRESHOLD.
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = STRAY_CURIOSITY_MIN;
        buffer.slots[DOG_BUF_OWNER_X] = 0.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 0.0;
        buffer.slots[DOG_BUF_POS_X] = 200.0;
        buffer.slots[DOG_BUF_POS_Y] = 0.0;
        buffer.slots[DOG_BUF_NOW_SEC] = 10.0;

        let dt = 0.1f32;
        // 5.0s of unattended time (50 frames) is below the 10.0s window.
        for _ in 0..50 {
            let out = step_utility_ai(&mut buffer, &obstacles, blank_combo(), dt);
            assert_eq!(
                out.events & DOG_EVENT_STRAY_TRIGGERED,
                0,
                "insufficient pressure must not trigger stray"
            );
        }
        assert_ne!(
            buffer.slots[DOG_BUF_DOG_STATE_ID] as u32,
            DogStateId::Stray as u32
        );
    }

    #[test]
    fn one_shot_whistle_recall_latch_resolves_stray() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = 1.0;
        buffer.slots[DOG_BUF_OWNER_X] = 0.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 0.0;
        buffer.slots[DOG_BUF_POS_X] = 200.0;
        buffer.slots[DOG_BUF_POS_Y] = 0.0;
        buffer.slots[DOG_BUF_NOW_SEC] = 10.0;

        let dt = 0.1f32;

        // Drive the dog into Stray.
        let mut triggered = false;
        for _ in 0..200 {
            let out = step_utility_ai(&mut buffer, &obstacles, blank_combo(), dt);
            if out.events & DOG_EVENT_STRAY_TRIGGERED != 0 {
                triggered = true;
                break;
            }
        }
        assert!(triggered, "dog must run off first");
        assert_eq!(
            buffer.slots[DOG_BUF_DOG_STATE_ID] as u32,
            DogStateId::Stray as u32
        );

        // Pulse the whistle for exactly one frame, then clear it. The recall
        // latch must persist via DOG_BUF_RECALL_HEEL_TIMER even though
        // `is_recalled` stays false.
        buffer.slots[DOG_BUF_CMD_WHISTLE_RECALL] = 1.0;
        let _ = step_utility_ai(&mut buffer, &obstacles, blank_combo(), dt);
        buffer.slots[DOG_BUF_CMD_WHISTLE_RECALL] = 0.0;
        assert!(
            buffer.slots[DOG_BUF_RECALL_HEEL_TIMER] > 0.0,
            "recall latch must be active after a one-frame whistle"
        );

        // Walk the dog back via recall steering until it resolves.
        let mut resolved_count = 0u32;
        let mut resolved = false;
        for _ in 0..4000 {
            let out = step_utility_ai(&mut buffer, &obstacles, blank_combo(), dt);
            if out.events & DOG_EVENT_STRAY_RESOLVED != 0 {
                resolved_count += 1;
                resolved = true;
            }
            let vx = out.steer_x * out.desired_speed;
            let vy = out.steer_y * out.desired_speed;
            buffer.slots[DOG_BUF_POS_X] += vx * dt;
            buffer.slots[DOG_BUF_POS_Y] += vy * dt;
            buffer.slots[DOG_BUF_VEL_X] = vx;
            buffer.slots[DOG_BUF_VEL_Y] = vy;
            if resolved {
                break;
            }
        }

        assert!(resolved, "one-shot whistle latch must resolve the stray");
        assert_eq!(resolved_count, 1, "stray resolve must fire exactly once");
        let px = buffer.slots[DOG_BUF_POS_X];
        let py = buffer.slots[DOG_BUF_POS_Y];
        assert!(
            magnitude(px, py) < STRAY_RESOLVE_DISTANCE_PX,
            "dog must be within resolve distance, got {}",
            magnitude(px, py)
        );
        assert_ne!(
            buffer.slots[DOG_BUF_DOG_STATE_ID] as u32,
            DogStateId::Stray as u32
        );

        // Must not immediately re-trigger stray after resolution.
        for _ in 0..50 {
            let out = step_utility_ai(&mut buffer, &obstacles, blank_combo(), dt);
            assert_eq!(out.events & DOG_EVENT_STRAY_TRIGGERED, 0);
        }
    }

    #[test]
    fn combo_is_recalled_alone_steers_dog_toward_owner() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_OWNER_X] = 0.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 0.0;
        // Dog off to the +x side, away from the owner.
        buffer.slots[DOG_BUF_POS_X] = 200.0;
        buffer.slots[DOG_BUF_POS_Y] = 0.0;
        buffer.slots[DOG_BUF_NOW_SEC] = 10.0;

        // Only `combo.is_recalled` is set: no whistle command slot, no latch.
        let mut combo = blank_combo();
        combo.is_recalled = true;

        let output = step_utility_ai(&mut buffer, &obstacles, combo, 0.016);

        assert_eq!(output.active_utility_id, UTIL_RECALL);
        // Steering must point back toward the owner (-x direction).
        assert!(
            output.steer_x < 0.0,
            "recall steering must point toward owner (-x), got {}",
            output.steer_x
        );
        assert!(output.steer_y.abs() < 1e-3);
        assert!(output.desired_speed > 0.0);
    }

    #[test]
    fn one_shot_whistle_keeps_recall_active_after_resolve() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = 1.0;
        buffer.slots[DOG_BUF_OWNER_X] = 0.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 0.0;
        buffer.slots[DOG_BUF_POS_X] = 200.0;
        buffer.slots[DOG_BUF_POS_Y] = 0.0;
        buffer.slots[DOG_BUF_NOW_SEC] = 10.0;

        let dt = 0.1f32;

        // Drive the dog into Stray.
        let mut triggered = false;
        for _ in 0..200 {
            let out = step_utility_ai(&mut buffer, &obstacles, blank_combo(), dt);
            if out.events & DOG_EVENT_STRAY_TRIGGERED != 0 {
                triggered = true;
                break;
            }
        }
        assert!(triggered, "dog must run off first");
        assert_eq!(
            buffer.slots[DOG_BUF_DOG_STATE_ID] as u32,
            DogStateId::Stray as u32
        );

        // Pulse the whistle for exactly one frame, then clear it. The recall
        // latch must persist via DOG_BUF_RECALL_HEEL_TIMER even though
        // `combo.is_recalled` stays false.
        buffer.slots[DOG_BUF_CMD_WHISTLE_RECALL] = 1.0;
        let _ = step_utility_ai(&mut buffer, &obstacles, blank_combo(), dt);
        buffer.slots[DOG_BUF_CMD_WHISTLE_RECALL] = 0.0;
        assert!(
            buffer.slots[DOG_BUF_RECALL_HEEL_TIMER] > 0.0,
            "recall latch must be active after a one-frame whistle"
        );

        // Place the dog within the resolve distance and step: the stray must
        // resolve exactly once and the recall latch must remain active.
        buffer.slots[DOG_BUF_POS_X] = 50.0;
        buffer.slots[DOG_BUF_POS_Y] = 0.0;
        let out = step_utility_ai(&mut buffer, &obstacles, blank_combo(), dt);
        assert_ne!(
            out.events & DOG_EVENT_STRAY_RESOLVED,
            0,
            "stray must resolve within the resolve distance"
        );
        assert_ne!(
            buffer.slots[DOG_BUF_DOG_STATE_ID] as u32,
            DogStateId::Stray as u32
        );
        assert!(
            buffer.slots[DOG_BUF_RECALL_HEEL_TIMER] > 0.0,
            "recall latch must remain active after stray resolution"
        );

        // Move the dog beyond the 120px trigger distance with a saturated
        // stray timer while recall is still active: the stray must NOT
        // re-trigger.
        buffer.slots[DOG_BUF_POS_X] = 150.0;
        buffer.slots[DOG_BUF_POS_Y] = 0.0;
        buffer.slots[DOG_BUF_STRAY_CHECK_TIMER] = 10.0;
        let out = step_utility_ai(&mut buffer, &obstacles, blank_combo(), dt);
        assert_eq!(
            out.events & DOG_EVENT_STRAY_TRIGGERED,
            0,
            "recall must suppress stray re-trigger beyond 120px"
        );
        assert_ne!(
            buffer.slots[DOG_BUF_DOG_STATE_ID] as u32,
            DogStateId::Stray as u32,
            "dog must not re-enter Stray while recall is active"
        );
    }

    #[test]
    fn recall_after_resolve_prevents_immediate_stray_reentry() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = 1.0;
        buffer.slots[DOG_BUF_OWNER_X] = 0.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 0.0;
        // Dog within the resolve distance but still beyond the attended radius.
        buffer.slots[DOG_BUF_POS_X] = 60.0;
        buffer.slots[DOG_BUF_POS_Y] = 0.0;
        buffer.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Stray as u32 as f32;
        buffer.slots[DOG_BUF_STRAY_CHECK_TIMER] = 5.0;
        buffer.slots[DOG_BUF_NOW_SEC] = 10.0;

        // Recall active: the stray resolves and the timer clears.
        let mut combo = blank_combo();
        combo.is_recalled = true;
        let out = step_utility_ai(&mut buffer, &obstacles, combo, 0.016);
        assert_ne!(out.events & DOG_EVENT_STRAY_RESOLVED, 0);
        assert_eq!(buffer.slots[DOG_BUF_STRAY_CHECK_TIMER], 0.0);
        assert_ne!(
            buffer.slots[DOG_BUF_DOG_STATE_ID] as u32,
            DogStateId::Stray as u32
        );

        // Keep recall active while the dog is still beyond the attended radius:
        // it must not re-enter Stray or re-emit the trigger.
        for _ in 0..200 {
            let out = step_utility_ai(&mut buffer, &obstacles, combo, 0.1);
            assert_eq!(out.events & DOG_EVENT_STRAY_TRIGGERED, 0);
            assert_ne!(
                buffer.slots[DOG_BUF_DOG_STATE_ID] as u32,
                DogStateId::Stray as u32
            );
        }

        // Place the dog beyond the 120px trigger distance with a fully
        // saturated stray timer while recall is still active. Recall must
        // suppress the stray trigger entirely.
        buffer.slots[DOG_BUF_POS_X] = 150.0;
        buffer.slots[DOG_BUF_POS_Y] = 0.0;
        buffer.slots[DOG_BUF_STRAY_CHECK_TIMER] = 10.0;
        let out = step_utility_ai(&mut buffer, &obstacles, combo, 0.1);
        assert_eq!(
            out.events & DOG_EVENT_STRAY_TRIGGERED,
            0,
            "recall must suppress stray trigger beyond 120px"
        );
        assert_ne!(
            buffer.slots[DOG_BUF_DOG_STATE_ID],
            DogStateId::Stray as u32 as f32,
            "dog must not enter Stray while recall is active"
        );
    }

    // -----------------------------------------------------------------
    // On-leash left-flank heel positioning + owner speed matching
    // -----------------------------------------------------------------

    fn leash_heel_combo() -> DiscreteCombo {
        let mut combo = blank_combo();
        combo.is_on_leash = true;
        combo
    }

    fn run_cardinal_heel_convergence(heading: f32) {
        let obstacles: [WorldObstacle; 0] = [];
        let combo = leash_heel_combo();
        let owner_speed = 100.0_f32;
        let dt = 0.016_f32;
        let half_width = 10.5_f32;
        let preferred_side = -1.0_f32;
        let owner_vx = heading.cos() * owner_speed;
        let owner_vy = heading.sin() * owner_speed;

        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = 0.5;
        buffer.slots[DOG_BUF_TRAIT_ENERGY] = 0.5;
        buffer.slots[DOG_BUF_TRAIT_STUBBORNNESS] = 0.5;
        buffer.slots[DOG_BUF_TRAIT_LOYALTY] = 0.5;
        buffer.slots[DOG_BUF_IS_ON_LEASH] = 1.0;
        buffer.slots[DOG_BUF_OWNER_HEADING] = heading;
        buffer.slots[DOG_BUF_OWNER_HALF_WIDTH] = half_width;
        buffer.slots[DOG_BUF_PREFERRED_SIDE_SIGN] = preferred_side;
        buffer.slots[DOG_BUF_OWNER_VX] = owner_vx;
        buffer.slots[DOG_BUF_OWNER_VY] = owner_vy;
        buffer.slots[DOG_BUF_OWNER_X] = 0.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 0.0;
        buffer.slots[DOG_BUF_POS_X] = 0.0;
        buffer.slots[DOG_BUF_POS_Y] = 0.0;

        let right_x = -heading.sin();
        let right_y = heading.cos();

        for frame in 0..3000 {
            let out = step_utility_ai(&mut buffer, &obstacles, combo, dt);
            assert_eq!(
                out.active_utility_id, UTIL_HEEL_FOLLOW,
                "heading {}: heel must stay selected",
                heading
            );
            // Integrate the dog from steering and desired speed, then advance
            // the walking owner at a constant velocity.
            let vx = out.steer_x * out.desired_speed;
            let vy = out.steer_y * out.desired_speed;
            buffer.slots[DOG_BUF_POS_X] += vx * dt;
            buffer.slots[DOG_BUF_POS_Y] += vy * dt;
            buffer.slots[DOG_BUF_VEL_X] = vx;
            buffer.slots[DOG_BUF_VEL_Y] = vy;
            buffer.slots[DOG_BUF_OWNER_X] += owner_vx * dt;
            buffer.slots[DOG_BUF_OWNER_Y] += owner_vy * dt;

            // Once settled (late in the run), the dog must remain on the
            // owner's left flank on every tick, not just the final frame.
            if frame >= 2500 {
                let rel_x = buffer.slots[DOG_BUF_POS_X] - buffer.slots[DOG_BUF_OWNER_X];
                let rel_y = buffer.slots[DOG_BUF_POS_Y] - buffer.slots[DOG_BUF_OWNER_Y];
                let lateral = rel_x * right_x + rel_y * right_y;
                assert!(
                    lateral < 0.0,
                    "heading {}: settled dog must stay on the left flank (lateral {} at frame {})",
                    heading,
                    lateral,
                    frame
                );
            }
        }

        let ox = buffer.slots[DOG_BUF_OWNER_X];
        let oy = buffer.slots[DOG_BUF_OWNER_Y];
        let px = buffer.slots[DOG_BUF_POS_X];
        let py = buffer.slots[DOG_BUF_POS_Y];

        let slot = crate::dog_leash_needs::compute_leash_slot(
            ox, oy, owner_vx, owner_vy, heading, half_width, preferred_side,
        );

        let slot_error = magnitude(px - slot.target_x, py - slot.target_y);
        assert!(
            slot_error < 24.0,
            "heading {}: dog must converge to the left-flank slot (error {})",
            heading,
            slot_error
        );

        let rel_x = px - ox;
        let rel_y = py - oy;
        let forward = rel_x * heading.cos() + rel_y * heading.sin();
        assert!(
            forward > 0.0,
            "heading {}: dog must sit ahead of the owner (forward {})",
            heading,
            forward
        );

        // The "right" unit vector is (-sin, cos); the owner's anatomical left
        // flank lies at a negative offset along it.
        let lateral = rel_x * right_x + rel_y * right_y;
        assert!(
            lateral < 0.0,
            "heading {}: dog must sit on the owner's left flank (lateral {})",
            heading,
            lateral
        );

        // Settled 2D velocity must approximately match the owner velocity.
        let out = step_utility_ai(&mut buffer, &obstacles, combo, dt);
        let settled_vx = out.steer_x * out.desired_speed;
        let settled_vy = out.steer_y * out.desired_speed;
        assert!(
            (settled_vx - owner_vx).abs() < 5.0,
            "heading {}: settled vx ({}) must match owner vx ({})",
            heading,
            settled_vx,
            owner_vx
        );
        assert!(
            (settled_vy - owner_vy).abs() < 5.0,
            "heading {}: settled vy ({}) must match owner vy ({})",
            heading,
            settled_vy,
            owner_vy
        );
    }

    #[test]
    fn on_leash_heel_converges_to_left_flank_heading_zero() {
        run_cardinal_heel_convergence(0.0);
    }

    #[test]
    fn on_leash_heel_converges_to_left_flank_heading_down() {
        run_cardinal_heel_convergence(core::f32::consts::FRAC_PI_2);
    }

    #[test]
    fn on_leash_heel_converges_to_left_flank_heading_pi() {
        run_cardinal_heel_convergence(core::f32::consts::PI);
    }

    #[test]
    fn on_leash_heel_converges_to_left_flank_heading_up() {
        run_cardinal_heel_convergence(-core::f32::consts::FRAC_PI_2);
    }

    #[test]
    fn on_leash_heel_catch_up_speed_exceeds_owner_when_behind_slot() {
        let obstacles: [WorldObstacle; 0] = [];
        let combo = leash_heel_combo();
        let heading = 0.0_f32;
        let owner_speed = 100.0_f32;
        let half_width = 10.5_f32;

        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = 0.5;
        buffer.slots[DOG_BUF_TRAIT_ENERGY] = 0.5;
        buffer.slots[DOG_BUF_TRAIT_STUBBORNNESS] = 0.5;
        buffer.slots[DOG_BUF_TRAIT_LOYALTY] = 0.5;
        buffer.slots[DOG_BUF_IS_ON_LEASH] = 1.0;
        buffer.slots[DOG_BUF_OWNER_HEADING] = heading;
        buffer.slots[DOG_BUF_OWNER_HALF_WIDTH] = half_width;
        buffer.slots[DOG_BUF_PREFERRED_SIDE_SIGN] = -1.0;
        buffer.slots[DOG_BUF_OWNER_X] = 0.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 0.0;
        buffer.slots[DOG_BUF_OWNER_VX] = owner_speed;
        buffer.slots[DOG_BUF_OWNER_VY] = 0.0;

        // Place the dog well behind the left-flank slot so the slot error
        // exceeds `HEEL_SLOT_SLOP_PX`.
        let slot = crate::dog_leash_needs::compute_leash_slot(
            0.0, 0.0, owner_speed, 0.0, heading, half_width, -1.0,
        );
        buffer.slots[DOG_BUF_POS_X] = slot.target_x - 40.0;
        buffer.slots[DOG_BUF_POS_Y] = slot.target_y;
        let err_dist = magnitude(
            slot.target_x - buffer.slots[DOG_BUF_POS_X],
            slot.target_y - buffer.slots[DOG_BUF_POS_Y],
        );
        assert!(
            err_dist > HEEL_SLOT_SLOP_PX,
            "test setup must place the dog beyond the slot slop (err {})",
            err_dist
        );

        let out = step_utility_ai(&mut buffer, &obstacles, combo, 0.016);
        assert_eq!(out.active_utility_id, UTIL_HEEL_FOLLOW);
        assert!(
            out.desired_speed > owner_speed,
            "catch-up speed ({}) must exceed owner speed ({})",
            out.desired_speed,
            owner_speed
        );
        assert!(
            out.desired_speed <= owner_speed + HEEL_CATCH_UP_MAX + 1e-3,
            "catch-up speed ({}) must not exceed owner speed + HEEL_CATCH_UP_MAX ({})",
            out.desired_speed,
            owner_speed + HEEL_CATCH_UP_MAX
        );
    }

    #[test]
    fn on_leash_heel_matches_owner_speed_when_settled_on_slot() {
        let obstacles: [WorldObstacle; 0] = [];
        let combo = leash_heel_combo();
        let heading = 0.0_f32;
        let owner_speed = 100.0_f32;
        let half_width = 10.5_f32;

        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_TRAIT_CURIOSITY] = 0.5;
        buffer.slots[DOG_BUF_TRAIT_ENERGY] = 0.5;
        buffer.slots[DOG_BUF_TRAIT_STUBBORNNESS] = 0.5;
        buffer.slots[DOG_BUF_TRAIT_LOYALTY] = 0.5;
        buffer.slots[DOG_BUF_IS_ON_LEASH] = 1.0;
        buffer.slots[DOG_BUF_OWNER_HEADING] = heading;
        buffer.slots[DOG_BUF_OWNER_HALF_WIDTH] = half_width;
        buffer.slots[DOG_BUF_PREFERRED_SIDE_SIGN] = -1.0;
        buffer.slots[DOG_BUF_OWNER_X] = 0.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 0.0;
        buffer.slots[DOG_BUF_OWNER_VX] = owner_speed;
        buffer.slots[DOG_BUF_OWNER_VY] = 0.0;

        // Place the dog exactly on the left-flank slot and step once.
        let slot = crate::dog_leash_needs::compute_leash_slot(
            0.0, 0.0, owner_speed, 0.0, heading, half_width, -1.0,
        );
        buffer.slots[DOG_BUF_POS_X] = slot.target_x;
        buffer.slots[DOG_BUF_POS_Y] = slot.target_y;

        let out = step_utility_ai(&mut buffer, &obstacles, combo, 0.016);
        assert_eq!(out.active_utility_id, UTIL_HEEL_FOLLOW);
        assert!(
            (out.desired_speed - owner_speed).abs() < 1.0,
            "settled heel speed must match owner speed ({}), got {}",
            owner_speed,
            out.desired_speed
        );
    }
}

// ---------------------------------------------------------------------------
// Camera bounds regression tests (brief-02)
//
// `screen_perimeter_force` and `apply_camera_bounds_clamp` are not part of the
// public API, so their focused regression coverage lives here as unit tests.
// ---------------------------------------------------------------------------

#[cfg(test)]
mod camera_bounds_unit_tests {
    use super::*;

    fn blank_buffer() -> DogSimBuffer {
        DogSimBuffer {
            slots: [0.0; DOG_SIM_BUFFER_LEN],
        }
    }

    fn base_traits() -> PersonalityTraits {
        PersonalityTraits {
            curiosity: 0.5,
            energy: 0.5,
            stubbornness: 0.5,
            loyalty: 0.5,
        }
    }

    fn blank_combo() -> DiscreteCombo {
        DiscreteCombo {
            is_on_leash: false,
            is_pooping: false,
            has_need: false,
            has_ball: false,
            is_recalled: false,
        }
    }

    #[test]
    fn camera_bounds_screen_perimeter_force_points_inward() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_CAM_ACTIVE] = 1.0;
        buffer.slots[DOG_BUF_CAM_LEFT] = 0.0;
        buffer.slots[DOG_BUF_CAM_TOP] = 0.0;
        buffer.slots[DOG_BUF_CAM_RIGHT] = 1000.0;
        buffer.slots[DOG_BUF_CAM_BOTTOM] = 1000.0;

        let input = UtilityInput {
            buffer: &buffer,
            combo: blank_combo(),
            traits: base_traits(),
            obstacles: &obstacles,
        };

        // Near the left edge: inward (+x).
        let (lx, ly) = screen_perimeter_force(&input, 10.0, 500.0);
        assert!(lx > 0.0, "left edge must push inward (+x), got {}", lx);
        assert!(lx.is_finite() && ly.is_finite());

        // Near the right edge: inward (-x).
        let (rx, ry) = screen_perimeter_force(&input, 990.0, 500.0);
        assert!(rx < 0.0, "right edge must push inward (-x), got {}", rx);
        assert!(rx.is_finite() && ry.is_finite());

        // Near the top edge: inward (+y).
        let (tx, ty) = screen_perimeter_force(&input, 500.0, 10.0);
        assert!(ty > 0.0, "top edge must push inward (+y), got {}", ty);
        assert!(tx.is_finite() && ty.is_finite());

        // Near the bottom edge: inward (-y).
        let (bx, by) = screen_perimeter_force(&input, 500.0, 990.0);
        assert!(by < 0.0, "bottom edge must push inward (-y), got {}", by);
        assert!(bx.is_finite() && by.is_finite());

        // Center: zero force.
        let (cx, cy) = screen_perimeter_force(&input, 500.0, 500.0);
        assert!(magnitude(cx, cy) < 1e-6);
    }

    #[test]
    fn clamp_waypoint_to_camera_clamps_into_padded_rect() {
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_CAM_ACTIVE] = 1.0;
        buffer.slots[DOG_BUF_CAM_LEFT] = 0.0;
        buffer.slots[DOG_BUF_CAM_TOP] = 0.0;
        buffer.slots[DOG_BUF_CAM_RIGHT] = 1000.0;
        buffer.slots[DOG_BUF_CAM_BOTTOM] = 1000.0;

        let pad = CAMERA_BOUNDS_PAD_PX.max(24.0);

        // Waypoint far outside the padded rect is clamped inside it.
        let (cx, cy) = clamp_waypoint_to_camera(&buffer, 5000.0, -5000.0);
        assert!(cx <= 1000.0 - pad + 1e-4, "x not clamped: {}", cx);
        assert!(cx >= pad - 1e-4, "x not clamped: {}", cx);
        assert!(cy >= pad - 1e-4, "y not clamped: {}", cy);
        assert!(cy <= 1000.0 - pad + 1e-4, "y not clamped: {}", cy);

        // Waypoint already inside the padded rect is unchanged.
        let (ix, iy) = clamp_waypoint_to_camera(&buffer, 500.0, 500.0);
        assert!((ix - 500.0).abs() < 1e-4);
        assert!((iy - 500.0).abs() < 1e-4);

        // Inactive camera: waypoint passes through untouched.
        buffer.slots[DOG_BUF_CAM_ACTIVE] = 0.0;
        let (ux, uy) = clamp_waypoint_to_camera(&buffer, 5000.0, -5000.0);
        assert_eq!((ux, uy), (5000.0, -5000.0));
    }

    #[test]
    fn clamp_waypoint_to_camera_skips_when_bound_non_finite() {
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_CAM_ACTIVE] = 1.0;
        buffer.slots[DOG_BUF_CAM_LEFT] = 0.0;
        buffer.slots[DOG_BUF_CAM_TOP] = 0.0;
        buffer.slots[DOG_BUF_CAM_RIGHT] = 1000.0;
        buffer.slots[DOG_BUF_CAM_BOTTOM] = f32::NAN;

        let (cx, cy) = clamp_waypoint_to_camera(&buffer, 5000.0, -5000.0);
        assert_eq!((cx, cy), (5000.0, -5000.0));
    }

    #[test]
    fn clamp_waypoint_to_camera_degenerate_bounds_use_center() {
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_CAM_ACTIVE] = 1.0;
        // Inverted bounds: left > right and top > bottom.
        buffer.slots[DOG_BUF_CAM_LEFT] = 1000.0;
        buffer.slots[DOG_BUF_CAM_RIGHT] = 0.0;
        buffer.slots[DOG_BUF_CAM_TOP] = 1000.0;
        buffer.slots[DOG_BUF_CAM_BOTTOM] = 0.0;

        let (cx, cy) = clamp_waypoint_to_camera(&buffer, 123.0, 456.0);
        assert!((cx - 500.0).abs() < 1e-4, "x must be camera center, got {}", cx);
        assert!((cy - 500.0).abs() < 1e-4, "y must be camera center, got {}", cy);

        // Degenerate (too small for padding) but non-inverted bounds also
        // collapse to the center on the affected axis.
        buffer.slots[DOG_BUF_CAM_LEFT] = 0.0;
        buffer.slots[DOG_BUF_CAM_RIGHT] = 10.0;
        buffer.slots[DOG_BUF_CAM_TOP] = 0.0;
        buffer.slots[DOG_BUF_CAM_BOTTOM] = 10.0;
        let (dx, dy) = clamp_waypoint_to_camera(&buffer, 3.0, 7.0);
        assert!((dx - 5.0).abs() < 1e-4, "x must be camera center, got {}", dx);
        assert!((dy - 5.0).abs() < 1e-4, "y must be camera center, got {}", dy);
    }

    #[test]
    fn advance_roam_waypoints_clamps_into_padded_rect() {
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_CAM_ACTIVE] = 1.0;
        buffer.slots[DOG_BUF_CAM_LEFT] = 0.0;
        buffer.slots[DOG_BUF_CAM_TOP] = 0.0;
        buffer.slots[DOG_BUF_CAM_RIGHT] = 1000.0;
        buffer.slots[DOG_BUF_CAM_BOTTOM] = 1000.0;
        buffer.slots[DOG_BUF_NOW_SEC] = 10.0;
        buffer.slots[DOG_BUF_RNG_SEED] = 12345.0;
        // Owner near the far corner so generated waypoints would exceed bounds.
        buffer.slots[DOG_BUF_OWNER_X] = 990.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 990.0;
        buffer.slots[DOG_BUF_POS_X] = 990.0;
        buffer.slots[DOG_BUF_POS_Y] = 990.0;

        let _ = advance_roam_waypoints(
            &mut buffer,
            UTIL_ROAM_EXPLORE,
            blank_combo(),
            0.016,
        );

        let pad = CAMERA_BOUNDS_PAD_PX.max(24.0);
        let wx = buffer.slots[DOG_BUF_ROAM_WAYPOINT_X];
        let wy = buffer.slots[DOG_BUF_ROAM_WAYPOINT_Y];
        assert!(wx != 0.0 || wy != 0.0, "waypoint must be populated");
        assert!(wx >= pad - 1e-4 && wx <= 1000.0 - pad + 1e-4, "wx out of bounds: {}", wx);
        assert!(wy >= pad - 1e-4 && wy <= 1000.0 - pad + 1e-4, "wy out of bounds: {}", wy);
    }

    #[test]
    fn advance_roam_waypoints_clamps_existing_out_of_bounds_waypoint() {
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_CAM_ACTIVE] = 1.0;
        buffer.slots[DOG_BUF_CAM_LEFT] = 0.0;
        buffer.slots[DOG_BUF_CAM_TOP] = 0.0;
        buffer.slots[DOG_BUF_CAM_RIGHT] = 1000.0;
        buffer.slots[DOG_BUF_CAM_BOTTOM] = 1000.0;
        buffer.slots[DOG_BUF_NOW_SEC] = 10.0;
        buffer.slots[DOG_BUF_RNG_SEED] = 12345.0;
        buffer.slots[DOG_BUF_OWNER_X] = 500.0;
        buffer.slots[DOG_BUF_OWNER_Y] = 500.0;
        buffer.slots[DOG_BUF_POS_X] = 500.0;
        buffer.slots[DOG_BUF_POS_Y] = 500.0;
        // Pre-existing waypoint far outside the camera rect, with a live
        // wander timer so no fresh waypoint is generated this tick.
        buffer.slots[DOG_BUF_ROAM_WAYPOINT_X] = 5000.0;
        buffer.slots[DOG_BUF_ROAM_WAYPOINT_Y] = -5000.0;
        buffer.slots[DOG_BUF_WANDER_TIMER] = 5.0;

        let _ = advance_roam_waypoints(
            &mut buffer,
            UTIL_ROAM_EXPLORE,
            blank_combo(),
            0.016,
        );

        let pad = CAMERA_BOUNDS_PAD_PX.max(24.0);
        let wx = buffer.slots[DOG_BUF_ROAM_WAYPOINT_X];
        let wy = buffer.slots[DOG_BUF_ROAM_WAYPOINT_Y];
        assert!(wx >= pad - 1e-4 && wx <= 1000.0 - pad + 1e-4, "wx out of bounds: {}", wx);
        assert!(wy >= pad - 1e-4 && wy <= 1000.0 - pad + 1e-4, "wy out of bounds: {}", wy);
    }

    #[test]
    fn step_sanitizes_non_finite_position_and_velocity() {
        let obstacles: [WorldObstacle; 0] = [];
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_CAM_ACTIVE] = 1.0;
        buffer.slots[DOG_BUF_CAM_LEFT] = 0.0;
        buffer.slots[DOG_BUF_CAM_TOP] = 0.0;
        buffer.slots[DOG_BUF_CAM_RIGHT] = 1000.0;
        buffer.slots[DOG_BUF_CAM_BOTTOM] = 1000.0;
        // Non-finite position/velocity inside valid camera bounds.
        buffer.slots[DOG_BUF_POS_X] = f32::NAN;
        buffer.slots[DOG_BUF_POS_Y] = f32::INFINITY;
        buffer.slots[DOG_BUF_VEL_X] = f32::NEG_INFINITY;
        buffer.slots[DOG_BUF_VEL_Y] = f32::NAN;

        let _ = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);

        assert!(buffer.slots[DOG_BUF_POS_X].is_finite());
        assert!(buffer.slots[DOG_BUF_POS_Y].is_finite());
        assert!(buffer.slots[DOG_BUF_VEL_X].is_finite());
        assert!(buffer.slots[DOG_BUF_VEL_Y].is_finite());
    }

    #[test]
    fn on_leash_and_recall_skip_camera_clamp_and_velocity_zeroing() {
        let obstacles: [WorldObstacle; 0] = [];
        let pad = CAMERA_BOUNDS_PAD_PX.max(24.0);

        // On-leash dog pinned at the right edge with outward velocity: the
        // clamp must NOT zero the velocity or move the dog.
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_CAM_ACTIVE] = 1.0;
        buffer.slots[DOG_BUF_CAM_LEFT] = 0.0;
        buffer.slots[DOG_BUF_CAM_TOP] = 0.0;
        buffer.slots[DOG_BUF_CAM_RIGHT] = 1000.0;
        buffer.slots[DOG_BUF_CAM_BOTTOM] = 1000.0;
        buffer.slots[DOG_BUF_POS_X] = 1000.0 - pad;
        buffer.slots[DOG_BUF_POS_Y] = 500.0;
        buffer.slots[DOG_BUF_VEL_X] = 500.0;
        buffer.slots[DOG_BUF_VEL_Y] = 0.0;
        buffer.slots[DOG_BUF_OWNER_X] = 1000.0 - pad;
        buffer.slots[DOG_BUF_OWNER_Y] = 500.0;

        let mut combo = blank_combo();
        combo.is_on_leash = true;
        let _ = step_utility_ai(&mut buffer, &obstacles, combo, 0.016);
        assert!(
            (buffer.slots[DOG_BUF_VEL_X] - 500.0).abs() < 1e-3,
            "on-leash outward velocity must be preserved, got {}",
            buffer.slots[DOG_BUF_VEL_X]
        );
        assert!(
            (buffer.slots[DOG_BUF_POS_X] - (1000.0 - pad)).abs() < 1e-3,
            "on-leash position must not be clamped, got {}",
            buffer.slots[DOG_BUF_POS_X]
        );

        // Recalling dog pinned at the right edge with outward velocity: the
        // clamp must NOT zero the velocity or move the dog.
        let mut buffer = blank_buffer();
        buffer.slots[DOG_BUF_CAM_ACTIVE] = 1.0;
        buffer.slots[DOG_BUF_CAM_LEFT] = 0.0;
        buffer.slots[DOG_BUF_CAM_TOP] = 0.0;
        buffer.slots[DOG_BUF_CAM_RIGHT] = 1000.0;
        buffer.slots[DOG_BUF_CAM_BOTTOM] = 1000.0;
        buffer.slots[DOG_BUF_POS_X] = 1000.0 - pad;
        buffer.slots[DOG_BUF_POS_Y] = 500.0;
        buffer.slots[DOG_BUF_VEL_X] = 500.0;
        buffer.slots[DOG_BUF_VEL_Y] = 0.0;
        buffer.slots[DOG_BUF_OWNER_X] = 1000.0 - pad;
        buffer.slots[DOG_BUF_OWNER_Y] = 500.0;
        buffer.slots[DOG_BUF_CMD_WHISTLE_RECALL] = 1.0;

        let _ = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);
        assert_eq!(
            buffer.slots[DOG_BUF_ACTIVE_UTILITY_ID] as u32,
            UTIL_RECALL
        );
        assert!(
            (buffer.slots[DOG_BUF_VEL_X] - 500.0).abs() < 1e-3,
            "recall outward velocity must be preserved, got {}",
            buffer.slots[DOG_BUF_VEL_X]
        );
        assert!(
            (buffer.slots[DOG_BUF_POS_X] - (1000.0 - pad)).abs() < 1e-3,
            "recall position must not be clamped, got {}",
            buffer.slots[DOG_BUF_POS_X]
        );
    }

    #[test]
    fn camera_bounds_clamp_zeroes_outward_preserves_inward() {
        let pad = CAMERA_BOUNDS_PAD_PX.max(24.0);

        // Outward at the right edge: velocity zeroed.
        let mut pos = (1000.0 - pad, 500.0);
        let mut vel = (500.0, 0.0);
        let modified = apply_camera_bounds_clamp(
            &mut pos,
            &mut vel,
            DogStateId::Idle,
            1.0,
            0.0,
            1000.0,
            0.0,
            1000.0,
        );
        assert!(modified);
        assert_eq!(vel.0, 0.0, "outward velocity must be zeroed");

        // Inward at the right edge: velocity preserved.
        let mut pos = (1000.0 - pad, 500.0);
        let mut vel = (-500.0, 0.0);
        let modified = apply_camera_bounds_clamp(
            &mut pos,
            &mut vel,
            DogStateId::Idle,
            1.0,
            0.0,
            1000.0,
            0.0,
            1000.0,
        );
        assert!(!modified);
        assert!(
            (vel.0 - (-500.0)).abs() < 1e-3,
            "inward velocity must be preserved, got {}",
            vel.0
        );
    }
}
