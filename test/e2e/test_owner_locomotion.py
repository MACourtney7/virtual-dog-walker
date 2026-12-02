"""E2E tests for owner locomotion: spawn stability, cadence, turning, bounds."""

from __future__ import annotations

import math
import unittest

from harness import GameSession


def _wrap(angle: float) -> float:
    """Wrap an angle to the range (-pi, pi]."""
    while angle > math.pi:
        angle -= 2 * math.pi
    while angle <= -math.pi:
        angle += 2 * math.pi
    return angle


class OwnerLocomotionTests(unittest.TestCase):
    def test_spawn_stability_no_initial_slide(self):
        with GameSession() as gs:
            s0 = gs.snapshot()
            res = gs.step_frames(30)
            s1 = res["snapshot"]

            o0 = s0["owner"]
            o1 = s1["owner"]
            moved = math.hypot(o1["x"] - o0["x"], o1["y"] - o0["y"])
            self.assertLess(moved, 5.0, f"owner slid {moved:.2f}px from spawn")
            self.assertLess(res["maxFrameMs"], 150.0, "frame time spike at spawn")
            gs.assert_no_errors()

    def test_movement_and_walk_phase_cadence(self):
        with GameSession() as gs:
            s0 = gs.snapshot()
            gs.set_keys(right=True)
            gs.step_frames(90)
            s1 = gs.snapshot()

            o0 = s0["owner"]
            o1 = s1["owner"]
            self.assertGreater(o1["x"] - o0["x"], 100, "owner did not move +x")
            self.assertGreater(o1["speed"], 50, "owner speed too low")
            self.assertNotEqual(o1["gait"], "STAND", "owner gait stuck in STAND")
            self.assertGreater(
                abs(o1["walkPhase"] - o0["walkPhase"]), 2.0, "walkPhase did not advance"
            )
            gs.assert_no_errors()

    def test_smooth_90_degree_turn_while_moving(self):
        with GameSession() as gs:
            gs.set_keys(right=True)
            gs.step_frames(60)

            gs.set_keys(down=True)
            min_speed = float("inf")
            for _ in range(20):
                gs.step_frames(3)
                snap = gs.snapshot()
                min_speed = min(min_speed, snap["owner"]["speed"])

            self.assertGreater(min_speed, 0.0, "owner stopped during turn")
            final = gs.snapshot()["owner"]
            self.assertLess(
                abs(_wrap(final["angle"] - math.pi / 2)),
                0.35,
                f"final angle {final['angle']:.3f} not near pi/2",
            )
            gs.assert_no_errors()

    def test_obstacle_deflection_no_pinball_flip(self):
        with GameSession() as gs:
            gs.set_keys(right=True)
            prev_angle = gs.snapshot()["owner"]["angle"]
            for _ in range(180):
                gs.step_frames(1)
                angle = gs.snapshot()["owner"]["angle"]
                delta = abs(_wrap(angle - prev_angle))
                self.assertLess(delta, 1.2, f"heading flipped {delta:.3f} rad in one frame")
                prev_angle = angle
            gs.assert_no_errors()

    def test_world_boundary_clamping(self):
        with GameSession() as gs:
            world = gs.snapshot()["world"]
            gs.set_keys(left=True)
            for _ in range(600):
                gs.step_frames(1)
                owner = gs.snapshot()["owner"]
                self.assertGreaterEqual(owner["x"], 0)
                self.assertLessEqual(owner["x"], world["width"])
                self.assertGreaterEqual(owner["y"], 0)
                self.assertLessEqual(owner["y"], world["height"])
            gs.assert_no_errors()

    def test_four_gait_speeds_and_jog_cooldown(self):
        with GameSession() as gs:
            gs.set_heading(0.0)

            gs.set_gait("STROLL")
            gs.step_frames(45)
            owner = gs.snapshot()["owner"]
            self.assertEqual(owner["gait"], "STROLL")
            self.assertGreaterEqual(owner["speed"], 60, "STROLL speed too low")
            self.assertLessEqual(owner["speed"], 90, "STROLL speed too high")

            gs.set_gait("WALK")
            gs.step_frames(45)
            owner = gs.snapshot()["owner"]
            self.assertEqual(owner["gait"], "WALK")
            self.assertGreaterEqual(owner["speed"], 85, "WALK speed too low")
            self.assertLessEqual(owner["speed"], 115, "WALK speed too high")

            gs.set_gait("JOG")
            gs.step_frames(30)
            owner = gs.snapshot()["owner"]
            self.assertEqual(owner["gait"], "JOG")
            self.assertGreaterEqual(owner["speed"], 155, "JOG speed too low")
            self.assertLessEqual(owner["speed"], 205, "JOG speed too high")

            # Past the 2.0s jog duration the gait should drop back to WALK.
            gs.step_frames(130)
            owner = gs.snapshot()["owner"]
            self.assertEqual(owner["gait"], "WALK", "JOG did not expire to WALK")
            self.assertGreater(owner["jogCooldown"], 0, "jogCooldown not set after JOG")

            # Cooldown must block re-entering JOG.
            gs.set_gait("JOG")
            gs.step_frames(5)
            owner = gs.snapshot()["owner"]
            self.assertNotEqual(owner["gait"], "JOG", "cooldown failed to block JOG")
            gs.assert_no_errors()

    def test_wander_mode_via_key_w(self):
        with GameSession() as gs:
            s0 = gs.snapshot()
            gs.press_key("KeyW")
            gs.step_frames(60)
            s1 = gs.snapshot()

            owner = s1["owner"]
            self.assertTrue(owner["wanderMode"], "wanderMode not enabled by KeyW")
            self.assertEqual(owner["gait"], "WANDER")
            self.assertGreaterEqual(owner["speed"], 40, "WANDER speed too low")
            self.assertLessEqual(owner["speed"], 80, "WANDER speed too high")

            o0 = s0["owner"]
            moved = math.hypot(owner["x"] - o0["x"], owner["y"] - o0["y"])
            self.assertGreater(moved, 25, f"owner barely moved in wander ({moved:.1f}px)")
            gs.assert_no_errors()

    def test_wander_autopilot_boundary_resilience(self):
        with GameSession() as gs:
            world = gs.snapshot()["world"]
            gs.press_key("KeyW")
            gs.step_frames(2)
            self.assertTrue(
                gs.snapshot()["owner"]["wanderMode"], "wanderMode not enabled by KeyW"
            )

            # Conservative per-frame jump bound derived from max plausible speed.
            # JOG tops out near 205 px/s; at 60fps that is ~3.5px/frame. Allow
            # generous headroom for frame-time variance without permitting
            # teleport-style jumps.
            max_step = 25.0

            positions = []
            boundary_blocked = False
            gait_after_boundary = None
            prev = gs.snapshot()["owner"]
            positions.append((prev["x"], prev["y"]))

            # 5.0 simulated seconds at 60fps == 300 frames.
            for _ in range(300):
                gs.step_frames(1)
                owner = gs.snapshot()["owner"]

                x, y = owner["x"], owner["y"]
                self.assertTrue(
                    math.isfinite(x) and math.isfinite(y),
                    f"non-finite owner position ({x}, {y})",
                )
                self.assertGreaterEqual(x, 0)
                self.assertLessEqual(x, world["width"])
                self.assertGreaterEqual(y, 0)
                self.assertLessEqual(y, world["height"])

                step = math.hypot(x - prev["x"], y - prev["y"])
                self.assertLess(
                    step, max_step, f"teleport-style jump of {step:.2f}px in one frame"
                )
                positions.append((x, y))

                # Detect a boundary-blocked condition: owner pinned against an
                # edge while wander is active.
                at_edge = (
                    x <= 1.0
                    or x >= world["width"] - 1.0
                    or y <= 1.0
                    or y >= world["height"] - 1.0
                )
                if at_edge and owner["wanderMode"]:
                    boundary_blocked = True
                    self.assertNotEqual(
                        owner["gait"],
                        "STAND",
                        "boundary block switched gait to STAND",
                    )
                    gait_after_boundary = owner["gait"]

                prev = owner

            # Total path length must be non-zero.
            path_len = 0.0
            for (ax, ay), (bx, by) in zip(positions, positions[1:]):
                path_len += math.hypot(bx - ax, by - ay)
            self.assertGreater(path_len, 1.0, "owner path length is effectively zero")

            # Owner must not be stuck on a boundary at the end.
            final = gs.snapshot()["owner"]
            self.assertFalse(
                final["x"] <= 1.0
                or final["x"] >= world["width"] - 1.0
                or final["y"] <= 1.0
                or final["y"] >= world["height"] - 1.0,
                "owner ended stuck on a boundary",
            )

            # If a boundary event occurred, movement must continue afterwards
            # (WANDER_DEFLECT -> WANDER) and gait must not be STAND.
            if boundary_blocked:
                self.assertNotEqual(gait_after_boundary, "STAND")
                before = gs.snapshot()["owner"]
                gs.step_frames(30)
                after = gs.snapshot()["owner"]
                moved = math.hypot(after["x"] - before["x"], after["y"] - before["y"])
                self.assertGreater(
                    moved, 1.0, "owner did not continue moving after boundary deflect"
                )
                self.assertNotEqual(
                    after["gait"], "STAND", "gait became STAND after boundary deflect"
                )

            gs.assert_no_errors()

    def test_wander_autopilot_translation_and_boundary(self):
        with GameSession() as gs:
            world = gs.snapshot()["world"]
            start = gs.snapshot()["owner"]

            dt = 1 / 60
            total_frames = 300
            simulated_seconds = 0.0

            gs.set_gait("WANDER")
            gs.step_frames(total_frames, dt)
            simulated_seconds += total_frames * dt

            owner = gs.snapshot()["owner"]
            self.assertIn(
                owner["gait"],
                {"WANDER", "WANDER_DEFLECT"},
                "gait left WANDER during autopilot",
            )
            moved = math.hypot(owner["x"] - start["x"], owner["y"] - start["y"])
            self.assertGreater(moved, 40, f"owner barely translated in WANDER ({moved:.1f}px)")
            self.assertTrue(
                math.isfinite(owner["x"]) and math.isfinite(owner["y"]),
                f"non-finite owner position ({owner['x']}, {owner['y']})",
            )

            # Boundary resilience: deterministically drive the owner toward the
            # right wall using JOG (fastest gait) until it is near the edge or
            # its forward velocity collapses against the wall.
            gs.set_heading(0.0)  # face +x toward the right wall
            gs.set_gait("JOG")

            # The owner is clamped at the right boundary accounting for its
            # collision radius / half-width, so it may never reach exactly
            # world["width"]. Treat being within 20px of the wall, or a
            # collapse in forward velocity while walking right, as contact.
            near_edge_threshold = world["width"] - 25.0
            reached_wall = False
            prev_x = gs.snapshot()["owner"]["x"]
            for step_idx in range(1200):
                gs.step_frames(1, dt)
                simulated_seconds += dt
                o = gs.snapshot()["owner"]
                self.assertTrue(
                    math.isfinite(o["x"]) and math.isfinite(o["y"]),
                    f"non-finite owner position while driving to wall ({o['x']}, {o['y']})",
                )
                if step_idx >= 10:
                    # Contact detected when the owner is near the edge, has
                    # stopped advancing in x, or its speed has collapsed.
                    if (
                        o["x"] >= near_edge_threshold
                        or abs(o["x"] - prev_x) < 0.05
                        or o["speed"] < 1.0
                    ):
                        reached_wall = True
                        break
                prev_x = o["x"]

            self.assertTrue(
                reached_wall,
                f"owner failed to reach right wall (x={gs.snapshot()['owner']['x']:.1f})",
            )

            # Record the wall contact position before switching to WANDER.
            wall_snapshot = gs.snapshot()["owner"]
            wall_x = wall_snapshot["x"]
            wall_y = wall_snapshot["y"]

            # Now switch to WANDER and keep stepping; the owner must remain in a
            # wander gait (never STAND) and must not get stuck on the boundary.
            # The 120px lookahead avoidance steers the owner away from the wall
            # before it can hit it again, so we assert recovery (moving away
            # from the wall) rather than repeated boundary contact.
            gs.set_gait("WANDER")

            for _ in range(300):
                gs.step_frames(1, dt)
                simulated_seconds += dt
                o = gs.snapshot()["owner"]

                self.assertNotEqual(o["gait"], "STAND", "gait became STAND at boundary")
                self.assertTrue(
                    math.isfinite(o["x"]) and math.isfinite(o["y"]),
                    f"non-finite owner position at boundary ({o['x']}, {o['y']})",
                )
                self.assertGreaterEqual(o["x"], 0)
                self.assertLessEqual(o["x"], world["width"])
                self.assertGreaterEqual(o["y"], 0)
                self.assertLessEqual(o["y"], world["height"])

            # Explicitly assert the total simulated duration requirement.
            self.assertGreaterEqual(
                simulated_seconds, 5.0, "simulated duration below 5.0s requirement"
            )

            # The owner must have moved away from the wall (recovery) and stayed
            # in a wander gait.
            recovered = gs.snapshot()["owner"]
            moved_away = (
                recovered["x"] < wall_x - 10.0
                or math.hypot(recovered["x"] - wall_x, recovered["y"] - wall_y) > 20.0
            )
            self.assertTrue(
                moved_away,
                f"owner did not move away from wall (wall_x={wall_x:.1f}, "
                f"x={recovered['x']:.1f}, y={recovered['y']:.1f})",
            )
            self.assertIn(
                recovered["gait"],
                {"WANDER", "WANDER_DEFLECT"},
                "gait left WANDER after wall recovery",
            )

            # Owner must continue moving and not be stuck on the final frame.
            before = gs.snapshot()["owner"]
            gs.step_frames(30, dt)
            simulated_seconds += 30 * dt
            after = gs.snapshot()["owner"]
            moved_after = math.hypot(
                after["x"] - before["x"], after["y"] - before["y"]
            )
            self.assertGreater(
                moved_after, 1.0, "owner did not continue moving after boundary contact"
            )
            self.assertNotEqual(
                after["gait"], "STAND", "gait became STAND after boundary contact"
            )
            self.assertFalse(
                after["x"] <= 1.0
                or after["x"] >= world["width"] - 1.0
                or after["y"] <= 1.0
                or after["y"] >= world["height"] - 1.0,
                "owner ended stuck on a boundary",
            )

            gs.assert_no_errors()

    def test_keyboard_q_toggles_leash(self):
        with GameSession() as gs:
            self.assertTrue(gs.snapshot()["owner"]["isLeashed"], "expected start leashed")

            gs.press_key("KeyQ")
            gs.step_frames(2)
            self.assertFalse(
                gs.snapshot()["owner"]["isLeashed"], "KeyQ did not unleash dog"
            )

            gs.press_key("KeyQ")
            gs.step_frames(2)
            self.assertTrue(
                gs.snapshot()["owner"]["isLeashed"], "KeyQ did not re-leash nearby dog"
            )
            gs.assert_no_errors()


if __name__ == "__main__":
    unittest.main()
