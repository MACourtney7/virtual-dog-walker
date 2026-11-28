// @ts-check
/**
 * Options accepted by the (deprecated) chat tombstone.
 * @typedef {object} ChatTombstoneOptions
 * @property {string} [text]
 * @property {string} [snippet]
 * @property {string[]} [participants]
 * @property {number} [lifespan]
 */

/**
 * @deprecated Deprecated as of ticket-018: Tombstone dropping mechanism removed.
 */
export class ChatTombstone {
  /**
   * @param {number} x
   * @param {number} y
   * @param {ChatTombstoneOptions} [options]
   */
  constructor(x, y, options = {}) {
    this.x = x;
    this.y = y;
    this.depthY = y + 8;
    this.text = options.text || options.snippet || '';
    this.participants = options.participants || [];
    this.maxLifespan = options.lifespan !== undefined ? options.lifespan : 10.0;
    this.lifespan = this.maxLifespan;
    this.alpha = 1.0;
    this.isDead = true;
  }

  /**
   * @param {number} _dt
   * @returns {boolean}
   */
  update(_dt) {
    return false;
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @returns {void}
   */
  // eslint-disable-next-line no-unused-vars
  draw(ctx) {}
}
