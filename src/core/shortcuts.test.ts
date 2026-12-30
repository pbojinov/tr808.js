import { describe, expect, it } from 'vitest';
import { SHORTCUT_HINTS, resolveShortcut, type KeyEventLike } from './shortcuts';

const key = (k: string, extra: Partial<KeyEventLike> = {}): KeyEventLike => ({ key: k, ...extra });

describe('resolveShortcut', () => {
  it('maps transport keys', () => {
    expect(resolveShortcut(key(' '))).toEqual({ type: 'play-pause' });
    expect(resolveShortcut(key('Spacebar'))).toEqual({ type: 'play-pause' });
    expect(resolveShortcut(key('Unidentified', { code: 'Space' }))).toEqual({ type: 'play-pause' });
    expect(resolveShortcut(key('Escape'))).toEqual({ type: 'stop' });
  });

  it('maps number keys 1-4 to banks', () => {
    for (let i = 1; i <= 4; i++) {
      expect(resolveShortcut(key(String(i)))).toEqual({ type: 'bank', index: i - 1 });
    }
    expect(resolveShortcut(key('5'))).toBeNull();
  });

  it('maps the spatial QWERTY / ASDFGH / ZXCVB voice grid plus accent', () => {
    const expected: Array<[string, string]> = [
      ['q', 'kick'], ['w', 'snare'], ['e', 'clap'], ['r', 'closedHat'], ['t', 'openHat'], ['y', 'cymbal'],
      ['a', 'lowTom'], ['s', 'midTom'], ['d', 'highTom'], ['f', 'lowConga'], ['g', 'midConga'], ['h', 'highConga'],
      ['z', 'rim'], ['x', 'clave'], ['c', 'maraca'], ['v', 'cowbell'], ['b', 'accent'],
    ];
    for (const [k, track] of expected) {
      expect(resolveShortcut(key(k, { shiftKey: true }))).toEqual({ type: 'select-track', track });
    }
    expect(resolveShortcut(key('u'))).toBeNull();
  });

  it('handles Meta (macOS) and Control modifiers for editing/bank/view shortcuts', () => {
    for (const mod of [{ metaKey: true }, { ctrlKey: true }]) {
      expect(resolveShortcut(key('z', mod))).toEqual({ type: 'undo' });
      expect(resolveShortcut(key('Z', { ...mod, shiftKey: true }))).toEqual({ type: 'redo' });
      expect(resolveShortcut(key('y', mod))).toEqual({ type: 'redo' });
      expect(resolveShortcut(key('c', mod))).toEqual({ type: 'copy' });
      expect(resolveShortcut(key('v', mod))).toEqual({ type: 'paste' });
      expect(resolveShortcut(key('Backspace', mod))).toEqual({ type: 'clear-all' });
      expect(resolveShortcut(key('e', mod))).toEqual({ type: 'export' });
      expect(resolveShortcut(key('o', mod))).toEqual({ type: 'import' });
      expect(resolveShortcut(key('g', mod))).toEqual({ type: 'toggle-view' });
    }
    expect(resolveShortcut(key('G', { metaKey: true, shiftKey: true }))).toEqual({ type: 'toggle-view' });
  });

  it('Backspace clears a cell/row and Shift+Backspace clears the bank', () => {
    expect(resolveShortcut(key('Backspace'))).toEqual({ type: 'clear-item' });
    expect(resolveShortcut(key('Backspace', { shiftKey: true }))).toEqual({ type: 'clear-all' });
  });

  it('returns null for modified voice keys and Alt combos', () => {
    expect(resolveShortcut(key('q', { metaKey: true }))).toBeNull();
    expect(resolveShortcut(key(' ', { ctrlKey: true }))).toBeNull();
    expect(resolveShortcut(key(' ', { altKey: true }))).toBeNull();
    expect(resolveShortcut(key('ArrowUp'))).toBeNull();
  });

  it('ignores events originating in typing targets', () => {
    expect(resolveShortcut(key(' ', { target: { tagName: 'INPUT' } }))).toBeNull();
    expect(resolveShortcut(key('q', { target: { tagName: 'textarea' } }))).toBeNull();
    expect(resolveShortcut(key('1', { target: { tagName: 'SELECT' } }))).toBeNull();
    expect(resolveShortcut(key('z', { metaKey: true, target: { isContentEditable: true } }))).toBeNull();
    expect(
      resolveShortcut(key('e', { metaKey: true, target: { tagName: 'DIV', getAttribute: () => 'true' } })),
    ).toBeNull();
    expect(
      resolveShortcut(key(' ', { target: { tagName: 'SPAN', closest: () => ({}) } })),
    ).toBeNull();
    // Buttons are NOT typing targets.
    expect(resolveShortcut(key(' ', { target: { tagName: 'BUTTON', closest: () => null } }))).toEqual({
      type: 'play-pause',
    });
  });

  it('publishes shortcut hints for every major action', () => {
    const text = SHORTCUT_HINTS.map((h) => h.label).join(' | ');
    for (const label of ['Play', 'Stop', 'Pattern Bank', 'Voice', 'Grid', 'Undo', 'Redo', 'Copy', 'Clear', 'Export']) {
      expect(text).toContain(label);
    }
  });
});
