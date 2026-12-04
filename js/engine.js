import { GAME_STATES, ROTOR_SPEED_PRESETS, SIM_CONFIG } from './config.js';
import {
  checkNodeOverlapCollision,
  findJunctionAtPoint,
  findMalletBarAtPoint,
  findNodeAtPoint,
  isJunctionDampened,
  isTransitionBlockedByRotor,
} from './collision.js';
import { LEVELS, createLevelRuntime } from './levels.js';
import { evaluateTargetIndicators } from './network.js';
import {
  attemptNodeSwitch,
  findJunctionInDirection,
  spawnInteractionEffect,
  spawnParticles,
  stepMenuPhysics,
  stepPlayingPhysics,
  tickVisualEffects,
} from './physics.js';
import { GameStateManager } from './state.js';
import { TutorialController } from './tutorial.js';

/**
 * Core HTML5 Canvas game engine.
 * Owns the single requestAnimationFrame loop, delta-time clamping,
 * visibility pause protection, and coordination across state, network,
 * physics, input, audio, and rendering.
 */
export class GameEngine {
  constructor({ renderer, audio, input = null, onStateChange, onHudUpdate, onTutorialUpdate, onAnimate, onToast }) {
    this.renderer = renderer;
    this.audio = audio;
    this.input = input;
    this.onStateChange = onStateChange;
    this.onHudUpdate = onHudUpdate;
    this.onTutorialUpdate = onTutorialUpdate;
    this.onAnimate = onAnimate;
    this.onToast = onToast;

    this.stateManager = new GameStateManager();
    this.renderer?.setQuality?.(this.stateManager.graphicsQuality);
    this.tutorial = new TutorialController();
    this.level = createLevelRuntime(this.stateManager.selectedLevelId);
    this.stateManager.resetToMenuPreview(this.level);

    this._isRunning = false;
    this._rafId = null;
    this._lastTimestamp = 0;
    this._lastHudEmitAt = -1;
    this._lastFaultToastAt = -10;
    this._lastSessionSaveAt = 0;
    this._completionProcessed = false;

    this._tick = this._tick.bind(this);
    this._onVisibilityChange = this._handleVisibilityChange.bind(this);
    this._unsubscribeState = this.stateManager.subscribe((snapshot) => {
      this.onStateChange?.(snapshot);
    });
  }

  attachInput(input) {
    this.input = input;
  }

  start() {
    if (this._isRunning) return;
    this._isRunning = true;

    document.addEventListener('visibilitychange', this._onVisibilityChange);
    stepMenuPhysics(this.stateManager, this.level, 0);
    this.stateManager.notify(this.level);
    this._emitHudUpdate();

    this._lastTimestamp = performance.now();
    this._scheduleNextFrame();

    if (this.stateManager.hadStorageRecovery) {
      this.onToast?.('Corrupted save data detected — restored safe defaults.', true);
    }
  }

  stop() {
    this._isRunning = false;
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
  }

  _scheduleNextFrame() {
    if (!this._isRunning || this._rafId !== null) return;
    this._rafId = requestAnimationFrame(this._tick);
  }

  _handleVisibilityChange() {
    if (document.hidden) {
      if (this.stateManager.state === GAME_STATES.PLAYING) {
        this.pause();
      }
    } else {
      this._lastTimestamp = performance.now();
    }
  }

  setReducedMotion(enabled) {
    this.stateManager.reducedMotion = Boolean(enabled);
    this.stateManager.savePreferences();
  }

  setShowHints(enabled) {
    this.stateManager.showHints = Boolean(enabled);
    this.stateManager.savePreferences();
  }

  setGraphicsQuality(quality) {
    this.stateManager.graphicsQuality = quality;
    const saved = this.stateManager.savePreferences();
    this.renderer?.setQuality?.(saved.graphicsQuality);
    return saved.graphicsQuality;
  }

  setRotorSpeedMultiplier(multiplier) {
    const clamped = Math.max(0.5, Math.min(2.0, Number(multiplier) || 1.0));
    this.stateManager.rotorSpeedMultiplier = clamped;
    this.stateManager.savePreferences();
    this._emitHudUpdate();
    return clamped;
  }

