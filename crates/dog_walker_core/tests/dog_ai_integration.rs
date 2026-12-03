//! Integration tests exercising the utility AI (`step_utility_ai`) together
//! with the command-authority state machine (`step_dog_utility_ai`).

use dog_walker_core::collision::WorldObstacle;
use dog_walker_core::dog_contract::*;
use dog_walker_core::dog_utility_ai::*;
use dog_walker_core::WasmWorldSim;

fn blank() -> DogSimBuffer {
    DogSimBuffer {
        slots: [0.0; DOG_SIM_BUFFER_LEN],
    }
}

fn off_leash() -> DiscreteCombo {
    DiscreteCombo {
        is_on_leash: false,
        is_pooping: false,
        has_need: false,
        has_ball: false,
        is_recalled: false,
    }
}

fn traits(curiosity: f32, energy: f32, stubbornness: f32, loyalty: f32) -> PersonalityTraits {
    PersonalityTraits {
        curiosity,
        energy,
        stubbornness,
        loyalty,
    }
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

#[test]
fn dog_ai_poop_lifecycle_drops_exactly_once() {
    let obstacles: [WorldObstacle; 0] = [];
    let mut buf = blank();
    buf.slots[DOG_BUF_RNG_SEED] = 12345.0;
    buf.slots[DOG_BUF_NEXT_POOP_TIME] = 150.0;
    buf.slots[DOG_BUF_POOP_TIMER] = 149.99;

    let mut drops = 0u32;
    let mut entered = false;
    for _ in 0..400 {
        let out = step_utility_ai(&mut buf, &obstacles, off_leash(), 0.1);
        if buf.slots[DOG_BUF_DOG_STATE_ID] as u32 == DogStateId::Poop as u32 {
            entered = true;
        }
        if out.events & DOG_EVENT_POOP_DROPPED != 0 {
            drops += 1;
        }
        if entered && buf.slots[DOG_BUF_DOG_STATE_ID] as u32 != DogStateId::Poop as u32 {
            break;
        }
    }

    assert!(entered, "dog must enter the Poop state");
    assert_eq!(drops, 1, "DOG_EVENT_POOP_DROPPED must fire exactly once");
    assert_eq!(buf.slots[DOG_BUF_POOP_TIMER], 0.0);
    let next = buf.slots[DOG_BUF_NEXT_POOP_TIME];
    assert!(
        next >= 150.0 && next < 240.0,
        "next poop time out of range: {}",
        next
    );
}

#[test]
fn dog_ai_play_bow_pack_play_and_break() {
    let obstacles: [WorldObstacle; 0] = [];
    let ctx = ai_context(&obstacles);
    let mut buf = blank();
    buf.slots[DOG_BUF_PEER_COUNT] = 1.0;
    buf.slots[DOG_BUF_PEER0_X] = 30.0;
    buf.slots[DOG_BUF_PEER0_Y] = 0.0;
    buf.slots[DOG_BUF_COMMAND_FLAGS] = DOG_CMD_PACK_PLAY_START as f32;

    let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);
    assert_eq!(
        buf.slots[DOG_BUF_PACK_PLAY_STATE] as u32,
        PackPlayStateId::PlayBow as u32
    );
    assert_eq!(events & DOG_EVENT_PACK_PLAY_STARTED, 0);
    assert_eq!(buf.slots[DOG_BUF_PACK_PLAY_PARTNER_ID], 1.0);

    let events = step_dog_utility_ai(&mut buf, &ctx, PACK_PLAY_BOW_DURATION_S);
    assert_ne!(events & DOG_EVENT_PACK_PLAY_STARTED, 0);
    assert_eq!(
        buf.slots[DOG_BUF_PACK_PLAY_STATE] as u32,
        PackPlayStateId::PackPlay as u32
    );

    buf.slots[DOG_BUF_COMMAND_FLAGS] = DOG_CMD_PACK_PLAY_BREAK as f32;
    let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);
    assert_ne!(events & DOG_EVENT_PACK_PLAY_BROKEN, 0);
    assert_eq!(
        buf.slots[DOG_BUF_PACK_PLAY_STATE] as u32,
        PackPlayStateId::None as u32
    );

    let events = step_dog_utility_ai(&mut buf, &ctx, 0.016);
    assert_eq!(events & DOG_EVENT_PACK_PLAY_BROKEN, 0);
}

