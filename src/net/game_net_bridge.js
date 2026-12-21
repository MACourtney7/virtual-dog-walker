// @ts-check

import { Owner } from '../entities/owner.js';
import { CompanionDog, CoatPreset, resolveCoatPresetByName } from '../entities/companion_dog.js';
import { PoopPile } from '../entities/waste.js';
import { sound as defaultSound } from '../systems/audio.js';

/**
 * @typedef {Object} GameNetBridgeOptions
 * @property {any} net
 * @property {any} owner
 * @property {any} dog
 * @property {any} ball
 * @property {any} [field]
 * @property {any} hud
 * @property {any} proximityChat
 * @property {Map<string, any>} remotePlayers
 * @property {any} [sound]
 * @property {(data: any) => any} [onNpcSpawn]
 * @property {(id: any) => any} [onNpcDespawn]
 * @property {(snapshotNpcs: any, serverTime: any) => any} [onNpcSnapshot]
 */

/**
 * Bridges NetworkManager lifecycle, remote player presence/interpolation,
 * and multiplayer event callbacks for DownsGame.
 */
export class GameNetBridge {
  /**
   * @param {GameNetBridgeOptions} options
   */
  constructor(options) {
    this.net = options.net;
    this.owner = options.owner;
    this.dog = options.dog;
    this.ball = options.ball;
    this.field = options.field || null;
    this.hud = options.hud;
    this.proximityChat = options.proximityChat;
    this.remotePlayers = options.remotePlayers;
    this.sound = options.sound || defaultSound;
    this.onNpcSpawn = options.onNpcSpawn || (() => {});
    this.onNpcDespawn = options.onNpcDespawn || (() => {});
    this.onNpcSnapshot = options.onNpcSnapshot || (() => {});
    this._departureListenersBound = false;
    this._initialized = false;
  }

  /**
   * Resolves a CoatPreset from a coatName string.
   * @param {any} coatName
   * @returns {any}
   */
  _resolveCoat(coatName) {
    if (!coatName) return CoatPreset.CHOCOLATE_TAN;
    return resolveCoatPresetByName(coatName) || CoatPreset.CHOCOLATE_TAN;
  }

