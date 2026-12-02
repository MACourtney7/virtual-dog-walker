//! Integration tests for the `WasmWorldSim` orchestrator wiring.

use dog_walker_core::dog_contract::*;
use dog_walker_core::dog_utility_ai::{DOG_CMD_PACK_PLAY_BREAK, DOG_CMD_PACK_PLAY_START};
use dog_walker_core::owner_sim;
use dog_walker_core::WasmWorldSim;

#[test]
fn owner_steers_toward_stored_warp_gate() {
    let mut sim = WasmWorldSim::new(2000.0, 2000.0);

    // Seed the owner buffer at a known position.
    let owner_ptr = sim.owner_buffer_ptr();
    unsafe {
        *owner_ptr.add(owner_sim::OWNER_SLOT_X) = 100.0;
        *owner_ptr.add(owner_sim::OWNER_SLOT_Y) = 100.0;
    }

    // Register a single warp gate ahead of the owner.
    let stored = sim.set_owner_warp_gates(&[1.0, 2.0, 500.0, 100.0, 40.0]);
    assert_eq!(stored, 1);
    assert_eq!(sim.owner_warp_gate_count(), 1);

    // Force the wander gait so the owner actively steers toward the gate.
    unsafe {
        *owner_ptr.add(owner_sim::OWNER_SLOT_GAIT) = owner_sim::OWNER_GAIT_WANDER as f32;
    }

    // Step the owner several times; it should move toward the gate (+x).
    let start_x = unsafe { *owner_ptr.add(owner_sim::OWNER_SLOT_X) };
    for _ in 0..30 {
        let _ = sim.step_owner_buffer(0.016);
    }
    let end_x = unsafe { *owner_ptr.add(owner_sim::OWNER_SLOT_X) };
    assert!(
        end_x > start_x,
        "owner should steer toward the warp gate: start={}, end={}",
        start_x,
        end_x
    );

    // The owner buffer must stay finite.
    for i in 0..sim.owner_buffer_len() {
        let v = unsafe { *owner_ptr.add(i) };
        assert!(v.is_finite(), "owner slot {} must be finite", i);
    }
}

#[test]
fn dog_poop_timer_enters_poop_and_emits_dropped_once() {
    let mut sim = WasmWorldSim::new(2000.0, 2000.0);
    let ptr = sim.dog_buffer_ptr();

    // Seed a valid dog position and force the poop timer to fire almost
    // immediately so the lifecycle runs within the test window.
    unsafe {
        *ptr.add(DOG_BUF_DT) = 0.016;
        *ptr.add(DOG_BUF_DOG_X) = 100.0;
        *ptr.add(DOG_BUF_DOG_Y) = 100.0;
        *ptr.add(DOG_BUF_NEXT_POOP_TIME) = 150.0;
        *ptr.add(DOG_BUF_POOP_TIMER) = 149.95;
    }

    let mut dropped_count = 0;
    let mut saw_poop_state = false;
    for _ in 0..600 {
        unsafe {
            *ptr.add(DOG_BUF_DT) = 0.016;
            // Clear the event bitmask so each step reports only fresh events.
            *ptr.add(DOG_BUF_EVENT_BITMASK) = 0.0;
        }
        sim.step_dog_buffer();
        let state = unsafe { *ptr.add(DOG_BUF_DOG_STATE_ID) } as u32;
        if state == DogStateId::Poop as u32 {
            saw_poop_state = true;
        }
        let events = unsafe { *ptr.add(DOG_BUF_EVENT_BITMASK) } as u32;
        if events & DOG_EVENT_POOP_DROPPED != 0 {
            dropped_count += 1;
            // The drop event marks the end of a squat; stop stepping so we
            // observe exactly one emission for this squat completion.
            break;
        }
    }

    assert!(saw_poop_state, "dog should enter the Poop state");
    assert_eq!(
        dropped_count, 1,
        "DOG_EVENT_POOP_DROPPED must fire exactly once per squat completion"
    );

    // Push the next poop time far into the future so the dog does not begin a
    // second squat during the follow-up window. This isolates the assertion to
    // "the drop event is not re-emitted for the completed squat".
    unsafe {
        *ptr.add(DOG_BUF_NEXT_POOP_TIME) = 1.0e9;
        *ptr.add(DOG_BUF_POOP_TIMER) = 0.0;
    }

    // Step at least 10 more frames after the drop event and confirm the event
    // is not re-emitted on subsequent steps.
    for _ in 0..10 {
        unsafe {
            *ptr.add(DOG_BUF_DT) = 0.016;
            *ptr.add(DOG_BUF_EVENT_BITMASK) = 0.0;
        }
        sim.step_dog_buffer();
        let events = unsafe { *ptr.add(DOG_BUF_EVENT_BITMASK) } as u32;
        if events & DOG_EVENT_POOP_DROPPED != 0 {
            dropped_count += 1;
        }
    }
    assert_eq!(
        dropped_count, 1,
        "DOG_EVENT_POOP_DROPPED must not re-fire on subsequent steps"
    );
}

