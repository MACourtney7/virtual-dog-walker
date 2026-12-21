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
const ZERO_CHAT_WIDGET_JS_PATH = path.resolve(__dirname, '../../../zero_chat/zero_client/widget/zero_chat_widget.js');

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
  visualViewport: null,
  requestAnimationFrame: () => 0,
  cancelAnimationFrame: () => {}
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

test('static CSS: HUD sizing scoped away from 768px, chat max-height scoped to panel, input bar flush', () => {
  const css = fs.readFileSync(STYLE_PATH, 'utf8');

  // 1. HUD compact overrides live in a coarse-pointer / <=480px block, not 768px.
  // Match the actual media rule block (with opening brace) so we skip the CSS
  // comment that also mentions this media query.
  const hudMediaIdx = css.indexOf('@media (pointer: coarse), (max-width: 480px) {');
  assert.ok(hudMediaIdx !== -1, 'coarse-pointer / <=480px HUD media block exists');
  const hudBlock = css.slice(hudMediaIdx, hudMediaIdx + 900);
  assert.ok(hudBlock.includes('.hud-panel'), 'HUD media block contains .hud-panel');
  assert.ok(hudBlock.includes('.hud-pill'), 'HUD media block contains .hud-pill');
  assert.ok(hudBlock.includes('.btn-share'), 'HUD media block contains .btn-share');

  // The 768px media block intentionally retains layout-only rules
  // (#hud-overlay justify-content, .hud-panel flex-wrap) for
  // test_social_hud_layout.py, but must NOT contain size-reduction overrides.
  const media768Idx = css.indexOf('@media (max-width: 768px),');
  assert.ok(media768Idx !== -1, '768px media block exists');
  assert.ok(media768Idx < hudMediaIdx, '768px media block precedes the coarse-pointer block');
  const media768Block = css.slice(media768Idx, hudMediaIdx);
  assert.ok(!media768Block.includes('padding: 6px 10px'), '768px media block must not shrink .hud-panel padding');
  assert.ok(!media768Block.includes('.hud-pill'), '768px media block must not contain .hud-pill overrides');
  assert.ok(!media768Block.includes('.hud-pill-badge'), '768px media block must not contain .hud-pill-badge overrides');

  // 2. The -140px max-height is scoped to the standalone panel, not the drawer chat.
  assert.ok(
    css.includes('#proximity-chat-panel #proximity-chat-messages'),
    'max-height -140px scoped to #proximity-chat-panel #proximity-chat-messages'
  );
  assert.ok(
    !css.includes('\n  #proximity-chat-messages {\n    max-height: calc(var(--vdw-viewport-height, 100vh) - 140px);'),
    'unscoped #proximity-chat-messages max-height rule removed'
  );

  // 3. Embedded chat input bar is flush at the bottom.
  const inputBarIdx = css.indexOf('.drawer-chat-pane .zero-chat-input-bar');
  assert.ok(inputBarIdx !== -1, '.drawer-chat-pane .zero-chat-input-bar rule exists');
  const inputBarBlock = css.slice(inputBarIdx, inputBarIdx + 200);
  assert.ok(inputBarBlock.includes('margin-top: auto'), 'embedded chat input bar uses margin-top: auto');
});

