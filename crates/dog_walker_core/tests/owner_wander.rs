//! Integration tests for the owner wander autopilot (`vdw-core3-02`).
//!
//! These exercise the public `step_owner_buffer` API end-to-end through the
//! persistent [`OwnerSimBuffer`], covering gate steering, boundary deflection,
//! and all-probes-blocked recovery.

use std::f32::consts::PI;

use dog_walker_core::collision::WorldObstacle;
use dog_walker_core::owner_sim::*;
use dog_walker_core::world_contract::OwnerSimBuffer;

fn base_input<'a>(
    gates: &'a [WarpGate],
    obstacles: &'a [WorldObstacle],
) -> OwnerStepInput<'a> {
    OwnerStepInput {
        dt_s: 0.05,
        dog_pos_x: 0.0,
        dog_pos_y: 0.0,
        dog_heading_rad: 0.0,
        field_min_x: 0.0,
        field_min_y: 0.0,
        field_max_x: 3200.0,
        field_max_y: 2400.0,
        dog_is_pooping: false,
        is_on_leash: false,
        warp_gates: gates,
        obstacles,
    }
}

fn buf_at(x: f32, y: f32) -> OwnerSimBuffer {
    let mut buf = OwnerSimBuffer::default();
    buf.data[OWNER_SLOT_X] = x;
    buf.data[OWNER_SLOT_Y] = y;
    buf
}

/// Wrap-safe normalization of an angle into `[-PI, PI]`.
fn normalize_angle(a: f32) -> f32 {
    let two_pi = 2.0 * PI;
    let mut r = a % two_pi;
    if r > PI {
        r -= two_pi;
    } else if r < -PI {
        r += two_pi;
    }
    r
}

/// Wrap-safe normalized angular delta from `from` to `to`, in `[-PI, PI]`.
fn angle_delta(from: f32, to: f32) -> f32 {
    let two_pi = 2.0 * PI;
    let mut r = (to - from) % two_pi;
    if r > PI {
        r -= two_pi;
    } else if r < -PI {
        r += two_pi;
    }
    r
}

#[test]
fn owner_wander_smooth_meandering_and_gate_steering() {
    let gates = [
        WarpGate {
            id: 11,
            target_zone_id: 0,
            x: 1600.0 + 200.0,
            y: 1200.0,
            radius: 24.0,
        },
        WarpGate {
            id: 22,
            target_zone_id: 0,
            x: 1600.0,
            y: 1200.0 + 200.0,
            radius: 24.0,
        },
    ];
    let obstacles: [WorldObstacle; 0] = [];
    let input = base_input(&gates, &obstacles);

    let mut buf = buf_at(1600.0, 1200.0);
    buf.data[OWNER_SLOT_CMD_FLAGS] = OWNER_CMD_WANDER as f32;
    step_owner_buffer(&mut buf, &input);
    // Clear the one-shot wander command after step 0; the persisted gait and
    // active warp target must carry the owner onward.
    buf.data[OWNER_SLOT_CMD_FLAGS] = 0.0;

    // A gate must be selected and the owner must be in WANDER gait.
    assert!(has_active_warp_target(&buf));
    let first_target = selected_warp_gate_id(&buf);
    assert!(first_target == 11 || first_target == 22);
    assert_eq!(buf.data[OWNER_SLOT_GAIT] as u32, OWNER_GAIT_WANDER);

    // Steering must be gentle: the per-step heading change is bounded by the
    // locked wander turn rate.
    let mut prev_heading = buf.data[OWNER_SLOT_ANGLE];
    let mut arrived = false;
    let mut arrived_gate_id = 0u32;
    let mut arrived_via_warp = false;
    for _ in 0..800 {
        let events = step_owner_buffer(&mut buf, &input);
        let heading = buf.data[OWNER_SLOT_ANGLE];
        let delta = angle_delta(prev_heading, heading).abs();
        assert!(
            delta <= WANDER_MAX_TURN_RATE_RAD_S * input.dt_s + 1e-3,
            "heading change {} exceeds locked wander turn rate",
            delta
        );
        prev_heading = heading;

        // While a target is active, check whether the owner has entered the
        // gate radius. `owner_sim.rs` clears the target on the step AFTER
        // arrival, so we detect arrival by position here. When the owner
        // steps into a gate in a multi-gate slice, `step_owner_buffer`
        // emits `OWNER_EVENT_WARP_GATE_ENTERED` and teleports `(x, y)` to
        // the paired gate on the same step, so the position check alone is
        // insufficient — we must also honour the warp-entered event.
        if has_active_warp_target(&buf) {
            let gate_id = selected_warp_gate_id(&buf);
            let gate = gates.iter().find(|g| g.id as u32 == gate_id).unwrap();
            let dx = buf.data[OWNER_SLOT_X] - gate.x;
            let dy = buf.data[OWNER_SLOT_Y] - gate.y;
            let inside_radius = (dx * dx + dy * dy).sqrt() <= gate.radius + 1e-3;
            let warp_entered = (events & OWNER_EVENT_WARP_GATE_ENTERED) != 0;
            if inside_radius || warp_entered {
                arrived = true;
                arrived_gate_id = gate_id;
                arrived_via_warp = warp_entered;
                break;
            }
        }
    }
    assert!(arrived, "owner should steer into the selected gate radius");

    // After teleporting to the paired gate, the persisted warp target may
    // still reference the gate we just entered until the next step's
    // arrival check (or `filtered_gates`) clears it.
    assert!(
        buf.data[OWNER_SLOT_WARP_GATE_ID] as u32 == arrived_gate_id
            || !has_active_warp_target(&buf),
        "warp target must reference the entered gate or be cleared"
    );

    // When arrival was detected via the position check (no teleport), the
    // following step's arrival check clears the active warp target. When
    // arrival was detected via the warp-entered event, the owner has been
    // teleported to the paired gate and is no longer near the original
    // target, so the position-based arrival check will not clear it — the
    // target is instead consumed by feeding a filtered gate list below.
    if !arrived_via_warp {
        step_owner_buffer(&mut buf, &input);
        assert!(
            !has_active_warp_target(&buf),
            "arrival step must clear the active warp target"
        );
    } else {
        // Teleport arrival: the persisted target still references the gate we
        // just entered. Clear it explicitly so the filtered-gate step below
        // can select a fresh target (mirrors the JS `lastArrivedFromZoneId`
        // consumption of the arrived gate).
        buf.data[OWNER_SLOT_WARP_TARGET_VALID] = 0.0;
        buf.data[OWNER_SLOT_WARP_TARGET_ID] = 0.0;
    }

    // The following step selects a new eligible gate. Simulate the JS
    // `lastArrivedFromZoneId` exclusion by passing a filtered gate list that
    // omits the gate we just arrived at, so the next selection is
    // deterministically different.
    let filtered_gates: Vec<WarpGate> = gates
        .iter()
        .copied()
        .filter(|g| g.id as u32 != first_target)
        .collect();
    let filtered_input = base_input(&filtered_gates, &obstacles);
    step_owner_buffer(&mut buf, &filtered_input);
    assert!(has_active_warp_target(&buf));
    let next_target = selected_warp_gate_id(&buf);
    assert_ne!(next_target, first_target, "next gate must differ from the first");
    assert_eq!(buf.data[OWNER_SLOT_GAIT] as u32, OWNER_GAIT_WANDER);
}