  /**
   * Initialize all networking callbacks, room auto-connect, departure
   * listeners, and the 16Hz sync loop.
   * @returns {void}
   */
  init() {
    if (!this.net || this._initialized) return;
    this._initialized = true;

    this.net.setLocalMeta({
      name: this.owner?.name,
      jacketColor: this.owner?.jacketColor,
      coatName: this.dog?.coat ? this.dog.coat.name : 'Chocolate & Tan (Ziggy)',
      hairStyle: this.owner?.hairStyle,
      hairColor: this.owner?.hairColor,
      pantsColor: this.owner?.pantsColor,
      accessory: this.owner.accessory || 'NONE',
      skinTone: this.owner?.skinTone,
      collarColor: this.dog?.collarColor,
      personality: this.dog?.personality || null,
    });

    /** @param {any} data */
    this.net.onBallSync = (data) => {
      if (this.ball && data) {
        const isThrown = Boolean(data.isThrown);
        const isCarried = Boolean(data.isCarried);
        const inOwnerPossession = typeof data.inOwnerPossession === 'boolean'
          ? data.inOwnerPossession
          : !(isThrown || isCarried);

        // If the local dog is currently carrying the ball, ignore stale in-flight
        // or remote carry packets until the ball returns to owner possession.
        if (this.ball.isCarried && this.ball.carrier && !inOwnerPossession) {
          return;
        }

        this.ball.x = data.x;
        this.ball.y = data.y;
        this.ball.z = data.z;
        this.ball.vx = data.vx;
        this.ball.vy = data.vy;
        this.ball.vz = data.vz;
        this.ball.isThrown = isThrown;
        this.ball.isCarried = isCarried;
        this.ball.inOwnerPossession = inOwnerPossession;
        if (inOwnerPossession || isCarried) {
          this.ball.carrier = null;
        }
      }
    };

    /** @param {any} data */
    this.net.onPoopDropped = (data) => {
      if (!this.field || !data) return;
      const pile = new PoopPile(data.id || `poop-${Date.now()}`, data.x, data.y);
      if (data.id) pile.id = data.id;
      if (typeof this.field.addPoopPile === 'function') {
        this.field.addPoopPile(pile);
      } else if (Array.isArray(this.field.poopPiles)) {
        this.field.poopPiles.push(pile);
      }
    };

    /** @param {any} data */
    this.net.onPoopCleaned = (data) => {
      if (!this.field || !data || !data.id) return;
      if (typeof this.field.removePoopPile === 'function') {
        this.field.removePoopPile(data.id);
      } else if (Array.isArray(this.field.poopPiles)) {
        this.field.poopPiles = this.field.poopPiles.filter((/** @type {any} */ p) => p.id !== data.id);
      }
    };

    /** @param {any} data */
    this.net.onStickPickup = (data) => {
      if (!this.field || !Array.isArray(this.field.sticks) || !data || !data.id) return;
      const stick = this.field.sticks.find((/** @type {any} */ s) => s.id === data.id);
      if (stick) {
        stick.isCarried = true;
        stick.carrier = this.remotePlayers?.get(data.senderId)?.dog || null;
      }
    };

    /** @param {any} data */
    this.net.onStickDrop = (data) => {
      if (!this.field || !Array.isArray(this.field.sticks) || !data || !data.id) return;
      const stick = this.field.sticks.find((/** @type {any} */ s) => s.id === data.id);
      if (stick) {
        stick.isCarried = false;
        stick.carrier = null;
        if (typeof data.x === 'number') stick.x = data.x;
        if (typeof data.y === 'number') stick.y = data.y;
      }
    };

    /**
     * @param {any} status
     * @param {any} msg
     */
    this.net.onStatusChange = (status, msg) => {
      this.hud?.updateNetworkState?.(status, msg);
    };

    if (typeof window !== 'undefined' && window.location && typeof window.location.search === 'string') {
      const urlParams = new URLSearchParams(window.location.search);
      const targetRoom = urlParams.get('room') || 'the-downs';
      this.net.connect(targetRoom);
    }

    /**
     * @param {any} peerId
     * @param {any} meta
     */
    this.net.onPeerJoin = (peerId, meta) => {
      if (peerId === this.net.peerId) return;

      const coat = this._resolveCoat(meta && meta.coatName);
      const existing = this.remotePlayers.get(peerId);
      if (existing) {
        if (meta?.name) existing.owner.name = meta.name;
        if (meta?.jacketColor) existing.owner.jacketColor = meta.jacketColor;
        if (meta?.hairStyle) existing.owner.hairStyle = meta.hairStyle;
        if (meta?.hairColor) existing.owner.hairColor = meta.hairColor;
        if (meta?.pantsColor) existing.owner.pantsColor = meta.pantsColor;
        if (meta?.accessory !== undefined) existing.owner.accessory = meta.accessory || 'NONE';
        if (meta?.skinTone) existing.owner.skinTone = meta.skinTone;
        if (meta?.collarColor) existing.dog.collarColor = meta.collarColor;
        this.applyRemoteDogPresence(existing, meta);
        if (meta?.personality) {
          if (typeof existing.dog.setPersonality === 'function') {
            existing.dog.setPersonality(meta.personality);
          } else {
            existing.dog.personality = { ...meta.personality };
          }
        }
        existing.dog.coat = coat;
        return;
      }

      const startX = this.owner ? this.owner.x : 0;
      const startY = this.owner ? this.owner.y : 0;
      const remoteOwner = new Owner(startX, startY, meta?.name || 'Walker', false);
      if (meta?.jacketColor) remoteOwner.jacketColor = meta.jacketColor;
      if (meta?.hairStyle) remoteOwner.hairStyle = meta.hairStyle;
      if (meta?.hairColor) remoteOwner.hairColor = meta.hairColor;
      if (meta?.pantsColor) remoteOwner.pantsColor = meta.pantsColor;
      remoteOwner.accessory = meta?.accessory || 'NONE';
      if (meta?.skinTone) remoteOwner.skinTone = meta.skinTone;

      const remoteDog = new CompanionDog(startX + 30, startY + 20, /** @type {any} */ (remoteOwner), coat);
      remoteDog.isRemote = true;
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

      this.hud?.updatePlayerCount?.(this.remotePlayers.size + 1);
      this.hud?.showToast?.(`👋 ${remoteOwner.name} joined the field!`);
    };

    /** @param {any} peerId */
    this.net.onPeerLeave = (peerId) => {
      const p = this.remotePlayers.get(peerId);
      if (p) {
        this.hud?.showToast?.(`🚶 ${p.owner.name} left the park.`);
        this.remotePlayers.delete(peerId);
        this.hud?.updatePlayerCount?.(this.remotePlayers.size + 1);
        if (this.proximityChat) {
          this.proximityChat.purgePeerMessages(peerId);
          this.proximityChat.update?.(0, this.owner, this.remotePlayers);
        }
      }
    };

    if (typeof window !== 'undefined' && !this._departureListenersBound) {
      this._departureListenersBound = true;
      const handleTabClose = () => {
        try { this.net?.broadcastLeave?.(); } catch {}
        try { this.net?.stop?.(); } catch {}
      };
      window.addEventListener('pagehide', handleTabClose);
      window.addEventListener('beforeunload', handleTabClose);
    }

    /** @param {any} data */
    this.net.onBallThrown = (data) => {
      this.ball?.throw?.(data.fromX, data.fromY, data.dirX, data.dirY, data.speed);
      this.sound?.playBallBounce?.();
    };

    /**
     * @param {any} peerId
     * @param {any} _data
     */
    this.net.onBark = (peerId, _data) => {
      const p = this.remotePlayers.get(peerId);
      if (p) {
        p.dog.bark(this.sound);
      }
    };

    /** @param {any} peerId */
    this.net.onPet = (peerId) => {
      const p = this.remotePlayers.get(peerId);
      if (p) {
        if (p.owner && typeof p.owner.triggerPet === 'function') {
          p.owner.triggerPet(0.8);
        }
        p.dog.pet();
      }
    };

    /**
     * @param {any} peerId
     * @param {any} _packet
     */
    this.net.onWhistle = (peerId, _packet) => {
      this.sound?.playWhistle?.();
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

    /**
     * @param {any} peerId
     * @param {any} text
     */
    this.net.onChatMessage = (peerId, text) => {
      const p = this.remotePlayers.get(peerId);
      if (this.proximityChat && this.proximityChat.getActivePeers().includes(peerId)) {
        this.proximityChat.addMessage(peerId, (p && p.owner && p.owner.name) || 'Walker', text, false);
      } else if (p && p.owner) {
        p.owner.setChat(text);
      }
    };

    /**
     * @param {any} peerId
     * @param {any} emote
     */
    this.net.onEmote = (peerId, emote) => {
      const p = this.remotePlayers.get(peerId);
      if (p) {
        p.owner.setEmote(emote);
      }
    };

    /**
     * @param {any} peerId
     * @param {any} data
     */
    this.net.onProfileUpdate = (peerId, data) => {
      const p = this.remotePlayers.get(peerId);
      if (p && data) {
        this.applyRemoteDogPresence(p, data);
      }
    };

    /** @param {any} data */
    this.net.onProximityChat = (data) => {
      if (!data) return;
      this.proximityChat.receiveMessage(data);
    };

    /** @param {any} uuid */
    this.net.onProximityBurnMessage = (uuid) => {
      this.proximityChat?.burnMessage(uuid);
    };

    this.net.onProximityBurnSession = () => {
      this.proximityChat?.clearMessages();
    };

    this.net.onNpcSpawn = (/** @type {any} */ npcData) => {
      this.onNpcSpawn(npcData);
    };

    this.net.onNpcDespawn = (/** @type {any} */ npcId) => {
      this.onNpcDespawn(npcId);
    };

    this.net.onNpcSnapshot = (/** @type {any} */ snapshotNpcs, /** @type {any} */ serverTime) => {
      this.onNpcSnapshot(snapshotNpcs, serverTime);
    };

    if (this.net.activeNpcs && this.net.activeNpcs.size > 0) {
      this.onNpcSnapshot(Array.from(this.net.activeNpcs.values()), Date.now());
    }

    this.net.startSyncLoop?.(() => ({
      owner: this.owner,
      dog: this.dog,
    }));
  }

  /**
   * Apply a peer's dog-presence metadata to a remote player entry.
   * When the peer has no dog (hasDog === false or empty dogName), the dog
   * entity is hidden (name cleared + hasDog flag) so no ghost dog or name
   * tag renders. When a dog is present, its name is restored.
   * @param {any} entry
   * @param {any} meta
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
   * Step remote peer interpolators and drive remote entity animations.
   * @param {number} dt
   * @returns {void}
   */
  updateRemotePeers(dt) {
    if (!this.net || !this.net.remotePeers) return;

    for (const [peerId, interpolatorData] of this.net.remotePeers) {
      let p = this.remotePlayers.get(peerId);
      if (!p) {
        const meta = interpolatorData.meta || {};
        const coat = this._resolveCoat(meta.coatName);
        const startX = this.owner ? this.owner.x : 0;
        const startY = this.owner ? this.owner.y : 0;
        const remoteOwner = new Owner(startX, startY, meta.name || 'Walker', false);
        if (meta.jacketColor) remoteOwner.jacketColor = meta.jacketColor;
        if (meta.hairStyle) remoteOwner.hairStyle = meta.hairStyle;
        if (meta.hairColor) remoteOwner.hairColor = meta.hairColor;
        if (meta.pantsColor) remoteOwner.pantsColor = meta.pantsColor;
        remoteOwner.accessory = meta.accessory || 'NONE';
        if (meta.skinTone) remoteOwner.skinTone = meta.skinTone;

        const remoteDog = new CompanionDog(startX + 30, startY + 20, /** @type {any} */ (remoteOwner), coat);
        remoteDog.isRemote = true;
        remoteDog.name = meta.dogName ? meta.dogName : 'Ziggy';
        if (meta.collarColor) remoteDog.collarColor = meta.collarColor;
        if (meta.personality) {
          if (typeof remoteDog.setPersonality === 'function') {
            remoteDog.setPersonality(meta.personality);
          } else {
            remoteDog.personality = { ...meta.personality };
          }
        }
        p = { owner: remoteOwner, dog: remoteDog, hasDog: true };
        this.applyRemoteDogPresence(p, meta);
        this.remotePlayers.set(peerId, p);
      }

      if (interpolatorData.meta) {
        const meta = interpolatorData.meta;
        if (meta.name) p.owner.name = meta.name;
        if (meta.jacketColor) p.owner.jacketColor = meta.jacketColor;
        if (meta.hairStyle) p.owner.hairStyle = meta.hairStyle;
        if (meta.hairColor) p.owner.hairColor = meta.hairColor;
        if (meta.pantsColor) p.owner.pantsColor = meta.pantsColor;
        if (meta.accessory !== undefined) p.owner.accessory = meta.accessory || 'NONE';
        if (meta.skinTone) p.owner.skinTone = meta.skinTone;
        if (meta.collarColor) p.dog.collarColor = meta.collarColor;
        this.applyRemoteDogPresence(p, meta);
        if (meta.coatName) {
          p.dog.coat = this._resolveCoat(meta.coatName);
        }
      }

      const ownerSample = typeof interpolatorData.ownerInterpolator?.update === 'function'
        ? interpolatorData.ownerInterpolator.update(dt)
        : interpolatorData.ownerInterpolator?.sample?.();
      if (ownerSample) {
        const prevX = p.owner.x;
        const prevY = p.owner.y;
        p.owner.x = ownerSample.x;
        p.owner.y = ownerSample.y;
        p.owner.vx = ownerSample.vx;
        p.owner.vy = ownerSample.vy;
        p.owner.angle = ownerSample.angle;
        if (ownerSample.gait) p.owner.gait = ownerSample.gait;
        p.owner.isLeashed = ownerSample.isLeashed;
        p.owner.isMoving = Math.hypot(ownerSample.vx, ownerSample.vy) > 5;
        p.owner.updateRemoteAnimation?.(dt, prevX, prevY);
      }

      const dogSample = typeof interpolatorData.dogInterpolator?.update === 'function'
        ? interpolatorData.dogInterpolator.update(dt)
        : interpolatorData.dogInterpolator?.sample?.();
      if (dogSample) {
        const prevDogX = p.dog.x;
        const prevDogY = p.dog.y;
        p.dog.x = dogSample.x;
        p.dog.y = dogSample.y;
        p.dog.vx = dogSample.vx;
        p.dog.vy = dogSample.vy;
        p.dog.angle = dogSample.angle;
        if (dogSample.state) p.dog.state = dogSample.state;
        if (this.field && typeof this.field.addScent === 'function') {
          const dSq = (p.dog.x - prevDogX) ** 2 + (p.dog.y - prevDogY) ** 2;
          if (dSq > 1) {
            p._scentTimer = (p._scentTimer || 0) - dt;
            if (p._scentTimer <= 0) {
              p._scentTimer = 0.6;
              this.field.addScent(p.dog.x, p.dog.y, 'dog', p.dog);
            }
          }
        }
        // Guarded assignments: older peers omit these fields entirely, so a
        // missing value must never clobber local defaults with `undefined`.
        if (dogSample.wagSpeed !== undefined) p.dog.wagSpeed = dogSample.wagSpeed;
        if (dogSample.hasStick !== undefined) p.dog.hasStick = dogSample.hasStick;
        if (dogSample.hasBall !== undefined) p.dog.hasBall = dogSample.hasBall;
        p.dog.updateRemoteAnimation?.(dt, prevDogX, prevDogY);
        // Emote state is applied *after* the animation tick so the sender's
        // authoritative 0.5s emote timer is preserved for this frame. A null
        // sample explicitly clears any active remote emote.
        if (dogSample.emoteBubble !== undefined) {
          if (dogSample.emoteBubble !== null) {
            p.dog.emoteBubble = dogSample.emoteBubble;
            p.dog.emoteTimer = 0.5;
          } else {
            p.dog.emoteBubble = null;
          }
        }
      }
    }
  }
}

export default GameNetBridge;
