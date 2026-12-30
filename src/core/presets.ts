import {
  BANK_COUNT,
  STEP_COUNT,
  TRACK_IDS,
  type TrackId,
} from './model';

export type PatternRows = Record<TrackId, boolean[]>;
export type PatternSource = Partial<Record<TrackId, string>>;

export interface PresetBank {
  name: string;
  rows: PatternSource;
}

export interface PresetDef {
  id: string;
  name: string;
  subtitle: string;
  bpm: number;
  swing: number;
  masterLevel: number;
  accentLevel: number;
  stepLength: 4 | 8 | 12 | 16;
  banks: [PresetBank, PresetBank, PresetBank, PresetBank];
}

/**
 * Expand a compact notation string into a 16-cell boolean row.
 * 'x' / 'X' = hit, 'a' / 'A' = accented hit (same cell, still a hit), '.' = rest.
 */
export function rowFromString(input: string): boolean[] {
  const clean = input.replace(/[\s|]/g, '');
  const out: boolean[] = [];
  for (let i = 0; i < STEP_COUNT; i++) {
    const ch = clean[i] ?? '.';
    out.push(ch === 'x' || ch === 'X' || ch === 'a' || ch === 'A');
  }
  return out;
}

export function fullRows(rows: PatternSource): PatternRows {
  const out = {} as PatternRows;
  for (const track of TRACK_IDS) {
    out[track] = rowFromString(rows[track] ?? '');
  }
  return out;
}

