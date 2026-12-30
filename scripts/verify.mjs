import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const URL = process.env.TR808_URL ?? 'http://127.0.0.1:4173/';
const OUT = path.resolve('screenshots');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
  colorScheme: 'dark',
  reducedMotion: 'no-preference',
});
const page = await context.newPage();

const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];
page.on('console', (msg) => {
  if (msg.type() === 'error' || msg.type() === 'warning') {
    consoleErrors.push(`[${msg.type()}] ${msg.text()}`);
  }
});
page.on('pageerror', (err) => pageErrors.push(String(err)));
page.on('requestfailed', (req) => failedRequests.push(`${req.url()} :: ${req.failure()?.errorText}`));
page.on('response', (res) => {
  if (res.status() >= 400) failedRequests.push(`${res.status()} ${res.url()}`);
});

const shot = async (name, locator) => {
  const target = locator ?? page;
  await target.screenshot({ path: path.join(OUT, `${name}.png`), animations: 'allow' });
  console.log(`screenshot: ${name}.png`);
};

const log = (...args) => console.log(...args);
const assert = (cond, message) => {
  if (!cond) {
    console.error(`ASSERT FAILED: ${message}`);
    process.exitCode = 1;
  } else {
    log(`ok: ${message}`);
  }
};

await page.goto(URL, { waitUntil: 'networkidle' });
await page.waitForTimeout(900);

log('title:', await page.title());
const bootStatus = await page.locator('#status-text').textContent();
log('boot status:', bootStatus);

// Wait for samples to load (audio status changes to SAMPLES READY or similar).
await page.waitForFunction(() => document.body.dataset.audio === 'ready' || document.body.dataset.audio === 'error', null, { timeout: 8000 }).catch(() => {});
log('body audio dataset:', await page.evaluate(() => document.body.dataset.audio));
log('status after load:', await page.locator('#status-text').textContent());

await shot('01-console-initial');

// Click a step key and verify toggle, then select another voice.
const stepBtn = page.locator('#console-step-keys .step-key').nth(2);
await page.locator('#voice-grid .voice-tile').nth(1).click();
await page.waitForTimeout(100);
const beforeClass = await stepBtn.getAttribute('class');
await stepBtn.click();
await page.waitForTimeout(100);
const afterClass = await stepBtn.getAttribute('class');
log('step class before/after:', beforeClass, '=>', afterClass);
assert(!beforeClass.includes('is-on') && afterClass.includes('is-on'), 'clicking an off step turns it on');

// Undo via keyboard Meta+Z
await page.keyboard.press('Meta+z');
await page.waitForTimeout(150);
assert(!(await stepBtn.getAttribute('class')).includes('is-on'), 'Cmd+Z undoes the step toggle');
await page.keyboard.press('Meta+Shift+z');
await page.waitForTimeout(150);
assert((await stepBtn.getAttribute('class')).includes('is-on'), 'Cmd+Shift+Z redoes the step toggle');

// Select a voice via hotkey 'q' and check monitor updates
await page.keyboard.press('q');
await page.waitForTimeout(120);
assert((await page.locator('#oled-name').textContent()) === 'BASS DRUM', 'Q selects kick voice');

// Switch bank via keyboard '2'
await page.keyboard.press('2');
await page.waitForTimeout(120);
assert((await page.locator('#seq-bank-name').textContent())?.length > 0, 'bank 2 has a visible name');
await shot('02-console-bank2');

// Back to bank 1, select accent and inspect monitor accent state
await page.keyboard.press('1');
await page.keyboard.press('b');
await page.waitForTimeout(120);
assert((await page.locator('#oled-name').textContent()) === 'ACCENT', 'B selects accent track');
await shot('03-console-accent-selected');
await page.keyboard.press('q');

