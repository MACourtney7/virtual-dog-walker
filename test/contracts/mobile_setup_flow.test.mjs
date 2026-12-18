import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(__dirname, '../../src');
const socialHudSrc = fs.readFileSync(path.join(srcDir, 'ui/social_hud.js'), 'utf8');
const styleSrc = fs.readFileSync(path.join(srcDir, 'style.css'), 'utf8');

test('static contract: legacy arrow IDs are removed', () => {
  const legacy = ['btn-dog-prev', 'btn-dog-next', 'btn-owner-prev', 'btn-owner-next', 'dog-carousel-arrow'];
  for (const id of legacy) {
    assert.ok(!socialHudSrc.includes(id), `social_hud.js should not contain ${id}`);
    assert.ok(!styleSrc.includes(id), `style.css should not contain ${id}`);
  }
});

test('static contract: touch overlay gating uses separate selectors', () => {
  assert.ok(styleSrc.includes('body.vdw-setup-active #touch-controls-overlay'));
  assert.ok(styleSrc.includes('#game-container:has(#unified-drawer.home-locked, #unified-drawer.setup-centered) #touch-controls-overlay'));
  // Must not be comma-joined into a single selector list.
  assert.ok(!/body\.vdw-setup-active #touch-controls-overlay\s*,\s*#game-container:has/.test(styleSrc));
});

test('static contract: setup action row CSS rules exist', () => {
  assert.ok(styleSrc.includes('.setup-action-row'));
  assert.ok(/\.btn-secondary-cust\s*\{[^}]*flex:\s*1 1 0%/.test(styleSrc));
  assert.ok(/\.setup-action-row \.btn-primary-cust\s*\{[^}]*flex:\s*3 1 0%/.test(styleSrc));
  assert.ok(styleSrc.includes('#unified-drawer:not(.setup-centered) .owner-setup-action-row'));
});

test('static contract: mobile <=480px sizing block follows setup-centered', () => {
  const setupCenteredIdx = styleSrc.indexOf('#unified-drawer.setup-centered');
  const mediaIdx = styleSrc.indexOf('@media (max-width: 480px)');
  assert.ok(setupCenteredIdx !== -1, 'setup-centered rule missing');
  assert.ok(mediaIdx !== -1, '480px media query missing');
  assert.ok(mediaIdx > setupCenteredIdx, '480px media block must come after setup-centered');
  assert.ok(styleSrc.includes('min(360px, calc(100vw - 24px))'));
});

test('static contract: social_hud renders unified setup action rows', () => {
  assert.ok(socialHudSrc.includes('dog-setup-action-row'));
  assert.ok(socialHudSrc.includes('owner-setup-action-row'));
  for (const id of ['btn-dog-back-step', 'btn-dog-next-step', 'btn-adopt-dog']) {
    assert.ok(socialHudSrc.includes(id), `missing ${id}`);
  }
  for (const id of ['btn-owner-back-step', 'btn-owner-next-step', 'btn-save-cust']) {
    assert.ok(socialHudSrc.includes(id), `missing ${id}`);
  }
});

// ---- Minimal DOM stub for unit behavior tests ----

function makeClassList() {
  const set = new Set();
  return {
    add: (c) => set.add(c),
    remove: (c) => set.delete(c),
    contains: (c) => set.has(c),
    toggle: (c, force) => {
      if (force === undefined) {
        if (set.has(c)) { set.delete(c); return false; }
        set.add(c); return true;
      }
      if (force) { set.add(c); return true; }
      set.delete(c); return false;
    }
  };
}

function makeEl(id) {
  const listeners = {};
  return {
    id,
    style: {},
    classList: makeClassList(),
    dataset: {},
    textContent: '',
    value: '',
    disabled: false,
    addEventListener: (ev, fn) => { (listeners[ev] ||= []).push(fn); },
    click: () => { (listeners.click || []).forEach((fn) => fn({ preventDefault() {}, stopPropagation() {} })); },
    getAttribute: () => null,
    setAttribute: () => {},
    querySelector: () => null,
    querySelectorAll: () => [],
    appendChild: () => {},
    contains: () => false,
    closest: () => null,
    blur: () => {},
    focus: () => {}
  };
}

test('unit: SocialHUD setup wizard + touch gating', async () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevLocalStorage = globalThis.localStorage;

  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  };

  const body = makeEl('body');
  const documentStub = {
    body,
    getElementById: (id) => getEl(id),
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: (tag) => makeEl(tag),
    addEventListener: () => {},
    activeElement: null
  };

  const windowStub = {
    innerWidth: 1200,
    devicePixelRatio: 1,
    addEventListener: () => {},
    matchMedia: () => ({ matches: false }),
    dispatchEvent: () => {},
    requestAnimationFrame: undefined,
    cancelAnimationFrame: undefined
  };

  globalThis.window = windowStub;
  globalThis.document = documentStub;
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {}
  };

  try {
    const mod = await import('../../src/ui/social_hud.js');
    const { SocialHUD } = mod;

    const owner = { name: 'Walker', jacketColor: '#1e3a8a', skinTone: '#fed7aa', hairStyle: 'SHORT', hairColor: '#451a03', pantsColor: '#1e293b', accessory: 'NONE' };
    const dog = { name: '', coat: null, collarColor: '#0d9488', personality: null };
    const net = { setLocalMeta: () => {}, broadcast: () => {}, peerId: 'p1' };

    const hud = new SocialHUD(net, owner, dog, {});

    // Touch gating: vdw-setup-active reflects lock/pending state.
    hud.isHomeLocked = true;
    hud.isOwnerSetupPending = false;
    hud._syncEdgeTabButtonsForSetup();
    assert.equal(body.classList.contains('vdw-setup-active'), true);

    hud.isHomeLocked = false;
    hud.isOwnerSetupPending = true;
    hud._syncEdgeTabButtonsForSetup();
    assert.equal(body.classList.contains('vdw-setup-active'), true);

    hud.isHomeLocked = false;
    hud.isOwnerSetupPending = false;
    hud._syncEdgeTabButtonsForSetup();
    assert.equal(body.classList.contains('vdw-setup-active'), false);

    // Owner setup wizard (pending): step 0 shows Next, hides Back/Save.
    const backBtn = getEl('btn-owner-back-step');
    const nextBtn = getEl('btn-owner-next-step');
    const saveBtn = getEl('btn-save-cust');

    hud.isOwnerSetupPending = true;
    hud._activateOwnerStep(0);
    assert.equal(nextBtn.style.display, '');
    assert.equal(backBtn.style.display, 'none');
    assert.equal(saveBtn.style.display, 'none');

    // Step 1 shows Back + Save, hides Next.
    hud._activateOwnerStep(1);
    assert.equal(backBtn.style.display, '');
    assert.equal(saveBtn.style.display, '');
    assert.equal(nextBtn.style.display, 'none');

    // Clicking Back returns to step 0.
    backBtn.click();
    assert.equal(nextBtn.style.display, '');
    assert.equal(backBtn.style.display, 'none');
    assert.equal(saveBtn.style.display, 'none');

    // In-game (not pending): all owner action buttons hidden on both steps.
    hud.isOwnerSetupPending = false;
    hud._activateOwnerStep(0);
    assert.equal(backBtn.style.display, 'none');
    assert.equal(nextBtn.style.display, 'none');
    assert.equal(saveBtn.style.display, 'none');

    hud._activateOwnerStep(1);
    assert.equal(backBtn.style.display, 'none');
    assert.equal(nextBtn.style.display, 'none');
    assert.equal(saveBtn.style.display, 'none');
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
    globalThis.localStorage = prevLocalStorage;
  }
});
