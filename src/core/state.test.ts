import { describe, expect, it } from 'vitest';
import {
  STORAGE_KEY,
  Store,
  accentBoost,
  bankIsPopulated,
  cloneState,
  countBankHits,
  createEmptyState,
  createExportDocument,
  createInitialState,
  createPresetState,
  effectiveVoiceAudible,
  emptyBank,
  loadFromStorage,
  nextPopulatedBank,
  parseImport,
  saveToStorage,
  serializeExport,
  stepOffsetTime,
  swungPairOffsets,
  toggleStep,
  tunePlaybackRate,
  validateState,
  type AppState,
  type StorageLike,
} from './state';
import { PRESETS } from './presets';
import { VOICE_IDS, STEP_LENGTHS } from './model';

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe('starter presets', () => {
  it('ships four editable preset grooves with unique names', () => {
    expect(PRESETS).toHaveLength(4);
    expect(new Set(PRESETS.map((p) => p.name)).size).toBe(4);
    for (const preset of PRESETS) {
      expect(preset.banks).toHaveLength(4);
      expect(STEP_LENGTHS).toContain(preset.stepLength);
      for (const bank of preset.banks) expect(bank.name.length).toBeGreaterThan(0);
    }
  });

  it('creates a valid, populated initial state', () => {
    const state = createInitialState();
    expect(validateState(state).ok).toBe(true);
    expect(countBankHits(state.banks[0])).toBeGreaterThan(0);
    expect(state.selectedTrack).toBe('kick');
    expect(state.view).toBe('console');
  });

  it('presets differ in tempo and content', () => {
    const bpms = Array.from({ length: PRESETS.length }, (_, i) => createPresetState(i).bpm);
    expect(new Set(bpms).size).toBeGreaterThan(1);
    const a = createPresetState(0);
    const b = createPresetState(1);
    expect(JSON.stringify(a.banks)).not.toBe(JSON.stringify(b.banks));
  });
});

