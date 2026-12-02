"""E2E tests for warp gates: physical traversal, owner/dog alignment, carry.

All warp interactions in this module are performed by *physically steering*
the owner into a warp gate (``set_heading`` + ``set_gait("WALK")``). The
``gs.warp_to(...)`` teleport helper is intentionally NOT used here; a static
source assertion below enforces that.
"""

from __future__ import annotations

import ast
import math
import pathlib
import unittest

from harness import GameSession

# Simulated-time budget for a single physical zone traversal (seconds).
TRAVERSAL_TIMEOUT_S = 30.0
# Frames per simulated second (matches the game loop's fixed timestep).
FRAMES_PER_SECOND = 60
# Hard cap on frames per traversal derived from the timeout budget.
MAX_FRAMES_PER_TRAVERSAL = int(TRAVERSAL_TIMEOUT_S * FRAMES_PER_SECOND)


def _steer_to_gate(gs: GameSession, gate: dict, max_frames: int) -> bool:
    """Physically walk the owner into ``gate``.

    Returns ``True`` if the zone changed (warp fired) within ``max_frames``.
    """
    start_zone = gs.snapshot()["zoneId"]
    gs.set_gait("JOG")
    for _ in range(max_frames):
        snap = gs.snapshot()
        if snap["zoneId"] != start_zone:
            return True
        owner = snap["owner"]
        dx = gate["x"] - owner["x"]
        dy = gate["y"] - owner["y"]
        if math.hypot(dx, dy) < 1e-6:
            gs.step_frames(1)
            continue
        gs.set_heading(math.atan2(dy, dx))
        gs.step_frames(1)
    return gs.snapshot()["zoneId"] != start_zone


def _pick_gate_leaving_zone(gates: list, zone_id: str) -> dict | None:
    """Return a gate whose target zone differs from ``zone_id`` (or ``None``)."""
    for gate in gates:
        if gate["targetZoneId"] != zone_id:
            return gate
    return None


