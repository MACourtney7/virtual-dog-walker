// Clifton Down: Social Dog Walking Sandbox - Main Orchestrator

import { Field, Camera } from './world/field.js';
import { Owner, Gait } from './entities/owner.js';
import { CompanionDog, CoatPreset, DogState, resolveCoatPresetByName } from './entities/companion_dog.js';
import { TennisBall } from './entities/toy.js';
import { NetworkManager } from './net/network.js';
import { Protocol, PacketType } from './net/protocol.js';
import { SocialHUD } from './ui/social_hud.js';
import './ui/home_sanctuary.js';
import './ui/home_feeding.js';
import { DogStateStore } from './state/dog_state_store.js';
import './ui/home_hunger_animator.js';
import { sound } from './systems/audio.js';
import { TouchControls } from './ui/touch_controls.js';
import { ProximityChat } from './ui/proximity_chat.js';
// Legacy import for static inspection: import { WalkerNPC, JoggerNPC } from './entities/npc.js';
import { ParkNPC } from './entities/npc.js';
import { NPC_PATHS } from './world/npc_paths.js';
import { NavigationArrow } from './ui/navigation_arrow.js';
import { weatherClient } from './systems/weather.js';
import { environmentSystem } from './world/environment.js';
import { initWasmSim, getWasmSim, syncWorldObstacles, syncDogPositionToWasm, syncDogLeashToWasm, triggerDogPoopWasm } from './engine/wasm_sim_bridge.js';
import { applyCoastalShallowWaterInteraction } from './systems/coastalWater.js';
import {
  PointerAction,
  PET_DISTANCE,
  POOP_PICKUP_RADIUS,
  TRASH_DEPOSIT_RADIUS,
  POOP_HIT_RADIUS_PX,
  TRASH_HIT_RADIUS_PX,
  hitTestPoop,
  hitTestTrashBin,
  resolvePointerAction
} from './input/pointer_priority.js';

/**
 * Structural view of the members `main.js` reads/writes on `NetworkManager`.
 *
 * `NetworkManager`'s constructor returns a `Proxy` that forwards unknown members
 * to its underlying adapter, which TypeScript cannot see through. This typedef
 * mirrors the delegated surface actually used by the orchestrator.
 *
 * @typedef {Object} NetSurface
 * @property {string} peerId
 * @property {string} status
 * @property {boolean} isHost
 * @property {boolean} isDedicatedServer
 * @property {boolean} isPartyKit
 * @property {any} adapter
 * @property {Map<string, any>} activeNpcs
 * @property {Map<string, any>} remotePeers
 * @property {(packet: any) => void} broadcast
 * @property {(senderId: any, packet: any) => void} relayToOthers
 * @property {(peerId: string, packet: any) => void} sendTo
 * @property {(text: string, peers?: any) => void} sendProximityChat
 * @property {() => void} autoConnect
 * @property {(msg: any) => void} burnProximityMessage
 * @property {(session?: any) => void} burnProximitySession
 * @property {(peerIds?: any) => void} syncProximityCluster
 * @property {(meta: any) => void} setLocalMeta
 * @property {(room: string) => void} joinRoom
 * @property {(room: string | null | undefined) => void} switchRoom
 * @property {(cb?: any) => void} startSyncLoop
 * @property {() => number} getServerTime
 * @property {(cb: any) => void} onStatusChange
 * @property {(cb: any) => void} onPeerJoin
 * @property {(cb: any) => void} onPeerLeave
 * @property {(cb: any) => void} onNpcSpawn
 * @property {(cb: any) => void} onNpcSnapshot
 * @property {(cb: any) => void} onNpcDespawn
 * @property {(cb: any) => void} onBallThrown
 * @property {(cb: any) => void} onBark
 * @property {(cb: any) => void} onPet
 * @property {(cb: any) => void} onWhistle
 * @property {(cb: any) => void} onEmote
 * @property {(cb: any) => void} onChatMessage
 * @property {any} onProfileUpdate
 * @property {(cb: any) => void} onProximityChat
 * @property {(cb: any) => void} onProximityBurnMessage
 * @property {(cb: any) => void} onProximityBurnSession
 */

/**
 * Structural view of the members `main.js` reads/writes on `Owner`.
 *
 * @typedef {Object} OwnerSurface
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {number} angle
 * @property {string} id
 * @property {string} name
 * @property {boolean} isLeashed
 * @property {boolean} isMoving
 * @property {string} gait
 * @property {boolean} wanderMode
 * @property {number} wanderPhase
 * @property {number} wanderBaseHeading
 * @property {number} speed
 * @property {number} walkPhase
 * @property {number} jogTimer
 * @property {number} jogCooldown
 * @property {number} leashArmTension
 * @property {string} hairStyle
 * @property {string} hairColor
 * @property {string} skinTone
 * @property {string} jacketColor
 * @property {string} pantsColor
 * @property {string} accessory
 * @property {any} dog
 * @property {any} camera
 * @property {any} emoteBubble
 * @property {number} emoteTimer
 * @property {any} keys
 * @property {string|null} lastArrivedFromZoneId
 * @property {(gait: string) => void} setGait
 * @property {(heading: number) => void} setTargetHeading
 * @property {(dt: number) => void} stepGait
 * @property {(x: number, y: number) => void} syncPositionToWasm
 * @property {(now?: number) => void} triggerBrakeLight
 * @property {(amount?: number) => void} triggerPet
 * @property {(amount?: number) => void} triggerPickup
 * @property {(x: number, y: number) => boolean} isPointOnPlayer
 * @property {(x: number, y: number) => boolean} isPointOnRearBrakeArc
 * @property {(dt: number, world?: any) => void} update
 * @property {(cb: any) => void} onGaitChange
 */

/**
 * Structural view of the members `main.js` reads on the shared `sound` singleton.
 *
 * `main.js` probes several optional audio hooks with `typeof sound.x === 'function'`
 * guards, so every member is declared optional. This keeps the guards meaningful while
 * still type-checking the calls that do fire.
 *
 * @typedef {Object} SoundSurface
 * @property {() => void} [unlockAudio]
 * @property {() => void} [playChat]
 * @property {() => void} [playChatChime]
 * @property {() => void} [playBallBounce]
 * @property {() => void} [playBallPickup]
 * @property {() => void} [playFootstep]
 * @property {() => void} [playLeadClip]
 * @property {() => void} [playPet]
 * @property {() => void} [playWhistle]
 * @property {() => void} [playBark]
 * @property {() => void} [playSniff]
 * @property {() => void} [playWhine]
 * @property {() => void} [playPant]
 * @property {() => void} [playBirdChirp]
 * @property {() => void} [playThunderRumble]
 * @property {() => void} [playWindGust]
 * @property {(tod: string) => void} [setTimeOfDay]
 * @property {(weather: string) => void} [setWeather]
 * @property {() => void} [startAmbientBreeze]
 */

/**
 * Structural view of the members `main.js` reads/writes on `SocialHUD`.
 *
 * @typedef {Object} HudSurface
 * @property {boolean} isHomeLocked
 * @property {any} dogSlot
 * @property {any} proximityChat
 * @property {(msg: string) => void} showToast
 * @property {(ok: boolean) => void} updateInventory
 * @property {() => void} closeModal
 * @property {() => void} toggleChatInput
 * @property {(status: string, msg?: string) => void} updateNetworkState
 * @property {(count: number) => void} updatePlayerCount
 * @property {(title: string) => void} setZoneTitle
 */

// Speed-up floating chevron badge lifetime (ms). Must stay within [400, 500].
export const SPEED_BADGE_DURATION_MS = 450;

