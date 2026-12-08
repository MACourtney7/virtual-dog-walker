// @ts-check
// Touch Controls - Discrete Pace Controls & Action Buttons

/**
 * @typedef {Object} Vec2
 * @property {number} x
 * @property {number} y
 */

/**
 * @typedef {Object} JoystickVector
 * @property {number} vx
 * @property {number} vy
 * @property {number} angle
 * @property {boolean} active
 * @property {number} distance
 */

/**
 * @typedef {Object} TouchControlsCallbacks
 * @property {(() => void) | null} [onPaceDown]
 * @property {(() => void) | null} [onPaceUp]
 * @property {(() => void) | null} [onThrow]
 * @property {(() => void) | null} [onLeash]
 * @property {(() => void) | null} [onPet]
 * @property {(() => void) | null} [onChat]
 * @property {(() => void) | null} [onWhistle]
 * @property {(() => void) | null} [onPraise]
 * @property {(() => void) | null} [onPickup]
 * @property {(() => void) | null} [onDispose]
 * @property {(() => void) | null} [onWander]
 */

/**
 * @typedef {'pickup' | 'dispose' | null} ContextualAction
 */

export class TouchControls {
  /**
   * @param {TouchControlsCallbacks} [callbacks]
   */
  constructor(callbacks = {}) {
    this.callbacks = {
      onPaceDown: callbacks.onPaceDown || null,
      onPaceUp: callbacks.onPaceUp || null,
      onThrow: callbacks.onThrow || null,
      onLeash: callbacks.onLeash || null,
      onPet: callbacks.onPet || null,
      onChat: callbacks.onChat || null,
      onWhistle: callbacks.onWhistle || null,
      onPraise: callbacks.onPraise || null,
      onPickup: callbacks.onPickup || null,
      onDispose: callbacks.onDispose || null,
      onWander: callbacks.onWander || null
    };

    /** @type {ContextualAction} */
    this.contextualAction = null;
    /** @type {string} */
    this.currentGait = 'STAND';
    /** @type {boolean} */
    this.isLeashed = true;

    /** @type {HTMLElement | null} */
    this.overlay = null;
    /** @type {HTMLElement | null} */
    this.pacePad = null;
    /** @type {HTMLElement | null} */
    this.gaitBadge = null;
    /** @type {HTMLElement | null} */
    this.actionPad = null;

    this.initDOM();
    this.bindEvents();

    // The owner starts leashed, so reflect that initial state on the buttons.
    this.setLeashed(true);
  }

  /**
   * @returns {boolean}
   */
  static isTouchDevice() {
    return (
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0 ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
    );
  }

  /**
   * @returns {void}
   */
  initDOM() {
    const container = document.getElementById('game-container') || document.body;

    // Outer Overlay
    this.overlay = document.createElement('div');
    this.overlay.id = 'touch-controls-overlay';

    // 1. Discrete Pace Controls (Bottom Left)
    this.pacePad = document.createElement('div');
    this.pacePad.id = 'touch-pace-pad';
    this.pacePad.style.cssText = [
      'position: fixed',
      'left: 16px',
      'bottom: 24px',
      'display: flex',
      'align-items: center',
      'gap: 10px',
      'z-index: 1000',
      'touch-action: manipulation',
      'user-select: none',
      '-webkit-user-select: none',
      'pointer-events: auto'
    ].join(';');
    // 1. Action Pad (Bottom Right)
    this.pacePad = null;
    this.gaitBadge = null;
    this.actionPad = document.createElement('div');
    this.actionPad.id = 'touch-action-pad';

    this.actionPad.innerHTML = `
      <button class="touch-action-btn" id="btn-touch-throw" aria-label="Throw Ball">🎾</button>
      <button class="touch-action-btn" id="btn-touch-whistle" aria-label="Whistle / Recall Dog">📯</button>
      <button class="touch-action-btn" id="btn-touch-leash" aria-label="Toggle Leash">🦮</button>
      <button class="touch-action-btn" id="btn-touch-wander" aria-label="Toggle Wander">🧭</button>
    `;

    this.overlay.appendChild(this.actionPad);
    container.appendChild(this.overlay);

    // Initial display toggle based on touch capability
    if (!TouchControls.isTouchDevice()) {
      this.overlay.style.display = 'none';
    }
  }

