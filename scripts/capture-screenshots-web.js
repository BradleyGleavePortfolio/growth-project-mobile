#!/usr/bin/env node
// Existing capture driver: real Expo app, not a reconstructed screen.
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const ts = require('typescript');
const manifest = { exports: {} };
const file = path.resolve(__dirname, '../src/screenshots/screens.ts');
const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
require('node:vm').runInNewContext(code, { exports: manifest.exports });
const { SCREENSHOT_TARGETS, SCREENSHOT_SIZES, SCREENSHOT_CAPTIONS } = manifest.exports;
if (process.argv.includes('--list')) {
  console.log(SCREENSHOT_TARGETS.map((target) => target.slug).join('\n'));
  process.exit(0);
}

function profileEnv(name) {
  const profile = require('../eas.json').build[name];
  if (!profile) throw new Error(`Unknown store profile: ${name}`);
  return { ...(profile.extends ? profileEnv(profile.extends) : {}), ...profile.env };
}

/** True when a program on this machine already listens on the port, whatever it would answer. */
const answers = (port) => new Promise((resolve) => {
  const socket = net.connect(port, 'localhost', () => { socket.destroy(); resolve(true); });
  socket.on('error', () => resolve(false));
});

/** What the app says of a read that failed, or of an account that is not set up. None of it is on a page as it should be. */
const TROUBLE = /did not load|could(?:n.t| not)|unavailable|try again|finish setting up|you are offline|is not available right now|not sent|waiting to send/i;

