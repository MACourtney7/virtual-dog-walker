// Pure In-Browser WebRTC Multiplayer Protocol & Packet Definitions
// @ts-check

/**
 * @typedef {import('../types/network').PeerId} PeerId
 */

/**
 * @typedef {Object} Personality
 * @property {number} playfulness
 * @property {number} shyness
 * @property {number} barkyness
 * @property {number} obedience
 */

/**
 * @typedef {Object} OwnerSnapshot
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {number} angle
 * @property {boolean} isMoving
 * @property {boolean} isLeashed
 * @property {string} [gait]
 */

/**
 * @typedef {Object} DogSnapshot
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {number} angle
 * @property {string} state
 * @property {string | null} [emoteBubble]
 * @property {number} [emoteTimer]
 * @property {number} [wagSpeed]
 * @property {boolean} [hasStick]
 * @property {boolean} [hasBall]
 */

/**
 * @typedef {Object} BallSnapshot
 * @property {number} x
 * @property {number} y
 * @property {number} z
 * @property {number} vx
 * @property {number} vy
 * @property {number} vz
 * @property {boolean} isThrown
 * @property {boolean} isCarried
 * @property {boolean} [inOwnerPossession]
 */

/**
 * @typedef {Object} NpcDescriptor
 * @property {string} id
 * @property {string} pathId
 * @property {string} type
 * @property {string} npcType
 * @property {number} seed
 * @property {number} spawnTime
 */

/**
 * @typedef {Object} HelloMeta
 * @property {string} [dogName]
 * @property {boolean} [hasDog]
 * @property {string} [hairStyle]
 * @property {string} [hairColor]
 * @property {string} [pantsColor]
 * @property {string} [accessory]
 * @property {string} [skinTone]
 * @property {string} [collarColor]
 * @property {Personality} [personality]
 */

/**
 * @typedef {Object} HelloPacket
 * @property {string} type
 * @property {PeerId} senderId
 * @property {string} name
 * @property {string} jacketColor
 * @property {string} dogCoatName
 * @property {string} dogName
 * @property {boolean} hasDog
 * @property {string} [hairStyle]
 * @property {string} [hairColor]
 * @property {string} [pantsColor]
 * @property {string} accessory
 * @property {string} [skinTone]
 * @property {string} [collarColor]
 * @property {Personality} personality
 * @property {number} timestamp
 */

/**
 * @typedef {HelloMeta & { dogCoatName?: string; coatName?: string }} WelcomeHostMeta
 */

/**
 * @typedef {Object} WelcomePacket
 * @property {string} type
 * @property {PeerId} senderId
 * @property {PeerId} hostId
 * @property {WelcomeHostMeta | Record<string, unknown>} hostMeta
 * @property {Array<Object>} peers
 * @property {BallSnapshot|null} ball
 * @property {number} timestamp
 */

/**
 * @typedef {Object} SyncStatePacket
 * @property {string} type
 * @property {PeerId} senderId
 * @property {number} timestamp
 * @property {OwnerSnapshot} owner
 * @property {DogSnapshot} dog
 */

/**
 * @typedef {Object} BallThrownPacket
 * @property {string} type
 * @property {PeerId} senderId
 * @property {number} fromX
 * @property {number} fromY
 * @property {number} dirX
 * @property {number} dirY
 * @property {number} speed
 * @property {number} timestamp
 */

/**
 * @typedef {Object} BallSyncPacket
 * @property {string} type
 * @property {number} x
 * @property {number} y
 * @property {number} z
 * @property {number} vx
 * @property {number} vy
 * @property {number} vz
 * @property {boolean} isThrown
 * @property {boolean} isCarried
 * @property {boolean} [inOwnerPossession]
 * @property {number} timestamp
 */

/**
 * @typedef {Object} BarkPacket
 * @property {string} type
 * @property {PeerId} senderId
 * @property {number} x
 * @property {number} y
 * @property {number} timestamp
 */

/**
 * @typedef {Object} PetPacket
 * @property {string} type
 * @property {PeerId} senderId
 * @property {number} timestamp
 */

