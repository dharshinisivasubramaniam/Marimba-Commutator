/**
 * Persistent player progression storage backed by localStorage.
 * Safely serializes unlocked levels, completed stages, best scores, and
 * best completion times with graceful fallback when storage is unavailable.
 */

import { GRAPHICS_QUALITIES, ROTOR_SPEED_PRESETS } from './config.js';

const STORAGE_KEY = 'marimba_commutator_progress_v1';
const AUDIO_STORAGE_KEY = 'marimba_commutator_audio_v1';
const PREFS_STORAGE_KEY = 'marimba_commutator_prefs_v1';

export function createDefaultUserPrefs() {
  return {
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
    unlockedLevelId: 1,
    completedLevelIds: [],
    bestScores: {},
    bestTimes: {},
    tutorialCompleted: false,
  };
}

function sanitizeProgress(raw, maxLevels) {
  const fallback = createDefaultProgress();
  if (!raw || typeof raw !== 'object') return fallback;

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

  // Ensure any level following a completed level is unlocked
  let highestFromCompleted = 1;
  for (const id of completedSet) {
    highestFromCompleted = Math.max(highestFromCompleted, Math.min(maxLevels, id + 1));
  }

  const bestScores = {};
  if (raw.bestScores && typeof raw.bestScores === 'object') {
    for (const [k, v] of Object.entries(raw.bestScores)) {
      const id = Number(k);
      if (Number.isInteger(id) && id >= 1 && id <= maxLevels && typeof v === 'number' && v >= 0) {
        bestScores[id] = Math.floor(v);
      }
    }
  }

  const bestTimes = {};
  if (raw.bestTimes && typeof raw.bestTimes === 'object') {
    for (const [k, v] of Object.entries(raw.bestTimes)) {
      const id = Number(k);
      if (Number.isInteger(id) && id >= 1 && id <= maxLevels && typeof v === 'number' && v >= 0) {
        bestTimes[id] = Number(v.toFixed(1));
      }
    }
  }

  const tutorialCompleted =
    typeof raw.tutorialCompleted === 'boolean'
      ? raw.tutorialCompleted
      : completedSet.has(1);

  return {
    unlockedLevelId: Math.max(unlocked, highestFromCompleted),
    completedLevelIds: Array.from(completedSet).sort((a, b) => a - b),
    bestScores,
    bestTimes,
    tutorialCompleted,
  };
}

export function loadProgress(maxLevels = 8, storage = getSafeStorage()) {
  if (!storage) return createDefaultProgress();
  try {
    const rawText = storage.getItem(STORAGE_KEY);
    if (!rawText) return createDefaultProgress();
    const parsed = JSON.parse(rawText);
    return sanitizeProgress(parsed, maxLevels);
  } catch {
    return createDefaultProgress();
  }
}

export function saveProgress(progress, maxLevels = 8, storage = getSafeStorage()) {
  const clean = sanitizeProgress(progress, maxLevels);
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
  if (!storage) return fresh;
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
  return fresh;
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
