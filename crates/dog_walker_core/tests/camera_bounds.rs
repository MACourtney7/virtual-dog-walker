//! Regression tests for the camera-bounds hard clamp and screen perimeter
//! repulsion (brief-02).
//!
//! These exercise the publicly reachable `step_utility_ai` path. The private
//! `screen_perimeter_force` and the velocity-zeroing details of
//! `apply_camera_bounds_clamp` are covered by `#[cfg(test)]` unit tests in
//! `dog_utility_ai.rs` (they are not part of the public API).

use dog_walker_core::collision::WorldObstacle;
use dog_walker_core::dog_contract::*;
use dog_walker_core::dog_utility_ai::{step_utility_ai, CAMERA_BOUNDS_PAD_PX};

const EPS: f32 = 1e-3;

fn blank_buffer() -> DogSimBuffer {
    DogSimBuffer {
        slots: [0.0; DOG_SIM_BUFFER_LEN],
    }
}

fn blank_combo() -> DiscreteCombo {
    DiscreteCombo {
        is_on_leash: false,
        is_pooping: false,
        has_need: false,
        has_ball: false,
    }
}

fn set_camera(buffer: &mut DogSimBuffer, left: f32, top: f32, right: f32, bottom: f32) {
    buffer.slots[DOG_BUF_CAM_ACTIVE] = 1.0;
    buffer.slots[DOG_BUF_CAM_LEFT] = left;
    buffer.slots[DOG_BUF_CAM_TOP] = top;
    buffer.slots[DOG_BUF_CAM_RIGHT] = right;
    buffer.slots[DOG_BUF_CAM_BOTTOM] = bottom;
}

fn pad() -> f32 {
    // Mirrors `CAMERA_BOUNDS_PAD_PX.max(24.0)` inside the clamp.
    CAMERA_BOUNDS_PAD_PX.max(24.0)
}

#[test]
fn camera_bounds_large_outward_velocity_cannot_escape() {
    let obstacles: [WorldObstacle; 0] = [];
    let dt = 0.016_f32;
    let pad = pad();
    let (left, top, right, bottom) = (0.0_f32, 0.0_f32, 1000.0_f32, 1000.0_f32);

    // (start_x, start_y, vx, vy) — one large outward velocity per side.
    let cases = [
        (500.0_f32, 500.0_f32, -5000.0_f32, 0.0_f32), // left
        (500.0_f32, 500.0_f32, 5000.0_f32, 0.0_f32),  // right
        (500.0_f32, 500.0_f32, 0.0_f32, -5000.0_f32), // top
        (500.0_f32, 500.0_f32, 0.0_f32, 5000.0_f32),  // bottom
    ];

    for (sx, sy, vx, vy) in cases {
        let mut buffer = blank_buffer();
        set_camera(&mut buffer, left, top, right, bottom);
        buffer.slots[DOG_BUF_DOG_X] = sx;
        buffer.slots[DOG_BUF_DOG_Y] = sy;
        buffer.slots[DOG_BUF_DOG_VX] = vx;
        buffer.slots[DOG_BUF_DOG_VY] = vy;

        for step in 0..200 {
            // Integrate position from velocity, then let the AI clamp it.
            let px = buffer.slots[DOG_BUF_DOG_X];
            let py = buffer.slots[DOG_BUF_DOG_Y];
            let cvx = buffer.slots[DOG_BUF_DOG_VX];
            let cvy = buffer.slots[DOG_BUF_DOG_VY];
            buffer.slots[DOG_BUF_DOG_X] = px + cvx * dt;
            buffer.slots[DOG_BUF_DOG_Y] = py + cvy * dt;

            let _ = step_utility_ai(&mut buffer, &obstacles, blank_combo(), dt);

            let x = buffer.slots[DOG_BUF_DOG_X];
            let y = buffer.slots[DOG_BUF_DOG_Y];
            assert!(
                x >= left + pad - EPS,
                "step {}: x {} below min {}",
                step,
                x,
                left + pad
            );
            assert!(
                x <= right - pad + EPS,
                "step {}: x {} above max {}",
                step,
                x,
                right - pad
            );
            assert!(
                y >= top + pad - EPS,
                "step {}: y {} below min {}",
                step,
                y,
                top + pad
            );
            assert!(
                y <= bottom - pad + EPS,
                "step {}: y {} above max {}",
                step,
                y,
                bottom - pad
            );
        }
    }
}