// Start playback, wait a bit, take screenshot mid-groove.
await page.locator('#play-btn').click();
await page.waitForTimeout(700);
log('play button class:', await page.locator('#play-btn').getAttribute('class'));
assert((await page.locator('#play-btn').getAttribute('class')).includes('is-playing'), 'play button enters playing state');
log('transport state text:', await page.locator('#transport-state-text').textContent());
log('vfd step:', await page.locator('#vfd-step').textContent());
await shot('04-console-playing');

// Pause and check state
await page.keyboard.press('Space');
await page.waitForTimeout(200);
assert((await page.locator('#play-btn').getAttribute('class')).includes('is-paused'), 'Space pauses transport');
await shot('05-console-paused');

// Stop/reset
await page.keyboard.press('Escape');
await page.waitForTimeout(150);
assert(!(await page.locator('#play-btn').getAttribute('class')).includes('is-playing'), 'Escape stops transport');

// Toggle to grid view via Ctrl+G / Meta+G
await page.keyboard.press('Meta+g');
await page.waitForTimeout(350);
const gridVisible = await page.locator('#grid-view').isVisible();
assert(gridVisible, 'Cmd+G switches to Grid/Mixer edition');
await shot('06-grid-view');

// Toggle a grid step, solo/snare, select another row and capture
await page.locator('#grid-rows .grid-row').nth(1).locator('.grid-step').nth(1).click();
await page.waitForTimeout(100);
await page.locator('#grid-rows .grid-row').nth(0).locator('.ms-btn--solo').click();
await page.waitForTimeout(150);
await shot('07-grid-solo-toggled');
await page.locator('#grid-rows .grid-row').nth(0).locator('.ms-btn--solo').click();

// Start from grid toolbar, wait, pause
await page.locator('#g-play-btn').click();
await page.waitForTimeout(650);
await shot('08-grid-playing');
await page.locator('#g-play-btn').click();
await page.waitForTimeout(200);

// Context menu on console step key (right click) in grid? switch back to console
await page.keyboard.press('Meta+g');
await page.waitForTimeout(300);
await page.locator('#console-step-keys .step-key').nth(3).click({ button: 'right' });
await page.waitForTimeout(150);
const menuVisible = await page.locator('#context-menu').isVisible();
assert(menuVisible, 'right-click opens context menu');
await shot('09-console-context-menu');
await page.keyboard.press('Escape');
await page.waitForTimeout(100);

// Toast: tap tempo button click
await page.locator('#tap-btn').click();
await page.waitForTimeout(150);
await shot('10-console-toast');

// Test drag on master knob? skip; test tap tempo twice for BPM change.
await page.waitForTimeout(400);
await page.locator('#tap-btn').click();
await page.waitForTimeout(120);
await page.locator('#tap-btn').click();
await page.waitForTimeout(150);
log('bpm readout after taps:', await page.locator('#tempo-display-mount').getAttribute('aria-label'));

// Export triggers download
const downloadPromise = page.waitForEvent('download', { timeout: 4000 }).catch(() => null);
await page.keyboard.press('Meta+e');
const download = await downloadPromise;
assert(Boolean(download), 'Cmd+E triggers a JSON export download');
if (download) log('download filename:', download.suggestedFilename());

// Persisted state check
const saved = await page.evaluate(() => localStorage.getItem('tr808-workstation:v1'));
assert(Boolean(saved) && saved.includes('"version":1'), 'state is persisted to localStorage');

// No console/page errors
log('console warnings/errors:', JSON.stringify(consoleErrors, null, 2));
log('page errors:', JSON.stringify(pageErrors, null, 2));
log('failed requests:', JSON.stringify(failedRequests, null, 2));
assert(consoleErrors.length === 0, 'no console errors or warnings');
assert(pageErrors.length === 0, 'no uncaught page errors');
assert(failedRequests.length === 0, 'no failed network requests');

await browser.close();
if (process.exitCode) {
  console.error('VERIFICATION FAILED');
} else {
  console.log('VERIFICATION PASSED');
}
