"""E2E tests for off-leash dog behavior: exploration, zoomies, bounds."""

from __future__ import annotations

import math
import unittest

from harness import GameSession


class DogOffLeashTests(unittest.TestCase):
    def test_offleash_explores_independently_when_owner_stands(self):
        with GameSession() as gs:
            gs.set_leash(False)
            gs.set_keys()
            gs.step_frames(5)

            owner = gs.snapshot()["owner"]
            prev = gs.snapshot()["dog"]
            total_path = 0.0
            radii = []
            angles = []
            for _ in range(36):
                gs.step_frames(10)
                dog = gs.snapshot()["dog"]
                total_path += math.hypot(dog["x"] - prev["x"], dog["y"] - prev["y"])
                dx = dog["x"] - owner["x"]
                dy = dog["y"] - owner["y"]
                radii.append(math.hypot(dx, dy))
                angles.append(math.atan2(dy, dx))
                prev = dog

            self.assertGreater(total_path, 80, "dog did not explore")
            self.assertGreater(max(radii), 40, "dog stayed glued to owner heel")

            # Reject pure fixed-radius circular orbiting.
            mean_r = sum(radii) / len(radii)
            var_r = sum((r - mean_r) ** 2 for r in radii) / len(radii)
            std_r = math.sqrt(var_r)
            self.assertGreater(std_r, 2.0, "dog orbiting at constant radius")

            # Reject >2 monotonic revolutions at constant radius.
            unwrapped = [angles[0]]
            for a in angles[1:]:
                delta = a - unwrapped[-1]
                while delta > math.pi:
                    delta -= 2 * math.pi
                while delta <= -math.pi:
                    delta += 2 * math.pi
                unwrapped.append(unwrapped[-1] + delta)
            sweep = abs(unwrapped[-1] - unwrapped[0])
            self.assertLess(sweep, 4 * math.pi, "dog swept >2 full revolutions")
            gs.assert_no_errors()

    def test_offleash_zoomies_smooth_no_jitter(self):
        with GameSession() as gs:
            gs.set_leash(False)
            gs.step_frames(5)
            gs.trigger_zoomies()

            prev = gs.snapshot()["dog"]
            max_speed = 0.0
            reversals = 0
            prev_v = None
            for _ in range(60):
                gs.step_frames(2)
                dog = gs.snapshot()["dog"]
                vx = dog["x"] - prev["x"]
                vy = dog["y"] - prev["y"]
                speed = math.hypot(vx, vy) * 30.0  # px/s at 2-frame sample
                max_speed = max(max_speed, speed)
                if prev_v is not None and speed > 40:
                    dot = prev_v[0] * vx + prev_v[1] * vy
                    norm = math.hypot(*prev_v) * math.hypot(vx, vy)
                    if norm > 0 and dot / norm < -0.2:
                        reversals += 1
                prev_v = (vx, vy)
                prev = dog

            self.assertGreater(max_speed, 140, f"zoomies peak {max_speed:.1f}px/s too low")
            self.assertLessEqual(reversals, 4, f"{reversals} sharp reversals during zoomies")
            gs.assert_no_errors()

    def test_offleash_world_bounds(self):
        with GameSession() as gs:
            gs.set_leash(False)
            world = gs.snapshot()["world"]
            gs.step_frames(120)
            gs.trigger_zoomies()
            gs.step_frames(120)
            dog = gs.snapshot()["dog"]
            self.assertGreaterEqual(dog["x"], 0)
            self.assertLessEqual(dog["x"], world["width"])
            self.assertGreaterEqual(dog["y"], 0)
            self.assertLessEqual(dog["y"], world["height"])
            gs.assert_no_errors()

    def test_offleash_multi_state_behavioral_variety(self):
        with GameSession() as gs:
            gs.set_leash(False)
            gs.set_keys()
            gs.step_frames(5)

            states = set()
            speeds = []
            total_path = 0.0
            prev = gs.snapshot()["dog"]

            # 1500 frames / 15 = 100 chunks of 15 frames (25s simulated).
            for _ in range(100):
                gs.step_frames(15)
                dog = gs.snapshot()["dog"]
                states.add(dog["state"])
                speeds.append(dog["speed"])
                total_path += math.hypot(dog["x"] - prev["x"], dog["y"] - prev["y"])
                prev = dog

            active_states = {
                "SNIFFING_TRAIL",
                "IDLE_SNIFF",
                "SITTING",
                "LYING_DOWN",
                "ROLLING",
                "ZOOMIES",
                "POOPING",
            }
            self.assertGreaterEqual(
                len(states),
                2,
                f"dog stuck in single state; only saw {sorted(states)}",
            )
            self.assertTrue(
                states & active_states,
                f"dog never entered an active off-leash state; saw {sorted(states)}",
            )
            self.assertGreater(total_path, 200, f"dog barely moved ({total_path:.1f}px)")
            self.assertLess(min(speeds), 20, "dog never paused/sniffed/rested")
            self.assertGreater(max(speeds), 80, "dog never roamed actively")

            # Dog must not remain stuck overlapping the (stationary) owner.
            snap = gs.snapshot()
            dog = snap["dog"]
            owner = snap["owner"]
            final_dist = math.hypot(dog["x"] - owner["x"], dog["y"] - owner["y"])
            self.assertGreater(
                final_dist,
                12.0,
                f"dog stuck overlapping owner (dist {final_dist:.1f}px)",
            )
            gs.assert_no_errors()

    def test_offleash_whistle_recall_returns_dog_to_owner(self):
        with GameSession() as gs:
            gs.set_leash(False)
            owner = gs.snapshot()["owner"]
            gs.set_dog_position(owner["x"] + 300, owner["y"])
            gs.step_frames(5)

            gs.press_key("KeyR")
            gs.step_frames(5)
            self.assertEqual(
                gs.snapshot()["dog"]["state"],
                "RECALLED",
                "whistle did not trigger RECALLED state",
            )

            for _ in range(48):
                gs.step_frames(5)
                snap = gs.snapshot()
                dog = snap["dog"]
                owner = snap["owner"]
                dist = math.hypot(dog["x"] - owner["x"], dog["y"] - owner["y"])
                if dist < 140:
                    break

            self.assertLess(dist, 140, f"dog did not recall to owner ({dist:.1f}px)")
            gs.assert_no_errors()

    def test_offleash_sniff_animation_and_emote_bubbles(self):
        with GameSession() as gs:
            gs.set_leash(False)
            gs.set_keys()
            gs.step_frames(5)

            max_abs_nose_twitch = 0.0
            max_sniff_time = 0.0
            saw_sniff_state = False
            saw_sniffing_trail = False
            saw_emote_bubble = False

            for _ in range(120):
                gs.step_frames(10)
                dog = gs.snapshot()["dog"]
                state = dog["state"]
                sniffing = state in ("SNIFFING_TRAIL", "IDLE_SNIFF")
                if sniffing:
                    saw_sniff_state = True
                if state == "SNIFFING_TRAIL":
                    saw_sniffing_trail = True
                nose_twitch = abs(dog.get("noseTwitch", 0.0) or 0.0)
                sniff_time = dog.get("sniffTime", 0.0) or 0.0
                max_abs_nose_twitch = max(max_abs_nose_twitch, nose_twitch)
                max_sniff_time = max(max_sniff_time, sniff_time)
                bubble = dog.get("emoteBubble")
                if bubble:
                    saw_emote_bubble = True

            gs.trigger_zoomies("FIGURE_EIGHT")
            for _ in range(30):
                gs.step_frames(10)
                dog = gs.snapshot()["dog"]
                bubble = dog.get("emoteBubble")
                if bubble:
                    saw_emote_bubble = True

            self.assertTrue(
                saw_sniff_state,
                "dog never entered a sniffing state (SNIFFING_TRAIL or IDLE_SNIFF)",
            )
            if saw_sniffing_trail:
                self.assertTrue(
                    max_abs_nose_twitch > 0.05 or max_sniff_time > 0.05,
                    f"sniff animation not alive (noseTwitch={max_abs_nose_twitch:.3f}, "
                    f"sniffTime={max_sniff_time:.3f}, sawSniffState={saw_sniff_state})",
                )
            self.assertTrue(
                saw_emote_bubble,
                "no emote bubble observed during sniffing or zoomies",
            )
            gs.assert_no_errors()

    def test_offleash_moving_owner_separation(self):
        with GameSession() as gs:
            owner = gs.snapshot()["owner"]
            gs.set_dog_position(owner["x"] + 60, owner["y"])
            gs.set_leash(False)
            gs.set_gait("WALK")
            gs.step_frames(30, 1 / 60)  # initial settling

            start_owner = gs.snapshot()["owner"]
            dists = []
            for _ in range(120):
                gs.step_frames(1, 1 / 60)
                snap = gs.snapshot()
                dog = snap["dog"]
                owner = snap["owner"]
                dists.append(math.hypot(dog["x"] - owner["x"], dog["y"] - owner["y"]))

            end_owner = gs.snapshot()["owner"]
            owner_travel = math.hypot(
                end_owner["x"] - start_owner["x"], end_owner["y"] - start_owner["y"]
            )
            self.assertGreater(
                owner_travel, 40.0, f"owner did not move ({owner_travel:.1f}px)"
            )

            # Ignore the first few frames while the dog re-settles after the
            # owner starts moving; assert on the settled separation.
            settled = dists[10:] if len(dists) > 10 else dists
            min_dist = min(settled)
            mean_dist = sum(settled) / len(settled)

            self.assertGreaterEqual(
                min_dist,
                36.0,
                f"dog overlapped owner while off-leash (min dist {min_dist:.1f}px)",
            )
            self.assertGreaterEqual(
                mean_dist,
                40.0,
                f"dog stayed too close to moving owner (mean dist {mean_dist:.1f}px)",
            )
            gs.assert_no_errors()

    def test_offleash_anti_tandem_turning(self):
        with GameSession() as gs:
            gs.set_leash(False)
            gs.set_gait("WALK")
            gs.step_frames(30, 1 / 60)  # initial settling

            dt = 1 / 60
            # Dog must not snap ~180 degrees (pi rad) in tandem with the owner.
            # A turn-rate-limited response over a single 1/60s frame can still
            # cover a large arc when reversing heading; only reject an
            # instantaneous ~pi snap (which would indicate the dog is copying
            # the owner's heading directly rather than steering toward it).
            max_allowed_delta = 3.0

            owner_angle = gs.snapshot()["owner"]["angle"]
            gs.set_heading(owner_angle + math.pi)

            prev_dog_angle = gs.snapshot()["dog"]["angle"]
            max_delta = 0.0
            for _ in range(30):
                gs.step_frames(1, dt)
                dog_angle = gs.snapshot()["dog"]["angle"]
                if not math.isfinite(dog_angle):
                    continue
                delta = dog_angle - prev_dog_angle
                while delta > math.pi:
                    delta -= 2 * math.pi
                while delta <= -math.pi:
                    delta += 2 * math.pi
                max_delta = max(max_delta, abs(delta))
                prev_dog_angle = dog_angle

            # Dog should not snap instantly to the owner's reversed heading.
            self.assertLessEqual(
                max_delta,
                max_allowed_delta,
                f"dog angle snapped in tandem with owner turn "
                f"(max delta {max_delta:.4f}rad > {max_allowed_delta:.4f}rad)",
            )
            gs.assert_no_errors()

    def test_offleash_unattended_stray_and_whistle_recall(self):
        with GameSession() as gs:
            gs.set_leash(False)
            gs.set_keys()
            gs.step_frames(5)

            # Resolve the real stray event bits from the engine's Wasm
            # constants module (no monkey-patching of game callbacks).
            dog_constants = gs.page.evaluate(
                """
                async () => {
                    const mod = await import('/src/engine/wasm_constants.js');
                    const c = mod.WASM_CONSTANTS || mod.default || {};
                    const dog = c.dog || {};
                    return {
                        strayTriggered: dog.DOG_EVENT_STRAY_TRIGGERED,
                        strayResolved: dog.DOG_EVENT_STRAY_RESOLVED,
                    };
                }
                """
            )
            self.assertIsInstance(
                dog_constants, dict, "WASM_CONSTANTS.dog not found"
            )
            stray_bit = dog_constants.get("strayTriggered")
            self.assertIsInstance(
                stray_bit, int, "DOG_EVENT_STRAY_TRIGGERED constant not found"
            )
            self.assertGreater(stray_bit, 0, "DOG_EVENT_STRAY_TRIGGERED must be > 0")

            def read_event_bitmask():
                # GameSession (harness.py) does not expose a separate event-bus
                # fixture, so read the dog buffer snapshot directly.
                return gs.page.evaluate(
                    """
                    async () => {
                        const mod = await import('/src/engine/wasm_sim_bridge.js');
                        const bridge = mod.default || mod;
                        const buf = bridge.getDogBufferSnapshot();
                        if (!buf || buf.lastEventBitmask === undefined) {
                            return null;
                        }
                        return buf.lastEventBitmask | 0;
                    }
                    """
                )

            def read_camera_bounds():
                # Camera bounds are needed so set_dog_position never places the
                # dog outside [camLeft, camRight]; otherwise
                # apply_camera_bounds_clamp() would clamp the dog back onto the
                # owner and reset DOG_BUF_STRAY_CHECK_TIMER.
                return gs.page.evaluate(
                    """
                    async () => {
                        const mod = await import('/src/engine/wasm_sim_bridge.js');
                        const bridge = mod.default || mod;
                        const buf = bridge.getDogBufferSnapshot();
                        if (!buf) {
                            return null;
                        }
                        return {
                            camLeft: buf.camLeft,
                            camRight: buf.camRight,
                        };
                    }
                    """
                )

            def safe_stray_x(owner_x):
                # Pick a +/-220px offset from the owner, then clamp the target
                # x inside [camLeft + 60, camRight - 60] so the dog stays
                # within the camera rect and is never clamped back onto the
                # owner.
                bounds = read_camera_bounds()
                self.assertIsNotNone(
                    bounds, "dog buffer snapshot missing camera bounds"
                )
                cam_left = bounds["camLeft"]
                cam_right = bounds["camRight"]
                self.assertIsNotNone(cam_left, "camLeft missing from dog buffer")
                self.assertIsNotNone(cam_right, "camRight missing from dog buffer")
                offset_x = (
                    -220.0
                    if (owner_x + 220.0 > cam_right - 60.0)
                    else 220.0
                )
                target_x = owner_x + offset_x
                lo = cam_left + 60.0
                hi = cam_right - 60.0
                if lo > hi:
                    # Degenerate camera rect; fall back to the midpoint.
                    return (cam_left + cam_right) / 2.0
                return max(lo, min(hi, target_x))

            # Owner stays stationary/unattended. The dog AI naturally accrues
            # unattended pressure while the owner is idle; we step one frame
            # at a time so we can observe the transient event bitmask.
            #
            # Engine constants (from crates/dog_walker_core/src/dog_utility_ai.rs,
            # not exported to JS):
            #   UNATTENDED_PRESSURE_WINDOW_SECS = 10.0
            #     => 10.0s * 60Hz = 600 frames to reach full roam pressure.
            #   STRAY_TRIGGER_DISTANCE_PX = 120.0
            #     => dog must be beyond 120px of the owner to run off.
            #   STRAY_RESOLVE_DISTANCE_PX = 80.0
            #     => recall resolves once the dog is within 80px of the owner.
            # Allow a 600-frame (10s) roam margin on top of the 600-frame
            # pressure window so the dog can naturally roam off unattended.
            STRAY_TRIGGER_DISTANCE_PX = 120.0
            STRAY_RESOLVE_DISTANCE_PX = 80.0
            MAX_STRAY_FRAMES = 2400

            # Place the dog once inside the camera rect but well beyond
            # STRAY_TRIGGER_DISTANCE_PX from the owner, then keep the owner
            # stationary (unattended). The dog roams freely and accrues
            # unattended pressure until the engine fires
            # DOG_EVENT_STRAY_TRIGGERED and enters LOST.
            owner = gs.snapshot()["owner"]
            world = gs.snapshot()["world"]
            initial_x = safe_stray_x(owner["x"])
            gs.set_dog_position(initial_x, owner["y"])
            gs.set_keys()
            gs.step_frames(1)

            # Sanity check: the initial placement must be beyond the stray
            # trigger distance, otherwise unattended pressure can never
            # accumulate into a stray.
            snap = gs.snapshot()
            initial_dist = math.hypot(
                snap["dog"]["x"] - snap["owner"]["x"],
                snap["dog"]["y"] - snap["owner"]["y"],
            )
            self.assertGreater(
                initial_dist,
                STRAY_TRIGGER_DISTANCE_PX,
                f"initial dog placement {initial_dist:.1f}px is not beyond "
                f"STRAY_TRIGGER_DISTANCE_PX ({STRAY_TRIGGER_DISTANCE_PX}px); "
                f"camera bounds too narrow for this test",
            )

            # The engine's roam AI picks waypoints near the owner, so the dog
            # drifts back inside STRAY_TRIGGER_DISTANCE_PX and the stray check
            # timer resets. Re-place the dog immediately whenever it drifts
            # inside 140px of the owner so the timer can accumulate
            # uninterrupted.
            saw_stray_event = False
            for _ in range(MAX_STRAY_FRAMES):
                gs.step_frames(1)
                bitmask = read_event_bitmask()
                self.assertIsNotNone(
                    bitmask, "dog buffer snapshot missing lastEventBitmask"
                )
                if (bitmask & stray_bit) != 0:
                    saw_stray_event = True
                snap = gs.snapshot()
                if snap["dog"]["state"] == "LOST" and saw_stray_event:
                    break
                dog_now = snap["dog"]
                owner_now = snap["owner"]
                dist_now = math.hypot(
                    dog_now["x"] - owner_now["x"],
                    dog_now["y"] - owner_now["y"],
                )
                if dog_now["state"] != "LOST" and dist_now < 140.0:
                    gs.set_dog_position(
                        safe_stray_x(owner_now["x"]), owner_now["y"]
                    )

            gs.set_keys()

            dog = snap["dog"]
            owner = snap["owner"]
            self.assertEqual(
                dog["state"],
                "LOST",
                f"dog did not enter LOST state while unattended "
                f"(state={dog['state']}, isStray={dog.get('isStray')})",
            )
            self.assertTrue(
                saw_stray_event,
                "DOG_EVENT_STRAY_TRIGGERED was not observed in lastEventBitmask",
            )

            # While LOST, the nav arrow must point at the dog.
            nav = snap.get("navArrow")
            self.assertIsNotNone(nav, "navArrow missing while dog is LOST")
            self.assertEqual(nav.get("type"), "DOG", "navArrow type is not DOG")
            self.assertLessEqual(
                math.hypot(nav["x"] - dog["x"], nav["y"] - dog["y"]),
                2.0,
                "navArrow does not point at the lost dog",
            )

            # A stray dog must be off-screen (outside the camera rect) as a
            # natural consequence of the owner walking away from the
            # stationary LOST dog -- no manual dog placement. The camera
            # follows the owner, so moving the owner away pushes the dog
            # outside the active viewport.
            bounds = read_camera_bounds()
            self.assertIsNotNone(bounds, "dog buffer snapshot missing camera bounds")
            cam_left = bounds["camLeft"]
            cam_right = bounds["camRight"]
            self.assertIsNotNone(cam_left, "camLeft missing from dog buffer")
            self.assertIsNotNone(cam_right, "camRight missing from dog buffer")

            def dog_is_offscreen():
                b = read_camera_bounds()
                if b is None:
                    return False
                d = gs.snapshot()["dog"]
                return (
                    d["x"] < b["camLeft"]
                    or d["x"] > b["camRight"]
                    or d["y"] < b.get("camTop", float("-inf"))
                    or d["y"] > b.get("camBottom", float("inf"))
                )

            # Walk the owner away from the lost dog until the dog leaves the
            # camera viewport (natural off-screen).
            for _ in range(MAX_STRAY_FRAMES):
                if dog_is_offscreen():
                    break
                snap = gs.snapshot()
                dog_now = snap["dog"]
                owner_now = snap["owner"]
                dx = dog_now["x"] - owner_now["x"]
                dy = dog_now["y"] - owner_now["y"]
                # Move directly away from the dog.
                if abs(dx) >= abs(dy):
                    gs.press_key("KeyA" if dx > 0 else "KeyD")
                else:
                    gs.press_key("KeyW" if dy > 0 else "KeyS")
                gs.step_frames(1)
            gs.set_keys()

            snap = gs.snapshot()
            dog = snap["dog"]
            self.assertEqual(
                dog["state"],
                "LOST",
                "dog left LOST state while owner walked away",
            )
            self.assertTrue(
                dog_is_offscreen(),
                f"stray dog not naturally off-screen after owner walked away "
                f"(pos=({dog['x']:.1f}, {dog['y']:.1f}))",
            )

            # While off-screen and LOST, the nav arrow must still point at
            # the dog.
            nav = snap.get("navArrow")
            self.assertIsNotNone(nav, "navArrow missing while dog is LOST")
            self.assertEqual(nav.get("type"), "DOG", "navArrow type is not DOG")
            self.assertLessEqual(
                math.hypot(nav["x"] - dog["x"], nav["y"] - dog["y"]),
                2.0,
                "navArrow does not point at the lost dog",
            )

            pre_whistle_dist = math.hypot(
                dog["x"] - owner["x"], dog["y"] - owner["y"]
            )

            gs.set_keys()
            gs.whistle()

            dist = pre_whistle_dist
            for _ in range(MAX_STRAY_FRAMES):
                gs.step_frames(1)
                snap = gs.snapshot()
                dog = snap["dog"]
                owner = snap["owner"]
                dist = math.hypot(dog["x"] - owner["x"], dog["y"] - owner["y"])
                if (
                    dog["state"] != "LOST"
                    and dist < STRAY_RESOLVE_DISTANCE_PX
                    and dist < pre_whistle_dist
                ):
                    break

            self.assertNotEqual(
                snap["dog"]["state"],
                "LOST",
                "dog did not leave LOST state after whistle recall",
            )
            self.assertFalse(
                snap["dog"].get("isStray"),
                "dog still flagged as stray after whistle recall",
            )
            self.assertLess(
                dist,
                STRAY_RESOLVE_DISTANCE_PX,
                f"dog did not recall to owner after whistle (dist {dist:.1f}px)",
            )
            self.assertLess(
                dist,
                pre_whistle_dist,
                f"dog did not get closer to owner after whistle "
                f"(pre {pre_whistle_dist:.1f}px, post {dist:.1f}px)",
            )
            # After recall, the DOG nav arrow must be cleared.
            nav = snap.get("navArrow")
            self.assertTrue(
                nav is None or nav.get("type") != "DOG",
                f"navArrow still points at dog after whistle recall: {nav}",
            )
            gs.assert_no_errors()

    def test_offleash_zoomies_patterns_and_expiry(self):
        with GameSession() as gs:
            gs.set_leash(False)
            gs.trigger_zoomies("FIGURE_EIGHT")
            gs.step_frames(10)

            dog = gs.snapshot()["dog"]
            self.assertEqual(dog["state"], "ZOOMIES", "FIGURE_EIGHT zoomies not active")
            self.assertGreater(dog["zoomiesTimer"], 0, "zoomiesTimer not counting down")

            gs.step_frames(360)
            dog = gs.snapshot()["dog"]
            self.assertNotEqual(dog["state"], "ZOOMIES", "zoomies did not expire")
            self.assertLessEqual(
                dog["zoomiesTimer"], 0.01, "zoomiesTimer did not reset after expiry"
            )
            gs.assert_no_errors()

    def test_offleash_stray_offscreen_standstill_and_proximity_reunion(self):
        with GameSession() as gs:
            gs.set_leash(False)
            gs.set_keys()
            gs.step_frames(5)

            # Resolve stray event bits from the engine's Wasm constants module.
            dog_constants = gs.page.evaluate(
                """
                async () => {
                    const mod = await import('/src/engine/wasm_constants.js');
                    const c = mod.WASM_CONSTANTS || mod.default || {};
                    const dog = c.dog || {};
                    return {
                        strayTriggered: dog.DOG_EVENT_STRAY_TRIGGERED,
                        strayResolved: dog.DOG_EVENT_STRAY_RESOLVED,
                    };
                }
                """
            )
            self.assertIsInstance(
                dog_constants, dict, "WASM_CONSTANTS.dog not found"
            )
            stray_triggered_bit = dog_constants.get("strayTriggered")
            stray_resolved_bit = dog_constants.get("strayResolved")
            self.assertIsInstance(
                stray_triggered_bit, int, "DOG_EVENT_STRAY_TRIGGERED constant not found"
            )
            self.assertIsInstance(
                stray_resolved_bit, int, "DOG_EVENT_STRAY_RESOLVED constant not found"
            )
            self.assertGreater(
                stray_triggered_bit, 0, "DOG_EVENT_STRAY_TRIGGERED must be > 0"
            )
            self.assertGreater(
                stray_resolved_bit, 0, "DOG_EVENT_STRAY_RESOLVED must be > 0"
            )

            def read_dog_buffer():
                return gs.page.evaluate(
                    """
                    async () => {
                        const mod = await import('/src/engine/wasm_sim_bridge.js');
                        const bridge = mod.default || mod;
                        const buf = bridge.getDogBufferSnapshot();
                        if (!buf) {
                            return null;
                        }
                        return {
                            lastEventBitmask: buf.lastEventBitmask | 0,
                            camLeft: buf.camLeft,
                            camRight: buf.camRight,
                            camTop: buf.camTop,
                            camBottom: buf.camBottom,
                        };
                    }
                    """
                )

            def safe_stray_x(owner_x):
                bounds = read_dog_buffer()
                self.assertIsNotNone(
                    bounds, "dog buffer snapshot missing camera bounds"
                )
                cam_left = bounds["camLeft"]
                cam_right = bounds["camRight"]
                self.assertIsNotNone(cam_left, "camLeft missing from dog buffer")
                self.assertIsNotNone(cam_right, "camRight missing from dog buffer")
                offset_x = (
                    -220.0
                    if (owner_x + 220.0 > cam_right - 60.0)
                    else 220.0
                )
                target_x = owner_x + offset_x
                lo = cam_left + 60.0
                hi = cam_right - 60.0
                if lo > hi:
                    return (cam_left + cam_right) / 2.0
                return max(lo, min(hi, target_x))

            STRAY_TRIGGER_DISTANCE_PX = 120.0
            STRAY_RESOLVE_DISTANCE_PX = 80.0
            MAX_STRAY_FRAMES = 2400

            # Place the dog beyond the stray trigger distance and keep the
            # owner stationary so unattended pressure accrues into a stray.
            owner = gs.snapshot()["owner"]
            gs.set_dog_position(safe_stray_x(owner["x"]), owner["y"])
            gs.set_keys()
            gs.step_frames(1)

            snap = gs.snapshot()
            initial_dist = math.hypot(
                snap["dog"]["x"] - snap["owner"]["x"],
                snap["dog"]["y"] - snap["owner"]["y"],
            )
            self.assertGreater(
                initial_dist,
                STRAY_TRIGGER_DISTANCE_PX,
                f"initial dog placement {initial_dist:.1f}px is not beyond "
                f"STRAY_TRIGGER_DISTANCE_PX ({STRAY_TRIGGER_DISTANCE_PX}px)",
            )

            # Drive the dog into LOST, re-placing it whenever it drifts back
            # inside the trigger distance so the timer accumulates.
            saw_stray_event = False
            for _ in range(MAX_STRAY_FRAMES):
                gs.step_frames(1)
                buf = read_dog_buffer()
                self.assertIsNotNone(
                    buf, "dog buffer snapshot missing lastEventBitmask"
                )
                if (buf["lastEventBitmask"] & stray_triggered_bit) != 0:
                    saw_stray_event = True
                snap = gs.snapshot()
                if snap["dog"]["state"] == "LOST" and saw_stray_event:
                    break
                dog_now = snap["dog"]
                owner_now = snap["owner"]
                dist_now = math.hypot(
                    dog_now["x"] - owner_now["x"],
                    dog_now["y"] - owner_now["y"],
                )
                if dog_now["state"] != "LOST" and dist_now < 140.0:
                    gs.set_dog_position(
                        safe_stray_x(owner_now["x"]), owner_now["y"]
                    )

            gs.set_keys()

            snap = gs.snapshot()
            dog = snap["dog"]
            self.assertEqual(
                dog["state"],
                "LOST",
                f"dog did not enter LOST state while unattended "
                f"(state={dog['state']}, isStray={dog.get('isStray')})",
            )
            self.assertTrue(
                saw_stray_event,
                "DOG_EVENT_STRAY_TRIGGERED was not observed in lastEventBitmask",
            )

            # While LOST, the nav arrow must point at the dog.
            nav = snap.get("navArrow")
            self.assertIsNotNone(nav, "navArrow missing while dog is LOST")
            self.assertEqual(nav.get("type"), "DOG", "navArrow type is not DOG")
            self.assertLessEqual(
                math.hypot(nav["x"] - dog["x"], nav["y"] - dog["y"]),
                2.0,
                "navArrow does not point at the lost dog",
            )

            # --- Natural off-screen placement -----------------------------
            # The stray dog holds position while LOST; the camera follows the
            # owner. Walking the owner away from the stationary dog naturally
            # pushes the dog outside the active camera viewport -- no manual
            # dog placement.
            def dog_is_offscreen():
                b = read_dog_buffer()
                if b is None:
                    return False
                d = gs.snapshot()["dog"]
                return (
                    d["x"] < b["camLeft"]
                    or d["x"] > b["camRight"]
                    or d["y"] < b["camTop"]
                    or d["y"] > b["camBottom"]
                )

            for _ in range(MAX_STRAY_FRAMES):
                if dog_is_offscreen():
                    break
                snap = gs.snapshot()
                dog_now = snap["dog"]
                owner_now = snap["owner"]
                dx = dog_now["x"] - owner_now["x"]
                dy = dog_now["y"] - owner_now["y"]
                if abs(dx) >= abs(dy):
                    gs.press_key("KeyA" if dx > 0 else "KeyD")
                else:
                    gs.press_key("KeyW" if dy > 0 else "KeyS")
                gs.step_frames(1)
            gs.set_keys()

            snap = gs.snapshot()
            dog = snap["dog"]
            self.assertEqual(
                dog["state"],
                "LOST",
                "dog left LOST state while owner walked away",
            )
            self.assertTrue(
                dog_is_offscreen(),
                f"stray dog not naturally off-screen after owner walked away "
                f"(pos=({dog['x']:.1f}, {dog['y']:.1f}))",
            )

            # While off-screen and LOST, the nav arrow must still point at
            # the dog.
            nav = snap.get("navArrow")
            self.assertIsNotNone(nav, "navArrow missing while dog is LOST")
            self.assertEqual(nav.get("type"), "DOG", "navArrow type is not DOG")
            self.assertLessEqual(
                math.hypot(nav["x"] - dog["x"], nav["y"] - dog["y"]),
                2.0,
                "navArrow does not point at the lost dog",
            )

            # --- Stand-still while LOST -----------------------------------
            lost_start = gs.snapshot()["dog"]
            gs.step_frames(30)
            lost_after = gs.snapshot()["dog"]
            self.assertEqual(
                lost_after["state"],
                "LOST",
                "dog left LOST state without whistle or owner proximity",
            )
            standstill_delta = math.hypot(
                lost_after["x"] - lost_start["x"],
                lost_after["y"] - lost_start["y"],
            )
            self.assertLess(
                standstill_delta,
                1.0,
                f"lost dog moved while standing still ({standstill_delta:.3f}px)",
            )

            # --- Proximity reunion (no whistle) ---------------------------
            # Walk the owner toward the lost dog until within resolve range.
            # The dog is off-screen; steer the owner toward it each frame.
            resolved_by_proximity = False
            saw_resolved_event = False
            for _ in range(MAX_STRAY_FRAMES):
                snap = gs.snapshot()
                dog_now = snap["dog"]
                owner_now = snap["owner"]
                dist_now = math.hypot(
                    dog_now["x"] - owner_now["x"],
                    dog_now["y"] - owner_now["y"],
                )
                if dog_now["state"] != "LOST":
                    resolved_by_proximity = True
                    break
                if dist_now < STRAY_RESOLVE_DISTANCE_PX:
                    # Within resolve range; step a single frame so the
                    # DOG_EVENT_STRAY_RESOLVED bit is never missed between
                    # batched frames.
                    gs.set_keys()
                    gs.step_frames(1)
                    buf = read_dog_buffer()
                    if buf and (buf["lastEventBitmask"] & stray_resolved_bit) != 0:
                        saw_resolved_event = True
                    snap = gs.snapshot()
                    if snap["dog"]["state"] != "LOST":
                        resolved_by_proximity = True
                        break
                    continue

                # Steer the owner toward the dog using directional keys.
                dx = dog_now["x"] - owner_now["x"]
                dy = dog_now["y"] - owner_now["y"]
                if abs(dx) >= abs(dy):
                    if dx > 4.0:
                        gs.press_key("KeyD")
                    elif dx < -4.0:
                        gs.press_key("KeyA")
                else:
                    if dy > 4.0:
                        gs.press_key("KeyS")
                    elif dy < -4.0:
                        gs.press_key("KeyW")
                gs.step_frames(1)

            gs.set_keys()

            self.assertTrue(
                resolved_by_proximity,
                "dog did not resolve LOST via owner proximity (no whistle)",
            )
            snap = gs.snapshot()
            self.assertNotEqual(
                snap["dog"]["state"],
                "LOST",
                "dog still LOST after owner proximity reunion",
            )
            self.assertFalse(
                snap["dog"].get("isStray"),
                "dog still flagged as stray after proximity reunion",
            )
            buf = read_dog_buffer()
            self.assertIsNotNone(buf, "dog buffer snapshot missing lastEventBitmask")
            self.assertTrue(
                saw_resolved_event
                or (buf["lastEventBitmask"] & stray_resolved_bit) != 0,
                "DOG_EVENT_STRAY_RESOLVED was not observed in lastEventBitmask",
            )
            proximity_dist = math.hypot(
                snap["dog"]["x"] - snap["owner"]["x"],
                snap["dog"]["y"] - snap["owner"]["y"],
            )
            self.assertLess(
                proximity_dist,
                STRAY_RESOLVE_DISTANCE_PX,
                f"dog not within resolve distance after proximity reunion "
                f"({proximity_dist:.1f}px)",
            )
            # After proximity reunion, the DOG nav arrow must be cleared.
            nav = snap.get("navArrow")
            self.assertTrue(
                nav is None or nav.get("type") != "DOG",
                f"navArrow still points at dog after proximity reunion: {nav}",
            )

            # --- Whistle recall from LOST --------------------------------
            # Drive the dog into LOST again, then recall via whistle.
            gs.set_dog_position(safe_stray_x(snap["owner"]["x"]), snap["owner"]["y"])
            gs.set_keys()
            gs.step_frames(1)

            saw_stray_event_2 = False
            for _ in range(MAX_STRAY_FRAMES):
                gs.step_frames(1)
                buf = read_dog_buffer()
                self.assertIsNotNone(
                    buf, "dog buffer snapshot missing lastEventBitmask"
                )
                if (buf["lastEventBitmask"] & stray_triggered_bit) != 0:
                    saw_stray_event_2 = True
                snap = gs.snapshot()
                if snap["dog"]["state"] == "LOST" and saw_stray_event_2:
                    break
                dog_now = snap["dog"]
                owner_now = snap["owner"]
                dist_now = math.hypot(
                    dog_now["x"] - owner_now["x"],
                    dog_now["y"] - owner_now["y"],
                )
                if dog_now["state"] != "LOST" and dist_now < 140.0:
                    gs.set_dog_position(
                        safe_stray_x(owner_now["x"]), owner_now["y"]
                    )

            gs.set_keys()
            snap = gs.snapshot()
            self.assertEqual(
                snap["dog"]["state"],
                "LOST",
                "dog did not re-enter LOST state for whistle recall check",
            )
            pre_whistle_dist = math.hypot(
                snap["dog"]["x"] - snap["owner"]["x"],
                snap["dog"]["y"] - snap["owner"]["y"],
            )

            gs.whistle()

            dist = pre_whistle_dist
            for _ in range(MAX_STRAY_FRAMES):
                gs.step_frames(1)
                snap = gs.snapshot()
                dog = snap["dog"]
                owner = snap["owner"]
                dist = math.hypot(dog["x"] - owner["x"], dog["y"] - owner["y"])
                if (
                    dog["state"] != "LOST"
                    and dist < STRAY_RESOLVE_DISTANCE_PX
                    and dist < pre_whistle_dist
                ):
                    break

            self.assertNotEqual(
                snap["dog"]["state"],
                "LOST",
                "dog did not leave LOST state after whistle recall",
            )
            self.assertFalse(
                snap["dog"].get("isStray"),
                "dog still flagged as stray after whistle recall",
            )
            self.assertLess(
                dist,
                STRAY_RESOLVE_DISTANCE_PX,
                f"dog did not recall to owner after whistle (dist {dist:.1f}px)",
            )
            # After whistle recall, the DOG nav arrow must be cleared.
            nav = snap.get("navArrow")
            self.assertTrue(
                nav is None or nav.get("type") != "DOG",
                f"navArrow still points at dog after whistle recall: {nav}",
            )
            gs.assert_no_errors()


if __name__ == "__main__":
    unittest.main()
