// @ts-check
// Spatial Proximity Clustering & Prominent Glassmorphic Conversation HUD
import { ZeroChatWidget } from './zero_chat_widget.js';

export const PROXIMITY_RADIUS = 200;
export const PROXIMITY_JOIN_RADIUS = 160;
export const RETENTION_DURATION_MS = 5 * 60 * 1000; // 300,000 ms (5 minutes)
export const PLAYER_PALETTE = ['#38bdf8', '#f472b6', '#fbbf24', '#fb7185', '#c084fc', '#818cf8', '#f97316', '#60a5fa'];

const BURN_FLAME_SVG =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
  '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"></path>' +
  '</svg>';

/**
 * @typedef {Object} ChatParticipant
 * @property {string} id
 * @property {string} name
 * @property {boolean} isLocal
 * @property {() => string} [toString]
 */

/**
 * @typedef {Object} ChatMessage
 * @property {string} senderId
 * @property {string} [senderName]
 * @property {string} [name]
 * @property {string} text
 * @property {boolean} [isLocal]
 * @property {boolean} [isSelf]
 * @property {string} [messageUuid]
 * @property {string} [uuid]
 * @property {string} [id]
 * @property {number} [timestamp]
 * @property {string} [color]
 * @property {() => string} [toString]
 */

/**
 * @typedef {Object} PartingContext
 * @property {number} x
 * @property {number} y
 * @property {ChatParticipant[]} participants
 * @property {ChatMessage | null} lastMessage
 * @property {string} snippet
 */

/**
 * @typedef {Object} RemotePlayerNode
 * @property {string} id
 * @property {string} name
 * @property {number} x
 * @property {number} y
 * @property {any} raw
 */

/**
 * @typedef {Object} LocalOwnerLike
 * @property {string} [id]
 * @property {string} [name]
 * @property {number} x
 * @property {number} y
 */

/**
 * @callback OnClusterFormed
 * @param {ChatParticipant[]} participants
 * @returns {void}
 */

/**
 * @callback OnClusterDissolved
 * @param {PartingContext} partingContext
 * @returns {void}
 */

/**
 * @callback OnClusterChanged
 * @param {string[]} activePeerIds
 * @returns {void}
 */

/**
 * @callback OnSendMessage
 * @param {string} text
 * @param {string[]} activePeers
 * @param {string} messageUuid
 * @returns {void}
 */

/**
 * @callback OnBurnMessage
 * @param {string} messageUuid
 * @returns {void}
 */

/**
 * @callback OnBurnSession
 * @returns {void}
 */

/**
 * @typedef {Object} ProximityChatOptions
 * @property {number} [radius] - Leave proximity threshold in pixels
 * @property {number} [joinRadius] - Join proximity threshold in pixels (defaults to options.radius if omitted)
 * @property {number} [retentionDuration] - Message retention duration in ms
 * @property {HTMLElement} [container] - Parent DOM container
 * @property {OnClusterFormed} [onClusterFormed] - Callback when cluster forms (participants)
 * @property {OnClusterDissolved} [onClusterDissolved] - Callback when cluster dissolves (partingContext)
 * @property {OnClusterChanged} [onClusterChanged] - Callback when cluster membership updates (activePeerIds)
 * @property {OnSendMessage} [onSendMessage] - Callback when local player sends message (text, activePeers, messageUuid)
 * @property {OnBurnMessage} [onBurnMessage] - Callback when message is burned across network (messageUuid)
 * @property {OnBurnSession} [onBurnSession] - Callback when session is burned across network ()
 * @property {(count: number) => void} [onUnreadCountChange] - Callback when unread count changes
 */

export class ProximityChat {
  /**
   * @param {ProximityChatOptions} [options]
   */
  constructor(options = {}) {
    this.radius = typeof options.radius === 'number' ? options.radius : PROXIMITY_RADIUS;
    this.joinRadius = typeof options.joinRadius === 'number' ? options.joinRadius : this.radius;
    this.retentionDuration = typeof options.retentionDuration === 'number' ? options.retentionDuration : RETENTION_DURATION_MS;
    this.retentionTimer = this.retentionDuration;
    /** @type {Map<string, number>} */
    this.departureTimers = new Map(); // peerId -> departureTimestamp (ms)
    /** @type {Map<string, string>} */
    this.playerColors = new Map(); // senderId -> colorHex
    /** @type {number} */
    this._remoteColorIndex = 0;
    /** @type {Set<string> | null} */
    this.activeCluster = null; // null when solo, or Set of active peer IDs
    /** @type {ChatParticipant[]} */
    this.participants = []; // array of participant objects { id, name, isLocal, toString() }
    /** @type {ChatMessage[]} */
    this.messages = [];
    /** @type {ChatMessage | null} */
    this.lastMessage = null;
    this.onClusterFormed = options.onClusterFormed || null;
    this.onClusterDissolved = options.onClusterDissolved || null;
    this.onClusterChanged = options.onClusterChanged || null;
    this.onSendMessage = options.onSendMessage || null;
    this.onBurnMessage = options.onBurnMessage || null;
    this.onBurnSession = options.onBurnSession || null;

    /** @type {HTMLElement | null} */
    this.container = options.container ||
      (typeof document !== 'undefined' ? (document.getElementById('game-container') || document.body) : null);

    /** @type {HTMLElement | null} */
    this.panel = null;
    /** @type {ZeroChatWidget | null} */
    this.widget = null;
    /** @type {HTMLElement | null} */
    this.header = null;
    /** @type {HTMLElement | null} */
    this.pillsContainer = null;
    /** @type {HTMLElement | null} */
    this.messagesContainer = null;
    /** @type {HTMLElement | null} */
    this.inputContainer = null;
    /** @type {HTMLInputElement | HTMLTextAreaElement | null} */
    this.input = null;
    /** @type {HTMLButtonElement | null} */
    this.sendBtn = null;

    /** @type {boolean} */
    this.isManuallyHidden = false;
    /** @type {HTMLButtonElement | null} */
    this.toggleBtn = null;
    /** @type {HTMLElement | null} */
    this.unreadBadgeEl = null;
    /** @type {number} */
    this.unreadCount = 0;
    /** @type {((e: MouseEvent) => void) | null} */
    this._boundOnToggleClick = null;
    /** @type {((e: Event) => void) | null} */
    this._boundViewportHandler = null;
    /** @type {((e: FocusEvent) => void) | null} */
    this._boundInputFocus = null;
    /** @type {((e: FocusEvent) => void) | null} */
    this._boundInputBlur = null;

    /** @type {boolean} */
    this._isClearing = false;
    /** @type {((event?: Event) => void) | null} */
    this.updateViewport = null;
    /** @type {number | null} */
    this._lastViewportHeight = null;
    /** @type {number | null} */
    this._lastKeyboardHeight = null;
    /** @type {string | null} */
    this._lastKeyboardViewportKey = null;
    /** @type {ReturnType<typeof setTimeout> | null} */
    this._blurAvoidanceTimer = null;
    /** @type {ReturnType<typeof setTimeout> | null} */
    this._focusSettleTimer = null;
    /** @type {(() => void) | null} */
    this._boundScrollAvoidance = null;
    /** @type {((e: PointerEvent) => void) | null} */
    this._boundMessagesPointerDown = null;
    /** @type {((e: PointerEvent) => void) | null} */
    this._boundMessagesPointerUp = null;
    /** @type {((e: PointerEvent) => void) | null} */
    this._boundMessagesPointerCancel = null;
    /** @type {((e: MouseEvent) => void) | null} */
    this._boundMessagesContextMenu = null;
    /** @type {{ x: number, y: number, id: number, pointerType: string } | null} */
    this._pendingCanvasTap = null;
    /** @type {number | null} */
    this._avoidanceRaf = null;
    /** @type {MutationObserver | null} */
    this._messagesObserver = null;

    /** @type {boolean} */
    this.clusterActive = false;
    /** @type {Set<(state: { clusterActive: boolean, unreadCount: number }) => void>} */
    this._stateListeners = new Set();
    /** @type {(() => boolean) | null} */
    this._chatViewedFn = null;

    this.initHUD();
  }

