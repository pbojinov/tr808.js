import { BANK_COUNT, VOICES, ACCENT_META } from '../core/model';
import { SHORTCUT_HINTS } from '../core/shortcuts';
import { BRAND_NAMEPLATE, ICONS, SHARED_SVG_DEFS, screwSvg } from './chrome';

function shortcutStripHtml(): string {
  const items = SHORTCUT_HINTS.map(
    (hint) => `<div class="shortcut-item"><dt>${hint.keys}</dt><dd>${hint.label}</dd></div>`,
  ).join('');
  return `<div class="shortcut-strip" aria-label="Keyboard reference"><div class="shortcut-strip-head"><span>KEYBOARD REFERENCE</span><span>GLOBAL</span></div><dl class="shortcut-list">${items}</dl></div>`;
}

const STEP_COLORS = [
  { name: 'red', color: '#ff5a2a' },
  { name: 'orange', color: '#ff9a30' },
  { name: 'yellow', color: '#f0cf55' },
  { name: 'ivory', color: '#efe7d2' },
] as const;

export function stepColorVar(step: number): string {
  return STEP_COLORS[Math.floor(step / 4)]?.color ?? STEP_COLORS[0].color;
}

function bankButtonsHtml(prefix: string): string {
  let html = '';
  for (let i = 0; i < BANK_COUNT; i++) {
    html += `
      <button class="bank-btn" data-bank="${i}" type="button" aria-pressed="false" aria-label="Pattern bank ${i + 1}" title="Select bank ${i + 1} (key ${i + 1})">
        <span class="bank-led" aria-hidden="true"></span>
        <span class="bank-num">${i + 1}</span>
        <span class="bank-meta"><span class="bank-name">—</span><span class="bank-count">0 HITS</span></span>
        <span class="bank-meter" aria-hidden="true">${'<i></i>'.repeat(8)}</span>
      </button>`;
  }
  return html;
}

function lengthSegHtml(): string {
  return [4, 8, 12, 16]
    .map(
      (len) =>
        `<button class="seg-btn" type="button" data-length="${len}" aria-pressed="false" aria-label="${len} steps">${len}<span class="seg-sub">${len === 4 ? '1 BEAT' : len === 8 ? '2 BEATS' : len === 12 ? '3 BEATS' : '4 BEATS'}</span></button>`,
    )
    .join('');
}

