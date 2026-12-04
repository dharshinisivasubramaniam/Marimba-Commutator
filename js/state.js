import { GAME_STATES, SIM_CONFIG } from './config.js';
import { LEVELS } from './levels.js';
import { CIRCUIT_STATUS } from './network.js';
import { clearProgress, loadProgress, loadUserPrefs, saveProgress, saveUserPrefs } from './storage.js';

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
    const saved = loadProgress(LEVELS.length);
    const savedPrefs = loadUserPrefs();
    this.state = GAME_STATES.MENU;
    this.unlockedLevelId = saved.unlockedLevelId;
    this.selectedLevelId = saved.unlockedLevelId;
    this.completedLevelIds = new Set(saved.completedLevelIds);
    this.bestScores = { ...saved.bestScores };
    this.bestTimes = { ...saved.bestTimes };
    this.tutorialCompleted = Boolean(saved.tutorialCompleted);
    this.tutorialActive = false;
    this.tutorialHoldSync = false;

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
    this.rotorSpeedMultiplier = savedPrefs.rotorSpeedMultiplier;
    this.stageTimerSeconds = 0;
    this.criticalOutageSeconds = 0;
    this.ambientSeconds = 0;
    this.beatClockSeconds = 0;
    this.comboStreak = 0;
    this.bestCombo = 0;
    this.successfulSwitches = 0;
    this.clutchTimings = 0;
    this.levelCompletedAwarded = false;
    this.anyRotorDampened = false;
    this.anyDampenerActive = false;
    this.anyDampenerTelegraphing = false;
    this.lifeGraceSeconds = 0;
    this.activeFault = null;
    this.faultReason = '';
    this.reducedMotion = savedPrefs.reducedMotion;
    this.showHints = savedPrefs.showHints;
    this.graphicsQuality = savedPrefs.graphicsQuality;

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

  isLevelUnlocked(levelId) {
    return levelId >= 1 && levelId <= this.unlockedLevelId;
  }

  selectLevel(levelId) {
    const clamped = Math.max(1, Math.min(LEVELS.length, levelId));
    if (!this.isLevelUnlocked(clamped)) {
      return false;
    }
    this.selectedLevelId = clamped;
    return true;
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
    this.criticalOutageSeconds = 0;
    this.beatClockSeconds = 0;
    this.comboStreak = 0;
    this.bestCombo = 0;
    this.successfulSwitches = 0;
    this.clutchTimings = 0;
    this.levelCompletedAwarded = false;
    this.anyRotorDampened = false;
    this.anyDampenerActive = false;
    this.anyDampenerTelegraphing = false;
    this.lifeGraceSeconds = 0;
    this.activeFault = null;
    this.faultReason = '';
    this.tutorialActive = false;
    this.tutorialHoldSync = false;
  }

  resetToMenuPreview(level) {
    this.flowPercent = 0;
    this.flowProgressSeconds = 0;
    this.targetFlowSeconds = level.targetFlowSeconds;
    this.stageTimerSeconds = 0;
    this.criticalOutageSeconds = 0;
    this.beatClockSeconds = 0;
    this.comboStreak = 0;
    this.bestCombo = 0;
    this.successfulSwitches = 0;
    this.clutchTimings = 0;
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
    this.tutorialActive = false;
    this.tutorialHoldSync = false;
  }

  markLevelCompleted(levelId) {
    this.completedLevelIds.add(levelId);
    if (levelId >= this.unlockedLevelId && levelId < LEVELS.length) {
      this.unlockedLevelId = levelId + 1;
    }
    const prevBestScore = this.bestScores[levelId] || 0;
    if (this.score > prevBestScore) {
      this.bestScores[levelId] = this.score;
    }
    const elapsed = Number(this.stageTimerSeconds.toFixed(1));
    const prevBestTime = this.bestTimes[levelId];
    if (prevBestTime === undefined || elapsed < prevBestTime) {
      this.bestTimes[levelId] = elapsed;
    }

    const persisted = saveProgress(
      {
        unlockedLevelId: this.unlockedLevelId,
        completedLevelIds: Array.from(this.completedLevelIds),
        bestScores: this.bestScores,
        bestTimes: this.bestTimes,
        tutorialCompleted: this.tutorialCompleted,
      },
      LEVELS.length
    );
    this.unlockedLevelId = persisted.unlockedLevelId;
    this.completedLevelIds = new Set(persisted.completedLevelIds);
    this.bestScores = { ...persisted.bestScores };
    this.bestTimes = { ...persisted.bestTimes };
    this.tutorialCompleted = Boolean(persisted.tutorialCompleted);
  }

  markTutorialCompleted() {
    if (this.tutorialCompleted) return;
    this.tutorialCompleted = true;
    saveProgress(
      {
        unlockedLevelId: this.unlockedLevelId,
        completedLevelIds: Array.from(this.completedLevelIds),
        bestScores: this.bestScores,
        bestTimes: this.bestTimes,
        tutorialCompleted: true,
      },
      LEVELS.length
    );
  }

  resetSavedProgress() {
    const fresh = clearProgress();
    this.unlockedLevelId = fresh.unlockedLevelId;
    this.selectedLevelId = 1;
    this.completedLevelIds = new Set();
    this.bestScores = {};
    this.bestTimes = {};
    this.tutorialCompleted = Boolean(fresh.tutorialCompleted);
  }

  getSnapshot(level) {
    return {
      state: this.state,
      selectedLevelId: this.selectedLevelId,
      unlockedLevelId: this.unlockedLevelId,
      completedLevelIds: this.completedLevelIds,
      bestScores: this.bestScores,
      bestTimes: this.bestTimes,
      tutorialCompleted: this.tutorialCompleted,
      tutorialActive: this.tutorialActive,
      reducedMotion: this.reducedMotion,
      showHints: this.showHints,
      graphicsQuality: this.graphicsQuality,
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
      successfulSwitches: this.successfulSwitches,
      clutchTimings: this.clutchTimings,
      rotorRpm: this.rotorRpm,
      rotorSpeedMultiplier: this.rotorSpeedMultiplier,
      timerSeconds: this.stageTimerSeconds,
      criticalOutageSeconds: this.criticalOutageSeconds,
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

  savePreferences() {
    const saved = saveUserPrefs({
      reducedMotion: this.reducedMotion,
      showHints: this.showHints,
      rotorSpeedMultiplier: this.rotorSpeedMultiplier,
      graphicsQuality: this.graphicsQuality,
    });
    this.reducedMotion = saved.reducedMotion;
    this.showHints = saved.showHints;
    this.rotorSpeedMultiplier = saved.rotorSpeedMultiplier;
    this.graphicsQuality = saved.graphicsQuality;
    return saved;
  }

  destroy() {
    this._listeners.clear();
  }
}