describe('validateState', () => {
  const base = (): AppState => createEmptyState();

  it('accepts the default state', () => {
    const result = validateState(base());
    expect(result.ok).toBe(true);
  });

  it('rejects non-objects and wrong versions', () => {
    expect(validateState(null).ok).toBe(false);
    expect(validateState([]).ok).toBe(false);
    expect(validateState({ ...base(), version: 2 }).ok).toBe(false);
  });

  it('rejects out-of-range musical parameters', () => {
    for (const patch of [
      { bpm: 39 },
      { bpm: 241 },
      { bpm: Number.NaN },
      { swing: -1 },
      { swing: 76 },
      { masterLevel: 101 },
      { accentLevel: -0.5 },
      { stepLength: 6 },
      { activeBank: 4 },
      { activeBank: 1.5 },
      { selectedStep: 16 },
      { selectedTrack: 'laser' },
      { view: 'rack' },
      { chain: 'yes' },
    ]) {
      expect(validateState({ ...base(), ...patch }).ok, JSON.stringify(patch)).toBe(false);
    }
  });

  it('rejects malformed banks and rows', () => {
    const threeBanks = base();
    threeBanks.banks.pop();
    expect(validateState(threeBanks).ok).toBe(false);

    const shortRow = base();
    shortRow.banks[0].steps.kick = [true, false];
    expect(validateState(shortRow).ok).toBe(false);

    const nonBoolean = base() as unknown as { banks: Array<{ name: string; steps: Record<string, unknown[]> }> };
    nonBoolean.banks[0]!.steps.kick![3] = 1;
    expect(validateState(nonBoolean).ok).toBe(false);

    const blankName = base();
    blankName.banks[0].name = '   ';
    expect(validateState(blankName).ok).toBe(false);
  });

  it('rejects malformed channels', () => {
    const missing = base() as unknown as { channels: Record<string, unknown> };
    delete missing.channels.snare;
    expect(validateState(missing).ok).toBe(false);

    const badLevel = base();
    badLevel.channels.kick.level = 140;
    expect(validateState(badLevel).ok).toBe(false);

    const badTune = base();
    badTune.channels.kick.tune = 13;
    expect(validateState(badTune).ok).toBe(false);

    const badMute = base() as unknown as { channels: Record<string, { mute: unknown }> };
    badMute.channels.kick!.mute = 'false';
    expect(validateState(badMute).ok).toBe(false);
  });

  it('returns a deep copy of the state', () => {
    const input = base();
    const result = validateState(input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    input.banks[0].steps.kick[0] = true;
    expect(result.state.banks[0].steps.kick[0]).toBe(false);
  });
});

describe('export / import', () => {
  it('round-trips an export document', () => {
    const state = createPresetState(2);
    const text = serializeExport(state);
    const doc = JSON.parse(text) as { app: string; schemaVersion: number; exportedAt: string };
    expect(doc.app).toBe('tr808-workstation');
    expect(doc.schemaVersion).toBe(1);
    expect(Number.isNaN(Date.parse(doc.exportedAt))).toBe(false);
    const parsed = parseImport(text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.state).toEqual(state);
  });

  it('createExportDocument does not alias live state', () => {
    const state = createEmptyState();
    const doc = createExportDocument(state);
    state.bpm = 200;
    expect(doc.state.bpm).toBe(120);
  });

  it('rejects invalid JSON, wrong app and invalid schema payloads', () => {
    expect(parseImport('not json')).toMatchObject({ ok: false });
    expect(parseImport('[]').ok).toBe(false);
    expect(parseImport(JSON.stringify({ app: 'other', schemaVersion: 1, state: createEmptyState() })).ok).toBe(false);
    expect(parseImport(JSON.stringify({ app: 'tr808-workstation', schemaVersion: 9, state: createEmptyState() })).ok).toBe(false);
    const invalid = { ...createEmptyState(), bpm: 500 };
    expect(parseImport(JSON.stringify({ app: 'tr808-workstation', schemaVersion: 1, state: invalid })).ok).toBe(false);
  });
});

describe('localStorage persistence', () => {
  it('saves and reloads the exact state', () => {
    const storage = memoryStorage();
    const state = createPresetState(3);
    expect(saveToStorage(storage, state)).toBe(true);
    expect(storage.data.has(STORAGE_KEY)).toBe(true);
    expect(loadFromStorage(storage)).toEqual(state);
  });

  it('returns null for corrupt or schema-invalid stored data', () => {
    const storage = memoryStorage();
    storage.data.set(STORAGE_KEY, '{bad json');
    expect(loadFromStorage(storage)).toBeNull();
    storage.data.set(STORAGE_KEY, JSON.stringify({ ...createEmptyState(), bpm: 999 }));
    expect(loadFromStorage(storage)).toBeNull();
    expect(loadFromStorage(memoryStorage())).toBeNull();
  });

  it('survives storage failures without throwing', () => {
    const broken: StorageLike = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(saveToStorage(broken, createEmptyState())).toBe(false);
    expect(loadFromStorage(broken)).toBeNull();
  });
});

describe('Store undo / redo', () => {
  it('undoes and redoes toggles, preserving the current view', () => {
    const store = new Store(createEmptyState());
    store.update((d) => toggleStep(d, 'kick', 4));
    expect(store.getState().banks[0].steps.kick[4]).toBe(true);
    store.update((d) => {
      d.view = 'grid';
    }, { undoable: false });
    expect(store.canUndo()).toBe(true);

    expect(store.undo()).toBe(true);
    expect(store.getState().banks[0].steps.kick[4]).toBe(false);
    expect(store.getState().view).toBe('grid');
    expect(store.canRedo()).toBe(true);

    expect(store.redo()).toBe(true);
    expect(store.getState().banks[0].steps.kick[4]).toBe(true);
    expect(store.getState().view).toBe('grid');
    expect(store.canRedo()).toBe(false);
  });

  it('returns false for a no-op recipe and does not pollute history', () => {
    const store = new Store(createEmptyState());
    const changed = store.update((d) => {
      d.bpm = d.bpm;
    });
    expect(changed).toBe(false);
    expect(store.canUndo()).toBe(false);
    expect(store.undo()).toBe(false);
    expect(store.redo()).toBe(false);
  });

  it('coalesces rapid updates sharing a key into one undo step', () => {
    const store = new Store(createEmptyState());
    store.update((d) => { d.bpm = 121; }, { coalesce: 'bpm' });
    store.update((d) => { d.bpm = 122; }, { coalesce: 'bpm' });
    store.update((d) => { d.bpm = 123; }, { coalesce: 'bpm' });
    expect(store.historyDepth().undo).toBe(1);
    store.undo();
    expect(store.getState().bpm).toBe(120);
    expect(store.canUndo()).toBe(false);
  });

  it('does not coalesce different keys and clears redo on new edits', () => {
    const store = new Store(createEmptyState());
    store.update((d) => { d.bpm = 130; }, { coalesce: 'bpm' });
    store.update((d) => { d.swing = 20; }, { coalesce: 'swing' });
    expect(store.historyDepth().undo).toBe(2);
    store.undo();
    expect(store.getState().swing).toBe(0);
    expect(store.canRedo()).toBe(true);
    store.update((d) => toggleStep(d, 'snare', 0));
    expect(store.canRedo()).toBe(false);
  });

  it('non-undoable updates keep history intact and reset coalescing', () => {
    const store = new Store(createEmptyState());
    store.update((d) => { d.bpm = 130; }, { coalesce: 'bpm' });
    store.update((d) => { d.activeBank = 2; }, { undoable: false });
    store.update((d) => { d.bpm = 131; }, { coalesce: 'bpm' });
    expect(store.historyDepth().undo).toBe(2);
    const seen: number[] = [];
    const off = store.subscribe((s) => seen.push(s.bpm));
    store.update((d) => { d.bpm = 132; });
    off();
    store.update((d) => { d.bpm = 133; });
    expect(seen).toEqual([132]);
  });

  it('replace validates before committing', () => {
    const store = new Store(createEmptyState());
    const next = createPresetState(1);
    expect(store.replace(next)).toBe(true);
    expect(store.getState().bpm).toBe(next.bpm);
    expect(store.canUndo()).toBe(true);
    store.undo();
    expect(store.getState().bpm).toBe(120);
  });
});

describe('pattern helpers', () => {
  it('toggles cells and ignores out-of-range indices', () => {
    const state = createEmptyState();
    toggleStep(state, 'kick', 0);
    toggleStep(state, 'kick', 15);
    toggleStep(state, 'kick', 16);
    toggleStep(state, 'kick', -1);
    expect(state.banks[0].steps.kick[0]).toBe(true);
    expect(state.banks[0].steps.kick[15]).toBe(true);
    expect(state.banks[0].steps.kick).toHaveLength(16);
    expect(state.banks[0].steps.kick[16]).toBeUndefined();
    expect(countBankHits(state.banks[0])).toBe(2);
    toggleStep(state, 'kick', 0);
    expect(state.banks[0].steps.kick[0]).toBe(false);
  });

  it('finds the next populated bank, wrapping around', () => {
    const state = createEmptyState();
    expect(bankIsPopulated(state.banks[0])).toBe(false);
    expect(nextPopulatedBank(state, 0)).toBeNull();
    state.banks[2] = emptyBank('THREE');
    toggleStep({ ...state, activeBank: 2 }, 'kick', 0);
    state.banks[2].steps.kick[0] = true;
    expect(nextPopulatedBank(state, 0)).toBe(2);
    expect(nextPopulatedBank(state, 2)).toBe(2);
    state.banks[1].steps.snare[3] = true;
    expect(nextPopulatedBank(state, 0)).toBe(1);
    expect(nextPopulatedBank(state, 1)).toBe(2);
    expect(nextPopulatedBank(state, 2)).toBe(1);
  });

  it('cloneState deep copies', () => {
    const state = createEmptyState();
    const copy = cloneState(state);
    copy.banks[0].steps.kick[0] = true;
    expect(state.banks[0].steps.kick[0]).toBe(false);
  });
});

describe('mixing + tonal math', () => {
  it('mute silences a voice; solo overrides mute for the soloed voice', () => {
    const state = createEmptyState();
    expect(effectiveVoiceAudible(state, 'kick')).toBe(true);
    state.channels.kick.mute = true;
    expect(effectiveVoiceAudible(state, 'kick')).toBe(false);
    expect(effectiveVoiceAudible(state, 'snare')).toBe(true);

    state.channels.kick.solo = true;
    expect(effectiveVoiceAudible(state, 'kick')).toBe(true);
    expect(effectiveVoiceAudible(state, 'snare')).toBe(false);
    for (const id of VOICE_IDS) {
      expect(effectiveVoiceAudible(state, id)).toBe(id === 'kick');
    }
  });

  it('accent boosts up to 1.9x and stays 1x when not accented', () => {
    expect(accentBoost(0, true)).toBe(1);
    expect(accentBoost(100, true)).toBeCloseTo(1.9);
    expect(accentBoost(50, true)).toBeCloseTo(1.45);
    expect(accentBoost(80, false)).toBe(1);
    expect(accentBoost(500, true)).toBeCloseTo(1.9);
  });

  it('tune maps semitones to playback rate', () => {
    expect(tunePlaybackRate(0)).toBe(1);
    expect(tunePlaybackRate(12)).toBeCloseTo(2);
    expect(tunePlaybackRate(-12)).toBeCloseTo(0.5);
    expect(tunePlaybackRate(7)).toBeCloseTo(2 ** (7 / 12));
    expect(tunePlaybackRate(99)).toBeCloseTo(2);
  });

  it('swing delays off-beat sixteenths while preserving pair duration', () => {
    const base = 0.125;
    const [a, b] = swungPairOffsets(base, 0);
    expect(a).toBe(0);
    expect(b).toBeCloseTo(base);
    const [a2, b2] = swungPairOffsets(base, 50);
    expect(a2).toBe(0);
    expect(b2).toBeCloseTo(base * 1.5);

    // Pair 2 starts exactly at 2 * base.
    expect(stepOffsetTime(2, base, 50)).toBeCloseTo(2 * base);
    expect(stepOffsetTime(1, base, 50)).toBeCloseTo(1.5 * base);
    expect(stepOffsetTime(3, base, 50) - stepOffsetTime(2, base, 50)).toBeCloseTo(1.5 * base);
    expect(stepOffsetTime(4, base, 50) - stepOffsetTime(2, base, 50)).toBeCloseTo(2 * base);
    // Clamped extremes.
    expect(stepOffsetTime(1, base, 200)).toBeCloseTo(1.75 * base);
    expect(stepOffsetTime(1, base, -20)).toBeCloseTo(base);
  });
});
