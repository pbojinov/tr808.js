export function clampValue(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function roundValue(value: number, step: number): number {
  const decimals = step < 0.1 ? 3 : step < 1 ? 2 : 0;
  return Number(value.toFixed(decimals));
}

/* -------------------------------------------------------------------------- */
/*                                   Knobs                                    */
/* -------------------------------------------------------------------------- */

export type KnobSize = 'sm' | 'md' | 'lg' | 'hero';

export interface KnobOptions {
  id?: string;
  label: string;
  ariaLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  defaultValue?: number;
  bipolar?: boolean;
  size?: KnobSize;
  accent?: string;
  format?: (value: number) => string;
  hint?: string;
  onChange: (value: number, meta: { reset: boolean }) => void;
}

const KNOB_CX = 60;
const KNOB_CY = 60;

function polar(cx: number, cy: number, r: number, degFromTop: number): [number, number] {
  const rad = ((degFromTop - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function arcPath(r: number, startDeg: number, endDeg: number): string {
  if (Math.abs(endDeg - startDeg) < 0.01) return '';
  const [sx, sy] = polar(KNOB_CX, KNOB_CY, r, startDeg);
  const [ex, ey] = polar(KNOB_CX, KNOB_CY, r, endDeg);
  const large = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  return `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
}

export class Knob {
  readonly el: HTMLElement;
  private readonly svg: SVGSVGElement;
  private readonly rotor: SVGGElement;
  private readonly arc: SVGPathElement;
  private readonly readout: HTMLElement;
  private readonly opts: KnobOptions;
  private value: number;
  private drag: {
    pointerId: number;
    startX: number;
    startY: number;
    startValue: number;
  } | null = null;

  constructor(options: KnobOptions) {
    this.opts = options;
    this.value = options.value;
    const size = options.size ?? 'md';
    const format = options.format ?? ((v: number) => String(Math.round(v)));
    const accent = options.accent ?? '#ff6a2b';

    const el = document.createElement('div');
    el.className = `knob-control knob--${size}`;
    el.style.setProperty('--knob-accent', accent);
    if (options.id) el.dataset.controlId = options.id;

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 120 120');
    svg.setAttribute('class', 'knob-svg');
    svg.setAttribute('role', 'slider');
    svg.setAttribute('tabindex', '0');
    svg.setAttribute('aria-label', options.ariaLabel);
    svg.setAttribute('aria-valuemin', String(options.min));
    svg.setAttribute('aria-valuemax', String(options.max));
    if (options.hint) svg.dataset.hint = options.hint;

    const build = (tag: string, attrs: Record<string, string>): SVGElement => {
      const node = document.createElementNS(svgNS, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
      return node;
    };

    // Outer shadow / scale bed.
    svg.appendChild(build('circle', { cx: '60', cy: '60', r: '57', class: 'knob-well' }));
    svg.appendChild(build('circle', { cx: '60', cy: '60', r: '50', class: 'knob-scale-bed' }));

    // Graduated scale ticks: 21 ticks, major every 5th and at the center.
    const ticks = build('g', { class: 'knob-ticks' });
    for (let i = 0; i <= 20; i++) {
      const deg = -135 + (270 * i) / 20;
      const major = i % 5 === 0;
      const r1 = major ? 53.2 : 54.6;
      const r2 = 57;
      const [x1, y1] = polar(KNOB_CX, KNOB_CY, r1, deg);
      const [x2, y2] = polar(KNOB_CX, KNOB_CY, r2, deg);
      ticks.appendChild(
        build('line', {
          x1: x1.toFixed(2),
          y1: y1.toFixed(2),
          x2: x2.toFixed(2),
          y2: y2.toFixed(2),
          class: major ? 'knob-tick knob-tick--major' : 'knob-tick',
        }),
      );
    }
    svg.appendChild(ticks);

    // Value arc track + live arc.
    svg.appendChild(
      build('path', {
        d: arcPath(50.5, -135, 135),
        class: 'knob-arc-bg',
        'stroke-linecap': 'round',
      }),
    );
    const arc = build('path', {
      d: '',
      class: 'knob-arc-value',
      'stroke-linecap': 'round',
    }) as SVGPathElement;
    svg.appendChild(arc);

    // Bezel and rotating assembly.
    svg.appendChild(build('circle', { cx: '60', cy: '60', r: '41.5', class: 'knob-bezel' }));
    svg.appendChild(build('circle', { cx: '60', cy: '60', r: '38.5', class: 'knob-bezel-groove' }));

    const rotor = build('g', { class: 'knob-rotor' }) as SVGGElement;
    rotor.appendChild(build('circle', { cx: '60', cy: '60', r: '36', class: 'knob-body' }));

    // Fluted knurling around the grip.
    const knurl = build('g', { class: 'knob-knurl' });
    const fluteCount = 54;
    for (let i = 0; i < fluteCount; i++) {
      const deg = (360 * i) / fluteCount;
      const [x1, y1] = polar(KNOB_CX, KNOB_CY, 31.2, deg);
      const [x2, y2] = polar(KNOB_CX, KNOB_CY, 36.4, deg);
      knurl.appendChild(
        build('line', {
          x1: x1.toFixed(2),
          y1: y1.toFixed(2),
          x2: x2.toFixed(2),
          y2: y2.toFixed(2),
          class: 'knob-flute',
        }),
      );
      const [hx1, hy1] = polar(KNOB_CX, KNOB_CY, 31.6, deg + 2.4);
      const [hx2, hy2] = polar(KNOB_CX, KNOB_CY, 35.8, deg + 2.4);
      knurl.appendChild(
        build('line', {
          x1: hx1.toFixed(2),
          y1: hy1.toFixed(2),
          x2: hx2.toFixed(2),
          y2: hy2.toFixed(2),
          class: 'knob-flute-glow',
        }),
      );
    }
    rotor.appendChild(knurl);

    // Top face dish and colored cap.
    rotor.appendChild(build('circle', { cx: '60', cy: '60', r: '29.5', class: 'knob-face' }));
    rotor.appendChild(build('circle', { cx: '60', cy: '60', r: '17', class: 'knob-cap-ring' }));
    rotor.appendChild(build('circle', { cx: '60', cy: '60', r: '14.2', class: 'knob-cap' }));
    rotor.appendChild(build('ellipse', { cx: '56', cy: '54', rx: '8.2', ry: '5', class: 'knob-cap-shine' }));
    // Indicator notch pointing up.
    rotor.appendChild(build('path', { d: 'M 60 21.5 L 62.6 31 L 60 29.2 L 57.4 31 Z', class: 'knob-indicator' }));
    rotor.appendChild(build('line', { x1: '60', y1: '24', x2: '60', y2: '28', class: 'knob-indicator-core' }));
    svg.appendChild(rotor);

    const caption = document.createElement('div');
    caption.className = 'knob-caption';
    const label = document.createElement('span');
    label.className = 'knob-label';
    label.textContent = options.label;
    const readout = document.createElement('span');
    readout.className = 'knob-readout';
    readout.textContent = format(this.value);
    caption.append(label, readout);

    el.append(svg, caption);
    this.el = el;
    this.svg = svg;
    this.rotor = rotor;
    this.arc = arc;
    this.readout = readout;

    this.bindPointer();
    this.bindKeyboard();
    this.render();
  }

  getValue(): number {
    return this.value;
  }

  setValue(value: number): void {
    const next = clampValue(value, this.opts.min, this.opts.max);
    if (next === this.value) return;
    this.value = next;
    this.render();
  }

  private format(value: number): string {
    if (this.opts.format) return this.opts.format(value);
    return Number.isInteger(value) ? String(value) : value.toFixed(1);
  }

  private render(): void {
    const { min, max, bipolar } = this.opts;
    const frac = max === min ? 0 : (this.value - min) / (max - min);
    const angle = -135 + 270 * frac;
    this.rotor.setAttribute('transform', `rotate(${angle.toFixed(2)} 60 60)`);

    if (bipolar) {
      const zeroFrac = (0 - min) / (max - min);
      const start = -135 + 270 * Math.min(zeroFrac, frac);
      const end = -135 + 270 * Math.max(zeroFrac, frac);
      this.arc.setAttribute('d', arcPath(50.5, start, end));
    } else {
      this.arc.setAttribute('d', arcPath(50.5, -135, angle));
    }

    const text = this.format(this.value);
    this.readout.textContent = text;
    this.svg.setAttribute('aria-valuenow', String(Number(this.value.toFixed(3))));
    this.svg.setAttribute('aria-valuetext', `${this.opts.label} ${text}`);
  }

  private applyFromClient(delta: number, shift: boolean, startValue: number): void {
    const { min, max, step } = this.opts;
    const precision = shift ? step / 10 : step;
    const sensitivity = this.opts.size === 'hero' ? 240 : this.opts.size === 'sm' ? 130 : 160;
    const raw = startValue + (delta / sensitivity) * (max - min);
    const snapped = clampValue(Math.round(raw / precision) * precision, min, max);
    const next = Number(snapped.toFixed(4));
    if (next === this.value) return;
    this.value = next;
    this.render();
    this.opts.onChange(next, { reset: false });
  }

  private bindPointer(): void {
    const svg = this.svg;
    svg.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      svg.focus({ preventScroll: true });
      svg.setPointerCapture(event.pointerId);
      this.drag = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startValue: this.value,
      };
      svg.classList.add('is-dragging');
    });
    svg.addEventListener('pointermove', (event) => {
      if (!this.drag || event.pointerId !== this.drag.pointerId) return;
      const delta = event.clientX - this.drag.startX + (this.drag.startY - event.clientY);
      this.applyFromClient(delta, event.shiftKey, this.drag.startValue);
    });
    const endDrag = (event: PointerEvent) => {
      if (!this.drag || event.pointerId !== this.drag.pointerId) return;
      this.drag = null;
      svg.classList.remove('is-dragging');
      try {
        if (svg.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
      } catch {
        /* ignore */
      }
    };
    svg.addEventListener('pointerup', endDrag);
    svg.addEventListener('pointercancel', endDrag);
    svg.addEventListener('lostpointercapture', () => {
      this.drag = null;
      svg.classList.remove('is-dragging');
    });
    svg.addEventListener('dblclick', (event) => {
      event.preventDefault();
      const resetValue = this.opts.defaultValue ?? this.value;
      this.commitValue(resetValue, true);
    });
  }

  private commitValue(value: number, reset: boolean): void {
    const next = clampValue(Number(value.toFixed(4)), this.opts.min, this.opts.max);
    if (next === this.value && !reset) return;
    this.value = next;
    this.render();
    this.opts.onChange(next, { reset });
  }

  private bindKeyboard(): void {
    this.svg.addEventListener('keydown', (event) => {
      const { min, max, step } = this.opts;
      const precision = event.shiftKey ? step / 10 : step;
      let next: number | null = null;
      switch (event.key) {
        case 'ArrowUp':
        case 'ArrowRight':
          next = this.value + precision;
          break;
        case 'ArrowDown':
        case 'ArrowLeft':
          next = this.value - precision;
          break;
        case 'PageUp':
          next = this.value + Math.max(step, (max - min) / 10);
          break;
        case 'PageDown':
          next = this.value - Math.max(step, (max - min) / 10);
          break;
        case 'Home':
          next = min;
          break;
        case 'End':
          next = max;
          break;
        default:
          break;
      }
      if (next === null) return;
      event.preventDefault();
      event.stopPropagation();
      const snapped = Math.round(next / precision) * precision;
      this.commitValue(clampValue(snapped, min, max), false);
    });
  }
}

/* -------------------------------------------------------------------------- */
/*                             7-segment display                              */
/* -------------------------------------------------------------------------- */

const SEGMENT_PATHS: Record<string, string> = {
  a: 'M 5 0 L 21 0 L 18 4.2 L 8 4.2 Z',
  b: 'M 24 3 L 24 19.5 L 20 17.6 L 20 7 Z',
  c: 'M 24 23 L 24 39.5 L 20 35.2 L 20 24.6 Z',
  d: 'M 5 42.4 L 21 42.4 L 18 38.2 L 8 38.2 Z',
  e: 'M 0 23 L 0 39.5 L 4 35.2 L 4 24.6 Z',
  f: 'M 0 3 L 0 19.5 L 4 17.6 L 4 7 Z',
  g: 'M 4 21.2 L 8 19.2 L 18 19.2 L 22 21.2 L 18 23.2 L 8 23.2 Z',
};

const DIGIT_SEGMENTS: Record<string, string[]> = {
  '0': ['a', 'b', 'c', 'd', 'e', 'f'],
  '1': ['b', 'c'],
  '2': ['a', 'b', 'g', 'e', 'd'],
  '3': ['a', 'b', 'g', 'c', 'd'],
  '4': ['f', 'g', 'b', 'c'],
  '5': ['a', 'f', 'g', 'c', 'd'],
  '6': ['a', 'f', 'g', 'e', 'c', 'd'],
  '7': ['a', 'b', 'c'],
  '8': ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
  '9': ['a', 'b', 'c', 'd', 'f', 'g'],
  '-': ['g'],
  ' ': [],
};

export interface SevenSegmentOptions {
  label?: string;
  ariaLabel?: string;
  className?: string;
}

export class SevenSegmentDisplay {
  readonly el: HTMLElement;
  private readonly lit: Map<number, Map<string, SVGPathElement>> = new Map();
  private readonly digitCount: number;
  private text = '';

  constructor(digits: number, options: SevenSegmentOptions = {}) {
    this.digitCount = digits;
    const el = document.createElement('div');
    el.className = `seg-display ${options.className ?? ''}`.trim();
    el.setAttribute('role', 'img');
    if (options.ariaLabel) el.setAttribute('aria-label', options.ariaLabel);

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    const padX = 4;
    const digitW = 28;
    const gap = 5;
    const width = padX * 2 + digits * digitW + (digits - 1) * gap;
    const height = 52;
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('class', 'seg-svg');
    svg.setAttribute('aria-hidden', 'true');

    for (let i = 0; i < digits; i++) {
      const x = padX + i * (digitW + gap);
      const ghost = document.createElementNS(svgNS, 'g');
      ghost.setAttribute('class', 'seg-group seg-group--ghost');
      ghost.setAttribute('transform', `translate(${x} 4)`);
      // Ghost layer renders every segment as a dim "8".
      for (const seg of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) {
        const path = document.createElementNS(svgNS, 'path');
        path.setAttribute('d', SEGMENT_PATHS[seg] ?? '');
        path.setAttribute('class', 'seg-poly seg-ghost');
        ghost.appendChild(path);
      }

      const lit = document.createElementNS(svgNS, 'g');
      lit.setAttribute('class', 'seg-group seg-group--lit');
      lit.setAttribute('transform', `translate(${x} 4)`);
      const litMap = new Map<string, SVGPathElement>();
      for (const seg of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) {
        const path = document.createElementNS(svgNS, 'path');
        path.setAttribute('d', SEGMENT_PATHS[seg] ?? '');
        path.setAttribute('class', 'seg-poly seg-lit');
        path.dataset.seg = seg;
        lit.appendChild(path);
        litMap.set(seg, path);
      }
      this.lit.set(i, litMap);
      svg.append(ghost, lit);
    }

    el.appendChild(svg);
    if (options.label) {
      const cap = document.createElement('span');
      cap.className = 'seg-label';
      cap.textContent = options.label;
      el.appendChild(cap);
    }
    this.el = el;
  }

  getValue(): string {
    return this.text.trim();
  }

  setValue(input: string): void {
    let text = input.slice(0, this.digitCount);
    while (text.length < this.digitCount) text = ` ${text}`;
    if (text === this.text) return;
    this.text = text;
    this.el.setAttribute('data-digits', text.trim());
    for (let i = 0; i < this.digitCount; i++) {
      const ch = text[i] ?? ' ';
      const active = new Set(DIGIT_SEGMENTS[ch] ?? []);
      const map = this.lit.get(i);
      if (!map) continue;
      for (const [seg, poly] of map) {
        poly.classList.toggle('is-on', active.has(seg));
      }
    }
    this.el.setAttribute('aria-label', text.trim());
  }
}

/* -------------------------------------------------------------------------- */
/*                                   Faders                                   */
/* -------------------------------------------------------------------------- */

export interface FaderOptions {
  id?: string;
  label: string;
  tag?: string;
  ariaLabel?: string;
  min: number;
  max: number;
  step: number;
  value: number;
  defaultValue?: number;
  bipolar?: boolean;
  showValue?: boolean;
  format?: (value: number) => string;
  onChange: (value: number, meta: { reset: boolean }) => void;
  disabled?: boolean;
  color?: string;
}

export class Fader {
  readonly el: HTMLElement;
  private readonly rail: HTMLElement;
  private readonly fill: HTMLElement;
  private readonly thumb: HTMLElement;
  private readonly valueEl: HTMLElement;
  private readonly opts: FaderOptions;
  private value: number;
  private drag: { pointerId: number } | null = null;

  constructor(options: FaderOptions) {
    this.opts = options;
    this.value = options.value;

    const el = document.createElement('div');
    el.className = `fader-control${options.disabled ? ' is-disabled' : ''}${options.bipolar ? ' fader-control--bipolar' : ''}`;
    if (options.id) el.dataset.controlId = options.id;

    const tag = document.createElement('span');
    tag.className = 'fader-tag';
    tag.textContent = options.tag ?? options.label;

    const rail = document.createElement('div');
    rail.className = 'fader-rail';
    rail.setAttribute('role', 'slider');
    rail.setAttribute('tabindex', options.disabled ? '-1' : '0');
    rail.setAttribute('aria-label', options.ariaLabel ?? options.label);
    rail.setAttribute('aria-valuemin', String(options.min));
    rail.setAttribute('aria-valuemax', String(options.max));
    if (options.disabled) rail.setAttribute('aria-disabled', 'true');

    const slot = document.createElement('div');
    slot.className = 'fader-slot';
    const fill = document.createElement('div');
    fill.className = 'fader-fill';
    const zero = document.createElement('div');
    zero.className = 'fader-zero';
    const thumb = document.createElement('div');
    thumb.className = 'fader-thumb';
    const thumbLine = document.createElement('span');
    thumbLine.className = 'fader-thumb-mark';
    thumb.appendChild(thumbLine);
    rail.append(slot, fill, zero, thumb);

    const valueEl = document.createElement('span');
    valueEl.className = 'fader-value';

    el.append(tag, rail, valueEl);
    if (options.showValue === false) valueEl.style.display = 'none';
    if (options.color) el.style.setProperty('--fader-accent', options.color);

    this.el = el;
    this.rail = rail;
    this.fill = fill;
    this.thumb = thumb;
    this.valueEl = valueEl;

    if (!options.disabled) {
      this.bindPointer();
      this.bindKeyboard();
    }
    this.render();
  }

  getValue(): number {
    return this.value;
  }

  setValue(value: number): void {
    const next = clampValue(value, this.opts.min, this.opts.max);
    if (next === this.value) return;
    this.value = next;
    this.render();
  }

  private format(value: number): string {
    if (this.opts.format) return this.opts.format(value);
    return String(Math.round(value));
  }

  private render(): void {
    const { min, max, bipolar } = this.opts;
    const frac = max === min ? 0 : (this.value - min) / (max - min);
    this.el.style.setProperty('--pos', String(frac));
    let start = 0;
    if (bipolar) {
      const zeroFrac = (0 - min) / (max - min);
      start = Math.min(zeroFrac, frac);
      this.el.style.setProperty('--end', String(Math.max(zeroFrac, frac)));
    } else {
      this.el.style.setProperty('--end', String(frac));
    }
    this.el.style.setProperty('--start', String(start));
    const text = this.format(this.value);
    this.valueEl.textContent = text;
    this.rail.setAttribute('aria-valuenow', String(Number(this.value.toFixed(3))));
    this.rail.setAttribute('aria-valuetext', `${this.opts.label} ${text}`);
  }

  private setFromPointer(clientX: number, shiftKey: boolean): void {
    const rect = this.rail.getBoundingClientRect();
    const usable = Math.max(1, rect.width - 12);
    const ratio = clampValue((clientX - rect.left - 6) / usable, 0, 1);
    const { min, max, step } = this.opts;
    const precision = shiftKey ? step / 10 : step;
    const raw = min + ratio * (max - min);
    const snapped = clampValue(Math.round(raw / precision) * precision, min, max);
    const next = Number(snapped.toFixed(4));
    if (next === this.value) return;
    this.value = next;
    this.render();
    this.opts.onChange(next, { reset: false });
  }

  private bindPointer(): void {
    this.rail.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      this.rail.focus({ preventScroll: true });
      this.rail.setPointerCapture(event.pointerId);
      this.drag = { pointerId: event.pointerId };
      this.rail.classList.add('is-dragging');
      this.setFromPointer(event.clientX, event.shiftKey);
    });
    this.rail.addEventListener('pointermove', (event) => {
      if (!this.drag || event.pointerId !== this.drag.pointerId) return;
      this.setFromPointer(event.clientX, event.shiftKey);
    });
    const end = (event: PointerEvent) => {
      if (!this.drag || event.pointerId !== this.drag.pointerId) return;
      this.drag = null;
      this.rail.classList.remove('is-dragging');
      try {
        if (this.rail.hasPointerCapture(event.pointerId)) {
          this.rail.releasePointerCapture(event.pointerId);
        }
      } catch {
        /* ignore */
      }
    };
    this.rail.addEventListener('pointerup', end);
    this.rail.addEventListener('pointercancel', end);
    this.rail.addEventListener('lostpointercapture', () => {
      this.drag = null;
      this.rail.classList.remove('is-dragging');
    });
    this.rail.addEventListener('dblclick', (event) => {
      event.preventDefault();
      const resetValue = this.opts.defaultValue ?? this.value;
      this.value = clampValue(resetValue, this.opts.min, this.opts.max);
      this.render();
      this.opts.onChange(this.value, { reset: true });
    });
  }

  private bindKeyboard(): void {
    this.rail.addEventListener('keydown', (event) => {
      const { min, max, step } = this.opts;
      const precision = event.shiftKey ? step / 10 : step;
      let next: number | null = null;
      switch (event.key) {
        case 'ArrowUp':
        case 'ArrowRight':
          next = this.value + precision;
          break;
        case 'ArrowDown':
        case 'ArrowLeft':
          next = this.value - precision;
          break;
        case 'PageUp':
          next = this.value + Math.max(step, (max - min) / 10);
          break;
        case 'PageDown':
          next = this.value - Math.max(step, (max - min) / 10);
          break;
        case 'Home':
          next = min;
          break;
        case 'End':
          next = max;
          break;
        default:
          break;
      }
      if (next === null) return;
      event.preventDefault();
      event.stopPropagation();
      const snapped = Math.round(next / precision) * precision;
      const clamped = clampValue(snapped, min, max);
      const rounded = Number(clamped.toFixed(4));
      if (rounded === this.value) return;
      this.value = rounded;
      this.render();
      this.opts.onChange(rounded, { reset: false });
    });
  }
}

/* -------------------------------------------------------------------------- */
/*                                  VU meter                                  */
/* -------------------------------------------------------------------------- */

export class VuMeter {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly segments = 24;
  private peak = 0;
  private width = 220;
  private height = 24;

  constructor(className = '') {
    this.canvas = document.createElement('canvas');
    this.canvas.className = `vu-canvas ${className}`.trim();
    this.canvas.setAttribute('aria-label', 'Master output level meter');
    this.canvas.setAttribute('role', 'img');
    this.ctx = this.canvas.getContext('2d');
    this.resize();
  }

  /** True once the peak-hold dot has decayed completely (lets the rAF loop idle). */
  isSettled(): boolean {
    return this.peak <= 0;
  }

  resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(1, Math.round(rect.width || 220));
    this.height = Math.max(1, Math.round(rect.height || 24));
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  draw(level: number, dt: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const w = this.width;
    const h = this.height;
    const clamped = clampValue(level, 0, 1);
    const shaped = Math.pow(clamped, 0.55);
    const lit = Math.round(shaped * this.segments);
    this.peak = Math.max(lit, this.peak - dt * this.segments * 0.9);
    const peakIndex = Math.round(this.peak);

    ctx.clearRect(0, 0, w, h);
    const gap = 2;
    const segW = (w - gap * (this.segments - 1)) / this.segments;
    for (let i = 0; i < this.segments; i++) {
      const x = i * (segW + gap);
      const isLit = i < lit;
      const isPeak = i === peakIndex && peakIndex > 0 && !isLit;
      let color = '#143323';
      if (i >= this.segments - 3) color = isLit ? '#ff4f2a' : '#3a1b12';
      else if (i >= this.segments - 8) color = isLit ? '#ffb23e' : '#3a2b12';
      else color = isLit ? '#6dff9c' : '#153423';
      if (isLit) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 6;
      } else if (isPeak) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 5;
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.fillStyle = isPeak ? (i >= this.segments - 3 ? '#ff7a5a' : i >= this.segments - 8 ? '#ffd27a' : '#c9ffd9') : color;
      const radius = Math.min(1.5, segW / 2);
      const y = 3;
      const segH = h - 6;
      ctx.beginPath();
      ctx.roundRect(x, y, segW, segH, radius);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
  }
}
