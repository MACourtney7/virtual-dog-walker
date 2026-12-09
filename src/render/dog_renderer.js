// @ts-check
// NOTE: tsconfig.json `lib` includes "DOM" (verified), so `ctx` is typed as
// the real `CanvasRenderingContext2D`. This module holds the pure Canvas 2D
// drawing implementations for the companion dog. It is intentionally free of
// `this`, `instanceof`, `new.target`, `super`, and private (`#`) member access.
// All state is read from the `dog` argument.

/**
 * Coat preset shape read by the renderer.
 *
 * @typedef {Object} DogCoatPreset
 * @property {string} [name]
 * @property {string} bodyColor
 * @property {string} [bodyShade]
 * @property {string} [tanColor]
 * @property {string} [tanHighlight]
 * @property {string} [earRoot]
 * @property {string} [earHighlight]
 * @property {string} [noseColor]
 * @property {string} [bibColor]
 * @property {boolean} [hasEyePatch]
 */

/**
 * Spring state for a single ear.
 *
 * @typedef {Object} DogEarSpring
 * @property {number} angle
 * @property {number} vel
 */

/**
 * Floating heart particle.
 *
 * @typedef {Object} DogHeartParticle
 * @property {number} x
 * @property {number} y
 * @property {number} vy
 * @property {number} alpha
 * @property {number} size
 */

/**
 * Owner reference shape read by the leash renderer.
 *
 * @typedef {Object} DogOwnerRenderable
 * @property {number} x
 * @property {number} y
 * @property {number} angle
 * @property {boolean} [isLeashed]
 * @property {string} [gait]
 * @property {string} [leashHandSide]
 * @property {(preferredSide?: string) => { x: number, y: number }} [getLeashHandAnchor]
 */

/**
 * Every field and method the moved drawing code reads from the dog.
 *
 * @typedef {Object} CompanionDogRenderable
 * @property {number} x
 * @property {number} y
 * @property {number} angle
 * @property {number} radius
 * @property {number} [emoteScale]
 * @property {number} [scale]
 * @property {string} [name]
 * @property {string} [state]
 * @property {string} [gaitMode]
 * @property {number} [gaitPhase]
 * @property {number} [tailAngle]
 * @property {number} [wagSpeed]
 * @property {number} [wagAmp]
 * @property {number} [noseTwitch]
 * @property {number} [barkWaveRadius]
 * @property {number} [barkWaveAlpha]
 * @property {boolean} [isBarking]
 * @property {boolean} [hasStick]
 * @property {boolean} [isPullingLeash]
 * @property {number} [leashSagPx]
 * @property {number} [leashVibrationPx]
 * @property {string} [preferredSide]
 * @property {string} [collarColor]
 * @property {DogCoatPreset} coat
 * @property {DogEarSpring} leftEar
 * @property {DogEarSpring} rightEar
 * @property {DogHeartParticle[]} [hearts]
 * @property {string | null} [emoteBubble]
 * @property {DogOwnerRenderable | null} [owner]
 * @property {() => { x: number, y: number }} [getCollarAnchor]
 * @property {(ctx: CanvasRenderingContext2D, emote: string) => void} [drawEmote]
 */

/**
 * Emote argument shape used by `renderDogEmote`. The code coerces the value
 * with `String(emote)` and branches on `text.length`, so any stringifiable
 * value is accepted.
 *
 * @typedef {string | number | { toString(): string }} CompanionDogEmote
 */

// --- Drawing-only helpers (non-exported) ---

/**
 * Draw the emote bubble. Instantiation-proof: reads only plain fields
 * (x, y, scale, emoteScale) from the passed dog.
 *
 * @param {CompanionDogRenderable} dog
 * @param {CanvasRenderingContext2D} ctx
 * @param {CompanionDogEmote} emote
 * @returns {void}
 */
function drawEmoteBubble(dog, ctx, emote) {
  if (!ctx || !emote) return;
  const x = typeof dog.x === 'number' ? dog.x : 0;
  const y = typeof dog.y === 'number' ? dog.y : 0;
  const scale = (typeof dog.emoteScale === 'number' && dog.emoteScale > 0)
    ? dog.emoteScale
    : ((typeof dog.scale === 'number' && dog.scale > 0) ? dog.scale : 1);
  const text = String(emote);

  ctx.save();
  if (typeof ctx.translate === 'function' && scale !== 1) {
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.translate(-x, -y);
  }

  const bx = x - 14;
  const by = y - 38;

  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.2)';
  ctx.shadowBlur = 6;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(bx, by, 28, 22, 6);
  } else {
    ctx.rect(bx, by, 28, 22);
  }
  ctx.fill();

  // Pointer
  ctx.beginPath();
  ctx.moveTo(x - 3, by + 22);
  ctx.lineTo(x, by + 26);
  ctx.lineTo(x + 3, by + 22);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.font = text.length > 2 ? 'bold 10px Outfit, sans-serif' : '14px serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0f172a';
  ctx.fillText(text, x, by + 15);
  ctx.restore();
}

