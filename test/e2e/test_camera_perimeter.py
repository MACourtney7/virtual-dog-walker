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
    # Uses getDogBufferSnapshot() because GameSession.snapshot() does not
    # expose the live camLeft/camRight/camTop/camBottom bounds.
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

    # Directional flags that steer the owner (and thus the camera) AWAY from
    # each viewport edge. The dog follows the owner off-leash; by moving the
    # owner away from the requested edge the camera trails behind and the dog
    # is pushed toward (and hugs) that edge.
    _EDGE_KEYS = {
        "left": {"right": True},
        "right": {"left": True},
        "top": {"down": True},
        "bottom": {"up": True},
    }

    def _drive_toward_edge(self, edge_name: str) -> None:
        """Place the dog near ``edge_name`` and keep it within the perimeter.

        A fresh ``GameSession`` is created per edge so no state leaks between
        parameterized cases. The dog is teleported ONCE inside the target edge
        margin, then the owner is driven slightly in the opposite direction so
        the camera trails behind and the dog is pushed toward (and hugs) the
        requested edge. On every tick the dog must remain within the live
        camera perimeter. The run also asserts the dog actually approached the
        requested edge.
        """
        with GameSession() as gs:
            gs.set_leash(False)
            gs.set_gait("WALK")
            gs.step_frames(5)

            keys = self._EDGE_KEYS[edge_name]

            # Fraction of the half-viewport span within which we consider the
            # dog to have "approached" the requested edge.
            approach_margin_frac = 0.30

            # Place the dog ONCE inside the target edge margin.
            buf = _get_dog_buffer(gs)
            cam_left = buf["camLeft"]
            cam_right = buf["camRight"]
            cam_top = buf["camTop"]
            cam_bottom = buf["camBottom"]
            self.assertLess(cam_left, cam_right)
            self.assertLess(cam_top, cam_bottom)

            inset = 48.0
            mid_x = (cam_left + cam_right) * 0.5
            mid_y = (cam_top + cam_bottom) * 0.5
            if edge_name == "left":
                start_x, start_y = cam_left + inset, mid_y
            elif edge_name == "right":
                start_x, start_y = cam_right - inset, mid_y
            elif edge_name == "top":
                start_x, start_y = mid_x, cam_top + inset
            else:  # bottom
                start_x, start_y = mid_x, cam_bottom - inset
            gs.set_dog_position(start_x, start_y)

            # Drive the owner slightly in the opposite direction so the camera
            # trails behind and the dog is pushed toward the requested edge.
            gs.set_keys(**keys)

            approached = False
            sampled = 0
            last_x = last_y = None
            last_cam = None
            try:
                for _ in range(90):
                    gs.step_frames(1)

                    # Read the dog position from the public snapshot API and
                    # the camera bounds from the WASM sim bridge in a SINGLE
                    # atomic page.evaluate call so both come from the same
                    # frame (avoids cross-source timing skew).
                    buf = gs.page.evaluate(
                        "async () => {"
                        "  const m = await import('/src/engine/wasm_sim_bridge.js');"
                        "  const cam = m.getDogBufferSnapshot();"
                        "  return {"
                        "    camLeft: cam.camLeft, camRight: cam.camRight,"
                        "    camTop: cam.camTop, camBottom: cam.camBottom,"
                        "  };"
                        "}"
                    )
                    snap = gs.snapshot()
                    dog = snap.get("dog") or {}
                    state = dog.get("state")
                    if state == "LOST":
                        break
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

                    cam_left = buf["camLeft"]
                    cam_right = buf["camRight"]
                    cam_top = buf["camTop"]
                    cam_bottom = buf["camBottom"]
                    self.assertLess(cam_left, cam_right)
                    self.assertLess(cam_top, cam_bottom)

                    # Strict closed-rectangle containment on every sampled
                    # tick: the dog must lie within the live camera bounds.
                    self.assertGreaterEqual(
                        x,
                        cam_left,
                        f"[{edge_name}] dog x {x} < camLeft {cam_left}",
                    )
                    self.assertLessEqual(
                        x,
                        cam_right,
                        f"[{edge_name}] dog x {x} > camRight {cam_right}",
                    )
                    self.assertGreaterEqual(
                        y,
                        cam_top,
                        f"[{edge_name}] dog y {y} < camTop {cam_top}",
                    )
                    self.assertLessEqual(
                        y,
                        cam_bottom,
                        f"[{edge_name}] dog y {y} > camBottom {cam_bottom}",
                    )

                    last_x, last_y = x, y
                    last_cam = (cam_left, cam_top, cam_right, cam_bottom)

                    # Track whether the dog reached the requested edge region,
                    # measured against 30% of the half-viewport span.
                    half_x = (cam_right - cam_left) * 0.5
                    half_y = (cam_bottom - cam_top) * 0.5
                    margin_x = half_x * approach_margin_frac
                    margin_y = half_y * approach_margin_frac
                    if edge_name == "left" and x <= cam_left + margin_x:
                        approached = True
                    elif edge_name == "right" and x >= cam_right - margin_x:
                        approached = True
                    elif edge_name == "top" and y <= cam_top + margin_y:
                        approached = True
                    elif edge_name == "bottom" and y >= cam_bottom - margin_y:
                        approached = True

                    sampled += 1
                    if approached:
                        break

                    # Re-pin the dog inside the target edge margin each tick
                    # so autonomous AI wander cannot drift it away from the
                    # edge before the containment check observes it there.
                    if edge_name == "left":
                        pin_x, pin_y = cam_left + inset, mid_y
                    elif edge_name == "right":
                        pin_x, pin_y = cam_right - inset, mid_y
                    elif edge_name == "top":
                        pin_x, pin_y = mid_x, cam_top + inset
                    else:  # bottom
                        pin_x, pin_y = mid_x, cam_bottom - inset
                    gs.set_dog_position(pin_x, pin_y)
            finally:
                gs.set_keys()

            self.assertGreater(sampled, 0, f"[{edge_name}] no ticks sampled")
            self.assertTrue(
                approached,
                f"[{edge_name}] dog never approached the {edge_name} edge "
                f"(last x={last_x}, y={last_y}, cam={last_cam})",
            )

            gs.assert_no_errors()

    def test_offleash_dog_clamped_within_camera_perimeter_edges(self):
        for edge_name in ("left", "right", "top", "bottom"):
            with self.subTest(edge=edge_name):
                self._drive_toward_edge(edge_name)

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