/**
 * @typedef {Object} ChatMessagePacket
 * @property {string} type
 * @property {PeerId} senderId
 * @property {string} text
 * @property {number} timestamp
 */

/**
 * @typedef {Object} EmotePacket
 * @property {string} type
 * @property {PeerId} senderId
 * @property {string} emote
 * @property {number} timestamp
 */

/**
 * @typedef {Object} WhistlePacket
 * @property {string} type
 * @property {PeerId} senderId
 * @property {number} x
 * @property {number} y
 * @property {number} timestamp
 */

/**
 * @typedef {Object} ProximityChatPacket
 * @property {string} [messageUuid]
 * @property {string} type
 * @property {PeerId} senderId
 * @property {string} name
 * @property {string} text
 * @property {number} x
 * @property {number} y
 * @property {Array<PeerId>} clusterPeers
 * @property {number} timestamp
 */

/**
 * @typedef {Object} ProximityBurnMessagePacket
 * @property {string} type
 * @property {PeerId} senderId
 * @property {string} messageUuid
 * @property {number} timestamp
 */

/**
 * @typedef {Object} ProximityBurnSessionPacket
 * @property {string} type
 * @property {PeerId} senderId
 * @property {number} timestamp
 */

/**
 * @typedef {Object} NpcSpawnPacket
 * @property {string} type
 * @property {string} id
 * @property {string} pathId
 * @property {string} npcType
 * @property {number} seed
 * @property {number} spawnTime
 * @property {NpcDescriptor} npc
 * @property {number} timestamp
 */

/**
 * @typedef {Object} NpcDespawnPacket
 * @property {string} type
 * @property {string} id
 * @property {number} timestamp
 */

/**
 * @typedef {Object} NpcSnapshotPacket
 * @property {string} type
 * @property {Array<NpcDescriptor>} npcs
 * @property {number} serverTime
 * @property {number} timestamp
 */

/**
 * @typedef {HelloPacket|WelcomePacket|SyncStatePacket|BallThrownPacket|BallSyncPacket|BarkPacket|PetPacket|ChatMessagePacket|EmotePacket|WhistlePacket|ProximityChatPacket|ProximityBurnMessagePacket|ProximityBurnSessionPacket|NpcSpawnPacket|NpcDespawnPacket|NpcSnapshotPacket} ProtocolPacket
 */

/** @type {ReadonlyArray<keyof Personality>} */
export const PERSONALITY_KEYS = ['playfulness', 'shyness', 'barkyness', 'obedience'];

/** @type {Personality} */
export const DEFAULT_PERSONALITY = {
  playfulness: 3,
  shyness: 2,
  barkyness: 2,
  obedience: 4
};

/**
 * Validate a canonical personality object. Throws on any deviation from the
 * strict schema: exactly the four canonical keys, each an integer in 1..5.
 * Never mutates the input and never coerces/defaults network values.
 * @param {unknown} personality
 * @returns {true}
 */
export function validatePersonality(personality) {
  if (personality === null || typeof personality !== 'object' || Array.isArray(personality)) {
    throw new Error('invalid personality: expected a plain object');
  }
  const proto = Object.getPrototypeOf(personality);
  if (proto !== Object.prototype && proto !== null) {
    throw new Error('invalid personality: expected plain object');
  }
  if (Object.getOwnPropertyNames(personality).length !== 4 || Object.getOwnPropertySymbols(personality).length !== 0) {
    throw new Error('invalid personality: expected exactly 4 keys');
  }
  const keys = Object.keys(personality);
  for (const key of keys) {
    if (!PERSONALITY_KEYS.includes(/** @type {keyof Personality} */ (key))) {
      throw new Error(`invalid personality: unexpected key "${key}"`);
    }
  }
  for (const key of PERSONALITY_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(personality, key)) {
      throw new Error(`invalid personality: missing key "${key}"`);
    }
    const value = /** @type {Record<string, unknown>} */ (personality)[key];
    if (typeof value !== 'number' || !Number.isInteger(value) || Number.isNaN(value)) {
      throw new Error(`invalid personality: "${key}" must be an integer`);
    }
    if (value < 1 || value > 5) {
      throw new Error(`invalid personality: "${key}" out of range (1..5)`);
    }
  }
  return true;
}

