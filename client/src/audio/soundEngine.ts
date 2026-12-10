import type { SoundCue } from '../../../shared/types';

const MUTE_STORAGE_KEY = 'skyteam_audio_muted';

class FlightSoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, mute ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.max(1, Math.floor(sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private playTone(
    ctx: AudioContext,
    freq: number,
    startOffset: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.14,
    endFreq?: number
  ): void {
    const t0 = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.015, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  private playFilteredNoise(
    ctx: AudioContext,
    startOffset: number,
    duration: number,
    filterFreq: number,
    q = 2.0,
    gainPeak = 0.12
  ): void {
    const t0 = ctx.currentTime + startOffset;
    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(ctx, duration);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, t0);
    filter.Q.setValueAtTime(q, t0);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainPeak, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  public play(cue: SoundCue): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    switch (cue) {
      case 'dice_roll': {
        // Tactile plastic dice clatter sequence
        const taps = [0, 0.055, 0.11, 0.175, 0.24, 0.32];
        taps.forEach((t, idx) => {
          const baseFreq = 900 + idx * 140 + (idx % 2) * 260;
          this.playFilteredNoise(ctx, t, 0.038, baseFreq, 3.2, 0.14 - idx * 0.012);
          this.playTone(ctx, 260 + idx * 45, t, 0.03, 'triangle', 0.06, 150);
        });
        break;
      }

      case 'reroll': {
        // Quick swoosh + double dice tumble
        this.playTone(ctx, 420, 0, 0.16, 'sine', 0.08, 760);
        [0.06, 0.13, 0.2, 0.27].forEach((t, idx) => {
          this.playFilteredNoise(ctx, t, 0.035, 1100 + idx * 180, 3.5, 0.13);
        });
        break;
      }

      case 'place_die': {
        // Heavy magnetic snap into cockpit bezel
        this.playTone(ctx, 180, 0, 0.07, 'triangle', 0.16, 85);
        this.playFilteredNoise(ctx, 0, 0.028, 1600, 2.5, 0.1);
        this.playTone(ctx, 740, 0.018, 0.045, 'sine', 0.05, 620);
        break;
      }

      case 'switch_click': {
        // Authentic aviation toggle switch clack + green LED chime
        this.playFilteredNoise(ctx, 0, 0.02, 2400, 4.0, 0.18);
        this.playTone(ctx, 320, 0, 0.035, 'square', 0.07, 140);
        this.playTone(ctx, 880, 0.035, 0.08, 'sine', 0.07);
        this.playTone(ctx, 1175, 0.085, 0.11, 'sine', 0.06);
        break;
      }

      case 'radio_clear': {
        // VHF radio squelch + crisp ATC acknowledgment chirp
        this.playFilteredNoise(ctx, 0, 0.06, 1900, 2.0, 0.09);
        this.playTone(ctx, 1046, 0.03, 0.065, 'sine', 0.09);
        this.playTone(ctx, 1396, 0.105, 0.09, 'sine', 0.09);
        this.playFilteredNoise(ctx, 0.19, 0.04, 2100, 2.2, 0.06);
        break;
      }

      case 'coffee_gain': {
        // Warm bright avionics chime
        this.playTone(ctx, 587.3, 0, 0.11, 'sine', 0.09);
        this.playTone(ctx, 880, 0.07, 0.16, 'sine', 0.09);
        break;
      }

      case 'coffee_use': {
        // Subtle crisp tick-up focus tone
        this.playTone(ctx, 740, 0, 0.07, 'triangle', 0.09, 987);
        break;
      }

      case 'engine_move': {
        // Jet turbine spool hum
        this.playTone(ctx, 110, 0, 0.38, 'sawtooth', 0.055, 185);
        this.playTone(ctx, 165, 0, 0.38, 'triangle', 0.065, 240);
        this.playFilteredNoise(ctx, 0, 0.34, 600, 1.2, 0.07);
        break;
      }

      case 'axis_warn': {
        // Cockpit master caution double-beeper
        this.playTone(ctx, 780, 0, 0.1, 'sawtooth', 0.09);
        this.playTone(ctx, 620, 0.12, 0.12, 'sawtooth', 0.09);
        break;
      }

      case 'victory': {
        // Celebratory safe touchdown harmonic fanfare
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((n, idx) => {
          this.playTone(ctx, n, idx * 0.11, 0.35, 'triangle', 0.11);
          this.playTone(ctx, n * 0.5, idx * 0.11, 0.35, 'sine', 0.06);
        });
        break;
      }

      case 'crash': {
        // Dramatic GPWS pull-up / stall klaxon alarm
        for (let i = 0; i < 3; i++) {
          const offset = i * 0.22;
          this.playTone(ctx, 520, offset, 0.16, 'sawtooth', 0.13, 340);
          this.playTone(ctx, 260, offset, 0.16, 'square', 0.08, 170);
        }
        this.playFilteredNoise(ctx, 0.45, 0.4, 280, 0.8, 0.15);
        break;
      }

      case 'chat': {
        // Subtle intercom notification blip
        this.playTone(ctx, 980, 0, 0.055, 'sine', 0.055);
        this.playTone(ctx, 1240, 0.05, 0.06, 'sine', 0.045);
        break;
      }
    }
  }

  public playUiTick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playTone(ctx, 640, 0, 0.028, 'sine', 0.04, 520);
  }
}

export const soundEngine = new FlightSoundEngine();
