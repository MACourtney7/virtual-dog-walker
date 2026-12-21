// @ts-check
// The Downs: Social Dog Walking Sandbox - Main Orchestrator

import { Field, Camera } from './world/field.js';
import { Owner } from './entities/owner.js';
import { CompanionDog, CoatPreset, DogState } from './entities/companion_dog.js';
import { TennisBall } from './entities/toy.js';
import { NetworkManager } from './net/network.js';
import { Protocol } from './net/protocol.js';
import { GameNetBridge } from './net/game_net_bridge.js';
import { SocialHUD } from './ui/social_hud.js';
import './ui/home_sanctuary.js';
import './ui/home_feeding.js';
import { DogStateStore } from './state/dog_state_store.js';
import './ui/home_hunger_animator.js';
import { sound } from './systems/audio.js';
import { TouchControls } from './ui/touch_controls.js';
import { ProximityChat } from './ui/proximity_chat.js';
import { NavigationArrow } from './ui/navigation_arrow.js';
import { NpcManager } from './world/npc_manager.js';
import { weatherClient } from './systems/weather.js';
import { environmentSystem } from './world/environment.js';
import { applyCoastalShallowWaterInteraction } from './systems/coastalWater.js';
import { GameInputController } from './input/game_input.js';
import { computeWheelZoom } from './engine/sim_helpers.js';

/**
 * @typedef {import('./world/field.js').Field} FieldType
 * @typedef {import('./world/field.js').Camera} CameraType
 * @typedef {import('./entities/owner.js').Owner} OwnerType
 * @typedef {import('./entities/companion_dog.js').CompanionDog} CompanionDogType
 * @typedef {import('./entities/toy.js').TennisBall} TennisBallType
 * @typedef {import('./ui/social_hud.js').SocialHUD} SocialHUDType
 * @typedef {import('./net/network.js').NetworkManager} NetworkManagerType
 * @typedef {import('./net/game_net_bridge.js').GameNetBridge} GameNetBridgeType
 * @typedef {import('./ui/proximity_chat.js').ProximityChat} ProximityChatType
 * @typedef {import('./ui/touch_controls.js').TouchControls} TouchControlsType
 * @typedef {import('./ui/navigation_arrow.js').NavigationArrow} NavigationArrowType
 * @typedef {import('./input/game_input.js').GameInputController} GameInputControllerType
 * @typedef {import('./state/dog_state_store.js').DogStateStore} DogStateStoreType
 * @typedef {import('./entities/npc.js').ParkNPC} ParkNPCType
 * @typedef {import('./world/npc_manager.js').NpcManager} NpcManagerType
 * @typedef {import('./world/environment.js').EnvironmentSystem} EnvironmentSystemType
 * @typedef {import('./systems/weather.js').WeatherClient} WeatherClientType
 */

/**
 * Minimal structural shape of a poop pile used for proximity tracking.
 * @typedef {Object} PoopPileLike
 * @property {number} x
 * @property {number} y
 * @property {string} [id]
 */

/**
 * Minimal structural shape of a dog bin used for proximity tracking.
 * @typedef {Object} BinLike
 * @property {number} x
 * @property {number} y
 */

/**
 * Click feedback reticle marker.
 * @typedef {Object} ClickFeedbackMarker
 * @property {number} worldX
 * @property {number} worldY
 * @property {number} startedAt
 * @property {number} durationMs
 * @property {string} color
 */

