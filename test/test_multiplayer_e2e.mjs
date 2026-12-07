import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");
const DIST_DIR = path.join(PROJECT_ROOT, "dist");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".wasm": "application/wasm",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
};

function startDistServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || "/").split("?")[0];
      const relPath = reqPath === "/" ? "index.html" : reqPath.replace(/^\/+/, "");
      const filePath = path.resolve(DIST_DIR, relPath);
      if (!filePath.startsWith(DIST_DIR)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }
      fs.readFile(filePath, (err, data) => {
        if (err) {
          res.writeHead(404);
          res.end("Not Found");
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
        res.end(data);
      });
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, port: typeof addr === "object" && addr ? addr.port : 0 });
    });
  });
}

async function run() {
  if (!fs.existsSync(path.join(DIST_DIR, "index.html"))) {
    throw new Error(`Missing ${path.join(DIST_DIR, "index.html")}. Run 'npm run build' first.`);
  }

  const { chromium } = await import("playwright");
  const { server, port } = await startDistServer();
  const roomId = `e2e-mesh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const url = `http://127.0.0.1:${port}/?room=${roomId}`;
  const workerOrigin = process.env.WORKER_HTTP_ORIGIN || "";

  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const makeProfile = (name) =>
      JSON.stringify({
        name,
        jacketColor: "#1e3a8a",
        dogSlot: {
          name: "Ziggy",
          coatKey: "chocolate_tan",
          collarColor: "#dc2626",
          personality: { playfulness: 3, shyness: 2, barkyness: 2, obedience: 4 },
        },
      });

    const contextA = await browser.newContext();
    const contextB = await browser.newContext();

    for (const [ctx, name] of [
      [contextA, "WalkerA"],
      [contextB, "WalkerB"],
    ]) {
      await ctx.addInitScript(
        ({ profileJson, originOverride }) => {
          localStorage.setItem("vdw_walker_profile", profileJson);
          if (originOverride) {
            window.WORKER_HTTP_ORIGIN = originOverride;
          }
        },
        { profileJson: makeProfile(name), originOverride: workerOrigin }
      );
    }

    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();
    const errorsA = [];
    const errorsB = [];
    pageA.on("pageerror", (e) => errorsA.push(String(e)));
    pageB.on("pageerror", (e) => errorsB.push(String(e)));

    await Promise.all([
      pageA.goto(url, { waitUntil: "domcontentloaded" }),
      pageB.goto(url, { waitUntil: "domcontentloaded" }),
    ]);

    const expectedBadge = `🔒 Meadow (${roomId})`;
    await Promise.all([
      pageA.waitForFunction(
        (exp) => document.getElementById("hud-mode-badge")?.textContent?.trim() === exp,
        expectedBadge,
        { timeout: 25000 }
      ),
      pageB.waitForFunction(
        (exp) => document.getElementById("hud-mode-badge")?.textContent?.trim() === exp,
        expectedBadge,
        { timeout: 25000 }
      ),
    ]);

    await Promise.all([
      pageA.waitForFunction(
        () => document.getElementById("hud-player-count")?.textContent?.includes("2"),
        null,
        { timeout: 25000 }
      ),
      pageB.waitForFunction(
        () => document.getElementById("hud-player-count")?.textContent?.includes("2"),
        null,
        { timeout: 25000 }
      ),
    ]);

    // Live chat replication check: Tab A -> Tab B
    const testMsg = `hello-mesh-${Date.now()}`;
    await pageA.evaluate(() => {
      const c = document.getElementById("chat-container");
      if (c) c.style.display = "block";
    });
    const chatInput = pageA.locator("#chat-input");
    await chatInput.waitFor({ state: "visible", timeout: 5000 });
    await chatInput.fill(testMsg);
    await chatInput.press("Enter");

    await pageB.waitForFunction(
      (msg) => document.body.innerText.includes(msg),
      testMsg,
      { timeout: 10000 }
    );

    // Phase 2: Host (Tab A) hard-reloads back into the same room; Joiner (Tab B) must recover mesh to 2 players
    await pageA.reload({ waitUntil: "domcontentloaded" });
    await Promise.all([
      pageA.waitForFunction(
        () => document.getElementById("hud-player-count")?.textContent?.includes("2"),
        null,
        { timeout: 25000 }
      ),
      pageB.waitForFunction(
        () => document.getElementById("hud-player-count")?.textContent?.includes("2"),
        null,
        { timeout: 25000 }
      ),
    ]);

    assert.deepEqual(errorsA, [], `Page A errors: ${errorsA.join("; ")}`);
    assert.deepEqual(errorsB, [], `Page B errors: ${errorsB.join("; ")}`);
    console.log(`✅ Multiplayer E2E passed in room ${roomId}`);
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

run().catch((err) => {
  console.error("❌ Multiplayer E2E failed:", err);
  process.exit(1);
});