#[test]
fn dog_ai_pack_orbit_radius_and_berth() {
    let obstacles: [WorldObstacle; 0] = [];
    let mut buf = blank();
    buf.slots[DOG_BUF_PEER_COUNT] = 1.0;
    buf.slots[DOG_BUF_PEER0_X] = 0.0;
    buf.slots[DOG_BUF_PEER0_Y] = 0.0;
    buf.slots[DOG_BUF_PACK_PLAY_PARTNER_ID] = 1.0;

    // Berth steering: a dog inside 32px must be pushed straight out.
    buf.slots[DOG_BUF_DOG_X] = 20.0;
    buf.slots[DOG_BUF_DOG_Y] = 0.0;
    let input = UtilityInput {
        buffer: &buf,
        combo: off_leash(),
        traits: traits(0.5, 0.5, 0.5, 0.5),
        obstacles: &obstacles,
    };
    let (sx, _sy) = compute_steering(&input, UTIL_PACK_PLAY);
    assert!(sx > 0.0, "berth steering must push outward, got {}", sx);

    // Orbit converges to ~42px and never dips below the 32px berth.
    let mut px = 40.0f32;
    let mut py = 0.0f32;
    let dt = 0.016f32;
    let mut min_sep = f32::INFINITY;
    for _ in 0..3000 {
        buf.slots[DOG_BUF_DOG_X] = px;
        buf.slots[DOG_BUF_DOG_Y] = py;
        let input = UtilityInput {
            buffer: &buf,
            combo: off_leash(),
            traits: traits(0.5, 0.5, 0.5, 0.5),
            obstacles: &obstacles,
        };
        let (sx, sy) = compute_steering(&input, UTIL_PACK_PLAY);
        px += sx * 155.0 * dt;
        py += sy * 155.0 * dt;
        let sep = (px * px + py * py).sqrt();
        min_sep = min_sep.min(sep);
    }

    let final_sep = (px * px + py * py).sqrt();
    assert!(
        min_sep >= PACK_PLAY_PEER_SEPARATION_PX - 0.5,
        "peer berth violated: {}",
        min_sep
    );
    assert!(
        (final_sep - PACK_PLAY_ORBIT_RADIUS_PX).abs() <= 6.0,
        "orbit radius {}",
        final_sep
    );
}

