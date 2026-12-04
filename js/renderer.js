import { CHARGE, PALETTE, STAGE_METRICS } from './config.js';

/**
 * Responsive 2D Canvas renderer for the percussion amphitheater and
 * horizontal/vertical commutator rail network.
 */
export class Renderer {
  constructor(canvas, container) {
    this.canvas = canvas;
    this.container = container;
    this.ctx = canvas.getContext('2d');

    this.dpr = 1;
    this.quality = 'high';
    this.viewWidth = 1;
    this.viewHeight = 1;
    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;

    this._onResize = this.resize.bind(this);
    this._resizeObserver = null;
    this._backdropCanvas = this._buildBackdropCache();
    this._initResizeHandling();
    this.resize();
  }

  _initResizeHandling() {
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => this.resize());
      this._resizeObserver.observe(this.container);
    }
    window.addEventListener('resize', this._onResize);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', this._onResize);
    }
  }

  setQuality(quality) {
    const clean = quality === 'low' || quality === 'medium' ? quality : 'high';
    if (this.quality === clean) return;
    this.quality = clean;
    this.resize();
  }

  resize() {
    const rect = this.container.getBoundingClientRect();
    this.viewWidth = Math.max(1, Math.floor(rect.width));
    this.viewHeight = Math.max(1, Math.floor(rect.height));
    const maxDpr = this.quality === 'low' ? 1 : this.quality === 'medium' ? 1.5 : 2;
    this.dpr = Math.min(window.devicePixelRatio || 1, maxDpr);

    this.canvas.width = Math.floor(this.viewWidth * this.dpr);
    this.canvas.height = Math.floor(this.viewHeight * this.dpr);

    const scaleX = this.viewWidth / STAGE_METRICS.WIDTH;
    const scaleY = this.viewHeight / STAGE_METRICS.HEIGHT;
    this.scale = Math.min(scaleX, scaleY);

    this.offsetX = (this.viewWidth - STAGE_METRICS.WIDTH * this.scale) * 0.5;
    this.offsetY = (this.viewHeight - STAGE_METRICS.HEIGHT * this.scale) * 0.5;
  }

  toStageCoords(clientX, clientY, rect = null) {
    const cssWidth = rect && rect.width > 0 ? rect.width : this.viewWidth;
    const cssHeight = rect && rect.height > 0 ? rect.height : this.viewHeight;
    const normX = (clientX / cssWidth) * this.viewWidth;
    const normY = (clientY / cssHeight) * this.viewHeight;
    return {
      x: (normX - this.offsetX) / this.scale,
      y: (normY - this.offsetY) / this.scale,
    };
  }

  render(snapshot) {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    ctx.fillStyle = PALETTE.bgStage;
    ctx.fillRect(0, 0, this.viewWidth, this.viewHeight);

    ctx.translate(this.offsetX, this.offsetY);
    ctx.scale(this.scale, this.scale);

    const simplifyFx = Boolean(snapshot.reducedMotion || this.quality === 'low');
    this._drawAmphitheaterBackdrop(ctx, snapshot.elapsedSeconds, simplifyFx);

    if (snapshot.level) {
      this._drawBaseRails(ctx, snapshot.level);
      this._drawActiveConnections(ctx, snapshot.level, snapshot.elapsedSeconds, snapshot.reducedMotion);
      this._drawJunctionSockets(ctx, snapshot.level);
      this._drawDampeners(ctx, snapshot.level);
      this._drawRotatingObstacles(ctx, snapshot.level, simplifyFx);
      this._drawTargetIndicators(ctx, snapshot.level);
      this._drawChargeNodes(ctx, snapshot.level, snapshot.elapsedSeconds, snapshot.reducedMotion);
      this._drawMalletBars(ctx, snapshot.level);
      this._drawInteractionEffects(ctx, snapshot.level);
      this._drawParticles(ctx, snapshot.level);
      this._drawTutorialCue(
        ctx,
        snapshot.level,
        snapshot.tutorialCue,
        snapshot.elapsedSeconds,
        snapshot.reducedMotion
      );
    }

    ctx.restore();
  }

  /**
   * Pre-render static amphitheater seating tiers, lighting depth, and
   * beveled rosewood marimba resonator bars onto an offscreen canvas.
   */
  _buildBackdropCache() {
    if (typeof document === 'undefined') return null;
    const offscreen = document.createElement('canvas');
    offscreen.width = STAGE_METRICS.WIDTH;
    offscreen.height = STAGE_METRICS.HEIGHT;
    const bctx = offscreen.getContext('2d');
    if (!bctx) return null;

    const cx = STAGE_METRICS.WIDTH * 0.5;
    const cy = STAGE_METRICS.HEIGHT * 0.48;

    // Warm overhead amphitheater stage spotlight & ambient depth gradient
    const spotGrad = bctx.createRadialGradient(cx, 50, 20, cx, cy, 700);
    spotGrad.addColorStop(0, 'rgba(234, 179, 84, 0.11)');
    spotGrad.addColorStop(0.42, 'rgba(42, 54, 78, 0.28)');
    spotGrad.addColorStop(0.85, 'rgba(14, 18, 28, 0.22)');
    spotGrad.addColorStop(1, 'rgba(11, 14, 20, 0)');
    bctx.fillStyle = spotGrad;
    bctx.fillRect(0, 0, STAGE_METRICS.WIDTH, STAGE_METRICS.HEIGHT);

    // Subtle radial acoustic ceiling ribs
    bctx.strokeStyle = PALETTE.amphitheaterRib;
    bctx.lineWidth = 1;
    for (let i = -3; i <= 3; i += 1) {
      const a = Math.PI * 0.5 + i * 0.23;
      bctx.beginPath();
      bctx.moveTo(cx + Math.cos(a) * 145, cy - Math.sin(a) * 145);
      bctx.lineTo(cx + Math.cos(a) * 580, cy - Math.sin(a) * 580);
      bctx.stroke();
    }

    // Concentric amphitheater seating arcs
    bctx.strokeStyle = PALETTE.amphitheaterArc;
    bctx.lineWidth = 1.4;
    for (let r = 190; r <= 640; r += 75) {
      bctx.beginPath();
      bctx.arc(cx, cy + 40, r, Math.PI * 1.07, Math.PI * 1.93);
      bctx.stroke();
      bctx.beginPath();
      bctx.arc(cx, cy + 40, r, Math.PI * 0.07, Math.PI * 0.93);
      bctx.stroke();
    }

    // Rosewood marimba resonator bars with subtle depth shadow & bevel
    const barCount = 14;
    const startX = 175;
    const endX = STAGE_METRICS.WIDTH - 175;
    const step = (endX - startX) / (barCount - 1);

    for (let i = 0; i < barCount; i += 1) {
      const x = startX + i * step;
      const barWidth = 22;
      const barHeight = 415 - Math.abs(i - (barCount - 1) * 0.5) * 14;
      const topY = 120 + (415 - barHeight) * 0.5;

      // Soft depth shadow
      bctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      this._roundRect(bctx, x - barWidth * 0.5 + 3, topY + 4, barWidth, barHeight, 6);
      bctx.fill();

      // Rosewood resonator body
      bctx.fillStyle = 'rgba(94, 41, 31, 0.18)';
      bctx.strokeStyle = 'rgba(158, 75, 58, 0.26)';
      bctx.lineWidth = 1;
      this._roundRect(bctx, x - barWidth * 0.5, topY, barWidth, barHeight, 6);
      bctx.fill();
      bctx.stroke();

      // Subtle brass nodal mounting pins
      bctx.fillStyle = 'rgba(234, 179, 84, 0.16)';
      bctx.beginPath();
      bctx.arc(x, topY + 24, 2.2, 0, Math.PI * 2);
      bctx.arc(x, topY + barHeight - 24, 2.2, 0, Math.PI * 2);
      bctx.fill();
    }

    return offscreen;
  }

  _drawAmphitheaterBackdrop(ctx, elapsedSeconds, reducedMotion) {
    if (this._backdropCanvas) {
      ctx.drawImage(this._backdropCanvas, 0, 0);
    }

    if (!reducedMotion) {
      const cx = STAGE_METRICS.WIDTH * 0.5;
      const cy = STAGE_METRICS.HEIGHT * 0.48;
      const pulseRadius = 140 + ((elapsedSeconds * 34) % 410);
      const pulseAlpha = Math.max(0, 0.07 * (1 - pulseRadius / 550));
      ctx.strokeStyle = `rgba(76, 212, 200, ${pulseAlpha.toFixed(3)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, pulseRadius, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  /**
   * Draw full horizontal and vertical structural rail guides + polarity occupancy badges.
   */
  _drawBaseRails(ctx, level) {
    const bounds = level._railBounds;
    const minX = bounds ? bounds.minX : Math.min(...level.verticalRails.map((v) => v.x)) - 95;
    const maxX = bounds ? bounds.maxX : Math.max(...level.verticalRails.map((v) => v.x)) + 95;
    const minY = bounds ? bounds.minY : Math.min(...level.horizontalRails.map((h) => h.y)) - 42;
    const maxY = bounds ? bounds.maxY : Math.max(...level.horizontalRails.map((h) => h.y)) + 42;

    // Horizontal rail guides (subtle insulated track underneath active segments)
    for (const hr of level.horizontalRails) {
      ctx.save();
      ctx.strokeStyle = hr.hasFault
        ? 'rgba(239, 100, 97, 0.45)'
        : hr.isEnergized
          ? 'rgba(76, 212, 200, 0.16)'
          : 'rgba(238, 229, 212, 0.08)';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(minX, hr.y);
      ctx.lineTo(maxX, hr.y);
      ctx.stroke();

      // Terminal caps
      this._drawTerminalCap(ctx, minX, hr.y, hr.hasFault, hr.isEnergized);
      this._drawTerminalCap(ctx, maxX, hr.y, hr.hasFault, hr.isEnergized);

      // Rail label & right-side occupancy pills
      ctx.fillStyle = PALETTE.textSecondary;
      ctx.font = '600 11px "Cascadia Mono", ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(hr.label.toUpperCase(), minX + 16, hr.y - 11);

      this._drawRailOccupancyPills(ctx, maxX - 20, hr.y - 12, hr.activeCharges, true);
      ctx.restore();
    }

    // Vertical rail guides
    for (const vr of level.verticalRails) {
      ctx.save();
      ctx.strokeStyle = vr.hasFault
        ? 'rgba(239, 100, 97, 0.45)'
        : vr.isEnergized
          ? 'rgba(76, 212, 200, 0.16)'
          : 'rgba(238, 229, 212, 0.08)';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(vr.x, minY);
      ctx.lineTo(vr.x, maxY);
      ctx.stroke();

      this._drawTerminalCap(ctx, vr.x, minY, vr.hasFault, vr.isEnergized);
      this._drawTerminalCap(ctx, vr.x, maxY, vr.hasFault, vr.isEnergized);

      // Top rail label & charge pill
      ctx.fillStyle = PALETTE.textSecondary;
      ctx.font = '600 11px "Cascadia Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(vr.label.toUpperCase(), vr.x, minY - 14);

      this._drawRailOccupancyPills(ctx, vr.x, minY - 34, vr.activeCharges, false);
      ctx.restore();
    }
  }

  _drawTerminalCap(ctx, x, y, hasFault, isEnergized) {
    ctx.fillStyle = '#111622';
    ctx.strokeStyle = hasFault
      ? PALETTE.railFaultCoral
      : isEnergized
        ? PALETTE.railActiveCyan
        : PALETTE.railBrass;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  _drawRailOccupancyPills(ctx, anchorX, anchorY, activeCharges, horizontalAlignRight) {
    if (!activeCharges || activeCharges.length === 0) return;
    const spacing = 20;
    const totalW = (activeCharges.length - 1) * spacing;

    activeCharges.forEach((entry, idx) => {
      const cx = horizontalAlignRight
        ? anchorX - idx * spacing
        : anchorX - totalW * 0.5 + idx * spacing;
      const cy = anchorY;
      const isPos = entry.charge === CHARGE.POSITIVE;

      ctx.fillStyle = isPos ? PALETTE.chargePos : PALETTE.chargeNeg;
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0e1118';
      ctx.font = '800 11px "Cascadia Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isPos ? '+' : '−', cx, cy + 0.5);
    });
  }

  /**
   * Draw only valid commutator connections and animate active electrical DC flow.
   */
  _drawActiveConnections(ctx, level, elapsedSeconds, reducedMotion) {
    const edges = level.renderedConnections || [];

    for (const edge of edges) {
      ctx.save();
      ctx.lineCap = 'round';

      // Outer glowing aura for active (+) -> (-) DC paths
      if (edge.isEnergized && !edge.hasFault && !edge.blockedByRotor) {
        ctx.strokeStyle = 'rgba(76, 212, 200, 0.24)';
        ctx.lineWidth = 12;
        ctx.beginPath();
        ctx.moveTo(edge.x1, edge.y1);
        ctx.lineTo(edge.x2, edge.y2);
        ctx.stroke();
      }

      // Solid brass, rotor-cut, faulted, or energized rail link
      ctx.lineWidth = edge.isEnergized ? 4.5 : 3;
      ctx.strokeStyle = edge.hasFault
        ? PALETTE.railFaultCoral
        : edge.blockedByRotor
          ? 'rgba(239, 100, 97, 0.72)'
          : edge.isEnergized
            ? PALETTE.railActiveCyan
            : PALETTE.railBrass;
      ctx.beginPath();
      ctx.moveTo(edge.x1, edge.y1);
      ctx.lineTo(edge.x2, edge.y2);
      ctx.stroke();

      // Glowing current-pulse animations along active DC connections
      if (edge.isEnergized && !edge.hasFault && !edge.blockedByRotor && !reducedMotion) {
        const dx = edge.x2 - edge.x1;
        const dy = edge.y2 - edge.y1;
        const dist = Math.hypot(dx, dy);
        if (dist > 1) {
          const speed = 135;
          const phase = ((elapsedSeconds * speed) % dist) / dist;
          const t1 = edge.flowDir > 0 ? phase : 1 - phase;
          const t2 = edge.flowDir > 0 ? (phase + 0.5) % 1 : 1 - ((phase + 0.5) % 1);

          for (const t of [t1, t2]) {
            const px = edge.x1 + dx * t;
            const py = edge.y1 + dy * t;

            // Soft outer pulse halo
            ctx.fillStyle = 'rgba(76, 212, 200, 0.34)';
            ctx.beginPath();
            ctx.arc(px, py, 9, 0, Math.PI * 2);
            ctx.fill();

            // Bright DC pulse core
            ctx.fillStyle = '#bffaf4';
            ctx.beginPath();
            ctx.arc(px, py, 4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }
  }

  _drawJunctionSockets(ctx, level) {
    for (const j of level.junctions) {
      ctx.fillStyle = '#151b28';
      ctx.strokeStyle = 'rgba(234, 179, 84, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(j.x, j.y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  _drawDampeners(ctx, level) {
    const hLookup = level._networkIndex?.hRails;

    for (const damp of level.dampeners) {
      let minY = damp.minY;
      let maxY = damp.maxY;
      if (minY === undefined || maxY === undefined || maxY <= minY) {
        let lo = Infinity;
        let hi = -Infinity;
        for (const id of damp.railIds) {
          const hr = hLookup ? hLookup.get(id) : level.horizontalRails.find((r) => r.id === id);
          if (hr) {
            if (hr.y < lo) lo = hr.y;
            if (hr.y > hi) hi = hr.y;
          }
        }
        if (lo === Infinity) continue;
        minY = lo - 34;
        maxY = hi + 34;
      }
      const height = maxY - minY;
      const x = damp.currentX - damp.width * 0.5;
      const isTele = Boolean(damp.isTelegraphing);
      const isAct = Boolean(damp.isActive);

      // Horizontal sweep guide track
      ctx.save();
      ctx.strokeStyle = isAct
        ? 'rgba(139, 122, 232, 0.45)'
        : isTele
          ? 'rgba(234, 179, 84, 0.36)'
          : 'rgba(139, 122, 232, 0.18)';
      ctx.setLineDash([6, 8]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(damp.xMin, minY + 8);
      ctx.lineTo(damp.xMax, minY + 8);
      ctx.stroke();
      ctx.restore();

      // Dampener housing styled by IDLE / TELEGRAPHING / ACTIVE phase
      ctx.save();
      if (isAct) {
        ctx.fillStyle = 'rgba(139, 122, 232, 0.44)';
        ctx.strokeStyle = '#b4a6ff';
        ctx.lineWidth = 3;
      } else if (isTele) {
        const pulse = 0.18 + damp.telegraphProgress * 0.22;
        ctx.fillStyle = `rgba(234, 179, 84, ${pulse.toFixed(3)})`;
        ctx.strokeStyle = PALETTE.chargePos;
        ctx.lineWidth = 2.5;
      } else {
        ctx.fillStyle = 'rgba(100, 84, 214, 0.12)';
        ctx.strokeStyle = 'rgba(139, 122, 232, 0.42)';
        ctx.lineWidth = 1.5;
      }

      this._roundRect(ctx, x, minY, damp.width, height, 14);
      ctx.fill();
      ctx.stroke();

      // Activation clamp flash pulse when dampener seals shut
      if (damp.clampFlash > 0) {
        ctx.strokeStyle = `rgba(220, 210, 255, ${(damp.clampFlash * 0.7).toFixed(3)})`;
        ctx.lineWidth = 4;
        this._roundRect(ctx, x - 3, minY - 3, damp.width + 6, height + 6, 16);
        ctx.stroke();
      }

      // Inward-closing amber warning brackets during TELEGRAPHING
      if (isTele) {
        const shrink = (1 - damp.telegraphProgress) * 10;
        const bx1 = x - shrink;
        const bx2 = x + damp.width + shrink;
        const by1 = minY - shrink;
        const by2 = maxY + shrink;
        ctx.strokeStyle = PALETTE.chargePos;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(bx1, by1 + 12); ctx.lineTo(bx1, by1); ctx.lineTo(bx1 + 12, by1);
        ctx.moveTo(bx2 - 12, by1); ctx.lineTo(bx2, by1); ctx.lineTo(bx2, by1 + 12);
        ctx.moveTo(bx1, by2 - 12); ctx.lineTo(bx1, by2); ctx.lineTo(bx1 + 12, by2);
        ctx.moveTo(bx2 - 12, by2); ctx.lineTo(bx2, by2); ctx.lineTo(bx2, by2 - 12);
        ctx.stroke();
      }

      // Acoustic louver slats (narrowing/closing during telegraphing, sealed when active)
      ctx.strokeStyle = isAct
        ? 'rgba(245, 240, 230, 0.48)'
        : isTele
          ? 'rgba(255, 208, 123, 0.48)'
          : 'rgba(245, 240, 230, 0.16)';
      ctx.lineWidth = isAct ? 2.5 : 1.5;
      const inset = isAct ? 10 : isTele ? 14 - damp.telegraphProgress * 3 : 16;
      for (let ry = minY + 26; ry < maxY - 12; ry += 16) {
        ctx.beginPath();
        ctx.moveTo(x + inset, ry);
        ctx.lineTo(x + damp.width - inset, ry);
        ctx.stroke();
      }

      // Pre-activation countdown / active seal bar & label at top of dampener
      const barW = damp.width - 20;
      const barX = x + 10;
      const barY = minY + 8;
      ctx.fillStyle = 'rgba(11, 14, 20, 0.65)';
      this._roundRect(ctx, barX, barY, barW, 5, 3);
      ctx.fill();

      if (isTele) {
        ctx.fillStyle = PALETTE.chargePos;
        this._roundRect(ctx, barX, barY, Math.max(4, barW * damp.telegraphProgress), 5, 3);
        ctx.fill();
      } else if (isAct) {
        ctx.fillStyle = '#c4b8ff';
        this._roundRect(ctx, barX, barY, Math.max(4, barW * (1 - damp.activeProgress)), 5, 3);
        ctx.fill();
      }

      ctx.fillStyle = isAct ? '#efeaff' : isTele ? '#ffd07b' : 'rgba(173, 182, 200, 0.72)';
      ctx.font = '700 9px "Cascadia Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(isAct ? 'DAMPED' : isTele ? 'ARMING' : 'OPEN', damp.currentX, minY - 3);

      ctx.restore();
    }
  }

  /**
   * Draw rotating commutator obstacle hubs, rail mounting struts, spinning blades,
   * and speed/direction visual feedback.
   */
  _drawRotatingObstacles(ctx, level, reducedMotion = false) {
    for (const rotor of level.rotors) {
      const speed = rotor.currentSpinSpeed ?? rotor.spinSpeed;
      const isClockwise = speed >= 0;
      const absSpeed = Math.abs(speed);

      // 1. Connect rotor mechanically to its bay's rail junctions
      if (rotor.bayAnchors && rotor.bayAnchors.length > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(215, 164, 79, 0.22)';
        ctx.lineWidth = 2;
        for (const anchor of rotor.bayAnchors) {
          ctx.beginPath();
          ctx.moveTo(rotor.x, rotor.y);
          ctx.lineTo(anchor.x, anchor.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.save();
      ctx.translate(rotor.x, rotor.y);

      // 2. Swept perimeter ring & collision flash
      ctx.strokeStyle =
        rotor.collisionTimer > 0
          ? 'rgba(239, 100, 97, 0.72)'
          : 'rgba(234, 179, 84, 0.16)';
      ctx.setLineDash([4, 6]);
      ctx.lineWidth = rotor.collisionTimer > 0 ? 2.5 : 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, rotor.armLength, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // 3. Speed & direction arc indicator around hub
      const arcRadius = rotor.radius + 11;
      const arcSpan = Math.min(Math.PI * 0.85, 0.45 + absSpeed * 0.55);
      const dirColor = isClockwise ? PALETTE.chargePos : PALETTE.chargeNeg;

      for (const baseOffset of [0, Math.PI]) {
        const startA = rotor.angle * 0.35 + baseOffset;
        const endA = isClockwise ? startA + arcSpan : startA - arcSpan;

        ctx.strokeStyle = dirColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, arcRadius, startA, endA, !isClockwise);
        ctx.stroke();

        // Direction arrowhead at tip of arc
        const tipX = Math.cos(endA) * arcRadius;
        const tipY = Math.sin(endA) * arcRadius;
        const tangentAngle = endA + (isClockwise ? Math.PI * 0.5 : -Math.PI * 0.5);
        ctx.fillStyle = dirColor;
        ctx.beginPath();
        ctx.moveTo(tipX + Math.cos(tangentAngle) * 5, tipY + Math.sin(tangentAngle) * 5);
        ctx.lineTo(tipX + Math.cos(tangentAngle + 2.4) * 5, tipY + Math.sin(tangentAngle + 2.4) * 5);
        ctx.lineTo(tipX + Math.cos(tangentAngle - 2.4) * 5, tipY + Math.sin(tangentAngle - 2.4) * 5);
        ctx.closePath();
        ctx.fill();
      }

      // 4. Rotating insulator/commutator arms + motion trail arc
      const armStep = (Math.PI * 2) / rotor.armCount;
      for (let i = 0; i < rotor.armCount; i += 1) {
        const a = rotor.angle + i * armStep;
        const tx = Math.cos(a) * rotor.armLength;
        const ty = Math.sin(a) * rotor.armLength;

        if (!reducedMotion && absSpeed > 0.35) {
          const trailSpan = Math.min(0.45, absSpeed * 0.24);
          const trailStart = isClockwise ? a - trailSpan : a;
          const trailEnd = isClockwise ? a : a + trailSpan;
          ctx.strokeStyle = 'rgba(239, 100, 97, 0.22)';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(0, 0, rotor.armLength, trailStart, trailEnd);
          ctx.stroke();
        }

        ctx.strokeStyle =
          rotor.collisionTimer > 0
            ? PALETTE.railFaultCoral
            : 'rgba(239, 100, 97, 0.58)';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.fillStyle = PALETTE.railFaultCoral;
        ctx.beginPath();
        ctx.arc(tx, ty, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5. Central brass slip-ring hub & direction/speed label
      ctx.fillStyle = PALETTE.rotorBody;
      ctx.strokeStyle = rotor.collisionTimer > 0 ? PALETTE.railFaultCoral : PALETTE.rotorRim;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, rotor.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = PALETTE.textPrimary;
      ctx.font = '700 10px "Cascadia Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(rotor.label, 0, -4);

      ctx.fillStyle = dirColor;
      ctx.font = '700 10px "Cascadia Mono", ui-monospace, monospace';
      ctx.fillText(`${isClockwise ? '↻' : '↺'}${absSpeed.toFixed(1)}`, 0, 7);

      ctx.restore();
    }
  }

  /**
   * Draw clear visual indicators for valid (emerald/cyan) and invalid (coral X) target positions.
   */
  _drawTargetIndicators(ctx, level) {
    const indicators = level.targetIndicators || [];
    for (const ind of indicators) {
      ctx.save();
      ctx.translate(ind.x, ind.y);

      if (ind.valid) {
        ctx.fillStyle = 'rgba(82, 209, 138, 0.18)';
        ctx.strokeStyle = PALETTE.emerald;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 21, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Inner valid chevron ring
        ctx.strokeStyle = 'rgba(131, 239, 229, 0.8)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(239, 100, 97, 0.14)';
        ctx.strokeStyle = 'rgba(239, 100, 97, 0.72)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 19, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);

        // Crisp invalid X mark
        ctx.strokeStyle = PALETTE.railFaultCoral;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-5, -5);
        ctx.lineTo(5, 5);
        ctx.moveTo(5, -5);
        ctx.lineTo(-5, 5);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  _drawChargeNodes(ctx, level, elapsedSeconds = 0, reducedMotion = false) {
    for (const node of level.nodes) {
      const isPos = node.charge === CHARGE.POSITIVE;
      const isSelected = level.selectedNodeId === node.id;
      const breathe = reducedMotion ? 0 : Math.sin(elapsedSeconds * 3.2 + (isPos ? 0 : Math.PI)) * 2;

      ctx.save();
      ctx.translate(node.x, node.y);

      if (node.rejectTimer > 0) {
        const jitter = Math.sin(node.rejectTimer * 48) * 5;
        ctx.translate(jitter, 0);
      }

      // Selection / hover / dampened halo
      if (isSelected) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.stroke();
      } else if (node.isHovered) {
        ctx.strokeStyle = isPos ? PALETTE.chargePos : PALETTE.chargeNeg;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 24, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (node.isDampened) {
        ctx.strokeStyle = '#b4a6ff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 29, 0, Math.PI * 2);
        ctx.stroke();
      } else if (node.isDampenerTelegraphing) {
        ctx.strokeStyle = PALETTE.chargePos;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 29, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (node.isCircuitOpen) {
        ctx.save();
        ctx.strokeStyle = PALETTE.railFaultCoral;
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 27, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Charge-specific ambient glow & signature aura
      ctx.fillStyle = isPos ? PALETTE.chargePosGlow : PALETTE.chargeNegGlow;
      ctx.beginPath();
      ctx.arc(0, 0, 23 + breathe, 0, Math.PI * 2);
      ctx.fill();

      if (!reducedMotion) {
        if (isPos) {
          // Positive (+): warm golden radial solar ticks
          ctx.strokeStyle = 'rgba(255, 208, 123, 0.55)';
          ctx.lineWidth = 1.6;
          for (let k = 0; k < 4; k += 1) {
            const a = elapsedSeconds * 1.1 + k * (Math.PI * 0.5);
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * 19, Math.sin(a) * 19);
            ctx.lineTo(Math.cos(a) * 24, Math.sin(a) * 24);
            ctx.stroke();
          }
        } else {
          // Negative (−): twin orbiting cyan electron sparks
          ctx.fillStyle = '#83efe5';
          for (let k = 0; k < 2; k += 1) {
            const a = -elapsedSeconds * 2.1 + k * Math.PI;
            ctx.beginPath();
            ctx.arc(Math.cos(a) * 21.5, Math.sin(a) * 21.5, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Core node disc
      ctx.fillStyle = isPos ? PALETTE.chargePos : PALETTE.chargeNeg;
      ctx.strokeStyle = '#0e1118';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 15.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Polarity glyph
      ctx.fillStyle = '#0e1118';
      ctx.font = '800 18px "Cascadia Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isPos ? '+' : '−', 0, 1);

      ctx.restore();
    }
  }

  /**
   * Draw rosewood mallet pitch bars beneath each vertical rail for mallet-controlled switching.
   */
  _drawMalletBars(ctx, level) {
    for (const bar of level.malletBars) {
      const strikeScale = bar.strikeTimer > 0 ? 1 - bar.strikeTimer * 0.16 : 1;

      ctx.save();
      ctx.translate(bar.x, bar.y);
      ctx.scale(strikeScale, strikeScale);

      const x = -bar.width * 0.5;
      const y = -bar.height * 0.5;

      ctx.fillStyle = bar.strikeTimer > 0 ? PALETTE.rosewoodHighlight : PALETTE.rosewood;
      ctx.strokeStyle = bar.strikeTimer > 0 ? PALETTE.chargePos : 'rgba(234, 179, 84, 0.5)';
      ctx.lineWidth = 2;
      this._roundRect(ctx, x, y, bar.width, bar.height, 9);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = PALETTE.textPrimary;
      ctx.font = '700 13px "Cascadia Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`MALLET ${bar.note}`, 0, 1);

      // Animated mallet striker swinging down onto struck bar
      if (bar.strikeTimer > 0) {
        const progress = 1 - Math.min(1, bar.strikeTimer / 0.3);
        const swingAngle = Math.sin(progress * Math.PI) * -0.42;
        ctx.save();
        ctx.translate(bar.width * 0.5 + 14, -22);
        ctx.rotate(swingAngle);

        // Rosewood shaft
        ctx.strokeStyle = '#d7a44f';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(22, -16);
        ctx.lineTo(-14, 14);
        ctx.stroke();

        // Felt mallet head
        ctx.fillStyle = '#f5f0e6';
        ctx.strokeStyle = '#d7a44f';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(-14, 14, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    }
  }

  /**
   * Draw expanding resonance ripples & feedback rings for successful/failed adjustments.
   */
  _drawInteractionEffects(ctx, level) {
    const effects = level.effects || [];
    for (const fx of effects) {
      const t = 1 - Math.max(0, fx.remaining / fx.duration);
      const alpha = Math.max(0, 1 - t);
      const radius = fx.startRadius + (fx.endRadius - fx.startRadius) * t;

      ctx.save();
      ctx.strokeStyle =
        fx.kind === 'bonus'
          ? `rgba(255, 208, 123, ${alpha.toFixed(3)})`
          : fx.kind === 'success'
            ? `rgba(82, 209, 138, ${alpha.toFixed(3)})`
            : fx.kind === 'select'
              ? `rgba(234, 179, 84, ${alpha.toFixed(3)})`
              : `rgba(239, 100, 97, ${alpha.toFixed(3)})`;
      ctx.lineWidth = fx.kind === 'fail' || fx.kind === 'bonus' ? 3 : 2.5;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, radius, 0, Math.PI * 2);
      ctx.stroke();

      if (fx.kind === 'bonus') {
        ctx.strokeStyle = `rgba(82, 209, 138, ${(alpha * 0.9).toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, Math.max(8, radius * 0.68), 0, Math.PI * 2);
        ctx.stroke();
      }

      if (fx.kind === 'collision' && fx.toX !== null && fx.toY !== null) {
        ctx.strokeStyle = `rgba(239, 100, 97, ${(alpha * 0.78).toFixed(3)})`;
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(fx.x, fx.y);
        ctx.lineTo(fx.toX, fx.toY);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (fx.kind === 'fail' || fx.kind === 'collision') {
        ctx.strokeStyle = `rgba(239, 100, 97, ${(alpha * 0.85).toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(fx.x - 8, fx.y - 8);
        ctx.lineTo(fx.x + 8, fx.y + 8);
        ctx.moveTo(fx.x + 8, fx.y - 8);
        ctx.lineTo(fx.x - 8, fx.y + 8);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /**
   * Render capped particle pool efficiently with zero shadowBlur.
   */
  _drawParticles(ctx, level) {
    const particles = level.particles;
    if (!particles || particles.length === 0) return;

    ctx.save();
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * (0.5 + 0.5 * alpha), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Render non-intrusive canvas callouts for the guided first-level tutorial.
   */
  _drawTutorialCue(ctx, level, cue, elapsedSeconds = 0, reducedMotion = false) {
    if (!cue || !level) return;

    const pulse = reducedMotion ? 0.7 : 0.65 + 0.35 * Math.sin(elapsedSeconds * 4.2);

    ctx.save();
    if (cue.focusKind === 'nodes') {
      for (const node of level.nodes) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, 33 + (reducedMotion ? 0 : Math.sin(elapsedSeconds * 4) * 3), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(234, 179, 84, ${0.42 * pulse})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      const anchor = level.nodes[0];
      if (anchor) {
        this._drawCalloutTag(ctx, anchor.x, anchor.y - 46, 'TAP / CLICK NODE', PALETTE.chargePos);
      }
    } else if (cue.focusKind === 'targets') {
      const validTargets = (level.targetIndicators || []).filter((ind) => ind.valid);
      for (const ind of validTargets) {
        ctx.beginPath();
        ctx.arc(ind.x, ind.y, 26 + (reducedMotion ? 0 : Math.sin(elapsedSeconds * 5) * 3), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(82, 209, 138, ${0.72 * pulse})`;
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
      const primary = validTargets[0];
      if (primary) {
        this._drawCalloutTag(ctx, primary.x, primary.y - 36, 'TAP OPEN RING OR BAR BELOW', PALETTE.emerald);
      }
    } else if (cue.focusKind === 'hazards') {
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 2;
      for (const rot of level.rotors || []) {
        ctx.beginPath();
        ctx.arc(rot.x, rot.y, rot.armLength + 12, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(234, 179, 84, ${0.45 * pulse})`;
        ctx.stroke();
        this._drawCalloutTag(ctx, rot.x, rot.y - rot.armLength - 22, 'SPINNING ROTOR BAY', PALETTE.chargePos);
        break;
      }
      const damp = level.dampeners?.[0];
      if (damp) {
        ctx.beginPath();
        ctx.arc(damp.x, damp.y, 54, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(139, 122, 232, ${0.75 * pulse})`;
        ctx.stroke();
        this._drawCalloutTag(ctx, damp.x, damp.y + 62, 'DAMPENER SWEEP', '#c0b3ff');
      }
      ctx.setLineDash([]);
    } else if (cue.focusKind === 'rails') {
      const hr = level.horizontalRails?.[0];
      if (hr) {
        this._drawCalloutTag(
          ctx,
          STAGE_METRICS.WIDTH * 0.5,
          hr.y - 28,
          'RULE: NO MATCHING (+) OR (−) ON SAME RAIL',
          PALETTE.railFaultCoral
        );
      }
    } else if (cue.focusKind === 'sync') {
      this._drawCalloutTag(
        ctx,
        STAGE_METRICS.WIDTH * 0.5,
        118,
        'SUSTAIN DC FLOW UNTIL STAGE SYNC REACHES 100%',
        PALETTE.railActiveCyan
      );
    }
    ctx.restore();
  }

  _drawCalloutTag(ctx, x, y, text, accentColor) {
    const clampedX = Math.max(150, Math.min(STAGE_METRICS.WIDTH - 150, x));
    const clampedY = Math.max(36, Math.min(STAGE_METRICS.HEIGHT - 36, y));
    ctx.font = '700 11px Consolas, monospace';
    const width = ctx.measureText(text).width + 22;
    const height = 24;

    ctx.fillStyle = 'rgba(13, 18, 28, 0.92)';
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 1.4;
    this._roundRect(ctx, clampedX - width * 0.5, clampedY - height * 0.5, width, height, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = PALETTE.textPrimary;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, clampedX, clampedY + 0.5);
  }

  _roundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  destroy() {
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    window.removeEventListener('resize', this._onResize);
    if (window.visualViewport) {
      window.visualViewport.removeEventListener('resize', this._onResize);
    }
    this._backdropCanvas = null;
    this.ctx = null;
  }
}