  resetUserPreferences() {
    this.stateManager.reducedMotion = false;
    this.stateManager.showHints = true;
    this.stateManager.rotorSpeedMultiplier = 1.0;
    this.stateManager.graphicsQuality = 'high';
    const saved = this.stateManager.savePreferences();
    this.renderer?.setQuality?.(saved.graphicsQuality);
    this._emitHudUpdate();
    return saved;
  }

  cycleRotorSpeed() {
    const current = this.stateManager.rotorSpeedMultiplier;
    const idx = ROTOR_SPEED_PRESETS.findIndex((p) => Math.abs(p - current) < 0.05);
    const next = ROTOR_SPEED_PRESETS[(idx + 1) % ROTOR_SPEED_PRESETS.length];
    this.setRotorSpeedMultiplier(next);
    this.onToast?.(`Rotor speed set to ${next.toFixed(2).replace(/\.00$/, '.0')}×`, false);
    return next;
  }

  selectLevel(levelId) {
    if (!this.stateManager.selectLevel(levelId)) {
      this.onToast?.('Complete the previous amphitheater to unlock this stage.', true);
      return false;
    }
    if (this.stateManager.state === GAME_STATES.MENU) {
      this.level = createLevelRuntime(this.stateManager.selectedLevelId);
      this.stateManager.resetToMenuPreview(this.level);
      stepMenuPhysics(this.stateManager, this.level, 0);
      this._emitHudUpdate();
    }
    return true;
  }

  startLevel(levelId = this.stateManager.selectedLevelId, options = {}) {
    if (!this.stateManager.isLevelUnlocked(levelId)) {
      this.onToast?.('Stage locked — complete previous stage first.', true);
      return false;
    }
    this.audio.unlock();
    this.stateManager.selectLevel(levelId);
    this.stateManager.clearSessionCheckpoint();
    this.level = createLevelRuntime(this.stateManager.selectedLevelId);
    this.stateManager.resetForLevel(this.level);

    const runTutorial =
      options.tutorial === true ||
      (options.tutorial !== false && levelId === 1 && !this.stateManager.tutorialCompleted);
    if (runTutorial) {
      this.tutorial.start(this.stateManager);
    } else {
      this.tutorial.stop(this.stateManager, false);
    }

    this.input?.clearQueue();
    this._lastHudEmitAt = -1;
    this._lastFaultToastAt = -10;
    this._lastSessionSaveAt = 0;
    this._completionProcessed = false;

    stepPlayingPhysics(this.stateManager, this.level, 0);
    this.stateManager.setState(GAME_STATES.PLAYING);
    this.stateManager.notify(this.level);
    this._emitHudUpdate();
    this._emitTutorialUpdate();
    if (runTutorial) {
      this.onToast?.('Guided Tutorial started — follow the step card or click Skip anytime.', false);
    } else {
      const objText = this.level.objective?.summary || this.level.tuningNote;
      this.onToast?.(`Stage ${this.level.id}: ${objText}`, false);
    }
    return true;
  }

  resumeSavedSession() {
    const session = this.stateManager.savedSession;
    if (!session || !this.stateManager.isLevelUnlocked(session.levelId)) {
      return this.startLevel();
    }
    this.audio.unlock();
    this.tutorial.stop(this.stateManager, false);
    this.stateManager.selectLevel(session.levelId);
    this.level = createLevelRuntime(session.levelId);
    this.stateManager.restoreSession(session, this.level);

    this.input?.clearQueue();
    this._lastHudEmitAt = -1;
    this._lastFaultToastAt = -10;
    this._lastSessionSaveAt = session.stageTimerSeconds;
    this._completionProcessed = false;

    stepPlayingPhysics(this.stateManager, this.level, 0);
    this.stateManager.setState(GAME_STATES.PLAYING);
    this.stateManager.notify(this.level);
    this._emitHudUpdate();
    this._emitTutorialUpdate();
    this.onToast?.(
      `Resumed Stage ${this.level.id} (${this.stateManager.stageSyncPercent}% Sync)`,
      false
    );
    return true;
  }

  startTutorial() {
    this.startLevel(1, { tutorial: true });
  }

  advanceTutorial() {
    if (!this.tutorial.isActive) return;
    const stillActive = this.tutorial.advance(this.stateManager);
    this._emitTutorialUpdate();
    this._emitHudUpdate();
    if (!stillActive) {
      this.audio.playNodeSelect(392.0);
      this.onToast?.('Tutorial complete! Sustain DC Flow to finish Stage 1.', false);
    }
  }

