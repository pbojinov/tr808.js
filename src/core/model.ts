export const VOICE_IDS = [
  'kick',
  'snare',
  'clap',
  'closedHat',
  'openHat',
  'lowTom',
  'midTom',
  'highTom',
  'lowConga',
  'midConga',
  'highConga',
  'rim',
  'clave',
  'maraca',
  'cowbell',
  'cymbal',
] as const;

export type VoiceId = (typeof VOICE_IDS)[number];

export const TRACK_IDS = [...VOICE_IDS, 'accent'] as const;
export type TrackId = (typeof TRACK_IDS)[number];

export const STEP_COUNT = 16;
export const BANK_COUNT = 4;
export const STEP_LENGTHS = [4, 8, 12, 16] as const;
export type StepLength = (typeof STEP_LENGTHS)[number];

export interface VoiceMeta {
  id: VoiceId;
  label: string;
  short: string;
  sample: string;
  /** Spatial hotkey printed on the console tile (mirrors the 6-column tile grid). */
  key: string;
  /** CSS color family for the related pads. */
  color: string;
}

export const VOICES: readonly VoiceMeta[] = [
  { id: 'kick', label: 'Bass Drum', short: 'BD', sample: 'kick.wav', key: 'Q', color: '#ff5a2a' },
  { id: 'snare', label: 'Snare Drum', short: 'SD', sample: 'snare.wav', key: 'W', color: '#ff7433' },
  { id: 'clap', label: 'Hand Clap', short: 'CP', sample: 'clap.wav', key: 'E', color: '#ff9a30' },
  { id: 'closedHat', label: 'Closed Hat', short: 'CH', sample: 'closed-hat.wav', key: 'R', color: '#ffc24a' },
  { id: 'openHat', label: 'Open Hat', short: 'OH', sample: 'open-hat.wav', key: 'T', color: '#f5d36b' },
  { id: 'cymbal', label: 'Cymbal', short: 'CY', sample: 'cymbal.wav', key: 'Y', color: '#f6e6ba' },
  { id: 'lowTom', label: 'Low Tom', short: 'LT', sample: 'low-tom.wav', key: 'A', color: '#ff5a2a' },
  { id: 'midTom', label: 'Mid Tom', short: 'MT', sample: 'mid-tom.wav', key: 'S', color: '#ff7433' },
  { id: 'highTom', label: 'High Tom', short: 'HT', sample: 'high-tom.wav', key: 'D', color: '#ff9a30' },
  { id: 'lowConga', label: 'Low Conga', short: 'LC', sample: 'low-conga.wav', key: 'F', color: '#ffc24a' },
  { id: 'midConga', label: 'Mid Conga', short: 'MC', sample: 'mid-conga.wav', key: 'G', color: '#f5d36b' },
  { id: 'highConga', label: 'High Conga', short: 'HC', sample: 'high-conga.wav', key: 'H', color: '#f6e6ba' },
  { id: 'rim', label: 'Rim Shot', short: 'RS', sample: 'rim.wav', key: 'Z', color: '#ff5a2a' },
  { id: 'clave', label: 'Claves', short: 'CL', sample: 'clave.wav', key: 'X', color: '#ff7433' },
  { id: 'maraca', label: 'Maracas', short: 'MA', sample: 'maraca.wav', key: 'C', color: '#ff9a30' },
  { id: 'cowbell', label: 'Cowbell', short: 'CB', sample: 'cowbell.wav', key: 'V', color: '#ffc24a' },
];

export const ACCENT_META = {
  id: 'accent' as const,
  label: 'Accent',
  short: 'AC',
  key: 'B',
  color: '#ff5a2a',
};

export function getTrackLabel(track: TrackId): string {
  if (track === 'accent') return ACCENT_META.label;
  return VOICES.find((v) => v.id === track)?.label ?? track;
}

export function getTrackShort(track: TrackId): string {
  if (track === 'accent') return ACCENT_META.short;
  return VOICES.find((v) => v.id === track)?.short ?? track;
}

export function getTrackKey(track: TrackId): string {
  if (track === 'accent') return ACCENT_META.key;
  return VOICES.find((v) => v.id === track)?.key ?? '';
}

export function isVoice(track: TrackId): track is VoiceId {
  return track !== 'accent';
}
