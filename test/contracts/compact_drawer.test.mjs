import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// ---------------------------------------------------------------------------
// Minimal DOM / window stubs so SocialHUD can be constructed in Node.
// ---------------------------------------------------------------------------

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STYLE_PATH = path.resolve(__dirname, '../../src/style.css');

function createClassList() {
  const set = new Set();
  return {
    add: (...names) => names.forEach((n) => set.add(n)),
    remove: (...names) => names.forEach((n) => set.delete(n)),
    contains: (name) => set.has(name),
    toggle: (name, force) => {
      if (force === undefined) {
        if (set.has(name)) { set.delete(name); return false; }
        set.add(name); return true;
      }
      if (force) { set.add(name); return true; }
      set.delete(name); return false;
    }
  };
}

function createElement(id = '') {
  const el = {
    id,
    className: '',
    classList: createClassList(),
    style: {},
    dataset: {},
    children: [],
    innerHTML: '',
    textContent: '',
    value: '',
    disabled: false,
    parentElement: null,
    _attrs: {},
    setAttribute(k, v) { this._attrs[k] = String(v); },
    getAttribute(k) { return this._attrs[k] ?? null; },
    appendChild(child) { child.parentElement = this; this.children.push(child); return child; },
    removeChild(child) { const i = this.children.indexOf(child); if (i !== -1) this.children.splice(i, 1); return child; },
    contains(child) { return this.children.includes(child); },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {},
    removeEventListener() {},
    blur() {},
    focus() {},
    closest() { return null; },
    getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; },
    getContext() { return null; }
  };
  return el;
}

// Registry of elements by id so getElementById resolves them.
const elementsById = new Map();
function ensureElement(id) {
  if (!elementsById.has(id)) elementsById.set(id, createElement(id));
  return elementsById.get(id);
}

// HUD panel geometry stub (mutable per test).
let hudPanelRect = { left: 16, top: 16, right: 200, bottom: 60, width: 184, height: 44 };
const hudPanelEl = {
  getBoundingClientRect: () => hudPanelRect
};

// Window / document stubs.
const resizeListeners = [];
const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalRAF = globalThis.requestAnimationFrame;
const originalCAF = globalThis.cancelAnimationFrame;
const originalAddEventListener = globalThis.addEventListener;
const originalRemoveEventListener = globalThis.removeEventListener;
const originalLocalStorage = globalThis.localStorage;

const mockWindow = {
  innerWidth: 1400,
  innerHeight: 900,
  devicePixelRatio: 1,
  matchMedia: () => ({ matches: false }),
  addEventListener: (type, fn) => { if (type === 'resize') resizeListeners.push(fn); },
  removeEventListener: (type, fn) => {
    if (type === 'resize') {
      const i = resizeListeners.indexOf(fn);
      if (i !== -1) resizeListeners.splice(i, 1);
    }
  },
  dispatchEvent: () => true,
  visualViewport: null
};

const mockDocument = {
  body: createElement('body'),
  activeElement: null,
  getElementById: (id) => ensureElement(id),
  querySelector: (sel) => {
    if (sel === '#hud-overlay .hud-panel') return hudPanelEl;
    return null;
  },
  querySelectorAll: () => [],
  createElement: (tag) => createElement(tag),
  addEventListener: () => {},
  removeEventListener: () => {}
};

globalThis.window = mockWindow;
globalThis.document = mockDocument;
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.localStorage = {
  _store: {},
  getItem(k) { return this._store[k] ?? null; },
  setItem(k, v) { this._store[k] = String(v); },
  removeItem(k) { delete this._store[k]; }
};

const { SocialHUD } = await import('../../src/ui/social_hud.js');

function fireResize() {
  for (const fn of resizeListeners.slice()) fn();
}

