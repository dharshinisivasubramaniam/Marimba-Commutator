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
  SAME_CHARGE_GRACE_SECONDS: 0.35,
  FAULT_STABILITY_DRAIN: 38,
  FLOW_STABILITY_REGEN: 8,
});

export const PALETTE = Object.freeze({
  bgAmphitheater: '#0e1015',
  bgStage: '#141821',
  amphitheaterArc: 'rgba(232, 224, 208, 0.055)',
  amphitheaterRib: 'rgba(232, 176, 86, 0.08)',
  rosewood: '#6f3227',
  rosewoodHighlight: '#9e4b3a',
  railBase: '#2a3345',
  railBrass: '#c99342',
  railActiveCyan: '#4cd4c8',
  railFaultCoral: '#ef6461',
  rotorBody: '#1e2534',
  rotorRim: '#d7a44f',
  chargePos: '#f0b354',
  chargePosGlow: 'rgba(240, 179, 84, 0.35)',
  chargeNeg: '#4cd4c8',
  chargeNegGlow: 'rgba(76, 212, 200, 0.35)',
  dampenerBody: '#5d4ec4',
  dampenerGlow: 'rgba(139, 122, 232, 0.32)',
  textPrimary: '#f4efe6',
  textSecondary: '#a9b1c2',
  emerald: '#52d18a',
});
