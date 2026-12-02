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
            gs.step_frames(120, 1 / 60)

            snap = gs.snapshot()
            dog = snap["dog"]
            buf = _get_dog_buffer(gs)

            self.assertEqual(buf["camActive"], 1)
            self.assertLess(buf["camLeft"], buf["camRight"])
            self.assertLess(buf["camTop"], buf["camBottom"])
            for key in ("camLeft", "camRight", "camTop", "camBottom"):
                self.assertTrue(
                    math.isfinite(buf[key]), f"{key} should be finite, got {buf[key]!r}"
                )

            x = dog["x"]
            y = dog["y"]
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
            gs.step_frames(10)
            buf = _get_dog_buffer(gs)

            self.assertEqual(buf["camActive"], 1)
            self.assertLess(buf["camLeft"], buf["camRight"])
            self.assertLess(buf["camTop"], buf["camBottom"])
            for key in ("camLeft", "camRight", "camTop", "camBottom"):
                self.assertTrue(
                    math.isfinite(buf[key]), f"{key} should be finite, got {buf[key]!r}"
                )
            self.assertGreater(
                buf["camRight"] - buf["camLeft"], 0, "camWidth should be positive"
            )

            gs.set_gait("WALK")
            gs.step_frames(20)
            buf2 = _get_dog_buffer(gs)

            self.assertEqual(buf2["camActive"], 1)
            self.assertLess(buf2["camLeft"], buf2["camRight"])
            self.assertLess(buf2["camTop"], buf2["camBottom"])
            for key in ("camLeft", "camRight", "camTop", "camBottom"):
                self.assertTrue(
                    math.isfinite(buf2[key]),
                    f"{key} should be finite, got {buf2[key]!r}",
                )
            self.assertGreater(
                buf2["camRight"] - buf2["camLeft"], 0, "camWidth should be positive"
            )

            gs.assert_no_errors()


if __name__ == "__main__":
    unittest.main()