/** @type {Readonly<Record<string, string>>} */
export const PacketType = {
  HELLO: 'HELLO',
  WELCOME: 'WELCOME',
  SYNC_STATE: 'SYNC_STATE',
  BALL_THROWN: 'BALL_THROWN',
  BALL_SYNC: 'BALL_SYNC',
  BARK: 'BARK',
  PET: 'PET',
  CHAT_MESSAGE: 'CHAT_MESSAGE',
  EMOTE: 'EMOTE',
  WHISTLE: 'WHISTLE',
  PROXIMITY_CHAT: 'PROXIMITY_CHAT',
  PROXIMITY_BURN_MSG: 'PROXIMITY_BURN_MSG',
  PROXIMITY_BURN_ALL: 'PROXIMITY_BURN_ALL',
  PEER_LEFT: 'PEER_LEFT',
  NPC_SPAWN: 'NPC_SPAWN',
  NPC_DESPAWN: 'NPC_DESPAWN',
  NPC_SNAPSHOT: 'NPC_SNAPSHOT',
  POOP_DROPPED: 'POOP_DROPPED',
  POOP_CLEANED: 'POOP_CLEANED',
  STICK_PICKUP: 'STICK_PICKUP',
  STICK_DROP: 'STICK_DROP'
};

// oxlint-disable-next-line typescript/no-extraneous-class
export class Protocol {
  /**
   * @param {PeerId} peerId
   * @param {string} name
   * @param {string} jacketColor
   * @param {string} dogCoatName
   * @param {HelloMeta} [meta]
   * @returns {HelloPacket}
   */
  static createHello(peerId, name, jacketColor, dogCoatName, meta = {}) {
    const extraMeta = (meta && typeof meta === 'object') ? meta : {};
    // Honor an explicitly provided dogName verbatim (including the empty string).
    // Only fall back to the default 'Ziggy' when no dogName key is supplied at all.
    const resolvedDogName = (typeof extraMeta.dogName === 'string')
      ? extraMeta.dogName
      : 'Ziggy';
    // Honor an explicit hasDog boolean; otherwise derive it from the dog name/coat.
    const resolvedHasDog = (typeof extraMeta.hasDog === 'boolean')
      ? extraMeta.hasDog
      : ((typeof resolvedDogName === 'string' && resolvedDogName.length > 0) || Boolean(dogCoatName));
    const personality = (extraMeta.personality === undefined)
      ? DEFAULT_PERSONALITY
      : extraMeta.personality;
    validatePersonality(personality);
    return {
      type: PacketType.HELLO,
      senderId: peerId,
      name,
      jacketColor,
      dogCoatName,
      dogName: resolvedDogName,
      hasDog: resolvedHasDog,
      hairStyle: extraMeta.hairStyle,
      hairColor: extraMeta.hairColor,
      pantsColor: extraMeta.pantsColor,
      accessory: extraMeta.accessory || 'NONE',
      skinTone: extraMeta.skinTone,
      collarColor: extraMeta.collarColor,
      personality: {
        playfulness: personality.playfulness,
        shyness: personality.shyness,
        barkyness: personality.barkyness,
        obedience: personality.obedience
      },
      timestamp: Date.now()
    };
  }

  /**
   * @param {PeerId} hostId
   * @param {WelcomeHostMeta | Record<string, unknown>} hostMeta
   * @param {Array<Record<string, unknown>>} [peersList]
   * @param {BallSnapshot|null} [ballState]
   * @returns {WelcomePacket}
   */
  static createWelcome(hostId, hostMeta, peersList = [], ballState = null) {
    const meta = hostMeta || {};
    const resolvedDogName = (typeof meta.dogName === 'string') ? meta.dogName : 'Ziggy';
    const resolvedHasDog = (typeof meta.hasDog === 'boolean')
      ? meta.hasDog
      : ((typeof resolvedDogName === 'string' && resolvedDogName.length > 0) || Boolean(meta.dogCoatName || meta.coatName));
    return {
      type: PacketType.WELCOME,
      senderId: hostId,
      hostId: hostId,
      hostMeta: { ...meta, dogName: resolvedDogName, hasDog: resolvedHasDog },
      peers: peersList,
      ball: ballState,
      timestamp: Date.now()
    };
  }

