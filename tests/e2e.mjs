import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from '../server.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.join(root, 'artifacts', 'e2e');
const screenshots = path.join(root, 'docs', 'screenshots');
fs.mkdirSync(artifacts, { recursive: true });
fs.mkdirSync(screenshots, { recursive: true });

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  ].filter(Boolean);
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error('No Chrome/Edge executable found. Set CHROME_PATH.');
  return found;
}

function graphemeCount(line) {
  const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
  return [...segmenter.segment(line)].length;
}

function assertGridText(text, label) {
  const lines = text.split('\n');
  assert.equal(lines.length, 8, `${label}: expected 8 lines`);
  for (const line of lines) {
    assert.equal(graphemeCount(line), 8, `${label}: expected 8 emoji per line`);
  }
}

const report = { checks: [], downloads: {}, screenshots: {} };
const server = createServer();
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: findChrome(), headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  deviceScaleFactor: 1,
  acceptDownloads: true,
});
await context.grantPermissions(['clipboard-read', 'clipboard-write']);
const page = await context.newPage();
page.setDefaultTimeout(30000);

const consoleErrors = [];
const pageErrors = [];
const externalRequests = [];
const injectedRequests = [];
// Local security suites can inject scripts into every page. These hosts are
// browser-injected, not app requests; list them explicitly so a real external
// request regression still fails the test.
const BROWSER_INJECTED_HOSTS = ['kaspersky-labs.com', 'kis.v2.scr'];
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('pageerror', (error) => pageErrors.push(error.message));
page.on('request', (request) => {
  const url = new URL(request.url());
  if (['http:', 'https:'].includes(url.protocol) && !['127.0.0.1', 'localhost'].includes(url.hostname)) {
    if (BROWSER_INJECTED_HOSTS.some((host) => url.hostname.endsWith(host))) {
      injectedRequests.push(request.url());
    } else {
      externalRequests.push(request.url());
    }
  }
});

async function serial() {
  return Number(await page.getAttribute('#proofFrame', 'data-match-serial'));
}

async function waitForMatch(previousSerial, filename = null) {
  await page.waitForFunction(
    ({ previousSerial, filename }) => {
      const frame = document.getElementById('proofFrame');
      const fileMeta = document.getElementById('fileMeta')?.textContent ?? '';
      return (
        Number(frame?.dataset.matchSerial ?? 0) > previousSerial &&
        frame?.dataset.matchState === 'done' &&
        (filename === null || fileMeta.includes(filename))
      );
    },
    { previousSerial, filename },
    { timeout: 30000 },
  );
}

