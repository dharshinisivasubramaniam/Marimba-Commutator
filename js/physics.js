import { SIM_CONFIG } from './config.js';
import {
  checkNodeRotorCollision,
  isEdgeCutByRotor,
  isJunctionDampened,
  isJunctionTelegraphing,
  isTransitionBlockedByRotor,
  updateDampenerCollisions,
} from './collision.js';
import {
  CIRCUIT_STATUS,
  evaluateRailOccupancy,
  evaluateTargetIndicators,
  solveCircuitFlow,
  validateNodeMove,
} from './network.js';

const TWO_PI = Math.PI * 2;

function smoothstep(t) {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped * clamped * (3 - 2 * clamped);
}

/**
 * Compute average effective rotor RPM from active rotors.
 */
export function computeRotorRpm(level, speedMultiplier = 1.0) {
  if (!level || !level.rotors || level.rotors.length === 0) return 0;
  let total = 0;
  for (const rotor of level.rotors) {
    const activeSpeed =
      rotor.currentSpinSpeed !== undefined
        ? Math.abs(rotor.currentSpinSpeed)
        : Math.abs(rotor.spinSpeed * speedMultiplier);
    total += activeSpeed;
  }
  const avg = total / level.rotors.length;
  return avg > 0 ? Math.max(6, Math.round(((avg * 60) / TWO_PI) * 10)) : 0;
}

/**
 * Update rotor angular velocities (with configurable speed multiplier & wave modulation)
 * and advance rotor angles smoothly via delta time.
 */
function updateRotors(level, elapsedSeconds, speedMultiplier, dt) {
  const speedAlpha = 1 - Math.exp(-SIM_CONFIG.ROTOR_SPEED_SMOOTHING * dt);

  for (const rotor of level.rotors) {
    if (rotor.collisionTimer > 0) {
      rotor.collisionTimer = Math.max(0, rotor.collisionTimer - dt);
    }

    const dir = rotor.spinSpeed >= 0 ? 1 : -1;
    const wave =
      rotor.speedWaveAmp && rotor.speedWaveFreq
        ? Math.sin(elapsedSeconds * rotor.speedWaveFreq) * rotor.speedWaveAmp * dir
        : 0;

    rotor.targetSpinSpeed = (rotor.spinSpeed + wave) * speedMultiplier;
    rotor.currentSpinSpeed += (rotor.targetSpinSpeed - rotor.currentSpinSpeed) * speedAlpha;
    rotor.angle += rotor.currentSpinSpeed * dt;
  }
}

function applyCircuitStateToManager(stateManager, circuit) {
  stateManager.circuitStatus = circuit.status;
  stateManager.flowPercent = circuit.currentPercent;
  stateManager.connectedNodes = circuit.connectedNodes;
  stateManager.totalNodes = circuit.totalNodes;
}

export function stepMenuPhysics(stateManager, level, dt) {
  const rate = stateManager.reducedMotion ? 0.25 : 0.65;
  stateManager.ambientSeconds += dt * rate;
  stateManager.beatClockSeconds += dt * rate * stateManager.rotorSpeedMultiplier;

  updateRotors(level, stateManager.ambientSeconds, stateManager.rotorSpeedMultiplier, dt * rate);

  const dampState = updateDampenerCollisions(level, stateManager.beatClockSeconds);
  stateManager.anyRotorDampened = dampState.anyNodeDampened;
  stateManager.anyDampenerActive = dampState.anyActive;
  stateManager.anyDampenerTelegraphing = dampState.anyTelegraphing;
  const fault = evaluateRailOccupancy(level);
  const circuit = solveCircuitFlow(level, fault, (ja, jb) =>
    isEdgeCutByRotor(ja, jb, level.rotors)
  );

  applyCircuitStateToManager(stateManager, circuit);
  stateManager.rotorRpm = computeRotorRpm(level, stateManager.rotorSpeedMultiplier);
}

