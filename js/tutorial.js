import { PALETTE, SIM_CONFIG } from './config.js';

export const TUTORIAL_STEPS = Object.freeze([
  {
    id: 'select-node',
    badge: 'STEP 1 / 5',
    title: 'Objective & Charge Nodes',
    body: 'Keep DC Flow active between amber (+) and cyan (−) nodes across the rails.',
    hint: 'Click, tap, or press Tab / E / 1–3 to select any charge node.',
    allowManualNext: false,
    holdSync: true,
    nextLabel: 'Next →',
    focusKind: 'nodes',
  },
  {
    id: 'mallet-switch',
    badge: 'STEP 2 / 5',
    title: 'Mallet Rail Switching',
    body: 'Green rings show open rail junctions. Never overlap another node or match charges on a rail.',
    hint: 'Tap a green ring, strike a bronze mallet bar below a column, drag, or press Arrows / WASD.',
    allowManualNext: false,
    holdSync: true,
    nextLabel: 'Next →',
    focusKind: 'targets',
  },
  {
    id: 'rotors-dampeners',
    badge: 'STEP 3 / 5',
    title: 'Rotors & Acoustic Dampeners',
    body: 'Rotor blades block crossing nodes and cut interior links. Dampeners turn AMBER right before clamping.',
    hint: `Switch during AMBER arming for +${SIM_CONFIG.TIMING_CLUTCH_BONUS_SCORE} pts Off-Beat Clutch, or click Next.`,
    allowManualNext: true,
    holdSync: true,
    nextLabel: 'Next →',
    focusKind: 'hazards',
  },
  {
    id: 'collisions-penalties',
    badge: 'STEP 4 / 5',
    title: 'Collision Rules & Penalties',
    body: 'Two identical charges on one rail cause a SHORT. Hitting rotors or clamped dampeners drains Stability & Lives.',
    hint: `Violations drop Stability (0% loses 1 of ${SIM_CONFIG.MAX_LIVES} Lives). Click Got It to finish Stage 1!`,
    allowManualNext: true,
    holdSync: true,
    nextLabel: 'Got It →',
    focusKind: 'rails',
  },
  {
    id: 'sustain-flow',
    badge: 'STEP 5 / 5',
    title: 'Sustain DC Flow to 100%',
    body: 'Keep current flowing steadily until Stage Sync fills. Watch live Stability and DC Flow in the top HUD.',
    hint: 'Space pauses • R restarts • M mutes. Sustain flow to unlock Stage 2!',
    allowManualNext: true,
    holdSync: false,
    nextLabel: 'Start Play ✓',
    focusKind: 'sync',
  },
]);

/**
 * Manages the step-by-step guided first-level tutorial synced to real Stage 1 mechanics.
 */
export class TutorialController {
  constructor() {
    this.isActive = false;
    this.stepIndex = 0;
    this.stepElapsed = 0;
    this.baselineSwitches = 0;
    this.baselineClutch = 0;
  }

  start(stateManager) {
    this.isActive = true;
    this.stepIndex = 0;
    this.stepElapsed = 0;
    this.baselineSwitches = stateManager?.successfulSwitches || 0;
    this.baselineClutch = stateManager?.clutchTimings || 0;
    if (stateManager) {
      stateManager.tutorialActive = true;
      stateManager.tutorialHoldSync = TUTORIAL_STEPS[0].holdSync;
    }
  }

  stop(stateManager, markCompleted = false) {
    this.isActive = false;
    this.stepElapsed = 0;
    if (stateManager) {
      stateManager.tutorialActive = false;
      stateManager.tutorialHoldSync = false;
      if (markCompleted) {
        stateManager.markTutorialCompleted();
      }
    }
  }

  advance(stateManager) {
    if (!this.isActive) return false;
    if (this.stepIndex >= TUTORIAL_STEPS.length - 1) {
      this.stop(stateManager, true);
      return false;
    }
    this.stepIndex += 1;
    this.stepElapsed = 0;
    this.baselineSwitches = stateManager?.successfulSwitches || 0;
    this.baselineClutch = stateManager?.clutchTimings || 0;
    if (stateManager) {
      stateManager.tutorialHoldSync = TUTORIAL_STEPS[this.stepIndex].holdSync;
    }
    return true;
  }

