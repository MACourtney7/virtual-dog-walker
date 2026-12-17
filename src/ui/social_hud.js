// @ts-check
// Social HUD Component - Room Status, One-Click Share, Chat Input, and Character Customizer
import { Protocol } from '../net/protocol.js';
import { NetStatus } from '../net/network.js';
import { isPublicZoneId } from '../world/zones.js';
import { HomeSanctuary } from './home_sanctuary.js';
import { HomeFeeding } from './home_feeding.js';
import { resolveCoatPresetByName } from '../entities/companion_dog.js';

/**
 * Ad-hoc globals published by sibling modules at runtime.
 * @typedef {Object} VdwWindowGlobals
 * @property {any} [__vdwHomeTestHooks]
 * @property {any} [__vdwActiveDogSlot]
 * @property {any} [HomeFeeding]
 * @property {any} [HomeSanctuary]
 * @property {((msg: string) => void)} [showToast]
 */

/** @type {Window & typeof globalThis & VdwWindowGlobals} */
const vdwWindow = /** @type {any} */ (window);

/**
 * @typedef {Object} Personality
 * @property {number} playfulness
 * @property {number} shyness
 * @property {number} barkyness
 * @property {number} obedience
 */

/**
 * @typedef {Object} DogSlot
 * @property {string} name
 * @property {string} coatKey
 * @property {string} collarColor
 * @property {Personality} personality
 */

/**
 * @typedef {'sanctuary' | 'settings'} HomeView
 */

/**
 * @typedef {'walker' | 'dog'} HomeTab
 */

/**
 * @typedef {Object} RemoteDogPresenceMeta
 * @property {boolean} [hasDog]
 * @property {string} [dogName]
 */

/**
 * @typedef {Object} RemotePlayerEntry
 * @property {any} owner
 * @property {any} dog
 * @property {boolean} [hasDog]
 */

/**
 * @typedef {Object} ResolveHomeViewOptions
 * @property {DogSlot | null} [dogSlot]
 * @property {HomeView} [requestedView]
 * @property {HomeTab} [currentTab]
 */

// Canonical 4-trait personality model (single source of truth).
export const CANONICAL_TRAITS = ['playfulness', 'shyness', 'barkyness', 'obedience'];
export const DEFAULT_PERSONALITY = { playfulness: 3, shyness: 2, barkyness: 2, obedience: 4 };

// Dynamic desktop drawer scaling thresholds.
// Dual-drawer max width: 360px left pane + 12px gap + 486px chat pane.
const DUAL_DRAWER_MAX_WIDTH = 858;
// Largest single drawer width (#drawer-chat-pane). Uniform threshold for all
// drawers so switching tabs never flips between docked and full-screen.
const LARGEST_SINGLE_DRAWER_WIDTH = 486;
const HUD_CLEARANCE_GAP_PX = 16;
// Headroom for a "9999 Online" badge above the measured top-left bar.
const HUD_ONLINE_HEADROOM_PX = 48;
// Fallback when window.innerWidth is available without laid-out DOM geometry.
const HUD_DEFAULT_RIGHT_PX = 200;

/**
 * Clamp an arbitrary value to an integer in 1..=5, falling back to `def`.
 * @param {unknown} value
 * @param {number} def
 * @returns {number}
 */
function normalizeTraitValue(value, def) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return def;
  return Math.min(5, Math.max(1, Math.round(n)));
}

/**
 * Normalize any personality object (legacy or partial) to the canonical shape.
 * @param {unknown} raw
 * @returns {Personality}
 */
export function normalizePersonality(raw) {
  /** @type {Personality} */
  const out = { ...DEFAULT_PERSONALITY };
  if (raw && typeof raw === 'object') {
    const src = /** @type {Record<string, any>} */ (raw);
    const dst = /** @type {Record<string, number>} */ (out);
    const defaults = /** @type {Record<string, number>} */ (DEFAULT_PERSONALITY);
    for (const trait of CANONICAL_TRAITS) {
      if (src[trait] !== undefined && src[trait] !== null) {
        dst[trait] = normalizeTraitValue(src[trait], defaults[trait]);
      }
    }
  }
  return out;
}

export class SocialHUD {
  /**
   * @param {any} networkManager
   * @param {any} localOwner
   * @param {any} localDog
   * @param {any} coatPresets
   */
  constructor(networkManager, localOwner, localDog, coatPresets) {
    this.net = networkManager;
    this.owner = localOwner;
    this.dog = localDog;
    this.coatPresets = coatPresets;
    /** @type {any} */
    this.proximityChat = null;

    // Single-slot immutable kennel state
    /** @type {DogSlot | null} */
    this.dogSlot = null;
    /** @type {boolean} */
    this.isHomeLocked = false;
    /** @type {boolean} */
    this.isOwnerSetupPending = false;

    // Home modal view state machine: 'sanctuary' | 'settings'
    /** @type {HomeView} */
    this.currentHomeView = 'sanctuary';

    /** @type {HomeTab | undefined} */
    this.activeTab = undefined;

    // Stage preview animation loop handle
    /** @type {number | null} */
    this.stageAnimId = null;

    // Owner stage preview zoom & rotation state.
    /** @type {number} */
    this.stageZoom = 2.8;
    /** @type {number} */
    this.stageRotation = 0;
    /** @type {boolean} */
    this._stageDragActive = false;
    /** @type {number} */
    this._stageDragLastX = 0;
    /** @type {boolean} */
    this._stageControlsBound = false;

    // Dog setup stage preview (initial Dog Setup only) animation & zoom/rotate state.
    /** @type {number | null} */
    this.dogStageAnimId = null;
    /** @type {number} */
    this.dogStageZoom = 1.8;
    /** @type {number} */
    this.dogStageRotation = 0;
    /** @type {boolean} */
    this._dogStageDragActive = false;
    /** @type {number} */
    this._dogStageDragLastX = 0;
    /** @type {boolean} */
    this._dogStageControlsBound = false;
    /** @type {boolean} */
    this._dogSetupStageActive = false;
    /** @type {number} */
    this._dogStageCssW = 360;
    /** @type {number} */
    this._dogStageCssH = 288;

    /** @type {HTMLElement | null} */
    this.container = document.getElementById('game-container');
    /** @type {HTMLElement | null} */
    this.hudOverlay = document.getElementById('hud-overlay');
    /** @type {HTMLElement | null} */
    this.controlsHint = document.getElementById('controls-hint');

    /** @type {ReturnType<typeof setTimeout> | null} */
    this.toastTimer = null;

    // Unified drawer state (Brief 01 shell). These fields are owned by the
    // drawer shell but tracked here so pane mounting can react to changes.
    /** @type {boolean} */
    this.isDrawerOpen = false;
    /** @type {boolean} */
    this.isChatOpen = false;
    /** @type {'kennel' | 'owner' | 'settings' | 'chat' | null} */
    this.activeLeftPane = 'kennel';
    /** @type {'kennel' | 'owner' | 'settings' | 'chat'} */
    this.activeMobileTab = 'kennel';
    /** @type {boolean} */
    this._kennelMounted = false;
    /** @type {boolean} */
    this._dogStatsExpanded = false;
    /** @type {number} */
    this._kennelMountToken = 0;
    /** @type {'kennel' | 'owner' | 'settings' | 'chat' | null} */
    this._lastLayout = 'kennel';
    /** @type {ReturnType<typeof setTimeout> | null} */
    this._leftPaneFadeTimer = null;
    /** @type {ReturnType<typeof setTimeout> | null} */
    this._chatPaneFadeTimer = null;

    // Dynamic desktop drawer scaling state.
    /** @type {number} */
    this._maxHudPanelRight = 0;
    /** @type {boolean} */
    this._viewportScalingBound = false;

    // Chat glow / unread state (driven by ProximityChat via main.js).
    /** @type {boolean} */
    this._chatGlowActive = false;
    /** @type {number} */
    this._chatUnreadCount = 0;
    /** @type {Array<() => void>} */
    this._chatViewedCallbacks = [];

    this.initHUD();
    this.exposeTestHooks();
  }

  // Resolve the effective Home view, honoring the empty-kennel lock.
  // Supports both signatures:
  //   resolveHomeView('settings' | 'sanctuary')
  //   resolveHomeView({ dogSlot, requestedView, currentTab })
  /**
   * @param {HomeView | ResolveHomeViewOptions} [requestedView]
   * @param {ResolveHomeViewOptions} [_opts]
   * @returns {HomeView}
   */
  resolveHomeView(requestedView, _opts = {}) {
    let req = requestedView;
    let slot = this.dogSlot;
    if (typeof requestedView === 'object' && requestedView !== null) {
      req = requestedView.requestedView;
      if ('dogSlot' in requestedView) slot = requestedView.dogSlot ?? null;
    } else if (_opts && 'dogSlot' in _opts) {
      slot = _opts.dogSlot ?? null;
    }
    if (!slot) return 'settings';
    if (req === 'settings') return 'settings';
    if (req === 'sanctuary') return 'sanctuary';
    return this.currentHomeView === 'settings' ? 'settings' : 'sanctuary';
  }

  // Whether the walker may leave Home and walk in the park.
  /**
   * @returns {boolean}
   */
  canWalkInPark() {
    return this.dogSlot !== null && !this.isHomeLocked && !this.isOwnerSetupPending;
  }

  // Determine whether the Home modal is currently visible, accounting for
  // both inline `display: block` and class-based visibility toggles.
  /**
   * @param {HTMLElement | null} [modalEl]
   * @returns {boolean}
   */
  _isModalVisible(modalEl) {
    const el = modalEl || (typeof document !== 'undefined' ? document.getElementById('unified-drawer') : null);
    if (!el) return false;
    if (el.style && el.style.display === 'block') return true;
    if (el.classList && typeof el.classList.contains === 'function' && (el.classList.contains('open') || el.classList.contains('active'))) return true;
    return false;
  }

  // Alias: open the Home modal (used by tests and external callers).
  /**
   * @returns {void}
   */
  openHome() {
    return this.openModal();
  }

  // Alias: draw the stage preview (used by tests and external callers).
  /**
   * @param {CanvasRenderingContext2D} ctx
   * @returns {void}
   */
  drawStagePreview(ctx) {
    return this.renderHomeStage(ctx);
  }

  /**
   * @returns {void}
   */
  exposeTestHooks() {
    if (typeof window === 'undefined') return;
    vdwWindow.__vdwHomeTestHooks = {
      resolveHomeView: (/** @type {any} */ req, /** @type {any} */ opts) => this.resolveHomeView(req, opts),
      canWalkInPark: () => this.canWalkInPark(),
      setHomeLocked: (/** @type {boolean} */ locked) => this.setHomeLocked(locked),
      mountKennel: () => this.mountKennel(),
      unmountKennel: () => this.unmountKennel(),
      isKennelMounted: () => this._kennelMounted
    };
  }

