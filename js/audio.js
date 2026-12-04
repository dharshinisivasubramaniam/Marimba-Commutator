/**
 * Procedural Web Audio synthesizer tailored to percussion amphitheater acoustics.
 * Generates warm marimba-style mallet strikes, dampener thuds, fault tones,
 * and harmonic stage-complete chords without external audio assets.
 */

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this._pendingTimers = new Set();
  }

  /**
   * Lazily initialize or resume AudioContext on first user gesture.
   */
  unlock() {
    if (this.muted) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    return this.muted;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (!this.muted) {
      this.unlock();
    }
    return this.muted;
  }

  isMuted() {
    return this.muted;
  }

  /**
   * Play a resonant marimba bar strike (fundamental + subtle 4th harmonic overtone).
   */
  playMalletHit(freqHz = 329.63) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const masterGain = this.ctx.createGain();
    masterGain.gain.setValueAtTime(0.001, now);
    masterGain.gain.exponentialRampToValueAtTime(0.22, now + 0.008);
    masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    masterGain.connect(this.ctx.destination);

    const fundamental = this.ctx.createOscillator();
    fundamental.type = 'sine';
    fundamental.frequency.setValueAtTime(freqHz, now);
    fundamental.connect(masterGain);

    // Marimba-like 4x harmonic attack transient
    const overtoneGain = this.ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.001, now);
    overtoneGain.gain.exponentialRampToValueAtTime(0.08, now + 0.004);
    overtoneGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    overtoneGain.connect(this.ctx.destination);

    const overtone = this.ctx.createOscillator();
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freqHz * 4, now);
    overtone.connect(overtoneGain);

    fundamental.start(now);
    fundamental.stop(now + 0.45);
    overtone.start(now);
    overtone.stop(now + 0.11);
  }

  /**
   * Play a bright harmonic double-chime for clutch off-beat timing rewards.
   */
  playTimingBonus(freqHz = 392.0) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    this.playMalletHit(freqHz);
    const timerId = setTimeout(() => {
      this._pendingTimers.delete(timerId);
      if (!this.muted) {
        this.playMalletHit(freqHz * 1.5);
      }
    }, 65);
    this._pendingTimers.add(timerId);
  }

  /**
   * Play a muffled percussive thud when adjusting inside an acoustic dampener.
   */
  playDampenedThud() {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.14);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.2, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  /**
   * Play an electrical dissonance pulse on rail fault / game over.
   */
  playFaultAlert() {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const freqs = [146.83, 155.56]; // Minor second buzz
    freqs.forEach((hz) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(hz, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.08, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.36);
    });
  }

  /**
   * Play a gentle ascending pentatonic arpeggio on stage completion.
   */
  playStageComplete() {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const notes = [261.63, 329.63, 392.0, 523.25];
    notes.forEach((hz, idx) => {
      const delayMs = idx * 85;
      const timerId = setTimeout(() => {
        this._pendingTimers.delete(timerId);
        if (!this.muted) {
          this.playMalletHit(hz);
        }
      }, delayMs);
      this._pendingTimers.add(timerId);
    });
  }

  destroy() {
    for (const timerId of this._pendingTimers) {
      clearTimeout(timerId);
    }
    this._pendingTimers.clear();
    if (this.ctx && typeof this.ctx.close === 'function') {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