function makeHUD() {
  const owner = {
    name: 'Walker',
    skinTone: '#fed7aa',
    hairStyle: 'SHORT',
    hairColor: '#451a03',
    jacketColor: '#1e3a8a',
    pantsColor: '#1e293b',
    accessory: 'NONE',
    x: 0, y: 0, angle: 0,
    isLeashed: false, isMoving: false, isPetting: false, isBending: false,
    chatText: '', isPreview: false, dog: null,
    draw() {},
    setChat() {}
  };
  const dog = {
    name: 'Ziggy',
    coat: { name: 'Chocolate & Tan Cocker Spaniel' },
    collarColor: '#0d9488',
    personality: { playfulness: 3, shyness: 2, barkyness: 2, obedience: 4 },
    x: 0, y: 0, angle: 0,
    state: 'IDLE', gaitMode: 'STAND', tailAngle: 0,
    owner: null, emoteBubble: null, hearts: [],
    isBarking: false, hasStick: false, isPullingLeash: false,
    draw() {},
    setPersonality() {}
  };
  const net = {
    peerId: 'local',
    roomId: 'the-commons',
    setLocalMeta() {},
    broadcast() {}
  };
  const coatPresets = {
    CHOCOLATE_TAN: { name: 'Chocolate & Tan Cocker Spaniel' },
    GOLDEN: { name: 'Golden Retriever' },
    BLACK_LAB: { name: 'Black Labrador' },
    JACK_RUSSELL: { name: 'Jack Russell Terrier' },
    RED_SETTER: { name: 'Irish Red Setter' }
  };
  return new SocialHUD(net, owner, dog, coatPresets);
}