#[test]
fn dog_pack_play_start_and_break_events() {
    let mut sim = WasmWorldSim::new(2000.0, 2000.0);
    let ptr = sim.dog_buffer_ptr();

    // Seed a single nearby peer and request pack play. Also seed the
    // roam/catch-up slots (92..=94) with sentinels to prove pack play does
    // not touch them.
    unsafe {
        *ptr.add(DOG_BUF_DT) = 0.016;
        *ptr.add(DOG_BUF_DOG_X) = 100.0;
        *ptr.add(DOG_BUF_DOG_Y) = 100.0;
        *ptr.add(DOG_BUF_PEER_COUNT) = 1.0;
        *ptr.add(DOG_BUF_PEER0_X) = 140.0;
        *ptr.add(DOG_BUF_PEER0_Y) = 100.0;
        *ptr.add(DOG_BUF_CATCH_UP_TIMER) = 111.0;
        *ptr.add(DOG_BUF_ROAM_TARGET_SPEED) = 222.0;
        *ptr.add(DOG_BUF_ROAM_CURRENT_SPEED) = 333.0;
        *ptr.add(DOG_BUF_COMMAND_FLAGS) = DOG_CMD_PACK_PLAY_START as f32;
    }

    // Step until the pack-play start event fires (PlayBow -> PackPlay).
    let mut started = false;
    let mut saw_play_bow = false;
    let mut saw_pack_play = false;
    for _ in 0..300 {
        unsafe {
            *ptr.add(DOG_BUF_DT) = 0.016;
        }
        sim.step_dog_buffer();
        let state = unsafe { *ptr.add(DOG_BUF_DOG_STATE_ID) } as u32;
        if state == DogStateId::PlayBow as u32 {
            saw_play_bow = true;
        }
        if state == DogStateId::PackPlay as u32 {
            saw_pack_play = true;
        }
        let events = unsafe { *ptr.add(DOG_BUF_EVENT_BITMASK) } as u32;
        if events & DOG_EVENT_PACK_PLAY_STARTED != 0 {
            started = true;
            break;
        }
    }
    assert!(saw_play_bow, "dog should enter PlayBow");
    assert!(saw_pack_play, "dog should enter PackPlay");
    assert!(started, "DOG_EVENT_PACK_PLAY_STARTED must fire");

    // Slots 92..=94 must be untouched by pack play (sentinels preserved).
    let s92 = unsafe { *ptr.add(DOG_BUF_CATCH_UP_TIMER) };
    let s93 = unsafe { *ptr.add(DOG_BUF_ROAM_TARGET_SPEED) };
    let s94 = unsafe { *ptr.add(DOG_BUF_ROAM_CURRENT_SPEED) };
    assert_eq!(s92, 111.0, "slot 92 must be untouched by pack play");
    assert_eq!(s93, 222.0, "slot 93 must be untouched by pack play");
    assert_eq!(s94, 333.0, "slot 94 must be untouched by pack play");

    // Adjacent slots 95, 99 and 100 must also not be overwritten by pack play.
    let s95 = unsafe { *ptr.add(95) };
    let s99 = unsafe { *ptr.add(99) };
    let s100 = unsafe { *ptr.add(100) };
    assert_eq!(s95, 0.0, "slot 95 must not be overwritten by pack play");
    assert_eq!(s99, 0.0, "slot 99 must not be overwritten by pack play");
    assert_eq!(s100, 0.0, "slot 100 must not be overwritten by pack play");

    // Pack-play state and partner id must be updated by the command AI.
    let pack_state = unsafe { *ptr.add(DOG_BUF_PACK_PLAY_STATE) };
    let partner_id = unsafe { *ptr.add(DOG_BUF_PACK_PLAY_PARTNER_ID) };
    assert_ne!(pack_state, 0.0, "pack play state must be updated");
    assert_ne!(partner_id, 0.0, "pack play partner id must be updated");

    // Request a break and verify the broken event fires.
    unsafe {
        *ptr.add(DOG_BUF_COMMAND_FLAGS) = DOG_CMD_PACK_PLAY_BREAK as f32;
    }
    let mut broken = false;
    for _ in 0..300 {
        unsafe {
            *ptr.add(DOG_BUF_DT) = 0.016;
        }
        sim.step_dog_buffer();
        let events = unsafe { *ptr.add(DOG_BUF_EVENT_BITMASK) } as u32;
        if events & DOG_EVENT_PACK_PLAY_BROKEN != 0 {
            broken = true;
            break;
        }
    }
    assert!(broken, "DOG_EVENT_PACK_PLAY_BROKEN must fire");
}

