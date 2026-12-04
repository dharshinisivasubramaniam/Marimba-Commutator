/**
 * Unified input handler for mouse, touch, and keyboard controls.
 * Translates DOM pointer events into logical 1200x720 stage coordinates.
 */

export class InputHandler {
  constructor({ canvas, toStageCoords, onStageTap, onStageHover, onPauseToggle, onRestart, onMuteToggle }) {
    this.canvas = canvas;
    this.toStageCoords = toStageCoords;
    this.onStageTap = onStageTap;
    this.onStageHover = onStageHover;
    this.onPauseToggle = onPauseToggle;
    this.onRestart = onRestart;
    this.onMuteToggle = onMuteToggle;

    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerLeave = this._handlePointerLeave.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);

    this._bind();
  }

  _bind() {
    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    this.canvas.addEventListener('pointermove', this._onPointerMove);
    this.canvas.addEventListener('pointerleave', this._onPointerLeave);
    window.addEventListener('keydown', this._onKeyDown);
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
    const pt = this._extractStagePoint(event);
    this.onStageTap?.(pt, event);
  }

  _handlePointerMove(event) {
    const pt = this._extractStagePoint(event);
    this.onStageHover?.(pt);
  }

  _handlePointerLeave() {
    this.onStageHover?.(null);
  }

  _handleKeyDown(event) {
    if (event.repeat) return;
    const targetTag = event.target?.tagName;
    if (targetTag === 'INPUT' || targetTag === 'TEXTAREA') return;

    if (event.code === 'Space' || event.code === 'Escape') {
      // Allow buttons to handle Space naturally if focused, unless Escape
      if (event.code === 'Space' && targetTag === 'BUTTON') return;
      event.preventDefault();
      this.onPauseToggle?.();
    } else if (event.code === 'KeyR') {
      this.onRestart?.();
    } else if (event.code === 'KeyM') {
      this.onMuteToggle?.();
    }
  }

  destroy() {
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    this.canvas.removeEventListener('pointermove', this._onPointerMove);
    this.canvas.removeEventListener('pointerleave', this._onPointerLeave);
    window.removeEventListener('keydown', this._onKeyDown);
  }
}
