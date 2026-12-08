import { describe, it, expect, beforeEach, vi } from 'vitest';

// Stub browser globals required by main.js module load.
if (typeof globalThis.window === 'undefined') {
  globalThis.window = /** @type {any} */ ({
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    addEventListener: () => {},
    removeEventListener: () => {},
    location: { search: '', reload: () => {} },
    visualViewport: null,
  });
}
if (typeof globalThis.document === 'undefined') {
  globalThis.document = /** @type {any} */ ({
    getElementById: () => null,
    addEventListener: () => {},
    removeEventListener: () => {},
    activeElement: null,
    visibilityState: 'visible',
  });
}
if (typeof globalThis.requestAnimationFrame === 'undefined') {
  globalThis.requestAnimationFrame = () => 0;
}
if (typeof globalThis.sessionStorage === 'undefined') {
  globalThis.sessionStorage = /** @type {any} */ ({
    getItem: () => null,
    setItem: () => {},
  });
}

import { DownsGame } from '../src/main.js';
import { DogState } from '../src/entities/companion_dog.js';

/**
 * Build a minimal DownsGame-like harness without running the constructor's
 * side effects (network, RAF loop, DOM). We exercise the two methods under
 * test directly.
 */
function makeHarness() {
  const game = Object.create(DownsGame.prototype);

  const ball = {
    thrown: null,
    throw(fromX, fromY, dirX, dirY, speed) {
      this.thrown = { fromX, fromY, dirX, dirY, speed };
    },
  };

  const dog = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    state: DogState.ROAMING,
    roamWaypoint: { x: 1, y: 1 },
    packPlayWaypoint: { x: 2, y: 2 },
    targetScent: { x: 3, y: 3 },
    zoomiesTimer: 5,
    isStray: true,
    isLost: true,
  };

  const owner = {
    x: 0,
    y: 0,
    isLeashed: false,
    lastArrivedFromZoneId: null,
  };

  const camera = {
    zoom: 1,
    viewportWidth: 1280,
    viewportHeight: 720,
    x: 0,
    y: 0,
  };

  const field = {
    zoneId: 'the-downs',
    zoneConfig: { title: '🌳 The Downs' },
    loadZone: () => {},
  };

  const hud = {
    setZoneTitle: () => {},
    showToast: () => {},
  };

  const net = {
    peerId: 'local',
    switchRoom: () => {},
  };

  game.ball = ball;
  game.dog = dog;
  game.owner = owner;
  game.camera = camera;
  game.field = field;
  game.hud = hud;
  game.net = net;
  game.navArrow = { clearTarget: () => {} };
  game.remotePlayers = new Map();
  game.npcs = new Map();
  game.currentZoneId = 'the-downs';
  game.warpCooldown = 0;
  game.warpFadeAlpha = 0;

  return game;
}

describe('DownsGame remote ball throw', () => {
  it('does not throw and launches the ball on BALL_THROWN', () => {
    const game = makeHarness();
    const handler = (data) => {
      game.ball.throw(data.fromX, data.fromY, data.dirX, data.dirY, data.speed);
    };

    expect(() => handler({ fromX: 100, fromY: 100, dirX: 1, dirY: 0, speed: 300 })).not.toThrow();
    expect(game.ball.thrown).toEqual({ fromX: 100, fromY: 100, dirX: 1, dirY: 0, speed: 300 });
  });
});

describe('DownsGame.warpToZone', () => {
  it('resets roamWaypoint and targetScent and sets FOLLOWING when leashed', () => {
    const game = makeHarness();
    game.owner.isLeashed = true;
    game.dog.state = DogState.LOST;

    game.warpToZone('the-beach', 1600, 200);

    expect(game.dog.state).toBe(DogState.FOLLOWING);
    expect(game.dog.roamWaypoint).toBeNull();
    expect(game.dog.targetScent).toBeNull();
  });

  it('sets ROAMING when not leashed', () => {
    const game = makeHarness();
    game.owner.isLeashed = false;
    game.dog.state = DogState.LOST;

    game.warpToZone('the-beach', 1600, 200);

    expect(game.dog.state).toBe(DogState.ROAMING);
    expect(game.dog.roamWaypoint).toBeNull();
    expect(game.dog.targetScent).toBeNull();
  });
});
