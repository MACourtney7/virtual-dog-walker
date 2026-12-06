// @ts-check
// Directional Navigation Compass Arrow HUD Component
// Renders glassmorphic off-screen directional indicator pointing to active targets (DOG, BIN, etc.)

/**
 * @typedef {Object} NavigationTarget
 * @property {number} x World-space X coordinate
 * @property {number} y World-space Y coordinate
 * @property {string} type Target kind ('DOG' | 'BIN' | 'BALL' | 'PLAYER' | string)
 * @property {string} label Display label
 * @property {string} color Hex color used for the indicator
 */

/**
 * @typedef {Object} NavigationArrowOptions
 * @property {number} [padding] Distance in pixels from viewport edge to clamp arrow indicator
 */

/**
 * @typedef {Object} CameraLike
 * @property {number} [x]
 * @property {number} [y]
 * @property {number} [width]
 * @property {number} [height]
 * @property {number} [viewportWidth]
 * @property {number} [viewportHeight]
 * @property {number} [zoom]
 */

export class NavigationArrow {
  /**
   * @param {NavigationArrowOptions} [options]
   */
  constructor(options = {}) {
    /** @type {NavigationTarget | null} */
    this.target = null;
    /** @type {number} */
    this.pulseTimer = 0;
    /** @type {boolean} */
    this.active = false;
    /** @type {number} */
    this.padding = typeof options.padding === 'number' ? options.padding : 45;
  }

  /**
   * Set target world coordinates and metadata
   * @param {number} x
   * @param {number} y
   * @param {'DOG' | 'BIN' | string} [type='DOG']
   * @param {string} [label='']
   * @param {string} [color='#f59e0b']
   */
  setTarget(x, y, type = 'DOG', label = '', color = '#f59e0b') {
    this.target = {
      x,
      y,
      type,
      label,
      color: color || (type === 'BIN' ? '#10b981' : '#f59e0b')
    };
    this.active = true;
  }

  /**
   * Clear active target and deactivate HUD arrow
   */
  clearTarget() {
    this.target = null;
    this.active = false;
  }

  /**
   * Return current target object or null
   * @returns {NavigationTarget | null}
   */
  getTarget() {
    return this.target;
  }

  /**
   * Advance pulse timer and recompute target from current game state.
   * When `hasPoopBag` is true and the dog is not lost, the BIN target is
   * (re)asserted on every call so warp / stray-resolution transitions cannot
   * clear it. When `hasPoopBag` becomes false, the BIN target is cleared
   * unless another active target requires it.
   * @param {number} dt Delta time in seconds
   * @param {Object} [state] Current game state
   * @param {boolean} [state.hasPoopBag]
   * @param {{ isLost?: boolean }} [state.dog]
   * @param {{ x: number, y: number } | null} [state.bin] Bin world position
   * @param {string} [state.binLabel]
   * @param {string} [state.binColor]
   */
  update(dt = 0, state = undefined) {
    this.pulseTimer += dt;

    if (!state) return;

    const hasPoopBag = state.hasPoopBag === true;
    const dogLost = !!(state.dog && state.dog.isLost === true);

    if (hasPoopBag && !dogLost) {
      const bin = state.bin;
      if (bin && typeof bin.x === 'number' && typeof bin.y === 'number') {
        this.setTarget(
          bin.x,
          bin.y,
          'BIN',
          state.binLabel || 'Bin',
          state.binColor || '#10b981'
        );
      }
      return;
    }

    // hasPoopBag false (or dog lost): clear BIN unless another target requires it
    if (this.target && this.target.type === 'BIN') {
      this.clearTarget();
    }
  }

  /**
   * Helper to get target icon emoji based on type
   * @param {string} type
   * @returns {string}
   */
  getTargetIcon(type) {
    if (type === 'DOG') return '🐕';
    if (type === 'BIN') return '🗑️';
    if (type === 'BALL') return '🎾';
    if (type === 'PLAYER') return '🚶';
    return '📍';
  }

