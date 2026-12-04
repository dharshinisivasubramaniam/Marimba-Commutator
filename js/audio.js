import { GAME_STATES } from './config.js';
import { loadAudioPrefs, saveAudioPrefs } from './storage.js';

const MAX_CONCURRENT_VOICES = 14;

/**
 * Complete procedural Web Audio system for Marimba Commutator.
 * Manages percussion amphitheater ambience, mallet & switching SFX,
 * rotor-synchronized pulses, dampener activation cues, stage/victory/game-over
 * cadences, separate Music/SFX volume buses, autoplay-safe unlocking,
 * voice limiting, and localStorage preference persistence.
 */
export class AudioManager {
  constructor() {
    const saved = loadAudioPrefs();
    this.muted = saved.muted;
    this.musicVolume = saved.musicVolume;
    this.sfxVolume = saved.sfxVolume;

    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;

    this._isUnlocked = false;
    this._ambienceNodes = [];
    this._ambiencePulseTimer = 0;
    this._rotorPulseTimer = 0;
    this._dcPulseTimer = 0;
    this._prevDampActive = false;
    this._prevDampTele = false;

    this._activeVoices = 0;
    this._lastPlayedByKind = new Map();
    this._pendingTimers = new Set();
  }

  /**
   * Initialize and resume AudioContext strictly on user interaction.
   */
  unlock() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this._applyVolumesImmediate();
      this._startAmbienceBed();
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    this._isUnlocked = true;
    return true;
  }

  _applyVolumesImmediate() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setValueAtTime(this.muted ? 0 : 1, now);
    this.musicGain.gain.setValueAtTime(this.musicVolume * 0.22, now);
    this.sfxGain.gain.setValueAtTime(this.sfxVolume, now);
  }

  _applyVolumesSmooth() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 1, now, 0.03);
    this.musicGain.gain.setTargetAtTime(this.musicVolume * 0.22, now, 0.04);
    this.sfxGain.gain.setTargetAtTime(this.sfxVolume, now, 0.03);
  }

  _savePrefs() {
    saveAudioPrefs({
      muted: this.muted,
      musicVolume: this.musicVolume,
      sfxVolume: this.sfxVolume,
    });
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (!this.muted) {
      this.unlock();
    }
    this._applyVolumesSmooth();
    this._savePrefs();
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  isMuted() {
    return this.muted;
  }

  setMusicVolume(volume) {
    this.musicVolume = Math.max(0, Math.min(1, Number(volume) || 0));
    this._applyVolumesSmooth();
    this._savePrefs();
    return this.musicVolume;
  }

  setSfxVolume(volume) {
    this.sfxVolume = Math.max(0, Math.min(1, Number(volume) || 0));
    this._applyVolumesSmooth();
    this._savePrefs();
    return this.sfxVolume;
  }

  getPreferences() {
    return {
      muted: this.muted,
      musicVolume: this.musicVolume,
      sfxVolume: this.sfxVolume,
    };
  }

  /**
   * Guard against excessive sound overlap and rapid duplicate triggers.
   */
  _canTrigger(kind, cooldownMs = 55) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return false;
    if (this._activeVoices >= MAX_CONCURRENT_VOICES) return false;

    const nowMs = performance.now();
    const prevMs = this._lastPlayedByKind.get(kind) || 0;
    if (nowMs - prevMs < cooldownMs) return false;

    this._lastPlayedByKind.set(kind, nowMs);
    return true;
  }

  _trackVoice(osc) {
    this._activeVoices += 1;
    osc.onended = () => {
      this._activeVoices = Math.max(0, this._activeVoices - 1);
    };
  }

  /**
   * Warm percussion amphitheater room resonance drone (starts once after unlock).
   */
  _startAmbienceBed() {
    if (!this.ctx || this._ambienceNodes.length > 0) return;

    const now = this.ctx.currentTime;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(260, now);
    filter.connect(this.musicGain);

    // Subtle acoustic hall drone: C2 (65.41 Hz) + G2 (98.0 Hz)
    for (const [hz, level] of [
      [65.41, 0.28],
      [98.0, 0.16],
    ]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, now);
      gain.gain.setValueAtTime(level, now);
      osc.connect(gain);
      gain.connect(filter);
      osc.start(now);
      this._ambienceNodes.push(osc, gain);
    }

    // Gentle LFO breathing on lowpass filter
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.18, now);
    lfoGain.gain.setValueAtTime(75, now);
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start(now);
    this._ambienceNodes.push(lfo, lfoGain, filter);
  }

  /**
   * Soft ambient marimba overtone pulse for the amphitheater atmosphere.
   */
  _playAmbientResonanceNote() {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted || this.musicVolume <= 0.01) {
      return;
    }
    if (this._activeVoices >= MAX_CONCURRENT_VOICES - 2) return;

    const pentatonic = [130.81, 164.81, 196.0, 261.63, 293.66];
    const hz = pentatonic[Math.floor((performance.now() / 500) % pentatonic.length)];
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(hz, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);

    osc.connect(gain);
    gain.connect(this.musicGain);
    this._trackVoice(osc);
    osc.start(now);
    osc.stop(now + 1.2);
  }

  /**
   * Drive continuous amphitheater ambience, rotor-synchronized ticks,
   * electrical pulses, and edge-triggered dampener activation sounds.
   */
  updateContinuousAudio(
    dt,
    {
      state,
      rotorRpm = 0,
      rotorSpeedMultiplier = 1.0,
      flowPercent = 0,
      anyDampenerActive = false,
      anyDampenerTelegraphing = false,
    }
  ) {
    if (!this.ctx || this.ctx.state !== 'running') return;

    // Gentle amphitheater ambient pulse in Menu & Playing (ducked when paused/end)
    if (state === GAME_STATES.MENU || state === GAME_STATES.PLAYING) {
      this._ambiencePulseTimer += dt;
      const ambInterval = state === GAME_STATES.PLAYING ? 1.85 : 2.6;
      if (this._ambiencePulseTimer >= ambInterval) {
        this._ambiencePulseTimer = 0;
        this._playAmbientResonanceNote();
      }
    }

    if (state !== GAME_STATES.PLAYING) {
      this._prevDampActive = false;
      this._prevDampTele = false;
      return;
    }

    // 1. Synchronize soft mechanical rotor ticks with effective rotation speed
    if (rotorRpm > 0) {
      const interval = Math.max(0.28, Math.min(1.05, 0.68 / Math.max(0.5, rotorSpeedMultiplier)));
      this._rotorPulseTimer += dt;
      if (this._rotorPulseTimer >= interval) {
        this._rotorPulseTimer = 0;
        this.playRotorTick(rotorSpeedMultiplier);
      }
    }

    // 2. Soft electrical pulse along active DC connections
    if (flowPercent > 0) {
      const dcInterval = Math.max(0.42, 0.85 - (flowPercent / 100) * 0.35);
      this._dcPulseTimer += dt;
      if (this._dcPulseTimer >= dcInterval) {
        this._dcPulseTimer = 0;
        this.playElectricalPulse(flowPercent / 100);
      }
    }

    // 3. Edge-triggered acoustic dampener arming & clamp sounds
    if (anyDampenerActive && !this._prevDampActive) {
      this.playDampenerActivate();
    } else if (anyDampenerTelegraphing && !this._prevDampTele && !anyDampenerActive) {
      this.playDampenerArming();
    }
    this._prevDampActive = Boolean(anyDampenerActive);
    this._prevDampTele = Boolean(anyDampenerTelegraphing);
  }

  /**
   * Play a resonant marimba bar strike (fundamental + 4x wood overtone).
   */
  playMalletHit(freqHz = 329.63) {
    if (!this._canTrigger('mallet', 45)) return;
    const now = this.ctx.currentTime;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.22, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    gain.connect(this.sfxGain);

    const fundamental = this.ctx.createOscillator();
    fundamental.type = 'sine';
    fundamental.frequency.setValueAtTime(freqHz, now);
    fundamental.connect(gain);
    this._trackVoice(fundamental);

    const overtoneGain = this.ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.001, now);
    overtoneGain.gain.exponentialRampToValueAtTime(0.075, now + 0.004);
    overtoneGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    overtoneGain.connect(this.sfxGain);

    const overtone = this.ctx.createOscillator();
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freqHz * 4, now);
    overtone.connect(overtoneGain);
    this._trackVoice(overtone);

    fundamental.start(now);
    fundamental.stop(now + 0.44);
    overtone.start(now);
    overtone.stop(now + 0.11);
  }

  playNodeSelect(freqHz = 293.66) {
    if (!this._canTrigger('select', 45)) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqHz * 1.25, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    this._trackVoice(osc);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playNodeSwitch(freqHz = 329.63) {
    this.playMalletHit(freqHz);
    if (!this._canTrigger('switch-spark', 50)) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freqHz * 1.5, now);
    osc.frequency.exponentialRampToValueAtTime(freqHz * 2.0, now + 0.09);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.06, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    this._trackVoice(osc);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  playElectricalPulse(flowRatio = 1.0) {
    if (!this._canTrigger('dc-pulse', 360)) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const baseHz = 520 + flowRatio * 140;
    osc.frequency.setValueAtTime(baseHz, now);
    osc.frequency.exponentialRampToValueAtTime(baseHz * 1.12, now + 0.07);

    gain.gain.setValueAtTime(0.0005, now);
    gain.gain.exponentialRampToValueAtTime(0.032, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.09);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    this._trackVoice(osc);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playRotorTick(speedMultiplier = 1.0) {
    if (!this._canTrigger('rotor-tick', 220)) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190 * Math.max(0.75, speedMultiplier), now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.04);

    gain.gain.setValueAtTime(0.0005, now);
    gain.gain.exponentialRampToValueAtTime(0.036, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.05);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    this._trackVoice(osc);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  playDampenerArming() {
    if (!this._canTrigger('damp-arm', 240)) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(415, now);
    osc.frequency.exponentialRampToValueAtTime(493.88, now + 0.08);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.055, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    this._trackVoice(osc);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  playDampenerActivate() {
    if (!this._canTrigger('damp-clamp', 240)) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(74, now + 0.14);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    this._trackVoice(osc);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playTimingBonus(freqHz = 392.0) {
    if (!this._canTrigger('timing-bonus', 80)) return;
    this.playMalletHit(freqHz);
    const timerId = setTimeout(() => {
      this._pendingTimers.delete(timerId);
      this.playMalletHit(freqHz * 1.5);
    }, 65);
    this._pendingTimers.add(timerId);
  }

  playDampenedThud() {
    if (!this._canTrigger('damp-thud', 110)) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(60, now + 0.14);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.18, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    this._trackVoice(osc);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playInvalidAdjustment() {
    if (!this._canTrigger('invalid', 110)) return;
    const now = this.ctx.currentTime;
    for (const hz of [220, 207.65]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hz, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.085, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      this._trackVoice(osc);
      osc.start(now);
      osc.stop(now + 0.17);
    }
  }

  playFaultAlert() {
    if (!this._canTrigger('fault', 250)) return;
    const now = this.ctx.currentTime;
    for (const hz of [146.83, 155.56]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(hz, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.075, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      this._trackVoice(osc);
      osc.start(now);
      osc.stop(now + 0.36);
    }
  }

  playStageComplete(isFinalVictory = false) {
    if (!this._canTrigger('complete', 300)) return;
    const notes = isFinalVictory
      ? [261.63, 329.63, 392.0, 523.25, 659.25, 783.99]
      : [261.63, 329.63, 392.0, 523.25];
    notes.forEach((hz, idx) => {
      const timerId = setTimeout(() => {
        this._pendingTimers.delete(timerId);
        this.playMalletHit(hz);
      }, idx * 85);
      this._pendingTimers.add(timerId);
    });
  }

  playGameOver() {
    if (!this._canTrigger('gameover', 350)) return;
    const notes = [293.66, 261.63, 220.0, 164.81];
    notes.forEach((hz, idx) => {
      const timerId = setTimeout(() => {
        this._pendingTimers.delete(timerId);
        if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(hz, now);
        osc.frequency.exponentialRampToValueAtTime(hz * 0.88, now + 0.24);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.14, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

        osc.connect(gain);
        gain.connect(this.sfxGain);
        this._trackVoice(osc);
        osc.start(now);
        osc.stop(now + 0.3);
      }, idx * 110);
      this._pendingTimers.add(timerId);
    });
  }

  destroy() {
    for (const timerId of this._pendingTimers) {
      clearTimeout(timerId);
    }
    this._pendingTimers.clear();
    this._lastPlayedByKind.clear();
    for (const node of this._ambienceNodes) {
      try {
        if (typeof node.stop === 'function') node.stop();
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this._ambienceNodes = [];
    if (this.ctx && typeof this.ctx.close === 'function') {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
