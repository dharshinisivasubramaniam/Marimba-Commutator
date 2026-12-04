/**
 * Spatial collision detection and obstacle intersection module.
 * Handles pointer hit-testing (charge nodes, rail junctions, mallet pitch bars),
 * rotating obstacle arm segment collisions, acoustic dampener sweeps,
 * and DC continuity evaluation.
 */

/**
 * Minimum distance squared from point P(px, py) to line segment AB(ax, ay -> bx, by).
 */
function distSqPointToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq === 0) return wx * wx + wy * wy;
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq));
  const cx = ax + t * vx;
  const cy = ay + t * vy;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy;
}

/**
 * 2D segment-to-segment intersection helper for rotating obstacle arms vs rail edges.
 */
function segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const ccw = (p1x, p1y, p2x, p2y, p3x, p3y) =>
    (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
  return (
    ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) &&
    ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy)
  );
}

/**
 * Hit-test logical stage coordinates against charge nodes (+ / -).
 */
export function findNodeAtPoint(nodes, point) {
  if (!point || !nodes) return null;
  for (let i = nodes.length - 1; i >= 0; i -= 1) {
    const node = nodes[i];
    const dx = point.x - node.x;
    const dy = point.y - node.y;
    const hitR = 26;
    if (dx * dx + dy * dy <= hitR * hitR) {
      return node;
    }
  }
  return null;
}

/**
 * Hit-test logical stage coordinates against rail junctions.
 */
export function findJunctionAtPoint(junctions, point) {
  if (!point || !junctions) return null;
  for (let i = junctions.length - 1; i >= 0; i -= 1) {
    const j = junctions[i];
    const dx = point.x - j.x;
    const dy = point.y - j.y;
    const hitR = 26;
    if (dx * dx + dy * dy <= hitR * hitR) {
      return j;
    }
  }
  return null;
}

/**
 * Hit-test logical stage coordinates against mallet pitch bars beneath vertical rails.
 */
export function findMalletBarAtPoint(malletBars, point) {
  if (!point || !malletBars) return null;
  for (const bar of malletBars) {
    if (
      point.x >= bar.x - bar.width * 0.5 &&
      point.x <= bar.x + bar.width * 0.5 &&
      point.y >= bar.y - bar.height * 0.5 &&
      point.y <= bar.y + bar.height * 0.5
    ) {
      return bar;
    }
  }
  return null;
}

/**
 * Check whether any rotating obstacle arm blocks a junction point or rail segment.
 */
