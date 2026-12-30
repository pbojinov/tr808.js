import { describe, expect, it } from 'vitest';
import { LookaheadScheduler, sixteenthDuration, stepDelta, type TransportInfo } from './scheduler';

interface Recorded {
  bank: number;
  step: number;
  time: number;
}

function harness(initial: Partial<TransportInfo> = {}, nextBank: number | null = null) {
  let now = 0;
  let transport: TransportInfo = {
    bpm: 120,
    swing: 0,
    stepLength: 16,
    chain: false,
    bank: 0,
    ...initial,
  };
  const scheduled: Recorded[] = [];
  const bankChanges: number[] = [];
  let intervalFn: (() => void) | null = null;
  let cleared = 0;
  const scheduler = new LookaheadScheduler(
    {
      now: () => now,
      getTransport: () => transport,
      getNextBank: () => nextBank,
      onBankChange: (bank) => {
        bankChanges.push(bank);
        transport = { ...transport, bank };
      },
      scheduleStep: (bank, step, time) => scheduled.push({ bank, step, time }),
      setInterval: ((fn: () => void) => {
        intervalFn = fn;
        return 1 as unknown as ReturnType<typeof setInterval>;
      }) as never,
      clearInterval: (() => {
        cleared++;
        intervalFn = null;
      }) as never,
    },
    0.12,
    25,
  );
  return {
    scheduler,
    scheduled,
    bankChanges,
    get interval() { return intervalFn; },
    get cleared() { return cleared; },
    setNow: (t: number) => { now = t; },
    setTransport: (patch: Partial<TransportInfo>) => { transport = { ...transport, ...patch }; },
  };
}

describe('sixteenthDuration / stepDelta', () => {
  it('computes sixteenth durations for tempos', () => {
    expect(sixteenthDuration(120)).toBeCloseTo(0.125);
    expect(sixteenthDuration(60)).toBeCloseTo(0.25);
    expect(sixteenthDuration(240)).toBeCloseTo(0.0625);
    expect(sixteenthDuration(1000)).toBeCloseTo(sixteenthDuration(240));
    expect(sixteenthDuration(1)).toBeCloseTo(sixteenthDuration(40));
  });

  it('swing delays odd steps without changing total pair duration', () => {
    const base = sixteenthDuration(120);
    expect(stepDelta(0, 120, 0)).toBeCloseTo(base);
    expect(stepDelta(1, 120, 0)).toBeCloseTo(base);
    const evenToOdd = stepDelta(0, 120, 50);
    const oddToEven = stepDelta(1, 120, 50);
    expect(evenToOdd).toBeCloseTo(base * 1.5);
    expect(oddToEven).toBeCloseTo(base * 0.5);
    expect(evenToOdd + oddToEven).toBeCloseTo(2 * base);
    expect(stepDelta(2, 120, 50)).toBeCloseTo(evenToOdd);
    expect(stepDelta(2, 120, 75)).toBeCloseTo(base * 1.75);
    expect(stepDelta(3, 120, 75)).toBeCloseTo(base * 0.25);
    expect(stepDelta(1, 120, 100)).toBeCloseTo(base * 0.25);
  });
});