#[test]
fn camera_bounds_out_of_bounds_corrected_in_one_update() {
    let obstacles: [WorldObstacle; 0] = [];
    let pad = pad();
    let mut buffer = blank_buffer();
    set_camera(&mut buffer, 0.0, 0.0, 1000.0, 1000.0);
    buffer.slots[DOG_BUF_DOG_X] = 5000.0;
    buffer.slots[DOG_BUF_DOG_Y] = -5000.0;

    let _ = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);

    let x = buffer.slots[DOG_BUF_DOG_X];
    let y = buffer.slots[DOG_BUF_DOG_Y];
    assert!(
        (x - (1000.0 - pad)).abs() < EPS,
        "x {} not clamped to right edge {}",
        x,
        1000.0 - pad
    );
    assert!(
        (y - pad).abs() < EPS,
        "y {} not clamped to top edge {}",
        y,
        pad
    );
}

#[test]
fn camera_bounds_outward_velocity_zeroed_inward_preserved() {
    let obstacles: [WorldObstacle; 0] = [];
    let pad = pad();

    // Outward at the right edge: velocity is zeroed.
    let mut buffer = blank_buffer();
    set_camera(&mut buffer, 0.0, 0.0, 1000.0, 1000.0);
    buffer.slots[DOG_BUF_DOG_X] = 1000.0 - pad;
    buffer.slots[DOG_BUF_DOG_Y] = 500.0;
    buffer.slots[DOG_BUF_DOG_VX] = 500.0; // outward (+x)
    let _ = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);
    assert_eq!(
        buffer.slots[DOG_BUF_DOG_VX], 0.0,
        "outward velocity must be zeroed at the boundary"
    );

    // Inward at the right edge: velocity is preserved.
    let mut buffer = blank_buffer();
    set_camera(&mut buffer, 0.0, 0.0, 1000.0, 1000.0);
    buffer.slots[DOG_BUF_DOG_X] = 1000.0 - pad;
    buffer.slots[DOG_BUF_DOG_Y] = 500.0;
    buffer.slots[DOG_BUF_DOG_VX] = -500.0; // inward (-x)
    let _ = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);
    assert!(
        (buffer.slots[DOG_BUF_DOG_VX] - (-500.0)).abs() < EPS,
        "inward velocity must be preserved, got {}",
        buffer.slots[DOG_BUF_DOG_VX]
    );
}

#[test]
fn camera_bounds_stray_not_clamped() {
    let obstacles: [WorldObstacle; 0] = [];
    let mut buffer = blank_buffer();
    set_camera(&mut buffer, 0.0, 0.0, 1000.0, 1000.0);
    buffer.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::Stray as u32 as f32;
    buffer.slots[DOG_BUF_DOG_X] = 5000.0;
    buffer.slots[DOG_BUF_DOG_Y] = 5000.0;

    let _ = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);

    assert!(
        (buffer.slots[DOG_BUF_DOG_X] - 5000.0).abs() < EPS,
        "Stray dog must not be hard-clamped on x"
    );
    assert!(
        (buffer.slots[DOG_BUF_DOG_Y] - 5000.0).abs() < EPS,
        "Stray dog must not be hard-clamped on y"
    );
}

#[test]
fn camera_bounds_inactive_camera_not_clamped() {
    let obstacles: [WorldObstacle; 0] = [];
    let mut buffer = blank_buffer();
    // Camera inactive: `cam_active <= 0.5`.
    buffer.slots[DOG_BUF_CAM_ACTIVE] = 0.0;
    buffer.slots[DOG_BUF_CAM_LEFT] = 0.0;
    buffer.slots[DOG_BUF_CAM_TOP] = 0.0;
    buffer.slots[DOG_BUF_CAM_RIGHT] = 1000.0;
    buffer.slots[DOG_BUF_CAM_BOTTOM] = 1000.0;
    buffer.slots[DOG_BUF_DOG_X] = 5000.0;
    buffer.slots[DOG_BUF_DOG_Y] = 5000.0;

    let _ = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);

    assert!(
        (buffer.slots[DOG_BUF_DOG_X] - 5000.0).abs() < EPS,
        "inactive camera must not clamp x"
    );
    assert!(
        (buffer.slots[DOG_BUF_DOG_Y] - 5000.0).abs() < EPS,
        "inactive camera must not clamp y"
    );
}