#[test]
fn owner_boundary_blocked_preserves_wander_gait() {
    let mut sim = WasmWorldSim::new(2000.0, 2000.0);
    let ptr = sim.owner_buffer_ptr();

    // Place the owner at the right edge and force the wander gait so the
    // boundary clamp fires.
    unsafe {
        *ptr.add(owner_sim::OWNER_SLOT_X) = 1999.0;
        *ptr.add(owner_sim::OWNER_SLOT_Y) = 1000.0;
        *ptr.add(owner_sim::OWNER_SLOT_GAIT) = owner_sim::OWNER_GAIT_WANDER as f32;
    }

    let mut saw_boundary_blocked = false;
    let mut heading_deflected_inward = false;
    for _ in 0..120 {
        let events = sim.step_owner_buffer(0.016);
        if events & owner_sim::OWNER_EVENT_BOUNDARY_BLOCKED != 0 {
            saw_boundary_blocked = true;
            let gait = unsafe { *ptr.add(owner_sim::OWNER_SLOT_GAIT) } as u32;
            assert_eq!(
                gait,
                owner_sim::OWNER_GAIT_WANDER as u32,
                "boundary-blocked wander must preserve the WANDER gait exactly"
            );
            // The heading deflects inward gradually (bounded by the wander
            // turn rate), so it may not point fully inward on the first
            // blocked frame. Track whether it eventually turns back toward the
            // world interior (-x direction).
            let heading = unsafe { *ptr.add(owner_sim::OWNER_SLOT_ANGLE) };
            if heading.cos() < 0.0 {
                heading_deflected_inward = true;
            }
        }
    }
    assert!(
        saw_boundary_blocked,
        "OWNER_EVENT_BOUNDARY_BLOCKED should fire at the world edge"
    );
    assert!(
        heading_deflected_inward,
        "boundary-blocked wander must eventually deflect its heading inward"
    );
}

#[test]
fn owner_empty_warp_gate_slice_meanders_without_panic() {
    let mut sim = WasmWorldSim::new(2000.0, 2000.0);
    let ptr = sim.owner_buffer_ptr();

    unsafe {
        *ptr.add(owner_sim::OWNER_SLOT_X) = 1000.0;
        *ptr.add(owner_sim::OWNER_SLOT_Y) = 1000.0;
    }

    // Empty slice clears the gate list and must not panic.
    let stored = sim.set_owner_warp_gates(&[]);
    assert_eq!(stored, 0);
    assert_eq!(sim.owner_warp_gate_count(), 0);

    for _ in 0..60 {
        let _ = sim.step_owner_buffer(0.016);
    }

    for i in 0..sim.owner_buffer_len() {
        let v = unsafe { *ptr.add(i) };
        assert!(v.is_finite(), "owner slot {} must be finite", i);
    }
}

#[test]
fn dog_scout_lock_slots_pass_through() {
    let mut sim = WasmWorldSim::new(2000.0, 2000.0);
    let ptr = sim.dog_buffer_ptr();

    unsafe {
        *ptr.add(DOG_BUF_DT) = 0.016;
        *ptr.add(DOG_BUF_DOG_X) = 100.0;
        *ptr.add(DOG_BUF_DOG_Y) = 100.0;
    }

    sim.step_dog_buffer();

    // Scout lock slots are AI outputs; when the dog is not scouting they must
    // be cleared (valid == 0) rather than aliasing other state.
    let valid = unsafe { *ptr.add(DOG_BUF_SCOUT_LOCK_VALID) };
    assert_eq!(valid, 0.0, "scout lock valid must be cleared when not scouting");

    // Seed inputs so UTIL_SCOUT_AHEAD wins the utility selection: off-leash,
    // owner moving, dog ahead of the owner, high curiosity/energy and low
    // stubbornness/loyalty.
    unsafe {
        *ptr.add(DOG_BUF_DT) = 0.016;
        *ptr.add(DOG_BUF_IS_ON_LEASH) = 0.0;
        *ptr.add(DOG_BUF_OWNER_IS_MOVING) = 1.0;
        *ptr.add(DOG_BUF_OWNER_HEADING) = 0.0;
        *ptr.add(DOG_BUF_OWNER_X) = 0.0;
        *ptr.add(DOG_BUF_OWNER_Y) = 0.0;
        *ptr.add(DOG_BUF_DOG_X) = 150.0;
        *ptr.add(DOG_BUF_DOG_Y) = 0.0;
        *ptr.add(DOG_BUF_CURIOSITY) = 0.9;
        *ptr.add(DOG_BUF_ENERGY) = 0.9;
        *ptr.add(DOG_BUF_STUBBORNNESS) = 0.1;
        *ptr.add(DOG_BUF_LOYALTY) = 0.1;
        *ptr.add(DOG_BUF_ACTIVE_UTILITY_ID) =
            dog_walker_core::dog_utility_ai::UTIL_SCOUT_AHEAD as f32;
    }
    sim.step_dog_buffer();

    // When scouting is active, the scout-lock state must be valid and the
    // heading must pass through `step_dog_buffer()` unchanged.
    let heading = unsafe { *ptr.add(DOG_BUF_SCOUT_LOCK_HEADING) };
    let valid = unsafe { *ptr.add(DOG_BUF_SCOUT_LOCK_VALID) };
    assert_eq!(valid, 1.0, "scout lock valid must be set while scouting");
    assert_eq!(heading, 0.0, "scout lock heading must pass through unchanged");

    // Rotating the owner heading must not alter the locked scout heading.
    unsafe {
        *ptr.add(DOG_BUF_DT) = 0.016;
        *ptr.add(DOG_BUF_OWNER_HEADING) = 0.5;
    }
    sim.step_dog_buffer();
    let heading_after = unsafe { *ptr.add(DOG_BUF_SCOUT_LOCK_HEADING) };
    let valid_after = unsafe { *ptr.add(DOG_BUF_SCOUT_LOCK_VALID) };
    assert_eq!(
        heading_after, 0.0,
        "scout lock heading must not follow owner heading rotation"
    );
    assert_eq!(valid_after, 1.0, "scout lock valid must remain set");
}

