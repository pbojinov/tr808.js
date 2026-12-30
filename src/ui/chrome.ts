export const SHARED_SVG_DEFS = `
<svg width="0" height="0" class="svg-defs" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="knobMetal" x1="0" y1="0" x2="0.35" y2="1">
      <stop offset="0" stop-color="#f1f1ee"/>
      <stop offset="0.18" stop-color="#9d9e9c"/>
      <stop offset="0.48" stop-color="#4a4b4c"/>
      <stop offset="0.72" stop-color="#242526"/>
      <stop offset="1" stop-color="#6f7072"/>
    </linearGradient>
    <linearGradient id="knobFace" x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0" stop-color="#5e6062"/>
      <stop offset="0.4" stop-color="#2c2d2e"/>
      <stop offset="1" stop-color="#101112"/>
    </linearGradient>
    <linearGradient id="knobWell" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#060707"/>
      <stop offset="0.55" stop-color="#1a1b1c"/>
      <stop offset="1" stop-color="#2c2d2e"/>
    </linearGradient>
    <linearGradient id="knobBezel" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0b0b0b"/>
      <stop offset="0.5" stop-color="#3b3c3d"/>
      <stop offset="1" stop-color="#0c0c0c"/>
    </linearGradient>
    <radialGradient id="screwMetal" cx="0.35" cy="0.3" r="0.8">
      <stop offset="0" stop-color="#a7a8a6"/>
      <stop offset="0.45" stop-color="#5a5b5c"/>
      <stop offset="1" stop-color="#1b1c1d"/>
    </radialGradient>
    <radialGradient id="screwInner" cx="0.4" cy="0.35" r="0.75">
      <stop offset="0" stop-color="#6f7172"/>
      <stop offset="1" stop-color="#131414"/>
    </radialGradient>
    <linearGradient id="brandMetal" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3a3b3c"/>
      <stop offset="0.45" stop-color="#232425"/>
      <stop offset="1" stop-color="#151617"/>
    </linearGradient>
    <linearGradient id="brandCopper" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffb27a"/>
      <stop offset="0.45" stop-color="#ff6b2b"/>
      <stop offset="1" stop-color="#c63d0d"/>
    </linearGradient>
    <linearGradient id="plateEtch" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2a2b2c"/>
      <stop offset="0.5" stop-color="#1b1c1d"/>
      <stop offset="1" stop-color="#111212"/>
    </linearGradient>
    <linearGradient id="faderCap" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f6f6f2"/>
      <stop offset="0.25" stop-color="#b5b6b4"/>
      <stop offset="0.55" stop-color="#5d5f61"/>
      <stop offset="0.8" stop-color="#2b2c2d"/>
      <stop offset="1" stop-color="#7b7d7f"/>
    </linearGradient>
    <filter id="ledBlur" x="-60%" y="-60%" width="220%" height="220%">
      <feGaussianBlur stdDeviation="2.4" />
    </filter>
  </defs>
</svg>`;

export function screwSvg(rotation = 0): string {
  return `<svg class="screw-svg" viewBox="0 0 26 26" aria-hidden="true" style="--screw-rot:${rotation}deg">
    <circle cx="13" cy="14" r="10.2" fill="#020202" opacity="0.65"/>
    <circle cx="13" cy="13" r="10.2" fill="url(#screwMetal)" stroke="#080808" stroke-width="1.3"/>
    <circle cx="13" cy="13" r="7.1" fill="url(#screwInner)" stroke="#0b0b0b" stroke-width="0.6" opacity="0.85"/>
    <g transform="rotate(${rotation} 13 13)">
      <path d="M6.6 10.2 L19.4 15.8" stroke="#070707" stroke-width="2.5" stroke-linecap="round"/>
      <path d="M6.8 9.8 L19.2 15.2" stroke="#e6e6e2" stroke-width="0.7" stroke-linecap="round" opacity="0.55"/>
      <path d="M10.2 6.6 L15.8 19.4" stroke="#070707" stroke-width="1.4" stroke-linecap="round" opacity="0.45"/>
    </g>
  </svg>`;
}