#[test]
fn owner_wander_heading_delta_bounded_under_blocked_conditions() {
    let gates: [WarpGate; 0] = [];
    let obstacles: [WorldObstacle; 0] = [];
    let input = base_input(&gates, &obstacles);

    // Place the owner in the far corner so every 120px probe leaves the field
    // AND the boundary clamp triggers in the same frame. This exercises the
    // combined all-probes-blocked + boundary-blocked path.
    let max_x = 3200.0 - OWNER_BODY_RADIUS;
    let max_y = 2400.0 - OWNER_BODY_RADIUS;

    let mut buf = buf_at(max_x, max_y);
    buf.data[OWNER_SLOT_CMD_FLAGS] = OWNER_CMD_WANDER as f32;
    buf.data[OWNER_SLOT_WANDER_HEADING] = PI * 0.25;
    buf.data[OWNER_SLOT_WANDER_TIMER] = 10.0;
    buf.data[OWNER_SLOT_ANGLE] = PI * 0.25;
    buf.data[OWNER_SLOT_SPEED] = WANDER_SPEED;

    let max_delta = WANDER_MAX_TURN_RATE_RAD_S * input.dt_s + 1e-3;

    // Run several steps, each time pinning the heading toward the corner so
    // both blocked paths fire, and assert the per-step angle delta stays
    // within the locked wander turn rate.
    for _ in 0..20 {
        buf.data[OWNER_SLOT_WANDER_HEADING] = PI * 0.25;
        buf.data[OWNER_SLOT_ANGLE] = PI * 0.25;
        buf.data[OWNER_SLOT_WANDER_TIMER] = 10.0;
        buf.data[OWNER_SLOT_CMD_FLAGS] = OWNER_CMD_WANDER as f32;

        let before = buf.data[OWNER_SLOT_ANGLE];
        step_owner_buffer(&mut buf, &input);
        let after = buf.data[OWNER_SLOT_ANGLE];
        let delta = (after - before).abs();
        assert!(
            delta <= max_delta,
            "per-step heading delta {} exceeds locked wander turn rate {}",
            delta,
            max_delta
        );
        assert_eq!(buf.data[OWNER_SLOT_GAIT] as u32, OWNER_GAIT_WANDER);
    }
}