#[test]
fn dog_pack_play_missing_peer_ignored() {
    let mut sim = WasmWorldSim::new(2000.0, 2000.0);
    let ptr = sim.dog_buffer_ptr();

    // No peers available, but request pack play anyway.
    unsafe {
        *ptr.add(DOG_BUF_DT) = 0.016;
        *ptr.add(DOG_BUF_DOG_X) = 100.0;
        *ptr.add(DOG_BUF_DOG_Y) = 100.0;
        *ptr.add(DOG_BUF_PEER_COUNT) = 0.0;
        *ptr.add(DOG_BUF_COMMAND_FLAGS) = DOG_CMD_PACK_PLAY_START as f32;
    }

    let mut started = false;
    for _ in 0..120 {
        unsafe {
            *ptr.add(DOG_BUF_DT) = 0.016;
        }
        sim.step_dog_buffer();
        let events = unsafe { *ptr.add(DOG_BUF_EVENT_BITMASK) } as u32;
        if events & DOG_EVENT_PACK_PLAY_STARTED != 0 {
            started = true;
        }
    }

    let pack_state = unsafe { *ptr.add(DOG_BUF_PACK_PLAY_STATE) };
    assert_eq!(
        pack_state, 0.0,
        "pack play state must remain idle when no peer is available"
    );
    assert!(
        !started,
        "DOG_EVENT_PACK_PLAY_STARTED must not fire without a peer"
    );
}

#[test]
fn dog_pack_play_broken_fires_exactly_once() {
    let mut sim = WasmWorldSim::new(2000.0, 2000.0);
    let ptr = sim.dog_buffer_ptr();

    // Seed a nearby peer and start pack play.
    unsafe {
        *ptr.add(DOG_BUF_DT) = 0.016;
        *ptr.add(DOG_BUF_DOG_X) = 100.0;
        *ptr.add(DOG_BUF_DOG_Y) = 100.0;
        *ptr.add(DOG_BUF_PEER_COUNT) = 1.0;
        *ptr.add(DOG_BUF_PEER0_X) = 140.0;
        *ptr.add(DOG_BUF_PEER0_Y) = 100.0;
        *ptr.add(DOG_BUF_COMMAND_FLAGS) = DOG_CMD_PACK_PLAY_START as f32;
    }

    let mut started = false;
    for _ in 0..300 {
        unsafe {
            *ptr.add(DOG_BUF_DT) = 0.016;
        }
        sim.step_dog_buffer();
        let events = unsafe { *ptr.add(DOG_BUF_EVENT_BITMASK) } as u32;
        if events & DOG_EVENT_PACK_PLAY_STARTED != 0 {
            started = true;
            break;
        }
    }
    assert!(started, "pack play must start before it can break");

    // Request a break and count BROKEN emissions.
    unsafe {
        *ptr.add(DOG_BUF_COMMAND_FLAGS) = DOG_CMD_PACK_PLAY_BREAK as f32;
    }
    let mut broken_count = 0;
    for _ in 0..300 {
        unsafe {
            *ptr.add(DOG_BUF_DT) = 0.016;
        }
        sim.step_dog_buffer();
        let events = unsafe { *ptr.add(DOG_BUF_EVENT_BITMASK) } as u32;
        if events & DOG_EVENT_PACK_PLAY_BROKEN != 0 {
            broken_count += 1;
        }
    }
    assert_eq!(
        broken_count, 1,
        "DOG_EVENT_PACK_PLAY_BROKEN must fire exactly once"
    );
}