  /**
   * Initializes HUD DOM elements and mounts ZeroChatWidget.
   * @returns {void}
   */
  initHUD() {
    if (typeof document === 'undefined') return;

    // Resolve the mount target. When a container is provided (e.g. the unified
    // drawer's chat pane), mount ZeroChatWidget directly into it. Otherwise fall
    // back to the game container / body (the unified drawer owns visibility).
    /** @type {HTMLElement | null} */
    let mountTarget = this.container || null;

    if (!mountTarget) {
      mountTarget = document.getElementById('game-container') || document.body;
    }

    this.panel = mountTarget;

    /*
      Canonical HUD DOM structure (rendered by ZeroChatWidget):
      <div id="proximity-chat-header" class="proximity-chat-header">
        <div class="proximity-pills-list" id="proximity-pills-list"></div>
      </div>
      <div id="proximity-chat-messages" class="proximity-chat-messages"></div>
      <div id="proximity-chat-input-container" class="proximity-chat-input-container">
        <div id="proximity-chat-input-bar" class="proximity-input-row">
          <input
            type="text"
            id="proximity-chat-input"
            placeholder="Say something to the group... (Enter to send)"
            maxlength="100"
            autocomplete="off"
          />
        </div>
      </div>

      Retired quick emoji buttons (kept for reference only): 👋 🐾 ❤️ ☕
      Legacy floating toggle icon (retired, drawer owns visibility): 💬
    */

    // Instantiate canonical ZeroChatWidget directly into the mount target.
    this.widget = new ZeroChatWidget({
      container: mountTarget,
      mode: 'embedded',
      enableGlobalBurn: false,
      placeholder: '',
      /** @type {(text: string) => any} */
      onSendMessage: (text) => this.sendMessage(text),
      /** @type {(uuid: string) => void} */
      onBurnMessage: (uuid) => {
        this.messages = this.messages.filter(m => (m.messageUuid !== uuid && m.uuid !== uuid && m.id !== uuid));
        if (this.lastMessage && (this.lastMessage.messageUuid === uuid || this.lastMessage.uuid === uuid || this.lastMessage.id === uuid)) {
          this.lastMessage = this.messages.length > 0 ? this.messages[this.messages.length - 1] : null;
        }
        if (typeof this.onBurnMessage === 'function') {
          this.onBurnMessage(uuid);
        }
      },
      onBurnSession: null,
      onUnreadCountChange: (count) => {
        this.setUnreadBadge(count);
      }
    });

    this.header = /** @type {HTMLElement | null} */ (this.widget.header || (this.panel ? this.panel.querySelector('.zero-chat-header') : null));
    if (this.header && !this.header.id) {
      this.header.id = 'proximity-chat-header';
    }
    this.pillsContainer = /** @type {HTMLElement | null} */ (this.widget.statusEl || (this.panel ? this.panel.querySelector('#proximity-chat-status') : null));
    this.messagesContainer = /** @type {HTMLElement | null} */ (this.widget.messagesContainer || (this.panel ? this.panel.querySelector('#proximity-chat-messages') : null));
    this.inputContainer = /** @type {HTMLElement | null} */ (this.widget.form || (this.panel ? this.panel.querySelector('#proximity-chat-form') : null));
    this.input = /** @type {HTMLInputElement | HTMLTextAreaElement | null} */ (this.widget.input || (this.panel ? this.panel.querySelector('#proximity-chat-input') : null));
    this.sendBtn = /** @type {HTMLButtonElement | null} */ (this.widget.sendBtn || (this.panel ? this.panel.querySelector('#proximity-chat-send') : null));

    this._upgradeMessageBurnButtons();

    // Relocate the nearby counter (statusEl) into a bottom bar above the input
    // form so the top header can stay a thin bar. Guarded for mocked DOMs.
    const statusEl = this.pillsContainer;
    const formEl = this.inputContainer;
    if (this.widget && this.widget.element && formEl && statusEl) {
      const bottomBar = document.createElement('div');
      bottomBar.id = 'proximity-chat-bottom';
      bottomBar.className = 'drawer-chat-bottom';
      const statusRow = document.createElement('div');
      statusRow.className = 'drawer-chat-status-row';
      if (typeof statusRow.appendChild === 'function') {
        statusRow.appendChild(statusEl);
      }
      if (typeof bottomBar.appendChild === 'function') {
        bottomBar.appendChild(statusRow);
      }
      if (formEl.parentElement && typeof formEl.parentElement.insertBefore === 'function') {
        formEl.parentElement.insertBefore(bottomBar, formEl);
      } else if (typeof this.widget.element.appendChild === 'function') {
        this.widget.element.appendChild(bottomBar);
      }
      if (typeof bottomBar.appendChild === 'function') {
        bottomBar.appendChild(formEl);
      }
    }

    this._ensureSelfMemberChip();

    // No floating #chat-toggle-btn: the unified drawer owns visibility.
    this.toggleBtn = null;
    this.unreadBadgeEl = null;

    this.initViewportHandling();
    this.initBubbleAvoidance();
  }

  /**
   * Ensures the local player ("YOU") is always rendered first inside #peer-strip
   * so the bottom bar stays permanently double-height even with 0 remote peers.
   * @returns {void}
   */
  _ensureSelfMemberChip() {
    if (typeof document === 'undefined' || !this.widget) return;
    const peerStrip = this.widget.peerStripEl || (this.pillsContainer && this.pillsContainer.querySelector ? this.pillsContainer.querySelector('#peer-strip') : null);
    if (!peerStrip) return;
    if (typeof peerStrip.querySelector === 'function' && peerStrip.querySelector('[data-peer-id="local"]')) {
      return;
    }
    const chip = document.createElement('span');
    chip.className = 'peer-chip peer-chip-self';
    chip.setAttribute('data-peer-id', 'local');

    const dot = document.createElement('span');
    dot.className = 'peer-chip-dot self-dot';
    dot.style.backgroundColor = '#10b981';

    const label = document.createElement('span');
    label.className = 'peer-chip-label';
    label.textContent = 'You';

    chip.appendChild(dot);
    chip.appendChild(label);
    if (peerStrip.firstChild && typeof peerStrip.insertBefore === 'function') {
      peerStrip.insertBefore(chip, peerStrip.firstChild);
    } else if (typeof peerStrip.appendChild === 'function') {
      peerStrip.appendChild(chip);
    }
  }

