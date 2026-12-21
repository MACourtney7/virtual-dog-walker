// @ts-check
// Tennis Ball Toy - Ballistic 2.5D Trajectory, Bouncing & Canine Fetching Mechanics
import { stepToyBall } from '../engine/sim_helpers.js';

/**
 * @typedef {Object} BallCarrier
 * @property {number} x
 * @property {number} y
 * @property {number} angle
 */

/**
 * @typedef {Object} ToyField
 * @property {number} width
 * @property {number} height
 * @property {(x: number, y: number, radius: number) => { x: number, y: number }} resolveCircleCollision
 */

export class TennisBall {
  constructor(x = 0, y = 0) {
    this.x = x;
    this.y = y;
    this.z = 0; // Height off the ground (px)
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;

    this.radius = 7;
    this.gravity = 720;
    this.restitution = 0.62; // Bounce elasticity
    this.friction = 0.94; // Ground rolling friction

    this.isThrown = false;
    this.isCarried = false;
    /** @type {BallCarrier | null} */
    this.carrier = null; // Dog currently holding the ball
    this.inOwnerPossession = true;
    this.depthY = this.y;
  }

  /**
   * @param {number} fromX
   * @param {number} fromY
   * @param {number} dirX
   * @param {number} dirY
   * @param {number} [speed]
   * @param {number} [launchZ]
   */
  throw(fromX, fromY, dirX, dirY, speed = 360, launchZ = 180) {
    this.x = fromX;
    this.y = fromY;
    this.z = 12;

    const len = Math.hypot(dirX, dirY) || 1;
    this.vx = (dirX / len) * speed;
    this.vy = (dirY / len) * speed;
    this.vz = launchZ;

    this.isThrown = true;
    this.isCarried = false;
    this.carrier = null;
    this.inOwnerPossession = false;
  }

  /**
   * @param {BallCarrier} dog
   */
  attachToDog(dog) {
    this.isCarried = true;
    this.isThrown = false;
    this.carrier = dog;
    this.inOwnerPossession = false;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.z = 8;
  }

  /**
   * @param {number} x
   * @param {number} y
   */
  drop(x, y) {
    this.isCarried = false;
    this.carrier = null;
    this.inOwnerPossession = false;
    this.x = x;
    this.y = y;
    this.z = 0;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
  }

  retrieveByOwner() {
    this.inOwnerPossession = true;
    this.isThrown = false;
    this.isCarried = false;
    this.carrier = null;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.z = 0;
  }

  /**
   * @param {number} dt
   * @param {ToyField | null | undefined} field
   */
  update(dt, field) {
    if (this.inOwnerPossession) {
      return;
    }

    if (this.isCarried && this.carrier) {
      // Offset ball at the dog's mouth position
      const mouthOffset = 18;
      this.x = this.carrier.x + Math.cos(this.carrier.angle) * mouthOffset;
      this.y = this.carrier.y + Math.sin(this.carrier.angle) * mouthOffset;
      this.z = 8;
      this.depthY = this.y + 4;
      return;
    }

    if (!this.isThrown && Math.hypot(this.vx, this.vy) < 1 && this.z <= 0) {
      this.z = 0;
      this.depthY = this.y;
      return;
    }

    // 2.5D Ballistic motion (gravity, bounce, rolling friction, world-edge bounce):
    // dog_walker_core Wasm is the simulation authority; exact JS fallback lives in the bridge.
    stepToyBall(this, dt, field);

    // Depth sorting base Y is the ground position
    this.depthY = this.y;
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   */
  draw(ctx) {
    if (this.inOwnerPossession || (this.isCarried && !this.carrier)) {
      return;
    }

    ctx.save();
    // 1. Soft Shadow on the ground
    const shadowScale = Math.max(0.3, 1 - this.z / 180);
    const shadowAlpha = Math.max(0.12, 0.45 * (1 - this.z / 200));
    ctx.fillStyle = `rgba(20, 35, 15, ${shadowAlpha})`;
    ctx.beginPath();
    ctx.ellipse(this.x, this.y, this.radius * 1.3 * shadowScale, this.radius * 0.7 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Optic Yellow Tennis Ball (elevated by z)
    const drawY = this.y - this.z;
    ctx.fillStyle = '#d9f92e'; // Bright tennis felt green/yellow
    ctx.beginPath();
    ctx.arc(this.x, drawY, this.radius, 0, Math.PI * 2);
    ctx.fill();

    // Curved white felt seam
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(this.x - 2, drawY, this.radius * 0.65, -Math.PI * 0.4, Math.PI * 0.4);
    ctx.stroke();

    // Subtle 3D ball highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.beginPath();
    ctx.arc(this.x - 2, drawY - 2, this.radius * 0.35, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}
