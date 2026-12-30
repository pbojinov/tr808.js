# TR-808 Rhythm Workstation

A hardware-inspired, sample-powered TR-808 drum machine that runs entirely in the browser. Built with strict TypeScript, Vite, vanilla DOM/SVG/Canvas and the Web Audio API. No UI framework, no server.

**Live app:** https://pbojinov.github.io/tr808.js/

![TR-808 Rhythm Workstation — Hardware Console edition](docs/console.png)

![TR-808 Rhythm Workstation — Grid / Mixer edition](docs/grid.png)

## Highlights

- **Monolithic hardware faceplate** — dark anodized chassis, matte charcoal upper deck, brushed gunmetal lower deck, copper datum rule, corner screws and etched spec plate. No stock inputs: every knob, fader, seven-segment VFD digit, OLED readout, step key and transport button is purpose-built.
- **Two editions** — Hardware Console (default) and Grid / Mixer, toggled with `⌘/Ctrl + G`.
- **16 CC0 voices + Accent** — kick, snare, clap, closed/open hat, low/mid/high tom, low/mid/high conga, rim, clave, maraca, cowbell and cymbal. Closed hat chokes open hat.
- **Sequencer** — 4 banks, 4/8/12/16-step lengths, Chain auto-advance across populated banks, swing 0–75% on off-beat sixteenths, 40–240 BPM, Tap Tempo, true play/pause with resume, stop/reset.
- **Mix bus** — per-voice level, tune (±12 semitones via playback rate), mute/solo, master level, accent bus 0–100% and gentle bus compression.
- **Persistence** — autosaves to `localStorage`; JSON export/import (`⌘/Ctrl + E` / `⌘/Ctrl + O`) with strict schema validation.
- **Accessible controls** — ARIA sliders/buttons, full keyboard control, visible focus rings and `prefers-reduced-motion` support.

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| `Space` | Play / Pause |
| `Esc` | Stop / Reset |
| `1–4` | Select pattern bank |
| `Q W E R T Y` / `A S D F G H` / `Z X C V B` | Select voice / accent (mirrors the 6×3 tile matrix) |
| `⌘/Ctrl + G` | Toggle Console ⇄ Grid / Mixer edition |
| `⌘/Ctrl + Z` / `⇧⌘/Ctrl + Z` (or `⌘/Ctrl + Y`) | Undo / Redo |
| `⌘/Ctrl + C` / `⌘/Ctrl + V` | Copy focused cell (or bank) / paste cell (or bank) |
| `Backspace` / `⌘/Ctrl + Backspace` | Clear cell or row / clear bank |
| `⌘/Ctrl + E` / `⌘/Ctrl + O` | Export / import JSON |

Shortcuts are ignored while typing in inputs, textareas, selects or contenteditable elements.

## Development

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run typecheck  # tsc --noEmit
npm test           # Vitest: core logic, persistence, validation, undo, clipboard, shortcuts, scheduler
npm run build      # production build into dist/
npm run preview    # serve dist/ at http://127.0.0.1:4173
```

### Real-browser verification

`scripts/verify.mjs` drives the production build in headless Chrome via `playwright-core` at a 1440×900 viewport with `deviceScaleFactor: 2`, exercises playback, editing, undo/redo, view switching, context menus and export, asserts there are no console errors or failed requests, and writes 2× screenshots to `screenshots/`.

```bash
npm run preview &
node scripts/verify.mjs
```

The script expects Google Chrome at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` (edit `CHROME` in the script for other systems).

## Deployment

Pushes to `main` are built, tested and deployed to GitHub Pages by `.github/workflows/deploy.yml`. Vite uses a relative `base`, so the build works from the `/tr808.js/` project path without extra configuration.

## Credits

Drum samples are CC0; see `public/samples/SOURCES.md` and `public/samples/LICENSE`.
