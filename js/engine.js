import { GAME_STATES, SIM_CONFIG } from './config.js';
import { findRotorAtPoint } from './collision.js';
import { LEVELS, createLevelRuntime } from './levels.js';
import {
  applyRotorTapPhysics,
  stepMenuPhysics,
  stepPlayingPhysics,
} from './physics.js';
import { GameStateManager } from './state.js';

/**
 * Core HTML5 Canvas game engine.
 * Owns the single requestAnimationFrame loop, delta-time clamping,
 * visibility pause protection, and coordination across state, physics,
 * input, audio, and rendering.
 */
export class GameEngine {
  constructor({ renderer, audio, input = null, onStateChange, onHudUpdate, onToast }) {
    this.renderer = renderer;
    this.audio = audio;
    this.input = input;
    this.onStateChange = onStateChange;
    this.onHudUpdate = onHudUpdate;
    this.onToast = onToast;

    this.stateManager = new GameStateManager();
    this.level = createLevelRuntime(this.stateManager.selectedLevelId);
    this.stateManager.resetToMenuPreview(this.level);

    this._isRunning = false;
    this._rafId = null;
    this._lastTimestamp = 0;
    this._lastHudEmitAt = -1;
    this._lastFaultToastAt = -10;

    this._tick = this._tick.bind(this);
    this._onVisibilityChange = this._handleVisibilityChange.bind(this);
    this._unsubscribeState = this.stateManager.subscribe((snapshot) => {
      this.onStateChange?.(snapshot);
    });
  }

  attachInput(input) {
    this.input = input;
  }

  /**
   * Start the single requestAnimationFrame loop (guarded against duplicate loops).
   */
  start() {
    if (this._isRunning) return;
    this._isRunning = true;

    document.addEventListener('visibilitychange', this._onVisibilityChange);
    stepMenuPhysics(this.stateManager, this.level, 0);
    this.stateManager.notify(this.level);
    this._emitHudUpdate();

    this._lastTimestamp = performance.now();
    this._scheduleNextFrame();
  }

  /**
   * Stop the requestAnimationFrame loop cleanly.
   */
  stop() {
    this._isRunning = false;
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
  }

  _scheduleNextFrame() {
    if (!this._isRunning || this._rafId !== null) return;
    this._rafId = requestAnimationFrame(this._tick);
  }

  _handleVisibilityChange() {
    if (document.hidden) {
      if (this.stateManager.state === GAME_STATES.PLAYING) {
        this.pause();
      }
    } else {
      // Prevent huge delta-time spike when tab returns to foreground
      this._lastTimestamp = performance.now();
    }
  }

  setReducedMotion(enabled) {
    this.stateManager.reducedMotion = Boolean(enabled);
  }

  selectLevel(levelId) {
    this.stateManager.selectLevel(levelId);
    if (this.stateManager.state === GAME_STATES.MENU) {
      this.level = createLevelRuntime(this.stateManager.selectedLevelId);
      this.stateManager.resetToMenuPreview(this.level);
      stepMenuPhysics(this.stateManager, this.level, 0);
      this._emitHudUpdate();
    }
  }

  startLevel(levelId = this.stateManager.selectedLevelId) {
    this.stateManager.selectLevel(levelId);
    this.level = createLevelRuntime(this.stateManager.selectedLevelId);
    this.stateManager.resetForLevel(this.level);
    this.input?.clearQueue();
    this._lastHudEmitAt = -1;
    this._lastFaultToastAt = -10;

    stepPlayingPhysics(this.stateManager, this.level, 0);
    this.stateManager.setState(GAME_STATES.PLAYING);
    this.stateManager.notify(this.level);
    this._emitHudUpdate();
    this.onToast?.(`${this.level.amphitheater}: ${this.level.name}`, false);
  }

  restartLevel() {
    if (this.stateManager.state === GAME_STATES.MENU) return;
    this.startLevel(this.stateManager.selectedLevelId);
  }

  nextLevel() {
    const nextId =
      this.stateManager.selectedLevelId < LEVELS.length
        ? this.stateManager.selectedLevelId + 1
        : 1;
    this.startLevel(nextId);
  }

  pause() {
    if (this.stateManager.setState(GAME_STATES.PAUSED)) {
      this.renderer.canvas.style.cursor = 'default';
      this.stateManager.notify(this.level);
    }
  }

  resume() {
    if (this.stateManager.setState(GAME_STATES.PLAYING)) {
      this._lastTimestamp = performance.now();
      this.input?.clearQueue();
      this.stateManager.notify(this.level);
    }
  }

  togglePause() {
    if (this.stateManager.state === GAME_STATES.PLAYING) {
      this.pause();
    } else if (this.stateManager.state === GAME_STATES.PAUSED) {
      this.resume();
    }
  }

  returnToMenu() {
    this.level = createLevelRuntime(this.stateManager.selectedLevelId);
    this.stateManager.resetToMenuPreview(this.level);
    this.input?.clearQueue();
    this.renderer.canvas.style.cursor = 'default';
    this.stateManager.setState(GAME_STATES.MENU);
    stepMenuPhysics(this.stateManager, this.level, 0);
    this.stateManager.notify(this.level);
    this._emitHudUpdate();
  }