export function stepPlayingPhysics(stateManager, level, dt) {
  stateManager.ambientSeconds += dt;
  stateManager.stageTimerSeconds += dt;
  stateManager.beatClockSeconds += dt * stateManager.rotorSpeedMultiplier;

  // 1. Update rotor angular physics
  updateRotors(level, stateManager.ambientSeconds, stateManager.rotorSpeedMultiplier, dt);

  // 2. Advance timed node transit & detect mid-transit rotor collisions
  let rotorCollisionOutcome = null;

  for (const node of level.nodes) {
    if (node.rejectTimer > 0) {
      node.rejectTimer = Math.max(0, node.rejectTimer - dt);
    }

    if (node.isMoving) {
      node.moveProgress = Math.min(
        1,
        node.moveProgress + dt / Math.max(0.08, node.transitDuration)
      );
      const eased = smoothstep(node.moveProgress);
      node.x = node.fromX + (node.targetX - node.fromX) * eased;
      node.y = node.fromY + (node.targetY - node.fromY) * eased;

      const hitRotor = checkNodeRotorCollision(node, level.rotors);
      if (hitRotor) {
        hitRotor.collisionTimer = 0.4;
        node.isMoving = false;
        node.moveProgress = 1;
        node.junctionId = node.fromJunctionId;
        node.targetX = node.fromX;
        node.targetY = node.fromY;
        node.x = node.fromX;
        node.y = node.fromY;
        node.rejectTimer = 0.42;

        stateManager.comboStreak = 0;
        stateManager.stability = Math.max(
          0,
          stateManager.stability - SIM_CONFIG.ROTOR_COLLISION_STABILITY_PENALTY
        );

        if (stateManager.stability <= 0) {
          stateManager.lives = Math.max(0, stateManager.lives - 1);
          if (stateManager.lives <= 0) {
            rotorCollisionOutcome = {
              event: 'GAME_OVER',
              reason: `Rotor ${hitRotor.label} impact drained final resonance life.`,
            };
          } else {
            stateManager.stability = 100;
            rotorCollisionOutcome = {
              event: 'ROTOR_COLLISION_LIFE_LOST',
              rotor: hitRotor,
              lives: stateManager.lives,
            };
          }
        } else {
          rotorCollisionOutcome = {
            event: 'ROTOR_COLLISION',
            rotor: hitRotor,
            node,
          };
        }
      } else if (node.moveProgress >= 1) {
        node.isMoving = false;
        node.x = node.targetX;
        node.y = node.targetY;
        node.fromX = node.targetX;
        node.fromY = node.targetY;
        node.fromJunctionId = node.junctionId;
      }
    }
  }

  for (const bar of level.malletBars) {
    if (bar.strikeTimer > 0) {
      bar.strikeTimer = Math.max(0, bar.strikeTimer - dt);
    }
  }

  if (level.effects && level.effects.length > 0) {
    for (let i = level.effects.length - 1; i >= 0; i -= 1) {
      level.effects[i].remaining -= dt;
      if (level.effects[i].remaining <= 0) {
        level.effects.splice(i, 1);
      }
    }
  }

  // 3. Sweep dampeners (synchronized to rotor beat clock) & run circuit solver
  const dampState = updateDampenerCollisions(level, stateManager.beatClockSeconds);
  stateManager.anyRotorDampened = dampState.anyNodeDampened;
  stateManager.anyDampenerActive = dampState.anyActive;
  stateManager.anyDampenerTelegraphing = dampState.anyTelegraphing;
  const fault = evaluateRailOccupancy(level);
  stateManager.activeFault = fault.primaryFault;

  const prevStatus = stateManager.circuitStatus;
  const circuit = solveCircuitFlow(level, fault, (ja, jb) =>
    isEdgeCutByRotor(ja, jb, level.rotors)
  );
  applyCircuitStateToManager(stateManager, circuit);
  stateManager.rotorRpm = computeRotorRpm(level, stateManager.rotorSpeedMultiplier);

  // 4. Refresh live valid/invalid indicators for selected node
  const selectedNode = level.nodes.find((n) => n.id === level.selectedNodeId) || null;
  evaluateTargetIndicators(level, selectedNode, (node, targetJ) => {
    const blockedRotor = isTransitionBlockedByRotor(node, targetJ, level.rotors);
    const blockedDamp = node.isDampened || isJunctionDampened(targetJ, level.dampeners);
    return blockedRotor || blockedDamp;
  });

  if (rotorCollisionOutcome) {
    return rotorCollisionOutcome;
  }

  // Short circuit: two identical charges on the same rail
  if (circuit.status === CIRCUIT_STATUS.SHORT && fault.primaryFault) {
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

  // Broken circuit: zero closed (+) <-> (-) electrical paths
  if (circuit.status === CIRCUIT_STATUS.OPEN) {
    stateManager.stability = Math.max(
      0,
      stateManager.stability - SIM_CONFIG.BROKEN_CIRCUIT_STABILITY_DRAIN * dt
    );
    if (stateManager.stability <= 0) {
      stateManager.lives = Math.max(0, stateManager.lives - 1);
      if (stateManager.lives <= 0) {
        return {
          event: 'GAME_OVER',
          reason: 'Broken DC circuit — no continuous + to − path remained.',
        };
      }
      stateManager.stability = 100;
      return { event: 'BROKEN_LIFE_LOST', lives: stateManager.lives };
    }
    if (prevStatus !== CIRCUIT_STATUS.OPEN) {
      return { event: 'CIRCUIT_BROKEN' };
    }
    return { event: 'CIRCUIT_OPEN_ACTIVE' };
  }

  // Healthy DC flow (FLOWING or PARTIAL)
  if (circuit.isFlowing) {
    stateManager.stability = Math.min(
      100,
      stateManager.stability + SIM_CONFIG.FLOW_STABILITY_REGEN * dt
    );
    const flowGain = dt * (0.45 + 0.55 * circuit.currentRatio);
    stateManager.flowProgressSeconds = Math.min(
      level.targetFlowSeconds,
      stateManager.flowProgressSeconds + flowGain
    );
    stateManager.stageSyncPercent = Math.min(
      100,
      Math.round((stateManager.flowProgressSeconds / Math.max(1, level.targetFlowSeconds)) * 100)
    );

    stateManager.scoreRemainder += dt * SIM_CONFIG.FLOW_SCORE_PER_SEC * circuit.currentRatio;
    if (stateManager.scoreRemainder >= 1) {
      const whole = Math.floor(stateManager.scoreRemainder);
      stateManager.score += whole;
      stateManager.scoreRemainder -= whole;
    }

    if (stateManager.flowProgressSeconds >= level.targetFlowSeconds) {
      stateManager.stageSyncPercent = 100;
      return { event: 'LEVEL_COMPLETE' };
    }
  }

  return { event: 'TICK' };
}

/**
 * Execute mallet-controlled node switching onto a target junction.
 */
export function attemptNodeSwitch(stateManager, level, node, targetJunctionId) {
  if (!node) return { valid: false, reason: 'No node selected.' };

  if (node.isMoving) {
    return { valid: false, reason: 'Node is currently switching rails.' };
  }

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

  const targetDampened = isJunctionDampened(targetJunction, level.dampeners);
  const blockedByRotor = isTransitionBlockedByRotor(node, targetJunction, level.rotors);
  const check = validateNodeMove(
    level,
    node,
    targetJunctionId,
    blockedByRotor || targetDampened
  );

  if (!check.valid) {
    node.rejectTimer = 0.35;
    if (targetDampened) {
      stateManager.comboStreak = 0;
      stateManager.stability = Math.max(
        0,
        stateManager.stability - SIM_CONFIG.DAMPENER_TAP_STABILITY_PENALTY * 0.6
      );
      if (stateManager.stability <= 0) {
        stateManager.lives = Math.max(0, stateManager.lives - 1);
        if (stateManager.lives <= 0) {
          return {
            valid: false,
            gameOver: true,
            reason: 'Mistimed adjustment into active dampener drained final resonance life.',
          };
        }
        stateManager.stability = 100;
        return {
          valid: false,
          dampened: true,
          lifeLost: true,
          lives: stateManager.lives,
          reason: `Mistimed dampener entry! Lives remaining: ${stateManager.lives}`,
        };
      }
      return {
        valid: false,
        dampened: true,
        reason: 'Mistimed — target rail clamped by active dampener!',
      };
    }
    return { valid: false, reason: check.reason };
  }

  const clutchWindow =
    Boolean(node.isDampenerTelegraphing) || isJunctionTelegraphing(targetJunction, level.dampeners);

  node.fromJunctionId = node.junctionId;
  node.fromX = node.x;
  node.fromY = node.y;
  node.junctionId = targetJunction.id;
  node.targetX = targetJunction.x;
  node.targetY = targetJunction.y;
  node.isMoving = true;
  node.moveProgress = 0;
  node.transitDuration =
    SIM_CONFIG.NODE_TRANSIT_SECONDS / Math.max(0.75, stateManager.rotorSpeedMultiplier);

  const malletBar = level.malletBars.find((b) => b.vRailId === targetJunction.vId);
  if (malletBar) {
    malletBar.strikeTimer = 0.3;
  }

  stateManager.comboStreak += 1;
  const rhythmBonus = SIM_CONFIG.TIMING_RHYTHM_BONUS_STEP * Math.min(4, stateManager.comboStreak);
  const clutchBonus = clutchWindow ? SIM_CONFIG.TIMING_CLUTCH_BONUS_SCORE : 0;
  const totalAdded = SIM_CONFIG.ROTOR_INDEX_SCORE + rhythmBonus + clutchBonus;
  stateManager.score += totalAdded;

  if (clutchWindow) {
    stateManager.stability = Math.min(
      100,
      stateManager.stability + SIM_CONFIG.TIMING_CLUTCH_STABILITY_GAIN
    );
  }

  const fault = evaluateRailOccupancy(level);
  const circuit = solveCircuitFlow(level, fault, (ja, jb) =>
    isEdgeCutByRotor(ja, jb, level.rotors)
  );
  applyCircuitStateToManager(stateManager, circuit);

  return {
    valid: true,
    timingTier: clutchWindow ? 'CLUTCH' : 'CLEAN',
    bonusScore: totalAdded,
    comboStreak: stateManager.comboStreak,
    noteHz: malletBar ? malletBar.noteHz : 329.63,
    node,
    junction: targetJunction,
    circuit,
  };
}

/**
 * Spawn a short-lived visual feedback ripple on the Canvas.
 */
export function spawnInteractionEffect(level, { x, y, kind = 'success' }) {
  if (!level || !level.effects) return;
  level.effects.push({
    x,
    y,
    kind,
    startRadius: kind === 'select' ? 14 : 18,
    endRadius: kind === 'select' ? 36 : 48,
    duration: kind === 'fail' ? 0.36 : 0.42,
    remaining: kind === 'fail' ? 0.36 : 0.42,
  });
}

/**
 * Resolve the nearest junction along the cardinal direction (dx, dy).
 */
export function findJunctionInDirection(level, fromJunctionId, dx, dy) {
  const fromJ = level.junctions.find((j) => j.id === fromJunctionId);
  if (!fromJ) return null;

  let best = null;
  let bestDistSq = Infinity;

  for (const j of level.junctions) {
    if (j.id === fromJunctionId) continue;
    const vx = j.x - fromJ.x;
    const vy = j.y - fromJ.y;

    if (dx !== 0) {
      if (Math.abs(vy) > 12 || vx * dx <= 12) continue;
    } else if (dy !== 0) {
      if (Math.abs(vx) > 12 || vy * dy <= 12) continue;
    }

    const dSq = vx * vx + vy * vy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = j;
    }
  }

  return best;
}
