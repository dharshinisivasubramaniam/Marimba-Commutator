import { CHARGE } from './config.js';

/**
 * Eight unique percussion amphitheater commutator networks with centralized
 * rail layouts, node counts, rotor difficulty curves, dampener schedules,
 * and level-specific objectives in 1200x720 stage space.
 */

function makeGridJunctions(hIds, vIds) {
  const list = [];
  for (const hId of hIds) {
    for (const vId of vIds) {
      list.push({ id: `${hId}:${vId}`, hId, vId });
    }
  }
  return list;
}

function makeFullGridConnections(hIds, vIds, skipEdges = []) {
  const skipped = new Set(skipEdges.map(([a, b]) => [a, b].sort().join('|')));
  const edges = [];

  for (let hi = 0; hi < hIds.length; hi += 1) {
    for (let vi = 0; vi < vIds.length; vi += 1) {
      const id = `${hIds[hi]}:${vIds[vi]}`;
      if (vi + 1 < vIds.length) {
        const right = `${hIds[hi]}:${vIds[vi + 1]}`;
        if (!skipped.has([id, right].sort().join('|'))) {
          edges.push([id, right]);
        }
      }
      if (hi + 1 < hIds.length) {
        const down = `${hIds[hi + 1]}:${vIds[vi]}`;
        if (!skipped.has([id, down].sort().join('|'))) {
          edges.push([id, down]);
        }
      }
    }
  }
  return edges;
}