  /**
   * @returns {void}
   */
  bindEvents() {
    // Action Buttons
    // Deduplication is strictly PER-BUTTON: each button tracks its own
    // pointerHandled flag and lastTrigger timestamp so activations on one
    // button never swallow activations on another.
    /**
     * @param {string} id
     * @param {(() => void) | null | undefined} callback
     * @returns {void}
     */
    const bindButton = (id, callback) => {
      const btn = document.getElementById(id);
      if (!btn) return;

      let pointerHandled = false;
      let lastTrigger = 0;

      const invoke = () => {
        this.vibrate(25);
        if (typeof callback === 'function') {
          callback();
        }
      };

      /**
       * @param {PointerEvent | TouchEvent} e
       * @returns {void}
       */
      const onPointer = (e) => {
        if (btn.classList.contains('is-disabled') || btn.hasAttribute('disabled')) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        e.preventDefault();
        e.stopPropagation();

        pointerHandled = true;

        const now = Date.now();
        if (now - lastTrigger < 200) {
          return;
        }
        lastTrigger = now;
        invoke();
      };

      btn.addEventListener('touchstart', onPointer, { passive: false });
      btn.addEventListener('pointerdown', (e) => {
        // Pointer events fire for both mouse and touch; skip if touch already handled
        if (e.pointerType === 'touch') return;
        onPointer(e);
      });
      btn.addEventListener('click', (e) => {
        // Suppress the synthetic click that follows a pointer/touch activation
        if (pointerHandled) {
          pointerHandled = false;
          return;
        }
        if (e.detail === 0) return;

        if (btn.classList.contains('is-disabled') || btn.hasAttribute('disabled')) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        e.preventDefault();
        e.stopPropagation();

        const now = Date.now();
        if (now - lastTrigger < 200) {
          return;
        }
        lastTrigger = now;
        invoke();
      });
    };

    bindButton('btn-touch-throw', () => this.callbacks.onThrow?.());
    bindButton('btn-touch-whistle', () => {
      // While leashed the whistle button acts as a praise command.
      if (this.isLeashed) {
        if (typeof this.callbacks.onPraise === 'function') {
          this.callbacks.onPraise();
        } else {
          this.callbacks.onWhistle?.();
        }
      } else {
        this.callbacks.onWhistle?.();
      }
    });
    bindButton('btn-touch-leash', () => this.callbacks.onLeash?.());
    bindButton('btn-touch-pet', () => {
      if (this.contextualAction === 'pickup') {
        if (typeof this.callbacks.onPickup === 'function') {
          this.callbacks.onPickup();
        } else {
          this.callbacks.onPet?.();
        }
      } else if (this.contextualAction === 'dispose') {
        if (typeof this.callbacks.onDispose === 'function') {
          this.callbacks.onDispose();
        } else {
          this.callbacks.onPet?.();
        }
      } else {
        this.callbacks.onPet?.();
      }
    });
    bindButton('btn-touch-chat', () => this.callbacks.onChat?.());
    bindButton('btn-touch-wander', () => this.callbacks.onWander?.());
  }

  /**
   * @param {boolean} active
   * @returns {void}
   */
  setWander(active) {
    const btn = document.getElementById('btn-touch-wander');
    if (!btn) return;
    if (active) {
      btn.classList.add('is-active');
      btn.style.boxShadow = '0 0 0 2px #fde047';
      btn.setAttribute('aria-pressed', 'true');
    } else {
      btn.classList.remove('is-active');
      btn.style.boxShadow = '';
      btn.setAttribute('aria-pressed', 'false');
    }
  }

  /**
   * @param {string} gait
   * @returns {void}
   */
  setCurrentGait(gait) {
    this.currentGait = gait || 'STAND';
    if (this.gaitBadge) {
      this.gaitBadge.textContent = this.currentGait;
    }
  }

