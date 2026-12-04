/**
 * Centralized game configuration, state machine constants, and visual tokens
 * mirrored for Canvas rendering.
 */

export const GAME_STATES = Object.freeze({
  MENU: 'MENU',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  LEVEL_COMPLETE: 'LEVEL_COMPLETE',
  GAME_OVER: 'GAME_OVER',
});

export const CHARGE = Object.freeze({
  POSITIVE: '+',
  NEGATIVE: '-',
});

export const STAGE_METRICS = Object.freeze({
  WIDTH: 1200,
  HEIGHT: 720,
  MARGIN_X: 90,
  MARGIN_Y: 84,
});

export const SIM_CONFIG = Object.freeze({
  MAX_DT: 0.05,
  ROTOR_LERP_RATE: 14,
  ROTOR_SPEED_SMOOTHING: 8,
  NODE_TRANSIT_SECONDS: 0.28,
  MAX_LIVES: 3,
  FAULT_STABILITY_DRAIN: 42,
  BROKEN_CIRCUIT_STABILITY_DRAIN: 18,
  CRITICAL_OUTAGE_GAME_OVER_SECONDS: 6.5,
  FLOW_STABILITY_REGEN: 10,
  DAMPENER_TAP_STABILITY_PENALTY: 35,
  ROTOR_COLLISION_STABILITY_PENALTY: 28,
  OVERLAP_STABILITY_PENALTY: 25,
  INVALID_MOVE_STABILITY_PENALTY: 8,
  NODE_COLLISION_COOLDOWN: 0.55,
  NODE_REWARD_COOLDOWN: 1.15,
  LIFE_LOSS_GRACE_SECONDS: 1.25,
  RULE_VIOLATION_SCORE_PENALTY: 15,
  INVALID_MOVE_SCORE_PENALTY: 10,
  ROTOR_INDEX_SCORE: 25,
  TIMING_RHYTHM_BONUS_STEP: 10,
  TIMING_CLUTCH_BONUS_SCORE: 50,
  TIMING_CLUTCH_STABILITY_GAIN: 6,
  STAGE_CLEAR_LIFE_BONUS: 100,
  FLOW_SCORE_PER_SEC: 14,
});

export const ROTOR_SPEED_PRESETS = Object.freeze([0.75, 1.0, 1.25, 1.5]);

export const GRAPHICS_QUALITIES = Object.freeze(['high', 'medium', 'low']);

export const PALETTE = Object.freeze({
  bgAmphitheater: '#0b0e14',
  bgStage: '#121722',
  amphitheaterArc: 'rgba(238, 229, 212, 0.055)',
  amphitheaterRib: 'rgba(234, 179, 84, 0.08)',
  rosewood: '#5e291f',
  rosewoodHighlight: '#9e4b3a',
  railBase: '#2a3345',
  railBrass: '#c99342',
  railActiveCyan: '#4cd4c8',
  railFaultCoral: '#ef6461',
  rotorBody: '#1b2231',
  rotorRim: '#d7a44f',
  chargePos: '#eab354',
  chargePosGlow: 'rgba(234, 179, 84, 0.35)',
  chargeNeg: '#4cd4c8',
  chargeNegGlow: 'rgba(76, 212, 200, 0.35)',
  dampenerBody: '#6454d6',
  dampenerGlow: 'rgba(139, 122, 232, 0.3)',
  textPrimary: '#f5f0e6',
  textSecondary: '#adb6c8',
  emerald: '#52d18a',
});
