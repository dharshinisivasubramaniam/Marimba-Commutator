import { CHARGE } from './config.js';

/**
 * State-based electrical DC circuit solver & commutator network rules.
 * Evaluates horizontal/vertical rail charge occupancy, prevents identical
 * charges from sharing a rail, traces valid conductive (+) <-> (-) paths,
 * and detects broken/open circuits vs short circuits.
 */

export const CIRCUIT_STATUS = Object.freeze({
  FLOWING: 'FLOWING',
  PARTIAL: 'PARTIAL',
  OPEN: 'OPEN',
  SHORT: 'SHORT',
});

/**
 * Build fast lookup tables for a level runtime's H/V rail matrix and valid edges.
 */
export function buildNetworkIndex(levelRuntime) {
  if (levelRuntime._networkIndex) {
    return levelRuntime._networkIndex;
  }
  const hRails = new Map(levelRuntime.horizontalRails.map((r) => [r.id, r]));
  const vRails = new Map(levelRuntime.verticalRails.map((r) => [r.id, r]));
  const junctions = new Map();
  const adjacency = new Map();

  for (const j of levelRuntime.junctions) {
    const h = hRails.get(j.hId);
    const v = vRails.get(j.vId);
    if (!h || !v) continue;
    j.x = v.x;
    j.y = h.y;
    junctions.set(j.id, j);
    adjacency.set(j.id, new Set());
  }

  for (const [a, b] of levelRuntime.connections) {
    if (!junctions.has(a) || !junctions.has(b)) continue;
    adjacency.get(a).add(b);
    adjacency.get(b).add(a);
  }

  const index = { hRails, vRails, junctions, adjacency };
  levelRuntime._networkIndex = index;
  return index;
}

/**
 * Track active (+) and (-) charge occupancy on every horizontal and vertical rail.
 * Flags any rail holding two or more identical charges as a short-circuit fault.
 */
export function evaluateRailOccupancy(levelRuntime) {
  const { hRails: hMap, vRails: vMap, junctions: junctionMap } = buildNetworkIndex(levelRuntime);

  for (const hr of levelRuntime.horizontalRails) {
    hr.activeCharges.length = 0;
    hr.hasFault = false;
    hr.isEnergized = false;
  }
  for (const vr of levelRuntime.verticalRails) {
    vr.activeCharges.length = 0;
    vr.hasFault = false;
    vr.isEnergized = false;
  }

  for (const node of levelRuntime.nodes) {
    const j = junctionMap.get(node.junctionId);
    if (!j) continue;

    const hr = hMap.get(j.hId);
    const vr = vMap.get(j.vId);
    if (hr) hr.activeCharges.push({ nodeId: node.id, charge: node.charge });
    if (vr) vr.activeCharges.push({ nodeId: node.id, charge: node.charge });
  }

  const faults = [];
  const checkRailList = (rails) => {
    for (const rail of rails) {
      const seen = new Set();
      for (const entry of rail.activeCharges) {
        if (seen.has(entry.charge)) {
          rail.hasFault = true;
          faults.push({
            railId: rail.id,
            railLabel: rail.label,
            charge: entry.charge,
          });
          break;
        }
        seen.add(entry.charge);
      }
      if (!rail.hasFault && rail.activeCharges.length > 0) {
        rail.isEnergized = true;
      }
    }
  };
  checkRailList(levelRuntime.horizontalRails);
  checkRailList(levelRuntime.verticalRails);

  return {
    hasFault: faults.length > 0,
    faults,
    primaryFault: faults[0] || null,
  };
}

function bfsDistances(startIds, adj) {
  const dist = new Map();
  const queue = [];
  for (const id of startIds) {
    if (!dist.has(id)) {
      dist.set(id, 0);
      queue.push(id);
    }
  }
  let head = 0;
  while (head < queue.length) {
    const curr = queue[head];
    head += 1;
    const d = dist.get(curr);
    const neighbors = adj.get(curr);
    if (!neighbors) continue;
    for (const nxt of neighbors) {
      if (!dist.has(nxt)) {
        dist.set(nxt, d + 1);
        queue.push(nxt);
      }
    }
  }
  return dist;
}