#[test]
fn dog_ai_owner_standoff_and_check_in_completion() {
    let obstacles: [WorldObstacle; 0] = [];

    // Off-leash heel from inside the berth must produce a non-zero stand-off
    // steering response (the target is always on the 42px ring).
    let mut buf = blank();
    buf.slots[DOG_BUF_OWNER_X] = 100.0;
    buf.slots[DOG_BUF_OWNER_Y] = 100.0;
    buf.slots[DOG_BUF_DOG_X] = 105.0;
    buf.slots[DOG_BUF_DOG_Y] = 100.0;
    let input = UtilityInput {
        buffer: &buf,
        combo: off_leash(),
        traits: traits(0.1, 0.1, 0.1, 0.9),
        obstacles: &obstacles,
    };
    let (sx, sy) = compute_steering(&input, UTIL_HEEL_FOLLOW);
    assert!(
        sx.hypot(sy) > 1e-3,
        "off-leash heel must apply a stand-off force"
    );

    // A check-in arriving within 48px completes into the SNIFF_ROAM pause.
    let mut buf = blank();
    buf.slots[DOG_BUF_OWNER_X] = 100.0;
    buf.slots[DOG_BUF_OWNER_Y] = 100.0;
    buf.slots[DOG_BUF_DOG_X] = 142.0; // exactly 42px from the owner
    buf.slots[DOG_BUF_DOG_Y] = 100.0;
    // Invalid camera rect => openness proxy is 0, keeping roam/zoomies low so
    // check-in wins selection deterministically.
    buf.slots[DOG_BUF_CAM_ACTIVE] = 1.0;
    buf.slots[DOG_BUF_CURIOSITY] = 0.1;
    buf.slots[DOG_BUF_ENERGY] = 0.5;
    buf.slots[DOG_BUF_STUBBORNNESS] = 0.1;
    buf.slots[DOG_BUF_LOYALTY] = 0.9;

    let out = step_utility_ai(&mut buf, &obstacles, off_leash(), 0.016);
    assert_eq!(out.active_utility_id, UTIL_LAG_AND_SNIFF);
    assert_eq!(
        buf.slots[DOG_BUF_DOG_STATE_ID] as u32,
        DogStateId::Sniff as u32
    );
    assert!(
        (buf.slots[DOG_BUF_ROAM_MICROPAUSE_TIMER] - CHECK_IN_SNIFF_ROAM_DURATION_S).abs() < 1e-6
    );
}

#[test]
fn dog_ai_scout_lock_and_turn_rate_clamp() {
    let obstacles: [WorldObstacle; 0] = [];

    // Locked scout heading must not swing when the live owner heading changes.
    let make = |heading: f32| {
        let mut b = blank();
        b.slots[DOG_BUF_OWNER_X] = 100.0;
        b.slots[DOG_BUF_OWNER_Y] = 100.0;
        b.slots[DOG_BUF_DOG_X] = 100.0;
        b.slots[DOG_BUF_DOG_Y] = 100.0;
        b.slots[DOG_BUF_OWNER_HEADING] = heading;
        b.slots[DOG_BUF_SCOUT_LOCK_VALID] = 1.0;
        b.slots[DOG_BUF_SCOUT_LOCK_HEADING] = 0.0;
        b
    };
    let b1 = make(0.0);
    let b2 = make(core::f32::consts::PI);
    let i1 = UtilityInput {
        buffer: &b1,
        combo: off_leash(),
        traits: traits(0.5, 0.5, 0.5, 0.5),
        obstacles: &obstacles,
    };
    let i2 = UtilityInput {
        buffer: &b2,
        combo: off_leash(),
        traits: traits(0.5, 0.5, 0.5, 0.5),
        obstacles: &obstacles,
    };
    let s1 = compute_steering(&i1, UTIL_SCOUT_AHEAD);
    let s2 = compute_steering(&i2, UTIL_SCOUT_AHEAD);
    assert!((s1.0 - s2.0).abs() < 1e-4 && (s1.1 - s2.1).abs() < 1e-4);

    // Whistle-recall from a facing-away heading must clamp the angle change to
    // MAX_DOG_TURN_RATE * dt. Drive the command-authority state machine first
    // so the whistle transition is processed, then re-arm the whistle so the
    // utility AI selects recall on the steering tick.
    let mut buf = blank();
    buf.slots[DOG_BUF_DOG_X] = 0.0;
    buf.slots[DOG_BUF_DOG_Y] = 0.0;
    buf.slots[DOG_BUF_DOG_ANGLE] = core::f32::consts::PI;
    buf.slots[DOG_BUF_OWNER_X] = 100.0;
    buf.slots[DOG_BUF_OWNER_Y] = 0.0;
    buf.slots[DOG_BUF_CMD_WHISTLE_RECALL] = 1.0;
    let dt = 0.1f32;

    let mut ctx = ai_context(&obstacles);
    ctx.owner_x = 100.0;
    ctx.owner_y = 0.0;
    let _ = step_dog_utility_ai(&mut buf, &ctx, dt);
    assert_eq!(
        buf.slots[DOG_BUF_DOG_STATE_ID] as u32,
        DogStateId::Recall as u32
    );

    // Command flags are cleared by the state machine; re-arm for the steering
    // tick so the utility AI selects recall.
    buf.slots[DOG_BUF_CMD_WHISTLE_RECALL] = 1.0;
    let before = buf.slots[DOG_BUF_DOG_ANGLE];
    let out = step_utility_ai(&mut buf, &obstacles, off_leash(), dt);
    assert_eq!(out.active_utility_id, UTIL_RECALL);
    let after = buf.slots[DOG_BUF_DOG_ANGLE];
    let delta = (after - before).abs();
    assert!(
        delta <= MAX_DOG_TURN_RATE * dt + 1e-3,
        "angle delta {} exceeds clamp",
        delta
    );
}