  /**
   * Pure helper computing zoom-aware arrow draw parameters.
   * Applies the shared world-to-screen transform exactly once and scales
   * arrow size and offsets by `camera.zoom`.
   * @param {NavigationTarget} target
   * @param {CameraLike} camera
   * @param {number} playerX
   * @param {number} playerY
   * @param {number} viewW
   * @param {number} viewH
   * @param {number} padding
   * @returns {{
   *   screenX: number,
   *   screenY: number,
   *   angle: number,
   *   dist: number,
   *   zoom: number,
   *   radius: number,
   *   chevronOffset: number,
   *   beaconOffset: number,
   *   pillOffset: number,
   *   isOnScreen: boolean,
   *   isClose: boolean
   * }}
   */
  computeArrowDrawParams(target, camera, playerX, playerY, viewW, viewH, padding) {
    const px = typeof playerX === 'number' ? playerX : 0;
    const py = typeof playerY === 'number' ? playerY : 0;

    const camX = camera && typeof camera.x === 'number' ? camera.x : 0;
    const camY = camera && typeof camera.y === 'number' ? camera.y : 0;
    const zoom = camera && typeof camera.zoom === 'number' && camera.zoom > 0 ? camera.zoom : 1;

    // World displacement (unaffected by zoom)
    const dx = target.x - px;
    const dy = target.y - py;
    const dist = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);

    // Shared world-to-screen transform: apply zoom exactly once
    const targetScreenX = (target.x - camX) * zoom;
    const targetScreenY = (target.y - camY) * zoom;

    const pad = Math.max(10, padding);
    const minX = pad;
    const maxX = viewW - pad;
    const minY = pad;
    const maxY = viewH - pad;

    const isOnScreen = (
      targetScreenX >= minX &&
      targetScreenX <= maxX &&
      targetScreenY >= minY &&
      targetScreenY <= maxY
    );

    // Proximity threshold scales with zoom so it stays visually consistent
    const isClose = isOnScreen && dist * zoom < 80;

    let screenX, screenY;
    if (isOnScreen) {
      screenX = targetScreenX;
      screenY = targetScreenY;
    } else {
      const cx = viewW / 2;
      const cy = viewH / 2;
      const clamped = this.clampRayToBox(cx, cy, angle, minX, maxX, minY, maxY);
      screenX = clamped.x;
      screenY = clamped.y;
    }