#[test]
fn owner_wander_boundary_deflection_keeps_wander_gait() {
    let gates: [WarpGate; 0] = [];
    let obstacles: [WorldObstacle; 0] = [];
    let mut input = base_input(&gates, &obstacles);
    input.field_max_x = 2000.0;
    input.field_max_y = 2000.0;

    // Start right at the +x boundary, heading straight out of bounds.
    let mut buf = buf_at(1999.0, 1000.0);
    buf.data[OWNER_SLOT_GAIT] = OWNER_GAIT_WANDER as f32;
    buf.data[OWNER_SLOT_WANDER_TIMER] = 100.0;
    buf.data[OWNER_SLOT_WANDER_HEADING] = 0.0;
    buf.data[OWNER_SLOT_ANGLE] = 0.0;
    buf.data[OWNER_SLOT_SPEED] = WANDER_SPEED;

    let events = step_owner_buffer(&mut buf, &input);

    assert_ne!(events & OWNER_EVENT_BOUNDARY_BLOCKED, 0);
    // WANDER gait must be preserved (no drop to STAND).
    assert_eq!(buf.data[OWNER_SLOT_GAIT] as u32, OWNER_GAIT_WANDER);
    assert_eq!(buf.data[OWNER_SLOT_DESIRED_GAIT] as u32, OWNER_GAIT_WANDER);
    // Deflection must preserve motion.
    let vx = buf.data[OWNER_SLOT_VX];
    let vy = buf.data[OWNER_SLOT_VY];
    assert!(
        (vx * vx + vy * vy).sqrt() > 0.0,
        "boundary deflection must preserve motion"
    );
    assert!(wander_deflected(&buf));
    // The owner must be deflected inward (heading no longer points straight
    // out along +x).
    let heading = buf.data[OWNER_SLOT_ANGLE];
    assert!(
        heading.cos() < 0.999,
        "owner should deflect away from the boundary, heading = {}",
        heading
    );
}

#[test]
fn owner_wander_empty_gates_clears_active_target_and_meanders() {
    let gates = [WarpGate {
        id: 5,
        target_zone_id: 0,
        x: 1600.0 + 200.0,
        y: 1200.0,
        radius: 24.0,
    }];
    let obstacles: [WorldObstacle; 0] = [];
    let input = base_input(&gates, &obstacles);

    let mut buf = buf_at(1600.0, 1200.0);
    buf.data[OWNER_SLOT_CMD_FLAGS] = OWNER_CMD_WANDER as f32;
    step_owner_buffer(&mut buf, &input);
    assert!(has_active_warp_target(&buf));
    assert_eq!(selected_warp_gate_id(&buf), 5);

    // Now feed an empty gate slice: the persisted target must be cleared and
    // the owner must fall back to smooth meandering.
    let empty_gates: [WarpGate; 0] = [];
    let empty_input = base_input(&empty_gates, &obstacles);
    step_owner_buffer(&mut buf, &empty_input);
    assert!(!has_active_warp_target(&buf));
    assert_eq!(selected_warp_gate_id(&buf), 0);
    assert_eq!(buf.data[OWNER_SLOT_GAIT] as u32, OWNER_GAIT_WANDER);

    // Meander must keep the owner moving and finite.
    let mut moved = false;
    for _ in 0..40 {
        step_owner_buffer(&mut buf, &empty_input);
        assert!(buf.data[OWNER_SLOT_X].is_finite());
        assert!(buf.data[OWNER_SLOT_Y].is_finite());
        if buf.data[OWNER_SLOT_SPEED] > 0.0 {
            moved = true;
        }
    }
    assert!(moved, "meander should keep the owner moving");
}

#[test]
fn owner_wander_invalid_gate_clears_active_target() {
    // Start with a valid gate so a target is selected.
    let gates = [WarpGate {
        id: 8,
        target_zone_id: 0,
        x: 1600.0 + 200.0,
        y: 1200.0,
        radius: 24.0,
    }];
    let obstacles: [WorldObstacle; 0] = [];
    let input = base_input(&gates, &obstacles);

    let mut buf = buf_at(1600.0, 1200.0);
    buf.data[OWNER_SLOT_CMD_FLAGS] = OWNER_CMD_WANDER as f32;
    step_owner_buffer(&mut buf, &input);
    assert!(has_active_warp_target(&buf));
    assert_eq!(selected_warp_gate_id(&buf), 8);

    // Same id but now invalid (zero radius): target must be cleared.
    let invalid_gates = [WarpGate {
        id: 8,
        target_zone_id: 0,
        x: 1600.0 + 200.0,
        y: 1200.0,
        radius: 0.0,
    }];
    let invalid_input = base_input(&invalid_gates, &obstacles);
    step_owner_buffer(&mut buf, &invalid_input);
    assert!(!has_active_warp_target(&buf));
    assert_eq!(selected_warp_gate_id(&buf), 0);
    assert_eq!(buf.data[OWNER_SLOT_GAIT] as u32, OWNER_GAIT_WANDER);
}