#[test]
fn dog_ai_owner_berth_holds_distance_for_heel_and_check_in() {
    let obstacles: [WorldObstacle; 0] = [];
    let (owner_x, owner_y) = (200.0f32, 200.0f32);
    let dt = 0.016f32;
    let speed = 150.0f32;

    for util in [UTIL_HEEL_FOLLOW, UTIL_CHECK_IN] {
        let mut buf = blank();
        buf.slots[DOG_BUF_OWNER_X] = owner_x;
        buf.slots[DOG_BUF_OWNER_Y] = owner_y;
        // Start well outside the berth and walk in toward the owner.
        let mut px = owner_x + 100.0;
        let mut py = owner_y;
        for _ in 0..1200 {
            buf.slots[DOG_BUF_DOG_X] = px;
            buf.slots[DOG_BUF_DOG_Y] = py;
            let input = UtilityInput {
                buffer: &buf,
                combo: off_leash(),
                traits: traits(0.5, 0.5, 0.5, 0.9),
                obstacles: &obstacles,
            };
            let (sx, sy) = compute_steering(&input, util);
            px += sx * speed * dt;
            py += sy * speed * dt;
            let dist = ((px - owner_x).powi(2) + (py - owner_y).powi(2)).sqrt();
            assert!(
                dist >= 36.0,
                "owner berth violated for utility {}: distance {}",
                util,
                dist
            );
        }
    }
}

#[test]
fn dog_ai_pack_play_tangential_speed_capped() {
    let obstacles: [WorldObstacle; 0] = [];
    let mut buf = blank();
    buf.slots[DOG_BUF_PEER_COUNT] = 1.0;
    buf.slots[DOG_BUF_PEER0_X] = 0.0;
    buf.slots[DOG_BUF_PEER0_Y] = 0.0;
    buf.slots[DOG_BUF_PACK_PLAY_STATE] = PackPlayStateId::PackPlay as u32 as f32;
    buf.slots[DOG_BUF_PACK_PLAY_PARTNER_ID] = 1.0;
    buf.slots[DOG_BUF_DOG_STATE_ID] = DogStateId::PackPlay as u32 as f32;
    buf.slots[DOG_BUF_DOG_X] = 40.0;
    buf.slots[DOG_BUF_DOG_Y] = 0.0;

    let ctx = ai_context(&obstacles);
    let dt = 0.016f32;
    for _ in 0..600 {
        let _ = step_dog_utility_ai(&mut buf, &ctx, dt);
        let vx = buf.slots[DOG_BUF_DOG_VX];
        let vy = buf.slots[DOG_BUF_DOG_VY];
        let dx = buf.slots[DOG_BUF_DOG_X] - buf.slots[DOG_BUF_PEER0_X];
        let dy = buf.slots[DOG_BUF_DOG_Y] - buf.slots[DOG_BUF_PEER0_Y];
        let dist = (dx * dx + dy * dy).sqrt();
        if dist > 1e-4 {
            let ux = dx / dist;
            let uy = dy / dist;
            // Tangential component = velocity minus its radial projection.
            let radial = vx * ux + vy * uy;
            let tx = vx - radial * ux;
            let ty = vy - radial * uy;
            let tangential = (tx * tx + ty * ty).sqrt();
            assert!(
                tangential <= 62.0,
                "tangential speed {} exceeds cap",
                tangential
            );
        }
        buf.slots[DOG_BUF_DOG_X] += vx * dt;
        buf.slots[DOG_BUF_DOG_Y] += vy * dt;
    }
}

