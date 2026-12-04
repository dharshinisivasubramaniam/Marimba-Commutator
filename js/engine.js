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
 * UI-ready game engine managing the centralized state machine,
 * visual stage preview loop, and placeholder telemetry/actions.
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
    this.stageTimerSeconds = 0;
    this.score = 0;
    this.lives = 3;
    this.maxLives = 3;
    this.flowPercent = 0;
    this.rotorRpm = 0;
    this.faultReason = '';
    this.anyRotorDampened = false;
    this.reducedMotion = false;

    this._rafId = null;
    this._lastTimestamp = 0;
    this._lastHudEmit = 0;
    this._tick = this._tick.bind(this);
  }

  start() {
    evaluateRailAssignments(this.level);
    this._computePreviewMetrics();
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

  setReducedMotion(enabled) {
    this.reducedMotion = Boolean(enabled);
  }

  selectLevel(levelId) {
    this.selectedLevelId = Math.max(1, Math.min(LEVELS.length, levelId));
    if (this.state === GAME_STATES.MENU) {
      this.level = createLevelRuntime(this.selectedLevelId);
      evaluateRailAssignments(this.level);
      this._computePreviewMetrics();
      this._emitHudUpdate();
    }
  }

  startLevel(levelId = this.selectedLevelId) {
    this.selectedLevelId = Math.max(1, Math.min(LEVELS.length, levelId));
    this.level = createLevelRuntime(this.selectedLevelId);
    this.stageTimerSeconds = 0;
    this.score = 0;
    this.lives = this.maxLives;
    this.faultReason = '';
    this.anyRotorDampened = false;

    evaluateRailAssignments(this.level);
    this._computePreviewMetrics();
    this._setState(GAME_STATES.PLAYING);
    this._emitHudUpdate();
    this.onToast?.(`Stage ${this.level.id}: ${this.level.name} (UI Preview)`, false);
  }

  restartLevel() {
    if (this.state === GAME_STATES.MENU) return;
    this.startLevel(this.selectedLevelId);
    this.onToast?.('Stage reset (placeholder action)', false);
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
    this.stageTimerSeconds = 0;
    this._computePreviewMetrics();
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

  /**
   * Placeholder canvas interaction: smoothly indexes the tapped rotor and
   * plays an acoustic marimba preview chime without running core fail states.
   */
  handleStageTap(point) {
    if (this.state !== GAME_STATES.PLAYING || !this.level) return;
    const rotor = findRotorAtPoint(this.level.rotors, point);
    if (!rotor) return;

    this.audio.unlock();

    const stepAngle = TWO_PI / rotor.steps;
    rotor.stepIndex = (rotor.stepIndex + 1) % rotor.steps;
    rotor.targetAngle += stepAngle;
    this.score += 25;

    if (rotor.isDampened) {
      this.audio.playDampenedThud();
      this.onToast?.(`Rotor ${rotor.label} damped (placeholder interaction)`, true);
    } else {
      this.audio.playMalletHit(rotor.noteHz);
      this.onToast?.(`Rotor ${rotor.label} indexed (placeholder interaction)`, false);
    }

    this._emitHudUpdate();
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
      reducedMotion: this.reducedMotion,
    });

    this._rafId = requestAnimationFrame(this._tick);
  }

  _update(dt) {
    if (this.state === GAME_STATES.MENU) {
      this.elapsedSeconds += dt * (this.reducedMotion ? 0.25 : 0.65);
      updateDampenerCollisions(this.level, this.elapsedSeconds);
      evaluateRailAssignments(this.level);
      return;
    }

    if (this.state !== GAME_STATES.PLAYING) {
      return;
    }

    this.elapsedSeconds += dt;
    this.stageTimerSeconds += dt;

    for (const rotor of this.level.rotors) {
      if (rotor.autoSpinSpeed !== 0) {
        const drift = rotor.autoSpinSpeed * dt;
        rotor.targetAngle += drift;
        rotor.angle += drift;
      }
      const diff = rotor.targetAngle - rotor.angle;
      rotor.angle += diff * Math.min(1, dt * SIM_CONFIG.ROTOR_LERP_RATE);
    }

    this.anyRotorDampened = updateDampenerCollisions(this.level, this.elapsedSeconds);
    const fault = evaluateRailAssignments(this.level);
    this._computePreviewMetrics(fault);

    if (this.elapsedSeconds - this._lastHudEmit >= 0.15) {
      this._lastHudEmit = this.elapsedSeconds;
      this._emitHudUpdate();
    }
  }

  _computePreviewMetrics(fault = null) {
    const activeFault = fault || evaluateRailAssignments(this.level);
    const continuity = evaluateDcContinuity(this.level, activeFault);
    this.flowPercent = Math.round(continuity.ratio * 100);

    const speeds = this.level.rotors.map((r) => Math.abs(r.autoSpinSpeed));
    const avgRadPerSec = speeds.length > 0 ? speeds.reduce((a, b) => a + b, 0) / speeds.length : 0;
    // Convert rad/s to an intuitive display RPM (minimum 6 RPM visual baseline when spinning or 0 if static)
    this.rotorRpm = avgRadPerSec > 0 ? Math.max(6, Math.round((avgRadPerSec * 60) / TWO_PI * 10)) : 0;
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
      flowPercent: this.flowPercent,
      score: this.score,
      faultReason: this.faultReason,
    });
  }

  _emitHudUpdate() {
    this.onHudUpdate?.({
      state: this.state,
      level: this.level,
      score: this.score,
      flowPercent: this.flowPercent,
      rotorRpm: this.rotorRpm,
      lives: this.lives,
      maxLives: this.maxLives,
      timerSeconds: this.stageTimerSeconds,
      anyRotorDampened: this.anyRotorDampened,
      totalLevels: LEVELS.length,
    });
  }
}