  /**
   * @param {PeerId} peerId
   * @param {OwnerSnapshot} owner
   * @param {DogSnapshot} dog
   * @returns {SyncStatePacket}
   */
  static createSyncState(peerId, owner, dog) {
    /** @type {DogSnapshot} */
    const dogSnapshot = {
      x: Math.round(dog.x * 10) / 10,
      y: Math.round(dog.y * 10) / 10,
      vx: Math.round(dog.vx),
      vy: Math.round(dog.vy),
      angle: Math.round(dog.angle * 100) / 100,
      state: dog.state,
      emoteBubble: (dog.emoteTimer && dog.emoteTimer > 0 && dog.emoteBubble) ? dog.emoteBubble : null
    };
    // Optional animation/possession fields. Only emitted when the sender
    // actually has them, so older/custom peers never see `undefined` values.
    if (typeof dog.wagSpeed === 'number') {
      dogSnapshot.wagSpeed = Math.round(dog.wagSpeed * 100) / 100;
    }
    if (typeof dog.hasStick === 'boolean') {
      dogSnapshot.hasStick = dog.hasStick;
    }
    if (typeof dog.hasBall === 'boolean') {
      dogSnapshot.hasBall = dog.hasBall;
    }
    return {
      type: PacketType.SYNC_STATE,
      senderId: peerId,
      timestamp: Date.now(),
      owner: {
        x: Math.round(owner.x * 10) / 10,
        y: Math.round(owner.y * 10) / 10,
        vx: Math.round(owner.vx),
        vy: Math.round(owner.vy),
        angle: Math.round(owner.angle * 100) / 100,
        isMoving: owner.isMoving,
        isLeashed: owner.isLeashed,
        ...(typeof owner.gait === 'string' ? { gait: owner.gait } : {})
      },
      dog: dogSnapshot
    };
  }

  /**
   * @param {PeerId} peerId
   * @param {number} fromX
   * @param {number} fromY
   * @param {number} dirX
   * @param {number} dirY
   * @param {number} speed
   * @returns {BallThrownPacket}
   */
  static createBallThrown(peerId, fromX, fromY, dirX, dirY, speed) {
    return {
      type: PacketType.BALL_THROWN,
      senderId: peerId,
      fromX,
      fromY,
      dirX,
      dirY,
      speed,
      timestamp: Date.now()
    };
  }

  /**
   * @param {BallSnapshot} ball
   * @returns {BallSyncPacket}
   */
  static createBallSync(ball) {
    return {
      type: PacketType.BALL_SYNC,
      x: Math.round(ball.x * 10) / 10,
      y: Math.round(ball.y * 10) / 10,
      z: Math.round(ball.z * 10) / 10,
      vx: Math.round(ball.vx),
      vy: Math.round(ball.vy),
      vz: Math.round(ball.vz),
      isThrown: ball.isThrown,
      isCarried: ball.isCarried,
      inOwnerPossession: Boolean(ball.inOwnerPossession),
      timestamp: Date.now()
    };
  }

  /**
   * @param {PeerId} peerId
   * @param {number} x
   * @param {number} y
   * @returns {BarkPacket}
   */
  static createBark(peerId, x, y) {
    return {
      type: PacketType.BARK,
      senderId: peerId,
      x,
      y,
      timestamp: Date.now()
    };
  }

  /**
   * @param {PeerId} peerId
   * @returns {PetPacket}
   */
  static createPet(peerId) {
    return {
      type: PacketType.PET,
      senderId: peerId,
      timestamp: Date.now()
    };
  }

  /**
   * @param {PeerId} peerId
   * @param {string} text
   * @returns {ChatMessagePacket}
   */
  static createChatMessage(peerId, text) {
    return {
      type: PacketType.CHAT_MESSAGE,
      senderId: peerId,
      text,
      timestamp: Date.now()
    };
  }

