import {
  BANK_COUNT,
  STEP_COUNT,
  STEP_LENGTHS,
  TRACK_IDS,
  VOICE_IDS,
  type StepLength,
  type TrackId,
  type VoiceId,
} from './model';
import { PRESETS, getPreset } from './presets';

export const STATE_VERSION = 1 as const;
export const EXPORT_FORMAT = 'tr808-workstation' as const;

export interface ChannelState {
  level: number;
  tune: number;
  mute: boolean;
  solo: boolean;
}

export interface PatternBank {
  name: string;
  steps: Record<TrackId, boolean[]>;
}

export type ViewMode = 'console' | 'grid';

export interface AppState {
  version: typeof STATE_VERSION;
  view: ViewMode;
  bpm: number;
  swing: number;
  masterLevel: number;
  accentLevel: number;
  stepLength: StepLength;
  activeBank: number;
  chain: boolean;
  banks: [PatternBank, PatternBank, PatternBank, PatternBank];
  channels: Record<VoiceId, ChannelState>;
  selectedTrack: TrackId;
  selectedStep: number;
}

export interface ExportDocument {
  app: typeof EXPORT_FORMAT;
  schemaVersion: typeof STATE_VERSION;
  exportedAt: string;
  state: AppState;
}

export type ValidationResult =
  | { ok: true; state: AppState }
  | { ok: false; error: string };

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function roundTo(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function defaultChannel(): ChannelState {
  return { level: 82, tune: 0, mute: false, solo: false };
}

export function emptySteps(): Record<TrackId, boolean[]> {
  const steps = {} as Record<TrackId, boolean[]>;
  for (const track of TRACK_IDS) steps[track] = Array.from({ length: STEP_COUNT }, () => false);
  return steps;
}

export function emptyBank(name = 'EMPTY'): PatternBank {
  return { name, steps: emptySteps() };
}

export function cloneState(state: AppState): AppState {
  return structuredClone(state);
}

export function createEmptyState(): AppState {
  return {
    version: STATE_VERSION,
    view: 'console',
    bpm: 120,
    swing: 0,
    masterLevel: 82,
    accentLevel: 60,
    stepLength: 16,
    activeBank: 0,
    chain: false,
    banks: [
      emptyBank('BANK 1'),
      emptyBank('BANK 2'),
      emptyBank('BANK 3'),
      emptyBank('BANK 4'),
    ],
    channels: Object.fromEntries(VOICE_IDS.map((id) => [id, defaultChannel()])) as Record<
      VoiceId,
      ChannelState
    >,
    selectedTrack: 'kick',
    selectedStep: 0,
  };
}

export function createPresetState(index: number): AppState {
  const preset = getPreset(index);
  const state = createEmptyState();
  state.bpm = preset.bpm;
  state.swing = preset.swing;
  state.masterLevel = preset.masterLevel;
  state.accentLevel = preset.accentLevel;
  state.stepLength = preset.stepLength;
  preset.banks.forEach((bank, bankIndex) => {
    const target = state.banks[bankIndex]!;
    target.name = bank.name;
    for (const track of TRACK_IDS) {
      const row = bank.rows[track] ?? '';
      const clean = row.replace(/[\s|]/g, '');
      target.steps[track] = Array.from({ length: STEP_COUNT }, (_, i) => {
        const ch = clean[i] ?? '.';
        return ch === 'x' || ch === 'X' || ch === 'a' || ch === 'A';
      });
    }
  });
  return state;
}

export function createInitialState(): AppState {
  return createPresetState(0);
}

export function presetName(index: number): string {
  return getPreset(index).name;
}

export function presetLength(): number {
  return PRESETS.length;
}

/* -------------------------------------------------------------------------- */
/*                              Schema validation                             */
/* -------------------------------------------------------------------------- */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function inRange(value: unknown, min: number, max: number): value is number {
  return isFiniteNumber(value) && value >= min && value <= max;
}

function isIntegerInRange(value: unknown, min: number, max: number): value is number {
  return inRange(value, min, max) && Number.isInteger(value);
}

function fail(error: string): ValidationResult {
  return { ok: false, error };
}

/**
 * Strictly validate an untrusted value as a complete application state.
 * Unknown extra properties are rejected so typos in hand-edited presets fail loudly.
 */
export function validateState(input: unknown): ValidationResult {
  if (!isRecord(input)) return fail('State must be a JSON object.');

  if (input.version !== STATE_VERSION) {
    return fail(`Unsupported state version (expected ${STATE_VERSION}).`);
  }
  if (input.view !== 'console' && input.view !== 'grid') {
    return fail('Field "view" must be "console" or "grid".');
  }
  if (!inRange(input.bpm, 40, 240)) return fail('Tempo must be between 40 and 240 BPM.');
  if (!inRange(input.swing, 0, 75)) return fail('Swing must be between 0 and 75%.');
  if (!inRange(input.masterLevel, 0, 100)) return fail('Master level must be between 0 and 100.');
  if (!inRange(input.accentLevel, 0, 100)) return fail('Accent level must be between 0 and 100.');
  if (!STEP_LENGTHS.includes(input.stepLength as StepLength)) {
    return fail('Step length must be 4, 8, 12, or 16.');
  }
  if (!isIntegerInRange(input.activeBank, 0, BANK_COUNT - 1)) {
    return fail('Active bank must be 0–3.');
  }
  if (typeof input.chain !== 'boolean') return fail('Field "chain" must be a boolean.');
  if (!TRACK_IDS.includes(input.selectedTrack as TrackId)) {
    return fail('Selected track is invalid.');
  }
  if (!isIntegerInRange(input.selectedStep, 0, STEP_COUNT - 1)) {
    return fail('Selected step must be 0–15.');
  }

  if (!Array.isArray(input.banks) || input.banks.length !== BANK_COUNT) {
    return fail(`Exactly ${BANK_COUNT} pattern banks are required.`);
  }
  const banks: PatternBank[] = [];
  for (let b = 0; b < BANK_COUNT; b++) {
    const bank = input.banks[b];
    if (!isRecord(bank)) return fail(`Bank ${b + 1} must be an object.`);
    if (typeof bank.name !== 'string' || bank.name.trim().length === 0 || bank.name.length > 24) {
      return fail(`Bank ${b + 1} needs a name of 1–24 characters.`);
    }
    if (!isRecord(bank.steps)) return fail(`Bank ${b + 1} is missing step rows.`);
    const steps = {} as Record<TrackId, boolean[]>;
    for (const track of TRACK_IDS) {
      const row = bank.steps[track];
      if (!Array.isArray(row) || row.length !== STEP_COUNT) {
        return fail(`Bank ${b + 1} track "${track}" must contain ${STEP_COUNT} steps.`);
      }
      if (!row.every((cell) => typeof cell === 'boolean')) {
        return fail(`Bank ${b + 1} track "${track}" contains a non-boolean step.`);
      }
      steps[track] = [...row] as boolean[];
    }
    banks.push({ name: bank.name.trim(), steps });
  }

  if (!isRecord(input.channels)) return fail('Field "channels" is missing.');
  const channels = {} as Record<VoiceId, ChannelState>;
  for (const voice of VOICE_IDS) {
    const channel = input.channels[voice];
    if (!isRecord(channel)) return fail(`Missing channel settings for "${voice}".`);
    if (!inRange(channel.level, 0, 100)) {
      return fail(`Channel "${voice}" level must be 0–100.`);
    }
    if (!inRange(channel.tune, -12, 12)) {
      return fail(`Channel "${voice}" tune must be -12 to +12 semitones.`);
    }
    if (typeof channel.mute !== 'boolean' || typeof channel.solo !== 'boolean') {
      return fail(`Channel "${voice}" mute/solo must be booleans.`);
    }
    channels[voice] = {
      level: channel.level,
      tune: channel.tune,
      mute: channel.mute,
      solo: channel.solo,
    };
  }

  return {
    ok: true,
    state: {
      version: STATE_VERSION,
      view: input.view,
      bpm: input.bpm,
      swing: input.swing,
      masterLevel: input.masterLevel,
      accentLevel: input.accentLevel,
      stepLength: input.stepLength as StepLength,
      activeBank: input.activeBank,
      chain: input.chain,
      banks: banks as [PatternBank, PatternBank, PatternBank, PatternBank],
      channels,
      selectedTrack: input.selectedTrack as TrackId,
      selectedStep: input.selectedStep,
    },
  };
}

export function createExportDocument(state: AppState, now = new Date()): ExportDocument {
  return {
    app: EXPORT_FORMAT,
    schemaVersion: STATE_VERSION,
    exportedAt: now.toISOString(),
    state: cloneState(state),
  };
}

export function serializeExport(state: AppState): string {
  return JSON.stringify(createExportDocument(state), null, 2);
}

export function parseImport(text: string): ValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return fail('File is not valid JSON.');
  }
  if (!isRecord(parsed)) return fail('Import file must contain a JSON object.');
  if (parsed.app !== EXPORT_FORMAT) {
    return fail('Not a TR-808 Workstation export file.');
  }
  if (parsed.schemaVersion !== STATE_VERSION) {
    return fail(`Unsupported export schema version (expected ${STATE_VERSION}).`);
  }
  return validateState(parsed.state);
}

