import type { SlotId, SoundCue, WeatherType } from '../../../shared/types';

const MUTE_STORAGE_KEY = 'skyteam_audio_muted';

export type AudioCameraMode = 'cockpit' | 'console' | 'windshield' | 'external';

export type RadioClipId =
  | 'callout-clear'
  | 'callout-axis'
  | 'callout-gear'
  | 'callout-brake'
  | 'copilot-roger'
  | 'atc-approach'
  | 'crew-silence'
  | 'atc-traffic-clear'
  | 'gpws-bank'
  | 'atc-touchdown';

const CHAT_CALLOUT_MAP: ReadonlyArray<{ match: string; clip: RadioClipId }> = [
  { match: '这轮我清航道', clip: 'callout-clear' },
  { match: '优先拉平机翼', clip: 'callout-axis' },
  { match: '慢飞攒起落架', clip: 'callout-gear' },
  { match: '准备落地刹停', clip: 'callout-brake' },
  { match: '副驾收到', clip: 'copilot-roger' },
];

export function matchChatRadioClip(text: string): RadioClipId | null {
  const clean = text.trim();
  if (!clean) return null;
  for (const entry of CHAT_CALLOUT_MAP) {
    if (clean === entry.match || clean.includes(entry.match)) {
      return entry.clip;
    }
  }
  return null;
}

export interface AmbienceParams {
  active: boolean;
  cameraPreset: AudioCameraMode;
  altitude: number;
  axis: number;
  speed: number | null;
  wind?: number;
  weather?: WeatherType;
  /** When true (e.g. Lobby diorama preview), plays weather ambience without cabin jet engines. */
  rainOnly?: boolean;
}

interface AmbienceNodes {
  busGain: GainNode;
  airSource: AudioBufferSourceNode;
  airFilter: BiquadFilterNode;
  airGain: GainNode;
  rainSource: AudioBufferSourceNode;
  rainFilter: BiquadFilterNode;
  rainGain: GainNode;
  fanSource: AudioBufferSourceNode;
  fanFilter: BiquadFilterNode;
  fanGain: GainNode;
  engOsc1: OscillatorNode;
  engOsc2: OscillatorNode;
  engHarmonic: OscillatorNode;
  engFilter: BiquadFilterNode;
  engGain: GainNode;
}

class FlightSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private muted: boolean = false;

  private whiteNoiseBuf: AudioBuffer | null = null;
  private pinkNoiseBuf: AudioBuffer | null = null;
  private ambience: AmbienceNodes | null = null;
  private raindropTimer: number | null = null;

  // VHF pre-synthesized radio voice cache & active playback state
  private radioBuffers = new Map<RadioClipId, AudioBuffer>();
  private radioInflight = new Map<RadioClipId, Promise<AudioBuffer | null>>();
  private activeRadioSource: AudioBufferSourceNode | null = null;
  private activeRadioGain: GainNode | null = null;
  private pendingRadioTimer: number | null = null;
  private radioSeq = 0;

  private desiredAmbience: AmbienceParams = {
    active: false,
    cameraPreset: 'external',
    altitude: 6000,
    axis: 0,
    speed: null,
    wind: 0,
    weather: 'rain',
    rainOnly: false,
  };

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
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(mute ? 0.0001 : 1.0, now, mute ? 0.03 : 0.06);
    }
    if (mute) {
      this.stopRaindropScheduler();
      this.stopRadioVoice();
    } else {
      this.unlock();
      this.applyAmbienceParameters();
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** Unlock Web Audio context safely on first user gesture and start ambience if active. */
  public unlock(): void {
    if (typeof window === 'undefined') return;
    const ctx = this.ensureContext(true);
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          this.applyAmbienceParameters();
        })
        .catch(() => {});
    } else {
      this.applyAmbienceParameters();
    }
  }

  private ensureContext(allowWhenMuted = false): AudioContext | null {
    if ((!allowWhenMuted && this.muted) || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      const ctx = new AudioCtx();
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(this.muted ? 0.0001 : 1.0, ctx.currentTime);

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-12, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(6, ctx.currentTime);
      compressor.attack.setValueAtTime(0.005, ctx.currentTime);
      compressor.release.setValueAtTime(0.14, ctx.currentTime);

      masterGain.connect(compressor);
      compressor.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.compressor = compressor;
      this.buildSharedNoiseBuffers(ctx);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getOutputBus(): AudioNode | null {
    if (!this.masterGain) return null;
    return this.masterGain;
  }

  private buildSharedNoiseBuffers(ctx: AudioContext): void {
    const sampleRate = ctx.sampleRate;
    const len = Math.floor(sampleRate * 3.0);

    // White noise buffer (3s loopable)
    const white = ctx.createBuffer(1, len, sampleRate);
    const wData = white.getChannelData(0);
    for (let i = 0; i < len; i++) {
      wData[i] = Math.random() * 2 - 1;
    }
    this.whiteNoiseBuf = white;

    // Warm Pink/Brown blended noise buffer (Paul Kellet filter, crossfaded seamless loop)
    const pink = ctx.createBuffer(1, len, sampleRate);
    const pData = pink.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
    // Crossfade last 2048 samples with beginning for zero loop seam
    const fade = Math.min(2048, Math.floor(len / 8));
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      pData[len - fade + i] = pData[len - fade + i] * (1 - t) + pData[i] * t;
    }
    this.pinkNoiseBuf = pink;
  }

  private ensureAmbienceGraph(ctx: AudioContext): AmbienceNodes | null {
    if (this.ambience) return this.ambience;
    const bus = this.getOutputBus();
    if (!bus || !this.pinkNoiseBuf || !this.whiteNoiseBuf) return null;

    const now = ctx.currentTime;

    // Dedicated ambience sub-bus so radio voice comms can smoothly duck background audio by ~40%
    const busGain = ctx.createGain();
    busGain.gain.setValueAtTime(1.0, now);
    busGain.connect(bus);

    // 1. Airframe slipstream / pressurized cabin pink noise
    const airSource = ctx.createBufferSource();
    airSource.buffer = this.pinkNoiseBuf;
    airSource.loop = true;
    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'lowpass';
    airFilter.frequency.setValueAtTime(280, now);
    airFilter.Q.setValueAtTime(0.7, now);
    const airGain = ctx.createGain();
    airGain.gain.setValueAtTime(0.0001, now);
    airSource.connect(airFilter);
    airFilter.connect(airGain);
    airGain.connect(busGain);
    airSource.start(now);

    // 1b. Rainy-night continuous rainfall hiss (cozy muffled cabin rain vs fuller outdoor diorama rain)
    const rainSource = ctx.createBufferSource();
    rainSource.buffer = this.pinkNoiseBuf;
    rainSource.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.setValueAtTime(1650, now);
    rainFilter.Q.setValueAtTime(0.85, now);
    const rainGain = ctx.createGain();
    rainGain.gain.setValueAtTime(0.0001, now);
    rainSource.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(busGain);
    rainSource.start(now, 1.15);

    // 2. Subtle cockpit avionics cooling fan whir (audible only inside cabin)
    const fanSource = ctx.createBufferSource();
    fanSource.buffer = this.whiteNoiseBuf;
    fanSource.loop = true;
    const fanFilter = ctx.createBiquadFilter();
    fanFilter.type = 'bandpass';
    fanFilter.frequency.setValueAtTime(490, now);
    fanFilter.Q.setValueAtTime(4.8, now);
    const fanGain = ctx.createGain();
    fanGain.gain.setValueAtTime(0.0001, now);
    fanSource.connect(fanFilter);
    fanFilter.connect(fanGain);
    fanGain.connect(busGain);
    fanSource.start(now);

    // 3. Twin-turbofan N1 low-frequency hum (detuned pair + subtle harmonic)
    const engOsc1 = ctx.createOscillator();
    engOsc1.type = 'triangle';
    engOsc1.frequency.setValueAtTime(61, now);

    const engOsc2 = ctx.createOscillator();
    engOsc2.type = 'sine';
    engOsc2.frequency.setValueAtTime(63.4, now);

    const engHarmonic = ctx.createOscillator();
    engHarmonic.type = 'sawtooth';
    engHarmonic.frequency.setValueAtTime(123, now);

    const engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.setValueAtTime(210, now);
    engFilter.Q.setValueAtTime(1.1, now);

    const engGain = ctx.createGain();
    engGain.gain.setValueAtTime(0.0001, now);

    const harmGain = ctx.createGain();
    harmGain.gain.setValueAtTime(0.26, now);

    engOsc1.connect(engFilter);
    engOsc2.connect(engFilter);
    engHarmonic.connect(harmGain);
    harmGain.connect(engFilter);
    engFilter.connect(engGain);
    engGain.connect(busGain);

    engOsc1.start(now);
    engOsc2.start(now);
    engHarmonic.start(now);

    this.ambience = {
      busGain,
      airSource,
      airFilter,
      airGain,
      rainSource,
      rainFilter,
      rainGain,
      fanSource,
      fanFilter,
      fanGain,
      engOsc1,
      engOsc2,
      engHarmonic,
      engFilter,
      engGain,
    };
    return this.ambience;
  }

  private stopRaindropScheduler(): void {
    if (this.raindropTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.raindropTimer);
      this.raindropTimer = null;
    }
  }

  private scheduleNextRaindrop(): void {
    if (typeof window === 'undefined') return;
    this.stopRaindropScheduler();

    const p = this.desiredAmbience;
    const weather: WeatherType = p.weather ?? 'rain';
    const hasRaindrops = weather === 'rain' || weather === 'storm';
    if (!p.active || !hasRaindrops || this.muted || !this.ctx || this.ctx.state !== 'running') {
      return;
    }

    const isCockpitGlass = !p.rainOnly && p.cameraPreset !== 'external';
    const isStorm = weather === 'storm';
    const windBoost = Math.min(1, Math.abs(p.wind ?? 0));
    const minDelay = isCockpitGlass
      ? (isStorm ? 95 : 170) - windBoost * 35
      : isStorm
        ? 180
        : 320;
    const maxDelay = isCockpitGlass
      ? (isStorm ? 290 : 540) - windBoost * 90
      : isStorm
        ? 480
        : 880;
    const delayMs = minDelay + Math.random() * Math.max(65, maxDelay - minDelay);

    this.raindropTimer = window.setTimeout(() => {
      this.raindropTimer = null;
      this.triggerWindshieldRaindrop();
      this.scheduleNextRaindrop();
    }, delayMs);
  }

  private triggerWindshieldRaindrop(): void {
    if (this.muted || !this.desiredAmbience.active || !this.ctx || this.ctx.state !== 'running') {
      return;
    }
    const ctx = this.ctx;
    const isCockpitGlass =
      !this.desiredAmbience.rainOnly && this.desiredAmbience.cameraPreset !== 'external';

    if (isCockpitGlass) {
      // Delicate pressurized cockpit windshield raindrop tap + whisper glass resonance
      const freq = 2700 + Math.random() * 2100;
      const amp = 0.011 + Math.random() * 0.015;
      this.playFilteredNoise(ctx, 0, 0.016 + Math.random() * 0.01, 'bandpass', freq, 4.6, amp);
      this.playTone(
        ctx,
        1650 + Math.random() * 1400,
        0,
        0.02,
        'sine',
        amp * 0.45,
        1200 + Math.random() * 800,
        0.002
      );
    } else {
      // Subtle distant puddle/metallic raindrop tick in diorama exterior
      const freq = 2200 + Math.random() * 1800;
      const amp = 0.008 + Math.random() * 0.009;
      this.playFilteredNoise(ctx, 0, 0.014, 'bandpass', freq, 5.2, amp);
    }
  }

  /** Smoothly adapt continuous cabin / external jet ambient soundscape. */
  public setAmbience(params: AmbienceParams): void {
    this.desiredAmbience = { ...params };
    this.applyAmbienceParameters();
  }

  private applyAmbienceParameters(): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const p = this.desiredAmbience;

    // Don't even spin up ambient nodes until first active flight
    if (!p.active && !this.ambience) return;
    const amb = this.ensureAmbienceGraph(this.ctx);
    if (!amb) return;

    const now = this.ctx.currentTime;
    const tau = 0.24;

    if (!p.active || this.muted) {
      amb.airGain.gain.setTargetAtTime(0.0001, now, 0.16);
      amb.rainGain.gain.setTargetAtTime(0.0001, now, 0.16);
      amb.fanGain.gain.setTargetAtTime(0.0001, now, 0.14);
      amb.engGain.gain.setTargetAtTime(0.0001, now, 0.16);
      this.stopRaindropScheduler();
      return;
    }

    const isExternal = p.cameraPreset === 'external';
    const windMag = Math.abs(p.wind ?? 0);
    const weather: WeatherType = p.weather ?? 'rain';
    const hasRaindrops = weather === 'rain' || weather === 'storm';

    // Compute weather-specific precipitation / breeze acoustic layer
    let weatherGain = 0.0001;
    let weatherFreq = 1650;
    let weatherQ = 0.85;
    switch (weather) {
      case 'clear':
        weatherGain = 0.0001;
        break;
      case 'rain':
        weatherGain = p.rainOnly
          ? isExternal
            ? 0.036
            : 0.02
          : isExternal
            ? 0.05 + windMag * 0.014
            : 0.022 + windMag * 0.008;
        weatherFreq = isExternal ? 2400 + windMag * 260 : 1450 + windMag * 180;
        weatherQ = isExternal ? 0.65 : 0.92;
        break;
      case 'storm':
        weatherGain = p.rainOnly
          ? isExternal
            ? 0.058
            : 0.034
          : isExternal
            ? 0.078 + windMag * 0.016
            : 0.038 + windMag * 0.01;
        weatherFreq = isExternal ? 2850 + windMag * 320 : 1780 + windMag * 220;
        weatherQ = isExternal ? 0.55 : 0.8;
        break;
      case 'snow':
        // Soft hushed winter breeze (no raindrop ticks)
        weatherGain = p.rainOnly
          ? isExternal
            ? 0.024
            : 0.014
          : isExternal
            ? 0.032 + windMag * 0.01
            : 0.015 + windMag * 0.005;
        weatherFreq = isExternal ? 620 + windMag * 140 : 420 + windMag * 90;
        weatherQ = 0.6;
        break;
      case 'fog':
        // Quiet atmospheric dusk mist breeze (no raindrop ticks)
        weatherGain = p.rainOnly
          ? isExternal
            ? 0.016
            : 0.01
          : isExternal
            ? 0.022 + windMag * 0.006
            : 0.011 + windMag * 0.004;
        weatherFreq = isExternal ? 440 : 340;
        weatherQ = 0.72;
        break;
    }

    if (p.rainOnly) {
      // Lobby diorama preview ambience: weather layer only (no jet engine drone)
      amb.airGain.gain.setTargetAtTime(0.0001, now, tau);
      amb.fanGain.gain.setTargetAtTime(isExternal ? 0.0001 : 0.005, now, tau);
      amb.engGain.gain.setTargetAtTime(0.0001, now, tau);
      amb.rainGain.gain.setTargetAtTime(weatherGain, now, tau);
      amb.rainFilter.frequency.setTargetAtTime(weatherFreq, now, tau);
      amb.rainFilter.Q.setTargetAtTime(weatherQ, now, tau);
      if (hasRaindrops) {
        if (this.raindropTimer === null) {
          this.scheduleNextRaindrop();
        }
      } else {
        this.stopRaindropScheduler();
      }
      return;
    }

    const speedNorm = p.speed !== null ? Math.max(0, Math.min(1, (p.speed - 2) / 10)) : 0.45;
    const bankStress = Math.min(1, Math.abs(p.axis) / 3);

    // Slipstream / cabin air
    const airTargetGain = isExternal
      ? 0.084 + speedNorm * 0.03 + windMag * 0.014
      : 0.028 + speedNorm * 0.01 + windMag * 0.006;
    const airTargetFreq = isExternal
      ? 1120 + speedNorm * 420 + windMag * 180
      : 270 + speedNorm * 95 + bankStress * 60;

    // Avionics cooling fan (cabin only)
    const fanTargetGain = isExternal ? 0.0001 : 0.0085;

    // Twin-turbofan low-frequency hum + RPM pitch tracking
    const baseHz = 58 + speedNorm * 14;
    const engTargetGain = isExternal
      ? 0.044 + speedNorm * 0.022
      : 0.022 + speedNorm * 0.011;
    const engTargetFreq = isExternal ? 480 + speedNorm * 190 : 195 + speedNorm * 65;

    amb.airGain.gain.setTargetAtTime(airTargetGain, now, tau);
    amb.airFilter.frequency.setTargetAtTime(airTargetFreq, now, tau);
    amb.rainGain.gain.setTargetAtTime(weatherGain, now, tau);
    amb.rainFilter.frequency.setTargetAtTime(weatherFreq, now, tau);
    amb.rainFilter.Q.setTargetAtTime(weatherQ, now, tau);
    amb.fanGain.gain.setTargetAtTime(fanTargetGain, now, tau);
    amb.engGain.gain.setTargetAtTime(engTargetGain, now, tau);
    amb.engFilter.frequency.setTargetAtTime(engTargetFreq, now, tau);
    amb.engOsc1.frequency.setTargetAtTime(baseHz, now, 0.35);
    amb.engOsc2.frequency.setTargetAtTime(baseHz + 2.3, now, 0.35);
    amb.engHarmonic.frequency.setTargetAtTime(baseHz * 2.02, now, 0.35);

    if (hasRaindrops) {
      if (this.raindropTimer === null) {
        this.scheduleNextRaindrop();
      }
    } else {
      this.stopRaindropScheduler();
    }
  }

  // ================== PRIMITIVE DSP HELPERS ==================

  private playTone(
    ctx: AudioContext,
    freq: number,
    startOffset: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.14,
    endFreq?: number,
    attackSec = 0.012
  ): void {
    const bus = this.getOutputBus();
    if (!bus) return;
    const t0 = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    }
    const atk = Math.min(attackSec, duration * 0.35);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainPeak, t0 + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(bus);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  private playFilteredNoise(
    ctx: AudioContext,
    startOffset: number,
    duration: number,
    filterType: BiquadFilterType,
    startFreq: number,
    q = 2.0,
    gainPeak = 0.12,
    endFreq?: number,
    usePink = false
  ): void {
    const bus = this.getOutputBus();
    const buf = usePink ? this.pinkNoiseBuf : this.whiteNoiseBuf;
    if (!bus || !buf) return;
    const t0 = ctx.currentTime + startOffset;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    // Start at a random offset inside the 3s noise buffer so repeated sounds never sound identical
    const maxOffset = Math.max(0, buf.duration - duration - 0.05);
    const bufOffset = Math.random() * maxOffset;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(30, startFreq), t0);
    if (endFreq !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), t0 + duration);
    }
    filter.Q.setValueAtTime(q, t0);

    const gain = ctx.createGain();
    const atk = Math.min(0.015, duration * 0.25);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainPeak, t0 + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
    src.start(t0, bufOffset, duration + 0.04);
  }

  // ================== CONTROL-SPECIFIC AVIATION FOLEY ==================

  /** Plays tactile instrument-specific Foley when a die is placed into any cockpit slot. */
  public playSlotAction(
    slotId: SlotId,
    opts?: { radioCleared?: boolean }
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    // 1. LANDING GEAR: heavy metal toggle CLACK + pneumatic hydraulic whirrr + deep lock CLUNK
    if (slotId === 'gear_1' || slotId === 'gear_2' || slotId === 'gear_3') {
      // Heavy toggle switch clack
      this.playFilteredNoise(ctx, 0, 0.022, 'bandpass', 2600, 3.8, 0.22);
      this.playTone(ctx, 290, 0, 0.038, 'triangle', 0.14, 125, 0.004);
      // Pneumatic hydraulic gear extension whir
      this.playFilteredNoise(ctx, 0.045, 0.34, 'bandpass', 420, 2.2, 0.11, 280, true);
      this.playTone(ctx, 138, 0.05, 0.3, 'sawtooth', 0.032, 112, 0.04);
      // Heavy gear down-and-locked THUMP-CLUNK
      this.playTone(ctx, 108, 0.34, 0.13, 'sine', 0.22, 42, 0.006);
      this.playFilteredNoise(ctx, 0.34, 0.055, 'lowpass', 720, 1.4, 0.16, 180);
      // Avionics emerald lock confirmation chime
      this.playTone(ctx, 1046.5, 0.4, 0.12, 'sine', 0.065, undefined, 0.008);
      return;
    }

    // 2. WING FLAPS: notched mechanical detent click + electric actuator servo whirrr
    if (
      slotId === 'flap_1' ||
      slotId === 'flap_2' ||
      slotId === 'flap_3' ||
      slotId === 'flap_4'
    ) {
      // Double notched lever detent click
      this.playFilteredNoise(ctx, 0, 0.018, 'bandpass', 3100, 4.2, 0.18);
      this.playFilteredNoise(ctx, 0.032, 0.02, 'bandpass', 2400, 3.5, 0.15);
      this.playTone(ctx, 410, 0, 0.03, 'triangle', 0.09, 210, 0.004);
      // Electric screw-jack flap servo whir
      this.playTone(ctx, 510, 0.05, 0.32, 'triangle', 0.042, 680, 0.04);
      this.playTone(ctx, 1020, 0.05, 0.32, 'sine', 0.02, 1360, 0.04);
      this.playFilteredNoise(ctx, 0.05, 0.34, 'bandpass', 1200, 2.5, 0.075, 1650, true);
      // Final detent settle
      this.playFilteredNoise(ctx, 0.36, 0.028, 'bandpass', 1950, 3.0, 0.11);
      return;
    }

    // 3. AUTOBRAKES: red safety guard flip SNAP + pressurized hydraulic brake PSSH-CLUNK
    if (slotId === 'brake_1' || slotId === 'brake_2' || slotId === 'brake_3') {
      // Guard flip snap
      this.playFilteredNoise(ctx, 0, 0.016, 'highpass', 2800, 1.5, 0.17);
      this.playTone(ctx, 540, 0, 0.024, 'square', 0.045, 280, 0.003);
      // Pressurized pneumatic air release hiss (PSSH)
      this.playFilteredNoise(ctx, 0.045, 0.15, 'bandpass', 3400, 1.8, 0.13, 1800);
      // Heavy hydraulic valve CLUNK
      this.playTone(ctx, 175, 0.06, 0.095, 'triangle', 0.19, 68, 0.005);
      this.playFilteredNoise(ctx, 0.06, 0.04, 'lowpass', 900, 1.5, 0.14);
      return;
    }

    // 4. VHF RADIO: realistic PTT static squelch + ATC bandpass roger-beep
    if (
      slotId === 'radio_pilot' ||
      slotId === 'radio_copilot_1' ||
      slotId === 'radio_copilot_2'
    ) {
      this.playRadioFoley(ctx, Boolean(opts?.radioCleared));
      return;
    }

    // 5. COFFEE: warm porcelain mug clink + gentle focus chime
    if (slotId === 'coffee_1' || slotId === 'coffee_2' || slotId === 'coffee_3') {
      this.playCoffeeGainFoley(ctx);
      return;
    }

    // 6. ENGINE SLOT: throttle lever quadrant clack + brief pre-spool
    if (slotId === 'engine_pilot' || slotId === 'engine_copilot') {
      this.playFilteredNoise(ctx, 0, 0.025, 'bandpass', 1800, 3.0, 0.16);
      this.playTone(ctx, 195, 0, 0.065, 'triangle', 0.16, 92, 0.004);
      this.playTone(ctx, 155, 0.03, 0.18, 'sawtooth', 0.03, 210, 0.03);
      return;
    }

    // 7. AXIS SLOT: solid magnetic console well seat + trim wheel tick
    this.playFilteredNoise(ctx, 0, 0.024, 'bandpass', 1650, 2.8, 0.14);
    this.playTone(ctx, 210, 0, 0.068, 'triangle', 0.17, 88, 0.004);
    this.playTone(ctx, 680, 0.025, 0.045, 'sine', 0.045, 560, 0.005);
  }

  private playRadioFoley(ctx: AudioContext, cleared: boolean): void {
    // PTT open squelch burst
    this.playFilteredNoise(ctx, 0, 0.055, 'bandpass', 2150, 2.2, 0.11, 2400);
    if (cleared) {
      // Crisp ATC two-tone roger beep + traffic vector confirmed
      this.playTone(ctx, 1175, 0.04, 0.065, 'sine', 0.095, undefined, 0.006);
      this.playTone(ctx, 1568, 0.115, 0.095, 'sine', 0.095, undefined, 0.006);
      // Tail squelch release
      this.playFilteredNoise(ctx, 0.21, 0.045, 'bandpass', 2000, 2.4, 0.075);
    } else {
      // Dry standby ack blip
      this.playTone(ctx, 880, 0.04, 0.06, 'sine', 0.065, 840, 0.006);
      this.playFilteredNoise(ctx, 0.11, 0.035, 'bandpass', 1900, 2.5, 0.06);
    }
  }

  private playCoffeeGainFoley(ctx: AudioContext): void {
    // Porcelain mug clink (dual inharmonic ceramic overtones)
    this.playTone(ctx, 2640, 0, 0.075, 'sine', 0.065, 2590, 0.003);
    this.playTone(ctx, 3510, 0.006, 0.06, 'sine', 0.045, 3440, 0.003);
    this.playFilteredNoise(ctx, 0, 0.018, 'highpass', 3200, 1.5, 0.07);
    // Warm rising focus chime
    this.playTone(ctx, 587.33, 0.05, 0.12, 'sine', 0.085);
    this.playTone(ctx, 880, 0.12, 0.18, 'sine', 0.085);
  }

  private playDiceTumble(ctx: AudioContext, isReroll: boolean): void {
    if (isReroll) {
      // Quick swooping reroll anticipation sweep
      this.playTone(ctx, 380, 0, 0.15, 'sine', 0.07, 790, 0.015);
    }
    const baseDelay = isReroll ? 0.05 : 0;
    // Matte-resin multi-bounce tray clatter with realistic pitch/decay variance
    const bounces = [
      { t: 0.0, f: 980, g: 0.16, body: 250 },
      { t: 0.048, f: 1320, g: 0.145, body: 310 },
      { t: 0.102, f: 860, g: 0.13, body: 230 },
      { t: 0.158, f: 1480, g: 0.12, body: 340 },
      { t: 0.222, f: 1120, g: 0.1, body: 275 },
      { t: 0.295, f: 1380, g: 0.08, body: 290 },
      { t: 0.372, f: 940, g: 0.055, body: 220 },
    ];
    for (const b of bounces) {
      const jitter = (Math.random() - 0.5) * 140;
      const t = baseDelay + b.t;
      this.playFilteredNoise(ctx, t, 0.032, 'bandpass', b.f + jitter, 3.6, b.g);
      this.playTone(ctx, b.body + jitter * 0.2, t, 0.028, 'triangle', b.g * 0.45, 130, 0.003);
    }
  }

  // ================== STANDARD SOUND CUE DISPATCHER ==================

  public play(cue: SoundCue): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    switch (cue) {
      case 'dice_roll':
        this.playDiceTumble(ctx, false);
        break;

      case 'reroll':
        this.playDiceTumble(ctx, true);
        break;

      case 'place_die':
        this.playFilteredNoise(ctx, 0, 0.024, 'bandpass', 1650, 2.8, 0.13);
        this.playTone(ctx, 195, 0, 0.065, 'triangle', 0.16, 86, 0.004);
        break;

      case 'switch_click':
        this.playFilteredNoise(ctx, 0, 0.02, 'bandpass', 2500, 4.0, 0.18);
        this.playTone(ctx, 320, 0, 0.035, 'triangle', 0.1, 140, 0.004);
        this.playTone(ctx, 988, 0.04, 0.09, 'sine', 0.065);
        break;

      case 'radio_clear':
        this.playRadioFoley(ctx, true);
        break;

      case 'coffee_gain':
        this.playCoffeeGainFoley(ctx);
        break;

      case 'coffee_use':
        this.playTone(ctx, 740, 0, 0.075, 'triangle', 0.09, 1020, 0.006);
        this.playTone(ctx, 1480, 0.01, 0.065, 'sine', 0.04, 1760, 0.006);
        break;

      case 'engine_move': {
        // Layered N1 jet turbine spool-up whistle + lowpass thrust roar
        this.playTone(ctx, 92, 0, 0.56, 'sawtooth', 0.06, 152, 0.06);
        this.playTone(ctx, 142, 0, 0.56, 'triangle', 0.075, 228, 0.05);
        this.playTone(ctx, 340, 0.02, 0.48, 'sine', 0.045, 590, 0.07);
        this.playFilteredNoise(ctx, 0, 0.58, 'bandpass', 360, 1.1, 0.14, 920, true);
        break;
      }

      case 'axis_warn': {
        // Authentic Airbus Master Caution single chime + GPWS bank-angle double-beep
        this.playTone(ctx, 740, 0, 0.22, 'sine', 0.11, 736, 0.004);
        this.playTone(ctx, 1480, 0, 0.16, 'sine', 0.055, 1472, 0.004);
        this.playTone(ctx, 920, 0.2, 0.095, 'sawtooth', 0.075, 880, 0.005);
        this.playTone(ctx, 720, 0.32, 0.11, 'sawtooth', 0.075, 690, 0.005);
        break;
      }

      case 'victory': {
        // 1. Rubber tire touchdown chirp + landing gear compression thump
        this.playFilteredNoise(ctx, 0, 0.11, 'bandpass', 2350, 5.5, 0.17, 1550);
        this.playTone(ctx, 96, 0.01, 0.16, 'sine', 0.24, 38, 0.005);
        // 2. Brief reverse-thrust runway braking roar
        this.playFilteredNoise(ctx, 0.12, 0.46, 'lowpass', 960, 0.9, 0.15, 280, true);
        this.playTone(ctx, 130, 0.12, 0.42, 'sawtooth', 0.045, 78, 0.04);
        // 3. Classic commercial airliner cabin "Ding-Dong" chime (E5 -> C5)
        this.playTone(ctx, 659.25, 0.56, 0.36, 'sine', 0.12, undefined, 0.005);
        this.playTone(ctx, 1318.5, 0.56, 0.22, 'sine', 0.04, undefined, 0.005);
        this.playTone(ctx, 523.25, 0.84, 0.48, 'sine', 0.12, undefined, 0.005);
        this.playTone(ctx, 1046.5, 0.84, 0.28, 'sine', 0.04, undefined, 0.005);
        // 4. Warm celebratory major chord swell
        [523.25, 659.25, 783.99, 1046.5].forEach((n, idx) => {
          this.playTone(ctx, n, 1.02 + idx * 0.06, 0.55, 'triangle', 0.075, undefined, 0.02);
        });
        break;
      }

      case 'crash': {
        // Dramatic GPWS "WHOOP-WHOOP" dual-sweep klaxon + sub-bass impact crunch
        for (let i = 0; i < 3; i++) {
          const offset = i * 0.25;
          this.playTone(ctx, 360, offset, 0.18, 'sawtooth', 0.13, 980, 0.008);
          this.playTone(ctx, 190, offset, 0.18, 'square', 0.07, 460, 0.008);
        }
        // Impact thud & airframe rumble
        this.playTone(ctx, 88, 0.54, 0.45, 'sine', 0.26, 26, 0.006);
        this.playFilteredNoise(ctx, 0.54, 0.55, 'lowpass', 520, 0.9, 0.22, 110, true);
        break;
      }

      case 'chat': {
        // Authentic VHF PTT intercom squelch open -> soft tone -> release click for free-text chat
        this.playFilteredNoise(ctx, 0, 0.042, 'bandpass', 2250, 2.6, 0.09, 2500);
        this.playTone(ctx, 1080, 0.028, 0.048, 'sine', 0.055, undefined, 0.004);
        this.playFilteredNoise(ctx, 0.082, 0.032, 'bandpass', 1950, 2.8, 0.065);
        break;
      }
    }
  }

  // ================== PRE-SYNTHESIZED VHF RADIO VOICE COMMS ==================

  private setAmbienceDucking(ducked: boolean): void {
    if (!this.ctx || !this.ambience) return;
    const now = this.ctx.currentTime;
    this.ambience.busGain.gain.cancelScheduledValues(now);
    this.ambience.busGain.gain.setTargetAtTime(
      ducked ? 0.58 : 1.0,
      now,
      ducked ? 0.07 : 0.16
    );
  }

  /** Immediately stop any currently playing or pending VHF radio voice clip and restore ambience. */
  public stopRadioVoice(): void {
    this.radioSeq += 1;
    if (this.pendingRadioTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.pendingRadioTimer);
      this.pendingRadioTimer = null;
    }
    if (this.activeRadioSource) {
      const src = this.activeRadioSource;
      const gain = this.activeRadioGain;
      this.activeRadioSource = null;
      this.activeRadioGain = null;
      src.onended = null;
      try {
        if (this.ctx && gain) {
          const now = this.ctx.currentTime;
          gain.gain.cancelScheduledValues(now);
          gain.gain.setTargetAtTime(0.0001, now, 0.02);
          src.stop(now + 0.06);
        } else {
          src.stop();
        }
      } catch {
        // already stopped
      }
    }
    this.setAmbienceDucking(false);
  }

  private async loadRadioClip(
    ctx: AudioContext,
    clipId: RadioClipId
  ): Promise<AudioBuffer | null> {
    const cached = this.radioBuffers.get(clipId);
    if (cached) return cached;

    const inflight = this.radioInflight.get(clipId);
    if (inflight) return inflight;

    const baseUrl = import.meta.env.BASE_URL || '/';
    const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const url = `${normalizedBase}audio/radio/${clipId}.mp3`;

    const promise = (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const arrayBuf = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
        this.radioBuffers.set(clipId, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.radioInflight.delete(clipId);
      }
    })();

    this.radioInflight.set(clipId, promise);
    return promise;
  }

  /** Quietly prefetch & decode key VHF clips into cache once flight begins (0ms latency on callout click). */
  public preloadRadioClips(clipIds: readonly RadioClipId[]): void {
    if (this.muted || typeof window === 'undefined') return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    for (const id of clipIds) {
      void this.loadRadioClip(ctx, id);
    }
  }

  /** Play a pre-synthesized VHF radio voice clip through the master compressor with ambience ducking. */
  public playRadioVoice(clipId: RadioClipId, delayMs = 0): void {
    if (this.muted || typeof window === 'undefined') return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Cancel any previous playing/queued radio chatter so voices never talk over each other
    this.stopRadioVoice();
    const mySeq = this.radioSeq;

    const startNow = () => {
      void this.loadRadioClip(ctx, clipId).then((buffer) => {
        if (!buffer || this.muted || this.radioSeq !== mySeq) return;
        const bus = this.getOutputBus();
        if (!bus) return;
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }

        const src = ctx.createBufferSource();
        src.buffer = buffer;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.88, ctx.currentTime);

        src.connect(gain);
        gain.connect(bus);

        this.activeRadioSource = src;
        this.activeRadioGain = gain;
        this.setAmbienceDucking(true);

        src.onended = () => {
          if (this.activeRadioSource === src) {
            this.activeRadioSource = null;
            this.activeRadioGain = null;
            this.setAmbienceDucking(false);
          }
        };

        try {
          src.start(ctx.currentTime + 0.02);
        } catch {
          this.activeRadioSource = null;
          this.activeRadioGain = null;
          this.setAmbienceDucking(false);
        }
      });
    };

    if (delayMs > 0) {
      // Begin fetching immediately during delay so playback starts right on cue
      void this.loadRadioClip(ctx, clipId);
      this.pendingRadioTimer = window.setTimeout(() => {
        this.pendingRadioTimer = null;
        if (this.radioSeq === mySeq && !this.muted) {
          startNow();
        }
      }, delayMs);
    } else {
      startNow();
    }
  }

  /** Deep rolling distant thunder rumble synced with storm lightning flashes. */
  public playThunder(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || ctx.state !== 'running') return;
    const isExternal = this.desiredAmbience.cameraPreset === 'external';
    const scale = isExternal ? 1.0 : 0.72;

    // Initial distant thunder crack (warm lowpass pink noise sweep)
    this.playFilteredNoise(ctx, 0.0, 1.85, 'lowpass', 230, 0.9, 0.24 * scale, 58, true);
    // Secondary reverberant rolling rumble echoing across valley/clouds
    this.playFilteredNoise(ctx, 0.42, 2.35, 'lowpass', 155, 1.1, 0.2 * scale, 42, true);
    // Deep sub-bass atmospheric shock wave
    this.playTone(ctx, 52, 0.02, 1.4, 'sine', 0.14 * scale, 27, 0.08);
    this.playTone(ctx, 41, 0.55, 1.8, 'triangle', 0.08 * scale, 24, 0.14);
  }

  // ================== TACTILE UI MICRO-FOLEY ==================

  public playDieSelect(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playFilteredNoise(ctx, 0, 0.018, 'bandpass', 1950, 3.2, 0.08);
    this.playTone(ctx, 520, 0, 0.032, 'triangle', 0.055, 740, 0.004);
  }

  public playCoffeeAdjust(step: -1 | 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const f0 = step > 0 ? 720 : 780;
    const f1 = step > 0 ? 1040 : 560;
    this.playTone(ctx, f0, 0, 0.06, 'triangle', 0.075, f1, 0.005);
  }

  public playCameraSwitch(preset: AudioCameraMode): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playFilteredNoise(ctx, 0, 0.022, 'bandpass', 2200, 3.5, 0.07);
    if (preset === 'external') {
      // Subtle rushing wind bloom on stepping outside into chase view
      this.playFilteredNoise(ctx, 0.01, 0.22, 'bandpass', 620, 1.2, 0.085, 1350, true);
    } else {
      this.playTone(ctx, 640, 0, 0.028, 'sine', 0.04, 520, 0.004);
    }
  }

  public playUiTick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playTone(ctx, 640, 0, 0.026, 'sine', 0.04, 520, 0.004);
  }
}

export const soundEngine = new FlightSoundEngine();
