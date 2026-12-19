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
    const exactIdRe = new RegExp(`(?<![a-zA-Z0-9_-])${id}(?![a-zA-Z0-9_-])`);
    assert.ok(!exactIdRe.test(socialHudSrc), `social_hud.js should not contain ${id}`);
    assert.ok(!exactIdRe.test(styleSrc), `style.css should not contain ${id}`);
  }
});

test('static contract: touch overlay gating uses separate selectors', () => {
  assert.ok(styleSrc.includes('body.vdw-setup-active #touch-controls-overlay'));
  assert.ok(styleSrc.includes('#game-container:has(#unified-drawer.home-locked, #unified-drawer.setup-centered) #touch-controls-overlay'));
  // Must not be comma-joined into a single selector list.
  assert.ok(!/body\.vdw-setup-active #touch-controls-overlay\s*,\s*#game-container:has/.test(styleSrc));
  // The :has() selector must be wrapped in @supports selector(:has(*)).
  const supportsIdx = styleSrc.indexOf('@supports selector(:has(*))');
  const hasSelectorIdx = styleSrc.indexOf('#game-container:has(#unified-drawer.home-locked, #unified-drawer.setup-centered) #touch-controls-overlay');
  assert.ok(supportsIdx !== -1, '@supports selector(:has(*)) block missing');
  assert.ok(hasSelectorIdx > supportsIdx, ':has() selector must appear after @supports selector(:has(*))');
  const bodyRuleIdx = styleSrc.indexOf('body.vdw-setup-active #touch-controls-overlay');
  assert.ok(bodyRuleIdx !== -1 && bodyRuleIdx < supportsIdx, 'body.vdw-setup-active rule must live outside/before @supports');
});

test('static contract: double-tap-to-zoom is disabled via touch-action: manipulation', () => {
  const bodyBlock = styleSrc.match(/(?:^|\n)body\s*\{[^}]+\}/);
  assert.ok(bodyBlock, 'body rule must exist');
  assert.ok(
    /touch-action:\s*manipulation\s*;/.test(bodyBlock[0]),
    'body must declare touch-action: manipulation'
  );

  // Universal reset must declare touch-action: manipulation so non-inherited
  // touch-action reaches every child element on iOS Safari.
  const universalBlock = styleSrc.match(/(?:^|\n)\*\s*\{[^}]+\}/);
  assert.ok(universalBlock, 'universal * rule must exist');
  assert.ok(
    /touch-action:\s*manipulation\s*;/.test(universalBlock[0]),
    '* reset must declare touch-action: manipulation'
  );

  // Preview containers and their canvases must disable double-tap zoom.
  const homeFieldPreviewBlock = styleSrc.match(/(?:^|\n)\.home-field-preview\s*\{[^}]+\}/);
  assert.ok(homeFieldPreviewBlock, '.home-field-preview rule must exist');
  assert.ok(
    /touch-action:\s*none\s*;/.test(homeFieldPreviewBlock[0]),
    '.home-field-preview must declare touch-action: none'
  );

  const homeStageCanvasBlock = styleSrc.match(/(?:^|\n)#home-stage-canvas\s*\{[^}]+\}/);
  assert.ok(homeStageCanvasBlock, '#home-stage-canvas rule must exist');
  assert.ok(
    /touch-action:\s*none\s*;/.test(homeStageCanvasBlock[0]),
    '#home-stage-canvas must declare touch-action: none'
  );

  const manipulationIdx = styleSrc.indexOf('#game-container,\n#unified-drawer,');
  assert.ok(manipulationIdx !== -1, 'shared touch-action: manipulation selector block exists');
  const manipulationBlock = styleSrc.slice(manipulationIdx, manipulationIdx + 300);
  assert.ok(
    manipulationBlock.includes('#unified-drawer.home-locked'),
    'touch-action: manipulation covers #unified-drawer.home-locked'
  );
  assert.ok(
    manipulationBlock.includes('#unified-drawer.setup-centered'),
    'touch-action: manipulation covers #unified-drawer.setup-centered'
  );
  assert.ok(
    manipulationBlock.includes('.dog-slot-card'),
    'touch-action: manipulation covers .dog-slot-card'
  );
  assert.ok(
    manipulationBlock.includes('.owner-slot-card'),
    'touch-action: manipulation covers .owner-slot-card'
  );
});