#[test]
fn owner_wander_boundary_without_geometry_preserves_velocity() {
    let gates: [WarpGate; 0] = [];
    let obstacles: [WorldObstacle; 0] = [];
    let mut input = base_input(&gates, &obstacles);
    // Degenerate field bounds (min > max) so no usable geometry exists.
    input.field_min_x = 100.0;
    input.field_max_x = 100.0;
    input.field_min_y = 100.0;
    input.field_max_y = 100.0;

    let mut buf = buf_at(100.0, 100.0);
    buf.data[OWNER_SLOT_GAIT] = OWNER_GAIT_WANDER as f32;
    buf.data[OWNER_SLOT_WANDER_TIMER] = 100.0;
    buf.data[OWNER_SLOT_WANDER_HEADING] = 0.0;
    buf.data[OWNER_SLOT_ANGLE] = 0.0;
    buf.data[OWNER_SLOT_SPEED] = WANDER_SPEED;
    // Seed a committed velocity that must be preserved.
    buf.data[OWNER_SLOT_VX] = 12.0;
    buf.data[OWNER_SLOT_VY] = -7.0;
    buf.data[OWNER_SLOT_CMD_FLAGS] = OWNER_CMD_WANDER as f32;

    let events = step_owner_buffer(&mut buf, &input);

    assert_ne!(events & OWNER_EVENT_BOUNDARY_BLOCKED, 0);
    assert_eq!(buf.data[OWNER_SLOT_GAIT] as u32, OWNER_GAIT_WANDER);
    // With no usable geometry the last committed velocity is preserved.
    assert!((buf.data[OWNER_SLOT_VX] - 12.0).abs() < 1e-3);
    assert!((buf.data[OWNER_SLOT_VY] - (-7.0)).abs() < 1e-3);
}

#[test]
fn owner_wander_degenerate_bounds_no_panic_and_preserves_velocity() {
    let gates: [WarpGate; 0] = [];
    let obstacles: [WorldObstacle; 0] = [];
    let mut input = base_input(&gates, &obstacles);
    // Degenerate field bounds (min > max) so `clamp` would panic if unguarded.
    input.field_min_x = 2000.0;
    input.field_max_x = 1000.0;
    input.field_min_y = 2000.0;
    input.field_max_y = 1000.0;

    let mut buf = buf_at(1500.0, 1500.0);
    buf.data[OWNER_SLOT_GAIT] = OWNER_GAIT_WANDER as f32;
    buf.data[OWNER_SLOT_WANDER_TIMER] = 100.0;
    buf.data[OWNER_SLOT_WANDER_HEADING] = 0.0;
    buf.data[OWNER_SLOT_ANGLE] = 0.0;
    buf.data[OWNER_SLOT_SPEED] = WANDER_SPEED;
    // Seed a committed velocity that must be preserved when no usable
    // geometry exists.
    buf.data[OWNER_SLOT_VX] = 12.0;
    buf.data[OWNER_SLOT_VY] = -7.0;
    buf.data[OWNER_SLOT_CMD_FLAGS] = OWNER_CMD_WANDER as f32;

    // Must not panic.
    let events = step_owner_buffer(&mut buf, &input);

    assert_ne!(events & OWNER_EVENT_BOUNDARY_BLOCKED, 0);
    assert_eq!(buf.data[OWNER_SLOT_GAIT] as u32, OWNER_GAIT_WANDER);
    assert!(buf.data[OWNER_SLOT_X].is_finite());
    assert!(buf.data[OWNER_SLOT_Y].is_finite());
    // With no usable geometry the last committed velocity is preserved.
    assert!((buf.data[OWNER_SLOT_VX] - 12.0).abs() < 1e-3);
    assert!((buf.data[OWNER_SLOT_VY] - (-7.0)).abs() < 1e-3);
}