  /**
   * @param {PeerId} peerId
   * @param {string} emote
   * @returns {EmotePacket}
   */
  static createEmote(peerId, emote) {
    return {
      type: PacketType.EMOTE,
      senderId: peerId,
      emote,
      timestamp: Date.now()
    };
  }

  /**
   * @param {PeerId} peerId
   * @param {number} x
   * @param {number} y
   * @returns {WhistlePacket}
   */
  static createWhistle(peerId, x, y) {
    return {
      type: PacketType.WHISTLE,
      senderId: peerId,
      x,
      y,
      timestamp: Date.now()
    };
  }

  /**
   * @param {string} peerId
   * @param {string} name
   * @param {string} text
   * @param {number} x
   * @param {number} y
   * @param {string[]} [clusterPeers]
   * @param {string | null} [messageUuid]
   * @returns {ProximityChatPacket}
   */
  static createProximityChat(peerId, name, text, x, y, clusterPeers = [], messageUuid = null) {
    return {
      type: PacketType.PROXIMITY_CHAT,
      senderId: peerId,
      name,
      text,
      messageUuid: messageUuid || undefined,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      clusterPeers,
      timestamp: Date.now()
    };
  }

  /**
   * @param {PeerId} peerId
   * @param {string} messageUuid
   * @returns {ProximityBurnMessagePacket}
   */
  static createProximityBurnMessage(peerId, messageUuid) {
    return {
      type: PacketType.PROXIMITY_BURN_MSG,
      senderId: peerId,
      messageUuid,
      timestamp: Date.now()
    };
  }

  /**
   * @param {PeerId} peerId
   * @returns {ProximityBurnSessionPacket}
   */
  static createProximityBurnSession(peerId) {
    return {
      type: PacketType.PROXIMITY_BURN_ALL,
      senderId: peerId,
      timestamp: Date.now()
    };
  }

  /**
   * @param {string} id
   * @param {string} pathId
   * @param {string} npcType
   * @param {number} seed
   * @param {number} spawnTime
   * @returns {NpcSpawnPacket}
   */
  static createNpcSpawn(id, pathId, npcType, seed, spawnTime) {
    const now = Date.now();
    return {
      type: PacketType.NPC_SPAWN,
      id,
      pathId,
      npcType,
      seed: typeof seed === 'number' ? seed : 0,
      spawnTime: typeof spawnTime === 'number' ? spawnTime : now,
      npc: {
        id,
        pathId,
        type: npcType,
        npcType,
        seed: typeof seed === 'number' ? seed : 0,
        spawnTime: typeof spawnTime === 'number' ? spawnTime : now
      },
      timestamp: now
    };
  }

  /**
   * @param {string} id
   * @returns {NpcDespawnPacket}
   */
  static createNpcDespawn(id) {
    return {
      type: PacketType.NPC_DESPAWN,
      id,
      timestamp: Date.now()
    };
  }

  /**
   * @param {Array<NpcDescriptor>} [npcs]
   * @param {number} [serverTime]
   * @returns {NpcSnapshotPacket}
   */
  static createNpcSnapshot(npcs = [], serverTime = Date.now()) {
    return {
      type: PacketType.NPC_SNAPSHOT,
      npcs: (npcs || []).map(n => ({
        id: n.id,
        pathId: n.pathId,
        type: n.type || n.npcType,
        npcType: n.npcType || n.type,
        seed: n.seed,
        spawnTime: n.spawnTime
      })),
      serverTime,
      timestamp: Date.now()
    };
  }

  /**
   * @param {unknown} packet
   * @returns {boolean}
   */
  static validateNpcSpawn(packet) {
    if (!packet || typeof packet !== 'object') return false;
    const obj = /** @type {Record<string, unknown>} */ (packet);
    if (obj.type !== PacketType.NPC_SPAWN) return false;
    if (typeof obj.id !== 'string') return false;
    if (typeof obj.pathId !== 'string') return false;
    const npc = (obj.npc && typeof obj.npc === 'object')
      ? /** @type {Record<string, unknown>} */ (obj.npc)
      : null;
    const typeValid = (obj.npcType === 'walker' || obj.npcType === 'jogger' ||
      (npc !== null && (npc.type === 'walker' || npc.type === 'jogger')));
    if (!typeValid) return false;
    if (typeof obj.seed !== 'number') return false;
    if (typeof obj.spawnTime !== 'number') return false;
    return true;
  }