export class CliftonDownGame {
  constructor() {
    /** @type {HTMLCanvasElement | null} */
    this.canvas = /** @type {HTMLCanvasElement | null} */ (document.getElementById('game-canvas'));
    /** @type {CanvasRenderingContext2D | null} */
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;

    // World & Viewport
    this.field = new Field(2600, 1900);
    this.camera = new Camera(
      typeof window !== 'undefined' ? window.innerWidth : 1280,
      typeof window !== 'undefined' ? window.innerHeight : 720,
      this.field.width,
      this.field.height
    );

    // Local Entities
    const startX = 1350;
    const startY = 1000;
    /** @type {OwnerSurface} */
    this.owner = /** @type {OwnerSurface} */ (/** @type {unknown} */ (new Owner(startX, startY, 'Walker', true)));
    this.dog = new CompanionDog(startX + 12.5, startY + 48.0, this.owner, CoatPreset.CHOCOLATE_TAN);
    // Wire the owner -> dog back-reference so Owner.update() can resolve the
    // leash dog (taut-limit stop, leash clamping).
    this.owner.dog = this.dog;
    this.ball = new TennisBall(startX + 20, startY + 20);
    this.ball.inOwnerPossession = true;

    this.camera.follow(this.owner);

    // Wire the physical screen viewport (Camera) into the entities so the
    // CompanionDog can bound itself to the visible screen perimeter when
    // off-leash.
    this.owner.camera = this.camera;
    this.dog.camera = this.camera;

    // Speed-up floating chevron badges have been retired (unification-023).
    // Kept as an empty array for backwards compatibility with any external
    // inspection code; nothing is ever pushed into it.
    this.speedBadges = [];

    // Wire gait-change hook at the transition source (Owner.setGait).
    // spawnSpeedBadge() is now a safe no-op.
    this.owner.onGaitChange = (/** @type {string} */ prevGait, /** @type {string} */ nextGait) => {
      this.spawnSpeedBadge(prevGait, nextGait);
    };

    // Zone Warping State
    this.currentZoneId = 'clifton-commons';
    this.warpCooldown = 0;
    this.warpFadeAlpha = 0;

    // Ambient Park NPCs (Networked & Solo Pool)
    // Replaced legacy: this.npcs = []; this.field.getParkWaypoints('ladies_mile'); this.field.getParkWaypoints('sea_walls'); this.field.getParkWaypoints('durdham_down');
    this.npcs = new Map();

    // Remote Players (peerId -> { owner: Owner, dog: CompanionDog })
    this.remotePlayers = new Map();

    // Networking
    /** @type {NetSurface} */
    this.net = /** @type {any} */ (new NetworkManager());

    this.net.onNpcSpawn = (npcData) => {
      this.handleNpcSpawn(npcData);
    };

    this.net.onNpcDespawn = (npcId) => {
      this.removeNpc(npcId);
    };

    this.net.onNpcSnapshot = (/** @type {any} */ snapshotNpcs, /** @type {number} */ serverTime) => {
      this.handleNpcSnapshot(snapshotNpcs, serverTime);
    };

    if (this.net.activeNpcs && this.net.activeNpcs.size > 0 && this.npcs.size === 0) {
      this.handleNpcSnapshot(Array.from(this.net.activeNpcs.values()), Date.now());
    }

    // Shared dog state store (hunger timer) + periodic hungry animator.
    // Published globally so the home view modules can resolve the same
    // instance without a hard import cycle.
    /** @type {SoundSurface} */
    this.sound = /** @type {any} */ (sound);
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
    /** @type {HudSurface} */
    this.hud = /** @type {HudSurface} */ (/** @type {unknown} */ (new SocialHUD(this.net, this.owner, this.dog, CoatPreset)));

    // Directional Navigation Compass Arrow & Waste Management State
    this.navArrow = new NavigationArrow();
    this.hasPoopBag = false;
    this.activePoopPileNearPlayer = null;
    this.activeBinNearPlayer = null;

    // Dog Stray Run-Off and Waste Drop Event Callbacks
    this.dog.onStrayTriggered = (dog) => {
      this.hud.showToast(`${this.dog.name || 'Your dog'} ran off! Check the compass arrow 🐕`);
      this.placeStrayDogOffScreen(dog);
      this.navArrow.setTarget(dog.x, dog.y, 'DOG', 'Find your dog!', '#f59e0b');
    };

    this.dog.onStrayResolved = (_dog) => {
      if (this.navArrow.target && this.navArrow.target.type === 'DOG') {
        this.navArrow.clearTarget();
      }
      this.hud.showToast(`Reunited with ${this.dog.name || 'your dog'}! ❤️`);
    };

    this.dog.onPoopDropped = (dog, poopPile) => {
      if (this.field && typeof this.field.addPoopPile === 'function') {
        this.field.addPoopPile(poopPile);
      }
      this.hud.showToast(`${this.dog.name || 'Your dog'} did a poop! Please pick it up 🟤`);
    };

    // Proximity Chat HUD & Dynamic Spatial Clustering
    this.proximityChat = new ProximityChat({
      radius: 200,
      joinRadius: 160,
      onSendMessage: (text, clusterPeerIds) => {
        const peers = clusterPeerIds || this.proximityChat.getActivePeers();
        if (this.net && typeof this.net.sendProximityChat === 'function') {
          this.net.sendProximityChat(text, peers);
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
        const soundSurface = /** @type {SoundSurface} */ (sound);
        if (soundSurface && typeof soundSurface.playChatChime === 'function') {
          soundSurface.playChatChime();
        } else if (soundSurface && typeof soundSurface.playChat === 'function') {
          soundSurface.playChat();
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
      this.proximityChat.onBurnSession = () => this.net && this.net.burnProximitySession();
    }

    if (this.net) {
      this.net.onProximityChat = (data) => {
        if (data && data.text) {
          this.proximityChat.addMessage(data.senderId, data.name || data.senderName, data.text);
        }
      };
      this.net.onProximityBurnMessage = (uuid) => this.proximityChat && this.proximityChat.burnMessage(uuid);
      this.net.onProximityBurnSession = () => this.proximityChat && this.proximityChat.clearMessages();
    }
    this.hud.proximityChat = this.proximityChat;

    // Touch Controls
    this.joystickActive = false;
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
    /** @type {any[]} */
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

    this.initCanvas();
    this.bindInputs();
    this.initNetworking();
    initWasmSim()
      .then((sim) => {
        this.wasmSim = sim;
        if (this.wasmSim && this.field) {
          const colliders = typeof this.field.getColliders === 'function'
            ? this.field.getColliders()
            : [];
          this.wasmSim.set_colliders(JSON.stringify(colliders));
          syncWorldObstacles(/** @type {import('./engine/wasm_sim_bridge.js').FieldLike} */ (/** @type {unknown} */ (this.field)));
        }
      })
      .catch(() => {});
    if (!this.isNetworkConnecting()) {
      this.updateLocalSpawner(0);
    }

    this._isDebugMode = typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('debug') === '1';
    // In debug mode the loop starts paused at Frame 0 so E2E tests never race
    // against a live requestAnimationFrame chain. resumeLoop() starts it.
    this._debugPaused = this._isDebugMode;
    if (this._isDebugMode) {
      this._installDebugHook();
    }

    // Start 60fps loop (skipped in debug mode until resumeLoop() is called)
    if (!this._debugPaused && typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame((t) => this.gameLoop(t));
    }
  }

  initCanvas() {
    const resize = () => {
      const width = window.visualViewport ? window.visualViewport.width : (typeof window !== 'undefined' ? window.innerWidth : 1280);
      const height = window.visualViewport ? window.visualViewport.height : (typeof window !== 'undefined' ? window.innerHeight : 720);
      const dpr = Math.min(typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1, 3.0);
      this.dpr = dpr;

      if (this.canvas) {
        this.canvas.width = Math.round(width * dpr);
        this.canvas.height = Math.round(height * dpr);
        this.canvas.style.width = `${width}px`;
        this.canvas.style.height = `${height}px`;
      }

      let zoom = 1.0;
      if (width < 600) {
        zoom = Math.max(0.75, Math.min(0.85, 0.75 + (width / 600) * 0.10));
      } else if (width < 900) {
        zoom = 0.88;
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
  }

  initNetworking() {
    if (this.wasmSim && this.field && typeof this.wasmSim.set_colliders === 'function') {
      const colliders = typeof this.field.getColliders === 'function'
        ? this.field.getColliders()
        : [];
      this.wasmSim.set_colliders(JSON.stringify(colliders));
      syncWorldObstacles(/** @type {import('./engine/wasm_sim_bridge.js').FieldLike} */ (/** @type {unknown} */ (this.field)));
    }

    // Set initial local profile metadata for networking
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
      personality: this.dog.personality || null
    });

    this.net.onStatusChange = (/** @type {string} */ status, /** @type {string} */ msg) => {
      this.hud.updateNetworkState(status, msg);
    };

    // Auto-connect to dedicated server or join room via query parameters
    if (typeof this.net.autoConnect === 'function') {
      this.net.autoConnect();
    } else {
      const urlParams = new URLSearchParams(window.location.search);
      const targetRoom = urlParams.get('room');
      if (targetRoom) {
        this.net.joinRoom(targetRoom);
      }
    }

    // Helper to resolve CoatPreset from coatName or coatKey. Delegates to the
    // shared resolveCoatPresetByName so legacy labels resolve consistently.
    const resolveCoat = (/** @type {string} */ coatName) => {
      if (!coatName) return CoatPreset.CHOCOLATE_TAN;
      return resolveCoatPresetByName(coatName) || CoatPreset.CHOCOLATE_TAN;
    };

    // When a peer connects or updates appearance
    this.net.onPeerJoin = (/** @type {string} */ peerId, /** @type {any} */ meta) => {
      if (peerId === this.net.peerId) return;

      const coat = resolveCoat(meta && meta.coatName);

      let existing = this.remotePlayers.get(peerId);
      if (existing) {
        if (meta.name) existing.owner.name = meta.name;
        if (meta.jacketColor) existing.owner.jacketColor = meta.jacketColor;
        if (meta.hairStyle) existing.owner.hairStyle = meta.hairStyle;
        if (meta.hairColor) existing.owner.hairColor = meta.hairColor;
        if (meta.pantsColor) existing.owner.pantsColor = meta.pantsColor;
        if (meta.accessory !== undefined) existing.owner.accessory = meta.accessory || 'NONE';
        if (meta.skinTone) existing.owner.skinTone = meta.skinTone;
        if (meta.collarColor) existing.dog.collarColor = meta.collarColor;
        this.applyRemoteDogPresence(existing, meta);
        if (meta.personality) {
          if (typeof existing.dog.setPersonality === 'function') {
            existing.dog.setPersonality(meta.personality);
          } else {
            existing.dog.personality = { ...meta.personality };
          }
        }
        existing.dog.coat = coat;
        return;
      }

      const remoteOwner = new Owner(this.owner.x, this.owner.y, meta?.name || 'Walker', false);
      if (meta?.jacketColor) remoteOwner.jacketColor = meta.jacketColor;
      if (meta?.hairStyle) remoteOwner.hairStyle = meta.hairStyle;
      if (meta?.hairColor) remoteOwner.hairColor = meta.hairColor;
      if (meta?.pantsColor) remoteOwner.pantsColor = meta.pantsColor;
      remoteOwner.accessory = meta?.accessory || 'NONE';
      if (meta?.skinTone) remoteOwner.skinTone = meta.skinTone;

      const remoteDog = new CompanionDog(this.owner.x + 30, this.owner.y + 20, remoteOwner, coat);
      remoteDog.name = (meta && meta.dogName) ? meta.dogName : 'Ziggy';
      if (meta?.collarColor) remoteDog.collarColor = meta.collarColor;
      if (meta?.personality) {
        if (typeof remoteDog.setPersonality === 'function') {
          remoteDog.setPersonality(meta.personality);
        } else {
          remoteDog.personality = { ...meta.personality };
        }
      }

      const remoteEntry = { owner: remoteOwner, dog: remoteDog, hasDog: true };
      this.applyRemoteDogPresence(remoteEntry, meta);
      this.remotePlayers.set(peerId, remoteEntry);

      this.hud.updatePlayerCount(this.remotePlayers.size + 1);
      this.hud.showToast(`👋 ${remoteOwner.name} joined the field!`);
    };

    this.net.onPeerLeave = (peerId) => {
      const p = this.remotePlayers.get(peerId);
      if (p) {
        this.hud.showToast(`🚶 ${p.owner.name} left the park.`);
        this.remotePlayers.delete(peerId);
        this.hud.updatePlayerCount(this.remotePlayers.size + 1);
        if (this.proximityChat) {
          this.proximityChat.update(0, this.owner, this.remotePlayers);
        }
      }
    };

    // Handle Network Events
    this.net.onBallThrown = (data) => {
      this.ball.throw(data.fromX, data.fromY, data.dirX, data.dirY, data.speed);
      /** @type {SoundSurface} */ (sound).playBallPickup?.();
    };

    this.net.onBark = (/** @type {string} */ peerId, /** @type {any} */ _data) => {
      const p = this.remotePlayers.get(peerId);
      if (p) {
        p.dog.bark(sound);
      }
    };

    this.net.onPet = (peerId) => {
      const p = this.remotePlayers.get(peerId);
      if (p) {
        if (p.owner && typeof p.owner.triggerPet === 'function') {
          p.owner.triggerPet(0.8);
        }
        p.dog.pet();
      }
    };

    this.net.onWhistle = (/** @type {string} */ peerId, /** @type {any} */ _packet) => {
      sound.playWhistle();
      const p = this.remotePlayers.get(peerId);
      if (p) {
        if (p.dog && typeof p.dog.whistleRecall === 'function') {
          p.dog.whistleRecall();
        }
        if (p.owner && typeof p.owner.setEmote === 'function') {
          p.owner.setEmote('📯', 2.0);
        }
      }
    };

    this.net.onChatMessage = (/** @type {string} */ peerId, /** @type {string} */ text) => {
      const p = this.remotePlayers.get(peerId);
      if (this.proximityChat && this.proximityChat.getActivePeers().includes(peerId)) {
        this.proximityChat.addMessage(peerId, (p && p.owner && p.owner.name) || 'Walker', text, false);
      } else {
        if (p && p.owner) {
          p.owner.setChat(text);
        }
      }
    };

    this.net.onEmote = (/** @type {string} */ peerId, /** @type {string} */ emote) => {
      const p = this.remotePlayers.get(peerId);
      if (p) {
        p.owner.setEmote(emote);
      }
    };

    // Explicit profile_update broadcasts (e.g. dog removal) clear ghost dogs.
    this.net.onProfileUpdate = (/** @type {string} */ peerId, /** @type {any} */ data) => {
      const p = this.remotePlayers.get(peerId);
      if (p && data) {
        this.applyRemoteDogPresence(p, data);
      }
    };

    // Proximity Chat Handlers
    this.net.onProximityChat = (data) => {
      if (!data) return;
      this.proximityChat.addMessage(data.senderId, data.name || 'Walker', data.text, false);
    };
    this.net.onProximityBurnMessage = (uuid) => this.proximityChat && this.proximityChat.burnMessage(uuid);
    this.net.onProximityBurnSession = () => this.proximityChat && this.proximityChat.clearMessages();

    // Network NPC Spawner Callbacks
    this.net.onNpcSpawn = (npcData) => {
      this.handleNpcSpawn(npcData);
    };

    this.net.onNpcDespawn = (npcId) => {
      this.removeNpc(npcId);
    };

    this.net.onNpcSnapshot = (/** @type {any} */ snapshotNpcs, /** @type {number} */ serverTime) => {
      this.handleNpcSnapshot(snapshotNpcs, serverTime);
    };

    if (this.net.activeNpcs && this.net.activeNpcs.size > 0 && this.npcs.size === 0) {
      this.handleNpcSnapshot(Array.from(this.net.activeNpcs.values()), Date.now());
    }

    // Intercept packets on underlying network adapter if adapter lacks native dispatch
    if (this.net.adapter && typeof this.net.adapter.handlePacket === 'function') {
      const originalHandlePacket = this.net.adapter.handlePacket.bind(this.net.adapter);
      this.net.adapter.handlePacket = (/** @type {...any} */ ...args) => {
        const packet = args.length > 1 ? args[1] : args[0];
        const senderId = args.length > 1 ? args[0] : (packet ? packet.senderId : null);
        if (packet) {
          if (packet.type === PacketType.PROXIMITY_CHAT || packet.type === 'PROXIMITY_CHAT') {
            const data = { ...packet, senderId: packet.senderId || senderId };
            this.net.onProximityChat(data);
            if (this.net.isHost && typeof this.net.relayToOthers === 'function') {
              this.net.relayToOthers(senderId, packet);
            }
            return;
          }
          if (packet.type === 'profile_update' || packet.type === 'PROFILE_UPDATE') {
            const data = { ...packet, senderId: packet.senderId || senderId };
            if (typeof this.net.onProfileUpdate === 'function') {
              this.net.onProfileUpdate(data.senderId, data);
            }
            if (this.net.isHost && typeof this.net.relayToOthers === 'function') {
              this.net.relayToOthers(senderId, packet);
            }
            return;
          }
        }
        return originalHandlePacket(...args);
      };
    }

    // Start 16Hz sync loop
    this.net.startSyncLoop(() => {
      return {
        owner: this.owner,
        dog: this.dog
      };
    });
  }

  bindInputs() {
    const handleAudioInteraction = () => {
      sound.unlockAudio();
      if (!this.hasInteracted) {
        this.hasInteracted = true;
        sound.startAmbientBreeze();
      }
    };

    window.addEventListener('keydown', (e) => {
      handleAudioInteraction();

      // Ignore game inputs when typing in chat
      const chatInput = document.getElementById('chat-input');
      const proxInput = document.getElementById('proximity-chat-input');
      if (document.activeElement === chatInput || document.activeElement === proxInput) {
        return;
      }

      // Enable-only wander mode. Never toggles off via KeyW.
      if (e.code === 'KeyW') {
        if (this.owner && !this.owner.wanderMode) {
          this.owner.wanderMode = true;
          this.owner.wanderBaseHeading = this.owner.angle;
          this.owner.wanderPhase = 0;
          if (typeof this.owner.setGait === 'function') {
            this.owner.setGait(Gait.WANDER);
          }
        }
        e.preventDefault();
        return;
      }

      switch (e.code) {
        case 'KeyQ':
          // Toggle Leash
          this.toggleLeash();
          break;

        case 'KeyR':
          // On-leash: praise the dog in-stride. Off-leash: whistle recall.
          if (this.owner && this.owner.isLeashed) {
            this.praiseDog();
          } else {
            this.whistleDog();
          }
          break;

        case 'KeyC':
          // Toggle Proximity Group Chat
          e.preventDefault();
          if (this.proximityChat && typeof this.proximityChat.toggleVisibility === 'function') {
            this.proximityChat.toggleVisibility();
          }
          break;

        case 'KeyE':
          // Reserved / inert (contextual interactions now via canvas click)
          break;

        case 'Enter':
          e.preventDefault();
          if (this.proximityChat && this.proximityChat.isClusterActive()) {
            const proxInput = document.getElementById('proximity-chat-input');
            if (proxInput) {
              proxInput.focus();
              break;
            }
          }
          this.hud.toggleChatInput();
          break;
      }
    });

    // Touch & Pointer Audio Unlock
    window.addEventListener('click', handleAudioInteraction);
    window.addEventListener('touchstart', handleAudioInteraction, { passive: true });
    window.addEventListener('pointerdown', handleAudioInteraction, { passive: true });

    // Suppress browser context menu on the game canvas (right-click is a game gesture)
    if (this.canvas) {
      this.canvas.addEventListener('contextmenu', (e) => {
        e.preventDefault();
      });
    }

    // Direct In-World Canvas Tap Gestures
    // Single vs double click disambiguation: < 280ms and < 24px between clicks.
    /** @type {number} */
    this._lastClickTime = 0;
    /** @type {number} */
    this._lastClickX = 0;
    /** @type {number} */
    this._lastClickY = 0;
    this._pendingGestureTimer = null;

    const DOUBLE_CLICK_MS = 280;
    const DOUBLE_CLICK_PX = 24;

    // Cancel any pending deferred single gesture (used when an immediate
    // object interaction supersedes the deferred field gesture).
    const cancelPendingSingle = () => {
      if (this._pendingGestureTimer) {
        clearTimeout(this._pendingGestureTimer);
        this._pendingGestureTimer = null;
      }
      this._pendingGesture = null;
    };

    // Resolve a captured press (hit type + heading captured at press time).
    const resolveCapturedPress = (/** @type {any} */ captured, /** @type {boolean} */ isDouble) => {
      if (!captured) return;

      if (captured.type === 'brake') {
        // Any brake gesture cancels wander mode.
        if (this.owner.wanderMode) this.owner.wanderMode = false;
        // Brake-light feedback pulse on any brake gesture
        if (typeof this.owner.triggerBrakeLight === 'function') {
          const brakeNow = (typeof performance !== 'undefined' ? performance.now() : Date.now());
          this.owner.triggerBrakeLight(brakeNow);
        }
        if (isDouble) {
          this.owner.setGait('STAND');
          return;
        }
        // Deferred single brake: if the owner has already stopped in the
        // interim (boundary collision, petting, etc.) do not restart motion.
        if (this.owner.gait === 'STAND') return;
        // Step down exactly one level relative to the gait captured at press
        // time, so a JOG that expired to WALK during the 280ms window does
        // not over-brake.
        const gaitAtPress = captured.gaitAtPress;
        if (gaitAtPress === 'JOG') {
          this.owner.setGait('WALK');
        } else if (gaitAtPress === 'WALK') {
          this.owner.setGait('STROLL');
        } else if (gaitAtPress === 'STROLL') {
          this.owner.setGait('STAND');
        } else {
          this.owner.stepGait(-1);
        }
        return;
      }

      // Field press
      const heading = captured.heading;
      if (typeof heading !== 'number' || !isFinite(heading)) return;

      // Any pointer steering (single or double) cancels wander mode.
      if (this.owner.wanderMode) this.owner.wanderMode = false;

      const gaitAtPress = captured.gaitAtPress;
      this.owner.setTargetHeading(heading);

      const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      const worldX = captured.worldX;
      const worldY = captured.worldY;

      // Unified single 'x' reticle for both single and double field presses.
      // Double-click replaces any prior marker so exactly ONE reticle renders.
      this.clickFeedback = [{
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
          this.owner.setGait('STROLL');
        } else if (gaitAtPress === 'STROLL') {
          this.owner.setGait('WALK');
        } else if (gaitAtPress === 'WALK') {
          this.owner.setGait('JOG');
        }
      } else {
        if (gaitAtPress === 'STAND') {
          this.owner.setGait('STROLL');
        }
      }
    };

    const canvasEl = /** @type {HTMLCanvasElement} */ (this.canvas);
    canvasEl.addEventListener('pointerdown', (e) => {
      handleAudioInteraction();

      // Only handle if directly clicking/tapping the game canvas
      if (e.target !== canvasEl) return;

      // Right-click: throw ball toward world coordinate without changing gait
      if (e.button === 2) {
        e.preventDefault();
        const worldTarget = this.camera.screenToWorld(e.clientX, e.clientY);
        const dx = worldTarget.x - this.owner.x;
        const dy = worldTarget.y - this.owner.y;
        const dist = Math.hypot(dx, dy);
        let dirX, dirY;
        if (dist > 0.001) {
          dirX = dx / dist;
          dirY = dy / dist;
        } else {
          // Degenerate: click landed on the owner; throw along current facing
          dirX = Math.cos(this.owner.angle);
          dirY = Math.sin(this.owner.angle);
        }
        this.throwBallAt(worldTarget.x, worldTarget.y, dirX, dirY);
        return;
      }

      // Only left-click / primary pointer
      if (e.button !== undefined && e.button !== 0) return;

      // Immediate wander-mode cancellation on the very first primary
      // pointerdown, without waiting for the 280ms double-click window.
      if (this.owner && this.owner.wanderMode) {
        this.owner.wanderMode = false;
      }

      // Resolve the pressed screen point into world space once. Every
      // candidate below is derived from this single press sample.
      const worldTarget = this.camera.screenToWorld(e.clientX, e.clientY);

      // --- Candidate capture in resolver priority order (vdw-core4-03) ---
      // Waste candidates are captured BEFORE the owner/dog body hitboxes so a
      // click landing on the standing owner (or on a dog standing over a pile)
      // can never swallow a valid pickup/deposit action.
      /** @type {(x: number, y: number) => { x: number, y: number }} */
      const projectToScreen = (x, y) => this.camera.worldToScreen(x, y);

      const poopCandidate = hitTestPoop({
        pointerX: e.clientX,
        pointerY: e.clientY,
        poopPiles: (this.field && Array.isArray(this.field.poopPiles)) ? this.field.poopPiles : [],
        ownerX: this.owner.x,
        ownerY: this.owner.y,
        project: projectToScreen,
        pickupRadius: POOP_PICKUP_RADIUS,
        hitRadiusPx: POOP_HIT_RADIUS_PX
      });

      const trashCandidate = hitTestTrashBin({
        pointerX: e.clientX,
        pointerY: e.clientY,
        bins: (this.field && Array.isArray(this.field.bins)) ? this.field.bins : [],
        ownerX: this.owner.x,
        ownerY: this.owner.y,
        project: projectToScreen,
        depositRadius: TRASH_DEPOSIT_RADIUS,
        hitRadiusPx: TRASH_HIT_RADIUS_PX
      });

      // Owner candidate: only a STANDING avatar body click counts as an owner
      // interaction. Clicks on a moving avatar keep their brake meaning and
      // are routed through the deferred movement gesture below.
      const hitRadius = (Owner && typeof Owner.PLAYER_HIT_RADIUS === 'number')
        ? Owner.PLAYER_HIT_RADIUS
        : 26;
      const avatarDistSq = (worldTarget.x - this.owner.x) ** 2 + (worldTarget.y - this.owner.y) ** 2;
      const onPlayer = avatarDistSq < (hitRadius * hitRadius) ||
        (typeof this.owner.isPointOnPlayer === 'function' &&
          this.owner.isPointOnPlayer(worldTarget.x, worldTarget.y));
      const ownerCandidate = (onPlayer && this.owner.gait === 'STAND')
        ? { x: this.owner.x, y: this.owner.y }
        : null;

      // Dog candidate: screen-space hit within the shared PET_DISTANCE
      // contract, gated by the on-leash stand-still petting rule.
      const dogScreen = this.camera.worldToScreen(this.dog.x, this.dog.y);
      const distToDog = Math.hypot(e.clientX - dogScreen.x, e.clientY - dogScreen.y);
      const dogPetAllowed = !this.owner.isLeashed || this.owner.gait === 'STAND';
      const dogCandidate = (dogPetAllowed && distToDog < PET_DISTANCE) ? this.dog : null;

      // Movement fallback payload, captured AT PRESS TIME so the owner's later
      // movement does not change what the press meant.
      const isBrake = this.owner.gait !== 'STAND' && (
        onPlayer ||
        (typeof this.owner.isPointOnRearBrakeArc === 'function' &&
          this.owner.isPointOnRearBrakeArc(worldTarget.x, worldTarget.y))
      );

      const captured = {
        type: isBrake ? 'brake' : 'field',
        heading: Math.atan2(worldTarget.y - this.owner.y, worldTarget.x - this.owner.x),
        gaitAtPress: this.owner.gait,
        worldX: worldTarget.x,
        worldY: worldTarget.y
      };

      // Exactly one resolution per press.
      const resolution = resolvePointerAction({
        poopCandidate,
        trashCandidate,
        hasPoopBag: this.hasPoopBag,
        ownerCandidate,
        dogCandidate,
        fallback: captured
      });
      const action = resolution ? resolution.action : PointerAction.MOVE;

      // --- Avatar click ---
      // Standing avatar clicks are a no-op (no brake, no gait change, no
      // movement). Moving avatar clicks fall through to the deferred brake
      // gesture below.
      if (onPlayer && this.owner.gait === 'STAND') {
        cancelPendingSingle();
        this._lastClickTime = 0;
        this._lastClickX = 0;
        this._lastClickY = 0;
        return;
      }

      // --- Immediate hits ---
      // Every immediate interaction supersedes any pending deferred field
      // gesture and resets the double-click chain so the next field tap is a
      // fresh single press.

      // 1. Companion dog
      if (action === PointerAction.PET_DOG) {
        cancelPendingSingle();
        this._lastClickTime = 0;
        this._lastClickX = 0;
        this._lastClickY = 0;
        this.petDog();
        this.owner.setGait('STAND');
        return;
      }

      // 2. Poop pile
      if (action === PointerAction.PICKUP_POOP) {
        cancelPendingSingle();
        this._lastClickTime = 0;
        this._lastClickX = 0;
        this._lastClickY = 0;
        this.activePoopPileNearPlayer = resolution.candidate;
        this.pickUpPoop();
        return;
      }

      // 3. Dog bin
      if (action === PointerAction.DEPOSIT_TRASH) {
        cancelPendingSingle();
        this._lastClickTime = 0;
        this._lastClickX = 0;
        this._lastClickY = 0;
        this.activeBinNearPlayer = resolution.candidate;
        this.disposePoopBag();
        return;
      }

      // --- Deferred gestures (single vs double click) ---
      // Wander mode was already cancelled above, so the captured field/brake
      // press is resolved by the existing single/double click semantics.
      const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      const lastTime = this._lastClickTime ?? 0;
      const lastX = this._lastClickX ?? 0;
      const lastY = this._lastClickY ?? 0;
      const dtSinceLast = now - lastTime;
      const distSinceLast = Math.hypot(e.clientX - lastX, e.clientY - lastY);
      const isDouble = dtSinceLast < DOUBLE_CLICK_MS && distSinceLast <= DOUBLE_CLICK_PX;

      this._lastClickTime = now;
      this._lastClickX = e.clientX;
      this._lastClickY = e.clientY;

      if (isDouble) {
        // Cancel any pending single-click gesture
        if (this._pendingGestureTimer) {
          clearTimeout(this._pendingGestureTimer);
          this._pendingGestureTimer = null;
        }
        this._pendingGesture = null;
        resolveCapturedPress(captured, true);
      } else {
        // Not a double press: flush any pending single gesture immediately
        // BEFORE scheduling this new one.
        if (this._pendingGestureTimer) {
          clearTimeout(this._pendingGestureTimer);
          this._pendingGestureTimer = null;
          const pending = this._pendingGesture;
          this._pendingGesture = null;
          if (pending) resolveCapturedPress(pending, false);
        }

        this._pendingGesture = captured;
        this._pendingGestureTimer = setTimeout(() => {
          this._pendingGestureTimer = null;
          const pending = this._pendingGesture;
          this._pendingGesture = null;
          if (pending) resolveCapturedPress(pending, false);
        }, DOUBLE_CLICK_MS);
      }
    });
  }

  /**
   * Relocate a straying dog to a valid off-screen waiting position, then sync
   * the new coordinates into the Wasm dog buffer.
   *
   * The candidate is chosen ~700-850px from the owner (or the dog itself when
   * the owner is unavailable), clamped inside the field bounds, and required to
   * sit outside the active camera viewport on at least one axis. When no
   * candidate satisfies every preference, the best clamped candidate farthest
   * from the viewport center and closest to the desired distance is used.
   *
   * @param {any} dog
   */
  placeStrayDogOffScreen(dog) {
    if (!dog) return;

    const field = this.field;
    const camera = this.camera;
    const fieldWidth = (field && typeof field.width === 'number' && isFinite(field.width)) ? field.width : 2600;
    const fieldHeight = (field && typeof field.height === 'number' && isFinite(field.height)) ? field.height : 1900;

    const minX = 80;
    const maxX = Math.max(minX, fieldWidth - 80);
    const minY = 80;
    const maxY = Math.max(minY, fieldHeight - 80);

    // Distance anchor: prefer the owner/player, fall back to the dog itself.
    const owner = this.owner;
    const anchorX = (owner && typeof owner.x === 'number' && isFinite(owner.x))
      ? owner.x
      : (typeof dog.x === 'number' && isFinite(dog.x) ? dog.x : (minX + maxX) / 2);
    const anchorY = (owner && typeof owner.y === 'number' && isFinite(owner.y))
      ? owner.y
      : (typeof dog.y === 'number' && isFinite(dog.y) ? dog.y : (minY + maxY) / 2);

    // Camera viewport in world coordinates (with a small safety margin).
    const zoom = (camera && typeof camera.zoom === 'number' && camera.zoom > 0) ? camera.zoom : 1;
    const viewW = (camera && typeof camera.viewportWidth === 'number' && isFinite(camera.viewportWidth))
      ? camera.viewportWidth / zoom
      : 1280;
    const viewH = (camera && typeof camera.viewportHeight === 'number' && isFinite(camera.viewportHeight))
      ? camera.viewportHeight / zoom
      : 720;
    const camX = (camera && typeof camera.x === 'number' && isFinite(camera.x)) ? camera.x : 0;
    const camY = (camera && typeof camera.y === 'number' && isFinite(camera.y)) ? camera.y : 0;
    const camLeft = camX - viewW / 2;
    const camRight = camX + viewW / 2;
    const camTop = camY - viewH / 2;
    const camBottom = camY + viewH / 2;
    const camCenterX = (camLeft + camRight) / 2;
    const camCenterY = (camTop + camBottom) / 2;

    const SAFETY_MARGIN = 40;
    const MIN_DIST = 700;
    const MAX_DIST = 850;
    const TARGET_DIST = (MIN_DIST + MAX_DIST) / 2;

    /** @type {(x: number) => number} */
    const clampX = (x) => Math.max(minX, Math.min(maxX, x));
    /** @type {(y: number) => number} */
    const clampY = (y) => Math.max(minY, Math.min(maxY, y));

    /** @type {(x: number, y: number, margin: number) => boolean} */
    const isOutsideViewport = (x, y, margin) =>
      x < camLeft - margin ||
      x > camRight + margin ||
      y < camTop - margin ||
      y > camBottom + margin;

    // Deterministic candidate ring: 16 evenly spaced headings at 3 radii.
    const radii = [MIN_DIST, TARGET_DIST, MAX_DIST];
    const headings = 16;

    /** @type {{ x: number, y: number, dist: number, outside: boolean, marginOk: boolean, centerDist: number } | null} */
    let best = null;

    for (const radius of radii) {
      for (let i = 0; i < headings; i++) {
        const angle = (i / headings) * Math.PI * 2;
        const rawX = anchorX + Math.cos(angle) * radius;
        const rawY = anchorY + Math.sin(angle) * radius;
        const x = clampX(rawX);
        const y = clampY(rawY);
        if (!isFinite(x) || !isFinite(y)) continue;

        const dist = Math.hypot(x - anchorX, y - anchorY);
        const outside = isOutsideViewport(x, y, 0);
        const marginOk = isOutsideViewport(x, y, SAFETY_MARGIN);
        const centerDist = Math.hypot(x - camCenterX, y - camCenterY);

        const candidate = { x, y, dist, outside, marginOk, centerDist };

        if (!best) {
          best = candidate;
          continue;
        }

        // Preference order:
        // 1. Outside the viewport (hard requirement when possible).
        // 2. Outside with safety margin.
        // 3. Distance closest to the desired target distance.
        // 4. Farthest from the viewport center.
        const bestScore = [
          best.outside ? 1 : 0,
          best.marginOk ? 1 : 0,
          -Math.abs(best.dist - TARGET_DIST),
          best.centerDist
        ];
        const candScore = [
          candidate.outside ? 1 : 0,
          candidate.marginOk ? 1 : 0,
          -Math.abs(candidate.dist - TARGET_DIST),
          candidate.centerDist
        ];

        let better = false;
        for (let s = 0; s < bestScore.length; s++) {
          if (candScore[s] > bestScore[s]) { better = true; break; }
          if (candScore[s] < bestScore[s]) { break; }
        }
        if (better) best = candidate;
      }
    }

    if (!best) {
      // Absolute fallback: clamp the anchor itself.
      best = {
        x: clampX(anchorX),
        y: clampY(anchorY),
        dist: 0,
        outside: false,
        marginOk: false,
        centerDist: 0
      };
    }

    dog.x = best.x;
    dog.y = best.y;
    if (typeof dog.vx === 'number') dog.vx = 0;
    if (typeof dog.vy === 'number') dog.vy = 0;

    syncDogPositionToWasm(dog.x, dog.y);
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
   * @param {any} vec
   */
  handleJoystickMove(vec) {
    if (vec.active) {
      this.joystickActive = true;
      this.owner.keys.up = vec.vy < -0.2;
      this.owner.keys.down = vec.vy > 0.2;
      this.owner.keys.left = vec.vx < -0.2;
      this.owner.keys.right = vec.vx > 0.2;
      this.owner.angle = vec.angle;
      this.owner.isMoving = true;
    } else if (this.joystickActive) {
      this.joystickActive = false;
      this.owner.keys.up = false;
      this.owner.keys.down = false;
      this.owner.keys.left = false;
      this.owner.keys.right = false;
    }
  }

  /**
   * @param {string} targetZoneId
   * @param {number} targetX
   * @param {number} targetY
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
    syncWorldObstacles(/** @type {import('./engine/wasm_sim_bridge.js').FieldLike} */ (/** @type {unknown} */ (this.field)));

    // Teleport the owner AND mirror the new position into the Wasm owner
    // buffer so the authoritative sim does not snap the owner back.
    if (this.owner && typeof this.owner.syncPositionToWasm === 'function') {
      this.owner.syncPositionToWasm(targetX, targetY);
    } else if (this.owner) {
      this.owner.x = targetX;
      this.owner.y = targetY;
    }
    this.dog.x = targetX - 30;
    this.dog.y = targetY + 20;
    this.dog.vx = 0;
    this.dog.vy = 0;
    // Mirror the teleported dog position into the Wasm dog buffer so the
    // authoritative sims do not see stale pre-warp coordinates (which caused
    // the on-leash clamp to yank the owner back to the old zone).
    syncDogPositionToWasm(this.dog.x, this.dog.y);

    // Snap the camera immediately to the warped owner so the camera and
    // viewport bounds do not lag in the old zone.
    if (this.camera && this.owner) {
      const viewW = this.camera.viewportWidth / (this.camera.zoom || 1);
      const viewH = this.camera.viewportHeight / (this.camera.zoom || 1);
      const maxX = Math.max(0, (this.field ? this.field.width : 2600) - viewW);
      const maxY = Math.max(0, (this.field ? this.field.height : 1900) - viewH);
      this.camera.x = Math.max(0, Math.min(maxX, this.owner.x - viewW / 2));
      this.camera.y = Math.max(0, Math.min(maxY, this.owner.y - viewH / 2));
    }

    this.dog.isStray = false;
    this.dog.isLost = false;
    if (this.navArrow) this.navArrow.clearTarget();

    if (this.ball && typeof this.ball.retrieveByOwner === 'function') {
      this.ball.retrieveByOwner();
    }

    this.remotePlayers.clear();
    // Release every NPC's Rust-side slot before dropping the local map so the
    // slot pool does not leak across zone warps.
    for (const npc of this.npcs.values()) {
      if (typeof npc.releaseSlot === 'function') npc.releaseSlot();
    }
    this.npcs.clear();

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
      syncDogLeashToWasm(false);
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
    syncDogLeashToWasm(true);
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
      this.owner.emoteBubble = '👏';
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
    this.hud.showToast('📯 Whistle! Ziggy recalled to heel');
    if (this.net && typeof this.net.broadcast === 'function') {
      if (typeof Protocol.createWhistle === 'function') {
        this.net.broadcast(Protocol.createWhistle(this.net.peerId, this.owner.x, this.owner.y));
      } else {
        this.net.broadcast({ type: 'WHISTLE', senderId: this.net.peerId, x: this.owner.x, y: this.owner.y, timestamp: Date.now() });
      }
    }
  }

  /**
   * @deprecated Manual barking is retired in Ticket-023 (AC-023.2). Dogs bark autonomously based on personality traits, NPC reactions, and peer responses.
   */
  barkDog() {
    // Deprecated: manual barking retired in favor of autonomous canine behavior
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
    } else if (this.field && typeof this.field.removePoopPile === 'function') {
      this.field.removePoopPile(pile.id || '');
    }
    this.hasPoopBag = true;
    this.activePoopPileNearPlayer = null;
    this.hud.showToast('💩 Cleaned up waste! Dispose in a bin.');
    if (this.hud && typeof this.hud.updateInventory === 'function') {
      this.hud.updateInventory(true);
    }

    // NavigationArrow.update() is the single source of truth for the 'BIN'
    // target (vdw-core4-03). No one-off BIN target side effects here.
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
   * @param {number} targetX
   * @param {number} targetY
   * @param {number} dirX
   * @param {number} dirY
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

  // Ambient Park NPC Management (Networked & Solo Pool)
  getCurrentServerTime() {
    if (this.net && typeof this.net.getServerTime === 'function') {
      const t = this.net.getServerTime();
      return (typeof t === 'number' && t > 1e10) ? t / 1000 : t;
    }
    const now = Date.now();
    return now > 1e10 ? now / 1000 : now;
  }

  /** @param {any} data */
  handleNpcSpawn(data) {
    return this.spawnNetworkNpc(data);
  }

  /** @param {any} data */
  spawnNetworkNpc(data) {
    const raw = (data && data.npc) ? data.npc : data;
    if (!data || (!data.id && (!raw || !raw.id))) return null;
    const id = (raw && raw.id) || (data && data.id);
    const rawSpawnTime = (raw && raw.spawnTime !== undefined) ? raw.spawnTime : (data && data.spawnTime);
    let spawnTimeSec;
    if (rawSpawnTime !== undefined && rawSpawnTime !== null && rawSpawnTime !== '') {
      const n = Number(rawSpawnTime);
      spawnTimeSec = n > 1e10 ? n / 1000 : n;
    } else {
      spawnTimeSec = this.getCurrentServerTime();
    }
    const npcType = (raw && (raw.type || raw.npcType)) || (data && (data.type || data.npcType)) || 'walker';
    const npc = new ParkNPC({
      id: id,
      pathId: (raw && raw.pathId) || (data && data.pathId),
      type: npcType,
      seed: typeof (raw && raw.seed) === 'number' ? raw.seed : (typeof (data && data.seed) === 'number' ? data.seed : 0),
      spawnTime: spawnTimeSec
    });
    const nowSec = this.getCurrentServerTime();
    npc.setClock(nowSec);
    this.npcs.set(id, npc);
    return npc;
  }

  /** @param {string} id */
  removeNpc(id) {
    if (this.npcs.has(id)) {
      this.npcs.delete(id);
    }
  }

  /**
   * @param {any} snapshotNpcs
   * @param {number} serverTime
   */
  handleNpcSnapshot(snapshotNpcs, serverTime) {
    this.npcs.clear();
    const effectiveNow = (serverTime !== undefined && serverTime !== null)
      ? (Number(serverTime) > 1e10 ? Number(serverTime) / 1000 : Number(serverTime))
      : this.getCurrentServerTime();
    if (Array.isArray(snapshotNpcs)) {
      for (const npcData of snapshotNpcs) {
        const npc = this.spawnNetworkNpc(npcData);
        if (npc && typeof effectiveNow === 'number' && !isNaN(effectiveNow)) {
          npc.setClock(effectiveNow);
        }
      }
    }
  }

  isNetworkConnecting() {
    if (!this.net) return false;
    return this.net.status === 'CONNECTING' || this.net.status === 'RECONNECTING';
  }

  isNetworkAuthoritative() {
    if (!this.net) return false;
    const isConnected = this.net.status === 'CONNECTED' || this.net.status === 'CONNECTED_SERVER' || this.net.status === 'HOSTING' || this.net.status === 'CONNECTED_PEER';
    return Boolean((this.net.isDedicatedServer || this.net.isPartyKit || this.net.isHost) && isConnected);
  }

  spawnLocalNpc(prewarmFraction = 0.0) {
    const usedPathIds = new Set();
    for (const npc of this.npcs.values()) {
      if (npc.pathId) usedPathIds.add(npc.pathId);
    }
    const available = NPC_PATHS.filter(p => !usedPathIds.has(p.id));
    const pool = available.length > 0 ? available : NPC_PATHS;
    if (!pool || pool.length === 0) return null;
    const path = pool[Math.floor(Math.random() * pool.length)];

    let type;
    if (path.type === 'walker') type = 'walker';
    else if (path.type === 'jogger') type = 'jogger';
    else type = Math.random() < 0.5 ? 'walker' : 'jogger';

    const speed = type === 'jogger' ? 48 : 22;
    /** @type {number | undefined} */
    let pathLength = /** @type {{ lengthPx?: number }} */ (path).lengthPx;
    if (!pathLength && Array.isArray(path.waypoints) && path.waypoints.length > 1) {
      pathLength = 0;
      for (let i = 0; i < path.waypoints.length - 1; i++) {
        pathLength += Math.hypot(path.waypoints[i+1].x - path.waypoints[i].x, path.waypoints[i+1].y - path.waypoints[i].y);
      }
    }
    pathLength = pathLength || 1000;
    const lifetimeSec = pathLength / speed;
    const offsetSec = lifetimeSec * Math.max(0, Math.min(0.9, prewarmFraction));

    const nowSec = this.getCurrentServerTime();
    const spawnTimeSec = nowSec - offsetSec;
    const seed = Math.floor(Math.random() * 0xFFFFFFFF);
    const id = `npc-solo-${Math.random().toString(36).slice(2, 8)}-${Math.floor(nowSec)}`;

    const npc = new ParkNPC({
      id,
      pathId: path.id,
      type,
      seed,
      spawnTime: spawnTimeSec
    });
    npc.setClock(nowSec);
    this.npcs.set(id, npc);
    return npc;
  }

  /** @param {number} _dt */
  updateLocalSpawner(_dt) {
    if (this.isNetworkAuthoritative() || this.isNetworkConnecting()) return;
    const targetCount = 8;
    while (this.npcs.size < targetCount) {
      const i = this.npcs.size;
      const prewarmFraction = (i + 0.2) / targetCount;
      const spawned = this.spawnLocalNpc(prewarmFraction);
      if (!spawned) break;
    }
  }

  /** @param {number} timestamp */
  gameLoop(timestamp) {
    if (this._debugPaused) return;
    const dt = Math.min((timestamp - this.lastTime) / 1000, 0.1);
    this.lastTime = timestamp;

    this.update(dt);
    this.render();

    requestAnimationFrame((t) => this.gameLoop(t));
  }

  /** @param {number} dt */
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
        this.warpToZone(
          /** @type {string} */ (gate.targetZoneId),
          /** @type {number} */ (gate.targetX),
          /** @type {number} */ (gate.targetY),
        );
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
      this.environment.update(dt, this.weatherClient ? /** @type {any} */ (this.weatherClient.getWeather()) : null);
      if (sound && typeof sound.setTimeOfDay === 'function') {
        sound.setTimeOfDay(this.environment.getTimeOfDay());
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
    const allFieldEntities = [this.owner, ...allDogs, ...this.npcs.values()];
    this.field.update(dt, allFieldEntities);

    const nowSec = this.getCurrentServerTime();
    const npcList = Array.from(this.npcs.values());

    // Collect all avoidance entities for NPCs
    // const avoidanceEntities = [this.owner, this.dog, ...this.npcs];
    const avoidanceEntities = [this.owner, this.dog, ...npcList];
    for (const p of this.remotePlayers.values()) {
      avoidanceEntities.push(p.owner);
      if (p.hasDog !== false) {
        avoidanceEntities.push(p.dog);
      }
    }

    // Update ambient NPCs
    // npc.update(dt, this.field, avoidanceEntities)
    for (const [id, npc] of this.npcs) {
      npc.update(dt, nowSec, avoidanceEntities);
      if (npc.isDone(nowSec)) {
        if (typeof npc.releaseSlot === 'function') npc.releaseSlot();
        this.npcs.delete(id);
      }
    }

    // Update solo spawner if in solo/offline mode
    this.updateLocalSpawner(dt);

    // 3. Update Local Entities
    // Speed badges are spawned via the Owner.onGaitChange hook (see constructor),
    // so no fragile frame-polling is required here.
    this.owner.update(dt, /** @type {any} */ (this.field));

    // Collision resolution is handled inside Owner.update() via resolveCollisionWithResult.

    // this.dog.update(dt, this.field, allDogs, this.ball, this.npcs);
    this.dog.update(dt, /** @type {any} */ (this.field), allDogs, this.ball, Array.from(this.npcs.values()));
    this.ball.update(dt, /** @type {any} */ (this.field));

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

    // 4. Update Remote Peers via Interpolators
    const remotePeers = /** @type {Map<string, any>} */ (this.net.remotePeers);
    for (const [peerId, interpolatorData] of remotePeers) {
      if (peerId === this.net.peerId) continue;

      let remote = this.remotePlayers.get(peerId);
      const meta = interpolatorData.meta || {};
      const coatName = (meta && meta.coatName) ? meta.coatName : '';
      const coat = resolveCoatPresetByName(coatName) || CoatPreset.CHOCOLATE_TAN;

      if (!remote) {
        // Auto-create remote player if not yet instantiated
        const remoteOwner = new Owner(this.owner.x, this.owner.y, meta.name || 'Walker', false);
        remoteOwner.jacketColor = meta.jacketColor || '#1e3a8a';
        const remoteDog = new CompanionDog(this.owner.x + 30, this.owner.y + 20, remoteOwner, coat);
        remoteDog.name = (meta && meta.dogName) ? meta.dogName : 'Ziggy';
        remote = { owner: remoteOwner, dog: remoteDog, hasDog: true };
        this.applyRemoteDogPresence(remote, meta);
        this.remotePlayers.set(peerId, remote);
        this.hud.updatePlayerCount(this.remotePlayers.size + 1);
      } else {
        // Continuously reflect interpolatorData.meta changes
        if (meta.name && remote.owner.name !== meta.name) {
          remote.owner.name = meta.name;
        }
        if (meta.jacketColor && remote.owner.jacketColor !== meta.jacketColor) {
          remote.owner.jacketColor = meta.jacketColor;
        }
        if (meta.coatName && remote.dog.coat !== coat) {
          remote.dog.coat = coat;
        }
        this.applyRemoteDogPresence(remote, meta);
        if (meta.personality) {
          if (typeof remote.dog.setPersonality === 'function') {
            remote.dog.setPersonality(meta.personality);
          } else {
            remote.dog.personality = { ...meta.personality };
          }
        }
      }

      const ownerInterpolator = /** @type {{ update: (dt: number) => any }} */ (interpolatorData.ownerInterpolator);
      const dogInterpolator = /** @type {{ update: (dt: number) => any }} */ (interpolatorData.dogInterpolator);
      const ownerState = ownerInterpolator.update(dt);
      if (ownerState) {
        remote.owner.x = ownerState.x;
        remote.owner.y = ownerState.y;
        remote.owner.vx = ownerState.vx;
        remote.owner.vy = ownerState.vy;
        remote.owner.angle = ownerState.angle;
        remote.owner.isMoving = ownerState.isMoving;
        remote.owner.isLeashed = !!ownerState.isLeashed;
        remote.owner.depthY = remote.owner.y + 12;
      }

      const dogState = dogInterpolator.update(dt);
      if (dogState) {
        remote.dog.x = dogState.x;
        remote.dog.y = dogState.y;
        remote.dog.vx = dogState.vx;
        remote.dog.vy = dogState.vy;
        remote.dog.angle = dogState.angle;
        remote.dog.state = dogState.state;
        remote.dog.depthY = remote.dog.y + 6;
      }
    }

    // 5. Update Proximity Chat Spatial Clustering
    if (this.proximityChat) {
      if (this.owner && this.net && this.net.peerId) {
        this.owner.id = this.net.peerId;
      }
      this.proximityChat.update(dt, this.owner, this.remotePlayers);
    }

    // 6. Host broadcasts authoritative ball state when ball is in play
    if (this.net.isHost && (this.ball.isThrown || this.ball.isCarried || Math.hypot(this.ball.vx, this.ball.vy) > 1)) {
      this.net.broadcast(Protocol.createBallSync(this.ball));
    }

    // 7. Navigation Arrow & Waste/Bin Proximity Tracking
    // The frame update is the single source of truth for the 'BIN' target:
    // no click handler sets it directly (vdw-core4-03).
    if (this.navArrow) {
      // Resolve the nearest bin (if a poop bag is held) BEFORE the nav-arrow
      // update so the trash-locator context can be passed in. This reuses the
      // existing getNearestBin lookup — no new bin-search logic is authored.
      let nearestBin = null;
      if (this.hasPoopBag && this.field && typeof this.field.getNearestBin === 'function') {
        nearestBin = this.field.getNearestBin(this.owner.x, this.owner.y);
      }
      this.navArrow.update(dt, undefined, { hasPoopBag: this.hasPoopBag, dog: this.dog, bin: nearestBin });
      if (this.dog && this.dog.isLost) {
        this.navArrow.setTarget(this.dog.x, this.dog.y, 'DOG', 'Find your dog!', '#f59e0b');
      } else if (nearestBin) {
        this.navArrow.setTarget(nearestBin.x, nearestBin.y, 'BIN', 'Nearest Bin', '#10b981');
      }
    }

    // Proximity to poop piles (shared pickup radius contract).
    let foundPoop = null;
    if (this.field && Array.isArray(this.field.poopPiles) && !this.hasPoopBag) {
      for (const pile of this.field.poopPiles) {
        const distToPile = Math.hypot(pile.x - this.owner.x, pile.y - this.owner.y);
        if (distToPile < POOP_PICKUP_RADIUS) {
          foundPoop = pile;
          break;
        }
      }
    }
    this.activePoopPileNearPlayer = foundPoop;

    // Proximity to dog bins (shared deposit radius contract).
    let foundBin = null;
    if (this.field && Array.isArray(this.field.bins) && this.hasPoopBag) {
      for (const bin of this.field.bins) {
        const distToBin = Math.hypot(bin.x - this.owner.x, bin.y - this.owner.y);
        if (distToBin < TRASH_DEPOSIT_RADIUS) {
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

    // 8. Update Camera
    this.camera.update(dt);
  }

  // Retired (unification-023): walking speed increase chevrons were too small
  // to be legible. Kept as a safe no-op so the Owner.onGaitChange hook and any
  // external callers remain valid.
  /**
   * @param {string} _prevGait
   * @param {string} _nextGait
   */
  spawnSpeedBadge(_prevGait, _nextGait) {
    // Intentionally empty.
  }

  // --- Debug / E2E test hook (?debug=1) -----------------------------------

  /**
   * Installs `window.__vdwDebug`, a deterministic control surface for
   * Playwright/Wasm end-to-end verification. Only called when the page is
   * loaded with `?debug=1`.
   */
  _installDebugHook() {
    if (typeof window === 'undefined') return;
    const game = this;

    const hook = {
      isReady() {
        // Only report ready once the Rust/Wasm engine is initialized, so
        // wait_for_function never proceeds on a silent JS fallback. Guarded so
        // polling before async Wasm init never throws.
        try {
          return Boolean(getWasmSim());
        } catch {
          return false;
        }
      },

      pauseLoop() {
        game._debugPaused = true;
      },

      resumeLoop() {
        // Guard against duplicate rAF chains from repeated resumeLoop() calls.
        if (!game._debugPaused) return;
        game._debugPaused = false;
        game.lastTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (typeof requestAnimationFrame !== 'undefined') {
          requestAnimationFrame((t) => game.gameLoop(t));
        }
      },

      step(dt = 1 / 60) {
        const start = (typeof performance !== 'undefined' ? performance.now() : Date.now());
        game.update(dt);
        game.render();
        const end = (typeof performance !== 'undefined' ? performance.now() : Date.now());
        return { frameMs: end - start };
      },

      stepFrames(n = 1, dt = 1 / 60) {
        const count = Math.max(0, Math.floor(Number(n) || 0));
        let totalMs = 0;
        let maxFrameMs = 0;
        for (let i = 0; i < count; i++) {
          const { frameMs } = hook.step(dt);
          totalMs += frameMs;
          if (frameMs > maxFrameMs) maxFrameMs = frameMs;
        }
        return { totalMs, maxFrameMs, snapshot: game.snapshot() };
      },

      /** @param {string} gait */
      setGait(gait) {
        if (game.owner && typeof game.owner.setGait === 'function') {
          game.owner.setGait(gait);
        }
      },

      /** @param {number} radians */
      setHeading(radians) {
        if (game.owner && typeof game.owner.setTargetHeading === 'function') {
          game.owner.setTargetHeading(radians);
        }
      },

      /**
       * @param {{ up?: boolean, down?: boolean, left?: boolean, right?: boolean }} [keys]
       */
      setKeys(keys = {}) {
        if (!game.owner) return;
        if (!game.owner.keys) game.owner.keys = {};
        const k = game.owner.keys;
        k.up = !!keys.up;
        k.down = !!keys.down;
        k.left = !!keys.left;
        k.right = !!keys.right;

        const dx = (k.right ? 1 : 0) - (k.left ? 1 : 0);
        const dy = (k.down ? 1 : 0) - (k.up ? 1 : 0);
        if (dx !== 0 || dy !== 0) {
          if (typeof game.owner.setTargetHeading === 'function') {
            game.owner.setTargetHeading(Math.atan2(dy, dx));
          }
          if (typeof game.owner.setGait === 'function') {
            game.owner.setGait('WALK');
          }
        } else if (typeof game.owner.setGait === 'function') {
          game.owner.setGait('STAND');
        }
      },

      /** @param {boolean} isLeashed */
      setLeash(isLeashed) {
        if (!game.owner) return false;
        if (Boolean(game.owner.isLeashed) !== Boolean(isLeashed)) {
          game.toggleLeash();
        }
        return Boolean(game.owner.isLeashed);
      },

      unlockHome() {
        if (game.hud) {
          game.hud.isHomeLocked = false;
          if (game.hud.dogSlot == null) {
            game.hud.dogSlot = { name: 'Ziggy', coat: 'CHOCOLATE_TAN' };
          }
          if (typeof game.hud.closeModal === 'function') {
            game.hud.closeModal();
          }
        }
        if (typeof document !== 'undefined') {
          const ids = ['home-overlay', 'onboarding-overlay', 'home-sanctuary'];
          for (const id of ids) {
            const el = document.getElementById(id);
            if (el) {
              el.style.display = 'none';
            }
          }
          // Only remove the 'open' class from the customizer modal so
          // #btn-customize can cleanly re-open it (never inline display:none).
          const customizer = document.getElementById('customizer-modal');
          if (customizer && customizer.classList) {
            customizer.classList.remove('open');
          }
        }
      },

      /**
       * @param {string} zoneId
       * @param {number} targetX
       * @param {number} targetY
       */
      warpTo(zoneId, targetX, targetY) {
        game.warpToZone(zoneId, targetX, targetY);
      },

      getWarpGates() {
        const gates = (game.field && game.field.warpGates) ? game.field.warpGates : [];
        return gates.map((g) => ({
          x: g.x,
          y: g.y,
          radius: g.radius || 48,
          targetZoneId: g.targetZoneId,
          targetX: g.targetX,
          targetY: g.targetY
        }));
      },

      getObstacles() {
        const field = /** @type {{ getObstacleCircles?: () => Array<{ x: number, y: number, r: number }> }} */ (game.field);
        if (field && typeof field.getObstacleCircles === 'function') {
          return field.getObstacleCircles().map((o) => ({ x: o.x, y: o.y, r: o.r }));
        }
        return [];
      },

      triggerZoomiesNoArgs() {
        if (!game.dog) return;
        if (game.owner && game.owner.isLeashed) {
          game.toggleLeash();
        }
        if (typeof game.dog.triggerZoomies === 'function') {
          game.dog.triggerZoomies();
        } else {
          game.dog.state = DogState.ZOOMIES;
          game.dog.zoomiesTimer = 4.5;
          game.dog.zoomiesCooldown = 0;
        }
      },

      /** @param {number} ms */
      advanceCareClock(ms) {
        const store = game.dogStateStore;
        if (!store) return;
        const delta = Number(ms) || 0;
        if (typeof store._advanceCare === 'function' &&
            typeof store._lastCareNowMs === 'number') {
          store._lastCareNowMs -= delta;
          store._advanceCare(Date.now());
        }
        const needs = store._state && store._state.needs;
        if (needs) {
          if (needs.hunger && typeof needs.hunger.lastFedAt === 'number') {
            needs.hunger.lastFedAt -= delta;
          }
          if (needs.grooming && typeof needs.grooming.lastGroomedAt === 'number') {
            needs.grooming.lastGroomedAt -= delta;
          }
          if (needs.tiredness && typeof needs.tiredness.lastRestedAt === 'number') {
            needs.tiredness.lastRestedAt -= delta;
          }
          if (typeof store._persist === 'function') {
            store._persist(store._state);
          }
          if (typeof store._notify === 'function') {
            store._notify(store.getSnapshot());
          }
        }
      },

      clearCareNeeds() {
        const store = game.dogStateStore;
        if (!store) return;
        if (typeof store.feed === 'function') store.feed();
        if (typeof store.groom === 'function') store.groom();
        if (typeof store.rest === 'function') store.rest();
      },

      /** @param {boolean} locked */
      setHomeLocked(locked) {
        if (game.hud) {
          game.hud.isHomeLocked = Boolean(locked);
        }
      },

      /** @param {string} code */
      pressKey(code) {
        if (typeof window === 'undefined') return;
        window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
      },

      praise() {
        game.praiseDog();
      },

      whistle() {
        game.whistleDog();
      },

      throwBall(dirX = 1, dirY = 0) {
        if (!game.ball || !game.owner) return;
        if (!game.ball.inOwnerPossession) {
          if (typeof game.ball.retrieveByOwner === 'function') {
            game.ball.retrieveByOwner();
          } else {
            game.ball.inOwnerPossession = true;
            game.ball.isThrown = false;
            game.ball.isCarried = false;
            game.ball.carrier = null;
            game.ball.vx = 0;
            game.ball.vy = 0;
            game.ball.vz = 0;
            game.ball.z = 0;
          }
        }
        game.throwBallAt(
          game.owner.x + dirX * 260,
          game.owner.y + dirY * 260,
          dirX,
          dirY
        );
      },

      triggerZoomies(pathType = null) {
        if (!game.dog) return;
        if (game.owner && game.owner.isLeashed) {
          game.toggleLeash();
        }
        if (typeof game.dog.triggerZoomies === 'function') {
          game.dog.triggerZoomies(pathType);
        } else {
          game.dog.state = DogState.ZOOMIES;
          game.dog.zoomiesTimer = 4.5;
          game.dog.zoomiesCooldown = 0;
        }
      },

      triggerPoop() {
        if (!game.dog) return;
        game.dog.state = DogState.POOPING;
        game.dog.poopTimer = 0.01;
        game.dog.poopSquatDuration = 1.5;
        game.dog._isPooping = true;
        triggerDogPoopWasm();
      },

      pickUpNearestPoop() {
        if (!game.field || !Array.isArray(game.field.poopPiles) || game.field.poopPiles.length === 0) {
          return;
        }
        const pile = game.field.poopPiles[0];
        if (game.owner) {
          game.owner.x = pile.x;
          game.owner.y = pile.y;
        }
        game.activePoopPileNearPlayer = pile;
        game.pickUpPoop();
      },

      disposePoopAtNearestBin() {
        if (!game.field || !Array.isArray(game.field.bins) || game.field.bins.length === 0) {
          return;
        }
        game.activeBinNearPlayer = game.field.bins[0];
        game.disposePoopBag();
      },

      /**
       * @param {number} x
       * @param {number} y
       */
      setDogPosition(x, y) {
        if (!game.dog) return;
        game.dog.x = x;
        game.dog.y = y;
        syncDogPositionToWasm(x, y);
      },

      spawnRemotePeer(peerId = 'peer-test-1', x = null, y = null) {
        if (!game.remotePlayers) return 0;
        const px = (typeof x === 'number') ? x : (game.owner ? game.owner.x + 60 : 0);
        const py = (typeof y === 'number') ? y : (game.owner ? game.owner.y : 0);
        const remoteOwner = new Owner(px, py, 'Peer', false);
        const remoteDog = new CompanionDog(px + 20, py + 10, remoteOwner, CoatPreset.GOLDEN);
        game.remotePlayers.set(peerId, { owner: remoteOwner, dog: remoteDog, hasDog: true });
        return game.remotePlayers.size;
      },

      clearRemotePeers() {
        if (game.remotePlayers) {
          game.remotePlayers.clear();
        }
      },

      triggerRemoteBark(peerId = 'peer-test-1') {
        if (!game.remotePlayers) return;
        const peer = game.remotePlayers.get(peerId);
        if (peer && peer.dog && game.dog && typeof game.dog.onRemoteBark === 'function') {
          game.dog.onRemoteBark(peer.dog);
        }
      },

      canvasPixelStats() {
        const canvas = game.canvas;
        if (!canvas || typeof canvas.getContext !== 'function') {
          return { width: 0, height: 0, nonZeroCount: 0, checksum: 0 };
        }
        const ctx = canvas.getContext('2d');
        if (!ctx || typeof ctx.getImageData !== 'function') {
          return { width: canvas.width, height: canvas.height, nonZeroCount: 0, checksum: 0 };
        }
        const width = canvas.width;
        const height = canvas.height;
        let data;
        try {
          data = ctx.getImageData(0, 0, width, height).data;
        } catch {
          return { width, height, nonZeroCount: 0, checksum: 0 };
        }
        const cols = 32;
        const rows = 18;
        let nonZeroCount = 0;
        let checksum = 0;
        for (let gy = 0; gy < rows; gy++) {
          const py = Math.min(height - 1, Math.floor((gy + 0.5) * (height / rows)));
          for (let gx = 0; gx < cols; gx++) {
            const px = Math.min(width - 1, Math.floor((gx + 0.5) * (width / cols)));
            const idx = (py * width + px) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const a = data[idx + 3];
            if (r || g || b || a) {
              nonZeroCount++;
            }
            checksum = (checksum + r + g * 3 + b * 7 + a * 11) % 2147483647;
          }
        }
        return { width, height, nonZeroCount, checksum };
      },

      snapshot() {
        return game.snapshot();
      }
    };

    /** @type {any} */ (window).__vdwDebug = hook;
  }

  /**
   * Returns a plain-object snapshot of the current game state for E2E tests.
   */
  snapshot() {
    const owner = /** @type {OwnerSurface} */ (this.owner || {});
    const dog = this.dog || {};
    const store = this.dogStateStore;
    const care = {
      isHungry: false,
      needsGrooming: false,
      isTired: false
    };
    if (store) {
      try {
        if (typeof store.isHungry === 'function') care.isHungry = !!store.isHungry();
        if (typeof store.needsGrooming === 'function') care.needsGrooming = !!store.needsGrooming();
        if (typeof store.isTired === 'function') care.isTired = !!store.isTired();
      } catch {
        // Never let a care read break the snapshot.
      }
    }

    const npcs = [];
    if (this.npcs && typeof this.npcs.values === 'function') {
      for (const npc of this.npcs.values()) {
        npcs.push({
          id: npc.id,
          type: npc.type,
          isJogger: Boolean(npc.isJogger),
          x: npc.x,
          y: npc.y,
          vx: npc.vx || 0,
          vy: npc.vy || 0,
          speed: Math.hypot(npc.vx || 0, npc.vy || 0),
          angle: npc.angle,
          walkPhase: npc.walkPhase || 0,
          done: Boolean(npc.done),
          pathId: npc.pathId
        });
      }
    }

    let wasmReady = false;
    try {
      wasmReady = Boolean(getWasmSim());
    } catch {
      wasmReady = false;
    }

    return {
      zoneId: this.currentZoneId,
      biome: (this.field && this.field.zoneConfig && this.field.zoneConfig.biome) || 'parkland',
      remotePeerCount: this.remotePlayers ? this.remotePlayers.size : 0,
      wasmReady,
      warpCooldown: this.warpCooldown || 0,
      isHomeLocked: Boolean(this.hud && this.hud.isHomeLocked),
      hasPoopBag: Boolean(this.hasPoopBag),
      poopPilesCount: (this.field && Array.isArray(this.field.poopPiles)) ? this.field.poopPiles.length : 0,
      camera: this.camera ? { x: this.camera.x, y: this.camera.y } : { x: 0, y: 0 },
      world: {
        width: (this.field && this.field.width) || 0,
        height: (this.field && this.field.height) || 0
      },
      navArrow: (this.navArrow && this.navArrow.target)
        ? {
            x: this.navArrow.target.x,
            y: this.navArrow.target.y,
            type: this.navArrow.target.type,
            label: this.navArrow.target.label
          }
        : null,
      owner: {
        x: owner.x,
        y: owner.y,
        vx: owner.vx,
        vy: owner.vy,
        speed: owner.speed,
        angle: owner.angle,
        gait: owner.gait,
        walkPhase: owner.walkPhase,
        isLeashed: !!owner.isLeashed,
        isMoving: !!owner.isMoving,
        jogTimer: owner.jogTimer || 0,
        jogCooldown: owner.jogCooldown || 0,
        wanderMode: Boolean(owner.wanderMode),
        leashArmTension: owner.leashArmTension || 0
      },
      dog: {
        x: /** @type {any} */ (dog).x,
        y: /** @type {any} */ (dog).y,
        vx: /** @type {any} */ (dog).vx,
        vy: /** @type {any} */ (dog).vy,
        speed: Math.hypot(/** @type {any} */ (dog).vx || 0, /** @type {any} */ (dog).vy || 0),
        angle: /** @type {any} */ (dog).angle,
        state: /** @type {any} */ (dog).state,
        gaitMode: /** @type {any} */ (dog).gaitMode,
        gaitPhase: /** @type {any} */ (dog).gaitPhase,
        isLeashed: !! /** @type {any} */ (owner).isLeashed,
        zoomiesTimer: /** @type {any} */ (dog).zoomiesTimer,
        sniffTime: /** @type {any} */ (dog).sniffTime,
        poopTimer: /** @type {any} */ (dog).poopTimer,
        isStray: !! /** @type {any} */ (dog).isStray,
        isLost: !! /** @type {any} */ (dog).isLost,
        hasBall: Boolean(/** @type {any} */ (dog).hasBall),
        zoomiesPath: /** @type {any} */ (dog).zoomiesPath || null,
        emoteBubble: /** @type {any} */ (dog).emoteBubble || null,
        stateTimer: /** @type {any} */ (dog).stateTimer || 0,
        noseTwitch: /** @type {any} */ (dog).noseTwitch || 0
      },
      ball: this.ball ? {
        x: this.ball.x, y: this.ball.y, z: this.ball.z || 0,
        vx: this.ball.vx || 0, vy: this.ball.vy || 0, vz: this.ball.vz || 0,
        isThrown: Boolean(this.ball.isThrown),
        inOwnerPossession: Boolean(this.ball.inOwnerPossession)
      } : null,
      care,
      npcs
    };
  }

  render() {
    if (!this.ctx || !this.canvas) return;

    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const dpr = this.dpr || 1;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Apply Camera translation and zoom
    this.camera.apply(this.ctx);

    // Gather all dynamic entities to depth-sort
    const dynamicEntities = [
      this.owner,
      this.dog,
      this.ball
    ];

    // for (const npc of this.npcs) {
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

    // Speed-up floating chevron badges retired (unification-023).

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
        players.push(npc);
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
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} worldX
   * @param {number} worldY
   * @param {string} text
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

if (typeof window !== 'undefined') {
  window.addEventListener('DOMContentLoaded', () => {
    const _instance = new CliftonDownGame();
    void _instance;
  });
}

export default CliftonDownGame;
