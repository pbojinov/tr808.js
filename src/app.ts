import { LookaheadScheduler } from './audio/scheduler';
import { AudioEngine } from './audio/audioEngine';
import {
  ACCENT_META,
  BANK_COUNT,
  STEP_COUNT,
  TRACK_IDS,
  VOICES,
  getTrackLabel,
  getTrackShort,
  isVoice,
  type TrackId,
  type VoiceId,
} from './core/model';
import { PRESETS, getPreset, presetCount } from './core/presets';
import {
  Store,
  cloneState,
  countBankHits,
  createInitialState,
  createPresetState,
  effectiveVoiceAudible,
  exportFilename,
  loadFromStorage,
  nextPopulatedBank,
  parseImport,
  roundTo,
  saveToStorage,
  serializeExport,
  toggleStep,
  type AppState,
  type ViewMode,
} from './core/state';
import { resolveShortcut } from './core/shortcuts';
import { Fader, Knob, SevenSegmentDisplay, VuMeter } from './ui/controls';
import { ICONS } from './ui/chrome';
import {
  SPEC_TILE_HTML,
  shellTemplate,
  stepColorVar,
  voiceTileHtml,
} from './ui/templates';

type Clipboard =
  | { type: 'cell'; track: TrackId; step: number; value: boolean }
  | { type: 'bank'; name: string; steps: Record<TrackId, boolean[]> };

interface TileRefs {
  el: HTMLButtonElement;
  track: TrackId;
  activityEls: HTMLElement[];
  badgesEl: HTMLElement;
}

interface GridRowRefs {
  row: HTMLElement;
  trackBtn: HTMLButtonElement;
  levelFader: Fader;
  tuneFader: Fader | null;
  muteBtn: HTMLButtonElement | null;
  soloBtn: HTMLButtonElement | null;
  stepBtns: HTMLButtonElement[];
}

interface ContextItem {
  label: string;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  action: () => void;
}

interface ScheduledVisual {
  bank: number;
  step: number;
  time: number;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

function formatPercent(value: number): string {
  return `${Math.round(value)}%`;
}

function formatTune(value: number, suffix = ''): string {
  const sign = value < 0 ? '-' : '+';
  return `${sign}${Math.abs(value).toFixed(1)}${suffix}`;
}

function formatBpmReadout(value: number): string {
  return Math.abs(value - Math.round(value)) < 0.05 ? String(Math.round(value)) : value.toFixed(1);
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.closest('input, textarea, select, [contenteditable="true"]') !== null ||
    target.isContentEditable
  );
}

export class App {
  private readonly root: HTMLElement;
  private readonly store: Store;
  private readonly audio = new AudioEngine();
  private readonly scheduler: LookaheadScheduler;

  // Static element references
  private readonly consoleView: HTMLElement;
  private readonly gridView: HTMLElement;
  private readonly tabConsole: HTMLButtonElement;
  private readonly tabGrid: HTMLButtonElement;
  private readonly statusText: HTMLElement;
  private readonly statusLed: HTMLElement;
  private readonly announcer: HTMLElement;
  private readonly audioStatus: HTMLElement;
  private readonly contextMenu: HTMLElement;
  private readonly importFile: HTMLInputElement;

  // Console controls
  private readonly consoleViewEl: HTMLElement;
  private tempoKnobs: Knob[] = [];
  private swingKnobs: Knob[] = [];
  private accentKnobs: Knob[] = [];
  private masterKnobs: Knob[] = [];
  private tempoDisplay!: SevenSegmentDisplay;
  private gridTempoDisplay!: SevenSegmentDisplay;
  private vuConsole!: VuMeter;
  private vuGrid!: VuMeter;

  // Dynamic references
  private tiles: TileRefs[] = [];
  private consoleStepBtns: HTMLButtonElement[] = [];
  private consoleRulerEls: HTMLElement[] = [];
  private consoleBeatCells: HTMLElement[] = [];
  private gridRows = new Map<TrackId, GridRowRefs>();
  private pulseEls = new Map<TrackId, HTMLElement[]>();

  // Transport state
  private playing = false;
  private paused = false;
  private currentStep = -1;
  private resumeStep = 0;
  private visualQueue: ScheduledVisual[] = [];
  private pendingPulses: Array<{ track: TrackId; time: number }> = [];
  private pulseLevels = {} as Record<TrackId, number>;
  private rafId = 0;
  private lastFrame = 0;
  private reducedMotion = false;
  private frameHandle = this.frame.bind(this);

  // Clipboard / presets / toasts
  private clipboard: Clipboard | null = null;
  private presetIndex = 0;
  private toastTimer: number | null = null;
  private tapTimes: number[] = [];
  private lastMeterUi = 0;
  private storedOnBoot = false;
  private hadUserGesture = false;

  constructor(root: HTMLElement) {
    this.root = root;
    root.innerHTML = shellTemplate();

    this.consoleView = this.q('#console-view');
    this.consoleViewEl = this.consoleView;
    this.gridView = this.q('#grid-view');
    this.tabConsole = this.q('#tab-console');
    this.tabGrid = this.q('#tab-grid');
    this.statusText = this.q('#status-text');
    this.statusLed = this.q('#status-led');
    this.announcer = this.q('#toast-announcer');
    this.audioStatus = this.q('#audio-status');
    this.contextMenu = this.q('#context-menu');
    this.importFile = this.q('#import-file');

    for (const track of TRACK_IDS) this.pulseLevels[track] = 0;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const stored = loadFromStorage(window.localStorage);
    this.storedOnBoot = stored !== null;
    this.store = new Store(stored ?? createInitialState());
    this.audio.setState(this.store.getState());

    this.scheduler = new LookaheadScheduler({
      now: () => this.audio.currentTime,
      getTransport: () => {
        const s = this.store.getState();
        return {
          bpm: s.bpm,
          swing: s.swing,
          stepLength: s.stepLength,
          chain: s.chain,
          bank: s.activeBank,
        };
      },
      getNextBank: (from) => nextPopulatedBank(this.store.getState(), from),
      onBankChange: (bank) => {
        this.store.update((d) => {
          d.activeBank = bank;
        }, { undoable: false });
        const bankState = this.store.getState().banks[bank];
        this.showToast(`CHAIN → BANK ${bank + 1} · ${bankState?.name ?? ''}`);
      },
      scheduleStep: (bank, step, time) => {
        const state = this.store.getState();
        this.audio.scheduleStep(state, bank, step, time, (track, pulseTime) => {
          this.pendingPulses.push({ track, time: pulseTime });
        });
        this.visualQueue.push({ bank, step, time });
      },
    });

    this.buildVoiceGrid();
    this.buildConsoleSteps();
    this.buildGridRows();
    this.buildControls();
    this.cachePulseElements();
    this.bindEvents();
    this.bindGlobalEvents();

    this.store.subscribe((state, previous) => this.onStateChange(state, previous));
    this.updatePresetDisplay();
    this.syncAll(this.store.getState());
    this.updateAudioStatus();
    this.handleResize();
    this.ensureLoop();

    void this.initSamples();
    const bootMessage = this.storedOnBoot
      ? 'LOCAL SESSION RESTORED'
      : `PRESET 01 · ${getPreset(0).name} LOADED`;
    this.showToast(bootMessage, 2200);
  }

  private q<T extends HTMLElement>(selector: string, scope: ParentNode = this.root): T {
    const el = scope.querySelector<T>(selector);
    if (!el) throw new Error(`Missing element ${selector}`);
    return el;
  }

  private qa<T extends HTMLElement>(selector: string, scope: ParentNode = this.root): T[] {
    return Array.from(scope.querySelectorAll<T>(selector));
  }

  /* ------------------------------------------------------------------------ */
  /*                               DOM building                               */
  /* ------------------------------------------------------------------------ */

  private buildVoiceGrid(): void {
    const grid = this.q('#voice-grid');
    grid.innerHTML =
      VOICES.map((v) => voiceTileHtml(v.id)).join('') +
      voiceTileHtml(ACCENT_META.id) +
      SPEC_TILE_HTML;
    this.tiles = this.qa<HTMLButtonElement>('.voice-tile', grid).map((el) => ({
      el,
      track: (el.dataset.voice ?? 'kick') as TrackId,
      activityEls: this.qa<HTMLElement>('.tile-activity i', el),
      badgesEl: this.q<HTMLElement>('.tile-badges', el),
    }));
  }

