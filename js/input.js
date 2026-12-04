/**
 * Unified input handler for mouse clicks, touch taps/drags, and keyboard controls.
 * Buffers discrete actions for deterministic consumption during engine.update(),
 * prevents multi-touch / repeat / rapid-double-tap duplicates, and maps client
 * coordinates accurately into logical 1200x720 Canvas stage space.
 */

const ACTION_DEBOUNCE_MS = 85;
const DRAG_THRESHOLD_STAGE = 26;

export class InputHandler {
  constructor({
    canvas,
    toStageCoords,
    isGameplayActive,
    onEscapeOverride,
    onPauseToggle,
    onRestart,
    onMuteToggle,
  }) {
    this.canvas = canvas;
    this.toStageCoords = toStageCoords;
    this.isGameplayActive = isGameplayActive;
    this.onEscapeOverride = onEscapeOverride;
    this.onPauseToggle = onPauseToggle;
    this.onRestart = onRestart;
    this.onMuteToggle = onMuteToggle;

    this._actionQueue = [];
    this._hoverPoint = null;
    this._abortController = new AbortController();

    this._activePointerId = null;
    this._pointerDownPoint = null;
    this._didDrag = false;
    this._lastActionTime = 0;

    this._bind();
  }

  _bind() {
    const signal = this._abortController.signal;

    this.canvas.addEventListener('pointerdown', (e) => this._handlePointerDown(e), { signal });
    this.canvas.addEventListener('pointermove', (e) => this._handlePointerMove(e), { signal });
    this.canvas.addEventListener('pointerup', (e) => this._handlePointerUp(e), { signal });
    this.canvas.addEventListener('pointercancel', (e) => this._handlePointerCancel(e), { signal });
    this.canvas.addEventListener('pointerleave', () => {
      this._hoverPoint = null;
    }, { signal });
    window.addEventListener('keydown', (e) => this._handleKeyDown(e), { signal });
  }

  _extractStagePoint(event) {
    const rect = this.canvas.getBoundingClientRect();
    const clientX = event.clientX - rect.left;
    const clientY = event.clientY - rect.top;
    return this.toStageCoords(clientX, clientY, rect);
  }

  _canEnqueueAction(nowMs) {
    if (nowMs - this._lastActionTime < ACTION_DEBOUNCE_MS) {
      return false;
    }
    this._lastActionTime = nowMs;
    return true;
  }

  _handlePointerDown(event) {
    if (!event.isPrimary) return;
    if (event.button !== undefined && event.button !== 0 && event.pointerType === 'mouse') {
      return;
    }
    if (this._activePointerId !== null) return;

    const point = this._extractStagePoint(event);
    this._activePointerId = event.pointerId;
    this._pointerDownPoint = point;
    this._didDrag = false;
    this._hoverPoint = point;

    try {
      this.canvas.setPointerCapture?.(event.pointerId);
    } catch {
      // Ignore capture errors in synthetic/test environments
    }

    if (this._canEnqueueAction(performance.now())) {
      this._actionQueue.push({ type: 'TAP', point });
    }
  }

  _handlePointerMove(event) {
    if (!event.isPrimary) return;
    const point = this._extractStagePoint(event);
    this._hoverPoint = point;

    if (this._activePointerId === event.pointerId && this._pointerDownPoint) {
      const dx = point.x - this._pointerDownPoint.x;
      const dy = point.y - this._pointerDownPoint.y;
      if (dx * dx + dy * dy >= DRAG_THRESHOLD_STAGE * DRAG_THRESHOLD_STAGE) {
        this._didDrag = true;
      }
    }
  }

  _handlePointerUp(event) {
    if (this._activePointerId !== event.pointerId) return;
    const endPoint = this._extractStagePoint(event);
    const startPoint = this._pointerDownPoint;
    const wasDrag = this._didDrag;

    this._resetPointerTracking(event.pointerId);

    // Complete active drag gesture (bypass pointerdown debounce so fast swipes work)
    if (wasDrag && startPoint) {
      this._lastActionTime = performance.now();
      this._actionQueue.push({
        type: 'DRAG_SWITCH',
        from: startPoint,
        to: endPoint,
      });
    }
  }

  _handlePointerCancel(event) {
    if (this._activePointerId === event.pointerId) {
      this._resetPointerTracking(event.pointerId);
    }
  }

  _resetPointerTracking(pointerId) {
    try {
      if (this.canvas.hasPointerCapture?.(pointerId)) {
        this.canvas.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore release errors
    }
    this._activePointerId = null;
    this._pointerDownPoint = null;
    this._didDrag = false;
  }

  _handleKeyDown(event) {
    if (event.repeat) return;
    const targetTag = event.target?.tagName;
    if (targetTag === 'INPUT' || targetTag === 'TEXTAREA') return;

    if (event.code === 'Escape' && this.onEscapeOverride?.()) {
      event.preventDefault();
      return;
    }

    if (event.code === 'Space' || event.code === 'Escape') {
      if (event.code === 'Space' && targetTag === 'BUTTON') return;
      event.preventDefault();
      this.onPauseToggle?.();
      return;
    }

    if (event.code === 'KeyR') {
      this.onRestart?.();
      return;
    }

    if (event.code === 'KeyM') {
      this.onMuteToggle?.();
      return;
    }

    // Gameplay-only node selection & directional switching
    if (this.isGameplayActive && !this.isGameplayActive()) {
      return;
    }

    // Node cycling (Tab / KeyQ / KeyE)
    if (event.code === 'Tab' || event.code === 'KeyE') {
      event.preventDefault();
      if (this._canEnqueueAction(performance.now())) {
        this._actionQueue.push({ type: 'CYCLE_NODE', step: 1 });
      }
      return;
    }
    if (event.code === 'KeyQ') {
      event.preventDefault();
      if (this._canEnqueueAction(performance.now())) {
        this._actionQueue.push({ type: 'CYCLE_NODE', step: -1 });
      }
      return;
    }

    // Direct node number selection (1-8)
    const digitMatch = /^Digit([1-8])$/.exec(event.code);
    if (digitMatch) {
      if (this._canEnqueueAction(performance.now())) {
        this._actionQueue.push({ type: 'SELECT_NODE_INDEX', index: Number(digitMatch[1]) - 1 });
      }
      return;
    }

    // Directional rail switching (Arrows / WASD)
    const dirMap = {
      ArrowUp: { dx: 0, dy: -1 },
      KeyW: { dx: 0, dy: -1 },
      ArrowDown: { dx: 0, dy: 1 },
      KeyS: { dx: 0, dy: 1 },
      ArrowLeft: { dx: -1, dy: 0 },
      KeyA: { dx: -1, dy: 0 },
      ArrowRight: { dx: 1, dy: 0 },
      KeyD: { dx: 1, dy: 0 },
    };

    const dir = dirMap[event.code];
    if (dir) {
      event.preventDefault();
      if (this._canEnqueueAction(performance.now())) {
        this._actionQueue.push({ type: 'MOVE_DIR', dx: dir.dx, dy: dir.dy });
      }
    }
  }

  drainActions() {
    if (this._actionQueue.length === 0) return [];
    const actions = this._actionQueue.slice();
    this._actionQueue.length = 0;
    return actions;
  }

  getHoverPoint() {
    return this._hoverPoint;
  }

  clearQueue() {
    this._actionQueue.length = 0;
  }

  destroy() {
    this.clearQueue();
    this._hoverPoint = null;
    this._activePointerId = null;
    this._pointerDownPoint = null;
    this._abortController.abort();
  }
}