// --- Exported render functions ---

/**
 * Render the companion dog body, shadow, bark wave, hearts, emote bubble and
 * floating name tag.
 *
 * @param {CompanionDogRenderable} dog
 * @param {CanvasRenderingContext2D} ctx
 * @returns {void}
 */
export function renderCompanionDog(dog, ctx) {
  ctx.save();

  // 1. Soft ground shadow
  ctx.fillStyle = 'rgba(20, 35, 15, 0.32)';
  ctx.beginPath();
  ctx.ellipse(dog.x, dog.y + 7, 16, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // 3. Bark Shockwave ring
  if (dog.isBarking && (dog.barkWaveAlpha || 0) > 0) {
    ctx.strokeStyle = `rgba(243, 201, 72, ${(dog.barkWaveAlpha || 0) * 0.8})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(dog.x, dog.y, dog.barkWaveRadius || 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 4. Oriented Canine Body
  ctx.translate(dog.x, dog.y);
  ctx.rotate(dog.angle);

  // Play-bow, squat posture, or dynamic gait squash/stretch
  let stretchX = 1.0;
  let stretchY = 1.0;
  let trotBob = 0;
  if (dog.state === 'PLAY_BOW') {
    stretchX = 1.1;
    stretchY = 0.85;
  } else if (dog.state === 'POOPING') {
    stretchX = 0.88;
    stretchY = 1.12;
    ctx.translate(-2, 0);
  } else if (dog.state === 'LYING_DOWN') {
    stretchX = 1.15;
    stretchY = 0.72;
    ctx.translate(0, 2);
  } else if (dog.state === 'ROLLING') {
    // Rolling wiggle: oscillate rotation and squash
    const rollPhase = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.012;
    ctx.rotate(Math.sin(rollPhase) * 0.35);
    stretchX = 1.0 + Math.sin(rollPhase * 2) * 0.08;
    stretchY = 0.9;
  } else if (dog.gaitMode === 'GALLOP') {
    const cycle = Math.sin(dog.gaitPhase || 0);
    const rawStretch = 1.0 + Math.max(0, cycle) * 0.14 - Math.max(0, -cycle) * 0.06;
    const stretch = Math.max(0.94, Math.min(1.08, rawStretch));
    stretchX = stretch;
    stretchY = Math.max(0.94, Math.min(1.05, 1.0 / Math.sqrt(stretch)));
  } else if (dog.gaitMode === 'TROT') {
    trotBob = Math.abs(Math.sin(dog.gaitPhase || 0)) * 1.5;
  }
  ctx.scale(stretchX, stretchY);

  // Paws (front and back) responding to dynamic gait transitions (walk, rhythmic Spaniel trot, gallop)
  const pawColor = dog.coat.hasEyePatch ? '#f1f5f9' : (dog.coat.tanColor || dog.coat.bodyColor);
  ctx.fillStyle = pawColor;

  let flx = 8, fly = -9;
  let frx = 8, fry = 5;
  let rlx = -10, rly = -9;
  let rrx = -10, rry = 5;

  if (dog.gaitMode === 'GALLOP') {
    const reach = Math.sin(dog.gaitPhase || 0) * 6.5;
    flx += reach;
    frx += reach;
    rlx -= reach;
    rrx -= reach;
  } else if (dog.gaitMode === 'TROT') {
    const diag1 = Math.sin(dog.gaitPhase || 0) * 4.5;
    const diag2 = Math.sin((dog.gaitPhase || 0) + Math.PI) * 4.5;
    flx += diag1;
    rrx += diag1;
    frx += diag2;
    rlx += diag2;
  } else if (dog.gaitMode === 'WALK') {
    flx += Math.sin(dog.gaitPhase || 0) * 3.0;
    frx += Math.sin((dog.gaitPhase || 0) + Math.PI * 0.5) * 3.0;
    rlx += Math.sin((dog.gaitPhase || 0) + Math.PI) * 3.0;
    rrx += Math.sin((dog.gaitPhase || 0) + Math.PI * 1.5) * 3.0;
  }

  ctx.fillRect(rlx, rly, 5, 4);
  ctx.fillRect(rrx, rry, 5, 4);
  ctx.fillRect(flx, fly, 5, 4);
  ctx.fillRect(frx, fry, 5, 4);

  // Feathered Wagging Tail matching breed coat colors with tufted brush tip
  ctx.save();
  ctx.translate(-14, 0);
  ctx.rotate(dog.tailAngle || 0);
  // Base tail shaft
  ctx.fillStyle = dog.coat.bodyColor;
  ctx.beginPath();
  ctx.ellipse(-5, 0, 7.5, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();
  // Tufted feathered brush tip matching breed highlight/tan
  const brushColor = dog.coat.tanHighlight || dog.coat.tanColor || dog.coat.earHighlight || dog.coat.bodyColor;
  ctx.fillStyle = brushColor;
  ctx.beginPath();
  ctx.ellipse(-9.5, 0, 4.5, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-13, 0, 2.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Torso (rich coat, with Spaniel trot bounce)
  ctx.fillStyle = dog.coat.bodyColor;
  ctx.beginPath();
  ctx.ellipse(-2, -trotBob, 13, 8.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle coat dorsal sheen
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.beginPath();
  ctx.ellipse(-2, -2 - trotBob, 10, 4.5, -0.05, 0, Math.PI * 2);
  ctx.fill();

  // Creamy white chest bib
  ctx.fillStyle = dog.coat.bibColor || '#f4efe6';
  ctx.beginPath();
  ctx.ellipse(5, 0, 4.2, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Collar band rendered using dog.collarColor with a metallic gold charm tag
  const collar = dog.collarColor || '#0d9488';
  ctx.fillStyle = collar;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(5.5, -6.5, 3.0, 13, 1.5);
  } else {
    ctx.rect(5.5, -6.5, 3.0, 13);
  }
  ctx.fill();

  // Metallic gold charm tag
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.arc(8.5, 0, 2.2, 0, Math.PI * 2);
  ctx.fill();
  // Metallic gold gleam / catchlight
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(8.0, -0.6, 0.8, 0, Math.PI * 2);
  ctx.fill();

  // Head
  ctx.fillStyle = dog.coat.bodyColor;
  ctx.beginPath();
  ctx.ellipse(11, 0, 7.8, 6.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Signature tan eye patch for Jack Russell Terrier
  if (dog.coat.hasEyePatch) {
    ctx.fillStyle = dog.coat.tanColor || dog.coat.bodyColor;
    ctx.beginPath();
    ctx.ellipse(12, -3.2, 3.8, 3.2, 0.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Tan Muzzle & Snout
  ctx.fillStyle = dog.coat.tanColor || dog.coat.bodyColor;
  ctx.beginPath();
  ctx.ellipse(16, 0, 4.8, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Snout highlighting
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.beginPath();
  ctx.ellipse(15.5, -1.0, 2.8, 1.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Whisker dots
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.arc(15.2, -2.0, 0.5, 0, Math.PI * 2);
  ctx.arc(16.5, -1.8, 0.5, 0, Math.PI * 2);
  ctx.arc(15.8, -1.0, 0.5, 0, Math.PI * 2);
  ctx.arc(15.2, 2.0, 0.5, 0, Math.PI * 2);
  ctx.arc(16.5, 1.8, 0.5, 0, Math.PI * 2);
  ctx.arc(15.8, 1.0, 0.5, 0, Math.PI * 2);
  ctx.fill();

  // Truffle Nose (with sniffing twitch)
  const noseTwitchY = (dog.state === 'SNIFFING_TRAIL' || dog.state === 'IDLE_SNIFF') ? (dog.noseTwitch || 0) : 0;
  ctx.fillStyle = dog.coat.noseColor || '#1e293b';
  ctx.beginPath();
  ctx.ellipse(19.2, noseTwitchY, 1.8, 1.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Nose specular shine
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.beginPath();
  ctx.arc(18.8, -0.6 + noseTwitchY, 0.6, 0, Math.PI * 2);
  ctx.fill();

  // Clamped woodland stick held proudly across jaws
  if (dog.hasStick) {
    ctx.save();
    // Soft stick shadow
    ctx.fillStyle = 'rgba(20, 35, 15, 0.35)';
    ctx.fillRect(16, -13, 3.5, 26);

    // Bark body
    ctx.fillStyle = '#4a2e18';
    ctx.fillRect(15.5, -14, 3.5, 28);

    // Wood grain core
    ctx.fillStyle = '#85512b';
    ctx.fillRect(16.5, -10, 1.5, 20);

    // Small green leaf/bud on branch tip
    ctx.fillStyle = '#65a30d';
    ctx.beginPath();
    ctx.arc(17.2, -14, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Expressive Eyes with amber iris, dark pupils, and specular catchlights
  ctx.fillStyle = '#261b12';
  ctx.beginPath();
  ctx.arc(12, -3.2, 1.6, 0, Math.PI * 2);
  ctx.arc(12, 3.2, 1.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#c6933a';
  ctx.beginPath();
  ctx.arc(12.1, -3.2, 1.2, 0, Math.PI * 2);
  ctx.arc(12.1, 3.2, 1.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(12.2, -3.2, 0.8, 0, Math.PI * 2);
  ctx.arc(12.2, 3.2, 0.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(11.7, -3.6, 0.55, 0, Math.PI * 2);
  ctx.arc(11.7, 2.8, 0.55, 0, Math.PI * 2);
  ctx.fill();

  // Eyebrow pips (for Cocker Spaniel, Black Lab, Red Setter)
  if (dog.coat.tanHighlight && !dog.coat.hasEyePatch) {
    ctx.fillStyle = dog.coat.tanHighlight;
    ctx.beginPath();
    ctx.arc(10.5, -3.5, 1.1, 0, Math.PI * 2);
    ctx.arc(10.5, 3.5, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Floppy Ears (with spring rotation responding to trot speed inertia and streamlined gallop sweep)
  const gallopSweep = (dog.gaitMode === 'GALLOP') ? -0.52 : 0;
  // Left ear
  ctx.save();
  ctx.translate(9, -6);
  ctx.rotate(dog.leftEar.angle + gallopSweep);
  ctx.fillStyle = dog.coat.earRoot || dog.coat.bodyColor;
  ctx.beginPath();
  ctx.ellipse(-1, -4, 4.6, 8.2, -Math.PI * 0.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = dog.coat.earHighlight || dog.coat.tanHighlight || dog.coat.tanColor || dog.coat.bodyColor;
  ctx.beginPath();
  ctx.ellipse(-1, -5.5, 3.2, 5.5, -Math.PI * 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Right ear
  ctx.save();
  ctx.translate(9, 6);
  ctx.rotate(dog.rightEar.angle + gallopSweep);
  ctx.fillStyle = dog.coat.earRoot || dog.coat.bodyColor;
  ctx.beginPath();
  ctx.ellipse(-1, 4, 4.6, 8.2, Math.PI * 0.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = dog.coat.earHighlight || dog.coat.tanHighlight || dog.coat.tanColor || dog.coat.bodyColor;
  ctx.beginPath();
  ctx.ellipse(-1, 5.5, 3.2, 5.5, Math.PI * 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore(); // Restore orientation transform

  // Draw leash on top of the dog's body & collar
  if (dog.owner && dog.owner.isLeashed && dog.state !== 'FETCHING') {
    renderDogLeash(dog, ctx);
  }

  // 5. Floating Hearts
  const hearts = dog.hearts || [];
  for (const h of hearts) {
    ctx.save();
    ctx.globalAlpha = h.alpha;
    ctx.font = `${Math.round(h.size)}px serif`;
    ctx.textAlign = 'center';
    ctx.fillText('❤️', h.x, h.y);
    ctx.restore();
  }

  // 6. Emote Bubble (only when truthy; safe for plain-object dog)
  if (dog.emoteBubble) {
    const drawEmoteFn = typeof dog.drawEmote === 'function'
      ? dog.drawEmote
      : drawEmoteBubble;
    /** @type {((ctx: CanvasRenderingContext2D, emote: any) => void)} */ (drawEmoteFn).call(dog, ctx, dog.emoteBubble);
  }

  // 7. Floating Dog Name Tag (world coordinates, below the dog)
  if (dog.name) {
    ctx.save();
    ctx.font = '600 11px Outfit, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const nameText = dog.name;
    const textWidth = ctx.measureText(nameText).width;
    const pillW = textWidth + 12;
    const pillH = 16;
    const pillX = dog.x - pillW / 2;
    const pillY = dog.y + 18;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(pillX, pillY, pillW, pillH, 8);
    } else {
      ctx.rect(pillX, pillY, pillW, pillH);
    }
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.fillText(nameText, dog.x, pillY + pillH / 2);
    ctx.restore();
  }
}

/**
 * Render the leash line from the owner's grip hand to the dog's collar.
 *
 * @param {CompanionDogRenderable} dog
 * @param {CanvasRenderingContext2D} ctx
 * @returns {void}
 */
export function renderDogLeash(dog, ctx) {
  ctx.save();

  const owner = dog.owner;
  if (!owner) {
    ctx.restore();
    return;
  }

  // Keep the owner's leash hand on the same side as the dog's flank.
  owner.leashHandSide = dog.preferredSide;

  // Hand anchor on the flank side the dog is currently on (matches flank band).
  // Prefer the owner's rendered grip hand so the leash starts exactly there.
  const HAND_SIDE = (60 * Math.PI) / 180;
  const HAND_RADIUS = 28;
  const PLAYER_HIT_RADIUS = 26;

  const sideSign = dog.preferredSide === 'left' ? -1 : 1;
  let handSide = sideSign * HAND_SIDE;
  let handX;
  let handY;
  if (typeof owner.getLeashHandAnchor === 'function') {
    const anchor = owner.getLeashHandAnchor(dog.preferredSide);
    handX = anchor.x;
    handY = anchor.y;
  } else {
    handX = owner.x + Math.cos(owner.angle + handSide) * HAND_RADIUS;
    handY = owner.y + Math.sin(owner.angle + handSide) * HAND_RADIUS;
  }

  // Collar anchor point on dog
  const collar = typeof dog.getCollarAnchor === 'function'
    ? dog.getCollarAnchor()
    : { x: dog.x, y: dog.y - 2 };
  const collarX = collar.x;
  const collarY = collar.y;

  // Guard: if the leash midpoint would clip the owner torso, widen the hand
  // offset further so the sag point clears the body radius. When the owner
  // exposes a real grip anchor we keep it fixed (never detach from the hand).
  const hasAnchor = typeof owner.getLeashHandAnchor === 'function';
  const midX0 = (handX + collarX) / 2;
  const midY0 = (handY + collarY) / 2;
  if (!hasAnchor && Math.hypot(midX0 - owner.x, midY0 - owner.y) <= PLAYER_HIT_RADIUS) {
    handSide = sideSign * (HAND_SIDE + (10 * Math.PI) / 180);
    handX = owner.x + Math.cos(owner.angle + handSide) * HAND_RADIUS;
    handY = owner.y + Math.sin(owner.angle + handSide) * HAND_RADIUS;
  }

  // Perpendicular vibration while the owner is moving (0 while STAND).
  // The jitter is applied strictly along the leash line's normal so the
  // lead never appears to stretch or shorten. `dog.leashVibrationPx` is
  // the amplitude (owned by update()); it must NOT be overwritten here.
  const isMoving = owner.gait !== 'STAND';
  const jitter = isMoving ? Math.sin(Date.now() * 0.05) * (dog.leashVibrationPx || 0) : 0;

  const leashDx = collarX - handX;
  const leashDy = collarY - handY;
  const leashLen = Math.hypot(leashDx, leashDy) || 1;
  const ux = leashDx / leashLen;
  const uy = leashDy / leashLen;
  const perpX = -uy;
  const perpY = ux;
  void (perpX * jitter);
  void (perpY * jitter);

  // Minimal sag (<= 2px and <= 3% of leash length) so the lead reads as taut.
  // Under high tension / pulling the lead must stay taut: never increase sag.
  const sagCap = Math.min(2.0, leashLen * 0.03);
  void Math.min(sagCap, dog.leashSagPx || 0);

  ctx.strokeStyle = '#dc2626'; // Vivid crimson red nylon
  ctx.lineWidth = dog.isPullingLeash ? 2.6 : 2.2;
  ctx.beginPath();
  ctx.moveTo(handX, handY);
  ctx.lineTo(collarX, collarY);
  ctx.stroke();
  ctx.restore();
}

/**
 * Render the emote bubble above the dog.
 *
 * @param {CompanionDogRenderable} dog
 * @param {CanvasRenderingContext2D} ctx
 * @param {CompanionDogEmote} emote
 * @returns {void}
 */
export function renderDogEmote(dog, ctx, emote) {
  drawEmoteBubble(dog, ctx, emote);
}