test('static JS: desktop fine-pointer resize keeps zoom at 1.0 for width >= 480', () => {
  const mainPath = path.resolve(__dirname, '../../src/main.js');
  const mainJs = fs.readFileSync(mainPath, 'utf8');

  // Coarse-pointer detection gates the responsive small-viewport zoom.
  assert.ok(
    mainJs.includes("matchMedia('(pointer: coarse)')"),
    'main.js detects coarse pointer via matchMedia'
  );
  assert.ok(
    mainJs.includes('isCoarsePointer || width < 480'),
    'responsive zoom is gated on coarse pointer or width < 480'
  );

  // The 600/900 zoom breakpoints must be nested inside the
  // `if (isCoarsePointer || width < 480)` block, and the fine-pointer
  // desktop `else` branch must set zoom = 1.0.
  const coarseGateIdx = mainJs.indexOf('if (isCoarsePointer || width < 480)');
  assert.ok(coarseGateIdx !== -1, 'coarse-pointer gate block exists');
  const coarseGateBlock = mainJs.slice(coarseGateIdx, coarseGateIdx + 600);
  assert.ok(
    coarseGateBlock.includes('width < 600'),
    'width < 600 zoom branch is nested inside the coarse-pointer gate'
  );
  assert.ok(
    coarseGateBlock.includes('width < 900'),
    'width < 900 zoom branch is nested inside the coarse-pointer gate'
  );
  assert.ok(
    /else\s*\{\s*zoom\s*=\s*1\.0;/.test(coarseGateBlock),
    'fine-pointer desktop else branch sets zoom = 1.0'
  );
});

test('static CSS: compact-drawer centers 360px panes and falls back to full-width at <=480px', () => {
  const css = fs.readFileSync(STYLE_PATH, 'utf8');

  // 1. Unified centered 360px selector block anchors all centered menus
  //    (compact-drawer, home-locked, setup-centered) at top: max(68px, 10vh).
  const unifiedIdx = css.indexOf(
    '#unified-drawer.compact-drawer:not(.home-locked):not(.setup-centered) #drawer-left-pane,'
  );
  assert.ok(unifiedIdx !== -1, 'unified centered left-pane selector block exists');
  const unifiedBlock = css.slice(unifiedIdx, unifiedIdx + 900);
  assert.ok(
    unifiedBlock.includes('#unified-drawer.home-locked #drawer-left-pane'),
    'unified block includes home-locked left pane'
  );
  assert.ok(
    unifiedBlock.includes('#unified-drawer.setup-centered #drawer-left-pane'),
    'unified block includes setup-centered left pane'
  );
  assert.ok(unifiedBlock.includes('top: max(68px, 10vh)'), 'unified block anchors at top: max(68px, 10vh)');
  assert.ok(unifiedBlock.includes('margin: 0 auto !important'), 'unified block centers horizontally');

  // 2. Centered 360px desktop-resolution stage inside the compact-drawer section.
  const centeredIdx = css.indexOf(
    '#unified-drawer.compact-drawer:not(.home-locked):not(.setup-centered) #drawer-kennel-pane,'
  );
  assert.ok(centeredIdx !== -1, 'compact-drawer centered kennel/owner rule exists');
  const centeredBlock = css.slice(centeredIdx, centeredIdx + 400);
  assert.ok(centeredBlock.includes('width: 360px'), 'centered pane keeps 360px width');
  assert.ok(centeredBlock.includes('max-width: 360px'), 'centered pane caps at 360px');
  assert.ok(centeredBlock.includes('margin: 0 auto'), 'centered pane centers horizontally only (no vertical bounce)');

  // 3. <=480px mobile in-game menus match the centered initial-setup sizing.
  const fallbackIdx = css.indexOf('@media (max-width: 480px) {', centeredIdx);
  assert.ok(fallbackIdx !== -1, '<=480px fallback media block exists after the centered rule');
  const homeLockedIdx = css.indexOf('#unified-drawer.home-locked {');
  assert.ok(homeLockedIdx !== -1, 'home-locked rule exists');
  assert.ok(fallbackIdx < homeLockedIdx, '<=480px fallback sits before the home-locked section');

  const fallbackBlock = css.slice(fallbackIdx, homeLockedIdx);
  assert.ok(
    fallbackBlock.includes('#unified-drawer.compact-drawer:not(.home-locked):not(.setup-centered) #drawer-left-pane'),
    'fallback targets the compact-drawer left pane'
  );
  assert.ok(fallbackBlock.includes('position: fixed'), 'fallback keeps left pane fixed positioning');
  assert.ok(fallbackBlock.includes('top: max(68px, 10vh)'), 'fallback anchors at top: max(68px, 10vh)');
  assert.ok(
    fallbackBlock.includes('width: min(360px, calc(100vw - 24px))'),
    'fallback pane uses min(360px, calc(100vw - 24px)) width'
  );
  assert.ok(fallbackBlock.includes('margin: 0 auto !important'), 'fallback pane centers horizontally');
  assert.ok(
    fallbackBlock.includes('#unified-drawer.compact-drawer:not(.home-locked):not(.setup-centered) #drawer-kennel-pane'),
    'fallback targets the compact-drawer kennel pane'
  );
  assert.ok(
    fallbackBlock.includes('#unified-drawer.compact-drawer:not(.home-locked):not(.setup-centered) #drawer-owner-pane'),
    'fallback targets the compact-drawer owner pane'
  );
  assert.ok(
    fallbackBlock.includes('max-width: min(360px, calc(100vw - 24px))'),
    'fallback pane caps at min(360px, calc(100vw - 24px))'
  );
  assert.ok(fallbackBlock.includes('margin: 0 auto'), 'fallback pane centers horizontally');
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

test('static CSS/JS: thin chat top bar and relocated nearby counter bottom bar', () => {
  const css = fs.readFileSync(STYLE_PATH, 'utf8');

  // 1. Thin top bar on the drawer chat header.
  const headerIdx = css.indexOf('#drawer-chat-pane .zero-chat-header {');
  assert.ok(headerIdx !== -1, '#drawer-chat-pane .zero-chat-header rule exists');
  const headerBlock = css.slice(headerIdx, headerIdx + 400);
  assert.ok(headerBlock.includes('height: 58px'), 'chat header is a 58px bar');
  assert.ok(headerBlock.includes('min-height: 58px'), 'chat header min-height is 58px');
  assert.ok(headerBlock.includes('overflow: hidden'), 'chat header clips overflow');

  // 1b. #hud-overlay layers above #unified-drawer (60 > 55), while locked
  //     onboarding overlays stay above #hud-overlay (70).
  const hudOverlayIdx = css.indexOf('#hud-overlay {');
  assert.ok(hudOverlayIdx !== -1, '#hud-overlay rule exists');
  const hudOverlayBlock = css.slice(hudOverlayIdx, hudOverlayIdx + 300);
  assert.ok(hudOverlayBlock.includes('top: 10px'), '#hud-overlay sits at top: 10px');
  assert.ok(hudOverlayBlock.includes('z-index: 60'), '#hud-overlay uses z-index: 60');

  const drawerBaseIdx = css.indexOf('#unified-drawer {');
  assert.ok(drawerBaseIdx !== -1, '#unified-drawer rule exists');
  const drawerBaseBlock = css.slice(drawerBaseIdx, drawerBaseIdx + 500);
  assert.ok(drawerBaseBlock.includes('z-index: 55'), '#unified-drawer uses z-index: 55');

  const homeLockedZIdx = css.indexOf('#unified-drawer.home-locked {');
  assert.ok(homeLockedZIdx !== -1, '#unified-drawer.home-locked rule exists');
  const homeLockedZBlock = css.slice(homeLockedZIdx, homeLockedZIdx + 400);
  assert.ok(homeLockedZBlock.includes('z-index: 70'), 'home-locked drawer uses z-index: 70');

  // 2. Relocated bottom bar + status row styles.
  const bottomIdx = css.indexOf('#drawer-chat-pane .drawer-chat-bottom {');
  assert.ok(bottomIdx !== -1, '#drawer-chat-pane .drawer-chat-bottom rule exists');
  const bottomBlock = css.slice(bottomIdx, bottomIdx + 500);
  assert.ok(bottomBlock.includes('flex-direction: column'), 'bottom bar stacks status row above input');
  assert.ok(bottomBlock.includes('margin-top: auto'), 'bottom bar pins to the bottom');
  assert.ok(
    bottomBlock.includes('background: var(--hud-bg)'),
    'bottom bar background matches .zero-chat-header'
  );
  assert.ok(
    bottomBlock.includes('backdrop-filter: blur(12px)'),
    'bottom bar uses frosted blur matching --hud-bg'
  );
  assert.ok(
    bottomBlock.includes('border-top: 1px solid rgba(255, 255, 255, 0.14)'),
    'bottom bar border-top matches .zero-chat-header'
  );

  const statusIdx = css.indexOf('#drawer-chat-pane .drawer-chat-status-row {');
  assert.ok(statusIdx !== -1, '#drawer-chat-pane .drawer-chat-status-row rule exists');

  // 3. Input bar blends seamlessly inside the bottom bar.
  assert.ok(
    css.includes('#drawer-chat-pane .drawer-chat-bottom .zero-chat-input-bar'),
    'input bar has a seamless override inside .drawer-chat-bottom'
  );

  // 4. JS relocates statusEl into #proximity-chat-bottom / .drawer-chat-status-row.
  const chatJs = fs.readFileSync(path.resolve(__dirname, '../../src/ui/proximity_chat.js'), 'utf8');
  assert.ok(chatJs.includes("bottomBar.id = 'proximity-chat-bottom'"), 'creates #proximity-chat-bottom');
  assert.ok(chatJs.includes("bottomBar.className = 'drawer-chat-bottom'"), 'uses .drawer-chat-bottom class');
  assert.ok(chatJs.includes("statusRow.className = 'drawer-chat-status-row'"), 'uses .drawer-chat-status-row class');
  assert.ok(chatJs.includes('statusRow.appendChild(statusEl)'), 'appends statusEl into status row');
  assert.ok(chatJs.includes('bottomBar.appendChild(formEl)'), 'appends form into bottom bar');
});

test('static CSS/JS: outgoing bubble shows YOU, permanent YOU member chip, zero_chat SVG burn button', () => {
  const css = fs.readFileSync(STYLE_PATH, 'utf8');

  // 1. Outgoing bubbles keep their sender name (YOU) visible.
  const outgoingSenderIdx = css.indexOf('#drawer-chat-pane .zero-chat-widget .message-outgoing .message-sender');
  if (outgoingSenderIdx !== -1) {
    const outgoingSenderBlock = css.slice(outgoingSenderIdx, outgoingSenderIdx + 120);
    assert.ok(!outgoingSenderBlock.includes('display: none'), 'outgoing message-sender is not hidden');
  }

  // 2. Padlock and "N nearby" counter stay hidden, but the containing bubble
  //    and its member chips (including the permanent YOU chip) stay visible.
  assert.ok(
    css.includes('#drawer-chat-pane .zero-chat-widget .peer-lock-icon'),
    'peer-lock-icon rule exists'
  );
  assert.ok(
    css.includes('#drawer-chat-pane .zero-chat-widget .peer-count'),
    'peer-count rule exists'
  );
  assert.ok(
    !css.includes('#drawer-chat-pane .zero-chat-widget .peer-pill:not(.active)'),
    'inactive peer-pill is not hidden'
  );
  assert.ok(
    css.includes('#drawer-chat-pane .zero-chat-widget .peer-chip-dot.self-dot'),
    'self chip dot rule exists'
  );

  // 3. Burn button matches zero_chat styling.
  const burnIdx = css.indexOf('#drawer-chat-pane .zero-chat-widget .btn-message-burn {');
  assert.ok(burnIdx !== -1, 'drawer chat burn button rule exists');
  const burnBlock = css.slice(burnIdx, burnIdx + 500);
  assert.ok(
    burnBlock.includes('color: rgba(255, 255, 255, 0.45)'),
    'burn button uses zero_chat muted color'
  );

  // 4. JS defines the zero_chat flame SVG and upgrades burn buttons.
  const chatJs = fs.readFileSync(path.resolve(__dirname, '../../src/ui/proximity_chat.js'), 'utf8');
  assert.ok(chatJs.includes('BURN_FLAME_SVG'), 'BURN_FLAME_SVG constant is defined');
  assert.ok(chatJs.includes('M8.5 14.5'), 'flame SVG path matches zero_chat');
  assert.ok(chatJs.includes('this._upgradeMessageBurnButtons()'), '_upgradeMessageBurnButtons is called');

  // 5. JS labels self bubbles as YOU and keeps a permanent You member chip.
  assert.ok(chatJs.includes("name: 'YOU', senderName: 'YOU'"), 'self bubbles are labeled YOU');
  assert.ok(chatJs.includes("label.textContent = 'You'"), 'self member chip label is You');
  assert.ok(chatJs.includes('_ensureSelfMemberChip()'), '_ensureSelfMemberChip is defined and invoked');
});

test('static CSS: bottom chat bar gaps are click-through, only interactive controls are clickable', () => {
  const css = fs.readFileSync(STYLE_PATH, 'utf8');

  // 1. The bottom bar container, status row, and input bar are click-through.
  const bottomIdx = css.indexOf('#drawer-chat-pane .drawer-chat-bottom {');
  assert.ok(bottomIdx !== -1, '#drawer-chat-pane .drawer-chat-bottom rule exists');
  const bottomBlock = css.slice(bottomIdx, bottomIdx + 500);
  assert.ok(bottomBlock.includes('pointer-events: none'), 'bottom bar container is click-through');

  const statusIdx = css.indexOf('#drawer-chat-pane .drawer-chat-status-row {');
  assert.ok(statusIdx !== -1, '#drawer-chat-pane .drawer-chat-status-row rule exists');
  const statusBlock = css.slice(statusIdx, statusIdx + 300);
  assert.ok(statusBlock.includes('pointer-events: none'), 'status row is click-through');

  const inputBarIdx = css.indexOf('#drawer-chat-pane .drawer-chat-bottom .zero-chat-input-bar {');
  assert.ok(inputBarIdx !== -1, 'bottom input bar rule exists');
  const inputBarBlock = css.slice(inputBarIdx, inputBarIdx + 200);
  assert.ok(inputBarBlock.includes('pointer-events: none'), 'bottom input bar is click-through');

  // 2. Only interactive controls remain clickable.
  const interactiveIdx = css.indexOf(
    '#drawer-chat-pane .drawer-chat-bottom .peer-pill,'
  );
  assert.ok(interactiveIdx !== -1, 'interactive controls selector block exists');
  const interactiveBlock = css.slice(interactiveIdx, interactiveIdx + 500);
  assert.ok(interactiveBlock.includes('.peer-pill'), 'peer-pill stays clickable');
  assert.ok(interactiveBlock.includes('.zero-chat-input'), 'zero-chat-input stays clickable');
  assert.ok(interactiveBlock.includes('.btn-send-emerald'), 'btn-send-emerald stays clickable');
  assert.ok(interactiveBlock.includes('pointer-events: auto'), 'interactive controls use pointer-events: auto');

  // 3. The blanket clickable rule for the bottom bar is gone.
  assert.ok(
    !css.includes('#drawer-chat-pane .drawer-chat-bottom,\n#drawer-chat-pane .drawer-chat-bottom *,')
  , 'blanket bottom-bar clickable rule removed');

  // 4. The global interactive list no longer blanket-enables the input bar.
  assert.ok(
    !css.includes('.zero-chat-input-bar,\n.zero-chat-input-bar * {'),
    'global .zero-chat-input-bar blanket clickable rule removed'
  );

  // 5. Individual bottom-bar user bubbles are transparent (dot + name only).
  const peerChipIdx = css.indexOf('#drawer-chat-pane .drawer-chat-bottom .peer-chip {');
  assert.ok(peerChipIdx !== -1, '#drawer-chat-pane .drawer-chat-bottom .peer-chip rule exists');
  const peerChipBlock = css.slice(peerChipIdx, peerChipIdx + 200);
  assert.ok(peerChipBlock.includes('background: transparent'), 'bottom-bar peer-chip is transparent');
  assert.ok(peerChipBlock.includes('border: none'), 'bottom-bar peer-chip has no border');

  // 6. The "You" badge label matches the in-game overhead nametag gold.
  const selfLabelIdx = css.indexOf('#drawer-chat-pane .drawer-chat-bottom .peer-chip-self .peer-chip-label {');
  assert.ok(selfLabelIdx !== -1, 'bottom-bar self peer-chip-label rule exists');
  const selfLabelBlock = css.slice(selfLabelIdx, selfLabelIdx + 120);
  assert.ok(selfLabelBlock.includes('color: #fde047'), 'self peer-chip-label uses #fde047');
});

test('static CSS: canvas anchors to visualViewport only while chat keyboard is open', () => {
  const css = fs.readFileSync(STYLE_PATH, 'utf8');

  const mediaIdx = css.indexOf('@media (max-width: 768px),');
  assert.ok(mediaIdx !== -1, '768px media block exists');
  const keyboardIdx = css.indexOf('body.vdw-chat-keyboard-open #game-canvas', mediaIdx);
  assert.ok(keyboardIdx !== -1, 'body.vdw-chat-keyboard-open #game-canvas exists inside the 768px media block');

  const keyboardBlock = css.slice(keyboardIdx, keyboardIdx + 200);
  assert.ok(
    keyboardBlock.includes('top: var(--vdw-viewport-top, 0px)'),
    'keyboard-open canvas anchors to visualViewport top'
  );
  assert.ok(
    keyboardBlock.includes('height: var(--vdw-viewport-height, 100dvh)'),
    'keyboard-open canvas anchors to visualViewport height'
  );
});

test('static CSS: drawer transitions are instant (no slide, no fade keyframes, no pane-fading-out)', () => {
  const css = fs.readFileSync(STYLE_PATH, 'utf8');

  // 1. No horizontal slide rules remain anywhere in the stylesheet.
  assert.ok(!css.includes('translateX(100%)'), 'no translateX(100%) slide rules remain');
  assert.ok(!css.includes('transition: transform 0.32s'), 'old 0.32s transform transition removed');

  // 2. No fade keyframes / pane fade animation / fading-out class remain.
  assert.ok(!css.includes('vdwDrawerFadeIn'), 'vdwDrawerFadeIn keyframes removed');
  assert.ok(!css.includes('pane-fading-out'), 'pane-fading-out rules removed');
  assert.ok(!css.includes('visibility 0s linear 0.15s'), 'no delayed visibility transition remains');

  // 3. Base #unified-drawer toggles instantly with transition: none.
  const baseIdx = css.indexOf('#unified-drawer {');
  assert.ok(baseIdx !== -1, 'base #unified-drawer rule exists');
  const baseBlock = css.slice(baseIdx, baseIdx + 500);
  assert.ok(baseBlock.includes('opacity: 0'), 'closed drawer starts at opacity 0');
  assert.ok(baseBlock.includes('visibility: hidden'), 'closed drawer is hidden');
  assert.ok(baseBlock.includes('transition: none'), 'closed drawer has no transition');
  assert.ok(baseBlock.includes('transform: none'), 'closed drawer has no transform');
  assert.ok(!baseBlock.includes('opacity 0.15s'), 'closed drawer has no 0.15s opacity transition');

  const openIdx = css.indexOf('#unified-drawer.open {');
  assert.ok(openIdx !== -1, '#unified-drawer.open rule exists');
  const openBlock = css.slice(openIdx, openIdx + 300);
  assert.ok(openBlock.includes('opacity: 1'), 'open drawer is fully opaque');
  assert.ok(openBlock.includes('visibility: visible'), 'open drawer is visible');
  assert.ok(openBlock.includes('transition: none'), 'open drawer has no transition');
  assert.ok(!openBlock.includes('opacity 0.15s'), 'open drawer has no 0.15s opacity transition');

  // 4. Click safety when closed.
  assert.ok(
    css.includes('#unified-drawer:not(.open),\n#unified-drawer:not(.open) * {\n  pointer-events: none !important;'),
    'closed drawer and descendants are inert'
  );

  // 5. Home-locked and setup-centered stay visible.
  const homeLockedIdx = css.indexOf('#unified-drawer.home-locked {');
  assert.ok(homeLockedIdx !== -1, 'home-locked rule exists');
  const homeLockedBlock = css.slice(homeLockedIdx, homeLockedIdx + 300);
  assert.ok(homeLockedBlock.includes('opacity: 1'), 'home-locked drawer is opaque');
  assert.ok(homeLockedBlock.includes('visibility: visible'), 'home-locked drawer is visible');

  const setupCenteredIdx = css.indexOf('#unified-drawer.setup-centered {');
  assert.ok(setupCenteredIdx !== -1, 'setup-centered rule exists');
  const setupCenteredBlock = css.slice(setupCenteredIdx, setupCenteredIdx + 300);
  assert.ok(setupCenteredBlock.includes('opacity: 1'), 'setup-centered drawer is opaque');
  assert.ok(setupCenteredBlock.includes('visibility: visible'), 'setup-centered drawer is visible');
});

test('behavioral: closing chat while kennel stays open hides chat pane instantly', () => {
  mockWindow.innerWidth = 1400;
  hudPanelRect = { left: 16, top: 16, right: 200, bottom: 60, width: 184, height: 44 };
  const hud = makeHUD();
  resetDrawerState(hud);

  const chatPane = ensureElement('drawer-chat-pane');
  const leftPane = ensureElement('drawer-left-pane');

  // Open kennel + chat together on wide desktop.
  hud.openToPane('kennel');
  hud.openToChat();
  assert.equal(hud.isChatOpen, true, 'chat opens alongside kennel');
  assert.equal(chatPane.style.display, 'flex', 'chat pane is displayed');
  assert.equal(chatPane.classList.contains('pane-fading-out'), false, 'chat pane is not fading');

  // Close chat while kennel remains open: chat pane hides immediately.
  hud.openToChat();
  assert.equal(hud.isChatOpen, false, 'chat closes while kennel stays open');
  assert.equal(hud.isDrawerOpen, true, 'drawer stays open for kennel');
  assert.equal(chatPane.style.display, 'none', 'chat pane hides synchronously');
  assert.equal(chatPane.classList.contains('pane-fading-out'), false, 'no pane-fading-out class is added');
  assert.equal(leftPane.style.display, 'flex', 'kennel left pane stays visible');

  // Re-open chat: chat pane is displayed again immediately.
  hud.openToChat();
  assert.equal(hud.isChatOpen, true, 'chat re-opens');
  assert.equal(chatPane.style.display, 'flex', 'chat pane is displayed again');
});

test('behavioral: PLAYER_PALETTE excludes green and remote peers never get green', async () => {
  const { ProximityChat, PLAYER_PALETTE } = await import('../../src/ui/proximity_chat.js');

  // 1. Palette must exclude green shades (reserved for YOU).
  assert.ok(!PLAYER_PALETTE.includes('#10b981'), 'PLAYER_PALETTE must not include #10b981');
  assert.ok(!PLAYER_PALETTE.includes('#4ade80'), 'PLAYER_PALETTE must not include #4ade80');
  assert.ok(!PLAYER_PALETTE.includes('#2dd4bf'), 'PLAYER_PALETTE must not include #2dd4bf');

  // 2. Instantiate ProximityChat with a stubbed widget.
  const chat = new ProximityChat({ container: createElement('proximity-chat-pane') });
  chat.widget = {
    peerColorMap: new Map(),
    appendMessage: () => null,
    setPeers: () => {}
  };

  // 3. updateParticipantsBadge assigns a non-green palette color to remote peers.
  chat.participants = [
    { id: 'local', name: 'Walker', isLocal: true },
    { id: 'peer-1', name: 'Rachel', isLocal: false }
  ];
  chat.activeCluster = new Set(['peer-1']);
  chat.updateParticipantsBadge();

  const peer1Color = chat.playerColors.get('peer-1');
  assert.ok(peer1Color, 'peer-1 must be assigned a color');
  assert.notEqual(peer1Color, '#10b981', 'peer-1 must not get reserved green');
  assert.notEqual(peer1Color, '#4ade80', 'peer-1 must not get green shade');
  assert.ok(PLAYER_PALETTE.includes(peer1Color), 'peer-1 color must come from PLAYER_PALETTE');
  assert.equal(chat.widget.peerColorMap.get('peer-1'), peer1Color, 'peer-1 color synced to widget.peerColorMap');

  // 4. receiveMessage assigns a non-green palette color to remote peers.
  chat.receiveMessage({ senderId: 'peer-2', name: 'Bob', text: 'hi', isSelf: false });
  const peer2Color = chat.playerColors.get('peer-2');
  assert.ok(peer2Color, 'peer-2 must be assigned a color');
  assert.notEqual(peer2Color, '#10b981', 'peer-2 must not get reserved green');
  assert.notEqual(peer2Color, '#4ade80', 'peer-2 must not get green shade');
  assert.ok(PLAYER_PALETTE.includes(peer2Color), 'peer-2 color must come from PLAYER_PALETTE');
  assert.equal(chat.widget.peerColorMap.get('peer-2'), peer2Color, 'peer-2 color synced to widget.peerColorMap');

  // 5. sendMessage reserves #10b981 for the local player.
  chat.sendMessage('hello');
  assert.equal(chat.playerColors.get('local'), '#10b981', 'local player must be assigned reserved green');
  assert.equal(chat.widget.peerColorMap.get('local'), '#10b981', 'local green synced to widget.peerColorMap');
});

test('static CSS/JS: chat message list always owns scroll and locks overscroll', () => {
  const css = fs.readFileSync(STYLE_PATH, 'utf8');

  // 1. #proximity-chat-messages always owns scroll/wheel/touch-pan gestures.
  const messagesIdx = css.indexOf('#proximity-chat-messages {');
  assert.ok(messagesIdx !== -1, '#proximity-chat-messages rule exists');
  const messagesBlock = css.slice(messagesIdx, messagesIdx + 400);
  assert.ok(messagesBlock.includes('pointer-events: auto'), 'message list is interactive');
  assert.ok(messagesBlock.includes('touch-action: pan-y'), 'message list owns vertical pan');
  assert.ok(messagesBlock.includes('overscroll-behavior: contain'), 'message list locks overscroll');

  // 2. Descendants stay click-through so taps on bubble padding reach the list.
  const descendantsIdx = css.indexOf('#proximity-chat-messages * {');
  assert.ok(descendantsIdx !== -1, '#proximity-chat-messages * rule exists');
  const descendantsBlock = css.slice(descendantsIdx, descendantsIdx + 200);
  assert.ok(descendantsBlock.includes('pointer-events: none'), 'message descendants are click-through');

  // 3. body locks overscroll.
  const bodyIdx = css.indexOf('body {');
  assert.ok(bodyIdx !== -1, 'body rule exists');
  const bodyBlock = css.slice(bodyIdx, bodyIdx + 300);
  assert.ok(bodyBlock.includes('overscroll-behavior: none'), 'body locks overscroll');

  // 4. JS viewport handler tracks height, ignores scroll bounces, and re-runs
  //    bubble avoidance on both viewport updates and input blur.
  const chatJs = fs.readFileSync(path.resolve(__dirname, '../../src/ui/proximity_chat.js'), 'utf8');
  assert.ok(chatJs.includes('this.updateViewport = (_event) => {'), 'updateViewport handler is defined');
  assert.ok(chatJs.includes('_lastViewportHeight'), 'viewport height is tracked');
  assert.ok(chatJs.includes('window.scrollTo(0, 0)'), 'spurious layout-viewport scroll is cancelled');
  assert.ok(!chatJs.includes('if (\n        isScrollEvent'), 'stuck offsetTop early-return guard is not reintroduced');
  assert.ok(chatJs.includes('this.scheduleBubbleAvoidance()'), 'bubble avoidance is scheduled');
  const blurIdx = chatJs.indexOf('this._boundInputBlur = (');
  assert.ok(blurIdx !== -1, '_boundInputBlur handler is defined');
  const blurBlock = chatJs.slice(blurIdx, blurIdx + 1400);
  assert.ok(blurBlock.includes('this.scheduleBubbleAvoidance()'), 'input blur re-runs bubble avoidance');
});

test('static CSS/JS: keyboard-open resets drawer height, hides chrome, and keeps thin top bar', () => {
  const css = fs.readFileSync(STYLE_PATH, 'utf8');

  // 1. Top bar is removed entirely while the mobile keyboard is open.
  const headerIdx = css.indexOf('body.vdw-chat-keyboard-open #drawer-chat-pane .zero-chat-header {');
  assert.ok(headerIdx !== -1, 'keyboard-open chat header rule exists');
  const headerBlock = css.slice(headerIdx, headerIdx + 200);
  assert.ok(headerBlock.includes('display: none !important'), 'keyboard-open chat header is hidden');

  // 2. Top-left HUD bar is hidden while the keyboard is open.
  const hudIdx = css.indexOf('body.vdw-chat-keyboard-open #hud-overlay {');
  assert.ok(hudIdx !== -1, 'keyboard-open #hud-overlay rule exists');
  const hudBlock = css.slice(hudIdx, hudIdx + 200);
  assert.ok(hudBlock.includes('display: none !important'), 'keyboard-open hides #hud-overlay');

  // 3. Bottom user-names row is hidden while the keyboard is open.
  const statusIdx = css.indexOf('body.vdw-chat-keyboard-open #drawer-chat-pane .drawer-chat-status-row {');
  assert.ok(statusIdx !== -1, 'keyboard-open status row rule exists');
  const statusBlock = css.slice(statusIdx, statusIdx + 200);
  assert.ok(statusBlock.includes('display: none !important'), 'keyboard-open hides the status row');

  // 4. Drawer anchors to visualViewport only while the keyboard is open.
  const drawerIdx = css.indexOf('body.vdw-chat-keyboard-open #unified-drawer,');
  assert.ok(drawerIdx !== -1, 'keyboard-open #unified-drawer rule exists');
  const drawerBlock = css.slice(drawerIdx, drawerIdx + 400);
  assert.ok(
    drawerBlock.includes('top: var(--vdw-viewport-top, 0px)'),
    'keyboard-open drawer anchors to visualViewport top'
  );
  assert.ok(
    drawerBlock.includes('height: var(--vdw-viewport-height, 100dvh)'),
    'keyboard-open drawer anchors to visualViewport height'
  );

  // 5. JS clears the viewport CSS vars on input blur.
  const chatJs = fs.readFileSync(path.resolve(__dirname, '../../src/ui/proximity_chat.js'), 'utf8');
  assert.ok(
    chatJs.includes("removeProperty('--vdw-viewport-height')"),
    'proximity_chat.js clears --vdw-viewport-height on blur'
  );

  // 6. Widget input is a single-row textarea without enterkeyhint="send".
  const widgetJs = fs.readFileSync(ZERO_CHAT_WIDGET_JS_PATH, 'utf8');
  assert.ok(
    widgetJs.includes('<textarea rows="1" class="zero-chat-input"'),
    'zero_chat_widget.js renders a single-row textarea with class="zero-chat-input"'
  );
  assert.ok(
    !widgetJs.includes('enterkeyhint="send"'),
    'zero_chat_widget.js does not set enterkeyhint="send"'
  );

  // 7. Input blur dispatches a resize event so the canvas/drawer re-layout.
  const chatJsBlur = fs.readFileSync(path.resolve(__dirname, '../../src/ui/proximity_chat.js'), 'utf8');
  const blurHandlerIdx = chatJsBlur.indexOf('this._boundInputBlur = (');
  assert.ok(blurHandlerIdx !== -1, '_boundInputBlur handler is defined');
  const blurHandlerBlock = chatJsBlur.slice(blurHandlerIdx, blurHandlerIdx + 1200);
  assert.ok(
    blurHandlerBlock.includes("new Event('resize')"),
    '_boundInputBlur dispatches new Event(\'resize\')'
  );

  // 8. Send button guards against blurring the input before submitting.
  const widgetJsSend = fs.readFileSync(ZERO_CHAT_WIDGET_JS_PATH, 'utf8');
  assert.ok(
    widgetJsSend.includes('const submitForm = () => {'),
    'zero_chat_widget.js extracts submitForm()'
  );
  const sendBtnIdx = widgetJsSend.indexOf('this.sendBtn.addEventListener(\'mousedown\'');
  assert.ok(sendBtnIdx !== -1, 'sendBtn mousedown listener is wired');
  const sendBtnBlock = widgetJsSend.slice(sendBtnIdx, sendBtnIdx + 500);
  assert.ok(sendBtnBlock.includes('e.preventDefault()'), 'sendBtn mousedown calls preventDefault()');
  assert.ok(
    sendBtnBlock.includes("this.sendBtn.addEventListener('touchend'"),
    'sendBtn touchend listener is wired'
  );
  assert.ok(
    sendBtnBlock.includes('{ passive: false }'),
    'sendBtn touchend listener uses { passive: false }'
  );
  assert.ok(sendBtnBlock.includes('submitForm()'), 'sendBtn touchend calls submitForm()');

  // 9. Message burn button guards against blurring the input before burning.
  const widgetJsBurn = fs.readFileSync(ZERO_CHAT_WIDGET_JS_PATH, 'utf8');
  assert.ok(
    widgetJsBurn.includes('const triggerBurn = () => {'),
    'zero_chat_widget.js extracts triggerBurn()'
  );
  const burnBtnIdx = widgetJsBurn.indexOf("burnBtn.addEventListener('mousedown'");
  assert.ok(burnBtnIdx !== -1, 'burnBtn mousedown listener is wired');
  const burnBtnBlock = widgetJsBurn.slice(burnBtnIdx, burnBtnIdx + 600);
  assert.ok(burnBtnBlock.includes('e.preventDefault()'), 'burnBtn mousedown calls preventDefault()');
  assert.ok(
    burnBtnBlock.includes("burnBtn.addEventListener('touchend'"),
    'burnBtn touchend listener is wired'
  );
  assert.ok(
    burnBtnBlock.includes('{ passive: false }'),
    'burnBtn touchend listener uses { passive: false }'
  );
  assert.ok(burnBtnBlock.includes('triggerBurn()'), 'burnBtn touchend calls triggerBurn()');
});

test('static CSS/JS: per-view bar color schemes, full-screen chat top bar, input-driven send button', () => {
  const css = fs.readFileSync(STYLE_PATH, 'utf8');

  // 1. Edge tab defaults to the HUD panel color; full-screen chat keeps slate blue.
  const edgeTabIdx = css.indexOf('.drawer-edge-tab,\n#drawer-edge-tab {');
  assert.ok(edgeTabIdx !== -1, 'edge tab rule exists');
  const edgeTabBlock = css.slice(edgeTabIdx, edgeTabIdx + 500);
  assert.ok(edgeTabBlock.includes('background: var(--hud-bg)'), 'edge tab defaults to var(--hud-bg)');

  const chatOpenEdgeIdx = css.indexOf('body.vdw-chat-open #drawer-edge-tab {');
  assert.ok(chatOpenEdgeIdx !== -1, 'chat-open edge tab override exists');
  const chatOpenEdgeBlock = css.slice(chatOpenEdgeIdx, chatOpenEdgeIdx + 200);
  assert.ok(
    chatOpenEdgeBlock.includes('background: var(--hud-bg)'),
    'chat-open edge tab uses slate blue'
  );

  // 2. Full-screen chat hides #hud-overlay and compresses the top bar.
  const fullscreenHudIdx = css.indexOf('body.vdw-chat-fullscreen-open #hud-overlay {');
  assert.ok(fullscreenHudIdx !== -1, 'full-screen chat #hud-overlay rule exists');
  const fullscreenHudBlock = css.slice(fullscreenHudIdx, fullscreenHudIdx + 200);
  assert.ok(fullscreenHudBlock.includes('display: none !important'), 'full-screen chat hides #hud-overlay');

  const fullscreenHeaderIdx = css.indexOf('body.vdw-chat-fullscreen-open #drawer-chat-pane .zero-chat-header {');
  assert.ok(fullscreenHeaderIdx !== -1, 'full-screen chat header rule exists');
  const fullscreenHeaderBlock = css.slice(fullscreenHeaderIdx, fullscreenHeaderIdx + 300);
  assert.ok(
    fullscreenHeaderBlock.includes('display: none !important'),
    'full-screen chat header is hidden'
  );

  // 3. Send button: idle subtle, .has-text bright, hover guarded by hover media.
  const sendIdx = css.indexOf('#drawer-chat-pane .zero-chat-widget .btn-send-emerald {');
  assert.ok(sendIdx !== -1, 'send button rule exists');
  const sendBlock = css.slice(sendIdx, sendIdx + 300);
  assert.ok(sendBlock.includes('background: rgba(16, 185, 129, 0.15)'), 'idle send button is subtle emerald');
  assert.ok(sendBlock.includes('box-shadow: none'), 'idle send button has no glow');

  const hasTextIdx = css.indexOf('#drawer-chat-pane .zero-chat-widget .btn-send-emerald.has-text {');
  assert.ok(hasTextIdx !== -1, '.has-text send button rule exists');
  const hasTextBlock = css.slice(hasTextIdx, hasTextIdx + 300);
  assert.ok(hasTextBlock.includes('background: rgba(16, 185, 129, 0.38)'), '.has-text send button is bright emerald');

  const hoverMediaIdx = css.indexOf('@media (hover: hover) {\n  #drawer-chat-pane .zero-chat-widget .btn-send-emerald:hover:not(:disabled) {');
  assert.ok(hoverMediaIdx !== -1, 'send button hover is guarded by @media (hover: hover)');

  // 4. JS: social_hud.js no longer defines syncThemeColor and toggles vdw-chat-open.
  const hudJs = fs.readFileSync(path.resolve(__dirname, '../../src/ui/social_hud.js'), 'utf8');
  assert.ok(!hudJs.includes('syncThemeColor('), 'social_hud.js does not define syncThemeColor');
  assert.ok(hudJs.includes("'vdw-chat-open'"), 'social_hud.js toggles vdw-chat-open');

  // 4b. Keyboard-open chrome hiding is scoped to @media (pointer: coarse).
  const coarseIdx = css.indexOf('@media (pointer: coarse) {');
  assert.ok(coarseIdx !== -1, '@media (pointer: coarse) block exists');
  const coarseBlock = css.slice(coarseIdx, coarseIdx + 900);
  assert.ok(
    coarseBlock.includes('body.vdw-chat-keyboard-open #drawer-edge-tab'),
    '@media (pointer: coarse) wraps keyboard-open edge tab hiding'
  );

  // 5. JS: zero_chat_widget.js toggles has-text via syncSendState.
  const widgetJs = fs.readFileSync(ZERO_CHAT_WIDGET_JS_PATH, 'utf8');
  assert.ok(widgetJs.includes('syncSendState'), 'zero_chat_widget.js defines syncSendState');
  assert.ok(widgetJs.includes("classList.toggle('has-text'"), 'zero_chat_widget.js toggles has-text');

  // 6. JS: zero_chat_widget.js checks wasFocused before refocusing the input.
  assert.ok(widgetJs.includes('wasFocused'), 'zero_chat_widget.js checks wasFocused before refocusing input');
});

test('static CSS: 2x2 bottom-right touch action grid and full-screen chat lift', () => {
  const css = fs.readFileSync(STYLE_PATH, 'utf8');

  // 1. #touch-action-pad is a 2x2 grid with named areas.
  const padIdx = css.indexOf('#touch-action-pad {');
  assert.ok(padIdx !== -1, '#touch-action-pad rule exists');
  const padBlock = css.slice(padIdx, padIdx + 400);
  assert.ok(padBlock.includes('display: grid'), '#touch-action-pad uses display: grid');
  assert.ok(padBlock.includes('grid-template-columns: repeat(2, 48px)'), 'grid has 2 columns of 48px');
  assert.ok(padBlock.includes('grid-template-rows: repeat(2, 48px)'), 'grid has 2 rows of 48px');
  assert.ok(padBlock.includes('"throw whistle"'), 'grid-template-areas row 1 is "throw whistle"');
  assert.ok(padBlock.includes('"wander leash"'), 'grid-template-areas row 2 is "wander leash"');

  // 2. Each button maps to its named grid area.
  assert.ok(css.includes('#btn-touch-throw { grid-area: throw; }'), 'throw button maps to throw area');
  assert.ok(css.includes('#btn-touch-whistle { grid-area: whistle; }'), 'whistle button maps to whistle area');
  assert.ok(css.includes('#btn-touch-wander { grid-area: wander; }'), 'wander button maps to wander area');
  assert.ok(css.includes('#btn-touch-leash { grid-area: leash; }'), 'leash button maps to leash area');

  // 3. Full-screen chat lifts the pad above the chat bottom bar.
  const liftIdx = css.indexOf('body.vdw-chat-fullscreen-open #touch-action-pad {');
  assert.ok(liftIdx !== -1, 'full-screen chat touch pad lift rule exists');
  const liftBlock = css.slice(liftIdx, liftIdx + 200);
  assert.ok(
    liftBlock.includes('bottom: calc(96px + env(safe-area-inset-bottom, 0px))'),
    'full-screen chat lifts the touch pad above the chat bottom bar'
  );

  // 4. #touch-controls-overlay layers above #unified-drawer (58 > 55) so the
  //    action buttons stay clickable in full-screen chat.
  const overlayIdx = css.indexOf('#touch-controls-overlay {');
  assert.ok(overlayIdx !== -1, '#touch-controls-overlay rule exists');
  const overlayBlock = css.slice(overlayIdx, overlayIdx + 200);
  assert.ok(overlayBlock.includes('z-index: 58'), '#touch-controls-overlay uses z-index: 58');
  assert.ok(overlayBlock.includes('pointer-events: none'), '#touch-controls-overlay stays click-through');

  // 5. Full-screen chat message list reserves bottom clearance above the
  //    lifted 2x2 touch action pad so bubbles never sit behind the buttons.
  const messagesIdx = css.indexOf('body.vdw-chat-fullscreen-open #drawer-chat-pane .zero-chat-messages {');
  assert.ok(messagesIdx !== -1, 'full-screen chat message list rule exists');
  const messagesBlock = css.slice(messagesIdx, messagesIdx + 300);
  assert.ok(messagesBlock.includes('padding-bottom: 124px'), 'full-screen chat messages reserve 124px bottom padding');
  assert.ok(messagesBlock.includes('scroll-padding-bottom: 124px'), 'full-screen chat messages reserve 124px scroll padding');
});

test('Android Gboard beforeinput submit preserves Shift+Enter and omits enterkeyhint', () => {
  const widgetJs = fs.readFileSync(ZERO_CHAT_WIDGET_JS_PATH, 'utf8');

  // 1. Shift state is tracked across keydown/keyup/blur.
  assert.ok(widgetJs.includes('let lastKeyShift = false;'), 'lastKeyShift is declared');
  assert.ok(widgetJs.includes('lastKeyShift = Boolean(e.shiftKey);'), 'keydown records shiftKey');
  assert.ok(widgetJs.includes("this.input.addEventListener('keyup', () => {"), 'keyup listener is wired');
  assert.ok(widgetJs.includes("this.input.addEventListener('blur', () => {"), 'blur listener is wired');

  // 2. beforeinput handles Gboard's insertLineBreak / insertParagraph.
  const beforeInputIdx = widgetJs.indexOf("this.input.addEventListener('beforeinput'");
  assert.ok(beforeInputIdx !== -1, 'beforeinput listener is wired');
  const beforeInputBlock = widgetJs.slice(beforeInputIdx, beforeInputIdx + 500);
  assert.ok(beforeInputBlock.includes('const ie ='), 'beforeinput casts event to InputEvent');
  assert.ok(beforeInputBlock.includes("'insertLineBreak'"), 'beforeinput checks insertLineBreak');
  assert.ok(beforeInputBlock.includes("'insertParagraph'"), 'beforeinput checks insertParagraph');
  assert.ok(beforeInputBlock.includes('isNewline && !lastKeyShift'), 'beforeinput respects Shift+Enter');
  assert.ok(beforeInputBlock.includes('ie.cancelable !== false'), 'beforeinput guards preventDefault on cancelable');
  assert.ok(beforeInputBlock.includes('ie.preventDefault()'), 'beforeinput prevents default newline');
  assert.ok(beforeInputBlock.includes('submitForm()'), 'beforeinput submits the form');

  // 3. keyup and blur clear lastKeyShift.
  const keyupIdx = widgetJs.indexOf("this.input.addEventListener('keyup'");
  assert.ok(keyupIdx !== -1, 'keyup listener exists');
  const keyupBlock = widgetJs.slice(keyupIdx, keyupIdx + 120);
  assert.ok(keyupBlock.includes('lastKeyShift = false;'), 'keyup clears lastKeyShift');

  const blurIdx = widgetJs.indexOf("this.input.addEventListener('blur'");
  assert.ok(blurIdx !== -1, 'blur listener exists');
  const blurBlock = widgetJs.slice(blurIdx, blurIdx + 120);
  assert.ok(blurBlock.includes('lastKeyShift = false;'), 'blur clears lastKeyShift');

  // 4. enterkeyhint="send" is not set on the textarea.
  assert.ok(!widgetJs.includes('enterkeyhint="send"'), 'enterkeyhint="send" is not present');

  // 5. input listener handles IME newline fallback: singleNewlineAdded, strips \n, checks submittedFromEnter.
  const inputIdx = widgetJs.indexOf("this.input.addEventListener('input'");
  assert.ok(inputIdx !== -1, 'input listener is wired');
  const inputBlock = widgetJs.slice(inputIdx, inputIdx + 1600);
  assert.ok(inputBlock.includes('singleNewlineAdded'), 'input listener computes singleNewlineAdded');
  assert.ok(inputBlock.includes("inputType !== 'insertFromPaste'"), 'singleNewlineAdded ignores paste');
  assert.ok(inputBlock.includes('submittedFromEnter'), 'input listener checks submittedFromEnter');
  assert.ok(inputBlock.includes("curVal.replace(/\\n$/, '')"), 'input listener strips trailing newline');
  assert.ok(inputBlock.includes('lastValue'), 'input listener tracks lastValue');
});

test('Android mobile UA keyboard chrome hiding and first-tap dismiss', () => {
  const chatJs = fs.readFileSync(path.resolve(__dirname, '../../src/ui/proximity_chat.js'), 'utf8');
  const css = fs.readFileSync(STYLE_PATH, 'utf8');

  // 1. proximity_chat.js detects mobile UA and adds body.vdw-mobile-ua.
  assert.ok(chatJs.includes('this._isAndroid = false;'), '_isAndroid is initialized in the constructor');
  assert.ok(chatJs.includes('this._isMobileUA = false;'), '_isMobileUA is initialized in the constructor');
  assert.ok(chatJs.includes('/Android/i.test(ua)'), '_isAndroid is derived from the UA');
  assert.ok(chatJs.includes('/Android|iPhone|iPad|iPod/i.test(ua)'), '_isMobileUA matches Android/iOS UAs');
  assert.ok(chatJs.includes("document.body.classList.add('vdw-mobile-ua')"), 'body.vdw-mobile-ua is added for mobile UAs');

  // 2. _isKeyboardOpen() helper encapsulates the keyboard-open check.
  const keyboardOpenHelperIdx = chatJs.indexOf('_isKeyboardOpen() {');
  assert.ok(keyboardOpenHelperIdx !== -1, '_isKeyboardOpen() helper is defined');
  const keyboardOpenHelperBlock = chatJs.slice(keyboardOpenHelperIdx, keyboardOpenHelperIdx + 400);
  assert.ok(
    keyboardOpenHelperBlock.includes("classList.contains('vdw-chat-keyboard-open')"),
    '_isKeyboardOpen() checks body class'
  );
  assert.ok(
    keyboardOpenHelperBlock.includes('document.activeElement === this.input'),
    '_isKeyboardOpen() checks input focus'
  );

  // 2b. _boundMessagesPointerUp blurs the input and returns before dispatchToCanvas
  //     when this._isAndroid && keyboardOpen.
  const pointerUpIdx = chatJs.indexOf('this._boundMessagesPointerUp = (');
  assert.ok(pointerUpIdx !== -1, '_boundMessagesPointerUp handler is defined');
  const pointerUpBlock = chatJs.slice(pointerUpIdx, pointerUpIdx + 1400);
  assert.ok(pointerUpBlock.includes('const keyboardOpen ='), 'keyboardOpen is computed in pointerup');
  assert.ok(pointerUpBlock.includes('this._isKeyboardOpen()'), 'keyboardOpen uses _isKeyboardOpen() helper');
  assert.ok(pointerUpBlock.includes('if (this._isAndroid && keyboardOpen)'), 'Android keyboard-open guard exists');
  assert.ok(pointerUpBlock.includes('this.input.blur()'), 'Android first tap blurs the input');
  const androidGuardIdx = pointerUpBlock.indexOf('if (this._isAndroid && keyboardOpen)');
  const dispatchIdx = pointerUpBlock.indexOf('dispatchToCanvas(pending.x, pending.y, 0, pending.pointerType)');
  assert.ok(androidGuardIdx !== -1 && dispatchIdx !== -1, 'both guard and dispatch exist');
  assert.ok(androidGuardIdx < dispatchIdx, 'Android guard returns before dispatchToCanvas');
  assert.ok(
    pointerUpBlock.slice(androidGuardIdx, dispatchIdx).includes('return;'),
    'Android guard returns (consumes the tap) before dispatchToCanvas'
  );

  // 3. style.css hides chrome for body.vdw-mobile-ua.vdw-chat-keyboard-open.
  assert.ok(
    css.includes('body.vdw-mobile-ua.vdw-chat-keyboard-open #drawer-edge-tab'),
    'mobile-UA keyboard-open hides #drawer-edge-tab'
  );
  assert.ok(
    css.includes('body.vdw-mobile-ua.vdw-chat-keyboard-open #touch-controls-overlay'),
    'mobile-UA keyboard-open hides #touch-controls-overlay'
  );
  assert.ok(
    css.includes('body.vdw-mobile-ua.vdw-chat-keyboard-open #drawer-chat-pane .zero-chat-header'),
    'mobile-UA keyboard-open hides the chat header'
  );
  assert.ok(
    css.includes('body.vdw-mobile-ua.vdw-chat-keyboard-open #hud-overlay'),
    'mobile-UA keyboard-open hides #hud-overlay'
  );
  assert.ok(
    css.includes('body.vdw-mobile-ua.vdw-chat-keyboard-open #drawer-chat-pane .drawer-chat-status-row'),
    'mobile-UA keyboard-open hides the status row'
  );

  // 4. The existing @media (pointer: coarse) block is preserved verbatim.
  assert.ok(
    css.includes('@media (pointer: coarse) {\n  body.vdw-chat-keyboard-open #drawer-edge-tab,'),
    '@media (pointer: coarse) keyboard-open block is preserved'
  );
});

test('static CSS: FEED/GROOM/REST hover is guarded behind @media (hover: hover)', () => {
  const css = fs.readFileSync(STYLE_PATH, 'utf8');

  const hoverIdx = css.indexOf('.btn-action-feed:hover,');
  assert.ok(hoverIdx !== -1, '.btn-action-feed:hover rule exists');

  // The hover rule must be nested inside an @media (hover: hover) block.
  const mediaIdx = css.lastIndexOf('@media (hover: hover) {', hoverIdx);
  assert.ok(mediaIdx !== -1, '@media (hover: hover) block precedes the hover rule');
  const between = css.slice(mediaIdx, hoverIdx);
  assert.ok(
    between.includes('@media (hover: hover) {') && !between.includes('}'),
    '.btn-action-feed:hover is wrapped inside @media (hover: hover)'
  );

  // :active and :disabled remain unguarded.
  assert.ok(css.includes('.btn-action-feed:active,'), '.btn-action-feed:active rule remains');
  assert.ok(css.includes('.btn-action-feed:disabled,'), '.btn-action-feed:disabled rule remains');
});

test('static CSS: chat message list hides visual scrollbar cross-browser', () => {
  const css = fs.readFileSync(STYLE_PATH, 'utf8');

  // 1. Firefox + legacy Edge/IE hide the scrollbar while keeping scroll.
  const hideIdx = css.indexOf('#drawer-chat-pane .zero-chat-messages,\n#proximity-chat-messages {');
  assert.ok(hideIdx !== -1, 'cross-browser scrollbar-hiding selector block exists');
  const hideBlock = css.slice(hideIdx, hideIdx + 200);
  assert.ok(hideBlock.includes('scrollbar-width: none;'), 'scrollbar-width: none is set');
  assert.ok(hideBlock.includes('-ms-overflow-style: none;'), '-ms-overflow-style: none is set');

  // 2. WebKit/Blink hide the scrollbar entirely.
  const webkitIdx = css.indexOf(
    '#drawer-chat-pane .zero-chat-messages::-webkit-scrollbar,\n#proximity-chat-messages::-webkit-scrollbar {'
  );
  assert.ok(webkitIdx !== -1, 'webkit scrollbar-hiding selector block exists');
  const webkitBlock = css.slice(webkitIdx, webkitIdx + 200);
  assert.ok(webkitBlock.includes('display: none;'), 'webkit scrollbar uses display: none');

  // 3. Scrolling remains enabled on the drawer chat message list.
  const messagesIdx = css.indexOf('#drawer-chat-pane .zero-chat-messages {');
  assert.ok(messagesIdx !== -1, '#drawer-chat-pane .zero-chat-messages rule exists');
  const messagesBlock = css.slice(messagesIdx, messagesIdx + 300);
  assert.ok(messagesBlock.includes('overflow-y: auto'), 'overflow-y: auto remains present');

  // 4. The conversation thread keeps a subtle consistent slate tint and promotes
  //    its compositing layer up front so iOS Safari does not jump darker when the
  //    first message bubble is appended.
  const threadIdx = css.indexOf('/* Conversation Thread */');
  assert.ok(threadIdx !== -1, '/* Conversation Thread */ block exists');
  const threadBlock = css.slice(threadIdx, threadIdx + 400);
  assert.ok(
    threadBlock.includes('background: rgba(15, 23, 42, 0.22);'),
    '#proximity-chat-messages uses background: rgba(15, 23, 42, 0.22)'
  );
  assert.ok(
    threadBlock.includes('transform: translateZ(0);'),
    '#proximity-chat-messages promotes its compositing layer with transform: translateZ(0)'
  );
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