export class DownsGame {
  constructor() {
    this.canvas = /** @type {HTMLCanvasElement | null} */ (document.getElementById('game-canvas'));
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;

    // World & Viewport
    /** @type {FieldType} */
    this.field = new Field(3200, 2400);
    /** @type {CameraType} */
    this.camera = new Camera(
      typeof window !== 'undefined' ? window.innerWidth : 1280,
      typeof window !== 'undefined' ? window.innerHeight : 720,
      this.field.width,
      this.field.height
    );

    // Local Entities
    const startX = 1350;
    const startY = 1000;
    /** @type {OwnerType} */
    this.owner = new Owner(startX, startY, 'Walker', true);
    /** @type {CompanionDogType} */
    this.dog = new CompanionDog(startX + 40, startY + 20, /** @type {any} */ (this.owner), CoatPreset.CHOCOLATE_TAN);
    // Wire the owner -> dog back-reference so Owner.update() can resolve the
    // leash dog (taut-limit stop, leash clamping).
    this.owner.dog = this.dog;
    this.ball = new TennisBall(startX + 20, startY + 20);
    this.ball.inOwnerPossession = true;
    /** @type {boolean} */
    this._ballWasCarriedByMe = false;

    this.camera.follow(this.owner);

    // Wire the physical screen viewport (Camera) into the entities so the
    // CompanionDog can bound itself to the visible screen perimeter when
    // off-leash.
    /** @type {any} */ (this.owner).camera = this.camera;
    this.dog.camera = this.camera;

    /** @type {any} */
    this.sound = null;

    // Zone Warping State
    this.currentZoneId = 'the-downs';
    this.warpCooldown = 0;
    this.warpFadeAlpha = 0;

    // Ambient Park NPCs (Networked & Solo Pool)
    /** @type {Map<string, ParkNPCType>} */
    this.npcs = new Map();

    // Remote Players (peerId -> { owner: Owner, dog: CompanionDog })
    /** @type {Map<string, { owner: OwnerType, dog: CompanionDogType, hasDog?: boolean }>} */
    this.remotePlayers = new Map();

    // Networking
    /** @type {NetworkManagerType} */
    this.net = new NetworkManager();

    // Ambient NPC lifecycle manager (owns spawn/prune/local-spawner logic).
    // Shares the same `this.npcs` Map instance so external references stay valid.
    this.npcManager = new NpcManager({ net: this.net, npcs: this.npcs });

    // Shared dog state store (hunger timer) + periodic hungry animator.
    // Published globally so the home view modules can resolve the same
    // instance without a hard import cycle.
    this.dogStateStore = new DogStateStore();
    if (typeof window !== 'undefined') {
      /** @type {any} */ (window).__vdwDogStateStore = this.dogStateStore;
    }
    // Wire the shared store into the dog so it can reflect hunger state.
    // The home-view hungry animator is owned by HomeSanctuary's lifecycle.
    if (this.dog && typeof this.dog.setDogStateStore === 'function') {
      this.dog.setDogStateStore(this.dogStateStore);
    }

    // UI HUD
    /** @type {SocialHUDType} */
    this.hud = new SocialHUD(this.net, this.owner, this.dog, CoatPreset);

    // Directional Navigation Compass Arrow & Waste Management State
    /** @type {NavigationArrowType} */
    this.navArrow = new NavigationArrow();
    this.hasPoopBag = false;
    /** @type {PoopPileLike | null} */
    this.activePoopPileNearPlayer = null;
    /** @type {BinLike | null} */
    this.activeBinNearPlayer = null;

    // Dog Stray Run-Off and Waste Drop Event Callbacks
    /** @param {any} dog */
    this.dog.onStrayTriggered = (dog) => {
      this.hud.showToast(`${this.dog.name || 'Your dog'} ran off! Check the compass arrow 🐕`);
      this.navArrow.setTarget(dog.x, dog.y, 'DOG', 'Find your dog!', '#f59e0b');
    };

    /** @param {any} _dog */
    this.dog.onStrayResolved = (_dog) => {
      if (this.navArrow.target && this.navArrow.target.type === 'DOG') {
        this.navArrow.clearTarget();
      }
      this.hud.showToast(`Reunited with ${this.dog.name || 'your dog'}! ❤️`);
    };

    /**
     * @param {any} dog
     * @param {any} poopPile
     */
    this.dog.onPoopDropped = (dog, poopPile) => {
      if (this.field && typeof this.field.addPoopPile === 'function') {
        this.field.addPoopPile(poopPile);
      }
      if (this.net && typeof this.net.broadcast === 'function' && poopPile) {
        this.net.broadcast({
          type: 'POOP_DROPPED',
          id: poopPile.id,
          x: poopPile.x,
          y: poopPile.y,
        });
      }
      this.hud.showToast(`${this.dog.name || 'Your dog'} did a poop! Please pick it up 🟤`);
    };

    /** @param {any} stick */
    /** @type {any} */ (this.dog).onStickPickup = (/** @type {any} */ stick) => {
      if (this.net && typeof this.net.broadcast === 'function' && stick?.id) {
        this.net.broadcast({ type: 'STICK_PICKUP', id: stick.id });
      }
    };

    /** @param {any} stick */
    /** @type {any} */ (this.dog).onStickDrop = (/** @type {any} */ stick) => {
      if (this.net && typeof this.net.broadcast === 'function' && stick?.id) {
        this.net.broadcast({ type: 'STICK_DROP', id: stick.id, x: stick.x, y: stick.y });
      }
    };

    // Proximity Chat HUD & Dynamic Spatial Clustering
    this.proximityChat = new ProximityChat({
      radius: 200,
      joinRadius: 160,
      container: document.getElementById('drawer-chat-pane') ?? undefined,
      onSendMessage: (text, clusterPeerIds, messageUuid) => {
        const peers = clusterPeerIds || this.proximityChat.getActivePeers();
        if (this.net && typeof this.net.sendProximityChat === 'function') {
          this.net.sendProximityChat(text, peers, messageUuid);
        } else if (this.net && typeof this.net.broadcast === 'function') {
          if (typeof Protocol.createProximityChat === 'function') {
            this.net.broadcast(Protocol.createProximityChat(
              this.net.peerId,
              this.owner.name,
              text,
              this.owner.x,
              this.owner.y,
              peers
            ));
          } else if (typeof Protocol.createChatMessage === 'function') {
            this.net.broadcast(Protocol.createChatMessage(this.net.peerId, text));
          }
        }
        if (sound && typeof /** @type {any} */ (sound).playChatChime === 'function') {
          /** @type {any} */ (sound).playChatChime();
        } else if (sound && typeof /** @type {any} */ (sound).playChat === 'function') {
          /** @type {any} */ (sound).playChat();
        }
      },
      onClusterChanged: (activePeerIds) => {
        if (this.net && typeof this.net.syncProximityCluster === 'function') {
          this.net.syncProximityCluster(activePeerIds);
        }
      },
      onClusterDissolved: (_partingContext) => {
        // Parting no longer drops turf markers
        if (this.hud && typeof this.hud.showToast === 'function') {
          this.hud.showToast('💬 Conversation ended.');
        }
      }
    });

    if (this.proximityChat) {
      this.proximityChat.onBurnMessage = (uuid) => this.net && this.net.burnProximityMessage(uuid);
    }

    this.hud.proximityChat = this.proximityChat;

    // Wire ProximityChat state -> HUD glow, and HUD chat-viewed -> clearUnread.
    // HUD stays agnostic of ProximityChat; we bridge via callbacks here.
    if (this.proximityChat && this.hud) {
      this.proximityChat.onStateChange(({ clusterActive, unreadCount }) => {
        if (this.hud && typeof this.hud.setChatGlow === 'function') {
          this.hud.setChatGlow({ clusterActive, unreadCount });
        }
      });
      if (typeof this.proximityChat.setChatViewedFn === 'function' && typeof this.hud.isChatViewed === 'function') {
        this.proximityChat.setChatViewedFn(() => this.hud.isChatViewed());
      }
      if (typeof this.hud.onChatViewed === 'function') {
        this.hud.onChatViewed(() => {
          if (this.proximityChat && typeof this.proximityChat.clearUnread === 'function') {
            this.proximityChat.clearUnread();
          }
          if (this.hud && typeof this.hud.setChatGlow === 'function') {
            this.hud.setChatGlow({
              clusterActive: Boolean(this.proximityChat && this.proximityChat.clusterActive),
              unreadCount: 0
            });
          }
        });
      }
    }

    // Touch Controls
    this.touchControls = new TouchControls({
      onPaceDown: () => this.owner.stepGait(-1),
      onPaceUp: () => this.owner.stepGait(+1),
      onThrow: () => this.throwBall(),
      onLeash: () => this.toggleLeash(),
      onWhistle: () => this.whistleDog(),
      onPraise: () => this.praiseDog(),
      onPet: () => this.petDog(),
      onPickup: () => this.pickUpPoop(),
      onDispose: () => this.disposePoopBag(),
      onWander: () => {
        if (!this.owner) return;
        if (this.owner.wanderMode) {
          this.owner.wanderMode = false;
        } else {
          this.owner.wanderMode = true;
          this.owner.wanderBaseHeading = this.owner.angle;
          this.owner.wanderPhase = 0;
        }
        this.touchControls?.setWander?.(Boolean(this.owner.wanderMode));
      },
      onChat: () => {
        if (this.proximityChat && this.proximityChat.isClusterActive()) {
          const proxInput = document.getElementById('proximity-chat-input');
          if (proxInput) {
            proxInput.focus();
            return;
          }
        }
        this.hud.toggleChatInput();
      }
    });

    // Audio tracking
    this.hasInteracted = false;
    this.lastFootstepTime = 0;

    // Click feedback markers (unified single 'x' reticle)
    /** @type {ClickFeedbackMarker[]} */
    this.clickFeedback = [];

    // Environment & Weather Systems
    this.weatherClient = weatherClient;
    this.environment = environmentSystem;
    this.field.environment = this.environment;
    this.weatherClient.startAutoRefresh();
    this.weatherClient.addListener((weather) => {
      sound.setWeather(weather);
    });
    // Initial sync:
    sound.setWeather(this.weatherClient.getWeather());
    this.weatherClient.fetchWeather().catch(() => {});

    // Loop Timing
    this.lastTime = typeof performance !== 'undefined' ? performance.now() : Date.now();

    // Guard flag for document-level pinch-zoom listeners (set in initCanvas)
    this._docPinchZoomBound = false;

    this.initCanvas();
    this.bindInputs();
    this.initVersionPoller();

    // Multiplayer wiring is delegated to GameNetBridge. The bridge owns the
    // net event handlers, remote-peer interpolation, and NPC spawn callbacks.
    this.netBridge = new GameNetBridge({
      net: this.net,
      owner: this.owner,
      dog: this.dog,
      ball: this.ball,
      field: this.field,
      hud: this.hud,
      proximityChat: this.proximityChat,
      remotePlayers: this.remotePlayers,
      sound: this.sound,
      onNpcSpawn: (data) => this.handleNpcSpawn(data),
      onNpcDespawn: (id) => this.removeNpc(id),
      onNpcSnapshot: (snapshotNpcs, serverTime) => this.handleNpcSnapshot(snapshotNpcs, serverTime),
    });
    this.netBridge.init();

    if (!this.isNetworkConnecting()) {
      this.updateLocalSpawner(0);
    }

    // Start 60fps loop
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame((t) => this.gameLoop(t));
    }
  }

  /**
   * Polls /version.json on startup, visibilitychange, and every 5 minutes
   * to auto-reload stale tabs when a new version is deployed.
   * @returns {void}
   */
  initVersionPoller() {
    if (this._versionPollerStarted) return;
    this._versionPollerStarted = true;
    if (typeof window === 'undefined' || typeof fetch !== 'function') return;
    /** @type {string | null} */
    this.runningVersion = null;

    const checkVersion = async () => {
      try {
        const res = await fetch('/version.json', { cache: 'no-store' });
        if (!res || !res.ok) return;
        const data = await res.json();
        const latestVersion = data && typeof data.version === 'string' ? data.version.trim() : '';
        if (!latestVersion) return;

        if (!this.runningVersion) {
          this.runningVersion = latestVersion;
          return;
        }

        if (latestVersion !== this.runningVersion) {
          try {
            if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('vdw_reloaded_version') === latestVersion) {
              return;
            }
            if (typeof sessionStorage !== 'undefined') {
              sessionStorage.setItem('vdw_reloaded_version', latestVersion);
            }
          } catch {
            // Ignore storage errors
          }
          try { this.net?.broadcastLeave?.(); } catch {}
          if (this.hud && typeof this.hud.showToast === 'function') {
            this.hud.showToast(`Updating to ${latestVersion}...`);
          }
          window.location.reload();
        }
      } catch {
        // Ignore offline/local dev fetch failures
      }
    };

    checkVersion();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          checkVersion();
        }
      });
    }
    setInterval(checkVersion, 5 * 60 * 1000);
  }

  initCanvas() {
    const resize = () => {
      const isKeyboardOpen = typeof document !== 'undefined'
        && Boolean(document.body && document.body.classList && document.body.classList.contains('vdw-chat-keyboard-open'));
      const width = window.visualViewport ? window.visualViewport.width : (typeof window !== 'undefined' ? window.innerWidth : 1280);
      const innerH = typeof window !== 'undefined' ? window.innerHeight : 720;
      const vvH = window.visualViewport ? window.visualViewport.height : innerH;
      // Only shrink the canvas backing buffer to visualViewport.height when the
      // mobile chat keyboard is open. On iOS Safari with the floating URL pill,
      // visualViewport.height can stop a few pixels short of 100dvh and expose
      // the container background beneath the canvas.
      const height = isKeyboardOpen ? vvH : Math.max(innerH, vvH);
      const dpr = Math.min(typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1, 3.0);
      this.dpr = dpr;

      if (this.canvas) {
        this.canvas.width = Math.round(width * dpr);
        this.canvas.height = Math.round(height * dpr);
        this.canvas.style.width = `${width}px`;
        // Let CSS control the display height so full-bleed (100dvh) and
        // keyboard-open (--vdw-viewport-height) switch immediately without
        // inline styles overriding the stylesheet.
        this.canvas.style.height = '';
      }

      let zoom = 1.0;
      const isCoarsePointer = typeof window !== 'undefined'
        && typeof window.matchMedia === 'function'
        && window.matchMedia('(pointer: coarse)').matches;
      if (this._hasPinchZoomed && typeof this.camera.zoom === 'number') {
        zoom = this.camera.zoom;
      } else if (isCoarsePointer || width < 480) {
        // Responsive small-viewport zoom only for touch devices or very narrow
        // viewports. Fine-pointer desktop resizing keeps zoom at 1.0 so the
        // world never snaps in/out across the 600px / 900px breakpoints.
        if (width < 600) {
          zoom = Math.max(0.75, Math.min(0.85, 0.75 + (width / 600) * 0.10));
        } else if (width < 900) {
          zoom = 0.88;
        } else {
          zoom = 1.0;
        }
      } else {
        zoom = 1.0;
      }

      this.camera.resize(width, height, zoom);
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', resize);
      window.addEventListener('orientationchange', () => setTimeout(resize, 100));
      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', resize);
      }
    }
    resize();

    if (this.canvas && typeof this.canvas.addEventListener === 'function') {
      let pinchStartDist = 0;
      let pinchStartZoom = 1.0;
      /** @param {TouchList} touches */
      const getTouchDist = (touches) => Math.hypot(
        touches[0].clientX - touches[1].clientX,
        touches[0].clientY - touches[1].clientY
      );

      this.canvas.addEventListener('touchstart', (e) => {
        if (e.touches && e.touches.length >= 2) {
          this._isPinching = true;
          this._pinchCooldownUntil = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + 300;
          this.inputController?.cancelPendingGesture();
          pinchStartDist = Math.max(1, getTouchDist(e.touches));
          pinchStartZoom = (typeof this.camera.zoom === 'number' && this.camera.zoom > 0) ? this.camera.zoom : 1.0;
        }
      }, { passive: true });

      this.canvas.addEventListener('touchmove', (e) => {
        if (this._isPinching && e.touches && e.touches.length >= 2) {
          e.preventDefault();
          const dist = getTouchDist(e.touches);
          const nextZoom = Math.max(0.5, Math.min(2.0, pinchStartZoom * (dist / pinchStartDist)));
          this.camera.zoom = nextZoom;
          this._hasPinchZoomed = true;
        }
      }, { passive: false });

      const endPinch = (/** @type {TouchEvent} */ e) => {
        if (this._isPinching && (!e.touches || e.touches.length < 2)) {
          this._isPinching = false;
          this._pinchCooldownUntil = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + 250;
        }
      };
      this.canvas.addEventListener('touchend', endPinch, { passive: true });
      this.canvas.addEventListener('touchcancel', endPinch, { passive: true });

      const isSetupActive = () => typeof document !== 'undefined'
        && Boolean(document.body && document.body.classList && document.body.classList.contains('vdw-setup-active'));

      this.canvas.addEventListener('wheel', (/** @type {WheelEvent} */ e) => {
        if (isSetupActive()) return;
        if (!e || typeof e.deltaY !== 'number' || !Number.isFinite(e.deltaY) || e.deltaY === 0) return;
        if (e.ctrlKey) return;
        e.preventDefault();
        const nextZoom = computeWheelZoom(this.camera.zoom, e.deltaY, e.deltaMode || 0, false);
        this.camera.zoom = nextZoom;
        this._hasPinchZoomed = true;
      }, { passive: false });
    }

    // Trackpad pinch (wheel with ctrlKey) and Safari gesture events are
    // captured globally on document so pinching over HUD bars, drawers, or
    // menus never triggers native browser page zoom.
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function' && !this._docPinchZoomBound) {
      this._docPinchZoomBound = true;
      const isSetupActive = () => typeof document !== 'undefined'
        && Boolean(document.body && document.body.classList && document.body.classList.contains('vdw-setup-active'));

      document.addEventListener('wheel', (/** @type {WheelEvent} */ e) => {
        if (!e || !e.ctrlKey) return;
        e.preventDefault();
        if (isSetupActive()) return;
        if (typeof e.deltaY !== 'number' || !Number.isFinite(e.deltaY) || e.deltaY === 0) return;
        const nextZoom = computeWheelZoom(this.camera.zoom, e.deltaY, e.deltaMode || 0, true);
        this.camera.zoom = nextZoom;
        this._hasPinchZoomed = true;
      }, { passive: false });

      let gestureStartZoom = 1.0;
      document.addEventListener('gesturestart', (/** @type {any} */ e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        if (isSetupActive()) return;
        gestureStartZoom = (typeof this.camera.zoom === 'number' && this.camera.zoom > 0) ? this.camera.zoom : 1.0;
      }, { passive: false });
      document.addEventListener('gesturechange', (/** @type {any} */ e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        if (isSetupActive()) return;
        const scale = (e && typeof e.scale === 'number' && e.scale > 0) ? e.scale : 1.0;
        this.camera.zoom = Math.max(0.5, Math.min(2.0, gestureStartZoom * scale));
        this._hasPinchZoomed = true;
      }, { passive: false });
    }
  }


  bindInputs() {
    this.inputController = new GameInputController(this, { sound });

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function' && !this._doubleTapZoomGuardBound) {
      this._doubleTapZoomGuardBound = true;
      let lastTouchEndMs = 0;
      let lastTouchEndX = 0;
      let lastTouchEndY = 0;
      document.addEventListener('touchend', (/** @type {TouchEvent} */ e) => {
        // Ignore multi-touch pinches (2+ fingers).
        if (e.touches && e.touches.length > 0) return;
        const target = e.target instanceof Element ? e.target : null;
        if (!target) return;
        // Never interfere with native text inputs, dropdowns, or range sliders.
        if (target.closest('input, textarea, select, option')) return;
        const t = e.changedTouches && e.changedTouches[0];
        if (!t) return;
        const now = Date.now();
        const dt = now - lastTouchEndMs;
        const dist = Math.hypot(t.clientX - lastTouchEndX, t.clientY - lastTouchEndY);
        lastTouchEndMs = now;
        lastTouchEndX = t.clientX;
        lastTouchEndY = t.clientY;
        if (dt > 0 && dt <= 350 && dist <= 40 && e.cancelable) {
          e.preventDefault();
          // Re-dispatch click on enabled controls because preventDefault() on
          // touchend cancels Safari's synthesized click (never on disabled
          // buttons).
          const clickable = target.closest('button:not(:disabled), a[href], .color-swatch, [role="button"]');
          if (clickable && typeof /** @type {HTMLElement} */ (clickable).click === 'function') {
            /** @type {HTMLElement} */ (clickable).click();
          }
        }
      }, { passive: false });
    }
  }

  /**
   * Apply a peer's dog-presence metadata to a remote player entry.
   * When the peer has no dog (hasDog === false or empty dogName), the dog
   * entity is hidden (name cleared + hasDog flag) so no ghost dog or name
   * tag renders. When a dog is present, its name is restored.
   */
  /**
   * @param {any} entry
   * @param {any} meta
   */
  applyRemoteDogPresence(entry, meta) {
    return this.netBridge.applyRemoteDogPresence(entry, meta);
  }

  /**
   * @param {any} targetZoneId
   * @param {any} targetX
   * @param {any} targetY
   */
  warpToZone(targetZoneId, targetX, targetY) {
    // Record the zone we are departing so wander mode can avoid immediately
    // routing back through the gate we just arrived from.
    const previousZoneId = this.currentZoneId;
    if (this.owner) {
      this.owner.lastArrivedFromZoneId = previousZoneId;
    }

    this.warpCooldown = 2.5;
    this.warpFadeAlpha = 1.0;

    if (this.field && typeof this.field.loadZone === 'function') {
      this.field.loadZone(targetZoneId);
    }
    this.currentZoneId = (this.field && this.field.zoneId) || targetZoneId;

    this.owner.x = targetX;
    this.owner.y = targetY;
    if (this.camera) {
      const zoom = (typeof this.camera.zoom === 'number' && this.camera.zoom > 0) ? this.camera.zoom : 1.0;
      this.camera.x = targetX - (this.camera.viewportWidth / (2 * zoom));
      this.camera.y = targetY - (this.camera.viewportHeight / (2 * zoom));
    }
    this.dog.x = targetX - 30;
    this.dog.y = targetY + 20;
    this.dog.vx = 0;
    this.dog.vy = 0;
    this.dog.roamWaypoint = null;
    this.dog.packPlayWaypoint = null;
    this.dog.targetScent = null;
    this.dog.zoomiesTimer = 0;
    if (this.dog.state === DogState.ZOOMIES || this.dog.state === DogState.LOST) {
      this.dog.state = (this.owner && this.owner.isLeashed) ? DogState.FOLLOWING : DogState.ROAMING;
    }

    /** @type {any} */ (this.dog).isStray = false;
    this.dog.isLost = false;
    if (this.navArrow) this.navArrow.clearTarget();

    if (this.ball && typeof this.ball.retrieveByOwner === 'function') {
      this.ball.retrieveByOwner();
    }

    this.remotePlayers.clear();
    this.npcManager.clear();
    this.npcManager.setZone(this.currentZoneId);

    if (this.hud) {
      const title = (this.field && this.field.zoneConfig && this.field.zoneConfig.title) || targetZoneId;
      this.hud.setZoneTitle(title);
      this.hud.showToast('Entered ' + title);
    }

    if (this.net && typeof this.net.switchRoom === 'function') {
      this.net.switchRoom(this.field.zoneId);
    }
  }

  toggleLeash() {
    if (this.owner.isLeashed) {
      // Turning OFF leash – always allowed
      this.owner.isLeashed = false;
      if (this.touchControls && typeof this.touchControls.setLeashed === 'function') {
        this.touchControls.setLeashed(false);
      }
      this.hud.showToast('🐕 Off-lead: Free to roam & play!');
      if (this.net && typeof this.net.broadcast === 'function') {
        this.net.broadcast(Protocol.createSyncState(this.net.peerId, this.owner, this.dog));
      }
      return;
    }

    // Turning ON leash – strict proximity gate (<= 68px)
    const dist = Math.hypot(this.dog.x - this.owner.x, this.dog.y - this.owner.y);
    if (dist > 68) {
      this.hud.showToast("🦮 Too far to clip lead! Walk closer or whistle to recall first.");
      return;
    }

    this.owner.isLeashed = true;
    if (typeof this.owner.triggerPet === 'function') {
      this.owner.triggerPet(0.45);
    }
    if (typeof this.dog.triggerPet === 'function') {
      this.dog.triggerPet(0.45);
    }
    if (this.sound && typeof this.sound.playLeadClip === 'function') {
      this.sound.playLeadClip();
    } else if (typeof sound !== 'undefined' && sound && typeof sound.playLeadClip === 'function') {
      sound.playLeadClip();
    }
    if (typeof DogState !== 'undefined' && DogState.FOLLOWING !== undefined) {
      if (typeof this.dog.transitionTo === 'function') {
        this.dog.transitionTo(DogState.FOLLOWING);
      } else {
        this.dog.state = DogState.FOLLOWING;
      }
    }
    if (this.touchControls && typeof this.touchControls.setLeashed === 'function') {
      this.touchControls.setLeashed(true);
    }
    this.hud.showToast('🦮 Leash on: Walking close');
    if (this.net && typeof this.net.broadcast === 'function') {
      this.net.broadcast(Protocol.createSyncState(this.net.peerId, this.owner, this.dog));
    }
  }

  /**
   * In-stride praise command (used while the dog is on-leash).
   * MUST NOT stop player or dog movement — it is a joyful, moving praise.
   */
  praiseDog() {
    if (!this.dog) return;
    if (typeof this.dog.praise === 'function') {
      this.dog.praise();
    } else if (typeof this.dog.pet === 'function') {
      this.dog.pet();
    }
    if (this.owner) {
      /** @type {any} */ (this.owner).emoteBubble = '👏';
      this.owner.emoteTimer = 2.0;
    }
    if (this.sound && typeof this.sound.playPet === 'function') {
      this.sound.playPet();
    } else if (typeof sound !== 'undefined' && sound && typeof sound.playPet === 'function') {
      sound.playPet();
    }
    if (this.hud && typeof this.hud.showToast === 'function') {
      this.hud.showToast('❤️ Good dog! Ziggy loves the praise!');
    }
  }

  whistleDog() {
    if (this.dog && typeof this.dog.whistleRecall === 'function') {
      this.dog.whistleRecall();
    }
    if (sound && typeof sound.playWhistle === 'function') {
      sound.playWhistle();
    }
    if (this.owner && typeof this.owner.setEmote === 'function') {
      this.owner.setEmote('📯', 2.0);
    }
    this.hud.showToast('📯 Whistle! Ziggy recalled to heel');
    if (this.net && typeof this.net.broadcast === 'function') {
      if (typeof Protocol.createWhistle === 'function') {
        this.net.broadcast(Protocol.createWhistle(this.net.peerId, this.owner.x, this.owner.y));
      } else {
        this.net.broadcast({ type: 'WHISTLE', senderId: this.net.peerId, x: this.owner.x, y: this.owner.y, timestamp: Date.now() });
      }
    }
  }

  petDog() {
    // On-leash petting is strictly disallowed while the owner is moving.
    if (this.owner.isLeashed && this.owner.gait !== 'STAND') {
      if (this.hud && typeof this.hud.showToast === 'function') {
        this.hud.showToast('🦮 Stop (STAND) before petting on-lead.');
      }
      return;
    }
    const distToDog = Math.hypot(this.owner.x - this.dog.x, this.owner.y - this.dog.y);
    if (distToDog < 90) {
      if (typeof this.owner.triggerPet === 'function') {
        this.owner.triggerPet(0.8);
      }
      this.dog.pet();
      sound.playPet();
      this.hud.showToast('❤️ Good dog!');
      this.net.broadcast(Protocol.createPet(this.net.peerId));
    } else {
      this.hud.showToast('🐾 Walk closer to Ziggy to pet!');
    }
  }

  pickUpPoop() {
    if (!this.activePoopPileNearPlayer) return;
    if (typeof this.owner.triggerPickup === 'function') {
      this.owner.triggerPickup(0.8);
    }
    const pile = this.activePoopPileNearPlayer;
    if (this.field && typeof this.field.pickupPoop === 'function') {
      this.field.pickupPoop(pile.x, pile.y);
    } else if (this.field && typeof this.field.removePoopPile === 'function' && pile.id) {
      this.field.removePoopPile(pile.id);
    }
    this.hasPoopBag = true;
    this.activePoopPileNearPlayer = null;
    if (this.net && typeof this.net.broadcast === 'function' && pile?.id) {
      this.net.broadcast({ type: 'POOP_CLEANED', id: pile.id });
    }
    this.hud.showToast('💩 Cleaned up waste! Dispose in a bin.');
    const hudAny = /** @type {any} */ (this.hud);
    if (hudAny && typeof hudAny.updateInventory === 'function') {
      hudAny.updateInventory(true);
    }

    if (this.field && typeof this.field.getNearestBin === 'function') {
      const nearestBin = this.field.getNearestBin(this.owner.x, this.owner.y);
      if (nearestBin && this.navArrow) {
        this.navArrow.setTarget(nearestBin.x, nearestBin.y, 'BIN', 'Nearest Bin', '#10b981');
      }
    }
  }

  disposePoopBag() {
    if (!this.activeBinNearPlayer || !this.hasPoopBag) return;
    this.hasPoopBag = false;
    this.activeBinNearPlayer = null;

    if (this.navArrow && this.navArrow.target && this.navArrow.target.type === 'BIN') {
      this.navArrow.clearTarget();
    }

    if (sound && typeof sound.playPet === 'function') {
      sound.playPet();
    }
    this.hud.showToast('Disposed cleanly! The Downs thanks you 🌳');
  }

  canThrowBall() {
    // Cannot throw while the dog is on-leash.
    if (this.owner && this.owner.isLeashed) return false;
    return Boolean(
      this.ball &&
      this.ball.inOwnerPossession &&
      !this.ball.isThrown &&
      !this.ball.isCarried &&
      (!this.dog || (this.dog.state !== DogState.FETCHING && !this.dog.hasBall))
    );
  }

  throwBall() {
    if (!this.canThrowBall()) {
      if (this.hud && typeof this.hud.showToast === 'function') {
        this.hud.showToast('🎾 Wait for your dog to return the ball!');
      }
      return;
    }
    const dirX = Math.cos(this.owner.angle);
    const dirY = Math.sin(this.owner.angle);
    this.throwBallAt(this.owner.x + dirX * 320, this.owner.y + dirY * 320, dirX, dirY);
  }

  /**
   * @param {any} targetX
   * @param {any} targetY
   * @param {any} dirX
   * @param {any} dirY
   */
  throwBallAt(targetX, targetY, dirX, dirY) {
    if (!this.canThrowBall()) {
      if (this.hud && typeof this.hud.showToast === 'function') {
        this.hud.showToast('🎾 Wait for your dog to return the ball!');
      }
      return;
    }
    const dist = Math.hypot(targetX - this.owner.x, targetY - this.owner.y);
    const speed = Math.min(500, Math.max(240, dist * 1.4));

    this.ball.throw(this.owner.x, this.owner.y, dirX, dirY, speed, speed * 0.5);
    this.ball.inOwnerPossession = false;
    sound.playBallBounce();

    // Trigger local dog to chase
    this.dog.fetchBall(this.ball);

    // Broadcast throw to multiplayer field
    this.net.broadcast(Protocol.createBallThrown(this.net.peerId, this.owner.x, this.owner.y, dirX, dirY, speed));
    if (this.hud && typeof this.hud.showToast === 'function') {
      this.hud.showToast('🎾 Ball thrown! Fetch!');
    }
  }

  // Ambient Park NPC Management (delegated to NpcManager)
  getCurrentServerTime() {
    return this.npcManager.getCurrentServerTime();
  }

  /** @param {any} data */
  handleNpcSpawn(data) {
    return this.npcManager.handleNpcSpawn(data);
  }

  /** @param {any} data */
  spawnNetworkNpc(data) {
    return this.npcManager.spawnNetworkNpc(data);
  }

  /** @param {any} id */
  removeNpc(id) {
    return this.npcManager.removeNpc(id);
  }

  /**
   * @param {any} snapshotNpcs
   * @param {any} serverTime
   */
  handleNpcSnapshot(snapshotNpcs, serverTime) {
    return this.npcManager.handleNpcSnapshot(snapshotNpcs, serverTime);
  }

  isNetworkConnecting() {
    return this.npcManager.isNetworkConnecting();
  }

  isNetworkAuthoritative() {
    return this.npcManager.isNetworkAuthoritative();
  }

  spawnLocalNpc(prewarmFraction = 0.0) {
    return this.npcManager.spawnLocalNpc(prewarmFraction);
  }

  /** @param {any} dt */
  updateLocalSpawner(dt) {
    if (this.isNetworkAuthoritative() || this.isNetworkConnecting()) return;
    return this.npcManager.updateLocalSpawner(dt);
  }

  /** @param {any} timestamp */
  gameLoop(timestamp) {
    const dt = Math.min((timestamp - this.lastTime) / 1000, 0.1);
    this.lastTime = timestamp;

    this.update(dt);
    this.render();

    requestAnimationFrame((t) => this.gameLoop(t));
  }

  /** @param {any} dt */
  update(dt) {
    // Home lock: strictly freeze the player in place until a dog is added.
    if (this.hud && this.hud.isHomeLocked) {
      if (this.owner) {
        this.owner.vx = 0;
        this.owner.vy = 0;
        this.owner.isMoving = false;
        if (this.owner.keys) {
          this.owner.keys.up = false;
          this.owner.keys.down = false;
          this.owner.keys.left = false;
          this.owner.keys.right = false;
        }
        if (typeof this.owner.setGait === 'function') {
          this.owner.setGait('STAND');
        }
      }
    }

    // Zone Warp Cooldown & Crossfade Fade
    if (this.warpCooldown > 0) this.warpCooldown = Math.max(0, this.warpCooldown - dt);
    if (this.warpFadeAlpha > 0) this.warpFadeAlpha = Math.max(0, this.warpFadeAlpha - dt * 1.5);

    // Check warp gates
    if (this.warpCooldown <= 0 && this.field && typeof this.field.checkWarpGate === 'function') {
      const gate = this.field.checkWarpGate(this.owner.x, this.owner.y);
      if (gate) {
        this.warpToZone(gate.targetZoneId, gate.targetX, gate.targetY);
      }
    }

    // Coastal shallow water interaction (safe, never throws)
    if (this.field && this.field.zoneConfig && this.field.zoneConfig.biome === 'coastal') {
      try {
        applyCoastalShallowWaterInteraction({
          particleSystem: this.field.particleSystem,
          owner: this.owner,
          dog: this.dog,
          dt,
          randomValue: Math.random(),
        });
      } catch {
        // Never let coastal interaction break the animation frame loop.
      }
    }

    // 0. Update Environment System & Audio Diurnal Sync
    if (this.environment) {
      this.environment.update(dt, this.weatherClient ? this.weatherClient.getWeather() : null);
      const tod = this.environment.getTimeOfDay();
      if (sound && typeof sound.setTimeOfDay === 'function') {
        sound.setTimeOfDay(tod);
      }
    }

    // 2. Gather all other dogs for social play-bow reactions
    const allDogs = [this.dog];
    for (const p of this.remotePlayers.values()) {
      if (p.hasDog !== false) {
        allDogs.push(p.dog);
      }
    }

    // 1. Update Field & Ambient Particles with dynamic entities for leaf scattering
    const remoteOwners = Array.from(this.remotePlayers.values()).map((p) => p.owner).filter(Boolean);
    const allFieldEntities = [this.owner, ...remoteOwners, ...allDogs, ...this.npcs.values()];
    this.field.update(dt, allFieldEntities);

    const npcList = Array.from(this.npcs.values());

    // Collect all avoidance entities for NPCs
    const avoidanceEntities = [this.owner, this.dog, ...npcList];
    for (const p of this.remotePlayers.values()) {
      avoidanceEntities.push(p.owner);
      if (p.hasDog !== false) {
        avoidanceEntities.push(p.dog);
      }
    }

    // Update ambient NPCs (update/prune + solo spawner) via NpcManager
    this.npcManager.update(dt, avoidanceEntities);

    // 3. Update Local Entities
    this.owner.update(dt, this.field);

    // Collision resolution is handled inside Owner.update() via resolveCollisionWithResult.

    this.dog.update(dt, this.field, allDogs, /** @type {any} */ (this.ball), Array.from(this.npcs.values()));
    this.ball.update(dt, this.field);

    // Direct Owner Ball Pickup Safeguard
    if (this.ball && this.owner && !this.ball.inOwnerPossession && !this.ball.isCarried) {
      if (this.ball.isThrown && this.ball.z <= 0 && Math.hypot(this.ball.vx, this.ball.vy) < 10) {
        this.ball.isThrown = false;
      }
      if (!this.ball.isThrown) {
        const distToBall = Math.hypot(this.owner.x - this.ball.x, this.owner.y - this.ball.y);
        if (distToBall < 32) {
          if (typeof this.ball.retrieveByOwner === 'function') {
            this.ball.retrieveByOwner();
          } else {
            this.ball.inOwnerPossession = true;
            this.ball.isThrown = false;
            this.ball.isCarried = false;
            this.ball.carrier = null;
            this.ball.vx = 0;
            this.ball.vy = 0;
            this.ball.vz = 0;
            this.ball.z = 0;
          }
          if (this.dog) {
            if (this.dog.targetBall === this.ball || this.dog.targetBall) {
              this.dog.targetBall = null;
            }
            if (this.dog.state === DogState.FETCHING) {
              this.dog.hasBall = false;
              this.dog.targetBall = null;
              this.dog.state = (this.owner && this.owner.isLeashed) ? DogState.FOLLOWING : DogState.ROAMING;
            }
          }
          if (this.hud && typeof this.hud.showToast === 'function') {
            this.hud.showToast('🎾 Picked up tennis ball.');
          }
        }
      }
    }

    // Dynamic Touch Throw Button State
    this.touchControls?.setThrowEnabled(this.canThrowBall());
    if (this.touchControls && typeof this.touchControls.setCurrentGait === 'function') {
      this.touchControls.setCurrentGait(this.owner.gait);
      this.touchControls.setWander(Boolean(this.owner.wanderMode));
    }

    // Grass footstep sound (cadence scales with gait)
    if (this.owner.isMoving && this.owner.gait !== 'STAND') {
      const footstepInterval = this.owner.gait === 'JOG' ? 200
        : this.owner.gait === 'WALK' ? 300
        : 460; // STROLL
      if (timestampNow() - this.lastFootstepTime > footstepInterval) {
        this.lastFootstepTime = timestampNow();
        sound.playFootstep();
      }
    }

    // 4. Update Remote Peers via Interpolators (delegated to GameNetBridge)
    this.netBridge.updateRemotePeers(dt);

    // 5. Update Proximity Chat Spatial Clustering
    if (this.proximityChat) {
      if (this.owner && this.net && this.net.peerId) {
        /** @type {any} */ (this.owner).id = this.net.peerId;
      }
      this.proximityChat.update(dt, this.owner, this.remotePlayers);
    }

    // 6. Broadcast edge-triggered ball state transitions (pickup & return only)
    // so both clients run smooth local ballistic physics after BALL_THROWN
    // without 60Hz packets fighting over flight position or clobbering pickup.
    const ballCarriedByMe = Boolean(this.ball.isCarried && this.ball.carrier);
    if (ballCarriedByMe && !this._ballWasCarriedByMe) {
      this.net.broadcast(Protocol.createBallSync(this.ball));
    } else if (!ballCarriedByMe && this._ballWasCarriedByMe && this.ball.inOwnerPossession) {
      this.net.broadcast(Protocol.createBallSync(this.ball));
    }
    this._ballWasCarriedByMe = ballCarriedByMe;

    // 7. Navigation Arrow & Waste/Bin Proximity Tracking
    if (this.navArrow) {
      this.navArrow.update(dt);
      if (this.dog && this.dog.isLost) {
        this.navArrow.setTarget(this.dog.x, this.dog.y, 'DOG', 'Find your dog!', '#f59e0b');
      }
    }

    // Proximity to poop piles (< 38px)
    let foundPoop = null;
    if (this.field && Array.isArray(this.field.poopPiles) && !this.hasPoopBag) {
      for (const pile of this.field.poopPiles) {
        const distToPile = Math.hypot(pile.x - this.owner.x, pile.y - this.owner.y);
        if (distToPile < 38) {
          foundPoop = pile;
          break;
        }
      }
    }
    this.activePoopPileNearPlayer = foundPoop;

    // Proximity to dog bins (< 42px)
    let foundBin = null;
    if (this.field && Array.isArray(this.field.bins) && this.hasPoopBag) {
      for (const bin of this.field.bins) {
        const distToBin = Math.hypot(bin.x - this.owner.x, bin.y - this.owner.y);
        if (distToBin < 42) {
          foundBin = bin;
          break;
        }
      }
    }
    this.activeBinNearPlayer = foundBin;

    // Dynamic Contextual Touch Sanitation Action
    if (this.touchControls) {
      if (this.activePoopPileNearPlayer) {
        this.touchControls.setContextualAction('pickup');
      } else if (this.activeBinNearPlayer && this.hasPoopBag) {
        this.touchControls.setContextualAction('dispose');
      } else {
        this.touchControls.setContextualAction(null);
      }
    }

    // Dynamically dim the leash button when the dog is out of clipping range
    if (typeof document !== 'undefined') {
      if (!this.leashBtn) {
        this.leashBtn = document.getElementById('btn-touch-leash');
      }
      if (this.leashBtn) {
        const dim = !this.owner.isLeashed && Math.hypot(this.dog.x - this.owner.x, this.dog.y - this.owner.y) > 68;
        this.leashBtn.style.opacity = dim ? '0.55' : '1.0';
      }
    }

    // 8. Update Camera (frame owner left of drawers only when both drawers are open on desktop)
    const doubleDrawerOpen = Boolean(
      this.hud &&
      this.hud.isDrawerOpen &&
      this.hud.isChatOpen &&
      this.hud.activeLeftPane &&
      this.hud.activeLeftPane !== 'chat' &&
      !this.hud.isHomeLocked &&
      !this.hud.isOwnerSetupPending &&
      typeof this.hud._isMobileLayout === 'function' &&
      !this.hud._isMobileLayout()
    );
    if (doubleDrawerOpen && typeof document !== 'undefined') {
      const leftPane = document.getElementById('drawer-left-pane');
      const rect = leftPane ? leftPane.getBoundingClientRect() : null;
      if (rect && rect.width > 0 && rect.left > 0 && rect.left < this.camera.viewportWidth) {
        this.camera.setFocusScreenX(Math.max(48, rect.left / 2));
      } else {
        this.camera.setFocusScreenX(null);
      }
    } else if (typeof this.camera.setFocusScreenX === 'function') {
      this.camera.setFocusScreenX(null);
    }
    this.camera.update(dt);
  }

  render() {
    if (!this.ctx) return;

    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.canvas) this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const dpr = this.dpr || 1;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Apply Camera translation and zoom
    this.camera.apply(this.ctx);

    // Gather all dynamic entities to depth-sort
    const dynamicEntities = /** @type {any[]} */ ([
      this.owner,
      this.dog,
      this.ball
    ]);

    for (const npc of this.npcs.values()) {
      dynamicEntities.push(npc);
    }

    for (const p of this.remotePlayers.values()) {
      dynamicEntities.push(p.owner);
      if (p.hasDog !== false) {
        dynamicEntities.push(p.dog);
      }
    }

    // Field renders background turf, then Y-sorts trees, benches, owners, dogs, and balls
    this.field.render(this.ctx, this.camera, dynamicEntities);

    // Click feedback markers (unified single 'x' reticle).
    // Rendered directly in WORLD coordinates inside the camera transform —
    // never call worldToScreen() here (that would double-project).
    if (Array.isArray(this.clickFeedback) && this.clickFeedback.length > 0) {
      const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      this.clickFeedback = this.clickFeedback.filter((f) => (now - f.startedAt) <= f.durationMs);
      for (const f of this.clickFeedback) {
        const elapsed = now - f.startedAt;
        const alpha = Math.max(0, 1.0 - (elapsed / f.durationMs));
        const sx = f.worldX;
        const sy = f.worldY;
        this.ctx.save();
        this.ctx.globalAlpha = alpha;
        this.ctx.strokeStyle = f.color;
        this.ctx.fillStyle = f.color;
        this.ctx.lineWidth = 2.5;
        this.ctx.lineCap = 'round';
        const s = 7;
        this.ctx.beginPath();
        this.ctx.moveTo(sx - s, sy - s);
        this.ctx.lineTo(sx + s, sy + s);
        this.ctx.moveTo(sx + s, sy - s);
        this.ctx.lineTo(sx - s, sy + s);
        this.ctx.stroke();
        this.ctx.restore();
      }
    }

    // In-World Contextual Interaction Badges
    const isTouch = typeof TouchControls !== 'undefined' && TouchControls.isTouchDevice && TouchControls.isTouchDevice();
    if (this.activePoopPileNearPlayer) {
      this.drawInteractionPrompt(
        this.ctx,
        this.activePoopPileNearPlayer.x,
        this.activePoopPileNearPlayer.y - 18,
        isTouch ? 'Tap 💩 to pick up' : 'Click to pick up waste'
      );
    } else if (this.activeBinNearPlayer && this.hasPoopBag) {
      this.drawInteractionPrompt(
        this.ctx,
        this.activeBinNearPlayer.x,
        this.activeBinNearPlayer.y - 28,
        isTouch ? 'Tap 🗑️ to dispose' : 'Click to dispose'
      );
    }

    // Restore Camera
    this.camera.restore(this.ctx);

    // Full-screen environment lighting pass and weather particles overlay
    if (this.environment) {
      const players = [this.owner, this.dog];
      for (const p of this.remotePlayers.values()) {
        players.push(p.owner);
        if (p.hasDog !== false) {
          players.push(p.dog);
        }
      }
      for (const npc of this.npcs.values()) {
        players.push(/** @type {any} */ (npc));
      }
      this.environment.render(this.ctx, this.camera, this.field, this.camera.viewportWidth, this.camera.viewportHeight, players);
    }

    // Screen-Space HUD: Directional Navigation Arrow
    if (this.navArrow && this.ctx && this.camera && this.owner) {
      this.navArrow.draw(this.ctx, this.camera, this.owner.x, this.owner.y);
    }

    // Zone Warp Crossfade Overlay (screen-space, reset transform)
    if (this.warpFadeAlpha > 0.01 && this.canvas && this.ctx) {
      this.ctx.save();
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.ctx.fillStyle = `rgba(11, 17, 23, ${this.warpFadeAlpha * 0.75})`;
      this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      this.ctx.restore();
    }

    this.ctx.restore();
  }

  /**
   * @param {any} ctx
   * @param {any} worldX
   * @param {any} worldY
   * @param {any} text
   */
  drawInteractionPrompt(ctx, worldX, worldY, text) {
    ctx.save();
    ctx.font = '600 12px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const textMetrics = ctx.measureText(text);
    const badgeW = textMetrics.width + 16;
    const badgeH = 22;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 1;

    const r = badgeH / 2;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(worldX - badgeW / 2, worldY - badgeH / 2, badgeW, badgeH, r);
    } else {
      ctx.rect(worldX - badgeW / 2, worldY - badgeH / 2, badgeW, badgeH);
    }
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, worldX, worldY + 0.5);
    ctx.restore();
  }
}

function timestampNow() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export { computeWheelZoom };

if (typeof window !== 'undefined') {
  window.addEventListener('DOMContentLoaded', () => {
    const _game = new DownsGame();
    void _game;
  });
}

export default DownsGame;