  /**
   * Assigns a non-green palette color to a remote peer and syncs it to
   * `this.widget.peerColorMap`. Green (#10b981) is reserved exclusively for YOU.
   * @param {string} peerId
   * @returns {string}
   */
  _assignPeerColor(peerId) {
    if (this.playerColors.has(peerId)) {
      const existing = /** @type {string} */ (this.playerColors.get(peerId));
      if (this.widget && this.widget.peerColorMap) {
        this.widget.peerColorMap.set(peerId, existing);
      }
      return existing;
    }
    const color = PLAYER_PALETTE[this._remoteColorIndex % PLAYER_PALETTE.length];
    this._remoteColorIndex += 1;
    this.playerColors.set(peerId, color);
    if (this.widget && this.widget.peerColorMap) {
      this.widget.peerColorMap.set(peerId, color);
    }
    return color;
  }

  /**
   * Replaces the burn button's inner markup with the standalone zero_chat
   * flame SVG when it does not already contain an SVG.
   * @returns {void}
   */
  _upgradeMessageBurnButtons() {
    if (!this.messagesContainer || typeof this.messagesContainer.querySelectorAll !== 'function') return;
    const buttons = this.messagesContainer.querySelectorAll('.btn-message-burn');
    buttons.forEach((btn) => {
      const el = /** @type {HTMLElement} */ (btn);
      if (typeof el.querySelector !== 'function' || !el.querySelector('svg')) {
        el.innerHTML = BURN_FLAME_SVG;
      }
    });
  }

