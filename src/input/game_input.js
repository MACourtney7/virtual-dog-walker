// @ts-check

import {
  PointerAction,
  PET_DISTANCE,
  hitTestPoop,
  hitTestTrashBin,
  resolvePointerAction
} from './pointer_priority.js';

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

    // Ignore game inputs when typing in chat
    const doc = this._getDocument();
    if (doc && typeof doc.getElementById === 'function') {
      const chatInput = doc.getElementById('chat-input');
      const proxInput = doc.getElementById('proximity-chat-input');
      if (doc.activeElement === chatInput || doc.activeElement === proxInput) {
        return;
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
        // Toggle Proximity Group Chat
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        if (game.proximityChat && typeof game.proximityChat.toggleVisibility === 'function') {
          game.proximityChat.toggleVisibility();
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

    // --- Immediate target resolution (no double-click delay) ---
    // Priority + hit-testing live in pointer_priority.js so there is exactly
    // one source of truth:
    //   PICKUP_POOP > DEPOSIT_TRASH (hasPoopBag only) > OWNER_INTERACT > PET_DOG > MOVE
    const immediate = this._resolveImmediateTarget({
      pointerX: e.clientX,
      pointerY: e.clientY,
      onPlayer,
      owner,
      camera,
      game
    });

    if (immediate.action === PointerAction.PICKUP_POOP) {
      this._resetClickState();
      game.pickUpPoop();
      return;
    }

    if (immediate.action === PointerAction.DEPOSIT_TRASH) {
      this._resetClickState();
      game.disposePoopBag();
      return;
    }

    if (immediate.action === PointerAction.PET_DOG) {
      // Immediate interaction supersedes any pending deferred field gesture
      // and resets double-click state so the next field tap is a fresh single.
      this._resetClickState();
      game.petDog();
      owner.setGait('STAND');
      return;
    }

    // OWNER_INTERACT and MOVE fall through to the deferred gesture handling
    // below (avatar brake / field steer, single vs double click).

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
   * Reset deferred/double-click state after an immediate interaction fires.
   */
  _resetClickState() {
    this.cancelPendingGesture();
    this._lastClickTime = 0;
    this._lastClickX = 0;
    this._lastClickY = 0;
  }

  /**
   * Collect candidate poop piles for hit-testing.
   * Prefers the world-space list when the game exposes one, otherwise the
   * single pile already flagged as in-range for the owner.
   * @param {any} game
   * @returns {any[]}
   */
  _collectPoopPiles(game) {
    if (!game) return [];
    const list = Array.isArray(game.poopPiles)
      ? game.poopPiles
      : (Array.isArray(game.poops) ? game.poops : null);
    if (list) return list;
    if (game.activePoopPileNearPlayer) return [game.activePoopPileNearPlayer];
    return [];
  }

  /**
   * Collect candidate trash bins for hit-testing.
   * Prefers the world-space list when the game exposes one, otherwise the
   * single bin already flagged as in-range for the owner.
   * @param {any} game
   * @returns {any[]}
   */
  _collectBins(game) {
    if (!game) return [];
    const list = Array.isArray(game.bins)
      ? game.bins
      : (Array.isArray(game.trashBins) ? game.trashBins : null);
    if (list) return list;
    if (game.activeBinNearPlayer) return [game.activeBinNearPlayer];
    return [];
  }

  /**
   * Resolve the single highest-priority immediate pointer target for a press.
   * All ordering and hit-testing is delegated to pointer_priority.js; this
   * method only gathers the candidates.
   *
   * @param {{
   *   pointerX: number,
   *   pointerY: number,
   *   onPlayer: boolean,
   *   owner: any,
   *   camera: any,
   *   game: any
   * }} input
   * @returns {{ action: string, candidate: any }}
   */
  _resolveImmediateTarget({ pointerX, pointerY, onPlayer, owner, camera, game }) {
    const project = (x, y) => {
      if (!camera || typeof camera.worldToScreen !== 'function') return null;
      const screen = camera.worldToScreen(x, y);
      if (!screen || typeof screen.x !== 'number' || typeof screen.y !== 'number') return null;
      return screen;
    };

    const poopCandidate = hitTestPoop({
      pointerX,
      pointerY,
      poopPiles: this._collectPoopPiles(game),
      ownerX: owner.x,
      ownerY: owner.y,
      project
    });

    const trashCandidate = hitTestTrashBin({
      pointerX,
      pointerY,
      bins: this._collectBins(game),
      ownerX: owner.x,
      ownerY: owner.y,
      project
    });

    let dogCandidate = null;
    const dog = game && game.dog;
    if (dog) {
      // On-leash petting is only allowed while the owner is STAND; otherwise
      // dog clicks must not hijack brake/movement gestures.
      const dogPetAllowed = !owner.isLeashed || owner.gait === 'STAND';
      if (dogPetAllowed) {
        const dogScreen = project(dog.x, dog.y);
        if (dogScreen) {
          const distToDog = Math.hypot(pointerX - dogScreen.x, pointerY - dogScreen.y);
          if (distToDog < PET_DISTANCE) dogCandidate = dog;
        }
      }
    }

    return resolvePointerAction({
      poopCandidate,
      trashCandidate,
      hasPoopBag: !!(game && game.hasPoopBag === true),
      ownerCandidate: onPlayer ? owner : null,
      dogCandidate,
      fallback: null
    });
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
