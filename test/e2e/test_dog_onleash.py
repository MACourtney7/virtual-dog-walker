"""E2E tests for on-leash dog behavior: follow, settle, bounds."""

from __future__ import annotations

import math
import unittest

from harness import GameSession


def _wrap(angle: float) -> float:
    while angle > math.pi:
        angle -= 2 * math.pi
    while angle <= -math.pi:
        angle += 2 * math.pi
    return angle


class DogOnLeashTests(unittest.TestCase):
    def test_onleash_follow_speed_and_gait_phase(self):
        with GameSession() as gs:
            gs.set_leash(True)
            s0 = gs.snapshot()
            gs.set_keys(right=True)
            gs.step_frames(120)
            s1 = gs.snapshot()

            d0 = s0["dog"]
            d1 = s1["dog"]
            self.assertGreater(d1["x"] - d0["x"], 80, "dog did not follow +x")

            owner = s1["owner"]
            dist = math.hypot(d1["x"] - owner["x"], d1["y"] - owner["y"])
            self.assertLess(dist, 260, f"dog {dist:.1f}px from owner (leash too long)")

            self.assertGreater(
                abs(d1["gaitPhase"] - d0["gaitPhase"]), 1.0, "dog gaitPhase did not advance"
            )
            gs.assert_no_errors()

    def test_onleash_stop_no_90_degree_pivot(self):
        with GameSession() as gs:
            gs.set_leash(True)
            gs.set_keys(right=True)
            gs.step_frames(90)
            owner_angle = gs.snapshot()["owner"]["angle"]

            gs.set_keys()
            gs.step_frames(90)
            dog_angle = gs.snapshot()["dog"]["angle"]

            diff = abs(_wrap(dog_angle - owner_angle))
            self.assertLess(diff, 0.9, f"dog settled {diff:.3f} rad off owner heading")
            gs.assert_no_errors()

    def test_onleash_stays_in_world_bounds(self):
        with GameSession() as gs:
            gs.set_leash(True)
            world = gs.snapshot()["world"]
            gs.set_keys(right=True)
            gs.step_frames(120)
            dog = gs.snapshot()["dog"]
            self.assertGreaterEqual(dog["x"], 0)
            self.assertLessEqual(dog["x"], world["width"])
            self.assertGreaterEqual(dog["y"], 0)
            self.assertLessEqual(dog["y"], world["height"])
            gs.assert_no_errors()

    def test_onleash_praise_in_stride_does_not_stop_movement(self):
        with GameSession() as gs:
            gs.set_leash(True)
            gs.set_heading(0.0)
            gs.set_gait("WALK")
            gs.step_frames(45)

            gs.press_key("KeyR")
            gs.step_frames(10)

            snap = gs.snapshot()
            owner = snap["owner"]
            dog = snap["dog"]
            self.assertEqual(owner["gait"], "WALK", "praise halted owner gait")
            self.assertGreater(owner["speed"], 50, "praise halted owner movement")
            self.assertTrue(
                dog.get("emoteBubble"), "praise did not trigger dog emote bubble"
            )
            gs.assert_no_errors()

    def test_onleash_left_flank_all_cardinal_directions(self):
        directions = [
            ("right", {"right": True}, 0.0),
            ("down", {"down": True}, math.pi / 2),
            ("left", {"left": True}, math.pi),
            ("up", {"up": True}, -math.pi / 2),
        ]
        for name, keys, theta in directions:
            with self.subTest(direction=name):
                with GameSession() as gs:
                    gs.set_leash(True)
                    gs.set_keys(**keys)
                    # Hold the key long enough for the dog to settle into
                    # its heel slot before sampling the settled state.
                    gs.step_frames(150)

                    right_x = -math.sin(theta)
                    right_y = math.cos(theta)

                    def _lateral(snap):
                        owner = snap["owner"]
                        dog = snap["dog"]
                        return (dog["x"] - owner["x"]) * right_x + (
                            dog["y"] - owner["y"]
                        ) * right_y

                    # Owner heading must match the requested cardinal direction.
                    settled = gs.snapshot()
                    heading_diff = abs(_wrap(settled["owner"]["angle"] - theta))
                    self.assertLess(
                        heading_diff,
                        0.25,
                        f"owner heading {settled['owner']['angle']:.3f} rad "
                        f"does not match {name} ({theta:.3f} rad)",
                    )

                    # Settled final state must place the dog on the left flank.
                    settled_lateral = _lateral(settled)
                    self.assertLess(
                        settled_lateral,
                        -0.01,
                        f"dog not on owner's left flank while walking {name} "
                        f"(settled lateral {settled_lateral:.2f}px)",
                    )

                    # The flank must hold across the last 10 settled frames.
                    for i in range(10):
                        gs.step_frames(1)
                        lateral = _lateral(gs.snapshot())
                        self.assertLess(
                            lateral,
                            -0.01,
                            f"dog left flank not held while walking {name} "
                            f"(frame {i}, lateral {lateral:.2f}px)",
                        )

                    gs.assert_no_errors()

    def test_leash_reclip_refuses_when_dog_too_far(self):
        with GameSession() as gs:
            gs.set_leash(False)
            owner = gs.snapshot()["owner"]
            gs.set_dog_position(owner["x"] + 500, owner["y"])

            gs.press_key("KeyQ")
            gs.step_frames(2)

            self.assertFalse(
                gs.snapshot()["owner"]["isLeashed"],
                "re-clipped lead while dog was too far away",
            )
            gs.assert_no_errors()


if __name__ == "__main__":
    unittest.main()
