"""E2E tests for warp gates: owner/dog alignment and off-leash carry."""

from __future__ import annotations

import math
import unittest

from harness import GameSession


class WarpTests(unittest.TestCase):
    def test_warp_aligns_owner_and_onleash_dog(self):
        with GameSession() as gs:
            gates = gs.get_warp_gates()
            self.assertTrue(gates, "no warp gates available")
            gate = gates[0]

            gs.set_leash(True)
            gs.warp_to(gate["targetZoneId"], gate["targetX"], gate["targetY"])
            gs.step_frames(10)
            snap = gs.snapshot()

            self.assertEqual(snap["zoneId"], gate["targetZoneId"])
            owner = snap["owner"]
            dog = snap["dog"]
            owner_dist = math.hypot(owner["x"] - gate["targetX"], owner["y"] - gate["targetY"])
            self.assertLess(owner_dist, 40, f"owner {owner_dist:.1f}px from warp target")
            dog_dist = math.hypot(dog["x"] - owner["x"], dog["y"] - owner["y"])
            self.assertLess(dog_dist, 140, f"dog {dog_dist:.1f}px from owner after warp")
            gs.assert_no_errors()

    def test_warp_carries_offleash_dog(self):
        with GameSession() as gs:
            gates = gs.get_warp_gates()
            self.assertTrue(gates, "no warp gates available")
            gate = gates[0]

            gs.set_leash(False)
            gs.step_frames(60)
            gs.warp_to(gate["targetZoneId"], gate["targetX"], gate["targetY"])
            gs.step_frames(10)
            snap = gs.snapshot()

            owner = snap["owner"]
            dog = snap["dog"]
            owner_dist = math.hypot(owner["x"] - gate["targetX"], owner["y"] - gate["targetY"])
            self.assertLess(owner_dist, 40, f"owner {owner_dist:.1f}px from warp target")
            dog_dist = math.hypot(dog["x"] - owner["x"], dog["y"] - owner["y"])
            self.assertLess(dog_dist, 160, f"dog {dog_dist:.1f}px from owner after warp")
            gs.assert_no_errors()

    def test_physical_warp_gate_traversal_and_zone_loop(self):
        with GameSession() as gs:
            start_zone = gs.snapshot()["zoneId"]
            gates = gs.get_warp_gates()
            self.assertTrue(gates, "no warp gates available")

            # Pick a gate that leads somewhere other than the start zone.
            gate = next(
                (g for g in gates if g["targetZoneId"] != start_zone), gates[0]
            )

            gs.set_gait("WALK")
            arrived = False
            for _ in range(1200):
                snap = gs.snapshot()
                if snap["zoneId"] != start_zone:
                    arrived = True
                    break
                owner = snap["owner"]
                dx = gate["x"] - owner["x"]
                dy = gate["y"] - owner["y"]
                if math.hypot(dx, dy) < 1e-6:
                    gs.step_frames(1)
                    continue
                gs.set_heading(math.atan2(dy, dx))
                gs.step_frames(1)

            self.assertTrue(
                arrived,
                f"owner never physically reached gate in zone {start_zone}",
            )
            new_zone = gs.snapshot()["zoneId"]
            self.assertNotEqual(new_zone, start_zone, "zone did not change")

            # Continue wandering in the new zone to confirm a clean loop.
            gs.set_gait("WANDER")
            gs.step_frames(120)
            snap = gs.snapshot()
            self.assertIn(
                snap["zoneId"],
                {start_zone, new_zone},
                "unexpected zone after wandering",
            )
            gs.assert_no_errors()

    def test_all_clifton_commons_gates_warp_cleanly(self):
        with GameSession() as gs:
            gates = gs.get_warp_gates()
            self.assertGreaterEqual(
                len(gates), 2, "expected at least 2 clifton-commons warp gates"
            )

        for gate in gates:
            with GameSession() as gs:
                gs.set_leash(True)
                gs.warp_to(gate["targetZoneId"], gate["targetX"], gate["targetY"])
                gs.step_frames(10)
                snap = gs.snapshot()

                self.assertEqual(
                    snap["zoneId"],
                    gate["targetZoneId"],
                    "warp did not change zone",
                )
                self.assertGreater(
                    snap.get("warpCooldown", 0), 0, "warp cooldown not set"
                )
                owner = snap["owner"]
                dog = snap["dog"]
                owner_dist = math.hypot(
                    owner["x"] - gate["targetX"], owner["y"] - gate["targetY"]
                )
                self.assertLess(
                    owner_dist, 40, f"owner {owner_dist:.1f}px from warp target"
                )
                dog_dist = math.hypot(dog["x"] - owner["x"], dog["y"] - owner["y"])
                self.assertLess(
                    dog_dist, 140, f"dog {dog_dist:.1f}px from owner after warp"
                )
                self.assertTrue(
                    snap["ball"]["inOwnerPossession"],
                    "ball not returned to owner after warp",
                )
                gs.assert_no_errors()


if __name__ == "__main__":
    unittest.main()