test('static contract: global touchend double-tap-to-zoom guard in main.js', () => {
  const mainSrc = fs.readFileSync(path.join(srcDir, 'main.js'), 'utf8');
  assert.ok(mainSrc.includes("addEventListener('touchend'"), 'main.js must register a touchend listener');
  assert.ok(mainSrc.includes('{ passive: false }'), 'touchend listener must be passive: false');
  assert.ok(mainSrc.includes('dt <= 350'), 'guard must check double-tap window dt <= 350');
  assert.ok(mainSrc.includes('input, textarea, select, option'), 'guard must skip native form controls');
  assert.ok(mainSrc.includes('e.preventDefault()'), 'guard must call e.preventDefault()');
  assert.ok(mainSrc.includes('button:not(:disabled)'), 'guard must re-click enabled buttons only');
});

test('static contract: dead stage zoom controls removed from social_hud.js', () => {
  for (const token of ['dog-stage-zoom-in', 'stage-zoom-in', 'dog-stage-controls', 'id="stage-controls"']) {
    assert.ok(!socialHudSrc.includes(token), `social_hud.js should not contain ${token}`);
  }
  // No wheel zoom listeners attached to the preview hosts.
  assert.ok(
    !/home-stage-preview[\s\S]{0,200}addEventListener\(\s*'wheel'/.test(socialHudSrc),
    'home-stage-preview must not attach a wheel zoom listener'
  );
  assert.ok(
    !/home-field-canvas-host[\s\S]{0,200}addEventListener\(\s*'wheel'/.test(socialHudSrc),
    'home-field-canvas-host must not attach a wheel zoom listener'
  );
  // Drag-to-rotate handlers remain.
  assert.ok(socialHudSrc.includes('adjustStageRotation'), 'adjustStageRotation must remain');
  assert.ok(socialHudSrc.includes('adjustDogStageRotation'), 'adjustDogStageRotation must remain');
});

test('static contract: setup action row CSS rules exist', () => {
  assert.ok(styleSrc.includes('.setup-action-row'));
  assert.ok(/\.btn-secondary-cust\s*\{[^}]*flex:\s*1 1 0%/.test(styleSrc));
  assert.ok(/\.setup-action-row \.btn-primary-cust\s*\{[^}]*flex:\s*3 1 0%/.test(styleSrc));
  assert.ok(styleSrc.includes('#unified-drawer:not(.setup-centered) .owner-setup-action-row'));

  // Frosted blue glass primary button matches the secondary (Back) treatment.
  const primaryBlock = styleSrc.match(/\.setup-action-row \.btn-primary-cust\s*\{[^}]+\}/);
  assert.ok(primaryBlock, '.setup-action-row .btn-primary-cust rule must exist');
  assert.ok(primaryBlock[0].includes('rgba(37, 99, 235, 0.38)'), 'primary button uses frosted blue glass background');
  assert.ok(primaryBlock[0].includes('backdrop-filter: blur(8px)'), 'primary button declares backdrop-filter: blur(8px)');
  assert.ok(primaryBlock[0].includes('border: 1px solid rgba(96, 165, 250, 0.55)'), 'primary button declares frosted blue border');
  assert.ok(primaryBlock[0].includes('-webkit-backdrop-filter: blur(8px)'), 'primary button declares -webkit-backdrop-filter: blur(8px)');
  assert.ok(primaryBlock[0].includes('box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25)'), 'primary button declares box-shadow');

  const primaryHoverBlock = styleSrc.match(/\.setup-action-row \.btn-primary-cust:hover\s*\{[^}]+\}/);
  assert.ok(primaryHoverBlock, '.setup-action-row .btn-primary-cust:hover rule must exist');
  assert.ok(primaryHoverBlock[0].includes('rgba(59, 130, 246, 0.5)'), 'primary hover uses rgba(59, 130, 246, 0.5)');
  assert.ok(primaryHoverBlock[0].includes('rgba(147, 197, 253, 0.75)'), 'primary hover uses rgba(147, 197, 253, 0.75)');

  const secondaryBlock = styleSrc.match(/(?:^|\n)\.btn-secondary-cust\s*\{[^}]+\}/);
  assert.ok(secondaryBlock, '.btn-secondary-cust rule must exist');
  assert.ok(secondaryBlock[0].includes('backdrop-filter: blur(8px)'), 'secondary button declares backdrop-filter: blur(8px)');
  assert.ok(secondaryBlock[0].includes('-webkit-backdrop-filter: blur(8px)'), 'secondary button declares -webkit-backdrop-filter: blur(8px)');

  const dogSlotEmptyBlock = styleSrc.match(/(?:^|\n)#dog-slot-empty\s*\{[^}]+\}/);
  assert.ok(dogSlotEmptyBlock, '#dog-slot-empty rule must exist');
  assert.ok(/height:\s*auto/.test(dogSlotEmptyBlock[0]), '#dog-slot-empty keeps height: auto');
  assert.ok(/flex:\s*0 0 auto/.test(dogSlotEmptyBlock[0]), '#dog-slot-empty keeps flex: 0 0 auto');

  // All 4 initial setup cards share the same lowest button position.
  assert.ok(
    /#unified-drawer\.home-locked #dog-slot-container,\s*#unified-drawer\.setup-centered #dog-slot-container,\s*#unified-drawer\.setup-centered #cust-tab-walker\s*\{[^}]*min-height:\s*356px/.test(styleSrc),
    'dog-slot-container and cust-tab-walker declare min-height: 356px'
  );
  assert.ok(
    /\.dog-setup-action-row,\s*\.owner-setup-action-row\s*\{[^}]*margin-top:\s*auto !important/.test(styleSrc),
    '.dog-setup-action-row and .owner-setup-action-row declare margin-top: auto !important'
  );
});