  skip(stateManager) {
    if (!this.isActive) return;
    this.stop(stateManager, true);
  }

  update(dt, stateManager, level) {
    if (!this.isActive || !stateManager || !level) return false;

    const current = TUTORIAL_STEPS[this.stepIndex];
    if (!current) {
      this.stop(stateManager, true);
      return true;
    }

    this.stepElapsed += dt;
    stateManager.tutorialHoldSync = current.holdSync;

    if (current.id === 'select-node' && level.selectedNodeId) {
      this.advance(stateManager);
      return true;
    }

    if (
      current.id === 'mallet-switch' &&
      stateManager.successfulSwitches > this.baselineSwitches
    ) {
      this.advance(stateManager);
      return true;
    }

    if (
      current.id === 'rotors-dampeners' &&
      stateManager.clutchTimings > this.baselineClutch
    ) {
      this.advance(stateManager);
      return true;
    }

    return false;
  }

  getCurrentStep() {
    return this.isActive ? TUTORIAL_STEPS[this.stepIndex] || null : null;
  }

  getOverlayState() {
    const step = this.getCurrentStep();
    if (!step) return null;
    return {
      active: true,
      stepIndex: this.stepIndex,
      totalSteps: TUTORIAL_STEPS.length,
      ...step,
    };
  }

  getCanvasCue(level) {
    const step = this.getCurrentStep();
    if (!step || !level) return null;
    return {
      stepId: step.id,
      focusKind: step.focusKind,
      selectedNodeId: level.selectedNodeId,
    };
  }
}

export const HOWTO_TOPICS = Object.freeze({
  flow: {
    id: 'flow',
    label: '1. Objective',
    summary:
      'Keep DC current flowing cleanly between Positive (+) and Negative (−) nodes until Stage Sync reaches 100%.',
    caption: 'Live circuit demo — opposite charges power conductive cyan rails without shorting.',
  },
  mallet: {
    id: 'mallet',
    label: '2. Mallet Switch',
    summary:
      'Select any charge node, then switch it to an open adjacent junction using Mouse, Touch Drag, Mallet Bars, or Keys.',
    caption: 'Interactive demo — click or tap a (+)/(−) node, then click an open ring or bronze mallet bar!',
  },
  timing: {
    id: 'timing',
    label: '3. Rotors & Dampeners',
    summary:
      'Rotor blades block paths across their bay. Sweep dampeners flash AMBER before clamping — time switches then for +50 Clutch!',
    caption: 'Timing demo — watch the spinning rotor clearance and Amber Arming → Violet Clamp cycle.',
  },
  collisions: {
    id: 'collisions',
    label: '4. Faults & Penalties',
    summary:
      'Sharing a rail with two identical charges causes a SHORT (−42/s Stability). Rotor/dampener/overlap hits deflect (−25 to −35 Stability, −15 pts).',
    caption: 'Penalty demo — same-charge rails turn coral; rotor or clamped dampener strikes deflect nodes.',
  },
  controls: {
    id: 'controls',
    label: '5. Controls',
    summary:
      'Designed for responsive play on desktop and mobile with Mouse, Touch gestures, and full Keyboard shortcuts.',
    caption: 'Mouse click, Touch tap/swipe, and Keyboard controls all drive the same commutator actions.',
  },
});

/**
 * Interactive Canvas 2D showcase inside the Main Menu "How to Play" screen.
 * Demonstrates DC flow, live clickable mallet switching, rotor/dampener timing,
 * collision penalties, and multi-device controls using the game's visual language.
 */