/**
 * State-based DC circuit solver:
 * - Builds conductive adjacency from valid connections not blocked by rotor blades or faulted rails.
 * - Computes shortest paths from Positive (+) sources and Negative (-) sinks.
 * - Calculates real-time current flow ratio from closed (+) <-> (-) node participation.
 * - Detects FLOWING, PARTIAL, OPEN (broken circuit), or SHORT circuit states.
 */
export function solveCircuitFlow(levelRuntime, railFaultResult, isEdgeBlockedFn = null) {
  const { junctions: junctionMap, hRails: hMap, vRails: vMap } = buildNetworkIndex(levelRuntime);

  const conductiveAdj = new Map();
  for (const j of levelRuntime.junctions) {
    conductiveAdj.set(j.id, new Set());
  }

  const edgeMeta = [];

  for (const [aId, bId] of levelRuntime.connections) {
    const ja = junctionMap.get(aId);
    const jb = junctionMap.get(bId);
    if (!ja || !jb) continue;

    const sharedHRail = ja.hId === jb.hId ? hMap.get(ja.hId) : null;
    const sharedVRail = ja.vId === jb.vId ? vMap.get(ja.vId) : null;
    const sharedRail = sharedHRail || sharedVRail;

    const railFault = Boolean(sharedRail && sharedRail.hasFault);
    const blockedByRotor = isEdgeBlockedFn ? Boolean(isEdgeBlockedFn(ja, jb)) : false;

    if (!railFault && !blockedByRotor) {
      conductiveAdj.get(aId).add(bId);
      conductiveAdj.get(bId).add(aId);
    }

    edgeMeta.push({
      from: aId,
      to: bId,
      x1: ja.x,
      y1: ja.y,
      x2: jb.x,
      y2: jb.y,
      hasFault: railFault,
      blockedByRotor,
    });
  }

  const posIds = [];
  const negIds = [];
  for (const node of levelRuntime.nodes) {
    node.isCircuitOpen = false;
    if (node.charge === CHARGE.POSITIVE) posIds.push(node.junctionId);
    else negIds.push(node.junctionId);
  }

  const distPos = bfsDistances(posIds, conductiveAdj);
  const distNeg = bfsDistances(negIds, conductiveAdj);

  let connectedNodes = 0;
  const totalNodes = levelRuntime.nodes.length;

  for (const node of levelRuntime.nodes) {
    const reachesPos = distPos.has(node.junctionId);
    const reachesNeg = distNeg.has(node.junctionId);
    const inClosedCircuit = !railFaultResult.hasFault && reachesPos && reachesNeg;
    if (inClosedCircuit) {
      connectedNodes += 1;
    } else {
      node.isCircuitOpen = true;
    }
  }

  const activeEdges = [];
  let energizedCount = 0;

  for (const edge of edgeMeta) {
    const aClosed = distPos.has(edge.from) && distNeg.has(edge.from);
    const bClosed = distPos.has(edge.to) && distNeg.has(edge.to);
    const isEnergized =
      !railFaultResult.hasFault && !edge.hasFault && !edge.blockedByRotor && aClosed && bClosed;

    // Potential gradient: V(j) = distNeg(j) - distPos(j); current flows high V (+) -> low V (-)
    let flowDir = 1;
    if (isEnergized) {
      energizedCount += 1;
      const vA = distNeg.get(edge.from) - distPos.get(edge.from);
      const vB = distNeg.get(edge.to) - distPos.get(edge.to);
      flowDir = vA >= vB ? 1 : -1;
    }

    activeEdges.push({
      ...edge,
      isEnergized,
      flowDir,
    });
  }

  levelRuntime.renderedConnections = activeEdges;

  let status = CIRCUIT_STATUS.OPEN;
  let currentRatio = 0;

  if (railFaultResult.hasFault) {
    status = CIRCUIT_STATUS.SHORT;
    currentRatio = 0;
  } else if (totalNodes > 0 && connectedNodes > 0 && energizedCount > 0) {
    const nodeRatio = connectedNodes / totalNodes;
    const edgeFactor = Math.min(1, energizedCount / Math.max(1, Math.min(totalNodes, edgeMeta.length)));
    currentRatio = Math.max(0.15, Math.min(1, nodeRatio * 0.8 + edgeFactor * 0.2));
    status = connectedNodes === totalNodes ? CIRCUIT_STATUS.FLOWING : CIRCUIT_STATUS.PARTIAL;
  } else {
    status = CIRCUIT_STATUS.OPEN;
    currentRatio = 0;
  }

  return {
    status,
    currentRatio,
    currentPercent: Math.round(currentRatio * 100),
    connectedNodes,
    totalNodes,
    energizedCount,
    totalEdges: edgeMeta.length,
    isFlowing: status === CIRCUIT_STATUS.FLOWING || status === CIRCUIT_STATUS.PARTIAL,
    isBroken: status === CIRCUIT_STATUS.OPEN,
    isShort: status === CIRCUIT_STATUS.SHORT,
  };
}

