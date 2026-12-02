//! Contract parity tests for the Wave 0 dog/owner ABI additions.

use dog_walker_core::dog_contract::*;
use dog_walker_core::owner_sim::{WarpGate, MAX_OWNER_WARP_GATES};

#[test]
fn dog_buffer_len_is_128() {
    assert_eq!(DOG_SIM_BUFFER_LEN, 128);
    assert_eq!(DOG_SIM_BUFFER_BYTES, 512);
    assert_eq!(
        core::mem::size_of::<dog_walker_core::dog_contract::DogSimBuffer>(),
        512
    );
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
    // PlayBow/PackPlay are appended after the preserved legacy ids
    // (Zoomies=6, Rest=7, Stray=8, Recall=9, Bark=10, Sniff=11).
    assert_eq!(DogStateId::PlayBow as u32, 12);
    assert_eq!(DogStateId::PackPlay as u32, 13);
    assert_eq!(DOG_STATE_PLAY_BOW, 12);
    assert_eq!(DOG_STATE_PACK_PLAY, 13);
    // Preserved legacy ids.
    assert_eq!(DogStateId::Poop as u32, 3);
    assert_eq!(DogStateId::Social as u32, 5);
    assert_eq!(DogStateId::Zoomies as u32, 6);
    assert_eq!(DogStateId::Rest as u32, 7);
    assert_eq!(DogStateId::Stray as u32, 8);
    assert_eq!(DogStateId::Recall as u32, 9);
    assert_eq!(DogStateId::Bark as u32, 10);
    assert_eq!(DogStateId::Sniff as u32, 11);
}

#[test]
fn pack_play_event_bits() {
    assert_eq!(DOG_EVENT_PACK_PLAY_STARTED, 1 << 26);
    assert_eq!(DOG_EVENT_PACK_PLAY_BROKEN, 1 << 27);
    assert_eq!(
        DOG_EVENT_PACK_PLAY_STARTED & DOG_EVENT_PACK_PLAY_BROKEN,
        0,
        "pack-play event bits must not overlap"
    );
}