  private buildConsoleSteps(): void {
    const host = this.q('#console-step-keys');
    host.innerHTML = '';
    this.consoleStepBtns = [];
    for (let i = 0; i < STEP_COUNT; i++) {
      const group = Math.floor(i / 4);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `step-key step-key--g${group + 1}`;
      btn.dataset.step = String(i);
      btn.dataset.stepCell = 'true';
      btn.setAttribute('aria-pressed', 'false');
      btn.setAttribute('aria-label', `Step ${i + 1}`);
      btn.style.setProperty('--step-color', stepColorVar(i));
      btn.innerHTML = `
        <span class="step-key-led" aria-hidden="true"></span>
        <span class="step-key-cap">
          <span class="step-key-num">${pad2(i + 1)}</span>
          <span class="step-key-ridges" aria-hidden="true"><i></i><i></i><i></i></span>
        </span>`;
      host.appendChild(btn);
      this.consoleStepBtns.push(btn);
    }

    const ruler = this.q('#console-step-ruler');
    ruler.innerHTML = '';
    this.consoleRulerEls = [];
    for (let i = 0; i < STEP_COUNT; i++) {
      const span = document.createElement('span');
      span.textContent = String(i + 1);
      span.className = `ruler-num ruler-num--g${Math.floor(i / 4) + 1}`;
      ruler.appendChild(span);
      this.consoleRulerEls.push(span);
    }
    this.consoleBeatCells = this.qa<HTMLElement>('#console-beat-ruler .beat-cell');
  }

  private gridStepHtml(track: TrackId, step: number): string {
    const label = getTrackLabel(track);
    const group = Math.floor(step / 4);
    return `<button class="grid-step grid-step--g${group + 1}" type="button" data-track="${track}" data-step="${step}" data-step-cell="true" aria-pressed="false" aria-label="${label} step ${step + 1}" title="${label} · step ${step + 1}" style="--step-color:${stepColorVar(step)}"><span class="grid-step-num">${step + 1}</span></button>`;
  }

  private buildGridRows(): void {
    const host = this.q('#grid-rows');
    const rowsHtml = TRACK_IDS.map((track) => {
      const voice = isVoice(track);
      const label = getTrackLabel(track);
      const short = getTrackShort(track);
      const key = isVoice(track)
        ? VOICES.find((v) => v.id === track)?.key ?? ''
        : ACCENT_META.key;
      const tuneCell = voice
        ? `<div class="gm-fader" id="gf-tune-${track}"></div>`
        : `<div class="gm-bus-plate">BUS</div>`;
      const msCell = voice
        ? `<div class="gm-ms"><button class="ms-btn ms-btn--mute" type="button" data-ms="mute" data-track="${track}" aria-pressed="false" aria-label="Mute ${label}" title="Mute ${label}">M</button><button class="ms-btn ms-btn--solo" type="button" data-ms="solo" data-track="${track}" aria-pressed="false" aria-label="Solo ${label}" title="Solo ${label}">S</button></div>`
        : `<div class="gm-bus-plate gm-bus-plate--accent">ACC</div>`;
      return `
        <div class="grid-row" data-track="${track}">
          <button class="gm-track" type="button" data-voice="${track}" aria-pressed="false" title="${label} · click to audition · key ${key}">
            <span class="gm-led" data-pulse-track="${track}" aria-hidden="true"></span>
            <span class="gm-short">${short}</span>
            <span class="gm-name">${label}</span>
            <span class="gm-key">${key}</span>
          </button>
          <div class="gm-fader" id="gf-level-${track}"></div>
          ${tuneCell}
          ${msCell}
          <div class="gm-steps" data-track="${track}">${Array.from({ length: STEP_COUNT }, (_, i) => this.gridStepHtml(track, i)).join('')}</div>
        </div>`;
    }).join('');
    host.innerHTML = rowsHtml;

    for (const track of TRACK_IDS) {
      const row = host.querySelector<HTMLElement>(`.grid-row[data-track="${track}"]`);
      if (!row) continue;
      const trackBtn = this.q<HTMLButtonElement>('.gm-track', row);
      const levelMount = this.q<HTMLElement>(`#gf-level-${track}`, row);
      const voice = isVoice(track);
      const label = getTrackLabel(track);
      const levelFader = new Fader({
        id: `fader-level-${track}`,
        label: `${label} level`,
        ariaLabel: `${label} level`,
        tag: 'LVL',
        min: 0,
        max: 100,
        step: 1,
        value: voice ? this.store.getState().channels[track].level : this.store.getState().accentLevel,
        defaultValue: voice ? 82 : 60,
        format: (v) => String(Math.round(v)),
        color: voice ? (VOICES.find((v) => v.id === track)?.color ?? '#ff8a3c') : '#ff5a2a',
        onChange: (value, meta) => {
          if (voice) this.updateChannelLevel(track as VoiceId, value, meta.reset);
          else this.updateAccentLevel(value, meta.reset);
        },
      });
      levelMount.appendChild(levelFader.el);

      let tuneFader: Fader | null = null;
      if (voice) {
        const tuneMount = this.q<HTMLElement>(`#gf-tune-${track}`, row);
        tuneFader = new Fader({
          id: `fader-tune-${track}`,
          label: `${label} tune`,
          ariaLabel: `${label} tune in semitones`,
          tag: 'TUNE',
          min: -12,
          max: 12,
          step: 0.5,
          value: this.store.getState().channels[track as VoiceId].tune,
          defaultValue: 0,
          bipolar: true,
          format: (v) => formatTune(v),
          color: '#ffb14a',
          onChange: (value, meta) => this.updateChannelTune(track as VoiceId, value, meta.reset),
        });
        tuneMount.appendChild(tuneFader.el);
      }

      this.gridRows.set(track, {
        row,
        trackBtn,
        levelFader,
        tuneFader,
        muteBtn: row.querySelector<HTMLButtonElement>('.ms-btn--mute'),
        soloBtn: row.querySelector<HTMLButtonElement>('.ms-btn--solo'),
        stepBtns: this.qa<HTMLButtonElement>('.grid-step', row),
      });
    }
  }

  private makeKnob(options: ConstructorParameters<typeof Knob>[0]): Knob {
    return new Knob(options);
  }

  private buildControls(): void {
    const initial = this.store.getState();
    this.tempoDisplay = new SevenSegmentDisplay(3, { ariaLabel: 'Tempo BPM display' });
    this.q('#tempo-display-mount').appendChild(this.tempoDisplay.el);
    this.gridTempoDisplay = new SevenSegmentDisplay(3, {
      ariaLabel: 'Tempo BPM display',
      className: 'seg-display--compact',
    });
    this.q('#grid-tempo-display-mount').appendChild(this.gridTempoDisplay.el);

    const tempoKnob = (size: 'hero' | 'md', mount: string): Knob => {
      const knob = this.makeKnob({
        id: `tempo-knob-${mount}`,
        label: 'TEMPO',
        ariaLabel: 'Tempo',
        min: 40,
        max: 240,
        step: 1,
        value: initial.bpm,
        defaultValue: 120,
        size,
        accent: '#ff6a2b',
        hint: 'Drag up/right to increase · Shift = fine · Double-click = reset',
        format: formatBpmReadout,
        onChange: (value, meta) => this.updateBpm(value, meta.reset),
      });
      this.q(mount).appendChild(knob.el);
      return knob;
    };
    this.tempoKnobs.push(tempoKnob('hero', '#tempo-knob-mount'));
    this.tempoKnobs.push(tempoKnob('md', '#g-tempo-knob-mount'));

    const swingKnob = (size: 'sm' | 'md', mount: string, id: string): Knob => {
      const knob = this.makeKnob({
        id,
        label: 'SWING',
        ariaLabel: 'Swing amount',
        min: 0,
        max: 75,
        step: 1,
        value: initial.swing,
        defaultValue: 0,
        size,
        accent: '#f2b84b',
        hint: 'Delays off-beat sixteenths · Shift = fine · Double-click = reset',
        format: formatPercent,
        onChange: (value, meta) => this.updateSwing(value, meta.reset),
      });
      this.q(mount).appendChild(knob.el);
      return knob;
    };
    this.swingKnobs.push(swingKnob('md', '#swing-knob-mount', 'swing-knob-console'));
    this.swingKnobs.push(swingKnob('sm', '#g-swing-knob-mount', 'swing-knob-grid'));

    const accentKnob = (size: 'sm' | 'md', mount: string, id: string): Knob => {
      const knob = this.makeKnob({
        id,
        label: 'ACCENT',
        ariaLabel: 'Accent level',
        min: 0,
        max: 100,
        step: 1,
        value: initial.accentLevel,
        defaultValue: 60,
        size,
        accent: '#ff7c33',
        hint: 'Boost on accented steps · Shift = fine · Double-click = reset',
        format: formatPercent,
        onChange: (value, meta) => this.updateAccentLevel(value, meta.reset),
      });
      this.q(mount).appendChild(knob.el);
      return knob;
    };
    this.accentKnobs.push(accentKnob('md', '#accent-knob-mount', 'accent-knob-console'));
    this.accentKnobs.push(accentKnob('sm', '#g-accent-knob-mount', 'accent-knob-grid'));

    const masterKnob = (size: 'sm' | 'md', mount: string, id: string): Knob => {
      const knob = this.makeKnob({
        id,
        label: 'MASTER',
        ariaLabel: 'Master level',
        min: 0,
        max: 100,
        step: 1,
        value: initial.masterLevel,
        defaultValue: 82,
        size,
        accent: '#ffe2a6',
        hint: 'Master output level · Shift = fine · Double-click = reset',
        format: formatPercent,
        onChange: (value, meta) => this.updateMasterLevel(value, meta.reset),
      });
      this.q(mount).appendChild(knob.el);
      return knob;
    };
    this.masterKnobs.push(masterKnob('md', '#master-knob-mount', 'master-knob-console'));
    this.masterKnobs.push(masterKnob('sm', '#g-master-knob-mount', 'master-knob-grid'));

    this.vuConsole = new VuMeter('vu-canvas--console');
    this.q('#vu-mount-console').appendChild(this.vuConsole.canvas);
    this.vuGrid = new VuMeter('vu-canvas--grid');
    this.q('#vu-mount-grid').appendChild(this.vuGrid.canvas);
  }