export const LEVELS = Object.freeze([
  {
    id: 1,
    name: 'Overture Hall',
    amphitheater: 'Amphitheater I',
    difficulty: 'Tier I',
    tuningNote: '2×3 rail bus • Single steady rotor • 3 charge nodes',
    targetFlowSeconds: 12,
    objective: {
      summary: 'Sustain 12s DC flow & perform 1 switch',
      targetFlowSeconds: 12,
      minSwitches: 1,
      minBestCombo: 0,
      minClutchTimings: 0,
      minDcFlowPercent: 0,
    },
    horizontalRails: [
      { id: 'h1', label: 'Upper Brass', y: 235 },
      { id: 'h2', label: 'Lower Rosewood', y: 445 },
    ],
    verticalRails: [
      { id: 'v1', label: 'Bus C4', note: 'C4', noteHz: 261.63, x: 330 },
      { id: 'v2', label: 'Bus E4', note: 'E4', noteHz: 329.63, x: 600 },
      { id: 'v3', label: 'Bus G4', note: 'G4', noteHz: 392.0, x: 870 },
    ],
    junctions: makeGridJunctions(['h1', 'h2'], ['v1', 'v2', 'v3']),
    connections: makeFullGridConnections(['h1', 'h2'], ['v1', 'v2', 'v3']),
    nodes: [
      { id: 'n1', charge: CHARGE.POSITIVE, junctionId: 'h1:v1' },
      { id: 'n2', charge: CHARGE.POSITIVE, junctionId: 'h2:v3' },
      { id: 'n3', charge: CHARGE.NEGATIVE, junctionId: 'h2:v1' },
    ],
    rotors: [
      {
        id: 'rot-1',
        label: 'C4',
        x: 465,
        y: 340,
        radius: 23,
        armCount: 2,
        armLength: 122,
        spinSpeed: 0.48,
        speedWaveAmp: 0,
        speedWaveFreq: 0,
        initialAngle: 0.25,
        bayJunctions: ['h1:v1', 'h1:v2', 'h2:v1', 'h2:v2'],
      },
    ],
    dampeners: [
      { id: 'damp-1', railIds: ['h1'], xMin: 270, xMax: 930, sweepSpeed: 0.42, phaseOffset: 0.2, width: 82, cycleSeconds: 4.4, offBeatOffset: 0.5, telegraphRatio: 0.25, activeRatio: 0.22 },
    ],
  },
  {
    id: 2,
    name: 'Rosewood Gallery',
    amphitheater: 'Amphitheater II',
    difficulty: 'Tier II',
    tuningNote: '2×3 insulated matrix • Reverse rotor • 4 charge nodes',
    targetFlowSeconds: 14,
    objective: {
      summary: 'Sustain 14s DC flow & complete 2 switches',
      targetFlowSeconds: 14,
      minSwitches: 2,
      minBestCombo: 0,
      minClutchTimings: 0,
      minDcFlowPercent: 0,
    },
    horizontalRails: [
      { id: 'h1', label: 'Treble Bus', y: 235 },
      { id: 'h2', label: 'Bass Bus', y: 445 },
    ],
    verticalRails: [
      { id: 'v1', label: 'Bus C4', note: 'C4', noteHz: 261.63, x: 320 },
      { id: 'v2', label: 'Bus D4', note: 'D4', noteHz: 293.66, x: 600 },
      { id: 'v3', label: 'Bus G4', note: 'G4', noteHz: 392.0, x: 880 },
    ],
    junctions: makeGridJunctions(['h1', 'h2'], ['v1', 'v2', 'v3']),
    connections: makeFullGridConnections(['h1', 'h2'], ['v1', 'v2', 'v3'], [['h1:v2', 'h2:v2']]),
    nodes: [
      { id: 'n1', charge: CHARGE.POSITIVE, junctionId: 'h1:v1' },
      { id: 'n2', charge: CHARGE.NEGATIVE, junctionId: 'h1:v3' },
      { id: 'n3', charge: CHARGE.NEGATIVE, junctionId: 'h2:v1' },
      { id: 'n4', charge: CHARGE.POSITIVE, junctionId: 'h2:v2' },
    ],
    rotors: [
      {
        id: 'rot-1',
        label: 'D4',
        x: 740,
        y: 340,
        radius: 23,
        armCount: 2,
        armLength: 122,
        spinSpeed: -0.64,
        speedWaveAmp: 0,
        speedWaveFreq: 0,
        initialAngle: 0.85,
        bayJunctions: ['h1:v2', 'h1:v3', 'h2:v2', 'h2:v3'],
      },
    ],
    dampeners: [
      { id: 'damp-1', railIds: ['h1', 'h2'], xMin: 260, xMax: 940, sweepSpeed: 0.55, phaseOffset: 1.1, width: 84, cycleSeconds: 4.0, offBeatOffset: 0.5, telegraphRatio: 0.24, activeRatio: 0.24 },
    ],
  },
  {
    id: 3,
    name: 'Brass Rotunda',
    amphitheater: 'Amphitheater III',
    difficulty: 'Tier III',
    tuningNote: '3×3 split grid • Dual counter-rotors • Alternating dampeners',
    targetFlowSeconds: 16,
    objective: {
      summary: 'Sustain 16s DC flow & reach ×2 combo',
      targetFlowSeconds: 16,
      minSwitches: 2,
      minBestCombo: 2,
      minClutchTimings: 0,
      minDcFlowPercent: 0,
    },
    horizontalRails: [
      { id: 'h1', label: 'Soprano Rail', y: 185 },
      { id: 'h2', label: 'Tenor Rail', y: 340 },
      { id: 'h3', label: 'Baritone Rail', y: 495 },
    ],
    verticalRails: [
      { id: 'v1', label: 'Bus C4', note: 'C4', noteHz: 261.63, x: 320 },
      { id: 'v2', label: 'Bus E4', note: 'E4', noteHz: 329.63, x: 600 },
      { id: 'v3', label: 'Bus A4', note: 'A4', noteHz: 440.0, x: 880 },
    ],
    junctions: makeGridJunctions(['h1', 'h2', 'h3'], ['v1', 'v2', 'v3']),
    connections: makeFullGridConnections(
      ['h1', 'h2', 'h3'],
      ['v1', 'v2', 'v3'],
      [['h1:v1', 'h1:v2'], ['h3:v2', 'h3:v3']]
    ),
    nodes: [
      { id: 'n1', charge: CHARGE.POSITIVE, junctionId: 'h1:v1' },
      { id: 'n2', charge: CHARGE.NEGATIVE, junctionId: 'h1:v3' },
      { id: 'n3', charge: CHARGE.NEGATIVE, junctionId: 'h3:v1' },
      { id: 'n4', charge: CHARGE.POSITIVE, junctionId: 'h3:v3' },
    ],
    rotors: [
      {
        id: 'rot-1',
        label: 'C4',
        x: 460,
        y: 262,
        radius: 22,
        armCount: 2,
        armLength: 96,
        spinSpeed: 0.76,
        speedWaveAmp: 0,
        speedWaveFreq: 0,
        initialAngle: 0.1,
        bayJunctions: ['h1:v1', 'h1:v2', 'h2:v1', 'h2:v2'],
      },
      {
        id: 'rot-2',
        label: 'A4',
        x: 740,
        y: 418,
        radius: 22,
        armCount: 2,
        armLength: 96,
        spinSpeed: -0.76,
        speedWaveAmp: 0,
        speedWaveFreq: 0,
        initialAngle: 1.5,
        bayJunctions: ['h2:v2', 'h2:v3', 'h3:v2', 'h3:v3'],
      },
    ],
    dampeners: [
      { id: 'damp-1', railIds: ['h1'], xMin: 260, xMax: 940, sweepSpeed: 0.65, phaseOffset: 0, width: 84, cycleSeconds: 3.8, offBeatOffset: 0.25, telegraphRatio: 0.24, activeRatio: 0.24 },
      { id: 'damp-2', railIds: ['h3'], xMin: 260, xMax: 940, sweepSpeed: 0.65, phaseOffset: Math.PI, width: 84, cycleSeconds: 3.8, offBeatOffset: 0.75, telegraphRatio: 0.24, activeRatio: 0.24 },
    ],
  },
  {
    id: 4,
    name: 'Harmonic Terrace',
    amphitheater: 'Amphitheater IV',
    difficulty: 'Tier IV',
    tuningNote: '3×4 matrix • 3-arm rotors • 5 charge nodes',
    targetFlowSeconds: 18,
    objective: {
      summary: 'Sustain 18s at ≥75% DC & 2 switches',
      targetFlowSeconds: 18,
      minSwitches: 2,
      minBestCombo: 2,
      minClutchTimings: 0,
      minDcFlowPercent: 75,
    },
    horizontalRails: [
      { id: 'h1', label: 'Upper Arc', y: 185 },
      { id: 'h2', label: 'Center Arc', y: 340 },
      { id: 'h3', label: 'Lower Arc', y: 495 },
    ],
    verticalRails: [
      { id: 'v1', label: 'Bus C4', note: 'C4', noteHz: 261.63, x: 265 },
      { id: 'v2', label: 'Bus D4', note: 'D4', noteHz: 293.66, x: 488 },
      { id: 'v3', label: 'Bus G4', note: 'G4', noteHz: 392.0, x: 712 },
      { id: 'v4', label: 'Bus C5', note: 'C5', noteHz: 523.25, x: 935 },
    ],
    junctions: makeGridJunctions(['h1', 'h2', 'h3'], ['v1', 'v2', 'v3', 'v4']),
    connections: makeFullGridConnections(
      ['h1', 'h2', 'h3'],
      ['v1', 'v2', 'v3', 'v4'],
      [['h2:v2', 'h2:v3'], ['h1:v4', 'h2:v4']]
    ),
    nodes: [
      { id: 'n1', charge: CHARGE.POSITIVE, junctionId: 'h1:v1' },
      { id: 'n2', charge: CHARGE.NEGATIVE, junctionId: 'h1:v4' },
      { id: 'n3', charge: CHARGE.NEGATIVE, junctionId: 'h2:v2' },
      { id: 'n4', charge: CHARGE.POSITIVE, junctionId: 'h2:v3' },
      { id: 'n5', charge: CHARGE.NEGATIVE, junctionId: 'h3:v1' },
    ],
    rotors: [
      {
        id: 'rot-1',
        label: 'D4',
        x: 376,
        y: 262,
        radius: 22,
        armCount: 3,
        armLength: 96,
        spinSpeed: 0.84,
        speedWaveAmp: 0.12,
        speedWaveFreq: 0.6,
        initialAngle: 0.4,
        bayJunctions: ['h1:v1', 'h1:v2', 'h2:v1', 'h2:v2'],
      },
      {
        id: 'rot-2',
        label: 'G4',
        x: 824,
        y: 418,
        radius: 22,
        armCount: 3,
        armLength: 96,
        spinSpeed: -0.88,
        speedWaveAmp: 0.12,
        speedWaveFreq: 0.6,
        initialAngle: 1.1,
        bayJunctions: ['h2:v3', 'h2:v4', 'h3:v3', 'h3:v4'],
      },
    ],
    dampeners: [
      { id: 'damp-1', railIds: ['h1', 'h2'], xMin: 220, xMax: 980, sweepSpeed: 0.78, phaseOffset: 0.4, width: 88, cycleSeconds: 3.6, offBeatOffset: 0.35, telegraphRatio: 0.23, activeRatio: 0.25 },
      { id: 'damp-2', railIds: ['h2', 'h3'], xMin: 220, xMax: 980, sweepSpeed: 0.78, phaseOffset: 2.7, width: 88, cycleSeconds: 3.6, offBeatOffset: 0.85, telegraphRatio: 0.23, activeRatio: 0.25 },
    ],
  },
  {
    id: 5,
    name: 'Syncopated Vault',
    amphitheater: 'Amphitheater V',
    difficulty: 'Tier V',
    tuningNote: '3×5 wide vault • 3 speed-wave rotors • 6 charge nodes',
    targetFlowSeconds: 20,
    objective: {
      summary: 'Sustain 20s at ≥75% DC & reach ×3 combo',
      targetFlowSeconds: 20,
      minSwitches: 3,
      minBestCombo: 3,
      minClutchTimings: 0,
      minDcFlowPercent: 75,
    },
    horizontalRails: [
      { id: 'h1', label: 'Vault High', y: 185 },
      { id: 'h2', label: 'Vault Mid', y: 340 },
      { id: 'h3', label: 'Vault Low', y: 495 },
    ],
    verticalRails: [
      { id: 'v1', label: 'Bus C4', note: 'C4', noteHz: 261.63, x: 225 },
      { id: 'v2', label: 'Bus D4', note: 'D4', noteHz: 293.66, x: 412 },
      { id: 'v3', label: 'Bus E4', note: 'E4', noteHz: 329.63, x: 600 },
      { id: 'v4', label: 'Bus A4', note: 'A4', noteHz: 440.0, x: 788 },
      { id: 'v5', label: 'Bus D5', note: 'D5', noteHz: 587.33, x: 975 },
    ],
    junctions: makeGridJunctions(['h1', 'h2', 'h3'], ['v1', 'v2', 'v3', 'v4', 'v5']),
    connections: makeFullGridConnections(
      ['h1', 'h2', 'h3'],
      ['v1', 'v2', 'v3', 'v4', 'v5'],
      [['h1:v2', 'h2:v2'], ['h2:v4', 'h3:v4'], ['h3:v1', 'h3:v2']]
    ),
    nodes: [
      { id: 'n1', charge: CHARGE.POSITIVE, junctionId: 'h1:v1' },
      { id: 'n2', charge: CHARGE.NEGATIVE, junctionId: 'h1:v4' },
      { id: 'n3', charge: CHARGE.POSITIVE, junctionId: 'h2:v2' },
      { id: 'n4', charge: CHARGE.NEGATIVE, junctionId: 'h2:v5' },
      { id: 'n5', charge: CHARGE.POSITIVE, junctionId: 'h3:v3' },
      { id: 'n6', charge: CHARGE.NEGATIVE, junctionId: 'h3:v1' },
    ],
    rotors: [
      {
        id: 'rot-1',
        label: 'D4',
        x: 318,
        y: 262,
        radius: 21,
        armCount: 3,
        armLength: 96,
        spinSpeed: 0.94,
        speedWaveAmp: 0.22,
        speedWaveFreq: 0.85,
        initialAngle: 0.2,
        bayJunctions: ['h1:v1', 'h1:v2', 'h2:v1', 'h2:v2'],
      },
      {
        id: 'rot-2',
        label: 'A4',
        x: 694,
        y: 262,
        radius: 21,
        armCount: 2,
        armLength: 96,
        spinSpeed: -0.96,
        speedWaveAmp: 0.18,
        speedWaveFreq: 0.75,
        initialAngle: 1.0,
        bayJunctions: ['h1:v3', 'h1:v4', 'h2:v3', 'h2:v4'],
      },
      {
        id: 'rot-3',
        label: 'D5',
        x: 506,
        y: 418,
        radius: 21,
        armCount: 2,
        armLength: 96,
        spinSpeed: 0.96,
        speedWaveAmp: 0.18,
        speedWaveFreq: 0.75,
        initialAngle: 2.1,
        bayJunctions: ['h2:v2', 'h2:v3', 'h3:v2', 'h3:v3'],
      },
    ],
    dampeners: [
      { id: 'damp-1', railIds: ['h1', 'h2'], xMin: 195, xMax: 1005, sweepSpeed: 0.92, phaseOffset: 0.1, width: 90, cycleSeconds: 3.3, offBeatOffset: 0.3, telegraphRatio: 0.22, activeRatio: 0.26 },
      { id: 'damp-2', railIds: ['h2', 'h3'], xMin: 195, xMax: 1005, sweepSpeed: 1.02, phaseOffset: 2.0, width: 90, cycleSeconds: 3.3, offBeatOffset: 0.8, telegraphRatio: 0.22, activeRatio: 0.26 },
    ],
  },
  {
    id: 6,
    name: 'Resonant Basilica',
    amphitheater: 'Amphitheater VI',
    difficulty: 'Tier VI',
    tuningNote: '4×4 cathedral bus • 3 rotors • Off-beat clutch window',
    targetFlowSeconds: 22,
    objective: {
      summary: 'Sustain 22s at ≥80% DC & land 1 clutch timing',
      targetFlowSeconds: 22,
      minSwitches: 3,
      minBestCombo: 3,
      minClutchTimings: 1,
      minDcFlowPercent: 80,
    },
    horizontalRails: [
      { id: 'h1', label: 'Crown Rail', y: 158 },
      { id: 'h2', label: 'Choir Rail', y: 274 },
      { id: 'h3', label: 'Nave Rail', y: 390 },
      { id: 'h4', label: 'Crypt Rail', y: 506 },
    ],
    verticalRails: [
      { id: 'v1', label: 'Bus C4', note: 'C4', noteHz: 261.63, x: 265 },
      { id: 'v2', label: 'Bus D4', note: 'D4', noteHz: 293.66, x: 488 },
      { id: 'v3', label: 'Bus G4', note: 'G4', noteHz: 392.0, x: 712 },
      { id: 'v4', label: 'Bus C5', note: 'C5', noteHz: 523.25, x: 935 },
    ],
    junctions: makeGridJunctions(['h1', 'h2', 'h3', 'h4'], ['v1', 'v2', 'v3', 'v4']),
    connections: makeFullGridConnections(
      ['h1', 'h2', 'h3', 'h4'],
      ['v1', 'v2', 'v3', 'v4'],
      [['h1:v2', 'h1:v3'], ['h2:v1', 'h3:v1'], ['h3:v4', 'h4:v4']]
    ),
    nodes: [
      { id: 'n1', charge: CHARGE.POSITIVE, junctionId: 'h1:v1' },
      { id: 'n2', charge: CHARGE.NEGATIVE, junctionId: 'h1:v4' },
      { id: 'n3', charge: CHARGE.POSITIVE, junctionId: 'h2:v2' },
      { id: 'n4', charge: CHARGE.NEGATIVE, junctionId: 'h2:v3' },
      { id: 'n5', charge: CHARGE.NEGATIVE, junctionId: 'h3:v1' },
      { id: 'n6', charge: CHARGE.POSITIVE, junctionId: 'h3:v4' },
    ],
    rotors: [
      {
        id: 'rot-1',
        label: 'D4',
        x: 376,
        y: 216,
        radius: 20,
        armCount: 3,
        armLength: 76,
        spinSpeed: 1.02,
        speedWaveAmp: 0.24,
        speedWaveFreq: 0.9,
        initialAngle: 0.5,
        bayJunctions: ['h1:v1', 'h1:v2', 'h2:v1', 'h2:v2'],
      },
      {
        id: 'rot-2',
        label: 'G4',
        x: 824,
        y: 332,
        radius: 20,
        armCount: 3,
        armLength: 76,
        spinSpeed: -1.06,
        speedWaveAmp: 0.24,
        speedWaveFreq: 0.95,
        initialAngle: 1.4,
        bayJunctions: ['h2:v3', 'h2:v4', 'h3:v3', 'h3:v4'],
      },
      {
        id: 'rot-3',
        label: 'C5',
        x: 600,
        y: 448,
        radius: 20,
        armCount: 2,
        armLength: 76,
        spinSpeed: 1.08,
        speedWaveAmp: 0.2,
        speedWaveFreq: 0.8,
        initialAngle: 2.2,
        bayJunctions: ['h3:v2', 'h3:v3', 'h4:v2', 'h4:v3'],
      },
    ],
    dampeners: [
      { id: 'damp-1', railIds: ['h1', 'h2'], xMin: 205, xMax: 995, sweepSpeed: 1.05, phaseOffset: 0.5, width: 92, cycleSeconds: 3.1, offBeatOffset: 0.25, telegraphRatio: 0.22, activeRatio: 0.27 },
      { id: 'damp-2', railIds: ['h3', 'h4'], xMin: 205, xMax: 995, sweepSpeed: 1.12, phaseOffset: 2.6, width: 92, cycleSeconds: 3.1, offBeatOffset: 0.75, telegraphRatio: 0.22, activeRatio: 0.27 },
    ],
  },
  {
    id: 7,
    name: 'Polyphonic Bowl',
    amphitheater: 'Amphitheater VII',
    difficulty: 'Tier VII',
    tuningNote: '4×5 bowl • 3 staggered dampeners • 7 charge nodes',
    targetFlowSeconds: 24,
    objective: {
      summary: 'Sustain 24s at ≥80% DC • 4 switches & ×3 combo',
      targetFlowSeconds: 24,
      minSwitches: 4,
      minBestCombo: 3,
      minClutchTimings: 0,
      minDcFlowPercent: 80,
    },
    horizontalRails: [
      { id: 'h1', label: 'Tier A', y: 158 },
      { id: 'h2', label: 'Tier B', y: 274 },
      { id: 'h3', label: 'Tier C', y: 390 },
      { id: 'h4', label: 'Tier D', y: 506 },
    ],
    verticalRails: [
      { id: 'v1', label: 'Bus C4', note: 'C4', noteHz: 261.63, x: 230 },
      { id: 'v2', label: 'Bus D4', note: 'D4', noteHz: 293.66, x: 415 },
      { id: 'v3', label: 'Bus E4', note: 'E4', noteHz: 329.63, x: 600 },
      { id: 'v4', label: 'Bus G4', note: 'G4', noteHz: 392.0, x: 785 },
      { id: 'v5', label: 'Bus C5', note: 'C5', noteHz: 523.25, x: 970 },
    ],
    junctions: makeGridJunctions(['h1', 'h2', 'h3', 'h4'], ['v1', 'v2', 'v3', 'v4', 'v5']),
    connections: makeFullGridConnections(
      ['h1', 'h2', 'h3', 'h4'],
      ['v1', 'v2', 'v3', 'v4', 'v5'],
      [['h1:v3', 'h2:v3'], ['h2:v2', 'h2:v3'], ['h3:v3', 'h3:v4'], ['h3:v5', 'h4:v5']]
    ),
    nodes: [
      { id: 'n1', charge: CHARGE.POSITIVE, junctionId: 'h1:v1' },
      { id: 'n2', charge: CHARGE.NEGATIVE, junctionId: 'h1:v4' },
      { id: 'n3', charge: CHARGE.POSITIVE, junctionId: 'h2:v2' },
      { id: 'n4', charge: CHARGE.NEGATIVE, junctionId: 'h2:v5' },
      { id: 'n5', charge: CHARGE.POSITIVE, junctionId: 'h3:v3' },
      { id: 'n6', charge: CHARGE.NEGATIVE, junctionId: 'h3:v1' },
      { id: 'n7', charge: CHARGE.POSITIVE, junctionId: 'h4:v4' },
    ],
    rotors: [
      {
        id: 'rot-1',
        label: 'D4',
        x: 322,
        y: 216,
        radius: 20,
        armCount: 3,
        armLength: 74,
        spinSpeed: 1.14,
        speedWaveAmp: 0.28,
        speedWaveFreq: 1.0,
        initialAngle: 0.2,
        bayJunctions: ['h1:v1', 'h1:v2', 'h2:v1', 'h2:v2'],
      },
      {
        id: 'rot-2',
        label: 'E4',
        x: 508,
        y: 332,
        radius: 20,
        armCount: 4,
        armLength: 74,
        spinSpeed: -1.18,
        speedWaveAmp: 0.28,
        speedWaveFreq: 1.1,
        initialAngle: 0.9,
        bayJunctions: ['h2:v2', 'h2:v3', 'h3:v2', 'h3:v3'],
      },
      {
        id: 'rot-3',
        label: 'G4',
        x: 878,
        y: 332,
        radius: 20,
        armCount: 3,
        armLength: 74,
        spinSpeed: 1.18,
        speedWaveAmp: 0.28,
        speedWaveFreq: 1.05,
        initialAngle: 1.7,
        bayJunctions: ['h2:v4', 'h2:v5', 'h3:v4', 'h3:v5'],
      },
    ],
    dampeners: [
      { id: 'damp-1', railIds: ['h1', 'h2'], xMin: 190, xMax: 1010, sweepSpeed: 1.15, phaseOffset: 0.2, width: 92, cycleSeconds: 2.9, offBeatOffset: 0.2, telegraphRatio: 0.21, activeRatio: 0.27 },
      { id: 'damp-2', railIds: ['h2', 'h3'], xMin: 190, xMax: 1010, sweepSpeed: 1.25, phaseOffset: 2.1, width: 92, cycleSeconds: 2.9, offBeatOffset: 0.55, telegraphRatio: 0.21, activeRatio: 0.27 },
      { id: 'damp-3', railIds: ['h3', 'h4'], xMin: 190, xMax: 1010, sweepSpeed: 1.08, phaseOffset: 4.2, width: 92, cycleSeconds: 2.9, offBeatOffset: 0.85, telegraphRatio: 0.21, activeRatio: 0.27 },
    ],
  },
  {
    id: 8,
    name: 'Grand Resonance Bowl',
    amphitheater: 'Amphitheater VIII',
    difficulty: 'Tier VIII',
    tuningNote: '4×5 full matrix • Quad 4-arm rotors • 8 charge nodes',
    targetFlowSeconds: 26,
    objective: {
      summary: 'Sustain 26s at ≥85% DC • 1 clutch & ×4 combo',
      targetFlowSeconds: 26,
      minSwitches: 4,
      minBestCombo: 4,
      minClutchTimings: 1,
      minDcFlowPercent: 85,
    },
    horizontalRails: [
      { id: 'h1', label: 'Crown Bus', y: 158 },
      { id: 'h2', label: 'Upper Arc', y: 274 },
      { id: 'h3', label: 'Lower Arc', y: 390 },
      { id: 'h4', label: 'Foundation', y: 506 },
    ],
    verticalRails: [
      { id: 'v1', label: 'Bus C4', note: 'C4', noteHz: 261.63, x: 225 },
      { id: 'v2', label: 'Bus D4', note: 'D4', noteHz: 293.66, x: 412 },
      { id: 'v3', label: 'Bus G4', note: 'G4', noteHz: 392.0, x: 600 },
      { id: 'v4', label: 'Bus A4', note: 'A4', noteHz: 440.0, x: 788 },
      { id: 'v5', label: 'Bus E5', note: 'E5', noteHz: 659.25, x: 975 },
    ],
    junctions: makeGridJunctions(['h1', 'h2', 'h3', 'h4'], ['v1', 'v2', 'v3', 'v4', 'v5']),
    connections: makeFullGridConnections(
      ['h1', 'h2', 'h3', 'h4'],
      ['v1', 'v2', 'v3', 'v4', 'v5'],
      [['h1:v1', 'h1:v2'], ['h2:v3', 'h3:v3'], ['h2:v4', 'h2:v5'], ['h4:v2', 'h4:v3']]
    ),
    nodes: [
      { id: 'n1', charge: CHARGE.POSITIVE, junctionId: 'h1:v2' },
      { id: 'n2', charge: CHARGE.NEGATIVE, junctionId: 'h1:v5' },
      { id: 'n3', charge: CHARGE.POSITIVE, junctionId: 'h2:v1' },
      { id: 'n4', charge: CHARGE.NEGATIVE, junctionId: 'h2:v3' },
      { id: 'n5', charge: CHARGE.POSITIVE, junctionId: 'h3:v4' },
      { id: 'n6', charge: CHARGE.NEGATIVE, junctionId: 'h3:v2' },
      { id: 'n7', charge: CHARGE.POSITIVE, junctionId: 'h4:v5' },
      { id: 'n8', charge: CHARGE.NEGATIVE, junctionId: 'h4:v1' },
    ],
    rotors: [
      {
        id: 'rot-1',
        label: 'C4',
        x: 318,
        y: 216,
        radius: 20,
        armCount: 4,
        armLength: 74,
        spinSpeed: 1.24,
        speedWaveAmp: 0.32,
        speedWaveFreq: 1.15,
        initialAngle: 0.1,
        bayJunctions: ['h1:v1', 'h1:v2', 'h2:v1', 'h2:v2'],
      },
      {
        id: 'rot-2',
        label: 'G4',
        x: 694,
        y: 216,
        radius: 20,
        armCount: 4,
        armLength: 74,
        spinSpeed: -1.28,
        speedWaveAmp: 0.32,
        speedWaveFreq: 1.2,
        initialAngle: 0.8,
        bayJunctions: ['h1:v3', 'h1:v4', 'h2:v3', 'h2:v4'],
      },
      {
        id: 'rot-3',
        label: 'A4',
        x: 506,
        y: 448,
        radius: 20,
        armCount: 4,
        armLength: 74,
        spinSpeed: 1.32,
        speedWaveAmp: 0.34,
        speedWaveFreq: 1.25,
        initialAngle: 1.5,
        bayJunctions: ['h3:v2', 'h3:v3', 'h4:v2', 'h4:v3'],
      },
      {
        id: 'rot-4',
        label: 'E5',
        x: 882,
        y: 448,
        radius: 20,
        armCount: 4,
        armLength: 74,
        spinSpeed: -1.36,
        speedWaveAmp: 0.34,
        speedWaveFreq: 1.3,
        initialAngle: 2.2,
        bayJunctions: ['h3:v4', 'h3:v5', 'h4:v4', 'h4:v5'],
      },
    ],
    dampeners: [
      { id: 'damp-1', railIds: ['h1', 'h2'], xMin: 185, xMax: 1015, sweepSpeed: 1.28, phaseOffset: 0, width: 94, cycleSeconds: 2.7, offBeatOffset: 0.15, telegraphRatio: 0.2, activeRatio: 0.28 },
      { id: 'damp-2', railIds: ['h2', 'h3'], xMin: 185, xMax: 1015, sweepSpeed: 1.38, phaseOffset: 2.1, width: 94, cycleSeconds: 2.7, offBeatOffset: 0.5, telegraphRatio: 0.2, activeRatio: 0.28 },
      { id: 'damp-3', railIds: ['h3', 'h4'], xMin: 185, xMax: 1015, sweepSpeed: 1.22, phaseOffset: 4.3, width: 94, cycleSeconds: 2.7, offBeatOffset: 0.82, telegraphRatio: 0.2, activeRatio: 0.28 },
    ],
  },
]);