#[test]
fn pack_play_event_bits_disjoint_from_all_existing_events() {
    // Every existing DOG_EVENT_* bit (legacy + command-authority) must be
    // disjoint from the two new pack-play bits.
    let existing: &[(&str, u32)] = &[
        ("DOG_EVENT_POOP_DROPPED", DOG_EVENT_POOP_DROPPED),
        ("DOG_EVENT_BARK_TRIGGERED", DOG_EVENT_BARK_TRIGGERED),
        ("DOG_EVENT_GALLOP_PUFF", DOG_EVENT_GALLOP_PUFF),
        ("DOG_EVENT_SCENT_DEPOSITED", DOG_EVENT_SCENT_DEPOSITED),
        ("DOG_EVENT_WHINE_AUDIO", DOG_EVENT_WHINE_AUDIO),
        ("DOG_EVENT_PANT_AUDIO", DOG_EVENT_PANT_AUDIO),
        ("DOG_EVENT_SNIFF_AUDIO", DOG_EVENT_SNIFF_AUDIO),
        ("DOG_EVENT_BALL_GRABBED", DOG_EVENT_BALL_GRABBED),
        ("DOG_EVENT_BALL_HANDOFF", DOG_EVENT_BALL_HANDOFF),
        ("DOG_EVENT_STICK_PICKED_UP", DOG_EVENT_STICK_PICKED_UP),
        ("DOG_EVENT_STRAY_TRIGGERED", DOG_EVENT_STRAY_TRIGGERED),
        ("DOG_EVENT_STRAY_RESOLVED", DOG_EVENT_STRAY_RESOLVED),
        ("DOG_EVENT_HEARTS_SPAWNED", DOG_EVENT_HEARTS_SPAWNED),
        ("DOG_EVENT_LEASH_TAUT", DOG_EVENT_LEASH_TAUT),
        ("DOG_EVENT_LEASH_SLACK", DOG_EVENT_LEASH_SLACK),
        ("DOG_EVENT_WHISTLE_RECALL_STARTED", DOG_EVENT_WHISTLE_RECALL_STARTED),
        ("DOG_EVENT_TRANSITION_STATE_CHANGED", DOG_EVENT_TRANSITION_STATE_CHANGED),
        ("DOG_EVENT_PET_ACCEPTED", DOG_EVENT_PET_ACCEPTED),
        ("DOG_EVENT_PRAISE_ACCEPTED", DOG_EVENT_PRAISE_ACCEPTED),
        ("DOG_EVENT_BARK", DOG_EVENT_BARK),
        ("DOG_EVENT_ZOOMIES_STARTED", DOG_EVENT_ZOOMIES_STARTED),
        ("DOG_EVENT_FETCH_STARTED", DOG_EVENT_FETCH_STARTED),
        ("DOG_EVENT_RECALL_ARRIVED", DOG_EVENT_RECALL_ARRIVED),
        ("DOG_EVENT_FETCH_COMPLETED", DOG_EVENT_FETCH_COMPLETED),
        ("DOG_EVENT_SUNNY_ROLL_STARTED", DOG_EVENT_SUNNY_ROLL_STARTED),
        ("DOG_EVENT_SUNNY_ROLL_FINISHED", DOG_EVENT_SUNNY_ROLL_FINISHED),
        ("DOG_EVENT_NEED_HUNGRY", DOG_EVENT_NEED_HUNGRY),
        ("DOG_EVENT_NEED_GROOMING", DOG_EVENT_NEED_GROOMING),
        ("DOG_EVENT_COMMAND_REJECTED", DOG_EVENT_COMMAND_REJECTED),
        ("DOG_EVENT_NEED_TIRED", DOG_EVENT_NEED_TIRED),
    ];
    for (name, bit) in existing {
        assert_eq!(
            DOG_EVENT_PACK_PLAY_STARTED & bit,
            0,
            "DOG_EVENT_PACK_PLAY_STARTED must be disjoint from {}",
            name
        );
        assert_eq!(
            DOG_EVENT_PACK_PLAY_BROKEN & bit,
            0,
            "DOG_EVENT_PACK_PLAY_BROKEN must be disjoint from {}",
            name
        );
    }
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
    assert_eq!(sim.owner_warp_gate_count(), 1);
    {
        let gates = sim.owner_warp_gates();
        assert_eq!(gates.len(), 1);
        assert_eq!(gates[0].id, 1);
        assert_eq!(gates[0].target_zone_id, 2);
        assert_eq!(gates[0].x, 100.0);
        assert_eq!(gates[0].y, 200.0);
        assert_eq!(gates[0].radius, 30.0);
    }

    // Valid two gates.
    let ok = sim.set_owner_warp_gates(&[
        1.0, 2.0, 100.0, 200.0, 30.0, //
        3.0, 4.0, 300.0, 400.0, 25.0,
    ]);
    assert_eq!(ok, 2);
    assert_eq!(sim.owner_warp_gate_count(), 2);
    {
        let gates = sim.owner_warp_gates();
        assert_eq!(gates.len(), 2);
        assert_eq!(gates[0].id, 1);
        assert_eq!(gates[0].target_zone_id, 2);
        assert_eq!(gates[0].x, 100.0);
        assert_eq!(gates[0].y, 200.0);
        assert_eq!(gates[0].radius, 30.0);
        assert_eq!(gates[1].id, 3);
        assert_eq!(gates[1].target_zone_id, 4);
        assert_eq!(gates[1].x, 300.0);
        assert_eq!(gates[1].y, 400.0);
        assert_eq!(gates[1].radius, 25.0);
    }

    // Bad length (not a multiple of 5) clears and returns 0.
    assert_eq!(sim.set_owner_warp_gates(&[1.0, 2.0, 3.0]), 0);
    assert_eq!(sim.owner_warp_gate_count(), 0);
    assert!(sim
        .owner_warp_gates()
        .iter()
        .all(|g| g.id == 0 && g.target_zone_id == 0 && g.x == 0.0 && g.y == 0.0 && g.radius == 0.0));

    // Non-finite x clears and returns 0.
    assert_eq!(
        sim.set_owner_warp_gates(&[1.0, 2.0, f32::NAN, 200.0, 30.0]),
        0
    );
    assert_eq!(sim.owner_warp_gate_count(), 0);
    assert!(sim
        .owner_warp_gates()
        .iter()
        .all(|g| g.id == 0 && g.target_zone_id == 0 && g.x == 0.0 && g.y == 0.0 && g.radius == 0.0));

    // Non-positive radius clears and returns 0.
    assert_eq!(sim.set_owner_warp_gates(&[1.0, 2.0, 100.0, 200.0, 0.0]), 0);
    assert_eq!(sim.owner_warp_gate_count(), 0);
    assert!(sim
        .owner_warp_gates()
        .iter()
        .all(|g| g.id == 0 && g.target_zone_id == 0 && g.x == 0.0 && g.y == 0.0 && g.radius == 0.0));

    // Out-of-range id clears and returns 0.
    assert_eq!(
        sim.set_owner_warp_gates(&[70000.0, 2.0, 100.0, 200.0, 30.0]),
        0
    );
    assert_eq!(sim.owner_warp_gate_count(), 0);
    assert!(sim
        .owner_warp_gates()
        .iter()
        .all(|g| g.id == 0 && g.target_zone_id == 0 && g.x == 0.0 && g.y == 0.0 && g.radius == 0.0));

    // Non-integer id clears and returns 0.
    assert_eq!(
        sim.set_owner_warp_gates(&[1.5, 2.0, 100.0, 200.0, 30.0]),
        0
    );
    assert_eq!(sim.owner_warp_gate_count(), 0);
    assert!(sim
        .owner_warp_gates()
        .iter()
        .all(|g| g.id == 0 && g.target_zone_id == 0 && g.x == 0.0 && g.y == 0.0 && g.radius == 0.0));

    // More than MAX_OWNER_WARP_GATES gates clears and returns 0.
    let mut too_many = Vec::new();
    for i in 0..(MAX_OWNER_WARP_GATES + 1) {
        too_many.extend_from_slice(&[i as f32, 0.0, 10.0, 10.0, 5.0]);
    }
    assert_eq!(sim.set_owner_warp_gates(&too_many), 0);
    assert_eq!(sim.owner_warp_gate_count(), 0);
    assert!(sim
        .owner_warp_gates()
        .iter()
        .all(|g| g.id == 0 && g.target_zone_id == 0 && g.x == 0.0 && g.y == 0.0 && g.radius == 0.0));
}

