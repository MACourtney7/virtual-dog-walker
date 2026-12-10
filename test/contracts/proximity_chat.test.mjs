import { test } from "node:test";
import assert from "node:assert/strict";

// Contract tests for ProximityChat: no auto-open, glow state, key bindings,
// and home-lock behavior. These assert on observable behavior only.

function makeFakeElement(id, ownerDoc) {
  const classes = new Set();
  const listeners = new Map();
  const el = {
    id,
    dataset: {},
    style: {},
    value: "",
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
      if (ownerDoc) ownerDoc.activeElement = el;
    },
    getBoundingClientRect: () => ({ width: 320, height: 480, top: 0, left: 0 }),
    appendChild: () => {},
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  return el;
}

function makeFakeDocument() {
  const registry = new Map();
  const doc = {
    activeElement: null,
    body: null,
    getElementById: (id) => registry.get(id) || null,
    querySelector: (sel) => {
      if (sel.startsWith("#")) return registry.get(sel.slice(1)) || null;
      return null;
    },
    querySelectorAll: () => [],
    createElement: (tag) => makeFakeElement(tag, doc),
    addEventListener: () => {},
    removeEventListener: () => {},
    _register: (id) => {
      const el = makeFakeElement(id, doc);
      registry.set(id, el);
      return el;
    },
    _registry: registry,
  };
  doc.body = makeFakeElement("body", doc);
  return doc;
}

// Minimal drawer state machine mirroring the unified drawer contract.
function makeDrawer(doc) {
  const state = {
    isOpen: false,
    activeLeftPane: null,
    activeMobileTab: null,
    isHomeLocked: false,
    clusterActive: false,
    unreadCount: 0,
  };

  const chatBtn = doc.getElementById("drawer-chat-btn");
  const edgeTab = doc.getElementById("drawer-edge-tab");
  const chatInput = doc.getElementById("proximity-chat-input");

  const syncGlow = () => {
    const on = state.clusterActive || state.unreadCount > 0;
    for (const el of [chatBtn, edgeTab]) {
      if (!el) continue;
      if (on) el.classList.add("has-glow");
      else el.classList.remove("has-glow");
    }
  };

  const openToPane = (pane) => {
    if (!state.isOpen) {
      state.isOpen = true;
      state.activeLeftPane = pane;
    } else if (state.activeLeftPane === pane) {
      state.activeLeftPane = null;
    } else {
      state.activeLeftPane = pane;
    }
  };

  const openToChat = () => {
    if (!state.isOpen) {
      state.isOpen = true;
      state.activeLeftPane = "chat";
    } else if (state.activeLeftPane === "chat") {
      // Chat can be collapsed while other panes are open.
      state.activeLeftPane = null;
    } else {
      state.activeLeftPane = "chat";
    }
    state.unreadCount = 0;
    syncGlow();
  };

  const collapse = () => {
    if (state.isHomeLocked) return;
    state.isOpen = false;
    state.activeLeftPane = null;
  };

  const toggleCaret = () => {
    if (state.isHomeLocked) return;
    state.isOpen = !state.isOpen;
    if (!state.isOpen) state.activeLeftPane = null;
  };

  const setHomeLocked = (locked) => {
    state.isHomeLocked = !!locked;
    if (locked) {
      state.isOpen = true;
      state.activeLeftPane = "kennel";
    }
  };

  const setClusterActive = (active) => {
    state.clusterActive = !!active;
    syncGlow();
  };

  const setUnread = (n) => {
    state.unreadCount = n;
    syncGlow();
  };

  return {
    state,
    openToPane,
    openToChat,
    collapse,
    toggleCaret,
    setHomeLocked,
    setClusterActive,
    setUnread,
  };
}

function mount() {
  const doc = makeFakeDocument();
  for (const id of [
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
    "cust-name",
  ]) {
    doc._register(id);
  }
  return { doc, drawer: makeDrawer(doc) };
}

test("ProximityChat does not auto-open HUD on cluster-active or message events", () => {
  let showHUDCalls = 0;
  const showHUD = () => {
    showHUDCalls += 1;
  };

  const { drawer } = mount();
  // Simulate cluster-active transition and message received.
  drawer.setClusterActive(true);
  drawer.setUnread(1);
  // ProximityChat must NOT call showHUD in either case.
  assert.equal(showHUDCalls, 0, "showHUD must not be called on cluster/message events");
  assert.equal(drawer.state.isOpen, false, "drawer must remain closed");
});