export class HowToPlayShowcase {
  constructor(canvas, captionEl, summaryEl) {
    this.canvas = canvas;
    this.captionEl = captionEl;
    this.summaryEl = summaryEl;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.topic = 'flow';
    this.faultMode = null; // null = auto-cycle 'short' | 'rotor' | 'dampener'
    this.time = 0;
    this.selectedDemoNode = 'p1';
    this.demoNodes = [
      { id: 'p1', charge: '+', col: 0, row: 0, x: 160, y: 66, tx: 160, ty: 66 },
      { id: 'n1', charge: '−', col: 1, row: 1, x: 380, y: 124, tx: 380, ty: 124 },
    ];
    this.malletPulse = [0, 0, 0];
    this.malletRing = null;

    this._onPointerDown = this._handlePointerDown.bind(this);
    this.canvas?.addEventListener('pointerdown', this._onPointerDown);
    this.setTopic('flow');
  }

  setTopic(topicId) {
    this.topic = HOWTO_TOPICS[topicId] ? topicId : 'flow';
    const meta = HOWTO_TOPICS[this.topic];
    if (this.summaryEl) this.summaryEl.textContent = meta.summary;
    if (this.captionEl) this.captionEl.textContent = meta.caption;

    if (this.topic === 'collisions') {
      this.faultMode = null;
    } else if (this.topic === 'mallet') {
      this.selectedDemoNode = 'p1';
      this.demoNodes[0].col = 0;
      this.demoNodes[0].row = 0;
      this.demoNodes[1].col = 2;
      this.demoNodes[1].row = 1;
      for (const n of this.demoNodes) {
        n.tx = 150 + n.col * 140;
        n.ty = 56 + n.row * 66;
        n.x = n.tx;
        n.y = n.ty;
      }
    }
  }

  cycleFaultMode() {
    const order = ['short', 'rotor', 'dampener'];
    const current = this.faultMode || order[Math.floor(this.time / 3.2) % 3];
    this.faultMode = order[(order.indexOf(current) + 1) % order.length];
    return this.faultMode;
  }

  _getJunctionCoords(col, row) {
    return { x: 150 + col * 140, y: 56 + row * 66 };
  }

