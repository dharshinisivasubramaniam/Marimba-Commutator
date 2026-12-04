import { GAME_STATES, SIM_CONFIG } from './config.js';
import {
  evaluateDcContinuity,
  evaluateRailAssignments,
  findRotorAtPoint,
  updateDampenerCollisions,
} from './collision.js';
import { LEVELS, createLevelRuntime } from './levels.js';

const TWO_PI = Math.PI * 2;

/**
 * Core game engine managing the centralized state machine, fixed-clamped loop,
 * foundational commutator simulation, and lifecycle notifications.
 */
export class GameEngine {
  constructor({ renderer, audio, onStateChange, onHudUpdate, onToast }) {
    this.renderer = renderer;
    this.audio = audio;
    this.onStateChange = onStateChange;
    this.onHudUpdate = onHudUpdate;
    this.onToast = onToast;

    this.state = GAME_STATES.MENU;
    this.selectedLevelId = 1;
    this.completedLevelIds = new Set();

    this.level = createLevelRuntime(this.selectedLevelId);
    this.elapsedSeconds = 0;
    this.flowProgressSeconds = 0;
    this.stability = 100;
    this.faultReason = '';
    this.anyRotorDampened = false;

    this._rafId = null;
    this._lastTimestamp = 0;
    this._lastFaultToastAt = -10;
    this._tick = this._tick.bind(this);
  }

  start() {
    this._emitStateChange();
    this._emitHudUpdate();
    this._lastTimestamp = performance.now();
    this._rafId = requestAnimationFrame(this._tick);
  }