  skipTutorial() {
    if (!this.tutorial.isActive) return;
    this.tutorial.skip(this.stateManager);
    this._emitTutorialUpdate();
    this._emitHudUpdate();
    this.onToast?.('Tutorial skipped — Stage 1 free play active.', false);
  }

  resetProgress() {
    this.stateManager.resetSavedProgress();
    this.level = createLevelRuntime(1);
    this.stateManager.resetToMenuPreview(this.level);
    stepMenuPhysics(this.stateManager, this.level, 0);
    this.stateManager.notify(this.level);
    this._emitHudUpdate();
    this.onToast?.('Saved progression reset to Stage 1.', false);
  }

  restartLevel() {
    if (this.stateManager.state === GAME_STATES.MENU) return;
    this.startLevel(this.stateManager.selectedLevelId, {
      tutorial: this.tutorial.isActive ? true : null,
    });
  }

  nextLevel() {
    const nextId =
      this.stateManager.selectedLevelId < LEVELS.length
        ? this.stateManager.selectedLevelId + 1
        : 1;
    this.startLevel(nextId);
  }

  pause() {
    if (this.stateManager.setState(GAME_STATES.PAUSED)) {
      this.stateManager.saveSessionCheckpoint(this.level);
      this.renderer.canvas.style.cursor = 'default';
      this.stateManager.notify(this.level);
    }
  }

  resume() {
    if (this.stateManager.setState(GAME_STATES.PLAYING)) {
      this._lastTimestamp = performance.now();
      this.input?.clearQueue();
      this.stateManager.notify(this.level);
      this._emitTutorialUpdate();
    }
  }

  togglePause() {
    if (this.stateManager.state === GAME_STATES.PLAYING) {
      this.pause();
    } else if (this.stateManager.state === GAME_STATES.PAUSED) {
      this.resume();
    }
  }

  returnToMenu() {
    this.tutorial.stop(this.stateManager, false);
    this.stateManager.recordRunEndStats();
    this.level = createLevelRuntime(this.stateManager.selectedLevelId);
    this.stateManager.resetToMenuPreview(this.level);
    this.input?.clearQueue();
    this.renderer.canvas.style.cursor = 'default';
    this.stateManager.setState(GAME_STATES.MENU);
    stepMenuPhysics(this.stateManager, this.level, 0);
    this.stateManager.notify(this.level);
    this._emitHudUpdate();
    this._emitTutorialUpdate();
  }

  _tick(timestamp) {
    this._rafId = null;
    if (!this._isRunning) return;

    const rawDt = (timestamp - this._lastTimestamp) / 1000;
    this._lastTimestamp = timestamp;
    const dt = Math.min(Math.max(rawDt, 0), SIM_CONFIG.MAX_DT);

    this.processInput();
    this.update(dt);
    this.onAnimate?.(dt, this.stateManager.reducedMotion);
    this.render();

    this._scheduleNextFrame();
  }

  processInput() {
    if (!this.input) return;

    if (this.stateManager.state !== GAME_STATES.PLAYING) {
      this.input.drainActions();
      return;
    }

    const hoverPt = this.input.getHoverPoint();
    const hoveredNode = findNodeAtPoint(this.level.nodes, hoverPt);
    const hoveredJunction =
      this.level.selectedNodeId && !hoveredNode
        ? findJunctionAtPoint(this.level.junctions, hoverPt)
        : null;
    const hoveredMallet =
      this.level.selectedNodeId && !hoveredNode && !hoveredJunction
        ? findMalletBarAtPoint(this.level.malletBars, hoverPt)
        : null;

    for (const node of this.level.nodes) {
      node.isHovered = hoveredNode ? node.id === hoveredNode.id : false;
    }

    this.renderer.canvas.style.cursor =
      hoveredNode || hoveredJunction || hoveredMallet ? 'pointer' : 'default';

    const actions = this.input.drainActions();
    for (const action of actions) {
      if (action.type === 'TAP') {
        this._handleTapAction(action.point);
      } else if (action.type === 'DRAG_SWITCH') {
        this._handleDragSwitchAction(action.from, action.to);
      } else if (action.type === 'CYCLE_NODE') {
        this._handleCycleNodeAction(action.step);
      } else if (action.type === 'SELECT_NODE_INDEX') {
        this._handleSelectNodeByIndex(action.index);
      } else if (action.type === 'MOVE_DIR') {
        this._handleMoveDirectionAction(action.dx, action.dy);
      }
    }

    if (this.tutorial.update(0, this.stateManager, this.level)) {
      this._emitTutorialUpdate();
    }
  }