(async () => {
  const { chromium, devices } = require('playwright');
  const out = path.resolve(process.env.SCREENSHOT_OUT_DIR || 'screenshots/web');
  fs.mkdirSync(out, { recursive: true });
  const url = process.env.SCREENSHOT_WEB_URL || 'http://localhost:8081';
  // The Expo of another checkout would answer in place of ours, and the pictures would be of that checkout.
  if (!process.env.SCREENSHOT_WEB_URL && await answers(8081)) {
    throw new Error('Something already answers on port 8081. Stop it first, or name the server to use in SCREENSHOT_WEB_URL.');
  }
  const env = { ...profileEnv(process.env.SCREENSHOT_PROFILE || 'production'), ...process.env,
    NODE_ENV: 'development', EXPO_PUBLIC_SCREENSHOT_MODE: '1',
    EXPO_PUBLIC_API_URL: 'http://127.0.0.1:9', EXPO_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:9',
    EXPO_PUBLIC_SUPABASE_ANON_KEY: 'screenshot-mode', CI: '1' };
  const log = fs.openSync(path.join(out, 'metro.log'), 'w');
  const server = process.env.SCREENSHOT_WEB_URL ? null : spawn(process.execPath,
    [require.resolve('expo/bin/cli'), 'start', '--web', '--port', '8081'], { env, stdio: ['ignore', log, log] });
  let browser;
  try {
    let available = false;
    for (let i = 0; i < 120; i++) {
      if (await fetch(url).then((r) => r.ok).catch(() => false)) { available = true; break; }
      if (server?.exitCode != null) throw new Error('Expo exited; see metro.log');
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    if (!available) throw new Error('Expo did not start; see metro.log');
    browser = await chromium.launch({ headless: true });
    const evidence = [];
    const failures = [];
    // Only this run's pictures: an old one of a frame that fails today would pass for its picture.
    for (const { width, height } of SCREENSHOT_SIZES) for (const { slug } of SCREENSHOT_TARGETS) for (const end of ['', '-FAILED']) {
      fs.rmSync(path.join(out, `${width}x${height}`, `${slug}${end}.png`), { force: true });
    }
    for (const size of SCREENSHOT_SIZES) {
      for (const target of SCREENSHOT_TARGETS) {
        // UTC, where the page's clock below reads 5:00 pm, and US English, so every machine takes the same pictures.
        const context = await browser.newContext({ ...devices['iPhone 13 Pro Max'], timezoneId: 'UTC', locale: 'en-US',
          viewport: { width: size.width / size.scale, height: size.height / size.scale }, deviceScaleFactor: size.scale });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', (error) => { errors.push(error.message); console.error(error.message); });
        page.on('console', (message) => {
          if (message.type() === 'error' || message.text().includes('[screenshot mock]')) errors.push(message.text());
        });
        await page.addInitScript(() => {
          const RealDate = Date;
          let now = RealDate.parse('2026-05-02T17:00:00Z');
          window.Date = class extends RealDate {
            constructor(...args) { super(...(args.length ? args : [now])); }
            static now() { return now; }
          };
          window.moveCaptureClock = (ms) => { now += ms; };
        });
        const dir = path.join(out, `${size.width}x${size.height}`);
        fs.mkdirSync(dir, { recursive: true });
        try {
          await page.goto(`${url}/screenshot/${target.slug}${size.store === 'google' ? '?store=google' : ''}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
          await page.getByTestId(`screenshot-${target.slug}`).waitFor({ timeout: 180000 });
          // In sight: the page that 10 was opened from is still there behind it, with the same name on it.
          const shown = (text) => page.getByText(text, { exact: false }).filter({ visible: true });
          let ready = shown(target.readyText);
          if (target.readyTextSwitchOn) ready = ready.or(shown(target.readyTextSwitchOn));
          await ready.first().waitFor({ timeout: 30000 });
          for (const text of target.alsoReadyText ?? []) await shown(text).first().waitFor({ timeout: 30000 });
          await page.evaluate(() => document.fonts.ready);
          await page.waitForTimeout(Number(process.env.SCREENSHOT_SETTLE_MS || 1500));
          // The images on the settled page too (Roman's face): one that is still on its way would be missing. One that did not
          // load leaves the page (react-native-web), so a page with the face needs at least one.
          await page.waitForFunction((least) => document.images.length >= least
            && [...document.images].every((image) => image.complete && image.naturalWidth > 0), target.face ? 1 : 0, { timeout: 30000 });
          // Half a file is drawn as half a face and called complete: read each image again as a whole.
          await page.evaluate(async () => {
            for (const { currentSrc } of document.images) if (currentSrc) await createImageBitmap(await (await fetch(currentSrc)).blob());
          });
          const fonts = await page.evaluate(() => [...document.fonts].filter((font) => font.status === 'error').map((font) => font.family));
          if (fonts.length) throw new Error(`A font did not load: ${fonts.join(', ')}`);
          // A fade is timed by the page's clock, which stands still, so it never ends (06: the unread "1" on Messages
          // stays invisible). Move the clock on, by less than the second 03's timer would show, and let the page draw.
          await page.evaluate((ms) => window.moveCaptureClock(ms), 900);
          await page.waitForTimeout(300);
          if (errors.length) throw new Error(errors.join('\n'));
          await page.getByTestId(`screenshot-${target.slug}`).waitFor({ timeout: 1000 });
          const trouble = (await page.locator('body').innerText()).split('\n').find((line) => TROUBLE.test(line));
          if (trouble) throw new Error(`The page says "${trouble}"`);
          const png = await page.screenshot({ path: path.join(dir, `${target.slug}.png`), animations: 'disabled' });
          if (png.readUInt32BE(16) !== size.width || png.readUInt32BE(20) !== size.height) {
            throw new Error(`Wrong PNG size: ${target.slug}`);
          }
          evidence.push({ slug: target.slug, ...size, readyText: target.readyText, url: page.url() });
          console.log(`Captured ${target.slug} ${size.width}x${size.height}`);
        } catch (error) {
          console.error(await page.locator('body').innerText());
          await page.screenshot({ path: path.join(dir, `${target.slug}-FAILED.png`) });
          failures.push(`${target.slug} ${size.width}x${size.height}: ${error.message}`);
        } finally { await context.close(); }
      }
    }
    fs.writeFileSync(path.join(out, 'evidence.json'), JSON.stringify({
      profile: process.env.SCREENSHOT_PROFILE || 'production',
      coachTabsV2: env.EXPO_PUBLIC_FF_COACH_TABS_V2 || 'false',
      evidence, failures, captions: SCREENSHOT_CAPTIONS,
    }, null, 2));
    if (failures.length) throw new Error(failures.join('\n'));
  } finally {
    await browser?.close();
    server?.kill('SIGTERM');
    fs.closeSync(log);
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
