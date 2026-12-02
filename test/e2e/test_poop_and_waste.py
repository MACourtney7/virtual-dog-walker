"""E2E tests for dog pooping, poop piles, and owner cleanup."""

from __future__ import annotations

import unittest

from harness import GameSession, KeyD


class PoopAndWasteTests(unittest.TestCase):
    def test_dog_pooping_spawns_pile_and_owner_cleans_up(self):
        with GameSession() as gs:
            gs.set_leash(True)
            snap = gs.snapshot()
            self.assertEqual(snap["poopPilesCount"], 0, "unexpected initial poop piles")
            self.assertFalse(snap["hasPoopBag"], "owner should start without poop bag")

            gs.trigger_poop()
            gs.step_frames(5)
            snap = gs.snapshot()
            dog = snap["dog"]
            self.assertEqual(dog["state"], "POOPING", "dog did not enter POOPING state")
            self.assertLess(dog["speed"], 15.0, "dog should freeze while squatting")

            gs.step_frames(180)
            snap = gs.snapshot()
            self.assertNotEqual(snap["dog"]["state"], "POOPING", "dog still pooping")
            self.assertGreaterEqual(
                snap["poopPilesCount"], 1, "no poop pile spawned after pooping"
            )

            gs.pick_up_nearest_poop()
            gs.step_frames(5)
            snap = gs.snapshot()
            self.assertTrue(snap["hasPoopBag"], "owner did not get poop bag")
            self.assertEqual(snap["poopPilesCount"], 0, "poop pile not removed")

            gs.dispose_poop_at_nearest_bin()
            gs.step_frames(5)
            snap = gs.snapshot()
            self.assertFalse(snap["hasPoopBag"], "poop bag not disposed")
            gs.assert_no_errors()

    def test_autonomous_poop_timer_triggers_single_pile_and_resets(self):
        with GameSession() as gs:
            gs.set_leash(True)
            snap = gs.snapshot()
            self.assertEqual(snap["poopPilesCount"], 0, "unexpected initial poop piles")

            # Advance simulated time until the autonomous poop timer fires.
            # The game loop clamps dt per frame, so step in small batches.
            # Use 0.5s batches so we reliably catch the 1.5s squat mid-batch.
            entered_pooping = False
            for _ in range(540):
                gs.step_frames(10, 0.05)
                snap = gs.snapshot()
                if snap["dog"]["state"] == "POOPING":
                    entered_pooping = True
                    break
            self.assertTrue(entered_pooping, "dog never entered POOPING autonomously")

            snap = gs.snapshot()
            self.assertEqual(snap["dog"]["state"], "POOPING", "dog not squatting")
            self.assertLess(
                snap["dog"]["speed"], 15.0, "dog should freeze while squatting"
            )

            # While squatting, hold a movement key and verify the owner is held
            # on-leash (cannot walk away) and the dog stays frozen.
            owner_squat_pos = (snap["owner"]["x"], snap["owner"]["y"])
            gs.set_keys(KeyD=True)
            gs.step_frames(15, 0.05)
            snap = gs.snapshot()
            self.assertEqual(snap["dog"]["state"], "POOPING", "dog left POOPING early")
            self.assertLess(
                snap["dog"]["speed"], 15.0, "dog should freeze while squatting"
            )
            owner_dx = abs(snap["owner"]["x"] - owner_squat_pos[0])
            owner_dy = abs(snap["owner"]["y"] - owner_squat_pos[1])
            self.assertLess(
                owner_dx, 15.0, "owner moved too far on X while dog squatting"
            )
            self.assertLess(
                owner_dy, 15.0, "owner moved too far on Y while dog squatting"
            )
            gs.set_keys()

            # Step through the remainder of the pooping duration; exactly one
            # pile should drop.
            gs.step_frames(30, 0.05)
            snap = gs.snapshot()
            self.assertNotEqual(snap["dog"]["state"], "POOPING", "dog still pooping")
            self.assertEqual(
                snap["poopPilesCount"], 1, "expected exactly one poop pile (no double drop)"
            )

            # Advance well past the poop timer; no duplicate pile should appear.
            gs.step_frames(200, 0.05)
            snap = gs.snapshot()
            self.assertEqual(
                snap["poopPilesCount"], 1, "duplicate poop pile dropped / timer not reset"
            )

            gs.pick_up_nearest_poop()
            gs.step_frames(5)
            snap = gs.snapshot()
            self.assertTrue(snap["hasPoopBag"], "owner did not get poop bag")
            self.assertEqual(snap["poopPilesCount"], 0, "poop pile not removed")

            gs.dispose_poop_at_nearest_bin()
            gs.step_frames(5)
            snap = gs.snapshot()
            self.assertFalse(snap["hasPoopBag"], "poop bag not disposed")
            gs.assert_no_errors()


if __name__ == "__main__":
    unittest.main()