  // Public lock setter. Re-engages the Home lock when the kennel is empty and
  // releases it once a dog is adopted. Keeps the drawer pinned to the Kennel
  // pane while locked.
  /**
   * @param {boolean} locked
   * @returns {void}
   */
  setHomeLocked(locked) {
    const next = Boolean(locked);
    const changed = this.isHomeLocked !== next;
    this.isHomeLocked = next;

    if (next) {
      // Locked: force the Kennel pane so the adopt form is visible.
      this.activeLeftPane = 'kennel';
      this.activeMobileTab = 'kennel';
      this.isDrawerOpen = true;
      const drawer = document.getElementById('unified-drawer');
      if (drawer) drawer.classList.add('open');
      this._syncDrawerPaneVisibility();
      this.mountKennel();
    }

    this._applySetupModeClasses();
    this.updateCloseButtonState();

    if (changed && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent('hud:home-lock-change', { detail: { locked: next } }));
    }
  }

  /**
   * @returns {void}
   */
  initHUD() {
    // 1. Build Glassmorphic Top Overlay
    if (this.hudOverlay) {
      this.hudOverlay.innerHTML = `
        <div class="hud-panel">
          <div class="hud-pill">
            <span id="hud-title" class="hud-title" style="font-weight: 700; color: #f8fafc;">The Downs</span>
            <span class="hud-pill-badge" id="hud-mode-badge">Solo</span>
          </div>
        </div>
      `;
    }

    // 2. Build Controls Guidance (Retired bottom toolbar)
    if (this.controlsHint) {
      this.controlsHint.innerHTML = '';
      this.controlsHint.style.display = 'none';
    }

    // 3. Build Chat Input Bar (without quick emotes)
    const containerEl = /** @type {HTMLElement} */ (this.container);
    const chatBar = document.createElement('div');
    chatBar.id = 'chat-container';
    chatBar.innerHTML = `
      <div style="display: flex; gap: 8px; align-items: center;">
        <input type="text" id="chat-input" placeholder="Say something in the park... (Enter to send)" maxlength="60" autocomplete="off" />
      </div>
    `;
    containerEl.appendChild(chatBar);

    // 4. Build Unified Drawer shell + panes (Brief 01 shell + Brief 02 contents).
    // The shell is created defensively: if Brief 01 already injected it, we
    // reuse the existing element and only ensure the pane containers exist.
    this._buildUnifiedDrawer(containerEl);

    // Toast Container
    const toast = document.createElement('div');
    toast.id = 'hud-toast';
    toast.style.cssText = `
      position: absolute;
      top: 76px;
      left: 50%;
      transform: translateX(-50%);
      background: #059669;
      color: #fff;
      padding: 8px 20px;
      border-radius: 20px;
      font-weight: 600;
      font-size: 0.9rem;
      box-shadow: 0 4px 16px rgba(0,0,0,0.3);
      display: none;
      z-index: 200;
    `;
    containerEl.appendChild(toast);

    // Bridge a global toast helper so side-effect modules (HomeSanctuary,
    // HomeFeeding) can surface messages through the HUD.
    if (typeof window !== 'undefined') {
      vdwWindow.showToast = (msg) => this.showToast(msg);
    }

    // Load saved profile from localStorage if available
    this.loadSavedProfile();

    this.bindEvents();

    // Apply initial view state (honors empty-kennel lock). When the drawer is
    // still hidden, only sync the DOM — never mount the sanctuary/feeding
    // canvases while they are invisible (they would measure 0x0).
    const drawerEl = document.getElementById('unified-drawer');
    const drawerHidden = !this._isModalVisible(drawerEl);
    if (drawerHidden && !this.isHomeLocked) {
      this.currentHomeView = this.resolveHomeView();
      this._applyHomeViewDom();
    } else {
      this.setHomeView(this.resolveHomeView(), { force: true });
    }

    // Reactively sync the Home lock with the current dog-slot state.
    this.setHomeLocked(this.dogSlot === null);
  }

  /**
   * Build (or reuse) the unified drawer shell and populate its panes.
   * @param {HTMLElement} containerEl
   * @returns {void}
   */
  _buildUnifiedDrawer(containerEl) {
    let drawer = document.getElementById('unified-drawer');
    if (!drawer) {
      drawer = document.createElement('div');
      drawer.id = 'unified-drawer';
      drawer.className = 'unified-drawer';
      drawer.innerHTML = `
        <div id="drawer-edge-tab" class="drawer-edge-tab">
          <button id="drawer-chat-btn" class="drawer-icon-btn" data-pane="chat" aria-label="Chat">
            💬<span id="drawer-chat-badge" class="drawer-chat-badge" style="display: none;"></span>
          </button>
          <button id="drawer-kennel-btn" class="drawer-icon-btn" data-pane="kennel" aria-label="Kennel">🏠</button>
          <button id="drawer-owner-btn" class="drawer-icon-btn" data-pane="owner" aria-label="You">👤</button>
          <button id="drawer-settings-btn" class="drawer-icon-btn" data-pane="settings" aria-label="Settings" disabled>⚙️</button>
        </div>
        <div class="drawer-body">
          <div id="drawer-left-pane" class="drawer-left-pane">
            <div id="drawer-kennel-pane" class="drawer-pane" data-pane="kennel"></div>
            <div id="drawer-owner-pane" class="drawer-pane" data-pane="owner"></div>
            <div id="drawer-settings-pane" class="drawer-pane" data-pane="settings"></div>
          </div>
          <div id="drawer-chat-pane" class="drawer-pane drawer-chat-pane" data-pane="chat"></div>
        </div>
      `;
      containerEl.appendChild(drawer);
    }

    // Ensure all four pane containers exist (idempotent).
    const paneIds = ['drawer-kennel-pane', 'drawer-owner-pane', 'drawer-settings-pane', 'drawer-chat-pane'];
    const body = drawer.querySelector('.drawer-body') || drawer;
    for (const id of paneIds) {
      if (!document.getElementById(id)) {
        const pane = document.createElement('div');
        pane.id = id;
        pane.className = 'drawer-pane';
        pane.setAttribute('data-pane', id.replace('drawer-', '').replace('-pane', ''));
        body.appendChild(pane);
      }
    }

    this._populateKennelPane();
    this._populateOwnerPane();
    this._populateSettingsPane();
    this._populateChatPane();

    // Move the edge tab out of the drawer so `position: fixed` is relative to
    // the viewport, not the drawer's transformed coordinate space.
    this._relocateEdgeTab();

    this._bindDrawerControls();
    this._syncDrawerPaneVisibility();
    this._applySetupModeClasses();
    this._bindViewportScaling();
  }

  /**
   * Ensure `#drawer-edge-tab` lives outside `#unified-drawer` (which applies a
   * `transform: translateX(...)`), so its `position: fixed` anchors to the
   * viewport instead of the transformed drawer.
   * @returns {void}
   */
  _relocateEdgeTab() {
    if (typeof document === 'undefined') return;
    const edgeTab = document.getElementById('drawer-edge-tab');
    if (!edgeTab) return;
    const drawer = document.getElementById('unified-drawer');
    if (drawer && drawer.contains(edgeTab)) {
      document.body.appendChild(edgeTab);
    }
  }

  /**
   * Wire the edge tab caret and pane buttons.
   * @returns {void}
   */
  _bindDrawerControls() {
    const paneButtons = [
      ['drawer-kennel-btn', 'kennel'],
      ['drawer-owner-btn', 'owner']
    ];
    for (const [id, pane] of paneButtons) {
      const btn = document.getElementById(id);
      if (btn && !btn.dataset.bound) {
        btn.dataset.bound = '1';
        btn.addEventListener('click', () => {
          if (typeof btn.blur === 'function') btn.blur();
          this.openToPane(/** @type {any} */ (pane));
        });
      }
    }
    // Settings is temporarily disabled: make the button unclickable.
    const settingsBtn = document.getElementById('drawer-settings-btn');
    if (settingsBtn) {
      /** @type {HTMLButtonElement} */ (settingsBtn).disabled = true;
      settingsBtn.style.pointerEvents = 'none';
      settingsBtn.style.opacity = '0.4';
    }
    const chatBtn = document.getElementById('drawer-chat-btn');
    if (chatBtn && !chatBtn.dataset.bound) {
      chatBtn.dataset.bound = '1';
      chatBtn.addEventListener('click', () => {
        if (typeof chatBtn.blur === 'function') chatBtn.blur();
        this.openToChat();
      });
    }

    this._syncEdgeTabButtonsForSetup();
  }

  /**
   * Sync edge-tab button disabled/pointer-events states for initial setup
   * (Dog Setup lock vs chained Owner Setup vs regular gameplay).
   * @returns {void}
   */
  _syncEdgeTabButtonsForSetup() {
    if (typeof document === 'undefined') return;
    const inDogSetup = Boolean(this.isHomeLocked);
    const inOwnerSetup = Boolean(!inDogSetup && this.isOwnerSetupPending);

    const chatBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('drawer-chat-btn'));
    const kennelBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('drawer-kennel-btn'));
    const ownerBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('drawer-owner-btn'));

    if (chatBtn) {
      const blockChat = inDogSetup || inOwnerSetup;
      chatBtn.disabled = blockChat;
      chatBtn.style.pointerEvents = blockChat ? 'none' : '';
      chatBtn.style.opacity = blockChat ? '0.4' : '';
    }

    if (kennelBtn) {
      // Active glow stays bright during Dog Setup (but unclickable); clickable during Owner Setup to reset.
      kennelBtn.disabled = false;
      kennelBtn.style.pointerEvents = inDogSetup ? 'none' : '';
      kennelBtn.style.opacity = '';
    }

    if (ownerBtn) {
      if (inDogSetup) {
        ownerBtn.disabled = true;
        ownerBtn.style.pointerEvents = 'none';
        ownerBtn.style.opacity = '0.4';
      } else if (inOwnerSetup) {
        // Active glow stays bright during Owner Setup, but unclickable so it cannot be toggled/dismissed.
        ownerBtn.disabled = false;
        ownerBtn.style.pointerEvents = 'none';
        ownerBtn.style.opacity = '';
      } else {
        ownerBtn.disabled = false;
        ownerBtn.style.pointerEvents = '';
        ownerBtn.style.opacity = '';
      }
    }
  }

  /**
   * Kennel pane: sanctuary canvas host + feeding action bar host + dog slot.
   * @returns {void}
   */
  _populateKennelPane() {
    const pane = document.getElementById('drawer-kennel-pane');
    if (!pane) return;
    if (pane.querySelector('#home-field-canvas-host')) return; // already populated
    pane.innerHTML = `
      <div class="home-field-preview" id="home-field-canvas-host">
        <canvas id="home-field-canvas"></canvas>
        <div class="stage-controls" id="dog-stage-controls" style="display: none;">
          <button class="stage-ctrl-btn" id="dog-stage-zoom-out" aria-label="Zoom out">−</button>
          <button class="stage-ctrl-btn" id="dog-stage-zoom-in" aria-label="Zoom in">+</button>
          <button class="stage-ctrl-btn" id="dog-stage-rotate-left" aria-label="Rotate left">⟲</button>
          <button class="stage-ctrl-btn" id="dog-stage-rotate-right" aria-label="Rotate right">⟳</button>
        </div>
        <div id="home-action-bar-host">
          <div id="home-action-bar" class="home-action-bar"></div>
        </div>
      </div>
      <div id="dog-slot-container"></div>
    `;
  }

  /**
   * Owner pane: relocate the existing Walker customization DOM. We move the
   * existing `#cust-tab-walker` node (with all its ids intact) into the owner
   * pane so existing event bindings keep resolving.
   * @returns {void}
   */
  _populateOwnerPane() {
    const pane = document.getElementById('drawer-owner-pane');
    if (!pane) return;
    if (pane.querySelector('#cust-name')) return; // already populated

    pane.innerHTML = `
      <div class="home-stage-preview" id="home-stage-preview">
        <canvas id="home-stage-canvas" width="340" height="140"></canvas>
        <div class="stage-controls" id="stage-controls">
          <button class="stage-ctrl-btn" id="stage-zoom-out" aria-label="Zoom out" title="Zoom out">−</button>
          <button class="stage-ctrl-btn" id="stage-zoom-in" aria-label="Zoom in" title="Zoom in">+</button>
          <button class="stage-ctrl-btn" id="stage-rotate-left" aria-label="Rotate left" title="Rotate left">⟲</button>
          <button class="stage-ctrl-btn" id="stage-rotate-right" aria-label="Rotate right" title="Rotate right">⟳</button>
        </div>
      </div>

      <div class="customizer-tabs">
        <button class="customizer-tab-btn active" id="tab-btn-walker" data-tab="cust-tab-walker">👤 You</button>
        <button class="customizer-tab-btn" id="tab-btn-dog" data-tab="cust-tab-dog">🐕 Dogs</button>
      </div>

      <div class="customizer-tab-pane active" id="cust-tab-walker">
        <div class="dog-setup-carousel owner-setup-carousel">
          <button type="button" class="dog-carousel-arrow" id="btn-owner-prev" aria-label="Previous" disabled>&#8249;</button>
          <div class="dog-slot-card owner-slot-card" id="owner-setup-card">
            <div class="cust-subtabs" id="walker-subtabs">
              <button type="button" class="cust-subtab-btn active" data-owner-step="0">Owner</button>
              <button type="button" class="cust-subtab-btn" data-owner-step="1">Clothes &amp; Accessories</button>
            </div>
            <div class="cust-subtab-pane active" id="cust-subtab-skin">
              <div class="cust-form-group">
                <label class="cust-label" for="cust-name">Walker Name</label>
                <input type="text" id="cust-name" class="cust-input" value="${this.owner.name || 'Walker'}" maxlength="14" autocomplete="off" />
              </div>

              <div class="cust-form-group">
                <label class="cust-label">Skin Tone</label>
              <div class="cust-palette" id="skin-palette">
                <div class="color-swatch" data-palette="skinTone" data-color="#fed7aa" style="background: #fed7aa;"></div>
                <div class="color-swatch" data-palette="skinTone" data-color="#fcd34d" style="background: #fcd34d;"></div>
                <div class="color-swatch" data-palette="skinTone" data-color="#d97706" style="background: #d97706;"></div>
                <div class="color-swatch" data-palette="skinTone" data-color="#92400e" style="background: #92400e;"></div>
                <div class="color-swatch" data-palette="skinTone" data-color="#7c2d12" style="background: #7c2d12;"></div>
              </div>
            </div>

            <div class="cust-form-group">
              <label class="cust-label">Hair Style</label>
              <div class="cust-btn-group" id="hair-style-group">
                <button class="cust-style-btn active" data-style="SHORT">Short</button>
                <button class="cust-style-btn" data-style="WAVY">Wavy</button>
                <button class="cust-style-btn" data-style="PONYTAIL">Ponytail</button>
                <button class="cust-style-btn" data-style="BEANIE">Beanie</button>
              </div>
            </div>

            <div class="cust-form-group">
              <label class="cust-label">Hair Color</label>
              <div class="cust-palette" id="hair-palette">
                <div class="color-swatch" data-palette="hairColor" data-color="#451a03" style="background: #451a03;"></div>
                <div class="color-swatch" data-palette="hairColor" data-color="#eab308" style="background: #eab308;"></div>
                <div class="color-swatch" data-palette="hairColor" data-color="#171717" style="background: #171717;"></div>
                <div class="color-swatch" data-palette="hairColor" data-color="#9a3412" style="background: #9a3412;"></div>
                <div class="color-swatch" data-palette="hairColor" data-color="#94a3b8" style="background: #94a3b8;"></div>
              </div>
            </div>
          </div>

          <div class="cust-subtab-pane" id="cust-subtab-clothes">
            <div class="cust-form-group">
              <label class="cust-label">Jacket Color</label>
              <div class="cust-palette" id="jacket-palette">
                <div class="color-swatch" data-palette="jacketColor" data-color="#1e3a8a" style="background: #1e3a8a;"></div>
                <div class="color-swatch" data-palette="jacketColor" data-color="#14532d" style="background: #14532d;"></div>
                <div class="color-swatch" data-palette="jacketColor" data-color="#831843" style="background: #831843;"></div>
                <div class="color-swatch" data-palette="jacketColor" data-color="#b45309" style="background: #b45309;"></div>
                <div class="color-swatch" data-palette="jacketColor" data-color="#334155" style="background: #334155;"></div>
                <div class="color-swatch" data-palette="jacketColor" data-color="#d97706" style="background: #d97706;"></div>
              </div>
            </div>

            <div class="cust-form-group">
              <label class="cust-label">Pants Color</label>
              <div class="cust-palette" id="pants-palette">
                <div class="color-swatch" data-palette="pantsColor" data-color="#1e293b" style="background: #1e293b;"></div>
                <div class="color-swatch" data-palette="pantsColor" data-color="#78350f" style="background: #78350f;"></div>
                <div class="color-swatch" data-palette="pantsColor" data-color="#365314" style="background: #365314;"></div>
                <div class="color-swatch" data-palette="pantsColor" data-color="#334155" style="background: #334155;"></div>
              </div>
            </div>

            <div class="cust-form-group">
              <label class="cust-label">Accessory</label>
              <div class="cust-btn-group" id="accessory-options">
                <button class="accessory-btn active" data-accessory="NONE">None</button>
                <button class="accessory-btn" data-accessory="BACKPACK">Backpack</button>
                <button class="accessory-btn" data-accessory="SCARF">Scarf</button>
                <button class="accessory-btn" data-accessory="HOODIE">Hoodie</button>
              </div>
            </div>

          </div>
          </div>
          <button type="button" class="dog-carousel-arrow" id="btn-owner-next" aria-label="Next">&#8250;</button>
        </div>
        <button id="btn-save-cust" class="btn-primary-cust" style="display: none;">Play</button>
      </div>

      <div class="customizer-tab-pane" id="cust-tab-dog"></div>
    `;

    this._bindStageControls();
    this._bindWalkerSubtabs();
  }

  /**
   * Wire the owner stage preview zoom/rotate buttons, wheel, and drag.
   * @returns {void}
   */
  _bindStageControls() {
    if (this._stageControlsBound) return;
    this._stageControlsBound = true;

    const zoomIn = document.getElementById('stage-zoom-in');
    const zoomOut = document.getElementById('stage-zoom-out');
    const rotateLeft = document.getElementById('stage-rotate-left');
    const rotateRight = document.getElementById('stage-rotate-right');

    if (zoomIn) zoomIn.addEventListener('click', () => this.adjustStageZoom(0.15));
    if (zoomOut) zoomOut.addEventListener('click', () => this.adjustStageZoom(-0.15));
    if (rotateLeft) rotateLeft.addEventListener('click', () => this.adjustStageRotation(-Math.PI / 12));
    if (rotateRight) rotateRight.addEventListener('click', () => this.adjustStageRotation(Math.PI / 12));

    const preview = document.getElementById('home-stage-preview');
    if (preview) {
      preview.addEventListener('wheel', (e) => {
        e.preventDefault();
        this.adjustStageZoom(e.deltaY < 0 ? 0.1 : -0.1);
      }, { passive: false });

      preview.addEventListener('pointerdown', (e) => {
        // Ignore drags that start on the control buttons.
        if (/** @type {HTMLElement} */ (e.target).closest('.stage-controls')) return;
        this._stageDragActive = true;
        this._stageDragLastX = e.clientX;
        if (typeof preview.setPointerCapture === 'function') {
          try { preview.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        }
      });
      preview.addEventListener('pointermove', (e) => {
        if (!this._stageDragActive) return;
        const dx = e.clientX - this._stageDragLastX;
        this._stageDragLastX = e.clientX;
        this.adjustStageRotation(dx * 0.01);
      });
      const endDrag = () => { this._stageDragActive = false; };
      preview.addEventListener('pointerup', endDrag);
      preview.addEventListener('pointercancel', endDrag);
      preview.addEventListener('pointerleave', endDrag);
    }
  }

  /**
   * Activate an Owner setup step (0 = Skin & Hair, 1 = Clothes & Accessories).
   * Shared by the carousel arrows (initial setup) and the tabbed submenu
   * (in-game) so both controls always stay in sync.
   * @param {number} index
   * @returns {void}
   */
  _activateOwnerStep(index) {
    const steps = ['cust-subtab-skin', 'cust-subtab-clothes'];
    const stepIndex = Math.min(steps.length - 1, Math.max(0, index));
    this._ownerStepIndex = stepIndex;

    const targetId = steps[stepIndex];
    document.querySelectorAll('#cust-tab-walker .cust-subtab-pane').forEach((p) => p.classList.remove('active'));
    const target = document.getElementById(targetId);
    if (target) target.classList.add('active');

    // Sync the tabbed submenu buttons.
    document.querySelectorAll('#walker-subtabs .cust-subtab-btn').forEach((btn) => {
      const step = Number(btn.getAttribute('data-owner-step'));
      btn.classList.toggle('active', step === stepIndex);
    });

    // Sync the carousel arrows.
    const prevBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-owner-prev'));
    const nextBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-owner-next'));
    if (prevBtn) prevBtn.disabled = stepIndex === 0;
    if (nextBtn) nextBtn.disabled = stepIndex === steps.length - 1;

    // Show the Play/Save CTA only on Step 2 during initial Owner setup.
    const saveCustBtn = /** @type {HTMLElement | null} */ (document.getElementById('btn-save-cust'));
    if (saveCustBtn) {
      saveCustBtn.style.display = (this.isOwnerSetupPending && stepIndex === 1) ? '' : 'none';
    }
  }

  /**
   * Wire the 2-step Owner carousel arrows AND the in-game tabbed submenu
   * (Skin & Hair / Clothes & Accessories) through the shared step helper.
   * @returns {void}
   */
  _bindWalkerSubtabs() {
    const prevBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-owner-prev'));
    const nextBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-owner-next'));

    if (prevBtn) {
      prevBtn.addEventListener('click', () => this._activateOwnerStep((this._ownerStepIndex || 0) - 1));
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', () => this._activateOwnerStep((this._ownerStepIndex || 0) + 1));
    }

    document.querySelectorAll('#walker-subtabs .cust-subtab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const step = Number(btn.getAttribute('data-owner-step'));
        this._activateOwnerStep(Number.isFinite(step) ? step : 0);
      });
    });

    this._activateOwnerStep(0);
  }

  /**
   * Adjust the owner stage preview zoom (clamped 0.5..2.5).
   * @param {number} delta
   * @returns {void}
   */
  adjustStageZoom(delta) {
    const next = Math.min(4.5, Math.max(1.5, this.stageZoom + delta));
    this.stageZoom = next;
    this.renderHomeStage();
  }

  /**
   * Adjust the owner stage preview rotation (radians).
   * @param {number} delta
   * @returns {void}
   */
  adjustStageRotation(delta) {
    this.stageRotation += delta;
    this.renderHomeStage();
  }

  /**
   * Wire the Dog Setup stage preview zoom/rotate buttons, wheel, and drag.
   * Only active while the initial Dog Setup stage is showing.
   * @returns {void}
   */
  _bindDogStageControls() {
    if (this._dogStageControlsBound) return;
    this._dogStageControlsBound = true;

    const zoomIn = document.getElementById('dog-stage-zoom-in');
    const zoomOut = document.getElementById('dog-stage-zoom-out');
    const rotateLeft = document.getElementById('dog-stage-rotate-left');
    const rotateRight = document.getElementById('dog-stage-rotate-right');

    if (zoomIn) zoomIn.addEventListener('click', () => this.adjustDogStageZoom(0.2));
    if (zoomOut) zoomOut.addEventListener('click', () => this.adjustDogStageZoom(-0.2));
    if (rotateLeft) rotateLeft.addEventListener('click', () => this.adjustDogStageRotation(-Math.PI / 12));
    if (rotateRight) rotateRight.addEventListener('click', () => this.adjustDogStageRotation(Math.PI / 12));

    const host = document.getElementById('home-field-canvas-host');
    if (host) {
      host.addEventListener('wheel', (e) => {
        if (!this._dogSetupStageActive) return;
        e.preventDefault();
        this.adjustDogStageZoom(e.deltaY < 0 ? 0.15 : -0.15);
      }, { passive: false });

      host.addEventListener('pointerdown', (e) => {
        if (!this._dogSetupStageActive) return;
        if (/** @type {HTMLElement} */ (e.target).closest('.stage-controls')) return;
        this._dogStageDragActive = true;
        this._dogStageDragLastX = e.clientX;
        if (typeof host.setPointerCapture === 'function') {
          try { host.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        }
      });
      host.addEventListener('pointermove', (e) => {
        if (!this._dogStageDragActive || !this._dogSetupStageActive) return;
        const dx = e.clientX - this._dogStageDragLastX;
        this._dogStageDragLastX = e.clientX;
        this.adjustDogStageRotation(dx * 0.015);
      });
      const endDrag = () => { this._dogStageDragActive = false; };
      host.addEventListener('pointerup', endDrag);
      host.addEventListener('pointercancel', endDrag);
      host.addEventListener('pointerleave', endDrag);
    }
  }

  /**
   * Adjust the Dog Setup stage preview zoom (clamped 1.0..5.0).
   * @param {number} delta
   * @returns {void}
   */
  adjustDogStageZoom(delta) {
    const next = Math.min(5.0, Math.max(1.0, this.dogStageZoom + delta));
    this.dogStageZoom = next;
    this.renderDogSetupStage();
  }

  /**
   * Adjust the Dog Setup stage preview rotation (radians).
   * @param {number} delta
   * @returns {void}
   */
  adjustDogStageRotation(delta) {
    this.dogStageRotation += delta;
    this.renderDogSetupStage();
  }

  /**
   * Ensure `#home-field-canvas` has a non-zero backing size for the Dog Setup
   * stage preview.
   * @returns {void}
   */
  _ensureDogStageCanvasSized() {
    if (typeof document === 'undefined') return;
    const canvas = /** @type {HTMLCanvasElement | null} */ (document.getElementById('home-field-canvas'));
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.round(rect.width) || 360;
    const cssH = Math.round(rect.height) || 288;
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    this._dogStageCssW = cssW;
    this._dogStageCssH = cssH;
  }

  /**
   * Start the Dog Setup stage preview animation loop.
   * @returns {void}
   */
  startDogStageAnimation() {
    if (this.dogStageAnimId !== null) return;
    if (typeof requestAnimationFrame === 'undefined') return;
    const loop = () => {
      this.dogStageAnimId = requestAnimationFrame(loop);
      this.renderDogSetupStage();
    };
    this.dogStageAnimId = requestAnimationFrame(loop);
  }

  /**
   * Stop the Dog Setup stage preview animation loop.
   * @returns {void}
   */
  stopDogStageAnimation() {
    if (this.dogStageAnimId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.dogStageAnimId);
    }
    this.dogStageAnimId = null;
  }

  /**
   * Render the centered, zoomed, rotatable Dog Setup stage preview. Mirrors
   * the Owner stage preview but draws the live companion dog with the setup
   * form values, without roaming, leash, needs emotes, or a floating name pill.
   * @param {CanvasRenderingContext2D | null} [ctxOverride]
   * @returns {void}
   */
  renderDogSetupStage(ctxOverride = null) {
    /** @type {CanvasRenderingContext2D | null} */
    let ctx = ctxOverride;
    if (!ctx) {
      const canvasEl = /** @type {HTMLCanvasElement | null} */ (document.getElementById('home-field-canvas'));
      if (!canvasEl) return;
      ctx = canvasEl.getContext('2d');
    }
    if (!ctx) return;

    const canvas = ctx.canvas || document.getElementById('home-field-canvas') || { width: 360, height: 288 };
    const stageW = this._dogStageCssW || canvas.clientWidth || canvas.width || 360;
    const stageH = this._dogStageCssH || canvas.clientHeight || canvas.height || 288;
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, stageW, stageH);

    // Exact Kennel grass backdrop (falls back to flat grass when unavailable).
    const sanctuary = typeof window !== 'undefined' ? vdwWindow.HomeSanctuary : null;
    if (sanctuary && typeof sanctuary.drawGrassBackdrop === 'function') {
      try {
        sanctuary.drawGrassBackdrop(ctx, stageW, stageH);
      } catch (e) {
        console.warn('HomeSanctuary.drawGrassBackdrop failed:', e);
        ctx.fillStyle = '#3b6e28';
        ctx.fillRect(0, 0, stageW, stageH);
      }
    } else {
      ctx.fillStyle = '#3b6e28';
      ctx.fillRect(0, 0, stageW, stageH);
    }

    const preview = this._readEmptySlotPreview();

    if (this.dog && typeof this.dog.draw === 'function') {
      const centerX = stageW / 2;
      const centerY = stageH * 0.54;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const wag = Math.sin(now * 0.006) * 0.25;

      const saved = {
        x: this.dog.x,
        y: this.dog.y,
        angle: this.dog.angle,
        coat: this.dog.coat,
        collarColor: this.dog.collarColor,
        name: this.dog.name,
        state: this.dog.state,
        gaitMode: this.dog.gaitMode,
        tailAngle: this.dog.tailAngle,
        owner: this.dog.owner,
        emoteBubble: this.dog.emoteBubble,
        hearts: this.dog.hearts,
        isBarking: this.dog.isBarking,
        hasStick: this.dog.hasStick,
        isPullingLeash: this.dog.isPullingLeash
      };

      try {
        this.dog.x = centerX;
        this.dog.y = centerY;
        this.dog.angle = this.dogStageRotation;
        if (this.coatPresets && preview.coatKey && this.coatPresets[preview.coatKey]) {
          this.dog.coat = this.coatPresets[preview.coatKey];
        }
        if (preview.collarColor) this.dog.collarColor = preview.collarColor;
        this.dog.name = '';
        this.dog.state = 'IDLE';
        this.dog.gaitMode = 'STAND';
        this.dog.tailAngle = wag;
        this.dog.owner = null;
        this.dog.emoteBubble = null;
        this.dog.hearts = [];
        this.dog.isBarking = false;
        this.dog.hasStick = false;
        this.dog.isPullingLeash = false;

        ctx.save();
        ctx.translate(centerX, centerY);
        ctx.scale(this.dogStageZoom, this.dogStageZoom);
        ctx.translate(-centerX, -centerY);
        this.dog.draw(ctx);
        ctx.restore();
      } catch (e) {
        console.warn('Dog setup stage draw failed:', e);
      } finally {
        this.dog.x = saved.x;
        this.dog.y = saved.y;
        this.dog.angle = saved.angle;
        this.dog.coat = saved.coat;
        this.dog.collarColor = saved.collarColor;
        this.dog.name = saved.name;
        this.dog.state = saved.state;
        this.dog.gaitMode = saved.gaitMode;
        this.dog.tailAngle = saved.tailAngle;
        this.dog.owner = saved.owner;
        this.dog.emoteBubble = saved.emoteBubble;
        this.dog.hearts = saved.hearts;
        this.dog.isBarking = saved.isBarking;
        this.dog.hasStick = saved.hasStick;
        this.dog.isPullingLeash = saved.isPullingLeash;
      }
    }
  }

  /**
   * Settings pane: placeholder only (no new controls).
   * @returns {void}
   */
  _populateSettingsPane() {
    const pane = document.getElementById('drawer-settings-pane');
    if (!pane) return;
    if (pane.querySelector('p')) return;
    pane.innerHTML = '<p>Settings coming soon</p>';
  }

  /**
   * Chat pane: mount ProximityChat / ZeroChatWidget, preserving the
   * `#proximity-chat-messages` and `#proximity-chat-input` ids exactly once.
   * @returns {void}
   */
  _populateChatPane() {
    const pane = document.getElementById('drawer-chat-pane');
    if (!pane) return;
    if (pane.querySelector('#proximity-chat-input')) return; // already populated

    // If ProximityChat already rendered its DOM elsewhere, move it in.
    const existingMessages = document.getElementById('proximity-chat-messages');
    const existingInput = document.getElementById('proximity-chat-input');
    if (existingMessages && existingInput) {
      const wrapper = existingMessages.parentElement || existingMessages;
      pane.appendChild(wrapper);
    }
  }

  /**
   * Fade a pane out over 0.15s, then hide it. Cancels any pending timer for
   * the same pane first so rapid toggles never leave a stale timeout behind.
   * @param {HTMLElement | null} el
   * @param {'_leftPaneFadeTimer' | '_chatPaneFadeTimer'} timerKey
   * @returns {void}
   */
  _fadeOutAndHide(el, timerKey) {
    if (this[timerKey]) {
      clearTimeout(/** @type {ReturnType<typeof setTimeout>} */ (this[timerKey]));
      this[timerKey] = null;
    }
    if (!el || el.style.display === 'none') return;
    if (typeof setTimeout !== 'function') {
      el.style.display = 'none';
      el.classList.remove('pane-fading-out');
      return;
    }
    el.classList.add('pane-fading-out');
    const timer = setTimeout(() => {
      el.classList.remove('pane-fading-out');
      el.style.display = 'none';
      this[timerKey] = null;
    }, 150);
    // Never let a pending fade timer keep Node test processes alive.
    if (timer && typeof (/** @type {any} */ (timer)).unref === 'function') {
      /** @type {any} */ (timer).unref();
    }
    this[timerKey] = timer;
  }

  /**
   * Cancel a pending pane fade-out and clear the fading class so the pane can
   * be shown immediately.
   * @param {HTMLElement | null} el
   * @param {'_leftPaneFadeTimer' | '_chatPaneFadeTimer'} timerKey
   * @returns {void}
   */
  _cancelPaneFade(el, timerKey) {
    if (this[timerKey]) {
      clearTimeout(/** @type {ReturnType<typeof setTimeout>} */ (this[timerKey]));
      this[timerKey] = null;
    }
    if (el && el.classList) el.classList.remove('pane-fading-out');
  }

  /**
   * Show only the active pane based on drawer state.
   * @returns {void}
   */
  _syncDrawerPaneVisibility() {
    const drawer = document.getElementById('unified-drawer');
    if (!drawer) return;

    const leftPane = document.getElementById('drawer-left-pane');
    const chatPane = document.getElementById('drawer-chat-pane');
    const activeLeft = this.activeLeftPane;
    const activeMobile = this.activeMobileTab;

    const isMobile = this._isMobileLayout();

    // Left pane hosts kennel/owner/settings; show only the active one.
    // NOTE: `.drawer-pane { display: none; }` in style.css means we must set
    // an explicit `flex` (not `''`) to reveal an active pane.
    const leftPanes = drawer.querySelectorAll('#drawer-left-pane .drawer-pane');
    leftPanes.forEach((p) => {
      const name = p.getAttribute('data-pane');
      /** @type {HTMLElement} */ (p).style.display = name === activeLeft ? 'flex' : 'none';
    });

    // Chat pane visibility:
    //  - Desktop: visible when the drawer is open AND chat is independently open.
    //  - Mobile: visible only when the chat tab is active.
    let chatActive;
    if (isMobile) {
      chatActive = this.isDrawerOpen && (activeMobile === 'chat' || activeLeft === 'chat');
    } else {
      chatActive = this.isDrawerOpen && this.isChatOpen;
    }

    if (!this.isDrawerOpen) {
      // Closing the whole drawer: the drawer itself fades to opacity 0 over
      // 0.15s, so leave the currently displayed panes visible during the fade.
      // Instant dismissal (transition: none) hides them immediately.
      const instant = Boolean(drawer.style && drawer.style.transition === 'none');
      if (instant) {
        this._cancelPaneFade(leftPane, '_leftPaneFadeTimer');
        this._cancelPaneFade(chatPane, '_chatPaneFadeTimer');
        if (leftPane) leftPane.style.display = 'none';
        if (chatPane) chatPane.style.display = 'none';
      }
    } else {
      // Drawer open: reveal the active left pane, fade out the rest.
      if (leftPane) {
        if (activeLeft) {
          this._cancelPaneFade(leftPane, '_leftPaneFadeTimer');
          leftPane.style.display = 'flex';
        } else {
          this._fadeOutAndHide(leftPane, '_leftPaneFadeTimer');
        }
      }
      if (chatPane) {
        if (chatActive) {
          this._cancelPaneFade(chatPane, '_chatPaneFadeTimer');
          chatPane.style.display = 'flex';
        } else {
          this._fadeOutAndHide(chatPane, '_chatPaneFadeTimer');
        }
      }
    }

    // Synchronously mount the Kennel pane the moment it becomes visible so
    // `#home-field-canvas` never paints a blank frame.
    if (this.isDrawerOpen && activeLeft === 'kennel') {
      this.mountKennel();
    }

    // Toggle `.compact-drawer` for full-screen single-pane mode (never during
    // initial centered setup, which has its own `.home-locked`/`.setup-centered`
    // rules).
    drawer.classList.toggle('compact-drawer', Boolean(isMobile && !this.isHomeLocked && !this.isOwnerSetupPending));

    // Toggle `.chat-open` so CSS can adjust the left pane's margin when the
    // Chat pane is visible (`#unified-drawer.chat-open #drawer-left-pane`).
    // Only applies to the desktop dual-drawer layout.
    drawer.classList.toggle('chat-open', Boolean(!isMobile && this.isDrawerOpen && this.isChatOpen));

    // Highlight the active icon button.
    // Chat button: active when the chat pane is visible.
    const chatBtn = document.getElementById('drawer-chat-btn');
    if (chatBtn) {
      const chatBtnActive = isMobile
        ? Boolean(this.isDrawerOpen && activeMobile === 'chat')
        : Boolean(this.isDrawerOpen && this.isChatOpen);
      chatBtn.classList.toggle('active', chatBtnActive);
    }

    // Left-pane buttons: active when that pane is currently visible.
    const leftPaneButtons = [
      ['drawer-kennel-btn', 'kennel'],
      ['drawer-owner-btn', 'owner'],
      ['drawer-settings-btn', 'settings']
    ];
    for (const [id, pane] of leftPaneButtons) {
      const btn = document.getElementById(id);
      if (!btn) continue;
      const isActive = Boolean(this.isDrawerOpen && activeLeft === pane);
      btn.classList.toggle('active', isActive);
    }

    this._applySetupModeClasses();
  }

  /**
   * Mount HomeSanctuary + HomeFeeding into the Kennel pane. Only call while
   * the Kennel pane is visible so canvas measurement is never 0x0.
   * @returns {void}
   */
  mountKennel() {
    if (typeof window === 'undefined') return;

    this._populateKennelPane();
    this.renderDogSlot();

    const useDogSetupStage = Boolean(this.isHomeLocked || this.dogSlot === null);
    const host = document.getElementById('home-field-canvas-host');
    const dogControls = document.getElementById('dog-stage-controls');
    if (host) host.classList.toggle('setup-stage', useDogSetupStage);
    if (dogControls) /** @type {HTMLElement} */ (dogControls).style.display = useDogSetupStage ? 'flex' : 'none';

    if (useDogSetupStage) {
      // Initial Dog Setup: centered, zoomed, rotatable stage preview instead of
      // the roaming HomeSanctuary mini-field.
      if (this._kennelMounted) {
        HomeFeeding.unmount();
        HomeSanctuary.unmount();
        this._kennelMounted = false;
      }
      this._dogSetupStageActive = true;

      // Token guards against a deferred mount firing after an unmount.
      const token = (this._kennelMountToken || 0) + 1;
      this._kennelMountToken = token;

      this._bindDogStageControls();
      this._ensureDogStageCanvasSized();
      this.renderDogSetupStage();
      this._syncPreviewDog();

      const doStageMount = () => {
        if (!this._dogSetupStageActive) return;
        if (this._kennelMountToken !== token) return; // superseded by unmount
        this._ensureDogStageCanvasSized();
        this.renderDogSetupStage();
        this.startDogStageAnimation();
      };

      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(doStageMount);
      } else {
        doStageMount();
      }
      return;
    }

    // Regular gameplay Kennel (adopted dog): HomeSanctuary + HomeFeeding.
    this.stopDogStageAnimation();
    this._dogSetupStageActive = false;
    if (host) host.classList.remove('setup-stage');
    if (dogControls) /** @type {HTMLElement} */ (dogControls).style.display = 'none';

    if (this._kennelMounted) return;

    const canvas = /** @type {HTMLCanvasElement | null} */ (document.getElementById('home-field-canvas'));
    // Token guards against a deferred mount firing after an unmount.
    const token = (this._kennelMountToken || 0) + 1;
    this._kennelMountToken = token;

    // Defer mount until layout has flushed so the canvas has a real size.
    const doMount = () => {
      if (this._kennelMounted) return;
      if (this._kennelMountToken !== token) return; // superseded by unmount
      vdwWindow.__vdwActiveDogSlot = this.dogSlot;
      HomeSanctuary.mount(canvas, this.dogSlot);
      HomeFeeding.mount();
      this._kennelMounted = true;
    };

    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(doMount);
    } else {
      doMount();
    }
  }

  /**
   * Unmount HomeSanctuary + HomeFeeding and clear canvas-dependent state.
   * @returns {void}
   */
  unmountKennel() {
    // Invalidate any pending deferred mount.
    this._kennelMountToken = (this._kennelMountToken || 0) + 1;
    this.stopDogStageAnimation();
    this._dogSetupStageActive = false;
    const host = document.getElementById('home-field-canvas-host');
    if (host) host.classList.remove('setup-stage');
    const dogControls = document.getElementById('dog-stage-controls');
    if (dogControls) /** @type {HTMLElement} */ (dogControls).style.display = 'none';
    if (!this._kennelMounted) return;
    if (typeof window !== 'undefined') {
      HomeFeeding.unmount();
      HomeSanctuary.unmount();
    }
    this._kennelMounted = false;
  }

  /**
   * Public drawer state setter (called by the Brief 01 shell). Drives pane
   * visibility and Kennel mount/unmount lifecycle.
   * @param {{ isOpen?: boolean, activeLeftPane?: string, activeMobileTab?: string }} state
   * @returns {void}
   */
  setDrawerState(state = {}) {
    if (typeof state.isOpen === 'boolean') this.isDrawerOpen = state.isOpen;
    if (typeof (/** @type {any} */ (state).isChatOpen) === 'boolean') {
      this.isChatOpen = /** @type {any} */ (state).isChatOpen;
    }
    if ('activeLeftPane' in state) this.activeLeftPane = /** @type {any} */ (state.activeLeftPane);
    if (state.activeMobileTab) this.activeMobileTab = /** @type {any} */ (state.activeMobileTab);

    // Locked: pin to Kennel pane and force the drawer open.
    if (this.isHomeLocked) {
      this.isDrawerOpen = true;
      this.activeLeftPane = 'kennel';
      this.activeMobileTab = 'kennel';
    }

    const drawer = document.getElementById('unified-drawer');
    if (drawer) {
      if (this.isDrawerOpen) {
        drawer.classList.add('open');
      } else {
        drawer.classList.remove('open');
      }
    }

    this._syncDrawerPaneVisibility();

    const active = this.activeLeftPane || this.activeMobileTab;
    const kennelVisible = this.isDrawerOpen && active === 'kennel';
    if (kennelVisible) {
      this.mountKennel();
    } else {
      this.unmountKennel();
    }

    // Owner pane: drive the walker stage preview animation. Defer to the next
    // frame so the pane has a real laid-out size (never a 0x0 canvas).
    const ownerVisible = this.isDrawerOpen && active === 'owner';
    if (ownerVisible) {
      this._ensureStageCanvasSized();
      this.renderHomeStage();
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          this._ensureStageCanvasSized();
          this.renderHomeStage();
          this.startStageAnimation();
        });
      } else {
        this.startStageAnimation();
      }
    } else {
      this.stopStageAnimation();
    }

    // Notify listeners when the Chat pane becomes visible.
    if (this.isChatViewed()) {
      this._notifyChatViewed();
    }
  }

  /**
   * Toggle the `home-locked` class on the drawer and `setup-mode` on the
   * Kennel pane, and hide/show the action bar based on lock state.
   * @returns {void}
   */
  _applySetupModeClasses() {
    if (typeof document === 'undefined') return;
    const drawer = document.getElementById('unified-drawer');
    if (drawer) drawer.classList.toggle('home-locked', Boolean(this.isHomeLocked));

    // Mirror the lock onto <body> so global CSS can react (e.g. hide the
    // world HUD / prevent scrolling while the kennel is locked).
    if (document.body) document.body.classList.toggle('home-locked', Boolean(this.isHomeLocked));

    const kennelPane = document.getElementById('drawer-kennel-pane');
    if (kennelPane) kennelPane.classList.toggle('setup-mode', Boolean(this.isHomeLocked));

    this._applySetupCenteredClasses();

    const actionBar = document.getElementById('home-action-bar');
    if (actionBar) {
      /** @type {HTMLElement} */ (actionBar).style.display = this.isHomeLocked ? 'none' : '';
    }

    // Owner setup CTA label: 'Play' during the chained initial setup,
    // 'Save' once in-game. Visibility is gated on Step 2 during initial setup.
    const saveCustBtn = /** @type {HTMLElement | null} */ (document.getElementById('btn-save-cust'));
    if (saveCustBtn) {
      saveCustBtn.textContent = this.isOwnerSetupPending ? 'Play' : 'Save';
      const step = this._ownerStepIndex || 0;
      saveCustBtn.style.display = (this.isOwnerSetupPending && step === 1) ? '' : 'none';
    }
  }

  /**
   * Toggle the `.setup-centered` class on the drawer and body while the
   * initial Dog Setup lock or the chained Owner setup is active. This mirrors
   * the `.home-locked` centering visuals without blocking pane navigation.
   * @returns {void}
   */
  _applySetupCenteredClasses() {
    if (typeof document === 'undefined') return;
    const active = Boolean(this.isHomeLocked || this.isOwnerSetupPending);
    const drawer = document.getElementById('unified-drawer');
    if (drawer) drawer.classList.toggle('setup-centered', active);
    if (document.body) document.body.classList.toggle('setup-centered', active);
    this._syncEdgeTabButtonsForSetup();
  }

  /**
   * Effective right edge of the top-left HUD bar (including online-badge
   * headroom) used to compute drawer thresholds.
   * @returns {number}
   */
  _getEffectiveHudRight() {
    if (typeof document !== 'undefined') {
      const hudPanel = document.querySelector('#hud-overlay .hud-panel');
      if (hudPanel && typeof hudPanel.getBoundingClientRect === 'function') {
        const rect = hudPanel.getBoundingClientRect();
        if (rect && rect.width > 0 && rect.right > 0) {
          this._maxHudPanelRight = Math.max(this._maxHudPanelRight || 0, rect.right);
        }
      }
    }
    const baseRight = this._maxHudPanelRight > 0 ? this._maxHudPanelRight : HUD_DEFAULT_RIGHT_PX;
    return baseRight + HUD_ONLINE_HEADROOM_PX;
  }

  /**
   * Whether the viewport matches the full-screen media query.
   * @returns {boolean}
   */
  _isFullScreenMedia() {
    return Boolean(
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(max-width: 768px), (pointer: coarse)').matches
    );
  }

  /**
   * Whether the viewport is in mobile/full-screen layout.
   * @returns {boolean}
   */
  _isMobileLayout() {
    if (this._isFullScreenMedia()) return true;
    if (typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth > 0) {
      return window.innerWidth < this._getEffectiveHudRight() + HUD_CLEARANCE_GAP_PX + LARGEST_SINGLE_DRAWER_WIDTH;
    }
    return false;
  }

  /**
   * Whether the viewport can only host a single docked drawer (no dual-open).
   * @returns {boolean}
   */
  _isSingleDrawerLayout() {
    if (this._isMobileLayout()) return true;
    if (typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth > 0) {
      return window.innerWidth < this._getEffectiveHudRight() + HUD_CLEARANCE_GAP_PX + DUAL_DRAWER_MAX_WIDTH;
    }
    return false;
  }

  /**
   * Bind live resize listeners for dynamic drawer scaling.
   * @returns {void}
   */
  _bindViewportScaling() {
    if (this._viewportScalingBound) return;
    this._viewportScalingBound = true;
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const handler = () => this._handleViewportChange();
      window.addEventListener('resize', handler);
      if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
        window.visualViewport.addEventListener('resize', handler);
      }
    }
  }

  /**
   * Reconcile drawer state when the viewport crosses a scaling threshold.
   * @returns {void}
   */
  _handleViewportChange() {
    const isFullScreen = this._isMobileLayout();
    const isSingleOnly = this._isSingleDrawerLayout();

    if (isSingleOnly && this.isDrawerOpen && this.activeLeftPane && this.isChatOpen && this.activeLeftPane !== 'chat') {
      // Reconcile dual-open down to a single drawer preserving the last layout.
      if (this._lastLayout === 'chat') {
        this.activeLeftPane = /** @type {any} */ (null);
        this.isChatOpen = true;
        this.activeMobileTab = 'chat';
        this.unmountKennel();
        this.stopStageAnimation();
      } else {
        this.isChatOpen = false;
        this.activeMobileTab = /** @type {any} */ (this.activeLeftPane);
      }
    } else if (isFullScreen && this.isDrawerOpen) {
      this.activeMobileTab = /** @type {any} */ (
        this.activeLeftPane || (this.isChatOpen ? 'chat' : this.activeMobileTab || 'kennel')
      );
      if (this.activeMobileTab === 'chat') {
        this.activeLeftPane = /** @type {any} */ (null);
        this.isChatOpen = true;
      } else {
        this.isChatOpen = false;
      }
    }

    this._syncDrawerPaneVisibility();

    if (this.isDrawerOpen && this.activeLeftPane === 'owner') {
      this._ensureStageCanvasSized();
      this.renderHomeStage();
    }

    if (this.isChatViewed()) {
      this._notifyChatViewed();
    }
  }

  /**
   * Open the drawer to a specific left pane (or collapse if already there).
   * Chat can remain independently open alongside the left pane.
   * @param {'kennel' | 'owner' | 'settings'} pane
   * @returns {void}
   */
  openToPane(pane) {
    // Settings is temporarily disabled.
    if (pane === 'settings') return;
    if (this.isHomeLocked) {
      // Locked: only the Kennel pane is reachable, and the drawer stays open.
      this.isDrawerOpen = true;
      this.activeLeftPane = 'kennel';
      this.activeMobileTab = 'kennel';
      const lockedDrawer = document.getElementById('unified-drawer');
      if (lockedDrawer) lockedDrawer.classList.add('open');
      this._syncDrawerPaneVisibility();
      this.mountKennel();
      return;
    }
    if (this.isOwnerSetupPending) {
      if (pane === 'kennel') {
        // Clicking Kennel during Owner initial setup removes the initialized dog
        // and returns to Dog initial setup so the player can start again.
        this.isOwnerSetupPending = false;
        this.stopStageAnimation();
        this.removeDog();
        return;
      }
      // Block toggling Owner off once it is already active, while still allowing
      // the initial transition from Dog Setup ('kennel') -> 'owner'.
      if (pane !== 'owner' || (this.isDrawerOpen && this.activeLeftPane === 'owner')) {
        return;
      }
    }
    const isFullScreen = this._isMobileLayout();
    const isSingleOnly = this._isSingleDrawerLayout();
    if (isFullScreen) {
      if (this.isDrawerOpen && this.activeMobileTab === pane && !this.isHomeLocked && !this.isOwnerSetupPending) {
        this.collapse();
        return;
      }
      this.isDrawerOpen = true;
      this.activeMobileTab = /** @type {any} */ (pane);
      this.activeLeftPane = /** @type {any} */ (pane);
      this.isChatOpen = false;
    } else if (isSingleOnly) {
      if (this.isDrawerOpen && this.activeLeftPane === pane && !this.isChatOpen && !this.isHomeLocked && !this.isOwnerSetupPending) {
        this.collapse();
        return;
      }
      this.isDrawerOpen = true;
      this.activeLeftPane = /** @type {any} */ (pane);
      this.activeMobileTab = /** @type {any} */ (pane);
      this.isChatOpen = false;
    } else {
      if (this.isDrawerOpen && this.activeLeftPane === pane) {
        // Same pane: collapse it. Close the drawer only if chat is also closed.
        this.activeLeftPane = /** @type {any} */ (null);
        if (!this.isChatOpen) {
          this.isDrawerOpen = false;
        }
      } else {
        this.isDrawerOpen = true;
        this.activeLeftPane = /** @type {any} */ (pane);
      }
    }
    this._lastLayout = /** @type {any} */ (this.activeLeftPane || this.activeMobileTab || 'kennel');
    const drawer = document.getElementById('unified-drawer');
    if (drawer) {
      drawer.classList.toggle('open', this.isDrawerOpen);
    }
    this._syncDrawerPaneVisibility();
    if (this.isDrawerOpen && this.activeLeftPane === 'kennel') {
      this.mountKennel();
    } else {
      this.unmountKennel();
    }

    // Owner pane: drive the walker stage preview animation. Defer to the next
    // frame so the pane has a real laid-out size (never a 0x0 canvas).
    if (this.isDrawerOpen && this.activeLeftPane === 'owner') {
      this._ensureStageCanvasSized();
      this.renderHomeStage();
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          this._ensureStageCanvasSized();
          this.renderHomeStage();
          this.startStageAnimation();
        });
      } else {
        this.startStageAnimation();
      }
    } else {
      this.stopStageAnimation();
    }
  }

  /**
   * Ensure `#home-stage-canvas` has a non-zero backing size so the walker
   * preview renders instead of a black box on desktop.
   * @returns {void}
   */
  _ensureStageCanvasSized() {
    if (typeof document === 'undefined') return;
    const canvas = /** @type {HTMLCanvasElement | null} */ (document.getElementById('home-stage-canvas'));
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.round(rect.width) || 340;
    const cssH = Math.round(rect.height) || 140;
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    this._stageCssW = cssW;
    this._stageCssH = cssH;
  }

  /**
   * Toggle the Chat pane. On desktop, chat can be independently collapsed
   * while a left pane (kennel/owner/settings) remains open.
   * @returns {void}
   */
  openToChat() {
    if (this.isHomeLocked) {
      // Locked: chat is unreachable; stay pinned to the Kennel pane.
      this.isDrawerOpen = true;
      this.activeLeftPane = 'kennel';
      this.activeMobileTab = 'kennel';
      const lockedDrawer = document.getElementById('unified-drawer');
      if (lockedDrawer) lockedDrawer.classList.add('open');
      this._syncDrawerPaneVisibility();
      this.mountKennel();
      return;
    }

    if (this.isOwnerSetupPending) {
      return;
    }

    const isFullScreen = this._isMobileLayout();
    const isSingleOnly = this._isSingleDrawerLayout();
    if (isFullScreen) {
      if (this.isDrawerOpen && this.activeMobileTab === 'chat') {
        this.collapse();
        return;
      }
      this.isDrawerOpen = true;
      this.activeMobileTab = 'chat';
      this.activeLeftPane = /** @type {any} */ (null);
      this.isChatOpen = true;
    } else if (isSingleOnly) {
      if (this.isDrawerOpen && this.isChatOpen && !this.activeLeftPane) {
        this.collapse();
        return;
      }
      this.isDrawerOpen = true;
      this.isChatOpen = true;
      this.activeLeftPane = /** @type {any} */ (null);
      this.activeMobileTab = 'chat';
    } else {
      if (!this.isDrawerOpen) {
        // Drawer closed: open with chat only.
        this.isDrawerOpen = true;
        this.isChatOpen = true;
        this.activeLeftPane = /** @type {any} */ (null);
      } else if (this.isChatOpen && this.activeLeftPane !== null) {
        // Chat open alongside a left pane: collapse chat, keep left pane.
        this.isChatOpen = false;
      } else if (this.isChatOpen && this.activeLeftPane === null) {
        // Chat-only: collapse the whole drawer.
        this.isDrawerOpen = false;
        this.isChatOpen = false;
      } else {
        // Chat closed: open it alongside the current left pane.
        this.isChatOpen = true;
      }
    }

    this._lastLayout = 'chat';
    const drawer = document.getElementById('unified-drawer');
    if (drawer) {
      if (this.isDrawerOpen) {
        drawer.classList.add('open');
      } else {
        drawer.classList.remove('open');
      }
    }
    this._syncDrawerPaneVisibility();

    if (this.isDrawerOpen && this.activeLeftPane === 'kennel') {
      this.mountKennel();
    } else {
      this.unmountKennel();
    }

    // Owner pane: drive the walker stage preview animation. Defer to the next
    // frame so the pane has a real laid-out size (never a 0x0 canvas).
    if (this.isDrawerOpen && this.activeLeftPane === 'owner') {
      this._ensureStageCanvasSized();
      this.renderHomeStage();
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          this._ensureStageCanvasSized();
          this.renderHomeStage();
          this.startStageAnimation();
        });
      } else {
        this.startStageAnimation();
      }
    } else {
      this.stopStageAnimation();
    }

    if (this.isChatViewed()) {
      this._notifyChatViewed();
      const input = /** @type {HTMLInputElement | null} */ (document.getElementById('proximity-chat-input'));
      if (input) input.focus();
    }
  }

  /**
   * Collapse the drawer. No-op while Home is locked.
   * @returns {void}
   */
  collapse() {
    if (this.isHomeLocked || this.isOwnerSetupPending) return;
    if (typeof document !== 'undefined') {
      const activeEl = /** @type {HTMLElement | null} */ (document.activeElement);
      if (
        activeEl &&
        typeof activeEl.blur === 'function' &&
        typeof activeEl.closest === 'function' &&
        (activeEl.closest('#drawer-edge-tab') || activeEl.closest('#unified-drawer'))
      ) {
        activeEl.blur();
      }
    }
    this.isDrawerOpen = false;
    this.isChatOpen = false;
    this.activeLeftPane = /** @type {any} */ (null);
    const drawer = document.getElementById('unified-drawer');
    if (drawer) drawer.classList.remove('open');
    this._syncDrawerPaneVisibility();
    this.unmountKennel();
    this.stopStageAnimation();
  }

  // Transition the Home modal between 'sanctuary' and 'settings'.
  /**
   * @param {HomeView} view
   * @param {{ force?: boolean }} [_opts]
   * @returns {void}
   */
  setHomeView(view, _opts = {}) {
    const target = view === 'settings' ? 'settings' : 'sanctuary';
    const prev = this.currentHomeView;

    // Empty-kennel lock: never allow sanctuary while no dog is adopted.
    if (target === 'sanctuary' && this.dogSlot === null) {
      this.currentHomeView = 'settings';
      this._applyHomeViewDom();
      return;
    }

    this.currentHomeView = target;

    if (prev === 'sanctuary' && target !== 'sanctuary') {
      this.unmountKennel();
    }

    this._applyHomeViewDom();

    if (target === 'sanctuary') {
      // Sanctuary maps to the Kennel pane in the unified drawer.
      this.activeLeftPane = 'kennel';
      this.activeMobileTab = 'kennel';
      this._syncDrawerPaneVisibility();
      if (this.isDrawerOpen) {
        this.mountKennel();
      }
      this.stopStageAnimation();
    } else {
      this.renderHomeStage();
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          this._ensureStageCanvasSized();
          this.renderHomeStage();
          this.startStageAnimation();
        });
      } else {
        this.startStageAnimation();
      }
    }
  }

  /**
   * @returns {void}
   */
  _applyHomeViewDom() {
    // The unified drawer replaces the legacy modal; view state is reflected
    // through the active pane. Nothing to toggle here beyond pane visibility.
    this._syncDrawerPaneVisibility();
  }

  // Read-only lock accessor (used by main.js to gate movement).
  /**
   * @returns {boolean}
   */
  get isLocked() {
    return Boolean(this.isHomeLocked);
  }

  // Home view accessor (maps to currentHomeView).
  /**
   * @returns {HomeView}
   */
  get homeView() {
    return this.currentHomeView;
  }

  /**
   * @param {HomeView} v
   */
  set homeView(v) {
    this.currentHomeView = v;
  }

  /**
   * Apply a peer's dog-presence metadata to a remote player entry.
   * Mirrors DownsGame.applyRemoteDogPresence so the same semantics are
   * available on the HUD (and testable in isolation).
   */
  /**
   * @param {RemotePlayerEntry | null | undefined} entry
   * @param {RemoteDogPresenceMeta | null | undefined} meta
   * @returns {void}
   */
  applyRemoteDogPresence(entry, meta) {
    if (!entry || !entry.dog) return;
    const hasDogFlag = meta ? meta.hasDog : undefined;
    const dogName = meta ? meta.dogName : undefined;
    const noDog = hasDogFlag === false || dogName === '';
    if (noDog) {
      entry.dog.name = '';
      entry.hasDog = false;
      return;
    }
    if (typeof dogName === 'string' && dogName.length > 0) {
      entry.dog.name = dogName;
      entry.hasDog = true;
    } else if (hasDogFlag === true) {
      entry.hasDog = true;
    }
  }

  /**
   * @param {string} coatKey
   * @returns {string}
   */
  getBreedLabel(coatKey) {
    const labels = {
      CHOCOLATE_TAN: 'Chocolate & Tan Cocker Spaniel',
      GOLDEN: 'Golden Retriever',
      BLACK_LAB: 'Black Labrador',
      JACK_RUSSELL: 'Jack Russell Terrier',
      RED_SETTER: 'Irish Red Setter'
    };
    return /** @type {Record<string, string>} */ (labels)[coatKey] || 'Chocolate & Tan Cocker Spaniel';
  }

  /**
   * @returns {void}
   */
  renderDogSlot() {
    const container = document.getElementById('dog-slot-container');
    if (!container) return;

    if (this.dogSlot) {
      // Occupied: read-only card. Build with DOM APIs so a malicious dog name
      // or collar color can never inject HTML.
      const p = normalizePersonality(this.dogSlot.personality);
      container.innerHTML = '';

      const card = document.createElement('div');
      card.className = 'dog-slot-card';
      card.id = 'dog-slot-occupied';

      const header = document.createElement('div');
      header.className = 'dog-slot-header';

      const nameEl = document.createElement('span');
      nameEl.className = 'dog-slot-name';
      nameEl.textContent = this.dogSlot.name;
      header.appendChild(nameEl);

      const collarEl = document.createElement('span');
      collarEl.className = 'dog-slot-collar';
      collarEl.title = 'Collar color';
      // Only accept a safe CSS color token; otherwise fall back to teal.
      const safeCollar = /^#[0-9a-fA-F]{3,8}$/.test(String(this.dogSlot.collarColor || ''))
        ? this.dogSlot.collarColor
        : '#0d9488';
      collarEl.style.background = safeCollar;
      header.appendChild(collarEl);

      card.appendChild(header);

      const breedEl = document.createElement('div');
      breedEl.className = 'dog-slot-breed';
      breedEl.textContent = this.getBreedLabel(this.dogSlot.coatKey);
      card.appendChild(breedEl);

      // Collapsible details: stats + Remove Dog button.
      const details = document.createElement('div');
      details.className = 'dog-slot-details';
      details.id = 'dog-slot-details';
      details.style.display = this._dogStatsExpanded ? 'block' : 'none';

      const traitsEl = document.createElement('div');
      traitsEl.className = 'dog-slot-traits';
      /** @type {Array<[string, string | number]>} */
      const traitRows = [
        ['Playfulness', p.playfulness],
        ['Shyness', p.shyness],
        ['Barkyness', p.barkyness],
        ['Obedience', p.obedience]
      ];
      for (const [label, value] of traitRows) {
        const row = document.createElement('div');
        row.className = 'dog-slot-trait';
        const labelSpan = document.createElement('span');
        labelSpan.textContent = label;
        const valueStrong = document.createElement('strong');
        valueStrong.textContent = String(value);
        row.appendChild(labelSpan);
        row.appendChild(valueStrong);
        traitsEl.appendChild(row);
      }
      details.appendChild(traitsEl);

      const removeBtn = document.createElement('button');
      removeBtn.id = 'btn-remove-dog';
      removeBtn.className = 'btn-remove-dog';
      removeBtn.textContent = 'Remove Dog';
      removeBtn.addEventListener('click', (e) => {
        // Prevent the card-level toggle from firing.
        e.stopPropagation();
        this.removeDog();
      });
      details.appendChild(removeBtn);

      card.appendChild(details);

      // Whole-card click-to-toggle: clicking anywhere on the card toggles the
      // stats rows + Remove Dog button. Default state is hidden.
      card.style.cursor = 'pointer';
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.setAttribute('aria-expanded', this._dogStatsExpanded ? 'true' : 'false');
      const toggleDetails = () => {
        this._dogStatsExpanded = !this._dogStatsExpanded;
        details.style.display = this._dogStatsExpanded ? 'block' : 'none';
        card.setAttribute('aria-expanded', this._dogStatsExpanded ? 'true' : 'false');
      };
      card.addEventListener('click', toggleDetails);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleDetails();
        }
      });

      container.appendChild(card);
    } else {
      // Empty: creation form pre-filled with Ziggy defaults.
      // Layout: Dog Name above 2 tabbed subsections (Breed & Colors / Personality).
      container.innerHTML = `
        <div class="dog-setup-carousel">
          <button type="button" class="dog-carousel-arrow" id="btn-dog-prev" aria-label="Previous">&#8249;</button>
          <div class="dog-slot-card" id="dog-slot-empty">
          <div class="customizer-tab-pane active" id="dog-tab-appearance">
            <div class="cust-form-group">
              <label class="cust-label" for="cust-dog-name">Dog Name</label>
              <input type="text" id="cust-dog-name" class="cust-input" value="Ziggy" maxlength="14" autocomplete="off" />
            </div>

            <div class="cust-form-group">
              <label class="cust-label" for="cust-dog-coat">Dog Breed / Coat</label>
              <select id="cust-dog-coat" class="cust-select">
                <option value="CHOCOLATE_TAN" selected>Chocolate & Tan Cocker Spaniel</option>
                <option value="GOLDEN">Golden Retriever</option>
                <option value="BLACK_LAB">Black Labrador</option>
                <option value="JACK_RUSSELL">Jack Russell Terrier</option>
                <option value="RED_SETTER">Irish Red Setter</option>
              </select>
            </div>

            <div class="cust-form-group">
              <label class="cust-label">Collar Color</label>
              <div class="cust-palette" id="collar-palette">
                <div class="color-swatch active" data-palette="collarColor" data-color="#0d9488" style="background: #0d9488; border: 2px solid #fff;"></div>
                <div class="color-swatch" data-palette="collarColor" data-color="#dc2626" style="background: #dc2626;"></div>
                <div class="color-swatch" data-palette="collarColor" data-color="#2563eb" style="background: #2563eb;"></div>
                <div class="color-swatch" data-palette="collarColor" data-color="#eab308" style="background: #eab308;"></div>
                <div class="color-swatch" data-palette="collarColor" data-color="#7c3aed" style="background: #7c3aed;"></div>
              </div>
            </div>
          </div>

          <div class="customizer-tab-pane" id="dog-tab-personality">
            <div class="personality-grid">
              <div class="cust-trait-row">
                <div class="cust-trait-header">
                  <label class="cust-trait-label" for="cust-personality-playfulness">Playfulness</label>
                  <span class="cust-trait-badge" id="val-personality-playfulness">3</span>
                </div>
                <input type="range" min="1" max="5" step="1" value="3" class="cust-range" id="cust-personality-playfulness" />
              </div>

              <div class="cust-trait-row">
                <div class="cust-trait-header">
                  <label class="cust-trait-label" for="cust-personality-shyness">Shyness</label>
                  <span class="cust-trait-badge" id="val-personality-shyness">2</span>
                </div>
                <input type="range" min="1" max="5" step="1" value="2" class="cust-range" id="cust-personality-shyness" />
              </div>

              <div class="cust-trait-row">
                <div class="cust-trait-header">
                  <label class="cust-trait-label" for="cust-personality-barkyness">Barkyness</label>
                  <span class="cust-trait-badge" id="val-personality-barkyness">2</span>
                </div>
                <input type="range" min="1" max="5" step="1" value="2" class="cust-range" id="cust-personality-barkyness" />
              </div>

              <div class="cust-trait-row">
                <div class="cust-trait-header">
                  <label class="cust-trait-label" for="cust-personality-obedience">Obedience</label>
                  <span class="cust-trait-badge" id="val-personality-obedience">4</span>
                </div>
                <input type="range" min="1" max="5" step="1" value="4" class="cust-range" id="cust-personality-obedience" />
              </div>
            </div>
          </div>
          </div>
          <button type="button" class="dog-carousel-arrow" id="btn-dog-next" aria-label="Next">&#8250;</button>
        </div>
        <button id="btn-adopt-dog" class="btn-primary-cust" style="display: none;">Add Dog</button>
      `;

      // Wire the carousel: step through Appearance (name/breed/collar) -> Personality.
      const dogSteps = ['dog-tab-appearance', 'dog-tab-personality'];
      let dogStepIndex = 0;
      const prevBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-dog-prev'));
      const nextBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-dog-next'));
      const addBtnEl = /** @type {HTMLElement | null} */ (document.getElementById('btn-adopt-dog'));
      const activateDogStep = (/** @type {number} */ index) => {
        dogStepIndex = Math.min(dogSteps.length - 1, Math.max(0, index));
        const targetId = dogSteps[dogStepIndex];
        container.querySelectorAll('.customizer-tab-pane').forEach((p) => p.classList.remove('active'));
        const target = document.getElementById(targetId);
        if (target) target.classList.add('active');
        if (prevBtn) prevBtn.disabled = dogStepIndex === 0;
        if (nextBtn) nextBtn.disabled = dogStepIndex === dogSteps.length - 1;
        // Show the Add Dog CTA only on Step 2 (Personality).
        if (addBtnEl) addBtnEl.style.display = dogStepIndex === 1 ? '' : 'none';
      };
      if (prevBtn) {
        prevBtn.addEventListener('click', () => activateDogStep(dogStepIndex - 1));
      }
      if (nextBtn) {
        nextBtn.addEventListener('click', () => activateDogStep(dogStepIndex + 1));
      }
      activateDogStep(0);

      // Wire collar swatches
      const swatches = container.querySelectorAll('.color-swatch');
      swatches.forEach(swatch => {
        swatch.addEventListener('click', () => {
          swatches.forEach(s => {
            s.classList.remove('active');
            /** @type {HTMLElement} */ (s).style.border = '2px solid transparent';
          });
          swatch.classList.add('active');
          /** @type {HTMLElement} */ (swatch).style.border = '2px solid #fff';
          this._syncPreviewDog();
          this.renderHomeStage();
        });
      });

      // Wire personality sliders
      CANONICAL_TRAITS.forEach(trait => {
        const slider = /** @type {HTMLInputElement | null} */ (document.getElementById(`cust-personality-${trait}`));
        const badge = document.getElementById(`val-personality-${trait}`);
        if (slider) {
          slider.addEventListener('input', (e) => {
            const target = /** @type {HTMLInputElement} */ (e.target);
            if (!target) return;
            if (badge) badge.textContent = target.value;
            this.renderHomeStage();
          });
        }
      });

      // Wire breed select + name input to refresh preview (live sync).
      const coatSelect = document.getElementById('cust-dog-coat');
      if (coatSelect) coatSelect.addEventListener('change', () => {
        this._syncPreviewDog();
        this.renderHomeStage();
      });
      const nameInput = document.getElementById('cust-dog-name');
      if (nameInput) nameInput.addEventListener('input', () => {
        this._syncPreviewDog();
        this.renderHomeStage();
      });

      // Wire add button
      const addBtn = document.getElementById('btn-adopt-dog');
      if (addBtn) {
        addBtn.addEventListener('click', () => this.adoptDogFromForm());
      }
    }
  }

  // Remove the current dog: clear the slot, lock Home, persist & broadcast.
  /**
   * @returns {void}
   */
  removeDog() {
    this.dogSlot = null;

    // Reset the live dog entity so no stale name tag renders in the world
    // while the kennel slot is empty.
    if (this.dog) {
      this.dog.name = '';
    }

    this.renderDogSlot();
    this.renderHomeStage();
    this.persistProfile();

    // Re-engage the Home lock and pin the drawer to the Kennel pane.
    this.setHomeLocked(true);
    this._forceDogTab();
    this.activeLeftPane = 'kennel';
    this.activeMobileTab = 'kennel';
    this._syncDrawerPaneVisibility();

    if (this.net && typeof this.net.setLocalMeta === 'function') {
      this.net.setLocalMeta({
        name: this.owner.name,
        jacketColor: this.owner.jacketColor,
        coatName: '',
        dogName: '',
        hasDog: false,
        collarColor: '#0d9488',
        personality: { ...DEFAULT_PERSONALITY }
      });
      if (typeof this.net.broadcast === 'function' && this.net.peerId) {
        this.net.broadcast(Protocol.createHello(
          this.net.peerId,
          this.owner.name,
          this.owner.jacketColor,
          '',
          { dogName: '', hasDog: false, collarColor: '#0d9488' }
        ));
      }
    }

    // Broadcast an explicit profile_update so peers can clear the ghost dog.
    if (this.net && typeof this.net.broadcast === 'function') {
      this.net.broadcast({ type: 'profile_update', dogName: '', hasDog: false });
    }
  }

  /**
   * @returns {void}
   */
  adoptDogFromForm() {
    const nameInput = document.getElementById('cust-dog-name');
    const coatSelect = document.getElementById('cust-dog-coat');
    const activeCollar = document.querySelector('#collar-palette .color-swatch.active');

    const name = (nameInput && /** @type {HTMLInputElement} */ (nameInput).value.trim()) || 'Ziggy';
    const coatKey = (coatSelect && /** @type {HTMLSelectElement} */ (coatSelect).value) || 'CHOCOLATE_TAN';
    const collarColor = (activeCollar && activeCollar.getAttribute('data-color')) || '#0d9488';
    const personality = normalizePersonality({
      playfulness: /** @type {HTMLInputElement | null} */ (document.getElementById('cust-personality-playfulness'))?.value,
      shyness: /** @type {HTMLInputElement | null} */ (document.getElementById('cust-personality-shyness'))?.value,
      barkyness: /** @type {HTMLInputElement | null} */ (document.getElementById('cust-personality-barkyness'))?.value,
      obedience: /** @type {HTMLInputElement | null} */ (document.getElementById('cust-personality-obedience'))?.value
    });

    this.dogSlot = { name, coatKey, collarColor, personality };
    // Adopting a dog always releases the Home lock so the player is never
    // trapped in the modal after creating a dog.
    const wasSetupLocked = Boolean(this.isHomeLocked);
    this.setHomeLocked(false);

    if (this.dog) {
      this.dog.name = name;
      if (this.coatPresets && this.coatPresets[coatKey]) {
        this.dog.coat = this.coatPresets[coatKey];
      }
      this.dog.collarColor = collarColor;
      if (typeof this.dog.setPersonality === 'function') {
        this.dog.setPersonality(personality);
      } else {
        this.dog.personality = personality;
      }
    }

    this.renderDogSlot();
    this.renderHomeStage();
    this.updateCloseButtonState();
    this.persistProfile();
    this.broadcastProfile();

    // Unlock: reset to the walker tab and transition to the sanctuary view.
    this.switchTab('walker');
    this.setHomeView('sanctuary');

    // If the player just completed the initial locked Dog Setup, chain into
    // the centered Owner setup so they can finish customizing before walking.
    if (wasSetupLocked) {
      this.isOwnerSetupPending = true;
      this._applySetupCenteredClasses();
      this.openToPane('owner');
    }
  }

  // Switch the active settings tab ('walker' | 'dog') and sync the DOM.
  /**
   * @param {HomeTab} tab
   * @returns {void}
   */
  switchTab(tab) {
    const target = tab === 'dog' ? 'dog' : 'walker';
    this.activeTab = target;
    const tabBtns = document.querySelectorAll('.customizer-tab-btn');
    tabBtns.forEach(b => b.classList.remove('active'));
    const btn = document.getElementById(target === 'dog' ? 'tab-btn-dog' : 'tab-btn-walker');
    if (btn) btn.classList.add('active');
    document.querySelectorAll('.customizer-tab-pane').forEach(pane => {
      pane.classList.remove('active');
    });
    const pane = document.getElementById(target === 'dog' ? 'cust-tab-dog' : 'cust-tab-walker');
    if (pane) pane.classList.add('active');
    this.renderHomeStage();
  }

  /**
   * @returns {void}
   */
  updateCloseButtonState() {
    // The drawer caret has been removed; nothing to disable here.
    this._applyHomeViewDom();
  }

  // Push the current Dog Setup form values into the HomeSanctuary preview dog
  // so `#home-field-canvas` renders the configured dog live (coat, collar,
  // name) without requiring an adopted dog.
  /**
   * @returns {void}
   */
  _syncPreviewDog() {
    if (typeof window === 'undefined') return;
    const preview = this._readEmptySlotPreview();

    // Sync the live in-game companion dog so it updates in real time as the
    // player configures Dog Name, Breed/Coat, and Collar Color.
    if (this.dog) {
      this.dog.name = preview.name || 'Ziggy';
      if (this.coatPresets && preview.coatKey && this.coatPresets[preview.coatKey]) {
        this.dog.coat = this.coatPresets[preview.coatKey];
      }
      if (preview.collarColor) {
        this.dog.collarColor = preview.collarColor;
      }
    }

    // Initial Dog Setup: re-render the centered stage preview directly.
    if (this._dogSetupStageActive || this.isHomeLocked || this.dogSlot === null) {
      this.renderDogSetupStage();
    }

    // Regular gameplay Kennel: forward to the mounted HomeSanctuary preview.
    if (this._kennelMounted && !this._dogSetupStageActive) {
      const sanctuary = vdwWindow.HomeSanctuary;
      if (sanctuary && typeof sanctuary.setPreviewDog === 'function') {
        try {
          sanctuary.setPreviewDog({
            name: preview.name,
            breedKey: preview.coatKey,
            collarColor: preview.collarColor
          });
        } catch (e) {
          console.warn('HomeSanctuary.setPreviewDog failed:', e);
        }
      }
    }
  }

  // Build a preview dog descriptor from the empty-slot creation form.
  /**
   * @returns {DogSlot}
   */
  _readEmptySlotPreview() {
    const nameInput = document.getElementById('cust-dog-name');
    const coatSelect = document.getElementById('cust-dog-coat');
    const activeCollar = document.querySelector('#collar-palette .color-swatch.active');
    const readTrait = (/** @type {string} */ trait) => {
      const el = /** @type {HTMLInputElement | null} */ (document.getElementById(`cust-personality-${trait}`));
      return el ? el.value : undefined;
    };
    return {
      name: (nameInput && /** @type {HTMLInputElement} */ (nameInput).value.trim()) || 'Ziggy',
      coatKey: (coatSelect && /** @type {HTMLSelectElement} */ (coatSelect).value) || 'CHOCOLATE_TAN',
      collarColor: (activeCollar && activeCollar.getAttribute('data-color')) || '#0d9488',
      personality: normalizePersonality({
        playfulness: readTrait('playfulness'),
        shyness: readTrait('shyness'),
        barkyness: readTrait('barkyness'),
        obedience: readTrait('obedience')
      })
    };
  }

  /**
   * @returns {void}
   */
  startStageAnimation() {
    if (this.stageAnimId !== null) return;
    if (typeof requestAnimationFrame === 'undefined') return;
    const loop = () => {
      this.stageAnimId = requestAnimationFrame(loop);
      this.renderHomeStage();
    };
    this.stageAnimId = requestAnimationFrame(loop);
  }

  /**
   * @returns {void}
   */
  stopStageAnimation() {
    if (this.stageAnimId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.stageAnimId);
    }
    this.stageAnimId = null;
  }

  /**
   * @param {CanvasRenderingContext2D | DogSlot | null} [ctxOrPreview]
   * @param {DogSlot | null} [previewDogData]
   * @returns {void}
   */
  renderHomeStage(ctxOrPreview = null, previewDogData = null) {
    /** @type {CanvasRenderingContext2D | null} */
    let ctx = null;
    /** @type {DogSlot | null} */
    let previewData = previewDogData;
    if (ctxOrPreview && typeof (/** @type {any} */ (ctxOrPreview)).clearRect === 'function') {
      ctx = /** @type {CanvasRenderingContext2D} */ (ctxOrPreview);
    } else {
      previewData = /** @type {DogSlot | null} */ (ctxOrPreview);
      const canvasEl = document.getElementById('home-stage-canvas');
      if (!canvasEl) return;
      ctx = /** @type {HTMLCanvasElement} */ (canvasEl).getContext('2d');
    }
    if (!ctx) return;

    const canvas = ctx.canvas || document.getElementById('home-stage-canvas') || { width: 300, height: 200 };
    const stageW = this._stageCssW || canvas.clientWidth || canvas.width || 340;
    const stageH = this._stageCssH || canvas.clientHeight || canvas.height || 272;
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, stageW, stageH);

    // Kennel grass backdrop (matches the Home sanctuary field). Fall back to
    // a flat grass fill when HomeSanctuary is unavailable (e.g. unit tests).
    const sanctuary = typeof window !== 'undefined' ? vdwWindow.HomeSanctuary : null;
    if (sanctuary && typeof sanctuary.drawGrassBackdrop === 'function') {
      try {
        sanctuary.drawGrassBackdrop(ctx, stageW, stageH);
      } catch (e) {
        console.warn('HomeSanctuary.drawGrassBackdrop failed:', e);
        ctx.fillStyle = '#3b6e28';
        ctx.fillRect(0, 0, stageW, stageH);
      }
    } else {
      ctx.fillStyle = '#3b6e28';
      ctx.fillRect(0, 0, stageW, stageH);
    }

    // Determine which tab is active so we render only one subject.
    // Prefer the explicit `activeTab` field when set (test hook / external
    // callers), otherwise fall back to the DOM tab button state.
    const dogTabBtn = document.getElementById('tab-btn-dog');
    const walkerTabBtn = document.getElementById('tab-btn-walker');
    const isDogTab = Boolean(dogTabBtn && dogTabBtn.classList.contains('active'));
    const isWalkerTab = Boolean(walkerTabBtn && walkerTabBtn.classList.contains('active'));
    let showDog;
    if (this.activeTab === 'dog') {
      showDog = true;
    } else if (this.activeTab === 'walker') {
      showDog = false;
    } else {
      // Default to walker when neither is explicitly active.
      showDog = isDogTab && !isWalkerTab;
    }

    const centerX = stageW / 2;
    const centerY = stageH * 0.62;

    if (!showDog) {
      // Walker-only preview, centered in the stage. Render a detached preview
      // pose so both arms rest naturally by their sides and no leash, halo,
      // or nametag appears. Rotation turns the 2.5D owner around their
      // standing axis (front -> side -> back -> side -> front) instead of
      // spinning the 2D canvas sideways.
      if (this.owner && typeof this.owner.draw === 'function') {
        const saved = {
          x: this.owner.x,
          y: this.owner.y,
          angle: this.owner.angle,
          isLeashed: this.owner.isLeashed,
          isMoving: this.owner.isMoving,
          isPetting: this.owner.isPetting,
          isBending: this.owner.isBending,
          chatText: this.owner.chatText,
          isPreview: this.owner.isPreview,
          dog: this.owner.dog
        };
        this.owner.x = centerX;
        this.owner.y = centerY;
        this.owner.angle = Math.PI / 2 + this.stageRotation;
        this.owner.isLeashed = false;
        this.owner.dog = null;
        this.owner.isMoving = false;
        this.owner.isPetting = false;
        this.owner.isBending = false;
        this.owner.chatText = '';
        this.owner.isPreview = true;
        ctx.save();
        ctx.translate(centerX, centerY);
        ctx.scale(this.stageZoom, this.stageZoom);
        ctx.translate(-centerX, -centerY);
        try {
          this.owner.draw(ctx);
        } catch (e) {
          console.warn('Home stage owner draw failed:', e);
        }
        ctx.restore();
        this.owner.x = saved.x;
        this.owner.y = saved.y;
        this.owner.angle = saved.angle;
        this.owner.isLeashed = saved.isLeashed;
        this.owner.isMoving = saved.isMoving;
        this.owner.isPetting = saved.isPetting;
        this.owner.isBending = saved.isBending;
        this.owner.chatText = saved.chatText;
        this.owner.isPreview = saved.isPreview;
        this.owner.dog = saved.dog;
      }
      return;
    }

    // Dog-only preview, centered in the spotlight. When the slot is empty,
    // build a live preview from the form.
    const effectiveDogData = previewData || this.dogSlot || this._readEmptySlotPreview();
    const hasDog = Boolean(effectiveDogData);
    if (hasDog && this.dog && typeof this.dog.draw === 'function') {
      const saved = {
        x: this.dog.x,
        y: this.dog.y,
        angle: this.dog.angle,
        coat: this.dog.coat,
        collarColor: this.dog.collarColor,
        name: this.dog.name
      };

      const data = effectiveDogData;
      if (data) {
        if (data.coatKey && this.coatPresets && this.coatPresets[data.coatKey]) {
          this.dog.coat = this.coatPresets[data.coatKey];
        }
        if (data.collarColor) this.dog.collarColor = data.collarColor;
        if (data.name) this.dog.name = data.name;
      }

      this.dog.x = centerX;
      this.dog.y = centerY;
      this.dog.angle = Math.PI / 2;
      try {
        this.dog.draw(ctx);
      } catch (e) {
        console.warn('Home stage dog draw failed:', e);
      }

      this.dog.x = saved.x;
      this.dog.y = saved.y;
      this.dog.angle = saved.angle;
      this.dog.coat = saved.coat;
      this.dog.collarColor = saved.collarColor;
      this.dog.name = saved.name;
    }
  }

  /**
   * @returns {void}
   */
  persistProfile() {
    if (typeof localStorage === 'undefined') return;
    try {
      const profileToSave = {
        name: this.owner.name,
        skinTone: this.owner.skinTone,
        hairStyle: this.owner.hairStyle,
        hairColor: this.owner.hairColor,
        jacketColor: this.owner.jacketColor,
        pantsColor: this.owner.pantsColor,
        accessory: this.owner.accessory || 'NONE',
        coatKey: this.dogSlot ? this.dogSlot.coatKey : 'CHOCOLATE_TAN',
        collarColor: this.dogSlot ? this.dogSlot.collarColor : '#0d9488',
        dogName: this.dogSlot ? this.dogSlot.name : 'Ziggy',
        dogSlot: this.dogSlot,
        personality: this.dogSlot
          ? normalizePersonality(this.dogSlot.personality)
          : (this.dog && this.dog.personality
            ? normalizePersonality(this.dog.personality)
            : { ...DEFAULT_PERSONALITY })
      };
      localStorage.setItem('vdw_walker_profile', JSON.stringify(profileToSave));
    } catch (e) {
      console.warn('Could not save walker profile to localStorage:', e);
    }
  }

  /**
   * @returns {void}
   */
  broadcastProfile() {
    if (!this.net || typeof this.net.setLocalMeta !== 'function') return;
    const personality = this.dogSlot
      ? normalizePersonality(this.dogSlot.personality)
      : (this.dog && this.dog.personality
        ? normalizePersonality(this.dog.personality)
        : { ...DEFAULT_PERSONALITY });
    const extraMeta = {
      hairStyle: this.owner.hairStyle,
      hairColor: this.owner.hairColor,
      pantsColor: this.owner.pantsColor,
      accessory: this.owner.accessory || 'NONE',
      skinTone: this.owner.skinTone,
      collarColor: this.dogSlot ? this.dogSlot.collarColor : '#0d9488',
      dogName: this.dogSlot ? this.dogSlot.name : '',
      hasDog: Boolean(this.dogSlot),
      personality
    };
    this.net.setLocalMeta({
      name: this.owner.name,
      jacketColor: this.owner.jacketColor,
      coatName: this.dog && this.dog.coat ? this.dog.coat.name : 'Chocolate & Tan Cocker Spaniel',
      ...extraMeta
    });
    if (typeof this.net.broadcast === 'function' && this.net.peerId) {
      this.net.broadcast(Protocol.createHello(
        this.net.peerId,
        this.owner.name,
        this.owner.jacketColor,
        this.dog && this.dog.coat ? this.dog.coat.name : 'Chocolate & Tan Cocker Spaniel',
        extraMeta
      ));
    }
  }

  /**
   * @returns {void}
   */
  loadSavedProfile() {
    if (typeof localStorage === 'undefined') return;
    try {
      const savedStr = localStorage.getItem('vdw_walker_profile');
      if (!savedStr) {
        // First-time launch: no dog yet, lock the Home modal open
        if (this.dog) {
          if (!this.dog.personality) {
            this.dog.personality = { ...DEFAULT_PERSONALITY };
          }
          this.dog.name = '';
        }
        this.dogSlot = null;
        this.setHomeLocked(true);
        if (this.net && typeof this.net.setLocalMeta === 'function') {
          this.net.setLocalMeta({ dogName: '', hasDog: false });
        }
        this.updateModalActiveSelections();
        this._forceDogTab();
        this.openModal();
        this.renderHomeStage();
        return;
      }
      let saved;
      try {
        saved = JSON.parse(savedStr);
      } catch {
        saved = null;
      }
      if (!saved || typeof saved !== 'object') {
        if (this.dog && !this.dog.personality) {
          this.dog.personality = { ...DEFAULT_PERSONALITY };
        }
        if (this.dog) {
          this.dog.name = '';
        }
        this.dogSlot = null;
        this.setHomeLocked(true);
        if (this.net && typeof this.net.setLocalMeta === 'function') {
          this.net.setLocalMeta({ dogName: '', hasDog: false });
        }
        this.updateModalActiveSelections();
        this._forceDogTab();
        this.openModal();
        this.renderHomeStage();
        return;
      }

      // 1. Walker attributes (with fallback defaults)
      if (saved.name) {
        this.owner.name = saved.name;
        const nameInput = /** @type {HTMLInputElement | null} */ (document.getElementById('cust-name'));
        if (nameInput) nameInput.value = saved.name;
      }
      if (saved.skinTone) {
        this.owner.skinTone = saved.skinTone;
      }
      if (saved.hairStyle) {
        this.owner.hairStyle = saved.hairStyle;
      }
      if (saved.hairColor) {
        this.owner.hairColor = saved.hairColor;
      }
      if (saved.jacketColor) {
        this.owner.jacketColor = saved.jacketColor;
      }
      if (saved.pantsColor) {
        this.owner.pantsColor = saved.pantsColor;
      }
      this.owner.accessory = saved.accessory || 'NONE';

      // 2. Dog companion attributes (with fallback defaults)
      const personalityDefaults = { ...DEFAULT_PERSONALITY };
      // Normalize legacy/partial/malformed personality data to the canonical
      // 4-trait shape (drops legacy keys, clamps out-of-range values).
      const loadedPersonality = normalizePersonality(saved.personality);

      // Honor an explicitly saved empty slot: never auto-create a dog.
      if (saved.dogSlot === null) {
        this.dogSlot = null;
        if (this.dog) {
          this.dog.name = '';
        }
        if (this.net && typeof this.net.setLocalMeta === 'function') {
          this.net.setLocalMeta({ dogName: '', hasDog: false });
        }
        this.setHomeLocked(true);
        this.updateModalActiveSelections();
        this._forceDogTab();
        this.openModal();
        this.renderHomeStage();
        return;
      }

      // Resolve the coat preset by name (supports legacy labels) with a
      // coatKey fallback.
      const savedCoatKey = saved.coatKey || 'CHOCOLATE_TAN';
      const savedCollar = saved.collarColor || '#0d9488';
      const savedDogName = saved.dogName || 'Ziggy';

      const resolvedPreset = resolveCoatPresetByName(saved.coatName || savedCoatKey);
      if (resolvedPreset) {
        this.dog.coat = resolvedPreset;
      } else if (this.coatPresets && this.coatPresets[savedCoatKey]) {
        this.dog.coat = this.coatPresets[savedCoatKey];
      }
      this.dog.collarColor = savedCollar;
      this.dog.name = savedDogName;

      if (typeof this.dog.setPersonality === 'function') {
        this.dog.setPersonality(loadedPersonality);
      } else {
        this.dog.personality = loadedPersonality;
      }

      // Populate single-slot kennel. Derive the coatKey from the resolved
      // preset name so legacy labels map to the correct key.
      let resolvedCoatKey = savedCoatKey;
      if (resolvedPreset && this.coatPresets) {
        for (const key of Object.keys(this.coatPresets)) {
          if (this.coatPresets[key] === resolvedPreset) {
            resolvedCoatKey = key;
            break;
          }
        }
      }
      this.dogSlot = {
        name: savedDogName,
        coatKey: resolvedCoatKey,
        collarColor: savedCollar,
        personality: loadedPersonality
      };
      this.setHomeLocked(false);
      this.renderDogSlot();

      this.updateModalActiveSelections();

      // A dog exists: default to the sanctuary view.
      this.currentHomeView = 'sanctuary';
      this._applyHomeViewDom();

      if (this.net && typeof this.net.setLocalMeta === 'function') {
        const personality = this.dog && this.dog.personality ? this.dog.personality : personalityDefaults;
        this.net.setLocalMeta({
          name: this.owner.name,
          jacketColor: this.owner.jacketColor,
          coatName: this.dog.coat ? this.dog.coat.name : 'Chocolate & Tan (Ziggy)',
          hairStyle: this.owner.hairStyle,
          hairColor: this.owner.hairColor,
          pantsColor: this.owner.pantsColor,
          accessory: this.owner.accessory || 'NONE',
          skinTone: this.owner.skinTone,
          collarColor: this.dog.collarColor,
          personality
        });
        // Explicitly advertise the occupied dog slot to peers.
        this.net.setLocalMeta({ dogName: this.dog.name || 'Ziggy', hasDog: true });
      }
    } catch (e) {
      console.warn('Could not load saved walker profile from localStorage:', e);
      if (this.dog && !this.dog.personality) {
        this.dog.personality = { ...DEFAULT_PERSONALITY };
      }
      this.updateModalActiveSelections();
    }
  }

  /**
   * @returns {void}
   */
  updateModalActiveSelections() {
    // Update swatch active classes
    const swatches = document.querySelectorAll('.color-swatch');
    /** @type {Record<string, boolean>} */
    const paletteMatched = {};
    swatches.forEach(swatch => {
      const palette = swatch.getAttribute('data-palette');
      const color = swatch.getAttribute('data-color');
      let matches = false;

      if (palette === 'skinTone' && this.owner.skinTone === color) matches = true;
      else if (palette === 'hairColor' && this.owner.hairColor === color) matches = true;
      else if (palette === 'jacketColor' && this.owner.jacketColor === color) matches = true;
      else if (palette === 'pantsColor' && this.owner.pantsColor === color) matches = true;
      else if (palette === 'collarColor' && this.dog.collarColor === color) matches = true;

      if (matches) {
        swatch.classList.add('active');
        /** @type {HTMLElement} */ (swatch).style.border = '2px solid #fff';
        if (palette) paletteMatched[palette] = true;
      } else {
        swatch.classList.remove('active');
        /** @type {HTMLElement} */ (swatch).style.border = '2px solid transparent';
      }
    });

    // Fallback: if a palette has no swatch matching the current value, select
    // its first swatch so a palette never initializes with nothing selected.
    /** @type {Record<string, boolean>} */
    const paletteFallbackDone = {};
    swatches.forEach(swatch => {
      const palette = swatch.getAttribute('data-palette');
      if (!palette) return;
      if (paletteMatched[palette]) return;
      if (paletteFallbackDone[palette]) return;
      paletteFallbackDone[palette] = true;
      swatch.classList.add('active');
      /** @type {HTMLElement} */ (swatch).style.border = '2px solid #fff';
    });

    // Update hair style buttons
    const styleBtns = document.querySelectorAll('.cust-style-btn');
    styleBtns.forEach(btn => {
      if (btn.getAttribute('data-style') === (this.owner.hairStyle || 'SHORT')) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });

    // Update accessory buttons
    const accessoryBtns = document.querySelectorAll('.accessory-btn');
    accessoryBtns.forEach(btn => {
      if (btn.getAttribute('data-accessory') === (this.owner.accessory || 'NONE')) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });

    // Update dog coat select (only present in empty-slot form)
    const coatSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('cust-dog-coat'));
    if (coatSelect && this.dogSlot && this.dogSlot.coatKey) {
      coatSelect.value = this.dogSlot.coatKey;
    }

    // Update personality sliders and badges (only present in empty-slot form)
    const personality = normalizePersonality(
      (this.dogSlot && this.dogSlot.personality)
        ? this.dogSlot.personality
        : ((this.dog && this.dog.personality) ? this.dog.personality : DEFAULT_PERSONALITY)
    );

    CANONICAL_TRAITS.forEach(trait => {
      const slider = /** @type {HTMLInputElement | null} */ (document.getElementById(`cust-personality-${trait}`));
      const badge = document.getElementById(`val-personality-${trait}`);
      const val = /** @type {Record<string, number>} */ (personality)[trait];
      if (slider) slider.value = String(val);
      if (badge) badge.textContent = String(val);
    });
  }

  /**
   * Toggle the pulsing chat glow and update the unread badge.
   * Accepts either a boolean or an object `{ clusterActive, unreadCount }`.
   * @param {boolean | { clusterActive?: boolean, unreadCount?: number }} active
   * @param {number} [unreadCount]
   * @returns {void}
   */
  setChatGlow(active, unreadCount = 0) {
    let glow = false;
    let unread = unreadCount;
    if (active && typeof active === 'object') {
      glow = Boolean(active.clusterActive);
      unread = typeof active.unreadCount === 'number' ? active.unreadCount : 0;
    } else {
      glow = Boolean(active);
    }
    this._chatGlowActive = glow;
    this._chatUnreadCount = Math.max(0, Number(unread) || 0);

    if (typeof document === 'undefined') return;

    const shouldGlow = this._chatGlowActive || this._chatUnreadCount > 0;

    // Toggle glow class on the edge tab and chat button.
    const glowTargets = document.querySelectorAll('#drawer-edge-tab, #drawer-chat-btn, [data-chat-glow], #btn-chat, .chat-icon, .edge-tab-chat');
    glowTargets.forEach((el) => {
      if (shouldGlow) {
        el.classList.add('has-glow');
        el.classList.add('has-chat-glow');
      } else {
        el.classList.remove('has-glow');
        el.classList.remove('has-chat-glow');
      }
    });

    // Update the unread count badge on the Chat icon.
    const badge = document.getElementById('drawer-chat-badge') || document.getElementById('chat-unread-badge');
    if (badge) {
      if (this._chatUnreadCount > 0) {
        badge.textContent = String(this._chatUnreadCount);
        /** @type {HTMLElement} */ (badge).style.display = '';
      } else {
        badge.textContent = '';
        /** @type {HTMLElement} */ (badge).style.display = 'none';
      }
    }
  }

  /**
   * Whether the Chat pane is currently visible/open.
   * @returns {boolean}
   */
  isChatViewed() {
    if (this._isMobileLayout()) {
      return Boolean(this.isDrawerOpen && this.activeMobileTab === 'chat');
    }
    // Desktop: chat pane is visible only when independently open.
    return Boolean(this.isDrawerOpen && this.isChatOpen);
  }

  /**
   * Register a callback invoked when the Chat pane becomes visible/viewed.
   * @param {() => void} cb
   * @returns {void}
   */
  onChatViewed(cb) {
    if (typeof cb === 'function') {
      this._chatViewedCallbacks.push(cb);
    }
  }

  /**
   * Fire all registered chat-viewed callbacks.
   * @returns {void}
   */
  _notifyChatViewed() {
    for (const cb of this._chatViewedCallbacks) {
      try {
        cb();
      } catch (e) {
        console.warn('Chat viewed callback failed:', e);
      }
    }
  }

  /**
   * @param {string} text
   * @returns {void}
   */
  showToast(text) {
    const toast = document.getElementById('hud-toast');
    if (!toast) return;
    toast.textContent = text;
    toast.style.display = 'block';

    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      toast.style.display = 'none';
    }, 2800);
  }

  /**
   * @returns {void}
   */
  openModal() {
    this.updateModalActiveSelections();
    this.renderDogSlot();
    this.updateCloseButtonState();

    // When Home is locked, the drawer must stay open and force the Kennel pane.
    if (this.isHomeLocked || this.dogSlot === null) {
      this.setHomeLocked(true);
      this.currentHomeView = 'settings';
      this._forceDogTab();
      this.setHomeView('settings', { force: true });
      return;
    }

    // Toggle the drawer open/closed.
    if (this.isDrawerOpen) {
      this.collapse();
      return;
    }

    this.isDrawerOpen = true;
    this.isChatOpen = false;
    const drawer = document.getElementById('unified-drawer');
    if (drawer) drawer.classList.add('open');
    this.activeLeftPane = 'kennel';
    this.activeMobileTab = 'kennel';
    this._syncDrawerPaneVisibility();
    this.setHomeView('sanctuary');

    // Re-sync the sanctuary canvas after browser layout computes the
    // visible aspect-ratio box, so it matches the exact laid-out size.
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        if (this.currentHomeView === 'sanctuary' && this.isDrawerOpen) {
          const c = document.getElementById('home-field-canvas');
          HomeSanctuary.mount(/** @type {HTMLCanvasElement | null} */ (c), this.dogSlot);
        }
      });
    }
  }

  /**
   * @returns {void}
   */
  _forceDogTab() {
    this.activeTab = 'dog';
    const tabBtns = document.querySelectorAll('.customizer-tab-btn');
    tabBtns.forEach(b => b.classList.remove('active'));
    const dogBtn = document.getElementById('tab-btn-dog');
    if (dogBtn) dogBtn.classList.add('active');
    document.querySelectorAll('.customizer-tab-pane').forEach(pane => {
      pane.classList.remove('active');
    });
    const dogPane = document.getElementById('cust-tab-dog');
    if (dogPane) dogPane.classList.add('active');
  }

  /**
   * @returns {void}
   */
  closeModal() {
    if (this.isHomeLocked || this.dogSlot === null) {
      this.showToast('Please add a dog to your slot before heading out!');
      return;
    }
    this.stopStageAnimation();
    this.collapse();
  }

  /**
   * @returns {void}
   */
  bindEvents() {
    // 1. Drawer controls
    const btnSaveCust = document.getElementById('btn-save-cust');

    // Legacy customize button (removed from the overlay in the unified drawer
    // refactor). Kept as a defensive lookup so any externally-injected
    // #btn-customize still opens the Owner pane.
    const btnCustomize = document.getElementById('btn-customize');
    if (btnCustomize) {
      btnCustomize.addEventListener('click', () => this.openToPane('owner'));
    }

    // Escape key: block closing while Home is locked.
    if (typeof document !== 'undefined') {
      document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if (!this.isDrawerOpen) return;
        if (this.isHomeLocked) {
          e.preventDefault();
          this.showToast('Please add a dog to your slot before heading out!');
          return;
        }
        if (this.isOwnerSetupPending) {
          e.preventDefault();
          return;
        }
        this.collapse();
      });
    }

    // Tab navigation switching
    const tabBtns = document.querySelectorAll('.customizer-tab-btn');
    tabBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        tabBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const dataTab = btn.getAttribute('data-tab');
        this.activeTab = (dataTab === 'cust-tab-dog' || btn.id === 'tab-btn-dog')
          ? 'dog'
          : 'walker';
        const targetTabId = btn.getAttribute('data-tab');
        if (!targetTabId) return;
        document.querySelectorAll('.customizer-tab-pane').forEach(pane => {
          pane.classList.remove('active');
        });
        const targetPane = document.getElementById(targetTabId);
        if (targetPane) targetPane.classList.add('active');
        this.renderHomeStage();
      });
    });

    // Hair Style selector buttons
    const hairStyleBtns = document.querySelectorAll('.cust-style-btn');
    hairStyleBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        hairStyleBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.owner.hairStyle = btn.getAttribute('data-style');
        this.renderHomeStage();
        if (!this.isOwnerSetupPending) {
          this.persistProfile();
          this.broadcastProfile();
        }
      });
    });

    // Accessory selector buttons
    const accessoryBtns = document.querySelectorAll('.accessory-btn');
    accessoryBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        accessoryBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.owner.accessory = btn.getAttribute('data-accessory');
        this.renderHomeStage();
        if (!this.isOwnerSetupPending) {
          this.persistProfile();
          this.broadcastProfile();
        }
      });
    });

    // Palette swatches selection
    const swatches = document.querySelectorAll('.color-swatch');
    swatches.forEach(swatch => {
      swatch.addEventListener('click', () => {
        const palette = swatch.getAttribute('data-palette');
        const color = swatch.getAttribute('data-color');

        // Deactivate sibling swatches in the same palette
        const parent = swatch.parentElement;
        if (!parent) return;
        const siblings = parent.querySelectorAll('.color-swatch');
        siblings.forEach(s => {
          s.classList.remove('active');
          /** @type {HTMLElement} */ (s).style.border = '2px solid transparent';
        });

        swatch.classList.add('active');
        /** @type {HTMLElement} */ (swatch).style.border = '2px solid #fff';

        // Apply immediately to local avatar for live preview
        if (palette === 'skinTone') this.owner.skinTone = color;
        else if (palette === 'hairColor') this.owner.hairColor = color;
        else if (palette === 'jacketColor') this.owner.jacketColor = color;
        else if (palette === 'pantsColor') this.owner.pantsColor = color;
        else if (palette === 'collarColor') this.dog.collarColor = color;
        this.renderHomeStage();

        // Auto-persist live owner edits in-game (no Save button).
        const isOwnerPalette = palette === 'skinTone' || palette === 'hairColor' ||
          palette === 'jacketColor' || palette === 'pantsColor';
        if (isOwnerPalette && !this.isOwnerSetupPending) {
          this.persistProfile();
          this.broadcastProfile();
        }
      });
    });

    // Owner name: auto-persist live edits in-game (no Save button).
    const ownerNameInput = /** @type {HTMLInputElement | null} */ (document.getElementById('cust-name'));
    if (ownerNameInput) {
      ownerNameInput.addEventListener('input', () => {
        const trimmed = ownerNameInput.value.trim();
        if (trimmed) this.owner.name = trimmed;
        if (!this.isOwnerSetupPending) {
          this.persistProfile();
          this.broadcastProfile();
        }
      });
    }

    // Personality sliders: persist only the 4 canonical keys and emit the
    // existing HUD change event on every change.
    CANONICAL_TRAITS.forEach(trait => {
      const slider = /** @type {HTMLInputElement | null} */ (document.getElementById(`cust-personality-${trait}`));
      if (!slider) return;
      slider.addEventListener('change', () => {
        const current = normalizePersonality(
          (this.dogSlot && this.dogSlot.personality)
            ? this.dogSlot.personality
            : ((this.dog && this.dog.personality) ? this.dog.personality : DEFAULT_PERSONALITY)
        );
        /** @type {Record<string, number>} */ (current)[trait] =
          normalizeTraitValue(slider.value, /** @type {Record<string, number>} */ (DEFAULT_PERSONALITY)[trait]);
        if (this.dogSlot) this.dogSlot.personality = current;
        if (this.dog) this.dog.personality = current;
        this.persistProfile();
        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') {
          window.dispatchEvent(new CustomEvent('hud:personality-change', { detail: { ...current } }));
        }
      });
    });

    // Save & Walk button
    if (btnSaveCust) {
      btnSaveCust.addEventListener('click', () => {
        const nameInput = /** @type {HTMLInputElement | null} */ (document.getElementById('cust-name'));
        if (nameInput && nameInput.value.trim()) {
          this.owner.name = nameInput.value.trim();
        }

        // If no dog yet (locked), auto-adopt from the empty-slot form (one-click Ziggy)
        if (!this.dogSlot) {
          this.adoptDogFromForm();
        }

        this.persistProfile();
        this.broadcastProfile();

        // Completing Owner setup clears the pending flag and the centered
        // setup visuals, vanishing immediately without sliding off-screen.
        const wasOwnerSetup = Boolean(this.isOwnerSetupPending);
        this.isOwnerSetupPending = false;

        if (!this.isHomeLocked) {
          this.stopStageAnimation();
          const drawer = document.getElementById('unified-drawer');
          if (wasOwnerSetup && drawer) {
            const prevTransition = drawer.style.transition;
            drawer.style.transition = 'none';
            this._applySetupCenteredClasses();
            this.collapse();
            void drawer.offsetWidth;
            drawer.style.transition = prevTransition;
          } else {
            this._applySetupCenteredClasses();
            this.collapse();
          }
        } else {
          this._applySetupCenteredClasses();
        }
      });
    }

    // 2. Chat Input
    const chatInput = /** @type {HTMLInputElement | null} */ (document.getElementById('chat-input'));
    if (chatInput) {
      chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const text = chatInput.value.trim();
          if (text) {
            if (this.proximityChat && this.proximityChat.isClusterActive()) {
              this.proximityChat.submitMessage(text);
            } else {
              this.owner.setChat(text);
              this.net.broadcast({ type: 'CHAT_MESSAGE', senderId: this.net.peerId, text });
            }
            chatInput.value = '';
          }
          const chatContainer = document.getElementById('chat-container');
          if (chatContainer) chatContainer.style.display = 'none';
        } else if (e.key === 'Escape') {
          const chatContainer = document.getElementById('chat-container');
          if (chatContainer) chatContainer.style.display = 'none';
        }
      });
    }
  }

  /**
   * @param {string} title
   * @returns {void}
   */
  setZoneTitle(title) {
    const el = document.getElementById('hud-title') || document.querySelector('.hud-title');
    if (el && title) {
      el.textContent = String(title).replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, '').trim() || String(title);
    }
    this._handleViewportChange();
  }

  /**
   * @param {number} count
   * @returns {void}
   */
  updatePlayerCount(count) {
    this.playerCount = Math.max(1, Number(count) || 1);
    const badge = document.getElementById('hud-mode-badge');
    if (badge && this._isOnlineCommons) {
      badge.textContent = `${this.playerCount} Online`;
    }
    this._handleViewportChange();
  }

  /**
   * @param {string} status
   * @param {string} [message]
   * @returns {void}
   */
  updateNetworkState(status, message) {
    void message;
    const badge = document.getElementById('hud-mode-badge');

    if (status === NetStatus.CONNECTED_PEER || status === NetStatus.HOSTING) {
      const isCommons = !this.net.roomId ||
        this.net.roomId === 'the-commons' ||
        isPublicZoneId(this.net.roomId);
      this._isOnlineCommons = isCommons;
      if (badge) {
        if (isCommons) {
          badge.textContent = `${this.playerCount || 1} Online`;
          badge.style.background = '#059669';
        } else {
          badge.textContent = `🔒 Meadow (${this.net.roomId})`;
          badge.style.background = '#8b5cf6';
        }
      }
    } else if (status === NetStatus.CONNECTING) {
      this._isOnlineCommons = false;
      if (badge) {
        badge.textContent = 'Connecting...';
        badge.style.background = '#d97706';
      }
    } else {
      if (badge) {
        badge.textContent = 'Solo (Offline)';
        badge.style.background = '#64748b';
      }
    }
    this._handleViewportChange();
  }

  /**
   * @returns {void}
   */
  toggleChatInput() {
    const chatContainer = document.getElementById('chat-container');
    const chatInput = /** @type {HTMLInputElement | null} */ (document.getElementById('chat-input'));
    if (!chatContainer || !chatInput) return;

    if (chatContainer.style.display === 'block') {
      chatContainer.style.display = 'none';
      chatInput.blur();
    } else {
      chatContainer.style.display = 'block';
      chatInput.focus();
    }
  }
}