#[test]
fn owner_wander_midfield_obstacle_all_probes_blocked() {
    let gates: [WarpGate; 0] = [];
    // Surround the owner with obstacles so every 120px probe is blocked,
    // while staying far from the world boundaries. The owner sits at the
    // field centre (1600, 1200) with a 3200x2400 field, so the nearest
    // boundary is >1000px away — well beyond the 120px lookahead.
    let obstacles = [
        WorldObstacle::Circle { x: 1600.0 + 60.0, y: 1200.0, r: 40.0 },
        WorldObstacle::Circle { x: 1600.0 - 60.0, y: 1200.0, r: 40.0 },
        WorldObstacle::Circle { x: 1600.0, y: 1200.0 + 60.0, r: 40.0 },
        WorldObstacle::Circle { x: 1600.0, y: 1200.0 - 60.0, r: 40.0 },
        WorldObstacle::Circle { x: 1600.0 + 45.0, y: 1200.0 + 45.0, r: 40.0 },
        WorldObstacle::Circle { x: 1600.0 - 45.0, y: 1200.0 - 45.0, r: 40.0 },
        WorldObstacle::Circle { x: 1600.0 + 45.0, y: 1200.0 - 45.0, r: 40.0 },
        WorldObstacle::Circle { x: 1600.0 - 45.0, y: 1200.0 + 45.0, r: 40.0 },
    ];
    let input = base_input(&gates, &obstacles);

    let mut buf = buf_at(1600.0, 1200.0);
    buf.data[OWNER_SLOT_CMD_FLAGS] = OWNER_CMD_WANDER as f32;
    buf.data[OWNER_SLOT_WANDER_HEADING] = 0.0;
    buf.data[OWNER_SLOT_WANDER_TIMER] = 10.0;
    buf.data[OWNER_SLOT_ANGLE] = 0.0;
    buf.data[OWNER_SLOT_SPEED] = WANDER_SPEED;

    // Sanity: the owner is far from every boundary, so the blocked event
    // must come from obstacles, not boundary clamping.
    assert!(buf.data[OWNER_SLOT_X] > input.field_min_x + WANDER_LOOKAHEAD);
    assert!(buf.data[OWNER_SLOT_X] < input.field_max_x - WANDER_LOOKAHEAD);
    assert!(buf.data[OWNER_SLOT_Y] > input.field_min_y + WANDER_LOOKAHEAD);
    assert!(buf.data[OWNER_SLOT_Y] < input.field_max_y - WANDER_LOOKAHEAD);

    let h0 = buf.data[OWNER_SLOT_ANGLE];
    let events = step_owner_buffer(&mut buf, &input);

    assert_ne!(events & OWNER_EVENT_WANDER_BLOCKED, 0);
    assert_eq!(buf.data[OWNER_SLOT_GAIT] as u32, OWNER_GAIT_WANDER);
    assert_eq!(buf.data[OWNER_SLOT_WANDER_BLOCKED], 1.0);
    // The blocked event must not be a boundary event.
    assert_eq!(events & OWNER_EVENT_BOUNDARY_BLOCKED, 0);

    // Heading must change (deflection applied) and stay bounded by the
    // locked wander turn rate.
    let h1 = buf.data[OWNER_SLOT_ANGLE];
    let change = (h1 - h0).abs();
    assert!(change > 1e-3, "deflection must rotate the heading, got {}", change);
    assert!(
        change <= WANDER_MAX_TURN_RATE_RAD_S * input.dt_s + 1e-3,
        "heading change must be bounded, got {}",
        change
    );
    assert!(wander_deflected(&buf));
}

#[test]
fn owner_wander_meander_refresh_cycle_bounded_and_persistent() {
    // Exercise the real 1.0s `wander_heading` refresh cycle (no pinned timer)
    // and verify the owner meanders smoothly: per-step heading deltas stay
    // bounded by the locked wander turn rate, the persistent meander heading
    // is refreshed on the timer, and the owner keeps moving over time.
    let gates: [WarpGate; 0] = [];
    let obstacles: [WorldObstacle; 0] = [];
    let input = base_input(&gates, &obstacles);

    let mut buf = buf_at(1600.0, 1200.0);
    buf.data[OWNER_SLOT_CMD_FLAGS] = OWNER_CMD_WANDER as f32;
    step_owner_buffer(&mut buf, &input);
    assert_eq!(buf.data[OWNER_SLOT_GAIT] as u32, OWNER_GAIT_WANDER);

    let max_delta = WANDER_MAX_TURN_RATE_RAD_S * input.dt_s + 1e-3;
    let mut prev_heading = buf.data[OWNER_SLOT_ANGLE];
    let mut prev_wander_heading = buf.data[OWNER_SLOT_WANDER_HEADING];
    let mut refresh_count = 0usize;
    let mut saw_motion = false;

    // 0.05s * 200 = 10s, i.e. ~10 refresh cycles at WANDER_REFRESH_S = 1.0s.
    for _ in 0..200 {
        step_owner_buffer(&mut buf, &input);

        let heading = buf.data[OWNER_SLOT_ANGLE];
        let delta = angle_delta(heading, prev_heading).abs();
        assert!(
            delta <= max_delta,
            "per-step heading delta {} exceeds locked wander turn rate {}",
            delta,
            max_delta
        );
        prev_heading = heading;

        // Detect a refresh: the persistent meander heading changed.
        let wander_heading = buf.data[OWNER_SLOT_WANDER_HEADING];
        if (wander_heading - prev_wander_heading).abs() > 1e-4 {
            refresh_count += 1;
        }
        prev_wander_heading = wander_heading;

        assert!(buf.data[OWNER_SLOT_X].is_finite());
        assert!(buf.data[OWNER_SLOT_Y].is_finite());
        if buf.data[OWNER_SLOT_SPEED] > 0.0 {
            saw_motion = true;
        }
        assert_eq!(buf.data[OWNER_SLOT_GAIT] as u32, OWNER_GAIT_WANDER);
    }

    assert!(saw_motion, "meander should keep the owner moving");
    assert!(
        refresh_count >= 5,
        "wander_heading should refresh on the 1.0s timer, saw {} refreshes",
        refresh_count
    );
}