  _handleCycleNodeAction(step = 1) {
    if (!this.level || this.level.nodes.length === 0) return;
    this.audio.unlock();
    const nodes = this.level.nodes;
    const currentIdx = nodes.findIndex((n) => n.id === this.level.selectedNodeId);
    const nextIdx =
      currentIdx === -1
        ? 0
        : (currentIdx + step + nodes.length) % nodes.length;
    const target = nodes[nextIdx];
    this.level.selectedNodeId = target.id;
    spawnInteractionEffect(this.level, { x: target.x, y: target.y, kind: 'select' });
    this.audio.playNodeSelect(293.66);
    this._refreshIndicators();
  }

  _handleSelectNodeByIndex(index) {
    if (!this.level || index < 0 || index >= this.level.nodes.length) return;
    this.audio.unlock();
    const target = this.level.nodes[index];
    this.level.selectedNodeId = target.id;
    spawnInteractionEffect(this.level, { x: target.x, y: target.y, kind: 'select' });
    this.audio.playNodeSelect(293.66);
    this._refreshIndicators();
  }

  _handleMoveDirectionAction(dx, dy) {
    if (!this.level || this.level.nodes.length === 0) return;
    this.audio.unlock();
    let selectedNode = this.level.nodes.find((n) => n.id === this.level.selectedNodeId) || null;
    if (!selectedNode) {
      selectedNode = this.level.nodes[0];
      this.level.selectedNodeId = selectedNode.id;
    }

    const targetJ = findJunctionInDirection(this.level, selectedNode.junctionId, dx, dy);
    if (!targetJ) {
      selectedNode.rejectTimer = 0.28;
      spawnInteractionEffect(this.level, { x: selectedNode.x, y: selectedNode.y, kind: 'fail' });
      this.audio.playDampenedThud();
      this.onToast?.('No rail junction in that direction.', true);
      this._refreshIndicators();
      return;
    }

    this._executeNodeSwitch(selectedNode, targetJ.id);
  }

  _handleDragSwitchAction(fromPoint, toPoint) {
    const node =
      findNodeAtPoint(this.level.nodes, fromPoint) ||
      this.level.nodes.find((n) => n.id === this.level.selectedNodeId) ||
      null;
    if (!node) return;

    this.level.selectedNodeId = node.id;
    const directTarget = findJunctionAtPoint(this.level.junctions, toPoint);
    if (directTarget && directTarget.id !== node.junctionId) {
      this._executeNodeSwitch(node, directTarget.id);
      return;
    }

    // Fallback to cardinal swipe direction if user dragged cleanly toward an adjacent rail
    const vx = toPoint.x - fromPoint.x;
    const vy = toPoint.y - fromPoint.y;
    const dx = Math.abs(vx) >= Math.abs(vy) ? Math.sign(vx) : 0;
    const dy = Math.abs(vy) > Math.abs(vx) ? Math.sign(vy) : 0;
    if (dx !== 0 || dy !== 0) {
      this._handleMoveDirectionAction(dx, dy);
    }
  }

