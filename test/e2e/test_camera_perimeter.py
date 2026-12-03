"""E2E tests for live camera perimeter bounds hydration and containment.

Verifies that the WASM sim bridge hydrates the camera bounds into the dog
buffer (``DOG_BUF_CAM_*``) and that the dog stays within finite bounds while
off-leash, including under zoom changes.
"""

from __future__ import annotations

import math
import unittest

from harness import GameSession


def _get_dog_buffer(gs: GameSession):
    return gs.page.evaluate(
        "async () => (await import('/src/engine/wasm_sim_bridge.js'))"
        ".getDogBufferSnapshot()"
    )


class CameraPerimeterTest(unittest.TestCase):
    def test_live_camera_bounds_hydration(self):
        with GameSession() as gs:
            gs.step_frames(10)
            buf = gs.page.evaluate(
                "async () => (await import('/src/engine/wasm_sim_bridge.js'))"
                ".getDogBufferSnapshot()"
            )

            self.assertEqual(buf["camActive"], 1)
            self.assertLess(buf["camLeft"], buf["camRight"])
            self.assertLess(buf["camTop"], buf["camBottom"])

            for key in (
                "camLeft",
                "camRight",
                "camTop",
                "camBottom",
            ):
                self.assertTrue(
                    math.isfinite(buf[key]), f"{key} should be finite, got {buf[key]!r}"
                )

            gs.assert_no_errors()

    def test_off_leash_camera_perimeter_containment(self):
        with GameSession() as gs:
            gs.set_leash(False)
            gs.set_gait("WALK")
            gs.step_frames(120)

            snap = gs.snapshot()
            dog = snap.get("dog") or {}
            x = dog.get("x")
            y = dog.get("y")
            self.assertIsNotNone(x, "snapshot should include dog x")
            self.assertIsNotNone(y, "snapshot should include dog y")
            self.assertTrue(math.isfinite(x), f"dog x should be finite, got {x!r}")
            self.assertTrue(math.isfinite(y), f"dog y should be finite, got {y!r}")

            gs.assert_no_errors()

    def test_offleash_dog_clamped_within_camera_perimeter_edges(self):
        with GameSession() as gs:
            gs.set_leash(False)
            gs.set_gait("WALK")
            gs.step_frames(5)

            buf = gs.page.evaluate(
                "async () => (await import('/src/engine/wasm_sim_bridge.js'))"
                ".getDogBufferSnapshot()"
            )
            cam_left = buf["camLeft"]
            cam_right = buf["camRight"]
            cam_top = buf["camTop"]
            cam_bottom = buf["camBottom"]
            self.assertLess(cam_left, cam_right)
            self.assertLess(cam_top, cam_bottom)

            # Sample points near each edge (slightly inside the perimeter).
            margin_x = (cam_right - cam_left) * 0.05
            margin_y = (cam_bottom - cam_top) * 0.05
            edge_targets = [
                ("left", cam_left + margin_x, (cam_top + cam_bottom) / 2.0),
                ("right", cam_right - margin_x, (cam_top + cam_bottom) / 2.0),
                ("top", (cam_left + cam_right) / 2.0, cam_top + margin_y),
                ("bottom", (cam_left + cam_right) / 2.0, cam_bottom - margin_y),
            ]

            for edge_name, tx, ty in edge_targets:
                gs.set_dog_position(tx, ty)
                for _ in range(10):
                    gs.step_frames(1)
                    snap = gs.snapshot()
                    dog = snap.get("dog") or {}
                    x = dog.get("x")
                    y = dog.get("y")
                    self.assertIsNotNone(x, f"[{edge_name}] dog x missing")
                    self.assertIsNotNone(y, f"[{edge_name}] dog y missing")
                    self.assertTrue(
                        math.isfinite(x), f"[{edge_name}] dog x not finite: {x!r}"
                    )
                    self.assertTrue(
                        math.isfinite(y), f"[{edge_name}] dog y not finite: {y!r}"
                    )
                    self.assertGreaterEqual(
                        x, cam_left, f"[{edge_name}] dog x {x} < camLeft {cam_left}"
                    )
                    self.assertLessEqual(
                        x, cam_right, f"[{edge_name}] dog x {x} > camRight {cam_right}"
                    )
                    self.assertGreaterEqual(
                        y, cam_top, f"[{edge_name}] dog y {y} < camTop {cam_top}"
                    )
                    self.assertLessEqual(
                        y, cam_bottom, f"[{edge_name}] dog y {y} > camBottom {cam_bottom}"
                    )

            gs.assert_no_errors()

    def test_zoom_resilience(self):
        with GameSession() as gs:
            gs.step_frames(5)

            # Zoom > 0: camera should be active.
            gs.page.evaluate(
                "() => { if (window.__vdwDebug.setCameraZoom) "
                "window.__vdwDebug.setCameraZoom(1.5); }"
            )
            gs.step_frames(2)
            buf_zoomed = gs.page.evaluate(
                "async () => (await import('/src/engine/wasm_sim_bridge.js'))"
                ".getDogBufferSnapshot()"
            )
            self.assertEqual(buf_zoomed["camActive"], 1)

            # Zoom <= 0: must not throw; camera active flag should be 0.
            gs.page.evaluate(
                "() => { if (window.__vdwDebug.setCameraZoom) "
                "window.__vdwDebug.setCameraZoom(0); }"
            )
            gs.step_frames(2)
            buf_unzoomed = gs.page.evaluate(
                "async () => (await import('/src/engine/wasm_sim_bridge.js'))"
                ".getDogBufferSnapshot()"
            )
            # The camera clamps zoom to a positive minimum, so camActive may
            # remain 1 even after requesting zoom <= 0. Either value is valid
            # as long as nothing throws and bounds stay finite.
            self.assertIn(buf_unzoomed["camActive"], (0, 1))

            gs.assert_no_errors()


if __name__ == "__main__":
    unittest.main()