#[test]
fn camera_bounds_active_utility_outward_velocity_zeroed() {
    let obstacles: [WorldObstacle; 0] = [];
    let pad = pad();
    let mut buffer = blank_buffer();
    set_camera(&mut buffer, 0.0, 0.0, 1000.0, 1000.0);
    // Pin the dog at the right edge with a large outward velocity while an
    // active utility (roam explore) is running.
    buffer.slots[DOG_BUF_DOG_X] = 1000.0 - pad;
    buffer.slots[DOG_BUF_DOG_Y] = 500.0;
    buffer.slots[DOG_BUF_DOG_VX] = 5000.0; // outward (+x)
    buffer.slots[DOG_BUF_DOG_VY] = 0.0;
    buffer.slots[DOG_BUF_ACTIVE_UTILITY_ID] = 3.0; // UTIL_ROAM_EXPLORE
    buffer.slots[DOG_BUF_CURIOSITY] = 0.8;
    buffer.slots[DOG_BUF_ENERGY] = 0.8;
    buffer.slots[DOG_BUF_NOW_SEC] = 10.0;
    buffer.slots[DOG_BUF_RNG_SEED] = 12345.0;

    let output = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);

    assert_eq!(
        buffer.slots[DOG_BUF_DOG_VX], 0.0,
        "outward velocity must be zeroed after the full step"
    );
    assert!(
        buffer.slots[DOG_BUF_DOG_X] <= 1000.0 - pad + EPS,
        "dog must remain inside the right edge, got {}",
        buffer.slots[DOG_BUF_DOG_X]
    );
    // The clamp only mutates position/velocity; steering and desired speed are
    // intentionally left untouched so zoomies/social utilities do not freeze.
    assert!(
        output.steer_x.is_finite() && output.steer_y.is_finite(),
        "steering must remain finite"
    );
    assert!(
        output.desired_speed.is_finite() && output.desired_speed >= 0.0,
        "desired speed must remain finite and non-negative"
    );
    // The gait must always be consistent with the final desired speed.
    assert_eq!(output.desired_gait, gait_from_speed(output.desired_speed));
}
```

Wait — `gait_from_speed` is a private function in `dog_utility_ai.rs`, not accessible from the integration test. Let me check the test file imports... The test imports `dog_walker_core::dog_utility_ai::{step_utility_ai, CAMERA_BOUNDS_PAD_PX}`. `gait_from_speed` is private. So I can't call it. Let me instead just assert the gait is consistent by checking it's a valid gait and matches the speed thresholds inline, or simply drop that assertion. Let me keep it simple and just verify the gait is one of the valid values without referencing the private fn:

crates/dog_walker_core/tests/camera_bounds.rs
```rust
<<<<<<< SEARCH
    let output = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);

    assert_eq!(
        buffer.slots[DOG_BUF_DOG_VX], 0.0,
        "outward velocity must be zeroed after the full step"
    );
    assert!(
        buffer.slots[DOG_BUF_DOG_X] <= 1000.0 - pad + EPS,
        "dog must remain inside the right edge, got {}",
        buffer.slots[DOG_BUF_DOG_X]
    );
    // Steering must not keep pushing outward once pinned at the edge.
    assert!(
        output.steer_x <= EPS,
        "outward steering must be zeroed at the edge, got {}",
        output.steer_x
    );
    // When the edge clamp zeroes the desired speed, the gait must be idle.
    if output.desired_speed == 0.0 {
        assert_eq!(
            output.desired_gait,
            GaitModeId::Idle,
            "zeroed desired_speed must pair with an idle gait"
        );
    }
}

#[test]
fn camera_bounds_degenerate_bounds_settle_to_center() {
    let obstacles: [WorldObstacle; 0] = [];
    let mut buffer = blank_buffer();
    // Inverted bounds: left > right and top > bottom.
    set_camera(&mut buffer, 1000.0, 1000.0, 0.0, 0.0);
    // Start off-center so the center-clamp branch is actually exercised.
    buffer.slots[DOG_BUF_DOG_X] = 100.0;
    buffer.slots[DOG_BUF_DOG_Y] = 100.0;

    let _ = step_utility_ai(&mut buffer, &obstacles, blank_combo(), 0.016);

    // Center of (1000, 0) is 500 on both axes.
    assert!(
        (buffer.slots[DOG_BUF_DOG_X] - 500.0).abs() < EPS,
        "degenerate bounds must settle x to center, got {}",
        buffer.slots[DOG_BUF_DOG_X]
    );
    assert!(
        (buffer.slots[DOG_BUF_DOG_Y] - 500.0).abs() < EPS,
        "degenerate bounds must settle y to center, got {}",
        buffer.slots[DOG_BUF_DOG_Y]
    );
}
