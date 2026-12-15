// @ts-check

/**
 * @typedef {Object} GameInputOptions
 * @property {boolean} [autoBind]
 * @property {any} [canvas]
 * @property {any} [keyTarget]
 * @property {() => number} [now]
 * @property {(fn: () => void, ms: number) => any} [setTimeout]
 * @property {(handle: any) => void} [clearTimeout]
 * @property {any} [sound]
 * @property {any} [document]
 */

function defaultNow() {
  if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

/**
 * @param {() => void} fn
 * @param {number} ms
 * @returns {any}
 */
function defaultSetTimeout(fn, ms) {
  if (typeof globalThis !== 'undefined' && typeof globalThis.setTimeout === 'function') {
    return globalThis.setTimeout(fn, ms);
  }
  return null;
}

/** @param {any} handle */
function defaultClearTimeout(handle) {
  if (typeof globalThis !== 'undefined' && typeof globalThis.clearTimeout === 'function') {
    globalThis.clearTimeout(handle);
  }
}

/**
 * Extracted input controller for The Downs.
 *
 * This class owns keyboard, pointer, and canvas gesture wiring that used to
 * live in DownsGame.bindInputs(). It can be constructed headlessly with
 * `{ autoBind: false }` and handlers can be invoked directly in tests.
 */
export class GameInputController {
  /**
   * @param {any} game
   * @param {GameInputOptions} [options]
   */
  constructor(game, options = {}) {
    this.game = game;
    this.options = options || {};

    this.canvas = this.options.canvas !== undefined
      ? this.options.canvas
      : (game && game.canvas ? game.canvas : null);
    this.keyTarget = this.options.keyTarget !== undefined ? this.options.keyTarget : null;
    this._document = this.options.document || null;
    this._sound = this.options.sound || (game && game.sound) || null;

    this._now = typeof this.options.now === 'function' ? this.options.now : defaultNow;
    this._setTimeout = typeof this.options.setTimeout === 'function'
      ? this.options.setTimeout
      : defaultSetTimeout;
    this._clearTimeout = typeof this.options.clearTimeout === 'function'
      ? this.options.clearTimeout
      : defaultClearTimeout;

    this.DOUBLE_CLICK_MS = 280;
    this.DOUBLE_CLICK_PX = 24;

    /** @type {Array<{ target: any, type: string, handler: (event: any) => void, options: any }>} */
    this._listeners = [];
    this._bound = false;

    this._lastClickTime = 0;
    this._lastClickX = 0;
    this._lastClickY = 0;
    this._pendingGesture = null;
    this._pendingGestureTimer = null;

    if (this.options.autoBind !== false) {
      this.bind();
    }
  }

  /**
   * Resolve the document without touching browser globals during construction.
   * @returns {any}
   */
  _getDocument() {
    if (this._document) return this._document;
    if (typeof document !== 'undefined') return document;
    return null;
  }

  /**
   * @returns {any}
   */
  _getSound() {
    if (this._sound) return this._sound;
    if (this.game && this.game.sound) return this.game.sound;
    return null;
  }

  /**
   * @param {any} target
   * @param {string} type
   * @param {(event: any) => void} handler
   * @param {any} [options]
   */
  _addListener(target, type, handler, options) {
    if (!target || typeof target.addEventListener !== 'function') return;
    target.addEventListener(type, handler, options);
    this._listeners.push({ target, type, handler, options });
  }

  bind() {
    if (this._bound) return this;

    const canvas = this.options.canvas !== undefined
      ? this.options.canvas
      : (this.game && this.game.canvas) || null;
    this.canvas = canvas;

    const target = this.keyTarget || (typeof window !== 'undefined' ? window : null);
    this.keyTarget = target;

    const audioHandler = () => this.handleAudioInteraction();

    // Existing behavior: window-level audio unlock and keyboard handling.
    this._addListener(target, 'keydown', (e) => this.handleKeyDown(e));
    this._addListener(target, 'click', audioHandler);
    this._addListener(target, 'touchstart', audioHandler, { passive: true });
    this._addListener(target, 'pointerdown', audioHandler, { passive: true });

    // Existing behavior: canvas-specific context menu suppression and gestures.
    this._addListener(canvas, 'contextmenu', (e) => this.handleContextMenu(e));
    this._addListener(canvas, 'pointerdown', (e) => this.handlePointerDown(e));

    this._bound = true;
    return this;
  }

  destroy() {
    this.cancelPendingGesture();

    for (const entry of this._listeners) {
      if (entry.target && typeof entry.target.removeEventListener === 'function') {
        entry.target.removeEventListener(entry.type, entry.handler, entry.options);
      }
    }
    this._listeners = [];
    this._bound = false;
  }

  _isSetupBlocked() {
    const hud = this.game && this.game.hud;
    if (!hud) return false;
    if (hud.isHomeLocked || hud.isOwnerSetupPending) return true;
    if (typeof hud.canWalkInPark === 'function' && !hud.canWalkInPark()) return true;
    return false;
  }

  cancelPendingGesture() {
    if (this._pendingGestureTimer != null) {
      this._clearTimeout(this._pendingGestureTimer);
      this._pendingGestureTimer = null;
    }
    this._pendingGesture = null;
  }

  handleAudioInteraction() {
    const soundSystem = this._getSound();
    if (soundSystem && typeof soundSystem.unlockAudio === 'function') {
      soundSystem.unlockAudio();
    }
    if (this.game && !this.game.hasInteracted) {
      this.game.hasInteracted = true;
      if (soundSystem && typeof soundSystem.startAmbientBreeze === 'function') {
        soundSystem.startAmbientBreeze();
      }
    }
  }

  /** @param {any} e */
  handleKeyDown(e) {
    this.handleAudioInteraction();

    const game = this.game;
    if (!game) return;

    if (this._isSetupBlocked()) return;

    // Ignore game inputs when typing in chat / inputs / textareas / contentEditable
    const doc = this._getDocument();
    if (doc) {
      const active = doc.activeElement;
      if (active) {
        const tag = active.tagName ? String(active.tagName).toUpperCase() : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || active.isContentEditable) {
          return;
        }
      }
      if (typeof doc.getElementById === 'function') {
        const chatInput = doc.getElementById('chat-input');
        const proxInput = doc.getElementById('proximity-chat-input');
        const custName = doc.getElementById('cust-name');
        if (doc.activeElement === chatInput || doc.activeElement === proxInput || doc.activeElement === custName) {
          return;
        }
      }
    }

    const code = e && e.code;

    // Enable-only wander mode. Never toggles off via KeyW.
    if (code === 'KeyW') {
      if (game.owner && !game.owner.wanderMode) {
        game.owner.wanderMode = true;
        game.owner.wanderBaseHeading = game.owner.angle;
        game.owner.wanderPhase = 0;
      }
      if (e && typeof e.preventDefault === 'function') e.preventDefault();
      return;
    }

    switch (code) {
      case 'KeyQ':
        // Toggle Leash
        game.toggleLeash();
        break;

      case 'KeyR':
        // On-leash: praise the dog in-stride. Off-leash: whistle recall.
        if (game.owner && game.owner.isLeashed) {
          game.praiseDog();
        } else {
          game.whistleDog();
        }
        break;

      case 'KeyC':
        // Open the drawer to the Chat pane (no auto-open; explicit user action).
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        if (game.hud && typeof game.hud.openToChat === 'function') {
          game.hud.openToChat();
        } else if (game.proximityChat && typeof game.proximityChat.toggleVisibility === 'function') {
          game.proximityChat.toggleVisibility();
        }
        break;

      case 'Escape':
        // Collapse the drawer. Respects isHomeLocked (HUD no-ops when locked).
        if (game.hud && typeof game.hud.collapse === 'function') {
          game.hud.collapse();
        }
        break;

      case 'KeyE':
        // Reserved / inert (contextual interactions now via canvas click)
        break;

      case 'Enter': {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        if (game.proximityChat && game.proximityChat.isClusterActive()) {
          const proximInput = doc && typeof doc.getElementById === 'function'
            ? doc.getElementById('proximity-chat-input')
            : null;
          if (proximInput) {
            proximInput.focus();
            break;
          }
        }
        game.hud.toggleChatInput();
        break;
      }
    }
  }

  /** @param {any} e */
  handleContextMenu(e) {
    if (e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }
  }

  /**
   * Public pointerdown entry point. Delegates to the canvas gesture handler.
   * @param {any} e
   */
  handlePointerDown(e) {
    return this.handleCanvasPointerDown(e);
  }

  /** @param {any} e */
  handleCanvasPointerDown(e) {
    this.handleAudioInteraction();

    // Only handle if directly clicking/tapping the game canvas.
    // Allow synthetic test events that omit target.
    if (e && e.target !== undefined && e.target !== this.canvas) return;

    const game = this.game;
    const owner = game && game.owner;
    const camera = game && game.camera;
    if (!game || !owner || !camera) return;

    if (this._isSetupBlocked()) {
      this.cancelPendingGesture();
      return;
    }

    // Right-click: throw ball toward world coordinate without changing gait
    if (e.button === 2) {
      if (typeof e.preventDefault === 'function') e.preventDefault();
      const worldTarget = camera.screenToWorld(e.clientX, e.clientY);
      const dx = worldTarget.x - owner.x;
      const dy = worldTarget.y - owner.y;
      const dist = Math.hypot(dx, dy);
      let dirX;
      let dirY;
      if (dist > 0.001) {
        dirX = dx / dist;
        dirY = dy / dist;
      } else {
        // Degenerate: click landed on the owner; throw along current facing
        dirX = Math.cos(owner.angle);
        dirY = Math.sin(owner.angle);
      }
      game.throwBallAt(worldTarget.x, worldTarget.y, dirX, dirY);
      return;
    }

    // Only left-click / primary pointer
    if (e.button !== undefined && e.button !== 0) return;

    // Immediate wander-mode cancellation on the very first primary press.
    const nowMs = this._now();
    if (game._isPinching || (game._pinchCooldownUntil && nowMs < game._pinchCooldownUntil)) {
      this.cancelPendingGesture();
      return;
    }

    if (owner && owner.wanderMode) {
      owner.wanderMode = false;
    }

    // --- Avatar click -> brake gesture ---
    // Detect clicks on the player avatar body. A standing avatar is an
    // explicit no-op for locomotion. A moving avatar is routed through the
    // deferred `captured.type = 'brake'` path below so single/double click
    // semantics are handled uniformly by _resolveCapturedPress().
    const avatarWorld = camera.screenToWorld(e.clientX, e.clientY);
    const OwnerClass = owner && owner.constructor ? owner.constructor : null;
    const hitRadius = OwnerClass && typeof OwnerClass.PLAYER_HIT_RADIUS === 'number'
      ? OwnerClass.PLAYER_HIT_RADIUS
      : 26;
    const avatarDistSq = (avatarWorld.x - owner.x) ** 2 + (avatarWorld.y - owner.y) ** 2;
    const onPlayer = avatarDistSq < (hitRadius * hitRadius) ||
      (typeof owner.isPointOnPlayer === 'function' &&
        owner.isPointOnPlayer(avatarWorld.x, avatarWorld.y));

    if (onPlayer && owner.gait === 'STAND') {
      // Standing avatar: no brake, no gait change. Cancel any pending
      // deferred gesture so it cannot fire later.
      if (owner.wanderMode) owner.wanderMode = false;
      this.cancelPendingGesture();
      this._lastClickTime = 0;
      this._lastClickX = 0;
      this._lastClickY = 0;
      return;
    }

    // --- Immediate hits (no double-click delay) ---

    // 1. Companion dog
    // On-leash petting is only allowed while the owner is STAND; otherwise
    // dog clicks must not hijack brake/movement gestures.
    if (game.dog) {
      const dogScreen = camera.worldToScreen(game.dog.x, game.dog.y);
      const distToDog = Math.hypot(e.clientX - dogScreen.x, e.clientY - dogScreen.y);
      const dogPetAllowed = !owner.isLeashed || owner.gait === 'STAND';
      if (distToDog < 48 && dogPetAllowed) {
        // Immediate interaction supersedes any pending deferred field gesture
        // and resets double-click state so the next field tap is a fresh single.
        this.cancelPendingGesture();
        this._lastClickTime = 0;
        this._lastClickX = 0;
        this._lastClickY = 0;
        game.petDog();
        owner.setGait('STAND');
        return;
      }
    }

    // 2. Poop pile
    if (game.activePoopPileNearPlayer) {
      const poopScreen = camera.worldToScreen(
        game.activePoopPileNearPlayer.x,
        game.activePoopPileNearPlayer.y
      );
      const distToPoopScreen = Math.hypot(e.clientX - poopScreen.x, e.clientY - poopScreen.y);
      if (distToPoopScreen < 40) {
        this.cancelPendingGesture();
        this._lastClickTime = 0;
        this._lastClickX = 0;
        this._lastClickY = 0;
        game.pickUpPoop();
        return;
      }
    }

    // 3. Dog bin
    if (game.activeBinNearPlayer && game.hasPoopBag) {
      const binScreen = camera.worldToScreen(
        game.activeBinNearPlayer.x,
        game.activeBinNearPlayer.y
      );
      const distToBinScreen = Math.hypot(e.clientX - binScreen.x, e.clientY - binScreen.y);
      if (distToBinScreen < 44) {
        this.cancelPendingGesture();
        this._lastClickTime = 0;
        this._lastClickX = 0;
        this._lastClickY = 0;
        game.disposePoopBag();
        return;
      }
    }

    // --- Deferred gestures (single vs double click) ---
    // Capture hit type + heading AT PRESS TIME so the owner's later movement
    // does not change what the press meant.
    const worldTarget = camera.screenToWorld(e.clientX, e.clientY);
    const isBrake = owner.gait !== 'STAND' && (
      onPlayer ||
      (typeof owner.isPointOnRearBrakeArc === 'function' &&
        owner.isPointOnRearBrakeArc(worldTarget.x, worldTarget.y))
    );

    // Avatar click or rear-brake-arc click cancels wander mode immediately.
    if (isBrake && owner.wanderMode) {
      owner.wanderMode = false;
    }

    const captured = {
      type: isBrake ? 'brake' : 'field',
      heading: Math.atan2(worldTarget.y - owner.y, worldTarget.x - owner.x),
      gaitAtPress: owner.gait,
      worldX: worldTarget.x,
      worldY: worldTarget.y
    };

    const now = this._now();
    const dtSinceLast = now - (this._lastClickTime || 0);
    const distSinceLast = Math.hypot(
      e.clientX - (this._lastClickX || 0),
      e.clientY - (this._lastClickY || 0)
    );
    const isDouble = dtSinceLast < this.DOUBLE_CLICK_MS && distSinceLast <= this.DOUBLE_CLICK_PX;

    this._lastClickTime = now;
    this._lastClickX = e.clientX;
    this._lastClickY = e.clientY;

    if (isDouble) {
      // Cancel any pending single-click gesture
      this.cancelPendingGesture();
      this._resolveCapturedPress(captured, true);
    } else {
      // Not a double press: flush any pending single gesture immediately
      // BEFORE scheduling this new one.
      if (this._pendingGestureTimer != null) {
        this._clearTimeout(this._pendingGestureTimer);
        this._pendingGestureTimer = null;
        const pending = this._pendingGesture;
        this._pendingGesture = null;
        if (pending) this._resolveCapturedPress(pending, false);
      }

      this._pendingGesture = captured;
      this._pendingGestureTimer = this._setTimeout(() => {
        this._pendingGestureTimer = null;
        const pending = this._pendingGesture;
        this._pendingGesture = null;
        if (pending) this._resolveCapturedPress(pending, false);
      }, this.DOUBLE_CLICK_MS);
    }
  }

  /**
   * @param {any} captured
   * @param {boolean} isDouble
   */
  _resolveCapturedPress(captured, isDouble) {
    if (!captured) return;

    const game = this.game;
    const owner = game && game.owner;
    if (!game || !owner) return;

    if (captured.type === 'brake') {
      // Any brake gesture cancels wander mode.
      if (owner.wanderMode) owner.wanderMode = false;
      // Brake-light feedback pulse on any brake gesture
      if (typeof owner.triggerBrakeLight === 'function') {
        const brakeNow = this._now();
        owner.triggerBrakeLight(brakeNow);
      }
      if (isDouble) {
        owner.setGait('STAND');
        return;
      }
      // Deferred single brake: if the owner has already stopped in the
      // interim (boundary collision, petting, etc.) do not restart motion.
      if (owner.gait === 'STAND') return;
      // Step down exactly one level relative to the gait captured at press
      // time, so a JOG that expired to WALK during the 280ms window does
      // not over-brake.
      const gaitAtPress = captured.gaitAtPress;
      if (gaitAtPress === 'JOG') {
        owner.setGait('WALK');
      } else if (gaitAtPress === 'WALK') {
        owner.setGait('STROLL');
      } else if (gaitAtPress === 'STROLL') {
        owner.setGait('STAND');
      } else {
        owner.stepGait(-1);
      }
      return;
    }

    // Field press
    const heading = captured.heading;
    if (typeof heading !== 'number' || !isFinite(heading)) return;

    // Any pointer steering (single or double) cancels wander mode.
    if (owner.wanderMode) owner.wanderMode = false;

    const gaitAtPress = captured.gaitAtPress;
    owner.setTargetHeading(heading);

    const now = this._now();
    const worldX = captured.worldX;
    const worldY = captured.worldY;

    // Unified single 'x' reticle for both single and double field presses.
    // Double-click replaces any prior marker so exactly ONE reticle renders.
    game.clickFeedback = [{
      kind: 'steer-single',
      worldX,
      worldY,
      startedAt: now,
      durationMs: 400,
      glyph: 'x',
      color: '#ffffff'
    }];

    if (isDouble) {
      if (gaitAtPress === 'STAND') {
        owner.setGait('STROLL');
      } else if (gaitAtPress === 'STROLL') {
        owner.setGait('WALK');
      } else if (gaitAtPress === 'WALK') {
        owner.setGait('JOG');
      }
    } else {
      if (gaitAtPress === 'STAND') {
        owner.setGait('STROLL');
      }
    }
  }

  /** @param {any} e */
  onKeyDown(e) {
    this.handleKeyDown(e);
  }

  /** @param {any} e */
  onCanvasPointerDown(e) {
    this.handleCanvasPointerDown(e);
  }

  /** @param {any} e */
  onPointerDown(e) {
    this.handlePointerDown(e);
  }

  /** @param {any} e */
  onContextMenu(e) {
    this.handleContextMenu(e);
  }

  onAudioInteraction() {
    this.handleAudioInteraction();
  }
}

export default GameInputController;