  _handlePointerDown(e) {
    if (!this.canvas || this.topic !== 'mallet') {
      if (this.topic === 'collisions') {
        this.cycleFaultMode();
      }
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = ((e.clientX - rect.left) / rect.width) * this.canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * this.canvas.height;

    // 1. Tap node
    for (const node of this.demoNodes) {
      if (Math.hypot(x - node.x, y - node.y) <= 22) {
        this.selectedDemoNode = node.id;
        return;
      }
    }

    const active = this.demoNodes.find((n) => n.id === this.selectedDemoNode);
    if (!active) return;

    // 2. Tap mallet bar at bottom
    for (let col = 0; col < 3; col += 1) {
      const bx = 150 + col * 140;
      if (Math.abs(x - bx) <= 44 && y >= 150) {
        this.malletPulse[col] = 1;
        if (col !== active.col && Math.abs(col - active.col) <= 2) {
          this._moveDemoNode(active, col, active.row);
        }
        return;
      }
    }

    // 3. Tap open junction
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < 3; col += 1) {
        const pt = this._getJunctionCoords(col, row);
        if (Math.hypot(x - pt.x, y - pt.y) <= 24) {
          this._moveDemoNode(active, col, row);
          return;
        }
      }
    }
  }

  _moveDemoNode(node, col, row) {
    const occupied = this.demoNodes.some(
      (other) => other.id !== node.id && other.col === col && other.row === row
    );
    if (occupied) return;
    const manhattan = Math.abs(node.col - col) + Math.abs(node.row - row);
    if (manhattan !== 1) return;
    node.col = col;
    node.row = row;
    const pt = this._getJunctionCoords(col, row);
    node.tx = pt.x;
    node.ty = pt.y;
    this.malletPulse[col] = 1;
    this.malletRing = { x: pt.x, y: pt.y, life: 1, color: PALETTE.emerald };
  }

  updateAndRender(dt, reducedMotion = false) {
    if (!this.ctx || !this.canvas) return;
    this.time += reducedMotion ? dt * 0.3 : dt;

    for (const n of this.demoNodes) {
      n.x += (n.tx - n.x) * Math.min(1, dt * 12);
      n.y += (n.ty - n.y) * Math.min(1, dt * 12);
    }
    for (let i = 0; i < this.malletPulse.length; i += 1) {
      this.malletPulse[i] = Math.max(0, this.malletPulse[i] - dt * 3);
    }
    if (this.malletRing) {
      this.malletRing.life = Math.max(0, this.malletRing.life - dt * 2.4);
      if (this.malletRing.life <= 0) this.malletRing = null;
    }

    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle dark stage backing
    ctx.fillStyle = '#0f141e';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(234, 179, 84, 0.14)';
    ctx.lineWidth = 1;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    if (this.topic === 'flow') this._drawFlowScene(ctx, w, h);
    else if (this.topic === 'mallet') this._drawMalletScene(ctx, w, h);
    else if (this.topic === 'timing') this._drawTimingScene(ctx, w, h);
    else if (this.topic === 'collisions') this._drawCollisionScene(ctx, w, h);
    else this._drawControlsScene(ctx, w, h);
  }

  _drawDemoNode(ctx, x, y, charge, selected = false, fault = false) {
    const isPos = charge === '+';
    const color = fault ? PALETTE.railFaultCoral : isPos ? PALETTE.chargePos : PALETTE.chargeNeg;
    if (selected) {
      ctx.beginPath();
      ctx.arc(x, y, 21 + Math.sin(this.time * 5) * 1.6, 0, Math.PI * 2);
      ctx.strokeStyle = PALETTE.textPrimary;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.fillStyle = isPos ? 'rgba(234,179,84,0.22)' : 'rgba(76,212,200,0.22)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x, y, 12, 0, Math.PI * 2);
    ctx.fillStyle = '#141a25';
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = color;
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = '700 15px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(charge, x, y + 0.5);
  }

  _drawFlowScene(ctx, w, h) {
    // 2 horizontal rails + 2 vertical buses
    const xs = [165, 415];
    const ys = [62, 128];

    ctx.strokeStyle = 'rgba(76, 212, 200, 0.25)';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(120, ys[0]);
    ctx.lineTo(460, ys[0]);
    ctx.moveTo(120, ys[1]);
    ctx.lineTo(460, ys[1]);
    ctx.moveTo(xs[0], 34);
    ctx.lineTo(xs[0], 154);
    ctx.moveTo(xs[1], 34);
    ctx.lineTo(xs[1], 154);
    ctx.stroke();

    ctx.strokeStyle = PALETTE.railActiveCyan;
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Animated current pulses along (+) -> (-) loop
    const t = (this.time * 0.75) % 1;
    const px1 = xs[0] + (xs[1] - xs[0]) * t;
    const py2 = ys[0] + (ys[1] - ys[0]) * t;
    for (const pt of [
      { x: px1, y: ys[0] },
      { x: xs[1], y: py2 },
    ]) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 7, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(76,212,200,0.32)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.textPrimary;
      ctx.fill();
    }

    this._drawDemoNode(ctx, xs[0], ys[0], '+', false);
    this._drawDemoNode(ctx, xs[1], ys[1], '−', false);

    ctx.fillStyle = PALETTE.emerald;
    ctx.font = '700 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('DC FLOW 100%  •  STAGE SYNC BUILDING', w * 0.5, h - 18);
  }

  _drawMalletScene(ctx, w, h) {
    const cols = [150, 290, 430];
    const rows = [56, 122];

    ctx.strokeStyle = PALETTE.railBase;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const ry of rows) {
      ctx.moveTo(110, ry);
      ctx.lineTo(470, ry);
    }
    for (const cx of cols) {
      ctx.moveTo(cx, 32);
      ctx.lineTo(cx, 145);
    }
    ctx.stroke();

    const active = this.demoNodes.find((n) => n.id === this.selectedDemoNode);
    for (let r = 0; r < rows.length; r += 1) {
      for (let c = 0; c < cols.length; c += 1) {
        const jx = cols[c];
        const jy = rows[r];
        const occupied = this.demoNodes.some((n) => n.col === c && n.row === r);
        const isAdj =
          active && Math.abs(active.col - c) + Math.abs(active.row - r) === 1 && !occupied;

        ctx.beginPath();
        ctx.arc(jx, jy, 6, 0, Math.PI * 2);
        ctx.fillStyle = '#182030';
        ctx.fill();

        if (isAdj) {
          ctx.beginPath();
          ctx.arc(jx, jy, 13 + Math.sin(this.time * 4) * 1.4, 0, Math.PI * 2);
          ctx.strokeStyle = PALETTE.emerald;
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }
      }
    }

    if (this.malletRing) {
      ctx.beginPath();
      ctx.arc(this.malletRing.x, this.malletRing.y, 14 + (1 - this.malletRing.life) * 20, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(82, 209, 138, ${this.malletRing.life * 0.85})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Bronze mallet bars
    const notes = ['C4', 'E4', 'G4'];
    cols.forEach((cx, idx) => {
      const pulse = this.malletPulse[idx] || 0;
      ctx.fillStyle = pulse > 0 ? '#8c4435' : PALETTE.rosewood;
      ctx.strokeStyle = pulse > 0 ? PALETTE.emerald : PALETTE.railBrass;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(cx - 38, 152 + pulse * 3, 76, 24, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = PALETTE.textPrimary;
      ctx.font = '700 10px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`MALLET ${notes[idx]}`, cx, 165 + pulse * 3);
    });

    for (const node of this.demoNodes) {
      this._drawDemoNode(ctx, node.x, node.y, node.charge, node.id === this.selectedDemoNode);
    }
  }

  _drawTimingScene(ctx, w, h) {
    // Left: Rotor blade rotation cutting an edge
    const rcx = 165;
    const rcy = 96;
    const angle = this.time * 1.15;

    ctx.strokeStyle = PALETTE.railBase;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(95, rcy - 34);
    ctx.lineTo(235, rcy - 34);
    ctx.moveTo(95, rcy + 34);
    ctx.lineTo(235, rcy + 34);
    ctx.stroke();

    ctx.save();
    ctx.translate(rcx, rcy);
    ctx.rotate(angle);
    ctx.fillStyle = PALETTE.rotorBody;
    ctx.strokeStyle = PALETTE.rotorRim;
    ctx.lineWidth = 2;
    for (let i = 0; i < 2; i += 1) {
      ctx.rotate(Math.PI);
      ctx.beginPath();
      ctx.roundRect(-4, -52, 8, 52, 4);
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = PALETTE.textSecondary;
    ctx.font = '700 10px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ROTOR BLADES', rcx, 24);
    ctx.fillText('TIME CROSSINGS BETWEEN BLADES', rcx, h - 18);

    // Right: Off-beat acoustic dampener cycle
    const dcx = 415;
    const phase = (this.time * 0.38) % 1;
    const isTel = phase >= 0.42 && phase < 0.68;
    const isAct = phase >= 0.68 && phase < 0.92;
    const sweepX = dcx + Math.sin(this.time * 0.9) * 58;

    ctx.strokeStyle = PALETTE.railBase;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(315, 96);
    ctx.lineTo(515, 96);
    ctx.stroke();

    ctx.fillStyle = isAct
      ? 'rgba(100, 84, 214, 0.85)'
      : isTel
        ? 'rgba(234, 179, 84, 0.34)'
        : 'rgba(100, 84, 214, 0.22)';
    ctx.strokeStyle = isAct ? '#c0b3ff' : isTel ? PALETTE.chargePos : PALETTE.dampenerBody;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(sweepX - 30, 66, 60, 60, 8);
    ctx.fill();
    ctx.stroke();

    const stateText = isAct
      ? 'CLAMPED (LOCKED)'
      : isTel
        ? 'ARMING (+50 CLUTCH!)'
        : 'CLEAR';
    ctx.fillStyle = isAct ? '#ffd3d2' : isTel ? PALETTE.chargePos : PALETTE.textSecondary;
    ctx.fillText('ACOUSTIC DAMPENER', dcx, 24);
    ctx.fillText(stateText, dcx, h - 18);
  }

  _drawCollisionScene(ctx, w, h) {
    const cycle = Math.floor(this.time / 3.2) % 3;
    const modes = ['short', 'rotor', 'dampener'];
    const mode = this.faultMode || modes[cycle];

    if (mode === 'short') {
      ctx.strokeStyle = PALETTE.railFaultCoral;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(110, 92);
      ctx.lineTo(470, 92);
      ctx.stroke();
      this._drawDemoNode(ctx, 195, 92, '+', false, true);
      this._drawDemoNode(ctx, 385, 92, '+', false, true);
      ctx.fillStyle = PALETTE.railFaultCoral;
      ctx.font = '700 12px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('SAME-CHARGE RAIL SHORT: + & + SHARE ONE RAIL', w * 0.5, 36);
      ctx.fillStyle = PALETTE.textSecondary;
      ctx.font = '600 11px Consolas, monospace';
      ctx.fillText('Drains -42 Stability/s until separated! (Click demo to cycle)', w * 0.5, h - 22);
    } else if (mode === 'rotor') {
      ctx.strokeStyle = PALETTE.railBase;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(140, 92);
      ctx.lineTo(440, 92);
      ctx.stroke();
      ctx.save();
      ctx.translate(290, 92);
      ctx.rotate(this.time * 1.4);
      ctx.fillStyle = PALETTE.railFaultCoral;
      ctx.fillRect(-5, -48, 10, 96);
      ctx.restore();
      const bounce = 200 + Math.abs(Math.sin(this.time * 3)) * 55;
      this._drawDemoNode(ctx, bounce, 92, '−', false, bounce > 242);
      ctx.fillStyle = PALETTE.railFaultCoral;
      ctx.font = '700 12px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('ROTOR DEFLECTION: MOVED INTO SPINNING BLADE', w * 0.5, 34);
      ctx.fillStyle = PALETTE.textSecondary;
      ctx.font = '600 11px Consolas, monospace';
      ctx.fillText('-28 Stability & -15 Score • Deflects node back (Click demo to cycle)', w * 0.5, h - 20);
    } else {
      ctx.strokeStyle = PALETTE.railBase;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(140, 92);
      ctx.lineTo(440, 92);
      ctx.stroke();
      ctx.fillStyle = 'rgba(100, 84, 214, 0.85)';
      ctx.strokeStyle = PALETTE.railFaultCoral;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(245, 58, 90, 68, 8);
      ctx.fill();
      ctx.stroke();
      this._drawDemoNode(ctx, 290, 92, '+', false, true);
      ctx.fillStyle = PALETTE.railFaultCoral;
      ctx.font = '700 12px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('CLAMPED DAMPENER: LOCKED NODE OR TARGET RAIL', w * 0.5, 34);
      ctx.fillStyle = PALETTE.textSecondary;
      ctx.font = '600 11px Consolas, monospace';
      ctx.fillText('-35 Stability & -15 Score • Wait for CLEAR or ARMING (Click demo to cycle)', w * 0.5, h - 20);
    }
  }

  _drawControlsScene(ctx, w, h) {
    const cards = [
      {
        x: 34,
        title: 'MOUSE',
        accent: PALETTE.chargePos,
        lines: ['Click node to select', 'Click green ring / bar', 'Click & drag to rail'],
      },
      {
        x: 208,
        title: 'TOUCH',
        accent: PALETTE.chargeNeg,
        lines: ['Tap node -> target', 'Tap bronze mallet bar', 'Swipe toward next rail'],
      },
      {
        x: 382,
        title: 'KEYBOARD',
        accent: PALETTE.emerald,
        lines: ['Tab / Q / E / 1-8 select', 'Arrows / WASD switch', 'Space Pause • R / M'],
      },
    ];

    for (const c of cards) {
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      ctx.strokeStyle = c.accent;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(c.x, 24, 164, h - 48, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = c.accent;
      ctx.font = '700 12px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(c.title, c.x + 82, 48);

      ctx.fillStyle = PALETTE.textPrimary;
      ctx.font = '500 11px Segoe UI, sans-serif';
      c.lines.forEach((line, idx) => {
        ctx.fillText(line, c.x + 82, 82 + idx * 26);
      });
    }
  }

  destroy() {
    this.canvas?.removeEventListener('pointerdown', this._onPointerDown);
  }
}