/**
 * Validate whether a charge node can switch to a target junction.
 * Strictly prevents invalid rail connections, occupied junctions, obstacle blocks,
 * and identical charges sharing the same horizontal or vertical rail.
 */
export function validateNodeMove(levelRuntime, node, targetJunctionId, isBlockedByObstacle = false) {
  if (!node || node.junctionId === targetJunctionId) {
    return { valid: false, reason: 'Already at this junction.' };
  }

  const index = buildNetworkIndex(levelRuntime);
  const neighbors = index.adjacency.get(node.junctionId);
  if (!neighbors || !neighbors.has(targetJunctionId)) {
    return { valid: false, reason: 'No valid commutator rail connection.' };
  }

  if (isBlockedByObstacle) {
    return { valid: false, reason: 'Blocked by rotating obstacle or dampener.' };
  }

  const occupant = levelRuntime.nodes.find(
    (n) => n.id !== node.id && n.junctionId === targetJunctionId
  );
  if (occupant) {
    return { valid: false, reason: `Junction occupied by ${occupant.charge} node.` };
  }

  const targetJunction = index.junctions.get(targetJunctionId);
  if (!targetJunction) {
    return { valid: false, reason: 'Invalid junction.' };
  }

  for (const other of levelRuntime.nodes) {
    if (other.id === node.id || other.charge !== node.charge) continue;
    const otherJunction = index.junctions.get(other.junctionId);
    if (!otherJunction) continue;

    if (otherJunction.hId === targetJunction.hId) {
      const hRail = index.hRails.get(targetJunction.hId);
      return {
        valid: false,
        reason: `Same charge (${node.charge}) already on ${hRail?.label || targetJunction.hId}.`,
      };
    }
    if (otherJunction.vId === targetJunction.vId) {
      const vRail = index.vRails.get(targetJunction.vId);
      return {
        valid: false,
        reason: `Same charge (${node.charge}) already on ${vRail?.label || targetJunction.vId}.`,
      };
    }
  }

  return { valid: true, reason: '' };
}

/**
 * Compute visual validity indicators for every junction relative to the selected node.
 */
export function evaluateTargetIndicators(levelRuntime, selectedNode, obstacleCheckFn) {
  const indicators = [];
  if (!selectedNode || selectedNode.isMoving) {
    levelRuntime.targetIndicators = indicators;
    return indicators;
  }

  const index = buildNetworkIndex(levelRuntime);
  const neighbors = index.adjacency.get(selectedNode.junctionId) || new Set();
  const currentJ = index.junctions.get(selectedNode.junctionId);

  for (const j of levelRuntime.junctions) {
    if (j.id === selectedNode.junctionId) continue;
    const isNeighbor = neighbors.has(j.id);
    const sharesAxis = currentJ && (j.hId === currentJ.hId || j.vId === currentJ.vId);
    if (isNeighbor || sharesAxis) {
      const blocked = isNeighbor && obstacleCheckFn ? obstacleCheckFn(selectedNode, j) : false;
      const check = validateNodeMove(levelRuntime, selectedNode, j.id, blocked);
      indicators.push({
        junctionId: j.id,
        x: j.x,
        y: j.y,
        valid: check.valid,
        reason: check.reason,
        isConnected: isNeighbor,
      });
    }
  }

  levelRuntime.targetIndicators = indicators;
  return indicators;
}
