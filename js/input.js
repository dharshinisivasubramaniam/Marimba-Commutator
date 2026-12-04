/**
 * Unified input handler for mouse, touch, and keyboard controls.
 * Buffers discrete stage/command actions for deterministic consumption
 * during the engine update() step, and guarantees clean listener teardown.
 */

export class InputHandler {
  constructor({ canvas, toStageCoords, onPauseToggle, onRestart, onMuteToggle }) {
    this.canvas = canvas;
    this.toStageCoords = toStageCoords;
    this.onPauseToggle = onPauseToggle;
    this.onRestart = onRestart;
    this.onMuteToggle = onMuteToggle;

    this._actionQueue = [];
    this._hoverPoint = null;
    this._abortController = new AbortController();

    this._bind();
  }

  _bind() {
    const signal = this._abortController.signal;

    this.canvas.addEventListener('pointerdown', (e) => this._handlePointerDown(e), { signal });
    this.canvas.addEventListener('pointermove', (e) => this._handlePointerMove(e), { signal });
    this.canvas.addEventListener('pointerleave', () => {
      this._hoverPoint = null;
    }, { signal });
    window.addEventListener('keydown', (e) => this._handleKeyDown(e), { signal });
  }

  _extractStagePoint(event) {
    const rect = this.canvas.getBoundingClientRect();
    const clientX = event.clientX - rect.left;
    const clientY = event.clientY - rect.top;
    return this.toStageCoords(clientX, clientY);
  }

  _handlePointerDown(event) {
    if (event.button !== undefined && event.button !== 0 && event.pointerType === 'mouse') {
      return;
    }
    const point = this._extractStagePoint(event);
    this._actionQueue.push({ type: 'TAP', point });
  }

  _handlePointerMove(event) {
    this._hoverPoint = this._extractStagePoint(event);
  }

  _handleKeyDown(event) {
    if (event.repeat) return;
    const targetTag = event.target?.tagName;
    if (targetTag === 'INPUT' || targetTag === 'TEXTAREA') return;

    if (event.code === 'Space' || event.code === 'Escape') {
      if (event.code === 'Space' && targetTag === 'BUTTON') return;
      event.preventDefault();
      this.onPauseToggle?.();
    } else if (event.code === 'KeyR') {
      this.onRestart?.();
    } else if (event.code === 'KeyM') {
      this.onMuteToggle?.();
    }
  }

  /**
   * Drain queued stage actions for processing inside engine.update(dt).
   */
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
    this._abortController.abort();
  }
}