  _handleTapAction(point) {
    if (this.stateManager.state !== GAME_STATES.PLAYING) return;
    this.audio.unlock();

    // 1. Check if player tapped a charge node (+ / -)
    const tappedNode = findNodeAtPoint(this.level.nodes, point);
    if (tappedNode) {
      if (this.level.selectedNodeId === tappedNode.id) {
        this.level.selectedNodeId = null;
      } else {
        this.level.selectedNodeId = tappedNode.id;
        spawnInteractionEffect(this.level, {
          x: tappedNode.x,
          y: tappedNode.y,
          kind: 'select',
        });
        const j = this.level.junctions.find((jn) => jn.id === tappedNode.junctionId);
        const mallet = j ? this.level.malletBars.find((b) => b.vRailId === j.vId) : null;
        this.audio.playNodeSelect(mallet?.noteHz || 329.63);
      }
      this._refreshIndicators();
      return;
    }

    const selectedNode = this.level.nodes.find((n) => n.id === this.level.selectedNodeId) || null;

    // 2. Check if player tapped a mallet pitch bar beneath a vertical rail
    const tappedMallet = findMalletBarAtPoint(this.level.malletBars, point);
    if (tappedMallet) {
      tappedMallet.strikeTimer = 0.25;
      if (!selectedNode) {
        this.audio.playMalletHit(tappedMallet.noteHz);
        this.onToast?.('Select a + or − charge node first to switch rails', false);
        return;
      }
      const currentJ = this.level.junctions.find((j) => j.id === selectedNode.junctionId);
      const targetJ = currentJ
        ? this.level.junctions.find(
            (j) => j.hId === currentJ.hId && j.vId === tappedMallet.vRailId
          )
        : null;
      if (!targetJ) {
        this.audio.playDampenedThud();
        this.onToast?.('No rail intersection on that mallet column.', true);
        return;
      }
      this._executeNodeSwitch(selectedNode, targetJ.id);
      return;
    }

    // 3. Check if player tapped a rail junction while a node is selected
    if (selectedNode) {
      const tappedJunction = findJunctionAtPoint(this.level.junctions, point);
      if (tappedJunction) {
        this._executeNodeSwitch(selectedNode, tappedJunction.id);
        return;
      }
      // Tapping empty stage clears selection
      this.level.selectedNodeId = null;
      this._refreshIndicators();
    }
  }

  _executeNodeSwitch(node, targetJunctionId) {
    const outcome = attemptNodeSwitch(this.stateManager, this.level, node, targetJunctionId);

    if (outcome.valid) {
      const isClutch = outcome.timingTier === 'CLUTCH';
      spawnInteractionEffect(this.level, {
        x: outcome.junction.x,
        y: outcome.junction.y,
        kind: isClutch ? 'bonus' : 'success',
      });
      spawnParticles(this.level, {
        x: outcome.junction.x,
        y: outcome.junction.y,
        kind: isClutch ? 'clutch' : 'mallet',
        count: isClutch ? 14 : 8,
        reducedMotion: this.stateManager.reducedMotion,
        graphicsQuality: this.stateManager.graphicsQuality,
      });
      if (isClutch && !outcome.rewardSuppressed) {
        this.audio.playTimingBonus(outcome.noteHz);
        this.onToast?.(`Off-Beat Clutch! +${outcome.bonusScore} pts (+Stability)`, false);
      } else {
        this.audio.playNodeSwitch(outcome.noteHz);
        if (outcome.rewardSuppressed) {
          this.onToast?.('Quick toggle — switch other nodes for combo bonus', false);
        } else if (outcome.comboStreak >= 2) {
          this.onToast?.(`Combo ×${outcome.comboStreak}! +${outcome.bonusScore} pts`, false);
        }
      }
      this._refreshIndicators();
      this._emitHudUpdate();
      return;
    }

    const targetJ = this.level.junctions.find((j) => j.id === targetJunctionId);
    spawnInteractionEffect(this.level, {
      x: targetJ ? targetJ.x : node.x,
      y: targetJ ? targetJ.y : node.y,
      kind: 'fail',
    });
    spawnParticles(this.level, {
      x: targetJ ? targetJ.x : node.x,
      y: targetJ ? targetJ.y : node.y,
      kind: outcome.dampened ? 'dampener' : 'collision',
      count: 9,
      reducedMotion: this.stateManager.reducedMotion,
      graphicsQuality: this.stateManager.graphicsQuality,
    });

    if (outcome.gameOver) {
      this._triggerGameOver(outcome.reason);
      return;
    }

    if (outcome.lifeLost) {
      this.audio.playFaultAlert();
    } else if (outcome.dampened) {
      this.audio.playDampenedThud();
    } else {
      this.audio.playInvalidAdjustment();
    }

    this.onToast?.(outcome.reason, true);
    this._refreshIndicators();
    this._emitHudUpdate();
  }

  _refreshIndicators() {
    const selectedNode = this.level.nodes.find((n) => n.id === this.level.selectedNodeId) || null;
    evaluateTargetIndicators(this.level, selectedNode, (node, targetJ) => {
      const blockedRotor = isTransitionBlockedByRotor(node, targetJ, this.level.rotors);
      const blockedDamp = node.isDampened || isJunctionDampened(targetJ, this.level.dampeners);
      const overlapAtTarget = checkNodeOverlapCollision(
        { id: node.id, junctionId: targetJ.id, x: targetJ.x, y: targetJ.y },
        this.level.nodes
      );
      return blockedRotor || blockedDamp || Boolean(overlapAtTarget);
    });
  }

