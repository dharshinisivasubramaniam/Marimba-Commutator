/**
 * Versioned player progression, career statistics, active run checkpoints,
 * audio settings, and display/gameplay preferences backed by localStorage.
 * Safely migrates legacy payloads, enforces strict schema bounds across all 8
 * levels, and falls back gracefully on missing or corrupted data.
 */

import { GRAPHICS_QUALITIES, ROTOR_SPEED_PRESETS, SIM_CONFIG } from './config.js';

export const SAVE_SCHEMA_VERSION = 2;
export const PREFS_SCHEMA_VERSION = 1;
export const SESSION_SCHEMA_VERSION = 1;

const STORAGE_KEY = 'marimba_commutator_progress_v1';
const SESSION_STORAGE_KEY = 'marimba_commutator_session_v1';
const AUDIO_STORAGE_KEY = 'marimba_commutator_audio_v1';
const PREFS_STORAGE_KEY = 'marimba_commutator_prefs_v1';

function nonNegInt(val, fallback = 0) {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0
    ? Math.floor(val)
    : fallback;
}

function nonNegNum(val, decimals = 1, fallback = 0) {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0
    ? Number(val.toFixed(decimals))
    : fallback;
}

export function createDefaultStats() {
  return {
    totalScore: 0,
    bestCombo: 0,
    totalSwitches: 0,
    totalClutchTimings: 0,
    stagesClearedCount: 0,
    totalPlaySeconds: 0,
  };
}

function sanitizeStats(raw, bestScores = {}, completedCount = 0) {
  const defaults = createDefaultStats();
  const sumBest = Object.values(bestScores).reduce((acc, s) => acc + nonNegInt(s, 0), 0);
  if (!raw || typeof raw !== 'object') {
    return {
      ...defaults,
      totalScore: sumBest,
      stagesClearedCount: completedCount,
    };
  }
  return {
    totalScore: Math.max(sumBest, nonNegInt(raw.totalScore, 0)),
    bestCombo: nonNegInt(raw.bestCombo, 0),
    totalSwitches: nonNegInt(raw.totalSwitches, 0),
    totalClutchTimings: nonNegInt(raw.totalClutchTimings, 0),
    stagesClearedCount: Math.max(completedCount, nonNegInt(raw.stagesClearedCount, 0)),
    totalPlaySeconds: nonNegNum(raw.totalPlaySeconds, 1, 0),
  };
}

export function createDefaultUserPrefs() {
  return {
    schemaVersion: PREFS_SCHEMA_VERSION,
    reducedMotion: false,
    showHints: true,
    rotorSpeedMultiplier: 1.0,
    graphicsQuality: 'high',
  };
}

function sanitizeUserPrefs(raw) {
  const defaults = createDefaultUserPrefs();
  if (!raw || typeof raw !== 'object') return defaults;

  const speed = Number(raw.rotorSpeedMultiplier);
  const validSpeed = ROTOR_SPEED_PRESETS.find((p) => Math.abs(p - speed) < 0.05);
  const quality = GRAPHICS_QUALITIES.includes(raw.graphicsQuality)
    ? raw.graphicsQuality
    : defaults.graphicsQuality;

  return {
    schemaVersion: PREFS_SCHEMA_VERSION,
    reducedMotion: typeof raw.reducedMotion === 'boolean' ? raw.reducedMotion : defaults.reducedMotion,
    showHints: typeof raw.showHints === 'boolean' ? raw.showHints : defaults.showHints,
    rotorSpeedMultiplier: validSpeed ?? defaults.rotorSpeedMultiplier,
    graphicsQuality: quality,
  };
}

export function loadUserPrefs(storage = getSafeStorage()) {
  const defaults = createDefaultUserPrefs();
  if (!storage) return defaults;
  try {
    const rawText = storage.getItem(PREFS_STORAGE_KEY);
    if (!rawText) return defaults;
    return sanitizeUserPrefs(JSON.parse(rawText));
  } catch {
    return defaults;
  }
}

