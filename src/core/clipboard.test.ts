import { describe, expect, it } from 'vitest';
import {
  copyBankClipboard,
  copyCellClipboard,
  pasteBankClipboard,
  pasteCellClipboard,
  type BankClipboard,
} from './clipboard';
import { Store, createEmptyState, createPresetState, countBankHits, toggleStep } from './state';
import { TRACK_IDS } from './model';

describe('cell clipboard', () => {
  it('copies a cell value and pastes it into another track/step', () => {
    const state = createEmptyState();
    state.banks[0].steps.kick[2] = true;
    const clip = copyCellClipboard(state, 'kick', 2);
    expect(clip).toEqual({ type: 'cell', track: 'kick', step: 2, value: true });

    const draft = createEmptyState();
    expect(pasteCellClipboard(draft, clip, 'snare', 7)).toBe(true);
    expect(draft.banks[0].steps.snare[7]).toBe(true);
    expect(draft.banks[0].steps.snare[2]).toBe(false);
  });

  it('pastes an off cell over an on cell', () => {
    const state = createEmptyState();
    const clip = copyCellClipboard(state, 'kick', 0);
    expect(clip.value).toBe(false);
    const draft = createEmptyState();
    draft.banks[0].steps.clap[0] = true;
    pasteCellClipboard(draft, clip, 'clap', 0);
    expect(draft.banks[0].steps.clap[0]).toBe(false);
  });

  it('rejects bank clips and out-of-range steps', () => {
    const state = createEmptyState();
    const bankClip = copyBankClipboard(state);
    const draft = createEmptyState();
    expect(pasteCellClipboard(draft, bankClip, 'kick', 0)).toBe(false);
    expect(pasteCellClipboard(draft, { type: 'cell', track: 'kick', step: 0, value: true }, 'kick', 99)).toBe(false);
    expect(pasteCellClipboard(draft, { type: 'cell', track: 'kick', step: 0, value: true }, 'kick', -1)).toBe(false);
  });
});

describe('bank clipboard', () => {
  it('copies all tracks and deep-clones the rows', () => {
    const state = createPresetState(0);
    const clip = copyBankClipboard(state);
    expect(clip.type).toBe('bank');
    expect(clip.name).toBe(state.banks[0].name);
    expect(Object.keys(clip.steps).sort()).toEqual([...TRACK_IDS].sort());
    expect(clip.steps).toEqual(state.banks[0].steps);
    state.banks[0].steps.kick[0] = !state.banks[0].steps.kick[0];
    expect(clip.steps.kick[0]).not.toBe(state.banks[0].steps.kick[0]);
  });

  it('pastes a bank into another bank slot without aliasing', () => {
    const source = createPresetState(0);
    const clip = copyBankClipboard(source, 0);
    const draft = createEmptyState();
    expect(pasteBankClipboard(draft, clip, 2)).toBe(true);
    expect(draft.banks[2].steps).toEqual(source.banks[0].steps);
    expect(countBankHits(draft.banks[2])).toBe(countBankHits(source.banks[0]));
    // Original destination name is preserved.
    expect(draft.banks[2].name).toBe('BANK 3');
    draft.banks[2].steps.kick[0] = !draft.banks[2].steps.kick[0];
    expect(clip.steps.kick[0]).not.toBe(draft.banks[2].steps.kick[0]);
  });

  it('paste is a no-op when draft already matches and still returns true', () => {
    const source = createEmptyState();
    source.banks[0].steps.kick[1] = true;
    const clip = copyBankClipboard(source);
    const draft = createEmptyState();
    draft.banks[0].steps.kick[1] = true;
    expect(pasteBankClipboard(draft, clip)).toBe(true);
    expect(pasteCellClipboard(draft, clip, 'kick', 0)).toBe(false);
  });

  it('rejects cell clips and invalid bank indices', () => {
    const draft = createEmptyState();
    const cell = copyCellClipboard(draft, 'kick', 0);
    expect(pasteBankClipboard(draft, cell)).toBe(false);
    const bank = copyBankClipboard(draft) as BankClipboard;
    expect(pasteBankClipboard(draft, bank, 9)).toBe(false);
  });

  it('works through the Store with undo/redo', () => {
    const initial = createPresetState(0);
    const originalBank3 = structuredClone(initial.banks[3]);
    const store = new Store(initial);
    const clip = copyBankClipboard(store.getState(), 0);
    store.update((d) => {
      d.activeBank = 3;
    }, { undoable: false });
    store.update((d) => {
      pasteBankClipboard(d, clip);
    });
    expect(store.getState().banks[3].steps).toEqual(clip.steps);
    expect(countBankHits(store.getState().banks[3])).not.toBe(countBankHits(originalBank3));
    store.undo();
    expect(store.getState().banks[3].steps).toEqual(originalBank3.steps);
    expect(countBankHits(store.getState().banks[3])).toBe(countBankHits(originalBank3));
    store.redo();
    expect(countBankHits(store.getState().banks[3])).toBeGreaterThan(0);

    store.update((d) => toggleStep(d, 'snare', 5));
    const before = store.getState().banks[3].steps;
    const on = before.cowbell[5];
    const cellClip = copyCellClipboard(store.getState(), 'cowbell', 5);
    store.update((d) => {
      pasteCellClipboard(d, cellClip, 'clap', 9);
    });
    expect(store.getState().banks[3].steps.clap[9]).toBe(on);
    store.undo();
    expect(store.getState().banks[3].steps.clap[9]).toBe(false);
  });
});