#[test]
fn dog_ai_full_step_buffer_stray_triggers_once_and_resolves_once() {
    // Drive the exact Wasm-exported entrypoint (`WasmWorldSim::step_dog_buffer`)
    // end to end. `step_dog_buffer` returns `()`, so events are read back from
    // the shared buffer via `read_event_bitmask`.
    let mut sim = WasmWorldSim::new(2000.0, 2000.0);
    let dt = 0.1f32;

    // Off-leash dog with default curiosity (0.5) near the owner.
    {
        let buf = sim.dog_buffer_mut();
        buf.slots[DOG_BUF_DT] = dt;
        buf.slots[DOG_BUF_IS_ON_LEASH] = 0.0;
        buf.slots[DOG_BUF_CURIOSITY] = 0.5;
        buf.slots[DOG_BUF_ENERGY] = 0.5;
        buf.slots[DOG_BUF_STUBBORNNESS] = 0.5;
        buf.slots[DOG_BUF_LOYALTY] = 0.5;
        buf.slots[DOG_BUF_OWNER_X] = 1000.0;
        buf.slots[DOG_BUF_OWNER_Y] = 1000.0;
        // Start the dog just outside the attended radius (40px) so the
        // unattended stray timer accumulates from frame 1, then let roam
        // carry it past the 120px trigger distance.
        buf.slots[DOG_BUF_DOG_X] = 1060.0;
        buf.slots[DOG_BUF_DOG_Y] = 1000.0;
        // Pre-accumulate unattended time so roam pressure is already at the
        // threshold; the dog still must physically cross 120px to trigger.
        buf.slots[DOG_BUF_STRAY_CHECK_TIMER] = 10.0;
        buf.slots[DOG_BUF_NOW_SEC] = 10.0;
        buf.slots[DOG_BUF_RNG_SEED] = 12345.0;
    }

    // Phase 1: run until the dog wanders past 120px and runs off. The trigger
    // must fire exactly once and the Stray state must persist across frames.
    let mut trigger_count = 0u32;
    let mut triggered = false;
    for _ in 0..4000 {
        sim.dog_buffer_mut().slots[DOG_BUF_NOW_SEC] += dt;
        sim.step_dog_buffer();
        let events = read_event_bitmask(sim.dog_buffer());
        if events & DOG_EVENT_STRAY_TRIGGERED != 0 {
            trigger_count += 1;
            triggered = true;
        }
        if triggered {
            break;
        }
    }
    assert!(triggered, "default-curiosity dog must run off via step_dog_buffer");
    assert_eq!(trigger_count, 1, "stray trigger must fire exactly once");
    assert_eq!(
        sim.dog_buffer().slots[DOG_BUF_DOG_STATE_ID] as u32,
        DogStateId::Stray as u32
    );

    // Stray state must be preserved across many subsequent frames and must
    // never re-trigger while the dog stays away from the owner.
    for _ in 0..200 {
        sim.dog_buffer_mut().slots[DOG_BUF_NOW_SEC] += dt;
        sim.step_dog_buffer();
        let events = read_event_bitmask(sim.dog_buffer());
        assert_eq!(
            events & DOG_EVENT_STRAY_TRIGGERED,
            0,
            "stray trigger must not re-fire while already stray"
        );
        assert_eq!(
            sim.dog_buffer().slots[DOG_BUF_DOG_STATE_ID] as u32,
            DogStateId::Stray as u32,
            "Stray state must persist across step_dog_buffer frames"
        );
    }

    // Phase 2: pulse the whistle for exactly one frame, then clear it. The
    // recall latch must keep the dog returning until it resolves.
    sim.dog_buffer_mut().slots[DOG_BUF_CMD_WHISTLE_RECALL] = 1.0;
    sim.dog_buffer_mut().slots[DOG_BUF_NOW_SEC] += dt;
    sim.step_dog_buffer();
    sim.dog_buffer_mut().slots[DOG_BUF_CMD_WHISTLE_RECALL] = 0.0;

    let mut resolve_count = 0u32;
    let mut resolved = false;
    for _ in 0..4000 {
        sim.dog_buffer_mut().slots[DOG_BUF_NOW_SEC] += dt;
        sim.step_dog_buffer();
        let events = read_event_bitmask(sim.dog_buffer());
        if events & DOG_EVENT_STRAY_RESOLVED != 0 {
            resolve_count += 1;
            resolved = true;
        }
        if resolved {
            break;
        }
    }
    assert!(resolved, "recall must bring the stray dog back and resolve it");
    assert_eq!(resolve_count, 1, "stray resolve must fire exactly once");
    assert_ne!(
        sim.dog_buffer().slots[DOG_BUF_DOG_STATE_ID] as u32,
        DogStateId::Stray as u32,
        "Stray state must be cleared after resolution"
    );

    let px = sim.dog_buffer().slots[DOG_BUF_DOG_X];
    let py = sim.dog_buffer().slots[DOG_BUF_DOG_Y];
    let ox = sim.dog_buffer().slots[DOG_BUF_OWNER_X];
    let oy = sim.dog_buffer().slots[DOG_BUF_OWNER_Y];
    let owner_distance = ((px - ox).powi(2) + (py - oy).powi(2)).sqrt();
    assert!(
        owner_distance < 80.0,
        "dog must be within the resolve distance, got {}",
        owner_distance
    );
}

