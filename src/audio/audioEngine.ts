import {
  VOICES,
  type TrackId,
  type VoiceId,
} from '../core/model';
import {
  accentBoost,
  effectiveVoiceAudible,
  tunePlaybackRate,
  type AppState,
} from '../core/state';

const SAMPLE_BASE = './samples/';

interface ActiveVoice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  voice: VoiceId;
  startTime: number;
  stopped: boolean;
}

export type SampleStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * Sample playback / mixing engine.
 * Graph: source → hit gain → per-voice channel gain → master gain →
 *        DynamicsCompressor → analyser → destination.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private buffers = new Map<VoiceId, AudioBuffer>();
  private voiceGains = new Map<VoiceId, GainNode>();
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private timeData: Uint8Array<ArrayBuffer> | null = null;
  private active = new Set<ActiveVoice>();
  private openHats = new Set<ActiveVoice>();
  private state: AppState | null = null;
  private meterLevel = 0;

  sampleStatus: SampleStatus = 'idle';
  loadedSamples = 0;
  totalSamples = VOICES.length;
  sampleError: string | null = null;

  /** Load and decode all 16 CC0 samples. Safe to call once at startup. */
  async loadSamples(baseUrl = SAMPLE_BASE): Promise<void> {
    if (this.sampleStatus === 'loading' || this.sampleStatus === 'ready') return;
    this.sampleStatus = 'loading';
    this.loadedSamples = 0;
    this.sampleError = null;

    const ctx = this.ensureContext();
    const jobs = VOICES.map(async (voice) => {
      try {
        const response = await fetch(`${baseUrl}${voice.sample}`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.arrayBuffer();
        const buffer = await ctx.decodeAudioData(data);
        this.buffers.set(voice.id, buffer);
        this.loadedSamples++;
      } catch (error) {
        this.sampleError = `Could not load ${voice.sample}: ${
          error instanceof Error ? error.message : String(error)
        }`;
      }
    });
    await Promise.all(jobs);
    this.sampleStatus = this.loadedSamples === VOICES.length ? 'ready' : 'error';
    if (this.state) this.applyState(this.state);
  }

  /** Must be invoked from a user gesture to satisfy autoplay policies. */
  async unlock(): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state !== 'running') {
      try {
        await ctx.resume();
      } catch {
        /* ignore: browser may still block until a later gesture */
      }
    }
  }

  isUnlocked(): boolean {
    return this.ctx?.state === 'running';
  }

  ensureContext(): AudioContext {
    if (this.ctx) return this.ctx;
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) throw new Error('Web Audio API is not supported in this browser.');
    const ctx = new Ctor();

    const master = ctx.createGain();
    master.gain.value = 0.82;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 14;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.18;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.72;

    master.connect(compressor);
    compressor.connect(analyser);
    analyser.connect(ctx.destination);

    for (const voice of VOICES) {
      const channelGain = ctx.createGain();
      channelGain.gain.value = 0.82;
      channelGain.connect(master);
      this.voiceGains.set(voice.id, channelGain);
    }

    this.ctx = ctx;
    this.masterGain = master;
    this.compressor = compressor;
    this.analyser = analyser;
    this.timeData = new Uint8Array(new ArrayBuffer(analyser.fftSize));
    if (this.state) this.applyState(this.state);
    return ctx;
  }

  /** Called by the app store subscription whenever state changes. */
  setState(state: AppState): void {
    this.state = state;
    this.applyState(state);
  }

  private applyState(state: AppState): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(state.masterLevel / 100, now, 0.015);
    for (const voice of VOICES) {
      const gain = this.voiceGains.get(voice.id);
      if (!gain) continue;
      const channel = state.channels[voice.id];
      const target = effectiveVoiceAudible(state, voice.id) ? channel.level / 100 : 0;
      gain.gain.setTargetAtTime(target, now, 0.012);
    }
  }

  get currentTime(): number {
    return this.ctx?.currentTime ?? 0;
  }

  get unlocked(): boolean {
    return this.ctx?.state === 'running';
  }

  hasBuffer(voice: VoiceId): boolean {
    return this.buffers.has(voice);
  }

  /** Read the post-compressor RMS level (0..1) for the VU meter. */
  readMeter(): number {
    if (!this.analyser || !this.timeData || this.ctx?.state !== 'running') {
      this.meterLevel *= 0.82;
      if (this.meterLevel < 0.0005) this.meterLevel = 0;
      return this.meterLevel;
    }
    this.analyser.getByteTimeDomainData(this.timeData);
    let sum = 0;
    for (let i = 0; i < this.timeData.length; i++) {
      const v = ((this.timeData[i] ?? 128) - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / this.timeData.length);
    // Gentle compression for visual liveliness while still reacting to silence.
    const shaped = Math.min(1, rms * 2.6);
    this.meterLevel = Math.max(shaped, this.meterLevel * 0.86);
    if (this.meterLevel < 0.0005) this.meterLevel = 0;
    return this.meterLevel;
  }

  /** Trigger a single voice at an audio-clock time. */
  trigger(
    voice: VoiceId,
    time: number,
    options: { accent?: boolean; accentLevel?: number; tune?: number; audition?: boolean } = {},
  ): void {
    if (!this.ctx) return;
    const buffer = this.buffers.get(voice);
    const channelGain = this.voiceGains.get(voice);
    if (!buffer || !channelGain) return;
    const ctx = this.ctx;
    const startTime = Math.max(time, ctx.currentTime);

    if (voice === 'openHat' || voice === 'closedHat') {
      this.chokeOpenHats(startTime);
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const tune = options.tune ?? this.state?.channels[voice].tune ?? 0;
    source.playbackRate.value = tunePlaybackRate(tune);

    const hitGain = ctx.createGain();
    const boost =
      options.accent === true
        ? accentBoost(options.accentLevel ?? this.state?.accentLevel ?? 60, true)
        : 1;
    source.connect(hitGain);
    if (options.audition === true && this.masterGain) {
      // Auditioning bypasses mute/solo routing so a one-shot always sounds,
      // while still honouring channel level and the master fader.
      const channel = this.state?.channels[voice];
      hitGain.gain.value = 0.9 * boost * ((channel?.level ?? 80) / 100);
      hitGain.connect(this.masterGain);
    } else {
      hitGain.gain.value = 0.9 * boost;
      hitGain.connect(channelGain);
    }

    const entry: ActiveVoice = { source, gain: hitGain, voice, startTime, stopped: false };
    this.active.add(entry);
    if (voice === 'openHat') this.openHats.add(entry);

    source.onended = () => {
      this.active.delete(entry);
      this.openHats.delete(entry);
      try {
        source.disconnect();
        hitGain.disconnect();
      } catch {
        /* already disconnected */
      }
    };

    try {
      source.start(startTime);
    } catch {
      this.active.delete(entry);
      this.openHats.delete(entry);
    }
  }

  /**
   * Automatic hi-hat choking: a closed hat cuts off any open hat that is
   * sounding (or about to sound) at the same time. Starting a new open hat
   * replaces the previous one the same way.
   */
  private chokeOpenHats(when: number): void {
    if (!this.ctx) return;
    for (const entry of [...this.openHats]) {
      if (entry.stopped) {
        this.openHats.delete(entry);
        continue;
      }
      // Don't kill open hats scheduled well after this trigger time.
      if (entry.startTime > when + 0.02) continue;
      entry.stopped = true;
      this.openHats.delete(entry);
      const gainParam = entry.gain.gain;
      const chokeTime = Math.max(when, this.ctx.currentTime);
      try {
        gainParam.cancelScheduledValues(chokeTime);
        gainParam.setValueAtTime(gainParam.value, chokeTime);
        gainParam.linearRampToValueAtTime(0.0001, chokeTime + 0.012);
        entry.source.stop(chokeTime + 0.018);
      } catch {
        try {
          entry.source.stop();
        } catch {
          /* already stopped */
        }
      }
    }
  }

  /**
   * One-shot audition from a UI press. Resumes the context if needed.
   * `time` defaults to now + a small safety offset.
   */
  audition(voice: VoiceId, tuneOverride?: number): void {
    const ctx = this.ensureContext();
    if (ctx.state !== 'running') void ctx.resume();
    const channel = this.state?.channels[voice];
    this.trigger(voice, ctx.currentTime + 0.008, {
      tune: tuneOverride ?? channel?.tune ?? 0,
      audition: true,
    });
  }

  /** Panic: stop every sounding and scheduled source (used for Pause/Stop). */
  panic(): void {
    for (const entry of this.active) {
      try {
        entry.source.stop();
      } catch {
        /* already ended */
      }
    }
    this.active.clear();
    this.openHats.clear();
  }

  /** Trigger all voices scheduled for a single sequencer step. */
  scheduleStep(
    state: AppState,
    bankIndex: number,
    step: number,
    time: number,
    onPulse: (track: TrackId, duration: number) => void,
  ): void {
    const bank = state.banks[bankIndex];
    if (!bank) return;
    const accented = bank.steps.accent[step] === true;
    // Trigger the open hat before the closed hat on the same step so the
    // closed hat's choke wins deterministically.
    const ordered = VOICES.filter((v) => v.id === 'openHat').concat(
      VOICES.filter((v) => v.id !== 'openHat'),
    );
    for (const voice of ordered) {
      if (!bank.steps[voice.id][step]) continue;
      this.trigger(voice.id, time, { accent: accented, accentLevel: state.accentLevel });
      onPulse(voice.id, time);
    }
    if (bank.steps.accent[step]) onPulse('accent', time);
  }
}

export function audioErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
