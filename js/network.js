import { CHARGE } from './config.js';

/**
 * Modular commutator network logic for horizontal & vertical rail topologies,
 * valid connection graph checks, same-charge rail prevention, and active
 * electrical path resolution.
 */

/**
 * Build fast lookup tables for a level runtime's H/V rail matrix and valid edges.
 */
export function buildNetworkIndex(levelRuntime) {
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

  return { hRails, vRails, junctions, adjacency };
}

/**
 * Determine which horizontal and vertical rails are currently occupied by each charge.
 */
export function evaluateRailOccupancy(levelRuntime) {
  const hMap = new Map();
  const vMap = new Map();

  for (const hr of levelRuntime.horizontalRails) {
    hr.activeCharges = [];
    hr.hasFault = false;
    hr.isEnergized = false;
    hMap.set(hr.id, hr);
  }
  for (const vr of levelRuntime.verticalRails) {
    vr.activeCharges = [];
    vr.hasFault = false;
    vr.isEnergized = false;
    vMap.set(vr.id, vr);
  }

  const junctionMap = new Map(levelRuntime.junctions.map((j) => [j.id, j]));

  for (const node of levelRuntime.nodes) {
    const j = junctionMap.get(node.junctionId);
    if (!j) continue;

    const hr = hMap.get(j.hId);
    const vr = vMap.get(j.vId);
    if (hr) hr.activeCharges.push({ nodeId: node.id, charge: node.charge });
    if (vr) vr.activeCharges.push({ nodeId: node.id, charge: node.charge });
  }

  const faults = [];
  for (const rail of [...levelRuntime.horizontalRails, ...levelRuntime.verticalRails]) {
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

  return {
    hasFault: faults.length > 0,
    faults,
    primaryFault: faults[0] || null,
  };
}

/**
 * Evaluate active electrical connections along valid edges.
 * An edge is actively energized when at least one endpoint (or its rail)
 * carries an active balanced charge and neither endpoint's rails are faulted.
 */
export function evaluateActiveConnections(levelRuntime) {
  const junctionMap = new Map(levelRuntime.junctions.map((j) => [j.id, j]));
  const hMap = new Map(levelRuntime.horizontalRails.map((r) => [r.id, r]));
  const vMap = new Map(levelRuntime.verticalRails.map((r) => [r.id, r]));
  const occupiedJunctions = new Map(levelRuntime.nodes.map((n) => [n.junctionId, n]));

  const activeEdges = [];
  const totalEdges = levelRuntime.connections.length;

  for (const [aId, bId] of levelRuntime.connections) {
    const ja = junctionMap.get(aId);
    const jb = junctionMap.get(bId);
    if (!ja || !jb) continue;

    const nodeA = occupiedJunctions.get(aId);
    const nodeB = occupiedJunctions.get(bId);
    const sharedHRail = ja.hId === jb.hId ? hMap.get(ja.hId) : null;
    const sharedVRail = ja.vId === jb.vId ? vMap.get(ja.vId) : null;
    const sharedRail = sharedHRail || sharedVRail;

    const railFault = Boolean(sharedRail && sharedRail.hasFault);
    const isEnergized =
      !railFault &&
      Boolean(
        nodeA ||
          nodeB ||
          (sharedRail && sharedRail.isEnergized)
      );

    // Direction flows from (+) toward (-) when both ends are charged, otherwise along rail flow
    let flowDir = 1;
    if (nodeA && nodeB) {
      flowDir = nodeA.charge === CHARGE.POSITIVE && nodeB.charge === CHARGE.NEGATIVE ? 1 : -1;
    } else if (nodeB && nodeB.charge === CHARGE.POSITIVE) {
      flowDir = -1;
    }

    activeEdges.push({
      from: aId,
      to: bId,
      x1: ja.x,
      y1: ja.y,
      x2: jb.x,
      y2: jb.y,
      isEnergized,
      hasFault: railFault,
      flowDir,
    });
  }

  levelRuntime.renderedConnections = activeEdges;
  const energizedCount = activeEdges.filter((e) => e.isEnergized).length;

  return {
    activeEdges,
    energizedCount,
    totalEdges,
    ratio: totalEdges > 0 ? energizedCount / totalEdges : 0,
  };
}

/**
 * Validate whether a charge node can switch to a target junction.
 * Checks:
 * 1. Valid rail connection exists from node's current junction
 * 2. Target junction is not already occupied by another node
 * 3. Neither the target's horizontal rail nor vertical rail already holds the same charge
 * 4. Optional obstacle gate (rotors/dampeners) is clear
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

  // Enforce: no two identically charged nodes on the same horizontal or vertical rail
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
  if (!selectedNode) {
    levelRuntime.targetIndicators = indicators;
    return indicators;
  }

  const index = buildNetworkIndex(levelRuntime);
  const neighbors = index.adjacency.get(selectedNode.junctionId) || new Set();

  for (const j of levelRuntime.junctions) {
    if (j.id === selectedNode.junctionId) continue;
    const isNeighbor = neighbors.has(j.id);
    const blocked = obstacleCheckFn ? obstacleCheckFn(selectedNode, j) : false;
    const check = validateNodeMove(levelRuntime, selectedNode, j.id, blocked);

    // Show indicators on all connected neighbors + any occupied/same-rail junctions on the same H/V track
    const currentJ = index.junctions.get(selectedNode.junctionId);
    const sharesAxis = currentJ && (j.hId === currentJ.hId || j.vId === currentJ.vId);
    if (isNeighbor || sharesAxis) {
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
