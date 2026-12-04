import { CHARGE, PALETTE, STAGE_METRICS } from './config.js';

/**
 * Responsive 2D Canvas renderer for the percussion amphitheater & commutator network.
 * Scales a fixed 1200x720 logical playfield to fit any desktop or mobile viewport.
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

    // Clear full viewport
    ctx.fillStyle = PALETTE.bgAmphitheater;
    ctx.fillRect(0, 0, this.viewWidth, this.viewHeight);

    // Transform into logical 1200x720 stage
    ctx.translate(this.offsetX, this.offsetY);
    ctx.scale(this.scale, this.scale);

    this._drawAmphitheaterBackdrop(ctx, snapshot.elapsedSeconds);

    if (snapshot.level) {
      this._drawMarimbaResonators(ctx, snapshot.level);
      this._drawRails(ctx, snapshot.level, snapshot.elapsedSeconds);
      this._drawDampeners(ctx, snapshot.level);
      this._drawRotors(ctx, snapshot.level);
    }

    ctx.restore();
  }

  _drawAmphitheaterBackdrop(ctx, elapsedSeconds) {
    const cx = STAGE_METRICS.WIDTH * 0.5;
    const cy = STAGE_METRICS.HEIGHT * 0.56;

    // Subtle warm radial stage glow
    const grad = ctx.createRadialGradient(cx, cy, 40, cx, cy, 620);
    grad.addColorStop(0, 'rgba(42, 52, 74, 0.42)');
    grad.addColorStop(0.65, 'rgba(20, 24, 33, 0.2)');
    grad.addColorStop(1, 'rgba(14, 16, 21, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, STAGE_METRICS.WIDTH, STAGE_METRICS.HEIGHT);

    // Concentric amphitheater seating arcs
    ctx.strokeStyle = PALETTE.amphitheaterArc;
    ctx.lineWidth = 1.5;
    for (let r = 170; r <= 650; r += 75) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, Math.PI * 1.06, Math.PI * 1.94);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, r, Math.PI * 0.06, Math.PI * 0.94);
      ctx.stroke();
    }

    // Gentle acoustic pulse ring
    const pulseRadius = 150 + ((elapsedSeconds * 36) % 420);
    const pulseAlpha = Math.max(0, 0.08 * (1 - pulseRadius / 570));
    ctx.strokeStyle = `rgba(76, 212, 200, ${pulseAlpha.toFixed(3)})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy * 0.9, pulseRadius, 0, Math.PI * 2);
    ctx.stroke();
  }

  _drawMarimbaResonators(ctx, level) {
    const barCount = 12;
    const startX = 165;
    const endX = STAGE_METRICS.WIDTH - 165;
    const step = (endX - startX) / (barCount - 1);

    // Decorative rosewood marimba bars arranged along the amphitheater floor
    for (let i = 0; i < barCount; i += 1) {
      const x = startX + i * step;
      const barWidth = 26;
      const barHeight = 410 - Math.abs(i - (barCount - 1) * 0.5) * 18;
      const topY = (STAGE_METRICS.HEIGHT - barHeight) * 0.5;

      ctx.fillStyle = 'rgba(111, 50, 39, 0.16)';
      ctx.strokeStyle = 'rgba(158, 75, 58, 0.22)';
      ctx.lineWidth = 1;
      this._roundRect(ctx, x - barWidth * 0.5, topY, barWidth, barHeight, 6);
      ctx.fill();
      ctx.stroke();
    }
  }

  _drawRails(ctx, level, elapsedSeconds) {
    const leftX = STAGE_METRICS.MARGIN_X + 20;
    const rightX = STAGE_METRICS.WIDTH - STAGE_METRICS.MARGIN_X - 20;

    for (const rail of level.rails) {
      // Base conductor rail
      ctx.lineCap = 'round';
      ctx.lineWidth = 8;
      ctx.strokeStyle = rail.hasFault
        ? PALETTE.railFaultCoral
        : rail.isEnergized
          ? 'rgba(76, 212, 200, 0.35)'
          : PALETTE.railBase;
      ctx.beginPath();
      ctx.moveTo(leftX, rail.y);
      ctx.lineTo(rightX, rail.y);
      ctx.stroke();

      // Core brass/copper filament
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

      // Animated DC flow pulses along energized rails
      if (rail.isEnergized && !rail.hasFault) {
        const span = rightX - leftX;
        const speed = 175;
        const spacing = 140;
        const offset = (elapsedSeconds * speed) % spacing;

        ctx.fillStyle = PALETTE.railActiveCyan;
        for (let x = leftX + offset; x < rightX; x += spacing) {
          ctx.beginPath();
          ctx.arc(x, rail.y, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Terminal posts
      this._drawTerminalPost(ctx, leftX, rail.y, rail.hasFault);
      this._drawTerminalPost(ctx, rightX, rail.y, rail.hasFault);

      // Rail label
      ctx.fillStyle = PALETTE.textSecondary;
      ctx.font = '600 12px "Cascadia Mono", ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(rail.label.toUpperCase(), leftX + 12, rail.y - 11);
    }
  }

  _drawTerminalPost(ctx, x, y, hasFault) {
    ctx.fillStyle = PALETTE.rotorBody;
    ctx.strokeStyle = hasFault ? PALETTE.railFaultCoral : PALETTE.railBrass;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  _drawDampeners(ctx, level) {
    const railLookup = new Map(level.rails.map((r) => [r.id, r]));

    for (const damp of level.dampeners) {
      const ys = damp.railIds.map((id) => railLookup.get(id)?.y).filter((v) => v !== undefined);
      if (ys.length === 0) continue;

      const minY = Math.min(...ys) - 34;
      const maxY = Math.max(...ys) + 34;
      const height = maxY - minY;
      const x = damp.currentX - damp.width * 0.5;

      // Track guide line
      ctx.save();
      ctx.strokeStyle = 'rgba(139, 122, 232, 0.18)';
      ctx.setLineDash([6, 8]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(damp.xMin, minY + 8);
      ctx.lineTo(damp.xMax, minY + 8);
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

      // Acoustic louver ribs inside dampener
      ctx.strokeStyle = 'rgba(244, 239, 230, 0.22)';
      ctx.lineWidth = 1.5;
      for (let ry = minY + 18; ry < maxY - 14; ry += 16) {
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

      // Hover or dampened halo
      if (rotor.isDampened) {
        ctx.strokeStyle = PALETTE.dampenerBody;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, rotor.radius + 10, 0, Math.PI * 2);
        ctx.stroke();
      } else if (rotor.isHovered) {
        ctx.strokeStyle = 'rgba(240, 179, 84, 0.5)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, rotor.radius + 9, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Main rotor housing
      ctx.fillStyle = PALETTE.rotorBody;
      ctx.strokeStyle = rotor.isDampened ? PALETTE.dampenerBody : PALETTE.rotorRim;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, rotor.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner commutator ring & step notches
      ctx.save();
      ctx.rotate(rotor.angle);

      ctx.strokeStyle = 'rgba(232, 224, 208, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, rotor.radius * 0.68, 0, Math.PI * 2);
      ctx.stroke();

      for (let s = 0; s < rotor.steps; s += 1) {
        const a = s * stepAngle - Math.PI * 0.5;
        const x1 = Math.cos(a) * (rotor.radius * 0.56);
        const y1 = Math.sin(a) * (rotor.radius * 0.56);
        const x2 = Math.cos(a) * (rotor.radius * 0.86);
        const y2 = Math.sin(a) * (rotor.radius * 0.86);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // Charge contact nodes mounted on rotor
      for (const contact of rotor.contacts) {
        const a = contact.slotOffset * stepAngle - Math.PI * 0.5;
        const cx = Math.cos(a) * (rotor.radius * 0.78);
        const cy = Math.sin(a) * (rotor.radius * 0.78);
        const isPos = contact.charge === CHARGE.POSITIVE;

        // Glow halo
        ctx.fillStyle = isPos ? PALETTE.chargePosGlow : PALETTE.chargeNegGlow;
        ctx.beginPath();
        ctx.arc(cx, cy, 17, 0, Math.PI * 2);
        ctx.fill();

        // Charge core
        ctx.fillStyle = isPos ? PALETTE.chargePos : PALETTE.chargeNeg;
        ctx.beginPath();
        ctx.arc(cx, cy, 11, 0, Math.PI * 2);
        ctx.fill();

        // Polarity symbol
        ctx.fillStyle = '#101319';
        ctx.font = '700 14px "Cascadia Mono", ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(isPos ? '+' : '−', cx, cy + 0.5);
      }

      ctx.restore();

      // Center hub & pitch label
      ctx.fillStyle = '#121620';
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
    }
    window.removeEventListener('resize', this._onResize);
  }
}