#[test]
fn owner_wander_meander_heading_persists_and_steers_smoothly() {
    let gates: [WarpGate; 0] = [];
    let obstacles: [WorldObstacle; 0] = [];
    let input = base_input(&gates, &obstacles);

    let mut buf = buf_at(1600.0, 1200.0);
    buf.data[OWNER_SLOT_CMD_FLAGS] = OWNER_CMD_WANDER as f32;
    step_owner_buffer(&mut buf, &input);

    // Pin a known meander heading and a long refresh timer so it persists.
    buf.data[OWNER_SLOT_WANDER_HEADING] = PI * 0.5;
    buf.data[OWNER_SLOT_WANDER_TIMER] = 100.0;
    buf.data[OWNER_SLOT_ANGLE] = 0.0;

    let max_delta = WANDER_MAX_TURN_RATE_RAD_S * input.dt_s + 1e-3;
    let mut prev_heading = buf.data[OWNER_SLOT_ANGLE];
    let mut saw_motion = false;
    for _ in 0..40 {
        step_owner_buffer(&mut buf, &input);
        let heading = buf.data[OWNER_SLOT_ANGLE];
        let delta = (heading - prev_heading).abs();
        assert!(
            delta <= max_delta,
            "per-step heading delta {} exceeds locked wander turn rate",
            delta
        );
        prev_heading = heading;
        if buf.data[OWNER_SLOT_SPEED] > 0.0 {
            saw_motion = true;
        }
        // The persistent meander heading must not be overwritten by the
        // current heading each frame.
        assert!(
            (buf.data[OWNER_SLOT_WANDER_HEADING] - PI * 0.5).abs() < 1e-3,
            "persistent wander heading must survive across frames, got {}",
            buf.data[OWNER_SLOT_WANDER_HEADING]
        );
    }
    assert!(saw_motion, "meander should keep the owner moving");
    // After enough steps the owner should have steered toward the pinned
    // meander heading (PI/2).
    let final_heading = buf.data[OWNER_SLOT_ANGLE];
    assert!(
        (final_heading - PI * 0.5).abs() < 0.2,
        "owner should steer toward the persistent meander heading, got {}",
        final_heading
    );
}

#[test]
fn owner_wander_all_probes_blocked_rotates_and_keeps_speed() {
    let gates: [WarpGate; 0] = [];
    let obstacles: [WorldObstacle; 0] = [];
    let input = base_input(&gates, &obstacles);

    // Place the owner in the far corner so every 120px probe leaves the field.
    let max_x = 3200.0 - OWNER_BODY_RADIUS;
    let max_y = 2400.0 - OWNER_BODY_RADIUS;

    // Start from zero speed with the WANDER command to exercise the
    // all-probes-blocked recovery path.
    let mut buf = buf_at(max_x, max_y);
    buf.data[OWNER_SLOT_CMD_FLAGS] = OWNER_CMD_WANDER as f32;
    buf.data[OWNER_SLOT_WANDER_HEADING] = PI * 0.25;
    buf.data[OWNER_SLOT_WANDER_TIMER] = 10.0;
    buf.data[OWNER_SLOT_ANGLE] = PI * 0.25;
    buf.data[OWNER_SLOT_SPEED] = 0.0;

    let h0 = buf.data[OWNER_SLOT_WANDER_HEADING];
    let events = step_owner_buffer(&mut buf, &input);

    assert_ne!(events & OWNER_EVENT_WANDER_BLOCKED, 0);
    assert_eq!(buf.data[OWNER_SLOT_GAIT] as u32, OWNER_GAIT_WANDER);
    assert_eq!(buf.data[OWNER_SLOT_WANDER_BLOCKED], 1.0);

    // Speed must be explicitly maintained at WANDER_SPEED.
    assert!(
        (buf.data[OWNER_SLOT_SPEED] - WANDER_SPEED).abs() < 1e-3,
        "blocked wander must hold WANDER_SPEED, got {}",
        buf.data[OWNER_SLOT_SPEED]
    );

    // Heading must rotate out of the blocked corner, bounded by the locked
    // wander turn rate.
    let h1 = buf.data[OWNER_SLOT_WANDER_HEADING];
    let change = (h1 - h0).abs();
    assert!(change > 1e-3, "heading change must be non-zero");
    assert!(
        change <= WANDER_MAX_TURN_RATE_RAD_S * input.dt_s + 1e-3,
        "heading change must be bounded, got {}",
        change
    );

    // Velocity must be non-zero.
    let vx = buf.data[OWNER_SLOT_VX];
    let vy = buf.data[OWNER_SLOT_VY];
    assert!(
        (vx * vx + vy * vy).sqrt() > 0.0,
        "all-blocked probes must preserve non-zero speed"
    );
}