export function saveUserPrefs(prefs, storage = getSafeStorage()) {
  const clean = sanitizeUserPrefs(prefs);
  if (!storage) return clean;
  try {
    storage.setItem(PREFS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage write errors
  }
  return clean;
}

export function clearUserPrefs(storage = getSafeStorage()) {
  const fresh = createDefaultUserPrefs();
  if (!storage) return fresh;
  try {
    storage.removeItem(PREFS_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
  return fresh;
}

export function createDefaultAudioPrefs() {
  return {
    schemaVersion: PREFS_SCHEMA_VERSION,
    muted: false,
    musicVolume: 0.65,
    sfxVolume: 0.85,
  };
}

function clampUnit(val, fallback) {
  return typeof val === 'number' && Number.isFinite(val)
    ? Math.max(0, Math.min(1, Number(val.toFixed(2))))
    : fallback;
}

export function loadAudioPrefs(storage = getSafeStorage()) {
  const defaults = createDefaultAudioPrefs();
  if (!storage) return defaults;
  try {
    const rawText = storage.getItem(AUDIO_STORAGE_KEY);
    if (!rawText) return defaults;
    const raw = JSON.parse(rawText);
    if (!raw || typeof raw !== 'object') return defaults;
    return {
      schemaVersion: PREFS_SCHEMA_VERSION,
      muted: Boolean(raw.muted),
      musicVolume: clampUnit(raw.musicVolume, defaults.musicVolume),
      sfxVolume: clampUnit(raw.sfxVolume, defaults.sfxVolume),
    };
  } catch {
    return defaults;
  }
}

export function saveAudioPrefs(prefs, storage = getSafeStorage()) {
  const defaults = createDefaultAudioPrefs();
  const clean = {
    schemaVersion: PREFS_SCHEMA_VERSION,
    muted: Boolean(prefs?.muted),
    musicVolume: clampUnit(prefs?.musicVolume, defaults.musicVolume),
    sfxVolume: clampUnit(prefs?.sfxVolume, defaults.sfxVolume),
  };
  if (!storage) return clean;
  try {
    storage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage write errors
  }
  return clean;
}

export function createDefaultProgress() {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    unlockedLevelId: 1,
    selectedLevelId: 1,
    completedLevelIds: [],
    bestScores: {},
    bestTimes: {},
    tutorialCompleted: false,
    stats: createDefaultStats(),
    updatedAt: 0,
  };
}

export function sanitizeProgress(raw, maxLevels = 8) {
  const fallback = createDefaultProgress();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...fallback, recoveredFromCorruption: true };
  }

  const version = Number.isInteger(raw.schemaVersion) ? raw.schemaVersion : 1;
  if (version > SAVE_SCHEMA_VERSION || version < 1) {
    return { ...fallback, recoveredFromCorruption: true };
  }

  const unlocked = Number.isInteger(raw.unlockedLevelId)
    ? Math.max(1, Math.min(maxLevels, raw.unlockedLevelId))
    : 1;

  const completedSet = new Set();
  if (Array.isArray(raw.completedLevelIds)) {
    for (const id of raw.completedLevelIds) {
      if (Number.isInteger(id) && id >= 1 && id <= maxLevels) {
        completedSet.add(id);
      }
    }
  }

  // Ensure any stage following a completed stage is unlocked
  let highestFromCompleted = 1;
  for (const id of completedSet) {
    highestFromCompleted = Math.max(highestFromCompleted, Math.min(maxLevels, id + 1));
  }
  const effectiveUnlocked = Math.max(unlocked, highestFromCompleted);

  const selectedRaw = Number.isInteger(raw.selectedLevelId)
    ? raw.selectedLevelId
    : effectiveUnlocked;
  const selectedLevelId = Math.max(1, Math.min(effectiveUnlocked, selectedRaw));

  const bestScores = {};
  if (raw.bestScores && typeof raw.bestScores === 'object' && !Array.isArray(raw.bestScores)) {
    for (const [k, v] of Object.entries(raw.bestScores)) {
      const id = Number(k);
      if (
        Number.isInteger(id) &&
        id >= 1 &&
        id <= maxLevels &&
        typeof v === 'number' &&
        Number.isFinite(v) &&
        v >= 0
      ) {
        bestScores[id] = Math.floor(v);
      }
    }
  }

  const bestTimes = {};
  if (raw.bestTimes && typeof raw.bestTimes === 'object' && !Array.isArray(raw.bestTimes)) {
    for (const [k, v] of Object.entries(raw.bestTimes)) {
      const id = Number(k);
      if (
        Number.isInteger(id) &&
        id >= 1 &&
        id <= maxLevels &&
        typeof v === 'number' &&
        Number.isFinite(v) &&
        v >= 0
      ) {
        bestTimes[id] = Number(v.toFixed(1));
      }
    }
  }

  const tutorialCompleted =
    typeof raw.tutorialCompleted === 'boolean'
      ? raw.tutorialCompleted
      : completedSet.has(1);

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    unlockedLevelId: effectiveUnlocked,
    selectedLevelId,
    completedLevelIds: Array.from(completedSet).sort((a, b) => a - b),
    bestScores,
    bestTimes,
    tutorialCompleted,
    stats: sanitizeStats(raw.stats, bestScores, completedSet.size),
    updatedAt: nonNegInt(raw.updatedAt, 0),
  };
}