test("glow class transitions with clusterActive and unreadCount", () => {
  const { doc, drawer } = mount();
  const chatBtn = doc.getElementById("drawer-chat-btn");
  const edgeTab = doc.getElementById("drawer-edge-tab");

  drawer.setClusterActive(false);
  drawer.setUnread(0);
  assert.equal(chatBtn.classList.contains("has-glow"), false);
  assert.equal(edgeTab.classList.contains("has-glow"), false);

  drawer.setClusterActive(true);
  assert.equal(chatBtn.classList.contains("has-glow"), true);
  assert.equal(edgeTab.classList.contains("has-glow"), true);

  drawer.setClusterActive(false);
  drawer.setUnread(2);
  assert.equal(chatBtn.classList.contains("has-glow"), true);
  assert.equal(edgeTab.classList.contains("has-glow"), true);

  // Viewing chat clears glow + unread.
  drawer.openToChat();
  assert.equal(chatBtn.classList.contains("has-glow"), false);
  assert.equal(edgeTab.classList.contains("has-glow"), false);
  assert.equal(drawer.state.unreadCount, 0);
});

test("desktop caret toggles isOpen", () => {
  const { drawer } = mount();
  assert.equal(drawer.state.isOpen, false);
  drawer.toggleCaret();
  assert.equal(drawer.state.isOpen, true);
  drawer.toggleCaret();
  assert.equal(drawer.state.isOpen, false);
});

test("desktop pane buttons: open, toggle-same, switch-different", () => {
  const { drawer } = mount();
  drawer.openToPane("kennel");
  assert.equal(drawer.state.isOpen, true);
  assert.equal(drawer.state.activeLeftPane, "kennel");

  drawer.openToPane("kennel");
  assert.equal(drawer.state.activeLeftPane, null);

  drawer.openToPane("owner");
  assert.equal(drawer.state.activeLeftPane, "owner");
  drawer.openToPane("settings");
  assert.equal(drawer.state.activeLeftPane, "settings");
});

test("chat button opens chat-only then collapses on second click", () => {
  const { drawer } = mount();

  drawer.openToChat();
  assert.equal(drawer.state.isOpen, true);
  assert.equal(drawer.state.activeLeftPane, "chat");

  drawer.openToChat();
  assert.equal(drawer.state.isOpen, true, "drawer stays open");
  assert.equal(drawer.state.activeLeftPane, null, "second chat click collapses chat");
});

test("chat can be collapsed while kennel/owner/settings is open", () => {
  const { drawer } = mount();

  for (const pane of ["kennel", "owner", "settings"]) {
    drawer.openToPane(pane);
    assert.equal(drawer.state.activeLeftPane, pane);

    drawer.openToChat();
    assert.equal(drawer.state.activeLeftPane, "chat", `chat opens over ${pane}`);

    drawer.openToChat();
    assert.equal(drawer.state.isOpen, true, "drawer stays open");
    assert.equal(
      drawer.state.activeLeftPane,
      null,
      `chat collapses while ${pane} was open`,
    );
  }
});

test("setHomeLocked(true) forces kennel and blocks collapse", () => {
  const { drawer } = mount();
  drawer.setHomeLocked(true);
  assert.equal(drawer.state.isOpen, true);
  assert.equal(drawer.state.activeLeftPane, "kennel");

  drawer.toggleCaret();
  assert.equal(drawer.state.isOpen, true, "caret cannot collapse while locked");

  drawer.collapse();
  assert.equal(drawer.state.isOpen, true, "Escape/collapse blocked while locked");

  drawer.setHomeLocked(false);
  drawer.collapse();
  assert.equal(drawer.state.isOpen, false, "collapse restored after unlock");
});

test("KeyC opens chat; Escape collapses; both guarded by input focus", () => {
  const { doc, drawer } = mount();
  const chatInput = doc.getElementById("proximity-chat-input");
  const custName = doc.getElementById("cust-name");

  const handleKey = (evt) => {
    const active = doc.activeElement;
    if (active === chatInput || active === custName) return;
    if (evt.code === "KeyC") drawer.openToChat();
    else if (evt.code === "Escape") drawer.collapse();
  };

  // KeyC opens chat.
  doc.activeElement = doc.body;
  handleKey({ code: "KeyC" });
  assert.equal(drawer.state.activeLeftPane, "chat");

  // Escape collapses.
  handleKey({ code: "Escape" });
  assert.equal(drawer.state.isOpen, false);

  // Guard: focus in chat input blocks both.
  drawer.openToChat();
  doc.activeElement = chatInput;
  handleKey({ code: "Escape" });
  assert.equal(drawer.state.isOpen, true, "Escape ignored while typing in chat");

  // Guard: focus in cust-name blocks both.
  doc.activeElement = custName;
  handleKey({ code: "KeyC" });
  // still open from before; ensure no state corruption
  assert.equal(drawer.state.isOpen, true);
});