export function shellTemplate(): string {
  return `
  ${SHARED_SVG_DEFS}
  <div class="app-frame">
    <div class="chassis" id="chassis">
      <div class="chassis-rim" aria-hidden="true"></div>
      <div class="screw screw--tl">${screwSvg(18)}</div>
      <div class="screw screw--tr">${screwSvg(72)}</div>
      <div class="screw screw--bl">${screwSvg(112)}</div>
      <div class="screw screw--br">${screwSvg(43)}</div>
      <div class="chassis-vent" aria-hidden="true"></div>
      <header class="masthead">
        <div class="masthead-brand">${BRAND_NAMEPLATE}</div>
        <div class="masthead-console">
          <div class="edition-tabs" role="tablist" aria-label="Edition">
            <button id="tab-console" class="edition-tab is-active" type="button" role="tab" aria-selected="true" data-view="console">
              ${ICONS.console}<span>CONSOLE</span><span class="tab-sub">EDITION 01</span>
            </button>
            <button id="tab-grid" class="edition-tab" type="button" role="tab" aria-selected="false" data-view="grid">
              ${ICONS.grid}<span>GRID / MIXER</span><span class="tab-sub">EDITION 02 · ⌘G</span>
            </button>
          </div>
          <div class="preset-strip" aria-label="Starter presets">
            <button id="preset-prev" class="mini-hw-btn mini-hw-btn--icon" type="button" aria-label="Previous preset" title="Previous preset">${ICONS.chevronLeft}</button>
            <button id="preset-load" class="preset-readout" type="button" title="Load the displayed preset groove">
              <span class="preset-kicker"><span id="preset-index">PRESET 01</span> / 04 · STARTER GROOVE</span>
              <span class="preset-name" id="preset-name">ELECTRO BREAK</span>
            </button>
            <button id="preset-next" class="mini-hw-btn mini-hw-btn--icon" type="button" aria-label="Next preset" title="Next preset">${ICONS.chevronRight}</button>
          </div>
          <div class="file-actions">
            <button id="export-btn" class="mini-hw-btn" type="button" title="Export pattern JSON (⌘/Ctrl E)">${ICONS.download}<span>EXPORT</span></button>
            <button id="import-btn" class="mini-hw-btn" type="button" title="Import pattern JSON (⌘/Ctrl O)">${ICONS.upload}<span>IMPORT</span></button>
            <input id="import-file" type="file" accept="application/json,.json" hidden />
          </div>
        </div>
      </header>
      <div class="datum-rule" aria-hidden="true">
        <span class="datum-rule-line"></span>
        <span class="datum-rule-code">RC–808 · RHYTHM COMPOSER · COMPUTER CONTROLLED</span>
        <span class="datum-rule-line"></span>
      </div>
      <div class="edition-host">
        <section id="console-view" class="console-view" aria-label="Console edition">${consoleTemplate()}</section>
        <section id="grid-view" class="grid-view" aria-label="Grid and mixer edition" hidden>${gridTemplate()}</section>
      </div>
      <footer class="status-bar">
        <div class="status-left">
          <span class="status-led" id="status-led" aria-hidden="true"></span>
          <span id="status-text" class="status-text">SYSTEM READY</span>
        </div>
        <div class="status-center"><span id="audio-status">AUDIO ENGINE · LOADING SAMPLES</span></div>
        <div class="status-right">SPACE PLAY · ESC STOP · 1–4 BANK · Q–B VOICES · ⌘G GRID · ⌘Z UNDO</div>
      </footer>
    </div>
  </div>
  <div id="context-menu" class="context-menu" role="menu" hidden></div>
  <div id="toast-announcer" class="sr-only" aria-live="polite"></div>`;
}