describe('LookaheadScheduler', () => {
  it('schedules exactly the steps inside the lookahead window', () => {
    const h = harness();
    h.scheduler.start(0, 0.06);
    expect(h.scheduler.isRunning()).toBe(true);
    // Window [0, 0.18): steps at 0.06, 0.185? no → only step 0.
    expect(h.scheduled.map((s) => s.step)).toEqual([0]);
    expect(h.scheduled[0]!.time).toBeCloseTo(0.06);

    h.setNow(0.07);
    h.scheduler.tick();
    expect(h.scheduled.map((s) => s.step)).toEqual([0, 1]);

    h.setNow(1.0);
    h.scheduler.tick();
    const steps = h.scheduled.map((s) => s.step);
    expect(steps).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    for (let i = 1; i < h.scheduled.length; i++) {
      expect(h.scheduled[i]!.time - h.scheduled[i - 1]!.time).toBeCloseTo(0.125);
    }
    h.scheduler.stop();
    expect(h.cleared).toBe(1);
    expect(h.scheduler.isRunning()).toBe(false);
  });

  it('loops seamlessly at the step length', () => {
    const h = harness({ bpm: 240, stepLength: 8 });
    h.scheduler.start(0, 0.05);
    h.setNow(1.2);
    h.scheduler.tick();
    const steps = h.scheduled.map((s) => s.step);
    expect(steps.slice(0, 10)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 0, 1]);
    // Times remain monotonic across the loop point.
    for (let i = 1; i < h.scheduled.length; i++) {
      expect(h.scheduled[i]!.time).toBeGreaterThan(h.scheduled[i - 1]!.time);
    }
  });

  it('applies swing timing between adjacent steps', () => {
    const h = harness({ bpm: 120, swing: 50 });
    h.scheduler.start(0, 0);
    h.setNow(1.0);
    h.scheduler.tick();
    expect(h.scheduled[0]!.time).toBeCloseTo(0);
    expect(h.scheduled[1]!.time).toBeCloseTo(0.1875);
    expect(h.scheduled[2]!.time).toBeCloseTo(0.25);
    expect(h.scheduled[3]!.time).toBeCloseTo(0.4375);
  });

  it('starts from an arbitrary resume step', () => {
    const h = harness({ stepLength: 16 });
    h.scheduler.start(5, 1.0);
    h.setNow(1.2);
    h.scheduler.tick();
    expect(h.scheduled[0]!.step).toBe(5);
    expect(h.scheduled[0]!.time).toBeCloseTo(1.0);
    expect(h.scheduled[1]!.step).toBe(6);
  });

  it('advances across populated banks only when chain is enabled', () => {
    const h = harness({ chain: false, stepLength: 4 }, 2);
    h.scheduler.start(0, 0);
    h.setNow(1);
    h.scheduler.tick();
    expect(h.bankChanges).toEqual([]);
    expect(new Set(h.scheduled.map((s) => s.bank))).toEqual(new Set([0]));
    h.scheduler.stop();

    const chained = harness({ chain: true, stepLength: 4 }, 2);
    chained.scheduler.start(0, 0);
    chained.setNow(1);
    chained.scheduler.tick();
    expect(chained.bankChanges).toEqual([2]);
    expect(chained.scheduled[0]!.bank).toBe(0);
    expect(chained.scheduled[4]!.bank).toBe(2);
    expect(chained.scheduled[4]!.step).toBe(0);
  });

  it('keeps playing on the current bank when chain finds no other populated bank', () => {
    const h = harness({ chain: true, stepLength: 4 }, null);
    h.scheduler.start(0, 0);
    h.setNow(1);
    h.scheduler.tick();
    expect(h.bankChanges).toEqual([]);
    expect(h.scheduled.slice(0, 5).map((s) => s.bank)).toEqual([0, 0, 0, 0, 0]);
  });

  it('syncBank reflects manual bank changes and restart stops the old timer', () => {
    const h = harness({ stepLength: 4 }, 2);
    h.scheduler.start(0, 0);
    h.scheduler.syncBank(3);
    h.setNow(0.5);
    h.scheduler.tick();
    expect(h.scheduled[0]!.bank).toBe(0);
    expect(h.scheduled.slice(1, 5).map((s) => s.bank)).toEqual([3, 3, 3, 3]);

    h.scheduler.start(2, 10);
    expect(h.cleared).toBe(1);
    expect(h.scheduler.getLocalStep()).toBe(2);
    h.scheduler.stop();
    const count = h.scheduled.length;
    h.scheduler.tick();
    expect(h.scheduled.length).toBe(count);
  });

  it('adapts when step length changes while playing', () => {
    const h = harness({ stepLength: 16 });
    h.scheduler.start(0, 0);
    h.setNow(0.3);
    h.scheduler.tick();
    expect(h.scheduled.map((s) => s.step)).toEqual([0, 1, 2, 3]);
    h.setTransport({ stepLength: 4 });
    h.setNow(1.0);
    h.scheduler.tick();
    // After step 3, the scheduler wrapped and continues from step 0.
    expect(h.scheduled[4]!.step).toBe(0);
    h.scheduler.stop();
  });
});
