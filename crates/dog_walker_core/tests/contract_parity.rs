//! Contract parity tests for the Wave 0 dog/owner ABI additions.

use dog_walker_core::dog_contract::*;
use dog_walker_core::owner_sim::{WarpGate, MAX_OWNER_WARP_GATES};

#[test]
fn dog_buffer_len_is_128() {
    assert_eq!(DOG_SIM_BUFFER_LEN, 128);
    assert_eq!(DOG_SIM_BUFFER_BYTES, 512);
}

#[test]
fn pack_play_and_scout_lock_slots_are_non_aliasing() {
    let slots = [
        DOG_BUF_PACK_PLAY_STATE,
        DOG_BUF_PACK_PLAY_TIMER,
        DOG_BUF_PACK_PLAY_PARTNER_ID,
        DOG_BUF_SCOUT_LOCK_HEADING,
        DOG_BUF_SCOUT_LOCK_VALID,
    ];
    assert_eq!(slots, [96, 97, 98, 99, 100]);
    for (i, a) in slots.iter().enumerate() {
        for b in slots.iter().skip(i + 1) {
            assert_ne!(a, b, "slots 96..=100 must not alias");
        }
    }
}

#[test]
fn dog_state_ids_play_bow_and_pack_play() {
    assert_eq!(DogStateId::PlayBow as u32, 6);
    assert_eq!(DogStateId::PackPlay as u32, 7);
    assert_eq!(DOG_STATE_PLAY_BOW, 6);
    assert_eq!(DOG_STATE_PACK_PLAY, 7);
    // Preserved legacy ids.
    assert_eq!(DogStateId::Poop as u32, 3);
    assert_eq!(DogStateId::Social as u32, 5);
}

#[test]
fn pack_play_event_bits() {
    assert_eq!(DOG_EVENT_PACK_PLAY_STARTED, 1 << 26);
    assert_eq!(DOG_EVENT_PACK_PLAY_BROKEN, 1 << 27);
    assert_ne!(
        DOG_EVENT_PACK_PLAY_STARTED & DOG_EVENT_PACK_PLAY_BROKEN,
        0,
        "pack-play event bits must not overlap"
    );
}

#[test]
fn warp_gate_layout_and_max() {
    assert_eq!(core::mem::size_of::<WarpGate>(), 16);
    assert_eq!(MAX_OWNER_WARP_GATES, 32);
}

#[test]
fn set_owner_warp_gates_validation() {
    use dog_walker_core::WasmWorldSim;

    let mut sim = WasmWorldSim::new(2000.0, 2000.0);

    // Valid single gate.
    let ok = sim.set_owner_warp_gates(&[1.0, 2.0, 100.0, 200.0, 30.0]);
    assert_eq!(ok, 1);

    // Valid two gates.
    let ok = sim.set_owner_warp_gates(&[
        1.0, 2.0, 100.0, 200.0, 30.0, //
        3.0, 4.0, 300.0, 400.0, 25.0,
    ]);
    assert_eq!(ok, 2);

    // Bad length (not a multiple of 5) clears and returns 0.
    assert_eq!(sim.set_owner_warp_gates(&[1.0, 2.0, 3.0]), 0);

    // Non-finite x clears and returns 0.
    assert_eq!(
        sim.set_owner_warp_gates(&[1.0, 2.0, f32::NAN, 200.0, 30.0]),
        0
    );

    // Non-positive radius clears and returns 0.
    assert_eq!(sim.set_owner_warp_gates(&[1.0, 2.0, 100.0, 200.0, 0.0]), 0);

    // Out-of-range id clears and returns 0.
    assert_eq!(
        sim.set_owner_warp_gates(&[70000.0, 2.0, 100.0, 200.0, 30.0]),
        0
    );

    // Non-integer id clears and returns 0.
    assert_eq!(
        sim.set_owner_warp_gates(&[1.5, 2.0, 100.0, 200.0, 30.0]),
        0
    );

    // More than MAX_OWNER_WARP_GATES gates clears and returns 0.
    let mut too_many = Vec::new();
    for i in 0..(MAX_OWNER_WARP_GATES + 1) {
        too_many.extend_from_slice(&[i as f32, 0.0, 10.0, 10.0, 5.0]);
    }
    assert_eq!(sim.set_owner_warp_gates(&too_many), 0);
}