export const BRAND_NAMEPLATE = `
<svg class="brand-plate" viewBox="0 0 520 64" role="img" aria-label="TR-808 Rhythm Workstation">
  <defs>
    <linearGradient id="brandPlateGradient" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#303132"/>
      <stop offset="0.36" stop-color="#1f2021"/>
      <stop offset="1" stop-color="#121313"/>
    </linearGradient>
    <linearGradient id="brandCopperText" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffc08d"/>
      <stop offset="0.48" stop-color="#ff6f2e"/>
      <stop offset="1" stop-color="#bf3709"/>
    </linearGradient>
    <pattern id="plateBrush" width="6" height="6" patternUnits="userSpaceOnUse">
      <rect width="6" height="6" fill="none"/>
      <path d="M0 1.2 H6" stroke="#ffffff" stroke-opacity="0.035" stroke-width="0.8"/>
      <path d="M0 4.4 H6" stroke="#000000" stroke-opacity="0.18" stroke-width="0.8"/>
    </pattern>
    <filter id="brandShadow" x="-5%" y="-20%" width="110%" height="150%">
      <feDropShadow dx="0" dy="1.6" stdDeviation="0.7" flood-color="#000" flood-opacity="0.9"/>
    </filter>
  </defs>
  <rect x="1" y="1" width="518" height="62" rx="5" fill="url(#brandPlateGradient)" stroke="#060606" stroke-width="2"/>
  <rect x="2" y="2" width="516" height="60" rx="4" fill="url(#plateBrush)"/>
  <rect x="3" y="3" width="514" height="58" rx="3" fill="none" stroke="#ffffff" stroke-opacity="0.08" stroke-width="1"/>
  <g transform="translate(15 12)">
    <rect x="0" y="0" width="39" height="39" rx="6" fill="#151515" stroke="#ff6a2b" stroke-width="2"/>
    <g stroke="#ff7a3a" stroke-width="2.6" stroke-linecap="round">
      <path d="M7 11 H13 M17 11 H25 M29 11 H33"/>
      <path d="M7 17 H21 M25 17 H33"/>
      <path d="M7 23 H11 M15 23 H27 M31 23 H33"/>
      <path d="M7 29 H17 M21 29 H33"/>
    </g>
    <circle cx="31" cy="30" r="2.2" fill="#ffb066"/>
  </g>
  <g filter="url(#brandShadow)">
    <text x="68" y="38" fill="url(#brandCopperText)" font-family="'Helvetica Neue', 'Arial Narrow', Arial, sans-serif" font-size="35" font-weight="800" letter-spacing="2.5">TR–808</text>
    <text x="231" y="37" fill="#d8d4ca" font-family="'Helvetica Neue', Arial, sans-serif" font-size="13.5" font-weight="700" letter-spacing="3.4">RHYTHM</text>
    <text x="230" y="50" fill="#9c9488" font-family="'Helvetica Neue', Arial, sans-serif" font-size="8.6" font-weight="600" letter-spacing="4.2">WORKSTATION</text>
  </g>
  <g transform="translate(399 19)">
    <rect x="0" y="0" width="101" height="26" rx="3" fill="#0f1010" stroke="#494a4b" stroke-width="1"/>
    <text x="50.5" y="11" text-anchor="middle" fill="#ff7a3a" font-family="'Helvetica Neue', Arial, sans-serif" font-size="7.8" font-weight="700" letter-spacing="1.8">SAMPLE ENGINE</text>
    <text x="50.5" y="21" text-anchor="middle" fill="#bdb6a9" font-family="'Menlo', 'SFMono-Regular', monospace" font-size="7.3" letter-spacing="1.2">CC0 · 808</text>
  </g>
</svg>`;

export const ICONS = {
  play: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.4 L13.2 8 L4 13.6 Z" fill="currentColor"/></svg>`,
  pause: `<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3.2" y="2.5" width="3.6" height="11" rx="0.6" fill="currentColor"/><rect x="9.2" y="2.5" width="3.6" height="11" rx="0.6" fill="currentColor"/></svg>`,
  stop: `<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="3" width="10" height="10" rx="1" fill="currentColor"/></svg>`,
  undo: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.2 3.2 L2.4 6.4 L6.2 9.6 V7.5 H9.5 C11.4 7.5 12.6 8.7 12.6 10.4 C12.6 12.1 11.4 13.2 9.5 13.2 H7 V14.6 H9.5 C12.2 14.6 14 12.9 14 10.4 C14 7.9 12.2 6.1 9.5 6.1 H6.2 Z" fill="currentColor"/></svg>`,
  redo: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.8 3.2 L13.6 6.4 L9.8 9.6 V7.5 H6.5 C4.6 7.5 3.4 8.7 3.4 10.4 C3.4 12.1 4.6 13.2 6.5 13.2 H9 V14.6 H6.5 C3.8 14.6 2 12.9 2 10.4 C2 7.9 3.8 6.1 6.5 6.1 H9.8 Z" fill="currentColor"/></svg>`,
  copy: `<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5.2" y="4.6" width="7.6" height="9" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M3.4 10.8 V3.4 A1 1 0 0 1 4.4 2.4 H10" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`,
  paste: `<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="3.6" width="10" height="10" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.4"/><rect x="5.6" y="2" width="4.8" height="2.8" rx="0.8" fill="currentColor"/><path d="M5.4 8 H10.6 M5.4 10.6 H9" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`,
  trash: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.4 4.6 H12.6 M6.2 4.4 V2.8 H9.8 V4.4 M4.4 4.8 L5 13.2 H11 L11.6 4.8 M6.7 7 V11 M9.3 7 V11" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  download: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2 V10 M4.8 7 L8 10.2 L11.2 7 M3 12.8 H13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  upload: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 10.4 V2.6 M4.8 5.8 L8 2.6 L11.2 5.8 M3 12.8 H13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  chevronLeft: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 L5 8 L10 13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  chevronRight: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3 L11 8 L6 13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  grid: `<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2.4" width="12" height="11.2" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M2.5 6 H13.5 M2.5 9.6 H13.5 M6.2 2.8 V13.2 M10 2.8 V13.2" stroke="currentColor" stroke-width="1.1"/></svg>`,
  console: `<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3" width="12" height="10" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="5.2" cy="6.2" r="1.3" fill="currentColor"/><circle cx="8" cy="6.2" r="1.3" fill="currentColor"/><circle cx="10.8" cy="6.2" r="1.3" fill="currentColor"/><path d="M4.6 10 H11.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`,
  tap: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.2 V6.2 M4.8 4.4 L8 7.2 L11.2 4.4 M3.2 11.6 C4.2 9.8 5.8 9 8 9 C10.2 9 11.8 9.8 12.8 11.6 L12 13.4 H4 Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  link: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.6 9.4 L9.4 6.6 M5.2 7.6 L3.8 9 A2.6 2.6 0 0 0 7.5 12.7 L9.2 11 M10.8 8.4 L12.2 7 A2.6 2.6 0 0 0 8.5 3.3 L6.8 5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`,
} as const;