try {
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(
    () => document.getElementById('proofFrame')?.dataset.matchState === 'done',
    null,
    { timeout: 30000 },
  );
  report.checks.push('sample loaded and matched');

  const sampleText = await page.locator('#outputText').inputValue();
  assertGridText(sampleText, 'sample');
  assert.equal(await page.locator('#emojiGrid .emoji-cell').count(), 64);
  assert.equal(await page.locator('#cellGrid .cell-chip').count(), 64);
  const filled = await page.locator('#emojiGrid .emoji-cell').evaluateAll((cells) =>
    cells.every((cell) => cell.textContent.trim().length > 0),
  );
  assert.equal(filled, true);
  assert.match(await page.locator('#proofMeta').textContent(), /64 emojis/);
  report.checks.push('sample is exactly 8 lines x 8 emoji and 64 filled cells');
  report.sample = { lines: 8, cells: 64, text: sampleText };

  await page.locator('#copyBtn').click();
  await page.waitForFunction(
    () => document.getElementById('copyBtn')?.textContent?.trim() === 'Copied',
  );
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(
    clipboard.replace(/\r\n/g, '\n'),
    sampleText,
    'clipboard should contain the exact grid text (line endings may be normalized by the OS)',
  );
  assert.equal(clipboard.split(/\r?\n/).length, 8);
  report.checks.push('copy button copies the exact 8x8 text');

  const [txtDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#downloadTxtBtn').click(),
  ]);
  assert.equal(txtDownload.suggestedFilename(), 'emoji-atlas-8x8.txt');
  const txtPath = path.join(artifacts, 'emoji-atlas-8x8.txt');
  await txtDownload.saveAs(txtPath);
  assert.equal(fs.readFileSync(txtPath, 'utf8'), sampleText);
  report.downloads.txt = txtPath;
  report.checks.push('text export downloads the exact grid text');

  const [pngDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#downloadPngBtn').click(),
  ]);
  assert.equal(pngDownload.suggestedFilename(), 'emoji-atlas-8x8.png');
  const pngPath = path.join(artifacts, 'emoji-atlas-8x8.png');
  await pngDownload.saveAs(pngPath);
  const pngHeader = fs.readFileSync(pngPath).subarray(0, 8);
  assert.deepEqual([...pngHeader], [137, 80, 78, 71, 13, 10, 26, 10]);
  report.downloads.png = pngPath;
  report.checks.push('PNG export downloads a valid PNG');

  const desktopScreenshot = path.join(screenshots, 'emoji-atlas-desktop.png');
  await page.screenshot({ path: desktopScreenshot, fullPage: true });
  report.screenshots.desktop = desktopScreenshot;
  report.checks.push('desktop screenshot captured');

  let before = await serial();
  await page.locator('#fileInput').setInputFiles(path.join(root, 'tests', 'fixtures', 'red.png'));
  await waitForMatch(before, 'red.png');
  const redText = await page.locator('#outputText').inputValue();
  assertGridText(redText, 'red fixture');
  const redEmoji = [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(redText.split('\n')[0])].map(
    (part) => part.segment,
  );
  assert.equal(redEmoji.every((emoji) => emoji === '🧧'), true, `red fixture matched ${redEmoji[0]}`);
  const redCells = await page.locator('#cellGrid .cell-chip').evaluateAll((cells) =>
    cells.every((cell) => cell.style.backgroundColor === 'rgb(255, 0, 0)'),
  );
  assert.equal(redCells, true, 'pure red image should reduce to red cells');
  report.checks.push('uploaded pure-red image reduces to 64 red cells and matches consistently');

  before = await serial();
  await page
    .locator('#fileInput')
    .setInputFiles(path.join(root, 'tests', 'fixtures', 'transparent.png'));
  await waitForMatch(before, 'transparent.png');
  const transparentPixels = await page.evaluate(() => {
    const canvas = document.getElementById('sourceCanvas');
    const context = canvas.getContext('2d');
    return {
      corner: [...context.getImageData(0, 0, 1, 1).data],
      center: [...context.getImageData(256, 256, 1, 1).data],
    };
  });
  assert.deepEqual(transparentPixels.corner, [255, 255, 255, 255]);
  assert.deepEqual(transparentPixels.center, [0, 0, 255, 255]);
  report.checks.push('transparent PNG is composited onto the background color');

  before = await serial();
  await page.locator('#fileInput').setInputFiles(path.join(root, 'tests', 'fixtures', 'wide.png'));
  await waitForMatch(before, 'wide.png');
  before = await serial();
  await page.selectOption('#cropMode', 'contain');
  await page.evaluate(() => {
    const input = document.getElementById('bgColor');
    input.value = '#123456';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await waitForMatch(before);
  const containPixels = await page.evaluate(() => {
    const canvas = document.getElementById('sourceCanvas');
    const context = canvas.getContext('2d');
    return {
      corner: [...context.getImageData(0, 0, 1, 1).data],
      center: [...context.getImageData(256, 256, 1, 1).data],
    };
  });
  assert.deepEqual(containPixels.corner, [18, 52, 86, 255]);
  report.checks.push('contain crop plus background color letterboxes the image correctly');

  assert.deepEqual(externalRequests, [], 'the app must not call external origins');
  assert.deepEqual(pageErrors, [], 'the page must not throw uncaught errors');
  assert.deepEqual(consoleErrors, [], 'the page must not log console errors during normal use');
  report.checks.push('no external requests, page errors, or console errors during normal use');
  report.browserInjectedRequestCount = injectedRequests.length;

  const invalidStatusBefore = await page.locator('#status').textContent();
  await page.locator('#fileInput').setInputFiles({
    name: 'not-an-image.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('not an image'),
  });
  await page.waitForFunction(
    (previous) =>
      document.getElementById('status')?.textContent !== previous &&
      /not an image|decode/i.test(document.getElementById('status')?.textContent ?? ''),
    invalidStatusBefore,
  );
  report.checks.push('invalid file produces an actionable error');

  const mobileContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
  });
  const mobilePage = await mobileContext.newPage();
  await mobilePage.goto(baseUrl, { waitUntil: 'networkidle' });
  await mobilePage.waitForFunction(
    () => document.getElementById('proofFrame')?.dataset.matchState === 'done',
    null,
    { timeout: 30000 },
  );
  const mobileScreenshot = path.join(screenshots, 'emoji-atlas-mobile.png');
  await mobilePage.screenshot({ path: mobileScreenshot, fullPage: true });
  report.screenshots.mobile = mobileScreenshot;
  report.checks.push('mobile screenshot captured');
  await mobileContext.close();

  report.ok = true;
  fs.writeFileSync(path.join(artifacts, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`E2E passed: ${report.checks.length} checks`);
  for (const check of report.checks) console.log(`  ✓ ${check}`);
  console.log(`Desktop screenshot: ${desktopScreenshot}`);
  console.log(`Mobile screenshot: ${mobileScreenshot}`);
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