  /**
   * Initializes dynamic chat bubble avoidance against the drawer edge tab.
   * Bubbles that vertically overlap #drawer-edge-tab get indented via
   * the `.under-edge-tab` class.
   * @returns {void}
   */
  initBubbleAvoidance() {
    if (typeof document === 'undefined') return;
    if (!this.messagesContainer) return;

    this._boundScrollAvoidance = () => {
      this.scheduleBubbleAvoidance();
    };
    this.messagesContainer.addEventListener('scroll', this._boundScrollAvoidance, { passive: true });

    // #proximity-chat-messages owns scroll/wheel/touch-pan gestures at all times.
    // Forward non-drag taps/clicks and right-clicks on empty space to #game-canvas
    // so walking, double-tap stop, and right-click ball throw keep working.
    const dispatchToCanvas = (/** @type {number} */ clientX, /** @type {number} */ clientY, /** @type {number} */ button, /** @type {string} */ pointerType) => {
      const canvas = document.getElementById('game-canvas');
      if (!canvas || typeof canvas.dispatchEvent !== 'function') return;
      if (typeof PointerEvent === 'function') {
        canvas.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          clientX,
          clientY,
          button,
          pointerType
        }));
      }
    };

    this._boundMessagesPointerDown = (/** @type {PointerEvent} */ e) => {
      if (e.target !== this.messagesContainer) {
        this._pendingCanvasTap = null;
        return;
      }
      if (e.button === 2) {
        dispatchToCanvas(e.clientX, e.clientY, 2, e.pointerType || 'mouse');
        this._pendingCanvasTap = null;
        return;
      }
      if (e.button !== undefined && e.button !== 0) {
        this._pendingCanvasTap = null;
        return;
      }
      this._pendingCanvasTap = {
        x: e.clientX,
        y: e.clientY,
        id: e.pointerId,
        pointerType: e.pointerType || 'mouse'
      };
    };

    this._boundMessagesPointerUp = (/** @type {PointerEvent} */ e) => {
      const pending = this._pendingCanvasTap;
      this._pendingCanvasTap = null;
      if (!pending || pending.id !== e.pointerId) return;
      if (Math.hypot(e.clientX - pending.x, e.clientY - pending.y) > 14) return;
      if (typeof window !== 'undefined' && typeof window.getSelection === 'function') {
        const sel = window.getSelection();
        if (sel && String(sel.toString()).length > 0) return;
      }
      dispatchToCanvas(pending.x, pending.y, 0, pending.pointerType);
    };

    this._boundMessagesPointerCancel = () => {
      this._pendingCanvasTap = null;
    };

    this._boundMessagesContextMenu = (/** @type {MouseEvent} */ e) => {
      if (e.target === this.messagesContainer) {
        e.preventDefault();
      }
    };

    this.messagesContainer.addEventListener('pointerdown', this._boundMessagesPointerDown);
    this.messagesContainer.addEventListener('pointerup', this._boundMessagesPointerUp);
    this.messagesContainer.addEventListener('pointercancel', this._boundMessagesPointerCancel);
    this.messagesContainer.addEventListener('contextmenu', this._boundMessagesContextMenu);

    // Re-run bubble avoidance whenever messages are added or removed (e.g.
    // burned), so remaining bubbles never slide underneath #drawer-edge-tab.
    if (typeof MutationObserver !== 'undefined') {
      this._messagesObserver = new MutationObserver(() => {
        this._updateBubbleAvoidance();
      });
      this._messagesObserver.observe(this.messagesContainer, { childList: true });
    }

    // Run once on init in case messages are already present.
    this.scheduleBubbleAvoidance();
  }

  /**
   * Immediately re-runs bubble avoidance (used by the MutationObserver when
   * messages are added or removed).
   * @returns {void}
   */
  _updateBubbleAvoidance() {
    this._upgradeMessageBurnButtons();
    this.applyBubbleAvoidance();
  }

  /**
   * Schedules a bubble avoidance pass on the next animation frame (coalesced).
   * @returns {void}
   */
  scheduleBubbleAvoidance() {
    if (typeof window === 'undefined') return;
    if (this._avoidanceRaf !== null) return;
    this._avoidanceRaf = window.requestAnimationFrame(() => {
      this._avoidanceRaf = null;
      this.applyBubbleAvoidance();
    });
  }

  /**
   * Compares each message bubble's vertical span against the drawer edge tab
   * and toggles the `.under-edge-tab` class accordingly.
   * @returns {void}
   */
  applyBubbleAvoidance() {
    if (typeof document === 'undefined') return;
    if (!this.messagesContainer) return;

    const edgeTab = document.getElementById('drawer-edge-tab');
    if (!edgeTab) {
      // No edge tab: clear any stale indentation.
      const stale = this.messagesContainer.querySelectorAll('.under-edge-tab');
      stale.forEach(el => el.classList.remove('under-edge-tab'));
      return;
    }

    const tabRect = edgeTab.getBoundingClientRect();
    const tabVisible = tabRect.width > 0 && tabRect.height > 0 &&
      (typeof window === 'undefined' || (
        tabRect.bottom > 0 &&
        tabRect.top < (window.innerHeight || document.documentElement.clientHeight)
      ));

    const bubbles = this.messagesContainer.querySelectorAll(
      '.zero-chat-message, .proximity-message, .chat-message, [data-sender-id]'
    );

    bubbles.forEach((el) => {
      const bubble = /** @type {HTMLElement} */ (el);
      if (!tabVisible) {
        bubble.classList.remove('under-edge-tab');
        return;
      }
      const r = bubble.getBoundingClientRect();
      const overlaps = r.bottom > tabRect.top && r.top < tabRect.bottom;
      if (overlaps) {
        bubble.classList.add('under-edge-tab');
      } else {
        bubble.classList.remove('under-edge-tab');
      }
    });
  }

  /**
   * Binds visualViewport event listeners to adapt proximity chat layout for mobile virtual keyboards.
   * @returns {void}
   */
  initViewportHandling() {
    if (typeof window === 'undefined' || !window.visualViewport) return;

    /** @type {((event?: Event) => void) | null} */
    this.updateViewport = (_event) => {
      if (typeof window === 'undefined' || !window.visualViewport) return;
      const isInputFocused = Boolean(this.input && typeof document !== 'undefined' && document.activeElement === this.input);
      // While the keyboard is still dismissing (blur settle window), leave
      // --vdw-viewport-* cleared so the drawer stays full-height with no stall.
      if (!isInputFocused && this._blurAvoidanceTimer !== null) {
        this.scheduleBubbleAvoidance();
        return;
      }
      // While the keyboard is rising with a cached height already applied on
      // frame 0, ignore mid-animation visualViewport scroll/resize events so
      // they cannot overwrite the cached height or bounce --vdw-viewport-top.
      if (isInputFocused && this._focusSettleTimer !== null) {
        return;
      }
      // Cancel spurious layout-viewport scrolling while the mobile chat input
      // is focused so iOS Safari never pins the app halfway down the screen.
      if (isInputFocused && window.scrollY > 0 && typeof window.scrollTo === 'function') {
        window.scrollTo(0, 0);
      }
      const prevVh = this._lastViewportHeight;
      const vh = window.visualViewport.height;
      const vt = Math.max(0, window.visualViewport.offsetTop);
      this._lastViewportHeight = vh;

      const winW = typeof window.innerWidth === 'number' ? window.innerWidth : 0;
      const winH = typeof window.innerHeight === 'number' ? window.innerHeight : 0;
      const vpKey = `${winW}x${winH}`;
      if (isInputFocused && winH > 0 && vh < winH - 100) {
        this._lastKeyboardHeight = vh;
        this._lastKeyboardViewportKey = vpKey;
      }

      if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.style.setProperty('--vdw-viewport-height', `${vh}px`);
        document.documentElement.style.setProperty('--vdw-viewport-top', `${vt}px`);
      }
      if (
        isInputFocused
        && (prevVh === null || Math.abs(vh - prevVh) > 2)
        && typeof window.dispatchEvent === 'function'
        && typeof Event === 'function'
      ) {
        window.dispatchEvent(new Event('resize'));
      }
      if (typeof document !== 'undefined' && document.body && document.body.classList) {
        document.body.classList.toggle('vdw-chat-keyboard-open', isInputFocused);
      }
      if (isInputFocused) {
        const msgEl = document.getElementById('proximity-chat-messages');
        if (msgEl) msgEl.scrollTop = msgEl.scrollHeight;
      }
      if (this.panel && this.panel.classList.contains('active')) {
        this.panel.style.maxHeight = `${Math.min(vh - 24, 520)}px`;
      }
      this.scheduleBubbleAvoidance();
    };

    this._boundViewportHandler = this.updateViewport;
    window.visualViewport.addEventListener('resize', this._boundViewportHandler);
    window.visualViewport.addEventListener('scroll', this._boundViewportHandler);

    if (this.input) {
      this._boundInputFocus = (/** @type {FocusEvent} */ _e) => {
        if (typeof document !== 'undefined' && document.body && document.body.classList) {
          document.body.classList.add('vdw-chat-keyboard-open');
        }
        if (this._blurAvoidanceTimer !== null) {
          clearTimeout(this._blurAvoidanceTimer);
          this._blurAvoidanceTimer = null;
        }
        if (this._focusSettleTimer !== null) {
          clearTimeout(this._focusSettleTimer);
          this._focusSettleTimer = null;
        }
        const vpKey = `${typeof window.innerWidth === 'number' ? window.innerWidth : 0}x${typeof window.innerHeight === 'number' ? window.innerHeight : 0}`;
        if (
          typeof this._lastKeyboardHeight === 'number'
          && this._lastKeyboardViewportKey === vpKey
          && typeof document !== 'undefined'
          && document.documentElement
          && document.documentElement.style
        ) {
          this._lastViewportHeight = this._lastKeyboardHeight;
          document.documentElement.style.setProperty('--vdw-viewport-height', `${this._lastKeyboardHeight}px`);
          document.documentElement.style.setProperty('--vdw-viewport-top', '0px');
          if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof Event === 'function') {
            window.dispatchEvent(new Event('resize'));
          }
        }
        this.scheduleBubbleAvoidance();
        const msgEl = typeof document !== 'undefined' ? document.getElementById('proximity-chat-messages') : null;
        if (msgEl) msgEl.scrollTop = msgEl.scrollHeight;
        this._focusSettleTimer = setTimeout(() => {
          this._focusSettleTimer = null;
          if (typeof this.updateViewport === 'function') {
            this.updateViewport();
          }
          const msgElAfter = typeof document !== 'undefined' ? document.getElementById('proximity-chat-messages') : null;
          if (msgElAfter) msgElAfter.scrollTop = msgElAfter.scrollHeight;
        }, 350);
      };
      this.input.addEventListener('focus', /** @type {EventListener} */ (this._boundInputFocus));

      this._boundInputBlur = (/** @type {FocusEvent} */ _e) => {
        if (typeof document !== 'undefined' && document.body && document.body.classList) {
          document.body.classList.remove('vdw-chat-keyboard-open');
        }
        // Immediately drop --vdw-viewport-* and resync the canvas backing
        // buffer so neither the drawer nor the canvas stretches or stalls
        // while the iOS keyboard slides away.
        this._lastViewportHeight = null;
        if (typeof document !== 'undefined' && document.documentElement && document.documentElement.style) {
          document.documentElement.style.removeProperty('--vdw-viewport-height');
          document.documentElement.style.removeProperty('--vdw-viewport-top');
        }
        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof Event === 'function') {
          window.dispatchEvent(new Event('resize'));
        }
        this.scheduleBubbleAvoidance();
        if (this._focusSettleTimer !== null) {
          clearTimeout(this._focusSettleTimer);
          this._focusSettleTimer = null;
        }
        if (this._blurAvoidanceTimer !== null) {
          clearTimeout(this._blurAvoidanceTimer);
        }
        // Re-check bubble avoidance after the iOS keyboard close animation settles
        // so bubbles sent while the keyboard was open shift left of #drawer-edge-tab.
        this._blurAvoidanceTimer = setTimeout(() => {
          this._blurAvoidanceTimer = null;
          this.scheduleBubbleAvoidance();
        }, 320);
      };
      this.input.addEventListener('blur', /** @type {EventListener} */ (this._boundInputBlur));
    }

    this.updateViewport();
  }

  /**
   * Submits a message from the local player (sendMessage implementation).
   * @param {string} text
   * @returns {HTMLElement | ChatMessage | null}
   */
  sendMessage(text) {
    if (!text) return null;
    const trimmed = String(text).trim();
    if (!trimmed) return null;

    const localP = (this.participants && this.participants.find(p => p.isLocal)) || { id: 'local', name: 'You', isLocal: true };
    const sId = localP.id;
    const sName = localP.name;

    this.playerColors.set(sId, '#10b981');
    if (this.widget && this.widget.peerColorMap) {
      this.widget.peerColorMap.set(sId, '#10b981');
    }
    const assignedColor = '#10b981';
    const messageUuid = 'msg-' + Math.random().toString(36).substring(2, 10);

    /** @type {ChatMessage} */
    const msg = {
      senderId: sId,
      senderName: sName,
      name: sName,
      text: trimmed,
      isLocal: true,
      isSelf: true,
      messageUuid,
      timestamp: Date.now(),
      color: assignedColor,
      toString() {
        return msg.text;
      }
    };

    this.messages.push(msg);
    this.lastMessage = msg;

    if (typeof this.onSendMessage === 'function') {
      this.onSendMessage(trimmed, this.getActivePeers(), messageUuid);
    }

    if (this.widget && typeof this.widget.appendMessage === 'function') {
      const result = /** @type {any} */ (this.widget.appendMessage({ ...msg, name: 'YOU', senderName: 'YOU' }));
      this._upgradeMessageBurnButtons();
      this.scheduleBubbleAvoidance();
      return result;
    }

    this.scheduleBubbleAvoidance();
    return msg;
  }

  /**
   * Receives incoming remote message or appends message object.
   * @param {ChatMessage | string} msg
   * @returns {HTMLElement | ChatMessage | null}
   */
  receiveMessage(msg) {
    if (!msg) return null;
    /** @type {ChatMessage} */
    const msgObj = /** @type {ChatMessage} */ (typeof msg === 'object' ? { ...msg } : { text: String(msg) });
    if (!msgObj.senderId) msgObj.senderId = msgObj.isLocal || msgObj.isSelf ? 'local' : 'peer';
    if (!msgObj.name) msgObj.name = msgObj.senderName || (msgObj.isLocal || msgObj.isSelf ? 'You' : 'Walker');
    if (!msgObj.senderName) msgObj.senderName = msgObj.name;
    if (!msgObj.messageUuid) msgObj.messageUuid = msgObj.uuid || msgObj.id || ('msg-' + Math.random().toString(36).substring(2, 10));
    if (!msgObj.timestamp) msgObj.timestamp = Date.now();
    msgObj.isSelf = Boolean(msgObj.isSelf || msgObj.isLocal);
    msgObj.isLocal = msgObj.isSelf;

    if (msgObj.isSelf) {
      this.playerColors.set(msgObj.senderId, '#10b981');
      if (this.widget && this.widget.peerColorMap) {
        this.widget.peerColorMap.set(msgObj.senderId, '#10b981');
      }
      msgObj.color = '#10b981';
    } else {
      msgObj.color = this._assignPeerColor(msgObj.senderId);
    }
    msgObj.toString = function () { return this.text; };

    this.messages.push(msgObj);
    this.lastMessage = msgObj;

    // Increment unread count only when the Chat pane is not currently viewed.
    // Always keep `this.unreadCount` in sync and emit state so the HUD badge
    // reflects the change even when the widget owns its own counter.
    if (!this._isChatViewed()) {
      this.unreadCount = Math.max(0, this.unreadCount) + 1;
      if (this.widget && typeof this.widget.incrementUnread === 'function') {
        this.widget.incrementUnread();
      }
      this._emitState();
    }

    if (this.widget && typeof this.widget.appendMessage === 'function') {
      const displayMsg = msgObj.isSelf ? { ...msgObj, name: 'YOU', senderName: 'YOU' } : msgObj;
      const result = /** @type {any} */ (this.widget.appendMessage(displayMsg));
      this._upgradeMessageBurnButtons();
      this.scheduleBubbleAvoidance();
      return result;
    }
    this.scheduleBubbleAvoidance();
    return msgObj;
  }

  /**
   * Public API: Backward-compatible message addition.
   * @param {string} senderId
   * @param {string} senderName
   * @param {string} text
   * @param {boolean} [isLocal=false]
   * @returns {HTMLElement | ChatMessage | null}
   */
  addMessage(senderId, senderName, text, isLocal = false) {
    if (isLocal) {
      return this.sendMessage(text);
    }
    return this.receiveMessage({
      senderId,
      name: senderName,
      senderName,
      text,
      isLocal: false,
      isSelf: false
    });
  }

  /**
   * Submits a message programmatically.
   * @param {string} text
   * @returns {HTMLElement | ChatMessage | null}
   */
  submitMessage(text) {
    return this.sendMessage(text);
  }

  /**
   * Adds an in-thread notification message.
   * @param {string} text
   * @returns {void}
   */
  addSystemMessage(text) {
    if (!text) return;
    if (this.widget && typeof this.widget.appendMessage === 'function') {
      this.widget.appendMessage({
        senderId: 'system',
        name: 'System',
        text,
        isSelf: false
      });
      this.scheduleBubbleAvoidance();
    }
  }

  /**
   * Burns a specific message by its UUID.
   * @param {string} messageUuid
   * @returns {void}
   */
  burnMessage(messageUuid) {
    if (!messageUuid) return;
    this.messages = this.messages.filter(m => (m.messageUuid !== messageUuid && m.uuid !== messageUuid && m.id !== messageUuid));
    if (this.lastMessage && (this.lastMessage.messageUuid === messageUuid || this.lastMessage.uuid === messageUuid || this.lastMessage.id === messageUuid)) {
      this.lastMessage = this.messages.length > 0 ? this.messages[this.messages.length - 1] : null;
    }
    if (this.widget && typeof this.widget.dissolveMessageById === 'function') {
      this.widget.dissolveMessageById(messageUuid);
    }
  }

  /**
   * Clears all messages from state and delegates to widget.burnAllMessages().
   * @returns {void}
   */
  clearMessages() {
    this.messages = [];
    this.lastMessage = null;
    if (this._isClearing) return;
    this._isClearing = true;
    try {
      if (this.widget && typeof this.widget.burnAllMessages === 'function') {
        this.widget.burnAllMessages({ silent: true });
      }
    } finally {
      this._isClearing = false;
    }
  }

  /**
   * Public API: Returns most recent message object or string.
   * @returns {ChatMessage | null}
   */
  getLastMessage() {
    return this.lastMessage;
  }

  /**
   * Public API: Returns list of messages.
   * @returns {ChatMessage[]}
   */
  getMessages() {
    return this.messages;
  }

  /**
   * Public API: Returns short summary string of the conversation.
   * @returns {string}
   */
  getSnippet() {
    if (this.lastMessage) {
      const t = typeof this.lastMessage === 'string' ? this.lastMessage : this.lastMessage.text;
      if (t && t.trim().length > 0) {
        return t.trim();
      }
    }
    if (this.participants && this.participants.length > 0) {
      const peers = this.participants.filter(p => !p.isLocal).map(p => p.name);
      if (peers.length > 0) {
        return `Chat with ${peers.join(', ')}`;
      }
    }
    return '';
  }

  /**
   * Public API: Whether a conversation cluster is currently active.
   * @returns {boolean}
   */
  isClusterActive() {
    return this.activeCluster !== null;
  }

  /**
   * Sets the predicate used to determine whether the Chat pane is currently
   * being viewed. Provided by main.js so this module stays HUD-agnostic.
   * @param {(() => boolean) | null} fn
   * @returns {void}
   */
  setChatViewedFn(fn) {
    this._chatViewedFn = typeof fn === 'function' ? fn : null;
  }

  /**
   * @returns {boolean}
   */
  _isChatViewed() {
    if (typeof this._chatViewedFn === 'function') {
      try {
        return Boolean(this._chatViewedFn());
      } catch {
        return false;
      }
    }
    return false;
  }

  /**
   * Subscribe to clusterActive / unreadCount state changes.
   * @param {(state: { clusterActive: boolean, unreadCount: number }) => void} cb
   * @returns {() => void} unsubscribe
   */
  onStateChange(cb) {
    if (typeof cb !== 'function') return () => {};
    this._stateListeners.add(cb);
    return () => {
      this._stateListeners.delete(cb);
    };
  }

  /**
   * Emits the current state to all subscribers.
   * @returns {void}
   */
  _emitState() {
    const state = { clusterActive: Boolean(this.clusterActive), unreadCount: this.unreadCount };
    for (const cb of this._stateListeners) {
      try {
        cb(state);
      } catch {
        // Ignore listener errors
      }
    }
  }

  /**
   * Clears the unread counter and emits state.
   * @returns {void}
   */
  clearUnread() {
    if (this.unreadCount === 0) return;
    this.unreadCount = 0;
    this.setUnreadBadge(0);
    this._emitState();
  }

  /**
   * Public API: Returns array of connected remote peer IDs.
   * @returns {string[]}
   */
  getActivePeers() {
    if (!this.activeCluster) return [];
    if (this.activeCluster instanceof Set) {
      return Array.from(this.activeCluster);
    }
    if (Array.isArray(this.activeCluster)) {
      return [...this.activeCluster];
    }
    return [];
  }

  /**
   * Public API: Whether the proximity chat panel is currently visible.
   * @returns {boolean}
   */
  isVisible() {
    // When mounted into the unified drawer, visibility is owned by the drawer.
    // Fall back to the legacy panel class check for the floating-panel path.
    if (!this.panel) return false;
    if (this.panel.id === 'proximity-chat-panel') {
      return this.panel.classList.contains('active');
    }
    return true;
  }

  /**
   * Public API: Toggles visibility between shown and hidden.
   * Bound to KeyC in main.js via toggleVisibility().
   * @param {boolean} [force] - Optional force state
   * @returns {void}
   */
  toggleVisibility(force) {
    const shouldShow = typeof force === 'boolean' ? force : !this.isVisible();
    if (!shouldShow) {
      this.hideHUD();
      this.isManuallyHidden = true;
    } else {
      this.showHUD();
      this.isManuallyHidden = false;
      if (typeof this.updateViewport === 'function') {
        this.updateViewport();
      }
    }
  }

  /**
   * Updates unread badge on #chat-toggle-btn.
   * @param {number} count
   * @returns {void}
   */
  setUnreadBadge(count) {
    const prev = this.unreadCount;
    this.unreadCount = Math.max(0, count || 0);
    if (this.unreadBadgeEl) {
      if (this.unreadCount > 0) {
        this.unreadBadgeEl.textContent = this.unreadCount > 99 ? '99+' : String(this.unreadCount);
        this.unreadBadgeEl.style.display = 'inline-flex';
      } else {
        this.unreadBadgeEl.textContent = '0';
        this.unreadBadgeEl.style.display = 'none';
      }
    }
    if (prev !== this.unreadCount) {
      this._emitState();
    }
  }

  /**
   * Slides in HUD panel.
   * @returns {void}
   */
  showHUD() {
    // The unified drawer owns panel visibility; only clear unread state here.
    if (typeof this.updateViewport === 'function') {
      this.updateViewport();
    }
    if (this.widget && typeof this.widget.clearUnread === 'function') {
      this.widget.clearUnread();
    } else {
      this.setUnreadBadge(0);
    }
    // Recompute bubble avoidance now that the drawer is visible.
    this.scheduleBubbleAvoidance();
  }

  /**
   * @returns {void}
   */
  show() {
    this.showHUD();
  }

  /**
   * @returns {void}
   */
  openHUD() {
    this.showHUD();
  }

  /**
   * Slides out HUD panel.
   * @returns {void}
   */
  hideHUD() {
    // The unified drawer owns panel visibility; nothing to hide here.
  }

  /**
   * @returns {void}
   */
  closeHUD() {
    this.hideHUD();
  }

  /**
   * Refreshes participant pills in the header and updates widget peer counter.
   * @returns {void}
   */
  updateParticipantsBadge() {
    if (this.widget && typeof this.widget.setPeers === 'function') {
      const activePeers = this.getActivePeers();
      /** @type {Record<string, { name: string, color: string | undefined }>} */
      const peerMeta = {};
      if (this.participants && Array.isArray(this.participants)) {
        for (const p of this.participants) {
          if (!p.isLocal) {
            const color = this._assignPeerColor(p.id);
            peerMeta[p.id] = {
              name: p.name,
              color
            };
          }
        }
      }
      for (const peerId of activePeers) {
        if (!peerMeta[peerId]) {
          const color = this._assignPeerColor(peerId);
          peerMeta[peerId] = {
            name: peerId,
            color
          };
        }
      }
      if (peerMeta && Object.keys(peerMeta).length > 0) {
        this.widget.setPeers(activePeers, activePeers.length, peerMeta);
      } else {
        this.widget.setPeers(activePeers, activePeers.length);
      }
      this._ensureSelfMemberChip();
    }
    if (!this.pillsContainer || typeof document === 'undefined') return;
    if (this.pillsContainer.id === 'proximity-pills-list') {
      this.pillsContainer.innerHTML = '';
      for (const p of this.participants) {
        const pill = document.createElement('span');
        pill.className = `participant-pill ${p.isLocal ? 'local' : 'peer'}`;
        pill.textContent = p.isLocal ? `${p.name} (You)` : p.name;
        this.pillsContainer.appendChild(pill);
      }
    }
  }

  /**
   * @returns {void}
   */
  scrollToBottom() {
    if (!this.messagesContainer) return;
    this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
    this.scheduleBubbleAvoidance();
  }

  /**
   * @param {string | null | undefined} str
   * @returns {string}
   */
  escapeHTML(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  /**
   * Normalizes remote players map/array into uniform node array.
   * @private
   * @param {Map<any, any> | Array<any> | Object | null | undefined} remotePlayersMap
   * @returns {RemotePlayerNode[]}
   */
  _extractRemotePlayers(remotePlayersMap) {
    if (!remotePlayersMap) return [];
    /** @type {RemotePlayerNode[]} */
    const list = [];

    /**
     * @param {any} key
     * @param {any} val
     * @returns {void}
     */
    const processEntry = (key, val) => {
      if (val === undefined && key === undefined) return;
      const item = val !== undefined ? val : key;
      if (!item) return;

      const entity = item.owner || item;
      const fallbackId = (key !== undefined && typeof key === 'string') ? key : null;
      const id = item.id || item.peerId || entity.id || fallbackId || `peer-${list.length}`;
      const name = entity.name || item.name || 'Walker';
      const x = typeof entity.x === 'number' ? entity.x : (typeof item.x === 'number' ? item.x : null);
      const y = typeof entity.y === 'number' ? entity.y : (typeof item.y === 'number' ? item.y : null);

      if (x !== null && y !== null && !isNaN(x) && !isNaN(y)) {
        list.push({ id: String(id), name: String(name), x, y, raw: item });
      }
    };

    if (remotePlayersMap instanceof Map) {
      for (const [key, val] of remotePlayersMap.entries()) {
        processEntry(key, val);
      }
    } else if (Array.isArray(remotePlayersMap)) {
      for (let i = 0; i < remotePlayersMap.length; i++) {
        const entry = remotePlayersMap[i];
        if (Array.isArray(entry) && entry.length === 2) {
          processEntry(entry[0], entry[1]);
        } else {
          processEntry(null, entry);
        }
      }
    } else if (typeof remotePlayersMap === 'object') {
      for (const [key, val] of Object.entries(remotePlayersMap)) {
        processEntry(key, val);
      }
    }

    return list;
  }

  /**
   * Evaluates spatial proximity clustering and updates HUD lifecycle.
   * Supports both update(dt, localOwner, remotePlayers) and update(localOwner, remotePlayers).
   * @param {number | LocalOwnerLike} dtOrLocalOwner
   * @param {LocalOwnerLike | Map<any, any> | Array<any> | Object} [localOwnerOrRemote]
   * @param {Map<any, any> | Array<any> | Object} [remotePlayersMap]
   * @returns {void}
   */
  update(dtOrLocalOwner, localOwnerOrRemote, remotePlayersMap) {
    /** @type {LocalOwnerLike | undefined} */
    let localOwner;
    /** @type {Map<any, any> | Array<any> | Object | undefined} */
    let remotes;
    if (typeof dtOrLocalOwner === 'object' && dtOrLocalOwner !== null && ('x' in dtOrLocalOwner || 'id' in dtOrLocalOwner)) {
      localOwner = dtOrLocalOwner;
      remotes = /** @type {Map<any, any> | Array<any> | Object | undefined} */ (localOwnerOrRemote);
    } else {
      localOwner = /** @type {LocalOwnerLike | undefined} */ (localOwnerOrRemote);
      remotes = remotePlayersMap;
    }

    const wasActive = this.isClusterActive();

    // Expiration check:
    const now = Date.now();
    for (const [peerId, departureTimestamp] of this.departureTimers.entries()) {
      if (now - departureTimestamp >= this.retentionDuration) {
        this.purgePeerMessages(peerId);
      }
    }

    if (!localOwner || typeof localOwner.x !== 'number' || typeof localOwner.y !== 'number') {
      if (wasActive) {
        if (this.activeCluster) {
          for (const peerId of this.activeCluster) {
            this.purgePeerMessages(peerId);
          }
        }
        /** @type {PartingContext} */
        const partingContext = {
          x: 0,
          y: 0,
          participants: [...this.participants],
          lastMessage: this.lastMessage,
          snippet: this.getSnippet()
        };
        this.hideHUD();
        this.isManuallyHidden = false;
        if (typeof this.onClusterDissolved === 'function') {
          this.onClusterDissolved(partingContext);
        }
        if (typeof this.onClusterChanged === 'function') {
          this.onClusterChanged([]);
        }
        this.activeCluster = null;
        this.participants = [];
        this.clusterActive = false;
        this.updateParticipantsBadge();
        this._emitState();
        if (this.widget && typeof this.widget.setPeers === 'function') {
          this.widget.setPeers([], 0);
          this._ensureSelfMemberChip();
        }
      }
      return;
    }

    const localId = String(localOwner.id || 'local');
    const localName = localOwner.name || 'You';
    /** @type {ChatParticipant & { x: number, y: number }} */
    const localNode = {
      id: localId,
      name: localName,
      x: localOwner.x,
      y: localOwner.y,
      isLocal: true,
      toString() { return this.name; }
    };

    // Extract remote players and exclude local player ID
    const allRemotes = this._extractRemotePlayers(remotes).filter(r => r.id !== localId);

    // Multi-player transitive clustering via BFS from local player
    // Uses joinRadius for newcomer discovery, and leaveRadius (this.radius) for active members
    /** @type {RemotePlayerNode[]} */
    const connectedRemoteNodes = [];
    /** @type {Set<string>} */
    const visited = new Set();
    /** @type {Array<ChatParticipant & { x: number, y: number }>} */
    const queue = [localNode];

    /** @type {Set<string>} */
    const prevActiveIds = this.activeCluster instanceof Set
      ? this.activeCluster
      : (Array.isArray(this.activeCluster) ? new Set(this.activeCluster) : new Set());

    while (queue.length > 0) {
      const current = /** @type {{ x: number, y: number, id: string }} */ (queue.shift());
      for (const rem of allRemotes) {
        if (!visited.has(rem.id)) {
          const dx = current.x - rem.x;
          const dy = current.y - rem.y;
          const dist = Math.hypot(dx, dy);

          // Apply hysteresis: if peer is already active in cluster, stay in up to this.radius (leave threshold);
          // if newcomer, must be within this.joinRadius to initiate clustering.
          const effectiveThreshold = prevActiveIds.has(rem.id) ? this.radius : this.joinRadius;

          if (dist <= effectiveThreshold) {
            visited.add(rem.id);
            connectedRemoteNodes.push(rem);
            queue.push(/** @type {ChatParticipant & { x: number, y: number }} */ (/** @type {unknown} */ (rem)));
          }
        }
      }
    }

    if (connectedRemoteNodes.length > 0) {
      /** @type {Set<string>} */
      const currentPeerIds = new Set(connectedRemoteNodes.map(r => r.id));
      Object.defineProperty(currentPeerIds, 'length', {
        get() { return this.size; },
        configurable: true
      });
      /** @type {ChatParticipant[]} */
      const remoteParticipants = connectedRemoteNodes.map(r => ({
        id: r.id,
        name: r.name,
        isLocal: false,
        toString() { return this.name; }
      }));
      /** @type {ChatParticipant[]} */
      const newParticipants = [localNode, ...remoteParticipants];

      // Reconnection / Join:
      for (const peerId of currentPeerIds) {
        if (this.departureTimers.has(peerId)) {
          this.departureTimers.delete(peerId);
        }
      }

      if (!wasActive) {
        // Cluster FORMS: do NOT auto-open the drawer. Just update state.
        this.activeCluster = currentPeerIds;
        this.participants = newParticipants;
        this.clusterActive = true;
        this.updateParticipantsBadge();
        this._emitState();
        if (typeof this.onClusterFormed === 'function') {
          this.onClusterFormed(this.participants);
        }
        if (typeof this.onClusterChanged === 'function') {
          this.onClusterChanged(this.getActivePeers());
        }
      } else {
        // Cluster remains ACTIVE: check if active participants changed
        /** @type {Set<string>} */
        const prevPeerIds = this.activeCluster || new Set();
        const joined = connectedRemoteNodes.filter(r => !prevPeerIds.has(r.id));
        const leftIds = [...prevPeerIds].filter(id => !currentPeerIds.has(id));

        let membershipChanged = false;

        if (joined.length > 0) {
          membershipChanged = true;
          for (const j of joined) {
            this.addSystemMessage(`${j.name} joined the conversation.`);
          }
        }

        if (leftIds.length > 0) {
          membershipChanged = true;
          for (const id of leftIds) {
            this.purgePeerMessages(id);
            const prevP = this.participants.find(p => p.id === id);
            const name = prevP ? prevP.name : 'A player';
            this.addSystemMessage(`${name} left the conversation.`);
          }
        }

        if (membershipChanged) {
          this.activeCluster = currentPeerIds;
          this.participants = newParticipants;
          this.updateParticipantsBadge();
          if (typeof this.onClusterChanged === 'function') {
            this.onClusterChanged(this.getActivePeers());
          }
        }
      }
    } else {
      // 0 remote players connected to local player
      if (wasActive) {
        if (this.activeCluster) {
          for (const peerId of this.activeCluster) {
            this.purgePeerMessages(peerId);
          }
        }
        // Cluster DISSOLVES: close/slide-out HUD
        /** @type {PartingContext} */
        const partingContext = {
          x: localOwner.x,
          y: localOwner.y,
          participants: [...this.participants],
          lastMessage: this.lastMessage,
          snippet: this.getSnippet()
        };
        this.hideHUD();
        this.isManuallyHidden = false;
        if (typeof this.onClusterDissolved === 'function') {
          this.onClusterDissolved(partingContext);
        }
        if (typeof this.onClusterChanged === 'function') {
          this.onClusterChanged([]);
        }
        this.activeCluster = null;
        this.participants = [];
        this.clusterActive = false;
        this.updateParticipantsBadge();
        this._emitState();
        if (this.widget && typeof this.widget.setPeers === 'function') {
          this.widget.setPeers([], 0);
          this._ensureSelfMemberChip();
        }
      }
    }

    // Expiration check:
    const checkNow = Date.now();
    for (const [peerId, departureTimestamp] of this.departureTimers.entries()) {
      if (checkNow - departureTimestamp >= this.retentionDuration) {
        this.purgePeerMessages(peerId);
      }
    }
  }

  /**
   * Purges messages sent by a departed peer after retention expiration.
   * @param {string} peerId
   * @returns {void}
   */
  purgePeerMessages(peerId) {
    this.messages = this.messages.filter(m => m.senderId !== peerId);
    if (this.lastMessage && this.lastMessage.senderId === peerId) {
      this.lastMessage = this.messages.length > 0 ? this.messages[this.messages.length - 1] : null;
    }
    if (this.widget && typeof this.widget.burnPeerMessages === 'function') {
      this.widget.burnPeerMessages(peerId);
    }
    if (this.messagesContainer && typeof document !== 'undefined') {
      const toRemove = this.messagesContainer.querySelectorAll(`[data-sender-id="${peerId}"]`);
      toRemove.forEach(el => el.remove());
    }
    this.departureTimers.delete(peerId);
  }

  /**
   * Public API: Cleans up DOM elements and event listeners.
   * @returns {void}
   */
  destroy() {
    if (this.widget && typeof this.widget.destroy === 'function') {
      this.widget.destroy();
    }
    this.widget = null;

    if (this.input && this._boundInputFocus) {
      this.input.removeEventListener('focus', /** @type {EventListener} */ (this._boundInputFocus));
    }
    this._boundInputFocus = null;

    if (this.input && this._boundInputBlur) {
      this.input.removeEventListener('blur', /** @type {EventListener} */ (this._boundInputBlur));
    }
    this._boundInputBlur = null;

    if (this.messagesContainer && this._boundScrollAvoidance) {
      this.messagesContainer.removeEventListener('scroll', this._boundScrollAvoidance);
    }
    this._boundScrollAvoidance = null;

    if (this.messagesContainer && this._boundMessagesPointerDown) {
      this.messagesContainer.removeEventListener('pointerdown', this._boundMessagesPointerDown);
    }
    this._boundMessagesPointerDown = null;

    if (this.messagesContainer && this._boundMessagesPointerUp) {
      this.messagesContainer.removeEventListener('pointerup', this._boundMessagesPointerUp);
    }
    this._boundMessagesPointerUp = null;

    if (this.messagesContainer && this._boundMessagesPointerCancel) {
      this.messagesContainer.removeEventListener('pointercancel', this._boundMessagesPointerCancel);
    }
    this._boundMessagesPointerCancel = null;

    if (this.messagesContainer && this._boundMessagesContextMenu) {
      this.messagesContainer.removeEventListener('contextmenu', this._boundMessagesContextMenu);
    }
    this._boundMessagesContextMenu = null;
    this._pendingCanvasTap = null;

    if (this._blurAvoidanceTimer !== null) {
      clearTimeout(this._blurAvoidanceTimer);
      this._blurAvoidanceTimer = null;
    }

    if (this._focusSettleTimer !== null) {
      clearTimeout(this._focusSettleTimer);
      this._focusSettleTimer = null;
    }

    if (this._messagesObserver) {
      this._messagesObserver.disconnect();
    }
    this._messagesObserver = null;

    if (typeof window !== 'undefined' && this._avoidanceRaf !== null) {
      window.cancelAnimationFrame(this._avoidanceRaf);
    }
    this._avoidanceRaf = null;

    if (typeof window !== 'undefined' && window.visualViewport && this._boundViewportHandler) {
      window.visualViewport.removeEventListener('resize', this._boundViewportHandler);
      window.visualViewport.removeEventListener('scroll', this._boundViewportHandler);
    }
    this._boundViewportHandler = null;
    this.updateViewport = null;

    if (typeof document !== 'undefined' && document.body && document.body.classList) {
      document.body.classList.remove('vdw-chat-keyboard-open');
    }

    this._boundOnToggleClick = null;
    this.toggleBtn = null;

    // Only remove the panel if it is the legacy floating wrapper we created.
    // When mounted into the unified drawer, the drawer owns the container.
    if (this.panel && this.panel.id === 'proximity-chat-panel' && this.panel.parentNode) {
      this.panel.parentNode.removeChild(this.panel);
    }

    this.panel = null;
    this.header = null;
    this.pillsContainer = null;
    this.messagesContainer = null;
    this.inputContainer = null;
    this.input = null;
    this.sendBtn = null;

    this.activeCluster = null;
    this.participants = [];
    this.messages = [];
    this.lastMessage = null;
    this.clusterActive = false;
    this._stateListeners.clear();
    this._chatViewedFn = null;

    if (this.departureTimers) {
      this.departureTimers.clear();
    }
    if (this.playerColors) {
      this.playerColors.clear();
    }
  }
}

export const ProximityChatHUD = ProximityChat;
export const ProximityChatManager = ProximityChat;
export default ProximityChat;