/* -------------------------------------------------------------------------- */
/*                             Persistence helpers                            */
/* -------------------------------------------------------------------------- */

export const STORAGE_KEY = 'tr808-workstation:v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function loadFromStorage(storage: StorageLike): AppState | null {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const result = validateState(JSON.parse(raw) as unknown);
    return result.ok ? result.state : null;
  } catch {
    return null;
  }
}

export function saveToStorage(storage: StorageLike, state: AppState): boolean {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function exportFilename(now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  return `tr808-pattern-${stamp}.json`;
}

/* -------------------------------------------------------------------------- */
/*                              Reactive store                                */
/* -------------------------------------------------------------------------- */

export interface UpdateOptions {
  /** Push an undo snapshot before the mutation (default true). */
  undoable?: boolean;
  /** Coalesce consecutive updates sharing a key into one undo step. */
  coalesce?: string;
}

export type StoreListener = (state: AppState, previous: AppState) => void;

interface HistoryEntry {
  state: AppState;
}

const MAX_HISTORY = 120;
const COALESCE_WINDOW_MS = 700;

export class Store {
  private state: AppState;
  private past: HistoryEntry[] = [];
  private future: HistoryEntry[] = [];
  private listeners = new Set<StoreListener>();
  private lastCoalesce: { key: string; time: number } | null = null;

  constructor(initial: AppState) {
    this.state = cloneState(initial);
  }

  getState(): Readonly<AppState> {
    return this.state;
  }

  subscribe(listener: StoreListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(previous: AppState): void {
    for (const listener of [...this.listeners]) listener(this.state, previous);
  }

  /**
   * Apply a mutation to a cloned draft, then commit. Returns false if the
   * recipe was a no-op.
   */
  update(recipe: (draft: AppState) => void, options: UpdateOptions = {}): boolean {
    const undoable = options.undoable ?? true;
    const previous = this.state;
    const draft = cloneState(this.state);
    recipe(draft);
    if (JSON.stringify(draft) === JSON.stringify(previous)) return false;

    const now = Date.now();
    if (undoable) {
      const coalesced =
        options.coalesce !== undefined &&
        this.lastCoalesce !== null &&
        this.lastCoalesce.key === options.coalesce &&
        now - this.lastCoalesce.time < COALESCE_WINDOW_MS &&
        this.past.length > 0;
      if (!coalesced) {
        this.past.push({ state: cloneState(previous) });
        if (this.past.length > MAX_HISTORY) this.past.shift();
      }
      this.future = [];
      this.lastCoalesce =
        options.coalesce !== undefined ? { key: options.coalesce, time: now } : null;
    } else {
      this.lastCoalesce = null;
    }

    this.state = draft;
    this.notify(previous);
    return true;
  }

  /** Replace the entire state (used by presets/import). Undoable by default. */
  replace(next: AppState, options: UpdateOptions = {}): boolean {
    const validated = validateState(next);
    if (!validated.ok) return false;
    return this.update(
      (draft) => {
        Object.assign(draft, validated.state);
      },
      options,
    );
  }

  canUndo(): boolean {
    return this.past.length > 0;
  }

  canRedo(): boolean {
    return this.future.length > 0;
  }

  undo(): boolean {
    const entry = this.past.pop();
    if (!entry) return false;
    this.future.push({ state: cloneState(this.state) });
    const view = this.state.view;
    const previous = this.state;
    this.state = cloneState(entry.state);
    this.state.view = view;
    this.lastCoalesce = null;
    this.notify(previous);
    return true;
  }

  redo(): boolean {
    const entry = this.future.pop();
    if (!entry) return false;
    this.past.push({ state: cloneState(this.state) });
    const view = this.state.view;
    const previous = this.state;
    this.state = cloneState(entry.state);
    this.state.view = view;
    this.lastCoalesce = null;
    this.notify(previous);
    return true;
  }

  historyDepth(): { undo: number; redo: number } {
    return { undo: this.past.length, redo: this.future.length };
  }
}

/* -------------------------------------------------------------------------- */
/*                               Pure pattern ops                             */
/* -------------------------------------------------------------------------- */

export function toggleStep(state: AppState, track: TrackId, step: number): void {
  const bank = state.banks[state.activeBank];
  if (!bank) return;
  const row = bank.steps[track];
  if (!row || step < 0 || step >= STEP_COUNT) return;
  row[step] = !row[step];
}

export type CellRef = { track: TrackId; step: number };

export function rowHasHits(bank: PatternBank, track: TrackId): boolean {
  return bank.steps[track]?.some(Boolean) ?? false;
}

export function countBankHits(bank: PatternBank): number {
  let count = 0;
  for (const track of TRACK_IDS) {
    for (const on of bank.steps[track] ?? []) if (on) count++;
  }
  return count;
}

export function bankIsPopulated(bank: PatternBank): boolean {
  return countBankHits(bank) > 0;
}

/** Next populated bank after `from`, or null if none. */
export function nextPopulatedBank(state: AppState, from: number): number | null {
  for (let offset = 1; offset <= BANK_COUNT; offset++) {
    const idx = (from + offset) % BANK_COUNT;
    if (bankIsPopulated(state.banks[idx]!)) return idx;
  }
  return null;
}

/**
 * Effective gain factor for a voice, accounting for mute and solo logic.
 * Solo overrides mute for soloed tracks; when any solo is active, non-soloed
 * tracks are silenced.
 */
export function effectiveVoiceAudible(state: AppState, voice: VoiceId): boolean {
  const anySolo = VOICE_IDS.some((id) => state.channels[id].solo);
  const channel = state.channels[voice];
  if (anySolo) return channel.solo;
  return !channel.mute;
}

/** Accent boost multiplier applied to a hit when the accent row is active. */
export function accentBoost(accentLevel: number, accented: boolean): number {
  if (!accented) return 1;
  return 1 + (clamp(accentLevel, 0, 100) / 100) * 0.9;
}

/** Playback rate for a tune value in semitones. */
export function tunePlaybackRate(semitones: number): number {
  return 2 ** (clamp(semitones, -12, 12) / 12);
}

/**
 * Sixteenth-note time offset within a pair for the given swing percentage.
 * Swing delays the off-beat sixteenth while the pair keeps its full duration.
 */
export function swungPairOffsets(baseStepDuration: number, swingPercent: number): [number, number] {
  const amount = (clamp(swingPercent, 0, 75) / 100) * baseStepDuration;
  return [0, baseStepDuration + amount];
}

/**
 * Time of a step relative to the start of a pattern anchored at step 0.
 * Odd sixteenths are delayed by swing; even steps remain at the pair grid,
 * so the two-step pair always spans exactly `2 * baseStepDuration`.
 */
export function stepOffsetTime(
  step: number,
  baseStepDuration: number,
  swingPercent: number,
): number {
  const pair = Math.floor(step / 2);
  if (step % 2 === 0) return pair * 2 * baseStepDuration;
  return pair * 2 * baseStepDuration + swungPairOffsets(baseStepDuration, swingPercent)[1];
}
