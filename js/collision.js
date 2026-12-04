import { STAGE_METRICS } from './config.js';

/**
 * Unified sprite collision detection & spatial boundary module.
 * Handles stage boundary validation, pointer hit-testing, node-to-node overlaps,
 * node-to-rotor hub/arm collisions, rotor-to-rail intersections, and
 * off-beat dampener-to-node collisions.
 */

export const COLLISION_METRICS = Object.freeze({
  NODE_RADIUS: 15.5,
  ARM_HALF_WIDTH: 4.5,
  NODE_ROTOR_DIST: 20,
  NODE_OVERLAP_DIST: 30,
  HIT_RADIUS_NODE: 26,
  HIT_RADIUS_JUNCTION: 26,
});

/**
 * Verify whether a logical stage point lies inside the 1200x720 playfield.
 */
export function isWithinStageBounds(point, padding = 0) {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    return false;
  }
  return (
    point.x >= -padding &&
    point.x <= STAGE_METRICS.WIDTH + padding &&
    point.y >= -padding &&
    point.y <= STAGE_METRICS.HEIGHT + padding
  );
}

/**
 * Minimum distance squared from point P(px, py) to segment AB(ax, ay -> bx, by).
 */
export function distSqPointToSegment(px, py, ax, ay, bx, by) {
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
 * 2D segment-to-segment intersection check (including collinear endpoint overlap).
 */
export function segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const orient = (p1x, p1y, p2x, p2y, p3x, p3y) =>
    (p2x - p1x) * (p3y - p1y) - (p2y - p1y) * (p3x - p1x);

  const onSeg = (px, py, qx, qy, rx, ry) =>
    rx >= Math.min(px, qx) - 0.001 &&
    rx <= Math.max(px, qx) + 0.001 &&
    ry >= Math.min(py, qy) - 0.001 &&
    ry <= Math.max(py, qy) + 0.001;

  const o1 = orient(ax, ay, bx, by, cx, cy);
  const o2 = orient(ax, ay, bx, by, dx, dy);
  const o3 = orient(cx, cy, dx, dy, ax, ay);
  const o4 = orient(cx, cy, dx, dy, bx, by);

  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) {
    return true;
  }
  if (Math.abs(o1) < 1e-6 && onSeg(ax, ay, bx, by, cx, cy)) return true;
  if (Math.abs(o2) < 1e-6 && onSeg(ax, ay, bx, by, dx, dy)) return true;
  if (Math.abs(o3) < 1e-6 && onSeg(cx, cy, dx, dy, ax, ay)) return true;
  if (Math.abs(o4) < 1e-6 && onSeg(cx, cy, dx, dy, bx, by)) return true;
  return false;
}

export function findNodeAtPoint(nodes, point) {
  if (!isWithinStageBounds(point, 20) || !nodes) return null;
  const rSq = COLLISION_METRICS.HIT_RADIUS_NODE * COLLISION_METRICS.HIT_RADIUS_NODE;
  for (let i = nodes.length - 1; i >= 0; i -= 1) {
    const node = nodes[i];
    const dx = point.x - node.x;
    const dy = point.y - node.y;
    if (dx * dx + dy * dy <= rSq) {
      return node;
    }
  }
  return null;
}

export function findJunctionAtPoint(junctions, point) {
  if (!isWithinStageBounds(point, 20) || !junctions) return null;
  const rSq = COLLISION_METRICS.HIT_RADIUS_JUNCTION * COLLISION_METRICS.HIT_RADIUS_JUNCTION;
  for (let i = junctions.length - 1; i >= 0; i -= 1) {
    const j = junctions[i];
    const dx = point.x - j.x;
    const dy = point.y - j.y;
    if (dx * dx + dy * dy <= rSq) {
      return j;
    }
  }
  return null;
}

export function findMalletBarAtPoint(malletBars, point) {
  if (!isWithinStageBounds(point, 20) || !malletBars) return null;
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
 * Detect active collision between a charge node and any rotor hub or spinning arm.
 */
export function checkNodeRotorCollision(node, rotors) {
  if (!node || !rotors || rotors.length === 0) return null;
  const armDistSq = COLLISION_METRICS.NODE_ROTOR_DIST * COLLISION_METRICS.NODE_ROTOR_DIST;

  for (const rotor of rotors) {
    // Check central rotor hub
    const hubDist = rotor.radius + COLLISION_METRICS.NODE_RADIUS;
    const hdx = node.x - rotor.x;
    const hdy = node.y - rotor.y;
    if (hdx * hdx + hdy * hdy <= hubDist * hubDist) {
      return rotor;
    }

    // Check spinning rotor arms
    const armStep = (Math.PI * 2) / rotor.armCount;
    for (let i = 0; i < rotor.armCount; i += 1) {
      const a = rotor.angle + i * armStep;
      const tipX = rotor.x + Math.cos(a) * rotor.armLength;
      const tipY = rotor.y + Math.sin(a) * rotor.armLength;
      if (distSqPointToSegment(node.x, node.y, rotor.x, rotor.y, tipX, tipY) <= armDistSq) {
        return rotor;
      }
    }
  }
  return null;
}

/**
 * Detect spatial overlap between two electrical nodes (same junction or mid-transit proximity).
 */
export function checkNodeOverlapCollision(targetNode, allNodes) {
  if (!targetNode || !allNodes) return null;
  const overlapDistSq = COLLISION_METRICS.NODE_OVERLAP_DIST * COLLISION_METRICS.NODE_OVERLAP_DIST;

  for (const other of allNodes) {
    if (other.id === targetNode.id) continue;
    if (other.junctionId === targetNode.junctionId) {
      return other;
    }
    const dx = targetNode.x - other.x;
    const dy = targetNode.y - other.y;
    if (dx * dx + dy * dy < overlapDistSq) {
      return other;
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
 * Update acoustic dampener sweep positions, off-beat activation phases,
 * and detect active dampener overlaps with nodes.
 */
export function updateDampenerCollisions(levelRuntime, beatClockSeconds) {
  const junctionMap = new Map(levelRuntime.junctions.map((j) => [j.id, j]));

  for (const node of levelRuntime.nodes) {
    node.isDampened = false;
    node.isDampenerTelegraphing = false;
    node.activeDampenerId = null;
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

    const wasActive = Boolean(damp.isActive);
    if (u >= activeThreshold) {
      damp.phase = 'ACTIVE';
      damp.isActive = true;
      damp.isTelegraphing = false;
      damp.telegraphProgress = 1;
      damp.activeProgress = (u - activeThreshold) / Math.max(0.01, 1 - activeThreshold);
      if (!wasActive) {
        damp.clampFlash = 1;
      }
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
          node.activeDampenerId = damp.id;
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
 * Find an ACTIVE acoustic dampener overlapping a specific world point and horizontal rail.
 */
export function findActiveDampenerAtNode(node, levelRuntime) {
  if (!node || !levelRuntime) return null;
  const j = levelRuntime.junctions.find((jn) => jn.id === node.junctionId);
  if (!j) return null;

  for (const damp of levelRuntime.dampeners) {
    if (!damp.isActive) continue;
    if (!damp.railIds.includes(j.hId)) continue;
    if (Math.abs(node.x - damp.currentX) <= damp.width * 0.5 + 14) {
      return damp;
    }
  }
  return null;
}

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