export function consoleTemplate(): string {
  return `
    <div class="deck deck--upper">
      <section class="panel transport-panel">
        <div class="panel-kicker"><span>MASTER CLOCK &amp; TRANSPORT</span><span class="kicker-code">A–01</span></div>
        <div class="transport-stage">
          <div class="tempo-stack">
            <div class="vfd-bezel">
              <div class="vfd-glass">
                <div id="tempo-display-mount"></div>
                <div class="vfd-side">
                  <span class="vfd-unit">BPM</span>
                  <span class="vfd-mode" id="vfd-mode">READY</span>
                  <span class="vfd-pos"><span id="vfd-bank">B1</span> <i>·</i> <span id="vfd-step">--</span></span>
                </div>
              </div>
              <div class="vfd-caption"><span>VACUUM FLUORESCENT</span><span>LOOKAHEAD CLOCK</span></div>
            </div>
            <div id="tempo-knob-mount" class="knob-mount"></div>
          </div>
          <div class="transport-buttons">
            <div class="transport-button-row">
              <button id="play-btn" class="hw-btn hw-btn--transport" type="button">
                <span class="hw-btn-led" aria-hidden="true"></span>
                <span class="hw-btn-icon" id="play-icon">${ICONS.play}</span>
                <span class="hw-btn-label" id="play-label">PLAY</span>
              </button>
              <button id="stop-btn" class="hw-btn hw-btn--transport hw-btn--stop" type="button">
                <span class="hw-btn-led" aria-hidden="true"></span>
                <span class="hw-btn-icon">${ICONS.stop}</span>
                <span class="hw-btn-label">STOP</span>
              </button>
            </div>
            <button id="tap-btn" class="hw-btn hw-btn--wide hw-btn--tap" type="button">
              <span class="hw-btn-icon">${ICONS.tap}</span>
              <span class="hw-btn-label">TAP TEMPO</span>
              <span class="hw-btn-sub" id="tap-hint" title="Tap four times to set the tempo">×4</span>
            </button>
            <div class="transport-note">
              <span class="tiny-led" id="clock-led" aria-hidden="true"></span>
              <span id="transport-state-text">STOPPED · READY AT STEP 01</span>
            </div>
            <div class="transport-mini-knobs">
              <div id="swing-knob-mount"></div>
              <div id="accent-knob-mount"></div>
              <div id="master-knob-mount"></div>
            </div>
          </div>
        </div>
      </section>
      <section class="panel voice-panel">
        <div class="panel-kicker"><span>INSTRUMENT SELECT · 16 VOICES + ACCENT</span><span class="kicker-note">CLICK TO AUDITION · KEYS MIRROR THE 6×3 MATRIX · RIGHT-CLICK FOR OPTIONS</span></div>
        <div class="voice-grid" id="voice-grid" role="group" aria-label="Voice and accent selector"></div>
      </section>
    </div>
    <div class="deck-divider" aria-hidden="true"><span class="deck-divider-rule"></span><span class="deck-divider-label">ANALOGUE RHYTHM SECTION · STEP EDITOR · MIX BUS</span><span class="deck-divider-rule"></span></div>
    <div class="deck deck--lower">
      <section class="panel pattern-panel">
        <div class="panel-kicker"><span>PATTERN MEMORY</span><span class="kicker-code">04 BANKS</span></div>
        <div class="bank-grid" id="bank-grid" role="group" aria-label="Pattern banks">${bankButtonsHtml('console')}</div>
        <div class="pattern-row pattern-row--chain">
          <button id="chain-btn" class="hw-btn hw-btn--toggle" type="button" aria-pressed="false" title="Auto-advance across populated banks">
            <span class="hw-btn-led" aria-hidden="true"></span>${ICONS.link}<span class="hw-btn-label">CHAIN</span>
          </button>
          <div class="segmented" id="length-seg" role="group" aria-label="Pattern length">${lengthSegHtml()}</div>
        </div>
        <div class="pattern-row pattern-row--utility">
          <button class="util-btn" id="undo-btn" type="button" title="Undo (⌘/Ctrl Z)">${ICONS.undo}<span>UNDO</span></button>
          <button class="util-btn" id="redo-btn" type="button" title="Redo (⇧⌘/Ctrl Z)">${ICONS.redo}<span>REDO</span></button>
          <button class="util-btn" id="copy-bank-btn" type="button" title="Copy active bank (⌘/Ctrl C)">${ICONS.copy}<span>COPY</span></button>
          <button class="util-btn" id="paste-bank-btn" type="button" title="Paste to active bank (⌘/Ctrl V)">${ICONS.paste}<span>PASTE</span></button>
          <button class="util-btn util-btn--danger" id="clear-bank-btn" type="button" title="Clear active bank (⌘/Ctrl Backspace)">${ICONS.trash}<span>CLEAR</span></button>
        </div>
        ${shortcutStripHtml()}
      </section>
      <section class="panel sequence-panel">
        <div class="seq-head">
          <div class="seq-channel">
            <span class="seq-kicker">ACTIVE INSTRUMENT</span>
            <div class="channel-plate"><span class="channel-short" id="channel-short">BD</span><span class="channel-name" id="channel-name">BASS DRUM</span></div>
          </div>
          <div class="seq-stats">
            <div class="stat"><span>BANK</span><b id="seq-bank-name">MAIN</b></div>
            <div class="stat"><span>HITS</span><b id="seq-step-count">0 / 16</b></div>
            <div class="stat"><span>LENGTH</span><b id="seq-length">16 STEPS</b></div>
          </div>
        </div>
        <div class="beat-ruler" id="console-beat-ruler" aria-hidden="true">
          <div class="beat-cell"><span>1</span><i>e</i><b>&amp;</b><i>a</i></div>
          <div class="beat-cell"><span>2</span><i>e</i><b>&amp;</b><i>a</i></div>
          <div class="beat-cell"><span>3</span><i>e</i><b>&amp;</b><i>a</i></div>
          <div class="beat-cell"><span>4</span><i>e</i><b>&amp;</b><i>a</i></div>
        </div>
        <div class="step-keys" id="console-step-keys" role="group" aria-label="Step keys for active instrument"></div>
        <div class="step-footer">
          <div class="step-ruler" id="console-step-ruler" aria-hidden="true"></div>
          <div class="seq-hint">CLICK KEY TO TOGGLE · RIGHT-CLICK FOR ACTIONS · <kbd>⌫</kbd> CLEAR STEP</div>
        </div>
      </section>
      <section class="panel monitor-panel">
        <div class="panel-kicker"><span>CHANNEL MONITOR</span><span class="kicker-code">OLED + VU</span></div>
        <div class="oled-bezel">
          <div class="oled-glass">
            <div class="oled-top">
              <div>
                <span class="oled-kicker">SELECTED CHANNEL</span>
                <div class="oled-title"><span id="oled-short">BD</span><span id="oled-name">BASS DRUM</span></div>
              </div>
              <div class="oled-right">
                <span class="oled-kicker">TUNE</span>
                <div class="oled-value" id="oled-tune">+0.0 st</div>
              </div>
            </div>
            <div class="oled-mid">
              <div class="oled-metric"><span class="oled-kicker">LEVEL</span><b id="oled-level">82%</b></div>
              <div class="oled-metric"><span class="oled-kicker">HITS</span><b id="oled-hits">00 / 16</b></div>
              <div class="oled-metric"><span class="oled-kicker">GATE</span><b id="oled-status">LIVE</b></div>
            </div>
            <div class="vu-bezel">
              <div class="vu-head"><span>MASTER OUTPUT</span><span class="vu-db" id="vu-db">-∞ dB</span></div>
              <div id="vu-mount-console" class="vu-mount"></div>
              <div class="vu-scale" aria-hidden="true"><span>-60</span><span>-24</span><span>-12</span><span>-6</span><span>0 dB</span></div>
            </div>
          </div>
        </div>
        <div class="monitor-bottom">
          <div class="etch-spec">
            <div class="etch-title">TR–808 RHYTHM WORKSTATION</div>
            <div class="etch-line">16 VOICES · 17 TRACKS · 4 BANKS · 16 STEPS</div>
            <div class="etch-line">ACCENT BUS · HI-HAT CHOKE · ANALOGUE MIX BUS</div>
            <div class="etch-line">CC0 SAMPLE SET · AUTO-SAVED LOCALLY</div>
          </div>
          <div class="monitor-chips">
            <span class="chip"><i>ENGINE</i>WEB AUDIO</span>
            <span class="chip"><i>CLOCK</i>LOOKAHEAD</span>
          </div>
        </div>
      </section>
    </div>`;
}