#[test]
fn owner_wander_all_probes_blocked_facing_inward_still_rotates() {
    let gates: [WarpGate; 0] = [];

    // Place the owner off-center so the inward bearing is well-defined and
    // distinct from the divergent meander heading. The obstacle ring is
    // re-centred on the owner so every probe is blocked.
    let owner_x: f64 = 1600.0 + 300.0;
    let owner_y: f64 = 1200.0 + 200.0;
    let obstacles = [
        WorldObstacle::Circle { x: owner_x + 60.0, y: owner_y, r: 40.0 },
        WorldObstacle::Circle { x: owner_x - 60.0, y: owner_y, r: 40.0 },
        WorldObstacle::Circle { x: owner_x, y: owner_y + 60.0, r: 40.0 },
        WorldObstacle::Circle { x: owner_x, y: owner_y - 60.0, r: 40.0 },
        WorldObstacle::Circle { x: owner_x + 45.0, y: owner_y + 45.0, r: 40.0 },
        WorldObstacle::Circle { x: owner_x - 45.0, y: owner_y - 45.0, r: 40.0 },
        WorldObstacle::Circle { x: owner_x + 45.0, y: owner_y - 45.0, r: 40.0 },
        WorldObstacle::Circle { x: owner_x - 45.0, y: owner_y + 45.0, r: 40.0 },
    ];
    let input = base_input(&gates, &obstacles);

    // True inward bearing: from the owner toward the field centre.
    let center_x = (input.field_min_x + input.field_max_x) * 0.5;
    let center_y = (input.field_min_y + input.field_max_y) * 0.5;
    let inward = ((center_y as f64 - owner_y).atan2(center_x as f64 - owner_x)) as f32;

    // Start already facing inward, but with a divergent meander heading so
    // the deflection must be driven by the current `heading`, not the stale
    // `wander_heading`.
    let mut buf = buf_at(owner_x as f32, owner_y as f32);
    buf.data[OWNER_SLOT_CMD_FLAGS] = OWNER_CMD_WANDER as f32;
    buf.data[OWNER_SLOT_WANDER_HEADING] = normalize_angle(inward + PI);
    buf.data[OWNER_SLOT_WANDER_TIMER] = 10.0;
    buf.data[OWNER_SLOT_ANGLE] = inward;
    buf.data[OWNER_SLOT_SPEED] = WANDER_SPEED;

    let h0 = buf.data[OWNER_SLOT_ANGLE];
    let events = step_owner_buffer(&mut buf, &input);

    assert_ne!(events & OWNER_EVENT_WANDER_BLOCKED, 0);
    assert_eq!(buf.data[OWNER_SLOT_GAIT] as u32, OWNER_GAIT_WANDER);

    // Even when already facing inward, the heading must change by a bounded
    // non-zero amount (tangent offset applied), and the change must be
    // measured from the current heading (not the divergent wander_heading).
    let h1 = buf.data[OWNER_SLOT_ANGLE];
    let change = angle_delta(h0, h1).abs();
    assert!(
        change > 1e-3,
        "facing-inward blocked wander must still rotate, got {}",
        change
    );
    assert!(
        change <= WANDER_MAX_TURN_RATE_RAD_S * input.dt_s + 1e-3,
        "heading change must be bounded, got {}",
        change
    );
    // The rotation must be small (bounded by the turn rate), proving it was
    // driven from the current heading rather than snapping toward the
    // divergent wander_heading (which is ~PI away).
    assert!(
        change < PI * 0.5,
        "deflection must be driven from current heading, got {}",
        change
    );
}

#[test]
fn owner_wander_gate_selection_is_deterministic() {
    let gates = [
        WarpGate { id: 11, target_zone_id: 0, x: 1600.0 + 200.0, y: 1200.0, radius: 24.0 },
        WarpGate { id: 22, target_zone_id: 0, x: 1600.0, y: 1200.0 + 200.0, radius: 24.0 },
        WarpGate { id: 33, target_zone_id: 0, x: 1600.0 - 200.0, y: 1200.0, radius: 24.0 },
    ];
    let obstacles: [WorldObstacle; 0] = [];
    let input = base_input(&gates, &obstacles);

    let run = || {
        let mut buf = buf_at(1600.0, 1200.0);
        // Seed the persisted Mulberry32 state identically for both runs.
        buf.data[OWNER_SLOT_RNG_HI] = 0x1234 as f32;
        buf.data[OWNER_SLOT_RNG_LO] = 0x5678 as f32;
        buf.data[OWNER_SLOT_CMD_FLAGS] = OWNER_CMD_WANDER as f32;
        step_owner_buffer(&mut buf, &input);
        selected_warp_gate_id(&buf)
    };

    let first = run();
    let second = run();
    assert!(first == 11 || first == 22 || first == 33);
    assert_eq!(
        first, second,
        "identical seed + gate slice must select the same gate"
    );
}