#[test]
fn dog_ai_combined_steps_preserve_event_masks() {
    let obstacles: [WorldObstacle; 0] = [];
    let mut buf = blank();
    buf.slots[DOG_BUF_RNG_SEED] = 12345.0;
    buf.slots[DOG_BUF_NEXT_POOP_TIME] = 150.0;
    buf.slots[DOG_BUF_POOP_TIMER] = 149.0;
    buf.slots[DOG_BUF_PEER_COUNT] = 1.0;
    buf.slots[DOG_BUF_PEER0_X] = 30.0;
    buf.slots[DOG_BUF_PEER0_Y] = 0.0;
    buf.slots[DOG_BUF_COMMAND_FLAGS] = DOG_CMD_PACK_PLAY_START as f32;

    let ctx = ai_context(&obstacles);
    let dt = 0.1f32;
    let mut saw_poop = false;
    let mut saw_pack_started = false;
    for _ in 0..400 {
        let out = step_utility_ai(&mut buf, &obstacles, off_leash(), dt);
        let social = step_dog_utility_ai(&mut buf, &ctx, dt);
        if out.events & DOG_EVENT_POOP_DROPPED != 0 {
            saw_poop = true;
        }
        if social & DOG_EVENT_PACK_PLAY_STARTED != 0 {
            saw_pack_started = true;
        }
        // `step_dog_utility_ai` owns the buffer event masks (it writes both
        // `DOG_BUF_EVENT_BITMASK` and `DOG_BUF_EVENT_BITMASK_HI` for its own
        // command/social events), while `step_utility_ai` returns `out.events`
        // directly. Combining the two streams is Wave 2 `lib.rs`'s job, so here
        // we only verify that each stream is captured cleanly.
        assert_eq!(read_event_mask64(&buf) & (social as u64), social as u64);
        let _ = out.events;
    }
    assert!(saw_poop, "poop drop must fire during combined stepping");
    assert!(
        saw_pack_started,
        "pack play must start during combined stepping"
    );
}