class WarpTests(unittest.TestCase):
    def test_source_contains_no_warp_to_calls(self):
        """Static guard: this test module must not use the ``warp_to`` helper."""
        source_path = pathlib.Path(__file__).resolve()
        source = source_path.read_text(encoding="utf-8")
        tree = ast.parse(source, filename=str(source_path))

        offenders = []
        for node in ast.walk(tree):
            if isinstance(node, ast.Call):
                func = node.func
                # Match ``warp_to(...)`` and ``<obj>.warp_to(...)``.
                if isinstance(func, ast.Name) and func.id == "warp_to":
                    offenders.append(node.lineno)
                elif isinstance(func, ast.Attribute) and func.attr == "warp_to":
                    offenders.append(node.lineno)

        self.assertEqual(
            offenders,
            [],
            f"test_warps.py must not call warp_to(); found at lines {offenders}",
        )

    def test_physical_warp_aligns_owner_and_onleash_dog(self):
        with GameSession() as gs:
            start_zone = gs.snapshot()["zoneId"]
            gates = gs.get_warp_gates()
            self.assertTrue(gates, "no warp gates available")
            gate = _pick_gate_leaving_zone(gates, start_zone) or gates[0]

            gs.set_leash(True)
            arrived = _steer_to_gate(gs, gate, MAX_FRAMES_PER_TRAVERSAL)
            self.assertTrue(
                arrived,
                f"owner never physically reached gate in zone {start_zone}",
            )
            gs.step_frames(10)
            snap = gs.snapshot()

            self.assertEqual(snap["zoneId"], gate["targetZoneId"])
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
            gs.assert_no_errors()

    def test_physical_warp_carries_offleash_dog(self):
        with GameSession() as gs:
            start_zone = gs.snapshot()["zoneId"]
            gates = gs.get_warp_gates()
            self.assertTrue(gates, "no warp gates available")
            gate = _pick_gate_leaving_zone(gates, start_zone) or gates[0]

            gs.set_leash(False)
            gs.step_frames(60)
            arrived = _steer_to_gate(gs, gate, MAX_FRAMES_PER_TRAVERSAL)
            self.assertTrue(
                arrived,
                f"owner never physically reached gate in zone {start_zone}",
            )
            gs.step_frames(10)
            snap = gs.snapshot()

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
                dog_dist, 160, f"dog {dog_dist:.1f}px from owner after warp"
            )
            gs.assert_no_errors()

    def test_physical_warp_gate_traversal_and_zone_loop(self):
        with GameSession() as gs:
            z0 = gs.snapshot()["zoneId"]
            gates = gs.get_warp_gates()
            self.assertTrue(gates, "no warp gates available")

            # --- Traversal 1: Z0 -> Z1 ---
            gate1 = _pick_gate_leaving_zone(gates, z0)
            self.assertIsNotNone(
                gate1, f"no gate leaves start zone {z0}"
            )
            frames_used = 0
            arrived1 = False
            gs.set_gait("JOG")
            for _ in range(MAX_FRAMES_PER_TRAVERSAL):
                snap = gs.snapshot()
                if snap["zoneId"] != z0:
                    arrived1 = True
                    break
                owner = snap["owner"]
                dx = gate1["x"] - owner["x"]
                dy = gate1["y"] - owner["y"]
                if math.hypot(dx, dy) < 1e-6:
                    gs.step_frames(1)
                    frames_used += 1
                    continue
                gs.set_heading(math.atan2(dy, dx))
                gs.step_frames(1)
                frames_used += 1

            self.assertTrue(
                arrived1,
                f"owner never physically reached gate in zone {z0} "
                f"within {TRAVERSAL_TIMEOUT_S:.1f}s",
            )
            z1 = gs.snapshot()["zoneId"]
            self.assertNotEqual(z1, z0, "zone did not change on first traversal")

            # --- Traversal 2: Z1 -> Z2 ---
            gates2 = gs.get_warp_gates()
            self.assertTrue(gates2, "no warp gates available in second zone")
            # Prefer a forward gate that does not bounce back to the origin
            # zone; fall back to any gate leaving Z1 if none exists.
            forward_gates = [
                g for g in gates2 if g["targetZoneId"] != z0
            ]
            if forward_gates:
                gate2 = _pick_gate_leaving_zone(forward_gates, z1)
                self.assertIsNotNone(
                    gate2, f"no forward gate leaves intermediate zone {z1}"
                )
                expect_forward = True
            else:
                gate2 = _pick_gate_leaving_zone(gates2, z1)
                self.assertIsNotNone(
                    gate2, f"no gate leaves intermediate zone {z1}"
                )
                expect_forward = False
            arrived2 = False
            gs.set_gait("JOG")
            for _ in range(MAX_FRAMES_PER_TRAVERSAL):
                snap = gs.snapshot()
                if snap["zoneId"] != z1:
                    arrived2 = True
                    break
                owner = snap["owner"]
                dx = gate2["x"] - owner["x"]
                dy = gate2["y"] - owner["y"]
                if math.hypot(dx, dy) < 1e-6:
                    gs.step_frames(1)
                    frames_used += 1
                    continue
                gs.set_heading(math.atan2(dy, dx))
                gs.step_frames(1)
                frames_used += 1

            self.assertTrue(
                arrived2,
                f"owner never physically reached gate in zone {z1} "
                f"within {TRAVERSAL_TIMEOUT_S:.1f}s",
            )
            z2 = gs.snapshot()["zoneId"]
            self.assertNotEqual(z2, z1, "zone did not change on second traversal")

            if expect_forward:
                self.assertNotEqual(
                    z2, z0, "forward gate traversal returned to origin zone"
                )
            else:
                # Z1 only had a gate back to the origin zone; that is the
                # only valid outcome.
                self.assertEqual(
                    z2, z0, "expected backtrack to origin zone from Z1"
                )

            # Explicit simulated-duration budget across both traversals.
            sim_time = frames_used / FRAMES_PER_SECOND
            self.assertGreaterEqual(
                sim_time,
                10.0,
                "simulated duration accounting failed",
            )
            self.assertLessEqual(
                sim_time,
                2 * TRAVERSAL_TIMEOUT_S,
                f"two traversals took {sim_time:.2f}s, "
                f"exceeding {2 * TRAVERSAL_TIMEOUT_S:.1f}s budget",
            )

            # Continue wandering in the new zone to confirm a clean loop.
            gs.set_gait("WANDER")
            gs.step_frames(120)
            snap = gs.snapshot()
            self.assertIn(
                snap["zoneId"],
                {z0, z1, z2},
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
                start_zone = gs.snapshot()["zoneId"]
                gs.set_leash(True)
                arrived = _steer_to_gate(gs, gate, MAX_FRAMES_PER_TRAVERSAL)
                self.assertTrue(
                    arrived,
                    f"owner never physically reached gate in zone {start_zone}",
                )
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
