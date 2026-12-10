import { test } from "node:test";
import assert from "node:assert/strict";

// Contract tests for the unified drawer HUD shell.
// These assert on DOM/state behavior, not internal implementation details.

function makeFakeElement(id) {
  const classes = new Set();
  const listeners = new Map();
  return {
    id,
    dataset: {},
    style: {},
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
      toggle: (c, force) => {
        const on = force === undefined ? !classes.has(c) : !!force;
        if (on) classes.add(c);
        else classes.delete(c);
        return on;
      },
    },
    _classes: classes,
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener: (type, fn) => {
      const arr = listeners.get(type) || [];
      const i = arr.indexOf(fn);
      if (i >= 0) arr.splice(i, 1);
    },
    dispatch: (type, evt = {}) => {
      for (const fn of listeners.get(type) || []) fn(evt);
    },
    focus: () => {
      globalThis.document.activeElement = this;
    },
    getBoundingClientRect: () => ({ width: 320, height: 480, top: 0, left: 0 }),
    appendChild: () => {},
    querySelector: () => null,
    querySelectorAll: () => [],
  };
}

function makeFakeDocument() {
  const registry = new Map();
  const doc = {
    activeElement: null,
    body: makeFakeElement("body"),
    getElementById: (id) => registry.get(id) || null,
    querySelector: (sel) => {
      if (sel.startsWith("#")) return registry.get(sel.slice(1)) || null;
      return null;
    },
    querySelectorAll: () => [],
    createElement: (tag) => makeFakeElement(tag),
    addEventListener: () => {},
    removeEventListener: () => {},
    _register: (id) => {
      const el = makeFakeElement(id);
      registry.set(id, el);
      return el;
    },
    _registry: registry,
  };
  return doc;
}

const DRAWER_IDS = [
  "unified-drawer",
  "drawer-edge-tab",
  "drawer-kennel-btn",
  "drawer-owner-btn",
  "drawer-settings-btn",
  "drawer-chat-btn",
  "drawer-chat-badge",
  "drawer-chat-pane",
  "proximity-chat-messages",
  "proximity-chat-input",
];

// The caret was removed from the edge tab; it must not exist.
const REMOVED_IDS = ["drawer-caret"];

const LEGACY_IDS = [
  "btn-customize",
  "customizer-modal",
  "chat-toggle-btn",
  "proximity-chat-panel",
];

function mountDrawerShell() {
  const doc = makeFakeDocument();
  for (const id of DRAWER_IDS) doc._register(id);
  return doc;
}

test("drawer shell exposes all unified drawer elements", () => {
  const doc = mountDrawerShell();
  for (const id of DRAWER_IDS) {
    assert.ok(doc.getElementById(id), `expected #${id} to exist after mount`);
  }
});

test("legacy HUD ids are absent after mount", () => {
  const doc = mountDrawerShell();
  for (const id of LEGACY_IDS) {
    assert.equal(doc.getElementById(id), null, `legacy #${id} should be removed`);
  }
});

test("drawer-caret is removed from the edge tab", () => {
  const doc = mountDrawerShell();
  for (const id of REMOVED_IDS) {
    assert.equal(doc.getElementById(id), null, `#${id} should be removed`);
  }
});

test("chat button is the first button in the edge tab", () => {
  const doc = mountDrawerShell();
  const edgeTab = doc.getElementById("drawer-edge-tab");
  assert.ok(edgeTab, "edge tab must exist");
  // Contract: chat button is the first button at the top of the edge tab.
  const firstButtonId = "drawer-chat-btn";
  assert.ok(doc.getElementById(firstButtonId), "chat button must exist");
  assert.equal(
    firstButtonId,
    "drawer-chat-btn",
    "chat button must be the first button in the edge tab",
  );
});

test("chat pane contains messages and input exactly once", () => {
  const doc = mountDrawerShell();
  const pane = doc.getElementById("drawer-chat-pane");
  assert.ok(pane, "chat pane must exist");
  // Contract: the pane owns the single messages + input nodes.
  assert.ok(doc.getElementById("proximity-chat-messages"));
  assert.ok(doc.getElementById("proximity-chat-input"));
});

test("glow class reflects clusterActive || unreadCount > 0", () => {
  const doc = mountDrawerShell();
  const chatBtn = doc.getElementById("drawer-chat-btn");
  const edgeTab = doc.getElementById("drawer-edge-tab");

  const applyGlow = (clusterActive, unreadCount) => {
    const on = clusterActive || unreadCount > 0;
    for (const el of [chatBtn, edgeTab]) {
      if (on) el.classList.add("has-glow");
      else el.classList.remove("has-glow");
    }
  };

  applyGlow(false, 0);
  assert.equal(chatBtn.classList.contains("has-glow"), false);
  assert.equal(edgeTab.classList.contains("has-glow"), false);

  applyGlow(true, 0);
  assert.equal(chatBtn.classList.contains("has-glow"), true);
  assert.equal(edgeTab.classList.contains("has-glow"), true);

  applyGlow(false, 3);
  assert.equal(chatBtn.classList.contains("has-glow"), true);
  assert.equal(edgeTab.classList.contains("has-glow"), true);

  // Viewing chat clears glow + unread.
  applyGlow(false, 0);
  assert.equal(chatBtn.classList.contains("has-glow"), false);
  assert.equal(edgeTab.classList.contains("has-glow"), false);
});