  update(dt) {
    const state = this.stateManager.state;

    if (state === GAME_STATES.MENU) {
      stepMenuPhysics(this.stateManager, this.level, dt);
      this.audio.updateContinuousAudio(dt, { state });
      return;
    }

    if (state === GAME_STATES.LEVEL_COMPLETE || state === GAME_STATES.GAME_OVER) {
      this.stateManager.ambientSeconds += dt * 0.45;
      tickVisualEffects(this.level, dt);
      this.audio.updateContinuousAudio(dt, { state });
      return;
    }

    if (state !== GAME_STATES.PLAYING) {
      this.audio.updateContinuousAudio(dt, { state });
      return;
    }

    const outcome = stepPlayingPhysics(this.stateManager, this.level, dt);
    if (this.tutorial.update(dt, this.stateManager, this.level)) {
      this._emitTutorialUpdate();
    }
    this.audio.updateContinuousAudio(dt, {
      state,
      rotorRpm: this.stateManager.rotorRpm,
      rotorSpeedMultiplier: this.stateManager.rotorSpeedMultiplier,
      flowPercent: this.stateManager.flowPercent,
      anyDampenerActive: this.stateManager.anyDampenerActive,
      anyDampenerTelegraphing: this.stateManager.anyDampenerTelegraphing,
    });

    if (outcome.event === 'LEVEL_COMPLETE') {
      this._completeLevel();
      return;
    }

    if (outcome.event === 'GAME_OVER') {
      this._triggerGameOver(outcome.reason);
      return;
    }

    if (outcome.event === 'ROTOR_COLLISION') {
      this.audio.playDampenedThud();
      this.onToast?.(
        `Rotor ${outcome.rotor.label} deflected switch — time moves between blades!`,
        true
      );
      this._refreshIndicators();
      this._emitHudUpdate();
      return;
    }

    if (outcome.event === 'ROTOR_COLLISION_LIFE_LOST') {
      this.audio.playFaultAlert();
      this.onToast?.(
        `Rotor ${outcome.rotor.label} impact! Lives remaining: ${outcome.lives}`,
        true
      );
      this._refreshIndicators();
      this._emitHudUpdate();
      return;
    }

    if (outcome.event === 'NODE_OVERLAP') {
      if (outcome.lifeLost) {
        this.audio.playFaultAlert();
        this.onToast?.(`Node overlap collision! Lives remaining: ${outcome.lives}`, true);
      } else {
        this.audio.playDampenedThud();
        this.onToast?.('Nodes cannot overlap on the same rail junction!', true);
      }
      this._refreshIndicators();
      this._emitHudUpdate();
      return;
    }

    if (outcome.event === 'DAMPENER_DEFLECT') {
      if (outcome.lifeLost) {
        this.audio.playFaultAlert();
        this.onToast?.(`Dampener clamp deflection! Lives remaining: ${outcome.lives}`, true);
      } else {
        this.audio.playDampenedThud();
        this.onToast?.('Active dampener clamped rail — node deflected!', true);
      }
      this._refreshIndicators();
      this._emitHudUpdate();
      return;
    }

    if (outcome.event === 'LIFE_LOST') {
      this.audio.playFaultAlert();
      this.onToast?.(
        `Rail short on ${outcome.fault.railLabel}! Lives remaining: ${outcome.lives}`,
        true
      );
      this._emitHudUpdate();
      return;
    }

    if (outcome.event === 'BROKEN_LIFE_LOST') {
      this.audio.playFaultAlert();
      this.onToast?.(`Broken DC circuit! Lives remaining: ${outcome.lives}`, true);
      this._emitHudUpdate();
      return;
    }

    if (outcome.event === 'CIRCUIT_BROKEN') {
      this.audio.playFaultAlert();
      this.onToast?.('Circuit broken — restore + to − rail connection!', true);
      this._emitHudUpdate();
      return;
    }

    if (outcome.event === 'CIRCUIT_OPEN_ACTIVE') {
      if (this.stateManager.ambientSeconds - this._lastFaultToastAt > 2.2) {
        this._lastFaultToastAt = this.stateManager.ambientSeconds;
        this.onToast?.('Circuit open — DC flow interrupted!', true);
      }
    }

    if (outcome.event === 'FAULT_ACTIVE') {
      if (this.stateManager.ambientSeconds - this._lastFaultToastAt > 1.8) {
        this._lastFaultToastAt = this.stateManager.ambientSeconds;
        this.onToast?.(
          `Same-charge (${outcome.fault.charge}) collision on ${outcome.fault.railLabel}!`,
          true
        );
      }
    }

    if (this.stateManager.stageTimerSeconds - this._lastHudEmitAt >= 0.1) {
      this._lastHudEmitAt = this.stateManager.stageTimerSeconds;
      this._emitHudUpdate();
    }

    if (
      !this.tutorial.isActive &&
      this.stateManager.stageTimerSeconds - this._lastSessionSaveAt >= 1.5
    ) {
      this._lastSessionSaveAt = this.stateManager.stageTimerSeconds;
      this.stateManager.saveSessionCheckpoint(this.level);
    }
  }

