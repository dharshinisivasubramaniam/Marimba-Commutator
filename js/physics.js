import { SIM_CONFIG } from './config.js';
import {
  evaluateDcContinuity,
  evaluateRailAssignments,
  updateDampenerCollisions,
} from './collision.js';

const TWO_PI = Math.PI * 2;

/**
 * Compute average rotor RPM display metric from active rotors.
 */
export function computeRotorRpm(level) {
  if (!level || level.rotors.length === 0) return 0;
  let totalRadPerSec = 0;
  for (const rotor of level.rotors) {
    totalRadPerSec += Math.abs(rotor.autoSpinSpeed);
  }
  const avg = totalRadPerSec / level.rotors.length;
  return avg > 0 ? Math.max(6, Math.round(((avg * 60) / TWO_PI) * 10)) : 0;
}

/**
 * Advance ambient menu preview kinematics without draining stability or lives.
 */
export function stepMenuPhysics(stateManager, level, dt) {
  const rate = stateManager.reducedMotion ? 0.25 : 0.65;
  stateManager.ambientSeconds += dt * rate;
  stateManager.anyRotorDampened = updateDampenerCollisions(level, stateManager.ambientSeconds);
  const fault = evaluateRailAssignments(level);
  const continuity = evaluateDcContinuity(level, fault);
  stateManager.flowPercent = Math.round(continuity.ratio * 100);
  stateManager.rotorRpm = computeRotorRpm(level);
}

/**
 * Advance delta-time gameplay physics:
 * - Frame-rate-independent rotor spin & target angle interpolation
 * - Sweeping acoustic dampener kinematics & overlap checks
 * - Rail charge collision detection & DC flow integration
 */
export function stepPlayingPhysics(stateManager, level, dt) {
  stateManager.ambientSeconds += dt;
  stateManager.stageTimerSeconds += dt;

  // Frame-rate-independent exponential smoothing factor
  const lerpAlpha = 1 - Math.exp(-SIM_CONFIG.ROTOR_LERP_RATE * dt);

  for (const rotor of level.rotors) {
    if (rotor.autoSpinSpeed !== 0) {
      const drift = rotor.autoSpinSpeed * dt;
      rotor.targetAngle += drift;
      rotor.angle += drift;
    }
    rotor.angle += (rotor.targetAngle - rotor.angle) * lerpAlpha;
  }

  stateManager.anyRotorDampened = updateDampenerCollisions(level, stateManager.ambientSeconds);
  const fault = evaluateRailAssignments(level);
  stateManager.activeFault = fault.hasFault ? fault : null;

  const continuity = evaluateDcContinuity(level, fault);
  stateManager.rotorRpm = computeRotorRpm(level);

  if (fault.hasFault) {
    stateManager.stability = Math.max(
      0,
      stateManager.stability - SIM_CONFIG.FAULT_STABILITY_DRAIN * dt
    );
    stateManager.flowPercent = Math.min(
      100,
      Math.round((stateManager.flowProgressSeconds / Math.max(1, level.targetFlowSeconds)) * 100)
    );

    if (stateManager.stability <= 0) {
      stateManager.lives = Math.max(0, stateManager.lives - 1);
      stateManager.comboStreak = 0;

      if (stateManager.lives <= 0) {
        const chargeName = fault.charge === '+' ? 'positive' : 'negative';
        return {
          event: 'GAME_OVER',
          reason: `Two ${chargeName} nodes occupied ${fault.railLabel}.`,
        };
      }

      stateManager.stability = 100;
      return {
        event: 'LIFE_LOST',
        fault,
        lives: stateManager.lives,
      };
    }

    return { event: 'FAULT_ACTIVE', fault };
  }

  if (continuity.isFlowing) {
    stateManager.stability = Math.min(
      100,
      stateManager.stability + SIM_CONFIG.FLOW_STABILITY_REGEN * dt
    );

    const flowGain = dt * (0.65 + 0.35 * continuity.ratio);
    stateManager.flowProgressSeconds = Math.min(
      level.targetFlowSeconds,
      stateManager.flowProgressSeconds + flowGain
    );
    stateManager.flowPercent = Math.min(
      100,
      Math.round((stateManager.flowProgressSeconds / Math.max(1, level.targetFlowSeconds)) * 100)
    );

    stateManager.scoreRemainder += dt * SIM_CONFIG.FLOW_SCORE_PER_SEC * continuity.ratio;
    if (stateManager.scoreRemainder >= 1) {
      const whole = Math.floor(stateManager.scoreRemainder);
      stateManager.score += whole;
      stateManager.scoreRemainder -= whole;
    }

    if (stateManager.flowProgressSeconds >= level.targetFlowSeconds) {
      stateManager.flowPercent = 100;
      return { event: 'LEVEL_COMPLETE' };
    }
  }

  return { event: 'TICK' };
}

/**
 * Apply a player rotor tap during PLAYING state, validating against acoustic dampeners.
 */
export function applyRotorTapPhysics(stateManager, rotor) {
  if (rotor.isDampened) {
    stateManager.comboStreak = 0;
    stateManager.stability = Math.max(
      0,
      stateManager.stability - SIM_CONFIG.DAMPENER_TAP_STABILITY_PENALTY
    );

    if (stateManager.stability <= 0) {
      stateManager.lives = Math.max(0, stateManager.lives - 1);
      if (stateManager.lives <= 0) {
        return {
          event: 'GAME_OVER',
          reason: `Acoustic dampener lockout on ${rotor.label} drained final resonance life.`,
        };
      }
      stateManager.stability = 100;
      return {
        event: 'DAMPENER_LIFE_LOST',
        rotor,
        lives: stateManager.lives,
      };
    }

    return { event: 'DAMPENER_BLOCKED', rotor };
  }

  const stepAngle = TWO_PI / rotor.steps;
  rotor.stepIndex = (rotor.stepIndex + 1) % rotor.steps;
  rotor.targetAngle += stepAngle;
  stateManager.comboStreak += 1;
  stateManager.score += SIM_CONFIG.ROTOR_INDEX_SCORE;

  return { event: 'ROTOR_INDEXED', rotor };
}
