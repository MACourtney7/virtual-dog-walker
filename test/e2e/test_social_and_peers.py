"""E2E tests for remote peers and social interactions."""

from __future__ import annotations

import math
import unittest

from harness import GameSession


class SocialAndPeersTests(unittest.TestCase):
    def test_remote_peer_spawns_and_renders_without_errors(self):
        with GameSession() as gs:
            gs.spawn_remote_peer("peer-alpha")
            gs.step_frames(30)
            self.assertEqual(
                gs.snapshot()["remotePeerCount"], 1, "remote peer not registered"
            )
            gs.assert_no_errors()

            gs.clear_remote_peers()
            gs.step_frames(5)
            self.assertEqual(
                gs.snapshot()["remotePeerCount"], 0, "remote peer not cleared"
            )
            gs.assert_no_errors()

    def test_offleash_dog_social_interaction_with_peer_dog(self):
        with GameSession() as gs:
            gs.set_leash(False)
            owner = gs.snapshot()["owner"]
            gs.spawn_remote_peer("peer-beta", owner["x"] + 55, owner["y"])
            gs.set_dog_position(owner["x"] + 35, owner["y"])
            gs.trigger_remote_bark("peer-beta")

            social_states = {"PLAY_BOW", "SOCIAL_GREET", "PACK_PLAY"}
            saw_social = False
            saw_emote = False
            world = gs.snapshot()["world"]

            for _ in range(36):
                gs.step_frames(10)
                snap = gs.snapshot()
                dog = snap["dog"]
                if dog["state"] in social_states:
                    saw_social = True
                if dog.get("emoteBubble"):
                    saw_emote = True
                self.assertTrue(math.isfinite(dog["x"]), "dog x not finite")
                self.assertTrue(math.isfinite(dog["y"]), "dog y not finite")
                self.assertGreaterEqual(dog["x"], 0)
                self.assertLessEqual(dog["x"], world["width"])
                self.assertGreaterEqual(dog["y"], 0)
                self.assertLessEqual(dog["y"], world["height"])
                if saw_social and saw_emote:
                    break

            self.assertTrue(
                saw_social or saw_emote,
                "expected social state or emote with nearby peer",
            )
            gs.assert_no_errors()

    def test_social_interaction_and_anti_spinning(self):
        with GameSession() as gs:
            gs.set_leash(False)
            owner = gs.snapshot()["owner"]
            gs.spawn_remote_peer("peer-social-1", owner["x"] + 40, owner["y"])
            gs.spawn_remote_peer(
                "peer-social-2", owner["x"] + 220, owner["y"] + 120
            )

            dt = 1.0 / 60.0
            max_allowed_delta = 1.0
            max_large_turn_frames = 3
            min_peer_separation = 28.0

            # Settle for 10 frames before sampling.
            gs.step_frames(10)

            social_states = {"PLAY_BOW", "SOCIAL_GREET", "PACK_PLAY"}
            saw_social = False
            saw_emote = False
            prev_angle = None
            max_angle_delta = 0.0
            large_turn_frames = 0

            # Sample every frame for at least 3.0s (180 frames).
            for _ in range(180):
                gs.step_frames(1)
                snap = gs.snapshot()
                dog = snap["dog"]
                if dog["state"] in social_states:
                    saw_social = True
                if dog.get("emoteBubble") or dog.get("emote"):
                    saw_emote = True

                angle = dog["angle"]
                if prev_angle is not None:
                    delta = abs(
                        (angle - prev_angle + math.pi) % (2 * math.pi) - math.pi
                    )
                    max_angle_delta = max(max_angle_delta, delta)
                    if delta > max_allowed_delta:
                        large_turn_frames += 1
                prev_angle = angle

                peers = snap.get("remotePeers") or []
                for i in range(len(peers)):
                    for j in range(i + 1, len(peers)):
                        dx = peers[i]["x"] - peers[j]["x"]
                        dy = peers[i]["y"] - peers[j]["y"]
                        separation = math.hypot(dx, dy)
                        self.assertGreaterEqual(
                            separation,
                            min_peer_separation,
                            f"peers too close ({separation:.2f}px)",
                        )

            self.assertTrue(
                saw_social,
                "expected social interaction with nearby peer",
            )
            self.assertTrue(
                saw_emote,
                "expected emote reaction with nearby peer",
            )
            # Anti-spinning: allow a few single-frame state-transition turns,
            # but rapid spinning on the spot triggers many large deltas.
            self.assertLessEqual(
                large_turn_frames,
                max_large_turn_frames,
                f"dog appears to be spinning ({large_turn_frames} frames with "
                f"delta > {max_allowed_delta:.4f}, max delta "
                f"{max_angle_delta:.4f})",
            )

            gs.clear_remote_peers()
            gs.step_frames(5)
            self.assertEqual(
                gs.snapshot()["remotePeerCount"], 0, "remote peer not cleared"
            )
            gs.assert_no_errors()

    def test_remote_bark_reaction_without_errors(self):
        with GameSession() as gs:
            gs.spawn_remote_peer("peer-gamma")
            gs.trigger_remote_bark("peer-gamma")
            gs.step_frames(30)
            gs.assert_no_errors()


if __name__ == "__main__":
    unittest.main()