export function gridTemplate(): string {
  return `
    <div class="deck grid-deck">
      <section class="panel grid-toolbar">
        <div class="gt-group gt-transport">
          <button id="g-play-btn" class="hw-btn hw-btn--transport hw-btn--compact" type="button">
            <span class="hw-btn-led" aria-hidden="true"></span>
            <span class="hw-btn-icon" id="g-play-icon">${ICONS.play}</span>
            <span class="hw-btn-label" id="g-play-label">PLAY</span>
          </button>
          <button id="g-stop-btn" class="hw-btn hw-btn--transport hw-btn--compact hw-btn--stop" type="button">
            <span class="hw-btn-led" aria-hidden="true"></span>
            <span class="hw-btn-icon">${ICONS.stop}</span>
            <span class="hw-btn-label">STOP</span>
          </button>
          <button id="g-tap-btn" class="hw-btn hw-btn--compact hw-btn--tap" type="button" title="Tap tempo">
            <span class="hw-btn-icon">${ICONS.tap}</span>
            <span class="hw-btn-label">TAP</span>
          </button>
        </div>
        <div class="gt-group gt-tempo">
          <div class="gt-vfd-bezel"><div id="grid-tempo-display-mount"></div></div>
          <div id="g-tempo-knob-mount"></div>
        </div>
        <div class="gt-group gt-knobs">
          <div id="g-swing-knob-mount"></div>
          <div id="g-accent-knob-mount"></div>
          <div id="g-master-knob-mount"></div>
        </div>
        <div class="gt-group gt-banks">
          <span class="gt-label">BANK</span>
          <div class="grid-bank-strip" id="grid-bank-strip" role="group" aria-label="Pattern banks">${bankButtonsHtml('grid').replace(/bank-btn/g, 'bank-btn bank-btn--grid')}</div>
        </div>
        <div class="gt-group gt-mode">
          <div class="gt-mode-row">
            <button id="g-chain-btn" class="hw-btn hw-btn--toggle hw-btn--compact" type="button" aria-pressed="false" title="Pattern chain (auto-advance populated banks)">
              <span class="hw-btn-led" aria-hidden="true"></span>${ICONS.link}<span class="hw-btn-label">CHAIN</span>
            </button>
          </div>
          <div class="segmented segmented--compact" id="g-length-seg" role="group" aria-label="Pattern length">${lengthSegHtml()}</div>
        </div>
        <div class="gt-group gt-vu">
          <div class="gt-vu-head"><span>MASTER OUT</span><span id="g-transport-state">STOPPED</span></div>
          <div id="vu-mount-grid" class="vu-mount"></div>
        </div>
      </section>
      <section class="panel grid-mixer">
        <div class="gm-head">
          <div class="gm-title"><span class="gm-title-mark">${ICONS.grid}</span> 16-CHANNEL MATRIX · ALL TRACKS VISIBLE</div>
          <div class="gm-hint">CLICK TRACK TO AUDITION · CLICK PAD TO TOGGLE · <kbd>⌘G</kbd> CONSOLE</div>
        </div>
        <div class="gm-columns" aria-hidden="true">
          <span>TRACK</span><span>LEVEL · 0–100</span><span>TUNE · ±12 ST</span><span>M / S</span><span class="gm-columns-steps">STEPS 1–16 <i>RED</i><i>ORANGE</i><i>YELLOW</i><i>IVORY</i></span>
        </div>
        <div id="grid-rows" class="grid-rows" role="group" aria-label="Channel matrix and mixer"></div>
      </section>
    </div>`;
}