  render() {
    this.renderer.render({
      state: this.stateManager.state,
      level: this.level,
      elapsedSeconds: this.stateManager.ambientSeconds,
      reducedMotion: this.stateManager.reducedMotion,
      tutorialCue:
        this.stateManager.state === GAME_STATES.PLAYING
          ? this.tutorial.getCanvasCue(this.level)
          : null,
    });
  }

  _completeLevel() {
    if (this.stateManager.state !== GAME_STATES.PLAYING || this._completionProcessed) {
      return;
    }
    this._completionProcessed = true;

    if (this.tutorial.isActive) {
      this.tutorial.stop(this.stateManager, true);
      this._emitTutorialUpdate();
    } else if (this.level.id === 1 && !this.stateManager.tutorialCompleted) {
      this.stateManager.markTutorialCompleted();
    }

    const prevUnlocked = this.stateManager.unlockedLevelId;
    this.stateManager.markLevelCompleted(this.level.id);
    this.audio.playStageComplete(this.level.id >= LEVELS.length);
    this.renderer.canvas.style.cursor = 'default';

    // Spawn celebratory resonance ripples & particles across all active nodes
    for (const node of this.level.nodes) {
      spawnInteractionEffect(this.level, { x: node.x, y: node.y, kind: 'bonus' });
      spawnParticles(this.level, {
        x: node.x,
        y: node.y,
        kind: 'clutch',
        count: 10,
        reducedMotion: this.stateManager.reducedMotion,
        graphicsQuality: this.stateManager.graphicsQuality,
      });
    }

    this.stateManager.setState(GAME_STATES.LEVEL_COMPLETE);
    this.stateManager.notify(this.level);
    this._emitHudUpdate();

    if (this.stateManager.unlockedLevelId > prevUnlocked) {
      this.onToast?.(`Stage ${this.stateManager.unlockedLevelId} unlocked!`, false);
    }
  }

  _triggerGameOver(reason) {
    if (this.stateManager.state !== GAME_STATES.PLAYING) {
      return;
    }
    if (this.tutorial.isActive) {
      this.tutorial.stop(this.stateManager, false);
      this._emitTutorialUpdate();
    }
    this.stateManager.recordRunEndStats();
    this.stateManager.faultReason = reason;
    this.audio.playGameOver();
    this.renderer.canvas.style.cursor = 'default';
    this.stateManager.setState(GAME_STATES.GAME_OVER);
    this.stateManager.notify(this.level);
    this._emitHudUpdate();
  }

  _emitHudUpdate() {
    this.onHudUpdate?.(this.stateManager.getSnapshot(this.level));
  }

  _emitTutorialUpdate() {
    this.onTutorialUpdate?.(this.tutorial.getOverlayState());
  }

  destroy() {
    if (
      this.stateManager.state === GAME_STATES.PLAYING ||
      this.stateManager.state === GAME_STATES.PAUSED
    ) {
      this.stateManager.saveSessionCheckpoint(this.level);
    }
    this.stop();
    this._unsubscribeState?.();
    this._unsubscribeState = null;
    this.input?.destroy();
    this.renderer?.destroy();
    this.audio?.destroy();
    this.stateManager?.destroy();
  }
}
