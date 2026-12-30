import { clamp } from '../core/state';

export interface TransportInfo {
  bpm: number;
  swing: number;
  stepLength: number;
  chain: boolean;
  bank: number;
}

export interface SchedulerCallbacks {
  /** Audio-clock time in seconds (AudioContext.currentTime). */
  now(): number;
  getTransport(): TransportInfo;
  /** Next populated bank after `from`, or null to keep playing the current bank. */
  getNextBank(from: number): number | null;
  /** Called when chain mode advances to another bank while scheduling. */
  onBankChange(bank: number): void;
  /** Schedule one musical step on the audio clock. */
  scheduleStep(bank: number, step: number, time: number): void;
  setInterval?: (fn: () => void, ms: number) => ReturnType<typeof setInterval>;
  clearInterval?: (handle: ReturnType<typeof setInterval>) => void;
}

/** Duration of one sixteenth note in seconds at the given tempo. */
export function sixteenthDuration(bpm: number): number {
  return 60 / clamp(bpm, 40, 240) / 4;
}

/**
 * Delta from `step` to the following step, with swing delaying odd steps.
 * Even→odd spans base*(1 + swing); odd→even spans base*(1 - swing).
 * The pair therefore always lasts exactly 2 * base.
 */
export function stepDelta(step: number, bpm: number, swingPercent: number): number {
  const base = sixteenthDuration(bpm);
  const swing = clamp(swingPercent, 0, 75) / 100;
  return step % 2 === 0 ? base * (1 + swing) : base * (1 - swing);
}

/**
 * Lookahead scheduler driven by the Web Audio clock.
 * Uses a coarse timer only to top up the schedule queue; all step times are
 * computed in audio-clock seconds so timer jitter cannot affect groove.
 */
export class LookaheadScheduler {
  readonly lookaheadSeconds: number;
  readonly intervalMs: number;

  private readonly cb: SchedulerCallbacks;
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private localStep = 0;
  private localBank = 0;
  private nextStepTime = 0;

  constructor(callbacks: SchedulerCallbacks, lookaheadSeconds = 0.12, intervalMs = 25) {
    this.cb = callbacks;
    this.lookaheadSeconds = lookaheadSeconds;
    this.intervalMs = intervalMs;
  }

  isRunning(): boolean {
    return this.running;
  }

  /** Audio time of the next unscheduled step (useful for diagnostics/tests). */
  getNextStepTime(): number {
    return this.nextStepTime;
  }

  getLocalStep(): number {
    return this.localStep;
  }

  getLocalBank(): number {
    return this.localBank;
  }

  start(fromStep = 0, startTime?: number): void {
    if (this.running) this.stop();
    const now = this.cb.now();
    this.localStep = fromStep;
    this.localBank = this.cb.getTransport().bank;
    this.nextStepTime = startTime ?? now + 0.06;
    this.running = true;
    const setIntervalFn = this.cb.setInterval ?? globalThis.setInterval.bind(globalThis);
    this.timer = setIntervalFn(() => this.tick(), this.intervalMs);
    this.tick();
  }

  stop(): void {
    this.running = false;
    if (this.timer !== null) {
      const clearIntervalFn = this.cb.clearInterval ?? globalThis.clearInterval.bind(globalThis);
      clearIntervalFn(this.timer);
      this.timer = null;
    }
  }

  /** Reflect a manual bank selection made by the user. */
  syncBank(bank: number): void {
    this.localBank = bank;
  }

  /**
   * Schedule every step that starts before `now + lookahead`.
   * Exposed publicly so tests can drive the clock deterministically.
   */
  tick(): void {
    if (!this.running) return;
    const now = this.cb.now();
    let guard = 0;
    while (this.running && this.nextStepTime < now + this.lookaheadSeconds && guard < 64) {
      guard++;
      const transport = this.cb.getTransport();
      const stepLength = Math.max(1, Math.round(transport.stepLength));

      if (this.localStep >= stepLength) {
        this.localStep = 0;
        if (transport.chain) {
          const nextBank = this.cb.getNextBank(this.localBank);
          if (nextBank !== null && nextBank !== this.localBank) {
            this.localBank = nextBank;
            this.cb.onBankChange(nextBank);
          }
        }
        // Re-read transport after a possible bank change.
        const bank = this.localBank;
        this.emitAndAdvance(bank, stepLength);
        continue;
      }

      this.emitAndAdvance(this.localBank, stepLength);
    }
  }

  private emitAndAdvance(bank: number, stepLength: number): void {
    const transport = this.cb.getTransport();
    const step = this.localStep;
    this.cb.scheduleStep(bank, step, this.nextStepTime);
    const delta = stepDelta(step, transport.bpm, transport.swing);
    this.nextStepTime += delta;
    this.localStep = step + 1;
    if (this.localStep > stepLength) this.localStep = 0;
  }
}