  /**
   * @param {number} [duration]
   * @returns {void}
   */
  vibrate(duration = 25) {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(duration);
      }
    } catch {
      // Haptic vibration silently ignored if restricted
    }
  }

  /**
   * @param {boolean} isLeashed
   * @returns {void}
   */
  setLeashed(isLeashed) {
    this.isLeashed = Boolean(isLeashed);
    const btn = document.getElementById('btn-touch-leash');
    if (btn) {
      if (isLeashed) {
        btn.textContent = '🦮';
        btn.classList.remove('off-leash');
        btn.setAttribute('aria-label', 'Toggle Leash (Currently On)');
      } else {
        btn.textContent = '🐕';
        btn.classList.add('off-leash');
        btn.setAttribute('aria-label', 'Toggle Leash (Currently Off)');
      }
    }

    // While leashed: whistle button becomes a praise button, and the throw
    // button is disabled (ball cannot be thrown on-leash).
    const whistleBtn = document.getElementById('btn-touch-whistle');
    if (whistleBtn) {
      if (isLeashed) {
        whistleBtn.textContent = '👏';
        whistleBtn.setAttribute('aria-label', 'Praise Dog');
      } else {
        whistleBtn.textContent = '📯';
        whistleBtn.setAttribute('aria-label', 'Whistle / Recall Dog');
      }
    }

    const throwBtn = document.getElementById('btn-touch-throw');
    if (throwBtn) {
      if (isLeashed) {
        throwBtn.classList.add('is-disabled');
        throwBtn.style.opacity = '0.4';
        throwBtn.style.filter = 'grayscale(80%)';
        throwBtn.style.pointerEvents = 'none';
        throwBtn.setAttribute('disabled', 'true');
        throwBtn.setAttribute('aria-disabled', 'true');
      } else {
        throwBtn.classList.remove('is-disabled');
        throwBtn.style.opacity = '';
        throwBtn.style.filter = '';
        throwBtn.style.pointerEvents = '';
        throwBtn.removeAttribute('disabled');
        throwBtn.setAttribute('aria-disabled', 'false');
      }
    }
  }

  /**
   * @param {ContextualAction} action
   * @returns {void}
   */
  setContextualAction(action) {
    if (this.contextualAction === action) return;
    this.contextualAction = action;

    const btn = document.getElementById('btn-touch-pet');
    if (!btn) return;

    btn.classList.remove('contextual-pickup', 'contextual-dispose');

    if (action === 'pickup') {
      btn.textContent = '💩';
      btn.setAttribute('aria-label', 'Pick up dog waste');
      btn.classList.add('contextual-pickup');
    } else if (action === 'dispose') {
      btn.textContent = '🗑️';
      btn.setAttribute('aria-label', 'Dispose waste in bin');
      btn.classList.add('contextual-dispose');
    } else {
      btn.textContent = '❤️';
      btn.setAttribute('aria-label', 'Pet Dog');
    }
  }

  /**
   * @param {boolean} enabled
   * @returns {void}
   */
  setThrowEnabled(enabled) {
    const btn = document.getElementById('btn-touch-throw');
    if (!btn) return;

    if (enabled) {
      btn.classList.remove('is-disabled');
      btn.style.opacity = '';
      btn.style.filter = '';
      btn.style.pointerEvents = '';
      btn.removeAttribute('disabled');
      btn.setAttribute('aria-disabled', 'false');
    } else {
      btn.classList.add('is-disabled');
      btn.style.opacity = '0.45';
      btn.style.filter = 'grayscale(80%)';
      btn.style.pointerEvents = 'none';
      btn.setAttribute('disabled', 'true');
      btn.setAttribute('aria-disabled', 'true');
    }
  }

  /**
   * @returns {JoystickVector}
   */
  getVector() {
    return { vx: 0, vy: 0, angle: 0, active: false, distance: 0 };
  }

  /**
   * @returns {void}
   */
  destroy() {
    if (this.overlay && this.overlay.parentNode) {
      this.overlay.parentNode.removeChild(this.overlay);
    }
  }
}