export function isTransitionBlockedByRotor(fromPoint, toPoint, rotors) {
  if (!rotors || rotors.length === 0) return false;
  const clearanceSq = 18 * 18;

  for (const rotor of rotors) {
    const armStep = (Math.PI * 2) / rotor.armCount;
    for (let i = 0; i < rotor.armCount; i += 1) {
      const a = rotor.angle + i * armStep;
      const tipX = rotor.x + Math.cos(a) * rotor.armLength;
      const tipY = rotor.y + Math.sin(a) * rotor.armLength;

      if (distSqPointToSegment(toPoint.x, toPoint.y, rotor.x, rotor.y, tipX, tipY) <= clearanceSq) {
        return true;
      }
      if (
        fromPoint &&
        segmentsIntersect(fromPoint.x, fromPoint.y, toPoint.x, toPoint.y, rotor.x, rotor.y, tipX, tipY)
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Detect active collision between a moving charge node and any spinning rotor arm.
 * Returns the colliding rotor or null.
 */
export function checkNodeRotorCollision(node, rotors) {
  if (!node || !rotors || rotors.length === 0) return null;
  const collisionRadiusSq = 20 * 20; // node radius (15.5) + arm thickness (~4.5)

  for (const rotor of rotors) {
    const armStep = (Math.PI * 2) / rotor.armCount;
    for (let i = 0; i < rotor.armCount; i += 1) {
      const a = rotor.angle + i * armStep;
      const tipX = rotor.x + Math.cos(a) * rotor.armLength;
      const tipY = rotor.y + Math.sin(a) * rotor.armLength;
      if (distSqPointToSegment(node.x, node.y, rotor.x, rotor.y, tipX, tipY) <= collisionRadiusSq) {
        return rotor;
      }
    }
  }
  return null;
}

/**
 * Check whether any rotating obstacle arm cuts across an electrical rail edge.
 */
export function isEdgeCutByRotor(pointA, pointB, rotors) {
  if (!pointA || !pointB || !rotors || rotors.length === 0) return false;
  for (const rotor of rotors) {
    const armStep = (Math.PI * 2) / rotor.armCount;
    for (let i = 0; i < rotor.armCount; i += 1) {
      const a = rotor.angle + i * armStep;
      const tipX = rotor.x + Math.cos(a) * rotor.armLength;
      const tipY = rotor.y + Math.sin(a) * rotor.armLength;
      if (segmentsIntersect(pointA.x, pointA.y, pointB.x, pointB.y, rotor.x, rotor.y, tipX, tipY)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Flag rendered rail connections currently intersected by spinning rotor arms.
 */
export function updateRotorRailIntersections(rotors, renderedConnections) {
  if (!rotors || !renderedConnections) return;

  for (const edge of renderedConnections) {
    edge.blockedByRotor = false;
    for (const rotor of rotors) {
      const armStep = (Math.PI * 2) / rotor.armCount;
      for (let i = 0; i < rotor.armCount; i += 1) {
        const a = rotor.angle + i * armStep;
        const tipX = rotor.x + Math.cos(a) * rotor.armLength;
        const tipY = rotor.y + Math.sin(a) * rotor.armLength;
        if (segmentsIntersect(edge.x1, edge.y1, edge.x2, edge.y2, rotor.x, rotor.y, tipX, tipY)) {
          edge.blockedByRotor = true;
          break;
        }
      }
      if (edge.blockedByRotor) break;
    }
  }
}

/**
 * Update acoustic dampener sweep positions, off-beat activation phases
 * (IDLE -> TELEGRAPHING -> ACTIVE) synchronized to the rotor beat clock,
 * and flag overlapping nodes.
 */
export function updateDampenerCollisions(levelRuntime, beatClockSeconds) {
  const junctionMap = new Map(levelRuntime.junctions.map((j) => [j.id, j]));

  for (const node of levelRuntime.nodes) {
    node.isDampened = false;
    node.isDampenerTelegraphing = false;
  }

  let anyNodeDampened = false;
  let anyActive = false;
  let anyTelegraphing = false;

  for (const damp of levelRuntime.dampeners) {
    const mid = (damp.xMin + damp.xMax) * 0.5;
    const amp = (damp.xMax - damp.xMin) * 0.5;
    damp.currentX = mid + Math.sin(beatClockSeconds * damp.sweepSpeed + damp.phaseOffset) * amp;

    const cycle = Math.max(0.5, damp.cycleSeconds || 3.6);
    const offset = damp.offBeatOffset || 0.5;
    const activeRatio = damp.activeRatio || 0.24;
    const telegraphRatio = damp.telegraphRatio || 0.22;

    const u = ((((beatClockSeconds / cycle) + offset) % 1) + 1) % 1;
    const activeThreshold = 1 - activeRatio;
    const telegraphThreshold = Math.max(0, activeThreshold - telegraphRatio);

    if (u >= activeThreshold) {
      damp.phase = 'ACTIVE';
      damp.isActive = true;
      damp.isTelegraphing = false;
      damp.telegraphProgress = 1;
      damp.activeProgress = (u - activeThreshold) / Math.max(0.01, 1 - activeThreshold);
      anyActive = true;
    } else if (u >= telegraphThreshold) {
      damp.phase = 'TELEGRAPHING';
      damp.isActive = false;
      damp.isTelegraphing = true;
      damp.telegraphProgress =
        (u - telegraphThreshold) / Math.max(0.01, activeThreshold - telegraphThreshold);
      damp.activeProgress = 0;
      anyTelegraphing = true;
    } else {
      damp.phase = 'IDLE';
      damp.isActive = false;
      damp.isTelegraphing = false;
      damp.telegraphProgress = 0;
      damp.activeProgress = 0;
    }

    for (const node of levelRuntime.nodes) {
      const j = junctionMap.get(node.junctionId);
      if (!j) continue;
      if (!damp.railIds.includes(j.hId)) continue;

      if (Math.abs(node.x - damp.currentX) <= damp.width * 0.5 + 16) {
        if (damp.isActive) {
          node.isDampened = true;
          anyNodeDampened = true;
        } else if (damp.isTelegraphing) {
          node.isDampenerTelegraphing = true;
        }
      }
    }
  }

  return {
    anyNodeDampened,
    anyActive,
    anyTelegraphing,
  };
}

/**
 * Check whether a target junction is currently clamped by an ACTIVE acoustic dampener.
 */
export function isJunctionDampened(junction, dampeners) {
  if (!junction || !dampeners) return false;
  for (const damp of dampeners) {
    if (!damp.isActive) continue;
    if (!damp.railIds.includes(junction.hId)) continue;
    if (Math.abs(junction.x - damp.currentX) <= damp.width * 0.5 + 14) {
      return true;
    }
  }
  return false;
}

/**
 * Check whether a target junction is inside a TELEGRAPHING dampener window (clutch timing).
 */
export function isJunctionTelegraphing(junction, dampeners) {
  if (!junction || !dampeners) return false;
  for (const damp of dampeners) {
    if (!damp.isTelegraphing) continue;
    if (!damp.railIds.includes(junction.hId)) continue;
    if (Math.abs(junction.x - damp.currentX) <= damp.width * 0.5 + 14) {
      return true;
    }
  }
  return false;
}

/**
 * Evaluate continuous DC flow across the commutator network.
 */
export function evaluateDcContinuity(levelRuntime, railFaultResult, connectionEval) {
  const totalConnections = connectionEval?.totalEdges ?? levelRuntime.connections.length;
  const energizedConnections = connectionEval?.energizedCount ?? 0;

  if (railFaultResult.hasFault) {
    return {
      isFlowing: false,
      energizedConnections,
      totalConnections,
      ratio: 0,
    };
  }

  const ratio = totalConnections > 0 ? energizedConnections / totalConnections : 0;
  return {
    isFlowing: energizedConnections > 0,
    energizedConnections,
    totalConnections,
    ratio,
  };
}
