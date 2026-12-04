import { CHARGE, PALETTE, STAGE_METRICS } from './config.js';

/**
 * Responsive 2D Canvas renderer for the percussion amphitheater & commutator network.
 * Scales a fixed 1200x720 logical playfield cleanly across desktop and mobile viewports.
 */
export class Renderer {
  constructor(canvas, container) {
    this.canvas = canvas;
    this.container = container;
    this.ctx = canvas.getContext('2d');

    this.dpr = 1;
    this.viewWidth = 1;
    this.viewHeight = 1;
    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;

    this._onResize = this.resize.bind(this);
    this._resizeObserver = null;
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

  /**
   * Recompute canvas backing store dimensions and logical stage fit transform.
   */
  resize() {
    const rect = this.container.getBoundingClientRect();
    this.viewWidth = Math.max(1, Math.floor(rect.width));
    this.viewHeight = Math.max(1, Math.floor(rect.height));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(this.viewWidth * this.dpr);
    this.canvas.height = Math.floor(this.viewHeight * this.dpr);

    const scaleX = this.viewWidth / STAGE_METRICS.WIDTH;
    const scaleY = this.viewHeight / STAGE_METRICS.HEIGHT;
    this.scale = Math.min(scaleX, scaleY);

    this.offsetX = (this.viewWidth - STAGE_METRICS.WIDTH * this.scale) * 0.5;
    this.offsetY = (this.viewHeight - STAGE_METRICS.HEIGHT * this.scale) * 0.5;
  }

  /**
   * Convert CSS pixel coordinates relative to the canvas into logical stage coordinates.
   */
  toStageCoords(clientX, clientY) {
    return {
      x: (clientX - this.offsetX) / this.scale,
      y: (clientY - this.offsetY) / this.scale,
    };
  }

  /**
   * Render one frame of the amphitheater stage.
   */
  render(snapshot) {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Full background fill
    ctx.fillStyle = PALETTE.bgStage;
    ctx.fillRect(0, 0, this.viewWidth, this.viewHeight);

    // Transform into logical 1200x720 stage
    ctx.translate(this.offsetX, this.offsetY);
    ctx.scale(this.scale, this.scale);

    this._drawAmphitheaterBackdrop(ctx, snapshot.elapsedSeconds, snapshot.reducedMotion);

    if (snapshot.level) {
      this._drawMarimbaResonators(ctx);
      this._drawRails(ctx, snapshot.level, snapshot.elapsedSeconds, snapshot.reducedMotion);
      this._drawDampeners(ctx, snapshot.level);
      this._drawRotors(ctx, snapshot.level);
    }

    ctx.restore();
  }

  _drawAmphitheaterBackdrop(ctx, elapsedSeconds, reducedMotion) {
    const cx = STAGE_METRICS.WIDTH * 0.5;
    const cy = STAGE_METRICS.HEIGHT * 0.52;

    // Overhead amphitheater spotlight wash
    const spotGrad = ctx.createRadialGradient(cx, 60, 20, cx, cy, 680);
    spotGrad.addColorStop(0, 'rgba(234, 179, 84, 0.08)');
    spotGrad.addColorStop(0.45, 'rgba(42, 54, 78, 0.28)');
    spotGrad.addColorStop(1, 'rgba(11, 14, 20, 0)');
    ctx.fillStyle = spotGrad;
    ctx.fillRect(0, 0, STAGE_METRICS.WIDTH, STAGE_METRICS.HEIGHT);

    // Tiered amphitheater seating arcs
    ctx.strokeStyle = PALETTE.amphitheaterArc;
    ctx.lineWidth = 1.4;
    for (let r = 185; r <= 635; r += 75) {
      ctx.beginPath();
      ctx.arc(cx, cy + 40, r, Math.PI * 1.07, Math.PI * 1.93);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy + 40, r, Math.PI * 0.07, Math.PI * 0.93);
      ctx.stroke();
    }

    // Subtle radial acoustic ribs
    ctx.strokeStyle = PALETTE.amphitheaterRib;
    ctx.lineWidth = 1;
    for (let i = -3; i <= 3; i += 1) {
      const angle = Math.PI * 0.5 + i * 0.24;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * 140, cy - Math.sin(angle) * 140);
      ctx.lineTo(cx + Math.cos(angle) * 560, cy - Math.sin(angle) * 560);
      ctx.stroke();
    }