export function voiceTileHtml(voiceId: string): string {
  const meta = [...VOICES, ACCENT_META].find((v) => v.id === voiceId);
  if (!meta) return '';
  const isAccent = voiceId === 'accent';
  const name = isAccent ? 'Accent' : (meta as (typeof VOICES)[number]).label;
  const short = meta.short;
  return `
    <button class="voice-tile${isAccent ? ' voice-tile--accent' : ''}" type="button" data-voice="${voiceId}" aria-pressed="false" title="${name} · key ${meta.key}">
      <span class="tile-glow" aria-hidden="true"></span>
      <span class="tile-key" aria-hidden="true">${meta.key}</span>
      <span class="tile-badges" aria-hidden="true"></span>
      <span class="tile-led" data-pulse-track="${voiceId}" aria-hidden="true"></span>
      <span class="tile-activity" aria-hidden="true">${'<i></i>'.repeat(16)}</span>
      <span class="tile-plate">
        <span class="tile-short">${short}</span>
        <span class="tile-name">${name}</span>
      </span>
    </button>`;
}

export const SPEC_TILE_HTML = `
  <div class="spec-tile" aria-hidden="true">
    <div class="spec-tile-inner">
      <span class="spec-tile-brand">TR–808</span>
      <span class="spec-tile-rule"></span>
      <span class="spec-tile-line">RHYTHM COMPOSER</span>
      <span class="spec-tile-line spec-tile-line--dim">16 VOICE · 6×3 MATRIX</span>
      <span class="spec-tile-line spec-tile-line--dim">WEB AUDIO · CC0 808</span>
      <span class="spec-tile-batch">SER. 808–1980</span>
    </div>
  </div>`;