const PRESET_DEFS: PresetDef[] = [
  {
    id: 'electro-break',
    name: 'ELECTRO BREAK',
    subtitle: '128 BPM · straight sixteenths',
    bpm: 128,
    swing: 0,
    masterLevel: 82,
    accentLevel: 64,
    stepLength: 16,
    banks: [
      {
        name: 'MAIN',
        rows: {
          kick: 'x...x...x...x...',
          snare: '....x.......x...',
          clap: '....x.......x...',
          closedHat: 'x.x.x.x.x.x.x.x.',
          openHat: '..x...x...x...x.',
          rim: '..x...x...x...x.',
          cowbell: 'x..x..x...x..x..',
          maraca: 'x.x.x.x.x.x.x.x.',
          accent: 'x.......x.......',
        },
      },
      {
        name: 'OPEN HATS',
        rows: {
          kick: 'x...x...x...x...',
          snare: '....x.......x...',
          clap: '....x.......x...',
          closedHat: 'x.x.x.x.x.x.x.x.',
          openHat: '..x...x...x...x.',
          lowTom: '..............x.',
          highTom: '...............x',
          cowbell: '...x..x....x..x.',
          accent: 'x.......x.......',
        },
      },
      {
        name: 'TOM FILL',
        rows: {
          kick: 'x...x.......x...',
          snare: '....x.......x...',
          closedHat: 'x.x.x.x.x.x.....',
          lowTom: '...........x....',
          midTom: '............x...',
          highTom: '.............x.x',
          cymbal: 'x...............',
          accent: 'x.......x.......',
        },
      },
      {
        name: 'BREAK',
        rows: {
          kick: 'x.......x.......',
          snare: '....x.......x...',
          clap: '....x.......x...',
          closedHat: 'x.x.x.x.x.x.x.x.',
          clave: '..x...x...x...x.',
          accent: 'x...............',
        },
      },
    ],
  },
  {
    id: 'boom-bap',
    name: 'BOOM BAP 808',
    subtitle: '92 BPM · 55% swung',
    bpm: 92,
    swing: 55,
    masterLevel: 84,
    accentLevel: 58,
    stepLength: 16,
    banks: [
      {
        name: 'MAIN',
        rows: {
          kick: 'x.x.......x.x...',
          snare: '....x.......x...',
          clap: '....x.......x...',
          closedHat: 'x.x.x.x.x.x.x.x.',
          openHat: '......x.......x.',
          rim: '..x.......x.....',
          accent: 'x.......x.......',
        },
      },
      {
        name: 'GHOST',
        rows: {
          kick: 'x.x.......x.....',
          snare: '....x..x....x...',
          clap: '....x.......x...',
          closedHat: 'x.x.x.x.x.x.x...',
          maraca: 'x.x.x.x.x.x.x.x.',
          cowbell: '..x...x...x...x.',
          accent: 'x.......x.......',
        },
      },
      {
        name: 'FILL',
        rows: {
          kick: 'x.x.......x.....',
          snare: '....x.......x...',
          closedHat: 'x.x.x.x.x.x.....',
          lowTom: '...........x....',
          midTom: '............x...',
          highTom: '.............x..',
          cymbal: '...............x',
          accent: 'x.......x.......',
        },
      },
      {
        name: 'DUST',
        rows: {
          kick: 'x.........x.....',
          snare: '....x.......x...',
          clap: '....x.......x...',
          closedHat: 'x.x.x.x.x.x.x.x.',
          rim: '..x...x...x...x.',
          maraca: 'x.x.x.x.x.x.x.x.',
          accent: 'x...............',
        },
      },
    ],
  },
  {
    id: 'trap-night',
    name: 'TRAP NIGHT',
    subtitle: '142 BPM · half-time grid',
    bpm: 142,
    swing: 0,
    masterLevel: 80,
    accentLevel: 70,
    stepLength: 16,
    banks: [
      {
        name: 'MAIN',
        rows: {
          kick: 'x.........x.....',
          snare: '........x.......',
          clap: '........x.......',
          closedHat: 'x.x.x.xxx.x.x.x.',
          openHat: '......x.......x.',
          lowConga: '...........x....',
          cowbell: '...x.......x....',
          accent: 'x.......x.......',
        },
      },
      {
        name: 'ROLL',
        rows: {
          kick: 'x.....x...x.....',
          snare: '........x.......',
          clap: '........x.......',
          closedHat: 'x.xxx.x.x.xxx.x.',
          openHat: '......x.......x.',
          rim: '..x.......x.....',
          accent: 'x...x...x...x...',
        },
      },
      {
        name: 'FILL',
        rows: {
          kick: 'x.........x.....',
          snare: '........x.......',
          closedHat: 'x.x.x.x.x.x.....',
          lowTom: '...........x....',
          midTom: '............x...',
          highTom: '.............x..',
          cymbal: '...............x',
          accent: 'x.......x.......',
        },
      },
      {
        name: 'SPARSE',
        rows: {
          kick: 'x.........x.....',
          snare: '........x.......',
          closedHat: 'x...x...x...x...',
          openHat: '......x.......x.',
          clave: '...x.......x....',
          accent: 'x...............',
        },
      },
    ],
  },
  {
    id: 'house-808',
    name: 'HOUSE 808',
    subtitle: '124 BPM · 12% swing',
    bpm: 124,
    swing: 12,
    masterLevel: 86,
    accentLevel: 52,
    stepLength: 16,
    banks: [
      {
        name: 'MAIN',
        rows: {
          kick: 'x...x...x...x...',
          clap: '....x.......x...',
          closedHat: 'x.x.x.x.x.x.x.x.',
          openHat: '..x...x...x...x.',
          cowbell: 'x..x..x...x..x..',
          maraca: 'x.x.x.x.x.x.x.x.',
          accent: 'x...x...x...x...',
        },
      },
      {
        name: 'SHAKER',
        rows: {
          kick: 'x...x...x...x...',
          snare: '....x.......x...',
          clap: '....x.......x...',
          closedHat: '.x.x.x.x.x.x.x.x',
          openHat: '..x...x...x...x.',
          highConga: '..x...x...x...x.',
          accent: 'x...x...x...x...',
        },
      },
      {
        name: 'BREAKDOWN',
        rows: {
          kick: 'x.......x.......',
          clap: '....x.......x...',
          closedHat: 'x.x.x.x.x.x.x.x.',
          openHat: '......x.......x.',
          clave: '..x...x...x...x.',
          accent: 'x.......x.......',
        },
      },
      {
        name: 'FILL',
        rows: {
          kick: 'x...x...x.......',
          clap: '....x.......x...',
          closedHat: 'x.x.x.x.x.x.....',
          lowTom: '...........x....',
          midTom: '............x...',
          highTom: '.............x..',
          cymbal: '...............x',
          accent: 'x...x...x.......',
        },
      },
    ],
  },
];

export const PRESETS: readonly PresetDef[] = PRESET_DEFS;

export function presetCount(): number {
  return PRESETS.length;
}

export function getPreset(index: number): PresetDef {
  const n = PRESETS.length;
  return PRESETS[((index % n) + n) % n]!;
}

/** Four banks are required for the state. This helper keeps TypeScript honest. */
export function makeBankRows(banks: readonly PresetBank[]): PatternRows[] {
  if (banks.length !== BANK_COUNT) {
    throw new Error(`Expected ${BANK_COUNT} banks`);
  }
  return banks.map((bank) => fullRows(bank.rows));
}