  private cachePulseElements(): void {
    this.pulseEls.clear();
    for (const track of TRACK_IDS) this.pulseEls.set(track, []);
    for (const el of this.qa<HTMLElement>('[data-pulse-track]')) {
      const track = el.dataset.pulseTrack as TrackId | undefined;
      if (!track) continue;
      const list = this.pulseEls.get(track);
      if (list) list.push(el);
    }
  }

  /* ------------------------------------------------------------------------ */
  /*                               Event wiring                               */
  /* ------------------------------------------------------------------------ */

  private bindEvents(): void {
    this.tabConsole.addEventListener('click', () => this.setView('console'));
    this.tabGrid.addEventListener('click', () => this.setView('grid'));

    this.q('#preset-prev').addEventListener('click', () => this.loadPreset(this.presetIndex - 1));
    this.q('#preset-next').addEventListener('click', () => this.loadPreset(this.presetIndex + 1));
    this.q('#preset-load').addEventListener('click', () => this.loadPreset(this.presetIndex));

    this.q('#export-btn').addEventListener('click', () => this.exportJson());
    this.q('#import-btn').addEventListener('click', () => this.triggerImport());
    this.importFile.addEventListener('change', () => void this.handleImportSelection());

    for (const id of ['#play-btn', '#g-play-btn']) {
      this.q(id).addEventListener('click', () => void this.togglePlay());
    }
    for (const id of ['#stop-btn', '#g-stop-btn']) {
      this.q(id).addEventListener('click', () => this.stopReset());
    }
    for (const id of ['#tap-btn', '#g-tap-btn']) {
      this.q(id).addEventListener('click', () => this.tapTempo());
    }
    for (const id of ['#chain-btn', '#g-chain-btn']) {
      this.q(id).addEventListener('click', () => this.toggleChain());
    }
    for (const id of ['#length-seg', '#g-length-seg']) {
      this.q(id).addEventListener('click', (event) => {
        const target = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[data-length]') : null;
        if (!target) return;
        this.setStepLength(Number(target.dataset.length));
      });
    }
    for (const id of ['#bank-grid', '#grid-bank-strip']) {
      this.q(id).addEventListener('click', (event) => {
        const target = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[data-bank]') : null;
        if (!target) return;
        this.selectBank(Number(target.dataset.bank));
      });
    }

    this.q('#undo-btn').addEventListener('click', () => this.doUndo());
    this.q('#redo-btn').addEventListener('click', () => this.doRedo());
    this.q('#copy-bank-btn').addEventListener('click', () => this.copyBankToClipboard());
    this.q('#paste-bank-btn').addEventListener('click', () => this.pasteBankFromClipboard());
    this.q('#clear-bank-btn').addEventListener('click', () => this.clearBank());

    // Voice tiles (console)
    const voiceGrid = this.q('#voice-grid');
    voiceGrid.addEventListener('click', (event) => {
      const tile = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('.voice-tile') : null;
      if (!tile) return;
      const track = tile.dataset.voice as TrackId | undefined;
      if (track) this.selectTrack(track, true);
    });
    voiceGrid.addEventListener('contextmenu', (event) => {
      const tile = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('.voice-tile') : null;
      if (!tile) return;
      event.preventDefault();
      const track = tile.dataset.voice as TrackId | undefined;
      if (!track) return;
      this.selectTrack(track, false);
      this.showVoiceContext(track, event.clientX, event.clientY);
    });

    // Console step keys
    const stepKeys = this.q('#console-step-keys');
    stepKeys.addEventListener('click', (event) => {
      const key = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('.step-key') : null;
      if (!key) return;
      const step = Number(key.dataset.step);
      this.toggleSelectedStep(step);
    });
    stepKeys.addEventListener('contextmenu', (event) => {
      const key = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('.step-key') : null;
      if (!key) return;
      event.preventDefault();
      this.showStepContext(this.store.getState().selectedTrack, Number(key.dataset.step), event.clientX, event.clientY);
    });

    // Grid rows
    const gridRows = this.q('#grid-rows');
    gridRows.addEventListener('click', (event) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (!target) return;
      const msBtn = target.closest<HTMLButtonElement>('.ms-btn');
      if (msBtn) {
        const track = msBtn.dataset.track as VoiceId | undefined;
        if (!track) return;
        if (msBtn.dataset.ms === 'mute') this.toggleMute(track);
        else this.toggleSolo(track);
        return;
      }
      const trackBtn = target.closest<HTMLElement>('.gm-track');
      if (trackBtn) {
        const track = trackBtn.dataset.voice as TrackId | undefined;
        if (track) this.selectTrack(track, true);
        return;
      }
      const stepBtn = target.closest<HTMLElement>('.grid-step');
      if (stepBtn) {
        const track = stepBtn.dataset.track as TrackId | undefined;
        if (!track) return;
        this.toggleStepCell(track, Number(stepBtn.dataset.step));
      }
    });
    gridRows.addEventListener('contextmenu', (event) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (!target) return;
      const stepBtn = target.closest<HTMLElement>('.grid-step');
      if (stepBtn) {
        event.preventDefault();
        const track = stepBtn.dataset.track as TrackId;
        this.showStepContext(track, Number(stepBtn.dataset.step), event.clientX, event.clientY);
        return;
      }
      const trackBtn = target.closest<HTMLElement>('.gm-track');
      if (trackBtn) {
        event.preventDefault();
        const track = trackBtn.dataset.voice as TrackId;
        this.showVoiceContext(track, event.clientX, event.clientY);
      }
    });

    // Unlock audio on the first user gesture anywhere.
    document.addEventListener('pointerdown', () => {
      if (this.hadUserGesture) return;
      this.hadUserGesture = true;
      void this.audio.unlock().then(() => this.updateAudioStatus());
    }, { capture: true, passive: true });

    window.addEventListener('resize', () => this.handleResize());
    window.addEventListener('keydown', (event) => this.handleKeydown(event), { capture: false });
    document.addEventListener('pointerdown', (event) => {
      if (this.contextMenu.hidden) return;
      if (event.target instanceof Node && this.contextMenu.contains(event.target)) return;
      this.hideContextMenu();
    }, { capture: true });
    this.contextMenu.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  private bindGlobalEvents(): void {
    // Listener placeholder: keyboard is attached in bindEvents; kept for clarity.
  }

  private handleKeydown(event: KeyboardEvent): void {
    if (!this.contextMenu.hidden && event.key === 'Escape') {
      event.preventDefault();
      this.hideContextMenu();
      return;
    }
    if (isTypingTarget(event.target)) return;
    const action = resolveShortcut(event);
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    switch (action.type) {
      case 'play-pause':
        void this.togglePlay();
        break;
      case 'stop':
        this.stopReset();
        break;
      case 'toggle-view':
        this.setView(this.store.getState().view === 'console' ? 'grid' : 'console');
        break;
      case 'bank':
        this.selectBank(action.index);
        break;
      case 'undo':
        this.doUndo();
        break;
      case 'redo':
        this.doRedo();
        break;
      case 'copy':
        this.copyFromFocus();
        break;
      case 'paste':
        this.pasteFromFocus();
        break;
      case 'clear-item':
        this.clearFocusedItem();
        break;
      case 'clear-all':
        this.clearBank();
        break;
      case 'export':
        this.exportJson();
        break;
      case 'import':
        this.triggerImport();
        break;
      case 'select-track':
        this.selectTrack(action.track, true);
        break;
      default:
        break;
    }
  }

  private handleResize(): void {
    this.vuConsole.resize();
    this.vuGrid.resize();
    this.vuConsole.draw(this.lastMeterUi, 0.016);
    this.vuGrid.draw(this.lastMeterUi, 0.016);
    this.ensureLoop();
  }

  /* ------------------------------------------------------------------------ */
  /*                          Control change handlers                         */
  /* ------------------------------------------------------------------------ */

  private updateBpm(value: number, reset: boolean): void {
    const bpm = roundTo(Math.min(240, Math.max(40, value)), 2);
    this.store.update((d) => {
      d.bpm = bpm;
    }, reset ? { undoable: true } : { undoable: true, coalesce: 'bpm' });
  }

  private updateSwing(value: number, reset: boolean): void {
    const swing = roundTo(Math.min(75, Math.max(0, value)), 2);
    this.store.update((d) => {
      d.swing = swing;
    }, reset ? { undoable: true } : { undoable: true, coalesce: 'swing' });
  }

  private updateAccentLevel(value: number, reset: boolean): void {
    const level = roundTo(Math.min(100, Math.max(0, value)), 2);
    this.store.update((d) => {
      d.accentLevel = level;
    }, reset ? { undoable: true } : { undoable: true, coalesce: 'accentLevel' });
  }

  private updateMasterLevel(value: number, reset: boolean): void {
    const level = roundTo(Math.min(100, Math.max(0, value)), 2);
    this.store.update((d) => {
      d.masterLevel = level;
    }, reset ? { undoable: true } : { undoable: true, coalesce: 'masterLevel' });
  }

  private updateChannelLevel(voice: VoiceId, value: number, reset: boolean): void {
    const level = roundTo(Math.min(100, Math.max(0, value)), 2);
    this.store.update((d) => {
      d.channels[voice].level = level;
    }, reset ? { undoable: true } : { undoable: true, coalesce: `level:${voice}` });
  }

  private updateChannelTune(voice: VoiceId, value: number, reset: boolean): void {
    const tune = roundTo(Math.min(12, Math.max(-12, value)), 2);
    this.store.update((d) => {
      d.channels[voice].tune = tune;
    }, reset ? { undoable: true } : { undoable: true, coalesce: `tune:${voice}` });
  }

  private selectTrack(track: TrackId, audition: boolean): void {
    const state = this.store.getState();
    if (state.selectedTrack !== track) {
      this.store.update((d) => {
        d.selectedTrack = track;
      }, { undoable: false });
    }
    if (audition && isVoice(track)) {
      void this.audio.unlock().then(() => this.updateAudioStatus());
      this.audio.audition(track);
    }
  }

  private toggleMute(voice: VoiceId): void {
    let next = false;
    this.store.update((d) => {
      d.channels[voice].mute = !d.channels[voice].mute;
      next = d.channels[voice].mute;
    });
    this.showToast(`${getTrackShort(voice)} ${getTrackLabel(voice).toUpperCase()} MUTE ${next ? 'ON' : 'OFF'}`);
  }

  private toggleSolo(voice: VoiceId): void {
    let next = false;
    this.store.update((d) => {
      d.channels[voice].solo = !d.channels[voice].solo;
      next = d.channels[voice].solo;
    });
    this.showToast(`${getTrackShort(voice)} ${getTrackLabel(voice).toUpperCase()} SOLO ${next ? 'ON' : 'OFF'}`);
  }

  private selectBank(index: number): void {
    if (index < 0 || index >= BANK_COUNT) return;
    const state = this.store.getState();
    if (state.activeBank !== index) {
      this.store.update((d) => {
        d.activeBank = index;
      }, { undoable: false });
      this.scheduler.syncBank(index);
    }
    const bank = this.store.getState().banks[index];
    this.showToast(`BANK ${index + 1} · ${bank?.name ?? 'EMPTY'}`);
  }

  private toggleChain(): void {
    let on = false;
    this.store.update((d) => {
      d.chain = !d.chain;
      on = d.chain;
    });
    this.showToast(`PATTERN CHAIN ${on ? 'ON · POPULATED BANKS ADVANCE' : 'OFF'}`);
  }

  private setStepLength(length: number): void {
    if (![4, 8, 12, 16].includes(length)) return;
    this.store.update((d) => {
      d.stepLength = length as AppState['stepLength'];
      if (d.selectedStep >= length) d.selectedStep = Math.max(0, length - 1);
    });
    this.showToast(`PATTERN LENGTH · ${length} STEPS`);
  }

  private setView(view: ViewMode): void {
    if (this.store.getState().view === view) return;
    this.store.update((d) => {
      d.view = view;
    }, { undoable: false });
    this.showToast(view === 'grid' ? 'EDITION · GRID / MIXER' : 'EDITION · HARDWARE CONSOLE');
    requestAnimationFrame(() => {
      this.vuConsole.resize();
      this.vuGrid.resize();
      this.ensureLoop();
    });
  }

  private updatePresetDisplay(): void {
    const preset = getPreset(this.presetIndex);
    const indexEl = this.root.querySelector('#preset-index');
    const nameEl = this.root.querySelector('#preset-name');
    const loadBtn = this.root.querySelector<HTMLButtonElement>('#preset-load');
    if (indexEl) indexEl.textContent = `PRESET ${pad2(this.presetIndex + 1)}`;
    if (nameEl) nameEl.textContent = preset.name;
    if (loadBtn) {
      loadBtn.title = `${preset.subtitle} — click to load`;
      loadBtn.setAttribute('aria-label', `Load preset ${this.presetIndex + 1}: ${preset.name}`);
    }
  }

  private loadPreset(index: number): void {
    const count = presetCount();
    this.presetIndex = ((index % count) + count) % count;
    const preset = PRESETS[this.presetIndex];
    if (!preset) return;
    const next = createPresetState(this.presetIndex);
    next.view = this.store.getState().view;
    this.store.update((d) => {
      const view = d.view;
      Object.assign(d, next);
      d.view = view;
    });
    this.scheduler.syncBank(0);
    this.updatePresetDisplay();
    this.showToast(`PRESET ${pad2(this.presetIndex + 1)}/${pad2(count)} · ${preset.name} LOADED`, 2100);
  }

  /* ------------------------------------------------------------------------ */
  /*                            Step editing & focus                          */
  /* ------------------------------------------------------------------------ */

  private toggleSelectedStep(step: number): void {
    if (!Number.isInteger(step) || step < 0 || step >= STEP_COUNT) return;
    const state = this.store.getState();
    const track = state.selectedTrack;
    let nowOn = false;
    this.store.update((d) => {
      d.selectedStep = step;
      d.selectedTrack = track;
      if (d.activeBank === state.activeBank) {
        const bank = d.banks[d.activeBank]!;
        const row = bank.steps[track];
        if (row) {
          row[step] = !row[step];
          nowOn = row[step];
        }
      }
    });
    this.showToast(`${getTrackShort(track)} ${getTrackLabel(track).toUpperCase()} · STEP ${pad2(step + 1)} ${nowOn ? 'ON' : 'OFF'}`, 1100);
  }

  private toggleStepCell(track: TrackId, step: number): void {
    if (!Number.isInteger(step) || step < 0 || step >= STEP_COUNT) return;
    this.store.update((d) => {
      d.selectedTrack = track;
      d.selectedStep = step;
      toggleStep(d, track, step);
    });
    const on = this.store.getState().banks[this.store.getState().activeBank]?.steps[track]?.[step] ?? false;
    this.showToast(`${getTrackShort(track)} ${getTrackLabel(track).toUpperCase()} · STEP ${pad2(step + 1)} ${on ? 'ON' : 'OFF'}`, 1100);
  }

  /** Resolve the focused step element, if any (cell copy/clear operates on it). */
  private resolveFocusedCell(): { track: TrackId; step: number; keyEl: HTMLElement | null } | null {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement)) return null;
    const cell = active.closest<HTMLElement>('[data-step-cell]');
    if (!cell) return null;
    const step = Number(cell.dataset.step);
    if (!Number.isInteger(step)) return null;
    const state = this.store.getState();
    const track = cell.classList.contains('step-key')
      ? state.selectedTrack
      : (cell.dataset.track as TrackId | undefined) ?? state.selectedTrack;
    return { track, step, keyEl: cell };
  }

  private copyFromFocus(): void {
    const cell = this.resolveFocusedCell();
    if (cell) {
      const state = this.store.getState();
      const value = state.banks[state.activeBank]?.steps[cell.track]?.[cell.step] ?? false;
      this.clipboard = { type: 'cell', track: cell.track, step: cell.step, value };
      this.showToast(`COPIED STEP ${pad2(cell.step + 1)} · ${getTrackShort(cell.track)} ${value ? 'ON' : 'OFF'}`);
      this.updateClipboardButtons();
      return;
    }
    this.copyBankToClipboard();
  }

  private copyBankToClipboard(): void {
    const state = this.store.getState();
    const bank = state.banks[state.activeBank];
    if (!bank) return;
    this.clipboard = {
      type: 'bank',
      name: bank.name,
      steps: cloneState(state).banks[state.activeBank]!.steps,
    };
    this.showToast(`COPIED BANK ${state.activeBank + 1} · ${bank.name} (${countBankHits(bank)} HITS)`);
    this.updateClipboardButtons();
  }

  private pasteFromFocus(): void {
    if (!this.clipboard) {
      this.showToast('CLIPBOARD EMPTY · COPY A STEP OR BANK FIRST');
      return;
    }
    if (this.clipboard.type === 'bank') {
      this.pasteBankFromClipboard();
      return;
    }
    const focused = this.resolveFocusedCell();
    const state = this.store.getState();
    const target = focused ?? { track: state.selectedTrack, step: state.selectedStep };
    const clip = this.clipboard;
    this.store.update((d) => {
      d.selectedTrack = target.track;
      d.selectedStep = target.step;
      const row = d.banks[d.activeBank]?.steps[target.track];
      if (row) row[target.step] = clip.value;
    });
    this.showToast(`PASTED ${clip.value ? 'ON' : 'OFF'} → STEP ${pad2(target.step + 1)} · ${getTrackShort(target.track)}`);
  }

  private pasteBankFromClipboard(): void {
    if (!this.clipboard || this.clipboard.type !== 'bank') {
      this.showToast('NO BANK ON CLIPBOARD · COPY A BANK FIRST');
      return;
    }
    const clip = this.clipboard;
    const state = this.store.getState();
    const bankIndex = state.activeBank;
    this.store.update((d) => {
      const target = d.banks[bankIndex];
      if (!target) return;
      target.steps = structuredClone(clip.steps);
    });
    this.showToast(`PASTED BANK ${bankIndex + 1} · ${state.banks[bankIndex]?.name ?? ''}`);
  }

  private clearFocusedItem(): void {
    const cell = this.resolveFocusedCell();
    if (cell) {
      const state = this.store.getState();
      if (!state.banks[state.activeBank]?.steps[cell.track]?.[cell.step]) {
        this.showToast(`STEP ${pad2(cell.step + 1)} ALREADY EMPTY`, 1000);
        return;
      }
      this.store.update((d) => {
        d.selectedTrack = cell.track;
        d.selectedStep = cell.step;
        const row = d.banks[d.activeBank]?.steps[cell.track];
        if (row) row[cell.step] = false;
      });
      this.showToast(`CLEARED STEP ${pad2(cell.step + 1)} · ${getTrackShort(cell.track)}`);
      return;
    }
    this.clearRow(this.store.getState().selectedTrack);
  }

  private clearRow(track: TrackId): void {
    const state = this.store.getState();
    const row = state.banks[state.activeBank]?.steps[track];
    if (!row || !row.some(Boolean)) {
      this.showToast(`ROW ALREADY EMPTY · ${getTrackLabel(track).toUpperCase()}`, 1200);
      return;
    }
    this.store.update((d) => {
      const target = d.banks[d.activeBank]?.steps[track];
      if (target) target.fill(false);
    });
    this.showToast(`CLEARED ROW · ${getTrackLabel(track).toUpperCase()}`);
  }

  private clearBank(): void {
    const state = this.store.getState();
    const bank = state.banks[state.activeBank];
    if (!bank) return;
    if (countBankHits(bank) === 0) {
      this.showToast(`BANK ${state.activeBank + 1} ALREADY EMPTY`, 1200);
      return;
    }
    this.store.update((d) => {
      const target = d.banks[d.activeBank];
      if (!target) return;
      for (const track of TRACK_IDS) target.steps[track].fill(false);
    });
    this.showToast(`CLEARED BANK ${state.activeBank + 1} · ${bank.name}`);
  }

  private doUndo(): void {
    if (this.store.undo()) {
      this.showToast('UNDONE');
    } else {
      this.showToast('NOTHING TO UNDO', 1100);
    }
    this.updateClipboardButtons();
  }

  private doRedo(): void {
    if (this.store.redo()) {
      this.showToast('REDONE');
    } else {
      this.showToast('NOTHING TO REDO', 1100);
    }
    this.updateClipboardButtons();
  }

  private updateClipboardButtons(): void {
    const undoBtn = this.root.querySelector<HTMLButtonElement>('#undo-btn');
    const redoBtn = this.root.querySelector<HTMLButtonElement>('#redo-btn');
    const pasteBtn = this.root.querySelector<HTMLButtonElement>('#paste-bank-btn');
    if (undoBtn) undoBtn.disabled = !this.store.canUndo();
    if (redoBtn) redoBtn.disabled = !this.store.canRedo();
    if (pasteBtn) pasteBtn.disabled = !this.clipboard || this.clipboard.type !== 'bank';
  }

  /* ------------------------------------------------------------------------ */
  /*                           Context menu actions                           */
  /* ------------------------------------------------------------------------ */

  private hideContextMenu(): void {
    this.contextMenu.hidden = true;
    this.contextMenu.innerHTML = '';
  }

  private showContextMenu(clientX: number, clientY: number, items: ContextItem[]): void {
    const menu = this.contextMenu;
    menu.innerHTML = '';
    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `context-item${item.danger ? ' context-item--danger' : ''}`;
      btn.setAttribute('role', 'menuitem');
      btn.disabled = item.disabled === true;
      const label = document.createElement('span');
      label.className = 'context-item-label';
      label.textContent = item.label;
      btn.appendChild(label);
      if (item.hint) {
        const hint = document.createElement('span');
        hint.className = 'context-item-hint';
        hint.textContent = item.hint;
        btn.appendChild(hint);
      }
      btn.addEventListener('click', () => {
        this.hideContextMenu();
        item.action();
      });
      menu.appendChild(btn);
    }
    menu.hidden = false;
    const rect = menu.getBoundingClientRect();
    const maxX = window.innerWidth - rect.width - 8;
    const maxY = window.innerHeight - rect.height - 8;
    menu.style.left = `${Math.max(8, Math.min(clientX, maxX))}px`;
    menu.style.top = `${Math.max(8, Math.min(clientY, maxY))}px`;
    const first = menu.querySelector<HTMLButtonElement>('.context-item:not(:disabled)');
    first?.focus({ preventScroll: true });
  }

  private showVoiceContext(track: TrackId, x: number, y: number): void {
    const state = this.store.getState();
    const voice = isVoice(track);
    const label = getTrackLabel(track);
    const items: ContextItem[] = [];
    if (voice) {
      items.push({ label: `Audition ${label}`, hint: 'ONE-SHOT', action: () => this.selectTrack(track, true) });
      const channel = state.channels[track as VoiceId];
      items.push({
        label: `${channel.mute ? 'Unmute' : 'Mute'} ${label}`,
        hint: 'M',
        action: () => this.toggleMute(track as VoiceId),
      });
      items.push({
        label: `${channel.solo ? 'Unsolo' : 'Solo'} ${label}`,
        hint: 'S',
        action: () => this.toggleSolo(track as VoiceId),
      });
    }
    items.push({
      label: `Select & edit ${label} row`,
      action: () => {
        this.selectTrack(track, false);
      },
    });
    items.push({
      label: `Clear ${label} row in bank ${state.activeBank + 1}`,
      hint: 'ROW',
      danger: true,
      action: () => this.clearRow(track),
    });
    this.showContextMenu(x, y, items);
  }

  private showStepContext(track: TrackId, step: number, x: number, y: number): void {
    const state = this.store.getState();
    const row = state.banks[state.activeBank]?.steps[track];
    const value = row?.[step] ?? false;
    const label = getTrackLabel(track);
    const items: ContextItem[] = [
      {
        label: `${value ? 'Clear' : 'Set'} step ${pad2(step + 1)} · ${getTrackShort(track)}`,
        hint: 'TOGGLE',
        action: () => this.toggleStepCell(track, step),
      },
      {
        label: `Copy step ${pad2(step + 1)}`,
        hint: '⌘C',
        action: () => {
          this.clipboard = { type: 'cell', track, step, value };
          this.showToast(`COPIED STEP ${pad2(step + 1)} · ${getTrackShort(track)} ${value ? 'ON' : 'OFF'}`);
          this.updateClipboardButtons();
        },
      },
      {
        label: `Paste ${value ? 'into' : 'onto'} step ${pad2(step + 1)}`,
        hint: '⌘V',
        disabled: !this.clipboard || this.clipboard.type !== 'cell',
        action: () => {
          if (!this.clipboard || this.clipboard.type !== 'cell') return;
          const clip = this.clipboard;
          this.store.update((d) => {
            d.selectedTrack = track;
            d.selectedStep = step;
            const target = d.banks[d.activeBank]?.steps[track];
            if (target) target[step] = clip.value;
          });
          this.showToast(`PASTED ${clip.value ? 'ON' : 'OFF'} → STEP ${pad2(step + 1)} · ${getTrackShort(track)}`);
        },
      },
    ];
    if (isVoice(track)) {
      items.push({ label: `Audition ${label}`, action: () => this.selectTrack(track, true) });
    }
    items.push(
      {
        label: `Clear ${label} row`,
        hint: 'ROW',
        danger: true,
        action: () => this.clearRow(track),
      },
      {
        label: `Clear bank ${state.activeBank + 1}`,
        hint: '⌘⌫',
        danger: true,
        action: () => this.clearBank(),
      },
    );
    this.showContextMenu(x, y, items);
  }

  /* ------------------------------------------------------------------------ */
  /*                       Export / import / tap tempo                        */
  /* ------------------------------------------------------------------------ */

  private exportJson(): void {
    const json = serializeExport(this.store.getState());
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = exportFilename();
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    this.showToast('EXPORTED PATTERN JSON');
  }

  private triggerImport(): void {
    this.importFile.value = '';
    this.importFile.click();
  }

  private async handleImportSelection(): Promise<void> {
    const file = this.importFile.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const result = parseImport(text);
      if (!result.ok) {
        this.showToast(`IMPORT REJECTED · ${result.error}`, 3200);
        return;
      }
      const view = this.store.getState().view;
      const imported = result.state;
      imported.view = view;
      this.store.update((d) => {
        const currentView = d.view;
        Object.assign(d, imported);
        d.view = currentView;
      });
      this.scheduler.syncBank(imported.activeBank);
      this.showToast(`IMPORTED · ${file.name} · ${imported.banks.reduce((n, b) => n + countBankHits(b), 0)} HITS`, 2200);
    } catch {
      this.showToast('IMPORT FAILED · COULD NOT READ FILE', 2400);
    } finally {
      this.importFile.value = '';
    }
  }

  private tapTempo(): void {
    const now = performance.now();
    this.tapTimes = this.tapTimes.filter((t) => now - t < 2200);
    this.tapTimes.push(now);
    if (this.tapTimes.length > 6) this.tapTimes.shift();
    if (this.tapTimes.length < 2) {
      this.showToast('TAP TEMPO · KEEP TAPPING', 1000);
      return;
    }
    let sum = 0;
    for (let i = 1; i < this.tapTimes.length; i++) sum += this.tapTimes[i]! - this.tapTimes[i - 1]!;
    const avg = sum / (this.tapTimes.length - 1);
    if (avg <= 0) return;
    const bpm = Math.round(Math.min(240, Math.max(40, 60000 / avg)));
    this.store.update((d) => {
      d.bpm = bpm;
    }, { undoable: true, coalesce: 'tap-tempo' });
    this.showToast(`TAP TEMPO · ${bpm} BPM · ${this.tapTimes.length} TAPS`, 1300);
  }

  /* ------------------------------------------------------------------------ */
  /*                        Audio samples & status bar                         */
  /* ------------------------------------------------------------------------ */

  private async initSamples(): Promise<void> {
    try {
      await this.audio.loadSamples();
    } catch (error) {
      this.audio.sampleStatus = 'error';
      this.audio.sampleError = error instanceof Error ? error.message : String(error);
    }
    this.updateAudioStatus();
    if (this.audio.sampleStatus === 'ready') {
      // Samples decoded; status text is enough — avoid covering the boot toast.
    } else {
      this.showToast(
        `SAMPLE ENGINE · ${this.audio.loadedSamples}/${this.audio.totalSamples} LOADED${this.audio.sampleError ? ' · ' + this.audio.sampleError : ''}`,
        3000,
      );
    }
  }

  private updateAudioStatus(): void {
    const status = this.audio.sampleStatus;
    let text: string;
    if (status === 'ready') {
      text = `AUDIO · ${this.audio.loadedSamples}/${this.audio.totalSamples} CC0 SAMPLES · ${this.audio.isUnlocked() ? 'ENGINE LIVE' : 'CLICK PLAY TO ARM'}`;
    } else if (status === 'loading') {
      text = `AUDIO ENGINE · LOADING SAMPLES ${this.audio.loadedSamples}/${this.audio.totalSamples}`;
    } else if (status === 'error') {
      text = `AUDIO · ${this.audio.loadedSamples}/${this.audio.totalSamples} SAMPLES${this.audio.sampleError ? ' · ' + this.audio.sampleError : ''}`;
    } else {
      text = 'AUDIO ENGINE · LOADING SAMPLES';
    }
    this.audioStatus.textContent = text;
    this.audioStatus.classList.toggle('is-error', status === 'error');
    this.audioStatus.classList.toggle('is-live', status === 'ready' && this.audio.isUnlocked());
  }

  private showToast(message: string, duration = 1800): void {
    this.statusText.textContent = message;
    this.announcer.textContent = message;
    this.statusText.title = message;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.statusLed.classList.remove('is-pulsing');
    // Force reflow so the pulse animation restarts for every confirmation.
    void this.statusLed.offsetWidth;
    this.statusLed.classList.add('is-pulsing');
    this.toastTimer = window.setTimeout(() => {
      this.statusLed.classList.remove('is-pulsing');
      this.statusText.textContent = 'SYSTEM READY · AUTO-SAVED LOCALLY';
      this.toastTimer = null;
    }, duration);
  }

  /* ------------------------------------------------------------------------ */
  /*                        Store subscription & sync                         */
  /* ------------------------------------------------------------------------ */

  private onStateChange(state: AppState, previous: AppState): void {
    if (previous.activeBank !== state.activeBank && this.scheduler.isRunning()) {
      this.scheduler.syncBank(state.activeBank);
    }
    this.syncAll(state);
    this.audio.setState(state);
    const saved = saveToStorage(window.localStorage, state);
    if (!saved) {
      // localStorage may be blocked or full; keep running without nagging.
    }
  }

  private syncAll(state: AppState): void {
    this.updateViewTabs(state);
    this.updateControlsFromState(state);
    this.updateVoiceTiles(state);
    this.updateConsoleSteps(state);
    this.updateBankButtons(state);
    this.updatePatternControls(state);
    this.updateMonitor(state);
    this.updateGridRows(state);
    this.updateClipboardButtons();
    this.updateTransportUI();
  }

  private updateViewTabs(state: AppState): void {
    const consoleOn = state.view === 'console';
    this.consoleView.hidden = !consoleOn;
    this.gridView.hidden = consoleOn;
    this.tabConsole.classList.toggle('is-active', consoleOn);
    this.tabGrid.classList.toggle('is-active', !consoleOn);
    this.tabConsole.setAttribute('aria-selected', String(consoleOn));
    this.tabGrid.setAttribute('aria-selected', String(!consoleOn));
    this.tabConsole.tabIndex = consoleOn ? 0 : -1;
    this.tabGrid.tabIndex = consoleOn ? -1 : 0;
    const chassis = this.root.querySelector<HTMLElement>('#chassis');
    if (chassis) chassis.dataset.view = state.view;
  }

  private updateControlsFromState(state: AppState): void {
    for (const knob of this.tempoKnobs) knob.setValue(state.bpm);
    for (const knob of this.swingKnobs) knob.setValue(state.swing);
    for (const knob of this.accentKnobs) knob.setValue(state.accentLevel);
    for (const knob of this.masterKnobs) knob.setValue(state.masterLevel);
    const tempoDigits = String(Math.round(state.bpm)).padStart(3, '0');
    this.tempoDisplay.setValue(tempoDigits);
    this.gridTempoDisplay.setValue(tempoDigits);
  }

  private updateVoiceTiles(state: AppState): void {
    const bank = state.banks[state.activeBank];
    if (!bank) return;
    for (const tile of this.tiles) {
      const track = tile.track;
      const voice = isVoice(track);
      const row = bank.steps[track] ?? [];
      const hasHits = row.some(Boolean);
      const selected = state.selectedTrack === track;
      const channel = voice ? state.channels[track] : null;
      const muted = channel?.mute === true;
      const solo = channel?.solo === true;
      const silenced = voice ? !effectiveVoiceAudible(state, track) : false;
      tile.el.classList.toggle('is-selected', selected);
      tile.el.classList.toggle('has-steps', hasHits);
      tile.el.classList.toggle('is-muted', muted);
      tile.el.classList.toggle('is-solo', solo);
      tile.el.classList.toggle('is-silenced', silenced);
      tile.el.setAttribute('aria-pressed', String(selected));
      const label = getTrackLabel(track);
      const key = voice
        ? VOICES.find((v) => v.id === track)?.key ?? ''
        : ACCENT_META.key;
      tile.el.title = `${label} · ${hasHits ? row.filter(Boolean).length + ' hits' : 'empty'} · key ${key}`;

      let badgeHtml = '';
      if (voice) {
        if (muted) badgeHtml += '<span class="badge badge--mute">M</span>';
        if (solo) badgeHtml += '<span class="badge badge--solo">S</span>';
      } else {
        badgeHtml = `<span class="badge badge--bus">${Math.round(state.accentLevel)}%</span>`;
      }
      if (tile.badgesEl.dataset.html !== badgeHtml) {
        tile.badgesEl.innerHTML = badgeHtml;
        tile.badgesEl.dataset.html = badgeHtml;
      }
      for (let i = 0; i < tile.activityEls.length; i++) {
        const dot = tile.activityEls[i]!;
        dot.classList.toggle('is-on', row[i] === true);
        dot.classList.toggle('is-out', i >= state.stepLength);
      }
    }
  }

  private updateConsoleSteps(state: AppState): void {
    const bank = state.banks[state.activeBank];
    if (!bank) return;
    const track = state.selectedTrack;
    const row = bank.steps[track] ?? [];
    let hits = 0;
    for (let i = 0; i < STEP_COUNT; i++) {
      const on = row[i] === true;
      if (on && i < state.stepLength) hits++;
      const btn = this.consoleStepBtns[i];
      if (btn) {
        btn.classList.toggle('is-on', on);
        btn.classList.toggle('is-out', i >= state.stepLength);
        btn.classList.toggle('is-selected-cell', state.selectedStep === i);
        btn.setAttribute('aria-pressed', String(on));
        btn.setAttribute('aria-label', `${getTrackLabel(track)} step ${i + 1} ${on ? 'on' : 'off'}`);
        btn.dataset.track = track;
      }
      const r = this.consoleRulerEls[i];
      if (r) {
        r.classList.toggle('is-on', on && i < state.stepLength);
        r.classList.toggle('is-out', i >= state.stepLength);
      }
    }
    for (let b = 0; b < this.consoleBeatCells.length; b++) {
      this.consoleBeatCells[b]?.classList.toggle('is-out', b * 4 >= state.stepLength);
    }

    const short = getTrackShort(track);
    const label = getTrackLabel(track);
    const setText = (selector: string, text: string): void => {
      const el = this.root.querySelector<HTMLElement>(selector);
      if (el) el.textContent = text;
    };
    setText('#channel-short', short);
    setText('#channel-name', label.toUpperCase());
    setText('#seq-bank-name', bank.name);
    setText('#seq-step-count', `${pad2(hits)} / ${pad2(state.stepLength)}`);
    setText('#seq-length', `${state.stepLength} STEPS`);
    const plate = this.root.querySelector<HTMLElement>('.channel-plate');
    plate?.classList.toggle('is-accent', !isVoice(track));
  }

  private updateBankButtons(state: AppState): void {
    for (const btn of this.qa<HTMLButtonElement>('.bank-btn')) {
      const index = Number(btn.dataset.bank);
      const bank = state.banks[index];
      if (!bank) continue;
      const active = state.activeBank === index;
      const hits = countBankHits(bank);
      btn.classList.toggle('is-active', active);
      btn.classList.toggle('is-empty', hits === 0);
      btn.setAttribute('aria-pressed', String(active));
      btn.setAttribute('aria-label', `Pattern bank ${index + 1}: ${bank.name}, ${hits} hits${active ? ', active' : ''}`);
      const nameEl = btn.querySelector<HTMLElement>('.bank-name');
      const countEl = btn.querySelector<HTMLElement>('.bank-count');
      if (nameEl) nameEl.textContent = bank.name;
      if (countEl) countEl.textContent = `${hits} HIT${hits === 1 ? '' : 'S'}`;
      const lit = hits === 0 ? 0 : Math.max(1, Math.min(8, Math.round((hits / 48) * 8)));
      const segs = btn.querySelectorAll<HTMLElement>('.bank-meter i');
      segs.forEach((seg, i) => seg.classList.toggle('is-on', i < lit));
    }
  }

  private updatePatternControls(state: AppState): void {
    for (const btn of this.qa<HTMLButtonElement>('#chain-btn, #g-chain-btn')) {
      btn.classList.toggle('is-active', state.chain);
      btn.setAttribute('aria-pressed', String(state.chain));
      btn.classList.toggle('is-on', state.chain);
    }
    for (const btn of this.qa<HTMLButtonElement>('.seg-btn[data-length]')) {
      const len = Number(btn.dataset.length);
      const active = len === state.stepLength;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }

  private updateMonitor(state: AppState): void {
    const bank = state.banks[state.activeBank];
    if (!bank) return;
    const track = state.selectedTrack;
    const voice = isVoice(track);
    const row = bank.steps[track] ?? [];
    let hits = 0;
    for (let i = 0; i < state.stepLength; i++) if (row[i]) hits++;
    const setText = (selector: string, text: string): void => {
      const el = this.root.querySelector<HTMLElement>(selector);
      if (el) el.textContent = text;
    };
    setText('#oled-short', getTrackShort(track));
    setText('#oled-name', getTrackLabel(track).toUpperCase());
    setText('#oled-hits', `${pad2(hits)} / ${pad2(state.stepLength)}`);

    const statusEl = this.root.querySelector<HTMLElement>('#oled-status');
    if (voice) {
      const channel = state.channels[track];
      setText('#oled-tune', formatTune(channel.tune, ' st'));
      setText('#oled-level', `${Math.round(channel.level)}%`);
      const audible = effectiveVoiceAudible(state, track);
      const status = audible ? (channel.solo ? 'SOLO' : 'LIVE') : channel.mute ? 'MUTED' : 'SILENCED';
      if (statusEl) {
        statusEl.textContent = status;
        statusEl.classList.toggle('is-warn', !audible);
      }
    } else {
      setText('#oled-tune', 'ACCENT BUS');
      setText('#oled-level', `${Math.round(state.accentLevel)}%`);
      if (statusEl) {
        statusEl.textContent = 'ARMED';
        statusEl.classList.remove('is-warn');
      }
    }
    const monitorPlate = this.root.querySelector<HTMLElement>('.oled-title');
    monitorPlate?.classList.toggle('is-accent', !voice);
    const monitorTitle = this.root.querySelector<HTMLElement>('#oled-short');
    monitorTitle?.classList.toggle('is-accent', !voice);
  }

  private updateGridRows(state: AppState): void {
    const bank = state.banks[state.activeBank];
    if (!bank) return;
    for (const track of TRACK_IDS) {
      const refs = this.gridRows.get(track);
      if (!refs) continue;
      const voice = isVoice(track);
      const row = bank.steps[track] ?? [];
      const selected = state.selectedTrack === track;
      const audible = voice ? effectiveVoiceAudible(state, track) : true;
      const hasHits = row.some(Boolean);
      refs.row.classList.toggle('is-selected', selected);
      refs.row.classList.toggle('is-silenced', voice && !audible);
      refs.row.classList.toggle('has-steps', hasHits);
      refs.trackBtn.classList.toggle('is-selected', selected);
      refs.trackBtn.classList.toggle('has-steps', hasHits);
      refs.trackBtn.setAttribute('aria-pressed', String(selected));
      if (voice) {
        const channel = state.channels[track];
        refs.trackBtn.classList.toggle('is-muted', channel.mute);
        refs.trackBtn.classList.toggle('is-solo', channel.solo);
        refs.levelFader.setValue(channel.level);
        refs.tuneFader?.setValue(channel.tune);
        if (refs.muteBtn) {
          refs.muteBtn.classList.toggle('is-active', channel.mute);
          refs.muteBtn.setAttribute('aria-pressed', String(channel.mute));
        }
        if (refs.soloBtn) {
          refs.soloBtn.classList.toggle('is-active', channel.solo);
          refs.soloBtn.setAttribute('aria-pressed', String(channel.solo));
        }
      } else {
        refs.levelFader.setValue(state.accentLevel);
      }
      for (let i = 0; i < refs.stepBtns.length; i++) {
        const btn = refs.stepBtns[i]!;
        const on = row[i] === true;
        btn.classList.toggle('is-on', on);
        btn.classList.toggle('is-out', i >= state.stepLength);
        btn.classList.toggle('is-selected-cell', selected && state.selectedStep === i);
        btn.setAttribute('aria-pressed', String(on));
      }
    }
  }

  private updateTransportUI(): void {
    const state = this.store.getState();
    const setPlayButton = (btnSel: string, iconSel: string, labelSel: string): void => {
      const btn = this.root.querySelector<HTMLButtonElement>(btnSel);
      if (!btn) return;
      const icon = this.root.querySelector<HTMLElement>(iconSel);
      const label = this.root.querySelector<HTMLElement>(labelSel);
      btn.classList.toggle('is-playing', this.playing);
      btn.classList.toggle('is-paused', this.paused);
      const led = btn.querySelector<HTMLElement>('.hw-btn-led');
      led?.classList.toggle('is-lit', this.playing);
      led?.classList.toggle('is-paused', this.paused);
      if (icon) icon.innerHTML = this.playing ? ICONS.pause : ICONS.play;
      const text = this.playing ? 'PAUSE' : this.paused ? 'RESUME' : 'PLAY';
      if (label) label.textContent = text;
      btn.setAttribute('aria-label', this.playing ? 'Pause' : this.paused ? 'Resume' : 'Play');
      btn.title = `${this.playing ? 'Pause' : this.paused ? 'Resume' : 'Play'} (Space)`;
    };
    setPlayButton('#play-btn', '#play-icon', '#play-label');
    setPlayButton('#g-play-btn', '#g-play-icon', '#g-play-label');
    void state;
    this.applyPlayheadUI();
  }

  /* ------------------------------------------------------------------------ */
  /*                           Transport & animation                          */
  /* ------------------------------------------------------------------------ */

  private async togglePlay(): Promise<void> {
    if (this.playing) {
      this.pauseTransport();
      return;
    }
    try {
      const ctx = this.audio.ensureContext();
      if (ctx.state !== 'running') await ctx.resume();
      if (ctx.state !== 'running') {
        this.showToast('AUDIO CONTEXT BLOCKED · CLICK PLAY AGAIN', 1800);
        return;
      }
    } catch {
      this.showToast('WEB AUDIO UNAVAILABLE IN THIS BROWSER', 2200);
      return;
    }
    this.updateAudioStatus();
    this.startTransport();
  }

  private startTransport(): void {
    if (this.playing) return;
    const fromStep = this.paused ? this.resumeStep : 0;
    this.visualQueue = [];
    this.pendingPulses = [];
    this.resetPulses();
    this.playing = true;
    this.paused = false;
    this.currentStep = -1;
    this.scheduler.syncBank(this.store.getState().activeBank);
    this.scheduler.start(fromStep, this.audio.currentTime + 0.06);
    this.updateTransportUI();
    this.ensureLoop();
  }

  private pauseTransport(): void {
    if (!this.playing) return;
    const state = this.store.getState();
    const last = this.currentStep;
    this.resumeStep = last >= 0 ? (last + 1) % state.stepLength : 0;
    this.playing = false;
    this.paused = true;
    this.currentStep = -1;
    this.scheduler.stop();
    this.audio.panic();
    this.visualQueue = [];
    this.pendingPulses = [];
    this.resetPulses();
    this.updateTransportUI();
    this.showToast(`PAUSED · NEXT STEP ${pad2(this.resumeStep + 1)}`, 1500);
  }

  private stopReset(): void {
    const wasActive = this.playing || this.paused || this.currentStep >= 0;
    this.scheduler.stop();
    this.audio.panic();
    this.playing = false;
    this.paused = false;
    this.resumeStep = 0;
    this.currentStep = -1;
    this.visualQueue = [];
    this.pendingPulses = [];
    this.resetPulses();
    this.updateTransportUI();
    if (wasActive) this.showToast('STOPPED · RESET TO STEP 01', 1400);
  }

  private resetPulses(): void {
    for (const track of TRACK_IDS) {
      this.pulseLevels[track] = 0;
      this.applyPulse(track, 0);
    }
  }

  private applyPulse(track: TrackId, value: number): void {
    const els = this.pulseEls.get(track);
    if (!els) return;
    const clamped = Math.max(0, Math.min(1, value));
    const text = clamped.toFixed(3);
    for (const el of els) {
      el.style.setProperty('--pulse', text);
      el.classList.toggle('is-pulsing', clamped > 0.035);
    }
  }

  private applyPlayheadUI(): void {
    const state = this.store.getState();
    const active = this.playing && this.currentStep >= 0;
    for (const btn of this.consoleStepBtns) {
      btn.classList.toggle('is-playhead', active && Number(btn.dataset.step) === this.currentStep);
    }
    for (const refs of this.gridRows.values()) {
      for (const btn of refs.stepBtns) {
        btn.classList.toggle('is-playhead', active && Number(btn.dataset.step) === this.currentStep);
      }
    }
    for (const tile of this.tiles) {
      for (let i = 0; i < tile.activityEls.length; i++) {
        tile.activityEls[i]!.classList.toggle('is-scan', active && i === this.currentStep);
      }
    }

    const setText = (selector: string, text: string): void => {
      const el = this.root.querySelector<HTMLElement>(selector);
      if (el && el.textContent !== text) el.textContent = text;
    };
    setText('#vfd-mode', this.playing ? 'RUN' : this.paused ? 'HOLD' : 'READY');
    setText('#vfd-bank', `B${state.activeBank + 1}`);
    setText(
      '#vfd-step',
      this.playing && this.currentStep >= 0
        ? pad2(this.currentStep + 1)
        : this.paused
          ? pad2(this.resumeStep + 1)
          : '--',
    );
    setText(
      '#transport-state-text',
      this.playing && this.currentStep >= 0
        ? `PLAYING · ${pad2(this.currentStep + 1)} / ${pad2(state.stepLength)}`
        : this.paused
          ? `PAUSED · NEXT ${pad2(this.resumeStep + 1)}`
          : 'STOPPED · READY AT 01',
    );
    setText(
      '#g-transport-state',
      this.playing && this.currentStep >= 0
        ? `RUN ${pad2(this.currentStep + 1)}`
        : this.paused
          ? 'HOLD'
          : 'STOP',
    );
    const clockLed = this.root.querySelector<HTMLElement>('#clock-led');
    clockLed?.classList.toggle('is-on', this.playing);
    clockLed?.classList.toggle('is-paused', this.paused);
  }

  private ensureLoop(): void {
    if (this.rafId) return;
    this.lastFrame = performance.now();
    this.rafId = requestAnimationFrame(this.frameHandle);
  }

  private frame(timestamp: number): void {
    this.rafId = 0;
    const dt = Math.min(0.06, Math.max(0, (timestamp - this.lastFrame) / 1000));
    this.lastFrame = timestamp;
    let active = false;

    // Advance the visual playhead in sync with the audio clock.
    const nowTime = this.audio.currentTime;
    let stepChanged = false;
    while (this.visualQueue.length > 0 && this.visualQueue[0]!.time <= nowTime) {
      const ev = this.visualQueue.shift()!;
      if (this.playing) {
        const state = this.store.getState();
        if (state.activeBank !== ev.bank) {
          this.store.update((d) => {
            d.activeBank = ev.bank;
          }, { undoable: false });
        }
        if (this.currentStep !== ev.step) {
          this.currentStep = ev.step;
          stepChanged = true;
        }
      }
    }

    // Fire trigger LEDs for hits whose audio time has arrived.
    while (this.pendingPulses.length > 0 && this.pendingPulses[0]!.time <= nowTime) {
      const p = this.pendingPulses.shift()!;
      this.pulseLevels[p.track] = 1;
    }

    for (const track of TRACK_IDS) {
      const cur = this.pulseLevels[track] ?? 0;
      if (cur <= 0) continue;
      const next = this.reducedMotion
        ? Math.max(0, cur - dt * 10)
        : cur * Math.exp(-dt * 5.4);
      const value = next < 0.015 ? 0 : next;
      this.pulseLevels[track] = value;
      this.applyPulse(track, value);
      if (value > 0) active = true;
    }
    if (stepChanged) this.applyPlayheadUI();

    // Meter / VU refresh. Decay continues until settled, then the loop stops.
    const meter = this.audio.readMeter();
    this.lastMeterUi = meter;
    this.vuConsole.draw(meter, dt);
    this.vuGrid.draw(meter, dt);
    if (meter > 0.0035 || !this.vuConsole.isSettled() || !this.vuGrid.isSettled()) {
      active = true;
    }
    const vuDb = this.root.querySelector<HTMLElement>('#vu-db');
    if (vuDb) {
      const text = meter < 0.002 ? '-∞ dB' : `${(20 * Math.log10(Math.max(meter, 0.001))).toFixed(1)} dB`;
      if (vuDb.textContent !== text) vuDb.textContent = text;
    }

    if (this.playing) active = true;
    if (active) {
      this.rafId = requestAnimationFrame(this.frameHandle);
    }
  }
}
