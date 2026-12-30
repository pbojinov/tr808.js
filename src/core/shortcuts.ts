import { ACCENT_META, VOICES, type TrackId } from './model';

export type ShortcutAction =
  | { type: 'play-pause' }
  | { type: 'stop' }
  | { type: 'toggle-view' }
  | { type: 'bank'; index: number }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'copy' }
  | { type: 'paste' }
  | { type: 'clear-item' }
  | { type: 'clear-all' }
  | { type: 'export' }
  | { type: 'import' }
  | { type: 'select-track'; track: TrackId };

export interface KeyEventLike {
  key: string;
  code?: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  target?: unknown;
}

const TRACK_BY_KEY = new Map<string, TrackId>();
for (const voice of VOICES) TRACK_BY_KEY.set(voice.key.toUpperCase(), voice.id);
TRACK_BY_KEY.set(ACCENT_META.key.toUpperCase(), 'accent');

function isEditableTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as {
    tagName?: unknown;
    isContentEditable?: unknown;
    getAttribute?: (name: string) => string | null;
    closest?: (selector: string) => unknown;
  };
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable === true) return true;
  if (typeof el.getAttribute === 'function') {
    const editable = el.getAttribute('contenteditable');
    if (editable === '' || editable === 'true') return true;
  }
  if (typeof el.closest === 'function' && el.closest('input, textarea, select, [contenteditable="true"]')) {
    return true;
  }
  return false;
}

/**
 * Translate a keyboard event into a workstation action.
 * Returns null when the event should be left to the browser.
 * Ignored completely while typing in an input, textarea, select or contenteditable.
 */
export function resolveShortcut(event: KeyEventLike): ShortcutAction | null {
  if (isEditableTarget(event.target)) return null;
  if (event.altKey) return null;

  const mod = event.metaKey === true || event.ctrlKey === true;
  const shift = event.shiftKey === true;
  const key = event.key;
  const lower = key.toLowerCase();

  if (mod) {
    switch (lower) {
      case 'z':
        return shift ? { type: 'redo' } : { type: 'undo' };
      case 'y':
        return { type: 'redo' };
      case 'c':
        return { type: 'copy' };
      case 'v':
        return { type: 'paste' };
      case 'backspace':
        return { type: 'clear-all' };
      case 'e':
        return { type: 'export' };
      case 'o':
        return { type: 'import' };
      case 'g':
        return { type: 'toggle-view' };
      default:
        return null;
    }
  }

  if (key === ' ' || key === 'Spacebar' || event.code === 'Space') {
    return { type: 'play-pause' };
  }
  if (key === 'Escape') return { type: 'stop' };
  if (key === 'Backspace') return clearOrItem(shift, event);
  if (/^[1-4]$/.test(key)) return { type: 'bank', index: Number(key) - 1 };

  const upper = key.length === 1 ? key.toUpperCase() : '';
  const track = TRACK_BY_KEY.get(upper);
  if (track) return { type: 'select-track', track };

  return null;
}

function clearOrItem(shift: boolean, _event: KeyEventLike): ShortcutAction {
  return shift ? { type: 'clear-all' } : { type: 'clear-item' };
}

export const SHORTCUT_HINTS: ReadonlyArray<{ keys: string; label: string }> = [
  { keys: 'SPACE', label: 'Play / Pause' },
  { keys: 'ESC', label: 'Stop / Reset' },
  { keys: '1–4', label: 'Pattern Bank' },
  { keys: 'Q–Y / A–H / Z–B', label: 'Voice Select' },
  { keys: '⌘/Ctrl G', label: 'Grid Edition' },
  { keys: '⌘/Ctrl Z', label: 'Undo' },
  { keys: '⇧⌘/Ctrl Z', label: 'Redo' },
  { keys: '⌘/Ctrl C · V', label: 'Copy / Paste' },
  { keys: '⌫', label: 'Clear Step' },
  { keys: '⌘/Ctrl ⌫', label: 'Clear Bank' },
  { keys: '⌘/Ctrl E · O', label: 'Export / Import' },
];