export function loadProgress(maxLevels = 8, storage = getSafeStorage()) {
  if (!storage) return createDefaultProgress();
  try {
    const rawText = storage.getItem(STORAGE_KEY);
    if (!rawText) return createDefaultProgress();
    const parsed = JSON.parse(rawText);
    const clean = sanitizeProgress(parsed, maxLevels);
    // Migrate v1 saves automatically on clean read
    if (!clean.recoveredFromCorruption && parsed?.schemaVersion !== SAVE_SCHEMA_VERSION) {
      saveProgress(clean, maxLevels, storage);
    }
    return clean;
  } catch {
    return { ...createDefaultProgress(), recoveredFromCorruption: true };
  }
}

export function saveProgress(progress, maxLevels = 8, storage = getSafeStorage()) {
  const clean = sanitizeProgress(
    {
      ...progress,
      schemaVersion: SAVE_SCHEMA_VERSION,
      updatedAt: Date.now(),
    },
    maxLevels
  );
  delete clean.recoveredFromCorruption;

  if (!storage) return clean;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore quota / privacy mode write errors
  }
  return clean;
}

export function clearProgress(storage = getSafeStorage()) {
  const fresh = createDefaultProgress();
  clearActiveSession(storage);
  if (!storage) return fresh;
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
  return fresh;
}

/**
 * Validate and sanitize an in-progress stage checkpoint against the target level's
 * node & junction topology so corrupted node coordinates can never break restore.
 */
export function sanitizeActiveSession(raw, levels, unlockedLevelId = 1) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.schemaVersion !== undefined && raw.schemaVersion !== SESSION_SCHEMA_VERSION) {
    return null;
  }

  const levelId = raw.levelId;
  if (!Number.isInteger(levelId) || levelId < 1 || levelId > unlockedLevelId) {
    return null;
  }
  const levelDef = Array.isArray(levels) ? levels.find((l) => l.id === levelId) : null;
  if (!levelDef) return null;

  const validJunctionIds = new Set(levelDef.junctions.map((j) => j.id));
  const usedJunctions = new Set();
  const nodeJunctions = {};

  if (!raw.nodeJunctions || typeof raw.nodeJunctions !== 'object') return null;
  for (const nodeDef of levelDef.nodes) {
    const jId = raw.nodeJunctions[nodeDef.id];
    if (typeof jId !== 'string' || !validJunctionIds.has(jId) || usedJunctions.has(jId)) {
      return null;
    }
    usedJunctions.add(jId);
    nodeJunctions[nodeDef.id] = jId;
  }

  const lives = Number.isInteger(raw.lives)
    ? Math.max(1, Math.min(SIM_CONFIG.MAX_LIVES, raw.lives))
    : SIM_CONFIG.MAX_LIVES;

  const targetFlow = levelDef.targetFlowSeconds || 10;
  const flowProgressSeconds = Math.max(
    0,
    Math.min(targetFlow * 0.96, nonNegNum(raw.flowProgressSeconds, 3, 0))
  );

  return {
    schemaVersion: SESSION_SCHEMA_VERSION,
    levelId,
    score: nonNegInt(raw.score, 0),
    lives,
    stability: Math.max(1, Math.min(100, nonNegNum(raw.stability, 2, 100))),
    flowProgressSeconds,
    stageTimerSeconds: nonNegNum(raw.stageTimerSeconds, 2, 0),
    beatClockSeconds: nonNegNum(raw.beatClockSeconds, 3, 0),
    comboStreak: nonNegInt(raw.comboStreak, 0),
    bestCombo: nonNegInt(raw.bestCombo, 0),
    successfulSwitches: nonNegInt(raw.successfulSwitches, 0),
    clutchTimings: nonNegInt(raw.clutchTimings, 0),
    nodeJunctions,
    savedAt: nonNegInt(raw.savedAt, Date.now()),
  };
}

export function loadActiveSession(levels, unlockedLevelId = 1, storage = getSafeStorage()) {
  if (!storage) return null;
  try {
    const rawText = storage.getItem(SESSION_STORAGE_KEY);
    if (!rawText) return null;
    const parsed = JSON.parse(rawText);
    const clean = sanitizeActiveSession(parsed, levels, unlockedLevelId);
    if (!clean) {
      clearActiveSession(storage);
    }
    return clean;
  } catch {
    clearActiveSession(storage);
    return null;
  }
}

export function saveActiveSession(session, levels, unlockedLevelId = 1, storage = getSafeStorage()) {
  const clean = sanitizeActiveSession(
    { ...session, schemaVersion: SESSION_SCHEMA_VERSION, savedAt: Date.now() },
    levels,
    unlockedLevelId
  );
  if (!clean) return null;
  if (!storage) return clean;
  try {
    storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage write errors
  }
  return clean;
}

export function clearActiveSession(storage = getSafeStorage()) {
  if (!storage) return;
  try {
    storage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

function getSafeStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Access denied in restricted contexts
  }
  return null;
}
