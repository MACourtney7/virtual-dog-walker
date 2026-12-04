import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const WASM_CONSTANTS_PATH = path.join(
  REPO_ROOT,
  "src",
  "engine",
  "wasm_constants.js",
);

const EXPECTED_NAMESPACES = [
  "world",
  "dog",
  "owner",
  "care",
  "ball",
  "npc",
  "collision",
];

const REQUIRED_WASM_CONSTANT_KEYS = Object.freeze([
  "DEFAULT_HUNGER_DURATION_MS",
  "DEFAULT_GROOMING_DURATION_MS",
  "DEFAULT_TIREDNESS_DURATION_MS",
]);

const EXPECTED_CARE_DURATIONS = Object.freeze({
  DEFAULT_HUNGER_DURATION_MS: 120000,
  DEFAULT_GROOMING_DURATION_MS: 180000,
  DEFAULT_TIREDNESS_DURATION_MS: 180000,
});

function runRustExport() {
  const stdout = execFileSync(
    "cargo",
    [
      "run",
      "--quiet",
      "--bin",
      "export_wasm_constants",
      "--manifest-path",
      "crates/dog_walker_core/Cargo.toml",
      "--",
      "--format",
      "json",
    ],
    {
      cwd: REPO_ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  return JSON.parse(stdout);
}

function runRustExportJs() {
  return execFileSync(
    "cargo",
    [
      "run",
      "--quiet",
      "--bin",
      "export_wasm_constants",
      "--manifest-path",
      "crates/dog_walker_core/Cargo.toml",
      "--",
      "--format",
      "js",
    ],
    {
      cwd: REPO_ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
}

function describeMismatch(rust, js) {
  const lines = [];
  const rustKeys = Object.keys(rust);
  const jsKeys = Object.keys(js);

  for (const ns of rustKeys) {
    if (!(ns in js)) {
      lines.push(`namespace "${ns}" present in Rust but missing in JS`);
      continue;
    }
    const rustNs = rust[ns] ?? {};
    const jsNs = js[ns] ?? {};
    const allKeys = new Set([...Object.keys(rustNs), ...Object.keys(jsNs)]);
    for (const key of allKeys) {
      const inRust = key in rustNs;
      const inJs = key in jsNs;
      if (inRust && !inJs) {
        lines.push(`[${ns}] key "${key}" present in Rust but missing in JS`);
      } else if (!inRust && inJs) {
        lines.push(`[${ns}] key "${key}" present in JS but missing in Rust`);
      } else if (rustNs[key] !== jsNs[key]) {
        lines.push(
          `[${ns}] key "${key}" differs: Rust=${JSON.stringify(
            rustNs[key],
          )} JS=${JSON.stringify(jsNs[key])}`,
        );
      }
    }
  }
  for (const ns of jsKeys) {
    if (!(ns in rust)) {
      lines.push(`namespace "${ns}" present in JS but missing in Rust`);
    }
  }
  return lines.join("\n");
}

test("WASM_CONSTANTS matches Rust export_wasm_constants output", async () => {
  const rust = runRustExport();
  const { WASM_CONSTANTS } = await import("../../src/engine/wasm_constants.js");

  try {
    assert.deepStrictEqual(rust, WASM_CONSTANTS);
  } catch (err) {
    const detail = describeMismatch(rust, WASM_CONSTANTS);
    assert.fail(
      `WASM constants parity broken between Rust and JS:\n${detail}\n\n${err.message}`,
    );
  }
});

test("WASM_CONSTANTS exposes exactly the expected namespaces", async () => {
  const { WASM_CONSTANTS } = await import("../../src/engine/wasm_constants.js");
  const namespaces = Object.keys(WASM_CONSTANTS).sort();
  assert.deepStrictEqual(namespaces, [...EXPECTED_NAMESPACES].sort());
});

test("WASM_CONSTANTS and its namespaces are frozen", async () => {
  const { WASM_CONSTANTS } = await import("../../src/engine/wasm_constants.js");
  assert.ok(Object.isFrozen(WASM_CONSTANTS), "WASM_CONSTANTS must be frozen");
  for (const ns of EXPECTED_NAMESPACES) {
    assert.ok(
      Object.isFrozen(WASM_CONSTANTS[ns]),
      `namespace "${ns}" must be frozen`,
    );
  }
});

test("wasm_sim_bridge.js contract constants match Rust export", async () => {
  const rust = runRustExport();
  const bridge = await import("../../src/engine/wasm_sim_bridge.js");

  // Map each JS bridge export to its Rust namespace/key so we compare against
  // the single source of truth (the Rust exporter) rather than duplicating
  // hard-coded expectations on both sides.
  const mappings = [
    ["DOG_STATE_PLAY_BOW", "dog", "DOG_STATE_PLAY_BOW"],
    ["DOG_STATE_PACK_PLAY", "dog", "DOG_STATE_PACK_PLAY"],
    ["DOG_BUF_PACK_PLAY_STATE", "dog", "DOG_BUF_PACK_PLAY_STATE"],
    ["DOG_BUF_PACK_PLAY_TIMER", "dog", "DOG_BUF_PACK_PLAY_TIMER"],
    ["DOG_BUF_PACK_PLAY_PARTNER_ID", "dog", "DOG_BUF_PACK_PLAY_PARTNER_ID"],
    ["DOG_BUF_SCOUT_LOCK_HEADING", "dog", "DOG_BUF_SCOUT_LOCK_HEADING"],
    ["DOG_BUF_SCOUT_LOCK_VALID", "dog", "DOG_BUF_SCOUT_LOCK_VALID"],
    ["DOG_EVENT_PACK_PLAY_STARTED", "dog", "DOG_EVENT_PACK_PLAY_STARTED"],
    ["DOG_EVENT_PACK_PLAY_BROKEN", "dog", "DOG_EVENT_PACK_PLAY_BROKEN"],
  ];

  const failures = [];
  for (const [jsName, ns, key] of mappings) {
    if (!(jsName in bridge)) {
      failures.push(`bridge is missing export "${jsName}"`);
      continue;
    }
    const rustNs = rust[ns] ?? {};
    if (!(key in rustNs)) {
      failures.push(`Rust export is missing [${ns}] "${key}"`);
      continue;
    }
    if (bridge[jsName] !== rustNs[key]) {
      failures.push(
        `"${jsName}" differs: JS=${JSON.stringify(
          bridge[jsName],
        )} Rust=${JSON.stringify(rustNs[key])}`,
      );
    }
  }

  assert.deepStrictEqual(failures, [], failures.join("\n"));
});

test("WASM_CONSTANTS exposes non-zero stray event and state constants", async () => {
  const { WASM_CONSTANTS } = await import("../../src/engine/wasm_constants.js");
  const dog = WASM_CONSTANTS.dog ?? {};
  assert.ok(
    dog.DOG_EVENT_STRAY_TRIGGERED > 0,
    "DOG_EVENT_STRAY_TRIGGERED must be > 0",
  );
  assert.ok(
    dog.DOG_EVENT_STRAY_RESOLVED > 0,
    "DOG_EVENT_STRAY_RESOLVED must be > 0",
  );
  assert.ok(dog.DOG_STATE_STRAY > 0, "DOG_STATE_STRAY must be > 0");
});

test("REQUIRED_WASM_CONSTANT_KEYS is frozen and lists exactly the care duration keys", () => {
  assert.ok(
    Object.isFrozen(REQUIRED_WASM_CONSTANT_KEYS),
    "REQUIRED_WASM_CONSTANT_KEYS must be frozen",
  );
  assert.deepStrictEqual(
    [...REQUIRED_WASM_CONSTANT_KEYS].sort(),
    Object.keys(EXPECTED_CARE_DURATIONS).sort(),
  );
});

test("WASM_CONSTANTS.care exposes the required duration constants with exact values", async () => {
  const { WASM_CONSTANTS } = await import("../../src/engine/wasm_constants.js");
  const care = WASM_CONSTANTS.care ?? {};

  const failures = [];
  for (const key of REQUIRED_WASM_CONSTANT_KEYS) {
    if (!(key in care)) {
      failures.push(`care.${key} is missing`);
      continue;
    }
    if (typeof care[key] !== "number" || !Number.isFinite(care[key])) {
      failures.push(
        `care.${key} must be numeric, got ${JSON.stringify(care[key])}`,
      );
      continue;
    }
    if (care[key] !== EXPECTED_CARE_DURATIONS[key]) {
      failures.push(
        `care.${key} expected ${EXPECTED_CARE_DURATIONS[key]}, got ${care[key]}`,
      );
    }
  }

  assert.deepStrictEqual(failures, [], failures.join("\n"));
});

test("care duration constants match the Rust export", async () => {
  const rust = runRustExport();
  const rustCare = rust.care ?? {};
  const failures = [];

  for (const key of REQUIRED_WASM_CONSTANT_KEYS) {
    if (!(key in rustCare)) {
      failures.push(`Rust export is missing care.${key}`);
      continue;
    }
    if (typeof rustCare[key] !== "number") {
      failures.push(
        `Rust care.${key} must be numeric, got ${JSON.stringify(rustCare[key])}`,
      );
      continue;
    }
    if (rustCare[key] !== EXPECTED_CARE_DURATIONS[key]) {
      failures.push(
        `Rust care.${key} expected ${EXPECTED_CARE_DURATIONS[key]}, got ${rustCare[key]}`,
      );
    }
  }

  assert.deepStrictEqual(failures, [], failures.join("\n"));
});

test("committed wasm_constants.js matches fresh exporter output byte-for-byte", () => {
  const fresh = runRustExportJs();
  const committed = fs.readFileSync(WASM_CONSTANTS_PATH, "utf8");

  assert.ok(
    !fresh.endsWith("\n\n"),
    "exporter output must not end with a blank line at EOF",
  );

  if (committed !== fresh) {
    const max = Math.min(committed.length, fresh.length);
    let offset = 0;
    while (offset < max && committed[offset] === fresh[offset]) {
      offset += 1;
    }
    assert.fail(
      `src/engine/wasm_constants.js is stale (first difference at offset ${offset}); ` +
        "regenerate it with scripts/build_wasm.sh",
    );
  }
});