  /**
   * @param {unknown} packet
   * @returns {boolean}
   */
  static validateNpcDespawn(packet) {
    if (!packet || typeof packet !== 'object') return false;
    const obj = /** @type {Record<string, unknown>} */ (packet);
    if (obj.type !== PacketType.NPC_DESPAWN) return false;
    if (typeof obj.id !== 'string' || obj.id.length === 0) return false;
    return true;
  }

  /**
   * @param {unknown} packet
   * @returns {boolean}
   */
  static validateNpcSnapshot(packet) {
    if (!packet || typeof packet !== 'object') return false;
    const obj = /** @type {Record<string, unknown>} */ (packet);
    if (obj.type !== PacketType.NPC_SNAPSHOT) return false;
    if (!Array.isArray(obj.npcs)) return false;
    if (typeof obj.serverTime !== 'number') return false;
    return true;
  }

  /**
   * @param {PeerId} peerId
   * @param {string} id
   * @param {number} x
   * @param {number} y
   * @returns {Record<string, unknown>}
   */
  static createPoopDropped(peerId, id, x, y) {
    return {
      type: PacketType.POOP_DROPPED,
      senderId: peerId,
      timestamp: Date.now(),
      id,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10
    };
  }

  /**
   * @param {unknown} packet
   * @returns {boolean}
   */
  static validatePoopDropped(packet) {
    if (!packet || typeof packet !== 'object') return false;
    const obj = /** @type {Record<string, unknown>} */ (packet);
    if (obj.type !== PacketType.POOP_DROPPED) return false;
    if (typeof obj.id !== 'string' || obj.id.length === 0) return false;
    if (typeof obj.x !== 'number' || typeof obj.y !== 'number') return false;
    return true;
  }

  /**
   * @param {PeerId} peerId
   * @param {string} id
   * @returns {Record<string, unknown>}
   */
  static createPoopCleaned(peerId, id) {
    return {
      type: PacketType.POOP_CLEANED,
      senderId: peerId,
      timestamp: Date.now(),
      id
    };
  }

  /**
   * @param {unknown} packet
   * @returns {boolean}
   */
  static validatePoopCleaned(packet) {
    if (!packet || typeof packet !== 'object') return false;
    const obj = /** @type {Record<string, unknown>} */ (packet);
    if (obj.type !== PacketType.POOP_CLEANED) return false;
    if (typeof obj.id !== 'string' || obj.id.length === 0) return false;
    return true;
  }

  /**
   * @param {PeerId} peerId
   * @param {string} id
   * @returns {Record<string, unknown>}
   */
  static createStickPickup(peerId, id) {
    return {
      type: PacketType.STICK_PICKUP,
      senderId: peerId,
      timestamp: Date.now(),
      id
    };
  }

  /**
   * @param {unknown} packet
   * @returns {boolean}
   */
  static validateStickPickup(packet) {
    if (!packet || typeof packet !== 'object') return false;
    const obj = /** @type {Record<string, unknown>} */ (packet);
    if (obj.type !== PacketType.STICK_PICKUP) return false;
    if (typeof obj.id !== 'string' || obj.id.length === 0) return false;
    return true;
  }

  /**
   * @param {PeerId} peerId
   * @param {string} id
   * @param {number} x
   * @param {number} y
   * @returns {Record<string, unknown>}
   */
  static createStickDrop(peerId, id, x, y) {
    return {
      type: PacketType.STICK_DROP,
      senderId: peerId,
      timestamp: Date.now(),
      id,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10
    };
  }

  /**
   * @param {unknown} packet
   * @returns {boolean}
   */
  static validateStickDrop(packet) {
    if (!packet || typeof packet !== 'object') return false;
    const obj = /** @type {Record<string, unknown>} */ (packet);
    if (obj.type !== PacketType.STICK_DROP) return false;
    if (typeof obj.id !== 'string' || obj.id.length === 0) return false;
    if (typeof obj.x !== 'number' || typeof obj.y !== 'number') return false;
    return true;
  }
}

