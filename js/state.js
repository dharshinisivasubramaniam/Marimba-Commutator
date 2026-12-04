import { GAME_STATES, SIM_CONFIG } from './config.js';
import { LEVELS } from './levels.js';
import { CIRCUIT_STATUS } from './network.js';

const VALID_TRANSITIONS = Object.freeze({
  [GAME_STATES.MENU]: new Set([GAME_STATES.PLAYING]),
  [GAME_STATES.PLAYING]: new Set([
    GAME_STATES.PAUSED,
    GAME_STATES.LEVEL_COMPLETE,
    GAME_STATES.GAME_OVER,
    GAME_STATES.MENU,
  ]),
  [GAME_STATES.PAUSED]: new Set([GAME_STATES.PLAYING, GAME_STATES.MENU]),
  [GAME_STATES.LEVEL_COMPLETE]: new Set([GAME_STATES.PLAYING, GAME_STATES.MENU]),
  [GAME_STATES.GAME_OVER]: new Set([GAME_STATES.PLAYING, GAME_STATES.MENU]),
});

/**
 * Centralized game state manager holding custom gameplay variables,
 * transition validation, and state subscription lifecycle.
 */
export class GameStateManager {
  constructor() {
    this.state = GAME_STATES.MENU;
    this.selectedLevelId = 1;
    this.completedLevelIds = new Set();

    // Custom gameplay variables
    this.score = 0;
    this.scoreRemainder = 0;
    this.lives = SIM_CONFIG.MAX_LIVES;
    this.maxLives = SIM_CONFIG.MAX_LIVES;
    this.stability = 100;
    this.flowPercent = 0;
    this.stageSyncPercent = 0;
    this.circuitStatus = CIRCUIT_STATUS.FLOWING;
    this.connectedNodes = 0;
    this.totalNodes = 0;
    this.flowProgressSeconds = 0;
    this.targetFlowSeconds = 10;
    this.rotorRpm = 0;
    this.rotorSpeedMultiplier = 1.0;
    this.stageTimerSeconds = 0;
    this.ambientSeconds = 0;
    this.beatClockSeconds = 0;
    this.comboStreak = 0;
    this.bestCombo = 0;
    this.levelCompletedAwarded = false;
    this.anyRotorDampened = false;
    this.anyDampenerActive = false;
    this.anyDampenerTelegraphing = false;
    this.lifeGraceSeconds = 0;
    this.activeFault = null;
    this.faultReason = '';
    this.reducedMotion = false;

    this._listeners = new Set();
  }

  canTransition(nextState) {
    const allowed = VALID_TRANSITIONS[this.state];
    return Boolean(allowed && allowed.has(nextState));
  }

  setState(nextState) {
    if (this.state === nextState) return true;
    if (!this.canTransition(nextState)) {
      return false;
    }
    this.state = nextState;
    this.notify();
    return true;
  }

  selectLevel(levelId) {
    this.selectedLevelId = Math.max(1, Math.min(LEVELS.length, levelId));
  }

  resetForLevel(level) {
    this.score = 0;
    this.scoreRemainder = 0;
    this.lives = this.maxLives;
    this.stability = 100;
    this.flowPercent = 0;
    this.stageSyncPercent = 0;
    this.circuitStatus = CIRCUIT_STATUS.FLOWING;
    this.connectedNodes = level.nodes.length;
    this.totalNodes = level.nodes.length;
    this.flowProgressSeconds = 0;
    this.targetFlowSeconds = level.targetFlowSeconds;
    this.stageTimerSeconds = 0;
    this.beatClockSeconds = 0;
    this.comboStreak = 0;
    this.bestCombo = 0;
    this.levelCompletedAwarded = false;
    this.anyRotorDampened = false;
    this.anyDampenerActive = false;
    this.anyDampenerTelegraphing = false;
    this.lifeGraceSeconds = 0;
    this.activeFault = null;
    this.faultReason = '';
  }

  resetToMenuPreview(level) {
    this.flowPercent = 0;
    this.flowProgressSeconds = 0;
    this.targetFlowSeconds = level.targetFlowSeconds;
    this.stageTimerSeconds = 0;
    this.beatClockSeconds = 0;
    this.comboStreak = 0;
    this.bestCombo = 0;
    this.levelCompletedAwarded = false;
    this.stability = 100;
    this.lives = this.maxLives;
    this.stageSyncPercent = 0;
    this.circuitStatus = CIRCUIT_STATUS.FLOWING;
    this.connectedNodes = level.nodes.length;
    this.totalNodes = level.nodes.length;
    this.lifeGraceSeconds = 0;
    this.activeFault = null;
    this.faultReason = '';
  }

  markLevelCompleted(levelId) {
    this.completedLevelIds.add(levelId);
  }

  getSnapshot(level) {
    return {
      state: this.state,
      selectedLevelId: this.selectedLevelId,
      completedLevelIds: this.completedLevelIds,
      level,
      score: this.score,
      lives: this.lives,
      maxLives: this.maxLives,
      stability: Math.round(this.stability),
      flowPercent: this.flowPercent,
      stageSyncPercent: this.stageSyncPercent,
      circuitStatus: this.circuitStatus,
      connectedNodes: this.connectedNodes,
      totalNodes: this.totalNodes,
      comboStreak: this.comboStreak,
      bestCombo: this.bestCombo,
      rotorRpm: this.rotorRpm,
      rotorSpeedMultiplier: this.rotorSpeedMultiplier,
      timerSeconds: this.stageTimerSeconds,
      anyRotorDampened: this.anyRotorDampened,
      anyDampenerActive: this.anyDampenerActive,
      anyDampenerTelegraphing: this.anyDampenerTelegraphing,
      faultReason: this.faultReason,
      totalLevels: LEVELS.length,
    };
  }

  subscribe(listener) {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  notify(level = null) {
    const snapshot = this.getSnapshot(level);
    for (const listener of this._listeners) {
      listener(snapshot);
    }
  }

  destroy() {
    this._listeners.clear();
  }
}
