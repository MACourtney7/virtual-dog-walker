// @ts-check
// Shared 2.5D human renderer for the local owner and ambient park NPCs.
// This module is a pure renderer: it reads entity state and never mutates it.

import { NPC_TAG_STYLE } from '../entities/npc_content.js';

const GAIT_STAND = 'STAND';
const LEASH_ARM_HAND_RADIUS_PX = 3.5;

/**
 * @param {any} a
 * @param {any} b
 */
function angleDelta(a, b) {
  let delta = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

/**
 * @param {any} color
 * @param {any} percent
 */
function getShadedColor(color, percent) {
  if (!color || typeof color !== 'string' || !color.startsWith('#')) return color;
  const num = parseInt(color.replace('#', ''), 16);
  const amt = Math.round(255 * percent);
  const R = Math.max(0, Math.min(255, (num >> 16) + amt));
  const G = Math.max(0, Math.min(255, ((num >> 8) & 0x00ff) + amt));
  const B = Math.max(0, Math.min(255, (num & 0x0000ff) + amt));
  return '#' + (0x1000000 + R * 0x10000 + G * 0x100 + B).toString(16).slice(1);
}

/**
 * @param {any} ctx
 * @param {any} torsoX
 * @param {any} torsoY
 * @param {any} angle
 * @param {any} _isFront
 */
function drawBackpack(ctx, torsoX, torsoY, angle, _isFront) {
  ctx.save();
  const packX = torsoX - Math.cos(angle) * 7.0;
  const packY = torsoY - Math.sin(angle) * 5.5;

  // Structured daypack body
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(packX - 7.5, packY - 8, 15, 16, 4);
  } else {
    ctx.rect(packX - 7.5, packY - 8, 15, 16);
  }
  ctx.fill();

  // Top pack flap with accent trim
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(packX - 7, packY - 8, 14, 6.5, 2.5);
  } else {
    ctx.rect(packX - 7, packY - 8, 14, 6.5);
  }
  ctx.fill();

  // Metallic buckle
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(packX - 1.5, packY - 2.5, 3.0, 2.5);

  // Side water bottle mesh pocket
  ctx.fillStyle = '#0284c7';
  ctx.beginPath();
  ctx.arc(packX + 7, packY + 2, 2.0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * @param {any} ctx
 * @param {any} torsoX
 * @param {any} torsoY
 */
function drawBackpackStraps(ctx, torsoX, torsoY) {
  ctx.save();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2.0;

  // Left strap
  ctx.beginPath();
  ctx.moveTo(torsoX - 6.5, torsoY - 8);
  ctx.lineTo(torsoX - 5.5, torsoY + 7);
  ctx.stroke();

  // Right strap
  ctx.beginPath();
  ctx.moveTo(torsoX + 6.5, torsoY - 8);
  ctx.lineTo(torsoX + 5.5, torsoY + 7);
  ctx.stroke();

  // Sternum strap across chest
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(torsoX - 5.5, torsoY);
  ctx.lineTo(torsoX + 5.5, torsoY);
  ctx.stroke();

  ctx.restore();
}

/**
 * @param {any} entity
 * @param {any} ctx
 * @param {any} torsoX
 * @param {any} torsoY
 * @param {any} _angle
 */
function drawScarf(entity, ctx, torsoX, torsoY, _angle) {
  ctx.save();
  ctx.fillStyle = '#b91c1c'; // Warm crimson red
  ctx.beginPath();
  ctx.ellipse(torsoX, torsoY - 8.5, 8.5, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Trailing fluttering tail in the wind
  const flutter = Math.sin(entity.walkPhase * 0.8 + Date.now() * 0.005) * 4.0;
  ctx.fillStyle = '#991b1b';
  ctx.beginPath();
  ctx.moveTo(torsoX + 2, torsoY - 7);
  ctx.lineTo(torsoX + 7 + flutter, torsoY + 5);
  ctx.lineTo(torsoX + 3 + flutter, torsoY + 6);
  ctx.lineTo(torsoX - 1, torsoY - 6);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(torsoX + 3 + flutter, torsoY + 6);
  ctx.lineTo(torsoX + 6 + flutter, torsoY + 8);
  ctx.stroke();

  ctx.restore();
}

/**
 * @param {any} entity
 * @param {any} ctx
 * @param {any} torsoX
 * @param {any} torsoY
 * @param {any} _angle
 */
function drawHoodie(entity, ctx, torsoX, torsoY, _angle) {
  ctx.save();
  ctx.fillStyle = getShadedColor(entity.jacketColor, -0.15);
  ctx.beginPath();
  ctx.ellipse(torsoX, torsoY - 8.5, 9.5, 4.8, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(torsoX - 3.5, torsoY - 7);
  ctx.lineTo(torsoX - 3.0, torsoY + 1);
  ctx.moveTo(torsoX + 3.5, torsoY - 7);
  ctx.lineTo(torsoX + 3.0, torsoY + 1);
  ctx.stroke();

  ctx.restore();
}

/**
 * @param {any} entity
 * @param {any} ctx
 * @param {any} torsoX
 * @param {any} torsoY
 * @param {any} angle
 * @param {any} cosA
 * @param {any} sinA
 * @param {any} [kneelDrop]
 */
function drawHeadAndFace(entity, ctx, torsoX, torsoY, angle, cosA, sinA, kneelDrop = 0) {
  const isNpc = Boolean(entity.isNPC);
  const headX = entity.x + (torsoX - entity.x) * 0.8;
  const headY = entity.y - 20 + kneelDrop;
  const style = (entity.hairStyle || 'SHORT').toUpperCase();

  // 1. Rear hair layer for WAVY or PONYTAIL
  if (style === 'WAVY') {
    ctx.fillStyle = entity.hairColor;
    ctx.beginPath();
    ctx.ellipse(headX, headY + 2, 11.5, 10, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (style === 'PONYTAIL') {
    const backAngle = angle + Math.PI;
    const pBaseX = headX + Math.cos(backAngle) * 7.5;
    const pBaseY = headY - 2 + Math.sin(backAngle) * 6.5;

    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(pBaseX, pBaseY, 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = entity.hairColor;
    const pTipX = pBaseX + Math.cos(backAngle) * 9.5;
    const pTipY = pBaseY + Math.sin(backAngle) * 9.5;
    ctx.beginPath();
    ctx.ellipse(pTipX, pTipY, 4.8, 7.8, backAngle + Math.PI / 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Base Head
  ctx.fillStyle = entity.skinTone;
  ctx.beginPath();
  ctx.arc(headX, headY, 8.5, 0, Math.PI * 2);
  ctx.fill();

  // 3. Directional Ears
  if (sinA > -0.5) {
    ctx.fillStyle = entity.skinTone;
    const earOffsetX = -sinA * 8.6;
    const earOffsetY = cosA * 2.8;
    ctx.beginPath();
    ctx.arc(headX - earOffsetX, headY + earOffsetY, 2.2, 0, Math.PI * 2);
    ctx.arc(headX + earOffsetX, headY - earOffsetY, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Directional Eyes & Nose (only when facing South or Side)
  if (sinA > -0.2) {
    const eyeForwardX = cosA * 3.5;
    const eyeForwardY = sinA * 3.5;
    const eyeSideX = sinA * 2.8;
    const eyeSideY = -cosA * 2.8;

    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(headX + eyeForwardX + eyeSideX, headY + eyeForwardY + eyeSideY, 1.1, 0, Math.PI * 2);
    ctx.arc(headX + eyeForwardX - eyeSideX, headY + eyeForwardY - eyeSideY, 1.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.arc(headX + cosA * 4.6, headY + sinA * 4.6, 1.0, 0, Math.PI * 2);
    ctx.fill();
  } else if (Math.abs(cosA) > 0.4) {
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(headX + cosA * 4.2, headY - 0.5, 1.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = entity.skinTone;
    ctx.beginPath();
    ctx.arc(headX + cosA * 7.5, headY + 1.0, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5. Hairstyle
  drawHair(entity, ctx, style, headX, headY, angle, sinA, cosA, isNpc);
}

/**
 * @param {any} entity
 * @param {any} ctx
 * @param {any} style
 * @param {any} headX
 * @param {any} headY
 * @param {any} angle
 * @param {any} sinA
 * @param {any} _cosA
 * @param {any} isNpc
 */
function drawHair(entity, ctx, style, headX, headY, angle, sinA, _cosA, isNpc) {
  ctx.save();
  switch (style) {
    case 'WAVY': {
      ctx.fillStyle = entity.hairColor;
      ctx.beginPath();
      ctx.ellipse(headX - 8.5, headY + 3, 3.8, 6.5, -0.25, 0, Math.PI * 2);
      ctx.ellipse(headX - 8.0, headY + 9, 3.2, 5.0, 0.15, 0, Math.PI * 2);
      ctx.ellipse(headX + 8.5, headY + 3, 3.8, 6.5, 0.25, 0, Math.PI * 2);
      ctx.ellipse(headX + 8.0, headY + 9, 3.2, 5.0, -0.15, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(headX, headY - 3, 9.5, Math.PI * 0.9, Math.PI * 2.1);
      ctx.fill();

      if (sinA > -0.2) {
        ctx.beginPath();
        ctx.moveTo(headX - 8, headY - 2);
        ctx.quadraticCurveTo(headX - 4, headY + 1.5, headX, headY - 1.5);
        ctx.quadraticCurveTo(headX + 4, headY + 1.5, headX + 8, headY - 2);
        ctx.lineTo(headX + 7, headY - 6);
        ctx.lineTo(headX - 7, headY - 6);
        ctx.closePath();
        ctx.fill();
      }

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(headX - 3, headY - 5, 5.5, Math.PI * 1.15, Math.PI * 1.75);
      ctx.stroke();
      break;
    }

    case 'PONYTAIL': {
      ctx.fillStyle = entity.hairColor;
      ctx.beginPath();
      ctx.arc(headX, headY - 2, 9.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.ellipse(headX - 7.5, headY - 1, 2.2, 3.8, -0.15, 0, Math.PI * 2);
      ctx.ellipse(headX + 7.5, headY - 1, 2.2, 3.8, 0.15, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.beginPath();
      ctx.arc(headX, headY - 5.5, 4.2, Math.PI * 1.1, Math.PI * 1.9);
      ctx.fill();
      break;
    }

    case 'BEANIE': {
      ctx.fillStyle = entity.hairColor;
      ctx.beginPath();
      ctx.ellipse(headX - 7.2, headY + 1, 2.5, 4.0, -0.2, 0, Math.PI * 2);
      ctx.ellipse(headX + 7.2, headY + 1, 2.5, 4.0, 0.2, 0, Math.PI * 2);
      ctx.fill();

      if (sinA > -0.2) {
        ctx.beginPath();
        ctx.arc(headX, headY - 1, 8.5, Math.PI * 0.95, Math.PI * 1.25);
        ctx.arc(headX, headY - 1, 8.5, Math.PI * 1.75, Math.PI * 2.05);
        ctx.fill();
      }

      if (isNpc) {
        // NPC beanie variant: plain hat color with a subtle dark cuff band.
        const beanieMain = entity.hatColor || '#c2410c';
        ctx.fillStyle = beanieMain;
        ctx.beginPath();
        ctx.ellipse(headX, headY - 4, 10.0, 8.8, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(headX - 9.5, headY - 3, 19, 5.5, 2.5);
        } else {
          ctx.rect(headX - 9.5, headY - 3, 19, 5.5);
        }
        ctx.fill();
      } else {
        // Owner beanie variant: fixed rust beanie with ribbed cuff and pom-pom.
        const beanieMain = '#c2410c';
        const beanieCuff = '#9a3412';
        ctx.fillStyle = beanieMain;
        ctx.beginPath();
        ctx.ellipse(headX, headY - 4, 10.0, 8.8, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = beanieCuff;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(headX - 9.5, headY - 3, 19, 5.5, 2.5);
        } else {
          ctx.rect(headX - 9.5, headY - 3, 19, 5.5);
        }
        ctx.fill();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = 1;
        for (let rx = -7.5; rx <= 7.5; rx += 2.5) {
          ctx.beginPath();
          ctx.moveTo(headX + rx, headY - 3);
          ctx.lineTo(headX + rx, headY + 2);
          ctx.stroke();
        }

        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(headX, headY - 12.5, 3.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath();
        ctx.arc(headX - 1, headY - 12.5, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'SHORT':
    default: {
      ctx.fillStyle = entity.hairColor;
      ctx.beginPath();
      ctx.arc(headX, headY - 2, 9.2, Math.PI * 0.85, Math.PI * 2.15);
      ctx.fill();

      ctx.beginPath();
      ctx.ellipse(headX - 7.5, headY - 0.5, 2.5, 4.2, -0.2, 0, Math.PI * 2);
      ctx.ellipse(headX + 7.5, headY - 0.5, 2.5, 4.2, 0.2, 0, Math.PI * 2);
      ctx.fill();

      if (sinA > -0.2) {
        ctx.beginPath();
        ctx.moveTo(headX - 8, headY - 2);
        ctx.quadraticCurveTo(headX - 4, headY + 0.5, headX - 2, headY - 2.5);
        ctx.quadraticCurveTo(headX + 1, headY + 1.0, headX + 3.5, headY - 2.5);
        ctx.quadraticCurveTo(headX + 6, headY, headX + 8, headY - 2);
        ctx.lineTo(headX + 7, headY - 6);
        ctx.lineTo(headX - 7, headY - 6);
        ctx.closePath();
        ctx.fill();
      }

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(headX - 2, headY - 6, 4.5, Math.PI * 1.1, Math.PI * 1.8);
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

/**
 * @param {any} entity
 * @param {any} ctx
 * @param {any} text
 * @param {any} [maxWidth]
 */
function drawSpeechBubble(entity, ctx, text, maxWidth = 200) {
  if (!text) return;
  ctx.save();
  ctx.font = '500 12px Outfit, sans-serif';
  ctx.textAlign = 'center';
  const textWidth = Math.min(maxWidth, ctx.measureText(text).width);
  const bubbleW = textWidth + 16;
  const bubbleH = 24;
  const bx = entity.x - bubbleW / 2;
  const by = entity.y - 68;

  // Bubble body
  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.25)';
  ctx.shadowBlur = 8;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(bx, by, bubbleW, bubbleH, 8);
  } else {
    ctx.rect(bx, by, bubbleW, bubbleH);
  }
  ctx.fill();

  // Triangle pointer
  ctx.beginPath();
  ctx.moveTo(entity.x - 4, by + bubbleH);
  ctx.lineTo(entity.x, by + bubbleH + 6);
  ctx.lineTo(entity.x + 4, by + bubbleH);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.fillStyle = '#0f172a';
  ctx.fillText(text, entity.x, by + 16);
  ctx.restore();
}

/**
 * @param {any} entity
 * @param {any} ctx
 * @param {any} emote
 */
function drawEmoteBubble(entity, ctx, emote) {
  ctx.save();
  const bx = entity.x - 16;
  const by = entity.y - 68;

  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.25)';
  ctx.shadowBlur = 6;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(bx, by, 32, 28, 8);
  } else {
    ctx.rect(bx, by, 32, 28);
  }
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(entity.x - 4, by + 28);
  ctx.lineTo(entity.x, by + 34);
  ctx.lineTo(entity.x + 4, by + 28);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.font = '16px serif';
  ctx.textAlign = 'center';
  ctx.fillText(emote, entity.x, by + 20);
  ctx.restore();
}

/**
 * @param {any} owner
 * @param {any} ctx
 * @param {any} angle
 */
function drawGroundHalo(owner, ctx, angle) {
  ctx.save();

  const cx = owner.x;
  const cy = owner.y + 12;
  const radius = 22;

  // Base halo ring
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(cx, cy, radius, radius * 0.55, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Local control indicators only (arrow, target dot, brake sector);
  // remote owners render just the plain base halo ring above.
  if (!owner.isLocal) {
    ctx.restore();
    return;
  }

  // Forward arrowhead on front perimeter
  const frontX = cx + Math.cos(angle) * radius;
  const frontY = cy + Math.sin(angle) * radius * 0.55;
  const perpX = -Math.sin(angle);
  const perpY = Math.cos(angle) * 0.55;
  const arrowSize = 5;

  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.beginPath();
  ctx.moveTo(frontX + Math.cos(angle) * arrowSize, frontY + Math.sin(angle) * arrowSize * 0.55);
  ctx.lineTo(frontX + perpX * arrowSize, frontY + perpY * arrowSize);
  ctx.lineTo(frontX - perpX * arrowSize, frontY - perpY * arrowSize);
  ctx.closePath();
  ctx.fill();

  // Faint target indicator when turning and misaligned (local input only)
  if (owner.gait !== GAIT_STAND) {
    const misalign = Math.abs(angleDelta(owner.angle, owner.targetHeading));
    if (misalign > (10 * Math.PI) / 180) {
      const tx = cx + Math.cos(owner.targetHeading) * radius;
      const ty = cy + Math.sin(owner.targetHeading) * radius * 0.55;
      ctx.fillStyle = 'rgba(253, 224, 71, 0.45)';
      ctx.beginPath();
      ctx.arc(tx, ty, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Enlarged rear brake sector (hidden in STAND unless a brake flash is
  // currently active, e.g. after a single-click or double-click stop).
  const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const isBrakeFlashing = Boolean(
    owner.brakeLightFeedback &&
    owner.brakeLightFeedback.active &&
    (now - owner.brakeLightFeedback.startedAt) < owner.brakeLightFeedback.durationMs
  );
  if (owner.gait !== GAIT_STAND || isBrakeFlashing) {
    const baseX = radius;         // 22
    const baseY = radius * 0.55;  // 12.1
    const outerScale = 3.5;
    const rearHeading = owner.angle + Math.PI;
    const halfSpan = (110 * Math.PI) / 180 / 2;
    const startAngle = rearHeading - halfSpan;
    const endAngle = rearHeading + halfSpan;

    // Brake-light feedback pulse: brighten the sector briefly on brake.
    let fillAlpha = 0.20;
    let strokeAlpha = 0.55;
    if (owner.brakeLightFeedback && owner.brakeLightFeedback.active) {
      const elapsed = now - owner.brakeLightFeedback.startedAt;
      if (elapsed < owner.brakeLightFeedback.durationMs) {
        const decay = 1.0 - (elapsed / owner.brakeLightFeedback.durationMs);
        fillAlpha = 0.20 + (owner.brakeLightFeedback.peakFillAlpha - 0.20) * decay;
        strokeAlpha = 0.55 + (owner.brakeLightFeedback.peakStrokeAlpha - 0.55) * decay;
      }
    }

    // Filled wedge from origin across the full sector
    ctx.fillStyle = `rgba(239, 68, 68, ${fillAlpha})`;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const t = startAngle + (i / steps) * (endAngle - startAngle);
      const px = cx + Math.cos(t) * baseX * outerScale;
      const py = cy + Math.sin(t) * baseY * outerScale;
      ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    // Contour arc at the outer ring of the sector
    ctx.strokeStyle = `rgba(239, 68, 68, ${strokeAlpha})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = startAngle + (i / steps) * (endAngle - startAngle);
      const px = cx + Math.cos(t) * baseX * outerScale;
      const py = cy + Math.sin(t) * baseY * outerScale;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Render the local human owner avatar.
 * @param {any} owner
 * @param {any} ctx
 * @param {any} [axes] Optional precomputed directional axes from
 *   `owner.computeDirectionalAxes()`. When omitted, they are derived here.
 */
export function renderOwner(owner, ctx, axes) {
  ctx.save();

  const angle = owner.angle !== undefined ? owner.angle : Math.PI / 2;

  // Ground halo (drawn first, beneath everything) — skipped in preview mode
  if (!owner.isPreview) {
    drawGroundHalo(owner, ctx, angle);
  }
  const cosA = axes && typeof axes.cosA === 'number' ? axes.cosA : Math.cos(angle);
  const sinA = axes && typeof axes.sinA === 'number' ? axes.sinA : Math.sin(angle);

  // Animated kneeling/bending pose when petting or picking up waste
  const isKneeling = owner.isPetting || owner.isBending;
  const kneelProgress = isKneeling
    ? Math.sin(Math.min(1.0, Math.max(0, (owner.petTimer || owner.bendTimer || 0.4) / 0.8)) * Math.PI)
    : 0;
  const kneelDrop = kneelProgress * 7;
  const kneelLeanX = cosA * kneelProgress * 6;
  void (sinA * kneelProgress * 4);

  // 1. Soft ground drop shadow (directionally oriented and widens when kneeling)
  ctx.fillStyle = 'rgba(20, 35, 15, 0.32)';
  ctx.beginPath();
  ctx.ellipse(
    owner.x + kneelLeanX * 0.4,
    owner.y + 14 + kneelDrop * 0.3,
    15 + kneelProgress * 3,
    7 + kneelProgress * 2,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  // 2. Directional Shoulder/Hip Axes:
  // Transverse axis perpendicular to facing direction with 2.5D vertical foreshortening
  const perpX = axes && typeof axes.perpX === 'number' ? axes.perpX : -sinA;
  const perpY = axes && typeof axes.perpY === 'number' ? axes.perpY : cosA * 0.36;

  const shoulderSpan = 10.5;
  const hipSpan = 6.2;

  const leftShoulderX = -perpX * shoulderSpan;
  const leftShoulderY = -perpY * shoulderSpan;
  const rightShoulderX = perpX * shoulderSpan;
  const rightShoulderY = perpY * shoulderSpan;

  // Depth metric for arm & leg layering: higher screen Y means closer to camera (foreground)
  const leftDepthY = leftShoulderY - sinA * 2.5;
  const rightDepthY = rightShoulderY - sinA * 2.5;
  const leftIsFar = leftDepthY < rightDepthY;

  // Walk phase strides
  const legSwing = owner.isMoving ? Math.sin(owner.walkPhase) * 6.5 : 0;
  const armSwing = owner.isMoving ? Math.cos(owner.walkPhase) * 5.5 : 0;

  const torsoX = owner.x + kneelLeanX;
  const torsoY = owner.y - 3 + kneelDrop;

  // Helper for legs
  /**
   * @param {any} hipX
   * @param {any} hipY
   * @param {any} swing
   * @param {any} isFar
   */
  const drawLeg = (hipX, hipY, swing, isFar) => {
    ctx.save();
    const strideX = cosA * swing * 0.45;
    const strideY = sinA * swing * 0.45 + (Math.abs(swing) * 0.4);
    const lx = owner.x + hipX + strideX;
    const ly = owner.y + 1 + hipY + (isKneeling ? (isFar ? kneelDrop * 0.7 : kneelDrop * 0.3) : strideY);

    // Pants
    ctx.fillStyle = isFar ? getShadedColor(owner.pantsColor, -0.15) : owner.pantsColor;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(lx - 2.8, ly, 5.6, 9 - (isKneeling ? kneelProgress * 3 : 0), 2);
    } else {
      ctx.rect(lx - 2.8, ly, 5.6, 9);
    }
    ctx.fill();

    // Shoe
    ctx.fillStyle = isFar ? getShadedColor(owner.shoeColor, -0.15) : owner.shoeColor;
    ctx.beginPath();
    const shoeW = Math.abs(cosA) > 0.4 ? 7.8 : 6.8;
    const shoeH = 5.0;
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(lx - 3.2 + cosA * 1.5, ly + 8 - (isKneeling ? kneelProgress * 3 : 0), shoeW, shoeH, 2.5);
    } else {
      ctx.rect(lx - 3.2, ly + 8, shoeW, shoeH);
    }
    ctx.fill();

    // Shoe sole stripe
    ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.fillRect(lx - 3.2 + cosA * 1.5, ly + 12 - (isKneeling ? kneelProgress * 3 : 0), shoeW, 1.2);
    ctx.restore();
  };

  // Helper for arms
  /**
   * @param {any} shX
   * @param {any} shY
   * @param {any} swing
   * @param {any} isFar
   * @param {any} isLeashArm
   */
  const drawArm = (shX, shY, swing, isFar, isLeashArm) => {
    ctx.save();
    const ax = torsoX + shX;
    const ay = torsoY - 7 + shY;

    const strokeCol = (isFar && !isLeashArm)
      ? getShadedColor(owner.jacketColor, -0.18)
      : owner.jacketColor;
    ctx.fillStyle = strokeCol;

    if (isLeashArm && owner.isLeashed) {
      // Leash-holding arm: bent elbow reaching toward the dog's flank.
      const local = owner.computeLeashHandLocal();
      const c = cosA;
      const s = sinA;
      // Convert owner-local (forward, right) to world offset.
      const handWorldX = local.x * c - local.y * s;
      const handWorldY = local.x * s + local.y * c;
      const handX = owner.x + handWorldX;
      const handY = owner.y - 3 + handWorldY;

      // Rigid arm: elbow is the straight midpoint from shoulder to hand.
      // Only the "dog behind and to the right" pose applies a subtle bend.
      let elbowX = (ax + handX) / 2;
      let elbowY = (ay + handY) / 2;
      if (local.hasElbowBend) {
        elbowX += (local.elbowBendScreenX || 0);
        elbowY += (local.elbowBendScreenY || 0);
      }

      // Upper arm (shoulder -> elbow)
      ctx.strokeStyle = owner.jacketColor;
      ctx.lineWidth = 4.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(elbowX, elbowY);
      ctx.stroke();

      // Forearm (elbow -> hand)
      ctx.beginPath();
      ctx.moveTo(elbowX, elbowY);
      ctx.lineTo(handX, handY);
      ctx.stroke();

      // Grip hand
      ctx.fillStyle = owner.skinTone;
      ctx.beginPath();
      ctx.arc(handX, handY, LEASH_ARM_HAND_RADIUS_PX, 0, Math.PI * 2);
      ctx.fill();

      // Short thumb stroke across the grip
      ctx.strokeStyle = getShadedColor(owner.skinTone, -0.15);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(handX - 1.5, handY - 1.5);
      ctx.lineTo(handX + 1.5, handY + 1.5);
      ctx.stroke();

      ctx.restore();
      return;
    }

    if (isKneeling && !isFar) {
      // Kneeling / bending gesture: arm reaches down toward pet or waste
      ctx.beginPath();
      ctx.moveTo(ax - 2.5, ay);
      ctx.lineTo(ax + 2.5, ay);
      ctx.lineTo(ax + cosA * 6 + 2, ay + 13);
      ctx.lineTo(ax + cosA * 6 - 2, ay + 13);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = owner.skinTone;
      ctx.beginPath();
      ctx.arc(ax + cosA * 6, ay + 14.5, 2.6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const reachX = cosA * swing * 0.4;
      const reachY = swing * 0.8;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(ax - 2.3 + reachX, ay - reachY, 4.6, 12, 2.3);
      } else {
        ctx.rect(ax - 2.3 + reachX, ay - reachY, 4.6, 12);
      }
      ctx.fill();

      ctx.fillStyle = owner.skinTone;
      ctx.beginPath();
      ctx.arc(ax + reachX, ay + 12 - reachY, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  // Determine which shoulder is the leash-holding side.
  const leashSideSign = owner.leashHandSide === 'left' ? -1 : 1;
  const leftIsLeashArm = owner.isLeashed && leashSideSign === -1;
  const rightIsLeashArm = owner.isLeashed && leashSideSign === 1;

  // --- DEPTH LAYER 1: Far Arm & Far Leg (behind torso) ---
  // The leash arm must never be shaded dark blue when facing South/East/West
  // (sinA >= -0.2); it is promoted to the near layer instead.
  const promoteLeashArm = sinA >= -0.2;
  if (leftIsFar) {
    drawLeg(-perpX * hipSpan, -perpY * hipSpan, legSwing, true);
    if (!(leftIsLeashArm && promoteLeashArm)) {
      drawArm(leftShoulderX, leftShoulderY, -armSwing, true, leftIsLeashArm);
    }
  } else {
    drawLeg(perpX * hipSpan, perpY * hipSpan, -legSwing, true);
    if (!(rightIsLeashArm && promoteLeashArm)) {
      drawArm(rightShoulderX, rightShoulderY, armSwing, true, rightIsLeashArm);
    }
  }

  // --- DEPTH LAYER 2: Accessory (Backpack when facing South / from front) ---
  if (owner.accessory === 'BACKPACK' && sinA > 0.25) {
    drawBackpack(ctx, torsoX, torsoY, angle, true);
  }

  // --- DEPTH LAYER 3: 3D Directional Torso / Jacket ---
  ctx.save();
  ctx.translate(torsoX, torsoY);
  ctx.rotate(angle - Math.PI / 2); // Orient so angle = Math.PI / 2 (South) has zero rotation

  ctx.fillStyle = owner.jacketColor;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(-10.5, -9, 21, 18, 5);
  } else {
    ctx.rect(-10.5, -9, 21, 18);
  }
  ctx.fill();

  // 3D elliptical thickness shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
  ctx.beginPath();
  ctx.ellipse(0, 7, 10.5, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore(); // Restore torso local transform

  // Torso Front Details if facing South / towards camera
  if (sinA > -0.2) {
    ctx.save();
    ctx.translate(torsoX, torsoY);

    // White inner shirt neckline
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-4, -9);
    ctx.lineTo(4, -9);
    ctx.lineTo(0, -3);
    ctx.closePath();
    ctx.fill();

    // Lapels
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.moveTo(-7, -9);
    ctx.lineTo(-3, -9);
    ctx.lineTo(0, -2);
    ctx.lineTo(-5, -2);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(7, -9);
    ctx.lineTo(3, -9);
    ctx.lineTo(0, -2);
    ctx.lineTo(5, -2);
    ctx.closePath();
    ctx.fill();

    // Jacket zipper / seam line
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -2);
    ctx.lineTo(0, 8);
    ctx.stroke();

    ctx.restore();
  } else {
    // Facing North / away from camera: Back jacket seams
    ctx.save();
    ctx.translate(torsoX, torsoY);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(0, 8);
    ctx.stroke();
    ctx.restore();
  }

  // --- DEPTH LAYER 4: Accessory (Backpack when facing North/Side, Scarf, or Hoodie) ---
  if (owner.accessory === 'BACKPACK') {
    if (sinA <= 0.25) {
      drawBackpack(ctx, torsoX, torsoY, angle, false);
    } else {
      drawBackpackStraps(ctx, torsoX, torsoY);
    }
  } else if (owner.accessory === 'SCARF') {
    drawScarf(owner, ctx, torsoX, torsoY, angle);
  } else if (owner.accessory === 'HOODIE') {
    drawHoodie(owner, ctx, torsoX, torsoY, angle);
  }

  // --- DEPTH LAYER 5: Near Leg & Near Arm (in front of torso) ---
  // Every arm is drawn exactly once: the near arm always renders in front.
  // A leash arm promoted from the far layer is drawn here with isFar = false
  // so it uses the normal bright jacket color.
  if (leftIsFar) {
    drawLeg(perpX * hipSpan, perpY * hipSpan, -legSwing, false);
    drawArm(rightShoulderX, rightShoulderY, armSwing, false, rightIsLeashArm);
    if (leftIsLeashArm && promoteLeashArm) {
      drawArm(leftShoulderX, leftShoulderY, -armSwing, false, leftIsLeashArm);
    }
  } else {
    drawLeg(-perpX * hipSpan, -perpY * hipSpan, legSwing, false);
    drawArm(leftShoulderX, leftShoulderY, -armSwing, false, leftIsLeashArm);
    if (rightIsLeashArm && promoteLeashArm) {
      drawArm(rightShoulderX, rightShoulderY, armSwing, false, rightIsLeashArm);
    }
  }

  // --- DEPTH LAYER 6: Head, Face, Ears & Hairstyle ---
  drawHeadAndFace(owner, ctx, torsoX, torsoY, angle, cosA, sinA, kneelDrop);

  // --- DEPTH LAYER 7: Nametag Badge (skipped in preview mode) ---
  if (!owner.isPreview) {
    ctx.font = '600 11px Outfit, sans-serif';
    ctx.textAlign = 'center';
    const displayNametag = owner.isLocal ? `${owner.name} (You)` : owner.name;
    const textWidth = ctx.measureText(displayNametag).width;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(owner.x - textWidth / 2 - 6, owner.y - 42 + kneelDrop, textWidth + 12, 16, 8);
    } else {
      ctx.rect(owner.x - textWidth / 2 - 6, owner.y - 42 + kneelDrop, textWidth + 12, 16);
    }
    ctx.fill();

    ctx.fillStyle = owner.isLocal ? '#fde047' : '#f8fafc';
    ctx.fillText(displayNametag, owner.x, owner.y - 30 + kneelDrop);
  }

  // --- DEPTH LAYER 8: Speech Bubble or Emote ---
  if (owner.chatText) {
    drawSpeechBubble(owner, ctx, owner.chatText, 200);
  } else if (owner.emote) {
    drawEmoteBubble(owner, ctx, owner.emote);
  }

  ctx.restore();
}

/**
 * Render an ambient park NPC (walker or jogger).
 * @param {any} npc
 * @param {any} ctx
 */
export function renderParkNpc(npc, ctx) {
  if (npc.done || npc.opacity <= 0) {
    return;
  }

  ctx.save();
  ctx.globalAlpha = npc.opacity;

  const angle = npc.angle !== undefined ? npc.angle : Math.PI / 2;
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);

  // 1. Soft ground drop shadow
  ctx.fillStyle = 'rgba(20, 35, 15, 0.32)';
  ctx.beginPath();
  ctx.ellipse(npc.x, npc.y + 11, 14, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. Directional Shoulder/Hip Axes:
  // Transverse axis perpendicular to facing angle with 2.5D vertical foreshortening
  const perpX = -sinA;
  const perpY = cosA * 0.36;

  const shoulderSpan = 10.5;
  const hipSpan = 6.2;

  const leftShoulderX = -perpX * shoulderSpan;
  const leftShoulderY = -perpY * shoulderSpan;
  const rightShoulderX = perpX * shoulderSpan;
  const rightShoulderY = perpY * shoulderSpan;

  // Depth metric for arm & leg layering: higher screen Y means closer to camera (foreground)
  const leftDepthY = leftShoulderY - sinA * 2.5;
  const rightDepthY = rightShoulderY - sinA * 2.5;
  const leftIsFar = leftDepthY < rightDepthY;

  // Walking / running strides
  const isMoving = Math.hypot(npc.vx, npc.vy) > 0.1;
  const legSwing = isMoving ? Math.sin(npc.walkPhase) * (npc.isJogger ? 7.5 : 5.5) : 0;
  const armSwing = isMoving ? Math.cos(npc.walkPhase) * (npc.isJogger ? 6.5 : 5.0) : 0;

  const torsoX = npc.x;
  const torsoY = npc.y - 3;

  // Helper for legs
  /**
   * @param {any} hipX
   * @param {any} hipY
   * @param {any} swing
   * @param {any} isFar
   */
  const drawLeg = (hipX, hipY, swing, isFar) => {
    ctx.save();
    const strideX = cosA * swing * 0.45;
    const strideY = sinA * swing * 0.45 + (Math.abs(swing) * 0.4);
    const lx = npc.x + hipX + strideX;
    const ly = npc.y + 1 + hipY + strideY;

    ctx.fillStyle = isFar ? getShadedColor(npc.pantsColor, -0.15) : npc.pantsColor;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(lx - 2.8, ly, 5.5, 9, 2);
    } else {
      ctx.rect(lx - 2.8, ly, 5.5, 9);
    }
    ctx.fill();

    ctx.fillStyle = isFar ? getShadedColor(npc.shoeColor, -0.15) : npc.shoeColor;
    ctx.beginPath();
    const shoeW = Math.abs(cosA) > 0.4 ? 7.8 : 6.8;
    const shoeH = 5.0;
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(lx - 3.2 + cosA * 1.5, ly + 8, shoeW, shoeH, 2.5);
    } else {
      ctx.rect(lx - 3.2, ly + 8, shoeW, shoeH);
    }
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(lx - 3.2 + cosA * 1.5, ly + 12, shoeW, 1.2);
    ctx.restore();
  };

  // Helper for arms
  /**
   * @param {any} shX
   * @param {any} shY
   * @param {any} swing
   * @param {any} isFar
   */
  const drawArm = (shX, shY, swing, isFar) => {
    ctx.save();
    const ax = torsoX + shX;
    const ay = torsoY - 7 + shY;

    ctx.fillStyle = isFar ? getShadedColor(npc.jacketColor, -0.18) : npc.jacketColor;
    const reachX = cosA * swing * 0.45;
    const reachY = swing * 0.8;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(ax - 2.3 + reachX, ay - reachY, 4.6, 12, 2.3);
    } else {
      ctx.rect(ax - 2.3 + reachX, ay - reachY, 4.6, 12);
    }
    ctx.fill();

    ctx.fillStyle = npc.skinTone;
    ctx.beginPath();
    ctx.arc(ax + reachX, ay + 12 - reachY, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // --- DEPTH LAYER 1: Far Arm & Far Leg (behind torso) ---
  if (leftIsFar) {
    drawLeg(-perpX * hipSpan, -perpY * hipSpan, legSwing, true);
    drawArm(leftShoulderX, leftShoulderY, -armSwing, true);
  } else {
    drawLeg(perpX * hipSpan, perpY * hipSpan, -legSwing, true);
    drawArm(rightShoulderX, rightShoulderY, armSwing, true);
  }

  // --- DEPTH LAYER 2: Accessory (Backpack when facing South / from front) ---
  if (npc.accessory === 'BACKPACK' && sinA > 0.25) {
    drawBackpack(ctx, torsoX, torsoY, angle, true);
  }

  // --- DEPTH LAYER 3: 3D Directional Torso / Top ---
  ctx.save();
  ctx.translate(torsoX, torsoY);
  ctx.rotate(angle - Math.PI / 2);

  ctx.fillStyle = npc.jacketColor;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(-10.5, -9, 21, 18, 5);
  } else {
    ctx.rect(-10.5, -9, 21, 18);
  }
  ctx.fill();

  // 3D elliptical depth shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
  ctx.beginPath();
  ctx.ellipse(0, 7, 10.5, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Torso Front Details if facing South / towards camera
  if (sinA > -0.2) {
    ctx.save();
    ctx.translate(torsoX, torsoY);

    if (npc.isJogger) {
      // Reflective chest stripe
      ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.fillRect(-9, -2, 18, 2.5);

      // Sport bib / accent
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(-4, 1, 8, 6.0, 1.5);
      } else {
        ctx.rect(-4, 1, 8, 6.0);
      }
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-2.5, 3, 5, 1.2);
    } else {
      // Lapels & collar
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-4, -9);
      ctx.lineTo(4, -9);
      ctx.lineTo(0, -3);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.beginPath();
      ctx.moveTo(-7, -9);
      ctx.lineTo(-3, -9);
      ctx.lineTo(0, -2);
      ctx.lineTo(-5, -2);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(7, -9);
      ctx.lineTo(3, -9);
      ctx.lineTo(0, -2);
      ctx.lineTo(5, -2);
      ctx.closePath();
      ctx.fill();

      // Jacket zipper line
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -2);
      ctx.lineTo(0, 8);
      ctx.stroke();
    }
    ctx.restore();
  } else {
    // Facing North / away from camera
    ctx.save();
    ctx.translate(torsoX, torsoY);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(0, 8);
    ctx.stroke();
    ctx.restore();
  }

  // --- DEPTH LAYER 4: Accessory (Backpack, Scarf, or Hoodie) ---
  if (npc.accessory === 'BACKPACK') {
    if (sinA <= 0.25) {
      drawBackpack(ctx, torsoX, torsoY, angle, false);
    } else {
      drawBackpackStraps(ctx, torsoX, torsoY);
    }
  } else if (npc.accessory === 'SCARF') {
    drawScarf(npc, ctx, torsoX, torsoY, angle);
  } else if (npc.accessory === 'HOODIE') {
    drawHoodie(npc, ctx, torsoX, torsoY, angle);
  }

  // --- DEPTH LAYER 5: Near Leg & Near Arm (in front of torso) ---
  if (leftIsFar) {
    drawLeg(perpX * hipSpan, perpY * hipSpan, -legSwing, false);
    drawArm(rightShoulderX, rightShoulderY, armSwing, false);
  } else {
    drawLeg(-perpX * hipSpan, -perpY * hipSpan, legSwing, false);
    drawArm(leftShoulderX, leftShoulderY, -armSwing, false);
  }

  // --- DEPTH LAYER 6: Head, Face, Ears & Hairstyle ---
  drawHeadAndFace(npc, ctx, torsoX, torsoY, angle, cosA, sinA);

  // Jogger athletic headband
  if (npc.isJogger) {
    ctx.fillStyle = npc.hatColor;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(npc.x - 8.5, npc.y - 24, 17, 3.8, 1.9);
    } else {
      ctx.rect(npc.x - 8.5, npc.y - 24, 17, 3.8);
    }
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  // --- DEPTH LAYER 7: Overhead Nametag Badge ---
  ctx.font = NPC_TAG_STYLE.font;
  ctx.textAlign = 'center';
  const displayNametag = npc.name || (npc.isJogger ? 'Jogger' : 'Walker');
  const textWidth = ctx.measureText(displayNametag).width;
  const pillW = textWidth + 14;
  const pillH = 16;
  const pillX = npc.x - pillW / 2;
  const pillY = npc.y - 42;

  ctx.fillStyle = NPC_TAG_STYLE.background;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(pillX, pillY, pillW, pillH, 8);
  } else {
    ctx.rect(pillX, pillY, pillW, pillH);
  }
  ctx.fill();

  ctx.strokeStyle = NPC_TAG_STYLE.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = NPC_TAG_STYLE.text;
  ctx.fillText(displayNametag, npc.x, npc.y - 30);

  // 8. Speech Bubble
  if (npc.speechBubble) {
    drawSpeechBubble(npc, ctx, npc.speechBubble, 260);
  }

  ctx.restore();
}