test('static contract: mobile <=480px sizing block follows setup-centered', () => {
  const setupCenteredIdx = styleSrc.lastIndexOf('#unified-drawer.setup-centered {');
  const mediaIdx = styleSrc.lastIndexOf('@media (max-width: 480px)');
  assert.ok(setupCenteredIdx !== -1, 'setup-centered rule missing');
  assert.ok(mediaIdx !== -1, '480px media query missing');
  assert.ok(mediaIdx > setupCenteredIdx, '480px media block must come after setup-centered');
  assert.ok(styleSrc.slice(mediaIdx).includes('min(360px, calc(100vw - 24px))'));
});

test('static contract: in-game walker subtabs and drawer-edge-tab preserved', () => {
  assert.ok(
    /#unified-drawer:not\(\.setup-centered\)\s+#walker-subtabs\s*\{[^}]*display:\s*flex\s*;/.test(styleSrc),
    'in-game #walker-subtabs must declare display: flex'
  );
  assert.ok(
    /#unified-drawer\.setup-centered\s+#walker-subtabs\s*\{[^}]*display:\s*none\s*;/.test(styleSrc),
    'initial setup must hide #walker-subtabs with display: none'
  );
  const edgeTabMatch = styleSrc.match(/#drawer-edge-tab\s*\{[^}]+\}/);
  assert.ok(edgeTabMatch, '#drawer-edge-tab rule must be preserved');
  assert.ok(edgeTabMatch[0].includes('position: fixed'), '#drawer-edge-tab keeps right-edge fixed layout');
  assert.ok(!/display:\s*none/.test(edgeTabMatch[0]), '#drawer-edge-tab must not be hidden');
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

  // Rendered action rows: primary buttons carry class="btn-primary-cust".
  const dogRowMatch = socialHudSrc.match(/dog-setup-action-row[\s\S]*?<\/div>/);
  assert.ok(dogRowMatch, 'dog-setup-action-row block must exist');
  assert.ok(/id="btn-dog-next-step"[^>]*class="btn-primary-cust"/.test(dogRowMatch[0]), '#btn-dog-next-step uses btn-primary-cust');
  assert.ok(/id="btn-adopt-dog"[^>]*class="btn-primary-cust"/.test(dogRowMatch[0]), '#btn-adopt-dog uses btn-primary-cust');

  const ownerRowMatch = socialHudSrc.match(/owner-setup-action-row[\s\S]*?<\/div>/);
  assert.ok(ownerRowMatch, 'owner-setup-action-row block must exist');
  assert.ok(/id="btn-owner-next-step"[^>]*class="btn-primary-cust"/.test(ownerRowMatch[0]), '#btn-owner-next-step uses btn-primary-cust');
  assert.ok(/id="btn-save-cust"[^>]*class="btn-primary-cust"/.test(ownerRowMatch[0]), '#btn-save-cust uses btn-primary-cust');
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

function makeEl(id, attrs = {}) {
  const listeners = {};
  return {
    id,
    style: {},
    classList: makeClassList(),
    dataset: {},
    textContent: '',
    value: '',
    disabled: false,
    children: [],
    addEventListener: (ev, fn) => { (listeners[ev] ||= []).push(fn); },
    removeEventListener: (ev, fn) => {
      if (!listeners[ev]) return;
      listeners[ev] = listeners[ev].filter((f) => f !== fn);
    },
    click: () => { (listeners.click || []).forEach((fn) => fn({ preventDefault() {}, stopPropagation() {} })); },
    getAttribute: (k) => attrs[k] ?? null,
    setAttribute: (k, v) => { attrs[k] = String(v); },
    parentElement: null,
    querySelector: () => null,
    querySelectorAll: () => [],
    appendChild: () => {},
    removeChild: () => {},
    contains: () => false,
    closest: () => null,
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 360, bottom: 288, width: 360, height: 288 }),
    getContext: () => null,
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
  const tabBtn0 = makeEl('owner-subtab-0', { 'data-owner-step': '0' });
  const tabBtn1 = makeEl('owner-subtab-1', { 'data-owner-step': '1' });
  getEl('dog-slot-container').querySelectorAll = (sel) =>
    sel === '.customizer-tab-pane' ? [getEl('dog-tab-appearance'), getEl('dog-tab-personality')] : [];
  const documentStub = {
    body,
    getElementById: (id) => getEl(id),
    querySelector: () => null,
    querySelectorAll: (sel) => {
      if (sel === '#cust-tab-walker .cust-subtab-pane') return [getEl('cust-subtab-skin'), getEl('cust-subtab-clothes')];
      if (sel === '#walker-subtabs .cust-subtab-btn') return [tabBtn0, tabBtn1];
      return [];
    },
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

    // ---- Dog Setup Wizard transitions ----
    hud.dogSlot = null;
    hud.renderDogSlot();
    const dogAppearance = getEl('dog-tab-appearance');
    const dogPersonality = getEl('dog-tab-personality');
    const dogNext = getEl('btn-dog-next-step');
    const dogBack = getEl('btn-dog-back-step');
    const dogAdopt = getEl('btn-adopt-dog');

    // Step 0 initial.
    assert.equal(dogAppearance.classList.contains('active'), true);
    assert.equal(dogPersonality.classList.contains('active'), false);
    assert.equal(dogNext.style.display, '');
    assert.equal(dogBack.style.display, 'none');
    assert.equal(dogAdopt.style.display, 'none');

    // Advance to Step 1.
    dogNext.click();
    assert.equal(dogPersonality.classList.contains('active'), true);
    assert.equal(dogAppearance.classList.contains('active'), false);
    assert.equal(dogBack.style.display, '');
    assert.equal(dogAdopt.style.display, '');
    assert.equal(dogNext.style.display, 'none');

    // Back to Step 0.
    dogBack.click();
    assert.equal(dogAppearance.classList.contains('active'), true);
    assert.equal(dogNext.style.display, '');
    assert.equal(dogBack.style.display, 'none');
    assert.equal(dogAdopt.style.display, 'none');

    // ---- Owner Setup Wizard + In-Game Subtabs ----
    hud._bindWalkerSubtabs();
    const skinPane = getEl('cust-subtab-skin');
    const clothesPane = getEl('cust-subtab-clothes');

    hud.isOwnerSetupPending = true;
    hud._activateOwnerStep(0);
    assert.equal(nextBtn.style.display, '');
    assert.equal(backBtn.style.display, 'none');
    assert.equal(saveBtn.style.display, 'none');
    assert.equal(skinPane.classList.contains('active'), true);

    nextBtn.click();
    assert.equal(clothesPane.classList.contains('active'), true);
    assert.equal(backBtn.style.display, '');
    assert.equal(saveBtn.style.display, '');
    assert.equal(nextBtn.style.display, 'none');

    backBtn.click();
    assert.equal(skinPane.classList.contains('active'), true);
    assert.equal(nextBtn.style.display, '');
    assert.equal(backBtn.style.display, 'none');
    assert.equal(saveBtn.style.display, 'none');

    // In-game: subtab clicks toggle panes but keep action buttons hidden.
    hud.isOwnerSetupPending = false;
    tabBtn1.click();
    assert.equal(clothesPane.classList.contains('active'), true);
    assert.equal(skinPane.classList.contains('active'), false);
    tabBtn0.click();
    assert.equal(skinPane.classList.contains('active'), true);
    assert.equal(clothesPane.classList.contains('active'), false);
    assert.equal(backBtn.style.display, 'none');
    assert.equal(nextBtn.style.display, 'none');
    assert.equal(saveBtn.style.display, 'none');

    // ---- Real Entry/Exit Transitions for vdw-setup-active ----
    hud.setHomeLocked(true);
    assert.equal(body.classList.contains('vdw-setup-active'), true);

    getEl('cust-dog-name').value = 'Ziggy';
    getEl('cust-dog-coat').value = 'CHOCOLATE_TAN';
    hud.adoptDogFromForm();
    assert.equal(hud.isHomeLocked, false);
    assert.equal(hud.isOwnerSetupPending, true);
    assert.equal(body.classList.contains('vdw-setup-active'), true);
    assert.equal(getEl('btn-owner-next-step').style.display, '');

    // Advance to Owner Step 2 and click Play (#btn-save-cust) via the real click handler bound by bindEvents().
    nextBtn.click();
    assert.equal(saveBtn.style.display, '');
    getEl('cust-name').value = 'Walker';
    saveBtn.click();
    assert.equal(hud.isOwnerSetupPending, false);
    assert.equal(body.classList.contains('vdw-setup-active'), false);
    assert.equal(saveBtn.style.display, 'none');
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
    globalThis.localStorage = prevLocalStorage;
  }
});
