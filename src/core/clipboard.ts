import type { TrackId } from './model';
import type { AppState } from './state';

export interface CellClipboard {
  type: 'cell';
  track: TrackId;
  step: number;
  value: boolean;
}

export interface BankClipboard {
  type: 'bank';
  name: string;
  steps: Record<TrackId, boolean[]>;
}

export type ClipboardData = CellClipboard | BankClipboard;

export function copyCellClipboard(state: AppState, track: TrackId, step: number): CellClipboard {
  const value = state.banks[state.activeBank]?.steps[track]?.[step] ?? false;
  return { type: 'cell', track, step, value };
}

export function copyBankClipboard(state: AppState, bankIndex = state.activeBank): BankClipboard {
  const bank = state.banks[bankIndex];
  if (!bank) throw new Error(`Bank ${bankIndex} does not exist`);
  return { type: 'bank', name: bank.name, steps: structuredClone(bank.steps) };
}

/** Mutates a draft state, copying a cell's on/off state to the target cell. */
export function pasteCellClipboard(
  draft: AppState,
  clip: ClipboardData,
  track: TrackId,
  step: number,
): boolean {
  if (clip.type !== 'cell') return false;
  const row = draft.banks[draft.activeBank]?.steps[track];
  if (!row || step < 0 || step >= row.length) return false;
  row[step] = clip.value;
  return true;
}

/** Mutates a draft state, replacing the target bank's step rows with the clip. */
export function pasteBankClipboard(
  draft: AppState,
  clip: ClipboardData,
  bankIndex = draft.activeBank,
): boolean {
  if (clip.type !== 'bank') return false;
  const bank = draft.banks[bankIndex];
  if (!bank) return false;
  bank.steps = structuredClone(clip.steps);
  return true;
}
