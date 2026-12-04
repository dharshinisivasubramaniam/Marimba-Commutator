import { GAME_STATES, SIM_CONFIG } from './config.js';
import { LEVELS } from './levels.js';
import { CIRCUIT_STATUS } from './network.js';
import {
  clearActiveSession,
  clearProgress,
  loadActiveSession,
  loadProgress,
  loadUserPrefs,
  saveActiveSession,
  saveProgress,
  saveUserPrefs,
} from './storage.js';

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
    this.selectedLevelId = saved.selectedLevelId || saved.unlockedLevelId;
    this.completedLevelIds = new Set(saved.completedLevelIds);
    this.bestScores = { ...saved.bestScores };
    this.bestTimes = { ...saved.bestTimes };
    this.tutorialCompleted = Boolean(saved.tutorialCompleted);
    this.stats = { ...saved.stats };
    this.hadStorageRecovery = Boolean(saved.recoveredFromCorruption);
    this.savedSession = loadActiveSession(LEVELS, this.unlockedLevelId);
    this._flushedRunStats = { switches: 0, clutch: 0, seconds: 0 };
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

  selectLevel(levelId, persist = true) {
    const clamped = Math.max(1, Math.min(LEVELS.length, levelId));
    if (!this.isLevelUnlocked(clamped)) {
      return false;
    }
    if (this.selectedLevelId !== clamped) {
      this.selectedLevelId = clamped;
      if (persist) this.persistProgress();
    }
    return true;
  }

  _resetRunTrackers() {
    this._flushedRunStats = { switches: 0, clutch: 0, seconds: 0 };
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
    this._resetRunTrackers();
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
    this._resetRunTrackers();
  }

  _syncLifetimeRunDelta() {
    const dSwitches = Math.max(0, this.successfulSwitches - this._flushedRunStats.switches);
    const dClutch = Math.max(0, this.clutchTimings - this._flushedRunStats.clutch);
    const dSec = Math.max(0, this.stageTimerSeconds - this._flushedRunStats.seconds);

    this.stats.totalSwitches += dSwitches;
    this.stats.totalClutchTimings += dClutch;
    this.stats.totalPlaySeconds = Number((this.stats.totalPlaySeconds + dSec).toFixed(1));
    this.stats.bestCombo = Math.max(this.stats.bestCombo, this.bestCombo);

    this._flushedRunStats.switches = this.successfulSwitches;
    this._flushedRunStats.clutch = this.clutchTimings;
    this._flushedRunStats.seconds = this.stageTimerSeconds;
  }

  persistProgress() {
    const persisted = saveProgress(
      {
        unlockedLevelId: this.unlockedLevelId,
        selectedLevelId: this.selectedLevelId,
        completedLevelIds: Array.from(this.completedLevelIds),
        bestScores: this.bestScores,
        bestTimes: this.bestTimes,
        tutorialCompleted: this.tutorialCompleted,
        stats: this.stats,
      },
      LEVELS.length
    );
    this.unlockedLevelId = persisted.unlockedLevelId;
    this.selectedLevelId = persisted.selectedLevelId;
    this.completedLevelIds = new Set(persisted.completedLevelIds);
    this.bestScores = { ...persisted.bestScores };
    this.bestTimes = { ...persisted.bestTimes };
    this.tutorialCompleted = Boolean(persisted.tutorialCompleted);
    this.stats = { ...persisted.stats };
    return persisted;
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

    this._syncLifetimeRunDelta();
    this.stats.stagesClearedCount += 1;
    const sumBest = Object.values(this.bestScores).reduce((acc, s) => acc + s, 0);
    this.stats.totalScore = Math.max(this.stats.totalScore, sumBest);
    this.clearSessionCheckpoint();
    this.persistProgress();
  }

  recordRunEndStats() {
    this._syncLifetimeRunDelta();
    this.clearSessionCheckpoint();
    this.persistProgress();
  }

  markTutorialCompleted() {
    if (this.tutorialCompleted) return;
    this.tutorialCompleted = true;
    this.persistProgress();
  }

  saveSessionCheckpoint(level) {
    if (!level || this.levelCompletedAwarded) return null;
    if (this.stageTimerSeconds < 2 && this.score <= 0) return null;

    const nodeJunctions = {};
    for (const node of level.nodes) {
      nodeJunctions[node.id] = node.isMoving ? node.fromJunctionId : node.junctionId;
    }

    this._syncLifetimeRunDelta();
    this.persistProgress();

    const saved = saveActiveSession(
      {
        levelId: level.id,
        score: this.score,
        lives: this.lives,
        stability: this.stability,
        flowProgressSeconds: this.flowProgressSeconds,
        stageTimerSeconds: this.stageTimerSeconds,
        beatClockSeconds: this.beatClockSeconds,
        comboStreak: this.comboStreak,
        bestCombo: this.bestCombo,
        successfulSwitches: this.successfulSwitches,
        clutchTimings: this.clutchTimings,
        nodeJunctions,
      },
      LEVELS,
      this.unlockedLevelId
    );
    this.savedSession = saved;
    return saved;
  }

  restoreSession(session, level) {
    this.resetForLevel(level);
    this.score = session.score;
    this.lives = session.lives;
    this.stability = session.stability;
    this.flowProgressSeconds = session.flowProgressSeconds;
    this.stageTimerSeconds = session.stageTimerSeconds;
    this.beatClockSeconds = session.beatClockSeconds;
    this.comboStreak = session.comboStreak;
    this.bestCombo = session.bestCombo;
    this.successfulSwitches = session.successfulSwitches;
    this.clutchTimings = session.clutchTimings;
    this._flushedRunStats = {
      switches: session.successfulSwitches,
      clutch: session.clutchTimings,
      seconds: session.stageTimerSeconds,
    };

    const junctionMap = new Map(level.junctions.map((j) => [j.id, j]));
    for (const node of level.nodes) {
      const targetJ = junctionMap.get(session.nodeJunctions[node.id]);
      if (!targetJ) continue;
      node.junctionId = targetJ.id;
      node.fromJunctionId = targetJ.id;
      node.x = targetJ.x;
      node.y = targetJ.y;
      node.fromX = targetJ.x;
      node.fromY = targetJ.y;
      node.targetX = targetJ.x;
      node.targetY = targetJ.y;
      node.isMoving = false;
      node.moveProgress = 1;
    }
  }

  clearSessionCheckpoint() {
    this.savedSession = null;
    clearActiveSession();
  }

  resetSavedProgress() {
    const fresh = clearProgress();
    this.unlockedLevelId = fresh.unlockedLevelId;
    this.selectedLevelId = fresh.selectedLevelId;
    this.completedLevelIds = new Set();
    this.bestScores = {};
    this.bestTimes = {};
    this.stats = { ...fresh.stats };
    this.tutorialCompleted = Boolean(fresh.tutorialCompleted);
    this.savedSession = null;
    this._resetRunTrackers();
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
      stats: this.stats,
      savedSession: this.savedSession,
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
