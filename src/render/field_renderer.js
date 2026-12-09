// @ts-check
// Field Renderer - Item renderers and overlay passes for the Field world.

/**
 * @typedef {import('../world/field.js').Field} Field
 * @typedef {import('../world/field.js').Tree} Tree
 * @typedef {import('../world/field.js').Bench} Bench
 * @typedef {import('../world/field.js').Bin} Bin
 * @typedef {import('../world/field.js').WaterTower} WaterTower
 * @typedef {import('../world/field.js').RockOutcrop} RockOutcrop
 * @typedef {import('../world/field.js').Streetlamp} Streetlamp
 * @typedef {import('../world/field.js').LeafCluster} LeafCluster
 * @typedef {import('../world/field.js').Stick} Stick
 * @typedef {import('../world/field.js').ScentTrail} ScentTrail
 * @typedef {import('../world/field.js').AmbientParticle} AmbientParticle
 * @typedef {import('../world/field.js').Boundary} Boundary
 */

/**
 * Render a mature tree with layered leafy canopies, distinct species hues,
 * wind-rippled sway, and soft directional ground shadows.
 *
 * @param {Field} field
 * @param {CanvasRenderingContext2D} ctx
 * @param {Tree} tree
 * @returns {void}
 */
export function renderTree(field, ctx, tree) {
  ctx.save();

  // 1. Soft Directional Ground Shadow (lengthens during GOLDEN_HOUR and adjusts by time of day)
  const shadow = (field.environment && typeof field.environment.getShadowParameters === 'function')
    ? field.environment.getShadowParameters()
    : { offsetX: 8, offsetY: 6, lengthFactor: 1.0, color: 'rgba(22, 42, 16, 0.35)', skewX: 0.15 };

  ctx.fillStyle = shadow.color;
  ctx.beginPath();
  ctx.ellipse(
    tree.x + shadow.offsetX,
    tree.depthY + shadow.offsetY,
    tree.radius * 0.92 * shadow.lengthFactor,
    tree.radius * 0.44,
    shadow.skewX || 0.15,
    0,
    Math.PI * 2
  );
  ctx.fill();

  // 2. Trunk with textured bark details
  ctx.fillStyle = '#3a2114';
  ctx.beginPath();
  ctx.ellipse(tree.x, tree.depthY, tree.trunkRadius, tree.trunkRadius * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#4e2d1c';
  ctx.fillRect(tree.x - tree.trunkRadius * 0.75, tree.y - 12, tree.trunkRadius * 1.5, tree.depthY - (tree.y - 12));

  // Vertical bark ridges
  ctx.fillStyle = '#2d180c';
  ctx.fillRect(tree.x - 2, tree.y, 4, tree.depthY - tree.y);

  // 3. Species-Specific Canopy Hues
  let baseColor = '#25481d';
  let midColor = '#34652a';
  let lightColor = '#478239';

  if (tree.type === 'chestnut') {
    baseColor = '#2e4a1a';
    midColor = '#426b26';
    lightColor = '#598c36';
  } else if (tree.type === 'lime') {
    baseColor = '#2f581e';
    midColor = '#467b2d';
    lightColor = '#63a03f';
  } else if (tree.type === 'oak') {
    baseColor = '#1f3c18';
    midColor = '#2f5724';
    lightColor = '#487c37';
  }

  // Wind-rippled canopy sway: offsetting tree foliage puffs by Math.sin(field.windTime + tree.x)
  const windOffset = Math.sin(field.windTime + tree.x);
  const windSwayX = windOffset * (tree.radius * 0.08);
  const windSwayY = Math.cos(field.windTime * 0.8 + tree.y * 0.02) * (tree.radius * 0.03);

  // Base dark canopy
  ctx.fillStyle = baseColor;
  ctx.beginPath();
  ctx.arc(tree.x + windSwayX * 0.5, tree.y + windSwayY * 0.5, tree.radius, 0, Math.PI * 2);
  ctx.fill();

  // Mid puff foliage clusters with individualized wind-rippled sway
  ctx.fillStyle = midColor;
  const puffs = [
    { dx: -tree.radius * 0.45, dy: -tree.radius * 0.22, r: tree.radius * 0.55 },
    { dx: tree.radius * 0.42, dy: -tree.radius * 0.26, r: tree.radius * 0.52 },
    { dx: 0, dy: -tree.radius * 0.42, r: tree.radius * 0.5 },
    { dx: -tree.radius * 0.28, dy: tree.radius * 0.24, r: tree.radius * 0.46 },
    { dx: tree.radius * 0.32, dy: tree.radius * 0.22, r: tree.radius * 0.48 }
  ];
  for (let idx = 0; idx < puffs.length; idx++) {
    const p = puffs[idx];
    const puffWindX = Math.sin(field.windTime + tree.x + idx * 1.3) * (tree.radius * 0.08);
    const puffWindY = Math.cos(field.windTime * 0.9 + tree.y + idx * 1.1) * (tree.radius * 0.035);
    ctx.beginPath();
    ctx.arc(tree.x + p.dx + puffWindX, tree.y + p.dy + puffWindY, p.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Top sunlight highlights
  ctx.fillStyle = lightColor;
  ctx.beginPath();
  ctx.arc(tree.x - tree.radius * 0.18 + windSwayX * 0.7, tree.y - tree.radius * 0.28 + windSwayY * 0.7, tree.radius * 0.44, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Render a wooden park bench with orientation support.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Bench} bench
 * @returns {void}
 */
export function renderBench(ctx, bench) {
  ctx.save();
  ctx.translate(bench.x, bench.y);
  if (bench.angle) {
    ctx.rotate(bench.angle);
  }

  // Drop shadow
  ctx.fillStyle = 'rgba(22, 42, 16, 0.3)';
  ctx.beginPath();
  ctx.ellipse(0, 12, bench.w / 2 + 4, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  const halfW = bench.w / 2;
  const halfH = bench.h / 2;

  // Cast iron frame legs
  ctx.fillStyle = '#2d3748';
  ctx.fillRect(-halfW + 6, -halfH + 4, 6, bench.h);
  ctx.fillRect(halfW - 12, -halfH + 4, 6, bench.h);

  // Warm teak wood slats
  ctx.fillStyle = '#8f562b';
  ctx.fillRect(-halfW, -halfH + 4, bench.w, 7);
  ctx.fillStyle = '#a66735';
  ctx.fillRect(-halfW, -halfH + 13, bench.w, 8);

  // Subtle slat divider lines
  ctx.strokeStyle = '#5a3418';
  ctx.lineWidth = 1;
  ctx.strokeRect(-halfW, -halfH + 4, bench.w, 7);
  ctx.strokeRect(-halfW, -halfH + 13, bench.w, 8);

  ctx.restore();
}

/**
 * Render an authentic public dog-waste bin (dark green cylinder, red canister
 * band, white paw decal).
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Bin} bin
 * @returns {void}
 */
export function renderBin(ctx, bin) {
  ctx.save();

  // 1. Soft Drop Shadow
  ctx.fillStyle = 'rgba(20, 35, 15, 0.38)';
  ctx.beginPath();
  ctx.ellipse(bin.x, bin.depthY, bin.radius * 1.15, bin.radius * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. Mounting bracket post
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(bin.x - 2, bin.depthY - 26, 4, 26);

  // 3. Dark Green Cylinder Body (#1b4332)
  const bodyW = bin.radius * 2;
  const bodyTop = bin.depthY - 24;

  ctx.fillStyle = '#1b4332';
  // Rounded bottom curve of cylinder
  ctx.beginPath();
  ctx.ellipse(bin.x, bin.depthY - 4, bin.radius, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Main cylinder body
  ctx.fillRect(bin.x - bin.radius, bodyTop, bodyW, 20);

  // Cylindrical subtle highlight / shade
  const grad = ctx.createLinearGradient(bin.x - bin.radius, bodyTop, bin.x + bin.radius, bodyTop);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.25)');
  grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.16)');
  grad.addColorStop(0.7, 'rgba(0, 0, 0, 0.08)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.35)');
  ctx.fillStyle = grad;
  ctx.fillRect(bin.x - bin.radius, bodyTop, bodyW, 20);

  // 4. Red Canister Band (#b91c1c)
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(bin.x - bin.radius, bin.depthY - 17, bodyW, 7);

  // 5. White Paw / Dog Decal on red band
  ctx.fillStyle = '#ffffff';
  // Main paw pad
  ctx.beginPath();
  ctx.ellipse(bin.x, bin.depthY - 13.5, 2.4, 1.8, 0, 0, Math.PI * 2);
  ctx.fill();
  // 3 small toe pads
  ctx.beginPath();
  ctx.arc(bin.x - 2.5, bin.depthY - 16, 0.9, 0, Math.PI * 2);
  ctx.arc(bin.x, bin.depthY - 16.5, 0.9, 0, Math.PI * 2);
  ctx.arc(bin.x + 2.5, bin.depthY - 16, 0.9, 0, Math.PI * 2);
  ctx.fill();

  // 6. Top Hood / Lid
  ctx.fillStyle = '#143124';
  ctx.beginPath();
  ctx.ellipse(bin.x, bodyTop, bin.radius, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // 7. Dark Top Slot
  ctx.fillStyle = '#09130e';
  ctx.beginPath();
  ctx.ellipse(bin.x, bodyTop - 1, bin.radius * 0.65, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Render a Victorian Stone Water Tower landmark pavilion.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {WaterTower} wt
 * @returns {void}
 */
export function renderWaterTower(ctx, wt) {
  ctx.save();

  // 1. Soft Ground Shadow
  ctx.fillStyle = 'rgba(20, 35, 15, 0.35)';
  ctx.beginPath();
  ctx.ellipse(wt.x + 12, wt.depthY + 6, wt.radius * 1.3, wt.radius * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. Base Stone Plinth & Flagstone Terrace
  ctx.fillStyle = '#64748b';
  ctx.beginPath();
  ctx.ellipse(wt.x, wt.depthY, wt.radius * 1.15, wt.radius * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();

  // 3. Victorian Masonry Stone Cylinder Tower
  const towerH = 58;
  const towerTop = wt.depthY - towerH;

  const stoneGrad = ctx.createLinearGradient(wt.x - wt.radius, towerTop, wt.x + wt.radius, towerTop);
  stoneGrad.addColorStop(0, '#475569');
  stoneGrad.addColorStop(0.35, '#94a3b8');
  stoneGrad.addColorStop(0.7, '#64748b');
  stoneGrad.addColorStop(1, '#334155');

  ctx.fillStyle = stoneGrad;
  ctx.fillRect(wt.x - wt.radius, towerTop, wt.radius * 2, towerH);

  // Stone base curve
  ctx.beginPath();
  ctx.ellipse(wt.x, wt.depthY, wt.radius, wt.radius * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();

  // 4. Arched Victorian Windows
  const windowY = wt.depthY - 32;
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.ellipse(wt.x - 18, windowY, 5, 9, 0, 0, Math.PI * 2);
  ctx.ellipse(wt.x + 18, windowY, 5, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Window lintels
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(wt.x - 18, windowY - 4, 6, Math.PI, 0);
  ctx.arc(wt.x + 18, windowY - 4, 6, Math.PI, 0);
  ctx.stroke();

  // 5. Decorative Stone Corbel Ring & Cornice
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(wt.x - wt.radius - 4, towerTop - 4, (wt.radius + 4) * 2, 6);

  ctx.fillStyle = '#334155';
  // Corbel brackets
  for (let bx = wt.x - wt.radius; bx <= wt.x + wt.radius; bx += 10) {
    ctx.fillRect(bx, towerTop + 2, 4, 5);
  }

  // 6. Conical Slate / Patina Roof Ring with Decorative Finial
  const roofH = 34;
  const roofTop = towerTop - roofH;

  const roofGrad = ctx.createLinearGradient(wt.x - wt.radius, roofTop, wt.x + wt.radius, towerTop);
  roofGrad.addColorStop(0, '#2e4a42');
  roofGrad.addColorStop(0.4, '#477a6e');
  roofGrad.addColorStop(1, '#1b302a');

  ctx.fillStyle = roofGrad;
  ctx.beginPath();
  ctx.moveTo(wt.x, roofTop);
  ctx.lineTo(wt.x - wt.radius - 6, towerTop);
  ctx.lineTo(wt.x + wt.radius + 6, towerTop);
  ctx.closePath();
  ctx.fill();

  // Decorative roof ring
  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(wt.x, towerTop - 12, wt.radius * 0.6, 5, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Decorative brass finial sphere
  ctx.fillStyle = '#d4af37';
  ctx.beginPath();
  ctx.arc(wt.x, roofTop - 3, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Render a rocky limestone outcrop along the Cliffside overlook.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {RockOutcrop} rock
 * @returns {void}
 */
export function renderRock(ctx, rock) {
  ctx.save();

  // Ground shadow
  ctx.fillStyle = 'rgba(20, 35, 15, 0.35)';
  ctx.beginPath();
  ctx.ellipse(rock.x, rock.depthY, rock.w / 2 + 4, rock.h / 2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Weathered The Downs limestone crag
  ctx.fillStyle = '#64748b';
  ctx.beginPath();
  ctx.moveTo(rock.x - rock.w / 2, rock.depthY - 4);
  ctx.lineTo(rock.x - rock.w * 0.3, rock.depthY - rock.h);
  ctx.lineTo(rock.x + rock.w * 0.2, rock.depthY - rock.h + 2);
  ctx.lineTo(rock.x + rock.w / 2, rock.depthY - 6);
  ctx.lineTo(rock.x + rock.w * 0.3, rock.depthY + 4);
  ctx.closePath();
  ctx.fill();

  // Sunlight facet
  ctx.fillStyle = '#94a3b8';
  ctx.beginPath();
  ctx.moveTo(rock.x - rock.w * 0.3, rock.depthY - rock.h);
  ctx.lineTo(rock.x + rock.w * 0.1, rock.depthY - rock.h + 2);
  ctx.lineTo(rock.x, rock.depthY - rock.h * 0.4);
  ctx.lineTo(rock.x - rock.w * 0.35, rock.depthY - rock.h * 0.3);
  ctx.closePath();
  ctx.fill();

  // Moss / Lichen spots
  ctx.fillStyle = '#556b3e';
  ctx.beginPath();
  ctx.arc(rock.x - 8, rock.depthY - 12, 3.5, 0, Math.PI * 2);
  ctx.arc(rock.x + 10, rock.depthY - 10, 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Render an authentic Victorian cast-iron park streetlamp.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Streetlamp} lamp
 * @returns {void}
 */
export function renderStreetlamp(ctx, lamp) {
  ctx.save();

  // 1. Elliptical base ground shadow (rgba(0, 0, 0, 0.25))
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.beginPath();
  ctx.ellipse(lamp.x + 3, lamp.depthY, 12, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. Cast-iron post: flared base and decorative plinth (#1e293b / #262626)
  ctx.fillStyle = '#1e293b';
  // Flared tiered base
  ctx.beginPath();
  ctx.moveTo(lamp.x - 7, lamp.depthY);
  ctx.lineTo(lamp.x - 5, lamp.depthY - 5);
  ctx.lineTo(lamp.x - 3, lamp.depthY - 10);
  ctx.lineTo(lamp.x + 3, lamp.depthY - 10);
  ctx.lineTo(lamp.x + 5, lamp.depthY - 5);
  ctx.lineTo(lamp.x + 7, lamp.depthY);
  ctx.closePath();
  ctx.fill();

  // Base collar ring
  ctx.fillStyle = '#262626';
  ctx.fillRect(lamp.x - 4, lamp.depthY - 12, 8, 2.5);

  // Tapered vertical shaft (from y - 12 up to lantern base y - 44)
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.moveTo(lamp.x - 2.5, lamp.depthY - 12);
  ctx.lineTo(lamp.x - 2, lamp.depthY - 44);
  ctx.lineTo(lamp.x + 2, lamp.depthY - 44);
  ctx.lineTo(lamp.x + 2.5, lamp.depthY - 12);
  ctx.closePath();
  ctx.fill();

  // Shaft middle decorative ring
  ctx.fillStyle = '#262626';
  ctx.fillRect(lamp.x - 3.5, lamp.depthY - 28, 7, 2);

  // 3. Decorative ladder bar crossarm (Victorian lamplighter ladder rest)
  ctx.fillStyle = '#262626';
  ctx.fillRect(lamp.x - 9, lamp.depthY - 40, 18, 2);
  // Ladder bar end finial knobs
  ctx.beginPath();
  ctx.arc(lamp.x - 9, lamp.depthY - 39, 1.5, 0, Math.PI * 2);
  ctx.arc(lamp.x + 9, lamp.depthY - 39, 1.5, 0, Math.PI * 2);
  ctx.fill();

  // 4. Lantern cradle / base bracket
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.moveTo(lamp.x - 4, lamp.depthY - 44);
  ctx.lineTo(lamp.x - 6.5, lamp.depthY - 47);
  ctx.lineTo(lamp.x + 6.5, lamp.depthY - 47);
  ctx.lineTo(lamp.x + 4, lamp.depthY - 44);
  ctx.closePath();
  ctx.fill();

  // 5. Four-pane glass lantern casing with black iron framing
  const lanternBottomY = lamp.depthY - 47;
  const lanternTopY = lamp.depthY - 58;
  const lanternHalfWBottom = 6;
  const lanternHalfWTop = 7.5;

  // Glass chamber fill (subtle warm glow background)
  ctx.fillStyle = 'rgba(254, 240, 138, 0.45)';
  ctx.beginPath();
  ctx.moveTo(lamp.x - lanternHalfWBottom, lanternBottomY);
  ctx.lineTo(lamp.x - lanternHalfWTop, lanternTopY);
  ctx.lineTo(lamp.x + lanternHalfWTop, lanternTopY);
  ctx.lineTo(lamp.x + lanternHalfWBottom, lanternBottomY);
  ctx.closePath();
  ctx.fill();

  // 6. Warm luminous lantern glow core inside glass chamber
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.arc(lamp.x, (lanternBottomY + lanternTopY) / 2, 3, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(lamp.x, (lanternBottomY + lanternTopY) / 2, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Lantern glass panes black iron frame & vertical divider
  ctx.strokeStyle = '#262626';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(lamp.x - lanternHalfWBottom, lanternBottomY);
  ctx.lineTo(lamp.x - lanternHalfWTop, lanternTopY);
  ctx.lineTo(lamp.x + lanternHalfWTop, lanternTopY);
  ctx.lineTo(lamp.x + lanternHalfWBottom, lanternBottomY);
  ctx.closePath();
  ctx.stroke();

  // Center vertical pane strut
  ctx.beginPath();
  ctx.moveTo(lamp.x, lanternBottomY);
  ctx.lineTo(lamp.x, lanternTopY);
  ctx.stroke();

  // 7. Victorian Lantern Cap / Hood and pointed top finial
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.moveTo(lamp.x - lanternHalfWTop - 1.5, lanternTopY);
  ctx.lineTo(lamp.x, lanternTopY - 5);
  ctx.lineTo(lamp.x + lanternHalfWTop + 1.5, lanternTopY);
  ctx.closePath();
  ctx.fill();

  // Pointed top finial spire
  ctx.strokeStyle = '#262626';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(lamp.x, lanternTopY - 5);
  ctx.lineTo(lamp.x, lanternTopY - 9);
  ctx.stroke();

  ctx.fillStyle = '#d4af37';
  ctx.beginPath();
  ctx.arc(lamp.x, lanternTopY - 7, 1.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Render subtle golden-hour sun-glint highlights across tree canopies.
 *
 * @param {Field} field
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} left
 * @param {number} top
 * @param {number} right
 * @param {number} bottom
 * @returns {void}
 */
export function renderCanopyHighlights(field, ctx, left, top, right, bottom) {
  // Subtle golden hour sun-glint across the top leaves
  ctx.save();
  ctx.fillStyle = 'rgba(243, 201, 72, 0.09)';
  for (const tree of field.trees) {
    if (tree.x > left - 100 && tree.x < right + 100 && tree.y > top - 100 && tree.y < bottom + 100) {
      ctx.beginPath();
      ctx.arc(tree.x - tree.radius * 0.3, tree.y - tree.radius * 0.3, tree.radius * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Render autumn fallen-leaf clusters on the ground.
 *
 * @param {Field} field
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} left
 * @param {number} top
 * @param {number} right
 * @param {number} bottom
 * @returns {void}
 */
export function renderLeafClusters(field, ctx, left, top, right, bottom) {
  if (!Array.isArray(field.leafClusters)) return;
  ctx.save();
  for (const cluster of field.leafClusters) {
    if (cluster.isScattered) continue;
    if (
      cluster.x + cluster.radius < left ||
      cluster.x - cluster.radius > right ||
      cluster.y + cluster.radius < top ||
      cluster.y - cluster.radius > bottom
    ) {
      continue;
    }
    for (const leaf of cluster.leaves) {
      ctx.save();
      ctx.translate(cluster.x + leaf.dx, cluster.y + leaf.dy);
      ctx.rotate(leaf.angle);
      ctx.fillStyle = leaf.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, leaf.w, leaf.h, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();
}

/**
 * Render fallen woodland sticks on the ground.
 *
 * @param {Field} field
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} left
 * @param {number} top
 * @param {number} right
 * @param {number} bottom
 * @returns {void}
 */
export function renderWoodlandSticks(field, ctx, left, top, right, bottom) {
  if (!Array.isArray(field.sticks)) return;
  ctx.save();
  for (const stick of field.sticks) {
    if (stick.isCarried) continue;
    if (stick.x < left - 30 || stick.x > right + 30 || stick.y < top - 30 || stick.y > bottom + 30) continue;

    ctx.save();
    ctx.translate(stick.x, stick.y);
    ctx.rotate(stick.angle);

    // Soft ground stick shadow
    ctx.fillStyle = 'rgba(20, 35, 15, 0.28)';
    ctx.fillRect(-stick.length / 2, 2, stick.length, 2);

    // Fallen woodland stick twig body
    ctx.strokeStyle = '#54361e';
    ctx.lineWidth = 3.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-stick.length / 2, 0);
    ctx.lineTo(stick.length / 2, 0);
    ctx.stroke();

    // Small secondary twig fork
    ctx.strokeStyle = '#6c4728';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-stick.length * 0.15, 0);
    ctx.lineTo(-stick.length * 0.05, -5.0);
    ctx.stroke();

    // Tiny green bud on fork
    ctx.fillStyle = '#65a30d';
    ctx.beginPath();
    ctx.arc(-stick.length * 0.05, -5.0, 1.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
  ctx.restore();
}

/**
 * Render scent trails on the ground.
 *
 * @param {Field} field
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} left
 * @param {number} top
 * @param {number} right
 * @param {number} bottom
 * @returns {void}
 */
export function renderScentTrails(field, ctx, left, top, right, bottom) {
  if (!Array.isArray(field.scentTrails)) return;
  ctx.save();
  for (const scent of field.scentTrails) {
    if (scent.x < left - 20 || scent.x > right + 20 || scent.y < top - 20 || scent.y > bottom + 20) continue;
    const alpha = Math.max(0, Math.min(0.65, (scent.life / (scent.maxLife || 22)) * 0.65));
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = scent.type === 'squirrel' ? 'rgba(245, 158, 11, 0.7)' : 'rgba(56, 189, 248, 0.7)';
    ctx.fillStyle = scent.type === 'squirrel' ? '#f59e0b' : '#38bdf8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(scent.x, scent.y, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(scent.x, scent.y, 5.0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Render ambient dandelion/pollen particles and the dynamic particle system.
 *
 * @param {Field} field
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} left
 * @param {number} top
 * @param {number} right
 * @param {number} bottom
 * @returns {void}
 */
export function renderParticles(field, ctx, left, top, right, bottom) {
  ctx.save();
  ctx.fillStyle = '#f8fafc';
  for (const p of field.ambientParticles) {
    if (p.x >= left && p.x <= right && p.y >= top && p.y <= bottom) {
      ctx.globalAlpha = p.alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Render active dynamic particle system (autumn leaves, gallop dust, sniffing rings)
  if (field.particleSystem && typeof field.particleSystem.draw === 'function') {
    field.particleSystem.draw(ctx);
  }
}

/**
 * Render the perimeter boundary walls and corner pillars.
 *
 * @param {Field} field
 * @param {CanvasRenderingContext2D} ctx
 * @returns {void}
 */
export function renderPerimeterWalls(field, ctx) {
  ctx.save();

  for (const b of field.boundaries) {
    if (b.type === 'seawall') {
      // West: Dramatic "Cliffside" cliff edge perimeter wall with iron railings overlooking The Gorge
      // 1. Heavy stone parapet base
      ctx.fillStyle = '#475569';
      ctx.fillRect(b.x, b.y, b.w, b.h);

      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.strokeRect(b.x, b.y, b.w, b.h);

      // Stone cap slab
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(b.x + b.w - 6, b.y, 6, b.h);

      // 2. Iron railings overlooking the The Gorge
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2;

      // Horizontal iron top rail
      ctx.beginPath();
      ctx.moveTo(b.x + 8, b.y);
      ctx.lineTo(b.x + 8, b.y + b.h);
      ctx.stroke();

      // Vertical railing pickets every 12px
      for (let ry = b.y + 6; ry < b.y + b.h - 6; ry += 12) {
        ctx.beginPath();
        ctx.moveTo(b.x + 2, ry);
        ctx.lineTo(b.x + 14, ry);
        ctx.stroke();

        // Spearhead finial
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(b.x + 8, ry, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Traditional Pennant stone boundary wall (North, East, South)
      ctx.fillStyle = '#4a5568';
      ctx.fillRect(b.x, b.y, b.w, b.h);

      ctx.strokeStyle = '#2d3748';
      ctx.lineWidth = 3;
      ctx.strokeRect(b.x, b.y, b.w, b.h);

      // Stone cap texture highlights
      ctx.fillStyle = '#718096';
      if (b.w > b.h) {
        ctx.fillRect(b.x + 2, b.y + 2, b.w - 4, 3);
      } else {
        ctx.fillRect(b.x + 2, b.y + 2, 3, b.h - 4);
      }
    }
  }

  // Four corner stone pillars
  const margin = 36;
  const corners = [
    { x: margin - 6, y: margin - 6 },
    { x: field.width - margin - 14, y: margin - 6 },
    { x: margin - 6, y: field.height - margin - 14 },
    { x: field.width - margin - 14, y: field.height - margin - 14 }
  ];

  ctx.fillStyle = '#2d3748';
  for (const c of corners) {
    ctx.fillRect(c.x, c.y, 24, 24);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(c.x + 4, c.y + 4, 16, 16);
    ctx.fillStyle = '#2d3748';
  }

  ctx.restore();
}
