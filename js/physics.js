import { SIM_CONFIG } from './config.js';
import {
  checkNodeOverlapCollision,
  checkNodeRotorCollision,
  findActiveDampenerAtNode,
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
 * Deduplicate collision events using per-hazard cooldown keys.
 */
function canTriggerCollision(level, key) {
  if (!level.collisionCooldowns) return true;
  return (level.collisionCooldowns.get(key) || 0) <= 0;
}

function markCollisionCooldown(level, key, duration = SIM_CONFIG.NODE_COLLISION_COOLDOWN) {
  if (!level.collisionCooldowns) return;
  level.collisionCooldowns.set(key, duration);
}

function tickCollisionCooldowns(level, dt) {
  if (!level.collisionCooldowns) return;
  for (const [key, remaining] of level.collisionCooldowns.entries()) {
    const next = remaining - dt;
    if (next <= 0) {
      level.collisionCooldowns.delete(key);
    } else {
      level.collisionCooldowns.set(key, next);
    }
  }
}

/**
 * Apply an atomic rule-violation penalty to score, stability, and lives,
 * honoring post-life-loss grace periods to prevent repeated penalties.
 */
function applyRulePenalty(stateManager, stabilityDrain, scorePenalty, gameOverReason) {
  stateManager.comboStreak = 0;
  if (scorePenalty > 0) {
    stateManager.score = Math.max(0, stateManager.score - scorePenalty);
  }

  if (stateManager.lifeGraceSeconds > 0) {
    return { lifeLost: false, gameOver: false, graceBlocked: true };
  }

  stateManager.stability = Math.max(0, stateManager.stability - stabilityDrain);
  if (stateManager.stability <= 0) {
    stateManager.lives = Math.max(0, stateManager.lives - 1);
    if (stateManager.lives <= 0) {
      return { lifeLost: true, gameOver: true, reason: gameOverReason };
    }
    stateManager.stability = 100;
    stateManager.lifeGraceSeconds = SIM_CONFIG.LIFE_LOSS_GRACE_SECONDS;
    return { lifeLost: true, gameOver: false, lives: stateManager.lives };
  }

  return { lifeLost: false, gameOver: false };
}

/**
 * Safely revert a colliding moving node back to its origin junction.
 */
function deflectNodeToOrigin(level, node, stateManager = null) {
  const impactX = node.x;
  const impactY = node.y;
  node.isMoving = false;
  node.moveProgress = 1;
  node.junctionId = node.fromJunctionId;
  node.targetX = node.fromX;
  node.targetY = node.fromY;
  node.x = node.fromX;
  node.y = node.fromY;
  node.rejectTimer = 0.42;
  node.hitCooldown = SIM_CONFIG.NODE_COLLISION_COOLDOWN;

  spawnInteractionEffect(level, {
    x: impactX,
    y: impactY,
    toX: node.fromX,
    toY: node.fromY,
    kind: 'collision',
  });
  spawnParticles(level, {
    x: impactX,
    y: impactY,
    kind: 'collision',
    count: 12,
    reducedMotion: Boolean(stateManager?.reducedMotion),
    graphicsQuality: stateManager?.graphicsQuality || 'high',
  });
}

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

  if (stateManager.lifeGraceSeconds > 0) {
    stateManager.lifeGraceSeconds = Math.max(0, stateManager.lifeGraceSeconds - dt);
  }
  tickCollisionCooldowns(level, dt);

  // 1. Update rotor & dampener kinematics first so collision detection uses current positions
  updateRotors(level, stateManager.ambientSeconds, stateManager.rotorSpeedMultiplier, dt);
  const dampState = updateDampenerCollisions(level, stateManager.beatClockSeconds);
  stateManager.anyRotorDampened = dampState.anyNodeDampened;
  stateManager.anyDampenerActive = dampState.anyActive;
  stateManager.anyDampenerTelegraphing = dampState.anyTelegraphing;

  // 2. Advance timed node transit & resolve sprite collisions (at most 1 penalty event per frame)
  let frameCollisionOutcome = null;

  for (const node of level.nodes) {
    if (node.rejectTimer > 0) {
      node.rejectTimer = Math.max(0, node.rejectTimer - dt);
    }
    if (node.hitCooldown > 0) {
      node.hitCooldown = Math.max(0, node.hitCooldown - dt);
    }
    if (node.rewardCooldown > 0) {
      node.rewardCooldown = Math.max(0, node.rewardCooldown - dt);
    }

    if (!node.isMoving) continue;

    node.moveProgress = Math.min(
      1,
      node.moveProgress + dt / Math.max(0.08, node.transitDuration)
    );
    const eased = smoothstep(node.moveProgress);
    node.x = node.fromX + (node.targetX - node.fromX) * eased;
    node.y = node.fromY + (node.targetY - node.fromY) * eased;

    // Check simultaneous hazards cleanly: Rotor -> Node Overlap -> Active Dampener
    const nodeReady = node.hitCooldown <= 0;
    const hitRotor = checkNodeRotorCollision(node, level.rotors);
    const overlapNode = !hitRotor ? checkNodeOverlapCollision(node, level.nodes) : null;
    const activeDamp =
      !hitRotor && !overlapNode ? findActiveDampenerAtNode(node, level) : null;

    if (hitRotor) {
      const key = `rotor:${hitRotor.id}:${node.id}`;
      hitRotor.collisionTimer = 0.42;
      deflectNodeToOrigin(level, node, stateManager);

      if (!frameCollisionOutcome && nodeReady && canTriggerCollision(level, key)) {
        markCollisionCooldown(level, key);
        const pen = applyRulePenalty(
          stateManager,
          SIM_CONFIG.ROTOR_COLLISION_STABILITY_PENALTY,
          SIM_CONFIG.RULE_VIOLATION_SCORE_PENALTY,
          `Rotor ${hitRotor.label} impact drained final resonance life.`
        );
        if (pen.gameOver) {
          frameCollisionOutcome = { event: 'GAME_OVER', reason: pen.reason };
        } else if (pen.lifeLost) {
          frameCollisionOutcome = {
            event: 'ROTOR_COLLISION_LIFE_LOST',
            rotor: hitRotor,
            lives: pen.lives,
          };
        } else {
          frameCollisionOutcome = { event: 'ROTOR_COLLISION', rotor: hitRotor, node };
        }
      }
    } else if (overlapNode) {
      const key = `overlap:${[node.id, overlapNode.id].sort().join(':')}`;
      overlapNode.rejectTimer = 0.3;
      deflectNodeToOrigin(level, node, stateManager);

      if (!frameCollisionOutcome && nodeReady && canTriggerCollision(level, key)) {
        markCollisionCooldown(level, key);
        const pen = applyRulePenalty(
          stateManager,
          SIM_CONFIG.OVERLAP_STABILITY_PENALTY,
          SIM_CONFIG.RULE_VIOLATION_SCORE_PENALTY,
          'Node overlap collision drained final resonance life.'
        );
        if (pen.gameOver) {
          frameCollisionOutcome = { event: 'GAME_OVER', reason: pen.reason };
        } else {
          frameCollisionOutcome = {
            event: 'NODE_OVERLAP',
            node,
            other: overlapNode,
            lifeLost: pen.lifeLost,
            lives: pen.lives,
          };
        }
      }
    } else if (activeDamp) {
      const key = `damp-transit:${activeDamp.id}:${node.id}`;
      deflectNodeToOrigin(level, node, stateManager);

      if (!frameCollisionOutcome && nodeReady && canTriggerCollision(level, key)) {
        markCollisionCooldown(level, key);
        const pen = applyRulePenalty(
          stateManager,
          SIM_CONFIG.DAMPENER_TAP_STABILITY_PENALTY * 0.7,
          SIM_CONFIG.RULE_VIOLATION_SCORE_PENALTY,
          'Active acoustic dampener deflected switching node.'
        );
        if (pen.gameOver) {
          frameCollisionOutcome = { event: 'GAME_OVER', reason: pen.reason };
        } else {
          frameCollisionOutcome = {
            event: 'DAMPENER_DEFLECT',
            node,
            lifeLost: pen.lifeLost,
            lives: pen.lives,
          };
        }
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

  for (const bar of level.malletBars) {
    if (bar.strikeTimer > 0) {
      bar.strikeTimer = Math.max(0, bar.strikeTimer - dt);
    }
  }

  tickVisualEffects(level, dt);

  // 3. Re-evaluate rail occupancy & circuit flow after any deflections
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
    const overlapAtTarget = checkNodeOverlapCollision(
      { id: node.id, junctionId: targetJ.id, x: targetJ.x, y: targetJ.y },
      level.nodes
    );
    return blockedRotor || blockedDamp || Boolean(overlapAtTarget);
  });

  if (frameCollisionOutcome) {
    return frameCollisionOutcome;
  }

  // 5. Continuous circuit rule enforcement (Short Circuit / Broken Circuit / Flow)
  if (circuit.status === CIRCUIT_STATUS.SHORT && fault.primaryFault) {
    stateManager.criticalOutageSeconds += dt;
    if (stateManager.criticalOutageSeconds >= SIM_CONFIG.CRITICAL_OUTAGE_GAME_OVER_SECONDS) {
      return {
        event: 'GAME_OVER',
        reason: `Critical DC short circuit on ${fault.primaryFault.railLabel} exceeded recovery time.`,
      };
    }

    const pen = applyRulePenalty(
      stateManager,
      SIM_CONFIG.FAULT_STABILITY_DRAIN * dt,
      0,
      `Same-charge (${fault.primaryFault.charge}) short on ${fault.primaryFault.railLabel}.`
    );
    if (pen.gameOver) {
      return { event: 'GAME_OVER', reason: pen.reason };
    }
    if (pen.lifeLost) {
      return { event: 'LIFE_LOST', fault: fault.primaryFault, lives: pen.lives };
    }
    return { event: 'FAULT_ACTIVE', fault: fault.primaryFault };
  }

  if (circuit.status === CIRCUIT_STATUS.OPEN) {
    stateManager.criticalOutageSeconds += dt;
    if (stateManager.criticalOutageSeconds >= SIM_CONFIG.CRITICAL_OUTAGE_GAME_OVER_SECONDS) {
      return {
        event: 'GAME_OVER',
        reason: 'Critical DC blackout — circuit failed to restore continuous flow.',
      };
    }

    const pen = applyRulePenalty(
      stateManager,
      SIM_CONFIG.BROKEN_CIRCUIT_STABILITY_DRAIN * dt,
      0,
      'Broken DC circuit — no continuous + to − path remained.'
    );
    if (pen.gameOver) {
      return { event: 'GAME_OVER', reason: pen.reason };
    }
    if (pen.lifeLost) {
      return { event: 'BROKEN_LIFE_LOST', lives: pen.lives };
    }
    if (prevStatus !== CIRCUIT_STATUS.OPEN) {
      return { event: 'CIRCUIT_BROKEN' };
    }
    return { event: 'CIRCUIT_OPEN_ACTIVE' };
  }

  if (circuit.isFlowing) {
    stateManager.criticalOutageSeconds = 0;
    stateManager.stability = Math.min(
      100,
      stateManager.stability + SIM_CONFIG.FLOW_STABILITY_REGEN * dt
    );

    const obj = level.objective || { targetFlowSeconds: level.targetFlowSeconds };
    const minDcPct = obj.minDcFlowPercent || 0;
    const meetsDcThreshold = circuit.currentPercent >= minDcPct;

    if (meetsDcThreshold) {
      const targetFlow = obj.targetFlowSeconds || level.targetFlowSeconds;
      const flowGain = dt * (0.45 + 0.55 * circuit.currentRatio);
      const nextProgress = Math.min(targetFlow, stateManager.flowProgressSeconds + flowGain);
      stateManager.flowProgressSeconds = stateManager.tutorialHoldSync
        ? Math.min(targetFlow * 0.5, nextProgress)
        : nextProgress;
    }

    stateManager.scoreRemainder += dt * SIM_CONFIG.FLOW_SCORE_PER_SEC * circuit.currentRatio;
    if (stateManager.scoreRemainder >= 1) {
      const whole = Math.floor(stateManager.scoreRemainder);
      stateManager.score += whole;
      stateManager.scoreRemainder -= whole;
    }

    const objectiveEval = evaluateLevelObjective(level, stateManager);
    const rawSync = Math.round(
      (stateManager.flowProgressSeconds / Math.max(1, obj.targetFlowSeconds || level.targetFlowSeconds)) * 100
    );
    stateManager.stageSyncPercent = objectiveEval.allMet ? 100 : Math.min(99, rawSync);

    if (objectiveEval.allMet) {
      stateManager.stageSyncPercent = 100;
      if (!stateManager.levelCompletedAwarded) {
        stateManager.levelCompletedAwarded = true;
        const clearBonus =
          stateManager.lives * SIM_CONFIG.STAGE_CLEAR_LIFE_BONUS +
          Math.round(stateManager.stability);
        stateManager.score += clearBonus;
      }
      return { event: 'LEVEL_COMPLETE' };
    }
  }

  return { event: 'TICK' };
}

/**
 * Execute mallet-controlled node switching with duplicate-penalty protection
 * and immediate DC flow, score, and life updates.
 */
export function attemptNodeSwitch(stateManager, level, node, targetJunctionId) {
  if (!node) return { valid: false, reason: 'No node selected.' };

  if (node.isMoving) {
    return { valid: false, reason: 'Node is currently switching rails.', suppressedPenalty: true };
  }

  if (node.isDampened) {
    node.rejectTimer = 0.35;
    const key = `damp-tap:${node.activeDampenerId || 'any'}:${node.id}`;
    if (!canTriggerCollision(level, key)) {
      return {
        valid: false,
        dampened: true,
        suppressedPenalty: true,
        reason: 'Acoustic dampener active — wait for sweep to clear.',
      };
    }

    markCollisionCooldown(level, key);
    const pen = applyRulePenalty(
      stateManager,
      SIM_CONFIG.DAMPENER_TAP_STABILITY_PENALTY,
      SIM_CONFIG.RULE_VIOLATION_SCORE_PENALTY,
      'Acoustic dampener lockout drained final resonance life.'
    );
    if (pen.gameOver) {
      return { valid: false, gameOver: true, reason: pen.reason };
    }
    if (pen.lifeLost) {
      return {
        valid: false,
        dampened: true,
        lifeLost: true,
        lives: pen.lives,
        reason: `Acoustic dampener active! Lives remaining: ${pen.lives}`,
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

  // Prevent switching onto a junction near an active moving node
  const virtualProbe = { id: node.id, junctionId: targetJunction.id, x: targetJunction.x, y: targetJunction.y };
  const overlapAtTarget = checkNodeOverlapCollision(virtualProbe, level.nodes);
  const targetDampened = isJunctionDampened(targetJunction, level.dampeners);
  const blockedByRotor = isTransitionBlockedByRotor(node, targetJunction, level.rotors);

  const check = validateNodeMove(
    level,
    node,
    targetJunctionId,
    blockedByRotor || targetDampened || Boolean(overlapAtTarget)
  );

  if (!check.valid) {
    node.rejectTimer = 0.35;
    if (targetDampened) {
      const key = `damp-target:${targetJunction.id}:${node.id}`;
      if (!canTriggerCollision(level, key)) {
        return {
          valid: false,
          dampened: true,
          suppressedPenalty: true,
          reason: 'Mistimed — target rail clamped by active dampener!',
        };
      }
      markCollisionCooldown(level, key);
      const pen = applyRulePenalty(
        stateManager,
        SIM_CONFIG.DAMPENER_TAP_STABILITY_PENALTY * 0.6,
        SIM_CONFIG.RULE_VIOLATION_SCORE_PENALTY,
        'Mistimed adjustment into active dampener drained final resonance life.'
      );
      if (pen.gameOver) {
        return { valid: false, gameOver: true, reason: pen.reason };
      }
      if (pen.lifeLost) {
        return {
          valid: false,
          dampened: true,
          lifeLost: true,
          lives: pen.lives,
          reason: `Mistimed dampener entry! Lives remaining: ${pen.lives}`,
        };
      }
      return {
        valid: false,
        dampened: true,
        reason: 'Mistimed — target rail clamped by active dampener!',
      };
    }

    const reason = overlapAtTarget && !blockedByRotor
      ? `Target occupied by ${overlapAtTarget.charge} node.`
      : check.reason;

    if (targetJunctionId !== node.junctionId) {
      const invKey = `invalid:${node.id}:${targetJunctionId}`;
      if (canTriggerCollision(level, invKey)) {
        markCollisionCooldown(level, invKey);
        const pen = applyRulePenalty(
          stateManager,
          SIM_CONFIG.INVALID_MOVE_STABILITY_PENALTY,
          SIM_CONFIG.INVALID_MOVE_SCORE_PENALTY,
          `Invalid rail adjustment (${reason}) drained final resonance life.`
        );
        if (pen.gameOver) {
          return { valid: false, gameOver: true, reason: pen.reason };
        }
        if (pen.lifeLost) {
          return {
            valid: false,
            lifeLost: true,
            lives: pen.lives,
            reason: `${reason} Lives remaining: ${pen.lives}`,
          };
        }
      }
    }
    return { valid: false, reason };
  }

  const clutchWindow =
    Boolean(node.isDampenerTelegraphing) || isJunctionTelegraphing(targetJunction, level.dampeners);

  const prevJunctionId = node.junctionId;
  node.fromJunctionId = prevJunctionId;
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
    spawnParticles(level, {
      x: malletBar.x,
      y: malletBar.y - 12,
      kind: clutchWindow ? 'clutch' : 'mallet',
      count: clutchWindow ? 12 : 8,
      reducedMotion: stateManager.reducedMotion,
      graphicsQuality: stateManager.graphicsQuality,
    });
  }

  const isDuplicatePingPong =
    node.rewardCooldown > 0 && node.lastRewardedFromId === targetJunction.id;
  let totalAdded = 0;

  if (!isDuplicatePingPong) {
    stateManager.comboStreak += 1;
    stateManager.bestCombo = Math.max(stateManager.bestCombo, stateManager.comboStreak);
    stateManager.successfulSwitches += 1;
    if (clutchWindow) {
      stateManager.clutchTimings += 1;
    }
    const rhythmBonus = SIM_CONFIG.TIMING_RHYTHM_BONUS_STEP * Math.min(4, stateManager.comboStreak);
    const clutchBonus = clutchWindow ? SIM_CONFIG.TIMING_CLUTCH_BONUS_SCORE : 0;
    totalAdded = SIM_CONFIG.ROTOR_INDEX_SCORE + rhythmBonus + clutchBonus;
    stateManager.score += totalAdded;
    node.rewardCooldown = SIM_CONFIG.NODE_REWARD_COOLDOWN;
    node.lastRewardedFromId = prevJunctionId;

    if (clutchWindow) {
      stateManager.stability = Math.min(
        100,
        stateManager.stability + SIM_CONFIG.TIMING_CLUTCH_STABILITY_GAIN
      );
    }
  }

  const fault = evaluateRailOccupancy(level);
  const circuit = solveCircuitFlow(level, fault, (ja, jb) =>
    isEdgeCutByRotor(ja, jb, level.rotors)
  );
  applyCircuitStateToManager(stateManager, circuit);

  return {
    valid: true,
    timingTier: clutchWindow && !isDuplicatePingPong ? 'CLUTCH' : 'CLEAN',
    bonusScore: totalAdded,
    rewardSuppressed: isDuplicatePingPong,
    comboStreak: stateManager.comboStreak,
    noteHz: malletBar ? malletBar.noteHz : 329.63,
    node,
    junction: targetJunction,
    circuit,
  };
}

/**
 * Spawn a short-lived visual feedback ripple or collision rebound trail on the Canvas.
 */
export function spawnInteractionEffect(level, { x, y, toX = null, toY = null, kind = 'success' }) {
  if (!level || !level.effects) return;
  const duration = kind === 'collision' ? 0.48 : kind === 'fail' ? 0.36 : 0.42;
  level.effects.push({
    x,
    y,
    toX,
    toY,
    kind,
    startRadius: kind === 'select' ? 14 : 18,
    endRadius: kind === 'collision' ? 54 : kind === 'select' ? 36 : 48,
    duration,
    remaining: duration,
  });
}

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

export const MAX_PARTICLES = 96;

const PARTICLE_PALETTES = Object.freeze({
  mallet: ['#eab354', '#ffd07b', '#52d18a'],
  clutch: ['#ffd07b', '#52d18a', '#83efe5'],
  collision: ['#ef6461', '#ffd07b', '#ff9b85'],
  dampener: ['#8b7ae8', '#c4b8ff', '#a9b1c2'],
});

/**
 * Spawn capped radial particles for mallet strikes, clutch timings,
 * dampener clamps, and collisions without unbounded allocations.
 */
export function spawnParticles(
  level,
  { x, y, kind = 'mallet', count = 10, reducedMotion = false, graphicsQuality = 'high' }
) {
  if (!level || !level.particles || reducedMotion || graphicsQuality === 'low') return;
  const colors = PARTICLE_PALETTES[kind] || PARTICLE_PALETTES.mallet;
  const scaledCount = graphicsQuality === 'medium' ? Math.max(2, Math.ceil(count * 0.5)) : count;
  const n = Math.max(1, Math.min(18, scaledCount));
  const baseSpeed = kind === 'collision' ? 175 : kind === 'clutch' ? 155 : 120;

  for (let i = 0; i < n; i += 1) {
    if (level.particles.length >= MAX_PARTICLES) {
      level.particles.shift();
    }
    const angle = (i / n) * Math.PI * 2 + (i % 2 === 0 ? 0.14 : -0.14);
    const speed = baseSpeed * (0.55 + ((i * 37) % 10) / 14);
    const life = kind === 'collision' ? 0.44 : 0.48;
    level.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - (kind === 'mallet' ? 35 : 0),
      radius: kind === 'clutch' ? 3.2 : 2.6,
      color: colors[i % colors.length],
      life,
      maxLife: life,
    });
  }
}

export function tickVisualEffects(level, dt) {
  if (!level) return;

  if (level.dampeners) {
    for (const damp of level.dampeners) {
      if (damp.clampFlash > 0) {
        damp.clampFlash = Math.max(0, damp.clampFlash - dt * 2.8);
      }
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

  if (level.particles && level.particles.length > 0) {
    const drag = Math.exp(-4.2 * dt);
    let i = 0;
    while (i < level.particles.length) {
      const p = level.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        level.particles[i] = level.particles[level.particles.length - 1];
        level.particles.pop();
        continue;
      }
      p.vx *= drag;
      p.vy *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      i += 1;
    }
  }
}

/**
 * Centralized level objective evaluator shared across all 8 stages.
 */
export function evaluateLevelObjective(level, stateManager) {
  const obj = level.objective || { targetFlowSeconds: level.targetFlowSeconds };
  const targetFlow = obj.targetFlowSeconds || level.targetFlowSeconds;
  const flowDone = stateManager.flowProgressSeconds >= targetFlow;
  const switchesDone = stateManager.successfulSwitches >= (obj.minSwitches || 0);
  const comboDone = stateManager.bestCombo >= (obj.minBestCombo || 0);
  const clutchDone = stateManager.clutchTimings >= (obj.minClutchTimings || 0);

  return {
    allMet: flowDone && switchesDone && comboDone && clutchDone,
    flowDone,
    switchesDone,
    comboDone,
    clutchDone,
  };
}