  _tick(timestamp) {
    this._rafId = null;
    if (!this._isRunning) return;

    const rawDt = (timestamp - this._lastTimestamp) / 1000;
    this._lastTimestamp = timestamp;
    const dt = Math.min(Math.max(rawDt, 0), SIM_CONFIG.MAX_DT);

    this.processInput();
    this.update(dt);
    this.render();

    this._scheduleNextFrame();
  }

  /**
   * Consume buffered pointer hover and tap actions before physics update.
   */
  processInput() {
    if (!this.input) return;

    if (this.stateManager.state !== GAME_STATES.PLAYING) {
      this.input.drainActions();
      return;
    }

    const hoverPt = this.input.getHoverPoint();
    const hoveredRotor = findRotorAtPoint(this.level.rotors, hoverPt);
    for (const rotor of this.level.rotors) {
      rotor.isHovered = hoveredRotor ? rotor.id === hoveredRotor.id : false;
    }
    this.renderer.canvas.style.cursor = hoveredRotor ? 'pointer' : 'default';

    const actions = this.input.drainActions();
    for (const action of actions) {
      if (action.type === 'TAP') {
        this._handleTapAction(action.point);
      }
    }
  }

  _handleTapAction(point) {
    if (this.stateManager.state !== GAME_STATES.PLAYING) return;
    const rotor = findRotorAtPoint(this.level.rotors, point);
    if (!rotor) return;

    this.audio.unlock();
    const outcome = applyRotorTapPhysics(this.stateManager, rotor);

    if (outcome.event === 'ROTOR_INDEXED') {
      this.audio.playMalletHit(rotor.noteHz);
    } else if (outcome.event === 'DAMPENER_BLOCKED') {
      this.audio.playDampenedThud();
      this.onToast?.('Dampener active — time rotor adjustments between sweeps!', true);
    } else if (outcome.event === 'DAMPENER_LIFE_LOST') {
      this.audio.playFaultAlert();
      this.onToast?.(`Dampener lockout! Lives remaining: ${outcome.lives}`, true);
    } else if (outcome.event === 'GAME_OVER') {
      this._triggerGameOver(outcome.reason);
      return;
    }

    this._emitHudUpdate();
  }

  /**
   * Advance simulation state by clamped delta time dt (seconds).
   */
  update(dt) {
    const state = this.stateManager.state;

    if (state === GAME_STATES.MENU) {
      stepMenuPhysics(this.stateManager, this.level, dt);
      return;
    }

    if (state !== GAME_STATES.PLAYING) {
      return;
    }

    const outcome = stepPlayingPhysics(this.stateManager, this.level, dt);

    if (outcome.event === 'LEVEL_COMPLETE') {
      this._completeLevel();
      return;
    }

    if (outcome.event === 'GAME_OVER') {
      this._triggerGameOver(outcome.reason);
      return;
    }

    if (outcome.event === 'LIFE_LOST') {
      this.audio.playFaultAlert();
      this.onToast?.(
        `Rail short on ${outcome.fault.railLabel}! Lives remaining: ${outcome.lives}`,
        true
      );
      this._emitHudUpdate();
      return;
    }

    if (outcome.event === 'FAULT_ACTIVE') {
      if (this.stateManager.ambientSeconds - this._lastFaultToastAt > 1.8) {
        this._lastFaultToastAt = this.stateManager.ambientSeconds;
        this.onToast?.(
          `Same-charge (${outcome.fault.charge}) collision on ${outcome.fault.railLabel}!`,
          true
        );
      }
    }

    if (this.stateManager.stageTimerSeconds - this._lastHudEmitAt >= 0.1) {
      this._lastHudEmitAt = this.stateManager.stageTimerSeconds;
      this._emitHudUpdate();
    }
  }

  /**
   * Render the current amphitheater frame.
   */
  render() {
    this.renderer.render({
      state: this.stateManager.state,
      level: this.level,
      elapsedSeconds: this.stateManager.ambientSeconds,
      reducedMotion: this.stateManager.reducedMotion,
    });
  }

  _completeLevel() {
    this.stateManager.markLevelCompleted(this.level.id);
    this.audio.playStageComplete();
    this.renderer.canvas.style.cursor = 'default';
    this.stateManager.setState(GAME_STATES.LEVEL_COMPLETE);
    this.stateManager.notify(this.level);
    this._emitHudUpdate();
  }

  _triggerGameOver(reason) {
    this.stateManager.faultReason = reason;
    this.audio.playFaultAlert();
    this.renderer.canvas.style.cursor = 'default';
    this.stateManager.setState(GAME_STATES.GAME_OVER);
    this.stateManager.notify(this.level);
    this._emitHudUpdate();
  }

  _emitHudUpdate() {
    this.onHudUpdate?.(this.stateManager.getSnapshot(this.level));
  }

  /**
   * Release animation frames, listeners, and child references to prevent leaks.
   */
  destroy() {
    this.stop();
    this._unsubscribeState?.();
    this._unsubscribeState = null;
    this.input?.destroy();
    this.renderer?.destroy();
    this.audio?.destroy();
    this.stateManager?.destroy();
  }
}