    return {
      screenX,
      screenY,
      angle,
      dist,
      zoom,
      radius: 22 * zoom,
      chevronOffset: 6 * zoom,
      beaconOffset: 36 * zoom,
      pillOffset: 14 * zoom,
      isOnScreen,
      isClose
    };
  }

  /**
   * Draw directional arrow HUD
   * @param {CanvasRenderingContext2D} ctx
   * @param {CameraLike} camera Camera object with x, y, width/viewportWidth, height/viewportHeight, zoom
   * @param {number} playerX
   * @param {number} playerY
   * @returns {void}
   */
  draw(ctx, camera, playerX, playerY) {
    if (!this.active || !this.target || !ctx) {
      return;
    }

    const viewW = camera && (camera.viewportWidth || camera.width || (ctx.canvas ? ctx.canvas.width : 1280));
    const viewH = camera && (camera.viewportHeight || camera.height || (ctx.canvas ? ctx.canvas.height : 720));

    if (!viewW || !viewH) return;

    const params = this.computeArrowDrawParams(
      this.target,
      camera,
      playerX,
      playerY,
      viewW,
      viewH,
      this.padding
    );

    if (params.isClose) {
      this.drawCloseBeacon(ctx, params.screenX, params.screenY, params.zoom, params.beaconOffset);
      return;
    }

    this.drawCompassIndicator(
      ctx,
      params.screenX,
      params.screenY,
      params.angle,
      params.dist,
      params.zoom,
      params.radius,
      params.chevronOffset,
      params.pillOffset
    );
  }

  /**
   * Clamps a ray starting from (cx, cy) along angle to the rectangle [minX, maxX] x [minY, maxY]
   * @param {number} cx
   * @param {number} cy
   * @param {number} angle
   * @param {number} minX
   * @param {number} maxX
   * @param {number} minY
   * @param {number} maxY
   * @returns {{ x: number, y: number }}
   */
  clampRayToBox(cx, cy, angle, minX, maxX, minY, maxY) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    let tMin = Infinity;

    // Right edge
    if (cos > 1e-6) {
      const t = (maxX - cx) / cos;
      if (t > 0 && t < tMin) tMin = t;
    }
    // Left edge
    if (cos < -1e-6) {
      const t = (minX - cx) / cos;
      if (t > 0 && t < tMin) tMin = t;
    }
    // Bottom edge
    if (sin > 1e-6) {
      const t = (maxY - cy) / sin;
      if (t > 0 && t < tMin) tMin = t;
    }
    // Top edge
    if (sin < -1e-6) {
      const t = (minY - cy) / sin;
      if (t > 0 && t < tMin) tMin = t;
    }

    if (!isFinite(tMin) || tMin <= 0) {
      return { x: cx, y: cy };
    }

    const x = Math.max(minX, Math.min(maxX, cx + cos * tMin));
    const y = Math.max(minY, Math.min(maxY, cy + sin * tMin));
    return { x, y };
  }

  /**
   * Draw subtle beacon when player is within immediate proximity (<80px) and on screen
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x
   * @param {number} y
   * @param {number} [zoom=1]
   * @param {number} [beaconOffset=36]
   * @returns {void}
   */
  drawCloseBeacon(ctx, x, y, zoom = 1, beaconOffset = 36) {
    if (!this.target) return;
    const pulse = 1.0 + 0.15 * Math.sin(this.pulseTimer * 5);
    const targetColor = this.target.color || '#f59e0b';
    const icon = this.getTargetIcon(this.target.type);
    const z = zoom > 0 ? zoom : 1;

    ctx.save();
    ctx.translate(x, y - beaconOffset);

    // Glowing ring
    ctx.beginPath();
    ctx.arc(0, 0, 16 * pulse * z, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.fill();
    ctx.lineWidth = 1.5 * z;
    ctx.strokeStyle = targetColor;
    ctx.stroke();

    // Icon emoji
    ctx.font = `${Math.round(16 * z)}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(icon, 0, 1);

    ctx.restore();
  }

  /**
   * Draw glassmorphic circular backdrop disc, chevron arrow, icon, and distance pill badge
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x
   * @param {number} y
   * @param {number} angle
   * @param {number} dist
   * @param {number} [zoom=1]
   * @param {number} [radius=22]
   * @param {number} [chevronOffset=6]
   * @param {number} [pillOffset=14]
   * @returns {void}
   */
  drawCompassIndicator(ctx, x, y, angle, dist, zoom = 1, radius = 22, chevronOffset = 6, pillOffset = 14) {
    if (!this.target) return;
    const z = zoom > 0 ? zoom : 1;
    const pulseScale = 1.0 + 0.08 * Math.sin(this.pulseTimer * 4);
    const targetColor = this.target.color || '#f59e0b';
    const icon = this.getTargetIcon(this.target.type);

    ctx.save();
    ctx.translate(x, y);

    // 1. Outer Glassmorphic Disc
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
    ctx.shadowBlur = 10 * z;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 4 * z;

    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)'; // Slate-900 glass
    ctx.fill();
    ctx.restore();

    // Disc Border
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.lineWidth = 1.5 * z;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.stroke();

    // 2. Directional Chevron / Arrow
    ctx.save();
    ctx.rotate(angle);
    ctx.scale(pulseScale, pulseScale);

    // Chevron pointing outward along angle (scaled by zoom)
    const chevronDist = radius + chevronOffset;
    ctx.beginPath();
    ctx.moveTo(chevronDist + 10 * z, 0); // Tip
    ctx.lineTo(chevronDist - 2 * z, -7 * z);  // Top wing
    ctx.lineTo(chevronDist + 2 * z, 0);   // Inward notch
    ctx.lineTo(chevronDist - 2 * z, 7 * z);   // Bottom wing
    ctx.closePath();

    ctx.fillStyle = targetColor;
    ctx.shadowColor = targetColor;
    ctx.shadowBlur = 6 * z;
    ctx.fill();
    ctx.restore();

    // 3. Central Target Icon / Emoji
    ctx.save();
    ctx.font = `${Math.round(16 * z)}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(icon, 0, 1);
    ctx.restore();

    // 4. Distance Badge Pill
    // Calculate distance text: e.g. "12m" (assuming 20 world units per meter)
    const meters = Math.max(1, Math.round(dist / 20));
    const distText = `${meters}m`;

    ctx.save();
    ctx.font = `600 ${Math.round(11 * z)}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const textMetrics = ctx.measureText(distText);
    const pillW = Math.max(34 * z, textMetrics.width + 12 * z);
    const pillH = 18 * z;
    const pillY = radius + pillOffset;

    // Draw Pill Background
    ctx.beginPath();
    const r = pillH / 2;
    ctx.roundRect
      ? ctx.roundRect(-pillW / 2, pillY - pillH / 2, pillW, pillH, r)
      : ctx.arc(0, pillY, r, 0, Math.PI * 2); // fallback if roundRect unsupported
    ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.fill();
    ctx.lineWidth = 1 * z;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.stroke();

    // Draw Pill Text
    ctx.fillStyle = '#ffffff';
    ctx.fillText(distText, 0, pillY + 0.5);

    ctx.restore();

    ctx.restore();
  }
}