#[test]
fn owner_wander_forward_probe_blocked_deflects_even_when_preferred_clear() {
    let gates: [WarpGate; 0] = [];
    // Place an obstacle directly ahead of the owner (along +x, the current
    // heading) so the forward probe is blocked, while the preferred meander
    // bearing (also +x) is likewise blocked. The side probes must be clear.
    let obstacles = [WorldObstacle::Circle {
        x: 1600.0 + 95.0,
        y: 1200.0,
        r: 20.0,
    }];
    let input = base_input(&gates, &obstacles);

    let mut buf = buf_at(1600.0, 1200.0);
    buf.data[OWNER_SLOT_CMD_FLAGS] = OWNER_CMD_WANDER as f32;
    buf.data[OWNER_SLOT_WANDER_HEADING] = 0.0;
    buf.data[OWNER_SLOT_WANDER_TIMER] = 10.0;
    buf.data[OWNER_SLOT_ANGLE] = 0.0;
    buf.data[OWNER_SLOT_SPEED] = WANDER_SPEED;

    let h0 = buf.data[OWNER_SLOT_ANGLE];
    let events = step_owner_buffer(&mut buf, &input);

    // Forward probe blocked: the owner must deflect to a side probe rather
    // than steering straight into the obstacle.
    assert_eq!(events & OWNER_EVENT_WANDER_BLOCKED, 0);
    assert_eq!(buf.data[OWNER_SLOT_GAIT] as u32, OWNER_GAIT_WANDER);

    let h1 = buf.data[OWNER_SLOT_ANGLE];
    let change = angle_delta(h0, h1).abs();
    assert!(
        change > 1e-3,
        "owner must deflect away from the blocked forward probe, got {}",
        change
    );
    assert!(
        change <= WANDER_MAX_TURN_RATE_RAD_S * input.dt_s + 1e-3,
        "deflection must be bounded by the locked wander turn rate, got {}",
        change
    );

    // Non-penetration: the owner must not end up inside the obstacle.
    let dx = buf.data[OWNER_SLOT_X] - (1600.0 + 95.0);
    let dy = buf.data[OWNER_SLOT_Y] - 1200.0;
    let dist = (dx * dx + dy * dy).sqrt();
    assert!(
        dist >= (20.0 + OWNER_BODY_RADIUS) - 1e-3,
        "owner must not penetrate the obstacle, dist = {}",
        dist
    );
}

#[test]
fn owner_wander_steers_around_obstacle_toward_gate() {
    // A gate sits directly ahead of the owner along +x, with an obstacle
    // placed between the owner and the gate. The owner must still reach the
    // gate radius (steering around the obstacle) without penetrating it.
    let gates = [WarpGate {
        id: 77,
        target_zone_id: 0,
        x: 1600.0 + 300.0,
        y: 1200.0,
        radius: 24.0,
    }];
    let obstacles = [WorldObstacle::Circle {
        x: 1600.0 + 120.0,
        y: 1200.0,
        r: 30.0,
    }];
    let input = base_input(&gates, &obstacles);

    let mut buf = buf_at(1600.0, 1200.0);
    buf.data[OWNER_SLOT_CMD_FLAGS] = OWNER_CMD_WANDER as f32;
    step_owner_buffer(&mut buf, &input);

    assert!(has_active_warp_target(&buf));
    assert_eq!(selected_warp_gate_id(&buf), 77);
    assert_eq!(buf.data[OWNER_SLOT_GAIT] as u32, OWNER_GAIT_WANDER);

    let gate_x = 1600.0 + 300.0;
    let gate_y = 1200.0;
    let obs_x = 1600.0 + 120.0;
    let obs_y = 1200.0;
    let obs_r = 30.0;

    let mut arrived = false;
    for _ in 0..600 {
        step_owner_buffer(&mut buf, &input);

        // Non-penetration: the owner must never end up inside the obstacle.
        let odx = buf.data[OWNER_SLOT_X] - obs_x;
        let ody = buf.data[OWNER_SLOT_Y] - obs_y;
        let odist = (odx * odx + ody * ody).sqrt();
        assert!(
            odist >= (obs_r + OWNER_BODY_RADIUS) - 1e-3,
            "owner must not penetrate the obstacle, dist = {}",
            odist
        );

        let gdx = buf.data[OWNER_SLOT_X] - gate_x;
        let gdy = buf.data[OWNER_SLOT_Y] - gate_y;
        if (gdx * gdx + gdy * gdy).sqrt() <= 24.0 {
            arrived = true;
            break;
        }
    }
    assert!(
        arrived,
        "owner should steer around the obstacle and reach the gate radius"
    );
}