function resetDrawerState(hud) {
  hud.isDrawerOpen = false;
  hud.isChatOpen = false;
  hud.activeLeftPane = null;
  hud.activeMobileTab = 'kennel';
  hud._lastLayout = 'kennel';
  hud.isHomeLocked = false;
  hud.isOwnerSetupPending = false;
  const drawer = ensureElement('unified-drawer');
  drawer.classList.remove('open');
  drawer.classList.remove('compact-drawer');
  drawer.classList.remove('chat-open');
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test('wide desktop (1400px): dual-drawer layout, no compact-drawer class', () => {
  mockWindow.innerWidth = 1400;
  hudPanelRect = { left: 16, top: 16, right: 200, bottom: 60, width: 184, height: 44 };
  const hud = makeHUD();
  resetDrawerState(hud);

  assert.equal(hud._isMobileLayout(), false, 'wide desktop is not full-screen');
  assert.equal(hud._isSingleDrawerLayout(), false, 'wide desktop allows dual drawers');

  hud.openToPane('kennel');
  hud.openToChat();
  assert.equal(hud.isDrawerOpen, true);
  assert.equal(hud.activeLeftPane, 'kennel');
  assert.equal(hud.isChatOpen, true, 'chat stays open alongside kennel on wide desktop');

  const drawer = ensureElement('unified-drawer');
  assert.equal(drawer.classList.contains('compact-drawer'), false, 'no compact-drawer on wide desktop');
});

test('single-drawer docked range (960px): one pane at a time, no compact-drawer', () => {
  mockWindow.innerWidth = 960;
  hudPanelRect = { left: 16, top: 16, right: 200, bottom: 60, width: 184, height: 44 };
  const hud = makeHUD();
  resetDrawerState(hud);

  assert.equal(hud._isMobileLayout(), false, '960px is not full-screen');
  assert.equal(hud._isSingleDrawerLayout(), true, '960px is single-drawer only');

  hud.openToChat();
  assert.equal(hud.isChatOpen, true);
  assert.equal(hud.activeLeftPane, null, 'opening chat closes kennel in single-drawer mode');

  hud.openToPane('owner');
  assert.equal(hud.activeLeftPane, 'owner');
  assert.equal(hud.isChatOpen, false, 'opening owner closes chat in single-drawer mode');

  const drawer = ensureElement('unified-drawer');
  assert.equal(drawer.classList.contains('compact-drawer'), false, 'compact-drawer stays false in docked single mode');
});

test('shrinking from dual-open (1400 -> 960) reconciles to one active pane', () => {
  mockWindow.innerWidth = 1400;
  hudPanelRect = { left: 16, top: 16, right: 200, bottom: 60, width: 184, height: 44 };
  const hud = makeHUD();
  resetDrawerState(hud);

  hud.openToPane('kennel');
  hud.openToChat();
  assert.equal(hud.activeLeftPane, 'kennel');
  assert.equal(hud.isChatOpen, true);

  mockWindow.innerWidth = 960;
  fireResize();

  const activeCount = (hud.activeLeftPane ? 1 : 0) + (hud.isChatOpen ? 1 : 0);
  assert.equal(activeCount, 1, 'dual-open reconciles down to a single active pane');
});

test('full-screen range (740px): compact-drawer class added, omitted during setup', () => {
  mockWindow.innerWidth = 740;
  hudPanelRect = { left: 16, top: 16, right: 200, bottom: 60, width: 184, height: 44 };
  const hud = makeHUD();
  resetDrawerState(hud);

  assert.equal(hud._isMobileLayout(), true, '740px is full-screen');
  hud.openToPane('kennel');
  const drawer = ensureElement('unified-drawer');
  assert.equal(drawer.classList.contains('compact-drawer'), true, 'compact-drawer added in full-screen');

  // Omitted while home-locked.
  hud.isHomeLocked = true;
  hud._syncDrawerPaneVisibility();
  assert.equal(drawer.classList.contains('compact-drawer'), false, 'compact-drawer omitted when home-locked');
  hud.isHomeLocked = false;

  // Omitted while owner setup pending.
  hud.isOwnerSetupPending = true;
  hud._syncDrawerPaneVisibility();
  assert.equal(drawer.classList.contains('compact-drawer'), false, 'compact-drawer omitted when owner setup pending');
  hud.isOwnerSetupPending = false;

  // Widening back restores docked mode.
  mockWindow.innerWidth = 960;
  fireResize();
  assert.equal(hud._isMobileLayout(), false, 'widening to 960 restores docked mode');
  assert.equal(drawer.classList.contains('compact-drawer'), false, 'compact-drawer removed after widening');
});

test('full-screen threshold widens with a wider HUD panel (820px, right=310)', () => {
  mockWindow.innerWidth = 820;
  hudPanelRect = { left: 16, top: 16, right: 310, bottom: 60, width: 294, height: 44 };
  const hud = makeHUD();
  resetDrawerState(hud);

  // Threshold: 310 + 48 + 16 + 486 = 860 > 820 -> full-screen.
  assert.equal(hud._isMobileLayout(), true, '820px with wide HUD panel is full-screen');
});

test('click-active-to-close in single-docked (960px) and full-screen (740px)', () => {
  for (const width of [960, 740]) {
    mockWindow.innerWidth = width;
    hudPanelRect = { left: 16, top: 16, right: 200, bottom: 60, width: 184, height: 44 };
    const hud = makeHUD();
    resetDrawerState(hud);

    hud.openToPane('kennel');
    assert.equal(hud.isDrawerOpen, true, `kennel opens at ${width}px`);
    hud.openToPane('kennel');
    assert.equal(hud.isDrawerOpen, false, `clicking active kennel collapses at ${width}px`);

    hud.openToChat();
    assert.equal(hud.isDrawerOpen, true, `chat opens at ${width}px`);
    hud.openToChat();
    assert.equal(hud.isDrawerOpen, false, `clicking active chat collapses at ${width}px`);
  }
});

test('static CSS: compact-drawer rules sit after mobile media and before home-locked', () => {
  const css = fs.readFileSync(STYLE_PATH, 'utf8');
  const mediaIdx = css.indexOf('@media (max-width: 768px)');
  const compactIdx = css.indexOf('#unified-drawer.compact-drawer:not(.home-locked):not(.setup-centered)');
  const homeLockedIdx = css.indexOf('#unified-drawer.home-locked {');

  assert.ok(mediaIdx !== -1, 'mobile media query exists');
  assert.ok(compactIdx !== -1, 'compact-drawer rule exists');
  assert.ok(homeLockedIdx !== -1, 'home-locked rule exists');
  assert.ok(compactIdx > mediaIdx, 'compact-drawer rule comes after the mobile media query');
  assert.ok(compactIdx < homeLockedIdx, 'compact-drawer rule comes before the home-locked section');
});

// Restore globals after tests.
test.after(() => {
  globalThis.window = originalWindow;
  globalThis.document = originalDocument;
  globalThis.requestAnimationFrame = originalRAF;
  globalThis.cancelAnimationFrame = originalCAF;
  globalThis.addEventListener = originalAddEventListener;
  globalThis.removeEventListener = originalRemoveEventListener;
  globalThis.localStorage = originalLocalStorage;
});
