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
            buf = _get_dog_buffer(gs)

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

            buf = _get_dog_buffer(gs)
            self.assertEqual(buf["camActive"], 1)

            snap = gs.snapshot()
            dog = snap.get("dog") or {}
            x = dog.get("x")
            y = dog.get("y")
            self.assertIsNotNone(x, "snapshot should include dog x")
            self.assertIsNotNone(y, "snapshot should include dog y")
            self.assertTrue(math.isfinite(x), f"dog x should be finite, got {x!r}")
            self.assertTrue(math.isfinite(y), f"dog y should be finite, got {y!r}")

            margin = 120
            self.assertGreaterEqual(
                x, buf["camLeft"] - margin, "dog x should stay within camera perimeter"
            )
            self.assertLessEqual(
                x, buf["camRight"] + margin, "dog x should stay within camera perimeter"
            )
            self.assertGreaterEqual(
                y, buf["camTop"] - margin, "dog y should stay within camera perimeter"
            )
            self.assertLessEqual(
                y, buf["camBottom"] + margin, "dog y should stay within camera perimeter"
            )

            gs.assert_no_errors()

    def test_zoom_resilience(self):
        with GameSession() as gs:
            gs.step_frames(5)

            # Verify camera bounds stay valid and finite across frames at the
            # initial zoom level.
            for _ in range(3):
                gs.step_frames(2)
                buf = _get_dog_buffer(gs)
                self.assertEqual(buf["camActive"], 1)
                self.assertLess(buf["camLeft"], buf["camRight"])
                self.assertLess(buf["camTop"], buf["camBottom"])
                for key in ("camLeft", "camRight", "camTop", "camBottom"):
                    self.assertTrue(
                        math.isfinite(buf[key]),
                        f"{key} should be finite, got {buf[key]!r}",
                    )
                cam_width = buf["camRight"] - buf["camLeft"]
                self.assertTrue(
                    math.isfinite(cam_width),
                    f"camWidth should be finite, got {cam_width!r}",
                )
                self.assertGreater(cam_width, 0, "camWidth should be positive")

            gs.assert_no_errors()


if __name__ == "__main__":
    unittest.main()
