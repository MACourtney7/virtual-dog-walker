#!/usr/bin/env python3
"""Unit tests for proximity bridge separation in zero_mesh_network.js.

Verifies that proximity cluster teardown only closes proximity bridges and
never the main gameMesh bridge, and that syncProximityCluster skips peers
that are not present in meshPeerIds.
"""

import json
import os
import shutil
import subprocess
import textwrap
import unittest

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SRC_FILE = os.path.join(REPO_ROOT, "src", "net", "zero_mesh_network.js")


def _node_available():
    return shutil.which("node") is not None


HARNESS = textwrap.dedent(
    """
    import { ZeroMeshNetworkManager } from './src/net/zero_mesh_network.js';

    function makeBridge(label, log) {
      return {
        pc: undefined,
        dc: null,
        async createOfferSdp() { return 'offer-' + label; },
        async acceptOfferAndCreateAnswerSdp() { return 'answer-' + label; },
        async applyAnswerSdp() {},
        close() { log.push(label); }
      };
    }

    const log = [];
    const mgr = new ZeroMeshNetworkManager({ roomId: 'test-room' });
    mgr.peerId = 'peer-a';

    // Main gameMesh bridge for peer-b.
    const gameBridge = makeBridge('game-b', log);
    mgr.activeBridges.set('peer-b', gameBridge);

    // Proximity bridge for peer-b.
    const proxBridge = makeBridge('prox-b', log);
    mgr.activeProximityBridges.set('peer-b', proxBridge);

    // Simulate leaving the proximity cluster.
    mgr.activeClusterPeerIds = new Set(['peer-b']);
    await mgr.syncProximityCluster([]);

    const result = {
      closed: log.slice(),
      gameBridgeStillPresent: mgr.activeBridges.has('peer-b'),
      proxBridgeRemoved: !mgr.activeProximityBridges.has('peer-b')
    };

    // Now verify syncProximityCluster skips peers not in meshPeerIds.
    const log2 = [];
    const mgr2 = new ZeroMeshNetworkManager({ roomId: 'test-room-2' });
    mgr2.peerId = 'peer-a';
    mgr2.wasmMod = { WasmWebRtcEngine: function () {} };
    mgr2.proximityMesh = { local_public_key: () => new Uint8Array(32) };
    mgr2.gameMesh = {
      send_direct_state: () => { log2.push('sent'); }
    };
    // peer-x is NOT in meshPeerIds.
    mgr2.meshPeerIds = new Set();
    mgr2.activeClusterPeerIds = new Set();
    await mgr2.syncProximityCluster(['peer-x']);

    result.skippedSend = log2.length === 0;
    result.pendingEmpty = mgr2.pendingProximityEngines.size === 0;

    console.log(JSON.stringify(result));
    """
)


@unittest.skipUnless(
    _node_available() and os.path.isfile(SRC_FILE),
    "node or zero_mesh_network.js unavailable",
)
class TestProximityBridges(unittest.TestCase):
    def test_proximity_bridge_separation(self):
        harness_path = os.path.join(REPO_ROOT, "_proximity_bridge_harness.mjs")
        with open(harness_path, "w", encoding="utf-8") as fh:
            fh.write(HARNESS)
        try:
            proc = subprocess.run(
                ["node", harness_path],
                cwd=REPO_ROOT,
                capture_output=True,
                text=True,
                timeout=60,
            )
        finally:
            try:
                os.remove(harness_path)
            except OSError:
                pass

        self.assertEqual(proc.returncode, 0, f"node harness failed: {proc.stderr}")
        out = proc.stdout.strip().splitlines()
        self.assertTrue(out, f"no output from harness: {proc.stderr}")
        result = json.loads(out[-1])

        # Leaving the proximity cluster must close ONLY the proximity bridge.
        self.assertIn("prox-b", result["closed"], result)
        self.assertNotIn("game-b", result["closed"], result)
        self.assertTrue(result["gameBridgeStillPresent"], result)
        self.assertTrue(result["proxBridgeRemoved"], result)

        # syncProximityCluster must skip peers not in meshPeerIds.
        self.assertTrue(result["skippedSend"], result)
        self.assertTrue(result["pendingEmpty"], result)


if __name__ == "__main__":
    unittest.main()