export function getLevelById(levelId) {
  return LEVELS.find((lvl) => lvl.id === levelId) || LEVELS[0];
}

export function createLevelRuntime(levelId) {
  const blueprint = getLevelById(levelId);
  const hMap = new Map(blueprint.horizontalRails.map((r) => [r.id, r]));
  const vMap = new Map(blueprint.verticalRails.map((r) => [r.id, r]));

  const junctions = blueprint.junctions.map((j) => {
    const hr = hMap.get(j.hId);
    const vr = vMap.get(j.vId);
    return {
      ...j,
      x: vr ? vr.x : 0,
      y: hr ? hr.y : 0,
    };
  });
  const jMap = new Map(junctions.map((j) => [j.id, j]));

  const malletBars = blueprint.verticalRails.map((vr) => ({
    id: `mallet-${vr.id}`,
    vRailId: vr.id,
    note: vr.note,
    noteHz: vr.noteHz,
    x: vr.x,
    y: 618,
    width: 96,
    height: 50,
    strikeTimer: 0,
  }));

  return {
    id: blueprint.id,
    name: blueprint.name,
    amphitheater: blueprint.amphitheater,
    difficulty: blueprint.difficulty,
    tuningNote: blueprint.tuningNote,
    targetFlowSeconds: blueprint.targetFlowSeconds,
    objective: { ...blueprint.objective },
    horizontalRails: blueprint.horizontalRails.map((r) => ({
      ...r,
      activeCharges: [],
      hasFault: false,
      isEnergized: false,
    })),
    verticalRails: blueprint.verticalRails.map((r) => ({
      ...r,
      activeCharges: [],
      hasFault: false,
      isEnergized: false,
    })),
    junctions,
    connections: blueprint.connections.map(([a, b]) => [a, b]),
    renderedConnections: [],
    targetIndicators: [],
    effects: [],
    particles: [],
    collisionCooldowns: new Map(),
    selectedNodeId: null,
    nodes: blueprint.nodes.map((n) => {
      const j = jMap.get(n.junctionId) || junctions[0];
      return {
        ...n,
        x: j.x,
        y: j.y,
        fromX: j.x,
        fromY: j.y,
        targetX: j.x,
        targetY: j.y,
        fromJunctionId: j.id,
        isMoving: false,
        moveProgress: 1,
        transitDuration: 0.28,
        isHovered: false,
        isDampened: false,
        isDampenerTelegraphing: false,
        activeDampenerId: null,
        rejectTimer: 0,
        hitCooldown: 0,
        rewardCooldown: 0,
        lastRewardedFromId: null,
      };
    }),
    malletBars,
    rotors: blueprint.rotors.map((rot) => ({
      ...rot,
      angle: rot.initialAngle || 0,
      currentSpinSpeed: rot.spinSpeed,
      targetSpinSpeed: rot.spinSpeed,
      isColliding: false,
      collisionTimer: 0,
      bayAnchors: (rot.bayJunctions || [])
        .map((jid) => jMap.get(jid))
        .filter(Boolean)
        .map((j) => ({ id: j.id, x: j.x, y: j.y })),
    })),
    dampeners: blueprint.dampeners.map((d) => {
      let minRailY = Infinity;
      let maxRailY = -Infinity;
      for (const rId of d.railIds) {
        const hr = hMap.get(rId);
        if (hr) {
          if (hr.y < minRailY) minRailY = hr.y;
          if (hr.y > maxRailY) maxRailY = hr.y;
        }
      }
      return {
        ...d,
        minY: minRailY < Infinity ? minRailY - 34 : 0,
        maxY: maxRailY > -Infinity ? maxRailY + 34 : 0,
        currentX: (d.xMin + d.xMax) * 0.5,
        phase: 'IDLE',
        isTelegraphing: false,
        isActive: false,
        telegraphProgress: 0,
        activeProgress: 0,
        clampFlash: 0,
      };
    }),
    _railBounds: {
      minX: Math.min(...blueprint.verticalRails.map((v) => v.x)) - 95,
      maxX: Math.max(...blueprint.verticalRails.map((v) => v.x)) + 95,
      minY: Math.min(...blueprint.horizontalRails.map((h) => h.y)) - 42,
      maxY: Math.max(...blueprint.horizontalRails.map((h) => h.y)) + 42,
    },
  };
}
