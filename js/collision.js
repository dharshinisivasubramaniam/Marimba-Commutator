/**
 * Collision & circuit rule validation module.
 * Handles spatial hit-testing, rotor-to-rail contact mapping,
 * same-charge rail occupancy detection, and acoustic dampener timing windows.
 */

const TWO_PI = Math.PI * 2;
const CONTACT_ALIGNMENT_THRESHOLD = 0.48; // ~27.5 deg tolerance around vertical rail brushes

/**
 * Normalize an angle into [-PI, PI].
 */
function normalizeAngle(rad) {
  let a = rad % TWO_PI;
  if (a > Math.PI) a -= TWO_PI;
  if (a < -Math.PI) a += TWO_PI;
  return a;
}

/**
 * Hit-test logical stage coordinates against commutator rotors.
 * Adds a generous touch-friendly halo around each rotor.
 */
export function findRotorAtPoint(rotors, point) {
  if (!point) return null;
  for (let i = rotors.length - 1; i >= 0; i -= 1) {
    const rotor = rotors[i];
    const dx = point.x - rotor.x;
    const dy = point.y - rotor.y;
    const hitRadius = rotor.radius + 14;
    if (dx * dx + dy * dy <= hitRadius * hitRadius) {
      return rotor;
    }
  }
  return null;
}

/**
 * Compute world-space coordinates and active rail bindings for each rotor contact.
 * Top vertical brush (-PI/2) aligns with railPair[0]; bottom brush (+PI/2) aligns with railPair[1].
 */
export function evaluateRailAssignments(levelRuntime) {
  const railMap = new Map();
  for (const rail of levelRuntime.rails) {
    rail.activeCharges = [];
    rail.hasFault = false;
    rail.isEnergized = false;
    railMap.set(rail.id, rail);
  }

  for (const rotor of levelRuntime.rotors) {
    const stepAngle = TWO_PI / rotor.steps;
    for (const contact of rotor.contacts) {
      // Base angle starts at -PI/2 (pointing straight up to upper rail)
      const worldAngle = rotor.angle + contact.slotOffset * stepAngle - Math.PI / 2;
      const distTop = Math.abs(normalizeAngle(worldAngle - -Math.PI / 2));
      const distBottom = Math.abs(normalizeAngle(worldAngle - Math.PI / 2));

      if (distTop <= CONTACT_ALIGNMENT_THRESHOLD && rotor.railPair[0]) {
        const upperRail = railMap.get(rotor.railPair[0]);
        if (upperRail) {
          upperRail.activeCharges.push({
            rotorId: rotor.id,
            charge: contact.charge,
          });
        }
      } else if (distBottom <= CONTACT_ALIGNMENT_THRESHOLD && rotor.railPair[1]) {
        const lowerRail = railMap.get(rotor.railPair[1]);
        if (lowerRail) {
          lowerRail.activeCharges.push({
            rotorId: rotor.id,
            charge: contact.charge,
          });
        }
      }
    }
  }

  return detectSameChargeRailFault(levelRuntime.rails);
}

/**
 * Prevent two identically charged nodes from occupying the same rail.
 * Returns fault descriptor if any rail holds 2+ matching charges.
 */
export function detectSameChargeRailFault(rails) {
  for (const rail of rails) {
    const seenCharges = new Set();
    for (const entry of rail.activeCharges) {
      if (seenCharges.has(entry.charge)) {
        rail.hasFault = true;
        return {
          hasFault: true,
          railId: rail.id,
          railLabel: rail.label,
          charge: entry.charge,
        };
      }
      seenCharges.add(entry.charge);
    }
    if (rail.activeCharges.length > 0) {
      rail.isEnergized = true;
    }
  }

  return {
    hasFault: false,
    railId: null,
    railLabel: null,
    charge: null,
  };
}

/**
 * Update dampener positions and flag rotors currently overlapping an acoustic dampener.
 */
export function updateDampenerCollisions(levelRuntime, elapsedSeconds) {
  for (const rotor of levelRuntime.rotors) {
    rotor.isDampened = false;
  }

  let anyActive = false;

  for (const damp of levelRuntime.dampeners) {
    const mid = (damp.xMin + damp.xMax) * 0.5;
    const amp = (damp.xMax - damp.xMin) * 0.5;
    damp.currentX = mid + Math.sin(elapsedSeconds * damp.sweepSpeed + damp.phaseOffset) * amp;

    for (const rotor of levelRuntime.rotors) {
      const sharesRail = rotor.railPair.some((rid) => damp.railIds.includes(rid));
      if (!sharesRail) continue;

      const horizontalOverlap = Math.abs(rotor.x - damp.currentX) <= damp.width * 0.5 + rotor.radius * 0.35;
      if (horizontalOverlap) {
        rotor.isDampened = true;
        anyActive = true;
      }
    }
  }

  return anyActive;
}

/**
 * Foundational DC continuity evaluator.
 * Checks that energized rails carry balanced flow without a same-charge short circuit.
 */
export function evaluateDcContinuity(levelRuntime, faultResult) {
  const totalRails = levelRuntime.rails.length;
  const energizedRails = levelRuntime.rails.filter((r) => r.isEnergized).length;

  if (faultResult.hasFault) {
    return {
      isFlowing: false,
      energizedRails,
      totalRails,
      ratio: 0,
    };
  }

  const ratio = totalRails > 0 ? energizedRails / totalRails : 0;
  return {
    isFlowing: energizedRails > 0,
    energizedRails,
    totalRails,
    ratio,
  };
}