#[test]
fn set_owner_warp_gates_empty_input_clears() {
    use dog_walker_core::WasmWorldSim;

    let mut sim = WasmWorldSim::new(2000.0, 2000.0);
    // Seed a valid gate first.
    assert_eq!(sim.set_owner_warp_gates(&[1.0, 2.0, 100.0, 200.0, 30.0]), 1);
    // Empty input must clear and return 0.
    assert_eq!(sim.set_owner_warp_gates(&[]), 0);
    assert_eq!(sim.owner_warp_gate_count(), 0);
    assert!(sim
        .owner_warp_gates()
        .iter()
        .all(|g| g.id == 0 && g.target_zone_id == 0 && g.x == 0.0 && g.y == 0.0 && g.radius == 0.0));
    // A subsequent valid set must succeed (proves count was reset).
    assert_eq!(sim.set_owner_warp_gates(&[3.0, 4.0, 50.0, 60.0, 10.0]), 1);
}

#[test]
fn set_owner_warp_gates_max_32_valid() {
    use dog_walker_core::WasmWorldSim;

    let mut sim = WasmWorldSim::new(2000.0, 2000.0);
    let mut packed = Vec::new();
    for i in 0..MAX_OWNER_WARP_GATES {
        packed.extend_from_slice(&[i as f32, (i + 1) as f32, 10.0, 20.0, 5.0]);
    }
    assert_eq!(sim.set_owner_warp_gates(&packed), MAX_OWNER_WARP_GATES as u32);
    assert_eq!(sim.owner_warp_gate_count(), MAX_OWNER_WARP_GATES);
    let gates = sim.owner_warp_gates();
    assert_eq!(gates.len(), MAX_OWNER_WARP_GATES);
    for (i, gate) in gates.iter().enumerate() {
        assert_eq!(gate.id, i as u16, "gate {} id mismatch", i);
        assert_eq!(gate.target_zone_id, (i + 1) as u16, "gate {} target_zone_id mismatch", i);
        assert_eq!(gate.x, 10.0, "gate {} x mismatch", i);
        assert_eq!(gate.y, 20.0, "gate {} y mismatch", i);
        assert_eq!(gate.radius, 5.0, "gate {} radius mismatch", i);
    }
}

#[test]
fn set_owner_warp_gates_invalid_target_zone_id_clears() {
    use dog_walker_core::WasmWorldSim;

    let mut sim = WasmWorldSim::new(2000.0, 2000.0);
    // Seed a valid gate.
    assert_eq!(sim.set_owner_warp_gates(&[1.0, 2.0, 100.0, 200.0, 30.0]), 1);
    // Invalid target_zone_id (non-integer) must clear and return 0.
    assert_eq!(
        sim.set_owner_warp_gates(&[1.0, 2.5, 100.0, 200.0, 30.0]),
        0
    );
    // Invalid target_zone_id (out of range) must clear and return 0.
    assert_eq!(
        sim.set_owner_warp_gates(&[1.0, 70000.0, 100.0, 200.0, 30.0]),
        0
    );
    // After clearing, a valid set must succeed.
    assert_eq!(sim.set_owner_warp_gates(&[5.0, 6.0, 10.0, 20.0, 5.0]), 1);
}
