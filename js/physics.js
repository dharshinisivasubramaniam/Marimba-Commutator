import { SIM_CONFIG } from './config.js';
import {
  evaluateDcContinuity,
  isJunctionDampened,
  isTransitionBlockedByRotor,
  updateDampenerCollisions,
} from './collision.js';
import {
  evaluateActiveConnections,
  evaluateRailOccupancy,
  evaluateTargetIndicators,
  validateNodeMove,
} from './network.js';

const TWO_PI = Math.PI * 2;

export function computeRotorRpm(level) {
  if (!level || !level.rotors || level.rotors.length === 0) return 0;
  let total = 0;
  for (const rotor of level.rotors) {
    total += Math.abs(rotor.spinSpeed);
  }
  const avg = total / level.rotors.length;
  return avg > 0 ? Math.max(6, Math.round(((avg * 60) / TWO_PI) * 10)) : 0;
}

export function stepMenuPhysics(stateManager, level, dt) {
  const rate = stateManager.reducedMotion ? 0.25 : 0.65;
  stateManager.ambientSeconds += dt * rate;

  for (const rotor of level.rotors) {
    rotor.angle += rotor.spinSpeed * dt * rate;
  }

  stateManager.anyRotorDampened = updateDampenerCollisions(level, stateManager.ambientSeconds);
  const fault = evaluateRailOccupancy(level);
  const connEval = evaluateActiveConnections(level);
  const continuity = evaluateDcContinuity(level, fault, connEval);

  stateManager.flowPercent = Math.round(continuity.ratio * 100);
  stateManager.rotorRpm = computeRotorRpm(level);
}

export function stepPlayingPhysics(stateManager, level, dt) {
  stateManager.ambientSeconds += dt;
  stateManager.stageTimerSeconds += dt;

  // Smooth node switching motion & feedback timers
  const moveAlpha = 1 - Math.exp(-16 * dt);
  for (const node of level.nodes) {
    node.x += (node.targetX - node.x) * moveAlpha;
    node.y += (node.targetY - node.y) * moveAlpha;
    if (node.rejectTimer > 0) {
      node.rejectTimer = Math.max(0, node.rejectTimer - dt);
    }
  }

  for (const bar of level.malletBars) {
    if (bar.strikeTimer > 0) {
      bar.strikeTimer = Math.max(0, bar.strikeTimer - dt);
    }
  }

  // Rotate obstacle hubs
  for (const rotor of level.rotors) {
    rotor.angle += rotor.spinSpeed * dt;
  }

  // Sweep dampeners & evaluate network state
  stateManager.anyRotorDampened = updateDampenerCollisions(level, stateManager.ambientSeconds);
  const fault = evaluateRailOccupancy(level);
  stateManager.activeFault = fault.primaryFault;
  const connEval = evaluateActiveConnections(level);
  const continuity = evaluateDcContinuity(level, fault, connEval);
  stateManager.rotorRpm = computeRotorRpm(level);

  // Refresh live valid/invalid indicators for currently selected node
  const selectedNode = level.nodes.find((n) => n.id === level.selectedNodeId) || null;
  evaluateTargetIndicators(level, selectedNode, (node, targetJ) => {
    const blockedRotor = isTransitionBlockedByRotor(node, targetJ, level.rotors);
    const blockedDamp = node.isDampened || isJunctionDampened(targetJ, level.dampeners);
    return blockedRotor || blockedDamp;
  });

  if (fault.hasFault && fault.primaryFault) {
    stateManager.stability = Math.max(
      0,
      stateManager.stability - SIM_CONFIG.FAULT_STABILITY_DRAIN * dt
    );
    if (stateManager.stability <= 0) {
      stateManager.lives = Math.max(0, stateManager.lives - 1);
      if (stateManager.lives <= 0) {
        return {
          event: 'GAME_OVER',
          reason: `Same-charge (${fault.primaryFault.charge}) short on ${fault.primaryFault.railLabel}.`,
        };
      }
      stateManager.stability = 100;
      return { event: 'LIFE_LOST', fault: fault.primaryFault, lives: stateManager.lives };
    }
    return { event: 'FAULT_ACTIVE', fault: fault.primaryFault };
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
 * Execute mallet-controlled node switching onto a target junction if valid.
 */
export function attemptNodeSwitch(stateManager, level, node, targetJunctionId) {
  if (!node) return { valid: false, reason: 'No node selected.' };

  if (node.isDampened) {
    node.rejectTimer = 0.35;
    stateManager.comboStreak = 0;
    stateManager.stability = Math.max(
      0,
      stateManager.stability - SIM_CONFIG.DAMPENER_TAP_STABILITY_PENALTY
    );
    if (stateManager.stability <= 0) {
      stateManager.lives = Math.max(0, stateManager.lives - 1);
      if (stateManager.lives <= 0) {
        return {
          valid: false,
          gameOver: true,
          reason: 'Acoustic dampener lockout drained final resonance life.',
        };
      }
      stateManager.stability = 100;
      return {
        valid: false,
        dampened: true,
        lifeLost: true,
        lives: stateManager.lives,
        reason: `Acoustic dampener active! Lives remaining: ${stateManager.lives}`,
      };
    }
    return {
      valid: false,
      dampened: true,
      reason: 'Acoustic dampener active — wait for sweep to clear.',
    };
  }

  const targetJunction = level.junctions.find((j) => j.id === targetJunctionId);
  if (!targetJunction) {
    return { valid: false, reason: 'Invalid rail junction.' };
  }

  const blockedByRotor = isTransitionBlockedByRotor(node, targetJunction, level.rotors);
  const blockedByDampener = isJunctionDampened(targetJunction, level.dampeners);
  const check = validateNodeMove(
    level,
    node,
    targetJunctionId,
    blockedByRotor || blockedByDampener
  );

  if (!check.valid) {
    node.rejectTimer = 0.35;
    return { valid: false, reason: check.reason };
  }

  node.junctionId = targetJunction.id;
  node.targetX = targetJunction.x;
  node.targetY = targetJunction.y;

  const malletBar = level.malletBars.find((b) => b.vRailId === targetJunction.vId);
  if (malletBar) {
    malletBar.strikeTimer = 0.3;
  }

  stateManager.comboStreak += 1;
  stateManager.score += SIM_CONFIG.ROTOR_INDEX_SCORE;

  evaluateRailOccupancy(level);
  evaluateActiveConnections(level);

  return {
    valid: true,
    noteHz: malletBar ? malletBar.noteHz : 329.63,
    node,
    junction: targetJunction,
  };
}