    // Ambient acoustic wave ring
    if (!reducedMotion) {
      const pulseRadius = 150 + ((elapsedSeconds * 34) % 410);
      const pulseAlpha = Math.max(0, 0.075 * (1 - pulseRadius / 560));
      ctx.strokeStyle = `rgba(76, 212, 200, ${pulseAlpha.toFixed(3)})`;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(cx, cy, pulseRadius, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  _drawMarimbaResonators(ctx) {
    const barCount = 14;
    const startX = 165;
    const endX = STAGE_METRICS.WIDTH - 165;
    const step = (endX - startX) / (barCount - 1);

    // Graduated rosewood marimba bars forming the stage floor
    for (let i = 0; i < barCount; i += 1) {
      const x = startX + i * step;
      const barWidth = 24;
      const barHeight = 430 - Math.abs(i - (barCount - 1) * 0.5) * 16;
      const topY = (STAGE_METRICS.HEIGHT - barHeight) * 0.5;

      ctx.fillStyle = 'rgba(111, 50, 39, 0.17)';
      ctx.strokeStyle = 'rgba(158, 75, 58, 0.26)';
      ctx.lineWidth = 1;
      this._roundRect(ctx, x - barWidth * 0.5, topY, barWidth, barHeight, 6);
      ctx.fill();
      ctx.stroke();

      // Subtle resonator nodal pin accent
      ctx.fillStyle = 'rgba(234, 179, 84, 0.14)';
      ctx.beginPath();
      ctx.arc(x, topY + 26, 2.2, 0, Math.PI * 2);
      ctx.arc(x, topY + barHeight - 26, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawRails(ctx, level, elapsedSeconds, reducedMotion) {
    const leftX = STAGE_METRICS.MARGIN_X + 26;
    const rightX = STAGE_METRICS.WIDTH - STAGE_METRICS.MARGIN_X - 26;

    for (const rail of level.rails) {
      // Recessed insulated rail channel
      ctx.lineCap = 'round';
      ctx.lineWidth = 14;
      ctx.strokeStyle = 'rgba(10, 13, 19, 0.72)';
      ctx.beginPath();
      ctx.moveTo(leftX, rail.y);
      ctx.lineTo(rightX, rail.y);
      ctx.stroke();

      // Outer conductor rail glow/body
      ctx.lineWidth = 7;
      ctx.strokeStyle = rail.hasFault
        ? PALETTE.railFaultCoral
        : rail.isEnergized
          ? 'rgba(76, 212, 200, 0.34)'
          : PALETTE.railBase;
      ctx.beginPath();
      ctx.moveTo(leftX, rail.y);
      ctx.lineTo(rightX, rail.y);
      ctx.stroke();

      // Core brass or energized DC filament
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = rail.hasFault
        ? '#ffd3d2'
        : rail.isEnergized
          ? PALETTE.railActiveCyan
          : PALETTE.railBrass;
      ctx.beginPath();
      ctx.moveTo(leftX, rail.y);
      ctx.lineTo(rightX, rail.y);
      ctx.stroke();

      // Directional DC flow pulses along energized rails
      if (rail.isEnergized && !rail.hasFault && !reducedMotion) {
        const speed = 165;
        const spacing = 128;
        const offset = (elapsedSeconds * speed) % spacing;

        for (let x = leftX + 20 + offset; x < rightX - 16; x += spacing) {
          ctx.fillStyle = 'rgba(131, 239, 229, 0.9)';
          ctx.beginPath();
          ctx.arc(x, rail.y, 4, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = 'rgba(76, 212, 200, 0.25)';
          ctx.beginPath();
          ctx.arc(x, rail.y, 8.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Terminal posts
      this._drawTerminalPost(ctx, leftX, rail.y, rail.hasFault, rail.isEnergized, 'IN');
      this._drawTerminalPost(ctx, rightX, rail.y, rail.hasFault, rail.isEnergized, 'OUT');

      // Rail label & live charge occupancy pills
      ctx.fillStyle = PALETTE.textSecondary;
      ctx.font = '600 11px "Cascadia Mono", ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(rail.label.toUpperCase(), leftX + 18, rail.y - 12);

      this._drawRailChargeBadges(ctx, rightX - 18, rail.y - 12, rail.activeCharges);
    }
  }

  _drawTerminalPost(ctx, x, y, hasFault, isEnergized, tag) {
    ctx.fillStyle = '#121620';
    ctx.strokeStyle = hasFault
      ? PALETTE.railFaultCoral
      : isEnergized
        ? PALETTE.railActiveCyan
        : PALETTE.railBrass;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = PALETTE.textSecondary;
    ctx.font = '700 8px "Cascadia Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(tag, x, y + 15);
  }

  _drawRailChargeBadges(ctx, rightAnchorX, baselineY, activeCharges) {
    if (!activeCharges || activeCharges.length === 0) return;
    let cursorX = rightAnchorX;

    for (let i = activeCharges.length - 1; i >= 0; i -= 1) {
      const entry = activeCharges[i];
      const isPos = entry.charge === CHARGE.POSITIVE;
      const cx = cursorX - 9;
      const cy = baselineY - 7;

      ctx.fillStyle = isPos ? PALETTE.chargePos : PALETTE.chargeNeg;
      ctx.beginPath();
      ctx.arc(cx, cy, 8.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0e1118';
      ctx.font = '800 12px "Cascadia Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isPos ? '+' : '−', cx, cy + 0.5);

      cursorX -= 22;
    }
  }

  _drawDampeners(ctx, level) {
    const railLookup = new Map(level.rails.map((r) => [r.id, r]));

    for (const damp of level.dampeners) {
      const ys = damp.railIds.map((id) => railLookup.get(id)?.y).filter((v) => v !== undefined);
      if (ys.length === 0) continue;

      const minY = Math.min(...ys) - 36;
      const maxY = Math.max(...ys) + 36;
      const height = maxY - minY;
      const x = damp.currentX - damp.width * 0.5;

      // Track guide line
      ctx.save();
      ctx.strokeStyle = 'rgba(139, 122, 232, 0.22)';
      ctx.setLineDash([6, 8]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(damp.xMin, minY + 9);
      ctx.lineTo(damp.xMax, minY + 9);
      ctx.stroke();
      ctx.restore();

      // Acoustic dampener pad
      ctx.save();
      ctx.fillStyle = PALETTE.dampenerGlow;
      ctx.strokeStyle = PALETTE.dampenerBody;
      ctx.lineWidth = 2;
      this._roundRect(ctx, x, minY, damp.width, height, 14);
      ctx.fill();
      ctx.stroke();

      // Louver slats
      ctx.strokeStyle = 'rgba(245, 240, 230, 0.22)';
      ctx.lineWidth = 1.5;
      for (let ry = minY + 20; ry < maxY - 14; ry += 16) {
        ctx.beginPath();
        ctx.moveTo(x + 14, ry);
        ctx.lineTo(x + damp.width - 14, ry);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _drawRotors(ctx, level) {
    for (const rotor of level.rotors) {
      const stepAngle = (Math.PI * 2) / rotor.steps;

      ctx.save();
      ctx.translate(rotor.x, rotor.y);

      // Hover or dampened outer halo
      if (rotor.isDampened) {
        ctx.strokeStyle = PALETTE.dampenerBody;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, rotor.radius + 11, 0, Math.PI * 2);
        ctx.stroke();
      } else if (rotor.isHovered) {
        ctx.strokeStyle = 'rgba(234, 179, 84, 0.55)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, rotor.radius + 10, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Main commutator drum
      ctx.fillStyle = PALETTE.rotorBody;
      ctx.strokeStyle = rotor.isDampened ? PALETTE.dampenerBody : PALETTE.rotorRim;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, rotor.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Rotating inner commutator assembly
      ctx.save();
      ctx.rotate(rotor.angle);

      ctx.strokeStyle = 'rgba(238, 229, 212, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, rotor.radius * 0.68, 0, Math.PI * 2);
      ctx.stroke();

      for (let s = 0; s < rotor.steps; s += 1) {
        const a = s * stepAngle - Math.PI * 0.5;
        const x1 = Math.cos(a) * (rotor.radius * 0.54);
        const y1 = Math.sin(a) * (rotor.radius * 0.54);
        const x2 = Math.cos(a) * (rotor.radius * 0.86);
        const y2 = Math.sin(a) * (rotor.radius * 0.86);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // Positive (+) & Negative (-) charge nodes mounted on rotor
      for (const contact of rotor.contacts) {
        const a = contact.slotOffset * stepAngle - Math.PI * 0.5;
        const cx = Math.cos(a) * (rotor.radius * 0.78);
        const cy = Math.sin(a) * (rotor.radius * 0.78);
        const isPos = contact.charge === CHARGE.POSITIVE;

        // Outer glow
        ctx.fillStyle = isPos ? PALETTE.chargePosGlow : PALETTE.chargeNegGlow;
        ctx.beginPath();
        ctx.arc(cx, cy, 18, 0, Math.PI * 2);
        ctx.fill();

        // Crisp node body + dark ring
        ctx.fillStyle = isPos ? PALETTE.chargePos : PALETTE.chargeNeg;
        ctx.strokeStyle = '#0f131b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, 11.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Unmistakable polarity glyph
        ctx.fillStyle = '#0e1118';
        ctx.font = '800 15px "Cascadia Mono", ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(isPos ? '+' : '−', cx, cy + 0.5);
      }

      ctx.restore();

      // Center pitch hub
      ctx.fillStyle = '#11151f';
      ctx.strokeStyle = PALETTE.rotorRim;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = PALETTE.textPrimary;
      ctx.font = '700 13px "Cascadia Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(rotor.label, 0, 1);

      ctx.restore();
    }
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
    this.ctx = null;
  }
}