  stop() {
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  selectLevel(levelId) {
    this.selectedLevelId = Math.max(1, Math.min(LEVELS.length, levelId));
    if (this.state === GAME_STATES.MENU) {
      this.level = createLevelRuntime(this.selectedLevelId);
      evaluateRailAssignments(this.level);
      this._emitHudUpdate();
    }
  }

  startLevel(levelId = this.selectedLevelId) {
    this.selectedLevelId = Math.max(1, Math.min(LEVELS.length, levelId));
    this.level = createLevelRuntime(this.selectedLevelId);
    this.elapsedSeconds = 0;
    this.flowProgressSeconds = 0;
    this.stability = 100;
    this.faultReason = '';
    this.anyRotorDampened = false;
    this._lastFaultToastAt = -10;

    evaluateRailAssignments(this.level);
    this._setState(GAME_STATES.PLAYING);
    this._emitHudUpdate();
    this.onToast?.(`${this.level.amphitheater}: ${this.level.name}`, false);
  }

  restartLevel() {
    if (this.state === GAME_STATES.MENU) return;
    this.startLevel(this.selectedLevelId);
  }

  nextLevel() {
    const nextId = this.selectedLevelId < LEVELS.length ? this.selectedLevelId + 1 : 1;
    this.startLevel(nextId);
  }

  pause() {
    if (this.state === GAME_STATES.PLAYING) {
      this._setState(GAME_STATES.PAUSED);
    }
  }

  resume() {
    if (this.state === GAME_STATES.PAUSED) {
      this._lastTimestamp = performance.now();
      this._setState(GAME_STATES.PLAYING);
    }
  }

  togglePause() {
    if (this.state === GAME_STATES.PLAYING) {
      this.pause();
    } else if (this.state === GAME_STATES.PAUSED) {
      this.resume();
    }
  }

  returnToMenu() {
    this.level = createLevelRuntime(this.selectedLevelId);
    evaluateRailAssignments(this.level);
    this.flowProgressSeconds = 0;
    this.stability = 100;
    this._setState(GAME_STATES.MENU);
    this._emitHudUpdate();
  }

  handleStageHover(point) {
    if (this.state !== GAME_STATES.PLAYING || !this.level) return;
    const hovered = findRotorAtPoint(this.level.rotors, point);
    for (const rotor of this.level.rotors) {
      rotor.isHovered = hovered ? rotor.id === hovered.id : false;
    }
    this.renderer.canvas.style.cursor = hovered ? 'pointer' : 'default';
  }

  handleStageTap(point) {
    if (this.state !== GAME_STATES.PLAYING || !this.level) return;
    const rotor = findRotorAtPoint(this.level.rotors, point);
    if (!rotor) return;

    this.audio.unlock();

    // Prevent adjustment while an acoustic dampener covers the rotor
    if (rotor.isDampened) {
      this.audio.playDampenedThud();
      this.stability = Math.max(0, this.stability - 12);
      this.onToast?.('Acoustic dampener active — time adjustments around sweeps!', true);
      if (this.stability <= 0) {
        this._triggerGameOver('Acoustic dampener lockout disrupted commutator timing.');
      }
      this._emitHudUpdate();
      return;
    }

    // Index commutator step cleanly
    const stepAngle = TWO_PI / rotor.steps;
    rotor.stepIndex = (rotor.stepIndex + 1) % rotor.steps;
    rotor.targetAngle += stepAngle;
    this.audio.playMalletHit(rotor.noteHz);
  }

  _tick(timestamp) {
    const rawDt = (timestamp - this._lastTimestamp) / 1000;
    this._lastTimestamp = timestamp;
    const dt = Math.min(Math.max(rawDt, 0), SIM_CONFIG.MAX_DT);

    this._update(dt);
    this.renderer.render({
      state: this.state,
      level: this.level,
      elapsedSeconds: this.elapsedSeconds,
    });

    this._rafId = requestAnimationFrame(this._tick);
  }

  _update(dt) {
    if (this.state === GAME_STATES.MENU) {
      this.elapsedSeconds += dt * 0.65;
      updateDampenerCollisions(this.level, this.elapsedSeconds);
      evaluateRailAssignments(this.level);
      return;
    }

    if (this.state !== GAME_STATES.PLAYING) {
      return;
    }

    this.elapsedSeconds += dt;

    // 1. Advance rotor angles (continuous spin + smooth tap indexing)
    for (const rotor of this.level.rotors) {
      if (rotor.autoSpinSpeed !== 0) {
        const drift = rotor.autoSpinSpeed * dt;
        rotor.targetAngle += drift;
        rotor.angle += drift;
      }
      const diff = rotor.targetAngle - rotor.angle;
      rotor.angle += diff * Math.min(1, dt * SIM_CONFIG.ROTOR_LERP_RATE);
    }

    // 2. Update dampener sweeps & rotor interference flags
    this.anyRotorDampened = updateDampenerCollisions(this.level, this.elapsedSeconds);

    // 3. Evaluate rail charge occupancy & DC continuity
    const fault = evaluateRailAssignments(this.level);
    const continuity = evaluateDcContinuity(this.level, fault);

    if (fault.hasFault) {
      this.stability = Math.max(0, this.stability - SIM_CONFIG.FAULT_STABILITY_DRAIN * dt);
      if (this.elapsedSeconds - this._lastFaultToastAt > 1.8) {
        this._lastFaultToastAt = this.elapsedSeconds;
        this.onToast?.(`Same-charge (${fault.charge}) collision on ${fault.railLabel}!`, true);
      }
      if (this.stability <= 0) {
        this._triggerGameOver(
          `Two ${fault.charge === '+' ? 'positive' : 'negative'} nodes occupied ${fault.railLabel}.`
        );
        return;
      }
    } else if (continuity.isFlowing) {
      this.stability = Math.min(100, this.stability + SIM_CONFIG.FLOW_STABILITY_REGEN * dt);
      const flowGain = dt * (0.65 + 0.35 * continuity.ratio);
      this.flowProgressSeconds = Math.min(this.level.targetFlowSeconds, this.flowProgressSeconds + flowGain);

      if (this.flowProgressSeconds >= this.level.targetFlowSeconds) {
        this._completeLevel();
        return;
      }
    }

    this._emitHudUpdate();
  }

  _completeLevel() {
    this.completedLevelIds.add(this.level.id);
    this.audio.playStageComplete();
    this._setState(GAME_STATES.LEVEL_COMPLETE);
    this._emitHudUpdate();
  }

  _triggerGameOver(reason) {
    this.faultReason = reason;
    this.audio.playFaultAlert();
    this._setState(GAME_STATES.GAME_OVER);
    this._emitHudUpdate();
  }

  _setState(nextState) {
    this.state = nextState;
    if (nextState !== GAME_STATES.PLAYING) {
      this.renderer.canvas.style.cursor = 'default';
    }
    this._emitStateChange();
  }

  _emitStateChange() {
    this.onStateChange?.({
      state: this.state,
      selectedLevelId: this.selectedLevelId,
      completedLevelIds: this.completedLevelIds,
      level: this.level,
      flowPercent: this._getFlowPercent(),
      stability: Math.round(this.stability),
      faultReason: this.faultReason,
    });
  }

  _emitHudUpdate() {
    this.onHudUpdate?.({
      state: this.state,
      level: this.level,
      flowPercent: this._getFlowPercent(),
      stability: Math.round(this.stability),
      anyRotorDampened: this.anyRotorDampened,
      totalLevels: LEVELS.length,
    });
  }

  _getFlowPercent() {
    if (!this.level || this.level.targetFlowSeconds <= 0) return 0;
    return Math.min(100, Math.round((this.flowProgressSeconds / this.level.targetFlowSeconds) * 100));
  }
}
